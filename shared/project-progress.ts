/**
 * A project's progress for the Library (owner, Dec 7, 2026: "an easy and
 * comprehensive project management piece"). Counted as the share of
 * descriptions approved or locked (owner chose this over a weighted path);
 * 100% and the check mark only once the project is finalized.
 */
export type ProjectStage = "no_descriptions" | "in_progress" | "ready_to_finalize" | "done";
export interface ProjectProgress { stage: ProjectStage; descriptions: number; approved: number; percent: number; finalized: boolean }

export function projectProgress(rows: { type?: string | null; description?: string | null; reviewStatus?: string | null }[], finalized: boolean): ProjectProgress {
  const ad = rows.filter((r) => r.type === "ad" && r.description?.trim());
  const approved = ad.filter((r) => r.reviewStatus === "approved" || r.reviewStatus === "locked").length;
  if (finalized && ad.length) return { stage: "done", descriptions: ad.length, approved, percent: 100, finalized: true };
  if (!ad.length) return { stage: "no_descriptions", descriptions: 0, approved: 0, percent: 0, finalized: false };
  // Never 100% before Finalize: the last step is still the writer's.
  const percent = Math.min(99, Math.floor((approved / ad.length) * 100));
  return { stage: approved === ad.length ? "ready_to_finalize" : "in_progress", descriptions: ad.length, approved, percent, finalized: false };
}
