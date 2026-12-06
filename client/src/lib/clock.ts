/**
 * One way to show a time in the video everywhere in the app: the project
 * timecode (e.g. 10:35:53:04) when the frame rate is known and the person
 * wants it, else elapsed time (4:05). Times are ms from the first frame.
 */
import { useEffect, useState } from "react";
import { elapsedClock, msFromProjectTimecode, parseTimecodeEntry, projectTimecode, type ProjectClock } from "@shared/timecode";

export type ClockView = "timecode" | "elapsed";

export function showTime(ms: number, clock: Partial<ProjectClock> | null | undefined, view: ClockView = "timecode"): string {
  if (view === "timecode" && clock?.frameRate) {
    const tc = projectTimecode(ms, { startTimecode: clock.startTimecode ?? null, frameRate: clock.frameRate });
    if (tc) return tc;
  }
  return elapsedClock(ms);
}

/** The person's choice of timecode or elapsed time, kept between visits. */
export function useClockView(): [ClockView, (v: ClockView) => void] {
  const [view, setView] = useState<ClockView>(() => (localStorage.getItem("narratecue-clock") === "elapsed" ? "elapsed" : "timecode"));
  useEffect(() => { localStorage.setItem("narratecue-clock", view); }, [view]);
  return [view, setView];
}

/** "4:05", "1:02:03" or "245" (seconds) typed as elapsed time; null when not a time. */
export function parseElapsed(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  const secs = whole.split(":").map(Number).reduce((a, p) => a * 60 + p, 0);
  return Math.round((secs + (frac ? Number(`0.${frac}`) : 0)) * 1000);
}

/**
 * A time typed by a person, read the way the screen shows times: a timecode
 * (or its digits, 1000 = 00:00:10:00) in timecode view, else minutes:seconds.
 * Answers ms from the first frame, or null with `error` set.
 */
export function readTime(text: string, clock: ProjectClock, view: ClockView): { ms: number | null; error: string | null } {
  if (view === "timecode" && clock.frameRate && /[:;.]\d{1,2}[:;.]\d{1,2}[:;.]\d{1,2}$|^\d{5,8}$/.test(text.trim())) {
    const entry = parseTimecodeEntry(text, clock.frameRate);
    if (!entry.ok) return { ms: null, error: entry.error };
    return { ms: msFromProjectTimecode(entry.tc, clock), error: null };
  }
  return { ms: parseElapsed(text), error: null };
}
