/** PR 3: moving a description line (In, Out, Duration) and the fit numbers. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { createWorkflowRoutes } from "../routes/workflow";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { checkRetime, lineFit, snapToFrame, MIN_LINE_MS } from "@shared/retime";
import { frameFloorMs } from "@shared/timecode";

const rows = [
  { id: 1, type: "dialog", startMs: 0, endMs: 1000 },
  { id: 2, type: "ad", startMs: 1000, endMs: 6000, description: "Maya pockets the map.", reviewStatus: "approved" },
  { id: 3, type: "dialog", startMs: 6000, endMs: 7000 },
  { id: 4, type: "ad", startMs: 7000, endMs: 9000, description: "", reviewStatus: "locked" },
];
const opts = { programEndMs: 10_000 };

describe("retime rules", () => {
  test("a move inside the video is saved; an approved line goes back to Needs review", () => {
    expect(checkRetime(rows, 2, { startMs: 1200 }, opts)).toEqual({ ok: true, startMs: 1200, endMs: 6000, status: "needs_review" });
  });
  test("the same times keep the status", () => {
    expect(checkRetime(rows, 2, { startMs: 1000, endMs: 6000 }, opts)).toMatchObject({ ok: true, status: "approved" });
  });
  test("locked lines and dialogue don't move", () => {
    expect(checkRetime(rows, 4, { startMs: 7100 }, opts)).toMatchObject({ ok: false, status: 409 });
    expect(checkRetime(rows, 1, { startMs: 100 }, opts)).toMatchObject({ ok: false, status: 400 });
  });
  test("outside the video, too short, or over another description is refused", () => {
    expect(checkRetime(rows, 2, { startMs: -1 }, opts)).toMatchObject({ ok: false, error: expect.stringMatching(/before the start/) });
    expect(checkRetime(rows, 2, { endMs: 10_001 }, opts)).toMatchObject({ ok: false, error: expect.stringMatching(/after the end/) });
    expect(checkRetime(rows, 2, { endMs: 1000 + MIN_LINE_MS - 1 }, opts)).toMatchObject({ ok: false, error: expect.stringMatching(/at least 0.5 s/) });
    expect(checkRetime(rows, 2, { startMs: 6000 }, opts)).toMatchObject({ ok: false, error: "In must come before Out." });
    expect(checkRetime(rows, 2, { endMs: 7500 }, opts)).toMatchObject({ ok: false, error: expect.stringMatching(/another description/) });
  });
  test("running into dialogue is allowed", () => {
    expect(checkRetime(rows, 2, { endMs: 6500 }, opts)).toMatchObject({ ok: true, endMs: 6500 });
  });
  test("times snap to frame starts, staying inside their frame at 23.976", () => {
    const clock = { startTimecode: null, frameRate: "25" };
    expect(snapToFrame(1019, clock)).toBe(1000);
    expect(snapToFrame(1021, clock)).toBe(1040);
    const ntsc = { startTimecode: null, frameRate: "23.976" };
    for (let f = 1; f < 200; f++) {
      const ms = snapToFrame((f * 1001) / 24, ntsc);
      expect(Math.round(frameFloorMs(ms, ntsc) / (1001 / 24))).toBe(f);
    }
    expect(snapToFrame(1234.4, null)).toBe(1234);
  });
  test("fit numbers: estimate from the speaking rate, a real take, and dialogue overlap", () => {
    const fit = lineFit(rows[1], rows);
    expect(fit).toMatchObject({ gapMs: 5000, measured: false, overlapsDialogueMs: 0 });
    expect(fit.spareMs).toBe(5000 - fit.spokenMs!);
    expect(lineFit(rows[1], rows, 5400)).toMatchObject({ spokenMs: 5400, measured: true, spareMs: -400 });
    expect(lineFit({ ...rows[1], endMs: 6200 }, rows).overlapsDialogueMs).toBe(200);
    expect(lineFit(rows[3], rows).spareMs).toBeNull();
  });
});

describe("PATCH /api/script/:fileId/segments/:id/timing", () => {
  const app = express();
  app.use(express.json());
  app.use("/api", createWorkflowRoutes(storage));
  async function project(frameRate: string | null = null) {
    const f = await storage.createFile({
      filename: "t.mp4", originalName: "t.mp4", fileName: "t.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/t.mp4", s3Url: null, status: "transcribed", processingProgress: 100, frameRate,
      transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
      metadata: { duration: 8 },
    } as any);
    const slot = (await getOrCreateScript(f.id))!.find((r) => r.type === "ad" && r.startMs === 1000)!;
    return { fileId: f.id, slotId: slot.id };
  }

  test("moves the line, snapped to frames, and answers the editor's row", async () => {
    const { fileId, slotId } = await project("25");
    const res = await request(app).patch(`/api/script/${fileId}/segments/${slotId}/timing`).send({ startMs: 1210, endMs: 5990 });
    expect(res.status).toBe(200);
    expect(res.body.segment).toMatchObject({ startMs: 1200, endMs: 6000, startTime: 1.2 });
  });
  test("an approved line goes back to Needs review; a locked one refuses", async () => {
    const { fileId, slotId } = await project();
    await saveSegmentEdit(fileId, slotId, { description: "Maya pockets the map." });
    await storage.updateScriptSegment(slotId, { reviewStatus: "approved" });
    const moved = await request(app).patch(`/api/script/${fileId}/segments/${slotId}/timing`).send({ startMs: 1500 });
    expect(moved.body.segment.reviewStatus).toBe("needs_review");
    await storage.updateScriptSegment(slotId, { reviewStatus: "locked" });
    const locked = await request(app).patch(`/api/script/${fileId}/segments/${slotId}/timing`).send({ startMs: 1600 });
    expect(locked.status).toBe(409);
    expect(locked.body.locked).toBe(true);
  });
  test("bad input gets a plain reason", async () => {
    const { fileId, slotId } = await project();
    expect((await request(app).patch(`/api/script/${fileId}/segments/${slotId}/timing`).send({})).status).toBe(400);
    const late = await request(app).patch(`/api/script/${fileId}/segments/${slotId}/timing`).send({ endMs: 9000 });
    expect(late.status).toBe(400);
    expect(late.body.error).toMatch(/after the end/);
    expect((await request(app).patch(`/api/script/${fileId}/segments/999999/timing`).send({ startMs: 1 })).status).toBe(404);
  });
});
