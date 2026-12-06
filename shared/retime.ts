/**
 * Moving a description line in time (In, Out, Duration) and saying how well it
 * fits, in numbers. Pure functions: the server checks a move with them, the
 * editor shows the same numbers while the person types.
 *
 * Rules (owner decisions, Dec 6, 2026):
 * - Only description lines move here; dialogue keeps the transcript's times.
 * - A locked line can't move. Moving an approved line sends it back to Needs review.
 * - A line may run into dialogue (the fit text says by how much); it may not
 *   overlap another description line or leave the video.
 * - With a known frame rate, In and Out land on frame starts.
 * Times are milliseconds from the video's first frame.
 */
import { AD_TIMING, LEAD_IN_MS } from "./constants";
import { estimateSpeakingSeconds } from "./timing";
import { frameFloorMs, frameMs, type ProjectClock } from "./timecode";
import { asLineStatus, LOCKED_MESSAGE, reviewAgain, type LineStatus } from "./line-review";

/** The shortest a description line may be (the same as the shortest usable gap). */
export const MIN_LINE_MS = Math.round(AD_TIMING.MIN_GAP_SECONDS * 1000);

export interface TimedRow {
  id: number;
  type: string;
  startMs: number;
  endMs: number;
  description?: string | null;
  reviewStatus?: string | null;
}

export type RetimeResult =
  | { ok: true; startMs: number; endMs: number; status: LineStatus }
  | { ok: false; error: string; status?: number };

/** Rounds to the nearest frame start when the frame rate is known. */
export function snapToFrame(ms: number, clock?: ProjectClock | null): number {
  if (!clock?.frameRate) return Math.round(ms);
  const f = frameMs(clock);
  // Up to the next whole ms, so the saved time is inside its frame (frame
  // starts at 23.976 fps fall between whole milliseconds).
  return Math.ceil(frameFloorMs(ms + f / 2, clock) - 1e-6);
}

const sec = (ms: number) => (ms / 1000).toFixed(ms % 100 === 0 ? 1 : 2);

/** Checks a move of one description line; answers the times to save and its review status after. */
export function checkRetime(
  rows: TimedRow[], segmentId: number, want: { startMs?: number; endMs?: number },
  opts: { programEndMs: number; clock?: ProjectClock | null },
): RetimeResult {
  const row = rows.find((r) => r.id === segmentId);
  if (!row) return { ok: false, error: "Segment not found in this script", status: 404 };
  if (row.type !== "ad") return { ok: false, error: "Only description lines can be moved here.", status: 400 };
  const status = asLineStatus(row.reviewStatus);
  if (status === "locked") return { ok: false, error: LOCKED_MESSAGE, status: 409 };
  for (const v of [want.startMs, want.endMs]) {
    if (v !== undefined && !(typeof v === "number" && Number.isFinite(v))) return { ok: false, error: "Times must be numbers of milliseconds.", status: 400 };
  }
  const startMs = snapToFrame(want.startMs ?? row.startMs, opts.clock);
  const endMs = snapToFrame(want.endMs ?? row.endMs, opts.clock);
  if (startMs < 0) return { ok: false, error: "In can't be before the start of the video.", status: 400 };
  // Lead-in (owner, Dec 6, 2026): only checked when In moves, so an older line can still change its Out.
  if (want.startMs !== undefined && startMs < LEAD_IN_MS && startMs !== row.startMs) {
    return { ok: false, error: `Leave at least ${sec(LEAD_IN_MS)} s before a description starts, so its voice isn't cut off.`, status: 400 };
  }
  if (opts.programEndMs > 0 && endMs > opts.programEndMs) return { ok: false, error: "Out can't be after the end of the video.", status: 400 };
  if (startMs >= endMs) return { ok: false, error: "In must come before Out.", status: 400 };
  if (endMs - startMs < MIN_LINE_MS) return { ok: false, error: `A description needs at least ${sec(MIN_LINE_MS)} s between In and Out.`, status: 400 };
  const clash = rows.find((r) => r.id !== row.id && r.type === "ad" && r.startMs < endMs && startMs < r.endMs);
  if (clash) return { ok: false, error: "That would overlap another description line. Move or shorten that one first.", status: 400 };
  const moved = startMs !== row.startMs || endMs !== row.endMs;
  return { ok: true, startMs, endMs, status: moved ? reviewAgain(status) : status };
}

export interface LineFit {
  /** Time the line has, In to Out. */
  gapMs: number;
  /** How long the words take: the voiced take's length, or an estimate from the speaking rate. */
  spokenMs: number | null;
  /** True when spokenMs comes from a real take. */
  measured: boolean;
  /** Time left over (negative: too long by that much). Null with no words. */
  spareMs: number | null;
  /** How far the line runs into dialogue (0 when clear). */
  overlapsDialogueMs: number;
}

/** How a line sits in its time: spare or over, and any overlap with dialogue. */
export function lineFit(row: TimedRow, rows: TimedRow[], takeMs?: number | null): LineFit {
  const gapMs = row.endMs - row.startMs;
  const words = (row.description ?? "").trim();
  const spokenMs = takeMs != null ? takeMs : words ? Math.round(estimateSpeakingSeconds(words) * 1000) : null;
  let overlapsDialogueMs = 0;
  for (const r of rows) {
    if (r.type !== "dialog") continue;
    const o = Math.min(row.endMs, r.endMs) - Math.max(row.startMs, r.startMs);
    if (o > overlapsDialogueMs) overlapsDialogueMs = o;
  }
  return { gapMs, spokenMs, measured: takeMs != null, spareMs: spokenMs === null ? null : gapMs - spokenMs, overlapsDialogueMs };
}

/**
 * "Fix" for a line that starts inside the lead-in (owner, Dec 6, 2026): moves
 * only its In to the lead-in (the next frame start at or after it). The words
 * and take don't change, so its review status (approved or locked) stays, as
 * long as the line still fits its time; otherwise the person moves it by hand.
 */
export function checkLeadInFix(
  rows: TimedRow[], segmentId: number, takeMs: number | null, clock?: ProjectClock | null,
): RetimeResult {
  const row = rows.find((r) => r.id === segmentId);
  if (!row) return { ok: false, error: "Segment not found in this script", status: 404 };
  if (row.type !== "ad") return { ok: false, error: "Only description lines can be moved here.", status: 400 };
  if (row.startMs >= LEAD_IN_MS) return { ok: false, error: "This line already starts after the lead-in.", status: 409 };
  const startMs = clock?.frameRate ? Math.max(LEAD_IN_MS, snapToFrame(LEAD_IN_MS + frameMs(clock) / 2, clock)) : LEAD_IN_MS;
  const moved = { ...row, startMs };
  const fit = lineFit(moved, rows, takeMs);
  if (row.endMs - startMs < MIN_LINE_MS || (fit.spareMs !== null && fit.spareMs < 0)) {
    return { ok: false, error: "It wouldn't fit its time after moving. Move its Out later or shorten it, then try again.", status: 409 };
  }
  return { ok: true, startMs, endMs: row.endMs, status: asLineStatus(row.reviewStatus) };
}
