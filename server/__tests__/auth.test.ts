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
  app.get("/api/version", (_req, res) => res.json({ version: "abc" }));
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
    // The build version is open (a short hash), so even the sign-in page can offer "Reload".
    expect((await request(app).get("/api/version")).status).toBe(200);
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
    expect((await agent.get("/api/auth/me")).body).toEqual({ username: "owner", isOwner: false, language: null });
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

describe("change my password (owner only)", () => {
  const NEW = "a brand new password";
  const saved = process.env.AIAD_OWNER_USERNAME;
  beforeAll(() => { process.env.AIAD_OWNER_USERNAME = "owner"; });
  afterAll(() => { process.env.AIAD_OWNER_USERNAME = saved; });
  beforeEach(() => jest.spyOn(console, "log").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  test("testers can't use it", async () => {
    const storage = new MemStorage();
    await storage.createUser({ username: "owner", password: await hashPassword(PASSWORD) });
    await storage.createUser({ username: "ana", password: await hashPassword(PASSWORD) });
    const app = express();
    app.use(express.json());
    setupAuth(app, storage);
    const ana = request.agent(app);
    expect((await ana.post("/api/auth/login").send({ username: "ana", password: PASSWORD })).status).toBe(200);
    const r = await ana.post("/api/auth/password").send({ currentPassword: PASSWORD, newPassword: NEW });
    expect(r.status).toBe(403);
    expect(await verifyPassword(PASSWORD, (await storage.getUserByUsername("ana"))!.password)).toBe(true);
  });

  async function signedIn(app: express.Express) {
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/login").send({ username: "owner", password: PASSWORD })).status).toBe(200);
    return agent;
  }

  test("needs the current password, keeps this device signed in, signs out the others", async () => {
    const app = await makeApp();
    const here = await signedIn(app);
    const phone = await signedIn(app);
    expect((await request(app).post("/api/auth/password").send({ currentPassword: PASSWORD, newPassword: NEW })).status).toBe(401);

    const r = await here.post("/api/auth/password").send({ currentPassword: PASSWORD, newPassword: NEW });
    expect(r.status).toBe(200);
    expect((await here.get("/api/files")).status).toBe(200);
    expect((await phone.get("/api/files")).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ username: "owner", password: PASSWORD })).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ username: "owner", password: NEW })).status).toBe(200);
  });

  test("refuses a wrong current password, a short one, and the same one", async () => {
    const app = await makeApp();
    const me = await signedIn(app);
    const wrong = await me.post("/api/auth/password").send({ currentPassword: "not my password", newPassword: NEW });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toMatch(/current password/);
    expect((await me.post("/api/auth/password").send({ currentPassword: PASSWORD, newPassword: "short" })).body.error).toMatch(/12/);
    expect((await me.post("/api/auth/password").send({ currentPassword: PASSWORD, newPassword: PASSWORD })).body.error).toMatch(/different/);
    expect((await me.post("/api/auth/password").send({})).status).toBe(400);
    expect((await me.get("/api/files")).status).toBe(200); // nothing changed, still signed in
  });

  test("guessing the current password is limited like sign-in", async () => {
    let now = 0;
    const app = await makeApp(new LoginThrottle({ attempts: 3, windowMs: 60_000 }, () => now));
    const me = await signedIn(app);
    for (let i = 0; i < 3; i++) await me.post("/api/auth/password").send({ currentPassword: `guess number ${i}`, newPassword: NEW });
    expect((await me.post("/api/auth/password").send({ currentPassword: PASSWORD, newPassword: NEW })).status).toBe(429);
    now = 61_000;
    expect((await me.post("/api/auth/password").send({ currentPassword: PASSWORD, newPassword: NEW })).status).toBe(200);
  });
});

describe("app language on the account", () => {
  test("saved on the account and returned at sign-in and by /me", async () => {
    const agent = request.agent(await makeApp());
    const first = await agent.post("/api/auth/login").send({ username: "owner", password: PASSWORD });
    expect(first.body.language).toBeNull();
    expect((await agent.put("/api/auth/language").send({ language: "xx" })).status).toBe(400);
    expect((await agent.put("/api/auth/language").send({ language: "es" })).body).toEqual({ language: "es" });
    expect((await agent.get("/api/auth/me")).body.language).toBe("es");
    await agent.post("/api/auth/logout");
    expect((await agent.put("/api/auth/language").send({ language: "en" })).status).toBe(401);
    const again = await agent.post("/api/auth/login").send({ username: "owner", password: PASSWORD });
    expect(again.body.language).toBe("es");
  });
});
