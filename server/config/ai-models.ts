/**
 * The ONE place that names the AI providers and models the app uses. Change
 * a setting here (or with the environment variable) and every feature follows.
 * Read at call time, so a changed environment variable applies on restart.
 */
export type DescriptionProvider = "openai" | "anthropic";
/** Per-project choice in the editor: "fast" (cheap, default) or "best". */
export type ClaudeTier = "fast" | "best";

export const AI_MODELS = {
  /** Writing and checking descriptions, analysing scenes (OpenAI). */
  get chat(): string {
    return process.env.AI_CHAT_MODEL || "gpt-4o";
  },
  /** Speech to text for the dialogue transcript (OpenAI). */
  get transcription(): string {
    return process.env.AI_TRANSCRIPTION_MODEL || "whisper-1";
  },
  /** Who writes descriptions from video frames: "anthropic" (default) or "openai". */
  get descriptionProvider(): DescriptionProvider {
    return process.env.AI_DESCRIPTION_PROVIDER === "openai" ? "openai" : "anthropic";
  },
  /** Claude model for the "fast" setting (default): Haiku, about $0.10 per programme hour. */
  get claude(): string {
    return process.env.AI_CLAUDE_MODEL || "claude-haiku-5-5";
  },
  /** Claude model for the "best" setting: Opus, about $3 per programme hour. */
  get claudeBest(): string {
    return process.env.AI_CLAUDE_BEST_MODEL || "claude-opus-5-5";
  },
  /** Golden-set judge: a third model, so neither Haiku nor Opus grades its own work. */
  get judge(): string {
    return process.env.AI_JUDGE_MODEL || "claude-sonnet-5-5";
  },
  /**
   * Optional AI review of description lines (owner's choice, Dec 6, 2026):
   * Sonnet, a different model from the writer (Haiku on Fast, Opus on Best),
   * so it doesn't grade its own work. About 1.5 cents per line.
   */
  get reviewer(): string {
    return process.env.AI_REVIEW_MODEL || "claude-sonnet-5-5";
  },
  /** The Claude model for a project's setting. */
  claudeFor(tier: ClaudeTier | string | null | undefined): string {
    return tier === "best" ? this.claudeBest : this.claude;
  },
  /**
   * Gemini model for the whole-video comparison (roadmap item 9). Golden set
   * only; not wired into the app. Owner's choice (Dec 5, 2026): Gemini 3.8
   * Flash, at its introductory price until Dec 31, 2026. Revisit then: from
   * Jan 1 it costs the same as Gemini 4 Hydrogen. See the prices below.
   */
  get gemini(): string {
    return process.env.AI_GEMINI_MODEL || "gemini-3.8-flash";
  },
  /** Seconds of film either side of a gap in the "window" variant. */
  get geminiWindowSeconds(): number {
    const n = Number(process.env.AI_GEMINI_WINDOW_SECONDS);
    return Number.isFinite(n) && n > 0 ? n : 20;
  },
  /** Claude effort: low | medium | high | xhigh | max. Lower is cheaper and faster. */
  get claudeEffort(): "low" | "medium" | "high" | "xhigh" | "max" {
    const e = process.env.AI_CLAUDE_EFFORT;
    return e === "low" || e === "high" || e === "xhigh" || e === "max" ? e : "medium";
  },
};

/**
 * US dollars per million tokens, for the cost log only (nothing is billed by
 * the app). Check the providers' pricing pages and update when prices change.
 */
export const TOKEN_PRICES_USD_PER_MILLION: Record<string, { input: number; output: number }> = {
  "gpt-4o": { input: 2.5, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  // Google's paid-tier prices, checked on its pricing page Dec 5, 2026.
  // Thinking is billed as output. Gemini 3.8 Flash is on an introductory
  // price until Dec 31, 2026 ($1.50 / $7.50 from Jan 1, 2027): update then.
  "gemini-4-hydrogen": { input: 1.5, output: 7.5 },
  "gemini-3.8-flash": { input: 0.75, output: 3.75 },
  "gemini-4-neon": { input: 3, output: 15 },
  "gemini-4-carbon": { input: 4, output: 20 },
};

/**
 * Tokens Gemini counts per second of video at 1 frame per second, from
 * Google's video docs (Dec 5, 2026): low (Google's default) 66 per frame,
 * high 258, plus 32 for sound and a little metadata.
 */
export const GEMINI_VIDEO_TOKENS_PER_SECOND = { low: 100, high: 300 } as const;

/** Estimated cost of one call, or null if the model has no price on file. */
export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const p = TOKEN_PRICES_USD_PER_MILLION[model];
  return p ? (inputTokens * p.input + outputTokens * p.output) / 1_000_000 : null;
}

/**
 * Transcription prices, US dollars per minute of audio, for the cost log.
 * whisper-1 (OpenAI) is used in development; Amazon Transcribe (standard,
 * first price tier) on the live app. Check both pricing pages when they change.
 */
export const TRANSCRIPTION_USD_PER_MINUTE: Record<string, number> = {
  "whisper-1": 0.006,
  "amazon-transcribe": 0.024,
};

/** Estimated cost of transcribing `audioMs` of audio, or null if the engine has no price on file. */
export function estimateTranscriptionUsd(engine: string, audioMs: number): number | null {
  const perMinute = TRANSCRIPTION_USD_PER_MINUTE[engine];
  return perMinute === undefined ? null : (audioMs / 60_000) * perMinute;
}

/**
 * A rough size of one description draft (a few video frames, the dialogue
 * around the gap, the cast; a one-line answer), for estimates shown before a
 * run. The ledger records the real cost of each call.
 */
export const DRAFT_TOKENS_ESTIMATE = { input: 6_500, output: 200 } as const;

/** Estimated cost of drafting `count` gaps for a project with this setting. Null if the model has no price on file. */
export function estimateDraftsUsd(count: number, tier: ClaudeTier | string | null | undefined): number | null {
  const model = AI_MODELS.descriptionProvider === "openai" ? AI_MODELS.chat : AI_MODELS.claudeFor(tier);
  const one = estimateCostUsd(model, DRAFT_TOKENS_ESTIMATE.input, DRAFT_TOKENS_ESTIMATE.output);
  return one === null ? null : one * count;
}

/** A rough size of one AI review (the line, its frames and the dialogue around it; a short answer). */
export const REVIEW_TOKENS_ESTIMATE = { input: 6_500, output: 250 } as const;

/** Estimated cost of reviewing `count` lines. Null if the model has no price on file. */
export function estimateReviewsUsd(count: number): number | null {
  const one = estimateCostUsd(AI_MODELS.reviewer, REVIEW_TOKENS_ESTIMATE.input, REVIEW_TOKENS_ESTIMATE.output);
  return one === null ? null : one * count;
}
