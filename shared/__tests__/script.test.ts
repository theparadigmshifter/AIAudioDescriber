import { buildScriptFromTranscript, buildSrt, buildWebVttDescriptions, formatSrtTime, secondsToMs, toEditorSegment, msToSeconds } from "../script";
import type { ScriptSegment } from "../schema";

const asRows = (inserts: ReturnType<typeof buildScriptFromTranscript>): ScriptSegment[] =>
  inserts.map((r, i) => ({
    ...r,
    id: i + 1,
    emotion: r.emotion ?? "neutral",
    description: r.description ?? "",
    originalText: r.originalText ?? "",
    speaker: r.speaker ?? null,
    thumbnail: r.thumbnail ?? null,
    voice: r.voice ?? null,
    confidence: r.confidence ?? null,
    reviewStatus: r.reviewStatus ?? "draft",
    lockedTakeId: r.lockedTakeId ?? null,
    statusBy: r.statusBy ?? null,
    statusAt: r.statusAt ?? null,
    aiScore: r.aiScore ?? null,
    aiReasons: r.aiReasons ?? null,
    aiReviewedText: r.aiReviewedText ?? null,
    aiReviewedAt: r.aiReviewedAt ?? null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  }));

describe("time conversion", () => {
  test("keeps sub-second precision", () => {
    expect(secondsToMs(12.4)).toBe(12400);
    expect(secondsToMs(12.4567)).toBe(12457);
    expect(msToSeconds(12400)).toBe(12.4);
  });
});

describe("buildScriptFromTranscript", () => {
  const transcript = [
    { start: 1.2, end: 3.7, text: "Hello.", speaker: "Ana" },
    { start: 4.0, end: 6.1, text: " Who's there? ", speaker: "Ben" },
    { start: 9.35, end: 10.0, text: "Me." },
  ];

  test("stores times as whole milliseconds, never rounded to seconds", () => {
    const rows = buildScriptFromTranscript(7, transcript);
    const dialog = rows.filter((r) => r.type === "dialog");
    expect(dialog.map((r) => [r.startMs, r.endMs])).toEqual([
      [1200, 3700],
      [4000, 6100],
      [9350, 10000],
    ]);
  });

  test("adds an AD slot for every gap of 0.5 s or more, including the opening", () => {
    const rows = buildScriptFromTranscript(7, transcript);
    const slots = rows.filter((r) => r.type === "ad").map((r) => [r.startMs, r.endMs]);
    // 0-1.2 s opening (usable), 3.7-4.0 (0.3 s, too short), 6.1-9.35 (usable)
    expect(slots).toEqual([
      [500, 1200], // the opening slot starts after the 0.5 s lead-in
      [6100, 9350],
    ]);
  });

  test("includes a closing slot when the programme length is known", () => {
    const rows = buildScriptFromTranscript(7, transcript, { totalSeconds: 15 });
    const last = rows[rows.length - 1];
    expect(last.type).toBe("ad");
    expect([last.startMs, last.endMs]).toEqual([10000, 15000]);
  });

  test("orders rows by time and numbers them", () => {
    const rows = buildScriptFromTranscript(7, transcript, { totalSeconds: 15 });
    expect(rows.map((r) => r.order)).toEqual([0, 1, 2, 3, 4, 5]);
    const starts = rows.map((r) => r.startMs);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(rows.every((r) => r.fileId === 7)).toBe(true);
  });

  test("sorts out-of-order transcript lines", () => {
    const rows = buildScriptFromTranscript(1, [transcript[2], transcript[0], transcript[1]]);
    expect(rows.filter((r) => r.type === "dialog").map((r) => r.originalText)).toEqual(["Hello.", "Who's there?", "Me."]);
  });

  test("overlapping lines leave no gap", () => {
    const rows = buildScriptFromTranscript(1, [
      { start: 0, end: 5, text: "a" },
      { start: 4, end: 8, text: "b" },
      { start: 6, end: 7, text: "c" }, // inside b
      { start: 8.2, end: 9, text: "d" }, // 0.2 s after b ends
    ]);
    expect(rows.filter((r) => r.type === "ad")).toEqual([]);
  });

  test("a line with no end time gets a short fallback, not a giant one", () => {
    const rows = buildScriptFromTranscript(1, [{ start: 2, text: "x" }, { start: 3, end: 4, text: "y" }]);
    const first = rows.find((r) => r.originalText === "x")!;
    expect([first.startMs, first.endMs]).toEqual([2000, 3000]);
  });

  test("keeps the speaker and looks up a thumbnail for it", () => {
    const rows = buildScriptFromTranscript(1, transcript, { thumbnailFor: (s) => (s === "Ana" ? "ana.jpg" : null) });
    const ana = rows.find((r) => r.speaker === "Ana")!;
    expect(ana.thumbnail).toBe("ana.jpg");
    expect(rows.find((r) => r.originalText === "Me.")!.speaker).toBeNull();
  });

  test("starts every description empty", () => {
    const rows = buildScriptFromTranscript(1, transcript);
    expect(rows.every((r) => r.description === "")).toBe(true);
  });

  test("an empty transcript with a known length is one big slot", () => {
    const rows = buildScriptFromTranscript(1, [], { totalSeconds: 30 });
    expect(rows).toHaveLength(1);
    expect([rows[0].startMs, rows[0].endMs]).toEqual([500, 30000]);
  });
});

describe("toEditorSegment", () => {
  test("converts back to seconds for the editor and reports the slot's limit", () => {
    const rows = asRows(buildScriptFromTranscript(1, [{ start: 3.05, end: 4, text: "Hi" }]));
    const slot = toEditorSegment(rows[0]);
    expect(slot.type).toBe("ad");
    expect(slot.startTime).toBe(0.5);
    expect(slot.endTime).toBe(3.05);
    expect(slot.duration).toBe(2.55);
    expect(slot.canAddAI).toBe(true);
    expect(slot.maxChars).toBe(35); // (2.55 - 0.2) s x 15 = 35.25 -> 35
    const line = toEditorSegment(rows[1]);
    expect(line.text).toBe("Hi");
    expect(line.maxChars).toBeUndefined();
    expect(line.speaker).toBe("");
  });
});

describe("SRT export", () => {
  const rows = asRows(
    buildScriptFromTranscript(1, [
      { start: 2.5, end: 4.25, text: "Hello.", speaker: "Ana" },
      { start: 6, end: 7, text: "Hi." },
    ], { totalSeconds: 3725.5 }),
  );
  rows[0].description = "A dim kitchen at night.";
  rows[2].description = "Ana turns to the door.";
  // rows[4] (closing slot) stays empty

  test("formats times from milliseconds, including hours", () => {
    expect(formatSrtTime(0)).toBe("00:00:00,000");
    expect(formatSrtTime(4250)).toBe("00:00:04,250");
    expect(formatSrtTime(3725500)).toBe("01:02:05,500");
  });

  test("AD-only file holds just the written descriptions", () => {
    expect(buildSrt(rows, "ad")).toBe(
      "1\n00:00:00,500 --> 00:00:02,500\nA dim kitchen at night.\n\n" +
      "2\n00:00:04,250 --> 00:00:06,000\nAna turns to the door.\n",
    );
  });

  test("full file interleaves dialogue and descriptions in time order", () => {
    expect(buildSrt(rows, "full")).toBe(
      "1\n00:00:00,500 --> 00:00:02,500\n[AD] A dim kitchen at night.\n\n" +
      "2\n00:00:02,500 --> 00:00:04,250\nAna: Hello.\n\n" +
      "3\n00:00:04,250 --> 00:00:06,000\n[AD] Ana turns to the door.\n\n" +
      "4\n00:00:06,000 --> 00:00:07,000\nHi.\n",
    );
  });

  test("WebVTT descriptions track: header, dotted times, written text only, escaped", () => {
    const withAmp = rows.map((r) => ({ ...r }));
    withAmp[2].description = "Ana & Leo <whisper>.";
    expect(buildWebVttDescriptions(withAmp)).toBe(
      "WEBVTT\n\n" +
      "1\n00:00:00.500 --> 00:00:02.500\nA dim kitchen at night.\n\n" +
      "2\n00:00:04.250 --> 00:00:06.000\nAna &amp; Leo &lt;whisper&gt;.\n",
    );
  });

  test("a script with no descriptions gives an empty AD file", () => {
    expect(buildSrt(asRows(buildScriptFromTranscript(1, [{ start: 1, end: 2, text: "x" }])), "ad")).toBe("");
  });
});
