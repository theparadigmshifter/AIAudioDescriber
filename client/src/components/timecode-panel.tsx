/**
 * Under the video: the time now, large (project timecode or elapsed), with
 * Copy, Go to a typed time, and one-frame steps.
 */
import { useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { showTime, type ClockView } from "@/lib/clock";
import { frameFloorMs, frameMs, msFromProjectTimecode, parseTimecodeEntry, type ProjectClock } from "@shared/timecode";
import { t as tx } from "@/i18n";

/** "4:05", "1:02:03" or "245" (seconds) typed as elapsed time; null when not a time. */
function parseElapsed(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  const secs = whole.split(":").map(Number).reduce((a, p) => a * 60 + p, 0);
  return Math.round((secs + (frac ? Number(`0.${frac}`) : 0)) * 1000);
}

export function TimecodePanel({ videoRef, currentMs, durationMs, clock, view, onSetClock }: {
  videoRef: RefObject<HTMLVideoElement>;
  currentMs: number;
  durationMs: number;
  clock: ProjectClock;
  view: ClockView;
  /** Opens "Timecode and frame rate". */
  onSetClock: () => void;
}) {
  const { toast } = useToast();
  const [goTo, setGoTo] = useState("");
  const [goError, setGoError] = useState<string | null>(null);
  const hasRate = !!clock.frameRate;
  const timecode = view === "timecode" && hasRate;
  const now = showTime(currentMs, clock, timecode ? "timecode" : "elapsed");

  const seek = (ms: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    // Half a frame in, so the browser shows the frame that starts there.
    v.currentTime = Math.max(0, Math.min(durationMs || Infinity, ms + frameMs(clock) / 2)) / 1000;
  };
  const step = (frames: number) => seek(frameFloorMs(currentMs, clock) + frames * frameMs(clock));

  const go = () => {
    let ms: number | null = null;
    if (timecode && /[:;.]\d{1,2}[:;.]\d{1,2}[:;.]\d{1,2}$|^\d{5,8}$/.test(goTo.trim())) {
      const entry = parseTimecodeEntry(goTo, clock.frameRate);
      if (!entry.ok) { setGoError(entry.error); return; }
      ms = msFromProjectTimecode(entry.tc, clock);
    } else {
      ms = parseElapsed(goTo);
    }
    if (ms === null) { setGoError(tx("Type a time such as 4:05, or a timecode such as 10:35:53:04.")); return; }
    if (ms < 0 || (durationMs && ms > durationMs)) { setGoError(tx("That time is outside the video.")); return; }
    setGoError(null);
    seek(ms);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(now);
      toast({ title: tx("Copied {{time}}", { time: now }) });
    } catch {
      toast({ title: tx("Could not copy"), variant: "destructive" });
    }
  };

  return (
    <div className="mt-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => step(-1)} aria-label={tx("Previous frame")} title={tx("Previous frame")}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <output className="min-w-[9.5rem] text-center font-mono text-2xl tabular-nums" aria-label={tx("Time now")}>{now}</output>
        <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => step(1)} aria-label={tx("Next frame")} title={tx("Next frame")}>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="sm" className="h-8" onClick={copy} title={tx("Copy this time")}>
          <Copy className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Copy")}
        </Button>
      </div>
      <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <label htmlFor="tc-goto" className="text-xs text-gray-600 dark:text-gray-400">{tx("Go to")}</label>
        <Input
          id="tc-goto"
          value={goTo}
          onChange={(e) => { setGoTo(e.target.value); setGoError(null); }}
          placeholder={timecode ? "00:00:00:00" : "0:00"}
          className="h-8 w-36 font-mono text-sm"
          aria-invalid={!!goError}
          aria-describedby={goError ? "tc-goto-error" : undefined}
        />
        <Button type="submit" size="sm" variant="outline" className="h-8">{tx("Go")}</Button>
      </form>
      {goError && <p id="tc-goto-error" role="alert" className="mt-1 text-xs text-red-700">{goError}</p>}
      <p className="mt-2 text-xs text-gray-500">
        {hasRate
          ? tx("{{rate}} fps · starts at {{tc}}", { rate: clock.frameRate!.replace("df", " DF"), tc: clock.startTimecode ?? "00:00:00:00" })
          : tx("Frame rate not known yet, so times show as minutes and seconds.")}{" "}
        <button type="button" className="underline" onClick={onSetClock}>{hasRate ? tx("Change") : tx("Set timecode")}</button>
      </p>
    </div>
  );
}
