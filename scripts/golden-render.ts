/**
 * Voices a golden-set run and mixes it into something to watch and to load
 * in a DAW, with the app's own voice module and mix engine
 * (server/services/mix.ts; settings in server/config/mix.ts).
 *
 *   npm run golden:render -- --results <file.json>[,<file.json>] [--models haiku,opus,window]
 *                            [--voice af_heart] [--out <dir>]
 *
 * Writes, per model:
 *   <model>.mp4            film excerpt with the final mix, plus the
 *                          description text as a switchable subtitle track
 *   <model>.ad-raw.wav     voice clips only, before the voice bus (mono)
 *   <model>.ad.wav         the processed voice bus (mono)
 *   <model>.programme.wav  the programme after M/S and ducking
 *   <model>.mix.wav        the mastered mix
 * and once: original.wav (untouched programme audio) and lines.md.
 * All files are 48 kHz / 24-bit and start at 0:00 so they line up in a DAW.
 */
import { spawnSync } from "child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { basename, dirname, join } from "path";
import { fileURLToPath } from "url";
import { renderLine } from "../server/services/tts";
import { MIX } from "../server/config/mix";
import { mixProgramme, type Loudness } from "../server/services/mix";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "golden");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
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
const WAV24 = ["-ar", "48000", "-c:a", "pcm_s24le"];

const describe = (m: Loudness) => `${m.lufs.toFixed(1)} LUFS, ${m.truePeakDb.toFixed(1)} dBTP`;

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
  const notes: string[] = [`# ${clip.title}: voiced descriptions, first ${clock(excerptMs)}`, "",
    "Voice: Kokoro (free scratch voice), silence trimmed. Mix: the app's mix engine (roadmap item 22), settings in `server/config/mix.ts`.",
    "All files start at 0:00.", ""];

  for (const model of models) {
    const name = slug(model);
    const voiced: Array<{ startMs: number; wav: Buffer; text: string; row: string }> = [];
    for (const c of cues) {
      const d = drafts.get(model)!.get(c.cue);
      if (!d?.text) { voiced.push({ startMs: c.startMs, wav: Buffer.alloc(0), text: "", row: `| ${clock(c.startMs)} | _(no draft${d?.error ? ": failed" : ""})_ | | | | |` }); continue; }
      const audio = await renderLine(d.text, { gapMs: c.endMs - c.startMs, voice: opt.voice });
      const fit = audio.fits ? "yes" : `over by ${(audio.overByMs / 1000).toFixed(2)} s, cut ~${audio.charsToCut} chars`;
      voiced.push({ startMs: c.startMs, wav: audio.wav, text: d.text,
        row: `| ${clock(c.startMs)}–${clock(c.endMs)} | ${d.text} | ${(audio.durationMs / 1000).toFixed(2)} s | ${fit} | ${(audio.speed * audio.stretch).toFixed(2)}× |` });
      console.log(`  ${model} cue ${c.cue}: ${(audio.durationMs / 1000).toFixed(2)} s, ${audio.fits ? "fits" : "OVERRUNS"}`);
    }
    const spoken = voiced.filter((v) => v.text);
    const result = await mixProgramme({ programmeAudio: original, lines: spoken, durationMs: excerptMs, outDir: out, name });
    const fadeOf = new Map(result.lines.map((l) => [l.startMs, [l.fadeIn && "in", l.fadeOut && "out"].filter(Boolean).join(", ") || "bypassed"]));
    notes.push(`## ${model}`, "", "| Gap | Line | Spoken | Fits | Speed-up | Fades |", "|---|---|---|---|---|---|",
      ...voiced.map((v) => (v.text ? `${v.row} ${fadeOf.get(v.startMs)} |` : v.row)));
    const lines = result.lines.map((l, i) => ({ ...l, text: spoken[i].text }));
    const mix = result.files.mix;

    // Video: excerpt + mix + description text as a switchable subtitle track.
    const srt = join(tmp, `${name}.srt`);
    const ts = (ms: number) => `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
    writeFileSync(srt, lines.map((l, i) => `${i + 1}\n${ts(l.startMs)} --> ${ts(l.endMs)}\n[AD] ${l.text}\n`).join("\n"));
    ff(["-i", video, "-i", mix, "-i", srt, "-t", secs(excerptMs), "-map", "0:v", "-map", "1:a", "-map", "2:s",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
      "-metadata:s:s:0", "title=Audio description text", "-movflags", "+faststart", join(out, `${name}.mp4`)], "Video");

    const L = result.loudness;
    notes.push("", `Programme ${describe(L.programme)}${result.stereo ? "" : " (mono: mid/side skipped)"}. Programme staged ${result.programmeGainDb >= 0 ? "+" : ""}${result.programmeGainDb.toFixed(1)} dB to the working level. Voice bus ${describe(L.voice)} (gain ${result.voiceGainDb >= 0 ? "+" : ""}${result.voiceGainDb.toFixed(1)} dB). Final mix: ${describe(L.mix)} (target ${MIX.master.lufs} LUFS / ${MIX.master.truePeakDb} dBTP).`, "");
    console.log(`  ${model}: final mix ${describe(L.mix)}`);
  }

  notes.push("Film: Elephants Dream, (c) 2006 Netherlands Media Art Institute / Blender Foundation, CC BY 2.5, https://orange.blender.org");
  writeFileSync(join(out, "lines.md"), notes.join("\n") + "\n");
  console.log(`Done: ${join(out, "lines.md")}`);
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
