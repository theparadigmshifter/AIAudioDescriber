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
import { CheckCheck, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { friendlyError } from "@shared/friendly-error";
import { asLineStatus } from "@shared/line-review";
import { t as tx } from "@/i18n";

export interface ReviewLine {
  id: number | string;
  startTime: number;
  type?: string;
  description?: string;
  reviewStatus?: string;
  score?: number | null;
  scoreReasons?: string[];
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
    <div className="inline-flex shrink-0 rounded-md border border-gray-300 bg-white p-0.5" role="radiogroup" aria-label={tx("Show lines")}>
      {opts.map(([id, label]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}
          className={`rounded px-2 py-1 text-xs font-medium ${value === id ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}>
          {label}
        </button>
      ))}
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
  const eligible = pending.filter((p) => (p.score ?? 0) >= level && !(p.openComments ?? 0));
  const below = pending.filter((p) => (p.score ?? 0) < level).length;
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
        title={tx("Approve every line to review whose rule score is at or above your level. Lines below it stay for you to review.")}>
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
              {tx("These lines score {{level}}% or more on the rule checks (fit, Netflix style, professional rules). Their words stay exactly as they are.", { level })}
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
