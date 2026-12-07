/** Stem player: the voice-over track built on Refresh, its waveform, and the lane maths. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { voiceRouter } from "../routes/voice";
import { storage } from "../storage";
import { jobRunner } from "../services/job-runner";
import { registerJobHandlers } from "../services/job-handlers";
registerJobHandlers(jobRunner);
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { peaksOf, forgetStems } from "../services/ad-track";
import { readPcm16Mono } from "../services/tts/trim";
import { laneGains, duckAt, DUCK_GAIN } from "../../client/src/components/stem-player-math";

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => { (req as any).session = { userId: 1 }; next(); });
  a.use("/api", voiceRouter);
  return request(a);
}

describe("stem player", () => {
  test("peaks: one value per slice, 0–100", () => {
    const s = new Int16Array(2000); // 2 s at 1000 Hz
    s[1500] = 32767;
    expect(peaksOf(s, 1000, 2)).toEqual([0, 0, 0, 100]);
  });

  test("mute, solo and ducking", () => {
    const lane = (o = {}) => ({ muted: false, solo: false, volume: 0.8, ...o });
    expect(laneGains({ program: lane(), ad: lane() })).toEqual({ program: 0.8, ad: 0.8 });
    expect(laneGains({ program: lane({ muted: true }), ad: lane() })).toEqual({ program: 0, ad: 0.8 });
    expect(laneGains({ program: lane(), ad: lane({ solo: true }) })).toEqual({ program: 0, ad: 0.8 });
    // "Original only": the AD lane is silent, and its solo no longer silences the original.
    expect(laneGains({ program: lane(), ad: lane({ solo: true }) }, false)).toEqual({ program: 0.8, ad: 0 });
    const cues = [{ startMs: 1000, endMs: 2000 }];
    expect(duckAt(0, cues)).toBe(1);
    expect(duckAt(1500, cues)).toBe(DUCK_GAIN);
    expect(duckAt(875, cues)).toBeCloseTo((1 + DUCK_GAIN) / 2); // half-way down the ramp
  });

  test("the voice-over track is built only on Refresh", async () => {
    const f = await storage.createFile({
      filename: "stem test.mp4", originalName: "stem test.mp4", fileName: "st.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/st.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
      metadata: { duration: 8 },
    } as any);
    await forgetStems(f.id);
    expect((await app().get(`/api/script/${f.id}/ad-track/info`)).body).toMatchObject({ built: false, finalized: false, ready: false });
    expect((await app().get(`/api/script/${f.id}/ad-track.wav`)).status).toBe(404);

    const rows = (await getOrCreateScript(f.id))!;
    const slot = rows.find((r) => r.type === "ad" && r.startMs === 1000)!;
    await saveSegmentEdit(f.id, slot.id, { description: "Maya pockets the map." });

    // Refresh starts a background job; the screen follows it, then reads the info.
    const started = await app().post(`/api/script/${f.id}/ad-track`);
    expect(started.status).toBe(202);
    expect(started.body.job).toMatchObject({ kind: "ad_track", status: "queued" });
    await jobRunner.tick();
    await jobRunner.idle();
    const job = (await storage.getJob(started.body.job.id))!;
    expect(job).toMatchObject({ status: "done", progressDone: 2, progressTotal: 2 });
    const built = { body: job.result as any };
    expect(built.body.built).toBe(true);
    expect(built.body.durationMs).toBeGreaterThanOrEqual(8000); // the whole program
    expect(built.body.cues[0].startMs).toBe(1000);
    expect(built.body.peaks.length).toBeGreaterThan(0);
    expect((await app().get(`/api/script/${f.id}/ad-track/info`)).body.builtAt).toBe(built.body.builtAt);

    const wav = await app().get(`/api/script/${f.id}/ad-track.wav`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []; r.on("data", (c: Buffer) => chunks.push(c)); r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(wav.status).toBe(200);
    const pcm = readPcm16Mono(wav.body as Buffer);
    expect(pcm.samples.length / pcm.sampleRate).toBeGreaterThanOrEqual(8);
    await forgetStems(f.id);
  });
});

describe("editor video subtitles", () => {
  const lines = [
    { id: 1, startTime: 0, endTime: 5, text: "Hello there.", description: "", type: "dialog" },
    { id: 2, startTime: 5, endTime: 8, text: "", description: "Mara lights the lamp.", type: "ad" },
  ];
  test("off, dialogue only, or dialogue with descriptions", async () => {
    const { captionAt } = await import("../../client/src/lib/editor-video");
    expect(captionAt(lines, 1, "off")).toBeNull();
    expect(captionAt(lines, 1, "dialogue")).toEqual({ kind: "dialogue", text: "Hello there." });
    expect(captionAt(lines, 6, "dialogue")).toBeNull();
    expect(captionAt(lines, 6, "all")).toEqual({ kind: "ad", text: "[Mara lights the lamp.]" });
    expect(captionAt(lines, 6, "all", { "2": "Mara lights it." })).toEqual({ kind: "ad", text: "[Mara lights it.]" });
    // AD only: descriptions without the dialogue (owner, Dec 6, 2026).
    expect(captionAt(lines, 1, "ad")).toBeNull();
    expect(captionAt(lines, 6, "ad")).toEqual({ kind: "ad", text: "[Mara lights the lamp.]" });
  });
});

describe("Library sound choice", () => {
  const { soundGains } = require("../../client/src/components/stem-player-math");
  const cues = [{ startMs: 10_000, endMs: 12_000 }];
  it("original: video only", () => expect(soundGains("original", 11_000, cues)).toEqual({ video: 1, ad: 0 }));
  it("AD only: voice-over only", () => expect(soundGains("ad_only", 11_000, cues)).toEqual({ video: 0, ad: 1 }));
  it("+AD: the original dips under a line and is full between lines", () => {
    expect(soundGains("with_ad", 11_000, cues)).toEqual({ video: DUCK_GAIN, ad: 1 });
    expect(soundGains("with_ad", 30_000, cues)).toEqual({ video: 1, ad: 1 });
  });
});
