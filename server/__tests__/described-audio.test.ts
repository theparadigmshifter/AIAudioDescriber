/** PR 3: described audio for YouTube (programme + descriptions, mixed), and the downloads. */
process.env.TTS_ENGINE = "silent";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import express from "express";
import request from "supertest";
import { voiceRouter } from "../routes/voice";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { buildDescribedAudio, describedAudioInfo, describedFile, downloadName } from "../services/described-audio";
import { UPLOADS_DIR } from "../services/media-store";
import { cacheDir } from "../services/cache-dir";

// Files left by an earlier run (same project numbers) must not count.
beforeAll(() => { for (const d of ["narratecue-kept", "narratecue-described"]) fs.rmSync(cacheDir(d), { recursive: true, force: true }); });

const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).session = { userId: null }; next(); });
app.use("/api", voiceRouter);

async function project(withMedia: boolean) {
  const name = `described-test-${Date.now()}-${Math.round(Math.random() * 1e6)}.wav`;
  if (withMedia) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
      "anoisesrc=color=pink:amplitude=0.2:duration=8:sample_rate=48000", "-ac", "2", path.join(UPLOADS_DIR, name)]);
  }
  const f = await storage.createFile({
    filename: name, originalName: "My Film: cut 2.mp4", fileName: name, size: 1, mimeType: "video/mp4",
    s3Key: null, s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
    metadata: { duration: 8 },
  } as any);
  const slot = (await getOrCreateScript(f.id))!.find((r) => r.type === "ad" && r.startMs === 1000)!;
  return { fileId: f.id, slotId: slot.id, media: path.join(UPLOADS_DIR, name) };
}

const probe = (file: string) => execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_name,channels",
  "-of", "default=nw=1", file]).toString();

test("mixes the programme with the descriptions at the web level, full length, as WAV and MP3", async () => {
  const { fileId, slotId, media } = await project(true);
  try {
    await saveSegmentEdit(fileId, slotId, { description: "Maya pockets the map." });
    const steps: Array<[number, number]> = [];
    const info = await buildDescribedAudio(fileId, null, { onLine: (d, t) => { steps.push([d, t]); } });
    expect(info).toMatchObject({ built: true, durationMs: 8000, lines: 1 });
    expect(info.loudness.lufs).toBeGreaterThan(-15.5);
    expect(info.loudness.lufs).toBeLessThan(-12.5);
    expect(steps[steps.length - 1][0]).toBe(steps[steps.length - 1][1]); // ends at 100%
    const wav = (await describedFile(fileId, "wav"))!, mp3 = (await describedFile(fileId, "mp3"))!;
    expect(probe(wav)).toMatch(/channels=2[\s\S]*duration=8\.0/);
    expect(probe(mp3)).toMatch(/codec_name=mp3/);
    expect(await describedAudioInfo(fileId)).toEqual(info);

    const dl = await request(app).get(`/api/script/${fileId}/described-audio.mp3`);
    expect(dl.status).toBe(200);
    expect(dl.headers["content-disposition"]).toContain('My Film cut 2 - described audio - DRAFT.mp3');
  } finally {
    fs.rmSync(media, { force: true });
  }
}, 60_000);

test("plain reasons when it can't be made", async () => {
  const gone = await project(false);
  await expect(buildDescribedAudio(gone.fileId, null)).rejects.toThrow(/no longer stored/);
  const empty = await project(true);
  try {
    await expect(buildDescribedAudio(empty.fileId, null)).rejects.toThrow(/No description line has words/);
  } finally {
    fs.rmSync(empty.media, { force: true });
  }
  expect((await request(app).get(`/api/script/${gone.fileId}/described-audio.wav`)).status).toBe(404);
  expect((await request(app).get(`/api/script/${gone.fileId}/described-audio/info`)).body).toEqual({ built: false });
});

test("download names keep the video's name without its extension or unsafe characters", () => {
  expect(downloadName({ originalName: "a/b:c.mov" }, "described audio", "wav")).toBe("a b c - described audio.wav");
  expect(downloadName({}, "AD voice-over only", "wav")).toBe("project - AD voice-over only.wav");
});
