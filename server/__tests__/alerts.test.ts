/** H2 item 5: a reference on every reply, one error format, and an alert line for real faults. */
import express from "express";
import request from "supertest";
import { errorHandler, hideServerErrors, requestId } from "../security/errors";
import { JobRunner, JobError, type JobHandler } from "../services/jobs";
import { MemStorage } from "../storage";

const alerts = () => (console.error as jest.Mock).mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith("[ALERT] ")).map((l) => JSON.parse(l.slice(8)));

beforeEach(() => { jest.spyOn(console, "error").mockImplementation(() => {}); jest.spyOn(console, "warn").mockImplementation(() => {}); jest.spyOn(console, "log").mockImplementation(() => {}); });
afterEach(() => jest.restoreAllMocks());

describe("request references and server errors", () => {
  const app = express();
  app.use(requestId());
  app.use(hideServerErrors(true));
  app.get("/ok", (_req, res) => res.json({ ok: true }));
  app.get("/boom", () => { throw new Error("db password is hunter2"); });
  app.get("/bad", (_req, res) => res.status(400).json({ error: "Pick a file first." }));
  app.use(errorHandler(false));

  test("every reply has a reference; a server error shows it, hides the details and raises one alert", async () => {
    const ok = await request(app).get("/ok");
    expect(ok.headers["x-request-id"]).toMatch(/^[0-9a-f]{8}$/);
    const boom = await request(app).get("/boom");
    expect(boom.status).toBe(500);
    expect(boom.body.ref).toBe(boom.headers["x-request-id"]);
    expect(JSON.stringify(boom.body)).not.toContain("hunter2");
    expect(alerts()).toEqual([expect.objectContaining({ what: "server_error", ref: boom.body.ref, path: "/boom", status: 500 })]);
    expect(JSON.stringify(alerts())).not.toContain("hunter2");
  });

  test("a mistake the person can fix keeps its message and raises no alert; a safe incoming id is kept", async () => {
    const bad = await request(app).get("/bad").set("X-Request-Id", "lb-trace-42");
    expect(bad.body).toEqual({ error: "Pick a file first." });
    expect(bad.headers["x-request-id"]).toBe("lb-trace-42");
    expect((await request(app).get("/ok").set("X-Request-Id", "<script>")).headers["x-request-id"]).toMatch(/^[0-9a-f]{8}$/);
    expect(alerts()).toEqual([]);
  });
});

describe("failed jobs raise an alert", () => {
  const handler = (run: JobHandler["run"]): JobHandler => ({ run, timeoutMs: 60_000, maxAttempts: 3 });
  test("a fault alerts; a plain reason for the person does not", async () => {
    const st = new MemStorage();
    const f = await st.createFile({ filename: "a.mp4", originalName: "a.mp4", fileName: "a.mp4", size: 1, mimeType: "video/mp4", s3Key: "uploads/a.mp4", status: "uploaded" } as any);
    const runner = new JobRunner(st, {
      ad_track: handler(async () => { throw new JobError("No description line has words yet."); }),
      draft_all: handler(async () => { throw new Error("connect ECONNREFUSED"); }),
    });
    await runner.enqueue({ fileId: f.id, kind: "ad_track" });
    const b = await runner.enqueue({ fileId: f.id, kind: "draft_all" });
    await runner.tick(); await runner.idle(); await runner.tick(); await runner.idle();
    expect(alerts()).toEqual([expect.objectContaining({ what: "job_failed", kind: "draft_all", job: b.job.id, project: f.id, why: "error" })]);
  });
});
