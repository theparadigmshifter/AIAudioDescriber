/**
 * Review tools in the editor's top bar (owner, Dec 6, 2026):
 * - "To review 3 of 12" with previous / next, like a translation tool;
 * - a view filter: dialogue and AD (default), dialogue only, AD only;
 * - each description line's rule score (0–100) and "Approve all ≥ X%".
 *   Lines below the level stay drafts for the person to review by hand, so the
 *   final AD render stays unavailable until they do.
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BrainCircuit, CheckCheck, ChevronLeft, ChevronRight, Loader2, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { friendlyError } from "@shared/friendly-error";
import { asLineStatus, effectiveScore } from "@shared/line-review";
import type { AiReviewResult, JobView } from "@shared/jobs";
import { activeJob, cancelJob, followJob, JobStartError, startJob, useAlive } from "@/lib/jobs";
import { t as tx } from "@/i18n";

export interface ReviewLine {
  id: number | string;
  startTime: number;
  type?: string;
  description?: string;
  reviewStatus?: string;
  score?: number | null;
  scoreReasons?: string[];
  /** The optional AI review's score, only while it is about the current words. */
  aiScore?: number | null;
  aiReasons?: string[];
  openComments?: number;
}

/** Description lines with words still to review (draft or needs review), in time order. */
export function linesToReview<T extends ReviewLine>(segments: T[]): T[] {
  return segments
    .filter((s) => s.type === "ad" && !!s.description?.trim() && ["draft", "needs_review"].includes(asLineStatus(s.reviewStatus)))
    .sort((a, b) => a.startTime - b.startTime);
}

/** The next (or previous) line to review after a moment in the film, wrapping round; `wrapped` says it went back to the start. */
export function stepToReview<T extends ReviewLine>(pending: T[], fromTime: number, fromId: number | string | null, dir: 1 | -1): { line: T; wrapped: boolean } | null {
  const others = pending.filter((p) => p.id !== fromId);
  if (!others.length) return null;
  if (dir === 1) {
    const next = others.find((p) => p.startTime > fromTime);
    return next ? { line: next, wrapped: false } : { line: others[0], wrapped: true };
  }
  const before = others.filter((p) => p.startTime < fromTime);
  return before.length ? { line: before[before.length - 1], wrapped: false } : { line: others[others.length - 1], wrapped: true };
}

export function ReviewNavigator({ pending, cursorId, onStep }: {
  pending: ReviewLine[]; cursorId: number | string | null; onStep: (dir: 1 | -1) => void;
}) {
  const at = pending.findIndex((p) => p.id === cursorId);
  const label = pending.length === 0 ? tx("Nothing to review")
    : at >= 0 ? tx("To review: {{n}} of {{total}}", { n: at + 1, total: pending.length })
    : tx("To review: {{total}}", { total: pending.length });
  return (
    <div className="inline-flex shrink-0 items-center rounded-md border border-gray-300 bg-white" role="group" aria-label={tx("Lines to review")}>
      <Button size="sm" variant="ghost" className="h-8 px-1.5" onClick={() => onStep(-1)} disabled={pending.length === 0}
        aria-label={tx("Previous line to review")} title={tx("Previous line to review")}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </Button>
      <span className="px-1 text-xs font-medium tabular-nums text-gray-800 whitespace-nowrap" role="status" aria-live="polite" data-testid="review-counter">{label}</span>
      <Button size="sm" variant="ghost" className="h-8 px-1.5" onClick={() => onStep(1)} disabled={pending.length === 0}
        aria-label={tx("Next line to review")} title={tx("Next line to review")}>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

export type ViewFilter = "both" | "dialog" | "ad";
const VIEW_KEY = "narratecue-view-filter";

export function useViewFilter(): [ViewFilter, (v: ViewFilter) => void] {
  const [v, setV] = useState<ViewFilter>(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    return saved === "dialog" || saved === "ad" ? saved : "both";
  });
  useEffect(() => { localStorage.setItem(VIEW_KEY, v); }, [v]);
  return [v, setV];
}

/** Does this line show under the filter? (Short folded gaps are AD.) */
export const shows = (filter: ViewFilter, type: string | undefined) =>
  filter === "both" || (filter === "ad" ? type === "ad" : type !== "ad");

export function ViewFilterSwitch({ value, onChange }: { value: ViewFilter; onChange: (v: ViewFilter) => void }) {
  const opts: Array<[ViewFilter, string]> = [["both", tx("Both")], ["dialog", tx("Dialogue")], ["ad", tx("AD")]];
  return (
    // "Show:" says it only filters the list; the sound is chosen under the video (owner's iPhone test, Dec 6, 2026).
    <div className="inline-flex shrink-0 items-center gap-1">
    <span className="text-xs font-medium text-gray-600" aria-hidden="true">{tx("Show:")}</span>
    <div className="inline-flex shrink-0 rounded-md border border-gray-300 bg-white p-0.5" role="radiogroup" aria-label={tx("Show lines")} title={tx("Which lines the list shows. It doesn't change what you hear.")}>
      {opts.map(([id, label]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}
          className={`rounded px-2 py-1 text-xs font-medium ${value === id ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}>
          {label}
        </button>
      ))}
    </div>
    </div>
  );
}

const LEVEL_KEY = "narratecue-approve-level";
export const DEFAULT_LEVEL = 85;

/** The person's confidence level for Approve all (remembered on this device). */
export function useApproveLevel(): [number, (n: number) => void] {
  const [n, setN] = useState(() => {
    const saved = Number(localStorage.getItem(LEVEL_KEY));
    return Number.isInteger(saved) && saved >= 0 && saved <= 100 && localStorage.getItem(LEVEL_KEY) !== null ? saved : DEFAULT_LEVEL;
  });
  useEffect(() => { localStorage.setItem(LEVEL_KEY, String(n)); }, [n]);
  return [n, setN];
}

/** A description line's rule score; amber when a line still to review is below the person's level. */
export function ScoreChip({ score, reasons, level, toReview }: { score: number | null | undefined; reasons?: string[]; level: number; toReview: boolean }) {
  if (score === null || score === undefined) return null;
  const below = toReview && score < level;
  const why = reasons?.length ? reasons.join("\n") : tx("No rule problems found.");
  return (
    <span
      className={`inline-flex h-7 items-center rounded-full border px-2 text-xs font-medium tabular-nums ${below ? "border-amber-300 bg-amber-50 text-amber-900" : "border-gray-200 bg-gray-50 text-gray-700"}`}
      title={`${tx("Rule score: {{n}}%", { n: score })}\n${why}`}
      aria-label={below ? tx("Rule score {{n}}%, below your level of {{level}}%", { n: score, level }) : tx("Rule score {{n}}%", { n: score })}
    >
      {score}%{below && <span className="ml-1">· {tx("below your level")}</span>}
    </span>
  );
}

export function ApproveAll({ fileId, segments, level, setLevel }: {
  fileId: number; segments: ReviewLine[]; level: number; setLevel: (n: number) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [levelText, setLevelText] = useState(String(level));
  useEffect(() => setLevelText(String(level)), [level]);
  const pending = linesToReview(segments);
  const scoreOf = (p: ReviewLine) => effectiveScore(p.score, p.aiScore);
  const eligible = pending.filter((p) => scoreOf(p) >= level && !(p.openComments ?? 0));
  const below = pending.filter((p) => scoreOf(p) < level).length;
  const commented = pending.length - eligible.length - below;

  const commitLevel = () => {
    const n = Math.round(Number(levelText));
    if (Number.isFinite(n) && n >= 0 && n <= 100) setLevel(n);
    else setLevelText(String(level));
  };

  const run = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/script/${fileId}/approve-all`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ min: level }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}`);
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}/final-check`] });
      toast({
        title: tx("{{n}} lines approved", { n: body.approved }),
        description: [
          body.belowLevel ? tx("{{n}} below your level of {{level}}%: review them by hand.", { n: body.belowLevel, level }) : "",
          body.withComments ? tx("{{n}} with open comments left as they are.", { n: body.withComments }) : "",
        ].filter(Boolean).join(" "),
      });
    } catch (e) {
      toast({ title: tx("Could not approve the lines"), description: friendlyError(e), variant: "destructive" });
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <div className="inline-flex shrink-0 items-center gap-1 rounded-md border border-green-300 bg-white pl-1">
      <Button size="sm" variant="ghost" className="h-8 px-2 text-green-800" onClick={() => setConfirm(true)} disabled={busy || eligible.length === 0}
        title={tx("Approve every line to review whose score is at or above your level (with an AI review, the lower of the two scores counts). Lines below it stay for you to review.")}>
        {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" aria-hidden="true" /> : <CheckCheck className="h-4 w-4 mr-1" aria-hidden="true" />}
        {tx("Approve all ≥")}
      </Button>
      <label className="sr-only" htmlFor="approve-level">{tx("Confidence level for Approve all, in percent")}</label>
      <input id="approve-level" type="number" min={0} max={100} inputMode="numeric" value={levelText}
        onChange={(e) => setLevelText(e.target.value)} onBlur={commitLevel}
        onKeyDown={(e) => { if (e.key === "Enter") commitLevel(); }}
        className="h-7 w-12 rounded border border-gray-300 px-1 text-xs tabular-nums" />
      <span className="pr-2 text-xs text-gray-700">%</span>

      <AlertDialog open={confirm} onOpenChange={(o) => !busy && setConfirm(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx("Approve {{n}} lines?", { n: eligible.length })}</AlertDialogTitle>
            <AlertDialogDescription>
              {tx("These lines score {{level}}% or more on the rule checks (fit, Netflix style, professional rules), and on the AI review where there is one. Their words stay exactly as they are.", { level })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
            {below > 0 && <li>{tx("{{n}} below your level stay as drafts: review them by hand. The final AD render stays unavailable until you do.", { n: below })}</li>}
            {commented > 0 && <li>{tx("{{n}} with open comments are left as they are.", { n: commented })}</li>}
            <li>{tx("Rule checks can't see the picture: a quick listen is still worth it.")}</li>
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{tx("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); run(); }} disabled={busy}>
              {tx("Approve {{n}} lines", { n: eligible.length })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The AI review's score for a line; amber when a line still to review is below the person's level. */
export function AiScoreChip({ score, reasons, level, toReview }: { score: number | null | undefined; reasons?: string[]; level: number; toReview: boolean }) {
  if (score === null || score === undefined) return null;
  const below = toReview && score < level;
  const why = reasons?.length ? reasons.join("\n") : tx("The AI review found nothing to fix.");
  return (
    <span
      className={`inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs font-medium tabular-nums ${below ? "border-amber-300 bg-amber-50 text-amber-900" : "border-indigo-200 bg-indigo-50 text-indigo-900"}`}
      title={`${tx("AI review: {{n}}%", { n: score })}\n${why}`}
      aria-label={below ? tx("AI review {{n}}%, below your level of {{level}}%", { n: score, level }) : tx("AI review {{n}}%", { n: score })}
      data-testid="ai-score"
    >
      <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
      {tx("AI {{n}}%", { n: score })}{below && <span className="ml-1">· {tx("below your level")}</span>}
    </span>
  );
}

const usd = (n: number | null) => (n === null ? null : n < 0.995 ? tx("about {{n}} cents", { n: Math.max(1, Math.round(n * 100)) }) : tx("about US${{n}}", { n: n.toFixed(2) }));

/**
 * Optional, paid AI review (owner, Dec 6, 2026): a second model scores each
 * line against the picture. The cost is shown, and confirmed, before it runs.
 */
export function AiReview({ fileId }: { fileId: number }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const alive = useAlive();
  const [estimate, setEstimate] = useState<{ lines: number; estimatedUsd: number | null } | null>(null);
  const [asking, setAsking] = useState(false);
  const [job, setJob] = useState<JobView | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });

  const follow = async (j: JobView) => {
    try {
      const end = await followJob(fileId, j, (now) => { setJob(now); if (now.progressDone) refresh(); }, alive);
      if (!end || !alive()) return;
      refresh();
      const r = end.result as AiReviewResult | null;
      if (end.status === "failed") throw new Error(end.error ?? tx("The AI review stopped with an error."));
      toast({
        title: r?.stopped ? tx("AI review stopped: {{n}} lines scored", { n: r.reviewed }) : tx("AI review done: {{n}} lines scored", { n: r?.reviewed ?? 0 }),
        description: [
          r?.limit ?? "",
          r?.failed.length ? tx("{{n}} could not be scored; you can run it again.", { n: r.failed.length }) : "",
          r?.estimatedCostUsd !== null && r?.estimatedCostUsd !== undefined ? tx("Cost: {{cost}}.", { cost: usd(r.estimatedCostUsd) }) : "",
        ].filter(Boolean).join(" "),
      });
    } catch (e) {
      toast({ title: tx("The AI review stopped"), description: friendlyError(e), variant: "destructive" });
    } finally {
      if (alive()) setJob(null);
    }
  };

  // Pick up a review that is already running (another tab, a reload).
  useEffect(() => {
    activeJob(fileId, "ai_review").then((j) => { if (j && alive()) follow(j); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  const ask = async () => {
    setAsking(true);
    try {
      const res = await fetch(`/api/files/${fileId}/ai-review/estimate`, { credentials: "include" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}`);
      if (!body.lines) {
        toast({ title: tx("Nothing to review"), description: tx("Every line with words already has an AI review of its current words.") });
        return;
      }
      setEstimate(body);
    } catch (e) {
      toast({ title: tx("Could not prepare the AI review"), description: friendlyError(e), variant: "destructive" });
    } finally {
      setAsking(false);
    }
  };

  const start = async () => {
    setEstimate(null);
    try {
      const { job: j } = await startJob(`/api/files/${fileId}/jobs/ai-review`);
      follow(j);
    } catch (e) {
      const limit = e instanceof JobStartError && e.body.limit;
      toast({ title: limit ? tx("AI limit reached") : tx("Could not start the AI review"), description: friendlyError(e), variant: "destructive" });
    }
  };

  const stop = async () => {
    if (!job) return;
    try { setJob(await cancelJob(fileId, job.id)); } catch { /* it ends on its own */ }
  };

  if (job) {
    return (
      <div className="inline-flex shrink-0 items-center gap-1 rounded-md border border-indigo-300 bg-white pl-2" role="status" aria-live="polite" data-testid="ai-review-progress">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-700" aria-hidden="true" />
        <span className="text-xs font-medium tabular-nums text-indigo-900 whitespace-nowrap">
          {job.cancelRequested ? tx("Stopping…") : tx("AI review {{done}} of {{total}}", { done: job.progressDone, total: job.progressTotal })}
        </span>
        <Button size="sm" variant="ghost" className="h-8 px-2" onClick={stop} disabled={job.cancelRequested} aria-label={tx("Stop the AI review")} title={tx("Stop the AI review")}>
          <Square className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  return (
    <>
      <Button size="sm" variant="outline" className="h-8 shrink-0 border-indigo-300 text-indigo-900" onClick={ask} disabled={asking}
        title={tx("Optional, paid: a second AI looks at the picture and scores each line. You see the cost first.")}>
        {asking ? <Loader2 className="h-4 w-4 mr-1 animate-spin" aria-hidden="true" /> : <BrainCircuit className="h-4 w-4 mr-1" aria-hidden="true" />}
        {tx("AI review")}
      </Button>
      <AlertDialog open={!!estimate} onOpenChange={(o) => !o && setEstimate(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx("Run the AI review on {{n}} lines?", { n: estimate?.lines ?? 0 })}</AlertDialogTitle>
            <AlertDialogDescription>
              {estimate?.estimatedUsd !== null && estimate?.estimatedUsd !== undefined
                ? tx("This uses paid AI: {{cost}} for {{n}} lines, counted in today's AI allowance.", { cost: usd(estimate.estimatedUsd), n: estimate.lines })
                : tx("This uses paid AI, counted in today's AI allowance. The cost of this model isn't on file, so no estimate can be shown.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
            <li>{tx("A second AI looks at the picture of each gap and scores the line from 0 to 100, with short reasons.")}</li>
            <li>{tx("It never changes the words. Approve all then uses the lower of the rule score and the AI score.")}</li>
            <li>{tx("Lines already reviewed in their current words are skipped. You can stop it at any time.")}</li>
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={start}>{tx("Run the AI review")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
