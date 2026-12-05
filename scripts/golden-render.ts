/**
 * Voices a golden-set run and mixes it into something to watch and to load
 * in a DAW. A preview of Phase 3, not the app's final mix (item 22).
 *
 *   npm run golden:render -- --results <file.json>[,<file.json>] [--models haiku,opus,window]
 *                            [--voice af_heart] [--duck 9] [--out <dir>]
 *
 * For each model: every draft is voiced with the app's own voice module
 * (Kokoro, free, same speed-up/stretch rules as the editor; text never
 * changed) and placed at the start of its gap. Writes, per model:
 *   <model>.mp4      the film excerpt with the descriptions mixed in, plus the
 *                    description text as a subtitle track you can switch on
 *   <model>.ad.wav   the descriptions alone (48 kHz, 24-bit, mono), full length
 *   <model>.mix.wav  the mixed programme (48 kHz, 24-bit, stereo)
 * and once: original.wav (the untouched programme audio) and lines.md.
 * All stems start at 0:00 of the excerpt, so they line up in a DAW.
 *
 * Mix: the programme is lowered by --duck dB (default 9, inside the
 * roadmap's -6 to -12 dB range) for each line, with short fades. Loudness
 * is measured and reported against -23 LUFS / -1 dBTP, not corrected.
 */
import { spawnSync } from "child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { basename, dirname, join } from "path";
import { fileURLToPath } from "url";
import { renderLine } from "../server/services/tts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "golden");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const LEAD_IN_MS = 250; // duck fade-in before a line
const TAIL_MS = 400; // duck fade-out after a line
const EXCERPT_TAIL_MS = 3000; // keep this much after the last gap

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
    duckDb: Number(val("--duck") ?? 9),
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
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;

/** Gain curve for the programme: 1 normally, dipping to `floor` around each line. */
function duckExpression(spans: Array<{ startMs: number; endMs: number }>, floor: number): string {
  const lead = LEAD_IN_MS / 1000, tail = TAIL_MS / 1000;
  const parts = spans.map(({ startMs, endMs }) => {
    const s = startMs / 1000, e = endMs / 1000;
    return `clip((t-${(s - lead).toFixed(3)})/${lead},0,1)*clip((${(e + tail).toFixed(3)}-t)/${tail},0,1)`;
  });
  const depth = parts.reduce((acc, p) => (acc ? `max(${acc},${p})` : p), "");
  return depth ? `1-${(1 - floor).toFixed(4)}*${depth}` : "1";
}

function loudness(wav: string): string {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-nostats", "-i", wav, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const log = r.stderr.toString();
  const summary = log.slice(log.lastIndexOf("Summary:"));
  const lufs = summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1];
  const tp = summary.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1];
  return `${lufs ?? "?"} LUFS integrated, ${tp ?? "?"} dBTP true peak (target -23 LUFS / -1 dBTP)`;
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
  const cues = runs[0].results.map((r) => ({ cue: r.cue, startMs: r.startMs, endMs: r.endMs, reference: r.reference }));
  const drafts = new Map<string, Map<number, Draft>>();
  for (const run of runs) for (const r of run.results) for (const [key, d] of Object.entries(r.drafts)) {
    if (!drafts.has(key)) drafts.set(key, new Map());
    drafts.get(key)!.set(r.cue, d);
  }
  const models = [...drafts.keys()].filter((k) => !opt.models || opt.models.some((m) => k.toLowerCase().includes(m)));
  if (!models.length) throw new Error(`No model matches ${opt.models}; have: ${[...drafts.keys()].join(" | ")}`);

  const excerptMs = Math.max(...cues.map((c) => c.endMs)) + EXCERPT_TAIL_MS;
  const out = opt.out ?? join(ROOT, "renders", basename(opt.results[0]).replace(/\.json$/, ""));
  const tmp = join(out, ".lines");
  mkdirSync(tmp, { recursive: true });

  console.log(`${clip.title}: first ${clock(excerptMs)}, ${cues.length} gaps, ${models.length} model(s). Output: ${out}`);
  ff(["-i", video, "-t", secs(excerptMs), "-vn", "-ar", "48000", "-c:a", "pcm_s24le", join(out, "original.wav")], "Original stem");

  const notes: string[] = [`# ${clip.title}: voiced descriptions, first ${clock(excerptMs)}`, "",
    `Voice: Kokoro (free scratch voice). Programme lowered ${opt.duckDb} dB under each line. All stems start at 0:00.`, ""];
  const floor = Math.pow(10, -opt.duckDb / 20);

  for (const model of models) {
    const name = slug(model);
    const lines: Array<{ cue: number; startMs: number; endMs: number; wav: string; text: string }> = [];
    notes.push(`## ${model}`, "", "| Gap | Line | Spoken | Fits | Speed-up |", "|---|---|---|---|---|");
    for (const c of cues) {
      const d = drafts.get(model)!.get(c.cue);
      if (!d?.text) {
        notes.push(`| ${clock(c.startMs)} | _(no draft${d?.error ? ": failed" : ""})_ | | | |`);
        continue;
      }
      const audio = await renderLine(d.text, { gapMs: c.endMs - c.startMs, voice: opt.voice });
      const wav = join(tmp, `${name}-${c.cue}.wav`);
      writeFileSync(wav, audio.wav);
      lines.push({ cue: c.cue, startMs: c.startMs, endMs: c.startMs + audio.durationMs, wav, text: d.text });
      const fit = audio.fits ? "yes" : `over by ${(audio.overByMs / 1000).toFixed(1)} s, cut ~${audio.charsToCut} chars`;
      notes.push(`| ${clock(c.startMs)}–${clock(c.endMs)} | ${d.text} | ${(audio.durationMs / 1000).toFixed(2)} s | ${fit} | ${(audio.speed * audio.stretch).toFixed(2)}× |`);
      console.log(`  ${model} cue ${c.cue}: ${(audio.durationMs / 1000).toFixed(2)} s, ${audio.fits ? "fits" : "OVERRUNS"}`);
    }
    notes.push("");

    // Description stem: each line at its gap start, silence elsewhere.
    const adWav = join(out, `${name}.ad.wav`);
    const inputs = lines.flatMap((l) => ["-i", l.wav]);
    const placed = lines.map((l, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=mono,adelay=${l.startMs}:all=1[l${i}]`);
    const mix = lines.length
      ? `${placed.join(";")};${lines.map((_, i) => `[l${i}]`).join("")}amix=inputs=${lines.length}:normalize=0:dropout_transition=0,apad,atrim=0:${secs(excerptMs)}[ad]`
      : `anullsrc=r=48000:cl=mono,atrim=0:${secs(excerptMs)}[ad]`;
    const script = join(tmp, `${name}.ad.filter`);
    writeFileSync(script, mix);
    ff([...inputs, "-filter_complex_script", script, "-map", "[ad]", "-ar", "48000", "-c:a", "pcm_s24le", adWav], "Description stem");

    // Mix: programme ducked under each line, plus the descriptions in both channels.
    const mixWav = join(out, `${name}.mix.wav`);
    const mixScript = join(tmp, `${name}.mix.filter`);
    writeFileSync(mixScript,
      `[0:a]volume='${duckExpression(lines, floor)}':eval=frame[prog];` +
      `[1:a]pan=stereo|c0=c0|c1=c0[desc];` +
      `[prog][desc]amix=inputs=2:normalize=0:duration=first[out]`);
    ff(["-i", join(out, "original.wav"), "-i", adWav, "-filter_complex_script", mixScript, "-map", "[out]", "-c:a", "pcm_s24le", mixWav], "Mix");

    // Video: excerpt + mix + description text as a switchable subtitle track.
    const srt = join(tmp, `${name}.srt`);
    const ts = (ms: number) => `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
    writeFileSync(srt, lines.map((l, i) => `${i + 1}\n${ts(l.startMs)} --> ${ts(l.endMs)}\n[AD] ${l.text}\n`).join("\n"));
    ff(["-i", video, "-i", mixWav, "-i", srt, "-t", secs(excerptMs), "-map", "0:v", "-map", "1:a", "-map", "2:s",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
      "-metadata:s:s:0", "title=Audio description text", "-movflags", "+faststart", join(out, `${name}.mp4`)], "Video");

    const loud = loudness(mixWav);
    notes.push(`Mix loudness: ${loud}.`, "");
    console.log(`  ${model}: ${name}.mp4, ${name}.ad.wav, ${name}.mix.wav — ${loud}`);
  }

  notes.push(`Original programme: ${loudness(join(out, "original.wav"))}.`, "",
    "Film: Elephants Dream, (c) 2006 Netherlands Media Art Institute / Blender Foundation, CC BY 2.5, https://orange.blender.org");
  writeFileSync(join(out, "lines.md"), notes.join("\n") + "\n");
  console.log(`Done: ${join(out, "lines.md")}`);
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
