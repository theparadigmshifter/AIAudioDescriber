import express from "express";
import request from "supertest";
import fs from "fs";
import path from "path";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { registerLibraryRoutes } from "../routes/library";
import { errorHandler } from "../security/errors";
import { MemStorage } from "../storage";
import { UPLOAD_PIECE_BYTES } from "@shared/limits";
import { pieceLength, piecesFor } from "../routes/resumable-uploads";

// A tiny MP4 header followed by filler: enough for the first-bytes check.
const head = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from("ftypisomiso2mp41", "latin1")]);
const video = (size: number) => { const b = Buffer.alloc(size, 7); head.copy(b); return b; };

describe("resumable uploads", () => {
  const before = new Set(fs.existsSync("uploads") ? fs.readdirSync("uploads") : []);
  afterAll(() => {
    for (const f of fs.existsSync("uploads") ? fs.readdirSync("uploads") : []) if (!before.has(f)) fs.rmSync(path.join("uploads", f), { force: true, recursive: true });
  });
  const make = (opts: { user?: number } = {}) => {
    const st = new MemStorage();
    const dir = mkdtempSync(path.join(tmpdir(), "resume-"));
    const a = express();
    a.use(express.json());
    if (opts.user != null) a.use((req, _res, next) => { (req as any).session = { userId: opts.user }; next(); });
    registerLibraryRoutes(a, st, { measure: async () => 60, readClock: async () => ({ fps: 25, startTimecode: null, durationMs: 60000 }), resumeDir: dir });
    a.use(errorHandler(false));
    return { app: a, st, dir };
  };
  const send = (app: express.Application, id: string, data: Buffer, n: number) => {
    const from = n * UPLOAD_PIECE_BYTES;
    return request(app).put(`/api/uploads/${id}/pieces/${n}`).set("Content-Type", "application/octet-stream").send(data.subarray(from, from + UPLOAD_PIECE_BYTES));
  };
  const finished = async (app: express.Application, id: string) => {
    for (let i = 0; i < 100; i++) {
      const r = await request(app).get(`/api/uploads/${id}`);
      if (r.body.state === "done" || r.body.state === "failed") return r.body;
      await new Promise((ok) => setTimeout(ok, 20));
    }
    throw new Error("never finished");
  };

  it("splits a file into pieces of the shared size", () => {
    expect(piecesFor(1)).toBe(1);
    expect(piecesFor(UPLOAD_PIECE_BYTES)).toBe(1);
    expect(piecesFor(UPLOAD_PIECE_BYTES + 1)).toBe(2);
    expect(pieceLength(UPLOAD_PIECE_BYTES + 5, 1)).toBe(5);
  });

  it("takes pieces in any order, says which arrived, and makes the project from the joined file", async () => {
    const { app, st } = make();
    const data = video(UPLOAD_PIECE_BYTES * 2 + 1234);
    const start = await request(app).post("/api/uploads").send({ name: "reel.mp4", size: data.length });
    expect(start.status).toBe(201);
    expect(start.body).toMatchObject({ pieces: 3, have: [], pieceBytes: UPLOAD_PIECE_BYTES });
    const id = start.body.id;
    expect((await send(app, id, data, 2)).status).toBe(200);
    expect((await send(app, id, data, 0)).status).toBe(200);
    // Picked up again later (a dropped connection or a closed tab): the server says what it has.
    expect((await request(app).get(`/api/uploads/${id}`)).body.have).toEqual([0, 2]);
    expect((await request(app).post(`/api/uploads/${id}/finish`)).status).toBe(409);
    expect((await send(app, id, data, 1)).status).toBe(200);
    const fin = await request(app).post(`/api/uploads/${id}/finish`).field("frameRate", "24");
    expect(fin.status).toBe(202);
    const out = await finished(app, id);
    expect(out.state).toBe("done");
    const file = await st.getFile(out.result.body.id);
    expect(file).toMatchObject({ originalName: "reel.mp4", size: data.length, mimeType: "video/mp4", frameRate: "24" });
    // The working copy is the whole file, byte for byte.
    expect(Buffer.compare(fs.readFileSync(path.join("uploads", file!.fileName!)), data)).toBe(0);
  });

  it("refuses a piece of the wrong length, and a file that isn't media from its first piece", async () => {
    const { app } = make();
    const data = video(5000);
    const { body } = await request(app).post("/api/uploads").send({ name: "a.mp4", size: data.length });
    expect((await request(app).put(`/api/uploads/${body.id}/pieces/0`).set("Content-Type", "application/octet-stream").send(data.subarray(0, 4000))).status).toBe(400);
    const fake = Buffer.alloc(5000, 1);
    const r = await request(app).put(`/api/uploads/${body.id}/pieces/0`).set("Content-Type", "application/octet-stream").send(fake);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/not a supported/);
    // The session is gone: nothing more is kept for it.
    expect((await request(app).get(`/api/uploads/${body.id}`)).status).toBe(404);
  });

  it("refuses files over 2 GB before any piece is sent", async () => {
    const { app } = make();
    const r = await request(app).post("/api/uploads").send({ name: "big.mov", size: 2 * 1024 ** 3 + 1 });
    expect(r.status).toBe(413);
    expect(r.body.error).toMatch(/2 GB/);
  });

  it("hands the joined file to the same checks as a whole upload (too long is refused)", async () => {
    const st = new MemStorage();
    const a = express();
    a.use(express.json());
    registerLibraryRoutes(a, st, { measure: async () => 16 * 60, readClock: async () => ({ fps: null, startTimecode: null, durationMs: null }), resumeDir: mkdtempSync(path.join(tmpdir(), "resume-")) });
    const data = video(3000);
    const had = (await st.getFiles()).length;
    const { body } = await request(a).post("/api/uploads").send({ name: "long.mp4", size: data.length });
    await send(a, body.id, data, 0);
    await request(a).post(`/api/uploads/${body.id}/finish`);
    const out = await finished(a, body.id);
    expect(out.state).toBe("failed");
    expect(out.result).toMatchObject({ status: 400, body: { error: expect.stringMatching(/15 minutes/) } });
    expect(await st.getFiles()).toHaveLength(had);
  });

  it("shows a session only to whoever started it, and deletes sessions left a day", async () => {
    const one = make({ user: 1 });
    const { body } = await request(one.app).post("/api/uploads").send({ name: "a.mp4", size: 10 });
    const other = express();
    other.use(express.json());
    other.use((req, _res, next) => { (req as any).session = { userId: 2 }; next(); });
    registerLibraryRoutes(other, one.st, { resumeDir: one.dir });
    expect((await request(other).get(`/api/uploads/${body.id}`)).status).toBe(404);
    expect((await request(other).put(`/api/uploads/${body.id}/pieces/0`).set("Content-Type", "application/octet-stream").send(video(10))).status).toBe(404);
    expect((await request(one.app).get(`/api/uploads/${body.id}`)).status).toBe(200);
    expect((await request(one.app).get(`/api/uploads/not-an-id`)).status).toBe(404);

    const old = Date.now() / 1000 - 2 * 24 * 3600;
    fs.utimesSync(path.join(one.dir, body.id), old, old);
    await request(one.app).post("/api/uploads").send({ name: "b.mp4", size: 10 });
    expect(fs.existsSync(path.join(one.dir, body.id))).toBe(false);
  });
});
