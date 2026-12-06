/**
 * The AI spending guard: limits checked before a paid call, every call
 * written to the ledger, one job per line at a time, and the routes answer
 * a reached limit with 429 before any work is done.
 */
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { MemStorage } from "../storage";
import {
  AiBusyError, AiLimitError, MAX_DRAFT_BATCH, checkAiAllowance, guardDescriber, onceAtATime,
  recordTranscription, startOfDay, usageSummary, type AiContext,
} from "../services/ai-guard";
import type { Describer } from "../services/describers";

const ENV = { ...process.env };
afterEach(() => { process.env = { ...ENV }; });

// 1M input + 1M output tokens of Claude Haiku 5.5 = $0.10 + $0.50 = $0.60 a call.
const pricey: Describer = {
  describe: async () => ({ text: "A man waves.", provider: "anthropic", model: "claude-haiku-5-5", inputTokens: 1_000_000, outputTokens: 1_000_000 }),
};
const ctx = (storage: MemStorage, over: Partial<AiContext> = {}): AiContext =>
  ({ storage, userId: 7, owner: false, fileId: 3, kind: "draft", ...over });

describe("the ledger", () => {
  test("every call is written with who, where, which model and the estimated cost", async () => {
    const storage = new MemStorage();
    const out = await guardDescriber(ctx(storage), pricey).describe({ system: "", text: "", frames: [] });
    expect(out.text).toBe("A man waves."); // the model's words, untouched
    const [row] = await storage.listAiUsageSince(startOfDay());
    expect(row).toMatchObject({ userId: 7, fileId: 3, kind: "draft", model: "claude-haiku-5-5", costMicroUsd: 600_000 });
  });

  test("a model with no price on file is recorded without a cost, not as free", async () => {
    const storage = new MemStorage();
    const unknown: Describer = { describe: async () => ({ text: "x", provider: "openai", model: "mystery", inputTokens: 5, outputTokens: 5 }) };
    await guardDescriber(ctx(storage), unknown).describe({ system: "", text: "", frames: [] });
    expect((await storage.listAiUsageSince(startOfDay()))[0].costMicroUsd).toBeNull();
    expect((await usageSummary(storage)).last30Days.byModel.mystery).toMatchObject({ calls: 1, unpriced: 1 });
  });

  test("transcriptions are recorded by length", async () => {
    const storage = new MemStorage();
    await recordTranscription(ctx(storage, { kind: "transcribe" }), "whisper-1", 10 * 60_000);
    await recordTranscription(ctx(storage, { kind: "transcribe" }), "amazon-transcribe", 60_000);
    const rows = await storage.listAiUsageSince(startOfDay());
    expect(rows.map((r) => [r.provider, r.audioMs, r.costMicroUsd])).toEqual([["openai", 600_000, 60_000], ["aws", 60_000, 24_000]]);
  });
});

describe("daily limits", () => {
  test("a tester is stopped at their own limit; nothing is sent to the model", async () => {
    process.env.AI_DAILY_LIMIT_USD_PER_TESTER = "1";
    const storage = new MemStorage();
    let calls = 0;
    const counted: Describer = { describe: async (r) => { calls++; return pricey.describe(r); } };
    const d = guardDescriber(ctx(storage, { fileId: null }), counted);
    await d.describe({ system: "", text: "", frames: [] }); // $0.60
    await d.describe({ system: "", text: "", frames: [] }); // $1.20: at the limit after this one
    await expect(d.describe({ system: "", text: "", frames: [] })).rejects.toBeInstanceOf(AiLimitError);
    expect(calls).toBe(2);
    // Another tester is not affected.
    await expect(checkAiAllowance(ctx(storage, { userId: 8, fileId: null }))).resolves.toBeUndefined();
  });

  test("a project is stopped at its limit, whoever works on it", async () => {
    process.env.AI_DAILY_LIMIT_USD_PER_PROJECT = "0.5";
    const storage = new MemStorage();
    await guardDescriber(ctx(storage), pricey).describe({ system: "", text: "", frames: [] });
    await expect(checkAiAllowance(ctx(storage, { userId: 9 }))).rejects.toMatchObject({ status: 429, message: expect.stringContaining("project") });
    await expect(checkAiAllowance(ctx(storage, { userId: 9, fileId: 4 }))).resolves.toBeUndefined();
  });

  test("the owner skips the tester and project limits but not the app-wide one", async () => {
    process.env.AI_DAILY_LIMIT_USD_PER_TESTER = "0";
    process.env.AI_DAILY_LIMIT_USD_PER_PROJECT = "0";
    process.env.AI_DAILY_LIMIT_USD_TOTAL = "1";
    const storage = new MemStorage();
    const owner = ctx(storage, { owner: true, userId: 1 });
    await guardDescriber(owner, pricey).describe({ system: "", text: "", frames: [] });
    await guardDescriber(owner, pricey).describe({ system: "", text: "", frames: [] });
    await expect(checkAiAllowance(owner)).rejects.toMatchObject({ message: expect.stringContaining("The app has reached") });
  });

  test("yesterday's spending doesn't count today", async () => {
    process.env.AI_DAILY_LIMIT_USD_PER_TESTER = "0.5";
    const storage = new MemStorage();
    await guardDescriber(ctx(storage), pricey).describe({ system: "", text: "", frames: [] });
    const tomorrow = new Date(Date.now() + 86_400_000);
    await expect(checkAiAllowance(ctx(storage), tomorrow)).resolves.toBeUndefined();
  });
});

describe("one job per line at a time", () => {
  const locks = new MemStorage();
  test("a second request while the first runs is refused; after it ends, allowed", async () => {
    let release!: () => void;
    const first = onceAtATime(locks, "draft:1:2", "busy", () => new Promise<string>((r) => { release = () => r("done"); }));
    await expect(onceAtATime(locks, "draft:1:2", "busy", async () => "again")).rejects.toBeInstanceOf(AiBusyError);
    await expect(onceAtATime(locks, "draft:1:3", "busy", async () => "other line")).resolves.toBe("other line");
    release();
    await expect(first).resolves.toBe("done");
    await expect(onceAtATime(locks, "draft:1:2", "busy", async () => "again")).resolves.toBe("again");
  });

  test("a failed job frees the line", async () => {
    await expect(onceAtATime(locks, "k", "busy", async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    await expect(onceAtATime(locks, "k", "busy", async () => 1)).resolves.toBe(1);
  });
});

describe("routes", () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    const { createWorkflowRoutes } = await import("../routes/workflow");
    const { storage } = await import("../storage");
    const app = express();
    app.use(express.json());
    app.use("/api", createWorkflowRoutes(storage));
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server.close());
  const post = (path: string, body?: unknown) =>
    fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  test("a reached limit answers 429 on draft, draft-all and shorter, before any work", async () => {
    process.env.AI_DAILY_LIMIT_USD_TOTAL = "0";
    for (const path of ["/script/1/segments/2/draft", "/script/1/generate-ad", "/script/1/segments/2/shorten"]) {
      const res = await post(path, {});
      expect(res.status).toBe(429);
      expect((await res.json()).limit).toBe(true);
    }
  });

  test(`at most ${MAX_DRAFT_BATCH} slots per draft request`, async () => {
    const ids = Array.from({ length: MAX_DRAFT_BATCH + 1 }, (_, i) => i + 1);
    expect((await post("/script/1/generate-ad", { segmentIds: ids })).status).toBe(400);
  });
});
