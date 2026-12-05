import express from "express";
import request from "supertest";
import { MEDIA_RETENTION } from "@shared/constants";
import { mediaExpiry, mediaStatus } from "@shared/media-retention";

jest.mock("../services/s3", () => ({
  getFileUrl: jest.fn(async (key: string) => `https://signed.example/${key}`),
  PLAYBACK_LINK_SECONDS: 3600,
  s3Configured: () => true,
  uploadFile: jest.fn(), downloadToFile: jest.fn(), deleteFile: jest.fn(),
}));

import { storage } from "../storage";
import { scriptRouter } from "../routes/script";

const DAY = 24 * 60 * 60 * 1000;
const uploaded = new Date("2026-01-10T15:30:00Z");
const inS3 = { s3Key: "uploads/abc.mp4", createdAt: uploaded };

describe("when the bucket deletes a video", () => {
  test("90 days after upload, at the next midnight UTC (when S3's daily run makes it due)", () => {
    expect(MEDIA_RETENTION.DAYS).toBe(90);
    // 10 Jan 15:30 + 90 days = 10 Apr 15:30, rounded up to the next midnight
    expect(mediaExpiry(uploaded).toISOString()).toBe("2026-04-11T00:00:00.000Z");
    // uploaded exactly at midnight: due exactly 90 days later
    expect(mediaExpiry(new Date("2026-01-10T00:00:00Z")).toISOString()).toBe("2026-04-10T00:00:00.000Z");
  });

  test("kept, then a warning in the last 7 days, then removed", () => {
    const at = (iso: string) => mediaStatus(inS3, new Date(iso));
    expect(at("2026-01-11T00:00:00Z")).toEqual({ state: "kept", expiresAt: "2026-04-11T00:00:00.000Z", daysLeft: 90 });
    expect(at("2026-04-03T12:00:00Z").state).toBe("kept"); // 7.5 days left -> 8
    expect(at("2026-04-04T00:00:00Z")).toMatchObject({ state: "expiring", daysLeft: 7 });
    expect(at("2026-04-10T08:00:00Z")).toMatchObject({ state: "expiring", daysLeft: 1 });
    expect(at("2026-04-11T00:00:00Z")).toMatchObject({ state: "expired", daysLeft: 0 });
    expect(at("2026-12-31T00:00:00Z")).toMatchObject({ state: "expired", daysLeft: 0 });
  });

  test("media that never reached the bucket is never deleted", () => {
    expect(mediaStatus({ s3Key: "local/clip.mp4", createdAt: uploaded }).state).toBe("local");
    expect(mediaStatus({ s3Key: null, createdAt: uploaded })).toEqual({ state: "local", expiresAt: null, daysLeft: null });
  });

  test("dates sent as text (from the API) work the same", () => {
    expect(mediaStatus({ s3Key: "uploads/a.mp4", createdAt: uploaded.toISOString() }, new Date(uploaded.getTime() + DAY)).state).toBe("kept");
  });
});

describe("the editor's script reply", () => {
  const app = express();
  app.use("/api", scriptRouter);

  async function project(daysAgo: number) {
    const f = await storage.createFile({
      filename: "clip.mp4", originalName: "clip.mp4", size: 10, mimeType: "video/mp4",
      s3Key: "uploads/abc.mp4", fileName: "1-clip.mp4",
      transcript: [{ start: 0, end: 2, text: "Hello." }],
    } as any);
    (f as any).createdAt = new Date(Date.now() - daysAgo * DAY); // MemStorage keeps the same object
    return f.id;
  }

  test("has a private playback link while the video is kept", async () => {
    const r = await request(app).get(`/api/script/${await project(10)}`);
    expect(r.status).toBe(200);
    expect(r.body.s3Url).toBe("https://signed.example/uploads/abc.mp4");
    expect(r.body.media.state).toBe("kept");
  });

  test("warns near the end, and offers no link once the video is removed", async () => {
    expect((await request(app).get(`/api/script/${await project(85)}`)).body.media.state).toBe("expiring");
    const gone = await request(app).get(`/api/script/${await project(120)}`);
    expect(gone.body.media.state).toBe("expired");
    expect(gone.body.s3Url).toBeNull();
    expect(gone.body.segments.length).toBeGreaterThan(0); // the script itself is kept
  });
});
