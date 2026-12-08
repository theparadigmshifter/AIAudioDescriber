/**
 * "+" between lines in the editor (owner's go, Dec 8, 2026): a new description
 * line in the time between two lines. In = end of the line above, Out = start
 * of the line below (the start of the video, after the lead-in, at the top;
 * the end of the video at the bottom). Same rules as moving a line
 * (shared/retime.ts): frames snapped, at least MIN_LINE_MS long, never over
 * another description line.
 *
 * When there's no room, the answer says so and offers to borrow time from a
 * neighbouring description line: an empty one is split in half, one with words
 * gives only the time its words don't need. A locked line never lends.
 * Dialogue never lends either (a description may run into dialogue only when a
 * person moves it there by hand).
 * Times are milliseconds from the video's first frame.
 */
import { LEAD_IN_MS } from "./constants";
import { asLineStatus, reviewAgain, type LineStatus } from "./line-review";
import { MIN_LINE_MS, snapToFrame, type TimedRow } from "./retime";
import { estimateSpeakingSeconds } from "./timing";
import type { ProjectClock } from "./timecode";

export type BorrowSide = "above" | "below";

/** A neighbour's time that can be lent: its new In/Out and the new line's times. */
export interface BorrowOffer {
  side: BorrowSide;
  /** The neighbour that gives time, with its times after giving. */
  neighbourId: number;
  neighbourStartMs: number;
  neighbourEndMs: number;
  /** Its review status after the move (an approved line goes back to Needs review). */
  neighbourStatus: LineStatus;
  startMs: number;
  endMs: number;
}

export type NewLinePlan =
  | { ok: true; startMs: number; endMs: number }
  | { ok: false; reason: "no-room"; gapMs: number; borrow: BorrowOffer[] }
  | { ok: false; reason: "error"; error: string; status: number };

/** Rows in script order (dialogue and description). `afterId` null means above the first line. */
export function planNewLine(
  rows: TimedRow[], afterId: number | null,
  opts: { programEndMs: number; clock?: ProjectClock | null },
): NewLinePlan {
  const at = afterId === null ? -1 : rows.findIndex((r) => r.id === afterId);
  if (afterId !== null && at < 0) return { ok: false, reason: "error", error: "Segment not found in this script", status: 404 };
  const above = at >= 0 ? rows[at] : null;
  const below = rows[at + 1] ?? null;
  const snap = (ms: number) => snapToFrame(ms, opts.clock);
  const startMs = snap(Math.max(above ? above.endMs : 0, LEAD_IN_MS));
  const endLimit = below ? below.startMs : opts.programEndMs;
  const endMs = snap(endLimit);
  const clear = (s: number, e: number, skip: number[] = []) =>
    !rows.some((r) => r.type === "ad" && !skip.includes(r.id) && r.startMs < e && s < r.endMs);

  if (endMs - startMs >= MIN_LINE_MS && clear(startMs, endMs)) return { ok: true, startMs, endMs };

  const gapMs = Math.max(0, endMs - startMs);
  const borrow: BorrowOffer[] = [];
  /** What a neighbour can give and still hold its words (or half of itself when empty). */
  const spare = (r: TimedRow) => {
    const len = r.endMs - r.startMs;
    const words = (r.description ?? "").trim();
    if (!words) return Math.floor(len / 2);
    const keep = Math.max(MIN_LINE_MS, Math.round(estimateSpeakingSeconds(words) * 1000));
    return Math.max(0, len - keep);
  };
  const lends = (r: TimedRow | null): r is TimedRow => !!r && r.type === "ad" && asLineStatus(r.reviewStatus) !== "locked";

  if (lends(above)) {
    const cut = snap(above.endMs - spare(above));
    const s = Math.max(cut, LEAD_IN_MS);
    if (s > above.startMs && endMs - s >= MIN_LINE_MS && s - above.startMs >= MIN_LINE_MS && clear(s, endMs, [above.id])) {
      borrow.push({ side: "above", neighbourId: above.id, neighbourStartMs: above.startMs, neighbourEndMs: s,
        neighbourStatus: reviewAgain(asLineStatus(above.reviewStatus)), startMs: s, endMs });
    }
  }
  if (lends(below)) {
    const e = snap(below.startMs + spare(below));
    if (e < below.endMs && e - startMs >= MIN_LINE_MS && below.endMs - e >= MIN_LINE_MS && clear(startMs, e, [below.id])) {
      borrow.push({ side: "below", neighbourId: below.id, neighbourStartMs: e, neighbourEndMs: below.endMs,
        neighbourStatus: reviewAgain(asLineStatus(below.reviewStatus)), startMs, endMs: e });
    }
  }
  return { ok: false, reason: "no-room", gapMs, borrow };
}
