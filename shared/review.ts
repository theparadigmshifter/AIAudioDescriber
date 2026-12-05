/**
 * Approvals before AI drafting (owner rule, to keep generative cost under
 * control): the AI writes nothing until
 *   1. the cast list is approved, and
 *   2. the dialogue script is approved IF the transcript's confidence is
 *      below the threshold. A confident transcript needs no approval.
 *
 * Confidence comes from Whisper, per line:
 *   - how sure it was of the words (average token probability, from avg_logprob)
 *   - times how sure it was someone was speaking at all (1 - no_speech_prob)
 * Lines typed or corrected by a person have no score (null) and count as sure.
 */
import type { ScriptSegment } from "./schema";

export const REVIEW = {
  /** The whole script needs approval below this (length-weighted average). */
  SCRIPT_CONFIDENCE_MIN: 0.8,
  /** A line below this is flagged "check this line" in the editor. */
  LINE_CONFIDENCE_MIN: 0.6,
} as const;

/** One line's confidence, 0–1, from Whisper's numbers. */
export function lineConfidence(avgLogprob: number | undefined, noSpeechProb: number | undefined): number | null {
  if (typeof avgLogprob !== "number" || !Number.isFinite(avgLogprob)) return null;
  const words = Math.min(1, Math.max(0, Math.exp(avgLogprob)));
  const speech = typeof noSpeechProb === "number" && Number.isFinite(noSpeechProb) ? 1 - Math.min(1, Math.max(0, noSpeechProb)) : 1;
  return Math.round(words * speech * 100) / 100;
}

export interface ScriptConfidence {
  /** Length-weighted average over scored dialogue lines; null if none are scored. */
  score: number | null;
  lowLines: Array<{ id: number; startMs: number; confidence: number }>;
  needsApproval: boolean;
}

/** `confidence` on a row is stored as a whole percentage (0–100) or null. */
export function scriptConfidence(rows: ScriptSegment[]): ScriptConfidence {
  const scored = rows.filter((r) => r.type === "dialog" && typeof r.confidence === "number");
  if (!scored.length) return { score: null, lowLines: [], needsApproval: false };
  let weight = 0;
  let total = 0;
  for (const r of scored) {
    const w = Math.max(1, r.endMs - r.startMs);
    weight += w;
    total += w * (r.confidence as number) / 100;
  }
  const score = Math.round((total / weight) * 100) / 100;
  const lowLines = scored
    .filter((r) => (r.confidence as number) / 100 < REVIEW.LINE_CONFIDENCE_MIN)
    .map((r) => ({ id: r.id, startMs: r.startMs, confidence: (r.confidence as number) / 100 }));
  return { score, lowLines, needsApproval: score < REVIEW.SCRIPT_CONFIDENCE_MIN };
}
