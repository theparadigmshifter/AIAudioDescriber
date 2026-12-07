/** The stem player's mixing rules, kept apart from the component so they can be tested. */
export type LaneId = "program" | "ad";
export interface Lane { muted: boolean; solo: boolean; volume: number }

/** About −8 dB: the original sound while a description plays, when ducking is on. */
export const DUCK_GAIN = 0.4;
const DUCK_RAMP_MS = 250;

/**
 * Gain of each lane after mute and solo: when any lane is soloed, only soloed
 * lanes sound. With the master on "Original only", the AD lane is silent.
 */
export function laneGains(lanes: Record<LaneId, Lane>, withAd = true): Record<LaneId, number> {
  const anySolo = lanes.program.solo || (withAd && lanes.ad.solo);
  const gain = (l: Lane) => (l.muted || (anySolo && !l.solo) ? 0 : l.volume);
  return { program: gain(lanes.program), ad: withAd ? gain(lanes.ad) : 0 };
}

/** How far the original is ducked at a time: 1 outside cues, DUCK_GAIN inside, with short ramps. */
export function duckAt(ms: number, cues: { startMs: number; endMs: number }[]): number {
  let g = 1;
  for (const c of cues) {
    if (ms < c.startMs - DUCK_RAMP_MS || ms > c.endMs + DUCK_RAMP_MS) continue;
    const edge = ms < c.startMs ? (c.startMs - ms) / DUCK_RAMP_MS : ms > c.endMs ? (ms - c.endMs) / DUCK_RAMP_MS : 0;
    g = Math.min(g, DUCK_GAIN + (1 - DUCK_GAIN) * edge);
  }
  return g;
}

/** Library sound choice: the original, the original with AD, or the AD alone. */
export type SoundMode = "original" | "with_ad" | "ad_only";

/** Volumes for the video's own sound and the AD voice-over at a moment (the original dips under each line with AD). */
export function soundGains(mode: SoundMode, ms: number, cues: { startMs: number; endMs: number }[]): { video: number; ad: number } {
  if (mode === "original") return { video: 1, ad: 0 };
  if (mode === "ad_only") return { video: 0, ad: 1 };
  return { video: duckAt(ms, cues), ad: 1 };
}

/**
 * Keeping the narrator in step with the picture (owner's test, Dec 7, 2026:
 * an iPhone jumped the narrator 48 times in 34 s, and each jump was a cut in
 * the sound). Small gaps are closed by playing the narrator a little faster or
 * slower, which can't be heard; only a big gap (a skip) jumps. After a jump the
 * narrator gets a moment to settle before it is measured again, or a phone that
 * reports its position late would make it jump again and again.
 */
export const SYNC_JUMP_MS = 750;
/** A nudge starts past this gap and keeps going until the gap is under SYNC_DONE_MS. */
export const SYNC_NUDGE_MS = 120;
export const SYNC_DONE_MS = 30;
/** How much faster or slower a nudged narrator plays. */
export const SYNC_NUDGE = 0.04;
export const SYNC_SETTLE_MS = 1000;

/** gapMs: picture minus narrator (positive: the narrator is behind). */
export function syncStep(gapMs: number, baseRate: number, currentRate: number, msSinceJump: number): { jump: boolean; rate: number } {
  if (msSinceJump < SYNC_SETTLE_MS) return { jump: false, rate: baseRate };
  const size = Math.abs(gapMs);
  if (size > SYNC_JUMP_MS) return { jump: true, rate: baseRate };
  const nudging = Math.abs(currentRate - baseRate) > 1e-6;
  if (size > SYNC_NUDGE_MS || (nudging && size > SYNC_DONE_MS)) {
    return { jump: false, rate: baseRate * (1 + Math.sign(gapMs) * SYNC_NUDGE) };
  }
  return { jump: false, rate: baseRate };
}
