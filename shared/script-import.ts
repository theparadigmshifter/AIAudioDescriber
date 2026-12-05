/**
 * Reading a timed script exported by an editing tool, e.g. Premiere Pro's
 * transcript "Export to text file":
 *
 *   00;28;12;06 - 00;28;16;03
 *   Pastor
 *   Let's pray.
 *
 * and SRT captions ("00:00:01,000 --> 00:00:03,500"). Words and speaker
 * names are kept exactly as written. Times are converted to milliseconds
 * relative to the start of the video (the export uses the sequence's
 * timecode, which usually doesn't start at 0).
 */

/** A timecode as written: hours, minutes, seconds, then frames (or milliseconds for SRT). */
export interface Timecode {
  h: number;
  m: number;
  s: number;
  /** Frames, or milliseconds when `ms` is true. */
  f: number;
  ms: boolean;
  /** Written with ";" (drop-frame, 29.97 fps). */
  dropFrame: boolean;
}

export interface ScriptCue {
  start: Timecode;
  end: Timecode;
  speaker: string | null;
  text: string;
}

const TC = String.raw`(\d{1,2})[:;](\d{2})[:;](\d{2})([:;.,])(\d{2,3})`;
const TC_LINE = new RegExp(String.raw`^\s*${TC}\s*(?:-->|–|—|-|to)\s*${TC}\s*$`);
const ONE_TC = new RegExp(String.raw`^\s*${TC}\s*$`);

function tcFrom(m: RegExpMatchArray, i: number, raw: string): Timecode {
  const sep = m[i + 3];
  const last = m[i + 4];
  const ms = (sep === "," || sep === ".") && last.length === 3;
  return { h: +m[i], m: +m[i + 1], s: +m[i + 2], f: +last, ms, dropFrame: raw.includes(";") };
}

/** "00;28;09;00" or "00:28:09:00" on its own, e.g. a start timecode the writer types. */
export function parseTimecode(text: string): Timecode | null {
  const m = text.match(ONE_TC);
  return m ? tcFrom(m, 1, text) : null;
}

/** A line that looks like a speaker name rather than a spoken sentence. */
function looksLikeSpeaker(line: string): boolean {
  const t = line.trim();
  return t.length > 0 && t.length <= 40 && !/[.?!,"…]$/.test(t) && t.split(/\s+/).length <= 5;
}

/** Every timed cue in the file. An empty list means the file has no timecodes. */
export function parseTimedScript(content: string): ScriptCue[] {
  const lines = content.replace(/^﻿/, "").split(/\r?\n/);
  const cues: ScriptCue[] = [];
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(TC_LINE);
    if (!m) { i++; continue; }
    const start = tcFrom(m, 1, lines[i]);
    const end = tcFrom(m, 6, lines[i]);
    i++;
    const block: string[] = [];
    while (i < lines.length && !TC_LINE.test(lines[i])) {
      // An SRT cue number sits just before the next timecode line.
      if (/^\s*\d+\s*$/.test(lines[i]) && i + 1 < lines.length && TC_LINE.test(lines[i + 1])) { i++; break; }
      if (lines[i].trim()) block.push(lines[i].trim());
      i++;
    }
    let speaker: string | null = null;
    if (block.length >= 2 && looksLikeSpeaker(block[0])) speaker = block.shift()!;
    else if (block.length === 1) {
      // "Name: words" on one line.
      const named = block[0].match(/^([^:]{1,40}):\s+(.+)$/);
      if (named && looksLikeSpeaker(named[1])) { speaker = named[1].trim(); block[0] = named[2]; }
    }
    const text = block.join(" ");
    if (text) cues.push({ start, end, speaker, text });
  }
  return cues;
}

/** How fast the video's frames really run (for turning frame counts into time). */
export interface FrameRate {
  /** Frames per second, e.g. 29.97 (30000/1001), 25, 23.976. */
  fps: number;
}

/**
 * A timecode as milliseconds since 00:00:00:00, counting frames the way
 * the editing tool does (drop-frame skips frame numbers 0 and 1 each minute,
 * except every tenth minute).
 */
export function timecodeToMs(tc: Timecode, rate: FrameRate): number {
  if (tc.ms) return ((tc.h * 60 + tc.m) * 60 + tc.s) * 1000 + tc.f;
  const nominal = tc.dropFrame ? 30 : Math.round(rate.fps) || 30;
  const real = tc.dropFrame ? 30000 / 1001 : rate.fps || nominal;
  let frames = ((tc.h * 60 + tc.m) * 60 + tc.s) * nominal + tc.f;
  if (tc.dropFrame) {
    const minutes = tc.h * 60 + tc.m;
    frames -= 2 * (minutes - Math.floor(minutes / 10));
  }
  return Math.round((frames * 1000) / real);
}

export function formatTimecode(tc: Timecode): string {
  const two = (n: number) => String(n).padStart(2, "0");
  if (tc.ms) return `${two(tc.h)}:${two(tc.m)}:${two(tc.s)},${String(tc.f).padStart(3, "0")}`;
  const sep = tc.dropFrame ? ";" : ":";
  return [two(tc.h), two(tc.m), two(tc.s), two(tc.f)].join(sep);
}

export interface PlacedLine {
  startMs: number;
  endMs: number;
  speaker: string | null;
  text: string;
}

/**
 * Cues placed on the video's own clock: `videoStartMs` (the timecode of the
 * video's first frame, in ms) is taken off every time.
 */
export function placeCues(cues: ScriptCue[], rate: FrameRate, videoStartMs: number): PlacedLine[] {
  return cues
    .map((c) => ({
      startMs: timecodeToMs(c.start, rate) - videoStartMs,
      endMs: timecodeToMs(c.end, rate) - videoStartMs,
      speaker: c.speaker,
      text: c.text,
    }))
    .sort((a, b) => a.startMs - b.startMs);
}
