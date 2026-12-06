/**
 * Auto (owner's idea, Dec 6, 2026): one button from an approved cast to a
 * finished AD version. The server drafts every empty gap, voices every line
 * and builds the AD track as one background job; this file starts it, asks
 * for the cast first when needed, shows the work as braille cells filling in,
 * and, since Dec 6, 2026, runs from the Library: the editor opens only once
 * every line is voiced and the AD track is built (no half-filled editor).
 *
 * Rules shown to the person before it starts: nothing is approved for them,
 * lines they wrote or locked are never touched, too-long drafts are flagged
 * (never shortened by themselves).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Loader2, Play, Sparkles, Square, X } from "lucide-react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { t as tx } from "@/i18n";
import { activeJob, cancelJob, followJob, JobStartError, startJob, useAlive } from "@/lib/jobs";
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

/** After Auto: may the editor open? (GET /api/files/:id/auto/ready) */
export interface EditorReady {
  ready: boolean;
  lines: number;
  unvoiced: number;
  trackBuilt: boolean;
  trackCurrent: boolean;
}

export interface AutoRun {
  fileId: number;
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
  waitingForCast: boolean;
  job: JobView | null;
  result: AutoResult | null;
  /** The check after the job: every line voiced and the AD track up to date. */
  ready: EditorReady | null;
  running: boolean;
  /** False until the first look for an Auto already running has answered. */
  checked: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  dismiss: () => void;
  openCastFirst: () => void;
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

export async function fetchEditorReady(fileId: number): Promise<EditorReady> {
  const res = await fetch(`/api/files/${fileId}/auto/ready`, { credentials: "include" });
  if (!res.ok) throw new Error(`The server answered ${res.status}`);
  return res.json();
}

/**
 * Starts and follows Auto for one project. Since Dec 6, 2026 (owner) it runs
 * from the Library: the editor opens only once the job is done and the check
 * says every line is voiced and the AD track is built (`onReady`).
 */
export function useAutoRun(fileId: number, opts: { openCast: () => void; onReady?: (r: EditorReady, startedHere: boolean) => void; openDialog?: boolean }): AutoRun {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const alive = useAlive();
  const [dialogOpen, setDialogOpen] = useState(!!opts.openDialog);
  const [waitingForCast, setWaitingForCast] = useState(false);
  const { data: readiness } = useQuery<{ ready: boolean }>({ queryKey: [`/api/files/${fileId}/readiness`], enabled: waitingForCast });
  const [job, setJob] = useState<JobView | null>(null);
  const [result, setResult] = useState<AutoResult | null>(null);
  const [ready, setReady] = useState<EditorReady | null>(null);
  const [checked, setChecked] = useState(false);
  const onReady = useRef(opts.onReady);
  onReady.current = opts.onReady;

  // Back from the Cast window with the cast approved: carry on where the person was.
  useEffect(() => {
    if (waitingForCast && readiness?.ready) { setWaitingForCast(false); setDialogOpen(true); }
  }, [waitingForCast, readiness?.ready]);

  const refreshAll = useCallback(() => {
    for (const key of [`/api/script/${fileId}`, `/api/script/${fileId}/ad-track/info`, `/api/files/${fileId}/auto/estimate`, `/api/files/${fileId}/readiness`]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [fileId, queryClient]);

  const follow = useCallback(async (j: JobView, startedHere: boolean) => {
    setResult(null);
    setReady(null);
    try {
      const end = await followJob(fileId, j, setJob, alive);
      if (!end || !alive()) return;
      refreshAll();
      const r = (end.result as AutoResult | null) ?? null;
      if (end.status === "done" && r) {
        // Check the editor will open ready to work: every line voiced, the AD track up to date.
        const check = await fetchEditorReady(fileId).catch(() => null);
        if (!alive()) return;
        setResult(r);
        setReady(check);
        if (check?.ready && !r.stopped) {
          toast({
            title: tx("Your editor is ready"),
            description: [
              tx("{{n}} of {{total}} gaps drafted.", { n: r.drafted, total: r.toDraft }),
              tx("Take 1 of every line is voiced."),
              r.overLength.length ? tx("{{n}} too long for their gap: flagged for you.", { n: r.overLength.length }) : "",
            ].filter(Boolean).join(" "),
          });
          onReady.current?.(check, startedHere);
        } else {
          toast({ title: r.stopped ? tx("Auto stopped") : tx("Auto finished"), description: r.limit ?? "" });
        }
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
  }, [fileId, alive, refreshAll, toast]);

  // Auto already running (another tab, after a reload, or the person left and came back): follow it.
  useEffect(() => {
    if (!(fileId > 0)) return;
    activeJob(fileId, "auto")
      .then((j) => { if (j && alive()) { setDialogOpen(false); setJob(j); follow(j, false); } })
      .catch(() => {})
      .finally(() => { if (alive()) setChecked(true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  const start = async () => {
    setDialogOpen(false);
    try {
      const { job: j } = await startJob(`/api/files/${fileId}/jobs/auto`);
      await follow(j, true);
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
    fileId, dialogOpen, setDialogOpen, waitingForCast, job, result, ready, checked,
    running: job !== null,
    start, stop,
    dismiss: () => { setResult(null); setReady(null); },
    openCastFirst: () => { setDialogOpen(false); setWaitingForCast(true); opts.openCast(); },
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

/** Auto at work: braille cells filling in, what it is doing now, and Stop. */
/**
 * Time left, from the pace so far (owner, Dec 6, 2026): shown once a couple of
 * steps are done, so the first slow step doesn't give a wild guess. Null when
 * there is no fair guess yet.
 */
export function timeLeftMs(job: Pick<JobView, "progressDone" | "progressTotal" | "startedAt" | "createdAt">, now = Date.now()): number | null {
  const { progressDone: done, progressTotal: total } = job;
  if (total <= 0 || done < 2 || done >= total) return null;
  const start = Date.parse(job.startedAt ?? job.createdAt);
  if (!Number.isFinite(start)) return null;
  const elapsed = now - start;
  if (elapsed <= 0) return null;
  return (elapsed / done) * (total - done);
}

export function timeLeftText(ms: number | null): string | null {
  if (ms === null) return null;
  if (ms < 60_000) return tx("Less than a minute left");
  return tx("About {{n}} min left", { n: Math.round(ms / 60_000) });
}

export function AutoProgress({ auto, heading }: { auto: AutoRun; heading?: string }) {
  const reduce = useReducedMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!auto.running) return;
    // The braille cell animates every 120 ms; with reduced motion only the time left refreshes.
    const t = setInterval(() => setTick((n) => n + 1), reduce ? 5000 : 120);
    return () => clearInterval(t);
  }, [auto.running, reduce]);
  if (!auto.job) return null;
  const left = auto.job.cancelRequested ? null : timeLeftText(timeLeftMs(auto.job));

  const p = autoPhase(auto.job);
  const overall = auto.job.progressTotal > 0 ? auto.job.progressDone / auto.job.progressTotal : 0;
  const filled = overall * CELLS;
  const status = auto.job.status === "queued" ? tx("Auto is starting…")
    : auto.job.cancelRequested ? tx("Stopping after the line in progress…")
    : p.phase === "drafting" ? tx("Drafting {{done}} of {{total}}", { done: Math.min(p.done + 1, p.total), total: p.total })
    : p.done < p.total ? tx("Voicing line {{done}} of {{total}}", { done: p.done + 1, total: p.total })
    : tx("Building the AD track…");
  return (
    <div className="rounded-md border border-purple-200 bg-purple-50 dark:bg-purple-950/30 dark:border-purple-800 p-3" data-testid="auto-progress">
      {heading && <p className="text-sm font-semibold text-purple-950 dark:text-purple-50">{heading}</p>}
      {left && <p className="text-xs text-purple-800 dark:text-purple-200" data-testid="auto-time-left">{left}</p>}
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-purple-900 dark:text-purple-100" role="status" aria-live="polite">{status}</p>
        <Button size="sm" variant="outline" onClick={auto.stop} disabled={auto.job.cancelRequested}>
          <Square className="h-3.5 w-3.5 mr-1" aria-hidden="true" />{tx("Stop")}
        </Button>
      </div>
      {reduce ? (
        <div className="mt-2 h-2 rounded bg-purple-100 dark:bg-purple-900" aria-hidden="true">
          <div className="h-2 rounded bg-purple-600" style={{ width: `${Math.round(overall * 100)}%` }} />
        </div>
      ) : (
        <div className="mt-2 font-mono text-xl leading-none tracking-wider text-purple-700 dark:text-purple-300 select-none overflow-hidden whitespace-nowrap" aria-hidden="true" data-testid="auto-braille">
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

/**
 * Auto on a Library card (owner, Dec 6, 2026): the button, then "Preparing the
 * editor…" while the job works, then the editor opens by itself once the check
 * says it is ready (every line voiced, AD track built). If Auto stopped or a
 * line couldn't be voiced, the card says so and the person chooses.
 */
export function LibraryAuto({ fileId, filename, openCast, openDialog, onBusy }: { fileId: number; filename: string; openCast: () => void; openDialog?: boolean; onBusy?: (busy: boolean) => void }) {
  const [, navigate] = useLocation();
  const editor = `/enhanced-script-editor/${fileId}`;
  const auto = useAutoRun(fileId, {
    openCast, openDialog,
    onReady: (_r, startedHere) => { if (startedHere) navigate(editor); },
  });
  const r = auto.result, ready = auto.ready;
  // The card's "Open editor" waits while Auto prepares the editor (owner, Dec 6, 2026).
  const onBusyRef = useRef(onBusy);
  onBusyRef.current = onBusy;
  useEffect(() => { onBusyRef.current?.(auto.running); }, [auto.running]);
  useEffect(() => () => onBusyRef.current?.(false), []);

  let body: React.ReactNode;
  if (auto.job) {
    body = <AutoProgress auto={auto} heading={tx("Preparing the editor…")} />;
  } else if (r) {
    const good = !!ready?.ready && !r.stopped;
    body = (
      <div className={`rounded-md border p-3 text-sm ${good ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}`} role="status">
        <div className="flex items-start gap-2">
          {good ? <Check className="h-5 w-5 text-green-700 shrink-0" aria-hidden="true" /> : <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />}
          <div className="flex-1">
            <p className={`font-medium ${good ? "text-green-900" : "text-amber-900"}`}>
              {good ? tx("Your editor is ready.")
                : r.stopped ? tx("Auto stopped. What's done is kept.")
                : !ready || ready.lines === 0 ? tx("Auto finished, but no line has words to voice.")
                : ready.unvoiced > 0 ? tx("{{n}} lines couldn't be voiced. Play makes them in the editor.", { n: ready.unvoiced })
                : tx("The AD track isn't up to date. Refresh it in the editor.")}
            </p>
            <p className="text-gray-700">
              {tx("{{n}} of {{total}} gaps drafted.", { n: r.drafted, total: r.toDraft })}{" "}
              {r.overLength.length > 0 && tx("{{n}} too long for their gap: flagged for you.", { n: r.overLength.length })}{" "}
              {r.failed.length > 0 && tx("{{n}} couldn't be drafted.", { n: r.failed.length })}
            </p>
            {r.limit && <p className="text-amber-700">{r.limit}</p>}
          </div>
          <Button size="sm" variant="ghost" onClick={auto.dismiss} aria-label={tx("Close")}>
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        <Button size="sm" className="mt-2 w-full" onClick={() => navigate(editor)}>
          <Play className="h-4 w-4 mr-1" aria-hidden="true" />{tx("Open the editor")}
        </Button>
      </div>
    );
  } else {
    body = (
      <Button size="sm" variant="outline" className="w-full border-purple-300 text-purple-800 hover:bg-purple-50"
        onClick={() => auto.setDialogOpen(true)} disabled={!auto.checked}
        title={tx("Draft every empty gap, voice every line and build the AD track, in one go.")}
        aria-label={tx("Auto for {{filename}}", { filename })}>
        <Sparkles className="w-4 h-4 mr-1" aria-hidden="true" />
        {tx("Auto")}
      </Button>
    );
  }
  return (
    <>
      {body}
      <AutoDialog auto={auto} />
    </>
  );
}

/**
 * The editor while Auto works on its project: not the editor (lines still
 * filling in, no takes to play yet) but the progress, Stop and the way back to
 * the Library. The editor appears once the job has ended.
 */
export function useAutoGate(fileId: number): { gated: boolean; screen: React.ReactNode } {
  const auto = useAutoRun(fileId, { openCast: () => {} });
  const gated = !auto.checked || auto.running;
  const screen = !gated ? null : (
    <div className="min-h-[100dvh] flex items-center justify-center bg-gray-50 p-4">
      {!auto.checked ? (
        <p className="flex items-center gap-2 text-sm text-gray-600" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{tx("Opening the editor…")}
        </p>
      ) : (
        <div className="w-full max-w-md space-y-3">
          <AutoProgress auto={auto} heading={tx("Preparing the editor…")} />
          <p className="text-sm text-gray-600">{tx("Auto is drafting and voicing every line. The editor opens when take 1 of every line is ready to play.")}</p>
          <Link href="/">
            <Button variant="outline" size="sm">{tx("Back to the library")}</Button>
          </Link>
        </div>
      )}
    </div>
  );
  return { gated, screen };
}
