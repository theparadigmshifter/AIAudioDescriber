/** Auto: draft every empty gap, voice every line, build the AD track, in one job. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { storage } from "../storage";
import { JobRunner } from "../services/jobs";
import { autoHandler } from "../services/job-handlers";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { approve } from "../services/readiness";
import { registerJobRoutes } from "../routes/jobs";
import type { Describer } from "../services/describers";
import type { GapFrame } from "../services/frames";
import type { AutoResult } from "@shared/jobs";
import { editorReadiness, readTakeAudio, removeTakeAudio } from "../services/take-audio";

const frames = async (_s: string, a: number, b: number): Promise<GapFrame[]> => [{ ms: a, role: "inside", jpeg: Buffer.from("x") }, { ms: b, role: "after", jpeg: Buffer.from("y") }];
const describer: Describer = { async describe() { return { text: "She waits.", provider: "anthropic", model: "claude-haiku-5-5", inputTokens: 100, outputTokens: 10 }; } };
const project = () => storage.createFile({
  filename: "auto.mp4", originalName: "auto.mp4", fileName: "auto.mp4", size: 1, mimeType: "video/mp4", s3Key: "uploads/auto.mp4",
  status: "transcribed", transcript: [{ start: 0, end: 2, text: "Hi.", speaker: "A" }, { start: 6, end: 8, text: "Bye.", speaker: "B" }], metadata: { duration: 12 },
} as any);

test("drafts the empty gaps, keeps written lines, voices everything and builds the track", async () => {
  const f = await project();
  const slots = (await getOrCreateScript(f.id))!.filter((r) => r.type === "ad");
  await approve(f.id, "cast");
  await saveSegmentEdit(f.id, slots[0].id, { description: "Written by a person." });
  const runner = new JobRunner(storage, { auto: autoHandler(describer, { resolveSource: async () => "x.mp4", grabFrames: frames }) });
  const { job } = await runner.enqueue({ fileId: f.id, kind: "auto", input: { toDraft: slots.length - 1 } });
  await runner.tick(); await runner.idle();
  const done = (await storage.getJob(job.id))!;
  expect(done.status).toBe("done");
  const r = done.result as AutoResult;
  expect(r).toMatchObject({ drafted: slots.length - 1, toDraft: slots.length - 1, failed: [], voiced: slots.length, trackBuilt: true });
  expect(done.progressDone).toBe(done.progressTotal);
  const after = (await getOrCreateScript(f.id))!.filter((x) => x.type === "ad");
  expect(after[0].description).toBe("Written by a person.");
  // Nothing is approved for the person: drafts stay drafts.
  expect(after.slice(1).every((x) => x.description === "She waits." && (x.reviewStatus ?? "draft") === "draft")).toBe(true);
  // Every line got take 1, its audio kept, so Play in the editor is instant.
  for (const x of after) {
    const takes = await storage.listTakes(x.id);
    expect(takes.map((t) => t.text)).toEqual([x.description]);
    expect(await readTakeAudio(f.id, takes[0].id)).not.toBeNull();
  }
  // The editor may open: every line voiced, the AD track built from the script as it is.
  expect(await editorReadiness(f.id, (await getOrCreateScript(f.id))!)).toMatchObject({ ready: true, lines: after.length, unvoiced: 0, trackCurrent: true });
  // A changed line has no take yet and the track is out of date: not ready.
  await saveSegmentEdit(f.id, after[1].id, { description: "She waits by the door." });
  expect(await editorReadiness(f.id, (await getOrCreateScript(f.id))!)).toMatchObject({ ready: false, unvoiced: 1, trackCurrent: false });
  await removeTakeAudio(f.id);
  expect(await readTakeAudio(f.id, (await storage.listTakes(after[0].id))[0].id)).toBeNull();
}, 30_000);

describe("routes", () => {
  const enqueued: any[] = [];
  const fakeRunner = { enqueue: async (j: any) => { enqueued.push(j); return storage.createJob(j); } };
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => { req.session = { userId: null, username: "studio-owner", owner: true }; next(); });
  registerJobRoutes(app, storage, fakeRunner as any);

  test("the estimate says what Auto will do and what blocks it; start waits for the cast", async () => {
    const f = await project();
    const est = await request(app).get(`/api/files/${f.id}/auto/estimate`);
    expect(est.status).toBe(200);
    expect(est.body).toMatchObject({ withWords: 0, ready: false, castApproved: false });
    expect(est.body.toDraft).toBeGreaterThan(0);
    expect(est.body.estimatedUsd).toBeGreaterThan(0);
    expect(est.body.estimatedUsd).toBeLessThan(0.1);

    const blocked = await request(app).post(`/api/files/${f.id}/jobs/auto`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.blockers.length).toBeGreaterThan(0);
    expect(enqueued).toHaveLength(0);

    await approve(f.id, "cast");
    const started = await request(app).post(`/api/files/${f.id}/jobs/auto`);
    expect(started.status).toBe(202);
    expect(enqueued[0]).toMatchObject({ kind: "auto", input: { toDraft: est.body.toDraft } });
    expect(started.body.job).toMatchObject({ kind: "auto", input: { toDraft: est.body.toDraft } });
    expect((await request(app).get(`/api/files/999999/auto/estimate`)).status).toBe(404);
    // Nothing voiced yet: the editor isn't ready to open after Auto.
    const ready = await request(app).get(`/api/files/${f.id}/auto/ready`);
    expect(ready.status).toBe(200);
    expect(ready.body).toMatchObject({ ready: false, lines: 0 });
    expect((await request(app).get(`/api/files/999999/auto/ready`)).status).toBe(404);
  });
});

test("leaves gaps too short to describe (under 1.5 s) empty", async () => {
  // Dialogue 0-2 s and 2.7-4 s leaves a 0.7 s gap; 4-12 s is a real gap.
  const f = await storage.createFile({
    filename: "short.mp4", originalName: "short.mp4", fileName: "short.mp4", size: 1, mimeType: "video/mp4", s3Key: "uploads/short.mp4",
    status: "transcribed", transcript: [{ start: 0, end: 2, text: "Hi.", speaker: "A" }, { start: 2.7, end: 4, text: "Bye.", speaker: "B" }], metadata: { duration: 12 },
  } as any);
  await approve(f.id, "cast");
  const slots = (await getOrCreateScript(f.id))!.filter((r) => r.type === "ad");
  const short = slots.filter((r) => r.endMs - r.startMs < 1500);
  expect(short.length).toBeGreaterThan(0);
  const runner = new JobRunner(storage, { auto: autoHandler(describer, { resolveSource: async () => "x.mp4", grabFrames: frames }) });
  const { job } = await runner.enqueue({ fileId: f.id, kind: "auto", input: { toDraft: slots.length - short.length } });
  await runner.tick(); await runner.idle();
  const r = (await storage.getJob(job.id))!.result as AutoResult;
  expect(r.toDraft).toBe(slots.length - short.length);
  const after = (await getOrCreateScript(f.id))!.filter((x) => x.type === "ad");
  for (const s of after) expect(s.description).toBe(s.endMs - s.startMs < 1500 ? "" : "She waits.");
}, 30_000);
