/**
 * Background jobs of a project: start one, follow it, stop it.
 * Every path names the project, so the project gate checks access first.
 */
import express, { type Request, type Response } from "express";
import type { IStorage } from "../storage";
import { viewerOf } from "../auth/project-access";
import { AiLimitError, checkAiAllowance } from "../services/ai-guard";
import { DraftError, assertReady } from "../services/gap-describer";
import { jobView, type JobRunner } from "../services/jobs";
import { getOrCreateScript } from "../services/script-store";
import { getReadiness } from "../services/readiness";
import { editorReadiness } from "../services/take-audio";
import { estimateDraftsUsd, estimateReviewsUsd } from "../config/ai-models";
import { needsAiReview } from "../services/ai-review";
import type { AutoInput } from "@shared/jobs";
import { isAutoDraftable } from "@shared/timing";

export function registerJobRoutes(app: express.Application, storage: IStorage, runner: Pick<JobRunner, "enqueue">) {
  const jobOf = async (req: Request) => {
    const fileId = parseInt(req.params.id), jobId = parseInt(req.params.jobId);
    const job = Number.isInteger(jobId) ? await storage.getJob(jobId) : undefined;
    return job && job.fileId === fileId ? job : undefined;
  };

  // The project's jobs, newest first (the screens show the active one and the last result).
  app.get("/api/files/:id/jobs", async (req: Request, res: Response) => {
    const jobs = await storage.listJobs(parseInt(req.params.id), 10);
    res.json(jobs.map(jobView));
  });

  app.get("/api/files/:id/jobs/:jobId", async (req: Request, res: Response) => {
    const job = await jobOf(req);
    if (!job) return res.status(404).json({ error: "Job not found" });
    res.json(jobView(job));
  });

  app.post("/api/files/:id/jobs/:jobId/cancel", async (req: Request, res: Response) => {
    const job = await jobOf(req);
    if (!job) return res.status(404).json({ error: "Job not found" });
    const after = await storage.requestJobCancel(job.id);
    res.json(jobView(after ?? job));
  });

  // Draft all: drafts every empty description on the server, one at a time.
  // It keeps going if the page is closed, and can be stopped.
  app.post("/api/files/:id/jobs/draft-all", express.json(), async (req: Request, res: Response) => {
    const fileId = parseInt(req.params.id);
    const ids = req.body?.segmentIds;
    if (ids !== undefined && (!Array.isArray(ids) || !ids.every((n: unknown) => Number.isInteger(n)))) {
      return res.status(400).json({ error: "segmentIds must be a list of segment numbers" });
    }
    const viewer = viewerOf(req);
    try {
      await assertReady(fileId);
      await checkAiAllowance({ storage, userId: viewer?.userId ?? null, owner: !!viewer?.owner, fileId, kind: "draft" });
    } catch (e) {
      if (e instanceof AiLimitError) return res.status(e.status).json({ error: e.message, limit: true });
      if (e instanceof DraftError) return res.status(e.status).json({ error: e.message, blockers: e.blockers });
      throw e;
    }
    const { job, created } = await runner.enqueue({
      fileId, kind: "draft_all", userId: viewer?.userId ?? null, byOwner: !!viewer?.owner, input: ids ? { segmentIds: ids } : null,
    });
    res.status(created ? 202 : 200).json({ job: jobView(job), alreadyRunning: !created });
  });

  // Auto, before it starts: what it will do, the estimated AI cost, and what blocks it.
  app.get("/api/files/:id/auto/estimate", async (req: Request, res: Response) => {
    const fileId = parseInt(req.params.id);
    const file = await storage.getFile(fileId);
    const rows = file ? await getOrCreateScript(fileId) : null;
    const readiness = await getReadiness(fileId);
    if (!file || rows === null || !readiness) return res.status(404).json({ error: "File not found" });
    const toDraft = rows.filter(isAutoDraftable).length;
    const withWords = rows.filter((r) => r.type === "ad" && r.description.trim()).length;
    res.json({
      toDraft, withWords, estimatedUsd: estimateDraftsUsd(toDraft, file.aiTier),
      ready: readiness.ready, castApproved: readiness.cast.approved, blockers: readiness.blockers,
    });
  });

  // After Auto: may the editor open? Every line with words voiced, the AD track up to date.
  app.get("/api/files/:id/auto/ready", async (req: Request, res: Response) => {
    const fileId = parseInt(req.params.id);
    const rows = await getOrCreateScript(fileId);
    if (rows === null) return res.status(404).json({ error: "File not found" });
    res.json(await editorReadiness(fileId, rows));
  });

  // Auto: draft every empty gap, voice every line, build the AD track (one job; can be stopped).
  app.post("/api/files/:id/jobs/auto", async (req: Request, res: Response) => {
    const fileId = parseInt(req.params.id);
    const rows = await getOrCreateScript(fileId);
    if (rows === null) return res.status(404).json({ error: "File not found" });
    const toDraft = rows.filter(isAutoDraftable).length;
    const viewer = viewerOf(req);
    try {
      await assertReady(fileId);
      if (toDraft > 0) await checkAiAllowance({ storage, userId: viewer?.userId ?? null, owner: !!viewer?.owner, fileId, kind: "draft" });
    } catch (e) {
      if (e instanceof AiLimitError) return res.status(e.status).json({ error: e.message, limit: true });
      if (e instanceof DraftError) return res.status(e.status).json({ error: e.message, blockers: e.blockers });
      throw e;
    }
    const input: AutoInput = { toDraft };
    const { job, created } = await runner.enqueue({ fileId, kind: "auto", userId: viewer?.userId ?? null, byOwner: !!viewer?.owner, input });
    res.status(created ? 202 : 200).json({ job: jobView(job), alreadyRunning: !created });
  });

  // AI review, before it starts: how many lines it would score and the estimated cost (shown first).
  app.get("/api/files/:id/ai-review/estimate", async (req: Request, res: Response) => {
    const rows = await getOrCreateScript(parseInt(req.params.id));
    if (rows === null) return res.status(404).json({ error: "File not found" });
    const lines = rows.filter(needsAiReview).length;
    res.json({ lines, estimatedUsd: estimateReviewsUsd(lines) });
  });

  // AI review: scores each line not yet reviewed in its current words (paid; can be stopped).
  app.post("/api/files/:id/jobs/ai-review", async (req: Request, res: Response) => {
    const fileId = parseInt(req.params.id);
    const rows = await getOrCreateScript(fileId);
    if (rows === null) return res.status(404).json({ error: "File not found" });
    if (!rows.some(needsAiReview)) return res.status(400).json({ error: "Every line with words already has an AI review." });
    const viewer = viewerOf(req);
    try {
      await checkAiAllowance({ storage, userId: viewer?.userId ?? null, owner: !!viewer?.owner, fileId, kind: "review" });
    } catch (e) {
      if (e instanceof AiLimitError) return res.status(e.status).json({ error: e.message, limit: true });
      throw e;
    }
    const { job, created } = await runner.enqueue({ fileId, kind: "ai_review", userId: viewer?.userId ?? null, byOwner: !!viewer?.owner, input: null });
    res.status(created ? 202 : 200).json({ job: jobView(job), alreadyRunning: !created });
  });
}
