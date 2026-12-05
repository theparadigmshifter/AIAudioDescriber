import { readFileSync } from "fs";
import { join } from "path";
import { parseCues } from "@shared/subtitles";
import { contentWords, keywordOverlap, parseJudge, scoreDraft } from "../golden/score";
import { maxCharsForGap } from "@shared/timing";

describe("parseCues", () => {
  it("reads WebVTT with header, NOTE, cue ids, settings and tags", () => {
    const vtt = [
      "WEBVTT",
      "",
      "NOTE a comment",
      "",
      "intro",
      "00:00:01.500 --> 00:00:03.000 align:start position:10%",
      "A <b>bearded</b> man",
      "walks in.",
      "",
      "01:02.250 --> 01:04.000",
      "He sits.",
    ].join("\n");
    expect(parseCues(vtt)).toEqual([
      { index: 1, startMs: 1500, endMs: 3000, text: "A bearded man walks in." },
      { index: 2, startMs: 62250, endMs: 64000, text: "He sits." },
    ]);
  });

  it("reads SRT with comma milliseconds and Windows line endings", () => {
    const srt = "1\r\n00:00:10,000 --> 00:00:12,5\r\nRain falls.\r\n\r\n2\r\n01:00:00,001 --> 01:00:01,000\r\nNight.\r\n";
    const cues = parseCues(srt);
    expect(cues.map((c) => [c.startMs, c.endMs, c.text])).toEqual([
      [10000, 12500, "Rain falls."],
      [3_600_001, 3_601_000, "Night."],
    ]);
  });

  it("parses the Elephants Dream reference: 63 cues, 52 to describe after skips", () => {
    const root = join(__dirname, "..", "..", "golden");
    const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
    const clip = manifest.clips.find((c: { id: string }) => c.id === "elephants-dream");
    const cues = parseCues(readFileSync(join(root, clip.reference), "utf8"));
    expect(cues).toHaveLength(63);
    const kept = cues.filter((c) => !clip.skipCues.includes(c.index));
    expect(kept).toHaveLength(52);
    for (const c of cues) {
      expect(c.endMs).toBeGreaterThan(c.startMs);
      expect(c.endMs).toBeLessThanOrEqual(clip.video.durationMs);
    }
  });
});

describe("golden scoring", () => {
  it("contentWords drops short and stop words and trims endings", () => {
    expect([...contentWords("The men are walking to the bridges")].sort()).toEqual(["bridg", "men", "walk"]);
  });

  it("keywordOverlap is the share of reference words found in the draft", () => {
    expect(keywordOverlap("Proog walks across a bridge", "Proog crosses the bridge")).toBe(0.5);
    expect(keywordOverlap("", "anything")).toBe(0);
    expect(keywordOverlap("Proog walks", "Proog walks")).toBe(1);
  });

  it("scoreDraft checks fit against the gap's character limit", () => {
    const gapMs = 2000;
    const short = scoreDraft("Emo runs.", "Emo runs away.", gapMs);
    expect(short.maxChars).toBe(maxCharsForGap(2));
    expect(short.fits).toBe(true);
    const long = scoreDraft("x ".repeat(200).trim(), "Emo runs away.", gapMs);
    expect(long.fits).toBe(false);
    expect(long.chars).toBeGreaterThan(long.maxChars);
  });

  it("parseJudge accepts a 1-5 score and rejects anything else", () => {
    expect(parseJudge('Sure: {"score": 4, "reason": "Close."}')).toEqual({ score: 4, reason: "Close." });
    expect(parseJudge('{"score": 6}')).toBeNull();
    expect(parseJudge('{"score": 2.5}')).toBeNull();
    expect(parseJudge("no json here")).toBeNull();
    expect(parseJudge("{not json}")).toBeNull();
  });
});
