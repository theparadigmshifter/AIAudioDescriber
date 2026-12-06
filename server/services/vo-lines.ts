/**
 * The description lines with their audio, for the voice-over download and the
 * AD track. Each line uses its locked take, else its newest take of the words
 * as written now; a line with neither is voiced now (when asked).
 */
import type { ScriptSegment } from "@shared/schema";
import { applyPronunciations } from "@shared/pronunciation";
import { renderLine } from "./tts";
import { wavDurationMs } from "./tts/wav";
import { takeAudio } from "./take-audio";
import { storage } from "../storage";
import { getOrCreateScript } from "./script-store";
import { placeLines, type VoLine } from "./vo-package";
import { saveAdTrack, type AdTrackInfo } from "./ad-track";
import { audioFingerprint } from "./final-check";

export interface LineHooks {
  /** Called after each line, with how many are done of how many. */
  onLine?: (done: number, total: number) => void | Promise<void>;
  /** Checked before each line; true stops the work. */
  shouldStop?: () => boolean;
}

export class StoppedError extends Error {}

export async function collectVoLines(userId: number | null, rows: ScriptSegment[], voiceMissing: boolean, hooks: LineHooks = {}): Promise<VoLine[]> {
  const lines: VoLine[] = [];
  const ad = rows.filter((r) => r.type === "ad").sort((a, b) => a.startMs - b.startMs);
  const sayAs = await storage.listPronunciations(userId);
  for (const row of ad) {
    if (hooks.shouldStop?.()) throw new StoppedError("Stopped");
    const gapMs = row.endMs - row.startMs;
    const takes = await storage.listTakes(row.id); // newest first
    const take = (row.reviewStatus === "locked" && takes.find((t) => t.id === row.lockedTakeId))
      || takes.find((t) => t.text === row.description && row.description.trim());
    if (take) {
      // The take's kept audio (rendered again only if it is missing).
      const wav = await takeAudio(take, gapMs);
      lines.push({ row, source: row.reviewStatus === "locked" && take.id === row.lockedTakeId ? "locked take" : "newest take", wav, voice: take.voice, durationMs: wavDurationMs(wav), fits: take.fits });
    } else if (voiceMissing && row.description.trim()) {
      const line = await renderLine(applyPronunciations(row.description, sayAs), { gapMs, voice: row.voice });
      lines.push({ row, source: "voiced for this download", wav: line.wav, voice: line.voice, durationMs: line.durationMs, fits: line.fits });
    } else {
      lines.push({ row, source: "no audio", wav: null, voice: null, durationMs: null, fits: null });
    }
    await hooks.onLine?.(lines.length, ad.length);
  }
  return lines;
}

export const programEnd = (file: { metadata: unknown }, rows: ScriptSegment[]) => {
  const videoMs = Math.round(Number((file.metadata as { duration?: unknown } | null)?.duration) * 1000);
  return Math.max(Number.isFinite(videoMs) ? videoMs : 0, ...rows.map((r) => r.endMs));
};

/** A problem the person can fix (shown as is). */
export class TrackError extends Error {}

/** Builds and keeps the project's AD track (the stem player plays it). */
export async function buildAdTrack(fileId: number, userId: number | null, hooks: LineHooks = {}): Promise<AdTrackInfo> {
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  if (!file || rows === null) throw new TrackError("File not found");
  const lines = (await collectVoLines(userId, rows, true, hooks)).filter((l) => l.wav);
  const track = placeLines(lines.map((l) => ({ startMs: l.row.startMs, wav: l.wav! })), programEnd(file, rows));
  if (!track) throw new TrackError("No description line has words yet.");
  const cues = lines.map((l) => ({ startMs: l.row.startMs, endMs: l.row.startMs + (l.durationMs ?? 0) }));
  return saveAdTrack(fileId, track.wav, cues, new Date(), audioFingerprint(rows));
}
