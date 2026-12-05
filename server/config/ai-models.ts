/**
 * The ONE place that names the AI providers and models the app uses. Change
 * a setting here (or with the environment variable) and every feature follows.
 * Read at call time, so a changed environment variable applies on restart.
 */
export type DescriptionProvider = "openai" | "anthropic";

export const AI_MODELS = {
  /** Writing and checking descriptions, analysing scenes (OpenAI). */
  get chat(): string {
    return process.env.AI_CHAT_MODEL || "gpt-4o";
  },
  /** Speech to text for the dialogue transcript (OpenAI). */
  get transcription(): string {
    return process.env.AI_TRANSCRIPTION_MODEL || "whisper-1";
  },
  /** Who writes descriptions from video frames: "openai" or "anthropic". */
  get descriptionProvider(): DescriptionProvider {
    return process.env.AI_DESCRIPTION_PROVIDER === "anthropic" ? "anthropic" : "openai";
  },
  /** Claude model used when the description provider is "anthropic". */
  get claude(): string {
    return process.env.AI_CLAUDE_MODEL || "claude-opus-5-5";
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
};

/** Estimated cost of one call, or null if the model has no price on file. */
export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const p = TOKEN_PRICES_USD_PER_MILLION[model];
  return p ? (inputTokens * p.input + outputTokens * p.output) / 1_000_000 : null;
}
