import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand, CopyObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { MAX_UPLOAD_BYTES } from "@shared/limits";

/**
 * Every object in the bucket is private: nothing is uploaded with a public
 * ACL, and the browser only ever gets short-lived presigned links.
 * Credentials come from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY when set;
 * otherwise the SDK's default chain (e.g. an IAM role when hosted on AWS).
 */
export const s3Client = new S3Client({
  region: process.env.AWS_REGION || "us-east-1",
  ...(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
    ? { credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } }
    : {}),
});

/**
 * How long a playback link works. A video player keeps using the same link
 * while you seek, so it must outlast an editing session; a new link is made
 * each time the editor loads.
 */
export const PLAYBACK_LINK_SECONDS = 6 * 60 * 60;

const BUCKET_NAME = process.env.S3_BUCKET_NAME || "ai-audio-description-uploads";

export interface UploadResult {
  key: string;
  url: string;
  size: number;
}

/** The media bucket's name (for services that hand AWS an s3:// address). */
export function bucketName(): string {
  return BUCKET_NAME;
}

/** Reads a small text object (e.g. a JSON result) into memory. */
export async function readText(key: string): Promise<string> {
  const res = await s3Client.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
  if (!res.Body) throw new Error(`S3 object ${key} has no body`);
  return await (res.Body as { transformToString(): Promise<string> }).transformToString();
}

/** True when a bucket is configured, so media can be kept in S3. */
export function s3Configured(): boolean {
  return !!process.env.S3_BUCKET_NAME?.trim();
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
  try {
    const size = fs.statSync(filePath).size;
    await s3Client.send(new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      Body: fs.createReadStream(filePath),
      ContentLength: size,
      ContentType: mimeType,
      // S3 metadata must be plain ASCII; names may hold any language.
      Metadata: { originalName: encodeURIComponent(originalName), uploadedAt: new Date().toISOString() },
    }));
    const url = await getSignedUrl(s3Client, new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key }), { expiresIn: 3600 });
    return { key, url, size };
  } catch (error) {
    throw new Error(`Failed to upload file to S3: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Downloads an object to a file on disk (streamed). */
export async function downloadToFile(key: string, destination: string): Promise<void> {
  const res = await s3Client.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
  if (!res.Body) throw new Error(`S3 object ${key} has no body`);
  const partial = `${destination}.part`;
  await pipeline(res.Body as NodeJS.ReadableStream, fs.createWriteStream(partial));
  fs.renameSync(partial, destination);
}

/** Copies an object inside the bucket (stays private). */
export async function copyObject(fromKey: string, toKey: string): Promise<void> {
  await s3Client.send(new CopyObjectCommand({ Bucket: BUCKET_NAME, CopySource: `${BUCKET_NAME}/${encodeURI(fromKey)}`, Key: toKey }));
}

/** True when the object is in the bucket. */
export async function objectExists(key: string): Promise<boolean> {
  try {
    await s3Client.send(new HeadObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function deleteFile(key: string): Promise<void> {
  try {
    const command = new DeleteObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
    });

    await s3Client.send(command);
  } catch (error) {
    throw new Error(`Failed to delete file from S3: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getFileUrl(key: string, expiresIn = 3600, downloadAs?: string): Promise<string> {
  try {
    const url = await getSignedUrl(
      s3Client,
      new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: key,
        // A download (never shown in the browser), under its own name.
        ...(downloadAs ? {
          ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(downloadAs)}`,
          ResponseContentType: "application/octet-stream",
        } : {}),
      }),
      { expiresIn }
    );

    return url;
  } catch (error) {
    throw new Error(`Failed to generate file URL: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function testS3Connection(): Promise<boolean> {
  try {
    const command = new HeadBucketCommand({ Bucket: BUCKET_NAME });
    await s3Client.send(command);
    return true;
  } catch (error) {
    console.error("S3 connection test failed:", error);
    return false;
  }
}

export function validateFileType(mimeType: string): boolean {
  const allowedTypes = [
    'video/mp4',
    'video/quicktime',
    'video/x-msvideo',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'audio/mp4',
  ];
  
  return allowedTypes.includes(mimeType);
}

export function validateFileSize(size: number): boolean {
  return size <= MAX_UPLOAD_BYTES;
}
