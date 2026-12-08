/**
 * Sign-in for the owner and invited testers. No public sign-up.
 *
 * - Every /api route and every served media file (/uploads, /thumbnails)
 *   needs a signed-in session, except the sign-in routes themselves.
 * - Session cookie: httpOnly, SameSite=Lax, Secure in production.
 * - Repeated failed sign-ins are slowed down (per address and per name).
 * - The owner's account is created at start-up from AIAD_OWNER_USERNAME and
 *   AIAD_OWNER_PASSWORD if it does not exist yet. The owner adds testers on
 *   the Testers page (server/auth/testers.ts) or with `npm run user:add`.
 */
import type { Express, NextFunction, Request, Response } from "express";
import { APP_LANGUAGE_CODES } from "@shared/app-languages";
import session from "express-session";
import createMemoryStore from "memorystore";
import connectPgSimple from "connect-pg-simple";
import { databaseUrl, getPool } from "../db";
import { randomBytes } from "crypto";
import type { IStorage } from "../storage";
import { hashPassword, passwordProblem, verifyPassword } from "./passwords";

declare module "express-session" {
  interface SessionData {
    userId?: number;
    username?: string;
  }
}

/* Everything else under /api needs a session. */
/** Paths anyone may call: the sign-in routes, and the build version (a short hash; lets an open tab offer "Reload"). */
const OPEN_API = new Set(["/api/auth/login", "/api/auth/logout", "/api/auth/me", "/api/version"]);
/** Served file folders that need a session. */
const PROTECTED_FILES = ["/uploads", "/thumbnails"];

export const LOGIN_LIMIT = { attempts: 5, windowMs: 15 * 60 * 1000 };
const SESSION_DAYS = 7;

let dummy: Promise<string> | null = null;
const dummyHash = () => (dummy ??= hashPassword(randomBytes(16).toString("hex")));

/** Where failed sign-ins are counted: in memory (development, tests) or in Postgres (H2 item 4). */
export interface SignInLimit {
  /** Milliseconds until the key may try again; 0 when it may try now. */
  blocked(key: string): Promise<number>;
  fail(key: string): Promise<void>;
  clear(key: string): Promise<void>;
}

/** Counts failed sign-ins per key; blocks a key after LOGIN_LIMIT.attempts within the window. */
export class LoginThrottle implements SignInLimit {
  private fails = new Map<string, { count: number; first: number }>();
  constructor(private limit = LOGIN_LIMIT, private now = () => Date.now()) {}
  async blocked(key: string): Promise<number> {
    const f = this.fails.get(key);
    if (!f) return 0;
    const left = f.first + this.limit.windowMs - this.now();
    if (left <= 0) { this.fails.delete(key); return 0; }
    return f.count >= this.limit.attempts ? left : 0;
  }
  async fail(key: string) {
    const f = this.fails.get(key);
    if (!f || f.first + this.limit.windowMs <= this.now()) this.fails.set(key, { count: 1, first: this.now() });
    else f.count++;
  }
  async clear(key: string) {
    this.fails.delete(key);
  }
}

/**
 * The same limit kept in Postgres (table login_fails): it survives restarts and
 * holds across every copy of the server during a release.
 */
export class PgLoginThrottle implements SignInLimit {
  constructor(private pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }, private limit = LOGIN_LIMIT, private now = () => Date.now()) {}
  async blocked(key: string): Promise<number> {
    const { rows } = await this.pool.query(`SELECT count, first_at FROM login_fails WHERE key = $1`, [key]);
    if (!rows.length) return 0;
    const left = new Date(rows[0].first_at).getTime() + this.limit.windowMs - this.now();
    if (left <= 0) { await this.clear(key); return 0; }
    return rows[0].count >= this.limit.attempts ? left : 0;
  }
  async fail(key: string) {
    const now = new Date(this.now());
    const windowStart = new Date(this.now() - this.limit.windowMs);
    // One statement, so two copies of the server counting at once both count.
    await this.pool.query(
      `INSERT INTO login_fails (key, count, first_at) VALUES ($1, 1, $2)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN login_fails.first_at <= $3 THEN 1 ELSE login_fails.count + 1 END,
         first_at = CASE WHEN login_fails.first_at <= $3 THEN $2 ELSE login_fails.first_at END`,
      [key, now, windowStart],
    );
  }
  async clear(key: string) {
    await this.pool.query(`DELETE FROM login_fails WHERE key = $1`, [key]);
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const p = req.path;
  const needs = (p.startsWith("/api/") && !OPEN_API.has(p)) || PROTECTED_FILES.some((f) => p === f || p.startsWith(f + "/"));
  if (!needs || req.session?.userId) return next();
  res.status(401).json({ error: "Please sign in." });
}

function sessionSecret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set (at least 32 characters) in production.");
  // Development: a new secret each start, so sessions end when the server restarts.
  return randomBytes(32).toString("hex");
}

/** Sessions live in Postgres when there is a database (they survive restarts), else in memory. */
function sessionStore(): session.Store {
  if (databaseUrl()) {
    const PgStore = connectPgSimple(session);
    // The table comes from the migrations (shared/schema.ts, userSessions).
    return new PgStore({ pool: getPool(), tableName: "user_sessions", createTableIfMissing: false, pruneSessionInterval: 60 * 60 });
  }
  const MemoryStore = createMemoryStore(session);
  return new MemoryStore({ checkPeriod: 60 * 60 * 1000 });
}

/** The owner's sign-in name (from AIAD_OWNER_USERNAME), or null if none is set. */
export function ownerName(): string | null {
  return process.env.AIAD_OWNER_USERNAME?.trim() || null;
}

/** The owner's private planning page (claude.ai, opens only for the owner's own account). Override with PM_PAGE_URL. */
const PM_PAGE_URL = process.env.PM_PAGE_URL || "https://claude.ai/artifact/Ay7Y54T5p1pyQ7angbqvE8";
/** What "who is signed in" answers; the planning link goes to the owner only. */
export const whoIs = (username: string, language: string | null) =>
  isOwner(username) ? { username, isOwner: true, language, pmUrl: PM_PAGE_URL } : { username, isOwner: false, language };

export function isOwner(username: string | undefined): boolean {
  const owner = ownerName();
  return !!owner && username === owner;
}

/** Only the owner may continue. */
export function requireOwner(req: Request, res: Response, next: NextFunction) {
  if (isOwner(req.session?.username)) return next();
  res.status(403).json({ error: "Only the owner can do this." });
}

let activeStore: session.Store | null = null;

/** Signs a user out everywhere (after their password is reset or their account removed). */
export async function endSessionsOf(userId: number): Promise<void> {
  if (databaseUrl()) {
    await getPool().query(`DELETE FROM user_sessions WHERE (sess->>'userId')::int = $1`, [userId]);
    return;
  }
  const store = activeStore;
  if (!store?.all) return;
  const all = await new Promise<Record<string, session.SessionData> | session.SessionData[] | null | undefined>((resolve, reject) =>
    store.all!((err, s) => (err ? reject(err) : resolve(s))),
  );
  const entries = Array.isArray(all) ? [] : Object.entries(all ?? {});
  await Promise.all(entries.filter(([, s]) => s.userId === userId).map(([sid]) =>
    new Promise<void>((resolve) => store.destroy(sid, () => resolve()))));
}

/** Creates the owner's account from the environment if it does not exist yet. */
export async function ensureOwner(storage: IStorage): Promise<void> {
  const username = process.env.AIAD_OWNER_USERNAME?.trim();
  const password = process.env.AIAD_OWNER_PASSWORD;
  if (!username || !password) return;
  if (await storage.getUserByUsername(username)) return;
  const problem = passwordProblem(password);
  if (problem) throw new Error(`AIAD_OWNER_PASSWORD: ${problem}`);
  await storage.createUser({ username, password: await hashPassword(password) });
  console.log(`Created the owner's account "${username}".`);
}

/** Session, the sign-in routes and the guard. Call before any route or static folder. */
export function setupAuth(app: Express, storage: IStorage, opts: { throttle?: SignInLimit } = {}) {
  const production = process.env.NODE_ENV === "production";
  const store = sessionStore();
  activeStore = store;
  if (production) app.set("trust proxy", 1); // behind AWS's load balancer, for Secure cookies

  app.use(session({
    name: "aiad.sid",
    secret: sessionSecret(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store,
    cookie: { httpOnly: true, sameSite: "lax", secure: production, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 },
  }));

  const throttle: SignInLimit = opts.throttle ?? (databaseUrl() ? new PgLoginThrottle(getPool()) : new LoginThrottle());

  app.post("/api/auth/login", async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const keys = [`ip:${req.ip}`, `user:${username.toLowerCase()}`];
    const wait = Math.max(...(await Promise.all(keys.map((k) => throttle.blocked(k)))));
    if (wait > 0) {
      res.set("Retry-After", String(Math.ceil(wait / 1000)));
      return res.status(429).json({ error: `Too many attempts. Try again in ${Math.ceil(wait / 60000)} minutes.` });
    }
    const user = username && password ? await storage.getUserByUsername(username) : undefined;
    // An unknown name still costs one hash check, so timing does not reveal which names exist.
    const ok = await verifyPassword(password, user?.password ?? (await dummyHash()));
    if (!user || !ok) {
      await Promise.all(keys.map((k) => throttle.fail(k)));
      return res.status(401).json({ error: "Wrong name or password." });
    }
    await Promise.all(keys.map((k) => throttle.clear(k)));
    // New session id on sign-in, so an id set before sign-in cannot be reused.
    req.session.regenerate((err) => {
      if (err) return res.status(500).json({ error: "Could not sign in." });
      req.session.userId = user.id;
      req.session.username = user.username;
      res.json(whoIs(user.username, user.language ?? null));
    });
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(() => {
      res.clearCookie("aiad.sid");
      res.json({ ok: true });
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: "Please sign in." });
    const user = await storage.getUser(req.session.userId);
    res.json(whoIs(req.session.username ?? "", user?.language ?? null));
  });

  app.use(requireAuth);

  // The app language follows the person to any browser they sign in from.
  app.put("/api/auth/language", async (req, res) => {
    const language = req.body?.language;
    if (!APP_LANGUAGE_CODES.includes(language)) return res.status(400).json({ error: "Unknown language." });
    await storage.setUserLanguage(req.session.userId!, language);
    res.json({ language });
  });

  // The owner changes their own password (testers get new ones from the owner
  // on the Testers page). Needs the current password; wrong guesses count
  // toward the same limit as sign-in. Signs out the owner's other devices.
  app.post("/api/auth/password", requireOwner, async (req, res) => {
    const current = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const next = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    const userId = req.session.userId!;
    const user = await storage.getUser(userId);
    if (!user) return res.status(401).json({ error: "Please sign in." });
    const key = `user:${user.username.toLowerCase()}`;
    const wait = await throttle.blocked(key);
    if (wait > 0) {
      res.set("Retry-After", String(Math.ceil(wait / 1000)));
      return res.status(429).json({ error: `Too many attempts. Try again in ${Math.ceil(wait / 60000)} minutes.` });
    }
    if (!(await verifyPassword(current, user.password))) {
      await throttle.fail(key);
      return res.status(400).json({ error: "Your current password is not right." });
    }
    const problem = passwordProblem(next);
    if (problem) return res.status(400).json({ error: problem });
    if (next === current) return res.status(400).json({ error: "Choose a password different from the current one." });
    await throttle.clear(key);
    await storage.setUserPassword(user.id, await hashPassword(next));
    await endSessionsOf(user.id);
    req.session.regenerate((err) => {
      if (err) return res.status(500).json({ error: "Password changed, but please sign in again." });
      req.session.userId = user.id;
      req.session.username = user.username;
      console.log(`[auth] "${user.username}" changed their password`);
      res.json({ ok: true });
    });
  });
}
