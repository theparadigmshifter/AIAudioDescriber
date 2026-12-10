/**
 * Where a project's media lives. The private S3 bucket is the real copy; the
 * server's uploads/ folder is only a working copy, because a hosted server's
 * disk is wiped on every update (roadmap: hosting on ECS Express Mode).
 *
 * - storeUpload: puts a new upload in S3 and keeps a working copy.
 * - localMediaPath: the working copy, fetched back from S3 when it is gone.
 * - removeMedia: deletes both.
 *
 * Without a bucket (development only) media stays on disk and its key starts
 * with "local/", so nothing tries to make an S3 link for it.
 */
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { deleteFile, downloadToFile, s3Configured, uploadFile } from "./s3";
import type { NextFunction, Request, Response } from "express";
import type { MediaKind } from "../security/uploads";
import { JOB_SCAN_WAIT_MS, requireClean } from "./malware-scan";

export const UPLOADS_DIR = "uploads";
const LOCAL_PREFIX = "local/";

/** True when the key names a real object in the bucket. */
export function inS3(key: string | null | undefined): key is string {
  return !!key && !key.startsWith(LOCAL_PREFIX);
}

/** Only a plain file name inside uploads/, never a path elsewhere. */
function workingCopyPath(fileName: string): string {
  const base = path.basename(fileName);
  if (!base || base !== fileName || base.startsWith(".")) throw new Error("Invalid media file name");
  return path.join(UPLOADS_DIR, base);
}

/**
 * Stores a checked upload: moves it into uploads/ under `fileName`, then
 * copies it to S3. In production a failed S3 copy fails the upload, so no
 * project points at media that would vanish on the next update.
 */
export async function storeUpload(tempPath: string, fileName: string, kind: MediaKind): Promise<{ fileName: string; s3Key: string }> {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const local = workingCopyPath(fileName);
  fs.renameSync(tempPath, local);

  if (s3Configured()) {
    try {
      // uploads/in/: the folder AWS scans for viruses (services/malware-scan.ts).
      const { key } = await uploadFile(local, fileName, kind.mime, `uploads/in/${randomUUID()}${kind.ext}`);
      return { fileName, s3Key: key };
    } catch (e) {
      if (process.env.NODE_ENV === "production") {
        fs.rmSync(local, { force: true });
        throw e;
      }
      console.warn("[media] S3 upload failed; keeping this file on disk only (development):", e instanceof Error ? e.message : e);
    }
  } else if (process.env.NODE_ENV === "production") {
    fs.rmSync(local, { force: true });
    throw new Error("S3_BUCKET_NAME must be set in production (media on the server's disk is lost on every update).");
  }
  return { fileName, s3Key: `${LOCAL_PREFIX}${fileName}` };
}

/**
 * The working copy on disk, fetched from S3 if it is missing. Null if there is none anywhere.
 * Waits for the virus check first (throws MalwareBlocked or ScanPending).
 */
export async function localMediaPath(file: { fileName: string | null; s3Key: string | null }, scanWaitMs = JOB_SCAN_WAIT_MS): Promise<string | null> {
  if (!file.fileName) return null;
  if (inS3(file.s3Key)) await requireClean(file.s3Key, scanWaitMs);
  const local = workingCopyPath(file.fileName);
  if (fs.existsSync(local)) return local;
  if (!inS3(file.s3Key)) return null;
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  await downloadToFile(file.s3Key, local);
  return local;
}

/** Deletes the working copy and the S3 object. A missing copy is not an error. */
export async function removeMedia(file: { fileName: string | null; s3Key: string | null }): Promise<void> {
  if (file.fileName) {
    try {
      fs.rmSync(workingCopyPath(file.fileName), { force: true });
    } catch {
      /* invalid stored name: nothing of ours to delete */
    }
  }
  if (inS3(file.s3Key)) await deleteFile(file.s3Key);
}

// ---- Thumbnails -----------------------------------------------------------
// Same idea as media: the bucket keeps the real copy under thumbnails/<name>,
// the server's thumbnails/ folder is a working copy refilled on demand.

export const THUMBNAILS_DIR = "thumbnails";

/** The plain file name of a stored thumbnail reference ("thumbnails/x.jpg", "/thumbnails/x.jpg" or "x.jpg"). */
export function thumbnailName(ref: string | null | undefined): string | null {
  const name = ref ? path.basename(ref) : "";
  return /^[A-Za-z0-9._-]+\.(jpe?g|png)$/i.test(name) && !name.startsWith(".") ? name : null;
}

const thumbnailKey = (name: string) => `${THUMBNAILS_DIR}/${name}`;

/**
 * Copies a thumbnail just written to thumbnails/ into the bucket. A failure is
 * only logged: the project still works, the picture is just missing after
 * the next update.
 */
export async function keepThumbnail(localPath: string): Promise<void> {
  const name = thumbnailName(localPath);
  if (!name || !s3Configured()) return;
  try {
    await uploadFile(path.join(THUMBNAILS_DIR, name), name, name.endsWith(".png") ? "image/png" : "image/jpeg", thumbnailKey(name));
  } catch (e) {
    console.warn(`[media] could not copy thumbnail ${name} to S3:`, e instanceof Error ? e.message : e);
  }
}

/** The thumbnail's working copy, fetched from the bucket if missing. Null if it is nowhere. */
export async function localThumbnailPath(ref: string | null | undefined): Promise<string | null> {
  const name = thumbnailName(ref);
  if (!name) return null;
  const local = path.join(THUMBNAILS_DIR, name);
  if (fs.existsSync(local)) return local;
  if (!s3Configured()) return null;
  try {
    fs.mkdirSync(THUMBNAILS_DIR, { recursive: true });
    await downloadToFile(thumbnailKey(name), local);
    return local;
  } catch {
    return null; // not in the bucket either (e.g. made before thumbnails were kept there)
  }
}

/** Deletes thumbnails' working copies and bucket copies. Missing ones are fine. */
export async function removeThumbnails(refs: Iterable<string | null | undefined>): Promise<void> {
  const names = Array.from(new Set(Array.from(refs, thumbnailName).filter((n): n is string => !!n)));
  for (const name of names) {
    fs.rmSync(path.join(THUMBNAILS_DIR, name), { force: true });
    if (s3Configured()) {
      try {
        await deleteFile(thumbnailKey(name));
      } catch (e) {
        console.warn(`[media] could not delete thumbnail ${name} from S3:`, e instanceof Error ? e.message : e);
      }
    }
  }
}

/** GET /thumbnails/:name (signed-in only, see setupAuth): the picture, refilled from S3 if needed. */
export async function serveThumbnail(req: Request, res: Response, next: NextFunction) {
  try {
    const local = await localThumbnailPath(req.params.name);
    if (!local) return res.status(404).end();
    res.sendFile(path.resolve(local), { maxAge: "1d" });
  } catch (e) {
    next(e);
  }
}
