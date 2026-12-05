/**
 * Whether a project's video is still in the bucket, about to be deleted, or
 * gone. S3 deletes media MEDIA_RETENTION.DAYS days after upload, at the next
 * midnight UTC (that is when its daily rule run makes the object due).
 * Media that never reached the bucket ("local/..." keys, development) is
 * never deleted.
 */
import { MEDIA_RETENTION } from "./constants";

export type MediaState = "kept" | "expiring" | "expired" | "local";
export interface MediaStatus {
  state: MediaState;
  /** When the bucket deletes it (ISO time), null for local media. */
  expiresAt: string | null;
  /** Whole days left, 0 once deleted; null for local media. */
  daysLeft: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function mediaExpiry(uploadedAt: Date): Date {
  const due = uploadedAt.getTime() + MEDIA_RETENTION.DAYS * DAY_MS;
  return new Date(Math.ceil(due / DAY_MS) * DAY_MS); // next midnight UTC
}

export function mediaStatus(
  file: { s3Key: string | null; createdAt: Date | string | null },
  now: Date = new Date(),
): MediaStatus {
  if (!file.s3Key || file.s3Key.startsWith("local/") || !file.createdAt) {
    return { state: "local", expiresAt: null, daysLeft: null };
  }
  const expires = mediaExpiry(new Date(file.createdAt));
  const left = expires.getTime() - now.getTime();
  const daysLeft = Math.max(0, Math.ceil(left / DAY_MS));
  const state: MediaState = left <= 0 ? "expired" : daysLeft <= MEDIA_RETENTION.WARN_DAYS ? "expiring" : "kept";
  return { state, expiresAt: expires.toISOString(), daysLeft };
}
