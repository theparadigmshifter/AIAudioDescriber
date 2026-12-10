/**
 * Attachments: files that come with a video but that the app doesn't read
 * (yet), such as a screenplay PDF, notes or a Final Draft file (owner, Dec 6,
 * 2026: keep them with the project). They are stored privately like the
 * video, count towards the person's storage, can be downloaded by whoever can
 * open the project, and are deleted with it. They are never opened or run on
 * the server, and are always sent back as a download, never shown in the page.
 */
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type { File } from "@shared/schema";
import { storage } from "../storage";
import { deleteFile, getFileUrl, s3Configured, uploadFile } from "./s3";
import { UPLOADS_DIR } from "./media-store";
import { safeFileName } from "../security/uploads";
import { STORAGE_ALLOWANCE_BYTES, storageUsedBy } from "@shared/limits";
import { REQUEST_SCAN_WAIT_MS, requireClean } from "./malware-scan";

export const MAX_ATTACHMENT_BYTES = 200 * 1024 * 1024;
export const MAX_ATTACHMENTS = 20;

export interface Attachment {
  id: string;
  name: string;
  size: number;
  key: string;
  addedAt: string;
}

export class AttachmentError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function attachmentsOf(file: { metadata: unknown }): Attachment[] {
  const list = (file.metadata as { attachments?: Attachment[] } | null)?.attachments;
  return Array.isArray(list) ? list : [];
}

const LOCAL = "local/";
const localPath = (key: string) => path.join(UPLOADS_DIR, path.basename(key.slice(LOCAL.length)));

/** Keeps an uploaded temp file with the project. */
export async function addAttachment(file: File, tempPath: string, originalName: string, viewer: { userId: number | null; owner: boolean }): Promise<Attachment> {
  try {
    const size = fs.statSync(tempPath).size;
    const list = attachmentsOf(file);
    if (size > MAX_ATTACHMENT_BYTES) throw new AttachmentError("That file is too large to keep with the project (200 MB at most).", 413);
    if (list.length >= MAX_ATTACHMENTS) throw new AttachmentError("This project already keeps 20 files. Delete one first.", 400);
    if (storageUsedBy(await storage.getFiles(), viewer) + size > STORAGE_ALLOWANCE_BYTES) {
      throw new AttachmentError("This would go over your 5 GB of storage. Delete a project you no longer need, then try again.", 413);
    }
    const name = safeFileName(originalName, "attachment");
    const id = randomUUID();
    const ext = path.extname(name).slice(0, 10);
    let key: string;
    if (s3Configured()) {
      key = (await uploadFile(tempPath, name, "application/octet-stream", `uploads/attachments/${id}${ext}`)).key;
      fs.rmSync(tempPath, { force: true });
    } else {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      const local = `attachment-${id}${ext}`;
      fs.renameSync(tempPath, path.join(UPLOADS_DIR, local));
      key = LOCAL + local;
    }
    const item: Attachment = { id, name, size, key, addedAt: new Date().toISOString() };
    const now = (await storage.getFile(file.id)) ?? file;
    await storage.updateFile(file.id, { metadata: { ...((now.metadata as Record<string, unknown>) ?? {}), attachments: [...attachmentsOf(now), item] } });
    return item;
  } finally {
    fs.rmSync(tempPath, { force: true });
  }
}

/** Where to fetch an attachment: a short-lived private link, or the file on this server's disk. */
export async function attachmentSource(a: Attachment): Promise<{ url: string } | { path: string } | null> {
  if (a.key.startsWith(LOCAL)) {
    const p = localPath(a.key);
    return fs.existsSync(p) ? { path: p } : null;
  }
  await requireClean(a.key, REQUEST_SCAN_WAIT_MS);
  return { url: await getFileUrl(a.key, 300, a.name) };
}

async function removeStored(a: Attachment): Promise<void> {
  if (a.key.startsWith(LOCAL)) fs.rmSync(localPath(a.key), { force: true });
  else await deleteFile(a.key);
}

export async function removeAttachment(file: File, id: string): Promise<boolean> {
  const list = attachmentsOf(file);
  const a = list.find((x) => x.id === id);
  if (!a) return false;
  await removeStored(a);
  await storage.updateFile(file.id, { metadata: { ...((file.metadata as Record<string, unknown>) ?? {}), attachments: list.filter((x) => x.id !== id) } });
  return true;
}

/** Deletes every attachment of a project (when the project is deleted). */
export async function removeAllAttachments(file: { metadata: unknown }): Promise<void> {
  for (const a of attachmentsOf(file)) {
    try { await removeStored(a); } catch (e) { console.warn("[attachments] could not delete", a.key, e instanceof Error ? e.message : e); }
  }
}
