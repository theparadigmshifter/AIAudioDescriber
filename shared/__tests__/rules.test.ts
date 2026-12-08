import { makeReport, finalCheckReport, subtitleReport, RULE_PROFILES, ruleProfile, mergeReports } from "../rules";
import { finalCheck } from "../final-check";
import { NETFLIX_EN, shapeSubtitles } from "../subtitle-spec";

describe("rules engine core (S1)", () => {
  it("counts blocks and warnings and sorts by time, whole-project first", () => {
    const r = makeReport("p", "subtitles", [
      { rule: "b", domain: "subtitles", severity: "warn", startMs: 5000, ref: null, message: "late" },
      { rule: "a", domain: "subtitles", severity: "block", startMs: null, ref: null, message: "whole" },
      { rule: "c", domain: "subtitles", severity: "warn", startMs: 1000, ref: null, message: "early" },
    ]);
    expect(r.issues.map((i) => i.message)).toEqual(["whole", "early", "late"]);
    expect([r.blocks, r.warnings, r.ready]).toEqual([1, 2, false]);
    expect(mergeReports("p", "subtitles", [r, makeReport("q", "subtitles", [])]).issues).toHaveLength(3);
  });

  it("lists the profiles we have, Netflix first", () => {
    // S2 (Dec 8, 2026): every listed language follows, as subtitles and SDH.
    expect(RULE_PROFILES.map((p) => p.id).slice(0, 3)).toEqual(["netflix-ad-final", NETFLIX_EN.id, "netflix-en-us-sdh"]);
    expect(RULE_PROFILES.map((p) => p.id)).toContain("netflix-es-419");
    expect(ruleProfile(NETFLIX_EN.id)?.limits.maxCharsPerLine).toBe(NETFLIX_EN.maxCharsPerLine);
  });

  it("turns the Final export check into a report, and leaves audio-only items out for text", () => {
    const check = finalCheck(
      [{ id: 1, type: "ad", startMs: 100, endMs: 3000, description: "A door opens.", reviewStatus: "approved" } as any],
      { lockedTakes: {}, takeMs: {}, openComments: {} },
    );
    const audio = finalCheckReport(check);
    expect(audio.blocks).toBe(check.items.filter((i) => i.severity === "block").length);
    expect(audio.ready).toBe(check.readyAudio);
    expect(audio.issues[0].ref).toEqual({ segmentId: 1 });
    const text = finalCheckReport(check, { audio: false });
    expect(text.ready).toBe(check.readyText);
    expect(text.issues.every((i) => !i.audioOnly)).toBe(true);
  });

  it("turns subtitle problems into warnings with plain messages", () => {
    const { issues } = shapeSubtitles(
      [{ startMs: 0, endMs: 300, text: "This line is far too long to read in such a short time on screen." }],
      NETFLIX_EN,
    );
    expect(issues.length).toBeGreaterThan(0);
    const r = subtitleReport(issues, NETFLIX_EN);
    expect(r.ready).toBe(true);
    expect(r.warnings).toBe(issues.length);
    expect(r.issues.every((i) => i.severity === "warn" && i.message.length > 0)).toBe(true);
  });
});
