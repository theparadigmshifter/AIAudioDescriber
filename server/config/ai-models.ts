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
  /** The Claude model for a project's setting. */
  claudeFor(tier: ClaudeTier | string | null | undefined): string {
    return tier === "best" ? this.claudeBest : this.claude;
  },
  /**
   * Gemini model for the whole-video comparison (roadmap item 9). Golden set
   * only; not wired into the app. Owner to confirm the model against Google's
   * live pricing page before the first paid run.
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
  // NOT VERIFIED against Google's pricing page (its host is not reachable from
  // the build environment). Standard price from Jan 1, 2027 per a search
  // snippet; an introductory $0.75 / $3.75 is reported until Dec 31, 2026.
  // Using the higher figure keeps estimates on the safe side.
  "gemini-3.8-flash": { input: 1.5, output: 7.5 },
};

/**
 * Tokens Gemini counts per second of video (picture at 1 frame/s plus sound).
 * From Google's video docs as last read (about 258 per frame at default
 * resolution, 66 at low, plus 32 for audio); verify when the docs are reachable.
 */
export const GEMINI_VIDEO_TOKENS_PER_SECOND = { default: 290, low: 98 } as const;

/** Estimated cost of one call, or null if the model has no price on file. */
export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const p = TOKEN_PRICES_USD_PER_MILLION[model];
  return p ? (inputTokens * p.input + outputTokens * p.output) / 1_000_000 : null;
}
