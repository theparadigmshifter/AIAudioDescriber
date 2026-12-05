/**
 * Read WebVTT or SRT subtitle files into timed cues (milliseconds).
 * Used for golden-set reference descriptions, which may arrive in either
 * format. Cue text is kept exactly as written (lines joined with a space).
 */

export interface Cue {
  /** 1-based position in the file. */
  index: number;
  startMs: number;
  endMs: number;
  text: string;
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

function toMs(stamp: string): number {
  const m = TIME.exec(stamp.trim());
  if (!m) throw new Error(`Not a timestamp: "${stamp}"`);
  const [, h = "0", min, s, frac] = m;
  return Number(h) * 3_600_000 + Number(min) * 60_000 + Number(s) * 1000 + Number(frac.padEnd(3, "0"));
}

export function parseCues(source: string): Cue[] {
  const blocks = source.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue; // header, NOTE, STYLE, etc.
    const [from, rest] = lines[at].split("-->");
    const to = rest.trim().split(/\s+/)[0]; // drop WebVTT cue settings
    const text = lines.slice(at + 1).join(" ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    cues.push({ index: cues.length + 1, startMs: toMs(from), endMs: toMs(to), text });
  }
  return cues;
}
