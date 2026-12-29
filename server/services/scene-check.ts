/** Read-only inspection of one saved AD line. No model requests, frame files or script edits. */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { sceneEvidence, type SceneEvidence } from "@shared/cue-evidence";
import { AFTER_HIT_MS } from "@shared/moments";
import { CUT_SCENE_SCORE, findHits } from "./moments";
import { speechRanges, speechScores } from "./speech-onsets";
import { trackTakeOf } from "./take-audio";
import { storage } from "../storage";

const run = promisify(execFile);
const PIXELS = 96 * 54;
const STEP = 50;
type Range = { startMs: number; endMs: number };
type Protection = SceneEvidence["protected"][number];
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 24);

export async function cueSnapshot(fileId: number, segmentId: number) {
  const file = await storage.getFile(fileId);
  if (!file) return null;
  const rows = await storage.getScriptSegments(fileId);
  const row = rows.find(r => r.id === segmentId && r.type === "ad");
  if (!row) return null;
  // A locked take can be older than the most recent page of the take list.
  const take = trackTakeOf(row, (await storage.listFileTakes(fileId)).filter(t => t.segmentId === segmentId));
  const dialogue = rows.filter(r => r.type === "dialog").map(({ startMs, endMs }) => ({ startMs, endMs }));
  const gap = { startMs: row.startMs, endMs: row.endMs };
  const durationMs = Math.round(Number((file.metadata as { duration?: number })?.duration) * 1000);
  const projectRef = hash([file.id, file.createdAt, file.s3Key, file.fileName]);
  const revision = hash([projectRef, file.ownerId, file.size, durationMs, file.frameRate, file.startTimecode,
    row.id, gap, row.description, row.reviewStatus, row.lockedTakeId, take?.id, take?.durationMs, dialogue]);
  return { file, dialogue, input: {
    projectRef, revision, segmentId, gap, durationMs,
    ...(take && take.durationMs > 0 ? { take: { startMs: gap.startMs, durationMs: take.durationMs } } : {}),
  } };
}

async function decode(path: string, range: Range, audio: boolean) {
  const seconds = (ms: number) => (ms / 1000).toFixed(3);
  const args = audio
    ? ["-map", "0:a:0", "-ac", "1", "-af", "aresample=16000:async=1:first_pts=0", "-f", "s16le"]
    : ["-map", "0:v:0", "-vf", "scale=96:54,format=gray," +
        // Evaluate scene on every frame, even between the regular samples.
        `select='gt(scene,${CUT_SCENE_SCORE})+isnan(prev_selected_t)+gte(t-prev_selected_t,0.24)',` +
        "metadata=mode=print:key=lavfi.scene_score", "-fps_mode", "passthrough", "-f", "rawvideo"];
  return run(process.env.FFMPEG_PATH || "ffmpeg", [
    "-hide_banner", "-nostats", "-nostdin", "-threads", "2", "-filter_threads", "1",
    "-ss", seconds(range.startMs), "-t", seconds(range.endMs - range.startMs), "-i", path, ...args, "pipe:1",
  ], { encoding: "buffer", timeout: 30_000, killSignal: "SIGKILL", maxBuffer: 12 * 1024 * 1024 });
}

function pictures(raw: Buffer, log: string, scan: Range) {
  const stamps = Array.from(log.matchAll(/pts_time:([\d.]+)[^\n]*\n[^\n]*lavfi\.scene_score=([\d.]+)/g));
  if (!stamps.length || stamps.length * PIXELS !== raw.length) throw new Error("Missing frame times");
  const events: SceneEvidence["events"] = [];
  let lastChange = -Infinity;
  for (let i = 1; i < stamps.length; i++) {
    const startMs = scan.startMs + Math.round(Number(stamps[i][1]) * 1000);
    if (startMs >= scan.endMs) break;
    const cut = Number(stamps[i][2]) >= CUT_SCENE_SCORE;
    if (!cut) {
      // Suppress codec noise and repeated markers for continuous motion.
      if (startMs - lastChange < 750) continue;
      let changed = 0;
      for (let j = i * PIXELS; j < (i + 1) * PIXELS; j++) {
        if (Math.abs(raw[j] - raw[j - PIXELS]) >= 24) changed++;
      }
      if (changed / PIXELS < 0.02) continue;
    }
    const next = stamps[i + 1];
    const endMs = Math.min(scan.endMs, startMs + 250, next ? scan.startMs + Math.round(Number(next[1]) * 1000) : scan.endMs);
    if (endMs <= startMs) continue;
    events.push({ eventId: `frame-${startMs}`, kind: cut ? "cut" : "picture_change",
      evidence: "uncertain", startMs, endMs });
    lastChange = startMs;
  }
  return events;
}

function levelsOf(pcm: Buffer) {
  const levels: number[] = [];
  for (let i = 0; i < pcm.length; i += STEP * 32) {
    let power = 0;
    const end = Math.min(pcm.length, i + STEP * 32);
    for (let j = i; j < end; j += 2) power += (pcm.readInt16LE(j) / 32768) ** 2;
    levels.push(10 * Math.log10(Math.max(1e-12, power * 2 / (end - i))));
  }
  return levels;
}

/** Follow each transient down to its local background. Keep at least the editor's normal hold. */
export function soundRanges(levels: number[]): Range[] {
  const ranges: Range[] = [];
  let tail = -1;
  for (const startMs of findHits(levels, [], STEP, STEP).gaps) {
    if (startMs < tail) continue;
    const i = startMs / STEP;
    const before = levels.slice(Math.max(0, i - 20), i).sort((a, b) => a - b);
    const threshold = Math.max(before[Math.floor(before.length / 2)] + 4, levels[i] - 24);
    let j = i + 1;
    while (j < levels.length && levels[j] > threshold) j++;
    tail = j * STEP;
    const endMs = Math.max(tail, startMs + AFTER_HIT_MS);
    const prev = ranges.at(-1);
    if (prev && startMs <= prev.endMs) prev.endMs = Math.max(prev.endMs, endMs);
    else ranges.push({ startMs, endMs });
  }
  return ranges;
}

type Snapshot = NonNullable<Awaited<ReturnType<typeof cueSnapshot>>>;
export async function analyzeScene({ input, dialogue }: Pick<Snapshot, "input" | "dialogue">, media: string, stem?: string | null) {
  const { gap } = input;
  // Limit each explicit inspection. Never suggest a window in an unread tail.
  const scan = { startMs: Math.max(0, gap.startMs - 4000), endMs: Math.min(gap.endMs, gap.startMs + 60_000) };
  const picture = await decode(media, scan, false);
  const events = pictures(picture.stdout, picture.stderr.toString(), scan);
  const { stdout: pcm } = await decode(media, scan, true);
  const heardMs = Math.floor(pcm.length / 32);
  if (!heardMs) throw new Error("No programme sound");
  const protections: Protection[] = [];
  const protect = (r: Range, reason: Protection["reason"], source: Protection["source"]) => {
    const startMs = Math.max(r.startMs, scan.startMs);
    const endMs = Math.min(r.endMs, gap.endMs);
    if (endMs > startMs) protections.push({ startMs, endMs, reason, source });
  };
  for (const d of dialogue) protect(d, "speech", "script");
  const offset = (r: Range) => ({ startMs: r.startMs + scan.startMs, endMs: r.endMs + scan.startMs });
  for (const r of soundRanges(levelsOf(pcm))) protect(offset(r), "sound", "levels");
  protect({ startMs: Math.min(scan.endMs, scan.startMs + heardMs), endMs: gap.endMs }, "uncertain", "unread");

  let voice = pcm;
  if (stem) {
    const isolated = await decode(stem, scan, true).catch(() => null);
    if (isolated && isolated.stdout.length >= pcm.length - 1024) voice = isolated.stdout;
  }
  const scores = await speechScores([voice]).catch(() => null);
  const speechSource = !scores?.length ? "unavailable" : voice === pcm ? "programme" : "dialogue";
  // Speech detector boundaries are estimates. Pad them without moving the original captions.
  for (const r of speechRanges(scores ?? [])) {
    protect(offset({ startMs: r.startMs - 96, endMs: r.endMs + 128 }), "speech", "detector");
  }
  return sceneEvidence.parse({
    ...input, schemaVersion: "1.1", timeBasis: "source-ms", speechSource,
    scan, events, protected: protections.sort((a, b) => a.startMs - b.startMs),
  });
}
