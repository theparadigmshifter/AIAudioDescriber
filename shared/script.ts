/**
 * Turning a transcript into a saved script, and saved rows back into what the
 * editor receives. Pure functions: no storage, no I/O.
 *
 * Storage keeps whole milliseconds; the editor API speaks seconds. Convert
 * only here.
 */
import type { InsertScriptSegment, ScriptSegment } from "./schema";
import { isUsableGap, maxCharsForGap } from "./timing";
import { LEAD_IN_MS } from "./constants";
import { asLineStatus } from "./line-review";

export interface TranscriptLine {
  start: number; // seconds
  end?: number; // seconds
  text?: string;
  speaker?: string;
  /** Transcription confidence 0–1 (see shared/review.ts); absent if unknown. */
  confidence?: number | null;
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
      confidence: typeof line.confidence === "number" && Number.isFinite(line.confidence) ? Math.round(line.confidence * 100) : null,
      thumbnail: speaker && options.thumbnailFor ? options.thumbnailFor(speaker) : null,
    };
  });

  const slot = (startMs: number, endMs: number) =>
    isUsableGap(msToSeconds(endMs - startMs))
      ? [{ type: "ad" as const, startMs, endMs, originalText: "", speaker: null, confidence: null, thumbnail: null }]
      : [];

  const rows: Array<Omit<InsertScriptSegment, "fileId" | "order">> = [];
  // The first slot starts after the lead-in, so its voice isn't clipped on play.
  let cursorMs = LEAD_IN_MS;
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
    /** Exact times in ms (startTime/endTime are the same in seconds). */
    startMs: row.startMs,
    endMs: row.endMs,
    text: row.originalText,
    description: row.description,
    emotion: row.emotion,
    speaker: row.speaker ?? "",
    confidence: row.confidence ?? null,
    thumbnail: row.thumbnail,
    voice: row.voice,
    order: row.order,
    isEditing: false,
    canAddAI: row.type === "ad",
    reviewStatus: asLineStatus(row.reviewStatus),
    lockedTakeId: row.lockedTakeId ?? null,
    maxChars: row.type === "ad" ? maxCharsForGap(duration) : undefined,
    ...currentAiReview(row),
  };
}

/**
 * The optional AI review score, only while it is about the line's current
 * words: an edit after the review makes it stale, and then it isn't shown.
 */
export function currentAiReview(row: Pick<ScriptSegment, "description" | "aiScore" | "aiReasons" | "aiReviewedText">): { aiScore: number | null; aiReasons: string[] } {
  const current = row.aiScore !== null && row.aiScore !== undefined && row.aiReviewedText === row.description;
  return { aiScore: current ? row.aiScore! : null, aiReasons: current ? row.aiReasons ?? [] : [] };
}

/** SRT timestamp from whole milliseconds (no floating-point drift). */
export function formatSrtTime(totalMs: number): string {
  const ms = Math.max(0, Math.round(totalMs));
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor((ms % 3_600_000) / 60_000))}:${pad(Math.floor((ms % 60_000) / 1000))},${pad(ms % 1000, 3)}`;
}

/**
 * Build an SRT file from the saved script. `at` turns a time in the video
 * into the time written (see exportClock in shared/timecode.ts).
 * - "ad": only the written audio descriptions (the description track).
 * - "full": dialogue and descriptions together, in time order. Description
 *   cues start with "[AD] "; dialogue cues start with the speaker's name
 *   when it is known.
 * Empty description slots are always left out.
 */
export function buildSrt(rows: ScriptSegment[], mode: "ad" | "full", at: (ms: number) => number = (ms) => ms): string {
  const cues = [...rows]
    .sort((a, b) => a.startMs - b.startMs || a.order - b.order)
    .flatMap((r) => {
      if (r.type === "ad") {
        const text = r.description.trim();
        return text ? [{ r, text: mode === "full" ? `[AD] ${text}` : text }] : [];
      }
      if (mode !== "full") return [];
      const text = r.originalText.trim();
      if (!text) return [];
      return [{ r, text: r.speaker ? `${r.speaker}: ${text}` : text }];
    });
  return cues
    .map(({ r, text }, i) => `${i + 1}\n${formatSrtTime(at(r.startMs))} --> ${formatSrtTime(at(r.endMs))}\n${text}\n`)
    .join("\n");
}

/**
 * The descriptions as a WebVTT "descriptions" track (WCAG technique H96):
 * a web player loads it with <track kind="descriptions"> and a screen reader
 * or the browser's voice reads each cue. Text is copied exactly as written.
 */
export function buildWebVttDescriptions(rows: ScriptSegment[]): string {
  const cues = [...rows]
    .sort((a, b) => a.startMs - b.startMs || a.order - b.order)
    .filter((r) => r.type === "ad" && r.description.trim())
    .map((r, i) => {
      const text = r.description.trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `${i + 1}\n${clock(r.startMs)} --> ${clock(r.endMs)}\n${text}\n`;
    });
  return ["WEBVTT", "", ...cues].join("\n");
}

/** Readable clock time, e.g. 01:02:03.450 (hours always shown). */
function clock(ms: number): string {
  return formatSrtTime(ms).replace(",", ".");
}

/**
 * A plain-text descriptive transcript: dialogue and descriptions in time
 * order, for reviewers and clients who don't use subtitle tools. Description
 * text is copied exactly as written; empty slots are left out.
 */
export function buildDescriptiveTranscript(rows: ScriptSegment[], title: string, at: (ms: number) => number = (ms) => ms): string {
  const lines = [...rows]
    .sort((a, b) => a.startMs - b.startMs || a.order - b.order)
    .flatMap((r) => {
      const when = `[${clock(at(r.startMs))} - ${clock(at(r.endMs))}]`;
      if (r.type === "ad") {
        const text = r.description.trim();
        return text ? [`${when}  AUDIO DESCRIPTION: ${text}`] : [];
      }
      const text = r.originalText.trim();
      if (!text) return [];
      return [`${when}  ${r.speaker ? r.speaker.toUpperCase() : "DIALOGUE"}: ${text}`];
    });
  return [`Descriptive transcript: ${title}`, "", ...lines, ""].join("\n");
}
