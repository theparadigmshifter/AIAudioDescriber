import express, { type Request, Response } from "express";
import { localMediaPath, removeMedia, storeUpload, removeThumbnails } from "../services/media-store";
import { uploader, checkMediaFile, checkScriptFile, safeFileName, discardUpload } from "../security/uploads";
import path from "path";
import fs from "fs";
import type { IStorage } from "../storage";
import { insertFileSchema } from "@shared/schema";
import { transcribeMedia } from "../services/transcription";
import { importTimedScript } from "../services/script-import";

import { forgetStems } from "../services/ad-track";
/**
 * Transcribes in the background (a long programme takes minutes); the
 * library polls the project's status. The transcript is the engine's words,
 * unchanged. Failures are kept as a plain message in metadata.transcribeError.
 */
export async function runTranscription(storage: IStorage, id: number, transcribe = transcribeMedia): Promise<void> {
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
    console.log(`[transcribe] project ${id}: ${outcome.lines.length} lines (${outcome.engine}, ${outcome.language ?? "language unknown"})`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[transcribe] project ${id} failed:`, message);
    await storage.updateFile(id, { status: "failed", processingProgress: 0, metadata: { ...metadata, transcribeError: message } });
  }
}

interface MulterRequest extends Request {
  file?: Express.Multer.File;
  files?: Express.Multer.File[] | { [fieldname: string]: Express.Multer.File[] };
}

const upload = uploader();

export function registerLibraryRoutes(app: express.Application, storage: IStorage) {
  
  // Upload file to library (Step 1: Upload and transcribe only)
  app.post("/api/library/upload", upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'scriptFile', maxCount: 1 }
  ]), async (req: MulterRequest, res: Response) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const file = files?.file?.[0];
      const scriptFile = files?.scriptFile?.[0];
      
      if (!file) {
        return res.status(400).json({ error: "No file provided" });
      }

      // What the file really is, from its first bytes (the browser's type and name can be faked).
      const check = checkMediaFile(file.path);
      const script = scriptFile ? checkScriptFile(scriptFile.path) : null;
      if (!check.ok || (script && !script.ok)) {
        discardUpload(file);
        discardUpload(scriptFile);
        const error = !check.ok ? check.error : script && !script.ok ? script.error : "Upload failed.";
        return res.status(400).json({ error });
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
        hasCustomTranscript: !!scriptFile,
        metadata: { 
          hasScriptFile: !!scriptFile,
          scriptFileName: scriptFile ? safeFileName(scriptFile.originalname, "script") : undefined,
        },
      };

      const validatedData = insertFileSchema.parse(fileData);
      const savedFile = await storage.createFile({ ...validatedData, ownerId: req.session?.userId ?? null });

      // A script sent with the upload: placed by its own timecodes.
      let scriptWarning: string | undefined;
      if (scriptFile && script?.ok) {
        discardUpload(scriptFile);
        const imported = await importTimedScript(savedFile.id, script.text);
        if (!imported.ok) scriptWarning = `The video was uploaded, but its script wasn't applied: ${imported.error} Once transcription finishes, use "Upload Script" on the project: the app can then match the script's words to the video and place it by itself.`;
      }

      res.json({ ...((await storage.getFile(savedFile.id)) ?? savedFile), scriptWarning });
    } catch (error) {
      console.error("Library upload error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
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

      // A job older than this was cut off (e.g. by a release restarting the server): allow a retry.
      const stale = Date.now() - new Date(file.updatedAt).getTime() > 50 * 60 * 1000;
      if (file.status === "transcribing" && !stale) {
        return res.status(409).json({ error: "Transcription is already running for this project." });
      }

      await storage.updateFile(id, { status: "transcribing", processingProgress: 5 });
      runTranscription(storage, id).catch((e) => console.error("[transcribe] unexpected:", e));

      res.json({ message: "Transcription started" });
    } catch (error) {
      console.error("Transcription start error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Speakers are named and merged in the editor's Cast window (the old pause-based
  // guesser overwrote Amazon Transcribe's speakers, so it was retired).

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
      forgetStems(file.id);

      // Delete its thumbnails: working copies and S3 copies
      if (file.thumbnailMap) await removeThumbnails(Object.values(file.thumbnailMap as Record<string, string>));
      const frames = (file.metadata as { speakerFrames?: unknown } | null)?.speakerFrames;
      if (Array.isArray(frames)) await removeThumbnails(frames as string[]);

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
