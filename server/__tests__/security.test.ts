import express from "express";
import request from "supertest";
import fs from "fs";
import os from "os";
import path from "path";
import { checkScriptFile, identifyMedia, safeFileName, MAX_SCRIPT_BYTES } from "../security/uploads";
import { errorHandler, hideServerErrors, SERVER_ERROR } from "../security/errors";
import { bucketOrigins, securityHeaders } from "../security/headers";
import { registerLibraryRoutes } from "../routes/library";
import { MemStorage } from "../storage";

// nanoid ships only as an ES module, which this Jest setup does not load.
jest.mock("nanoid", () => ({ nanoid: () => "test-id" }));
// Never touch the real bucket from tests: keep "S3" copies on disk only.
jest.mock("../services/s3", () => ({
  s3Configured: () => false,
  uploadFile: jest.fn(),
  downloadToFile: jest.fn(),
  deleteFile: jest.fn(),
  getFileUrl: jest.fn(),
}));

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));

describe("identifyMedia: what a file really is, from its first bytes", () => {
  it.each([
    ["MP4", bytes([0, 0, 0, 0x20], "ftypisom", [0, 0, 2, 0]), "video/mp4"],
    ["MOV", bytes([0, 0, 0, 0x14], "ftypqt  "), "video/quicktime"],
    ["M4A", bytes([0, 0, 0, 0x20], "ftypM4A "), "audio/mp4"],
    ["WAV", bytes("RIFF", [0, 0, 0, 0], "WAVEfmt "), "audio/wav"],
    ["AVI", bytes("RIFF", [0, 0, 0, 0], "AVI LIST"), "video/x-msvideo"],
    ["MP3 with tag", bytes("ID3", [4, 0, 0]), "audio/mpeg"],
    ["MP3 frame", bytes([0xff, 0xfb, 0x90, 0x00]), "audio/mpeg"],
    ["OGG", bytes("OggS", [0, 2]), "audio/ogg"],
  ])("recognises %s", (_name, head, mime) => {
    expect(identifyMedia(head)?.mime).toBe(mime);
  });

  it.each([
    ["a web page", bytes("<!DOCTYPE html><script>alert(1)</script>")],
    ["a program", bytes("MZ", [0x90, 0, 3, 0, 0, 0])],
    ["a zip", bytes("PK", [3, 4, 20, 0])],
    ["AAC (not MP3)", bytes([0xff, 0xf1, 0x50, 0x80])],
    ["another RIFF file", bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 ")],
    ["an empty file", Buffer.alloc(0)],
  ])("refuses %s", (_name, head) => {
    expect(identifyMedia(head)).toBeNull();
  });
});

describe("safeFileName", () => {
  it.each([
    ["../../server/index.ts", "index.ts"],
    ["..\\..\\windows\\evil.mp4", "evil.mp4"],
    ["My Film (final).MOV", "My Film (final).mov"],
    ["café – scène 1.mp4", "café _ scène 1.mp4"],
    ["<script>.mp4", "_script_.mp4"],
    ["...hidden.mp4", "hidden.mp4"],
    ["", "upload"],
    ["..", "upload"],
    ["clip.mp4\u0000.exe", "clip.mp4_.exe"],
  ])("%j becomes %j", (input, out) => {
    expect(safeFileName(input)).toBe(out);
  });

  it("never contains a folder and stays short", () => {
    const name = safeFileName("a/".repeat(50) + "x".repeat(500) + ".mp4");
    expect(name).not.toMatch(/[\\/]/);
    expect(name.length).toBeLessThanOrEqual(110);
    expect(name.endsWith(".mp4")).toBe(true);
  });
});

describe("checkScriptFile", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiad-script-"));
  const write = (name: string, data: Buffer | string) => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, data);
    return p;
  };
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("accepts UTF-8 text exactly as written, without the byte-order mark", () => {
    const r = checkScriptFile(write("a.srt", "﻿1\n00:00:01,000 --> 00:00:02,500\nOlá — “quoted”\n"));
    expect(r).toEqual({ ok: true, text: "1\n00:00:01,000 --> 00:00:02,500\nOlá — “quoted”\n" });
  });
  it("refuses binary files", () => {
    expect(checkScriptFile(write("b.txt", bytes("PK", [3, 4, 0, 0]))).ok).toBe(false);
  });
  it("refuses text that is not UTF-8", () => {
    expect(checkScriptFile(write("c.txt", bytes("caf", [0xe9], " noir"))).ok).toBe(false);
  });
  it("refuses very large scripts", () => {
    expect(checkScriptFile(write("d.txt", Buffer.alloc(MAX_SCRIPT_BYTES + 1, 0x61))).ok).toBe(false);
  });
});

describe("error replies", () => {
  const app = (hide: boolean) => {
    const a = express();
    a.use(hideServerErrors(hide));
    a.use(express.json());
    a.get("/boom", (_req, res) => res.status(500).json({ error: "connect ECONNREFUSED 10.0.0.5:5432", details: "at Pool.connect (/app/node_modules/pg)", connected: false }));
    a.get("/bad", (_req, res) => res.status(400).json({ error: "No file uploaded" }));
    a.get("/throw", () => { throw new Error("secret internals"); });
    a.get("/big", (_req, _res, next) => next(Object.assign(new Error("File too large"), { code: "LIMIT_FILE_SIZE" })));
    a.post("/json", (req, res) => res.json(req.body));
    a.use(errorHandler(!hide));
    return a;
  };
  const quiet = () => jest.spyOn(console, "error").mockImplementation(() => undefined);

  it("hides server failures behind a plain message and a reference", async () => {
    const spy = quiet();
    const r = await request(app(true)).get("/boom");
    spy.mockRestore();
    expect(r.status).toBe(500);
    expect(r.body).toEqual({ connected: false, error: SERVER_ERROR, ref: expect.stringMatching(/^[0-9a-f]{8}$/) });
    expect(JSON.stringify(r.body)).not.toMatch(/ECONNREFUSED|node_modules/);
  });
  it("keeps messages about the request itself", async () => {
    expect((await request(app(true)).get("/bad")).body).toEqual({ error: "No file uploaded" });
  });
  it("answers thrown errors without internals, and keeps running", async () => {
    const spy = quiet();
    const a = app(true);
    const r = await request(a).get("/throw");
    expect(r.status).toBe(500);
    expect(r.body.error).toBe(SERVER_ERROR);
    expect(JSON.stringify(r.body)).not.toContain("secret internals");
    expect((await request(a).get("/bad")).status).toBe(400);
    spy.mockRestore();
  });
  it("shows full errors when hiding is off (development)", async () => {
    const spy = quiet();
    expect((await request(app(false)).get("/throw")).body.error).toBe("secret internals");
    spy.mockRestore();
  });
  it("explains upload and request problems users can fix", async () => {
    expect((await request(app(true)).get("/big")).status).toBe(413);
    const r = await request(app(true)).post("/json").set("Content-Type", "application/json").send("{not json");
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("That request was not valid JSON.");
  });
});

describe("security headers", () => {
  it("in production: content policy allows media only from here and the bucket", async () => {
    const a = express();
    securityHeaders(a, true);
    a.get("/", (_req, res) => res.send("ok"));
    const r = await request(a).get("/");
    const csp = r.headers["content-security-policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    for (const origin of bucketOrigins()) expect(csp).toContain(origin);
    expect(r.headers["x-frame-options"]).toBe("DENY");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["strict-transport-security"]).toContain("max-age=31536000");
    expect(r.headers["x-powered-by"]).toBeUndefined();
  });
  it("in development: no content policy (Vite's live reload needs inline scripts)", async () => {
    const a = express();
    securityHeaders(a, false);
    a.get("/", (_req, res) => res.send("ok"));
    const r = await request(a).get("/");
    expect(r.headers["content-security-policy"]).toBeUndefined();
    expect(r.headers["x-powered-by"]).toBeUndefined();
  });
  it("names both spellings of the bucket's address", () => {
    expect(bucketOrigins("my-bucket", "us-east-2")).toEqual(["https://my-bucket.s3.us-east-2.amazonaws.com", "https://my-bucket.s3.amazonaws.com"]);
    expect(bucketOrigins("", "us-east-2")).toEqual([]);
  });
});

describe("library upload route", () => {
  const before = new Set(fs.existsSync("uploads") ? fs.readdirSync("uploads") : []);
  afterAll(() => {
    for (const f of fs.existsSync("uploads") ? fs.readdirSync("uploads") : []) if (!before.has(f)) fs.rmSync(path.join("uploads", f), { force: true, recursive: true });
  });
  const app = (opts: { seconds?: number | null; storage?: MemStorage; userId?: number } = {}) => {
    const a = express();
    a.use(express.json());
    if (opts.userId) a.use((req, _res, next) => { (req as any).session = { userId: opts.userId, username: "ana" }; next(); });
    registerLibraryRoutes(a, opts.storage ?? new MemStorage(), { measure: async () => (opts.seconds === undefined ? 60 : opts.seconds) });
    a.use(errorHandler(false));
    return a;
  };
  const mp4 = bytes([0, 0, 0, 0x20], "ftypisom", [0, 0, 2, 0], "isomiso2mp41", Buffer.alloc(32).toString("latin1"));

  it("refuses a web page dressed up as a video", async () => {
    const r = await request(app()).post("/api/library/upload")
      .attach("file", Buffer.from("<html><script>steal()</script></html>"), { filename: "trailer.mp4", contentType: "video/mp4" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/not a supported/);
  });

  it("stores a real video under a safe name, with its real type", async () => {
    const r = await request(app()).post("/api/library/upload")
      .attach("file", mp4, { filename: "../../server/evil.mp4", contentType: "text/html" });
    expect(r.status).toBe(200);
    expect(r.body.fileName).toMatch(/^\d+-evil\.mp4$/);
    expect(r.body.originalName).toBe("evil.mp4");
    expect(r.body.mimeType).toBe("video/mp4");
    expect(fs.existsSync(path.join("uploads", r.body.fileName))).toBe(true);
    expect(fs.existsSync(path.join("server", "evil.mp4"))).toBe(false);
  });

  it("refuses a video longer than 15 minutes, even sent straight to the API", async () => {
    const r = await request(app({ seconds: 15 * 60 + 30 })).post("/api/library/upload").attach("file", mp4, { filename: "long.mp4" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/longer than 15 minutes/);
  });

  it("refuses a file whose length can't be read", async () => {
    const r = await request(app({ seconds: null })).post("/api/library/upload").attach("file", mp4, { filename: "odd.mp4" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/couldn't read this file's length/);
  });

  it("refuses an upload that would go over the person's 5 GB", async () => {
    const storage = new MemStorage();
    await storage.createFile({ filename: "big.mp4", originalName: "big.mp4", fileName: "big.mp4", size: 5 * 1024 ** 3 - 10, mimeType: "video/mp4", s3Key: "local/big.mp4", status: "uploaded", ownerId: 42 } as any);
    const r = await request(app({ storage, userId: 42 })).post("/api/library/upload").attach("file", mp4, { filename: "more.mp4" });
    expect(r.status).toBe(413);
    expect(r.body.error).toMatch(/5 GB/);
    // Someone else's files don't count against this person.
    const other = await request(app({ storage, userId: 7 })).post("/api/library/upload").attach("file", mp4, { filename: "more.mp4" });
    expect(other.status).toBe(200);
  });

  it("refuses a binary file sent as the script", async () => {
    const r = await request(app()).post("/api/library/upload")
      .attach("file", mp4, { filename: "clip.mp4" })
      .attach("scriptFile", bytes("PK", [3, 4, 0, 0, 0]), { filename: "script.srt" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/plain text/);
  });
});
