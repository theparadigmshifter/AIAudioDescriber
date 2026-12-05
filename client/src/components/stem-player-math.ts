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
