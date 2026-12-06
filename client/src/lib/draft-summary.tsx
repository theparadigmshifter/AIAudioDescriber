/** The message shown when Draft all ends, from the job's result. */
import { friendlyError } from "@shared/friendly-error";
import type { JobView } from "@shared/jobs";
import { t as tx } from "@/i18n";

/** What the server's Draft all job reports (server/services/job-handlers.ts). */
export interface DraftAllResult {
  drafted: number;
  total: number;
  failed: Array<{ segmentId: number; error: string }>;
  overLength: Array<{ segmentId: number; overBy: number }>;
  estimatedCostUsd: number | null;
  limit?: string;
}

export function draftSummary(job: JobView): { title: string; description: string; variant?: "destructive" } {
  const r = job.result as DraftAllResult | null;
  if (job.status === "failed" && !r) {
    return { title: tx("Drafting failed"), description: friendlyError(job.error ?? "", "Could not draft descriptions."), variant: "destructive" };
  }
  const drafted = r?.drafted ?? 0, total = r?.total ?? job.progressTotal;
  const failed = r?.failed ?? [], overLength = r?.overLength?.length ?? 0;
  const stopped = job.status === "cancelled" || (job.status === "failed" && !!r);
  const parts = [tx("Drafted {{drafted}} of {{total}}.", { drafted: String(drafted), total: String(total) })];
  if (stopped) parts.push(tx("Stopped; {{left}} left empty.", { left: String(Math.max(0, total - job.progressDone)) }));
  if (r?.limit) parts.push(r.limit);
  if (overLength) parts.push(tx("{{n}} are too long for their gap and are flagged.", { n: String(overLength) }));
  if (drafted && typeof r?.estimatedCostUsd === "number") parts.push(tx("Estimated AI cost: ${{cost}}.", { cost: r.estimatedCostUsd.toFixed(3) }));
  if (failed.length) parts.push(tx("{{n}} failed. First problem: {{problem}}", { n: String(failed.length), problem: friendlyError(failed[0].error) }));
  if (job.status === "failed" && job.error) parts.push(friendlyError(job.error));
  const title = failed.length || r?.limit
    ? (drafted ? tx("Drafts done, with some failures") : tx("Drafting failed"))
    : stopped ? tx("Drafting stopped") : tx("Drafts ready to review");
  return { title, description: parts.join(" "), variant: (failed.length || r?.limit) && !drafted ? "destructive" : undefined };
}
