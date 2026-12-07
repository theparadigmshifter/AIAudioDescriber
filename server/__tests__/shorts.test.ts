/** Shorts (owner, Dec 7, 2026): 3 clips of 30-60 s on scene cuts, most description, subtitles burned in. */
import { assText, buildShortAss, pickShorts, SHORT_MAX_MS, SHORT_MIN_MS } from "@shared/shorts";

const s = 1000;
describe("pickShorts", () => {
  test("3 clips, in film order, 30-60 s, on cuts, not overlapping, the busiest first", () => {
    const lines = [
      { startMs: 20 * s, endMs: 24 * s }, // a lone line
      { startMs: 100 * s, endMs: 106 * s }, { startMs: 110 * s, endMs: 118 * s }, { startMs: 125 * s, endMs: 131 * s },
      { startMs: 200 * s, endMs: 205 * s }, { startMs: 212 * s, endMs: 220 * s },
      { startMs: 300 * s, endMs: 304 * s },
    ];
    const cuts = [18.5 * s, 97 * s, 140 * s, 198 * s, 245 * s, 299 * s, 340 * s];
    const clips = pickShorts(lines, cuts, 400 * s);
    expect(clips).toHaveLength(3);
    expect(clips.map((c) => c.startMs)).toEqual([...clips.map((c) => c.startMs)].sort((a, b) => a - b));
    for (const c of clips) {
      expect(c.endMs - c.startMs).toBeGreaterThanOrEqual(SHORT_MIN_MS);
      expect(c.endMs - c.startMs).toBeLessThanOrEqual(SHORT_MAX_MS);
    }
    // The busy stretch at 100-131 s is in, starting on the cut at 97 s and ending on the one at 140 s.
    expect(clips).toContainEqual(expect.objectContaining({ startMs: 97 * s, endMs: 140 * s }));
    for (let i = 1; i < clips.length; i++) expect(clips[i].startMs).toBeGreaterThanOrEqual(clips[i - 1].endMs);
  });
  test("no cuts: starts 1.5 s before a description, 45 s long; never past the end", () => {
    const [c] = pickShorts([{ startMs: 10 * s, endMs: 15 * s }], [], 300 * s);
    expect(c).toEqual({ startMs: 8.5 * s, endMs: 53.5 * s, adMs: 5 * s });
    const [late] = pickShorts([{ startMs: 290 * s, endMs: 295 * s }], [], 300 * s);
    expect(late.endMs).toBeLessThanOrEqual(300 * s);
    expect(late.endMs - late.startMs).toBeGreaterThanOrEqual(SHORT_MIN_MS);
  });
  test("a film under 30 s, or one without descriptions, has none", () => {
    expect(pickShorts([{ startMs: 1 * s, endMs: 3 * s }], [], 20 * s)).toEqual([]);
    expect(pickShorts([], [10 * s], 300 * s)).toEqual([]);
  });
});

describe("buildShortAss", () => {
  const cues = [
    { startMs: 99 * s, endMs: 101 * s, kind: "dialogue" as const, text: "Before {the} clip" },
    { startMs: 100 * s, endMs: 104 * s, kind: "ad" as const, text: "[Maya pockets the map.]" },
    { startMs: 150 * s, endMs: 152 * s, kind: "dialogue" as const, text: "After" },
  ];
  test("clip time, title on top, descriptions in their own style, words unchanged", () => {
    const ass = buildShortAss(cues, { startMs: 100 * s, endMs: 140 * s }, "Night Film");
    expect(ass).toContain("PlayResX: 720\nPlayResY: 1280");
    expect(ass).toContain("Dialogue: 0,0:00:00.00,0:00:40.00,Title,,0,0,0,,Night Film");
    expect(ass).toContain("Dialogue: 0,0:00:00.00,0:00:04.00,AD,,0,0,0,,[Maya pockets the map.]");
    expect(ass).toContain("Dialogue: 0,0:00:00.00,0:00:01.00,Speech,,0,0,0,,Before (the) clip");
    expect(ass).not.toContain("After");
  });
  test("text can't carry ASS commands", () => {
    expect(assText("a{\\b1}b\nc")).toBe("a(\\​b1)b\\Nc");
  });
});
