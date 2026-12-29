import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { directDatabaseUrl, isNeonPoolerUrl, resolvePoolOptions } from "../db";
import {
  bucketName,
  copyObject,
  deleteFile,
  downloadToFile,
  getFileUrl,
  objectExists,
  PLAYBACK_LINK_SECONDS,
  readText,
  resolveStorageConfig,
  s3Configured,
  testS3Connection,
  uploadFile,
} from "../services/s3";
import { remoteVisionWorkerConfig, visionAvailable } from "../services/visual-review";

describe("Track A modular non-AWS staging foundations", () => {
  describe("Neon serverless Postgres pooling & direct migration URL", () => {
    test("prefers DATABASE_DIRECT_URL for migrations and falls back to DATABASE_URL", () => {
      const pooled = "postgresql://neondb_owner:secret@ep-calm-pond-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
      const direct = "postgresql://neondb_owner:secret@ep-calm-pond.us-east-2.aws.neon.tech/neondb?sslmode=require";

      expect(directDatabaseUrl({ DATABASE_URL: pooled, DATABASE_DIRECT_URL: direct })).toBe(direct);
      expect(directDatabaseUrl({ DATABASE_URL: pooled })).toBe(pooled);
      expect(directDatabaseUrl({})).toBeUndefined();
    });

    test("detects Neon pooler hostnames and builds cold-start-tolerant pool options", () => {
      const pooled = "postgresql://u:p@ep-cool-star-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
      const direct = "postgresql://u:p@ep-cool-star.us-east-2.aws.neon.tech/neondb?sslmode=require";

      expect(isNeonPoolerUrl(pooled)).toBe(true);
      expect(isNeonPoolerUrl(direct)).toBe(false);

      const opts = resolvePoolOptions(pooled, {
        DATABASE_POOL_MAX: "8",
        DATABASE_CONNECT_TIMEOUT_MS: "12000",
        DATABASE_IDLE_TIMEOUT_MS: "20000",
      });
      expect(opts).toMatchObject({
        connectionString: pooled,
        max: 8,
        connectionTimeoutMillis: 12000,
        idleTimeoutMillis: 20000,
        keepAlive: true,
      });
    });
  });

  describe("Cloudflare R2 S3-compatible config & local filesystem fallback", () => {
    const savedEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...savedEnv };
    });

    test("resolves Cloudflare R2 with auto region and zero-egress endpoint when R2_ENDPOINT and R2_BUCKET are set", () => {
      const cfg = resolveStorageConfig({
        R2_ENDPOINT: "https://acct123.r2.cloudflarestorage.com",
        R2_BUCKET: "narratecue-staging-media",
        R2_ACCESS_KEY_ID: "r2-key",
        R2_SECRET_ACCESS_KEY: "r2-secret",
      });

      expect(cfg).toEqual({
        driver: "r2",
        bucket: "narratecue-staging-media",
        region: "auto",
        endpoint: "https://acct123.r2.cloudflarestorage.com",
        credentials: {
          accessKeyId: "r2-key",
          secretAccessKey: "r2-secret",
        },
        configured: true,
      });

      process.env.R2_ENDPOINT = "https://acct123.r2.cloudflarestorage.com";
      process.env.R2_BUCKET = "narratecue-staging-media";
      expect(s3Configured()).toBe(true);
      expect(bucketName()).toBe("narratecue-staging-media");
    });

    test("supports full offline local filesystem fallback round-trip when STORAGE_DRIVER=local", async () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "nc-r2-local-"));
      const srcFile = path.join(tmpRoot, "sample.txt");
      const dlFile = path.join(tmpRoot, "downloaded.txt");
      fs.writeFileSync(srcFile, "Sprint 13 synthetic cue note", "utf8");

      process.env.STORAGE_DRIVER = "local";
      process.env.LOCAL_STORAGE_DIR = path.join(tmpRoot, "bucket");
      process.env.SESSION_SECRET = "unit-test-signing-secret";

      try {
        expect(s3Configured()).toBe(true);
        expect(await testS3Connection()).toBe(true);

        const uploaded = await uploadFile(srcFile, "sample.txt", "text/plain", "uploads/test-note.txt");
        expect(uploaded.key).toBe("uploads/test-note.txt");
        expect(uploaded.size).toBe(Buffer.byteLength("Sprint 13 synthetic cue note"));
        expect(uploaded.url).toContain("expires=");
        expect(uploaded.url).toContain("sig=");

        expect(await objectExists("uploads/test-note.txt")).toBe(true);
        expect(await readText("uploads/test-note.txt")).toBe("Sprint 13 synthetic cue note");

        await copyObject("uploads/test-note.txt", "uploads/test-note-copy.txt");
        expect(await objectExists("uploads/test-note-copy.txt")).toBe(true);

        await downloadToFile("uploads/test-note-copy.txt", dlFile);
        expect(fs.readFileSync(dlFile, "utf8")).toBe("Sprint 13 synthetic cue note");

        const playbackUrl = await getFileUrl("uploads/test-note.txt", PLAYBACK_LINK_SECONDS, "note.txt");
        expect(playbackUrl).toContain("download=note.txt");
        expect(playbackUrl).toContain("sig=");

        await deleteFile("uploads/test-note.txt");
        expect(await objectExists("uploads/test-note.txt")).toBe(false);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });
  });

  describe("Scale-to-zero Modal Python worker wrapper & WORKER_ENABLED=false safe default", () => {
    test("keeps remote vision disabled by default unless WORKER_ENABLED=true and MODAL_WORKER_URL is valid", () => {
      expect(remoteVisionWorkerConfig({})).toEqual({
        enabled: false,
        url: null,
        timeoutMs: 30_000,
      });

      // Even if MODAL_WORKER_URL is present, WORKER_ENABLED=false keeps it strictly off
      expect(
        remoteVisionWorkerConfig({
          WORKER_ENABLED: "false",
          MODAL_WORKER_URL: "https://theparadigmshifter--narratecue-vision.modal.run",
        }).enabled,
      ).toBe(false);

      const active = remoteVisionWorkerConfig({
        WORKER_ENABLED: "true",
        MODAL_WORKER_URL: "https://theparadigmshifter--narratecue-vision.modal.run",
        WORKER_TIMEOUT_MS: "25000",
      });
      expect(active).toEqual({
        enabled: true,
        url: "https://theparadigmshifter--narratecue-vision.modal.run",
        timeoutMs: 25_000,
      });
      expect(visionAvailable({
        WORKER_ENABLED: "true",
        MODAL_WORKER_URL: "https://theparadigmshifter--narratecue-vision.modal.run",
      })).toBe(true);
    });

    test("worker/modal_app.py wraps server/vision/observe.py with scale-to-zero config and token auth", () => {
      const modalFile = path.join(process.cwd(), "worker", "modal_app.py");
      expect(fs.existsSync(modalFile)).toBe(true);
      const source = fs.readFileSync(modalFile, "utf8");
      expect(source).toContain("modal.App");
      expect(source).toContain("observe.py");
      expect(source).toContain("WORKER_AUTH_TOKEN");
      expect(source).toContain("scaledown_window");
    });
  });

  describe("Modular deployment artifacts & public read-only /demo route", () => {
    test("includes vercel.json, fly.toml, lightweight Dockerfile.api (excluding Python ML worker), and .env.staging.example", () => {
      const root = process.cwd();
      const vercelPath = path.join(root, "vercel.json");
      const flyPath = path.join(root, "fly.toml");
      const dockerApiPath = path.join(root, "Dockerfile.api");
      const envExamplePath = path.join(root, ".env.staging.example");

      expect(fs.existsSync(vercelPath)).toBe(true);
      expect(fs.existsSync(flyPath)).toBe(true);
      expect(fs.existsSync(dockerApiPath)).toBe(true);
      expect(fs.existsSync(envExamplePath)).toBe(true);

      const vercel = JSON.parse(fs.readFileSync(vercelPath, "utf8")) as {
        outputDirectory?: string;
        rewrites?: Array<{ source: string; destination: string }>;
      };
      expect(vercel.outputDirectory).toBe("dist/public");
      expect(vercel.rewrites?.some((r) => r.destination === "/index.html")).toBe(true);

      const dockerApi = fs.readFileSync(dockerApiPath, "utf8");
      expect(dockerApi).toContain("FROM node:22-bookworm-slim");
      expect(dockerApi).toContain("WORKER_ENABLED=false");
      expect(dockerApi).not.toContain(".venv-vision");
      expect(dockerApi).not.toContain("python3");

      const flyToml = fs.readFileSync(flyPath, "utf8");
      expect(flyToml).toContain('dockerfile = "Dockerfile.api"');
      expect(flyToml).toContain('path = "/ping"');
      expect(flyToml).toContain("min_machines_running = 0");

      const envExample = fs.readFileSync(envExamplePath, "utf8");
      for (const requiredKey of [
        "DATABASE_URL=",
        "DATABASE_DIRECT_URL=",
        "R2_ENDPOINT=",
        "R2_BUCKET=",
        "R2_ACCESS_KEY_ID=",
        "R2_SECRET_ACCESS_KEY=",
        "WORKER_ENABLED=false",
        "MODAL_WORKER_URL=",
        "STRIPE_WEBHOOK_SECRET=",
        "PUBLIC_DEMO_URL=",
      ]) {
        expect(envExample).toContain(requiredKey);
      }
    });

    test("mounts public read-only /demo outside AuthGate pre-loaded with synthetic Sprint 13 fixtures", () => {
      const appTsx = fs.readFileSync(path.join(process.cwd(), "client/src/App.tsx"), "utf8");
      const demoTsxPath = path.join(process.cwd(), "client/src/pages/demo.tsx");
      expect(fs.existsSync(demoTsxPath)).toBe(true);

      // /demo must be reachable without signing in (outside AuthGate)
      const demoRouteIdx = appTsx.indexOf('path="/demo"');
      const authGateIdx = appTsx.indexOf("<AuthGate");
      expect(demoRouteIdx).toBeGreaterThan(-1);
      expect(authGateIdx).toBeGreaterThan(demoRouteIdx);

      const demoSource = fs.readFileSync(demoTsxPath, "utf8");
      expect(demoSource).toContain("7.167");
      expect(demoSource).toContain("7.667");
      expect(demoSource).toContain("8.167");
      expect(demoSource).toContain("843.000");
      expect(demoSource).toContain("1.200");
    });
  });
});
