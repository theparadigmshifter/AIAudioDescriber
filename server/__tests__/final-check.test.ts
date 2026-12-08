/** Final export check: Working exports are DRAFT; Final exports need the check to pass. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { createWorkflowRoutes } from "../routes/workflow";
import { voiceRouter } from "../routes/voice";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { saveAdTrack } from "../services/ad-track";
import { audioFingerprint } from "../services/final-check";
import { saveTakeAudio } from "../services/take-audio";
import { QC_VERSION } from "@shared/audio-qc";
import { audioKey, draftName, filmTitle, finalCheck, readsTitle, type CheckFacts, type CheckRow } from "@shared/final-check";

const noFacts: CheckFacts = { lockedTakes: {}, takeMs: {}, openComments: {} };
const rows: CheckRow[] = [
  { id: 1, type: "dialog", startMs: 0, endMs: 1000 },
  { id: 2, type: "ad", startMs: 1000, endMs: 6000, description: "Maya pockets the map.", reviewStatus: "locked", lockedTakeId: 20 },
  { id: 3, type: "dialog", startMs: 6000, endMs: 7000 },
  { id: 4, type: "ad", startMs: 7000, endMs: 9000, description: "", reviewStatus: "draft" },
];
const lockedFacts: CheckFacts = { lockedTakes: { 2: { id: 20, durationMs: 1800 } }, takeMs: { 2: 1800 }, openComments: {} };
const codes = (c: ReturnType<typeof finalCheck>) => c.items.map((i) => i.code);

describe("final check rules", () => {
  test("a locked line with a take that fits passes; empty slots are skipped", () => {
    expect(finalCheck(rows, lockedFacts)).toEqual({ lines: 1, readyText: true, readyAudio: true, items: [] });
  });
  test("no words at all blocks", () => {
    const c = finalCheck([rows[0], rows[3]], noFacts);
    expect(c).toMatchObject({ lines: 0, readyText: false, readyAudio: false });
    expect(codes(c)).toEqual(["no_lines"]);
  });
  test("draft and needs-review lines block every final", () => {
    for (const reviewStatus of ["draft", "needs_review"]) {
      const c = finalCheck([{ ...rows[1], reviewStatus }], noFacts);
      expect(codes(c)).toEqual(["not_approved"]);
      expect(c).toMatchObject({ readyText: false, readyAudio: false });
    }
  });
  test("an approved line is enough for text, not for audio", () => {
    const c = finalCheck([{ ...rows[1], reviewStatus: "approved" }], noFacts);
    expect(codes(c)).toEqual(["not_locked"]);
    expect(c).toMatchObject({ readyText: true, readyAudio: false });
  });
  test("a locked line whose take is gone blocks audio", () => {
    const c = finalCheck([rows[1]], noFacts);
    expect(codes(c)).toEqual(["take_missing"]);
    expect(c.readyText).toBe(true);
  });
  test("too long blocks: the take's real length first, else the estimate", () => {
    const real = finalCheck([rows[1]], { ...lockedFacts, takeMs: { 2: 5400 } });
    expect(real.items).toEqual([expect.objectContaining({ code: "too_long", severity: "block", message: "Its take is 0.4 s longer than its time." })]);
    const est = finalCheck([{ ...rows[1], endMs: 1600, reviewStatus: "approved" }], noFacts);
    expect(est.items.find((i) => i.code === "too_long")?.message).toMatch(/estimated/);
  });
  test("open comments block; running into dialogue only warns (owner, Dec 6)", () => {
    const c = finalCheck([rows[0], { ...rows[1], endMs: 6500 }, rows[2]], { ...lockedFacts, openComments: { 2: 2 } });
    expect(c.items.map((i) => [i.code, i.severity])).toEqual([["open_comments", "block"], ["runs_into_dialogue", "warn"]]);
    expect(c.items[0].message).toBe("2 open comments: resolve them.");
    const warnOnly = finalCheck([rows[0], { ...rows[1], endMs: 6500 }, rows[2]], lockedFacts);
    expect(warnOnly).toMatchObject({ readyText: true, readyAudio: true });
    expect(warnOnly.items[0].message).toBe("Runs into dialogue by 0.5 s.");
  });
  test("draft names: DRAFT before the extensions", () => {
    expect(draftName("My Film - AD.srt")).toBe("My Film - AD - DRAFT.srt");
    expect(draftName("Clip_AD_voice-over.zip")).toBe("Clip_AD_voice-over - DRAFT.zip");
    expect(draftName("My Film - described audio.wav")).toBe("My Film - described audio - DRAFT.wav");
    expect(draftName("noext")).toBe("noext - DRAFT");
  });
  test("the audio key changes with words, times, status and locked take, not with dialogue", () => {
    const k = audioKey(rows);
    expect(audioKey([...rows.slice(0, 2), { ...rows[2], endMs: 6500 }, rows[3]])).toBe(k);
    for (const change of [{ description: "Maya waits." }, { startMs: 1100 }, { reviewStatus: "approved" }, { lockedTakeId: 21 }]) {
      expect(audioKey([rows[0], { ...rows[1], ...change }, rows[2], rows[3]])).not.toBe(k);
    }
  });
});

describe("final exports", () => {
  const app = express();
  app.use(express.json());
  app.use("/api", createWorkflowRoutes(storage));
  app.use("/api", voiceRouter);
  async function project() {
    const f = await storage.createFile({
      filename: "My Film.mp4", originalName: "My Film.mp4", fileName: "My Film.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/t.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
      metadata: { duration: 8 },
    } as any);
    const slot = (await getOrCreateScript(f.id))!.find((r) => r.type === "ad" && r.startMs === 1000)!;
    await saveSegmentEdit(f.id, slot.id, { description: "Maya pockets the map." });
    return { fileId: f.id, slotId: slot.id };
  }
  async function lock(fileId: number, slotId: number) {
    const take = await storage.createTake({
      fileId, segmentId: slotId, userId: null, text: "Maya pockets the map.", spokenText: "Maya pockets the map.",
      engine: "silent", voice: "v", baseSpeedMilli: 1000, speedMilli: 1000, durationMs: 1800, availableMs: 5000, fits: true,
    });
    await storage.updateScriptSegment(slotId, { reviewStatus: "locked", lockedTakeId: take.id });
  }

  test("a take made before Audio QC is listened to once, and the result is kept", async () => {
    const { fileId, slotId } = await project();
    await lock(fileId, slotId);
    const take = (await storage.listTakes(slotId, 1))[0];
    expect(take.qc).toBeNull();
    // 2 s of voice-like sound with 0.1 s cut out at 0.8 s.
    const SR = 24000, n = SR * 2, wav = Buffer.alloc(44 + n * 2);
    wav.write("RIFF", 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
      const t = i / SR, cut = t >= 0.8 && t < 0.9;
      wav.writeInt16LE(cut ? 0 : Math.round(9000 * Math.sin(Math.PI * t / 2) * Math.sin(2 * Math.PI * 200 * t)), 44 + i * 2);
    }
    await saveTakeAudio(fileId, take.id, wav);
    const res = await request(app).get(`/api/script/${fileId}/final-check`);
    const drop = res.body.items.find((i: any) => i.code === "audio_dropout");
    expect(drop).toMatchObject({ severity: "warn", audioOnly: true, segmentId: slotId, startMs: 1000 + 800 });
    expect((await storage.getTake(take.id))!.qc).toMatchObject({ v: QC_VERSION, findings: [expect.objectContaining({ kind: "dropout" })] });
  });

  test("the check route lists what's left", async () => {
    const { fileId } = await project();
    const res = await request(app).get(`/api/script/${fileId}/final-check`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ lines: 1, readyText: false, readyAudio: false, items: [expect.objectContaining({ code: "not_approved" }), expect.objectContaining({ code: "title_not_read", severity: "warn" })] });
    expect((await request(app).get(`/api/script/999999/final-check`)).status).toBe(404);
  });
  test("working exports are free and named DRAFT; finals wait for the check", async () => {
    const { fileId, slotId } = await project();
    const zip = await request(app).get(`/api/script/${fileId}/package`);
    expect(zip.status).toBe(200);
    expect(zip.headers["content-disposition"]).toMatch(/_DRAFT|- DRAFT\.zip/);
    const blocked = await request(app).get(`/api/script/${fileId}/package?final=1`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toBe("Not ready for a final export: 1 thing to fix.");
    expect((await request(app).get(`/api/script/${fileId}/export?format=srt&final=1`)).status).toBe(409);
    expect((await request(app).get(`/api/script/${fileId}/export?format=srt`)).status).toBe(200);

    await storage.updateScriptSegment(slotId, { reviewStatus: "approved" });
    const textFinal = await request(app).get(`/api/script/${fileId}/package?final=1`);
    expect(textFinal.status).toBe(200);
    expect(textFinal.headers["content-disposition"]).not.toMatch(/DRAFT/);
    expect((await request(app).get(`/api/script/${fileId}/vo-package?final=1`)).status).toBe(409);

    await lock(fileId, slotId);
    const vo = await request(app).get(`/api/script/${fileId}/vo-package?final=1`);
    expect(vo.status).toBe(200);
    expect(vo.headers["content-disposition"]).toMatch(/AD_voice-over\.zip/);
    expect((await request(app).get(`/api/script/${fileId}/vo-package`)).headers["content-disposition"]).toMatch(/DRAFT/);
  }, 30_000);
  test("a built audio file is final only if made from the script as it is now", async () => {
    const { fileId, slotId } = await project();
    await lock(fileId, slotId);
    const wav = Buffer.alloc(44 + 4800 * 2);
    wav.write("RIFF", 0); wav.writeUInt32LE(36 + 9600, 4); wav.write("WAVE", 8); wav.write("fmt ", 12); wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(9600, 40);
    await saveAdTrack(fileId, wav, [], new Date(), "stale");
    const stale = await request(app).get(`/api/script/${fileId}/ad-track.wav?download=1&final=1`);
    expect(stale.status).toBe(409);
    expect(stale.body.stale).toBe(true);
    await saveAdTrack(fileId, wav, [], new Date(), audioFingerprint((await getOrCreateScript(fileId))!));
    const ok = await request(app).get(`/api/script/${fileId}/ad-track.wav?download=1&final=1`);
    expect(ok.status).toBe(200);
    expect(ok.headers["content-disposition"]).toMatch(/My Film - AD voice-over only\.wav/);
    const draft = await request(app).get(`/api/script/${fileId}/ad-track.wav?download=1`);
    expect(draft.headers["content-disposition"]).toMatch(/My Film - AD voice-over only - DRAFT\.wav/);
  });
});

describe("main title (read aloud, Netflix AD Style Guide)", () => {
  it("takes the film's name from the project's name", () => {
    expect(filmTitle("Sintel (demo)")).toBe("Sintel");
    expect(filmTitle("my_film cut.mov")).toBe("my film cut");
  });
  it("counts a line that reads the title", () => {
    expect(readsTitle("SINTEL.", "Sintel")).toBe(true);
    expect(readsTitle("The title appears: Sintel.", "Sintel")).toBe(true);
    expect(readsTitle("Título: Sintel.", "Sintel")).toBe(true);
    expect(readsTitle("Sintel.", "Sintel")).toBe(true);
    expect(readsTitle("Sintel, a young woman, looks up.", "Sintel")).toBe(false);
  });
  it("warns, never blocks, when no line reads it", () => {
    const rows = [{ id: 1, type: "ad", startMs: 5000, endMs: 8000, description: "Sintel looks up." }] as unknown as CheckRow[];
    const without = finalCheck(rows, { ...noFacts, title: "Sintel (demo)" }).items.find((i) => i.code === "title_not_read");
    expect(without).toMatchObject({ severity: "warn", values: { title: "SINTEL" } });
    const withTitle = [...rows, { id: 2, type: "ad", startMs: 32000, endMs: 34500, description: "SINTEL." }] as unknown as CheckRow[];
    expect(finalCheck(withTitle, { ...noFacts, title: "Sintel (demo)" }).items.some((i) => i.code === "title_not_read")).toBe(false);
  });
});
