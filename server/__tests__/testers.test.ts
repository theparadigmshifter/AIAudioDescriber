import express from "express";
import request from "supertest";
import { setupAuth } from "../auth";
import { registerTesterRoutes } from "../auth/testers";
import { hashPassword, verifyPassword } from "../auth/passwords";
import { MemStorage } from "../storage";

const OWNER_PASSWORD = "owner password long";

async function makeApp() {
  const storage = new MemStorage();
  await storage.createUser({ username: "studio-owner", password: await hashPassword(OWNER_PASSWORD) });
  const app = express();
  app.use(express.json());
  setupAuth(app, storage);
  registerTesterRoutes(app, storage);
  app.get("/api/files", (_req, res) => res.json([]));
  return { app, storage };
}

async function signIn(app: express.Express, username: string, password: string) {
  const agent = request.agent(app);
  const r = await agent.post("/api/auth/login").send({ username, password });
  expect(r.status).toBe(200);
  return agent;
}

describe("Testers page (owner only)", () => {
  const saved = process.env.AIAD_OWNER_USERNAME;
  beforeAll(() => { process.env.AIAD_OWNER_USERNAME = "studio-owner"; });
  afterAll(() => { process.env.AIAD_OWNER_USERNAME = saved; });
  beforeEach(() => jest.spyOn(console, "log").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  test("the owner adds a tester, who signs in with the password shown once", async () => {
    const { app, storage } = await makeApp();
    const owner = await signIn(app, "studio-owner", OWNER_PASSWORD);
    // Only the owner gets the link to the private planning page.
    expect((await owner.get("/api/auth/me")).body).toEqual({ username: "studio-owner", isOwner: true, language: null, pmUrl: expect.stringMatching(/^https:\/\//) });

    const added = await owner.post("/api/testers").send({ username: " ana.tester " });
    expect(added.status).toBe(201);
    expect(added.body.username).toBe("ana.tester");
    expect(added.body.password).toMatch(/^[A-Za-z0-9_-]{20}$/);
    const stored = await storage.getUserByUsername("ana.tester");
    expect(stored!.password).not.toContain(added.body.password); // only the hash is kept
    expect(await verifyPassword(added.body.password, stored!.password)).toBe(true);

    const list = (await owner.get("/api/testers")).body;
    expect(list).toEqual([
      { id: expect.any(Number), username: "studio-owner", isOwner: true },
      { id: added.body.id, username: "ana.tester", isOwner: false },
    ]);
    expect(JSON.stringify(list)).not.toMatch(/password|scrypt/);

    const ana = await signIn(app, "ana.tester", added.body.password);
    expect((await ana.get("/api/auth/me")).body).toEqual({ username: "ana.tester", isOwner: false, language: null });
  });

  test("testers and signed-out visitors cannot use it", async () => {
    const { app } = await makeApp();
    const owner = await signIn(app, "studio-owner", OWNER_PASSWORD);
    const { body } = await owner.post("/api/testers").send({ username: "ana" });
    const ana = await signIn(app, "ana", body.password);
    expect((await ana.get("/api/testers")).status).toBe(403);
    expect((await ana.post("/api/testers").send({ username: "sneaky" })).status).toBe(403);
    expect((await ana.delete("/api/testers/1")).status).toBe(403);
    expect((await request(app).get("/api/testers")).status).toBe(401);
  });

  test("bad and duplicate names are refused", async () => {
    const { app } = await makeApp();
    const owner = await signIn(app, "studio-owner", OWNER_PASSWORD);
    for (const username of ["ab", "has space", "../x", "a".repeat(41), "", 42]) {
      expect((await owner.post("/api/testers").send({ username })).status).toBe(400);
    }
    expect((await owner.post("/api/testers").send({ username: "Ana" })).status).toBe(201);
    expect((await owner.post("/api/testers").send({ username: "ana" })).status).toBe(409);
    expect((await owner.post("/api/testers").send({ username: "STUDIO-OWNER" })).status).toBe(409);
  });

  test("a new password replaces the old one and signs the tester out", async () => {
    const { app } = await makeApp();
    const owner = await signIn(app, "studio-owner", OWNER_PASSWORD);
    const { body } = await owner.post("/api/testers").send({ username: "ana" });
    const ana = await signIn(app, "ana", body.password);
    expect((await ana.get("/api/files")).status).toBe(200);

    const reset = await owner.post(`/api/testers/${body.id}/password`);
    expect(reset.status).toBe(200);
    expect(reset.body.password).not.toBe(body.password);
    expect((await ana.get("/api/files")).status).toBe(401); // signed out
    expect((await request(app).post("/api/auth/login").send({ username: "ana", password: body.password })).status).toBe(401);
    await signIn(app, "ana", reset.body.password);
  });

  test("removing a tester signs them out and deletes the account", async () => {
    const { app, storage } = await makeApp();
    const owner = await signIn(app, "studio-owner", OWNER_PASSWORD);
    const { body } = await owner.post("/api/testers").send({ username: "ana" });
    const ana = await signIn(app, "ana", body.password);
    expect((await owner.delete(`/api/testers/${body.id}`)).status).toBe(200);
    expect((await ana.get("/api/files")).status).toBe(401);
    expect(await storage.getUserByUsername("ana")).toBeUndefined();
    expect((await owner.delete(`/api/testers/${body.id}`)).status).toBe(404);
  });

  test("the owner's own account can't be reset or removed here", async () => {
    const { app, storage } = await makeApp();
    const owner = await signIn(app, "studio-owner", OWNER_PASSWORD);
    const me = (await storage.getUserByUsername("studio-owner"))!;
    expect((await owner.delete(`/api/testers/${me.id}`)).status).toBe(400);
    expect((await owner.post(`/api/testers/${me.id}/password`)).status).toBe(400);
    expect((await owner.delete("/api/testers/abc")).status).toBe(404);
    expect((await owner.get("/api/files")).status).toBe(200); // still signed in
  });

  test("with no owner name set, nobody is the owner", async () => {
    const { app } = await makeApp();
    delete process.env.AIAD_OWNER_USERNAME;
    try {
      const someone = await signIn(app, "studio-owner", OWNER_PASSWORD);
      expect((await someone.get("/api/testers")).status).toBe(403);
    } finally {
      process.env.AIAD_OWNER_USERNAME = "studio-owner";
    }
  });
});
