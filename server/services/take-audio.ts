/**
 * A take's audio, kept so Play is instant (owner, Dec 6, 2026: "click play,
 * hear take 1, approve and move on"). Rendering a long line on the live server
 * can take longer than the web server waits; a kept take never renders again.
 *
 * Kept privately in the bucket under uploads/takes/<project>/<take>.wav (the
 * app's existing uploads area; no new permissions), or in the local uploads
 * folder when there is no bucket (development, tests). Deleted with the
 * project. If a kept take is missing, the caller renders it again.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import { applyPronunciations } from "@shared/pronunciation";
import type { ScriptSegment, VoiceTake } from "@shared/schema";
import type { CaptionLine } from "@shared/captions";
import { storage } from "../storage";
import { deleteFile, downloadToFile, s3Configured, uploadFile } from "./s3";
import { UPLOADS_DIR } from "./media-store";
import { renderLine, type LineAudio } from "./tts";
import { adTrackInfo } from "./ad-track";
import { audioFingerprint } from "./final-check";
import { checkTakeWav } from "@shared/audio-qc";

export const takeAudioKey = (fileId: number, takeId: number) => `uploads/takes/${fileId}/${takeId}.wav`;
const localPath = (fileId: number, takeId: number) => path.join(UPLOADS_DIR, "takes", String(fileId), `${takeId}.wav`);

export async function saveTakeAudio(fileId: number, takeId: number, wav: Buffer): Promise<void> {
  if (s3Configured()) {
    const tmp = path.join(os.tmpdir(), `take-${randomUUID()}.wav`);
    fs.writeFileSync(tmp, wav);
    try {
      await uploadFile(tmp, `take-${takeId}.wav`, "audio/wav", takeAudioKey(fileId, takeId));
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return;
  }
  const to = localPath(fileId, takeId);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, wav);
}

/** The kept audio, or null when it isn't there (render the take again). */
export async function readTakeAudio(fileId: number, takeId: number): Promise<Buffer | null> {
  try {
    if (s3Configured()) {
      const tmp = path.join(os.tmpdir(), `take-${randomUUID()}.wav`);
      try {
        await downloadToFile(takeAudioKey(fileId, takeId), tmp);
        return fs.readFileSync(tmp);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    }
    const from = localPath(fileId, takeId);
    return fs.existsSync(from) ? fs.readFileSync(from) : null;
  } catch {
    return null;
  }
}

/** Removes every kept take of a project (when the project is deleted). Best effort. */
export async function removeTakeAudio(fileId: number): Promise<void> {
  const takes = await storage.listFileTakes(fileId);
  if (s3Configured()) {
    await Promise.all(takes.map((t) => deleteFile(takeAudioKey(fileId, t.id)).catch(() => {})));
  }
  fs.rmSync(path.join(UPLOADS_DIR, "takes", String(fileId)), { recursive: true, force: true });
}

/**
 * The take Play uses without making a new one: the locked take of a locked
 * line, else the newest take of exactly these words as the voice reads them.
 */
export function reusableTake(row: Pick<ScriptSegment, "reviewStatus" | "lockedTakeId">, takes: VoiceTake[], text: string, spoken: string): VoiceTake | null {
  if (row.reviewStatus === "locked") {
    const locked = takes.find((t) => t.id === row.lockedTakeId);
    if (locked) return locked;
  }
  const newest = takes[0];
  return newest && newest.text === text && newest.spokenText === spoken ? newest : null;
}

/** The take the AD track plays for a line: its locked take, else a take with the line's words as written. */
export function trackTakeOf(row: Pick<ScriptSegment, "description" | "reviewStatus" | "lockedTakeId">, takes: VoiceTake[]): VoiceTake | undefined {
  return (row.reviewStatus === "locked" ? takes.find((t) => t.id === row.lockedTakeId) : undefined)
    || (row.description.trim() ? takes.find((t) => t.text === row.description) : undefined);
}

/**
 * The take the editor shows as current for a line (the badge's "Take N"): the
 * locked take of a locked line, else the newest take if it has the line's words.
 */
export function currentTakeOf(row: Pick<ScriptSegment, "type" | "description" | "reviewStatus" | "lockedTakeId">, takes: VoiceTake[]): VoiceTake | undefined {
  if (row.type !== "ad" || !row.description.trim()) return undefined;
  if (row.reviewStatus === "locked") {
    const locked = takes.find((t) => t.id === row.lockedTakeId);
    if (locked) return locked;
  }
  return takes[0]?.text === row.description ? takes[0] : undefined;
}

/**
 * Is the editor ready to open after Auto (owner, Dec 6, 2026: "don't present
 * until it's guaranteed that the editor will go into a session ready to work")?
 * Every description line with words has a take to play, and the AD track was
 * built from the script as it is now.
 */
export async function editorReadiness(fileId: number, rows: ScriptSegment[]): Promise<{ ready: boolean; lines: number; unvoiced: number; trackBuilt: boolean; trackCurrent: boolean }> {
  const bySegment = new Map<number, VoiceTake[]>();
  for (const t of await storage.listFileTakes(fileId)) {
    const list = bySegment.get(t.segmentId) ?? [];
    list.push(t); // newest first
    bySegment.set(t.segmentId, list);
  }
  const ad = rows.filter((r) => r.type === "ad" && r.description.trim());
  const unvoiced = ad.filter((r) => !currentTakeOf(r, bySegment.get(r.id) ?? [])).length;
  const info = await adTrackInfo(fileId);
  const trackBuilt = info !== null;
  const trackCurrent = trackBuilt && info.audioKey === audioFingerprint(rows);
  return { ready: ad.length > 0 && unvoiced === 0 && trackCurrent, lines: ad.length, unvoiced, trackBuilt, trackCurrent };
}

/** Renders a line, records it as a new take and keeps its audio. */
export async function recordTake(
  row: Pick<ScriptSegment, "id" | "fileId" | "startMs" | "endMs">,
  text: string, spoken: string, userId: number | null,
  opts: { voice?: string | null; baseSpeed?: number; urgent?: boolean } = {},
): Promise<{ take: VoiceTake; line: LineAudio }> {
  const line = await renderLine(spoken, { gapMs: row.endMs - row.startMs, voice: opts.voice, baseSpeed: opts.baseSpeed ?? 1, urgent: opts.urgent });
  const take = await storage.createTake({
    fileId: row.fileId, segmentId: row.id, userId, text, spokenText: spoken, engine: line.engine, voice: line.voice,
    baseSpeedMilli: Math.round(line.baseSpeed * 1000), speedMilli: Math.round(line.speed * line.stretch * 1000),
    durationMs: line.durationMs, availableMs: line.availableMs, fits: line.fits,
    qc: checkTakeWav(line.wav),
  });
  await saveTakeAudio(row.fileId, take.id, line.wav);
  return { take, line };
}

/** A take's audio: kept, else rendered again (the same words, voice and speed give the same audio). */
export async function takeAudio(take: VoiceTake, gapMs: number | undefined, urgent = false): Promise<Buffer> {
  const kept = await readTakeAudio(take.fileId, take.id);
  if (kept) return kept;
  const line = await renderLine(take.spokenText, { gapMs, voice: take.voice, baseSpeed: take.baseSpeedMilli / 1000, urgent });
  await saveTakeAudio(take.fileId, take.id, line.wav).catch(() => {});
  return line.wav;
}

/**
 * Auto's last step before the AD track: every description line with words and
 * no take of those words gets one (take 1 for a fresh draft), so Play in the
 * editor is instant. Locked lines keep their take. Background work: a person
 * pressing Play goes first.
 */
export async function voiceTakes(fileId: number, userId: number | null, rows: ScriptSegment[], hooks: { onLine?: (done: number, total: number) => unknown; shouldStop?: () => boolean } = {}): Promise<number> {
  const ad = rows.filter((r) => r.type === "ad" && r.description.trim()).sort((a, b) => a.startMs - b.startMs);
  const sayAs = await storage.listPronunciations(userId);
  let made = 0;
  for (let i = 0; i < ad.length; i++) {
    if (hooks.shouldStop?.()) break;
    const row = ad[i];
    const spoken = applyPronunciations(row.description, sayAs);
    const takes = await storage.listTakes(row.id);
    if (!reusableTake(row, takes, row.description, spoken)) {
      await recordTake(row, row.description, spoken, userId, { voice: row.voice });
      made++;
    }
    await hooks.onLine?.(i + 1, ad.length);
  }
  return made;
}

/** Script rows as caption lines, descriptions with the length of the voice-over the AD track plays. */
export async function captionLines(fileId: number, rows: ScriptSegment[]): Promise<CaptionLine[]> {
  const takesBySegment = new Map<number, VoiceTake[]>();
  for (const t of await storage.listFileTakes(fileId)) {
    takesBySegment.set(t.segmentId, [...(takesBySegment.get(t.segmentId) ?? []), t]); // newest first
  }
  return rows.map((r) => ({
    startMs: r.startMs, endMs: r.endMs, type: r.type, text: r.originalText, description: r.description,
    voiceMs: r.type === "ad" ? trackTakeOf(r, takesBySegment.get(r.id) ?? [])?.durationMs ?? null : null,
  }));
}
