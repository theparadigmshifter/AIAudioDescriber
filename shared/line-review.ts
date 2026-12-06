/**
 * Review of description lines, like a translation tool (TMS):
 *
 *   Draft → Needs review → Approved → Locked
 *
 * - Anyone on the project can change a line's status (owner decision, Dec 5 2026).
 * - Locking pins one take: the take the final render will use. A take can be
 *   locked only if it reads the line exactly as written now.
 * - A locked line can't be edited until someone clicks "Unlock to edit",
 *   which sends it back to Needs review (owner decision, Dec 5 2026).
 * - Changing an Approved line's words, voice or emotion, its timing, or the
 *   take it would render with sends it back to Needs review (owner decision,
 *   Dec 6 2026).
 * Pure functions: no storage, no I/O.
 */
export const LINE_STATUSES = ["draft", "needs_review", "approved", "locked"] as const;
export type LineStatus = (typeof LINE_STATUSES)[number];

export const LINE_STATUS_LABEL: Record<LineStatus, string> = {
  draft: "Draft",
  needs_review: "Needs review",
  approved: "Approved",
  locked: "Locked",
};

/** Statuses a person picks directly; Locked has its own action. */
export const SETTABLE_STATUSES: readonly LineStatus[] = ["draft", "needs_review", "approved"];

export function asLineStatus(value: unknown): LineStatus {
  return (LINE_STATUSES as readonly unknown[]).includes(value) ? (value as LineStatus) : "draft";
}

export const LOCKED_MESSAGE = 'This line is locked. Click "Unlock to edit" first.';

/** Fields of a description line that a lock protects. */
export interface LineFields { description: string; voice: string | null; emotion: string }

/** Which protected fields an edit would really change (sending the same value is not a change). */
export function changedFields(current: LineFields, edit: Partial<LineFields>): Array<keyof LineFields> {
  return (Object.keys(edit) as Array<keyof LineFields>).filter((k) => edit[k] !== undefined && edit[k] !== current[k]);
}

/** Why an edit is refused, or null if it may go ahead. */
export function editBlockedReason(status: LineStatus, current: LineFields, edit: Partial<LineFields>): string | null {
  return status === "locked" && changedFields(current, edit).length > 0 ? LOCKED_MESSAGE : null;
}

/** A line's status after a permitted edit. */
export function statusAfterEdit(status: LineStatus, current: LineFields, edit: Partial<LineFields>): LineStatus {
  return changedFields(current, edit).length > 0 ? reviewAgain(status) : status;
}

/** An Approved line whose timing or take changed goes back to Needs review; other statuses stay. */
export function reviewAgain(status: LineStatus): LineStatus {
  return status === "approved" ? "needs_review" : status;
}

interface TakeSound { text: string; spokenText?: string | null; voice: string | null; speedMilli?: number | null }

/** Whether a new take sounds different from the one the line would have used (not just a replay). */
export function takeDiffers(previous: TakeSound | undefined, next: TakeSound): boolean {
  if (!previous) return false;
  return previous.text !== next.text || (previous.spokenText ?? previous.text) !== (next.spokenText ?? next.text)
    || previous.voice !== next.voice || (previous.speedMilli ?? null) !== (next.speedMilli ?? null);
}

/** Why a status can't be set directly, or null. */
export function setStatusBlockedReason(status: LineStatus, to: LineStatus, description: string): string | null {
  if (!SETTABLE_STATUSES.includes(to)) return 'Use "Lock" to lock a line.';
  if (status === "locked") return LOCKED_MESSAGE;
  if (to === "approved" && !description.trim()) return "An empty line can't be approved.";
  return null;
}

interface TakeLike { id: number; text: string }

/**
 * The take to lock: the one asked for, or else the newest one that reads the
 * line as written now. Takes are given newest first.
 */
export function takeToLock(description: string, takes: TakeLike[], wanted?: number): { take: TakeLike } | { error: string } {
  if (!description.trim()) return { error: "An empty line can't be locked." };
  const pool = wanted === undefined ? takes : takes.filter((t) => t.id === wanted);
  if (wanted !== undefined && pool.length === 0) return { error: "That take isn't one of this line's takes." };
  const match = pool.find((t) => t.text === description);
  if (match) return { take: match };
  return {
    error: wanted === undefined
      ? "Listen to the line first: locking keeps a take of the words as they are now."
      : "That take reads older words. Make a new take of the line as it is now, then lock it.",
  };
}

/**
 * The score Approve all compares with the person's level: the rule score, or
 * the AI review's score when that is lower (the stricter of the two counts).
 */
export function effectiveScore(rule: number | null | undefined, ai: number | null | undefined): number {
  const r = rule ?? 0;
  return ai === null || ai === undefined ? r : Math.min(r, ai);
}
