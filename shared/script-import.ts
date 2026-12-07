/**
 * Reading a timed script exported by an editing tool, e.g. Premiere Pro's
 * transcript "Export to text file":
 *
 *   00;28;12;06 - 00;28;16;03
 *   Pastor
 *   Let's pray.
 *
 * SRT captions ("00:00:01,000 --> 00:00:03,500"), WebVTT, and SCC
 * broadcast captions (read by shared/scc.ts). Words and speaker
 * names are kept exactly as written. Times are converted to milliseconds
 * relative to the start of the video (the export uses the sequence's
 * timecode, which usually doesn't start at 0).
 */

import { isScc, sccToTimedText } from "./scc";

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
/**
 * WebVTT read as SRT: the header, NOTE/STYLE/REGION blocks and cue settings
 * ("align:start") are dropped, short times (01:02.500) get their hours, and
 * a voice tag (<v Maya>Hi.) becomes "Maya: Hi.". Other tags are removed.
 */
export function vttToSrtText(content: string): string {
  const out: string[] = [];
  const blocks = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  const time = (t: string) => (/^\d{1,2}:\d{2}\.\d{3}$/.test(t) ? `00:${t}` : t);
  for (const block of blocks) {
    const lines = block.split("\n");
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0].trim())) continue;
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue;
    const m = lines[at].trim().match(/^(\S+)\s+-->\s+(\S+)/);
    if (!m) continue;
    out.push(`${time(m[1])} --> ${time(m[2])}`);
    for (const l of lines.slice(at + 1)) {
      const voiced = l.replace(/^<v(?:\.[^\s>]*)?\s+([^>]+)>/, "$1: ");
      out.push(voiced.replace(/<[^>]+>/g, "").trim());
    }
    out.push("");
  }
  return out.join("\n");
}

export function parseTimedScript(content: string): ScriptCue[] {
  if (/^\uFEFF?WEBVTT/.test(content)) content = vttToSrtText(content);
  else if (isScc(content)) content = sccToTimedText(content).text;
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
    // A name on its own line is Premiere's text export (frame timecodes). In an
    // SRT (millisecond times) a cue's first line is often just the start of a
    // two-line caption, so names there only come as "NAME: words".
    if (!start.ms && block.length >= 2 && looksLikeSpeaker(block[0])) speaker = block.shift()!;
    else if (block.length >= 1) {
      // "Name: words" at the start of the cue.
      const named = block[0].match(/^([^:]{1,40}):\s+(.+)$/);
      if (named && looksLikeSpeaker(named[1])) { speaker = named[1].trim(); block[0] = named[2]; }
    }
    const text = block.join(" ");
    if (text) cues.push({ start, end, speaker, text });
  }
  return carrySpeakers(cues);
}

/**
 * A caption with no name is said by the last person named (owner decision,
 * Dec 6 2026), except a caption with dialogue dashes ("- Yes. - No."), which
 * holds two people and keeps no name. Only names the file itself gives.
 */
export function carrySpeakers(cues: ScriptCue[]): ScriptCue[] {
  let last: string | null = null;
  return cues.map((c) => {
    if (c.speaker) { last = c.speaker; return c; }
    if (/^\s*-/.test(c.text)) { last = null; return c; }
    return last ? { ...c, speaker: last } : c;
  });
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
  const { nominal, real, drop } = clockOf(rate, tc.dropFrame);
  let frames = ((tc.h * 60 + tc.m) * 60 + tc.s) * nominal + tc.f;
  if (tc.dropFrame) {
    const minutes = tc.h * 60 + tc.m;
    frames -= drop * (minutes - Math.floor(minutes / 10));
  }
  return Math.round((frames * 1000) / real);
}

/**
 * How a rate counts: frame numbers per second (nominal), real frames per
 * second, and how many frame numbers drop-frame skips each minute (2 at
 * 29.97, 4 at 59.94; except every tenth minute).
 */
function clockOf(rate: FrameRate, dropFrame: boolean): { nominal: number; real: number; drop: number } {
  if (dropFrame) {
    const nominal = rate.fps > 40 ? 60 : 30;
    return { nominal, real: (nominal * 1000) / 1001, drop: nominal / 15 };
  }
  const nominal = Math.round(rate.fps) || 30;
  return { nominal, real: rate.fps || nominal, drop: 0 };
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

/** The timecode for a point in time (the inverse of timecodeToMs), in the same style. */
export function msToTimecode(ms: number, rate: FrameRate, dropFrame: boolean): Timecode {
  const { nominal, real, drop } = clockOf(rate, dropFrame);
  let frames = Math.max(0, Math.round((ms * real) / 1000));
  if (dropFrame) {
    // Frame numbers ;00 and ;01 (and ;02 ;03 at 59.94) are skipped each minute, except every tenth minute.
    const perMin = nominal * 60 - drop, per10 = nominal * 600 - 9 * drop;
    const tens = Math.floor(frames / per10), rest = frames % per10;
    frames += 9 * drop * tens + (rest > drop - 1 ? drop * Math.floor((rest - drop) / perMin) : 0);
  }
  const f = frames % nominal;
  const totalS = Math.floor(frames / nominal);
  return { h: Math.floor(totalS / 3600), m: Math.floor(totalS / 60) % 60, s: totalS % 60, f, ms: false, dropFrame };
}

const words = (t: string) =>
  t.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['\u2019]/g, "").replace(/[^a-z0-9\u00c0-\u024f\s']/g, " ").split(/\s+/).filter((w) => w.length > 1);

/**
 * How alike two lines are (0..1): shared words over the shorter line's words,
 * so a short script line inside a long transcript line still matches. Lines
 * under 3 words only match exactly, to avoid "yes"/"amen" coincidences.
 */
export function lineSimilarity(a: string, b: string): number {
  const A = new Set(words(a)), B = new Set(words(b));
  const small = Math.min(A.size, B.size);
  if (!small) return 0;
  let both = 0;
  A.forEach((w) => { if (B.has(w)) both++; });
  if (small < 3) return A.size === B.size && both === A.size ? 1 : 0;
  return both / small;
}

/** Roughly when, inside a heard line, the script line's first words are spoken. */
function startWithin(scriptText: string, heard: { startMs: number; endMs: number; text: string }): number {
  const hw = words(heard.text), sw = words(scriptText).slice(0, 3);
  if (!hw.length || !sw.length) return heard.startMs;
  let at = 0;
  for (let i = 0; i < hw.length; i++) {
    if (sw.every((w, k) => hw[i + k] === w)) { at = i; break; }
  }
  return heard.startMs + ((heard.endMs - heard.startMs) * at) / hw.length;
}

/**
 * Where the video's first frame sits on the script's clock, found by matching
 * the script's lines to a transcript of the video (e.g. the automatic one).
 * Each pair of alike lines votes for an offset; the biggest group of votes
 * that agree (within 1.5 s) wins. Returns null when the match is unclear.
 */
export function matchScriptOffset(
  script: Array<{ startMs: number; text: string }>,
  heard: Array<{ startMs: number; endMs: number; text: string }>,
): { offsetMs: number; matches: number } | null {
  const votes: Array<{ offset: number; weight: number }> = [];
  for (const s of script) {
    for (const h of heard) {
      const sim = lineSimilarity(s.text, h.text);
      if (sim >= 0.6) votes.push({ offset: s.startMs - startWithin(s.text, h), weight: sim });
    }
  }
  if (!votes.length) return null;
  let best: { offsets: number[]; weight: number } | null = null;
  for (const v of votes) {
    const group = votes.filter((o) => Math.abs(o.offset - v.offset) <= 1500);
    const weight = group.reduce((n, o) => n + o.weight, 0);
    if (!best || weight > best.weight) best = { offsets: group.map((o) => o.offset), weight };
  }
  const offsets = best!.offsets.sort((a, b) => a - b);
  // Most of the matching lines must agree, and more than one unless the script is tiny.
  const agree = offsets.length / votes.length >= 0.5;
  const enough = offsets.length >= 2 || (script.length <= 2 && best!.weight >= 0.9);
  if (!agree || !enough) return null;
  return { offsetMs: Math.round(offsets[Math.floor(offsets.length / 2)]), matches: offsets.length };
}
