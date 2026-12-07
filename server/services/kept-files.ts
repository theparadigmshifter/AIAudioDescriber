/**
 * Finished files kept past a release (owner, Dec 7, 2026: "AD tracks kept in
 * S3", lean option). The live server starts on an empty disk at every
 * release, so a file made from a project (AD track, described audio, publish
 * pack) is also copied to the private bucket under
 * uploads/derived/<project>/<name>, the app's existing uploads area (no new
 * permissions; the bucket's 90-day rule on uploads/ applies too). The disk copy
 * stays the working copy; a missing one is brought back from here when needed.
 *
 * Without a bucket (development, tests) the kept copy goes to a local folder,
 * so a "restart" (wiping the working folders) can be tested without S3.
 *
 * Kept files follow the project's video (owner's choice): deleted with the
 * project, and treated as gone once the video has expired.
 */
import fs from "fs";
import path from "path";
import { deleteFile, downloadToFile, getFileUrl, objectExists, readText, s3Configured, uploadFile } from "./s3";
import { cacheDir } from "./cache-dir";
import { storage } from "../storage";
import { mediaStatus } from "@shared/media-retention";

/** Every name kept for a project (deleting a project deletes these; the bucket can't be listed). */
export const KEPT_NAMES = [
  "ad.wav", "ad.json", "program-peaks.json",
  "described.mp3", "described.json",
  "pack-film.mp4", "pack-podcast.mp3", "pack-short-1.mp4", "pack-short-2.mp4", "pack-short-3.mp4", "pack.json",
  "dialogue.m4a", "me.m4a", "stems.json",
] as const;
export type KeptName = (typeof KEPT_NAMES)[number];

const MIME: Record<string, string> = { ".m4a": "audio/mp4", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".json": "application/json" };

export const keptKey = (fileId: number, name: KeptName) => `uploads/derived/${fileId}/${name}`;
const LOCAL = () => cacheDir("narratecue-kept");
const localKept = (fileId: number, name: KeptName) => path.join(LOCAL(), String(fileId), name);

/** True (and the kept files are deleted) once the project's video has expired: kept files follow it. */
async function gone(fileId: number): Promise<boolean> {
  const file = await storage.getFile(fileId).catch(() => undefined);
  if (!file || mediaStatus(file).state !== "expired") return false;
  await forgetKept(fileId);
  return true;
}

/** Copies a finished file to the kept store. Throws when it can't (the caller decides). */
export async function keep(fileId: number, name: KeptName, from: string): Promise<void> {
  if (s3Configured()) {
    await uploadFile(from, name, MIME[path.extname(name)] ?? "application/octet-stream", keptKey(fileId, name));
    return;
  }
  const to = localKept(fileId, name);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

/** Keeps a small JSON record (written last: it says the files before it are complete). */
export async function keepJson(fileId: number, name: KeptName, value: unknown, workingCopy: string): Promise<void> {
  fs.mkdirSync(path.dirname(workingCopy), { recursive: true });
  fs.writeFileSync(workingCopy, JSON.stringify(value));
  await keep(fileId, name, workingCopy);
}

/** Reads a kept JSON record, or null when there is none (or the store can't be read). */
export async function keptJson<T>(fileId: number, name: KeptName): Promise<T | null> {
  try {
    if (await gone(fileId)) return null;
    if (s3Configured()) return JSON.parse(await readText(keptKey(fileId, name))) as T;
    const p = localKept(fileId, name);
    return fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, "utf8")) as T) : null;
  } catch {
    return null;
  }
}

/** Restores in progress, so two requests at once (the player and a download) fetch a file once. */
const restoring = new Map<string, Promise<boolean>>();

/** Brings a kept file back to its working path. False when it isn't kept (or can't be fetched). */
export async function restore(fileId: number, name: KeptName, to: string): Promise<boolean> {
  if (fs.existsSync(to)) return true;
  const running = restoring.get(to);
  if (running) return running;
  const job = (async () => {
    try {
      if (await gone(fileId)) return false;
      fs.mkdirSync(path.dirname(to), { recursive: true });
      if (s3Configured()) {
        await downloadToFile(keptKey(fileId, name), to);
        return true;
      }
      const from = localKept(fileId, name);
      if (!fs.existsSync(from)) return false;
      fs.copyFileSync(from, to);
      return true;
    } catch {
      fs.rmSync(`${to}.part`, { force: true });
      return false;
    }
  })();
  restoring.set(to, job);
  try { return await job; } finally { restoring.delete(to); }
}

/**
 * A short-lived private link that downloads the kept file under `downloadAs`,
 * or null without a bucket (the caller sends the disk copy instead).
 */
export async function keptLink(fileId: number, name: KeptName, downloadAs: string): Promise<string | null> {
  if (!s3Configured() || (await gone(fileId))) return null;
  if (!(await objectExists(keptKey(fileId, name)))) return null;
  return getFileUrl(keptKey(fileId, name), 15 * 60, downloadAs);
}

/** Deletes kept files of a project (all of them by default). Best effort. */
export async function forgetKept(fileId: number, names: readonly KeptName[] = KEPT_NAMES): Promise<void> {
  if (s3Configured()) {
    await Promise.all(names.map((n) => deleteFile(keptKey(fileId, n)).catch(() => {})));
  }
  for (const n of names) fs.rmSync(localKept(fileId, n), { force: true });
}
