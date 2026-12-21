import { createHmac, randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { finalCheck } from "@shared/final-check";
import { mediaStatus } from "@shared/media-retention";
import { canSee, viewerOf, type Viewer } from "../auth/project-access";
import { savedCheckFacts } from "../services/final-check";
import type { IStorage } from "../storage";
import { finalSummary, readiness, summaryPaths, summaryReference, type Finding } from "../../contracts/narratecue/v1/final-summary";

export function localBridgeEnabled(env: NodeJS.ProcessEnv) {
  return env.NODE_ENV === "development" && env.NARRATECUE_ZOL10_LOCAL === "1";
}

const identity = { ok: true, service: "narratecue", schemaVersion: "1.0" };
const ttlMs = 10 * 60_000;
type Link = { sessionId: string; userId: number; fileId: number; revision: string; expires: number };
const missing = (res: Response) => res.status(404).json({ error: "not_found" });
const local = (req: Request) =>
  ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") &&
  ["localhost", "127.0.0.1", "[::1]"].includes(req.hostname) &&
  !req.get("forwarded") && !req.get("x-forwarded-for") && !req.get("x-forwarded-host");

/** Mount after sign-in and projectGate. A reference is a temporary lookup key,
 * never an access credential. No OAuth tokens or session IDs cross this API. */
export function createLocalBridge(store: IStorage, now = Date.now) {
  const router = Router();
  const links = new Map<string, Link>();
  const key = randomBytes(32);
  const fingerprint = (data: unknown) =>
    createHmac("sha256", key).update(JSON.stringify(data)).digest("hex").slice(0, 32);

  async function inspect(fileId: number, viewer: Viewer) {
    const file = await store.getFile(fileId);
    if (!file || !canSee(file, viewer) || mediaStatus(file).state === "expired") return null;
    const source = (f: typeof file) => [f.id, f.ownerId, f.createdAt, f.s3Key, f.fileName, f.originalName,
      f.size, f.frameRate, f.startTimecode, f.metadata];
    const initial = fingerprint(source(file));
    const rows = await store.getScriptSegments(fileId);
    const { facts, chosen, unchecked } = await savedCheckFacts(store, fileId, rows);
    // A reviewer can edit a line while we are reading its takes.
    const [latest, comments] = await Promise.all([store.getScriptSegments(fileId), store.countOpenComments(fileId)]);
    const current = await store.getFile(fileId);
    if (!current || !canSee(current, viewer) || mediaStatus(current).state === "expired" ||
        fingerprint(source(current)) !== initial) return null;

    if (fingerprint([rows, facts.openComments]) !== fingerprint([latest, comments])) return "stale";

    const check = finalCheck(rows, { ...facts, title: file.originalName });
    // Allowlist fields. Messages and substitution values can include the title.
    const items: Finding[] = check.items.map(({ code, severity, audioOnly, segmentId, startMs }) =>
      ({ code, severity, audioOnly, segmentId, startMs }));
    const pending = new Set(unchecked.map(t => t.lineId));
    for (const row of rows) {
      if (pending.has(row.id)) items.push({ code: "qc_pending", segmentId: row.id,
        startMs: row.startMs, severity: "block", audioOnly: true });
    }
    const revision = fingerprint([initial, rows, chosen, facts, items]);
    return { revision, lines: check.lines, ...readiness(items), items };
  }

  function guard(req: Request, res: Response) {
    res.set("Cache-Control", "no-store");
    if (!local(req)) { missing(res); return null; }
    const viewer = viewerOf(req);
    if (!viewer || !req.sessionID) { res.status(401).json({ error: "sign_in" }); return null; }
    return viewer;
  }
  router.get(summaryPaths.health, (req, res) => {
    if (guard(req, res)) res.json(identity);
  });
  router.get(summaryPaths.capabilities, (req, res) => {
    if (guard(req, res)) res.json({ ...identity, capabilities: ["final-summary"] });
  });
  router.post(summaryPaths.reference, async (req, res, next) => {
    try {
      const viewer = guard(req, res);
      if (!viewer) return;
      if (!/^[1-9]\d{0,8}$/.test(req.params.fileId)) return missing(res);
      const fileId = Number(req.params.fileId);
      const snapshot = await inspect(fileId, viewer);
      if (!snapshot) return missing(res);
      if (snapshot === "stale") return res.status(409).json({ error: "stale" });
      const projectRef = randomBytes(16).toString("hex");
      for (const [ref, link] of Array.from(links)) if (link.expires <= now()) links.delete(ref);
      if (links.size >= 512) return res.status(429).json({ error: "busy" });
      links.set(projectRef, { sessionId: req.sessionID, userId: viewer.userId, fileId, revision: snapshot.revision, expires: now() + ttlMs });
      return res.json({ projectRef, revision: snapshot.revision });
    } catch (error) { next(error); }
  });
  router.post(summaryPaths.summary, async (req, res, next) => {
    try {
      const viewer = guard(req, res);
      if (!viewer) return;
      const parsed = summaryReference.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: "invalid_reference" });
      const { projectRef, revision } = parsed.data;
      const link = links.get(projectRef);
      if (!link || link.userId !== viewer.userId || link.sessionId !== req.sessionID || link.expires <= now()) return missing(res);
      const snapshot = await inspect(link.fileId, viewer);
      if (!snapshot || link.expires <= now()) return missing(res);
      if (snapshot === "stale" || snapshot.revision !== revision || link.revision !== revision)
        return res.status(409).json({ error: "stale" });
      return res.json(finalSummary.parse({ ...snapshot, projectRef, schemaVersion: identity.schemaVersion,
        source: "local_narratecue", timeBasis: "source-ms", deliveryAuthorized: false }));
    } catch (error) { next(error); }
  });
  return router;
}
