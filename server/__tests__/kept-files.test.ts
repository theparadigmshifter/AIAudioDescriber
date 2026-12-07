/**
 * Finished files survive a release (owner, Dec 7, 2026): the live server starts
 * on an empty disk, so the AD track, described audio and publish pack are kept
 * (S3 in production; a local folder here, never the real bucket) and brought
 * back when needed. Kept files follow the project's video.
 */
process.env.TTS_ENGINE = "silent";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import express from "express";
import request from "supertest";
import { voiceRouter } from "../routes/voice";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { adTrackFile, adTrackInfo, forgetStems, saveAdTrack } from "../services/ad-track";
import { buildDescribedAudio, describedAudioInfo, describedFile } from "../services/described-audio";
import { keptJson, keptLink } from "../services/kept-files";
import { UPLOADS_DIR } from "../services/media-store";
import { cacheDir } from "../services/cache-dir";
import { MEDIA_RETENTION } from "@shared/constants";

const WORKING = ["narratecue-stems", "narratecue-described", "narratecue-pack"];
/** What a release does to the server's disk: the working copies are gone, the kept store isn't. */
const release = () => { for (const d of WORKING) fs.rmSync(cacheDir(d), { recursive: true, force: true }); };
beforeAll(() => { for (const d of [...WORKING, "narratecue-kept"]) fs.rmSync(cacheDir(d), { recursive: true, force: true }); });

const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).session = { userId: null }; next(); });
app.use("/api", voiceRouter);

/** A short mono 24 kHz WAV, like a Kokoro track. */
function wav(ms: number): Buffer {
  const n = Math.round((24000 * ms) / 1000), data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.sin(i / 10) * 8000), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24);
  h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function project(opts: { media?: boolean; s3Key?: string | null; createdAt?: Date } = {}) {
  const name = `kept-test-${Date.now()}-${Math.round(Math.random() * 1e6)}.wav`;
  if (opts.media) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
      "anoisesrc=color=pink:amplitude=0.2:duration=8:sample_rate=48000", "-ac", "2", path.join(UPLOADS_DIR, name)]);
  }
  const f = await storage.createFile({
    filename: name, originalName: "Kept Film.mp4", fileName: name, size: 1, mimeType: "video/mp4",
    s3Key: opts.s3Key ?? null, s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
    metadata: { duration: 8 },
  } as any);
  if (opts.createdAt) await storage.updateFile(f.id, { createdAt: opts.createdAt } as any);
  return { fileId: f.id, media: path.join(UPLOADS_DIR, name) };
}

test("the AD track and its record come back after a release, byte for byte", async () => {
  const { fileId } = await project();
  const audio = wav(1500);
  const info = await saveAdTrack(fileId, audio, [{ startMs: 1000, endMs: 2500 }], new Date(), "key-1");
  release();
  expect(await adTrackInfo(fileId)).toEqual(info);
  const p = await adTrackFile(fileId);
  expect(p).not.toBeNull();
  expect(fs.readFileSync(p!).equals(audio)).toBe(true);

  // The player still streams it, with seeking.
  release();
  const res = await request(app).get(`/api/script/${fileId}/ad-track.wav`).set("Range", "bytes=0-99");
  expect(res.status).toBe(206);
});

test("deleting a project's stems deletes the kept copies too", async () => {
  const { fileId } = await project();
  await saveAdTrack(fileId, wav(500), [], new Date(), "k");
  await forgetStems(fileId);
  expect(await keptJson(fileId, "ad.json")).toBeNull();
  expect(await adTrackInfo(fileId)).toBeNull();
  expect(await adTrackFile(fileId)).toBeNull();
});

test("kept files follow the video: gone (and deleted) once the video has expired", async () => {
  const old = new Date(Date.now() - (MEDIA_RETENTION.DAYS + 2) * 24 * 60 * 60 * 1000);
  const { fileId } = await project({ s3Key: "uploads/expired-test.mp4", createdAt: old });
  await saveAdTrack(fileId, wav(500), [], new Date(), "k");
  release();
  expect(await adTrackInfo(fileId)).toBeNull();
  expect(await adTrackFile(fileId)).toBeNull();
});

test("without a bucket there are no S3 links: downloads come from the disk copy", async () => {
  const { fileId } = await project();
  expect(await keptLink(fileId, "ad.wav", "x.wav")).toBeNull();
  await saveAdTrack(fileId, wav(500), [], new Date(), "k");
  release();
  const dl = await request(app).get(`/api/script/${fileId}/ad-track.wav?download=1&link=1`);
  expect(dl.status).toBe(200);
  expect(dl.headers["content-disposition"]).toContain("Kept Film - AD voice-over only - DRAFT.wav");
});

test("described audio after a release: record and MP3 come back; the WAV is made again on request", async () => {
  const { fileId } = await project({ media: true });
  const slot = (await getOrCreateScript(fileId))!.find((r) => r.type === "ad" && r.startMs === 1000)!;
  await saveSegmentEdit(fileId, slot.id, { description: "Maya pockets the map." });
  const info = await buildDescribedAudio(fileId, null);
  release();
  expect(await describedAudioInfo(fileId)).toEqual(info);
  expect(await describedFile(fileId, "mp3")).not.toBeNull();
  expect(await describedFile(fileId, "wav")).toBeNull();

  const mp3 = await request(app).get(`/api/script/${fileId}/described-audio.mp3`);
  expect(mp3.status).toBe(200);
  const wavRes = await request(app).get(`/api/script/${fileId}/described-audio.wav`);
  expect(wavRes.status).toBe(409);
  expect(wavRes.body.code).toBe("wav_cleared");
});
