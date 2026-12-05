import type { StretchEngine } from "../services/tts/stretch";

/** Voice settings. Read at call time; environment variables override. */
export const VOICE = {
  /** "kokoro" (free, default) or "silent" (tests). ElevenLabs comes in Phase 3. */
  get engine(): string {
    return process.env.TTS_ENGINE || "kokoro";
  },
  /** Where rendered lines are kept so an unchanged line is never rendered twice. */
  get cacheDir(): string | undefined {
    return process.env.TTS_CACHE_DIR;
  },
  /** Step 1: a line that overruns is re-rendered by the voice itself, at most this much faster (1.15 = 15%). */
  MAX_SPEEDUP: 1.15,
  /** "New take: slower" never goes below this (0.85 = 15% slower than normal). */
  MIN_SPEED: 0.85,
  /** How much one "slower" or "faster" new take changes the speed (0.05 = 5%). */
  TAKE_SPEED_STEP: 0.05,
  /**
   * Step 2: if it still overruns, the audio is time-stretched (same pitch).
   * This caps the TOTAL speed-up from both steps (1.25 = 25% faster than
   * normal). Past this, speech starts to sound rushed; the writer is offered
   * a shorter version instead.
   */
  MAX_TOTAL_SPEEDUP: 1.25,
  /**
   * Silence trim on every rendered line, before any speed-up or stretch
   * (like Pro Tools' Strip Silence, edges only). Kokoro pads each line with
   * about 0.3 s of silence at each end; without this it counts against the gap.
   * Threshold is a peak level in dBFS; the pads keep a little air so the
   * first consonant and the last word's decay are not clipped.
   */
  TRIM: { thresholdDb: -50, padInMs: 30, padOutMs: 80 },
  /** "atempo" (default, in every ffmpeg) or "rubberband" (compare by ear). */
  get stretchEngine(): StretchEngine {
    return process.env.VOICE_STRETCH_ENGINE === "rubberband" ? "rubberband" : "atempo";
  },
};
