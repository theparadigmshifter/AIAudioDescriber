/** Small helpers for the editor's video: skip steps and the on-video subtitles. */
import { captionCues, cueAt, type CaptionMode } from "@shared/captions";

export type SubtitleMode = CaptionMode;
export const SKIP_STEPS = [3, 5, 10] as const;

interface Line { id: number | string; startTime: number; endTime: number; text: string; description: string; type?: string; speaker?: string; voiceMs?: number | null }

/**
 * The subtitle to show at a time (seconds), by the same rules as the Library's
 * captions (shared/captions.ts): dialogue shows its words; with "all", a
 * description shows in brackets while its voice-over plays, using the text
 * being edited if any; "ad" shows the descriptions alone (owner, Dec 6, 2026).
 */
export function captionAt(lines: Line[], time: number, mode: SubtitleMode, edited: Record<string, string | undefined> = {}): { kind: "dialogue" | "ad"; text: string } | null {
  if (mode === "off") return null;
  const cues = captionCues(lines.map((l) => ({
    startMs: Math.round(l.startTime * 1000), endMs: Math.round(l.endTime * 1000), type: l.type,
    text: l.text, description: edited[String(l.id)] ?? l.description, voiceMs: l.voiceMs,
  })), mode);
  const c = cueAt(cues, Math.round(time * 1000));
  return c ? { kind: c.kind, text: c.text } : null;
}
