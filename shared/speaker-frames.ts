/**
 * Pictures to help name a speaker in the Cast window: frames from a few
 * moments that speaker is talking. The person on screen isn't always the
 * one speaking, so the writer picks among several. Pure functions; ms.
 */

export const SPEAKER_FRAMES = {
  /** Pictures offered per speaker. */
  PER_SPEAKER: 3,
  /** Pictures for one speaker come from moments at least this far apart. */
  MIN_APART_MS: 5000,
} as const;

interface Line {
  type: string;
  speaker: string | null;
  startMs: number;
  endMs: number;
}

/**
 * Moments (the middle of a line) to take pictures from, for the lines spoken
 * under any of `names` (a speaker's transcript label and the name the writer
 * gave them). Longest lines first, spread out, returned in time order.
 */
export function speakerMoments(rows: Line[], names: Array<string | null | undefined>, count: number = SPEAKER_FRAMES.PER_SPEAKER): number[] {
  const wanted = new Set(names.filter((n): n is string => !!n));
  const lines = rows
    .filter((r) => r.type === "dialog" && r.speaker && wanted.has(r.speaker) && r.endMs > r.startMs)
    .sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs) || a.startMs - b.startMs);
  const picked: number[] = [];
  for (const l of lines) {
    const mid = Math.round((l.startMs + l.endMs) / 2);
    if (picked.every((p) => Math.abs(p - mid) >= SPEAKER_FRAMES.MIN_APART_MS)) picked.push(mid);
    if (picked.length >= count) break;
  }
  return picked.sort((a, b) => a - b);
}

/** The stored picture's file name. Starts "speaker_<project id>_" so only that project's people can open it. */
export function speakerFrameName(fileId: number, characterId: string, atMs: number): string {
  const safe = characterId.replace(/[^A-Za-z0-9-]/g, "").slice(0, 40) || "x";
  return `speaker_${fileId}_${safe}_${Math.max(0, Math.round(atMs))}.jpg`;
}
