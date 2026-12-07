/**
 * Caption drift: captions timed for a different speed of the same program.
 *
 * A caption file made for a 25 fps (PAL) version of a 24 fps film runs 4%
 * fast against the film; one timed at a "nominal" 24 or 30 fps runs 0.1% off
 * a 23.976 or 29.97 video. The start lines up, then the captions slide
 * further out of sync every minute.
 *
 * We compare where captions start with where speech starts in the video's
 * own sound (moments the sound rises out of quiet), for each known speed
 * ratio, and only call it drift when one ratio clearly beats "no change".
 * Owner decision (Dec 7, 2026): fix it automatically, say so, offer Undo.
 * Words are never touched; only times change. Times are whole milliseconds.
 */

export interface DriftRatio {
  id: string;
  /** Video time = caption time x factor (+ offset). */
  factor: number;
  /** The speed the captions were timed for, as shown to people. */
  captionsFps: string;
  /** The speed of the video they belong to. */
  videoFps: string;
}

export const DRIFT_RATIOS: DriftRatio[] = [
  { id: "25>24", factor: 25 / 24, captionsFps: "25", videoFps: "24" },
  { id: "25>23.976", factor: (25 * 1001) / 24000, captionsFps: "25", videoFps: "23.976" },
  { id: "24>25", factor: 24 / 25, captionsFps: "24", videoFps: "25" },
  { id: "23.976>25", factor: 24000 / (25 * 1001), captionsFps: "23.976", videoFps: "25" },
  { id: "nominal>ntsc", factor: 1001 / 1000, captionsFps: "24 or 30", videoFps: "23.976 or 29.97" },
  { id: "ntsc>nominal", factor: 1000 / 1001, captionsFps: "23.976 or 29.97", videoFps: "24 or 30" },
];

/** A caption start counts as heard when speech starts within this many ms of it. */
export const DRIFT_TOLERANCE_MS = 300;
/** Offsets further than this from the captions' own placement aren't considered. */
const MAX_SHIFT_MS = 60_000;
/** Fewer caption lines than this: too little evidence to judge. */
export const DRIFT_MIN_LINES = 10;

export interface DriftFit {
  ratio: DriftRatio | null;
  factor: number;
  offsetMs: number;
  /** Caption starts that land on a speech start with this fit. */
  matched: number;
  total: number;
}

export interface DriftResult {
  /** True only when the evidence is clear enough to change the times. */
  apply: boolean;
  /** Why it was or wasn't applied (for logs and tests). */
  reason: "fixed" | "too-few-lines" | "too-little-speech" | "no-drift" | "unclear";
  best: DriftFit;
  /** The same captions with no speed change (best offset only). */
  unchanged: DriftFit;
}

/** How many caption starts land on a speech start (onsets sorted ascending). */
function countMatched(starts: number[], onsets: number[], factor: number, offsetMs: number): number {
  let n = 0;
  for (const s of starts) {
    const t = s * factor + offsetMs;
    // binary search for the nearest onset
    let lo = 0, hi = onsets.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (onsets[mid] < t) lo = mid + 1; else hi = mid;
    }
    const near = Math.min(Math.abs(onsets[lo] - t), lo > 0 ? Math.abs(onsets[lo - 1] - t) : Infinity);
    if (near <= DRIFT_TOLERANCE_MS) n++;
  }
  return n;
}

function bestOffset(starts: number[], onsets: number[], factor: number): { offsetMs: number; matched: number } {
  // Every (caption start, speech start) pair within reach votes for an offset
  // (100 ms bins); the busiest bins are then counted exactly. Linear in the
  // number of nearby pairs, so a feature film's captions stay fast.
  const BIN = 100;
  const votes = new Map<number, number>();
  let lo = 0;
  for (const s of starts) {
    const t = s * factor;
    while (lo < onsets.length && onsets[lo] < t - MAX_SHIFT_MS) lo++;
    for (let i = lo; i < onsets.length && onsets[i] <= t + MAX_SHIFT_MS; i++) {
      const bin = Math.round((onsets[i] - t) / BIN);
      votes.set(bin, (votes.get(bin) ?? 0) + 1);
    }
  }
  // A start matches within ±DRIFT_TOLERANCE_MS, so neighbouring bins add up.
  const reach = Math.round(DRIFT_TOLERANCE_MS / BIN);
  const smoothed = Array.from(votes.keys()).map((bin) => {
    let n = 0;
    for (let d = -reach; d <= reach; d++) n += votes.get(bin + d) ?? 0;
    return { bin, n };
  }).sort((a, b) => b.n - a.n || Math.abs(a.bin) - Math.abs(b.bin)).slice(0, 12);
  let best = { offsetMs: 0, matched: 0 };
  for (const { bin } of smoothed) {
    const off = bin * BIN;
    const m = countMatched(starts, onsets, factor, off);
    if (m > best.matched || (m === best.matched && Math.abs(off) < Math.abs(best.offsetMs))) best = { offsetMs: off, matched: m };
  }
  return best;
}

/**
 * Judge whether captions drift against the video's speech.
 * @param starts caption start times on the video's clock (ms)
 * @param onsets speech start times found in the video's sound (ms)
 * @param videoFps the video's frame rate, used to pick between near-identical ratios
 */
export function detectDrift(starts: number[], onsets: number[], videoFps?: number | null): DriftResult {
  const total = starts.length;
  const sorted = [...onsets].sort((a, b) => a - b);
  const plain = bestOffset(starts, sorted, 1);
  const unchanged: DriftFit = { ratio: null, factor: 1, offsetMs: plain.offsetMs, matched: plain.matched, total };
  const none = (reason: DriftResult["reason"]): DriftResult => ({ apply: false, reason, best: unchanged, unchanged });
  if (total < DRIFT_MIN_LINES) return none("too-few-lines");
  // Music or effects under the dialogue hide where speech starts: don't guess.
  if (sorted.length < Math.max(20, total * 0.5)) return none("too-little-speech");

  const fits: DriftFit[] = DRIFT_RATIOS.map((ratio) => {
    const b = bestOffset(starts, sorted, ratio.factor);
    return { ratio, factor: ratio.factor, offsetMs: b.offsetMs, matched: b.matched, total };
  });
  // Ratios that differ by only 0.1% (25>24 and 25>23.976) can tie on a short
  // clip: prefer the one whose video speed matches this video.
  const fpsMatches = (r: DriftRatio) => !!videoFps && r.videoFps.split(" or ").some((v) => Math.abs(Number(v) - videoFps) < 0.01);
  fits.sort((a, b) => b.matched - a.matched || Number(fpsMatches(b.ratio!)) - Number(fpsMatches(a.ratio!)));
  // Within one line of the top, the ratio that matches the video's frame rate wins.
  const best = (!fpsMatches(fits[0].ratio!) && fits.find((f) => fpsMatches(f.ratio!) && f.matched >= fits[0].matched - 1)) || fits[0];
  if (best.matched <= unchanged.matched) return { apply: false, reason: "no-drift", best: unchanged, unchanged };
  const clear = best.matched >= Math.max(8, total * 0.4) && best.matched >= unchanged.matched + Math.max(3, total * 0.08);
  return { apply: clear, reason: clear ? "fixed" : "unclear", best, unchanged };
}

/** A time moved by a fit, in whole milliseconds, never before 0. */
export function driftTime(ms: number, fit: { factor: number; offsetMs: number }): number {
  return Math.max(0, Math.round(ms * fit.factor + fit.offsetMs));
}
