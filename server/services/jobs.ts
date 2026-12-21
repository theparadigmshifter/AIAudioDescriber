/**
 * Background jobs, kept in the database (shared/schema.ts, jobs) so they
 * survive a restart and never run twice at once, even while a release
 * briefly runs two copies of the server.
 *
 * A worker inside the server takes the oldest due job and holds it with a
 * lease it renews while working. If the server stops mid-job, the lease runs
 * out and a worker takes the job again (each take is an attempt). A job taken
 * more than its maxAttempts is given up. A job that fails with a real error is
 * NOT retried by itself: that would spend money again; the person clicks Try again.
 */
import { randomUUID } from "crypto";
import os from "os";
import type { Job, NewJob } from "@shared/schema";
import { STOPPED_TOO_OFTEN, UNCERTAIN_AI_CHARGE, type JobKind, type JobView } from "@shared/jobs";
import type { IStorage } from "../storage";
import { alert } from "../security/errors";

export type StopReason = "cancelled" | "timeout" | "lost";

export interface JobContext {
  job: Job;
  storage: IStorage;
  /** Saves progress (shown to the person); also renews the lease. */
  progress(done: number, total: number, paidStepSaved?: boolean): Promise<void>;
  /** Persist the risk of a charge before a step that may contact a provider. */
  beforePaidStep(): Promise<void>;
  /** True once the person asked to stop, the time limit passed, or the job was taken away. */
  shouldStop(): boolean;
  /** Why shouldStop() is true. */
  stopReason(): StopReason | null;
}

export interface JobHandler {
  run(ctx: JobContext): Promise<unknown>;
  /** Longest a job may run, in ms. */
  timeoutMs: number;
  /** How many times the job may be taken (restarts included). */
  maxAttempts: number;
  /**
   * A long, low-priority job (the dialogue split): it doesn't take one of the
   * usual places, so other jobs never wait behind it, and only one runs at a time.
   */
  background?: boolean;
  /** Tidies up when the job ends without success (e.g. the project's status). */
  onGiveUp?(job: Job, storage: IStorage, reason: string): Promise<void>;
}

/** A failure the person can act on: its message is shown as is. */
export class JobError extends Error {}

export const LEASE_MS = 2 * 60_000;

// Use the existing JSON result while running. Only a terminal job has a
// public result. Never expose this internal checkpoint to Zol10 or the UI.
const pendingCharge = { pendingProviderStep: true };
function uncertain(result: unknown) {
  return (result as { pendingProviderStep?: unknown } | null)?.pendingProviderStep === true;
}
export function jobView(j: Job): JobView {
  return {
    id: j.id, fileId: j.fileId, kind: j.kind as JobKind, status: j.status as JobView["status"],
    progressDone: j.progressDone, progressTotal: j.progressTotal, attempts: j.attempts,
    cancelRequested: j.cancelRequested, error: j.error, result: uncertain(j.result) ? null : j.result ?? null, input: j.input ?? null,
    createdAt: j.createdAt.toISOString(), startedAt: j.startedAt?.toISOString() ?? null, finishedAt: j.finishedAt?.toISOString() ?? null,
  };
}

export class JobRunner {
  readonly worker = `${os.hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
  private timer: NodeJS.Timeout | null = null;
  private running = new Map<number, Promise<void>>();
  private backgroundRunning = new Set<number>();
  private stopping = false;

  constructor(
    private storage: IStorage,
    private handlers: Partial<Record<JobKind, JobHandler>>,
    private opts: { pollMs?: number; concurrency?: number; leaseMs?: number } = {},
  ) {}

  /** Says how to run one kind of job. */
  register(kind: JobKind, handler: JobHandler): void {
    this.handlers[kind] = handler;
  }

  /** Adds a job (or returns the one of the same kind already waiting or running) and wakes the worker. */
  async enqueue(job: NewJob): Promise<{ job: Job; created: boolean }> {
    const handler = this.handlers[job.kind as JobKind];
    const out = await this.storage.createJob({ maxAttempts: handler?.maxAttempts, ...job });
    if (out.created) setImmediate(() => this.tick().catch(() => {}));
    return out;
  }

  start(): void {
    if (this.timer) return;
    this.stopping = false;
    this.timer = setInterval(() => this.tick().catch((e) => console.error("[jobs] tick failed:", e)), this.opts.pollMs ?? 2000);
    this.timer.unref?.();
    // At startup this also picks up jobs a release or crash interrupted (their lease ran out).
    setImmediate(() => this.tick().catch(() => {}));
  }

  /** Stops taking new jobs; waits for the running ones to finish. */
  async stop(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await Promise.allSettled(Array.from(this.running.values()));
  }

  /** True while a job is running on this copy (auto-sleep waits for it). */
  get busy(): boolean {
    return this.running.size > 0;
  }

  /** Waits for every running job (tests). */
  async idle(): Promise<void> {
    while (this.running.size) await Promise.allSettled(Array.from(this.running.values()));
  }

  /** Takes due jobs while there is room. */
  async tick(): Promise<void> {
    while (!this.stopping) {
      const usual = this.running.size - this.backgroundRunning.size < (this.opts.concurrency ?? 2);
      const background = this.backgroundRunning.size === 0;
      const kinds = (Object.keys(this.handlers) as JobKind[]).filter((k) => (this.handlers[k]?.background ? background : usual));
      if (!kinds.length) return;
      const job = await this.storage.claimJob(this.worker, this.opts.leaseMs ?? LEASE_MS, kinds);
      if (!job) return;
      const bg = !!this.handlers[job.kind as JobKind]?.background;
      if (bg) this.backgroundRunning.add(job.id);
      const p = this.execute(job).finally(() => { this.running.delete(job.id); this.backgroundRunning.delete(job.id); });
      this.running.set(job.id, p);
    }
  }

  private async execute(job: Job): Promise<void> {
    const handler = this.handlers[job.kind as JobKind]!;
    const leaseMs = this.opts.leaseMs ?? LEASE_MS;
    const finish = (patch: Partial<Job>) =>
      this.storage.updateHeldJob(job.id, this.worker, { ...patch, lockedBy: null, lockedUntil: null, finishedAt: new Date() });

    if (uncertain(job.result)) {
      const reason = UNCERTAIN_AI_CHARGE;
      await handler.onGiveUp?.(job, this.storage, reason).catch(() => {});
      await finish({ status: "failed", result: null, error: reason });
      return;
    }

    if (job.attempts > job.maxAttempts) {
      console.warn(`[jobs] ${job.kind} #${job.id} (project ${job.fileId}): given up after ${job.maxAttempts} attempts`);
      alert("job_failed", { kind: job.kind, job: job.id, project: job.fileId, why: "stopped too often" });
      await handler.onGiveUp?.(job, this.storage, STOPPED_TOO_OFTEN).catch(() => {});
      await finish({ status: "failed", error: STOPPED_TOO_OFTEN });
      return;
    }

    const stop: { reason: StopReason | null } = { reason: job.cancelRequested ? "cancelled" : null };
    let lastRenew = Date.now();
    const renew = async (patch: Partial<Job> = {}) => {
      lastRenew = Date.now();
      const held = await this.storage.updateHeldJob(job.id, this.worker, { ...patch, lockedUntil: new Date(Date.now() + leaseMs) });
      if (!held) stop.reason ??= "lost";
      else if (held.cancelRequested) stop.reason ??= "cancelled";
    };
    const startedAt = Date.now();
    const deadline = setTimeout(() => { stop.reason ??= "timeout"; }, handler.timeoutMs);
    // Keeps the lease while a step takes long (e.g. one transcription call).
    const keepAlive = setInterval(() => { if (Date.now() - lastRenew > leaseMs / 3) renew().catch(() => {}); }, Math.max(1000, leaseMs / 6));

    const ctx: JobContext = {
      job, storage: this.storage,
      progress: (done, total, paidStepSaved) => renew({
        progressDone: done, progressTotal: total, ...(paidStepSaved ? { result: null } : {}),
      }),
      beforePaidStep: async () => {
        await renew({ result: pendingCharge });
        if (stop.reason) throw new JobError("Stopped before sending the next AI request.");
      },
      shouldStop: () => stop.reason !== null,
      stopReason: () => stop.reason,
    };
    console.log(`[jobs] ${job.kind} #${job.id} (project ${job.fileId}) started, attempt ${job.attempts}`);
    try {
      const result = await handler.run(ctx);
      const reason = stop.reason;
      if (reason === "lost") return; // someone else holds it now
      const stopped = reason === "cancelled" || reason === "timeout";
      await finish({
        status: reason === "cancelled" ? "cancelled" : reason === "timeout" ? "failed" : "done",
        error: reason === "timeout" ? timeoutMessage(handler.timeoutMs) : null,
        result: (result ?? null) as Job["result"],
      });
      if (reason === "timeout") alert("job_failed", { kind: job.kind, job: job.id, project: job.fileId, why: "timeout" });
      if (stopped) await handler.onGiveUp?.(job, this.storage, reason === "timeout" ? timeoutMessage(handler.timeoutMs) : "Stopped").catch(() => {});
      console.log(`[jobs] ${job.kind} #${job.id} ${reason ?? "done"} in ${Math.round((Date.now() - startedAt) / 1000)} s`);
    } catch (e) {
      const reason = stop.reason;
      if (reason === "lost") return;
      const message = reason === "timeout" ? timeoutMessage(handler.timeoutMs) : publicMessage(e);
      console.error(`[jobs] ${job.kind} #${job.id} failed:`, e instanceof Error ? e.message : e);
      // A JobError is a plain reason for the person ("no lines yet"), not a fault: no alert.
      if (reason !== "cancelled" && (reason === "timeout" || (!(e instanceof JobError) && !(e as { alerted?: boolean })?.alerted))) alert("job_failed", { kind: job.kind, job: job.id, project: job.fileId, why: reason === "timeout" ? "timeout" : "error" });
      await handler.onGiveUp?.(job, this.storage, message).catch(() => {});
      await finish({ status: reason === "cancelled" ? "cancelled" : "failed", result: null, error: reason === "cancelled" ? null : message });
    } finally {
      clearTimeout(deadline);
      clearInterval(keepAlive);
    }
  }
}

function timeoutMessage(ms: number) {
  return `This took longer than ${Math.round(ms / 60_000)} minutes, so it was stopped. Try again.`;
}

/** Errors meant for the person keep their words; anything else gets a plain line (details stay in the log). */
function publicMessage(e: unknown): string {
  if (e instanceof JobError) return e.message;
  if (e && typeof e === "object" && "status" in e && typeof (e as { status: unknown }).status === "number" && e instanceof Error) return e.message;
  return "Something went wrong on our side. Try again.";
}

/**
 * A short lock shared by every server copy (replaces the in-memory one): a
 * double click or two tabs never pay for the same line twice.
 */
export async function withLock<T>(storage: IStorage, key: string, busy: () => Error, fn: () => Promise<T>, ttlMs = 10 * 60_000): Promise<T> {
  const holder = randomUUID();
  if (!(await storage.takeLock(key, holder, ttlMs))) throw busy();
  try {
    return await fn();
  } finally {
    await storage.releaseLock(key, holder).catch(() => {});
  }
}
