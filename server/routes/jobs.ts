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
}
