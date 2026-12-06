/**
 * The owner's Testers page: add a tester, give one a new password, remove one.
 * Owner only. Passwords are made by the server and shown once in the reply;
 * the database keeps only their hash. Resetting or removing signs that
 * person out everywhere. The owner's own account cannot be changed here.
 */
import type { Express } from "express";
import type { IStorage } from "../storage";
import { endSessionsOf, isOwner, requireOwner } from "./index";
import { usageSummary } from "../services/ai-guard";
import { generatePassword, hashPassword, usernameProblem } from "./passwords";

export function registerTesterRoutes(app: Express, storage: IStorage) {
  // The AI spending ledger: today's and the last 30 days' spending, with names.
  app.get("/api/ai-usage", requireOwner, async (_req, res) => {
    const summary = await usageSummary(storage);
    const names = Object.fromEntries((await storage.listUsers()).map((u) => [String(u.id), u.username]));
    res.json({ ...summary, userNames: names });
  });

  app.get("/api/testers", requireOwner, async (_req, res) => {
    const all = await storage.listUsers();
    res.json(all.map((u) => ({ id: u.id, username: u.username, isOwner: isOwner(u.username) })));
  });

  app.post("/api/testers", requireOwner, async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const problem = usernameProblem(username);
    if (problem) return res.status(400).json({ error: problem });
    const taken = (await storage.listUsers()).some((u) => u.username.toLowerCase() === username.toLowerCase());
    if (taken) return res.status(409).json({ error: `"${username}" is already taken.` });
    const password = generatePassword();
    const user = await storage.createUser({ username, password: await hashPassword(password) });
    console.log(`[testers] ${req.session.username} added "${user.username}"`);
    res.status(201).json({ id: user.id, username: user.username, password });
  });

  /** Finds the tester named in the address; answers for itself when it is missing or the owner. */
  async function tester(id: unknown, res: import("express").Response) {
    const n = Number(id);
    const user = Number.isInteger(n) && n > 0 ? await storage.getUser(n) : undefined;
    if (!user) { res.status(404).json({ error: "No such tester." }); return null; }
    if (isOwner(user.username)) { res.status(400).json({ error: "The owner's account can't be changed here." }); return null; }
    return user;
  }

  app.post("/api/testers/:id/password", requireOwner, async (req, res) => {
    const user = await tester(req.params.id, res);
    if (!user) return;
    const password = generatePassword();
    await storage.setUserPassword(user.id, await hashPassword(password));
    await endSessionsOf(user.id);
    console.log(`[testers] ${req.session.username} reset the password of "${user.username}"`);
    res.json({ id: user.id, username: user.username, password });
  });

  app.delete("/api/testers/:id", requireOwner, async (req, res) => {
    const user = await tester(req.params.id, res);
    if (!user) return;
    // Their work is kept: every project they made becomes the owner's.
    const moved = await storage.moveFiles(user.id, req.session.userId!);
    await storage.deleteUser(user.id);
    await endSessionsOf(user.id);
    console.log(`[testers] ${req.session.username} removed "${user.username}" (${moved} project(s) moved to the owner)`);
    res.json({ ok: true, projectsMoved: moved });
  });
}
