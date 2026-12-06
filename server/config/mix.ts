/**
 * Mix settings (roadmap item 22): the owner's hand-mix chain, rebuilt in
 * ffmpeg. One place to tune by ear. Owner's settings are marked "owner".
 *
 * Chain:  voice clips → voice bus (high-pass, EQ, de-esser, compressor,
 *         level) → programme (mid/side touch, side-chain duck keyed by the
 *         voice bus) → master (programme + centred voice, loudness pass).
 */
export interface MixSettings {
  clipFade: {
    /** Fade applied to a voice clip's edge, only when that edge is harsh. */
    ms: number;
    /** An edge is "harsh" if its first/last 5 ms already peak above this (dBFS). */
    harshAboveDb: number;
  };
  voice: {
    highpassHz: number;
    eq: Array<{ hz: number; widthOct: number; db: number }>;
    /** ffmpeg `deesser`; all three on a 0–1 scale. */
    deesser: { intensity: number; maxReduction: number; freq: number };
    compressor: { thresholdDb: number; ratio: number; attackMs: number; releaseMs: number; kneeDb: number };
    /** Voice bus loudness relative to the working level (LU). */
    vsWorkingLu: number;
  };
  /**
   * Gain staging, as on a console: programme and voice are brought to this
   * loudness before ducking, so the duck threshold means the same thing on
   * every programme (a quiet film would otherwise get a quiet voice that
   * barely ducks). The programme is never raised past −1 dBTP here.
   */
  workingLufs: number;
  programme: {
    /** Mid level for stereo sources (1 = unchanged). 0.89 ≈ −1 dB in the middle. */
    midLevel: number;
  };
  duck: { thresholdDb: number; ratio: number; attackMs: number; releaseMs: number };
  master: { lufs: number; truePeakDb: number; lra: number };
}

export const MIX: MixSettings = {
  clipFade: { ms: 33, harshAboveDb: -30 }, // owner: 33 ms (about one frame), only when needed
  voice: {
    highpassHz: 80, // plosives and rumble
    eq: [
      { hz: 180, widthOct: 1.2, db: 2.5 }, // warmth, "close to the mic"
      { hz: 600, widthOct: 1.5, db: -1.5 }, // a little less boxiness
      { hz: 3500, widthOct: 1.5, db: 1.5 }, // presence, intelligibility
    ],
    deesser: { intensity: 0.4, maxReduction: 0.5, freq: 0.5 },
    compressor: { thresholdDb: -24, ratio: 3, attackMs: 5, releaseMs: 120, kneeDb: 4 }, // steady level
    vsWorkingLu: 0,
  },
  workingLufs: -18,
  programme: { midLevel: 0.89 }, // owner: "a touch of M/S"
  duck: { thresholdDb: -24, ratio: 2.5, attackMs: 33, releaseMs: 999 }, // owner: −24, under 3:1, 33 ms, 999 ms
  master: { lufs: -23, truePeakDb: -1, lra: 11 }, // EBU R128 delivery default; per-client targets later
};

/**
 * For files people upload to YouTube and other web players, which play
 * everything at about −14 LUFS: a −23 LUFS track would sound much quieter than
 * the original when a viewer switches to the described audio. Same chain,
 * different delivery level. Claude's default (Dec 6, 2026); owner may tune it.
 */
export const MIX_WEB: MixSettings = { ...MIX, master: { lufs: -14, truePeakDb: -1, lra: 11 } };
