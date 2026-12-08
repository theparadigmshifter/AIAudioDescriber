/**
 * Resumable uploads (roadmap P1b, owner's go Dec 8, 2026): a video comes up in
 * pieces of UPLOAD_PIECE_BYTES, so a dropped connection or a closed laptop
 * only loses the piece that was on its way. Pieces go through our server
 * (owner's choice), kept on its disk until the last one arrives; then they are
 * joined and handed to the same checks as a whole upload (acceptMedia), which
 * keeps the file in the private bucket.
 *
 *   POST /api/uploads                 { name, size }  -> { id, pieceBytes, pieces, have }
 *   GET  /api/uploads/:id                              -> { ..., have, state, result? }
 *   PUT  /api/uploads/:id/pieces/:n   (raw bytes)     -> { have }
 *   POST /api/uploads/:id/finish      (form: scriptFile?, frameRate?, startTimecode?) -> 202
 *
 * A session lives in its own folder (meta.json and one file per piece). Only
 * whoever started it can see or add to it. Sessions left alone for a day are
 * deleted. The app runs as one server (deploy/aws/create-service.sh,
 * maxTaskCount=1), so its disk is the one place pieces arrive; an update of the
 * app while a person is uploading loses the pieces, and the upload starts again.
 */
import express, { type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { pipeline } from "stream/promises";
import { MAX_UPLOAD_BYTES, STORAGE_ALLOWANCE_BYTES, UPLOAD_PIECE_BYTES, storageUsedBy } from "@shared/limits";
import { identifyMedia, MAX_SCRIPT_BYTES, MEDIA_TYPES_TEXT, safeFileName, uploader, discardUpload } from "../security/uploads";
import { viewerOf } from "../auth/project-access";
import type { IStorage } from "../storage";

type Viewer = ReturnType<typeof viewerOf>;
type Incoming = { path: string; size: number; originalname: string };
type Outcome = { status: number; body: Record<string, unknown> };

export interface ResumableOptions {
  accept: (file: Incoming, script: Incoming | undefined, fields: { frameRate?: unknown; startTimecode?: unknown }, viewer: Viewer, ownerId: number | null) => Promise<Outcome>;
  storage: IStorage;
  /** Where sessions are kept (tests use a temporary folder). */
  dir?: string;
  /** Sessions untouched this long are deleted. */
  keepMs?: number;
}

interface Meta {
  id: string;
  userId: number | null;
  name: string;
  size: number;
  pieces: number;
  createdAt: string;
  state: "sending" | "finishing" | "done" | "failed";
  /** What the finished upload answered (the new project, or why it was refused). */
  result?: Outcome;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export const piecesFor = (size: number) => Math.max(1, Math.ceil(size / UPLOAD_PIECE_BYTES));
/** How many bytes piece n must hold. */
export const pieceLength = (size: number, n: number) => Math.min(UPLOAD_PIECE_BYTES, size - n * UPLOAD_PIECE_BYTES);

export function registerResumableUploads(app: express.Application, opts: ResumableOptions) {
  const root = opts.dir ?? "uploads-resume";
  const keepMs = opts.keepMs ?? DAY_MS;
  const folder = (id: string) => path.join(root, id);
  const metaPath = (id: string) => path.join(folder(id), "meta.json");
  const piecePath = (id: string, n: number) => path.join(folder(id), `${n}.piece`);
  const userOf = (req: Request) => (req.session?.userId ?? null) as number | null;

  const readMeta = (id: string): Meta | null => {
    try { return JSON.parse(fs.readFileSync(metaPath(id), "utf8")) as Meta; } catch { return null; }
  };
  const writeMeta = (m: Meta) => {
    const tmp = `${metaPath(m.id)}.${randomUUID()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(m));
    fs.renameSync(tmp, metaPath(m.id));
  };
  const have = (m: Meta): number[] => {
    const out: number[] = [];
    for (let n = 0; n < m.pieces; n++) if (fs.existsSync(piecePath(m.id, n))) out.push(n);
    return out;
  };
  const drop = (id: string) => fs.rmSync(folder(id), { recursive: true, force: true });
  /** The session, if it exists and belongs to whoever is asking (anyone else gets "not found"). */
  const sessionFor = (req: Request, res: Response): Meta | null => {
    const id = String(req.params.id ?? "");
    const m = ID.test(id) ? readMeta(id) : null;
    if (!m || m.userId !== userOf(req)) {
      res.status(404).json({ error: "This upload is no longer on the server. Start it again." });
      return null;
    }
    return m;
  };
  const view = (m: Meta) => ({ id: m.id, pieceBytes: UPLOAD_PIECE_BYTES, pieces: m.pieces, have: have(m), state: m.state, ...(m.result ? { result: m.result } : {}) });

  /** Deletes sessions nobody has added to for keepMs. */
  const sweep = () => {
    if (!fs.existsSync(root)) return;
    const now = Date.now();
    for (const id of fs.readdirSync(root)) {
      if (!ID.test(id)) continue;
      try { if (now - fs.statSync(folder(id)).mtimeMs > keepMs) drop(id); } catch { /* already gone */ }
    }
  };

  app.post("/api/uploads", async (req: Request, res: Response) => {
    const name = typeof req.body?.name === "string" ? req.body.name : "";
    const size = Number(req.body?.size);
    if (!name.trim() || !Number.isSafeInteger(size) || size <= 0) return res.status(400).json({ error: "Upload failed." });
    if (size > MAX_UPLOAD_BYTES) return res.status(413).json({ error: "This file is larger than 2 GB. Export it smaller (for example H.264 MP4) and try again." });
    const viewer = viewerOf(req);
    if (viewer && storageUsedBy(await opts.storage.getFiles(), viewer) + size > STORAGE_ALLOWANCE_BYTES) {
      return res.status(413).json({ error: "This would go over your 5 GB of storage. Delete a project you no longer need, then try again." });
    }
    sweep();
    const m: Meta = { id: randomUUID(), userId: userOf(req), name: safeFileName(name), size, pieces: piecesFor(size), createdAt: new Date().toISOString(), state: "sending" };
    fs.mkdirSync(folder(m.id), { recursive: true });
    writeMeta(m);
    res.status(201).json(view(m));
  });

  app.get("/api/uploads/:id", (req: Request, res: Response) => {
    const m = sessionFor(req, res);
    if (m) res.json(view(m));
  });

  app.put("/api/uploads/:id/pieces/:n", express.raw({ type: () => true, limit: UPLOAD_PIECE_BYTES + 1 }), (req: Request, res: Response) => {
    const m = sessionFor(req, res);
    if (!m) return;
    if (m.state !== "sending") return res.status(409).json({ error: "This upload is already complete." });
    const n = Number(req.params.n);
    if (!Number.isInteger(n) || n < 0 || n >= m.pieces) return res.status(400).json({ error: "Upload failed." });
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (body.length !== pieceLength(m.size, n)) return res.status(400).json({ error: "A piece of the upload arrived incomplete. Try again." });
    // The first bytes say what the file really is: refuse a non-media file now, not after 2 GB.
    if (n === 0 && !identifyMedia(body.subarray(0, 64))) {
      drop(m.id);
      return res.status(400).json({ error: `That file is not a supported ${MEDIA_TYPES_TEXT} file.` });
    }
    const tmp = `${piecePath(m.id, n)}.${randomUUID()}.tmp`;
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, piecePath(m.id, n));
    res.json({ have: have(m).length });
  });

  const scriptUpload = uploader(MAX_SCRIPT_BYTES + 1);
  app.post("/api/uploads/:id/finish", scriptUpload.single("scriptFile"), (req: Request, res: Response) => {
    const script = req.file ?? undefined;
    const m = sessionFor(req, res);
    if (!m) return discardUpload(script);
    if (m.state === "finishing" || m.state === "done") { discardUpload(script); return res.status(202).json(view(m)); }
    const missing = m.pieces - have(m).length;
    if (missing > 0) { discardUpload(script); return res.status(409).json({ error: "Some pieces haven't arrived yet.", ...view(m) }); }
    m.state = "finishing";
    delete m.result;
    writeMeta(m);
    res.status(202).json(view(m));

    // Joined and checked after the answer: a 2 GB file takes longer than a connection should wait.
    const fields = { frameRate: req.body?.frameRate, startTimecode: req.body?.startTimecode };
    const viewer = viewerOf(req), ownerId = userOf(req);
    void (async () => {
      let joined = "";
      try {
        fs.mkdirSync("uploads", { recursive: true });
        joined = path.join("uploads", `${randomUUID()}.joined`);
        const out = fs.createWriteStream(joined);
        for (let n = 0; n < m.pieces; n++) await pipeline(fs.createReadStream(piecePath(m.id, n)), out, { end: false });
        await new Promise<void>((ok, fail) => out.end((e?: Error | null) => (e ? fail(e) : ok())));
        if (fs.statSync(joined).size !== m.size) throw new Error("joined size differs");
        // The pieces are no longer needed once joined.
        for (let n = 0; n < m.pieces; n++) fs.rmSync(piecePath(m.id, n), { force: true });
        const scriptIn = script ? { path: script.path, size: script.size, originalname: script.originalname } : undefined;
        m.result = await opts.accept({ path: joined, size: m.size, originalname: m.name }, scriptIn, fields, viewer, ownerId);
        m.state = m.result.status < 300 ? "done" : "failed";
      } catch (e) {
        console.error("Resumable upload finish error:", e instanceof Error ? e.message : e);
        if (joined) fs.rmSync(joined, { force: true });
        discardUpload(script);
        m.result = { status: 500, body: { error: "The upload couldn't be finished. Start it again." } };
        m.state = "failed";
      }
      // Kept a while so the browser can read the answer; the sweep removes it.
      try { writeMeta(m); } catch { /* session deleted meanwhile */ }
    })();
  });

  app.delete("/api/uploads/:id", (req: Request, res: Response) => {
    const m = sessionFor(req, res);
    if (!m) return;
    if (m.state !== "finishing") drop(m.id);
    res.status(204).end();
  });
}
