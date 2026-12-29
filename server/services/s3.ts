import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CopyObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHmac } from "node:crypto";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { MAX_UPLOAD_BYTES } from "@shared/limits";

export type StorageDriver = "r2" | "s3" | "local";

export interface ResolvedStorageConfig {
  driver: StorageDriver;
  bucket: string;
  region?: string;
  endpoint?: string;
  localDir?: string;
  credentials?: {
    accessKeyId: string;
    secretAccessKey: string;
  };
  configured: boolean;
}

/**
 * Resolves modular media storage configuration in priority order:
 * 1. Explicit offline/dev local filesystem fallback (STORAGE_DRIVER=local)
 * 2. Cloudflare R2 zero-egress S3-compatible bucket (R2_ENDPOINT + R2_BUCKET)
 * 3. AWS S3 or generic S3-compatible bucket (S3_BUCKET_NAME)
 *
 * Every object remains strictly private; browsers only receive short-lived signed links.
 */
export function resolveStorageConfig(env: NodeJS.ProcessEnv = process.env): ResolvedStorageConfig {
  if (env.STORAGE_DRIVER?.trim().toLowerCase() === "local") {
    return {
      driver: "local",
      bucket: "local-filesystem",
      localDir: env.LOCAL_STORAGE_DIR?.trim() || path.join(process.cwd(), "uploads", ".local-r2"),
      configured: true,
    };
  }

  const r2Endpoint = env.R2_ENDPOINT?.trim();
  const r2Bucket = env.R2_BUCKET?.trim();
  if (r2Endpoint && r2Bucket) {
    const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() || env.AWS_ACCESS_KEY_ID?.trim();
    const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() || env.AWS_SECRET_ACCESS_KEY?.trim();
    return {
      driver: "r2",
      bucket: r2Bucket,
      region: env.R2_REGION?.trim() || "auto",
      endpoint: r2Endpoint,
      ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
      configured: true,
    };
  }

  const s3Bucket = env.S3_BUCKET_NAME?.trim();
  const s3Endpoint = env.S3_ENDPOINT?.trim();
  const accessKeyId = env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY?.trim();
  return {
    driver: "s3",
    bucket: s3Bucket || "ai-audio-description-uploads",
    region: env.AWS_REGION?.trim() || "us-east-1",
    ...(s3Endpoint ? { endpoint: s3Endpoint } : {}),
    ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
    configured: Boolean(s3Bucket),
  };
}

function buildS3Client(cfg: ResolvedStorageConfig): S3Client {
  return new S3Client({
    region: cfg.region || "us-east-1",
    ...(cfg.endpoint ? { endpoint: cfg.endpoint } : {}),
    ...(cfg.credentials ? { credentials: cfg.credentials } : {}),
  });
}

export const s3Client = buildS3Client(resolveStorageConfig());

let cachedR2Key = "";
let cachedR2Client: S3Client | null = null;

function activeS3Client(cfg: ResolvedStorageConfig): S3Client {
  if (cfg.driver === "r2" || cfg.endpoint) {
    const cacheKey = `${cfg.driver}|${cfg.endpoint ?? ""}|${cfg.region ?? ""}|${cfg.credentials?.accessKeyId ?? ""}`;
    if (!cachedR2Client || cachedR2Key !== cacheKey) {
      cachedR2Key = cacheKey;
      cachedR2Client = buildS3Client(cfg);
    }
    return cachedR2Client;
  }
  return s3Client;
}

function safeLocalPath(localDir: string, key: string): string {
  const root = path.resolve(localDir);
  const resolved = path.resolve(root, key.replace(/^\/+/, ""));
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error("Invalid storage object key");
  }
  return resolved;
}

function signLocalMediaUrl(key: string, expiresIn: number, downloadAs?: string): string {
  const expires = Math.floor(Date.now() / 1000) + expiresIn;
  const secret = process.env.SESSION_SECRET?.trim() || "narratecue-local-dev-signing";
  const payload = `${key}|${expires}|${downloadAs ?? ""}`;
  const sig = createHmac("sha256", secret).update(payload).digest("hex").slice(0, 32);
  const params = new URLSearchParams({ expires: String(expires), sig });
  if (downloadAs) params.set("download", downloadAs);
  const encodedKey = key
    .split("/")
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `/api/local-media/${encodedKey}?${params.toString()}`;
}

/**
 * How long a playback link works. A video player keeps using the same link
 * while you seek, so it must outlast an editing session; a new link is made
 * each time the editor loads.
 */
export const PLAYBACK_LINK_SECONDS = 6 * 60 * 60;

export interface UploadResult {
  key: string;
  url: string;
  size: number;
}

/** The active media bucket's name (R2, S3, or local fallback). */
export function bucketName(): string {
  return resolveStorageConfig().bucket;
}

/** Reads a small text object (e.g. a JSON result) into memory. */
export async function readText(key: string): Promise<string> {
  const cfg = resolveStorageConfig();
  if (cfg.driver === "local" && cfg.localDir) {
    const target = safeLocalPath(cfg.localDir, key);
    return await fs.promises.readFile(target, "utf8");
  }
  const res = await activeS3Client(cfg).send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
  if (!res.Body) throw new Error(`S3 object ${key} has no body`);
  return await (res.Body as { transformToString(): Promise<string> }).transformToString();
}

/** True when Cloudflare R2, AWS S3, or explicit local storage fallback is configured. */
export function s3Configured(): boolean {
  return resolveStorageConfig().configured;
}

/**
 * Uploads a file from disk, streamed (a 2 GB video is not read into memory).
 * Private, like every object in the bucket. Pass `key` to choose where it goes.
 */
export async function uploadFile(
  filePath: string,
  originalName: string,
  mimeType: string,
  key = `uploads/${uuidv4()}${path.extname(originalName)}`,
): Promise<UploadResult> {
  const cfg = resolveStorageConfig();
  try {
    const size = fs.statSync(filePath).size;
    if (cfg.driver === "local" && cfg.localDir) {
      const target = safeLocalPath(cfg.localDir, key);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      const partial = `${target}.${process.pid}.part`;
      await pipeline(fs.createReadStream(filePath), fs.createWriteStream(partial));
      await fs.promises.rename(partial, target);
      return { key, url: signLocalMediaUrl(key, 3600), size };
    }

    const client = activeS3Client(cfg);
    await client.send(
      new PutObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
        Body: fs.createReadStream(filePath),
        ContentLength: size,
        ContentType: mimeType,
        // Object metadata must be plain ASCII; names may hold any language.
        Metadata: { originalName: encodeURIComponent(originalName), uploadedAt: new Date().toISOString() },
      }),
    );
    const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: cfg.bucket, Key: key }), { expiresIn: 3600 });
    return { key, url, size };
  } catch (error) {
    throw new Error(`Failed to upload file to S3: ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}

/** Downloads an object to a file on disk (streamed). */
export async function downloadToFile(key: string, destination: string): Promise<void> {
  const cfg = resolveStorageConfig();
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  const partial = `${destination}.part`;

  if (cfg.driver === "local" && cfg.localDir) {
    const source = safeLocalPath(cfg.localDir, key);
    await pipeline(fs.createReadStream(source), fs.createWriteStream(partial));
    fs.renameSync(partial, destination);
    return;
  }

  const res = await activeS3Client(cfg).send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
  if (!res.Body) throw new Error(`S3 object ${key} has no body`);
  await pipeline(res.Body as NodeJS.ReadableStream, fs.createWriteStream(partial));
  fs.renameSync(partial, destination);
}

/** Copies an object inside the bucket (stays private). */
export async function copyObject(fromKey: string, toKey: string): Promise<void> {
  const cfg = resolveStorageConfig();
  if (cfg.driver === "local" && cfg.localDir) {
    const src = safeLocalPath(cfg.localDir, fromKey);
    const dst = safeLocalPath(cfg.localDir, toKey);
    await fs.promises.mkdir(path.dirname(dst), { recursive: true });
    await fs.promises.copyFile(src, dst);
    return;
  }
  await activeS3Client(cfg).send(
    new CopyObjectCommand({
      Bucket: cfg.bucket,
      CopySource: `${cfg.bucket}/${encodeURI(fromKey)}`,
      Key: toKey,
    }),
  );
}

/** True when the object is in the bucket. */
export async function objectExists(key: string): Promise<boolean> {
  const cfg = resolveStorageConfig();
  try {
    if (cfg.driver === "local" && cfg.localDir) {
      const target = safeLocalPath(cfg.localDir, key);
      await fs.promises.access(target, fs.constants.R_OK);
      return true;
    }
    await activeS3Client(cfg).send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function deleteFile(key: string): Promise<void> {
  const cfg = resolveStorageConfig();
  try {
    if (cfg.driver === "local" && cfg.localDir) {
      const target = safeLocalPath(cfg.localDir, key);
      await fs.promises.rm(target, { force: true });
      return;
    }
    const command = new DeleteObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
    });
    await activeS3Client(cfg).send(command);
  } catch (error) {
    throw new Error(`Failed to delete file from S3: ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}

export async function getFileUrl(key: string, expiresIn = 3600, downloadAs?: string): Promise<string> {
  const cfg = resolveStorageConfig();
  try {
    if (cfg.driver === "local") {
      return signLocalMediaUrl(key, expiresIn, downloadAs);
    }
    const client = activeS3Client(cfg);
    const url = await getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
        ...(downloadAs
          ? {
              ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(downloadAs)}`,
              ResponseContentType: "application/octet-stream",
            }
          : {}),
      }),
      { expiresIn },
    );

    return url;
  } catch (error) {
    throw new Error(`Failed to generate file URL: ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}

export async function testS3Connection(): Promise<boolean> {
  const cfg = resolveStorageConfig();
  try {
    if (cfg.driver === "local" && cfg.localDir) {
      await fs.promises.mkdir(cfg.localDir, { recursive: true });
      return true;
    }
    const command = new HeadBucketCommand({ Bucket: cfg.bucket });
    await activeS3Client(cfg).send(command);
    return true;
  } catch (error) {
    console.error("Storage connection test failed:", error);
    return false;
  }
}

export function validateFileType(mimeType: string): boolean {
  const allowedTypes = [
    "video/mp4",
    "video/quicktime",
    "video/x-msvideo",
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/ogg",
    "audio/mp4",
  ];

  return allowedTypes.includes(mimeType);
}

export function validateFileSize(size: number): boolean {
  return size <= MAX_UPLOAD_BYTES;
}
