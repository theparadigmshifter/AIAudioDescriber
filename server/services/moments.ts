/**
 * Moments in the film, for timing descriptions to the action (owner, Dec 6,
 * 2026; roadmap "AD voice-over tightened to the action", step 1):
 * - cuts: shot changes (ffmpeg's scene score on a small copy of the picture);
 * - sound hits: sudden loud moments in the original sound outside dialogue
 *   (a door slam, a hit, a music sting), from the loudness every 50 ms.
 * Free (ffmpeg only, no AI). Found once per video and kept in the file's
 * metadata; nothing is moved by itself: the editor offers them as chips.
 */
import { spawn } from "child_process";
import { storage } from "../storage";
import { localMediaPath } from "./media-store";
import { mediaStatus } from "@shared/media-retention";
import { getOrCreateScript } from "./script-store";

/** 2: sounds under dialogue kept too (owner, Dec 6, 2026: shown only with a toggle). */
export const MOMENTS_VERSION = 2;
/** How different two frames must be (0–1) to count as a cut. */
export const CUT_SCENE_SCORE = 0.3;
/** A sound hit: this much louder (dB) than the second before it… */
export const HIT_JUMP_DB = 9;
/** …and no quieter than this far below the film's loud moments (its 95th percentile). */
export const HIT_BELOW_LOUD_DB = 15;
/**
 * Under dialogue a sound must jump this much (dB) to count: tuned on three
 * narrated public-domain films (Dec 6, 2026), where most smaller jumps were the
 * narrator starting a sentence.
 */
export const SPEECH_HIT_JUMP_DB = 15;
/** At most one hit in this long. */
export const HIT_GAP_MS = 1000;
const STEP_MS = 50;

/** hitsMs: sounds in the gaps between dialogue; speechHitsMs: sounds under dialogue (hidden unless asked for). */
export interface Moments { v: number; at: string; cutsMs: number[]; hitsMs: number[]; speechHitsMs: number[] }

/** Cut times (ms) from ffmpeg's showinfo lines. */
export function parseCuts(stderr: string): number[] {
  return Array.from(stderr.matchAll(/pts_time:([0-9.]+)/g), (m) => Math.round(parseFloat(m[1]) * 1000));
}

/** Loudness (dB RMS) every step, from ffmpeg's astats metadata lines. */
export function parseLevels(stderr: string): number[] {
  return Array.from(stderr.matchAll(/RMS_level=(-?[0-9.]+|-inf)/g), (m) => (m[1] === "-inf" ? -120 : parseFloat(m[1])));
}

/**
 * Sudden loud moments: a jump over the second before, near the film's loud
 * level, at most one per HIT_GAP_MS. Split into hits in the gaps and hits under
 * dialogue (within 200 ms of a dialogue line).
 */
export function findHits(levels: number[], speech: [number, number][], stepMs = STEP_MS, minGapMs = HIT_GAP_MS): { gaps: number[]; underSpeech: number[] } {
  const gaps: number[] = [], underSpeech: number[] = [];
  if (levels.length < 4) return { gaps, underSpeech };
  const sorted = [...levels].sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.95)];
  const floor = loud - HIT_BELOW_LOUD_DB;
  const win = Math.max(2, Math.round(1000 / stepMs));
  let last = -Infinity;
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] < floor) continue;
    const before = levels.slice(Math.max(0, i - win), i).sort((a, b) => a - b);
    const median = before[Math.floor(before.length / 2)];
    if (levels[i] - median < HIT_JUMP_DB) continue;
    const ms = i * stepMs;
    if (ms - last < minGapMs) continue;
    const talking = speech.some(([s, e]) => ms >= s - 200 && ms <= e + 200);
    if (talking && levels[i] - median < SPEECH_HIT_JUMP_DB) continue;
    last = ms;
    (talking ? underSpeech : gaps).push(ms);
  }
  return { gaps, underSpeech };
}

function ffmpeg(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-hide_banner", "-nostats", ...args]);
    let err = "";
    p.stderr.on("data", (d) => { err += d.toString(); });
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(err) : reject(new Error(`ffmpeg exited ${code}: ${err.slice(-300)}`))));
  });
}

export async function detectMoments(mediaPath: string, speech: [number, number][]): Promise<Omit<Moments, "at" | "v">> {
  const [cutsOut, levelsOut] = await Promise.all([
    ffmpeg(["-i", mediaPath, "-an", "-vf", `scale=160:-2,select='gt(scene,${CUT_SCENE_SCORE})',showinfo`, "-f", "null", "-"]),
    ffmpeg(["-i", mediaPath, "-vn", "-af",
      `aresample=8000,asetnsamples=n=${8 * STEP_MS}:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level`,
      "-f", "null", "-"]),
  ]);
  const hits = findHits(parseLevels(levelsOut), speech);
  return { cutsMs: parseCuts(cutsOut), hitsMs: hits.gaps, speechHitsMs: hits.underSpeech };
}

export function storedMoments(metadata: unknown): Moments | null {
  const m = (metadata as { moments?: Moments } | null)?.moments;
  return m && m.v === MOMENTS_VERSION ? m : null;
}

/** Finds and keeps a video's moments. Null when the video is no longer stored. */
export async function buildMoments(fileId: number): Promise<Moments | null> {
  const file = await storage.getFile(fileId);
  if (!file) return null;
  const media = mediaStatus(file).state === "expired" ? null : await localMediaPath(file);
  if (!media) return null;
  const rows = (await getOrCreateScript(fileId)) ?? [];
  const speech = rows.filter((r) => r.type !== "ad" && r.originalText?.trim()).map((r) => [r.startMs, r.endMs] as [number, number]);
  const found = await detectMoments(media, speech);
  const moments: Moments = { v: MOMENTS_VERSION, at: new Date().toISOString(), ...found };
  // Read the file again just before writing, so other metadata saved meanwhile is kept.
  const fresh = await storage.getFile(fileId);
  await storage.updateFile(fileId, { metadata: { ...((fresh?.metadata ?? {}) as object), moments } });
  return moments;
}
