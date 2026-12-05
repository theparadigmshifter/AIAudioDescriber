import fs from "fs";
import os from "os";
import path from "path";

// A pretend bucket: objects kept in a Map instead of S3.
const bucket = new Map<string, Buffer>();
let failUploads = false;
jest.mock("../services/s3", () => ({
  s3Configured: () => !!process.env.S3_BUCKET_NAME,
  uploadFile: jest.fn(async (file: string, _name: string, _mime: string, key: string) => {
    if (failUploads) throw new Error("S3 is down");
    bucket.set(key, fs.readFileSync(file));
    return { key, url: "https://signed", size: 1 };
  }),
  downloadToFile: jest.fn(async (key: string, dest: string) => {
    const b = bucket.get(key);
    if (!b) throw new Error("NoSuchKey");
    fs.writeFileSync(dest, b);
  }),
  deleteFile: jest.fn(async (key: string) => { bucket.delete(key); }),
}));

import { inS3, localMediaPath, removeMedia, storeUpload } from "../services/media-store";

const mp4 = { mime: "video/mp4", ext: ".mp4", video: true, label: "MP4" };
const env = { ...process.env };
let cwd: string;
let tmp: string;

beforeEach(() => {
  bucket.clear();
  failUploads = false;
  cwd = process.cwd();
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aiad-media-"));
  process.chdir(tmp);
  process.env = { ...env, S3_BUCKET_NAME: "test-bucket", NODE_ENV: "test" };
});
afterEach(() => {
  process.chdir(cwd);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.env = { ...env };
});

const tempUpload = (data = "video bytes") => {
  const p = path.join(tmp, `multer-${Math.random()}`);
  fs.writeFileSync(p, data);
  return p;
};

it("keeps the real copy in S3 and a working copy on disk", async () => {
  const stored = await storeUpload(tempUpload(), "123-clip.mp4", mp4);
  expect(stored.s3Key).toMatch(/^uploads\/[0-9a-f-]{36}\.mp4$/);
  expect(inS3(stored.s3Key)).toBe(true);
  expect(bucket.get(stored.s3Key)?.toString()).toBe("video bytes");
  expect(fs.readFileSync("uploads/123-clip.mp4", "utf8")).toBe("video bytes");
});

it("fetches the working copy back from S3 after the server's disk was wiped", async () => {
  const stored = await storeUpload(tempUpload("abc"), "1-a.mp4", mp4);
  fs.rmSync("uploads", { recursive: true });
  const p = await localMediaPath(stored);
  expect(p).toBe(path.join("uploads", "1-a.mp4"));
  expect(fs.readFileSync(p!, "utf8")).toBe("abc");
});

it("deletes both copies", async () => {
  const stored = await storeUpload(tempUpload(), "2-b.mp4", mp4);
  await removeMedia(stored);
  expect(fs.existsSync("uploads/2-b.mp4")).toBe(false);
  expect(bucket.size).toBe(0);
});

it("production: refuses to keep media only on disk", async () => {
  process.env.NODE_ENV = "production";
  failUploads = true;
  await expect(storeUpload(tempUpload(), "3-c.mp4", mp4)).rejects.toThrow("S3 is down");
  expect(fs.existsSync("uploads/3-c.mp4")).toBe(false);
  delete process.env.S3_BUCKET_NAME;
  failUploads = false;
  await expect(storeUpload(tempUpload(), "4-d.mp4", mp4)).rejects.toThrow("S3_BUCKET_NAME");
});

it("development without S3: stays on disk, marked so no S3 link is made", async () => {
  delete process.env.S3_BUCKET_NAME;
  const stored = await storeUpload(tempUpload(), "5-e.mp4", mp4);
  expect(stored.s3Key).toBe("local/5-e.mp4");
  expect(inS3(stored.s3Key)).toBe(false);
  expect(await localMediaPath(stored)).toBe(path.join("uploads", "5-e.mp4"));
  fs.rmSync("uploads", { recursive: true });
  expect(await localMediaPath(stored)).toBeNull();
});

it("never reads or deletes outside uploads/", async () => {
  await expect(localMediaPath({ fileName: "../server/index.ts", s3Key: null })).rejects.toThrow("Invalid media file name");
  fs.writeFileSync("keep.txt", "x");
  await removeMedia({ fileName: "../keep.txt", s3Key: null });
  expect(fs.existsSync("keep.txt")).toBe(true);
});
