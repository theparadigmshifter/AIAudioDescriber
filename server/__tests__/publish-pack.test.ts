/** Publish pack (Described Classics, Phase 0): film with AD (MP4) + podcast audio movie (MP3 with chapters). */
process.env.TTS_ENGINE = "silent";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import express from "express";
import request from "supertest";
import { voiceRouter } from "../routes/voice";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { buildPublishPack, packFile, packInput, publishPackInfo, PACK_TEXT_MAX } from "../services/publish-pack";
import { UPLOADS_DIR } from "../services/media-store";
import { cacheDir } from "../services/cache-dir";

// Files left by an earlier run (same project numbers) must not count.
beforeAll(() => { for (const d of ["narratecue-kept", "narratecue-described", "narratecue-pack"]) fs.rmSync(cacheDir(d), { recursive: true, force: true }); });
import { chapterClock, chapterTitle, ffMetadata, filmChapters } from "@shared/podcast-chapters";

const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).session = { userId: null }; next(); });
app.use("/api", voiceRouter);

describe("podcast chapters", () => {
  const min = 60_000;
  test("about every 8 minutes, moved to a nearby cut, named after the first description", () => {
    const lines = [
      { startMs: 30_000, description: "A car winds up to a cemetery. Two people get out." },
      { startMs: 8.5 * min, description: "Barbra runs." },
    ];
    const ch = filmChapters(lines, [8.3 * min, 15 * min], 20 * min);
    expect(ch.map((c) => c.startMs)).toEqual([0, Math.round(8.3 * min), 15 * min]);
    expect(ch.map((c) => c.title)).toEqual(["A car winds up to a cemetery.", "Barbra runs.", "Part 3"]);
    expect(ch[2].endMs).toBe(20 * min);
  });
  test("a short film is one chapter; the last stretch is never tiny", () => {
    expect(filmChapters([], [], 5 * min)).toHaveLength(1);
    expect(filmChapters([], [], 11 * min).map((c) => c.startMs)).toEqual([0, 8 * min]);
    expect(filmChapters([], [], 0)).toEqual([]);
  });
  test("titles are the first sentence, shortened for the list only", () => {
    expect(chapterTitle("  Short one.  Then more.")).toBe("Short one.");
    const long = chapterTitle("The farmhouse door bursts open and a crowd of shadowy figures shuffles across the porch toward the light");
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("…")).toBe(true);
  });
  test("metadata file escapes FFmpeg's special characters", () => {
    const meta = ffMetadata("A=B; #1", [{ startMs: 0, endMs: 1500, title: "x\\y\nz" }]);
    expect(meta).toContain("title=A\\=B\\; \\#1");
    expect(meta).toContain("START=0\nEND=1500\ntitle=x\\\\y z");
  });
  test("chapter clock", () => {
    expect(chapterClock(83_000)).toBe("1:23");
    expect(chapterClock(3_723_000)).toBe("1:02:03");
  });
  test("job input is plain, limited text", () => {
    expect(packInput({ intro: "Hi\u0001 there ", outro: 5, title: "T" })).toEqual({ intro: "Hi  there", outro: "", title: "T" });
    expect(packInput({ intro: "x".repeat(2000) }).intro).toHaveLength(PACK_TEXT_MAX);
    expect(packInput(null)).toEqual({ intro: "", outro: "", title: "" });
  });
});

async function project(seconds = 8) {
  const name = `pack-test-${Date.now()}-${Math.round(Math.random() * 1e6)}.mp4`;
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  // The source has a chapter of its own (like the Sintel demo), which the film must not carry.
  const chapters = path.join(UPLOADS_DIR, `${name}.chapters.txt`);
  fs.writeFileSync(chapters, ";FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=8000\ntitle=Chapter 01\n");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", `testsrc=size=160x90:rate=24:duration=${seconds}`,
    "-f", "lavfi", "-i", `anoisesrc=color=pink:amplitude=0.2:duration=${seconds}:sample_rate=48000`,
    "-i", chapters, "-map", "0", "-map", "1", "-map_chapters", "2",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(UPLOADS_DIR, name)]);
  fs.rmSync(chapters, { force: true });
  const f = await storage.createFile({
    filename: name, originalName: "Night Film.mp4", fileName: name, size: 1, mimeType: "video/mp4",
    s3Key: null, s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
    metadata: { duration: seconds },
  } as any);
  const slot = (await getOrCreateScript(f.id))!.find((r) => r.type === "ad" && r.startMs === 1000)!;
  return { fileId: f.id, slotId: slot.id, media: path.join(UPLOADS_DIR, name) };
}
const probe = (file: string, what: string) => execFileSync("ffprobe", ["-v", "error", ...what.split(" "), "-of", "json", file]).toString();

test("makes the film with AD and the podcast with intro, chapters and outro", async () => {
  const { fileId, slotId, media } = await project();
  try {
    await saveSegmentEdit(fileId, slotId, { description: "Maya pockets the map." });
    const steps: Array<[number, number]> = [];
    const info = await buildPublishPack(fileId, null, { intro: "Welcome.", outro: "Thanks for listening." }, { onLine: (d, t) => { steps.push([d, t]); } });
    expect(info).toMatchObject({ built: true, pictureCopied: true, intro: true, outro: true });
    expect(steps[steps.length - 1]).toEqual([4, 4]);
    expect(info.shorts).toEqual([]); // an 8-second film is too short for shorts
    expect(info.chapters.map((c) => c.title)).toEqual(["Intro", "Maya pockets the map.", "Outro"]);

    const film = JSON.parse(probe((await packFile(fileId, "film"))!, "-show_streams -show_format -show_chapters"));
    expect(film.streams.map((s: any) => s.codec_name)).toEqual(["h264", "aac"]); // no chapter text track
    expect(film.chapters).toEqual([]); // the source's "Chapter 01" isn't carried over
    expect(Number(film.format.duration)).toBeGreaterThan(7.5);

    const pod = JSON.parse(probe((await packFile(fileId, "podcast"))!, "-show_chapters -show_format"));
    expect(pod.format.format_name).toBe("mp3");
    expect(pod.chapters.map((c: any) => c.tags.title)).toEqual(["Intro", "Maya pockets the map.", "Outro"]);
    expect(Number(pod.format.duration)).toBeGreaterThan(8 + 1.6); // film + two pauses (+ voice)
    expect(await publishPackInfo(fileId)).toEqual(info);

    // After a release (empty disk), the pack comes back from the kept copy.
    fs.rmSync(cacheDir("narratecue-pack"), { recursive: true, force: true });
    expect(await publishPackInfo(fileId)).toEqual(info);
    expect(fs.statSync((await packFile(fileId, "film"))!).size).toBe(info.filmBytes);

    // Downloads follow the final check: this test project is not finalized.
    const dl = await request(app).get(`/api/script/${fileId}/publish-pack/film`);
    expect(dl.status).toBe(409);
    expect((await request(app).post(`/api/script/${fileId}/publish-pack`).send({})).status).toBe(409);
    expect((await request(app).get(`/api/script/${fileId}/publish-pack/info`)).body).toMatchObject({ built: true, current: true });
  } finally {
    fs.rmSync(media, { force: true });
  }
}, 90_000);

test("shorts: a vertical clip with the described sound, kept past a release", async () => {
  const { fileId, slotId, media } = await project(40);
  try {
    await saveSegmentEdit(fileId, slotId, { description: "Maya pockets the map." });
    const info = await buildPublishPack(fileId, null, { title: "Night Film" });
    expect(info.shorts).toHaveLength(1);
    const [clip] = info.shorts!;
    expect(clip.endMs - clip.startMs).toBeGreaterThanOrEqual(30_000);
    const short = JSON.parse(probe((await packFile(fileId, "short-1"))!, "-show_streams -show_format -show_chapters"));
    expect(short.streams.map((s: any) => s.codec_name)).toEqual(["h264", "aac"]);
    expect([short.streams[0].width, short.streams[0].height]).toEqual([720, 1280]);
    expect(Number(short.format.duration)).toBeCloseTo((clip.endMs - clip.startMs) / 1000, 0);
    expect(short.chapters).toEqual([]);
    fs.rmSync(cacheDir("narratecue-pack"), { recursive: true, force: true });
    expect(fs.statSync((await packFile(fileId, "short-1"))!).size).toBe(clip.bytes);
    expect((await request(app).get(`/api/script/${fileId}/publish-pack/short-2`)).status).toBe(404);
  } finally {
    fs.rmSync(media, { force: true });
  }
}, 120_000);

test("no intro or outro: the podcast is the film's sound alone", async () => {
  const { fileId, slotId, media } = await project();
  try {
    await saveSegmentEdit(fileId, slotId, { description: "Maya pockets the map." });
    const info = await buildPublishPack(fileId, null, {});
    expect(info.chapters.map((c) => c.title)).toEqual(["Maya pockets the map."]);
    expect(info.intro).toBe(false);
  } finally {
    fs.rmSync(media, { force: true });
  }
}, 90_000);

test("plain answers before it's made", async () => {
  expect((await request(app).get(`/api/script/999999/publish-pack/info`)).body).toEqual({ built: false });
  expect((await request(app).get(`/api/script/999999/publish-pack/podcast`)).status).toBe(404);
  expect((await request(app).post(`/api/script/999999/publish-pack`).send({})).status).toBe(404);
});
