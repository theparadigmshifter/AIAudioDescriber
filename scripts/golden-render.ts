/**
 * Voices a golden-set run and mixes it into something to watch and to load
 * in a DAW. Preview of the Phase 3 mix (roadmap item 22): the owner's
 * hand-mix chain rebuilt in ffmpeg, to be tuned by ear before the app uses it.
 *
 *   npm run golden:render -- --results <file.json>[,<file.json>] [--models haiku,opus,window]
 *                            [--voice af_heart] [--out <dir>]
 *
 * Chain (settings in MIX below):
 *   voice clips   voiced by the app's voice module (Kokoro, silence trimmed,
 *                 text never changed); a 33 ms fade only on a harsh edge
 *   voice bus     high-pass (plosives, rumble) → warm/close EQ → de-esser →
 *                 compressor (steady level) → level set against the programme
 *   programme     a touch of mid/side (stereo only) to open the middle →
 *                 side-chain compressor keyed by the voice bus (the duck)
 *   master        programme + centred voice → loudness pass to delivery level
 *
 * Writes, per model:
 *   <model>.mp4            film excerpt with the final mix, plus the
 *                          description text as a switchable subtitle track
 *   <model>.ad-raw.wav     voice clips only, before the voice bus (mono)
 *   <model>.ad.wav         the processed voice bus (mono)
 *   <model>.programme.wav  the programme after M/S and ducking (stereo)
 *   <model>.mix.wav        the mastered mix (stereo)
 * and once: original.wav (untouched programme audio) and lines.md.
 * All files are 48 kHz / 24-bit and start at 0:00 so they line up in a DAW.
 */
import { spawnSync } from "child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { basename, dirname, join } from "path";
import { fileURLToPath } from "url";
import { renderLine } from "../server/services/tts";
import { readPcm16Mono } from "../server/services/tts/trim";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "golden");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const EXCERPT_TAIL_MS = 3000; // keep this much after the last gap

/** Every mix setting in one place. Owner's settings are marked. */
const MIX = {
  clipFade: {
    ms: 33, // owner: about one frame
    /** An edge is "harsh" if its first/last 5 ms already peak above this (dBFS). */
    harshAboveDb: -30,
  },
  voice: {
    highpassHz: 80, // plosives and rumble
    eq: [
      { hz: 180, widthOct: 1.2, db: 2.5 }, // warmth, "close to the mic"
      { hz: 600, widthOct: 1.5, db: -1.5 }, // a little less boxiness
      { hz: 3500, widthOct: 1.5, db: 1.5 }, // presence, intelligibility
    ],
    deesser: { intensity: 0.4, maxReduction: 0.5, freq: 0.5 }, // ffmpeg deesser (0–1 scales)
    compressor: { thresholdDb: -24, ratio: 3, attackMs: 5, releaseMs: 120, kneeDb: 4 }, // steady level
    /** Voice bus loudness relative to the programme's own loudness (LU). */
    vsProgrammeLu: 0,
  },
  programme: {
    /** Mid level for stereo sources (1 = unchanged). 0.89 ≈ −1 dB in the middle. */
    midLevel: 0.89,
  },
  duck: { thresholdDb: -24, ratio: 2.5, attackMs: 33, releaseMs: 999 }, // owner: −24, under 3:1, 33 ms, 999 ms
  master: { lufs: -23, truePeakDb: -1, lra: 11 },
};

interface Draft { model: string; text: string; error?: string }
interface Result { cue: number; startMs: number; endMs: number; reference: string; drafts: Record<string, Draft> }
interface Run { clip: string; results: Result[] }

function args() {
  const a = process.argv.slice(2);
  const val = (f: string) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : undefined; };
  const results = (val("--results") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!results.length) throw new Error("Give --results <golden/results/....json> (comma-separate several runs of the same clip).");
  return {
    results,
    models: val("--models")?.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    voice: val("--voice"),
    out: val("--out"),
  };
}

function ff(args: string[], what: string) {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${what} failed: ${r.stderr.toString().slice(-800)}`);
  return r;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const secs = (ms: number) => (ms / 1000).toFixed(3);
const lin = (db: number) => Math.pow(10, db / 20).toFixed(6);
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
const WAV24 = ["-ar", "48000", "-c:a", "pcm_s24le"];

/** Integrated loudness (LUFS) and true peak (dBTP), via ffmpeg's EBU R128 meter. */
function measure(wav: string): { lufs: number; tp: number } {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-nostats", "-i", wav, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const log = r.stderr.toString();
  const summary = log.slice(log.lastIndexOf("Summary:"));
  return { lufs: Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]), tp: Number(summary.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]) };
}
const describe = (m: { lufs: number; tp: number }) => `${m.lufs.toFixed(1)} LUFS, ${m.tp.toFixed(1)} dBTP`;

/** Which edges of a clip are harsh (already loud within the first/last 5 ms). */
function harshEdges(wav: Buffer): { start: boolean; end: boolean } {
  const { samples, sampleRate } = readPcm16Mono(wav);
  const n = Math.min(samples.length, Math.round(sampleRate * 0.005));
  const limit = 32768 * Math.pow(10, MIX.clipFade.harshAboveDb / 20);
  const peak = (from: number, to: number) => { let p = 0; for (let i = from; i < to; i++) p = Math.max(p, Math.abs(samples[i])); return p; };
  return { start: peak(0, n) > limit, end: peak(samples.length - n, samples.length) > limit };
}

/** Two-pass EBU R128 loudness normalisation to the delivery target. */
function master(input: string, output: string) {
  const { lufs, truePeakDb: tp, lra } = MIX.master;
  const first = spawnSync(FFMPEG, ["-hide_banner", "-nostats", "-i", input, "-af", `loudnorm=I=${lufs}:TP=${tp}:LRA=${lra}:print_format=json`, "-f", "null", "-"]);
  const log = first.stderr.toString();
  const m = JSON.parse(log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1));
  ff(["-i", input, "-af",
    `loudnorm=I=${lufs}:TP=${tp}:LRA=${lra}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
    ...WAV24, output], "Master");
}

async function main() {
  const opt = args();
  const runs = opt.results.map((f) => JSON.parse(readFileSync(f, "utf8")) as Run);
  const clipId = runs[0].clip;
  if (runs.some((r) => r.clip !== clipId)) throw new Error("All --results files must be runs of the same clip.");
  const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8")) as { clips: Array<{ id: string; title: string; video: { url?: string; path?: string } }> };
  const clip = manifest.clips.find((c) => c.id === clipId)!;
  const video = clip.video.path ?? join(ROOT, ".cache", `${clip.id}${clip.video.url!.match(/\.\w+$/)?.[0] ?? ".mp4"}`);
  if (!existsSync(video)) throw new Error(`${video} is missing; run npm run golden first (it downloads the clip).`);

  // Gaps are the same in every run of a clip; drafts are merged by model.
  const cues = runs[0].results.map((r) => ({ cue: r.cue, startMs: r.startMs, endMs: r.endMs }));
  const drafts = new Map<string, Map<number, Draft>>();
  for (const run of runs) for (const r of run.results) for (const [key, d] of Object.entries(r.drafts)) {
    if (!drafts.has(key)) drafts.set(key, new Map());
    drafts.get(key)!.set(r.cue, d);
  }
  const models = [...drafts.keys()].filter((k) => !opt.models || opt.models.some((m) => k.toLowerCase().includes(m)));
  if (!models.length) throw new Error(`No model matches ${opt.models}; have: ${[...drafts.keys()].join(" | ")}`);

  const excerptMs = Math.max(...cues.map((c) => c.endMs)) + EXCERPT_TAIL_MS;
  const out = opt.out ?? join(ROOT, "renders", basename(opt.results[0]).replace(/\.json$/, ""));
  const tmp = join(out, ".work");
  mkdirSync(tmp, { recursive: true });

  console.log(`${clip.title}: first ${clock(excerptMs)}, ${cues.length} gaps, ${models.length} model(s). Output: ${out}`);
  const original = join(out, "original.wav");
  ff(["-i", video, "-t", secs(excerptMs), "-vn", ...WAV24, original], "Original stem");
  const orig = measure(original);
  const stereo = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", original]).stdout.toString().trim() !== "1";

  const notes: string[] = [`# ${clip.title}: voiced descriptions, first ${clock(excerptMs)}`, "",
    "Voice: Kokoro `af_heart` (free scratch voice), silence trimmed. Mix: the owner's chain (roadmap item 22), settings in `scripts/golden-render.ts`.",
    `Original programme: ${describe(orig)}${stereo ? "" : " (mono: mid/side skipped)"}. All files start at 0:00.`, ""];

  for (const model of models) {
    const name = slug(model);
    const lines: Array<{ startMs: number; endMs: number; wav: string; text: string }> = [];
    notes.push(`## ${model}`, "", "| Gap | Line | Spoken | Fits | Speed-up | Fades |", "|---|---|---|---|---|---|");
    for (const c of cues) {
      const d = drafts.get(model)!.get(c.cue);
      if (!d?.text) { notes.push(`| ${clock(c.startMs)} | _(no draft${d?.error ? ": failed" : ""})_ | | | | |`); continue; }
      const audio = await renderLine(d.text, { gapMs: c.endMs - c.startMs, voice: opt.voice });
      const raw = join(tmp, `${name}-${c.cue}.raw.wav`);
      writeFileSync(raw, audio.wav);
      // 33 ms fade only on a harsh edge; otherwise the clip is untouched.
      const harsh = harshEdges(audio.wav);
      const wav = join(tmp, `${name}-${c.cue}.wav`);
      const fades = [harsh.start && `afade=t=in:d=${MIX.clipFade.ms / 1000}`,
        harsh.end && `afade=t=out:st=${((audio.durationMs - MIX.clipFade.ms) / 1000).toFixed(3)}:d=${MIX.clipFade.ms / 1000}`].filter(Boolean);
      if (fades.length) ff(["-i", raw, "-af", fades.join(","), wav], "Clip fade");
      else writeFileSync(wav, audio.wav);
      lines.push({ startMs: c.startMs, endMs: c.startMs + audio.durationMs, wav, text: d.text });
      const fit = audio.fits ? "yes" : `over by ${(audio.overByMs / 1000).toFixed(2)} s, cut ~${audio.charsToCut} chars`;
      const fadeNote = [harsh.start && "in", harsh.end && "out"].filter(Boolean).join(", ") || "bypassed";
      notes.push(`| ${clock(c.startMs)}–${clock(c.endMs)} | ${d.text} | ${(audio.durationMs / 1000).toFixed(2)} s | ${fit} | ${(audio.speed * audio.stretch).toFixed(2)}× | ${fadeNote} |`);
      console.log(`  ${model} cue ${c.cue}: ${(audio.durationMs / 1000).toFixed(2)} s, ${audio.fits ? "fits" : "OVERRUNS"}, fades ${fadeNote}`);
    }

    // 1. Raw voice stem: each clip at its gap start, silence elsewhere.
    const adRaw = join(out, `${name}.ad-raw.wav`);
    const placed = lines.map((l, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=mono,adelay=${l.startMs}:all=1[l${i}]`);
    const sum = lines.length
      ? `${placed.join(";")};${lines.map((_, i) => `[l${i}]`).join("")}amix=inputs=${lines.length}:normalize=0:dropout_transition=0,apad,atrim=0:${secs(excerptMs)}[ad]`
      : `anullsrc=r=48000:cl=mono,atrim=0:${secs(excerptMs)}[ad]`;
    writeFileSync(join(tmp, `${name}.place.filter`), sum);
    ff([...lines.flatMap((l) => ["-i", l.wav]), "-filter_complex_script", join(tmp, `${name}.place.filter`), "-map", "[ad]", ...WAV24, adRaw], "Voice placement");

    // 2. Voice bus: high-pass → EQ → de-esser → compressor, then level against the programme.
    const v = MIX.voice;
    const chain = [
      `highpass=f=${v.highpassHz}:poles=2`,
      ...v.eq.map((b) => `equalizer=f=${b.hz}:t=o:w=${b.widthOct}:g=${b.db}`),
      `deesser=i=${v.deesser.intensity}:m=${v.deesser.maxReduction}:f=${v.deesser.freq}`,
      `acompressor=threshold=${lin(v.compressor.thresholdDb)}:ratio=${v.compressor.ratio}:attack=${v.compressor.attackMs}:release=${v.compressor.releaseMs}:knee=${Math.pow(10, v.compressor.kneeDb / 20).toFixed(3)}`,
    ].join(",");
    const busPre = join(tmp, `${name}.bus-pre.wav`);
    ff(["-i", adRaw, "-af", chain, ...WAV24, busPre], "Voice bus");
    const gain = orig.lufs + v.vsProgrammeLu - measure(busPre).lufs;
    const ad = join(out, `${name}.ad.wav`);
    ff(["-i", busPre, "-af", `volume=${gain.toFixed(2)}dB`, ...WAV24, ad], "Voice level");

    // 3. Programme: mid/side touch (stereo only), then ducked by the voice bus.
    const d = MIX.duck;
    const programme = join(out, `${name}.programme.wav`);
    writeFileSync(join(tmp, `${name}.duck.filter`),
      `[0:a]${stereo ? `stereotools=mlev=${MIX.programme.midLevel}` : "anull"}[prog];` +
      `[1:a]pan=${stereo ? "stereo|c0=c0|c1=c0" : "mono|c0=c0"}[key];` +
      `[prog][key]sidechaincompress=threshold=${lin(d.thresholdDb)}:ratio=${d.ratio}:attack=${d.attackMs}:release=${d.releaseMs}[out]`);
    ff(["-i", original, "-i", ad, "-filter_complex_script", join(tmp, `${name}.duck.filter`), "-map", "[out]", ...WAV24, programme], "Duck");

    // 4. Master: programme + centred voice, then loudness to delivery level.
    const sumWav = join(tmp, `${name}.sum.wav`);
    writeFileSync(join(tmp, `${name}.sum.filter`),
      `[1:a]pan=${stereo ? "stereo|c0=c0|c1=c0" : "mono|c0=c0"}[vo];[0:a][vo]amix=inputs=2:normalize=0:duration=first[out]`);
    ff(["-i", programme, "-i", ad, "-filter_complex_script", join(tmp, `${name}.sum.filter`), "-map", "[out]", ...WAV24, sumWav], "Sum");
    const mix = join(out, `${name}.mix.wav`);
    master(sumWav, mix);

    // Video: excerpt + mix + description text as a switchable subtitle track.
    const srt = join(tmp, `${name}.srt`);
    const ts = (ms: number) => `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
    writeFileSync(srt, lines.map((l, i) => `${i + 1}\n${ts(l.startMs)} --> ${ts(l.endMs)}\n[AD] ${l.text}\n`).join("\n"));
    ff(["-i", video, "-i", mix, "-i", srt, "-t", secs(excerptMs), "-map", "0:v", "-map", "1:a", "-map", "2:s",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
      "-metadata:s:s:0", "title=Audio description text", "-movflags", "+faststart", join(out, `${name}.mp4`)], "Video");

    const m = measure(mix);
    notes.push("", `Voice bus set to ${describe(measure(ad))} (gain ${gain >= 0 ? "+" : ""}${gain.toFixed(1)} dB). Final mix: ${describe(m)} (target ${MIX.master.lufs} LUFS / ${MIX.master.truePeakDb} dBTP).`, "");
    console.log(`  ${model}: final mix ${describe(m)}`);
  }

  notes.push("Film: Elephants Dream, (c) 2006 Netherlands Media Art Institute / Blender Foundation, CC BY 2.5, https://orange.blender.org");
  writeFileSync(join(out, "lines.md"), notes.join("\n") + "\n");
  console.log(`Done: ${join(out, "lines.md")}`);
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
