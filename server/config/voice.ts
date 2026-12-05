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
  /**
   * Step 2: if it still overruns, the audio is time-stretched (same pitch).
   * This caps the TOTAL speed-up from both steps (1.25 = 25% faster than
   * normal). Past this, speech starts to sound rushed; the writer is offered
   * a shorter version instead.
   */
  MAX_TOTAL_SPEEDUP: 1.25,
  /** "atempo" (default, in every ffmpeg) or "rubberband" (compare by ear). */
  get stretchEngine(): StretchEngine {
    return process.env.VOICE_STRETCH_ENGINE === "rubberband" ? "rubberband" : "atempo";
  },
};
