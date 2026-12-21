/**
 * Final export: the checklist of what's left before a project can be
 * delivered, with Go to line, and the Final downloads once it passes.
 * Working exports (More exports, Download project) stay free and are named DRAFT.
 * Rules: shared/final-check.ts. A line that runs into dialogue only warns.
 * One-click helpers (owner, Dec 6, 2026): "Lock all approved" locks approved
 * lines with the take of their words; "Fix" moves a line out of the first
 * 0.5 s (the lead-in) without changing its words or status.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, CircleAlert, Download, Loader2, Lock, MoveRight } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { downloadFrom, DownloadError } from "@/lib/download";
import { friendlyError } from "@shared/friendly-error";
import type { CheckItem, FinalCheck } from "@shared/final-check";
import type { TimeBasis } from "@shared/timecode";
import { t as tx } from "@/i18n";

type TextFormat = "srt" | "srt-full" | "vtt" | "json";
interface BuiltInfo { built: boolean; current?: boolean }

/** The checklist text, in the app's language. */
function itemText(i: CheckItem): string {
  const v = i.values ?? {};
  switch (i.code) {
    case "no_lines": return tx("No description line has words yet.");
    case "not_approved": return tx("Not approved yet: approve or lock it.");
    case "not_locked": return tx("Approved, but its take isn't locked: listen, then lock it.");
    case "take_missing": return tx("Locked, but its take is gone: unlock, listen, and lock it again.");
    case "too_long": return v.measured ? tx("Its take is {{s}} s longer than its time.", { s: v.s }) : tx("About {{s}} s too long for its time (estimated).", { s: v.s });
    case "open_comments": return Number(v.n) === 1 ? tx("1 open comment: resolve it.") : tx("{{n}} open comments: resolve them.", { n: v.n });
    case "runs_into_dialogue": return tx("Runs into dialogue by {{s}} s.", { s: v.s });
    case "starts_too_early": return tx("Starts in the first {{s}} s: move it later so its voice isn't cut off on play.", { s: v.s });
    case "title_not_read": return tx("No description reads the film's title. If it appears on screen, add a line that reads it (for example: \"{{title}}.\").", { title: v.title });
    case "audio_dropout": return tx("Its take drops out {{at}} s in ({{s}} s of silence): listen, and make a new take if you hear a gap.", { at: v.at, s: v.s });
    case "audio_click": return tx("Its take has a click or skip {{at}} s in: listen, and make a new take if you hear it.", { at: v.at });
    case "audio_clipping": return tx("Its take is distorted (clipping) {{at}} s in: listen, and make a new take if it sounds harsh.", { at: v.at });
    case "audio_quiet": return tx("Its take is much quieter than a normal take ({{db}} dB): listen, and make a new take if it's hard to hear.", { db: v.db });
    default: return i.message;
  }
}

export function FinalExportDialog({ fileId, open, onOpenChange, basis, openEdits, formatMs, onGoTo, exportText, onOpenDescribed }: {
  fileId: number;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  basis: TimeBasis;
  /** Lines still open for editing (exports use saved lines only). */
  openEdits: number;
  formatMs: (ms: number) => string;
  onGoTo: (segmentId: number, startMs: number) => void;
  exportText: (format: TextFormat, final: boolean) => Promise<string>;
  onOpenDescribed: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const checkKey = [`/api/script/${fileId}/final-check`];
  const check = useQuery<FinalCheck>({ queryKey: checkKey, enabled: open, staleTime: 0 });
  const described = useQuery<BuiltInfo>({ queryKey: [`/api/script/${fileId}/described-audio/info`], enabled: open, staleTime: 0 });
  const adTrack = useQuery<BuiltInfo>({ queryKey: [`/api/script/${fileId}/ad-track/info`], enabled: open, staleTime: 0 });
  const [busy, setBusy] = useState<string | null>(null);

  const recheck = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: checkKey }),
    queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}/described-audio/info`] }),
    queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}/ad-track/info`] }),
  ]);

  // A change to lines: the editor's list and the checks are read again.
  const changedLines = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] }),
    recheck(),
  ]);
  const post = async (url: string) => {
    const res = await fetch(url, { method: "POST", credentials: "include" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}`);
    return body;
  };
  const lockApproved = async () => {
    setBusy("lock-all");
    try {
      const out: { locked: number; noTake: number } = await post(`/api/script/${fileId}/lock-approved`);
      toast({
        title: out.locked === 1 ? tx("1 line locked") : tx("{{n}} lines locked", { n: out.locked }),
        description: out.noTake > 0
          ? (out.noTake === 1 ? tx("1 line has no take of its words yet: listen to it, then lock it.") : tx("{{n}} lines have no take of their words yet: listen to them, then lock them.", { n: out.noTake }))
          : undefined,
      });
    } catch (e) {
      toast({ title: tx("Could not lock the lines"), description: friendlyError(e), variant: "destructive" });
    } finally {
      setBusy(null);
      await changedLines();
    }
  };
  const fixLeadIn = async (segmentId: number) => {
    setBusy(`lead-in-${segmentId}`);
    try {
      await post(`/api/script/${fileId}/segments/${segmentId}/lead-in`);
      toast({ title: tx("Moved to 0.5 s") });
    } catch (e) {
      toast({ title: tx("Could not move the line"), description: friendlyError(e), variant: "destructive" });
    } finally {
      setBusy(null);
      await changedLines();
    }
  };

  const run = async (id: string, work: () => Promise<string | void>) => {
    setBusy(id);
    try {
      const name = await work();
      toast({ title: tx("Final export downloaded"), description: name ? tx("Downloaded {{download}}", { download: name }) : undefined });
    } catch (e) {
      // Refused: something changed since the check was shown; show the new list.
      if (e instanceof DownloadError && e.status === 409) await recheck();
      toast({ title: tx("Not exported"), description: friendlyError(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };
  const fromServer = (id: string, url: string, fallback: string) => () => run(id, () => downloadFrom(url, fallback));

  const data = check.data;
  const blocks = data?.items.filter((i) => i.severity === "block") ?? [];
  const warns = data?.items.filter((i) => i.severity === "warn") ?? [];
  const textBlocks = blocks.filter((i) => !i.audioOnly);
  const audioOnly = blocks.filter((i) => i.audioOnly);
  const notLocked = blocks.filter((i) => i.code === "not_locked").length;
  const q = `final=1&basis=${basis}`;

  const row = (i: CheckItem, k: number) => (
    <li key={`${i.code}-${i.segmentId}-${k}`} className="flex items-start gap-2 py-1.5">
      <span className="flex flex-1 items-start gap-2">
        {i.severity === "block"
          ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />}
        <span>
          {i.startMs !== null && <span className="mr-1.5 font-mono text-xs text-gray-500">{formatMs(i.startMs)}</span>}
          {itemText(i)}
          {i.audioOnly && <span className="ml-1 text-xs text-gray-500">{tx("(audio exports only)")}</span>}
        </span>
      </span>
      {i.code === "starts_too_early" && i.segmentId !== null && (
        <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 text-xs" disabled={busy !== null}
          data-testid="fix-lead-in" onClick={() => fixLeadIn(i.segmentId!)}
          title={tx("Move its start to 0.5 s. Words, take and status stay as they are.")}>
          {busy === `lead-in-${i.segmentId}` ? <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden="true" /> : <MoveRight className="mr-1 h-3 w-3" aria-hidden="true" />}
          {tx("Fix")}
        </Button>
      )}
      {i.segmentId !== null && (
        <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 text-xs"
          onClick={() => { onOpenChange(false); onGoTo(i.segmentId!, i.startMs ?? 0); }}
          aria-label={tx("Go to the line at {{t}}", { t: formatMs(i.startMs ?? 0) })}>
          {tx("Go to line")}
        </Button>
      )}
    </li>
  );

  const button = (id: string, label: string, onClick: () => void, disabled: boolean) => (
    <Button key={id} type="button" size="sm" variant="outline" disabled={disabled || busy !== null} onClick={onClick} className="justify-start">
      {busy === id ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />}
      {label}
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{tx("Final export")}</DialogTitle>
          <DialogDescription>
            {tx("A final export is for delivery: every description approved or locked, each line fits its time, and no open comments. Audio finals also need every take locked. Other exports stay free and are named DRAFT.")}
          </DialogDescription>
        </DialogHeader>

        {openEdits > 0 && (
          <p role="note" className="rounded-md bg-amber-50 p-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
            {openEdits === 1 ? tx("1 line is still open for editing. Exports use saved lines: save it first.") : tx("{{n}} lines are still open for editing. Exports use saved lines: save them first.", { n: openEdits })}
          </p>
        )}

        <div className="space-y-4 text-sm">
          <section aria-labelledby="final-check-heading">
            <h3 id="final-check-heading" aria-live="polite" aria-atomic="true" className="mb-1 font-medium">
              {check.isError ? tx("Could not check this project.") : check.isFetching || !data
                ? <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{tx("Checking the project…")}</span>
                : blocks.length === 0
                  ? <span className="flex items-center gap-1.5 text-green-700"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{tx("Ready: {{n}} description lines checked.", { n: data.lines })}</span>
                  : blocks.length === 1 ? tx("1 thing to fix before a final export") : tx("{{n}} things to fix before a final export", { n: blocks.length })}
            </h3>
            {data && !check.isError && <>
              {notLocked > 0 && (
                <div className="my-2 flex flex-wrap items-center gap-2 rounded-md bg-blue-50 p-2 dark:bg-blue-900/20">
                  <Button type="button" size="sm" className="h-8" disabled={busy !== null} onClick={lockApproved} data-testid="lock-all-approved">
                    {busy === "lock-all" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Lock className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />}
                    {tx("Lock all approved ({{n}})", { n: notLocked })}
                  </Button>
                  <span className="text-xs text-gray-600 dark:text-gray-300">{tx("Locks each approved line with the take of its words. Lines without one stay approved.")}</span>
                </div>
              )}
              {blocks.length > 0 && <ul className="divide-y divide-gray-100 dark:divide-gray-800">{[...textBlocks, ...audioOnly].map(row)}</ul>}
              {warns.length > 0 && (
                <>
                  <h4 className="mt-3 font-medium text-amber-800 dark:text-amber-200">{warns.length === 1 ? tx("1 warning (doesn't stop a final export)") : tx("{{n}} warnings (don't stop a final export)", { n: warns.length })}</h4>
                  <ul className="divide-y divide-gray-100 dark:divide-gray-800">{warns.map(row)}</ul>
                </>
              )}
            </>}
            <Button type="button" variant="ghost" size="sm" className="mt-1 h-7 text-xs" onClick={() => recheck()}>{tx("Check again")}</Button>
          </section>

          {data && !check.isError && <>
            <section aria-labelledby="final-text-heading">
              <h3 id="final-text-heading" className="mb-1.5 font-medium">{tx("Script and captions")}</h3>
              {!data.readyText && <p className="mb-1.5 text-xs text-gray-500">{tx("Available when the items above that aren't marked \"audio exports only\" are fixed.")}</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {button("zip", tx("Project (zip)"), fromServer("zip", `/api/script/${fileId}/package?${q}`, "project.zip"), !data.readyText)}
                {button("srt", tx("SRT (descriptions only)"), () => run("srt", () => exportText("srt", true)), !data.readyText)}
                {button("srt-full", tx("SRT (with dialogue)"), () => run("srt-full", () => exportText("srt-full", true)), !data.readyText)}
                {button("vtt", tx("WebVTT descriptions"), () => run("vtt", () => exportText("vtt", true)), !data.readyText)}
              </div>
            </section>

            <section aria-labelledby="final-audio-heading">
              <h3 id="final-audio-heading" className="mb-1.5 font-medium">{tx("Audio")}</h3>
              {!data.readyAudio && <p className="mb-1.5 text-xs text-gray-500">{tx("Available when every item above is fixed.")}</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {button("vo", tx("Voice-over for mixing (zip)"), fromServer("vo", `/api/script/${fileId}/vo-package?${q}`, "voice-over.zip"), !data.readyAudio)}
                {button("ad", tx("AD voice-over only (WAV)"), fromServer("ad", `/api/script/${fileId}/ad-track.wav?download=1&final=1`, "voice-over.wav"), !data.readyAudio || !adTrack.data?.current)}
                {button("yt-wav", tx("Described audio (WAV)"), fromServer("yt-wav", `/api/script/${fileId}/described-audio.wav?final=1`, "described.wav"), !data.readyAudio || !described.data?.current)}
                {button("yt-mp3", tx("Described audio (MP3)"), fromServer("yt-mp3", `/api/script/${fileId}/described-audio.mp3?final=1`, "described.mp3"), !data.readyAudio || !described.data?.current)}
              </div>
              {data.readyAudio && !adTrack.data?.current && (
                <p className="mt-1.5 text-xs text-gray-500">{tx("AD voice-over only: build the AD track again under the video (Refresh), so it uses the locked takes.")}</p>
              )}
              {data.readyAudio && !described.data?.current && (
                <p className="mt-1.5 text-xs text-gray-500">
                  {tx("Described audio: make it again from the locked takes first.")}{" "}
                  <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => { onOpenChange(false); onOpenDescribed(); }}>{tx("Open Described audio for YouTube")}</Button>
                </p>
              )}
            </section>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
