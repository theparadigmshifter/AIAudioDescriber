/** What every description provider receives and returns. */
export interface DescribeRequest {
  /** Standing instructions (Netflix v2.5 rules, length limit). */
  system: string;
  /** The gap's context: dialogue around it, characters, what each frame is. */
  text: string;
  /** JPEG frames in time order; `label` says where each one sits. */
  frames: Array<{ label: string; jpeg: Buffer }>;
  /** Claude model to use (from the project's fast/best setting). Ignored by OpenAI. */
  model?: string;
  /** Longest answer allowed, in tokens (default 16000 for Claude). */
  maxTokens?: number;
}

export interface DescribeResult {
  /** Exactly what the model wrote, trimmed of surrounding whitespace only. */
  text: string;
  provider: "openai" | "anthropic" | "google";
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface Describer {
  describe(req: DescribeRequest): Promise<DescribeResult>;
}
