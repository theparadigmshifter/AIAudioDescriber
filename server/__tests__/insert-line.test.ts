/** "+" between lines in the editor (owner's go, Dec 8, 2026). */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { createWorkflowRoutes } from "../routes/workflow";
import { storage } from "../storage";
import { getOrCreateScript } from "../services/script-store";
import { planNewLine } from "@shared/insert-line";
import { MIN_LINE_MS } from "@shared/retime";
import { LEAD_IN_MS } from "@shared/constants";

const opts = { programEndMs: 20_000 };

describe("where a new line goes", () => {
  const rows = [
    { id: 1, type: "dialog", startMs: 0, endMs: 2000 },
    { id: 2, type: "dialog", startMs: 5000, endMs: 6000 },
    { id: 3, type: "ad", startMs: 6000, endMs: 10_000, description: "", reviewStatus: "needs_review" },
    { id: 4, type: "dialog", startMs: 10_000, endMs: 11_000 },
  ];
  test("In = end of the line above, Out = start of the line below", () => {
    expect(planNewLine(rows, 1, opts)).toEqual({ ok: true, startMs: 2000, endMs: 5000 });
  });
  test("at the top it starts after the lead-in; at the bottom it runs to the end of the video", () => {
    const top = [{ id: 9, type: "dialog", startMs: 3000, endMs: 4000 }];
    expect(planNewLine(top, null, opts)).toEqual({ ok: true, startMs: LEAD_IN_MS, endMs: 3000 });
    expect(planNewLine(rows, 4, opts)).toEqual({ ok: true, startMs: 11_000, endMs: 20_000 });
  });
  test("times snap to frames", () => {
    const odd = [{ id: 1, type: "dialog", startMs: 0, endMs: 2013 }, { id: 2, type: "dialog", startMs: 4987, endMs: 6000 }];
    expect(planNewLine(odd, 1, { ...opts, clock: { startTimecode: null, frameRate: "25" } })).toEqual({ ok: true, startMs: 2000, endMs: 5000 });
  });
  test("no room: says so and offers to split an empty description in half", () => {
    const plan = planNewLine(rows, 2, opts);
    expect(plan).toMatchObject({ ok: false, reason: "no-room", gapMs: 0 });
    if (plan.ok || plan.reason !== "no-room") throw new Error("expected no room");
    expect(plan.borrow).toEqual([
      { side: "below", neighbourId: 3, neighbourStartMs: 8000, neighbourEndMs: 10_000, neighbourStatus: "needs_review", startMs: 6000, endMs: 8000 },
    ]);
  });
  test("a line with words lends only the time its words don't need; approved goes back to review", () => {
    const words = [
      { id: 1, type: "ad", startMs: 1000, endMs: 9000, description: "She runs.", reviewStatus: "approved" },
      { id: 2, type: "dialog", startMs: 9000, endMs: 10_000 },
    ];
    const plan = planNewLine(words, 1, opts);
    if (plan.ok || plan.reason !== "no-room") throw new Error("expected no room");
    const [above] = plan.borrow;
    expect(above).toMatchObject({ side: "above", neighbourId: 1, neighbourStartMs: 1000, neighbourStatus: "needs_review", endMs: 9000 });
    // "She runs." keeps at least its spoken time (and the shortest line length).
    expect(above.neighbourEndMs - 1000).toBeGreaterThanOrEqual(MIN_LINE_MS);
    expect(above.startMs).toBe(above.neighbourEndMs);
  });
  test("locked lines and dialogue never lend", () => {
    const tight = [
      { id: 1, type: "ad", startMs: 1000, endMs: 5000, description: "", reviewStatus: "locked" },
      { id: 2, type: "dialog", startMs: 5000, endMs: 6000 },
    ];
    expect(planNewLine(tight, 1, opts)).toEqual({ ok: false, reason: "no-room", gapMs: 0, borrow: [] });
  });
  test("an unknown line is a 404", () => {
    expect(planNewLine(rows, 99, opts)).toMatchObject({ ok: false, reason: "error", status: 404 });
  });
});

describe("POST /api/script/:fileId/segments/insert", () => {
  const app = express();
  app.use(express.json());
  app.use("/api", createWorkflowRoutes(storage));
  async function project() {
    const f = await storage.createFile({
      filename: "i.mp4", originalName: "i.mp4", fileName: "i.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/i.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
      metadata: { duration: 8 },
    } as any);
    return { fileId: f.id, rows: (await getOrCreateScript(f.id))! };
  }

  test("no room next to an empty slot: 409 with the offer; with borrow it splits the slot and adds the line in order", async () => {
    const { fileId, rows } = await project();
    const hi = rows.find((r) => r.type === "dialog")!;
    const slot = rows.find((r) => r.type === "ad" && r.startMs === 1000)!;
    const refused = await request(app).post(`/api/script/${fileId}/segments/insert`).send({ afterId: hi.id });
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ noRoom: true, gapMs: 0, borrow: [expect.objectContaining({ side: "below", neighbourId: slot.id })] });
    expect((await getOrCreateScript(fileId))!).toHaveLength(rows.length); // nothing added

    const added = await request(app).post(`/api/script/${fileId}/segments/insert`).send({ afterId: hi.id, borrow: "below" });
    expect(added.status).toBe(201);
    expect(added.body.segment).toMatchObject({ type: "ad", startMs: 1000, endMs: 3500, description: "" });
    expect(added.body.lent).toMatchObject({ id: slot.id, startMs: 3500, endMs: 6000 });
    const after = (await getOrCreateScript(fileId))!;
    expect(after.map((r) => r.id)).toEqual([hi.id, added.body.segment.id, ...rows.slice(1).map((r) => r.id)]);
  });

  test("bad input gets a plain reason", async () => {
    const { fileId } = await project();
    expect((await request(app).post(`/api/script/${fileId}/segments/insert`).send({ afterId: "x" })).status).toBe(400);
    expect((await request(app).post(`/api/script/${fileId}/segments/insert`).send({ afterId: 999_999 })).status).toBe(404);
  });
});
