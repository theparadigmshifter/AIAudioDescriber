/**
 * Timing of one description line: In, Out and Duration you can type, one-frame
 * nudges, "Set at playhead", and how well the words fit, in numbers.
 * The rules are the server's (shared/retime.ts): locked lines can't move, an
 * approved line that moves goes back to Needs review, a line may run into
 * dialogue but not over another description.
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AudioLines, ChevronLeft, ChevronRight, Clapperboard, Crosshair } from "lucide-react";
import { nearbyMoments, startsOnHit, type FilmMoments } from "@shared/moments";
import { SceneCheck } from "./scene-check";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readTime, showTime, type ClockView } from "@/lib/clock";
import { friendlyError } from "@shared/friendly-error";
import { lineFit, type TimedRow } from "@shared/retime";
import { frameMs, type ProjectClock } from "@shared/timecode";
import { t as tx } from "@/i18n";

const secs = (ms: number) => (Math.abs(ms) / 1000).toFixed(1);

/** The short fit note shown beside the time: spare or over, and any overlap with dialogue. */
export function FitNote({ row, rows }: { row: TimedRow; rows: TimedRow[] }) {
  const fit = lineFit(row, rows);
  const parts: Array<{ text: string; bad: boolean }> = [];
  if (fit.spareMs !== null) {
    parts.push(fit.spareMs >= 0
      ? { text: tx("Fits · {{s}} s spare", { s: secs(fit.spareMs) }), bad: false }
      : { text: tx("About {{s}} s too long", { s: secs(fit.spareMs) }), bad: true });
  }
  if (fit.overlapsDialogueMs > 0) parts.push({ text: tx("Runs into dialogue by {{s}} s", { s: secs(fit.overlapsDialogueMs) }), bad: true });
  if (!parts.length) return null;
  return (
    <span className="text-xs" title={tx("Estimated from the speaking rate. Listen gives the exact length of a take.")}>
      {parts.map((p, i) => (
        <span key={i} className={p.bad ? "text-amber-700" : "text-green-700"}>{i ? " · " : ""}{p.text}</span>
      ))}
    </span>
  );
}

const UNDER_DIALOGUE_KEY = "narratecue.moments.underDialogue";

export function LineTiming({ fileId, row, rows, clock, view, currentMs, open, onOpenChange, moments, seek, revision }: {
  seek: (ms: number) => void;
  revision: number;
  fileId: number;
  row: TimedRow;
  rows: TimedRow[];
  clock: ProjectClock;
  view: ClockView;
  /** The playhead, for "Set at playhead". */
  currentMs: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Cuts and sound hits found in the film (null while they are being found). */
  moments?: FilmMoments | null;
}) {
  const queryClient = useQueryClient();
  const useTc = view === "timecode" && !!clock.frameRate;
  const show = (ms: number) => showTime(ms, clock, useTc ? "timecode" : "elapsed");
  const [inText, setInText] = useState(show(row.startMs));
  const [outText, setOutText] = useState(show(row.endMs));
  const [durText, setDurText] = useState(((row.endMs - row.startMs) / 1000).toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Sounds under dialogue: hidden by default, one switch remembered in this browser (owner, Dec 6, 2026).
  const [underDialogue, setUnderDialogue] = useState(() => {
    try { return localStorage.getItem(UNDER_DIALOGUE_KEY) === "1"; } catch { return false; }
  });
  const toggleUnderDialogue = (on: boolean) => {
    setUnderDialogue(on);
    try { localStorage.setItem(UNDER_DIALOGUE_KEY, on ? "1" : "0"); } catch { /* private mode */ }
  };
  // Follow saved times (and the display choice) when they change.
  useEffect(() => {
    setInText(show(row.startMs)); setOutText(show(row.endMs)); setDurText(((row.endMs - row.startMs) / 1000).toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.startMs, row.endMs, useTc, clock.frameRate, clock.startTimecode]);

  const locked = row.reviewStatus === "locked";
  const step = clock.frameRate ? frameMs(clock) : 100;
  const stepLabel = clock.frameRate ? tx("1 frame") : tx("0.1 s");
  const idBase = `timing-${row.id}`;

  const move = async (want: { startMs?: number; endMs?: number }) => {
    if (locked || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/script/${fileId}/segments/${row.id}/timing`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(want),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error ?? `The server answered ${res.status}`);
      await queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
    } catch (e) {
      setError(friendlyError(e));
      setInText(show(row.startMs)); setOutText(show(row.endMs)); setDurText(((row.endMs - row.startMs) / 1000).toFixed(2));
    } finally {
      setSaving(false);
    }
  };

  // Start at a moment: move the whole line (same length) if it can, else only its In.
  const snap = async (startMs: number) => {
    if (locked || saving) return;
    const len = row.endMs - row.startMs;
    setSaving(true);
    const whole = await fetch(`/api/script/${fileId}/segments/${row.id}/timing`, {
      method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startMs, endMs: startMs + len }),
    }).catch(() => null);
    setSaving(false);
    if (whole?.ok) { setError(null); await queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] }); return; }
    await move({ startMs }); // the whole line doesn't fit there: move only its In (shows why if that fails too)
  };
  const near = nearbyMoments(row, moments, 6, { underDialogue });
  const onHit = startsOnHit(row, moments);

  const commitTime = (which: "in" | "out") => {
    const text = which === "in" ? inText : outText;
    if (text === show(which === "in" ? row.startMs : row.endMs)) return;
    const read = readTime(text, clock, useTc ? "timecode" : "elapsed");
    if (read.error || read.ms === null) { setError(read.error ?? tx("Type a time such as 4:05, or a timecode such as 10:35:53:04.")); return; }
    move(which === "in" ? { startMs: read.ms } : { endMs: read.ms });
  };
  const commitDuration = () => {
    const s = Number(durText.replace(",", "."));
    if (!Number.isFinite(s) || s <= 0) { setError(tx("Type the duration in seconds, such as 3.5.")); return; }
    const endMs = row.startMs + Math.round(s * 1000);
    if (endMs !== row.endMs) move({ endMs });
  };
  const keys = (commit: () => void) => (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); commit(); } };

  const nudge = (which: "in" | "out", dir: -1 | 1, label: string) => (
    <Button type="button" variant="outline" size="sm" className="h-8 w-8 p-0" disabled={locked || saving}
      onClick={() => move(which === "in" ? { startMs: row.startMs + dir * step } : { endMs: row.endMs + dir * step })}
      aria-label={label} title={label}>
      {dir < 0 ? <ChevronLeft className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
    </Button>
  );
  const atPlayhead = (which: "in" | "out") => (
    <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs" disabled={locked || saving}
      onClick={() => move(which === "in" ? { startMs: currentMs } : { endMs: currentMs })}
      title={which === "in" ? tx("Set In at the playhead ({{t}})", { t: show(currentMs) }) : tx("Set Out at the playhead ({{t}})", { t: show(currentMs) })}>
      <Crosshair className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("At playhead")}
    </Button>
  );

  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); onOpenChange(!open); }} aria-expanded={open} aria-controls={idBase}
        className="text-xs text-gray-600 font-mono bg-gray-100 dark:bg-gray-800 dark:text-gray-300 px-2 py-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700"
        title={locked ? tx("Timing of this line (locked)") : tx("Change the timing of this line")}>
        {show(row.startMs)} → {show(row.endMs)}
      </button>
      <FitNote row={row} rows={rows} />
      {onHit !== null && (
        <span className="text-xs text-amber-700" data-testid="starts-on-sound"
          title={tx("Its voice starts over a loud sound in the film. Starting just after it is usually clearer.")}>
          {tx("Starts on a loud sound ({{t}})", { t: show(onHit) })}
        </span>
      )}
      {open && (
        <div id={idBase} role="group" aria-label={tx("Timing")} className="basis-full mt-2 rounded-md border border-gray-200 dark:border-gray-700 p-3 text-sm"
          onClick={(e) => e.stopPropagation()}>
          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
            <div>
              <label htmlFor={`${idBase}-in`} className="block text-xs font-medium text-gray-700 dark:text-gray-300">{tx("In")}</label>
              <div className="mt-1 flex items-center gap-1">
                {nudge("in", -1, tx("In: {{step}} earlier", { step: stepLabel }))}
                <Input id={`${idBase}-in`} value={inText} disabled={locked || saving} onChange={(e) => setInText(e.target.value)}
                  onBlur={() => commitTime("in")} onKeyDown={keys(() => commitTime("in"))} className="h-8 w-32 font-mono text-sm" />
                {nudge("in", 1, tx("In: {{step}} later", { step: stepLabel }))}
                {atPlayhead("in")}
              </div>
            </div>
            <div>
              <label htmlFor={`${idBase}-out`} className="block text-xs font-medium text-gray-700 dark:text-gray-300">{tx("Out")}</label>
              <div className="mt-1 flex items-center gap-1">
                {nudge("out", -1, tx("Out: {{step}} earlier", { step: stepLabel }))}
                <Input id={`${idBase}-out`} value={outText} disabled={locked || saving} onChange={(e) => setOutText(e.target.value)}
                  onBlur={() => commitTime("out")} onKeyDown={keys(() => commitTime("out"))} className="h-8 w-32 font-mono text-sm" />
                {nudge("out", 1, tx("Out: {{step}} later", { step: stepLabel }))}
                {atPlayhead("out")}
              </div>
            </div>
            <div>
              <label htmlFor={`${idBase}-dur`} className="block text-xs font-medium text-gray-700 dark:text-gray-300">{tx("Duration (seconds)")}</label>
              <Input id={`${idBase}-dur`} value={durText} disabled={locked || saving} inputMode="decimal" onChange={(e) => setDurText(e.target.value)}
                onBlur={commitDuration} onKeyDown={keys(commitDuration)} className="mt-1 h-8 w-24 font-mono text-sm" />
            </div>
          </div>
          {/* Moments near the line (cuts and sound hits): start the line there. */}
          <div className="mt-3" data-testid="line-moments">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-gray-700 dark:text-gray-300">{tx("Start at a moment")}</div>
              {moments ? (
                <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400">
                  <input type="checkbox" className="h-3.5 w-3.5" checked={underDialogue} onChange={(e) => toggleUnderDialogue(e.target.checked)}
                    data-testid="moments-under-dialogue" />
                  {tx("Also sounds under dialogue")}
                </label>
              ) : null}
            </div>
            {moments === null ? (
              <p className="mt-1 text-xs text-gray-500">{tx("Looking for cuts and sounds in the film…")}</p>
            ) : moments === undefined ? null : near.length === 0 ? (
              <p className="mt-1 text-xs text-gray-500">{tx("No cuts or loud sounds near this line.")}</p>
            ) : (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {near.map((m) => {
                  const here = Math.abs(m.startMs - row.startMs) < step;
                  return (
                    <Button key={`${m.kind}-${m.atMs}`} type="button" size="sm" variant={here ? "secondary" : "outline"}
                      className={`h-7 px-2 text-xs${m.underDialogue ? " border-dashed" : ""}`}
                      disabled={locked || saving || here} onClick={() => snap(m.startMs)} data-testid={`moment-${m.kind}`}
                      title={m.kind === "cut"
                        ? tx("Start the line at this cut ({{t}})", { t: show(m.startMs) })
                        : m.underDialogue
                          ? tx("A sound under dialogue. Start the line just after it ({{t}})", { t: show(m.startMs) })
                          : tx("Start the line just after this sound ({{t}})", { t: show(m.startMs) })}>
                      {m.kind === "cut" ? <Clapperboard className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> : <AudioLines className="mr-1 h-3.5 w-3.5" aria-hidden="true" />}
                      {m.kind === "cut" ? tx("Cut {{t}}", { t: show(m.atMs) })
                        : m.underDialogue ? tx("Sound under dialogue {{t}}", { t: show(m.atMs) }) : tx("Sound {{t}}", { t: show(m.atMs) })}
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
          <SceneCheck currentMs={currentMs} revision={revision} fileId={fileId}
            row={row} seek={seek} useTimecode={useTc} show={show} />
          {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
          <p className="mt-2 text-xs text-gray-500" aria-live="polite">
            {locked
              ? tx("Locked lines can't move. Unlock to edit first.")
              : row.reviewStatus === "approved"
                ? tx("Moving an approved line sends it back to Needs review.")
                : clock.frameRate ? tx("Times land on whole frames.") : tx("Set the frame rate to move by whole frames.")}
          </p>
        </div>
      )}
    </>
  );
}
