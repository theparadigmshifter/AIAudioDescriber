/**
 * Audio description timing rules, derived from AD_TIMING in constants.ts.
 *
 * All length checks in the app (server validators, AI prompts, editor limits)
 * go through these functions so they can never disagree. Durations are in
 * seconds; the arithmetic is done in whole milliseconds so floating-point
 * error cannot change a limit (2.8 s x 15 must be 42, not 41).
 */
import { AD_TIMING } from "./constants";

const BUFFER_MS = Math.round(AD_TIMING.BUFFER_SECONDS * 1000);
const MIN_GAP_MS = Math.round(AD_TIMING.MIN_GAP_SECONDS * 1000);

function toMs(seconds: number): number {
  return Math.round(seconds * 1000);
}

/** True if a gap is long enough to hold any description. */
export function isUsableGap(gapSeconds: number): boolean {
  return Number.isFinite(gapSeconds) && toMs(gapSeconds) >= MIN_GAP_MS;
}

/** True if a gap only holds a word or two (the editor folds these away). */
export function isShortGap(gapSeconds: number): boolean {
  return !Number.isFinite(gapSeconds) || toMs(gapSeconds) < Math.round(AD_TIMING.SHORT_GAP_SECONDS * 1000);
}

/** Seconds available for narration in a gap, after the safety buffer. */
export function availableSeconds(gapSeconds: number): number {
  if (!isUsableGap(gapSeconds)) return 0;
  return (toMs(gapSeconds) - BUFFER_MS) / 1000;
}

/** The most characters a description may have to fit the gap. */
export function maxCharsForGap(gapSeconds: number): number {
  if (!isUsableGap(gapSeconds)) return 0;
  const availableMs = toMs(gapSeconds) - BUFFER_MS;
  return Math.floor((availableMs * AD_TIMING.CHARS_PER_SECOND) / 1000);
}

/** Characters that will be spoken: outer whitespace trimmed, inner runs collapsed. */
export function countChars(text: string): number {
  return text.trim().replace(/\s+/g, " ").length;
}

/** Estimated narration time for a description, in seconds. */
export function estimateSpeakingSeconds(text: string): number {
  return countChars(text) / AD_TIMING.CHARS_PER_SECOND;
}

/**
 * A rough word count for a character limit. Use ONLY to phrase a limit for an
 * AI prompt ("about N words"); validate with characters.
 */
export function approxWordsForChars(chars: number): number {
  return Math.floor(chars / AD_TIMING.CHARS_PER_WORD_ESTIMATE);
}

export interface FitResult {
  fits: boolean;
  charCount: number;
  maxChars: number;
  /** Characters over the limit; 0 when it fits. */
  overBy: number;
  estimatedSeconds: number;
  availableSeconds: number;
}

/** Does this description fit this gap? */
export function checkFit(text: string, gapSeconds: number): FitResult {
  const charCount = countChars(text);
  const maxChars = maxCharsForGap(gapSeconds);
  const usable = isUsableGap(gapSeconds);
  return {
    fits: usable && charCount <= maxChars,
    charCount,
    maxChars,
    overBy: Math.max(0, charCount - maxChars),
    estimatedSeconds: charCount / AD_TIMING.CHARS_PER_SECOND,
    availableSeconds: availableSeconds(gapSeconds),
  };
}

/** One sentence stating the limit for an AI prompt, from the same numbers. */
export function promptLengthLimit(gapSeconds: number): string {
  const chars = maxCharsForGap(gapSeconds);
  return `at most ${chars} characters including spaces (about ${approxWordsForChars(chars)} words), so it can be spoken at ${AD_TIMING.CHARS_PER_SECOND} characters per second within ${availableSeconds(gapSeconds).toFixed(1)} seconds`;
}

/**
 * Shorten a description to fit a gap, cutting at the last whole word that
 * fits. Only for an explicit writer action (a button they click); never call
 * this automatically on model or human text.
 */
export function trimToFit(text: string, gapSeconds: number): string {
  const normalized = text.trim().replace(/\s+/g, " ");
  const maxChars = maxCharsForGap(gapSeconds);
  if (normalized.length <= maxChars) return normalized;
  const cut = normalized.slice(0, maxChars + 1);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : normalized.slice(0, maxChars)).trimEnd();
}

/**
 * An empty description slot that bulk drafting (Auto, Draft all) fills.
 * Gaps under SHORT_GAP_SECONDS hold a word or two, too little to describe
 * anything; they stay empty and folded unless the writer opens one.
 */
export function isAutoDraftable(row: { type: string; description: string; startMs: number; endMs: number }): boolean {
  return row.type === "ad" && !row.description.trim() && !isShortGap((row.endMs - row.startMs) / 1000);
}
