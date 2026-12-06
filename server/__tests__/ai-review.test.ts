import express from "express";
import request from "supertest";
import { storage } from "../storage";
import { JobRunner } from "../services/jobs";
import { aiReviewHandler } from "../services/job-handlers";
import { buildReviewPrompt, needsAiReview, parseReview } from "../services/ai-review";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { registerJobRoutes } from "../routes/jobs";
import { reviewRouter } from "../routes/review";
import { currentAiReview } from "@shared/script";
import { effectiveScore } from "@shared/line-review";
import { estimateReviewsUsd } from "../config/ai-models";
import type { Describer } from "../services/describers";
import type { GapFrame } from "../services/frames";

const frames = async (_s: string, a: number): Promise<GapFrame[]> => [{ ms: a, role: "inside", jpeg: Buffer.from("x") }];
const reviewer = (answers: string[]): Describer & { calls: number; prompts: string[] } => {
  const d = {
    calls: 0, prompts: [] as string[],
    async describe(req: { text: string }) {
      d.prompts.push(req.text);
      return { text: answers[d.calls++ % answers.length], provider: "anthropic", model: "claude-sonnet-5-5", inputTokens: 6000, outputTokens: 60 };
    },
  };
  return d as any;
};

async function project() {
  const f = await storage.createFile({
    filename: "r.mp4", originalName: "r.mp4", fileName: "r.mp4", size: 1, mimeType: "video/mp4", s3Key: "uploads/r.mp4", status: "transcribed",
    transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "So.", speaker: "B" }, { start: 12, end: 13, text: "Bye.", speaker: "A" }],
    metadata: { duration: 18 },
  } as any);
  const slots = (await getOrCreateScript(f.id))!.filter((r) => r.type === "ad" && r.endMs - r.startMs >= 4000);
  return { f, slots };
}

describe("AI review", () => {
  test("reads the reviewer's JSON safely", () => {
    expect(parseReview('{"score": 92, "reasons": []}')).toEqual({ score: 92, reasons: [] });
    expect(parseReview('Here: {"score": 140, "reasons": ["a", 3, " b "]}')).toEqual({ score: 100, reasons: ["a", "b"] });
    expect(parseReview("Looks fine to me.")).toBeNull();
    expect(parseReview('{"score": "high"}')).toBeNull();
  });

  test("the stricter of the rule and AI scores counts; a score is only current for the words it reviewed", () => {
    expect(effectiveScore(100, null)).toBe(100);
    expect(effectiveScore(100, 70)).toBe(70);
    expect(effectiveScore(60, 95)).toBe(60);
    expect(currentAiReview({ description: "A.", aiScore: 80, aiReasons: ["x"], aiReviewedText: "A." })).toEqual({ aiScore: 80, aiReasons: ["x"] });
    expect(currentAiReview({ description: "B.", aiScore: 80, aiReasons: ["x"], aiReviewedText: "A." })).toEqual({ aiScore: null, aiReasons: [] });
  });

  test("the prompt carries the line and the dialogue, and asks for a score, not a rewrite", async () => {
    const { f, slots } = await project();
    await saveSegmentEdit(f.id, slots[0].id, { description: "Maya pockets the map." });
    const rows = (await getOrCreateScript(f.id))!;
    const { system, text } = buildReviewPrompt(rows, rows.find((r) => r.id === slots[0].id)!);
    expect(text).toContain("Maya pockets the map.");
    expect(text).toContain("Hi.");
    expect(system).toMatch(/Do not rewrite/);
    expect(system).toMatch(/JSON only/);
  });

  test("the job scores lines with words, never changes them, skips current ones, and Approve all uses the stricter score", async () => {
    const { f, slots } = await project();
    const [a, b] = slots;
    await saveSegmentEdit(f.id, a.id, { description: "Maya pockets the map." });
    await saveSegmentEdit(f.id, b.id, { description: "Tom waves." });
    const ai = reviewer(['{"score": 95, "reasons": []}', '{"score": 60, "reasons": ["Tom is not in the frames."]}']);
    const runner = new JobRunner(storage, { ai_review: aiReviewHandler(ai, { resolveSource: async () => "x.mp4", grabFrames: frames }) });
    const { job } = await runner.enqueue({ fileId: f.id, kind: "ai_review" });
    await runner.tick(); await runner.idle();
    const done = (await storage.getJob(job.id))!;
    expect(done).toMatchObject({ status: "done", progressDone: 2, progressTotal: 2 });
    expect(done.result).toMatchObject({ reviewed: 2, total: 2, failed: [] });
    expect((done.result as any).estimatedCostUsd).toBeGreaterThan(0);

    const rows = (await getOrCreateScript(f.id))!;
    const rowA = rows.find((r) => r.id === a.id)!, rowB = rows.find((r) => r.id === b.id)!;
    expect(rowA).toMatchObject({ description: "Maya pockets the map.", aiScore: 95 });
    expect(rowB).toMatchObject({ description: "Tom waves.", aiScore: 60, aiReasons: ["Tom is not in the frames."] });
    expect(rows.filter(needsAiReview)).toHaveLength(0);

    // Spending is recorded under "review".
    const usage = (await storage.listAiUsageSince(new Date(Date.now() - 60_000))).filter((u) => u.fileId === f.id);
    expect(usage.map((u) => u.kind)).toEqual(["review", "review"]);

    // Running it again reviews nothing (no paid call).
    const again = await runner.enqueue({ fileId: f.id, kind: "ai_review" });
    await runner.tick(); await runner.idle();
    expect(ai.calls).toBe(2);
    expect((await storage.getJob(again.job.id))!.result).toMatchObject({ reviewed: 0, total: 0 });

    // The editor sees the AI score; Approve all at 85 approves A (rule 100, AI 95) but not B (AI 60).
    const app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => { req.session = { userId: null, username: "studio-owner", owner: true }; next(); });
    app.use("/api", reviewRouter);
    const approveAll = await request(app).post(`/api/script/${f.id}/approve-all`).send({ min: 85 });
    expect(approveAll.body).toMatchObject({ approved: 1, belowLevel: 1 });
    const after = new Map((await getOrCreateScript(f.id))!.map((r) => [r.id, r.reviewStatus]));
    expect(after.get(a.id)).toBe("approved");
    expect(after.get(b.id)).toBe("draft");

    // Editing a line makes its score stale: it needs a review again.
    await saveSegmentEdit(f.id, b.id, { description: "Tom waves goodbye." });
    expect((await getOrCreateScript(f.id))!.filter(needsAiReview).map((r) => r.id)).toEqual([b.id]);
  });

  test("an unusable answer leaves the line unscored and is reported", async () => {
    const { f, slots } = await project();
    await saveSegmentEdit(f.id, slots[0].id, { description: "Rain streaks the window." });
    const runner = new JobRunner(storage, { ai_review: aiReviewHandler(reviewer(["I think it's good."]), { resolveSource: async () => "x.mp4", grabFrames: frames }) });
    const { job } = await runner.enqueue({ fileId: f.id, kind: "ai_review" });
    await runner.tick(); await runner.idle();
    expect((await storage.getJob(job.id))!.result).toMatchObject({ reviewed: 0, failed: [slots[0].id] });
    expect((await storage.getScriptSegment(slots[0].id))!.aiScore).toBeNull();
  });

  test("routes: the estimate comes first; nothing to review is refused", async () => {
    const { f, slots } = await project();
    const enqueued: any[] = [];
    const app = express();
    app.use((req: any, _res, next) => { req.session = { userId: null, username: "studio-owner", owner: true }; next(); });
    registerJobRoutes(app, storage, { enqueue: async (j: any) => { enqueued.push(j); return storage.createJob(j); } } as any);
    expect((await request(app).post(`/api/files/${f.id}/jobs/ai-review`)).status).toBe(400);
    await saveSegmentEdit(f.id, slots[0].id, { description: "Maya pockets the map." });
    const est = await request(app).get(`/api/files/${f.id}/ai-review/estimate`);
    expect(est.body).toEqual({ lines: 1, estimatedUsd: estimateReviewsUsd(1) });
    expect(est.body.estimatedUsd).toBeGreaterThan(0.005);
    expect(est.body.estimatedUsd).toBeLessThan(0.05);
    const start = await request(app).post(`/api/files/${f.id}/jobs/ai-review`);
    expect(start.status).toBe(202);
    expect(enqueued).toEqual([expect.objectContaining({ fileId: f.id, kind: "ai_review" })]);
  });
});
