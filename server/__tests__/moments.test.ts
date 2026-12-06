/** Moments in the film (cuts, sound hits) for timing descriptions to the action. */
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import express from "express";
import request from "supertest";
import { voiceRouter } from "../routes/voice";
import { storage } from "../storage";
import { parseCuts, parseLevels, findHits, detectMoments, MOMENTS_VERSION } from "../services/moments";
import { nearbyMoments, startsOnHit, AFTER_HIT_MS } from "@shared/moments";

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => { (req as any).session = { userId: 1 }; next(); });
  a.use("/api", voiceRouter);
  return request(a);
}

describe("finding moments", () => {
  test("reads ffmpeg's output", () => {
    expect(parseCuts("x pts_time:3 y\nz pts_time:6.041 w")).toEqual([3000, 6041]);
    expect(parseLevels("RMS_level=-52.6\nRMS_level=-inf\nRMS_level=-12")).toEqual([-52.6, -120, -12]);
  });

  test("a sound hit: a sudden jump near the film's loud level, one per second; those under dialogue kept apart", () => {
    const levels = Array(200).fill(-50);
    levels[40] = -20; levels[41] = -20; // 2.0 s: a hit (and its tail, not a second hit)
    for (let i = 101; i < 130; i++) levels[i] = -40; // a voice talking
    levels[100] = -20;                  // 5.0 s: inside dialogue, a big jump: kept apart
    levels[125] = -30;                  // 6.25 s: inside dialogue, 10 dB over the voice: skipped
    levels[160] = -22;                  // 8.0 s: a hit
    for (let i = 0; i < 10; i++) levels[180 + i] = -18; // loud enough for the 95th percentile
    expect(findHits(levels, [[4500, 6500]])).toEqual({ gaps: [2000, 8000, 9000], underSpeech: [5000] });
  });

  test("finds cuts and a beep in a made clip (ffmpeg)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moments-"));
    const clip = path.join(dir, "t.mp4");
    execFileSync("ffmpeg", ["-v", "error", "-y",
      "-f", "lavfi", "-i", "testsrc=d=3:s=320x180:r=24", "-f", "lavfi", "-i", "color=red:d=3:s=320x180:r=24",
      "-f", "lavfi", "-i", "smptebars=d=3:s=320x180:r=24", "-f", "lavfi", "-i", "anoisesrc=d=9:a=0.01", "-f", "lavfi", "-i", "sine=f=800:d=0.3",
      "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v];[4:a]adelay=4500|4500,apad=whole_dur=9[b];[3:a][b]amix=inputs=2:normalize=0[a]",
      "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-c:a", "aac", clip]);
    const m = await detectMoments(clip, []);
    fs.rmSync(dir, { recursive: true, force: true });
    expect(m.cutsMs.map((t) => Math.round(t / 100) * 100)).toEqual([3000, 6000]);
    expect(m.hitsMs).toHaveLength(1);
    expect(Math.abs(m.hitsMs[0] - 4500)).toBeLessThanOrEqual(100);
    expect(m.speechHitsMs).toEqual([]);
  }, 60_000);
});

describe("moments near a line", () => {
  const m = { cutsMs: [500, 9000, 12_000, 30_000], hitsMs: [10_500, 40_000], speechHitsMs: [13_000] };
  const row = { startMs: 10_000, endMs: 14_000 };

  test("from a little before the slot to its end; a line starts just after a sound, at a cut", () => {
    expect(nearbyMoments(row, m)).toEqual([
      { kind: "cut", atMs: 9000, startMs: 9000 },
      { kind: "sound", atMs: 10_500, startMs: 10_500 + AFTER_HIT_MS },
      { kind: "cut", atMs: 12_000, startMs: 12_000 },
    ]);
    expect(nearbyMoments(row, null)).toEqual([]);
  });

  test("sounds under dialogue only when asked for", () => {
    expect(nearbyMoments(row, m, 6, { underDialogue: true }).at(-1))
      .toEqual({ kind: "sound", atMs: 13_000, startMs: 13_000 + AFTER_HIT_MS, underDialogue: true });
    expect(nearbyMoments(row, m).some((x) => x.underDialogue)).toBe(false);
  });

  test("a voice that starts on a loud sound is flagged; one placed just after it is not", () => {
    expect(startsOnHit({ startMs: 10_200 }, m)).toBe(10_500);
    expect(startsOnHit({ startMs: 10_500 + AFTER_HIT_MS }, m)).toBeNull();
  });
});

describe("moments route", () => {
  test("starts the search once, then serves what was found", async () => {
    const f = await storage.createFile({
      filename: "mom test.mp4", originalName: "mom test.mp4", fileName: "mt.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/mt.mp4", s3Url: null, status: "transcribed", processingProgress: 100, transcript: [], metadata: { duration: 9 },
    } as any);
    const first = await app().get(`/api/script/${f.id}/moments`);
    expect(first.body).toEqual({ ready: false, building: true });
    expect((await storage.listJobs(f.id, 20)).filter((j) => j.kind === "moments")).toHaveLength(1);

    await storage.updateFile(f.id, { metadata: { duration: 9, moments: { v: MOMENTS_VERSION, at: "x", cutsMs: [3000], hitsMs: [4500], speechHitsMs: [6000] } } });
    expect((await app().get(`/api/script/${f.id}/moments`)).body).toEqual({ ready: true, cutsMs: [3000], hitsMs: [4500], speechHitsMs: [6000] });
  });
});
