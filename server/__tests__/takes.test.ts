/** T1: takes and pronunciations through the voice routes (silent test voice). */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { voiceRouter } from "../routes/voice";
import { storage } from "../storage";
import { getOrCreateScript } from "../services/script-store";
import { readTakeAudio, removeTakeAudio } from "../services/take-audio";

function appAs(userId: number) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as any).session = { userId }; next(); });
  app.use("/api", voiceRouter);
  return request(app);
}

async function newSlot() {
  const f = await storage.createFile({
    filename: "t.mp4", originalName: "t.mp4", fileName: "t.mp4", size: 1, mimeType: "video/mp4",
    s3Key: "uploads/t.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
    metadata: { duration: 8 },
  } as any);
  const rows = (await getOrCreateScript(f.id))!;
  return { fileId: f.id, slot: rows.find((r) => r.type === "ad" && r.startMs === 1000)! };
}

describe("takes and pronunciations", () => {
  test("Listen uses the user's pronunciations for the audio only, and records a take", async () => {
    const ana = appAs(9001);
    const { fileId, slot } = await newSlot();
    await ana.post("/api/pronunciations").send({ word: "bows his head", sayAs: "bowz his head" }).expect(200);

    const res = await ana.post(`/api/script/${fileId}/segments/${slot.id}/listen`).send({ text: "Mike bows his head." }).expect(200);
    expect(res.headers["x-pronunciations-used"]).toBe("true");
    const takeId = Number(res.headers["x-take-id"]);
    const take = await storage.getTake(takeId);
    expect(take).toMatchObject({ text: "Mike bows his head.", spokenText: "Mike bowz his head.", userId: 9001 });
    // The written description is untouched.
    expect((await storage.getScriptSegment(slot.id))!.description).toBe(slot.description);

    // A slower new take, then the list (newest first) and a replay.
    const slower = await ana.post(`/api/script/${fileId}/segments/${slot.id}/listen`).send({ text: "Mike bows his head.", baseSpeed: 0.9 }).expect(200);
    expect(slower.headers["x-base-speed"]).toBe("0.9");
    const list = (await ana.get(`/api/script/${fileId}/segments/${slot.id}/takes`).expect(200)).body.takes;
    expect(list.map((t: any) => t.number)).toEqual([2, 1]);
    expect(list[0]).toMatchObject({ baseSpeed: 0.9, pronunciationsUsed: true });
    const replay = await ana.post(`/api/script/${fileId}/takes/${takeId}/play`).expect(200);
    expect(replay.headers["content-type"]).toMatch(/audio\/wav/);
  });

  test("Play reuses the take these words have; New take and changed words make new ones", async () => {
    const ana = appAs(9301);
    const { fileId, slot } = await newSlot();
    const first = await ana.post(`/api/script/${fileId}/segments/${slot.id}/listen`).send({ text: "A gull lands." }).expect(200);
    expect(first.headers).toMatchObject({ "x-take-new": "true", "x-take-number": "1" });
    expect(await readTakeAudio(fileId, Number(first.headers["x-take-id"]))).not.toBeNull();

    const again = await ana.post(`/api/script/${fileId}/segments/${slot.id}/listen`).send({ text: "A gull lands." }).expect(200);
    expect(again.headers).toMatchObject({ "x-take-new": "false", "x-take-number": "1", "x-take-id": first.headers["x-take-id"] });
    expect(again.body).toEqual(first.body);

    const slower = await ana.post(`/api/script/${fileId}/segments/${slot.id}/listen`).send({ text: "A gull lands.", baseSpeed: 0.9 }).expect(200);
    expect(slower.headers).toMatchObject({ "x-take-new": "true", "x-take-number": "2" });
    const changed = await ana.post(`/api/script/${fileId}/segments/${slot.id}/listen`).send({ text: "A gull lands on the rail." }).expect(200);
    expect(changed.headers).toMatchObject({ "x-take-new": "true", "x-take-number": "3" });
    expect((await storage.listTakes(slot.id)).length).toBe(3);
    await removeTakeAudio(fileId);
  });

  test("pronunciations are per user, and only the owner can remove one", async () => {
    const ana = appAs(9101), ben = appAs(9102);
    const { body } = await ana.post("/api/pronunciations").send({ word: "Grover", sayAs: "Grow-ver" }).expect(200);
    expect((await ben.get("/api/pronunciations")).body.pronunciations).toEqual([]);
    await ben.delete(`/api/pronunciations/${body.pronunciation.id}`).expect(404);
    // Same word again replaces the old spelling.
    const again = await ana.post("/api/pronunciations").send({ word: "grover", sayAs: "Grohver" }).expect(200);
    expect(again.body.replaced).toBe(true);
    expect((await ana.get("/api/pronunciations")).body.pronunciations.map((p: any) => p.sayAs)).toEqual(["Grohver"]);
    await ana.delete(`/api/pronunciations/${again.body.pronunciation.id}`).expect(200);
  });

  test("a take from another project is not found", async () => {
    const ana = appAs(9201);
    const a = await newSlot(), b = await newSlot();
    const res = await ana.post(`/api/script/${a.fileId}/segments/${a.slot.id}/listen`).send({ text: "A gull lands." }).expect(200);
    await ana.post(`/api/script/${b.fileId}/takes/${res.headers["x-take-id"]}/play`).expect(404);
  });
});
