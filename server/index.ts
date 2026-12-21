import express from "express";
import { jobRunner } from "./services/job-runner";
import { idleTracker } from "./services/idle";
import { registerJobHandlers } from "./services/job-handlers";
import { registerRoutes } from "./routes";
import { createLocalBridge, localBridgeEnabled } from "./routes/zol10";
import { setupVite, serveStatic, log } from "./vite";
import { ensureOwner, setupAuth } from "./auth";
import { registerTesterRoutes } from "./auth/testers";
import { projectGate, thumbnailGate, uploadsGate } from "./auth/project-access";
import { uploadsScanGate } from "./services/malware-scan";
import { serveThumbnail } from "./services/media-store";
import { storage } from "./storage";
import { databaseUrl, migrateDatabase } from "./db";
import { securityHeaders } from "./security/headers";
import { errorHandler, hideServerErrors, requestId } from "./security/errors";

const app = express();
// Browser security headers first, so every reply carries them.
securityHeaders(app);
// Server failures reach users as a plain message and a reference, never internals.
app.use(requestId()); // a reference on every reply and error (H2)
app.use(hideServerErrors());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Health check for AWS's load balancer (no sign-in, no data, no database call).
app.get("/ping", (_req, res) => res.type("text/plain").send("ok"));

// Sign-in first: every /api route and the media folders below need a session.
setupAuth(app, storage);
// Auto-sleep on AWS: signed-in use and running jobs keep the app awake (services/idle.ts).
const idle = idleTracker({ busy: () => jobRunner.busy });
app.use(idle.middleware);
registerTesterRoutes(app, storage);

// Serve static thumbnails and uploads (signed-in only, see setupAuth)
// Thumbnails come back from S3 when an update has wiped the server's disk.
// A speaker picture is shown only to whoever may open its project.
app.get('/thumbnails/:name', thumbnailGate(storage), serveThumbnail);
// Private projects: every /api route that names a project checks it is yours first.
app.use('/api', projectGate(storage));
// Keep the optional local API behind the existing gates and outside response-body logging.
const localZol10 = localBridgeEnabled(process.env);
if (localZol10) app.use("/api", createLocalBridge(storage));
app.use('/uploads', uploadsGate(storage), uploadsScanGate(storage), express.static('uploads'));

// Log each API call: method, path, status and time only. Response bodies
// are never logged (they can hold transcripts and private playback links).
app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  res.on("finish", () => {
    if (path.startsWith("/api")) log(`${req.method} ${path} ${res.statusCode} in ${Date.now() - start}ms`);
  });
  next();
});

(async () => {
  if (databaseUrl()) {
    await migrateDatabase();
    log("database ready (migrations applied)");
  }
  await ensureOwner(storage);
  const server = await registerRoutes(app);

  // Unknown API addresses get a plain "not found", not the web page.
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));
  // Thrown errors: a short, safe reply; the details go to the server log.
  app.use(errorHandler());

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: localZol10 ? "127.0.0.1" : "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
  });

  // Background jobs (transcription, Draft all, the AD track). At startup the
  // worker also picks up jobs a release or crash interrupted.
  registerJobHandlers(jobRunner);
  jobRunner.start();
  idle.start();
  // A release stops this copy: take no new jobs. A job cut off here is picked
  // up by the new copy once its lease runs out (at most 2 minutes).
  process.once("SIGTERM", () => { jobRunner.stop().catch(() => {}); });
})();
