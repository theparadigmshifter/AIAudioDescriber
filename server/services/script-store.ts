/**
 * The saved script for a file. Built from the transcript the first time it is
 * needed, then read and edited in place, so descriptions survive reloads.
 */
import type { ScriptSegment } from "@shared/schema";
import { buildScriptFromTranscript, type TranscriptLine } from "@shared/script";
import { storage } from "../storage";
import { checkRetime } from "@shared/retime";
import { asLineStatus, editBlockedReason, statusAfterEdit, type LineFields } from "@shared/line-review";

/** An edit to a locked line: refused until someone clicks "Unlock to edit". */
export class LockedLineError extends Error {
  constructor(public segmentId: number, message: string) { super(message); this.name = "LockedLineError"; }
}

function thumbnailLookup(thumbnailMap: unknown) {
  const map = (thumbnailMap && typeof thumbnailMap === "object" ? thumbnailMap : {}) as Record<string, string>;
  return (speaker: string) => {
    const full = map[speaker];
    if (!full) return null;
    return full.includes("/") ? full.split("/").pop() ?? null : full;
  };
}

/**
 * Returns the file's saved script, creating it from the transcript if none
 * exists yet. Returns null if the file does not exist; an empty list if the
 * file has no transcript yet (nothing is saved in that case).
 */
export async function getOrCreateScript(fileId: number): Promise<ScriptSegment[] | null> {
  const file = await storage.getFile(fileId);
  if (!file) return null;

  const existing = await storage.getScriptSegments(fileId);
  if (existing.length > 0) return existing;

  const transcript = Array.isArray(file.transcript) ? (file.transcript as TranscriptLine[]) : [];
  if (transcript.length === 0) return [];

  const metadata = (file.metadata ?? {}) as { duration?: number };
  const rows = buildScriptFromTranscript(fileId, transcript, {
    totalSeconds: typeof metadata.duration === "number" ? metadata.duration : undefined,
    thumbnailFor: thumbnailLookup(file.thumbnailMap),
  });
  return storage.createScriptIfEmpty(fileId, rows);
}

/** Fields the editor may change on a saved segment. Times are never edited here. */
export interface SegmentEdit {
  /** Dialogue text, for correcting the transcript. */
  text?: string;
  description?: string;
  emotion?: string;
  speaker?: string | null;
  voice?: string | null;
}

/**
 * Save an edit to one segment of one file. Text is stored exactly as given.
 * Returns null if the segment does not exist or belongs to another file.
 */
export async function saveSegmentEdit(fileId: number, segmentId: number, edit: SegmentEdit): Promise<ScriptSegment | null> {
  const segment = await storage.getScriptSegment(segmentId);
  if (!segment || segment.fileId !== fileId) return null;

  const updates: Partial<ScriptSegment> = {};
  // A description slot's words live in `description`; an older editor sent them as `text`.
  if (segment.type === "ad" && typeof edit.text === "string" && typeof edit.description !== "string") {
    edit = { ...edit, description: edit.text, text: undefined };
  }
  if (typeof edit.text === "string") {
    updates.originalText = edit.text;
    // A line a person has typed or corrected is no longer a machine guess.
    if (segment.type === "dialog") updates.confidence = null;
  }
  if (typeof edit.description === "string") updates.description = edit.description;
  if (typeof edit.emotion === "string") updates.emotion = edit.emotion;
  if (edit.speaker === null || typeof edit.speaker === "string") updates.speaker = edit.speaker;
  if (edit.voice === null || typeof edit.voice === "string") updates.voice = edit.voice;

  if (segment.type === "ad") {
    const current: LineFields = { description: segment.description, voice: segment.voice, emotion: segment.emotion };
    const asked: Partial<LineFields> = { description: updates.description, voice: updates.voice, emotion: updates.emotion };
    const status = asLineStatus(segment.reviewStatus);
    const blocked = editBlockedReason(status, current, asked);
    if (blocked) throw new LockedLineError(segmentId, blocked);
    const next = statusAfterEdit(status, current, asked);
    if (next !== status) Object.assign(updates, { reviewStatus: next, statusAt: new Date() });
  }
  return storage.updateScriptSegment(segmentId, updates);
}

/** A move a person can fix (shown as is), with the HTTP status to answer. */
export class RetimeError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = "RetimeError"; }
}

/**
 * Moves one description line (In and/or Out). Locked lines refuse; an approved
 * line that moves goes back to Needs review (shared/retime.ts).
 */
export async function saveSegmentTiming(fileId: number, segmentId: number, want: { startMs?: number; endMs?: number }): Promise<ScriptSegment> {
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  if (!file || rows === null) throw new RetimeError("File not found", 404);
  const videoMs = Math.round(Number((file.metadata as { duration?: unknown } | null)?.duration) * 1000);
  const programEndMs = Math.max(Number.isFinite(videoMs) ? videoMs : 0, ...rows.map((r) => r.endMs));
  const out = checkRetime(rows, segmentId, want, { programEndMs, clock: { startTimecode: file.startTimecode ?? null, frameRate: file.frameRate ?? null } });
  if (!out.ok) throw new RetimeError(out.error, out.status ?? 400);
  const row = rows.find((r) => r.id === segmentId)!;
  const updates: Partial<ScriptSegment> = { startMs: out.startMs, endMs: out.endMs };
  if (out.status !== asLineStatus(row.reviewStatus)) Object.assign(updates, { reviewStatus: out.status, statusAt: new Date() });
  return storage.updateScriptSegment(segmentId, updates);
}
