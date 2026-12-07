/** Subtitle downloads shaped to Netflix English (owner, Dec 6, 2026). Words never change. */
process.env.TTS_ENGINE = "silent";
import express from "express";
import request from "supertest";
import { scriptRouter } from "../routes/script";
import { storage } from "../storage";
import { NETFLIX_EN, breakLines, splitForSubtitles, shapeSubtitles, buildSubtitleSrt } from "@shared/subtitle-spec";

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => { (req as any).session = { userId: 1 }; next(); });
  a.use("/api", scriptRouter);
  return request(a);
}

const words = (xs: string[]) => xs.join(" ").split(/\s+/).join(" ");

describe("line breaks", () => {
  test("short text stays on one line", () => {
    expect(breakLines("Hello there.", 42)).toEqual(["Hello there."]);
  });

  test("never strands a small word at the end of line one; prefers punctuation", () => {
    const lines = breakLines("I told you that we would meet at the old bridge tonight", 42)!;
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.length <= 42)).toBe(true);
    expect(/\b(the|a|at|to|that|of)$/i.test(lines[0])).toBe(false);
    expect(breakLines("Wait here, I will come back with the keys soon.", 42)).toEqual(["Wait here,", "I will come back with the keys soon."]);
  });

  test("Spanish small words count too", () => {
    const lines = breakLines("Mañana vamos a la casa de mi abuela en el campo", 30)!;
    expect(/\b(a|la|de|mi|en|el)$/i.test(lines[0])).toBe(false);
  });

  test("too long for two lines: split at sentence ends, every word kept in order", () => {
    const text = "We need to leave now. The storm is coming over the hills faster than anyone expected. Grab the bags.";
    const parts = splitForSubtitles(text, 42);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => breakLines(p, 42))).toBeTruthy();
    expect(parts.join(" ")).toBe(text);
  });
});

describe("shaping to Netflix English", () => {
  test("splits a long cue, keeps words, closes short gaps to 2 frames, stretches short ones", () => {
    const items = [
      { startMs: 0, endMs: 8000, text: "We need to leave now. The storm is coming over the hills faster than anyone expected." },
      { startMs: 8200, endMs: 8600, text: "Go!" },   // short; next starts much later
      { startMs: 12_000, endMs: 14_000, text: "Fine." },
    ];
    const { subtitles, issues } = shapeSubtitles(items, NETFLIX_EN, { fps: 24 });
    expect(words(subtitles.map((s) => s.lines.join(" ")))).toBe(words(items.map((i) => i.text)));
    expect(subtitles.length).toBe(4);
    const go = subtitles.find((s) => s.lines[0] === "Go!")!;
    expect(go.endMs - go.startMs).toBeGreaterThanOrEqual(NETFLIX_EN.minDurationMs);
    // The split pieces of the first cue are chained with a 2-frame gap (84 ms at 24 fps).
    expect(subtitles[1].startMs - subtitles[0].endMs).toBe(84);
    expect(issues.filter((i) => i.kind !== "too-fast")).toEqual([]);
  });

  test("lists what it can't fix: too fast for adults or children, too short with no room", () => {
    const items = [
      { startMs: 0, endMs: 1500, text: "This line has far too many words to read in time." },
      { startMs: 1600, endMs: 1700, text: "Hm." },
      { startMs: 1800, endMs: 3000, text: "Next." },
    ];
    const adult = shapeSubtitles(items, NETFLIX_EN, { fps: 25 }).issues;
    expect(adult.map((i) => i.kind)).toEqual(["too-fast", "too-short"]);
    expect(adult[0].limit).toBe(20);
    expect(shapeSubtitles(items, NETFLIX_EN, { fps: 25, audience: "children" }).issues[0].limit).toBe(17);
  });

  test("SRT", () => {
    expect(buildSubtitleSrt([{ startMs: 1000, endMs: 2500, lines: ["Wait here,", "I will come back."] }]))
      .toBe("1\n00:00:01,000 --> 00:00:02,500\nWait here,\nI will come back.\n");
  });
});

describe("subtitles route", () => {
  test("serves an SRT and its issues; rejects unknown profiles and modes", async () => {
    const f = await storage.createFile({
      filename: "subs test.mp4", originalName: "subs test.mp4", fileName: "st.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/st.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [
        { start: 0, end: 4, text: "We need to leave now. The storm is coming over the hills faster than anyone expected.", speaker: "A" },
        { start: 6, end: 7, text: "Go.", speaker: "B" },
      ],
      metadata: { duration: 8 },
    } as any);
    const res = await app().get(`/api/script/${f.id}/subtitles?profile=netflix-en&mode=dialogue`);
    expect(res.status).toBe(200);
    expect(res.body.profile).toBe("netflix-en");
    expect(res.body.content).toContain("We need to leave now.");
    expect(res.body.count).toBeGreaterThanOrEqual(3);
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect((await app().get(`/api/script/${f.id}/subtitles?profile=bbc`)).status).toBe(400);
    expect((await app().get(`/api/script/${f.id}/subtitles?mode=ad`)).status).toBe(400);
  });

  test("serves broadcast SCC on channel 1 or 2, shaped to 32 characters", async () => {
    const f = await storage.createFile({
      filename: "scc test.mp4", originalName: "scc test.mp4", fileName: "sc.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/sc.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 1, end: 4, text: "¿Dónde está el perro? ¡Allí, en el jardín!", speaker: "A" }],
      metadata: { duration: 8 },
    } as any);
    const res = await app().get(`/api/script/${f.id}/subtitles?format=scc&mode=dialogue`);
    expect(res.status).toBe(200);
    expect(res.body.format).toBe("scc");
    expect(res.body.profile).toBe("cea608");
    expect(res.body.content.startsWith("Scenario_V1.0")).toBe(true);
    expect(res.body.content).toContain("942f 942f");
    expect(Array.isArray(res.body.broadcast)).toBe(true);
    const cc2 = await app().get(`/api/script/${f.id}/subtitles?format=scc&channel=2`);
    expect(cc2.body.channel).toBe(2);
    expect(cc2.body.content).toContain("1c2f 1c2f");
  });
});
