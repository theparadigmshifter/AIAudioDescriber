/** PR1: line status, locking a take, and comments. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { voiceRouter } from "../routes/voice";
import { reviewRouter } from "../routes/review";
import { scriptRouter } from "../routes/script";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit, LockedLineError } from "../services/script-store";
import { takeToLock, editBlockedReason, statusAfterEdit, setStatusBlockedReason } from "@shared/line-review";

function appAs(userId: number) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as any).session = { userId }; next(); });
  app.use("/api", voiceRouter, reviewRouter, scriptRouter);
  return request(app);
}

async function newSlot(description = "Maya pockets the map.") {
  const f = await storage.createFile({
    filename: "r.mp4", originalName: "r.mp4", fileName: "r.mp4", size: 1, mimeType: "video/mp4",
    s3Key: "uploads/r.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
    metadata: { duration: 8 },
  } as any);
  const rows = (await getOrCreateScript(f.id))!;
  const slot = rows.find((r) => r.type === "ad" && r.startMs === 1000)!;
  await saveSegmentEdit(f.id, slot.id, { description });
  return { fileId: f.id, slotId: slot.id };
}

describe("line review rules", () => {
  const line = { description: "A", voice: null, emotion: "neutral" };
  test("a locked line refuses real changes but not the same values", () => {
    expect(editBlockedReason("locked", line, { description: "B" })).toMatch(/Unlock to edit/);
    expect(editBlockedReason("locked", line, { description: "A", emotion: "neutral" })).toBeNull();
    expect(editBlockedReason("approved", line, { description: "B" })).toBeNull();
  });
  test("changing an approved line's words sends it back to review", () => {
    expect(statusAfterEdit("approved", line, { description: "B" })).toBe("needs_review");
    expect(statusAfterEdit("approved", line, { emotion: "sad" })).toBe("needs_review");
    expect(statusAfterEdit("approved", line, { description: line.description })).toBe("approved");
    expect(statusAfterEdit("draft", line, { description: "B" })).toBe("draft");
  });
  test("status rules", () => {
    expect(setStatusBlockedReason("draft", "approved", "  ")).toMatch(/empty/);
    expect(setStatusBlockedReason("draft", "locked", "A")).toMatch(/Lock/);
    expect(setStatusBlockedReason("locked", "draft", "A")).toMatch(/Unlock/);
    expect(setStatusBlockedReason("needs_review", "approved", "A")).toBeNull();
  });
  test("only a take of the current words can be locked", () => {
    const takes = [{ id: 3, text: "new" }, { id: 2, text: "old" }, { id: 1, text: "new" }];
    expect(takeToLock("new", takes)).toEqual({ take: { id: 3, text: "new" } });
    expect(takeToLock("new", takes, 1)).toEqual({ take: { id: 1, text: "new" } });
    expect(takeToLock("new", takes, 2)).toHaveProperty("error");
    expect(takeToLock("other", takes)).toHaveProperty("error");
  });
});

describe("line review routes", () => {
  test("approve, lock with the newest matching take, block edits, unlock", async () => {
    const ana = appAs(9201);
    const { fileId, slotId } = await newSlot();
    const base = `/api/script/${fileId}/segments/${slotId}`;

    // Can't lock before there is a take of these words.
    await ana.post(`${base}/lock`).send({}).expect(409);
    await ana.post(`${base}/status`).send({ status: "approved" }).expect(200);

    await ana.post(`${base}/listen`).send({}).expect(200);
    const take = (await ana.get(`${base}/takes`)).body.takes[0];
    const locked = await ana.post(`${base}/lock`).send({}).expect(200);
    expect(locked.body.segment).toMatchObject({ reviewStatus: "locked", lockedTakeId: take.id });

    // Editing is blocked, in the single and bulk saves; the words stay.
    await expect(saveSegmentEdit(fileId, slotId, { description: "Changed." })).rejects.toBeInstanceOf(LockedLineError);
    const bulk = await ana.put(`/api/script/${fileId}`).send({ segments: [{ id: slotId, description: "Changed.", emotion: "neutral" }] }).expect(409);
    expect(bulk.body.locked).toEqual([slotId]);
    // Sending the same words (the editor saves every line) is fine.
    await ana.put(`/api/script/${fileId}`).send({ segments: [{ id: slotId, description: "Maya pockets the map.", emotion: "neutral" }] }).expect(200);
    await ana.post(`${base}/status`).send({ status: "draft" }).expect(409);
    expect((await storage.getScriptSegment(slotId))!.description).toBe("Maya pockets the map.");

    const unlocked = await ana.post(`${base}/unlock`).send({}).expect(200);
    expect(unlocked.body.segment).toMatchObject({ reviewStatus: "needs_review", lockedTakeId: null });
    await saveSegmentEdit(fileId, slotId, { description: "Changed." });
  });

  test("editing an approved line's words sends it back to Needs review", async () => {
    const ana = appAs(9202);
    const { fileId, slotId } = await newSlot();
    await ana.post(`/api/script/${fileId}/segments/${slotId}/status`).send({ status: "approved" }).expect(200);
    const after = await saveSegmentEdit(fileId, slotId, { description: "Maya folds the map." });
    expect(after!.reviewStatus).toBe("needs_review");
  });

  test("comments: add, count as open in the script, resolve", async () => {
    const ana = appAs(9203);
    const { fileId, slotId } = await newSlot();
    const base = `/api/script/${fileId}/segments/${slotId}`;
    await ana.post(`${base}/comments`).send({ body: "  " }).expect(400);
    const added = await ana.post(`${base}/comments`).send({ body: "Say 'folds' rather than 'pockets'?" }).expect(200);
    expect(added.body.comments).toHaveLength(1);
    expect(added.body.comments[0]).toMatchObject({ resolved: false });

    const script = (await ana.get(`/api/script/${fileId}`).expect(200)).body;
    expect(script.segments.find((s: any) => s.id === slotId).openComments).toBe(1);

    const resolved = await ana.post(`/api/script/${fileId}/comments/${added.body.comments[0].id}/resolve`).send({}).expect(200);
    expect(resolved.body.comments[0].resolved).toBe(true);
    // A comment from another project can't be reached through this one.
    const other = await newSlot();
    await ana.post(`/api/script/${other.fileId}/comments/${added.body.comments[0].id}/resolve`).send({}).expect(404);
  });
});

describe("back to review when the take or timing changes (owner decision, Dec 6 2026)", () => {
  const { reviewAgain, takeDiffers } = require("@shared/line-review");
  test("only an approved line goes back", () => {
    expect(reviewAgain("approved")).toBe("needs_review");
    expect(reviewAgain("locked")).toBe("locked");
    expect(reviewAgain("draft")).toBe("draft");
  });
  test("a replay of the same take is not a change; another voice or speed is", () => {
    const t = { text: "A door opens.", spokenText: "A door opens.", voice: "af_heart", speedMilli: 1000 };
    expect(takeDiffers(undefined, t)).toBe(false);
    expect(takeDiffers(t, { ...t })).toBe(false);
    expect(takeDiffers(t, { ...t, voice: "am_adam" })).toBe(true);
    expect(takeDiffers(t, { ...t, speedMilli: 1100 })).toBe(true);
  });
});
