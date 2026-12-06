/**
 * A project's clock: the timecode of the video's first frame and its frame
 * rate. Times are always stored as milliseconds from the first frame; the
 * project timecode only changes how they are shown and exported, so setting
 * or changing it never moves a line.
 */
import { formatTimecode, msToTimecode, timecodeToMs, type Timecode } from "./script-import";

export type FrameRateId = "23.976" | "24" | "25" | "29.97" | "29.97df" | "30" | "50" | "59.94" | "59.94df" | "60";

export interface FrameRateInfo {
  id: FrameRateId;
  /** Real frames per second. */
  fps: number;
  /** Drop-frame counting (only at 29.97 and 59.94). */
  dropFrame: boolean;
  /** What the person sees in a list (English; the client translates). */
  label: string;
}

export const FRAME_RATES: FrameRateInfo[] = [
  { id: "23.976", fps: 24000 / 1001, dropFrame: false, label: "23.976 (also called 23.98)" },
  { id: "24", fps: 24, dropFrame: false, label: "24" },
  { id: "25", fps: 25, dropFrame: false, label: "25" },
  { id: "29.97", fps: 30000 / 1001, dropFrame: false, label: "29.97 non-drop" },
  { id: "29.97df", fps: 30000 / 1001, dropFrame: true, label: "29.97 drop-frame" },
  { id: "30", fps: 30, dropFrame: false, label: "30" },
  { id: "50", fps: 50, dropFrame: false, label: "50" },
  { id: "59.94", fps: 60000 / 1001, dropFrame: false, label: "59.94 non-drop" },
  { id: "59.94df", fps: 60000 / 1001, dropFrame: true, label: "59.94 drop-frame" },
  { id: "60", fps: 60, dropFrame: false, label: "60" },
];

export function frameRateInfo(id: string | null | undefined): FrameRateInfo | null {
  return FRAME_RATES.find((r) => r.id === id) ?? null;
}

/**
 * The standard rate nearest to what a file reports. Video tools sometimes
 * mangle 29.97 into "29" or 59.94 into "59" (a known ffprobe problem with
 * some cameras), so anything within 4% snaps to the nearest standard rate;
 * further off is not trusted (null). Drop-frame can't be read from the rate:
 * it comes from a ";" in the file's timecode.
 */
export function snapFrameRate(fps: number | null | undefined, dropFrame = false): FrameRateId | null {
  if (!fps || !Number.isFinite(fps) || fps <= 0) return null;
  let best: FrameRateInfo | null = null;
  for (const r of FRAME_RATES) {
    if (r.dropFrame) continue;
    if (!best || Math.abs(r.fps - fps) < Math.abs(best.fps - fps)) best = r;
  }
  if (!best || Math.abs(best.fps - fps) / best.fps > 0.04) return null;
  if (dropFrame && (best.id === "29.97" || best.id === "59.94")) return `${best.id}df` as FrameRateId;
  return best.id;
}

/** Frame numbers per second as written in a timecode (24 at 23.976, 30 at 29.97). */
export function nominalFps(rate: FrameRateInfo): number {
  return Math.round(rate.fps);
}

export type EntryResult = { ok: true; tc: Timecode; text: string } | { ok: false; error: string };

/**
 * A timecode someone typed, read the way editing tools do:
 * "10:35:53:04" or "10;35;53;04"; digits only fill from the right
 * ("1000" = 00:00:10:00); "." also separates.
 * The rate decides drop-frame, whatever separator was typed. Drop-frame
 * skips frame numbers 00 and 01 (and 02, 03 at 59.94) at the start of every
 * minute except each tenth, so those labels don't exist and are refused.
 * Error messages are in English; the client passes them through tx().
 */
export function parseTimecodeEntry(text: string, rateId: string | null | undefined): EntryResult {
  const rate = frameRateInfo(rateId);
  const t = text.trim();
  let parts: number[];
  if (/^\d{1,8}$/.test(t)) {
    const d = t.padStart(8, "0");
    parts = [0, 2, 4, 6].map((i) => Number(d.slice(i, i + 2)));
  } else {
    const m = t.match(/^(\d{1,2})[:;.](\d{1,2})[:;.](\d{1,2})[:;.](\d{1,2})$/);
    if (!m) return { ok: false, error: "Type a timecode as hh:mm:ss:ff, for example 10:35:53:04." };
    parts = m.slice(1, 5).map(Number);
  }
  const [h, mi, s, f] = parts;
  if (mi > 59 || s > 59) return { ok: false, error: "Minutes and seconds go up to 59." };
  const perSecond = rate ? nominalFps(rate) : 30;
  if (f >= perSecond) return { ok: false, error: `Frames go from 00 to ${String(perSecond - 1).padStart(2, "0")} at this frame rate.` };
  const dropFrame = rate?.dropFrame ?? false;
  if (dropFrame) {
    const skipped = perSecond / 15;
    if (s === 0 && f < skipped && mi % 10 !== 0) {
      return { ok: false, error: "Drop-frame timecode skips the first frame numbers of each minute (except every tenth minute), so this timecode doesn't exist. Try the next frame." };
    }
  }
  const tc: Timecode = { h, m: mi, s, f, ms: false, dropFrame };
  return { ok: true, tc, text: formatTimecode(tc) };
}

/** A project's clock, as stored on the project. */
export interface ProjectClock {
  /** The video's first frame, e.g. "10:35:53:04" (";" for drop-frame). Null = 00:00:00:00. */
  startTimecode: string | null;
  /** A FrameRateId, or null when not known. */
  frameRate: string | null;
}

/** The first frame's timecode in milliseconds on the timecode's own clock (0 when none). */
export function startOffsetMs(clock: ProjectClock): number {
  const rate = frameRateInfo(clock.frameRate);
  if (!rate || !clock.startTimecode) return 0;
  const entry = parseTimecodeEntry(clock.startTimecode, rate.id);
  return entry.ok ? timecodeToMs(entry.tc, rate) : 0;
}

/** A point in the video (ms from its first frame) as project timecode, e.g. "10:36:30:10". Null without a known rate. */
export function projectTimecode(ms: number, clock: ProjectClock): string | null {
  const rate = frameRateInfo(clock.frameRate);
  if (!rate) return null;
  return formatTimecode(msToTimecode(startOffsetMs(clock) + Math.max(0, ms), rate, rate.dropFrame));
}

/** Elapsed time from the first frame: "4:05", or "1:02:03" past an hour. */
export function elapsedClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** The milliseconds of a typed project timecode, counted from the video's first frame (may be negative). */
export function msFromProjectTimecode(tc: Timecode, clock: ProjectClock): number | null {
  const rate = frameRateInfo(clock.frameRate);
  if (!rate) return null;
  return timecodeToMs(tc, rate) - startOffsetMs(clock);
}

/** One frame's length in ms at the project's rate (a 30 fps frame when unknown). */
export function frameMs(clock: Pick<ProjectClock, "frameRate">): number {
  const rate = frameRateInfo(clock.frameRate);
  return 1000 / (rate?.fps ?? 30);
}

/** Where a time sits on the frame grid: the start of the frame that contains it. */
export function frameFloorMs(ms: number, clock: Pick<ProjectClock, "frameRate">): number {
  const f = frameMs(clock);
  return Math.floor(ms / f + 1e-6) * f;
}

/** Where exported times count from: the project's start timecode, or 00:00:00:00. */
export type TimeBasis = "project" | "zero";

export function asTimeBasis(v: unknown): TimeBasis {
  return v === "project" ? "project" : "zero";
}

/** True when exporting "at project timecode" changes anything (a rate is known). */
export function hasProjectClock(clock: ProjectClock): boolean {
  return !!frameRateInfo(clock.frameRate);
}

/**
 * Turns a time in the video (ms from its first frame) into the time an
 * export writes. "zero": unchanged. "project": the time that reads the same
 * as the project timecode, frames turned into milliseconds at the timecode's
 * own count (e.g. 01:00:02:12 at 24 frames → 01:00:02,500). Editing tools
 * read SRT times this way; adding the start as real time instead lands late
 * at 23.976 (36 seconds after 10 hours).
 */
export function exportClock(clock: ProjectClock, basis: TimeBasis): (ms: number) => number {
  const rate = frameRateInfo(clock.frameRate);
  if (basis !== "project" || !rate) return (ms) => ms;
  const nominal = nominalFps(rate);
  const offset = startOffsetMs(clock);
  return (ms) => {
    const tc = msToTimecode(offset + Math.max(0, ms), rate, rate.dropFrame);
    return tc.h * 3_600_000 + tc.m * 60_000 + tc.s * 1000 + Math.round((tc.f * 1000) / nominal);
  };
}

/** How an export says where its times count from, e.g. "project timecode (starts 10:00:00:00, 23.976)". */
export function basisNote(clock: ProjectClock, basis: TimeBasis): string {
  const rate = frameRateInfo(clock.frameRate);
  if (basis !== "project" || !rate) return "the video's first frame (00:00:00:00)";
  return `project timecode (the video starts at ${clock.startTimecode ?? formatTimecode(msToTimecode(0, rate, rate.dropFrame))}, ${rate.label})`;
}
