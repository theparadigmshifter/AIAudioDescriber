/**
 * Following a background job on the server (Draft all, the AD track): it keeps
 * going if the page closes, so the screen only starts it, polls it and can ask
 * it to stop.
 */
import { useCallback, useEffect, useRef } from "react";
import { t as tx } from "@/i18n";
import { isActiveJob, UNCERTAIN_AI_CHARGE, type JobKind, type JobView } from "@shared/jobs";

const POLL_MS = 1500;

export class JobStartError extends Error {
  constructor(message: string, readonly status: number, readonly body: Record<string, unknown>) { super(message); }
}

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new JobStartError(String(body.error ?? `The server answered ${res.status}`), res.status, body);
  return body as T;
}

/** Starts a job; answers the running one when it is already going. */
export async function startJob(url: string, data?: unknown): Promise<{ job: JobView; alreadyRunning: boolean }> {
  return json(await fetch(url, {
    method: "POST", credentials: "include",
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  }));
}

export async function getJob(fileId: number, id: number): Promise<JobView> {
  const job = await json<JobView>(await fetch(`/api/files/${fileId}/jobs/${id}`, { credentials: "include" }));
  return job.error === UNCERTAIN_AI_CHARGE ? { ...job, error: tx(UNCERTAIN_AI_CHARGE) } : job;
}

export const cancelJob = async (fileId: number, id: number) =>
  json<JobView>(await fetch(`/api/files/${fileId}/jobs/${id}/cancel`, { method: "POST", credentials: "include" }));

/** The project's job of this kind that is waiting or running, if any. */
export async function activeJob(fileId: number, kind: JobKind): Promise<JobView | null> {
  const jobs = await json<JobView[]>(await fetch(`/api/files/${fileId}/jobs`, { credentials: "include" }));
  return jobs.find((j) => j.kind === kind && isActiveJob(j.status)) ?? null;
}

/**
 * Polls a job until it ends; calls onUpdate with each new state. Stops early
 * (answering null) when `alive()` turns false, e.g. the page was left.
 */
export async function followJob(fileId: number, job: JobView, onUpdate: (j: JobView) => void, alive: () => boolean): Promise<JobView | null> {
  let now = job;
  onUpdate(now);
  let misses = 0;
  while (isActiveJob(now.status)) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    if (!alive()) return null;
    try {
      now = await getJob(fileId, now.id);
      misses = 0;
      onUpdate(now);
    } catch (e) {
      // A short network hiccup is fine; the job carries on on the server.
      if (++misses >= 10) throw e;
    }
  }
  return now;
}

/** False once the component is gone (so polling stops quietly). */
export function useAlive(): () => boolean {
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return useCallback(() => alive.current, []);
}
