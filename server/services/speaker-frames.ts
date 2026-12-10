/**
 * Pictures of each cast member for the Cast window: a few frames from
 * moments they speak. Made once, kept like other thumbnails (working copy in
 * thumbnails/, real copy in the bucket), and served through /thumbnails,
 * where only people who can see the project may open them.
 */
import fs from "fs";
import path from "path";
import { speakerFrameName, speakerMoments } from "@shared/speaker-frames";
import type { Character } from "@shared/characters";
import { storage } from "../storage";
import { getCharacters } from "./character-store";
import { getOrCreateScript } from "./script-store";
import { inS3, keepThumbnail, localMediaPath, localThumbnailPath, THUMBNAILS_DIR } from "./media-store";
import { getFileUrl, s3Configured } from "./s3";
import { grabFrame } from "./frames";
import { JOB_SCAN_WAIT_MS, requireClean } from "./malware-scan";

export interface SpeakerFrame {
  atMs: number;
  url: string;
}

export interface SpeakerFrameDeps {
  /** Where ffmpeg reads the video (a short-lived private link, or the local copy). */
  source: (file: { fileName: string | null; s3Key: string | null }) => Promise<string | null>;
  grab: (source: string, ms: number) => Promise<Buffer>;
}

const defaultDeps: SpeakerFrameDeps = {
  source: async (file) => (inS3(file.s3Key) && s3Configured() ? requireClean(file.s3Key, JOB_SCAN_WAIT_MS).then(() => getFileUrl(file.s3Key!)) : localMediaPath(file)),
  grab: grabFrame,
};

/** Character id -> up to 3 pictures. Null if the project doesn't exist. */
export async function speakerFrames(fileId: number, deps: SpeakerFrameDeps = defaultDeps): Promise<Record<string, SpeakerFrame[]> | null> {
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  const characters: Character[] | null = await getCharacters(fileId);
  if (!file || rows === null || characters === null) return null;
  if (!file.mimeType?.startsWith("video")) return {};

  let source: string | null | undefined;
  const made: string[] = [];
  const out: Record<string, SpeakerFrame[]> = {};
  for (const c of characters) {
    const frames: SpeakerFrame[] = [];
    for (const atMs of speakerMoments(rows, [c.speakerLabel, c.name])) {
      const name = speakerFrameName(fileId, c.id, atMs);
      if (!(await localThumbnailPath(name))) {
        try {
          if (source === undefined) source = await deps.source(file);
          if (!source) break; // no video any more (e.g. past its storage period)
          fs.mkdirSync(THUMBNAILS_DIR, { recursive: true });
          fs.writeFileSync(path.join(THUMBNAILS_DIR, name), await deps.grab(source, atMs));
          await keepThumbnail(name);
          made.push(name);
        } catch (e) {
          console.warn(`[speaker-frames] project ${fileId}: no picture at ${atMs} ms:`, e instanceof Error ? e.message : e);
          continue;
        }
      }
      frames.push({ atMs, url: `/thumbnails/${name}` });
    }
    out[c.id] = frames;
  }

  // Remembered so deleting the project deletes them too.
  if (made.length) {
    const fresh = await storage.getFile(fileId);
    const meta = (fresh?.metadata && typeof fresh.metadata === "object" ? fresh.metadata : {}) as Record<string, unknown>;
    const known = Array.isArray(meta.speakerFrames) ? (meta.speakerFrames as string[]) : [];
    await storage.updateFile(fileId, { metadata: { ...meta, speakerFrames: Array.from(new Set([...known, ...made])) } });
  }
  return out;
}
