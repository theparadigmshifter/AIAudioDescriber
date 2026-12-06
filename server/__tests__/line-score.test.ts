/** Rule score for description lines, and "Approve all ≥ X%". */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { reviewRouter } from "../routes/review";
import { scriptRouter } from "../routes/script";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { scoreLine } from "../services/line-score";

const LONG = "Maya slowly pockets the folded paper map, glances back over her shoulder at the rain-streaked window, and walks across the crowded room toward the far door.";
const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).session = { userId: null, username: "studio-owner", owner: true }; next(); });
app.use("/api", reviewRouter, scriptRouter);

test("a clean line scores 100; a too-long or past-tense line loses points, with reasons", () => {
  expect(scoreLine("Maya pockets the map.", 4)).toMatchObject({ score: 100, reasons: [] });
  const long = scoreLine("Maya slowly pockets the folded map and turns toward the rain-streaked window, waiting.", 1.5);
  expect(long.score).toBeLessThanOrEqual(60);
  expect(long.reasons[0]).toMatch(/Too long for its gap/);
  const past = scoreLine("Maya walked to the door.", 4);
  expect(past.score).toBeLessThan(100);
  expect(past.reasons.join(" ")).toMatch(/present tense/i);
});

test("Approve all approves drafts at or above the level; below the level, approved and commented lines stay", async () => {
  const f = await storage.createFile({
    filename: "s.mp4", originalName: "s.mp4", fileName: "s.mp4", size: 1, mimeType: "video/mp4", s3Key: "uploads/s.mp4",
    status: "transcribed",
    transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "So.", speaker: "B" }, { start: 12, end: 13, text: "Bye.", speaker: "A" }, { start: 18, end: 19, text: "Go.", speaker: "B" }],
    metadata: { duration: 24 },
  } as any);
  const slots = (await getOrCreateScript(f.id))!.filter((r) => r.type === "ad" && r.endMs - r.startMs >= 4000);
  expect(slots.length).toBeGreaterThanOrEqual(4);
  const [clean, past, commented, done] = slots;
  await saveSegmentEdit(f.id, clean.id, { description: "Maya pockets the map." });
  await saveSegmentEdit(f.id, past.id, { description: LONG });
  await saveSegmentEdit(f.id, commented.id, { description: "Rain streaks the window." });
  await saveSegmentEdit(f.id, done.id, { description: "Tom waves." });
  await storage.updateScriptSegment(done.id, { reviewStatus: "approved" });
  await storage.addComment({ fileId: f.id, segmentId: commented.id, userId: null, body: "Check the name." });

  const script = await request(app).get(`/api/script/${f.id}`);
  const seg = (id: number) => script.body.segments.find((s: any) => s.id === id);
  expect(seg(clean.id).score).toBe(100);
  expect(seg(past.id).score).toBeLessThan(85);
  expect(seg(past.id).scoreReasons.length).toBeGreaterThan(0);

  expect((await request(app).post(`/api/script/${f.id}/approve-all`).send({ min: 120 })).status).toBe(400);
  const res = await request(app).post(`/api/script/${f.id}/approve-all`).send({ min: 85 });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ approved: 1, belowLevel: 1, withComments: 1 });
  const after = new Map((await getOrCreateScript(f.id))!.map((r) => [r.id, r.reviewStatus ?? "draft"]));
  expect(after.get(clean.id)).toBe("approved");
  expect(after.get(past.id)).toBe("draft");
  expect(after.get(commented.id)).toBe("draft");
  // Words are never changed.
  expect((await getOrCreateScript(f.id))!.find((r) => r.id === past.id)!.description).toBe(LONG);
});
