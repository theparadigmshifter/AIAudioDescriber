import { OVERLAP, PIECE, STRIDE, StemSplitter, piecesFor, type RunModel } from "../services/dialogue-stem/splitter";

/** A stand-in model: vocals = a share of the input, drums = the rest; bass and other silent. */
const fakeModel = (share: number): RunModel => async (planar) => {
  const out = new Float32Array(4 * 2 * PIECE);
  for (let ch = 0; ch < 2; ch++) {
    for (let i = 0; i < PIECE; i++) {
      const x = planar[ch * PIECE + i];
      out[(3 * 2 + ch) * PIECE + i] = x * share; // vocals
      out[(0 * 2 + ch) * PIECE + i] = x * (1 - share); // drums
    }
  }
  return out;
};

function signal(frames: number): Float32Array {
  const s = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) { s[i * 2] = Math.sin(i / 37); s[i * 2 + 1] = Math.cos(i / 53) * 0.5; }
  return s;
}

async function split(frames: number, share: number, chunk: number) {
  const input = signal(frames);
  const d: number[] = [], r: number[] = [];
  const sp = new StemSplitter(fakeModel(share), async (dd, rr) => { for (const v of dd) d.push(v); for (const v of rr) r.push(v); });
  for (let at = 0; at < input.length; at += chunk * 2) await sp.push(input.subarray(at, Math.min(input.length, at + chunk * 2)));
  await sp.end();
  return { input, d, r, pieces: sp.pieces };
}

describe("dialogue stem splitter", () => {
  it.each([
    [1000, 4096],
    [PIECE, 65536],
    [PIECE + 1, 100_000],
    [PIECE + STRIDE, 77_777],
    [3 * PIECE + 12_345, 44_100],
  ])("streams %i frames back whole, in the right places (chunks of %i)", async (frames, chunk) => {
    const { input, d, r, pieces } = await split(frames, 0.7, chunk);
    expect(d.length).toBe(input.length);
    expect(r.length).toBe(input.length);
    expect(pieces).toBe(piecesFor(frames));
    let worst = 0;
    for (let i = 0; i < input.length; i++) {
      worst = Math.max(worst, Math.abs(d[i] - input[i] * 0.7), Math.abs(r[i] - input[i] * 0.3));
    }
    expect(worst).toBeLessThan(1e-4);
  });

  it("counts model runs for progress", () => {
    expect(piecesFor(0)).toBe(0);
    expect(piecesFor(10)).toBe(1);
    expect(piecesFor(PIECE)).toBe(1);
    expect(piecesFor(PIECE + 1)).toBe(2);
    expect(piecesFor(PIECE + STRIDE)).toBe(2);
    expect(piecesFor(PIECE + STRIDE + 1)).toBe(3);
    expect(OVERLAP + STRIDE).toBe(PIECE);
  });
});

import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import express from "express";
import request from "supertest";
import { MemStorage, storage } from "../storage";
import { JobRunner, type JobHandler } from "../services/jobs";
import { dialogueStemHandler } from "../services/job-handlers";
import { StemError, splitDialogue, stemModelPath, stemsInfo, stemFile, forgetStems } from "../services/dialogue-stem";
import { voiceRouter } from "../routes/voice";
import { UPLOADS_DIR } from "../services/media-store";
import { cacheDir } from "../services/cache-dir";

const project = (st: MemStorage | typeof storage, name = "stem.mp4") =>
  st.createFile({ filename: name, originalName: name, fileName: name, size: 1, mimeType: "video/mp4", s3Key: `local/${name}`, status: "uploaded" } as any);

describe("dialogue split job", () => {
  it("runs in the background: never blocks other jobs, one split at a time", async () => {
    const st = new MemStorage();
    const a = await project(st, "a.mp4"), b = await project(st, "b.mp4");
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const order: string[] = [];
    const slow: JobHandler = { timeoutMs: 60_000, maxAttempts: 1, background: true, run: async ({ job }) => { order.push(`split ${job.fileId}`); await gate; return null; } };
    const quick: JobHandler = { timeoutMs: 60_000, maxAttempts: 1, run: async ({ job }) => { order.push(`quick ${job.fileId}`); return null; } };
    const runner = new JobRunner(st, { dialogue_stem: slow, ad_track: quick }, { concurrency: 1 });
    await runner.enqueue({ fileId: a.id, kind: "dialogue_stem" });
    await runner.enqueue({ fileId: b.id, kind: "dialogue_stem" });
    await runner.enqueue({ fileId: a.id, kind: "ad_track" });
    await runner.tick();
    await new Promise((r) => setTimeout(r, 50));
    expect(order).toEqual([`split ${a.id}`, `quick ${a.id}`]);
    release();
    await runner.idle();
    await runner.tick();
    await runner.idle();
    expect(order).toEqual([`split ${a.id}`, `quick ${a.id}`, `split ${b.id}`]);
  });

  it("reports the split, and shows a plain message when it can't run", async () => {
    const st = new MemStorage();
    const f = await project(st);
    const ok = new JobRunner(st, { dialogue_stem: dialogueStemHandler(async (_id, o) => { await o?.onProgress?.(3, 3); return { builtAt: "x", durationMs: 9000, tookMs: 1, engine: "htdemucs" }; }) });
    const { job } = await ok.enqueue({ fileId: f.id, kind: "dialogue_stem" });
    await ok.tick(); await ok.idle();
    expect(await st.getJob(job.id)).toMatchObject({ status: "done", progressDone: 3, result: { durationMs: 9000 } });

    const g = await project(st, "g.mp4");
    const bad = new JobRunner(st, { dialogue_stem: dialogueStemHandler(async () => { throw new StemError("The video is no longer stored"); }) });
    const { job: j2 } = await bad.enqueue({ fileId: g.id, kind: "dialogue_stem" });
    await bad.tick(); await bad.idle();
    expect(await st.getJob(j2.id)).toMatchObject({ status: "failed", error: "The video is no longer stored" });
  });
});

describe("dialogue split routes", () => {
  const app = express();
  app.use((req, _res, next) => { (req as any).session = { userId: null }; next(); });
  app.use("/api", voiceRouter);

  it("starts a split job, says when nothing is split yet, and names downloads DRAFT", async () => {
    const f = await project(storage, `route-${Date.now()}.mp4`);
    expect((await request(app).get(`/api/script/${f.id}/dialogue-stem/info`)).body).toEqual({ built: false });
    const res = await request(app).post(`/api/script/${f.id}/dialogue-stem`);
    expect(res.status).toBe(202);
    expect(res.body.job).toMatchObject({ kind: "dialogue_stem", status: "queued" });
    expect((await request(app).post(`/api/script/${f.id}/dialogue-stem`)).body.alreadyRunning).toBe(true);
    const dl = await request(app).get(`/api/script/${f.id}/dialogue-stem/dialogue.m4a`);
    expect(dl.status).toBe(404);
    expect(dl.body.error).toBe("Split the dialogue first.");
    expect((await request(app).post(`/api/script/999999/dialogue-stem`)).status).toBe(404);
  });
});

// The real model (166 MB) is fetched at build time; this runs where it's present.
const withModel = fs.existsSync(stemModelPath()) ? it : it.skip;
describe("dialogue split with the real model", () => {
  withModel("splits a short video into two kept files the length of the video", async () => {
    const name = `stem-real-${Date.now()}.mp4`;
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const media = path.join(UPLOADS_DIR, name);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=300:d=9", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=9", "-shortest", "-c:v", "libx264", "-c:a", "aac", media]);
    const f = await project(storage, name);
    const seen: number[] = [];
    try {
      const info = await splitDialogue(f.id, { onProgress: (d) => { seen.push(d); } });
      expect(info).toMatchObject({ engine: "htdemucs" });
      expect(seen[seen.length - 1]).toBe(2); // 9 s: two model runs
      expect(await stemsInfo(f.id)).toMatchObject({ durationMs: info!.durationMs });
      for (const part of ["dialogue", "me"] as const) {
        const p = await stemFile(f.id, part);
        const sec = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p!]).toString());
        expect(Math.abs(sec - 9)).toBeLessThan(0.1);
      }
    } finally {
      await forgetStems(f.id);
      fs.rmSync(media, { force: true });
      fs.rmSync(path.join(cacheDir("narratecue-dialogue"), String(f.id)), { recursive: true, force: true });
    }
  }, 120_000);
});
