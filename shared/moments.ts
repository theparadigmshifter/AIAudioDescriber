/**
 * Moments near a description (roadmap: AD voice-over tightened to the action,
 * step 1). Cuts and sound hits found in the film are offered as places to
 * start the line. Netflix AD rule kept: describe as or after it happens, never
 * before, so a line starts at a cut, or just after a sound hit (not over it).
 */
/** hitsMs: sounds in the gaps; speechHitsMs: sounds under dialogue, shown only when asked for. */
export interface FilmMoments { cutsMs: number[]; hitsMs: number[]; speechHitsMs?: number[] }
export interface Moment { kind: "cut" | "sound"; atMs: number; startMs: number; underDialogue?: boolean }

/** Start this long after a sound hit, so the voice doesn't cover it. */
export const AFTER_HIT_MS = 300;
/** Look this far before a line's slot for moments (the action may start just before it). */
export const LOOK_BEFORE_MS = 2000;
/** A voice "starts on" a hit when the hit is this close after (or just before) its start. */
const ON_HIT_BEFORE_MS = 100, ON_HIT_AFTER_MS = 500;

/** Moments from a little before the slot to its end, as places to start the line. */
export function nearbyMoments(row: { startMs: number; endMs: number }, m: FilmMoments | null | undefined, max = 6,
  opts: { underDialogue?: boolean } = {}): Moment[] {
  if (!m) return [];
  const from = row.startMs - LOOK_BEFORE_MS, to = row.endMs;
  const inRange = (t: number) => t >= from && t < to;
  const found: Moment[] = [
    ...m.cutsMs.filter(inRange).map((t) => ({ kind: "cut" as const, atMs: t, startMs: t })),
    ...m.hitsMs.filter(inRange).map((t) => ({ kind: "sound" as const, atMs: t, startMs: t + AFTER_HIT_MS })),
    ...(opts.underDialogue ? (m.speechHitsMs ?? []) : []).filter(inRange)
      .map((t) => ({ kind: "sound" as const, atMs: t, startMs: t + AFTER_HIT_MS, underDialogue: true })),
  ];
  return found.filter((x) => x.startMs >= 0).sort((a, b) => a.atMs - b.atMs).slice(0, max);
}

/** The sound hit a line's voice starts on, if any. */
export function startsOnHit(row: { startMs: number }, m: FilmMoments | null | undefined): number | null {
  return m?.hitsMs.find((t) => t >= row.startMs - ON_HIT_BEFORE_MS && t <= row.startMs + ON_HIT_AFTER_MS) ?? null;
}
