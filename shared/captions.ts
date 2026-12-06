/**
 * Captions on the players (owner, Dec 6, 2026): Off, Dialogue, Dialogue + AD,
 * AD only. A description's caption lasts as long as its voice-over (the take
 * the AD track plays, placed at the line's In), not the whole slot, so the
 * words on screen match what is heard. A line with no voice yet keeps its slot.
 * With Dialogue + AD, a description shows alone while it plays; dialogue
 * around it is trimmed, as on the editor's video.
 */
import { formatSrtTime } from "./script";

export type CaptionMode = "off" | "dialogue" | "all" | "ad";
export const CAPTION_MODES: CaptionMode[] = ["dialogue", "all", "ad"];

export interface CaptionLine {
  startMs: number; endMs: number; type?: string | null;
  text?: string | null; description?: string | null;
  /** Length of the voice-over the AD track plays for this line, if voiced. */
  voiceMs?: number | null;
}
export interface Cue { startMs: number; endMs: number; kind: "dialogue" | "ad"; text: string }

/** Dialogue pieces shorter than this (after trimming around a description) are dropped. */
const MIN_PIECE_MS = 300;

/** When a description's caption ends: with its voice-over, else at the slot's end. */
export function adCaptionEndMs(l: Pick<CaptionLine, "startMs" | "endMs" | "voiceMs">): number {
  return l.voiceMs && l.voiceMs > 0 ? l.startMs + l.voiceMs : l.endMs;
}

export function captionCues(lines: CaptionLine[], mode: CaptionMode): Cue[] {
  if (mode === "off") return [];
  const sorted = [...lines].sort((a, b) => a.startMs - b.startMs);
  const ad: Cue[] = mode === "dialogue" ? [] : sorted
    .filter((l) => l.type === "ad" && l.description?.trim())
    .map((l) => ({ startMs: l.startMs, endMs: adCaptionEndMs(l), kind: "ad" as const, text: `[${l.description!.trim()}]` }));
  if (mode === "ad") return ad;
  const out: Cue[] = [...ad];
  for (const l of sorted) {
    if (l.type === "ad" || !l.text?.trim()) continue;
    // Cut the dialogue cue around descriptions that are playing.
    let pieces: [number, number][] = [[l.startMs, l.endMs]];
    for (const a of ad) {
      pieces = pieces.flatMap(([s, e]): [number, number][] =>
        a.endMs <= s || a.startMs >= e ? [[s, e]] : [[s, Math.min(e, a.startMs)], [Math.max(s, a.endMs), e]]);
    }
    for (const [s, e] of pieces) if (e - s >= MIN_PIECE_MS) out.push({ startMs: s, endMs: e, kind: "dialogue", text: l.text.trim() });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

/** The caption to show at a time (ms): a description first, else dialogue. */
export function cueAt(cues: Cue[], ms: number): Cue | null {
  let found: Cue | null = null;
  for (const c of cues) {
    if (ms < c.startMs || ms >= c.endMs) continue;
    if (c.kind === "ad") return c;
    found ??= c;
  }
  return found;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buildCaptionsVtt(cues: Cue[]): string {
  const clock = (ms: number) => formatSrtTime(Math.max(0, Math.round(ms))).replace(",", ".");
  return ["WEBVTT", "", ...cues.map((c, i) => `${i + 1}\n${clock(c.startMs)} --> ${clock(c.endMs)}\n${esc(c.text)}\n`)].join("\n");
}
