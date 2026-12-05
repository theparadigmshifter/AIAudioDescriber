/**
 * Turning a transcript into a saved script, and saved rows back into what the
 * editor receives. Pure functions: no storage, no I/O.
 *
 * Storage keeps whole milliseconds; the editor API speaks seconds. Convert
 * only here.
 */
import type { InsertScriptSegment, ScriptSegment } from "./schema";
import { isUsableGap, maxCharsForGap } from "./timing";

export interface TranscriptLine {
  start: number; // seconds
  end?: number; // seconds
  text?: string;
  speaker?: string;
}

/** Fallback length for a transcript line with no end time. */
const MISSING_END_FALLBACK_MS = 2000;

export function secondsToMs(seconds: number): number {
  return Math.round(seconds * 1000);
}

export function msToSeconds(ms: number): number {
  return ms / 1000;
}

/**
 * Build the script for a file: every dialogue line, plus an audio-description
 * slot for every usable gap (before the first line, between lines, and after
 * the last line when the programme length is known).
 */
export function buildScriptFromTranscript(
  fileId: number,
  transcript: TranscriptLine[],
  options: { totalSeconds?: number; thumbnailFor?: (speaker: string) => string | null } = {},
): InsertScriptSegment[] {
  const lines = transcript
    .filter((l) => typeof l.start === "number" && Number.isFinite(l.start))
    .sort((a, b) => a.start - b.start);

  const dialog = lines.map((line, idx) => {
    const startMs = secondsToMs(line.start);
    let endMs = typeof line.end === "number" && Number.isFinite(line.end) ? secondsToMs(line.end) : NaN;
    if (!(endMs > startMs)) {
      const next = lines[idx + 1];
      const nextStartMs = next ? secondsToMs(next.start) : NaN;
      endMs = nextStartMs > startMs ? Math.min(nextStartMs, startMs + MISSING_END_FALLBACK_MS) : startMs + MISSING_END_FALLBACK_MS;
    }
    const speaker = line.speaker?.trim() || null;
    return {
      type: "dialog" as const,
      startMs,
      endMs,
      originalText: (line.text ?? "").trim(),
      speaker,
      thumbnail: speaker && options.thumbnailFor ? options.thumbnailFor(speaker) : null,
    };
  });

  const slot = (startMs: number, endMs: number) =>
    isUsableGap(msToSeconds(endMs - startMs))
      ? [{ type: "ad" as const, startMs, endMs, originalText: "", speaker: null, thumbnail: null }]
      : [];

  const rows: Array<Omit<InsertScriptSegment, "fileId" | "order">> = [];
  let cursorMs = 0;
  for (const line of dialog) {
    rows.push(...slot(cursorMs, line.startMs));
    rows.push(line);
    cursorMs = Math.max(cursorMs, line.endMs);
  }
  if (typeof options.totalSeconds === "number" && Number.isFinite(options.totalSeconds)) {
    rows.push(...slot(cursorMs, secondsToMs(options.totalSeconds)));
  }

  return rows.map((row, order) => ({
    ...row,
    fileId,
    order,
    emotion: "neutral",
    description: "",
  }));
}

/** What the editor receives for one saved row. Times in seconds. */
export function toEditorSegment(row: ScriptSegment) {
  const startTime = msToSeconds(row.startMs);
  const endTime = msToSeconds(row.endMs);
  const duration = msToSeconds(row.endMs - row.startMs);
  return {
    id: row.id,
    type: row.type as "dialog" | "ad",
    startTime,
    endTime,
    duration,
    text: row.originalText,
    description: row.description,
    emotion: row.emotion,
    speaker: row.speaker ?? "",
    thumbnail: row.thumbnail,
    voice: row.voice,
    order: row.order,
    isEditing: false,
    canAddAI: row.type === "ad",
    maxChars: row.type === "ad" ? maxCharsForGap(duration) : undefined,
  };
}
