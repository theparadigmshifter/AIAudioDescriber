/** "Voice-over for mixing": the zip of description audio for a manual mix. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { inflateRawSync } from "zlib";
import { voiceRouter } from "../routes/voice";
import { reviewRouter } from "../routes/review";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { placeLines, clockMs } from "../services/vo-package";
import { pcm16Wav } from "../services/tts/wav";
import { readPcm16Mono } from "../services/tts/trim";

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => { (req as any).session = { userId: 1 }; next(); });
  a.use("/api", voiceRouter, reviewRouter);
  return request(a);
}

/** The files in a zip made by buildZip: name → contents. */
function unzip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const method = buf.readUInt16LE(p + 8), size = buf.readUInt32LE(p + 18), nameLen = buf.readUInt16LE(p + 26), extra = buf.readUInt16LE(p + 28);
    const name = buf.toString("utf8", p + 30, p + 30 + nameLen);
    const data = buf.subarray(p + 30 + nameLen + extra, p + 30 + nameLen + extra + size);
    out.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    p += 30 + nameLen + extra + size;
  }
  return out;
}

describe("voice-over for mixing", () => {
  test("lines are placed at their start times on one track", () => {
    const beep = pcm16Wav(new Float32Array(100).fill(0.5), 1000); // 100 ms at 1 kHz
    const track = placeLines([{ startMs: 250, wav: beep }, { startMs: 1000, wav: beep }], 2000)!;
    const { samples, sampleRate } = readPcm16Mono(track.wav);
    expect(sampleRate).toBe(1000);
    expect(samples.length).toBe(2000); // as long as the program
    expect(samples[249]).toBe(0);
    expect(samples[250]).toBeGreaterThan(0);
    expect(samples[350]).toBe(0);
    expect(samples[1000]).toBeGreaterThan(0);
  });

  test("clock format", () => {
    expect(clockMs(3_723_045)).toBe("01:02:03.045");
  });

  test("the zip has the full track, each line, a cue sheet and a readme", async () => {
    const f = await storage.createFile({
      filename: "mix test.mp4", originalName: "mix test.mp4", fileName: "m.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/m.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
      metadata: { duration: 8 },
    } as any);
    const rows = (await getOrCreateScript(f.id))!;
    const slot = rows.find((r) => r.type === "ad" && r.startMs === 1000)!;
    await saveSegmentEdit(f.id, slot.id, { description: "Maya pockets the map." });

    const res = await app().get(`/api/script/${f.id}/vo-package`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []; r.on("data", (c: Buffer) => chunks.push(c)); r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/mix_test_AD_voice-over - DRAFT\.zip/);
    const files = unzip(res.body as Buffer);
    expect([...files.keys()]).toEqual(expect.arrayContaining(["mix_test_AD_full-track.wav", "lines/001_00-00-01-000.wav", "cue-sheet.csv", "README.txt"]));
    const full = readPcm16Mono(files.get("mix_test_AD_full-track.wav")!);
    expect(Math.round((full.samples.length / full.sampleRate) * 1000)).toBeGreaterThanOrEqual(8000); // the whole program
    const csv = files.get("cue-sheet.csv")!.toString("utf8");
    expect(csv).toContain("00:00:01.000");
    expect(csv).toContain("voiced for this download");
    expect(csv).toContain("Maya pockets the map.");
    expect(files.get("README.txt")!.toString("utf8")).toMatch(/not locked/);

    const skip = await app().get(`/api/script/${f.id}/vo-package?missing=skip`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []; r.on("data", (c: Buffer) => chunks.push(c)); r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(unzip(skip.body as Buffer).get("cue-sheet.csv")!.toString("utf8")).toContain("no audio");
  });
});
