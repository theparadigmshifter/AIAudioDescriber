import express from "express";
import request from "supertest";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { registerLibraryRoutes } from "../routes/library";
import { errorHandler } from "../security/errors";
import { MemStorage, storage } from "../storage";
import { getOrCreateScript } from "../services/script-store";
import { importTimedScript, type MediaClock } from "../services/script-import";
import { clockFromMedia, clockFromTyped } from "../services/project-clock";
import { fillMissingDurations } from "../services/duration";

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));
const mp4 = bytes([0, 0, 0, 0x20], "ftypisom", [0, 0, 2, 0], "isomiso2mp41", Buffer.alloc(32).toString("latin1"));
const noClock: MediaClock = { fps: null, startTimecode: null, durationMs: null };

describe("a project's clock, from the video or typed", () => {
  it("reads the video's rate and timecode, with drop-frame from the ';'", () => {
    expect(clockFromMedia({ fps: 24000 / 1001, startTimecode: "10:35:53:04", durationMs: 1000 }))
      .toEqual({ startTimecode: "10:35:53:04", frameRate: "23.976", timecodeSource: "file" });
    expect(clockFromMedia({ fps: 29, startTimecode: "00;28;09;00", durationMs: 1000 }))
      .toEqual({ startTimecode: "00;28;09;00", frameRate: "29.97df", timecodeSource: "file" });
    expect(clockFromMedia({ fps: 25, startTimecode: null, durationMs: 1000 }))
      .toEqual({ startTimecode: null, frameRate: "25", timecodeSource: "file" });
  });

  it("marks a readable file without a video rate (audio only), and skips an unreadable one", () => {
    expect(clockFromMedia({ fps: null, startTimecode: null, durationMs: 5000 })).toEqual({ startTimecode: null, frameRate: null, timecodeSource: "none" });
    expect(clockFromMedia(noClock)).toBeNull();
  });

  it("needs a frame rate for a typed timecode", () => {
    expect(clockFromTyped({ startTimecode: "10:00:00:00" })).toEqual({ ok: false, error: "Choose the video's frame rate." });
    expect(clockFromTyped({ startTimecode: "10:00:00:00" }, { frameRate: "25" })).toEqual({ ok: true, fields: { startTimecode: "10:00:00:00", frameRate: "25", timecodeSource: "set" } });
    expect(clockFromTyped({ startTimecode: "", frameRate: "24" })).toEqual({ ok: true, fields: { startTimecode: null, frameRate: "24", timecodeSource: "set" } });
  });
});

describe("project timecode in the library routes", () => {
  const before = new Set(fs.existsSync("uploads") ? fs.readdirSync("uploads") : []);
  afterAll(() => {
    for (const f of fs.existsSync("uploads") ? fs.readdirSync("uploads") : []) if (!before.has(f)) fs.rmSync(path.join("uploads", f), { force: true, recursive: true });
  });
  const app = (st: MemStorage, clock: MediaClock = noClock) => {
    const a = express();
    a.use(express.json());
    registerLibraryRoutes(a, st, { measure: async () => 60, readClock: async () => clock });
    a.use(errorHandler(false));
    return a;
  };

  it("saves the clock read from the video on upload", async () => {
    const st = new MemStorage();
    const r = await request(app(st, { fps: 24000 / 1001, startTimecode: "01:00:00:00", durationMs: 60000 }))
      .post("/api/library/upload").attach("file", mp4, { filename: "reel.mp4" });
    expect(r.status).toBe(200);
    expect(await st.getFile(r.body.id)).toMatchObject({ startTimecode: "01:00:00:00", frameRate: "23.976", timecodeSource: "file" });
  });

  it("lets a typed rate and timecode win over the file's", async () => {
    const st = new MemStorage();
    const r = await request(app(st, { fps: 25, startTimecode: null, durationMs: 60000 }))
      .post("/api/library/upload").field("frameRate", "29.97df").field("startTimecode", "00:28:09:00")
      .attach("file", mp4, { filename: "show.mp4" });
    expect(r.status).toBe(200);
    expect(await st.getFile(r.body.id)).toMatchObject({ startTimecode: "00;28;09;00", frameRate: "29.97df", timecodeSource: "set" });
  });

  it("refuses an upload whose typed timecode doesn't exist at the rate", async () => {
    const r = await request(app(new MemStorage()))
      .post("/api/library/upload").field("frameRate", "29.97df").field("startTimecode", "00:01:00:00")
      .attach("file", mp4, { filename: "show.mp4" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Drop-frame/);
  });

  it("sets the clock on a project later, without moving any line", async () => {
    const st = new MemStorage();
    const f = await st.createFile({ filename: "a.mp4", originalName: "a.mp4", fileName: "a.mp4", size: 1, mimeType: "video/mp4", s3Key: "local/a.mp4", status: "uploaded" } as any);
    const ok = await request(app(st)).patch(`/api/files/${f.id}/timecode`).send({ startTimecode: "10355304", frameRate: "23.976" });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ startTimecode: "10:35:53:04", frameRate: "23.976", timecodeSource: "set" });

    const noRate = await request(app(new MemStorage())).patch(`/api/files/${f.id}/timecode`).send({ startTimecode: "10:00:00:00" });
    expect(noRate.status).toBe(404); // another storage: no such project

    const bad = await request(app(st)).patch(`/api/files/${f.id}/timecode`).send({ startTimecode: "00:00:00:24", frameRate: "24" });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/00 to 23/);
    // The rate already saved is kept when only the timecode is sent.
    const tcOnly = await request(app(st)).patch(`/api/files/${f.id}/timecode`).send({ startTimecode: "11:00:00:00" });
    expect(tcOnly.body).toMatchObject({ startTimecode: "11:00:00:00", frameRate: "23.976" });
  });

  it("refuses a timecode without any frame rate", async () => {
    const st = new MemStorage();
    const f = await st.createFile({ filename: "b.mp4", originalName: "b.mp4", fileName: "b.mp4", size: 1, mimeType: "video/mp4", s3Key: "local/b.mp4", status: "uploaded" } as any);
    const r = await request(app(st)).patch(`/api/files/${f.id}/timecode`).send({ startTimecode: "10:00:00:00" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/frame rate/);
  });
});

describe("a script placed by the project's timecode", () => {
  const SRT = "1\n01:00:02,000 --> 01:00:04,000\nANA: Hello there.\n\n2\n01:00:10,000 --> 01:00:12,000\nBye.\n";

  it("uses the project timecode before the video's own", async () => {
    const f = await storage.createFile({
      filename: "p.mp4", originalName: "p.mp4", fileName: "p.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/p.mp4", s3Url: null, status: "transcribed", processingProgress: 100, metadata: { duration: 60 },
      startTimecode: "01:00:00:00", frameRate: "25", timecodeSource: "set",
    } as any);
    await getOrCreateScript(f.id);
    const out = await importTimedScript(f.id, SRT, { clock: async () => ({ fps: 25, startTimecode: "00:00:00:00", durationMs: 60000 }) });
    expect(out).toMatchObject({ ok: true, lines: 2, offsetFrom: "project" });
    const dialog = (await getOrCreateScript(f.id))!.filter((r) => r.type === "dialog");
    expect(dialog[0].startMs).toBe(2000);
    expect(dialog[1].startMs).toBe(10000);
  });
});

test("projects from before project timecode get their clock read once", async () => {
  let clip: string;
  try {
    clip = path.join(mkdtempSync(path.join(tmpdir(), "tc-")), "c.mov");
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=blue:s=160x90:d=1:r=25", "-timecode", "10:00:00:00", "-pix_fmt", "yuv420p", clip]);
  } catch {
    return; // no ffmpeg here
  }
  const f = await storage.createFile({
    filename: "old.mov", originalName: "old.mov", fileName: "old.mov", size: 1, mimeType: "video/quicktime",
    s3Key: "uploads/old.mov", s3Url: null, status: "transcribed", processingProgress: 100, metadata: { duration: 1 },
  } as any);
  fillMissingDurations(storage, [f], async () => clip);
  for (let i = 0; i < 50 && !(await storage.getFile(f.id))!.timecodeSource; i++) await new Promise((r) => setTimeout(r, 100));
  expect(await storage.getFile(f.id)).toMatchObject({ startTimecode: "10:00:00:00", frameRate: "25", timecodeSource: "file" });
}, 20_000);
