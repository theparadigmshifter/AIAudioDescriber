/**
 * Line review, like a translation tool: status, locking a take for the final
 * render, and comments. See shared/line-review.ts for the rules.
 * Anyone with access to the project may do these (owner decision, Dec 5 2026).
 */
import { Router, type Request } from "express";
import { storage } from "../storage";
import { currentAiReview, toEditorSegment } from "@shared/script";
import { getOrCreateScript } from "../services/script-store";
import { scoreScript } from "../services/line-score";
import { effectiveScore } from "@shared/line-review";
import { asLineStatus, LINE_STATUSES, setStatusBlockedReason, takeToLock, type LineStatus } from "@shared/line-review";

export const reviewRouter = Router();

const userOf = (req: Request): number | null => req.session?.userId ?? null;
const COMMENT_MAX = 2000;

/** The description line, if it belongs to this project. */
async function lineOf(req: Request) {
  const fileId = parseInt(req.params.fileId);
  const segment = await storage.getScriptSegment(parseInt(req.params.segmentId));
  if (!segment || segment.fileId !== fileId) return null;
  return segment;
}

reviewRouter.post("/script/:fileId/segments/:segmentId/status", async (req, res) => {
  const seg = await lineOf(req);
  if (!seg) return res.status(404).json({ error: "Line not found" });
  if (seg.type !== "ad") return res.status(400).json({ error: "Only description lines have a review status" });
  const to = req.body?.status;
  if (!(LINE_STATUSES as readonly unknown[]).includes(to)) return res.status(400).json({ error: "Unknown status" });
  const blocked = setStatusBlockedReason(asLineStatus(seg.reviewStatus), to as LineStatus, seg.description);
  if (blocked) return res.status(409).json({ error: blocked });
  const updated = await storage.updateScriptSegment(seg.id, { reviewStatus: to, statusBy: userOf(req), statusAt: new Date() });
  res.json({ segment: toEditorSegment(updated) });
});

/**
 * "Approve all ≥ X%" (owner, Dec 6, 2026): approves every draft or needs-review
 * line with words whose rule score (server/services/line-score.ts) is at least
 * `min` (or, when the line has a current AI review, the lower of the two). Lines below the level, and lines with open comments, stay as they are
 * for the person to review by hand. Never edits words.
 */
reviewRouter.post("/script/:fileId/approve-all", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const min = Number(req.body?.min);
  if (!Number.isInteger(min) || min < 0 || min > 100) return res.status(400).json({ error: "The level must be a whole number from 0 to 100." });
  const file = await storage.getFile(fileId);
  const rows = file ? await getOrCreateScript(fileId) : null;
  if (!file || rows === null) return res.status(404).json({ error: "File not found" });
  const scores = scoreScript(rows, file.audience === "children" ? "children" : "general");
  const comments = await storage.countOpenComments(fileId);
  let approved = 0, belowLevel = 0, withComments = 0;
  for (const r of rows) {
    if (r.type !== "ad" || !r.description.trim()) continue;
    const status = asLineStatus(r.reviewStatus);
    if (status !== "draft" && status !== "needs_review") continue;
    if (effectiveScore(scores.get(r.id)?.score, currentAiReview(r).aiScore) < min) { belowLevel++; continue; }
    if ((comments[r.id] ?? 0) > 0) { withComments++; continue; }
    await storage.updateScriptSegment(r.id, { reviewStatus: "approved", statusBy: userOf(req), statusAt: new Date() });
    approved++;
  }
  res.json({ approved, belowLevel, withComments, min });
});

// Lock the line with a take (the newest that reads it as written, or `takeId`).
reviewRouter.post("/script/:fileId/segments/:segmentId/lock", async (req, res) => {
  const seg = await lineOf(req);
  if (!seg) return res.status(404).json({ error: "Line not found" });
  if (seg.type !== "ad") return res.status(400).json({ error: "Only description lines can be locked" });
  if (asLineStatus(seg.reviewStatus) === "locked") return res.status(409).json({ error: "This line is already locked." });
  const wanted = req.body?.takeId === undefined ? undefined : Number(req.body.takeId);
  const picked = takeToLock(seg.description, await storage.listTakes(seg.id, 200), wanted);
  if ("error" in picked) return res.status(409).json({ error: picked.error });
  const updated = await storage.updateScriptSegment(seg.id, {
    reviewStatus: "locked", lockedTakeId: picked.take.id, statusBy: userOf(req), statusAt: new Date(),
  });
  res.json({ segment: toEditorSegment(updated) });
});

/**
 * "Lock all approved" (owner, Dec 6, 2026), from the Final export window: locks
 * every approved line with its take (the newest that reads it as written).
 * Lines without such a take stay approved and are counted, so the person can
 * listen to them first. Never edits words.
 */
reviewRouter.post("/script/:fileId/lock-approved", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const rows = (await storage.getFile(fileId)) ? await getOrCreateScript(fileId) : null;
  if (rows === null) return res.status(404).json({ error: "File not found" });
  let locked = 0, noTake = 0;
  for (const r of rows) {
    if (r.type !== "ad" || !r.description.trim() || asLineStatus(r.reviewStatus) !== "approved") continue;
    const picked = takeToLock(r.description, await storage.listTakes(r.id, 200));
    if ("error" in picked) { noTake++; continue; }
    await storage.updateScriptSegment(r.id, { reviewStatus: "locked", lockedTakeId: picked.take.id, statusBy: userOf(req), statusAt: new Date() });
    locked++;
  }
  res.json({ locked, noTake });
});

// "Unlock to edit": the line goes back to Needs review.
reviewRouter.post("/script/:fileId/segments/:segmentId/unlock", async (req, res) => {
  const seg = await lineOf(req);
  if (!seg) return res.status(404).json({ error: "Line not found" });
  if (asLineStatus(seg.reviewStatus) !== "locked") return res.status(409).json({ error: "This line isn't locked." });
  const updated = await storage.updateScriptSegment(seg.id, {
    reviewStatus: "needs_review", lockedTakeId: null, statusBy: userOf(req), statusAt: new Date(),
  });
  res.json({ segment: toEditorSegment(updated) });
});

async function withAuthors(rows: Awaited<ReturnType<typeof storage.listComments>>) {
  const names = new Map<number, string>();
  for (const id of Array.from(new Set(rows.map((r) => r.userId).filter((x): x is number => x !== null)))) {
    const u = await storage.getUser(id);
    if (u) names.set(id, u.username);
  }
  return rows.map((c) => ({
    id: c.id, body: c.body, author: c.userId !== null ? names.get(c.userId) ?? "Someone" : "Someone",
    resolved: c.resolvedAt !== null, createdAt: c.createdAt,
  }));
}

reviewRouter.get("/script/:fileId/segments/:segmentId/comments", async (req, res) => {
  const seg = await lineOf(req);
  if (!seg) return res.status(404).json({ error: "Line not found" });
  res.json({ comments: await withAuthors(await storage.listComments(seg.id)) });
});

reviewRouter.post("/script/:fileId/segments/:segmentId/comments", async (req, res) => {
  const seg = await lineOf(req);
  if (!seg) return res.status(404).json({ error: "Line not found" });
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body) return res.status(400).json({ error: "Write a comment first" });
  if (body.length > COMMENT_MAX) return res.status(400).json({ error: `Keep comments under ${COMMENT_MAX} characters` });
  await storage.addComment({ fileId: seg.fileId, segmentId: seg.id, userId: userOf(req), body });
  res.json({ comments: await withAuthors(await storage.listComments(seg.id)) });
});

reviewRouter.post("/script/:fileId/comments/:commentId/resolve", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const c = await storage.getComment(parseInt(req.params.commentId));
  if (!c || c.fileId !== fileId) return res.status(404).json({ error: "Comment not found" });
  await storage.setCommentResolved(c.id, req.body?.resolved !== false);
  res.json({ comments: await withAuthors(await storage.listComments(c.segmentId)) });
});
