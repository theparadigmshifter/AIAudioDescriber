/**
 * Upload limits, shared by the browser (early warning) and the server (the
 * real check: a request sent straight to the API can't get round them).
 */

/** Longest video or audio a project may hold, in seconds (15 minutes). */
export const MAX_MEDIA_SECONDS = 15 * 60;

/** Storage each person gets for their own projects, in bytes (5 GB). */
export const STORAGE_ALLOWANCE_BYTES = 5 * 1024 * 1024 * 1024;

/** What a person's projects use: their own files (the owner also keeps files left by removed testers). */
export function storageUsedBy<F extends { ownerId: number | null; size: number; metadata?: unknown }>(files: F[], viewer: { owner: boolean; userId: number | null }): number {
  return files
    .filter((f) => (viewer.owner ? f.ownerId == null || f.ownerId === viewer.userId : f.ownerId === viewer.userId))
    .reduce((sum, f) => sum + f.size + attachmentBytes(f), 0);
}

/** Bytes of the files kept with a project as attachments (they count towards storage too). */
export function attachmentBytes(f: { metadata?: unknown }): number {
  const list = (f.metadata as { attachments?: Array<{ size?: number }> } | null | undefined)?.attachments;
  return Array.isArray(list) ? list.reduce((n, a) => n + (Number(a?.size) || 0), 0) : 0;
}
