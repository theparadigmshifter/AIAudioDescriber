import { projectProgress } from "@shared/project-progress";
import { audioFingerprint, finalizedKey } from "./services/final-check";
import type { ScriptSegment } from "@shared/schema";
import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { deleteFile as deleteS3File, testS3Connection } from "./services/s3";
import { removeAllAttachments } from "./services/attachments";
import { testOpenAIConnection } from "./services/openai";
import { errorHandler } from "./middleware/error-handler";
import { requestLogger } from "./middleware/request-logger";
import { appBuild, appVersion } from "./services/app-version";

// Route modules
import { scriptRouter } from "./routes/script";
import { registerLibraryRoutes } from "./routes/library";
import { registerJobRoutes } from "./routes/jobs";
import { jobRunner } from "./services/job-runner";
import { netflixADRouter } from "./routes/netflix-ad";

import { mediaStatus } from "@shared/media-retention";
import { STORAGE_ALLOWANCE_BYTES, storageUsedBy } from "@shared/limits";
import { viewerOf, visibleTo } from "./auth/project-access";
import { fillMissingDurations } from "./services/duration";
import { ownerName } from "./auth";

export async function registerRoutes(app: Express): Promise<Server> {
  // Add middleware
  app.use(requestLogger);
  
  // Which build is running: open tabs compare it to offer "A new version is available".
  app.get("/api/version", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ version: appVersion(), build: appBuild() });
  });

  // Health check endpoints
  app.get("/api/health/s3", async (req, res) => {
    try {
      const isConnected = await testS3Connection();
      res.json({ connected: isConnected, service: "AWS S3" });
    } catch (error) {
      res.status(500).json({ connected: false, service: "AWS S3", error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  app.get("/api/health/openai", async (req, res) => {
    try {
      const isConnected = await testOpenAIConnection();
      res.json({ connected: isConnected, service: "OpenAI API" });
    } catch (error) {
      res.status(500).json({ connected: false, service: "OpenAI API", error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Get all files
  // A waiting script's text can be megabytes: the list only says one is waiting (name, error, suggestion).
  // Attachments are listed without their storage keys (downloads go through the app).
  const withoutScriptText = (m: unknown) => {
    if (!m || typeof m !== "object") return m;
    const out = { ...(m as Record<string, unknown>) };
    if (out.pendingScript && typeof out.pendingScript === "object") {
      const { text: _text, ...about } = out.pendingScript as Record<string, unknown>;
      out.pendingScript = about;
    }
    if (Array.isArray(out.attachments)) {
      out.attachments = (out.attachments as Array<Record<string, unknown>>).map(({ key: _key, ...a }) => a);
    }
    return out;
  };
  app.get("/api/files", async (req, res) => {
    try {
      const viewer = viewerOf(req);
      if (!viewer) return res.status(401).json({ error: "Please sign in." });
      const files = visibleTo(await storage.getFiles(), viewer);
      fillMissingDurations(storage, files); // "Duration: Unknown" fills in on the next refresh
      // The owner sees everyone's projects, each labelled with whose it is.
      const names = viewer.owner ? new Map((await storage.listUsers()).map((u) => [u.id, u.username])) : null;
      // Progress on each card (owner, Dec 7, 2026): one query for every project's lines.
      const linesOf = new Map<number, ScriptSegment[]>();
      for (const r of await storage.getScriptSegmentsOf(files.map((f) => f.id))) {
        const list = linesOf.get(r.fileId);
        if (list) list.push(r); else linesOf.set(r.fileId, [r]);
      }
      const progressOf = (f: (typeof files)[number]) => {
        const rows = linesOf.get(f.id) ?? [];
        return projectProgress(rows, rows.length > 0 && finalizedKey(f) === audioFingerprint(rows));
      };
      res.json(files.map((f) => ({
        progress: progressOf(f),
        ...f,
        metadata: withoutScriptText(f.metadata),
        media: mediaStatus(f),
        ...(names ? { ownerName: (f.ownerId != null && names.get(f.ownerId)) || ownerName() } : {}),
      })));
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Get single file
  app.get("/api/files/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const file = await storage.getFile(id);
      
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      res.json({ ...file, media: mediaStatus(file) });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Delete file
  app.delete("/api/files/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const file = await storage.getFile(id);
      
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      // Delete from S3
      await deleteS3File(file.s3Key);
      await removeAllAttachments(file);

      // Delete from storage
      await storage.deleteFile(id);

      res.json({ message: "File deleted successfully" });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Storage usage endpoint
  app.get("/api/storage/usage", async (req, res) => {
    try {
      const viewer = viewerOf(req);
      if (!viewer) return res.status(401).json({ error: "Please sign in." });
      // Each person's own projects (the owner's includes those left by removed testers).
      const totalSize = storageUsedBy(await storage.getFiles(), viewer);
      res.json({
        used: `${(totalSize / (1024 * 1024 * 1024)).toFixed(1)}GB`,
        total: `${STORAGE_ALLOWANCE_BYTES / (1024 * 1024 * 1024)}GB`,
        percentage: Math.min(100, (totalSize / STORAGE_ALLOWANCE_BYTES) * 100),
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Register script editing routes
  app.use("/api", scriptRouter);
  
  // Register Netflix AD standards routes
  app.use("/api", netflixADRouter);
  
  // Register workflow routes
  const { createWorkflowRoutes } = await import("./routes/workflow.js");
  app.use("/api", createWorkflowRoutes(storage));

  // Listening to description lines (free scratch voice)
  const { voiceRouter } = await import("./routes/voice.js");
  app.use("/api", voiceRouter);
  const { reviewRouter } = await import("./routes/review.js");
  app.use("/api", reviewRouter);
  
  // Register library routes
  registerLibraryRoutes(app, storage);
  registerJobRoutes(app, storage, jobRunner);

  // Add error handling middleware (must be last)
  app.use(errorHandler);

  const httpServer = createServer(app);
  return httpServer;
}
