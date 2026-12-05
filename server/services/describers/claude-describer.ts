import Anthropic from "@anthropic-ai/sdk";
import { AI_MODELS } from "../../config/ai-models";
import type { DescribeRequest, DescribeResult, Describer } from "./types";

/**
 * Descriptions from Claude (Haiku by default, Opus on "best"). Reads ANTHROPIC_API_KEY,
 * or AIAD_ANTHROPIC_API_KEY where the host keeps ANTHROPIC_* names for itself
 * (Claude Code cloud sessions do). Thinking is adaptive
 * (the model decides how much to think); `AI_CLAUDE_EFFORT` sets how hard.
 *
 * Server-side fallback is on: if a safety check declines a request (rare,
 * but possible on violent or adult scenes), Anthropic retries it on another
 * Claude model inside the same call instead of failing. Haiku has no
 * fallback, so it is sent without one.
 */
export class ClaudeDescriber implements Describer {
  private client = new Anthropic({
    // Trimmed: a key pasted with a stray space, newline or quotes is refused as "Invalid bearer token".
    apiKey: (process.env.ANTHROPIC_API_KEY || process.env.AIAD_ANTHROPIC_API_KEY || "").trim().replace(/^["']|["']$/g, "") || undefined,
  });

  async describe(req: DescribeRequest): Promise<DescribeResult> {
    const model = req.model ?? AI_MODELS.claude;
    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    for (const f of req.frames) {
      content.push({ type: "text", text: f.label });
      content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: f.jpeg.toString("base64") } });
    }
    content.push({ type: "text", text: req.text });

    const withFallback = !model.startsWith("claude-haiku");
    const response = await this.client.beta.messages.create({
      model,
      max_tokens: req.maxTokens ?? 16000,
      system: req.system,
      output_config: { effort: AI_MODELS.claudeEffort },
      messages: [{ role: "user", content }],
      ...(withFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });

    if (response.stop_reason === "refusal") {
      const why = response.stop_details?.explanation ?? "no reason given";
      throw new Error(`Claude declined to describe this gap (${why}).`);
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    return {
      text,
      provider: "anthropic",
      model: response.model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  }
}
