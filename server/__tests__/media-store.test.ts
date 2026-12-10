import fs from "fs";
import os from "os";
import path from "path";
import express from "express";
import request from "supertest";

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

import { inS3, keepThumbnail, localMediaPath, localThumbnailPath, removeMedia, removeThumbnails, serveThumbnail, storeUpload, thumbnailName } from "../services/media-store";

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
  expect(stored.s3Key).toMatch(/^uploads\/in\/[0-9a-f-]{36}\.mp4$/);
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

describe("thumbnails", () => {
  const makeThumb = (name: string, data = "jpeg bytes") => {
    fs.mkdirSync("thumbnails", { recursive: true });
    fs.writeFileSync(path.join("thumbnails", name), data);
    return `thumbnails/${name}`;
  };

  it("accepts the stored spellings of a name, refuses anything else", () => {
    expect(thumbnailName("thumbnails/speaker_4_speaker_1_12.jpg")).toBe("speaker_4_speaker_1_12.jpg");
    expect(thumbnailName("/thumbnails/a.jpg")).toBe("a.jpg");
    expect(thumbnailName("a.JPEG")).toBe("a.JPEG");
    for (const bad of ["../uploads/clip.mp4", "evil.html", ".hidden.jpg", "", null, undefined, "a b.jpg"]) expect(thumbnailName(bad)).toBeNull();
  });

  it("copies a new thumbnail to S3 and refills the working copy after an update", async () => {
    const ref = makeThumb("speaker_4_speaker_1_12.jpg");
    await keepThumbnail(ref);
    expect(bucket.get("thumbnails/speaker_4_speaker_1_12.jpg")?.toString()).toBe("jpeg bytes");

    fs.rmSync("thumbnails", { recursive: true }); // what a deploy does
    const local = await localThumbnailPath(ref);
    expect(local).toBe(path.join("thumbnails", "speaker_4_speaker_1_12.jpg"));
    expect(fs.readFileSync(local!, "utf8")).toBe("jpeg bytes");
  });

  it("missing everywhere, or a bad name, is simply not found", async () => {
    expect(await localThumbnailPath("thumbnails/never-made.jpg")).toBeNull();
    expect(await localThumbnailPath("../../server/index.ts")).toBeNull();
  });

  it("a failed S3 copy doesn't break anything; without a bucket nothing is sent", async () => {
    const ref = makeThumb("a.jpg");
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    failUploads = true;
    await expect(keepThumbnail(ref)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    failUploads = false;
    delete process.env.S3_BUCKET_NAME;
    await keepThumbnail(ref);
    expect(bucket.size).toBe(0);
    expect(await localThumbnailPath(ref)).toBe(path.join("thumbnails", "a.jpg"));
  });

  it("deleting a project's thumbnails removes both copies", async () => {
    const a = makeThumb("a.jpg"), b = makeThumb("b.jpg"), keep = makeThumb("other-project.jpg");
    for (const r of [a, b, keep]) await keepThumbnail(r);
    await removeThumbnails([a, b, b, null, "../../etc/passwd"]);
    expect(fs.existsSync(a)).toBe(false);
    expect(fs.existsSync(b)).toBe(false);
    expect([...bucket.keys()]).toEqual(["thumbnails/other-project.jpg"]);
    expect(fs.existsSync(keep)).toBe(true);
  });

  it("the /thumbnails address serves a picture even after the disk was wiped", async () => {
    await keepThumbnail(makeThumb("speaker_9_speaker_1_3.jpg", "\xff\xd8 picture"));
    fs.rmSync("thumbnails", { recursive: true });
    const app = express();
    app.get("/thumbnails/:name", serveThumbnail);
    const r = await request(app).get("/thumbnails/speaker_9_speaker_1_3.jpg");
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toBe("image/jpeg");
    expect((await request(app).get("/thumbnails/nope.jpg")).status).toBe(404);
    expect((await request(app).get("/thumbnails/..%2F..%2Fpackage.json")).status).toBe(404);
  });
});
