/**
 * Lead-in, "Lock all approved" and Finalize (owner, Dec 6, 2026): no description
 * starts in the first 0.5 s; the Final export window locks approved lines in
 * one click; Finalize opens +AD and AD only in the Library.
 */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { createWorkflowRoutes } from "../routes/workflow";
import { voiceRouter } from "../routes/voice";
import { reviewRouter } from "../routes/review";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { saveAdTrack } from "../services/ad-track";
import { audioFingerprint, finalizedKey, withFinalized } from "../services/final-check";
import { finalCheck, type CheckFacts } from "@shared/final-check";
import { checkLeadInFix, checkRetime } from "@shared/retime";
import { LEAD_IN_MS } from "@shared/constants";

const rows = [
  { id: 1, type: "ad", startMs: 0, endMs: 4000, description: "Night. A city skyline.", reviewStatus: "locked", lockedTakeId: 9 },
  { id: 2, type: "dialog", startMs: 4000, endMs: 5000 },
];
const facts: CheckFacts = { lockedTakes: { 1: { id: 9, durationMs: 1500 } }, takeMs: { 1: 1500 }, openComments: {} };

describe("lead-in rules", () => {
  test("the lead-in is 0.5 s, from the one constant", () => {
    expect(LEAD_IN_MS).toBe(500);
  });
  test("a line in the first 0.5 s blocks audio finals only", () => {
    const c = finalCheck(rows, facts);
    expect(c.items).toEqual([expect.objectContaining({ code: "starts_too_early", severity: "block", audioOnly: true, segmentId: 1 })]);
    expect(c).toMatchObject({ readyText: true, readyAudio: false });
    expect(finalCheck([{ ...rows[0], startMs: 500 }, rows[1]], facts).readyAudio).toBe(true);
  });
  test("moving In into the lead-in is refused; changing only Out of an older line is not", () => {
    const r = [{ id: 3, type: "ad", startMs: 1000, endMs: 4000, description: "x", reviewStatus: "draft" }];
    expect(checkRetime(r, 3, { startMs: 200 }, { programEndMs: 10_000 })).toMatchObject({ ok: false, status: 400 });
    expect(checkRetime(r, 3, { startMs: 500 }, { programEndMs: 10_000 })).toMatchObject({ ok: true, startMs: 500 });
    const old = [{ id: 4, type: "ad", startMs: 0, endMs: 4000, description: "x", reviewStatus: "draft" }];
    expect(checkRetime(old, 4, { endMs: 3500 }, { programEndMs: 10_000 })).toMatchObject({ ok: true, startMs: 0, endMs: 3500 });
  });
  test("Fix moves In to the lead-in and keeps the status; at 24 fps it lands on a frame at or after 0.5 s", () => {
    expect(checkLeadInFix(rows, 1, 1500)).toEqual({ ok: true, startMs: 500, endMs: 4000, status: "locked" });
    const at24 = checkLeadInFix(rows, 1, 1500, { startTimecode: null, frameRate: "24" } as any);
    expect(at24.ok && at24.startMs >= 500 && at24.startMs <= 542).toBe(true);
    expect(checkLeadInFix(rows, 1, 3800)).toMatchObject({ ok: false, status: 409 }); // wouldn't fit
    expect(checkLeadInFix([{ ...rows[0], startMs: 600 }], 1, 1500)).toMatchObject({ ok: false, status: 409 });
  });
  test("finalized is kept on the file's metadata next to what's there", () => {
    const m = withFinalized({ duration: 8 }, "abc", new Date("2026-12-06T00:00:00Z"));
    expect(m).toEqual({ duration: 8, finalized: { audioKey: "abc", at: "2026-12-06T00:00:00.000Z" } });
    expect(finalizedKey({ metadata: m })).toBe("abc");
    expect(finalizedKey({ metadata: null })).toBeNull();
  });
});

describe("lock all approved, fix and finalize routes", () => {
  const app = express();
  app.use(express.json());
  app.use("/api", createWorkflowRoutes(storage));
  app.use("/api", voiceRouter);
  app.use("/api", reviewRouter);
  async function project() {
    const f = await storage.createFile({
      filename: "Film.mp4", originalName: "Film.mp4", fileName: "Film.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/t.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
      metadata: { duration: 8 },
    } as any);
    const slot = (await getOrCreateScript(f.id))!.find((r) => r.type === "ad" && r.startMs === 1000)!;
    await saveSegmentEdit(f.id, slot.id, { description: "Maya pockets the map." });
    return { fileId: f.id, slotId: slot.id };
  }
  const take = (fileId: number, segmentId: number, text: string) => storage.createTake({
    fileId, segmentId, userId: null, text, spokenText: text,
    engine: "silent", voice: "v", baseSpeedMilli: 1000, speedMilli: 1000, durationMs: 1800, availableMs: 5000, fits: true,
  });

  test("Lock all approved locks approved lines with a take of their words, and counts the rest", async () => {
    const { fileId, slotId } = await project();
    await storage.updateScriptSegment(slotId, { reviewStatus: "approved" });
    const none = await request(app).post(`/api/script/${fileId}/lock-approved`);
    expect(none.body).toEqual({ locked: 0, noTake: 1 });
    const t = await take(fileId, slotId, "Maya pockets the map.");
    const res = await request(app).post(`/api/script/${fileId}/lock-approved`);
    expect(res.body).toEqual({ locked: 1, noTake: 0 });
    const seg = await storage.getScriptSegment(slotId);
    expect(seg).toMatchObject({ reviewStatus: "locked", lockedTakeId: t.id, description: "Maya pockets the map." });
    expect((await request(app).post(`/api/script/999999/lock-approved`)).status).toBe(404);
  });

  test("Fix moves a line out of the lead-in without changing its words or status", async () => {
    const { fileId, slotId } = await project();
    await storage.updateScriptSegment(slotId, { startMs: 0, reviewStatus: "approved" });
    const res = await request(app).post(`/api/script/${fileId}/segments/${slotId}/lead-in`);
    expect(res.status).toBe(200);
    expect(await storage.getScriptSegment(slotId)).toMatchObject({ startMs: 500, reviewStatus: "approved", description: "Maya pockets the map." });
    expect((await request(app).post(`/api/script/${fileId}/segments/${slotId}/lead-in`)).status).toBe(409);
  });

  test("Finalize waits for the check, then the Library may play +AD once the track matches", async () => {
    const { fileId, slotId } = await project();
    const early = await request(app).post(`/api/script/${fileId}/finalize`);
    expect(early.status).toBe(409);
    expect(early.body.check.readyAudio).toBe(false);
    expect((await request(app).get(`/api/script/${fileId}/ad-track/info`)).body).toMatchObject({ finalized: false, ready: false });

    const t = await take(fileId, slotId, "Maya pockets the map.");
    await storage.updateScriptSegment(slotId, { reviewStatus: "locked", lockedTakeId: t.id });
    const ok = await request(app).post(`/api/script/${fileId}/finalize`);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ finalized: true, building: expect.any(Boolean) });
    expect((await storage.getFile(fileId))!.metadata).toMatchObject({ duration: 8 });

    const wav = Buffer.alloc(44 + 4800 * 2);
    wav.write("RIFF", 0); wav.writeUInt32LE(36 + 9600, 4); wav.write("WAVE", 8); wav.write("fmt ", 12); wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(9600, 40);
    await saveAdTrack(fileId, wav, [], new Date(), audioFingerprint((await getOrCreateScript(fileId))!));
    expect((await request(app).get(`/api/script/${fileId}/ad-track/info`)).body).toMatchObject({ built: true, current: true, finalized: true, ready: true });

    // Any change to the line undoes it by itself.
    await storage.updateScriptSegment(slotId, { reviewStatus: "needs_review", lockedTakeId: null });
    expect((await request(app).get(`/api/script/${fileId}/ad-track/info`)).body).toMatchObject({ finalized: false, ready: false });
  }, 30_000);
});
