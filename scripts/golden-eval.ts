/**
 * Golden-set scoring. See golden/README.md.
 *
 *   npm run golden                     dry run: plan and estimated cost (spends nothing)
 *   npm run golden -- --yes            draft with each model and score
 *   options: --clip <id>  --limit <n>  --models fast,best  --judge
 *
 * Drafts use the same prompt, frames and cast as the app; nothing is saved
 * to any project. Results go to golden/results/.
 */
import { createHash } from "crypto";
import { spawnSync } from "child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import type { Character } from "@shared/characters";
import type { ScriptSegment } from "@shared/schema";
import { parseCues, type Cue } from "@shared/subtitles";
import { AI_MODELS, estimateCostUsd, type ClaudeTier } from "../server/config/ai-models";
import { ClaudeDescriber } from "../server/services/describers/claude-describer";
import { framesForGap, type GapFrame } from "../server/services/frames";
import { buildPrompt } from "../server/services/gap-describer";
import { ESTIMATE, judgePrompt, parseJudge, scoreDraft, type DraftScore } from "../server/golden/score";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "golden");
const CACHE = join(ROOT, ".cache");
const RESULTS = join(ROOT, "results");

interface Clip {
  id: string;
  title: string;
  video: { url?: string; path?: string; sha256?: string; durationMs: number };
  credits: string[];
  reference: string;
  audience?: "general" | "children";
  skipCues?: number[];
  cast?: Character[];
}

interface Result {
  cue: number;
  startMs: number;
  endMs: number;
  reference: string;
  drafts: Record<string, { model: string; text: string; score: DraftScore; costUsd: number | null; judge?: { score: number; reason: string } | null; error?: string }>;
}

function args() {
  const a = process.argv.slice(2);
  const val = (flag: string) => { const i = a.indexOf(flag); return i >= 0 ? a[i + 1] : undefined; };
  return {
    yes: a.includes("--yes"),
    judge: a.includes("--judge"),
    clip: val("--clip"),
    limit: val("--limit") ? Number(val("--limit")) : undefined,
    tiers: (val("--models") ?? "fast,best").split(",").map((t) => t.trim()) as ClaudeTier[],
  };
}

const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

function sha256(path: string) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

async function ensureVideo(clip: Clip): Promise<string> {
  if (clip.video.path) return clip.video.path;
  mkdirSync(CACHE, { recursive: true });
  const path = join(CACHE, `${clip.id}${clip.video.url!.match(/\.\w+$/)?.[0] ?? ".mp4"}`);
  if (!existsSync(path)) {
    console.log(`Downloading ${clip.title} video…`);
    const res = await fetch(clip.video.url!);
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  if (clip.video.sha256 && sha256(path) !== clip.video.sha256) throw new Error(`${path} does not match its fingerprint; delete it and retry.`);
  return path;
}

/** Dialogue lines for prompt context, transcribed once with Whisper and cached. */
async function ensureDialogue(clip: Clip, video: string): Promise<Array<{ start: number; end: number; text: string }>> {
  const path = join(CACHE, `${clip.id}.dialogue.json`);
  if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8"));
  const audio = join(CACHE, `${clip.id}.mp3`);
  const ff = spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-y", "-loglevel", "error", "-i", video, "-vn", "-ac", "1", "-b:a", "48k", audio]);
  if (ff.status !== 0) throw new Error(`Could not extract audio: ${ff.stderr.toString()}`);
  console.log("Transcribing dialogue with Whisper (once per clip)…");
  const { transcribeWithWhisper } = await import("../server/services/openai");
  const t = await transcribeWithWhisper(audio);
  const lines = t.segments.map((s) => ({ start: s.start, end: s.end, text: s.text.trim() })).filter((s) => s.text);
  writeFileSync(path, JSON.stringify(lines, null, 2));
  return lines;
}

/** In-memory script rows (dialogue + this cue's slot), shaped like the app's. */
function rowsFor(dialogue: Array<{ start: number; end: number; text: string }>, cue: Cue): { rows: ScriptSegment[]; slot: ScriptSegment } {
  const base = { fileId: 0, emotion: "neutral", thumbnail: null, voice: null, confidence: null, createdAt: new Date(), updatedAt: new Date() };
  const dialog = dialogue.map((d, i) => ({
    ...base, id: i + 1, type: "dialog", startMs: Math.round(d.start * 1000), endMs: Math.round(d.end * 1000),
    originalText: d.text, description: "", speaker: null, order: 0,
  })) as ScriptSegment[];
  const slot = { ...base, id: -cue.index, type: "ad", startMs: cue.startMs, endMs: cue.endMs, originalText: "", description: "", speaker: null, order: 0 } as ScriptSegment;
  const rows = [...dialog, slot].sort((a, b) => a.startMs - b.startMs).map((r, order) => ({ ...r, order }));
  return { rows, slot: rows.find((r) => r.id === slot.id)! };
}

async function main() {
  const opt = args();
  const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8")) as { clips: Clip[] };
  const clips = manifest.clips.filter((c) => !opt.clip || c.id === opt.clip);
  if (!clips.length) throw new Error(`No clip "${opt.clip}" in golden/manifest.json`);
  const models = opt.tiers.map((t) => AI_MODELS.claudeFor(t));

  for (const clip of clips) {
    const allCues = parseCues(readFileSync(join(ROOT, clip.reference), "utf8")).filter((c) => !(clip.skipCues ?? []).includes(c.index));
    const cues = allCues.slice(0, opt.limit);

    // Plan and estimate.
    console.log(`\n${clip.title}: ${cues.length} description gaps × ${models.length} model(s): ${models.join(", ")}`);
    let total = 0;
    for (const m of models) {
      const per = estimateCostUsd(m, ESTIMATE.inputTokensPerGap, ESTIMATE.outputTokensPerGap) ?? 0;
      console.log(`  ${m}: about ${usd(per * cues.length)}`);
      total += per * cues.length;
    }
    if (opt.judge) {
      const j = (estimateCostUsd(AI_MODELS.judge, ESTIMATE.judgeInputTokens, ESTIMATE.judgeOutputTokens) ?? 0) * cues.length * models.length;
      console.log(`  judge ${AI_MODELS.judge}: about ${usd(j)}`);
      total += j;
    }
    if (!existsSync(join(CACHE, `${clip.id}.dialogue.json`))) {
      const w = (clip.video.durationMs / 60000) * 0.006;
      console.log(`  one-time dialogue transcription (Whisper): about ${usd(w)}`);
      total += w;
    }
    console.log(`  estimated total: ${usd(total)} (rough; real costs are logged)`);
    if (!opt.yes) { console.log("Dry run. Add --yes to run it."); continue; }

    const video = await ensureVideo(clip);
    const dialogue = await ensureDialogue(clip, video);
    const describer = new ClaudeDescriber();
    const results: Result[] = [];
    let spent = 0;

    for (const cue of cues) {
      const { rows, slot } = rowsFor(dialogue, cue);
      const gapSeconds = (cue.endMs - cue.startMs) / 1000;
      const { system, text } = buildPrompt(rows, slot, gapSeconds, clip.audience, clip.cast ?? []);
      let frames: GapFrame[] = [];
      try {
        frames = await framesForGap(video, cue.startMs, cue.endMs, clip.video.durationMs);
      } catch (e) {
        console.warn(`cue ${cue.index}: frames failed`, e);
      }
      const r: Result = { cue: cue.index, startMs: cue.startMs, endMs: cue.endMs, reference: cue.text, drafts: {} };
      for (const model of models) {
        try {
          const out = await describer.describe({
            system, text, model,
            frames: frames.map((f) => ({ label: `Frame at ${(f.ms / 1000).toFixed(1)}s (${f.role})`, jpeg: f.jpeg })),
          });
          const costUsd = estimateCostUsd(out.model, out.inputTokens, out.outputTokens);
          spent += costUsd ?? 0;
          const entry: Result["drafts"][string] = { model: out.model, text: out.text, score: scoreDraft(out.text, cue.text, cue.endMs - cue.startMs, clip.audience), costUsd };
          if (opt.judge) {
            const jp = judgePrompt(cue.text, out.text, gapSeconds);
            const j = await describer.describe({ ...jp, frames: [], model: AI_MODELS.judge, maxTokens: 2000 });
            spent += estimateCostUsd(j.model, j.inputTokens, j.outputTokens) ?? 0;
            entry.judge = parseJudge(j.text);
          }
          r.drafts[model] = entry;
        } catch (e) {
          r.drafts[model] = { model, text: "", score: scoreDraft("", cue.text, cue.endMs - cue.startMs), costUsd: null, error: e instanceof Error ? e.message : String(e) };
        }
      }
      results.push(r);
      console.log(`cue ${cue.index} (${clock(cue.startMs)}) done; spent so far ${usd(spent)}`);
    }

    mkdirSync(RESULTS, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const base = join(RESULTS, `${stamp}-${clip.id}`);
    writeFileSync(`${base}.json`, JSON.stringify({ clip: clip.id, models, judge: opt.judge ? AI_MODELS.judge : null, spentUsd: spent, results }, null, 2));
    writeFileSync(`${base}.md`, report(clip, models, results, spent, opt.judge, allCues.length));
    console.log(`\nReport: ${base}.md`);
  }
}

/**
 * Readable report. "Cost per programme hour" scales the cost per gap by how
 * many description gaps the clip has per hour, so a --limit trial still
 * gives a fair hourly figure.
 */
export function report(clip: Clip, models: string[], results: Result[], spent: number, judged: boolean, totalGaps: number): string {
  const hours = clip.video.durationMs / 3_600_000;
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const lines = [
    `# Golden set: ${clip.title}`,
    "",
    `${results.length} description gaps. Total spent: ${usd(spent)}.`,
    "",
    "| Model | Drafted | Fits the gap | Style errors (avg) | Style warnings (avg) | Overlap with reference | " + (judged ? "Judge (1–5) | " : "") + "Cost | Cost per programme hour |",
    "|---|---|---|---|---|---|" + (judged ? "---|" : "") + "---|---|",
  ];
  for (const m of models) {
    const ok = results.map((r) => r.drafts[m]).filter((d) => d && !d.error);
    const cost = ok.reduce((a, d) => a + (d.costUsd ?? 0), 0);
    const judgeScores = ok.map((d) => d.judge?.score).filter((s): s is number => typeof s === "number");
    lines.push(
      `| ${m} | ${ok.length}/${results.length} | ${Math.round(avg(ok.map((d) => (d.score.fits ? 1 : 0))) * 100)}% | ` +
        `${avg(ok.map((d) => d.score.styleErrors)).toFixed(2)} | ${avg(ok.map((d) => d.score.styleWarnings)).toFixed(2)} | ` +
        `${Math.round(avg(ok.map((d) => d.score.overlap)) * 100)}% | ` +
        (judged ? `${judgeScores.length ? avg(judgeScores).toFixed(2) : "n/a"} | ` : "") +
        `${usd(cost)} | ${usd(ok.length && hours ? (cost / ok.length) * (totalGaps / hours) : 0)} |`,
    );
  }
  lines.push("", "Overlap is rough: a draft can be good while using different words. The judge, when used, is a third model.", "", "## Line by line", "");
  for (const r of results) {
    lines.push(`### ${clock(r.startMs)}–${clock(r.endMs)} (cue ${r.cue})`, "", `**Reference:** ${r.reference}`, "");
    for (const m of models) {
      const d = r.drafts[m];
      if (!d) continue;
      const tags = d.error
        ? `error: ${d.error}`
        : `${d.score.chars}/${d.score.maxChars} chars${d.score.fits ? "" : " (too long)"}, overlap ${Math.round(d.score.overlap * 100)}%` +
          (d.judge ? `, judge ${d.judge.score}: ${d.judge.reason}` : "") +
          (d.score.notes.length ? `; notes: ${d.score.notes.join("; ")}` : "");
      lines.push(`- **${m}:** ${d.text || "(none)"} _(${tags})_`);
    }
    lines.push("");
  }
  lines.push("## Credits", "", ...clip.credits.map((c) => `- ${c}`), "");
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
