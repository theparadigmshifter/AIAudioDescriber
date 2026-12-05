/**
 * Private projects: tester B tries every project route in the real app on
 * tester A's project and must get "not found" each time, while A and the owner
 * get in. The route list is read from the app itself, so a route added later
 * is tested without anyone remembering to add it here.
 */
import express from "express";
import request from "supertest";
import type { Server } from "http";
import { hashPassword } from "../auth/passwords";
import { canSee, projectIdsIn } from "../auth/project-access";
import type { IStorage } from "../storage";

const OWNER_PASSWORD = "owner password long";
const ENV = { ...process.env };

let app: express.Express;
let server: Server;
let storage: IStorage;
let n = 0;

function fileData(name: string) {
  return {
    filename: name, originalName: name, fileName: `1700000000000-${name}`, size: 1000,
    mimeType: "video/mp4", s3Key: `local/${name}`, status: "transcribed",
    transcript: [{ start: 0, end: 2, text: "Hello there." }],
  };
}

async function signIn(username: string, password: string) {
  const agent = request.agent(app);
  const r = await agent.post("/api/auth/login").send({ username, password });
  expect(r.status).toBe(200);
  return agent;
}

/** Every route the app has: method and path, routers included (all mounted on /api). */
function routesOf(a: express.Express): { method: string; path: string }[] {
  const out: { method: string; path: string }[] = [];
  const walk = (stack: any[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const m of Object.keys(layer.route.methods)) out.push({ method: m, path: prefix + layer.route.path });
      } else if (layer.name === "router" && layer.handle?.stack) {
        walk(layer.handle.stack, layer.regexp?.source?.includes("api") ? "/api" : prefix);
      }
    }
  };
  walk((a as any)._router.stack, "");
  return out;
}

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.S3_BUCKET_NAME;
  delete process.env.AWS_ACCESS_KEY_ID;
  delete process.env.AWS_SECRET_ACCESS_KEY;
  process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || "sk-test-dummy";
  process.env.AIAD_OWNER_USERNAME = "studio-owner";
  jest.spyOn(console, "log").mockImplementation(() => undefined);

  // Built the way server/index.ts builds it.
  const { setupAuth } = await import("../auth");
  const { registerTesterRoutes } = await import("../auth/testers");
  const { projectGate, thumbnailGate, uploadsGate } = await import("../auth/project-access");
  const { registerRoutes } = await import("../routes");
  ({ storage } = await import("../storage"));
  app = express();
  app.use(express.json());
  setupAuth(app, storage);
  registerTesterRoutes(app, storage);
  app.get("/thumbnails/:name", thumbnailGate(storage), (_req, res) => res.send("picture"));
  app.use("/uploads", uploadsGate(storage), (_req, res) => res.send("video"));
  app.use("/api", projectGate(storage));
  server = await registerRoutes(app);
  await storage.createUser({ username: "studio-owner", password: await hashPassword(OWNER_PASSWORD) });
});

afterAll(() => {
  server?.close();
  process.env = ENV;
  jest.restoreAllMocks();
});

async function setup() {
  const owner = await signIn("studio-owner", OWNER_PASSWORD);
  const a = (await owner.post("/api/testers").send({ username: `ana${++n}` })).body;
  const b = (await owner.post("/api/testers").send({ username: `ben${n}` })).body;
  const ana = await signIn(a.username, a.password);
  const ben = await signIn(b.username, b.password);
  const anaFile = await storage.createFile({ ...fileData(`ana-${a.id}.mp4`), ownerId: a.id });
  const oldFile = await storage.createFile(fileData(`old-${a.id}.mp4`)); // from before private projects
  return { owner, ana, ben, a, b, anaFile, oldFile };
}

describe("private projects", () => {
  test("another tester gets 'not found' on every project route, and nothing changes", async () => {
    const { ben, anaFile } = await setup();
    const before = await storage.getFile(anaFile.id);
    const routes = routesOf(app).filter((r) => /^\/api\/(files|script|analysis|ocr)\/.*:(id|fileId)\b/.test(r.path));
    expect(routes.length).toBeGreaterThanOrEqual(34); // the whole app (34 routes today), not a handful

    for (const r of routes) {
      const path = r.path
        .replace(/:(id|fileId)\b/g, String(anaFile.id))
        .replace(/:filename\b/, "x.jpg")
        .replace(/:what\b/, "cast")
        .replace(/:\w+/g, "1");
      const res = await (ben as any)[r.method](path).send({});
      if (res.status !== 404) throw new Error(`${r.method.toUpperCase()} ${r.path} answered ${res.status} for another tester`);
    }

    // Routes that name the project in the request body.
    for (const path of ["/api/suggestions/generate", "/api/netflix-ad/generate", "/api/netflix-ad/validate"]) {
      expect((await ben.post(path).send({ fileId: anaFile.id, gapStart: 0, gapEnd: 3 })).status).toBe(404);
    }

    const after = await storage.getFile(anaFile.id);
    expect(after).toEqual(before);
  });

  test("tricks with the project number don't get through", async () => {
    const { ben, anaFile } = await setup();
    const id = anaFile.id;
    for (const path of [`/api/files/${id}abc`, `/api/FILES/${id}`, `/api/Script/${id}`, `/api/files/%3${id}`,
      `/api/files/${id}.0`, `/api/files/0${id}`, `/api/analysis/Transcript/${id}`]) {
      expect((await ben.get(path)).status).toBe(404);
    }
    expect((await ben.post("/api/suggestions/generate").send({ fileId: `${id}abc`, gapStart: 0, gapEnd: 3 })).status).toBe(404);
    expect((await ben.post("/api/suggestions/generate").send({ fileId: [id], gapStart: 0, gapEnd: 3 })).status).toBe(404);
    expect((await ben.get(`/api/files?fileId=${id}`)).status).toBe(404);
  });

  test("the library: each tester sees their own; the owner sees all, labelled", async () => {
    const { owner, ana, ben, a, anaFile, oldFile } = await setup();
    const anaList = (await ana.get("/api/files")).body.map((f: any) => f.id);
    expect(anaList).toContain(anaFile.id);
    expect(anaList).not.toContain(oldFile.id);
    expect((await ben.get("/api/files")).body.map((f: any) => f.id)).not.toContain(anaFile.id);
    expect((await ana.get("/api/files")).body[0].ownerName).toBeUndefined();

    const all = (await owner.get("/api/files")).body;
    expect(all.find((f: any) => f.id === anaFile.id).ownerName).toBe(a.username);
    expect(all.find((f: any) => f.id === oldFile.id).ownerName).toBe("studio-owner");
  });

  test("the uploader and the owner can open a project; old projects are the owner's", async () => {
    const { owner, ana, anaFile, oldFile } = await setup();
    expect((await ana.get(`/api/files/${anaFile.id}`)).status).toBe(200);
    expect((await owner.get(`/api/files/${anaFile.id}`)).status).toBe(200);
    expect((await owner.get(`/api/files/${oldFile.id}`)).status).toBe(200);
    expect((await ana.get(`/api/files/${oldFile.id}`)).status).toBe(404);
  });

  test("speaker pictures and video copies follow the same rule", async () => {
    const { owner, ana, ben, anaFile } = await setup();
    const pic = `/thumbnails/speaker_${anaFile.id}_speaker_1_3.jpg`;
    expect((await ana.get(pic)).status).toBe(200);
    expect((await owner.get(pic)).status).toBe(200);
    expect((await ben.get(pic)).status).toBe(404);
    const video = `/uploads/${encodeURIComponent(anaFile.fileName!)}`;
    expect((await ana.get(video)).status).toBe(200);
    expect((await ben.get(video)).status).toBe(404);
    expect((await ben.get("/uploads/no-such-file.mp4")).status).toBe(404);
  });

  test("a new upload belongs to whoever uploaded it, whatever the request says", async () => {
    const { a } = await setup();
    const created = await storage.createFile({ ...fileData("x.mp4"), ownerId: a.id });
    await storage.updateFile(created.id, { ownerId: 99999, status: "completed" } as any);
    expect((await storage.getFile(created.id))!.ownerId).toBe(a.id);
  });

  test("removing a tester moves their projects to the owner", async () => {
    const { owner, a, anaFile } = await setup();
    const r = await owner.delete(`/api/testers/${a.id}`);
    expect(r.status).toBe(200);
    expect(r.body.projectsMoved).toBe(1);
    const moved = await storage.getFile(anaFile.id);
    expect(moved!.ownerId).toBe((await storage.getUserByUsername("studio-owner"))!.id);
    expect((await owner.get(`/api/files/${anaFile.id}`)).status).toBe(200);
  });

  test("only the owner changes the shared settings", async () => {
    const { owner, ana } = await setup();
    const settings = { audioQuality: "high", processingMode: "balanced", descriptionStyle: "concise", autoProcess: true };
    expect((await ana.post("/api/config").send(settings)).status).toBe(403);
    expect((await ana.get("/api/config")).status).toBe(200);
    expect((await owner.post("/api/config").send(settings)).status).toBe(200);
  });
});

describe("project number rules", () => {
  const req = (path: string, body?: unknown, query: Record<string, unknown> = {}) => ({ path, body, query }) as any;
  test("finds the number wherever a request names it", () => {
    expect(projectIdsIn(req("/files/12"))).toEqual([12]);
    expect(projectIdsIn(req("/files/upload"))).toEqual([]);
    expect(projectIdsIn(req("/files"))).toEqual([]);
    expect(projectIdsIn(req("/ocr/thumbnail/7/a.jpg"))).toEqual([7]);
    expect(projectIdsIn(req("/analysis/7/notes"))).toEqual([7]);
    expect(projectIdsIn(req("/netflix-ad/generate", { fileId: 3 }))).toEqual([3]);
    expect(projectIdsIn(req("/netflix-ad/standards"))).toEqual([]);
    expect(projectIdsIn(req("/files/12abc"))).toBe("bad");
    expect(projectIdsIn(req("/x", { fileId: "3; drop" }))).toBe("bad");
  });
  test("owner sees all; a tester only their own; ownerless is the owner's", () => {
    expect(canSee({ ownerId: 2 }, { userId: 2, owner: false })).toBe(true);
    expect(canSee({ ownerId: 2 }, { userId: 3, owner: false })).toBe(false);
    expect(canSee({ ownerId: null }, { userId: 3, owner: false })).toBe(false);
    expect(canSee({ ownerId: 2 }, { userId: 1, owner: true })).toBe(true);
  });
});
