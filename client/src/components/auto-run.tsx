/**
 * Auto (owner's idea, Dec 6, 2026): one button from an approved cast to a
 * finished AD version. The server drafts every empty gap, voices every line
 * and builds the AD track as one background job; this file starts it, asks
 * for the cast first when needed, shows the work as braille cells filling in,
 * and switches the player to the AD version when it is done.
 *
 * Rules shown to the person before it starts: nothing is approved for them,
 * lines they wrote or locked are never touched, too-long drafts are flagged
 * (never shortened by themselves).
 */
import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Play, Sparkles, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { t as tx } from "@/i18n";
import { activeJob, cancelJob, followJob, JobStartError, startJob, useAlive } from "@/lib/jobs";
import { useReadiness } from "@/components/cast-and-approvals";
import { QualitySwitch } from "@/components/quality-switch";
import type { AutoInput, AutoResult, JobView } from "@shared/jobs";

interface Estimate {
  toDraft: number;
  withWords: number;
  estimatedUsd: number | null;
  ready: boolean;
  castApproved: boolean;
  blockers: string[];
}

export interface AutoRun {
  fileId: number;
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
  waitingForCast: boolean;
  job: JobView | null;
  result: AutoResult | null;
  running: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  dismiss: () => void;
  openCastFirst: () => void;
  onPlay: () => void;
}

/** Plain words for a cost estimate. */
export function costWords(usd: number | null): string {
  if (usd === null) return tx("unknown (this AI model has no price on file)");
  if (usd < 0.01) return tx("less than 1 cent");
  if (usd < 1) return tx("about {{n}} cents", { n: Math.max(1, Math.round(usd * 100)) });
  return tx("about ${{n}}", { n: usd.toFixed(2) });
}

/** Where a running Auto job is: drafting gaps, or voicing lines. */
export function autoPhase(job: JobView): { phase: "drafting" | "voicing"; done: number; total: number } {
  const toDraft = (job.input as AutoInput | null)?.toDraft ?? 0;
  if (job.progressTotal === 0 || job.progressDone < toDraft) return { phase: "drafting", done: job.progressDone, total: toDraft };
  return { phase: "voicing", done: job.progressDone - toDraft, total: Math.max(0, job.progressTotal - toDraft) };
}

export function useAutoRun(fileId: number, opts: { openCast: () => void; onFinished: () => void }): AutoRun {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const alive = useAlive();
  const { data: readiness } = useReadiness(fileId);
  // The Library's Auto button opens the editor with ?auto=1.
  const [dialogOpen, setDialogOpen] = useState(() => new URLSearchParams(window.location.search).get("auto") === "1");
  const [waitingForCast, setWaitingForCast] = useState(false);
  const [job, setJob] = useState<JobView | null>(null);
  const [result, setResult] = useState<AutoResult | null>(null);

  // Back from the Cast window with the cast approved: carry on where the person was.
  useEffect(() => {
    if (waitingForCast && readiness?.ready) { setWaitingForCast(false); setDialogOpen(true); }
  }, [waitingForCast, readiness?.ready]);

  const refreshAll = useCallback(() => {
    for (const key of [`/api/script/${fileId}`, `/api/script/${fileId}/ad-track/info`, `/api/files/${fileId}/auto/estimate`]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [fileId, queryClient]);

  const follow = useCallback(async (j: JobView) => {
    setResult(null);
    let lastDone = -1;
    try {
      const end = await followJob(fileId, j, (now) => {
        setJob(now);
        if (now.progressDone !== lastDone) {
          lastDone = now.progressDone;
          queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] }); // drafts appear as they arrive
        }
      }, alive);
      if (!end || !alive()) return;
      refreshAll();
      const r = (end.result as AutoResult | null) ?? null;
      if (end.status === "done" && r) {
        setResult(r);
        toast({
          title: r.stopped ? tx("Auto stopped") : r.trackBuilt ? tx("Your AD version is ready") : tx("Auto finished"),
          description: [
            tx("{{n}} of {{total}} gaps drafted.", { n: r.drafted, total: r.toDraft }),
            r.overLength.length ? tx("{{n}} too long for their gap: flagged for you.", { n: r.overLength.length }) : "",
            r.failed.length ? tx("{{n}} couldn't be drafted.", { n: r.failed.length }) : "",
            r.limit ? r.limit : "",
          ].filter(Boolean).join(" "),
        });
        if (r.trackBuilt && !r.stopped) opts.onFinished();
      } else if (end.status === "cancelled") {
        toast({ title: tx("Auto stopped"), description: tx("Everything done so far is kept.") });
      } else if (end.status === "failed") {
        toast({ title: tx("Auto didn't finish"), description: end.error ?? "", variant: "destructive" });
      }
    } catch {
      toast({ title: tx("Lost track of Auto"), description: tx("It may still be running on the server. Reopen the project to see it."), variant: "destructive" });
    } finally {
      if (alive()) setJob(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId, alive, queryClient, refreshAll, toast]);

  // Opening the project while Auto runs (another tab, or after a reload): show its progress.
  useEffect(() => {
    if (!(fileId > 0)) return;
    activeJob(fileId, "auto").then((j) => { if (j && alive()) { setDialogOpen(false); follow(j); } }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  const start = async () => {
    setDialogOpen(false);
    try {
      const { job: j } = await startJob(`/api/files/${fileId}/jobs/auto`);
      await follow(j);
    } catch (error) {
      const body = error instanceof JobStartError ? error.body : {};
      if (Array.isArray(body.blockers) && body.blockers.length) {
        toast({ title: tx("Approve the cast first"), description: (body.blockers as string[]).join(" "), variant: "destructive" });
        setWaitingForCast(true);
        opts.openCast();
        return;
      }
      toast({ title: tx("Auto couldn't start"), description: error instanceof Error ? error.message : "", variant: "destructive" });
    }
  };

  const stop = async () => {
    if (!job) return;
    try { setJob(await cancelJob(fileId, job.id)); }
    catch (error) { toast({ title: tx("Could not stop Auto"), description: error instanceof Error ? error.message : "", variant: "destructive" }); }
  };

  return {
    fileId, dialogOpen, setDialogOpen, waitingForCast, job, result,
    running: job !== null,
    start, stop,
    dismiss: () => setResult(null),
    openCastFirst: () => { setDialogOpen(false); setWaitingForCast(true); opts.openCast(); },
    onPlay: opts.onFinished,
  };
}

/** Confirm before starting: what Auto will do, the estimated AI cost, and the rules. */
export function AutoDialog({ auto }: { auto: AutoRun }) {
  const est = useQuery<Estimate>({ queryKey: [`/api/files/${auto.fileId}/auto/estimate`], enabled: auto.dialogOpen, staleTime: 0 });
  const e = est.data;
  return (
    <Dialog open={auto.dialogOpen} onOpenChange={auto.setDialogOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("Auto: make a first AD version")}</DialogTitle>
          <DialogDescription>
            {tx("Auto writes a description for every empty gap, voices every line, and builds the AD track. Then you watch it with the descriptions and review.")}
          </DialogDescription>
        </DialogHeader>
        {!e ? (
          <p className="text-sm text-gray-600 dark:text-gray-300 flex items-center gap-2" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{tx("Checking the project…")}
          </p>
        ) : !e.castApproved ? (
          <div className="space-y-2 text-sm">
            <p className="font-medium">{tx("First, approve the cast.")}</p>
            <p className="text-gray-600 dark:text-gray-300">
              {tx("The AI uses the names of the people on screen. Check each speaker's name and picture, then approve. Auto continues right after.")}
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium">{tx("AI quality:")}</span>
              <QualitySwitch fileId={auto.fileId} />
            </div>
            <ul className="list-disc pl-5 space-y-1">
              <li>{tx("Gaps to draft: {{n}}", { n: e.toDraft })}</li>
              <li>{tx("Lines that already have words: {{n}} (kept as they are)", { n: e.withWords })}</li>
              <li>{tx("Estimated AI cost: {{cost}}", { cost: costWords(e.estimatedUsd) })}</li>
            </ul>
            <ul className="text-gray-600 dark:text-gray-300 space-y-1">
              <li>{tx("Nothing is approved for you: every new line arrives as a draft to review.")}</li>
              <li>{tx("Lines you wrote or locked are never changed.")}</li>
              <li>{tx("A draft too long for its gap is flagged, not shortened; the voice speeds up a little to fit.")}</li>
              <li>{tx("You can stop at any time and keep what's done.")}</li>
            </ul>
            {!e.ready && <p className="text-amber-700 dark:text-amber-400">{e.blockers.join(" ")}</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => auto.setDialogOpen(false)}>{tx("Cancel")}</Button>
          {e && !e.castApproved ? (
            <Button onClick={auto.openCastFirst}>{tx("Open the cast")}</Button>
          ) : (
            <Button onClick={auto.start} disabled={!e || !e.ready}>
              <Sparkles className="h-4 w-4 mr-1.5" aria-hidden="true" />{tx("Start Auto")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const CELLS = 24;
/** Braille cells from empty to full (1 to 8 dots), for the filling-in animation. */
const DOTS = ["⠀", "⠁", "⠃", "⠇", "⡇", "⡏", "⡟", "⡿", "⣿"];

function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!m) return;
    const on = () => setReduce(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  return reduce;
}

/** The panel beside the video: braille cells filling in while Auto works, a check mark when done. */
export function AutoProgress({ auto }: { auto: AutoRun }) {
  const reduce = useReducedMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!auto.running || reduce) return;
    const t = setInterval(() => setTick((n) => n + 1), 120);
    return () => clearInterval(t);
  }, [auto.running, reduce]);

  if (auto.job) {
    const p = autoPhase(auto.job);
    const overall = auto.job.progressTotal > 0 ? auto.job.progressDone / auto.job.progressTotal : 0;
    const filled = overall * CELLS;
    const status = auto.job.status === "queued" ? tx("Auto is starting…")
      : auto.job.cancelRequested ? tx("Stopping after the line in progress…")
      : p.phase === "drafting" ? tx("Drafting {{done}} of {{total}}", { done: Math.min(p.done + 1, p.total), total: p.total })
      : p.total > 0 ? tx("Voicing line {{done}} of {{total}}", { done: Math.min(p.done + 1, p.total), total: p.total })
      : tx("Building the AD track…");
    return (
      <div className="mt-3 rounded-md border border-purple-200 bg-purple-50 dark:bg-purple-950/30 dark:border-purple-800 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-purple-900 dark:text-purple-100" role="status" aria-live="polite">{status}</p>
          <Button size="sm" variant="outline" onClick={auto.stop} disabled={auto.job.cancelRequested}>
            <Square className="h-3.5 w-3.5 mr-1" aria-hidden="true" />{tx("Stop")}
          </Button>
        </div>
        {reduce ? (
          <div className="mt-2 h-2 rounded bg-purple-100 dark:bg-purple-900" aria-hidden="true">
            <div className="h-2 rounded bg-purple-600" style={{ width: `${Math.round(overall * 100)}%` }} />
          </div>
        ) : (
          <div className="mt-2 font-mono text-2xl leading-none tracking-wider text-purple-700 dark:text-purple-300 select-none overflow-hidden whitespace-nowrap" aria-hidden="true" data-testid="auto-braille">
            {Array.from({ length: CELLS }, (_, i) => {
              if (i < Math.floor(filled)) return <span key={i}>{DOTS[8]}</span>;
              if (i === Math.floor(filled)) return <span key={i}>{DOTS[1 + (tick % 8)]}</span>; // the cell being written
              return <span key={i} className="opacity-20">{DOTS[8]}</span>;
            })}
          </div>
        )}
      </div>
    );
  }

  const r = auto.result;
  if (!r) return null;
  return (
    <div className="mt-3 rounded-md border border-green-200 bg-green-50 dark:bg-green-950/30 dark:border-green-800 p-3" role="status">
      <div className="flex items-start gap-2">
        <Check className="h-6 w-6 text-green-700 shrink-0" aria-hidden="true" />
        <div className="flex-1 text-sm">
          <p className="font-medium text-green-900 dark:text-green-100">
            {r.stopped ? tx("Auto stopped. What's done is kept.") : r.trackBuilt ? tx("Your AD version is ready.") : tx("Auto finished, but no line has words to voice.")}
          </p>
          <p className="text-green-800 dark:text-green-200">
            {tx("{{n}} of {{total}} gaps drafted.", { n: r.drafted, total: r.toDraft })}{" "}
            {r.overLength.length > 0 && tx("{{n}} too long for their gap: flagged for you.", { n: r.overLength.length })}{" "}
            {r.failed.length > 0 && tx("{{n}} couldn't be drafted.", { n: r.failed.length })}
          </p>
          {r.limit && <p className="text-amber-700 dark:text-amber-400">{r.limit}</p>}
          {r.trackBuilt && (
            <Button size="sm" className="mt-2" onClick={auto.onPlay}>
              <Play className="h-4 w-4 mr-1" aria-hidden="true" />{tx("Play with AD")}
            </Button>
          )}
        </div>
        <Button size="sm" variant="ghost" onClick={auto.dismiss} aria-label={tx("Close")}>
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
