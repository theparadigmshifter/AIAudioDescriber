import OpenAI from "openai";
import { AI_MODELS } from "../../config/ai-models";
import type { DescribeRequest, DescribeResult, Describer } from "./types";

/** Descriptions from OpenAI, with frames sent at "low" detail (cheapest). */
export class OpenAIDescriber implements Describer {
  private client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  async describe(req: DescribeRequest): Promise<DescribeResult> {
    const model = AI_MODELS.chat;
    const content: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [{ type: "text", text: req.text }];
    for (const f of req.frames) {
      content.push({ type: "text", text: f.label });
      content.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${f.jpeg.toString("base64")}`, detail: "low" } });
    }
    const response = await this.client.chat.completions.create({
      model,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content },
      ],
      max_tokens: 300,
    });
    return {
      text: (response.choices[0]?.message?.content ?? "").trim(),
      provider: "openai",
      model,
      inputTokens: response.usage?.prompt_tokens ?? 0,
      outputTokens: response.usage?.completion_tokens ?? 0,
    };
  }
}
