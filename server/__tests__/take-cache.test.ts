/** Playback speed P1: the take audio address, and the device cache that fetches ahead. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { voiceRouter } from "../routes/voice";
import { scriptRouter } from "../routes/script";
import { storage } from "../storage";
import { getOrCreateScript } from "../services/script-store";
import { TakeCache, takesAhead, savingData } from "../../client/src/lib/take-cache";

function appAs(userId: number) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as any).session = { userId }; next(); });
  app.use("/api", voiceRouter, scriptRouter);
  return request(app);
}

async function newSlot() {
  const f = await storage.createFile({
    filename: "c.mp4", originalName: "c.mp4", fileName: "c.mp4", size: 1, mimeType: "video/mp4",
    s3Key: null, s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
    metadata: { duration: 8 },
  } as any);
  const rows = (await getOrCreateScript(f.id))!;
  return { fileId: f.id, slot: rows.find((r) => r.type === "ad" && r.startMs === 1000)! };
}

describe("take audio address", () => {
  test("serves a take's audio for the browser to keep, answers 304 when it already has it, 404 from another project", async () => {
    const ana = appAs(9701);
    const { fileId, slot } = await newSlot();
    await storage.updateScriptSegment(slot.id, { description: "A kite climbs." });
    const made = await ana.post(`/api/script/${fileId}/segments/${slot.id}/listen`).send({}).expect(200);
    const takeId = Number(made.headers["x-take-id"]);

    const res = await ana.get(`/api/script/${fileId}/takes/${takeId}/audio`).expect(200);
    expect(res.headers["content-type"]).toMatch(/audio\/wav/);
    expect(res.headers["cache-control"]).toBe("private, max-age=31536000, immutable");
    expect(res.headers["vary"]).toMatch(/Cookie/);
    expect(res.headers["etag"]).toBe(`"take-${takeId}"`);

    await ana.get(`/api/script/${fileId}/takes/${takeId}/audio`).set("If-None-Match", `"take-${takeId}"`).expect(304);
    const other = await newSlot();
    await ana.get(`/api/script/${other.fileId}/takes/${takeId}/audio`).expect(404);
  });

  test("the script names the take Play reuses, and none once a pronunciation changes how it's read", async () => {
    const ana = appAs(9702);
    const { fileId, slot } = await newSlot();
    await storage.updateScriptSegment(slot.id, { description: "Mike bows his head." });
    const made = await ana.post(`/api/script/${fileId}/segments/${slot.id}/listen`).send({}).expect(200);
    const line = async () => (await ana.get(`/api/script/${fileId}`).expect(200)).body.segments.find((s: any) => s.id === slot.id);
    expect((await line()).playTakeId).toBe(Number(made.headers["x-take-id"]));

    await ana.post("/api/pronunciations").send({ word: "bows his head", sayAs: "bowz his head" }).expect(200);
    expect((await line()).playTakeId).toBeNull(); // Play voices the new reading instead of a stale take
  });
});

describe("device cache", () => {
  const blob = (n: number) => ({ size: n } as unknown as Blob);

  test("keeps what it fetched, drops the oldest past its limit, and forgets a failed fetch", async () => {
    const urls: string[] = [];
    let fail = false;
    const cache = new TakeCache(2, async (url) => { urls.push(url); if (fail) throw new Error("no"); return blob(urls.length); });
    await cache.get(5, 1); await cache.get(5, 1);
    expect(urls).toEqual(["/api/script/5/takes/1/audio"]); // second Play from memory
    await cache.get(5, 2); await cache.get(5, 3);
    expect(cache.has(1)).toBe(false); expect(cache.size).toBe(2);
    fail = true;
    await expect(cache.get(5, 4)).rejects.toThrow();
    expect(cache.has(4)).toBe(false);
  });

  test("fetches ahead in order, skipping what it has, and stops when asked", async () => {
    const urls: string[] = [];
    const cache = new TakeCache(10, async (url) => { urls.push(url); return blob(1); });
    cache.put(2, blob(1));
    let calls = 0;
    await cache.prefetch(7, [1, 2, 3, 4], () => ++calls > 3);
    expect(urls).toEqual(["/api/script/7/takes/1/audio", "/api/script/7/takes/3/audio"]);
  });

  test("lines ahead: after the one playing, only lines with a take, up to the count", () => {
    const segs = [
      { id: 1, type: "ad", playTakeId: 11 }, { id: 2, type: "dialog", playTakeId: null },
      { id: 3, type: "ad", playTakeId: null }, { id: 4, type: "ad", playTakeId: 44 }, { id: 5, type: "ad", playTakeId: 55 },
    ];
    expect(takesAhead(segs, 1, 2)).toEqual([44, 55]);
    expect(takesAhead(segs, null, 1)).toEqual([11]);
    expect(takesAhead(segs, 1, 0)).toEqual([]);
  });

  test("Data Saver and 2G skip fetching ahead", () => {
    expect(savingData({ saveData: true })).toBe(true);
    expect(savingData({ effectiveType: "slow-2g" })).toBe(true);
    expect(savingData({ effectiveType: "4g" })).toBe(false);
    expect(savingData(undefined)).toBe(false);
  });
});
