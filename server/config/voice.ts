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
  /** A line that overruns is re-rendered once, at most this much faster (1.15 = 15%). */
  MAX_SPEEDUP: 1.15,
};
