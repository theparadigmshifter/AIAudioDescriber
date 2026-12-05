const anthropicCreate = jest.fn();
const openaiCreate = jest.fn();

jest.mock("@anthropic-ai/sdk", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ beta: { messages: { create: anthropicCreate } } })),
}));
jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ chat: { completions: { create: openaiCreate } } })),
}));

import { ClaudeDescriber } from "../services/describers/claude-describer";
import { AI_MODELS } from "../config/ai-models";
import { OpenAIDescriber } from "../services/describers/openai-describer";
import { getDescriber } from "../services/describers";

const req = {
  system: "rules",
  text: "context",
  frames: [{ label: "Frame at 1.0s", jpeg: Buffer.from("jpg") }],
};

afterEach(() => {
  delete process.env.AI_DESCRIPTION_PROVIDER;
  delete process.env.AI_CLAUDE_MODEL;
  jest.clearAllMocks();
});

test("provider switch defaults to Claude and can choose OpenAI", () => {
  expect(getDescriber()).toBeInstanceOf(ClaudeDescriber);
  process.env.AI_DESCRIPTION_PROVIDER = "openai";
  expect(getDescriber()).toBeInstanceOf(OpenAIDescriber);
});

test("Claude: Haiku by default, no fallback (Haiku has none); Opus on request with fallback", async () => {
  anthropicCreate.mockResolvedValue({
    stop_reason: "end_turn", model: "claude-haiku-5-5",
    content: [{ type: "text", text: "She runs." }], usage: { input_tokens: 900, output_tokens: 30 },
  });
  await new ClaudeDescriber().describe(req);
  expect(anthropicCreate.mock.calls[0][0].model).toBe("claude-haiku-5-5");
  expect(anthropicCreate.mock.calls[0][0].fallbacks).toBeUndefined();
  await new ClaudeDescriber().describe({ ...req, model: AI_MODELS.claudeFor("best") });
  expect(anthropicCreate.mock.calls[1][0].model).toBe("claude-opus-5-5");
  expect(anthropicCreate.mock.calls[1][0].fallbacks).toBe("default");
  expect(AI_MODELS.claudeFor("fast")).toBe("claude-haiku-5-5");
  expect(AI_MODELS.claudeFor(undefined)).toBe("claude-haiku-5-5");
});

test("OpenAI: frames sent at low detail, text returned as written", async () => {
  openaiCreate.mockResolvedValue({ choices: [{ message: { content: "  She runs.  " } }], usage: { prompt_tokens: 5, completion_tokens: 2 } });
  const r = await new OpenAIDescriber().describe(req);
  const sent = openaiCreate.mock.calls[0][0];
  expect(sent.model).toBe("gpt-4o");
  expect(sent.messages[1].content).toContainEqual(expect.objectContaining({ type: "image_url", image_url: expect.objectContaining({ detail: "low" }) }));
  expect(r).toMatchObject({ text: "She runs.", provider: "openai", inputTokens: 5, outputTokens: 2 });
});

test("Claude on Opus: images as base64, fallback on, effort set", async () => {
  anthropicCreate.mockResolvedValue({
    stop_reason: "end_turn", model: "claude-opus-5-5",
    content: [{ type: "thinking", thinking: "" }, { type: "text", text: "She runs." }],
    usage: { input_tokens: 900, output_tokens: 30 },
  });
  const r = await new ClaudeDescriber().describe({ ...req, model: "claude-opus-5-5" });
  const sent = anthropicCreate.mock.calls[0][0];
  expect(sent.model).toBe("claude-opus-5-5");
  expect(sent.fallbacks).toBe("default");
  expect(sent.betas).toEqual(["server-side-fallback-2026-07-01"]);
  expect(sent.output_config).toEqual({ effort: "medium" });
  expect(sent.thinking).toBeUndefined();
  expect(sent.messages[0].content).toContainEqual(expect.objectContaining({ type: "image", source: expect.objectContaining({ media_type: "image/jpeg" }) }));
  expect(r).toMatchObject({ text: "She runs.", provider: "anthropic", inputTokens: 900, outputTokens: 30 });
});

test("Claude: Haiku is sent without a fallback", async () => {
  process.env.AI_CLAUDE_MODEL = "claude-haiku-5-5";
  anthropicCreate.mockResolvedValue({ stop_reason: "end_turn", model: "claude-haiku-5-5", content: [{ type: "text", text: "x" }], usage: { input_tokens: 1, output_tokens: 1 } });
  await new ClaudeDescriber().describe(req);
  expect(anthropicCreate.mock.calls[0][0].fallbacks).toBeUndefined();
});

test("Claude: a refusal is reported, not turned into an empty description", async () => {
  anthropicCreate.mockResolvedValue({ stop_reason: "refusal", stop_details: { explanation: "policy" }, model: "claude-opus-5-5", content: [], usage: { input_tokens: 1, output_tokens: 0 } });
  await expect(new ClaudeDescriber().describe(req)).rejects.toThrow("declined");
});

test("Claude: reads AIAD_ANTHROPIC_API_KEY when ANTHROPIC_API_KEY is not set", () => {
  const Anthropic = jest.requireMock("@anthropic-ai/sdk").default as jest.Mock;
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  process.env.AIAD_ANTHROPIC_API_KEY = "alt";
  new ClaudeDescriber();
  expect(Anthropic.mock.calls.at(-1)[0]).toEqual({ apiKey: "alt" });
  delete process.env.AIAD_ANTHROPIC_API_KEY;
  if (saved) process.env.ANTHROPIC_API_KEY = saved;
});
