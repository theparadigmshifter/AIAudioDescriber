import express, { type Request, Response } from "express";
import { jobRunner } from "../services/job-runner";
import type { JobRunner } from "../services/jobs";
import { isActiveJob } from "@shared/jobs";
import { localMediaPath, removeMedia, storeUpload, removeThumbnails } from "../services/media-store";
import { uploader, checkMediaFile, checkScriptFile, safeFileName, discardUpload } from "../security/uploads";
import path from "path";
import fs from "fs";
import type { IStorage } from "../storage";
import { insertFileSchema } from "@shared/schema";
import { addAttachment, attachmentSource, attachmentsOf, AttachmentError, MAX_ATTACHMENT_BYTES, removeAttachment } from "../services/attachments";
import { MAX_MEDIA_SECONDS, STORAGE_ALLOWANCE_BYTES, storageUsedBy } from "@shared/limits";
import { removeTakeAudio } from "../services/take-audio";
import { addDemoProjects, DemoError, isDemoId } from "../services/demo-projects";
import { probeDurationSec } from "../services/duration";
import { viewerOf } from "../auth/project-access";
import { registerResumableUploads } from "./resumable-uploads";
import { transcribeMedia } from "../services/transcription";
import { AiLimitError, checkAiAllowance, recordTranscription } from "../services/ai-guard";
import { importTimedScript, probeMediaClock, type ImportOptions, type MediaClock } from "../services/script-import";
import { clockFromMedia, clockFromTyped } from "../services/project-clock";

import { forgetStems } from "../services/ad-track";
import { scanRefusal } from "../services/malware-scan";
/**
 * Transcribes in the background (a long programme takes minutes); the
 * library polls the project's status. The transcript is the engine's words,
 * unchanged. Failures are kept as a plain message in metadata.transcribeError.
 */
export async function runTranscription(storage: IStorage, id: number, transcribe = transcribeMedia, scriptOpts: Pick<ImportOptions, "clock"> = {}): Promise<void> {
  const file = await storage.getFile(id);
  if (!file) return;
  const metadata = (file.metadata && typeof file.metadata === "object" ? file.metadata : {}) as Record<string, unknown>;
  let lastShown = 0;
  try {
    const outcome = await transcribe(file, (percent) => {
      if (percent - lastShown < 5) return; // don't write to the database on every tick
      lastShown = percent;
      storage.updateFile(id, { processingProgress: percent }).catch(() => {});
    });
    const { transcribeError: _old, ...rest } = metadata;
    await storage.updateFile(id, {
      transcript: outcome.lines,
      status: "transcribed",
      processingProgress: 100,
      metadata: { ...rest, transcribedWith: outcome.engine, language: outcome.language ?? null, transcribedAt: new Date().toISOString() },
    });
    const durationSec = (metadata as { duration?: unknown }).duration;
    await recordTranscription({ storage, userId: file.ownerId ?? null, owner: false, fileId: id, kind: "transcribe" },
      outcome.engine, typeof durationSec === "number" ? Math.round(durationSec * 1000) : null);
    console.log(`[transcribe] project ${id}: ${outcome.lines.length} lines (${outcome.engine}, ${outcome.language ?? "language unknown"})`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[transcribe] project ${id} failed:`, message);
    await storage.updateFile(id, { status: "failed", processingProgress: 0, metadata: { ...metadata, transcribeError: message } });
    return;
  }
  // A script that came with the video can now be placed by matching its words.
  // Its own failure never undoes the transcript: it just keeps waiting, with the reason.
  if (pendingScriptOf({ metadata })) {
    try {
      const applied = await applyPendingScript(storage, id, undefined, scriptOpts);
      console.log(`[transcribe] project ${id}: waiting script ${applied?.ok ? "applied" : "still needs a start timecode"}`);
    } catch (e) {
      console.error(`[transcribe] project ${id}: waiting script failed:`, e instanceof Error ? e.message : e);
    }
  }
}

/**
 * A timed script that arrived with the video but couldn't be placed yet (no
 * start timecode, nothing to match its words against). It waits in
 * metadata.pendingScript and is tried again once the video's own transcript
 * exists; if it still can't be placed, the Library asks for the start.
 */
export interface PendingScript { text: string; name: string; startTimecode?: string; error?: string; suggestedStartTimecode?: string }

export function pendingScriptOf(file: { metadata: unknown }): PendingScript | null {
  const meta = (file.metadata && typeof file.metadata === "object" ? file.metadata : {}) as Record<string, unknown>;
  const p = meta.pendingScript as PendingScript | undefined;
  return p && typeof p.text === "string" ? p : null;
}

export async function applyPendingScript(storage: IStorage, id: number, startTimecode?: string, opts: Pick<ImportOptions, "clock" | "speech"> = {}) {
  const file = await storage.getFile(id);
  const pending = file ? pendingScriptOf(file) : null;
  if (!file || !pending) return null;
  const tc = startTimecode?.trim() || pending.startTimecode;
  const imported = await importTimedScript(id, pending.text, { ...opts, startTimecode: tc });
  const now = (await storage.getFile(id))!;
  const meta = { ...((now.metadata as Record<string, unknown>) ?? {}) };
  if (imported.ok) {
    delete meta.pendingScript;
  } else {
    meta.pendingScript = { ...pending, startTimecode: tc, error: imported.error, suggestedStartTimecode: imported.suggestedStartTimecode };
  }
  await storage.updateFile(id, { metadata: meta });
  return imported;
}

interface MulterRequest extends Request {
  file?: Express.Multer.File;
  files?: Express.Multer.File[] | { [fieldname: string]: Express.Multer.File[] };
}

const upload = uploader();

export interface LibraryOptions {
  /** Measures a media file's length in seconds (null when it can't be read). Tests pass their own. */
  measure?: (filePath: string) => Promise<number | null>;
  /** Reads a media file's frame rate and start timecode. Tests pass their own. */
  readClock?: (filePath: string) => Promise<MediaClock>;
  /** Where background jobs go. Tests pass their own. */
  jobs?: Pick<JobRunner, "enqueue">;
  /** Where resumable uploads keep their pieces. Tests pass a temporary folder. */
  resumeDir?: string;
}

export function registerLibraryRoutes(app: express.Application, storage: IStorage, opts: LibraryOptions = {}) {
  const measure = opts.measure ?? ((p: string) => probeDurationSec(p));
  const readClock = opts.readClock ?? ((p: string) => probeMediaClock(p));
  const jobs = opts.jobs ?? jobRunner;

  
  type Incoming = { path: string; size: number; originalname: string };
  /**
   * Takes in a media file already on the server's disk (sent whole, or put
   * together from pieces): checks it, keeps it, and makes the project.
   */
  const acceptMedia = async (
    file: Incoming,
    scriptFile: Incoming | undefined,
    fields: { frameRate?: unknown; startTimecode?: unknown },
    viewer: ReturnType<typeof viewerOf>,
    ownerId: number | null,
  ): Promise<{ status: number; body: Record<string, unknown> }> => {
    // What the file really is, from its first bytes (the browser's type and name can be faked).
    const check = checkMediaFile(file.path);
    const script = scriptFile ? checkScriptFile(scriptFile.path) : null;
    if (!check.ok || (script && !script.ok)) {
      discardUpload(file);
      discardUpload(scriptFile);
      const error = !check.ok ? check.error : script && !script.ok ? script.error : "Upload failed.";
      return { status: 400, body: { error } };
    }

    // Limits checked here, not only in the browser: a request sent straight to the API can't get round them.
    const refuse = (status: number, error: string) => {
      discardUpload(file);
      discardUpload(scriptFile);
      return { status, body: { error } };
    };
    if (viewer) {
      const used = storageUsedBy(await storage.getFiles(), viewer);
      if (used + file.size > STORAGE_ALLOWANCE_BYTES) {
        return refuse(413, "This would go over your 5 GB of storage. Delete a project you no longer need, then try again.");
      }
    }
    const seconds = await measure(file.path);
    if (seconds === null) return refuse(400, "The app couldn't read this file's length. Export it again as MP4 or WAV and retry.");
    if (seconds > MAX_MEDIA_SECONDS + 1) return refuse(400, "This video is longer than 15 minutes. Trim it or split it into parts.");

    // The project's clock: what the person typed with the upload, else what the file records.
    const typedRate = typeof fields.frameRate === "string" && fields.frameRate ? fields.frameRate : null;
    const fromFile = clockFromMedia(await readClock(file.path));
    let clockFields = fromFile ?? { startTimecode: null, frameRate: null, timecodeSource: null };
    const typedTc = typeof fields.startTimecode === "string" ? fields.startTimecode.trim() : "";
    if (typedRate || (typedTc && clockFields.frameRate)) {
      const typed = clockFromTyped({ startTimecode: typedTc, frameRate: typedRate }, clockFields);
      if (!typed.ok) return refuse(400, typed.error);
      clockFields = typed.fields;
    }

    // A name that is safe on disk (no folders, no odd characters)
    const cleanFilename = safeFileName(file.originalname);
    const originalName = cleanFilename;
    const timestampedFilename = `${Date.now()}-${cleanFilename}`;
    
    // Keep it: the private S3 bucket holds the real copy, uploads/ a working copy
    const stored = await storeUpload(file.path, timestampedFilename, check.kind);

    // Create file record
    const fileData = {
      filename: cleanFilename,
      originalName: originalName,
      fileName: timestampedFilename,
      size: file.size,
      mimeType: check.kind.mime,
      s3Key: stored.s3Key,
      s3Url: null, // links are made fresh on each request (presigned, private)
      status: "uploaded" as const,
      processingProgress: 0,
      transcript: null,
      speakerSegments: null,
      thumbnailMap: null,
      hasCustomTranscript: false, // set by the script import, if it succeeds
      ...clockFields,
      metadata: { 
        duration: Math.round(seconds * 1000) / 1000,
        hasScriptFile: !!scriptFile,
        scriptFileName: scriptFile ? safeFileName(scriptFile.originalname, "script") : undefined,
      },
    };

    const validatedData = insertFileSchema.parse(fileData);
    const savedFile = await storage.createFile({ ...validatedData, ownerId });

    // A script sent with the upload: placed now if its timecodes fit (the
    // video's own start timecode, or one the user typed); otherwise it waits
    // for the transcript and is placed by matching its words.
    let scriptPending = false;
    if (scriptFile && script?.ok) {
      discardUpload(scriptFile);
      const startTimecode = typedTc || undefined;
      const imported = await importTimedScript(savedFile.id, script.text, { startTimecode });
      if (!imported.ok) {
        scriptPending = true;
        const now = (await storage.getFile(savedFile.id))!;
        const pending: PendingScript = { text: script.text, name: safeFileName(scriptFile.originalname, "script"), startTimecode, error: imported.error };
        await storage.updateFile(savedFile.id, { metadata: { ...((now.metadata as Record<string, unknown>) ?? {}), pendingScript: pending } });
      }
    }

    return { status: 200, body: { ...((await storage.getFile(savedFile.id)) ?? savedFile), scriptPending } };
  };

  // Upload file to library, sent whole (Step 1: upload only; transcription is asked for separately)
  app.post("/api/library/upload", upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'scriptFile', maxCount: 1 }
  ]), async (req: MulterRequest, res: Response) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const file = files?.file?.[0];
      const scriptFile = files?.scriptFile?.[0];
      if (!file) {
        discardUpload(scriptFile);
        return res.status(400).json({ error: "No file provided" });
      }
      const out = await acceptMedia(file, scriptFile, req.body ?? {}, viewerOf(req), req.session?.userId ?? null);
      res.status(out.status).json(out.body);
    } catch (error) {
      console.error("Library upload error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Upload in pieces (resumable): server/services/resumable-upload.ts
  registerResumableUploads(app, { accept: acceptMedia, storage, dir: opts.resumeDir });

  // Attachments: files that come with the video but aren't read (yet), kept with the project.
  const attachUpload = uploader(MAX_ATTACHMENT_BYTES + 1);
  app.post("/api/files/:id/attachments", attachUpload.single("file"), async (req: MulterRequest, res: Response) => {
    const sent = req.file;
    const file = await storage.getFile(parseInt(req.params.id));
    if (!file) { discardUpload(sent); return res.status(404).json({ error: "File not found" }); }
    if (!sent) return res.status(400).json({ error: "No file provided" });
    try {
      const viewer = viewerOf(req) ?? { userId: null, owner: true };
      const added = await addAttachment(file, sent.path, sent.originalname, viewer);
      res.status(201).json({ id: added.id, name: added.name, size: added.size, addedAt: added.addedAt });
    } catch (e) {
      if (e instanceof AttachmentError) return res.status(e.status).json({ error: e.message });
      throw e;
    }
  });

  app.get("/api/files/:id/attachments", async (req: Request, res: Response) => {
    const file = await storage.getFile(parseInt(req.params.id));
    if (!file) return res.status(404).json({ error: "File not found" });
    res.json(attachmentsOf(file).map(({ key: _key, ...a }) => a));
  });

  app.get("/api/files/:id/attachments/:aid", async (req: Request, res: Response) => {
    const file = await storage.getFile(parseInt(req.params.id));
    const a = file ? attachmentsOf(file).find((x) => x.id === req.params.aid) : undefined;
    if (!a) return res.status(404).json({ error: "Not found" });
    let from: Awaited<ReturnType<typeof attachmentSource>>;
    try { from = await attachmentSource(a); } catch (e) {
      const refused = scanRefusal(e);
      if (refused) return res.status(refused.status).json(refused.body);
      throw e;
    }
    if (!from) return res.status(404).json({ error: "This file is no longer stored." });
    res.setHeader("X-Content-Type-Options", "nosniff");
    if ("url" in from) return res.redirect(302, from.url);
    res.download(from.path, a.name, { headers: { "Content-Type": "application/octet-stream" } });
  });

  app.delete("/api/files/:id/attachments/:aid", async (req: Request, res: Response) => {
    const file = await storage.getFile(parseInt(req.params.id));
    if (!file || !(await removeAttachment(file, req.params.aid))) return res.status(404).json({ error: "Not found" });
    res.json({ ok: true });
  });

  // Demo projects: three short films with their dialogue and cast, for anyone to try the app.
  // Body { demo: "sintel" } adds that one film; no body adds every film the person doesn't have.
  app.post("/api/library/demo-projects", async (req: Request, res: Response) => {
    try {
      const demo = req.body?.demo;
      if (demo !== undefined && !isDemoId(demo)) return res.status(400).json({ error: "Unknown demo" });
      const viewer = viewerOf(req) ?? { userId: req.session?.userId ?? null, owner: false };
      const added = await addDemoProjects(viewer, demo ? [demo] : undefined);
      res.json({ added });
    } catch (error) {
      if (error instanceof DemoError) return res.status(error.status).json({ error: error.message });
      console.error("Demo projects error:", error);
      res.status(500).json({ error: "Could not add the demo projects" });
    }
  });

  // Start transcription for a file (Step 2)
  app.post("/api/files/:id/transcribe", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const file = await storage.getFile(id);
      
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      if (file.hasCustomTranscript) {
        return res.json({ message: "File already has custom transcript" });
      }

      // One transcription job at a time per project (a job cut off by a restart is picked up again by itself).
      const active = (await storage.listJobs(id, 5)).find((j) => j.kind === "transcribe" && isActiveJob(j.status));
      if (active) {
        return res.status(409).json({ error: "Transcription is already running for this project." });
      }

      const viewer = viewerOf(req);
      try {
        await checkAiAllowance({ storage, userId: viewer?.userId ?? null, owner: !!viewer?.owner, fileId: id, kind: "transcribe" });
      } catch (e) {
        if (e instanceof AiLimitError) return res.status(e.status).json({ error: e.message, limit: true });
        throw e;
      }

      await storage.updateFile(id, { status: "transcribing", processingProgress: 5 });
      await jobs.enqueue({ fileId: id, kind: "transcribe", userId: viewer?.userId ?? null, byOwner: !!viewer?.owner });

      res.json({ message: "Transcription started" });
    } catch (error) {
      console.error("Transcription start error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Speakers are named and merged in the editor's Cast window (the old pause-based
  // guesser overwrote Amazon Transcribe's speakers, so it was retired).

  // Place a waiting script (from a multi-file upload), optionally with a typed start timecode.
  app.post("/api/files/:id/pending-script", express.json(), async (req: Request, res: Response) => {
    const id = parseInt(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Invalid project id" });
    const file = await storage.getFile(id);
    if (!file) return res.status(404).json({ error: "File not found" });
    if (!pendingScriptOf(file)) return res.status(404).json({ error: "This project has no script waiting." });
    const startTimecode = typeof req.body?.startTimecode === "string" ? req.body.startTimecode : undefined;
    const imported = await applyPendingScript(storage, id, startTimecode);
    if (!imported) return res.status(404).json({ error: "This project has no script waiting." });
    if (!imported.ok) return res.status(imported.status).json({ error: imported.error, needsStartTimecode: imported.needsStartTimecode ?? false, suggestedStartTimecode: imported.suggestedStartTimecode });
    res.json(imported);
  });

  // Undo a caption drift fix: import the same script again with its own times.
  app.post("/api/files/:id/drift-fix/undo", async (req: Request, res: Response) => {
    const id = parseInt(req.params.id);
    const file = Number.isInteger(id) ? await storage.getFile(id) : undefined;
    if (!file) return res.status(404).json({ error: "File not found" });
    const fix = ((file.metadata ?? {}) as Record<string, unknown>).driftFix as { content?: unknown; startTimecode?: unknown } | null | undefined;
    if (!fix || typeof fix.content !== "string") return res.status(404).json({ error: "There's no timing fix to undo." });
    const imported = await importTimedScript(id, fix.content, {
      startTimecode: typeof fix.startTimecode === "string" ? fix.startTimecode : undefined,
      driftCheck: false,
    });
    if (!imported.ok) return res.status(imported.status).json({ error: imported.error });
    res.json(imported);
  });

  // Keep a caption drift fix: the notice goes away (the stored script copy too).
  app.post("/api/files/:id/drift-fix/keep", async (req: Request, res: Response) => {
    const id = parseInt(req.params.id);
    const file = Number.isInteger(id) ? await storage.getFile(id) : undefined;
    if (!file) return res.status(404).json({ error: "File not found" });
    const meta = { ...((file.metadata ?? {}) as Record<string, unknown>) };
    const fix = meta.driftFix as Record<string, unknown> | null | undefined;
    if (!fix) return res.status(404).json({ error: "There's no timing fix to keep." });
    const { content: _content, ...rest } = fix;
    await storage.updateFile(id, { metadata: { ...meta, driftFix: { ...rest, kept: true } } });
    res.json({ ok: true });
  });

  // Set the project's start timecode and frame rate (display and export only; no line moves).
  app.patch("/api/files/:id/timecode", express.json(), async (req: Request, res: Response) => {
    const id = parseInt(req.params.id);
    const file = Number.isInteger(id) ? await storage.getFile(id) : undefined;
    if (!file) return res.status(404).json({ error: "File not found" });
    const typed = clockFromTyped(req.body ?? {}, file);
    if (!typed.ok) return res.status(400).json({ error: typed.error });
    const saved = await storage.updateFile(id, typed.fields);
    res.json({ startTimecode: saved.startTimecode, frameRate: saved.frameRate, timecodeSource: saved.timecodeSource });
  });

  // Drop a waiting script without applying it.
  app.delete("/api/files/:id/pending-script", async (req: Request, res: Response) => {
    const id = parseInt(req.params.id);
    const file = Number.isInteger(id) ? await storage.getFile(id) : undefined;
    if (!file) return res.status(404).json({ error: "File not found" });
    const meta = { ...((file.metadata as Record<string, unknown>) ?? {}) };
    delete meta.pendingScript;
    await storage.updateFile(id, { metadata: meta });
    res.json({ ok: true });
  });

  // Upload corrected script (Step 4)
  app.post("/api/files/:id/upload-script", upload.single('scriptFile'), async (req: MulterRequest, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const scriptFile = req.file;
      
      if (!scriptFile) {
        return res.status(400).json({ error: "No script file provided" });
      }
      if (!Number.isInteger(id)) {
        discardUpload(scriptFile);
        return res.status(400).json({ error: "Invalid project id" });
      }

      const file = await storage.getFile(id);
      if (!file) {
        discardUpload(scriptFile);
        return res.status(404).json({ error: "File not found" });
      }

      // Read the script: plain UTF-8 text only. Placed by its own timecodes.
      const script = checkScriptFile(scriptFile.path);
      discardUpload(scriptFile);
      if (!script.ok) return res.status(400).json({ error: script.error });
      const startTimecode = typeof req.body?.startTimecode === "string" ? req.body.startTimecode : undefined;
      const imported = await importTimedScript(id, script.text, { startTimecode });
      if (!imported.ok) {
        return res.status(imported.status).json({ error: imported.error, needsStartTimecode: imported.needsStartTimecode ?? false, suggestedStartTimecode: imported.suggestedStartTimecode });
      }

      res.json({ message: "Script applied", ...imported });
    } catch (error) {
      discardUpload(req.file);
      console.error("Script upload error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Delete a file
  app.delete("/api/files/:id", async (req: Request, res: Response) => {
    try {
      const fileId = parseInt(req.params.id);
      
      const file = await storage.getFile(fileId);
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      // Delete the media: the working copy and the S3 copy
      await removeMedia(file);
      await forgetStems(file.id).catch((e) => console.error("[File Delete] Stems:", e));

      // Delete its thumbnails: working copies and S3 copies
      if (file.thumbnailMap) await removeThumbnails(Object.values(file.thumbnailMap as Record<string, string>));
      const frames = (file.metadata as { speakerFrames?: unknown } | null)?.speakerFrames;
      if (Array.isArray(frames)) await removeThumbnails(frames as string[]);

      // Its kept voice-over takes
      await removeTakeAudio(fileId).catch((e) => console.error("[File Delete] Takes:", e));

      // Delete from storage
      await storage.deleteFile(fileId);

      res.json({ 
        success: true, 
        message: "File deleted successfully" 
      });

    } catch (error) {
      console.error("[File Delete] Error:", error);
      res.status(500).json({ 
        error: "Failed to delete file", 
        details: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

}
