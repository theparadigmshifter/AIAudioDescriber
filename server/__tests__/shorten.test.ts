jest.mock("openai");
jest.mock("@anthropic-ai/sdk");

import express from "express";
import type { AddressInfo } from "net";
import { suggestShorter } from "../services/shorten";
import { createWorkflowRoutes } from "../routes/workflow";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import type { DescribeRequest, Describer } from "../services/describers";
import { maxCharsForGap } from "@shared/timing";

const LONG = "Walter slowly walks across the cluttered living room toward the window and stares out at the street.";

function fakeDescriber(reply: string) {
  const calls: DescribeRequest[] = [];
  const d: Describer = {
    async describe(req) {
      calls.push(req);
      return { text: reply, provider: "anthropic", model: req.model ?? "?", inputTokens: 100, outputTokens: 20 };
    },
  };
  return { d, calls };
}

async function firstSlot() {
  const slot = (await getOrCreateScript(1))!.find((r) => r.type === "ad")!;
  await saveSegmentEdit(1, slot.id, { description: LONG });
  return slot;
}

test("suggests a shorter line, aimed at the gap's limit, and saves nothing", async () => {
  const slot = await firstSlot();
  const { d, calls } = fakeDescriber('"Walter stares out the window."');
  const r = await suggestShorter(1, slot.id, { describer: d });
  expect(r.suggestion).toBe("Walter stares out the window.");
  expect(r.targetChars).toBe(maxCharsForGap((slot.endMs - slot.startMs) / 1000));
  expect(calls[0].system).toContain(`at most ${r.targetChars} characters`);
  expect(calls[0].frames).toEqual([]);
  // Saved text is unchanged.
  const after = (await getOrCreateScript(1))!.find((x) => x.id === slot.id)!;
  expect(after.description).toBe(LONG);
});

test("voice overrun tightens the target; project's model setting is used", async () => {
  const slot = await firstSlot();
  await storage.updateFile(1, { aiTier: "best" });
  const { d, calls } = fakeDescriber("Walter looks out.");
  const r = await suggestShorter(1, slot.id, { describer: d, text: "Walter walks to the window and looks out.", charsToCut: 10 });
  expect(r.targetChars).toBeLessThanOrEqual("Walter walks to the window and looks out.".length - 10);
  expect(calls[0].model).toBe("claude-opus-5-5");
  await storage.updateFile(1, { aiTier: "fast" });
});

describe("routes", () => {
  let base = "";
  let server: ReturnType<express.Express["listen"]>;
  beforeAll(() => {
    const app = express();
    app.use(express.json());
    app.use("/api", createWorkflowRoutes(storage));
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server.close());
  const put = (path: string, body: unknown) =>
    fetch(base + path, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  test("model switch: fast = Haiku, best = Opus, bad input refused", async () => {
    expect((await put("/files/1/ai-tier", { aiTier: "turbo" })).status).toBe(400);
    expect((await put("/files/99999/ai-tier", { aiTier: "best" })).status).toBe(404);
    expect(await (await put("/files/1/ai-tier", { aiTier: "best" })).json()).toEqual({ success: true, aiTier: "best", model: "claude-opus-5-5" });
    expect(await (await put("/files/1/ai-tier", { aiTier: "fast" })).json()).toEqual({ success: true, aiTier: "fast", model: "claude-haiku-5-5" });
  });

  test("shorten: 404 for a missing line", async () => {
    const r = await fetch(`${base}/script/1/segments/99999/shorten`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(r.status).toBe(404);
  });
});
