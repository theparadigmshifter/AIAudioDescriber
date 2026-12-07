/**
 * Library project management (owner, Dec 7, 2026): a check mark over the
 * video once a project is finalized, a stage badge, and a bar with the share
 * of descriptions approved (100% only after Finalize).
 */
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ProjectProgress } from "@shared/project-progress";
import { t as tx } from "@/i18n";

export function DoneMark() {
  return (
    <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-green-600 px-2 py-1 text-xs font-semibold text-white shadow" data-testid="project-done-mark">
      <Check className="h-4 w-4" aria-hidden="true" />
      {tx("Done")}
    </div>
  );
}

export function progressBadge(p: ProjectProgress) {
  if (p.stage === "done") return <Badge className="bg-green-600 text-white hover:bg-green-600">{tx("Done")}</Badge>;
  if (p.stage === "ready_to_finalize") return <Badge variant="outline" className="border-green-600 text-green-800">{tx("Ready to finalize")}</Badge>;
  if (p.stage === "in_progress") return <Badge variant="outline">{tx("In progress")}</Badge>;
  return null;
}

export function ProjectProgressBar({ progress: p }: { progress: ProjectProgress }) {
  const label = tx("{{a}} of {{n}} descriptions approved", { a: p.approved, n: p.descriptions });
  return (
    <div className="mt-2" data-testid="project-progress">
      <div className="flex items-baseline justify-between text-xs text-gray-600">
        <span>{p.stage === "done" ? tx("Finalized: ready to deliver") : label}</span>
        <span className="font-semibold text-brand-night">{p.percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={tx("Project progress")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p.percent}
        aria-valuetext={`${p.percent}% · ${label}`}
        className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200"
      >
        <div className={`h-full rounded-full ${p.stage === "done" ? "bg-green-600" : "bg-brand-blue-strong"}`} style={{ width: `${p.percent}%` }} />
      </div>
      {p.stage === "ready_to_finalize" && (
        <p className="mt-1 text-xs text-green-800">{tx("All approved. Open the editor and click Finalize to finish.")}</p>
      )}
    </div>
  );
}
