/**
 * When a line is previewed in the editor: where the video starts, when the
 * description's voice-over comes in, and where playback stops. Milliseconds.
 */
import { PREVIEW_ROLL } from "./constants";

export interface Roll {
  preMs: number;
  postMs: number;
}

export interface PreviewPlan {
  /** Where the video starts playing. */
  fromMs: number;
  /** When the voice-over starts (null: nothing to voice, just the moment). */
  voiceAtMs: number | null;
  /** Where the video stops. */
  stopAtMs: number;
}

/** A pre/post-roll value made safe: whole ms, 0 to MAX_MS; anything unusable becomes the default. */
export function cleanRoll(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(PREVIEW_ROLL.MAX_MS, Math.max(0, n)));
}

/**
 * @param startMs,endMs the line's slot
 * @param voiceMs length of the rendered voice-over, or null for a line with no voice (dialogue, empty slot)
 * @param durationMs the programme's length, when known
 */
export function previewPlan(startMs: number, endMs: number, voiceMs: number | null, roll: Roll, durationMs?: number): PreviewPlan {
  const pre = cleanRoll(roll.preMs, PREVIEW_ROLL.PRE_MS);
  const post = cleanRoll(roll.postMs, PREVIEW_ROLL.POST_MS);
  const end = voiceMs !== null ? startMs + voiceMs : Math.max(startMs, endMs);
  let stopAtMs = end + post;
  if (durationMs && Number.isFinite(durationMs)) stopAtMs = Math.min(stopAtMs, durationMs);
  return { fromMs: Math.max(0, startMs - pre), voiceAtMs: voiceMs !== null ? startMs : null, stopAtMs };
}
