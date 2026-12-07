/** Player captions (owner, Dec 6, 2026): descriptions timed to their voice-over, the same rules on every player. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { scriptRouter } from "../routes/script";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { captionCues, cueAt, buildCaptionsVtt, adCaptionEndMs, readable } from "@shared/captions";

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => { (req as any).session = { userId: 1 }; next(); });
  a.use("/api", scriptRouter);
  return request(a);
}

describe("caption rules", () => {
  const lines = [
    { startMs: 0, endMs: 4000, type: "dialog", text: "Hello there." },
    { startMs: 4000, endMs: 9000, type: "ad", description: "Mara lights the lamp.", voiceMs: 1800 },
    { startMs: 5000, endMs: 8000, type: "dialog", text: "Who's there?" },
    { startMs: 9000, endMs: 12000, type: "ad", description: "She waits.", voiceMs: null },
  ];

  test("a description lasts as long as its voice-over, else its slot", () => {
    expect(adCaptionEndMs(lines[1])).toBe(5800);
    expect(adCaptionEndMs(lines[3])).toBe(12000);
    expect(captionCues(lines, "ad")).toEqual([
      { startMs: 4000, endMs: 5800, kind: "ad", text: "[Mara lights the lamp.]" },
      { startMs: 9000, endMs: 12000, kind: "ad", text: "[She waits.]" },
    ]);
  });

  test("Dialogue + AD: dialogue resumes once the description's voice ends", () => {
    const cues = captionCues(lines, "all");
    expect(cueAt(cues, 5000)?.text).toBe("[Mara lights the lamp.]");
    expect(cueAt(cues, 6000)?.text).toBe("Who's there?");
    expect(cues.filter((c) => c.text === "Who's there?")).toEqual([{ startMs: 5800, endMs: 8000, kind: "dialogue", text: "Who's there?" }]);
  });

  test("Dialogue only and Off", () => {
    expect(captionCues(lines, "dialogue").map((c) => c.text)).toEqual(["Hello there.", "Who's there?"]);
    expect(captionCues(lines, "off")).toEqual([]);
  });

  test("WebVTT", () => {
    expect(buildCaptionsVtt([{ startMs: 4000, endMs: 5800, kind: "ad", text: "[A <b> & c]" }]))
      .toBe("WEBVTT\n\n1\n00:00:04.000 --> 00:00:05.800\n[A &lt;b&gt; &amp; c]\n");
  });
});

describe("captions route", () => {
  test("serves each mode, with descriptions timed to the AD track's take", async () => {
    const f = await storage.createFile({
      filename: "cap test.mp4", originalName: "cap test.mp4", fileName: "ct.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/ct.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 0, end: 1, text: "Hi.", speaker: "A" }, { start: 6, end: 7, text: "Bye.", speaker: "B" }],
      metadata: { duration: 8 },
    } as any);
    const rows = (await getOrCreateScript(f.id))!;
    const slot = rows.find((r) => r.type === "ad" && r.startMs === 1000)!;
    await saveSegmentEdit(f.id, slot.id, { description: "Maya pockets the map." });
    await storage.createTake({
      fileId: f.id, segmentId: slot.id, userId: 1, text: "Maya pockets the map.", spokenText: "Maya pockets the map.",
      engine: "silent", voice: "af_heart", baseSpeedMilli: 1000, speedMilli: 1000, durationMs: 1500, availableMs: 5000, fits: true,
    });

    const ad = await app().get(`/api/script/${f.id}/captions.vtt?mode=ad`);
    expect(ad.status).toBe(200);
    expect(ad.headers["content-type"]).toMatch(/text\/vtt/);
    expect(ad.text).toContain("00:00:01.000 --> 00:00:02.500\n[Maya pockets the map.]");
    expect(ad.text).not.toContain("Hi.");

    const dialogue = await app().get(`/api/script/${f.id}/captions.vtt?mode=dialogue`);
    expect(dialogue.text).toContain("Bye.");
    expect(dialogue.text).not.toContain("Maya");

    expect((await app().get(`/api/script/${f.id}/captions.vtt?mode=all`)).text).toContain("Maya pockets the map.");
    expect((await app().get(`/api/script/${f.id}/captions.vtt?mode=loud`)).status).toBe(400);

    // The editor gets the same voice length, so its captions match.
    const script = await app().get(`/api/script/${f.id}`);
    expect(script.body.segments.find((s: any) => s.id === slot.id).voiceMs).toBe(1500);
  });
});

describe("long captions are split to follow the voice (owner, Dec 7, 2026)", () => {
  const long = "Among jagged ice spires, a bald figure in dark furs moves through the mist. A young woman with short red hair, Sintel, looks up in alarm. A hand reaches toward her.";
  test("a long description becomes readable pieces across its voice-over, every word kept", () => {
    const cues = captionCues([{ startMs: 10_000, endMs: 60_000, type: "ad", description: long, voiceMs: 12_000 }], "ad");
    expect(cues.length).toBeGreaterThan(2);
    expect(cues[0].startMs).toBe(10_000);
    expect(cues[cues.length - 1].endMs).toBe(22_000); // ends with the voice, not the slot
    expect(cues.every((c) => c.text.startsWith("[") && c.text.endsWith("]") && c.text.length <= 2 + 85)).toBe(true);
    expect(cues.map((c) => c.text.slice(1, -1)).join(" ")).toBe(long);
    for (let i = 1; i < cues.length; i++) expect(cues[i].startMs).toBe(cues[i - 1].endMs);
  });
  test("short captions stay as they are", () => {
    const c = { startMs: 0, endMs: 2000, kind: "dialogue" as const, text: "Who's there?" };
    expect(readable([c])).toEqual([c]);
  });
});
