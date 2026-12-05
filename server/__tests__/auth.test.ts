import express from "express";
import request from "supertest";
import { LoginThrottle, ensureOwner, setupAuth } from "../auth";
import { generatePassword, hashPassword, passwordProblem, verifyPassword } from "../auth/passwords";
import { MemStorage } from "../storage";

const PASSWORD = "correct horse battery";

async function makeApp(throttle?: LoginThrottle) {
  const storage = new MemStorage();
  await storage.createUser({ username: "owner", password: await hashPassword(PASSWORD) });
  const app = express();
  app.use(express.json());
  setupAuth(app, storage, { throttle });
  app.get("/api/files", (_req, res) => res.json(["private"]));
  app.get("/uploads/:name", (_req, res) => res.send("video bytes"));
  app.get("/", (_req, res) => res.send("app page"));
  return app;
}

describe("passwords", () => {
  test("stored only as a salted hash, and verified", async () => {
    const h = await hashPassword(PASSWORD);
    expect(h).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(h).not.toContain(PASSWORD);
    expect(await hashPassword(PASSWORD)).not.toBe(h); // new salt each time
    expect(await verifyPassword(PASSWORD, h)).toBe(true);
    expect(await verifyPassword("wrong password!!", h)).toBe(false);
    expect(await verifyPassword(PASSWORD, "plain-text")).toBe(false);
  });
  test("rules and generated passwords", () => {
    expect(passwordProblem("short")).toMatch(/12/);
    expect(passwordProblem(generatePassword())).toBeNull();
  });
});

describe("sign-in guard", () => {
  test("signed out: API and media are refused, the page itself loads", async () => {
    const app = await makeApp();
    expect((await request(app).get("/api/files")).status).toBe(401);
    expect((await request(app).get("/uploads/clip.mp4")).status).toBe(401);
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/")).status).toBe(200);
  });

  test("wrong password refused; right password opens API and media; sign-out closes them", async () => {
    const app = await makeApp();
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/login").send({ username: "owner", password: "nope nope nope" })).status).toBe(401);
    expect((await agent.post("/api/auth/login").send({ username: "nobody", password: PASSWORD })).status).toBe(401);
    const ok = await agent.post("/api/auth/login").send({ username: "owner", password: PASSWORD });
    expect(ok.status).toBe(200);
    const cookie = String(ok.headers["set-cookie"]);
    expect(cookie).toMatch(/aiad\.sid=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect((await agent.get("/api/files")).body).toEqual(["private"]);
    expect((await agent.get("/uploads/clip.mp4")).text).toBe("video bytes");
    expect((await agent.get("/api/auth/me")).body).toEqual({ username: "owner", isOwner: false });
    await agent.post("/api/auth/logout");
    expect((await agent.get("/api/files")).status).toBe(401);
  });

  test("repeated failures are blocked, even with the right password, until the window passes", async () => {
    let now = 0;
    const app = await makeApp(new LoginThrottle({ attempts: 5, windowMs: 60_000 }, () => now));
    for (let i = 0; i < 5; i++) await request(app).post("/api/auth/login").send({ username: "owner", password: "guess guess guess" });
    const blocked = await request(app).post("/api/auth/login").send({ username: "owner", password: PASSWORD });
    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBeDefined();
    now = 61_000;
    expect((await request(app).post("/api/auth/login").send({ username: "owner", password: PASSWORD })).status).toBe(200);
  });
});

describe("owner account from the environment", () => {
  const env = { ...process.env };
  afterEach(() => { process.env = { ...env }; });

  test("created once, with a hashed password", async () => {
    const storage = new MemStorage();
    process.env.AIAD_OWNER_USERNAME = "studio-owner";
    process.env.AIAD_OWNER_PASSWORD = PASSWORD;
    await ensureOwner(storage);
    await ensureOwner(storage);
    const u = await storage.getUserByUsername("studio-owner");
    expect(u?.password).toMatch(/^scrypt\$/);
    expect(await verifyPassword(PASSWORD, u!.password)).toBe(true);
  });

  test("a weak owner password stops the start-up", async () => {
    process.env.AIAD_OWNER_USERNAME = "studio-owner";
    process.env.AIAD_OWNER_PASSWORD = "short";
    await expect(ensureOwner(new MemStorage())).rejects.toThrow(/12 characters/);
  });
});
