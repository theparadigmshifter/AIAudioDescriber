// Consumer acceptance checks for the proposed v1 bridge. These do not
// authorize a user or enable a remote call. The existing UI stays local.
export function supportsFinalSummary(status: number, body: unknown): boolean {
  if (status !== 200 || !body || typeof body !== "object") return false;
  const info = body as Record<string, unknown>;
  return info.ok === true && info.service === "narratecue" &&
    typeof info.schemaVersion === "string" && /^1\.\d+$/.test(info.schemaVersion) &&
    Array.isArray(info.capabilities) && info.capabilities.includes("final-summary");
}

export function isCompletedJob(body: unknown, kind: string, jobId: string): boolean {
  if (!body || typeof body !== "object" || !jobId) return false;
  const job = body as Record<string, unknown>;
  return job.ok === true && job.source === "remote_narratecue" &&
    job.status === "done" && job.jobKind === kind && job.jobId === jobId;
}
