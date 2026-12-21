/** Background jobs: what the screens and the server both need to know. */
export type JobKind = "transcribe" | "draft_all" | "ad_track" | "ad_mix" | "auto" | "ai_review" | "moments" | "publish_pack" | "dialogue_stem";
export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export const JOB_KINDS: JobKind[] = ["transcribe", "draft_all", "ad_track", "ad_mix", "auto", "ai_review", "moments", "publish_pack", "dialogue_stem"];

export const isActiveJob = (status: string) => status === "queued" || status === "running";

/** Why a job failed after its server stopped mid-job too many times. */
export const STOPPED_TOO_OFTEN = "The server restarted during this job several times, so it was stopped. Try again.";

export const UNCERTAIN_AI_CHARGE = "The last AI request may have been charged. Check provider usage before starting it again.";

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
  /** What the job was started with (e.g. Auto's number of gaps to draft, for its progress text). */
  input: unknown;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/** Auto (one button from approved cast to an AD version): what it reports when it ends. */
export interface AutoResult {
  drafted: number;
  /** Gaps it set out to draft. */
  toDraft: number;
  failed: Array<{ segmentId: number; error: string }>;
  /** Drafts longer than their gap (flagged, never rewritten by Auto). */
  overLength: Array<{ segmentId: number; overBy: number }>;
  estimatedCostUsd: number | null;
  /** Lines heard in the AD track. */
  voiced: number;
  /** False when stopped before the AD track, or nothing had words. */
  trackBuilt: boolean;
  /** Set when a spending limit stopped the drafting. */
  limit?: string;
  stopped?: boolean;
}

/** Auto's input: how many gaps it drafts first (its progress counts those, then the lines it voices). */
export interface AutoInput { toDraft: number }

/** The optional AI review of description lines (server/services/ai-review.ts). */
export interface AiReviewResult {
  reviewed: number;
  total: number;
  failed: number[];
  estimatedCostUsd: number | null;
  limit?: string;
  stopped?: boolean;
}
