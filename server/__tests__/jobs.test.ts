import { MemStorage, storage as appStorage } from "../storage";
import { JobRunner, JobError, jobView, type JobHandler } from "../services/jobs";
import { STOPPED_TOO_OFTEN } from "@shared/jobs";
import { draftAllHandler, transcribeHandler } from "../services/job-handlers";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { approve } from "../services/readiness";
import type { Describer } from "../services/describers";
import type { GapFrame } from "../services/frames";

const project = async (st: MemStorage | typeof appStorage, over: Record<string, unknown> = {}) =>
  st.createFile({ filename: "j.mp4", originalName: "j.mp4", fileName: "j.mp4", size: 1, mimeType: "video/mp4", s3Key: "uploads/j.mp4", status: "uploaded", ...over } as any);

const handler = (run: JobHandler["run"], over: Partial<JobHandler> = {}): JobHandler => ({ run, timeoutMs: 60_000, maxAttempts: 3, ...over });

describe("background jobs", () => {
  it("runs a job once, with progress and a result; a second start returns the same job", async () => {
    const st = new MemStorage();
    const f = await project(st);
    let runs = 0;
    const runner = new JobRunner(st, { draft_all: handler(async ({ progress }) => { runs++; await progress(2, 2); return { ok: true }; }) });
    const a = await runner.enqueue({ fileId: f.id, kind: "draft_all" });
    const b = await runner.enqueue({ fileId: f.id, kind: "draft_all" });
    expect(b).toMatchObject({ created: false, job: { id: a.job.id } });
    await runner.tick();
    await runner.idle();
    expect(runs).toBe(1);
    expect(await st.getJob(a.job.id)).toMatchObject({ status: "done", progressDone: 2, progressTotal: 2, result: { ok: true }, lockedBy: null });
    // Finished: a new one may start.
    expect((await runner.enqueue({ fileId: f.id, kind: "draft_all" })).created).toBe(true);
  });

  it("picks up a job whose server stopped mid-job (its lease ran out)", async () => {
    const st = new MemStorage();
    const f = await project(st);
    await st.createJob({ fileId: f.id, kind: "ad_track" });
    // A server takes it, then disappears without finishing.
    const gone = await st.claimJob("old-server", -1, ["ad_track"]);
    expect(gone).toMatchObject({ status: "running", attempts: 1 });
    const runner = new JobRunner(st, { ad_track: handler(async () => "built") });
    await runner.tick();
    await runner.idle();
    expect(await st.getJob(gone!.id)).toMatchObject({ status: "done", attempts: 2, result: "built" });
  });

  it("gives up after too many restarts, and tidies up", async () => {
    const st = new MemStorage();
    const f = await project(st, { status: "transcribing" });
    const { job } = await st.createJob({ fileId: f.id, kind: "transcribe", maxAttempts: 2 });
    await st.claimJob("a", -1, ["transcribe"]);
    await st.claimJob("b", -1, ["transcribe"]);
    let ran = false;
    const runner = new JobRunner(st, { transcribe: { ...transcribeHandler(async () => { ran = true; return { lines: [], engine: "whisper-1", language: "en" }; }), maxAttempts: 2 } });
    await runner.tick();
    await runner.idle();
    expect(ran).toBe(false);
    expect(await st.getJob(job.id)).toMatchObject({ status: "failed", error: STOPPED_TOO_OFTEN });
    // The Library never stays on "Transcribing".
    expect(await st.getFile(f.id)).toMatchObject({ status: "failed" });
  });

  it("stops when asked: waiting jobs at once, running ones at their next step", async () => {
    const st = new MemStorage();
    const f = await project(st);
    const waiting = await st.createJob({ fileId: f.id, kind: "ad_track" });
    expect(await st.requestJobCancel(waiting.job.id)).toMatchObject({ status: "cancelled" });

    let steps = 0;
    const runner = new JobRunner(st, {
      draft_all: handler(async ({ progress, shouldStop, job }) => {
        for (let i = 0; i < 100 && !shouldStop(); i++) {
          steps++;
          if (i === 2) await st.requestJobCancel(job.id);
          await progress(i + 1, 100);
        }
        return { steps };
      }),
    });
    const { job } = await runner.enqueue({ fileId: f.id, kind: "draft_all" });
    await runner.tick();
    await runner.idle();
    expect(steps).toBe(3);
    expect(await st.getJob(job.id)).toMatchObject({ status: "cancelled", result: { steps: 3 } });
  });

  it("stops a job that runs past its time limit", async () => {
    const st = new MemStorage();
    const f = await project(st);
    const runner = new JobRunner(st, {
      ad_track: handler(async ({ shouldStop }) => { while (!shouldStop()) await new Promise((r) => setTimeout(r, 5)); }, { timeoutMs: 30 }),
    });
    const { job } = await runner.enqueue({ fileId: f.id, kind: "ad_track" });
    await runner.tick();
    await runner.idle();
    expect(await st.getJob(job.id)).toMatchObject({ status: "failed", error: expect.stringContaining("took longer") });
  });

  it("a real error fails the job without trying again; only messages meant for people are shown", async () => {
    const st = new MemStorage();
    const f = await project(st);
    let runs = 0;
    const runner = new JobRunner(st, {
      ad_track: handler(async () => { runs++; throw new JobError("No description line has words yet."); }),
      draft_all: handler(async () => { throw new Error("connect ECONNREFUSED 10.0.0.5:5432"); }),
    });
    const a = await runner.enqueue({ fileId: f.id, kind: "ad_track" });
    const b = await runner.enqueue({ fileId: f.id, kind: "draft_all" });
    await runner.tick(); await runner.idle(); await runner.tick(); await runner.idle();
    expect(runs).toBe(1);
    expect(await st.getJob(a.job.id)).toMatchObject({ status: "failed", error: "No description line has words yet." });
    expect((await st.getJob(b.job.id))!.error).toBe("Something went wrong on our side. Try again.");
  });

  it("a job taken away from this server is left to the one that holds it", async () => {
    const st = new MemStorage();
    const f = await project(st);
    let release!: () => void;
    const runner = new JobRunner(st, { ad_track: handler(async ({ progress }) => { await new Promise<void>((r) => { release = r; }); await progress(1, 1); return "mine"; }) }, { leaseMs: 10 });
    const { job } = await runner.enqueue({ fileId: f.id, kind: "ad_track" });
    await runner.tick();
    await new Promise((r) => setTimeout(r, 20));
    const other = await st.claimJob("other-server", 60_000, ["ad_track"]); // lease ran out: another server takes it
    expect(other?.id).toBe(job.id);
    release();
    await runner.idle();
    expect(await st.getJob(job.id)).toMatchObject({ status: "running", lockedBy: "other-server" });
  });
});

describe("Draft all as a job", () => {
  const frames = async (_s: string, a: number, b: number): Promise<GapFrame[]> => [{ ms: a, role: "inside", jpeg: Buffer.from("x") }, { ms: b, role: "after", jpeg: Buffer.from("y") }];
  const describer = (text: string): Describer => ({ async describe() { return { text, provider: "openai", model: "gpt-4o", inputTokens: 100, outputTokens: 10 }; } });

  it("does not resend an accepted draft when the first worker loses the reply", async () => {
    const f = await project(appStorage, {
      status: "transcribed", transcript: [{ start: 0, end: 2, text: "Hi.", speaker: "A" }, { start: 6, end: 8, text: "Bye.", speaker: "B" }], metadata: { duration: 8 },
    });
    const slot = (await getOrCreateScript(f.id))!.find(r => r.type === "ad")!;
    await approve(f.id, "cast");
    let accept!: () => void;
    const accepted = new Promise<void>(resolve => { accept = resolve; });
    let disconnect!: () => void;
    const blocked = new Promise<void>(resolve => { disconnect = resolve; });
    let calls = 0;
    const draft = draftAllHandler({
      async describe(req) {
        if (++calls === 1) {
          accept();
          await blocked;
          throw new Error("Simulated lost reply");
        }
        return describer("Duplicate.").describe(req);
      },
    }, { resolveSource: async () => "x.mp4", grabFrames: frames });
    const old = new JobRunner(appStorage, { draft_all: draft });
    const next = new JobRunner(appStorage, { draft_all: draft });
    const { job } = await appStorage.createJob({ fileId: f.id, kind: "draft_all", input: { segmentIds: [slot.id] }, maxAttempts: 3 });
    await old.tick();
    try {
      await accepted;
      expect(jobView((await appStorage.getJob(job.id))!).result).toBeNull();
      await appStorage.updateHeldJob(job.id, old.worker, { lockedUntil: new Date(0) });
      await next.tick();
      await next.idle();
    } finally {
      disconnect();
      await old.idle();
    }
    expect(calls).toBe(1);
    expect(await appStorage.getJob(job.id)).toMatchObject({ attempts: 2, status: "failed", result: null, error: expect.stringMatching(/check.*provider/i) });
    expect((await getOrCreateScript(f.id))!.find(r => r.id === slot.id)?.description).toBe("");
  });

  it("drafts every empty slot, keeps written ones, and reports cost; running it again drafts nothing new", async () => {
    const f = await project(appStorage, {
      status: "transcribed", transcript: [{ start: 0, end: 2, text: "Hi.", speaker: "A" }, { start: 6, end: 8, text: "Bye.", speaker: "B" }], metadata: { duration: 12 },
    });
    const slots = (await getOrCreateScript(f.id))!.filter((r) => r.type === "ad");
    await approve(f.id, "cast");
    await saveSegmentEdit(f.id, slots[0].id, { description: "Written by a person." });
    const runner = new JobRunner(appStorage, { draft_all: draftAllHandler(describer("Drafted."), { resolveSource: async () => "x.mp4", grabFrames: frames }) });
    const { job } = await runner.enqueue({ fileId: f.id, kind: "draft_all" });
    await runner.tick(); await runner.idle();
    const done = (await appStorage.getJob(job.id))!;
    expect(done).toMatchObject({ status: "done", progressDone: slots.length - 1, progressTotal: slots.length - 1 });
    expect(done.result).toMatchObject({ drafted: slots.length - 1, failed: [] });
    expect((done.result as { estimatedCostUsd: number }).estimatedCostUsd).toBeGreaterThan(0);
    const after = (await getOrCreateScript(f.id))!.filter((r) => r.type === "ad");
    expect(after[0].description).toBe("Written by a person.");
    expect(after.slice(1).every((r) => r.description === "Drafted.")).toBe(true);

    const again = await runner.enqueue({ fileId: f.id, kind: "draft_all" });
    await runner.tick(); await runner.idle();
    expect((await appStorage.getJob(again.job.id))!.result).toMatchObject({ drafted: 0, total: 0 });
  });
});

describe("job routes", () => {
  const express = require("express");
  const request = require("supertest");
  const { registerJobRoutes } = require("../routes/jobs");
  const enqueued: any[] = [];
  const fakeRunner = { enqueue: async (j: any) => { enqueued.push(j); return appStorage.createJob(j); } };
  const app = () => {
    const a = express();
    a.use(express.json());
    a.use((req: any, _res: any, next: any) => { req.session = { userId: null, username: "studio-owner", owner: true }; next(); });
    registerJobRoutes(a, appStorage, fakeRunner);
    return a;
  };

  it("won't start Draft all before the cast is approved", async () => {
    const f = await project(appStorage, { status: "transcribed", transcript: [{ start: 0, end: 2, text: "Hi.", speaker: "A" }], metadata: { duration: 9 } });
    await getOrCreateScript(f.id);
    const r = await request(app()).post(`/api/files/${f.id}/jobs/draft-all`).send({});
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(enqueued).toHaveLength(0);
  });

  it("starts, shows and stops a job; never shows one through another project", async () => {
    const f = await project(appStorage, { status: "transcribed", transcript: [{ start: 0, end: 2, text: "Hi.", speaker: "A" }], metadata: { duration: 9 } });
    await getOrCreateScript(f.id);
    await approve(f.id, "cast");
    const started = await request(app()).post(`/api/files/${f.id}/jobs/draft-all`).send({});
    expect(started.status).toBe(202);
    const id = started.body.job.id;
    expect((await request(app()).post(`/api/files/${f.id}/jobs/draft-all`).send({})).body).toMatchObject({ alreadyRunning: true, job: { id } });
    expect((await request(app()).get(`/api/files/${f.id}/jobs/${id}`)).body).toMatchObject({ id, kind: "draft_all", status: "queued" });
    expect((await request(app()).get(`/api/files/${f.id + 999}/jobs/${id}`)).status).toBe(404);
    expect((await request(app()).post(`/api/files/${f.id}/jobs/${id}/cancel`)).body).toMatchObject({ status: "cancelled" });
    expect((await request(app()).get(`/api/files/${f.id}/jobs`)).body[0]).toMatchObject({ id, status: "cancelled" });
  });
});
