/** Background jobs: what the screens and the server both need to know. */
export type JobKind = "transcribe" | "draft_all" | "ad_track" | "ad_mix";
export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export const JOB_KINDS: JobKind[] = ["transcribe", "draft_all", "ad_track", "ad_mix"];

export const isActiveJob = (status: string) => status === "queued" || status === "running";

/** Why a job failed after its server stopped mid-job too many times. */
export const STOPPED_TOO_OFTEN = "The server restarted during this job several times, so it was stopped. Try again.";

/** What a screen gets about a job (no internal lease details). */
export interface JobView {
  id: number;
  fileId: number;
  kind: JobKind;
  status: JobStatus;
  progressDone: number;
  progressTotal: number;
  attempts: number;
  cancelRequested: boolean;
  error: string | null;
  result: unknown;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}
