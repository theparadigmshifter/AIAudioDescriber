import { AI_MODELS } from "../../config/ai-models";
import { ClaudeDescriber } from "./claude-describer";
import { OpenAIDescriber } from "./openai-describer";
import type { Describer } from "./types";

export type { DescribeRequest, DescribeResult, Describer } from "./types";

/** The describer chosen by AI_DESCRIPTION_PROVIDER (default Anthropic/Claude). */
export function getDescriber(): Describer {
  return AI_MODELS.descriptionProvider === "anthropic" ? new ClaudeDescriber() : new OpenAIDescriber();
}
