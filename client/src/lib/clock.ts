/**
 * One way to show a time in the video everywhere in the app: the project
 * timecode (e.g. 10:35:53:04) when the frame rate is known and the person
 * wants it, else elapsed time (4:05). Times are ms from the first frame.
 */
import { useEffect, useState } from "react";
import { elapsedClock, projectTimecode, type ProjectClock } from "@shared/timecode";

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
