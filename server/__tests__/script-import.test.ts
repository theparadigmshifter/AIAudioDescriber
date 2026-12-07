import { parseTimedScript, timecodeToMs, parseTimecode, placeCues, msToTimecode, formatTimecode, matchScriptOffset } from "@shared/script-import";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { getCharacters } from "../services/character-store";
import { importTimedScript, type MediaClock } from "../services/script-import";

const PREMIERE = [
  "00;28;12;06 - 00;28;16;03",
  "Pastor",
  "Let's pray.",
  "",
  "00;28;20;00 - 00;28;24;15",
  "Female VO",
  "Join us next week,",
  "same time.",
  "",
  "00;28;30;00 - 00;28;32;00",
  "Amen.",
].join("\r\n");

describe("reading a timed script", () => {
  it("reads Premiere's text export: times, speaker, words exactly as written", () => {
    const cues = parseTimedScript(PREMIERE);
    expect(cues.map((c) => [c.speaker, c.text])).toEqual([
      ["Pastor", "Let's pray."],
      ["Female VO", "Join us next week, same time."],
      ["Female VO", "Amen."],
    ]);
    expect(cues[0].start).toMatchObject({ h: 0, m: 28, s: 12, f: 6, dropFrame: true, ms: false });
  });

  it("reads SRT, with 'Name: words' speakers", () => {
    const cues = parseTimedScript("1\n00:00:01,500 --> 00:00:03,000\nANA: Hello there.\n\n2\n00:00:04,000 --> 00:00:05,250\nHi.\n");
    expect(cues).toHaveLength(2);
    expect(cues[0]).toMatchObject({ speaker: "ANA", text: "Hello there." });
    expect(timecodeToMs(cues[1].end, { fps: 25 })).toBe(5250);
  });

  it("SRT: a two-line caption isn't a speaker; 'NAME: words' on the first line is", () => {
    const cues = parseTimedScript([
      "1", "10:36:41,163 --> 10:36:43,790", "please to see who", "she's following.", "",
      "2", "10:36:46,000 --> 10:36:48,000", "THE CONDUCTOR: Well, who was", "that on camera 37?", "",
    ].join("\n"));
    expect(cues.map((c) => [c.speaker, c.text])).toEqual([
      [null, "please to see who she's following."],
      ["THE CONDUCTOR", "Well, who was that on camera 37?"],
    ]);
  });

  it("plain text has no cues (it can't be placed on the video)", () => {
    expect(parseTimedScript("Let's pray.\nAmen.")).toEqual([]);
  });

  it("drop-frame timecode is real time at 29.97", () => {
    const rate = { fps: 30000 / 1001 };
    // 00;01;00;02 is the first frame number after the skipped ;00 and ;01: frame 1800.
    expect(timecodeToMs(parseTimecode("00;01;00;02")!, rate)).toBe(Math.round((1800 * 1001) / 30));
    // One drop-frame hour is (almost exactly) one real hour.
    expect(Math.abs(timecodeToMs(parseTimecode("01;00;00;00")!, rate) - 3_600_000)).toBeLessThan(5);
    expect(timecodeToMs(parseTimecode("00:00:01:12")!, { fps: 25 })).toBe(1480);
  });

  it("puts lines on the video's clock", () => {
    const cues = parseTimedScript(PREMIERE);
    const rate = { fps: 30000 / 1001 };
    const start = timecodeToMs(parseTimecode("00;28;09;00")!, rate);
    const placed = placeCues(cues, rate, start);
    expect(placed[0].startMs).toBeGreaterThan(3150);
    expect(placed[0].startMs).toBeLessThan(3250); // 3 s 6 frames
  });
});

describe("importing a script into a project", () => {
  async function project(seconds = 60) {
    const f = await storage.createFile({
      filename: "tog.mp4", originalName: "tog.mp4", fileName: "tog.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/tog.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 1, end: 2, text: "Lets pray", speaker: "SPEAKER_1", confidence: 0.9 }, { start: 30, end: 31, text: "amen", speaker: "SPEAKER_2" }],
      metadata: { duration: seconds },
    } as any);
    await getOrCreateScript(f.id);
    return f.id;
  }
  const clock = (c: Partial<MediaClock>) => async () => ({ fps: 30000 / 1001, startTimecode: null, durationMs: 60000, ...c });

  it("uses the video's own start timecode, keeps the words and names, and re-seeds the cast", async () => {
    const id = await project();
    const out = await importTimedScript(id, PREMIERE, { clock: clock({ startTimecode: "00;28;09;00" }) });
    expect(out).toMatchObject({ ok: true, lines: 3, offsetFrom: "video", speakers: ["Pastor", "Female VO"] });
    const dialog = (await getOrCreateScript(id))!.filter((r) => r.type === "dialog");
    expect(dialog.map((r) => [r.speaker, r.originalText])).toEqual([
      ["Pastor", "Let's pray."], ["Female VO", "Join us next week, same time."], ["Female VO", "Amen."],
    ]);
    expect(dialog[0].startMs).toBeGreaterThan(3150);
    expect(dialog[0].startMs).toBeLessThan(3250);
    const file = (await storage.getFile(id))!;
    expect(file.castApprovedAt).toBeNull();
    expect((file.metadata as any).transcribedWith).toBe("imported-script");
    expect((await getCharacters(id))!.map((c) => c.name)).toEqual(["Pastor", "Female VO"]);
  });

  it("asks for the start timecode when the video has none and the times don't fit", async () => {
    const id = await project();
    const out = await importTimedScript(id, PREMIERE, { clock: clock({}) });
    expect(out).toMatchObject({ ok: false, status: 422, needsStartTimecode: true });
    expect((out as { error: string }).error).toMatch(/00;28;12;06/);
    // Nothing changed.
    expect((await getOrCreateScript(id))!.find((r) => r.type === "dialog")!.originalText).toBe("Lets pray");
    const typed = await importTimedScript(id, PREMIERE, { clock: clock({}), startTimecode: "00;28;09;00" });
    expect(typed).toMatchObject({ ok: true, offsetFrom: "typed" });
  });

  it("keeps the lines inside the video when the script runs on past its end, and counts the rest", async () => {
    const id = await project(20);
    // Video starts at 00;28;09;00 and lasts 20 s: "Amen." at 00;28;30 falls after its end.
    const out = await importTimedScript(id, PREMIERE, { clock: clock({ durationMs: 20000 }), startTimecode: "00;28;09;00" });
    expect(out).toMatchObject({ ok: true, lines: 2, offsetFrom: "typed", leftOut: { before: 0, after: 1 } });
    const dialog = (await getOrCreateScript(id))!.filter((r) => r.type === "dialog");
    expect(dialog.map((r) => r.originalText)).toEqual(["Let's pray.", "Join us next week, same time."]);
  });

  it("still asks when most of the script would fall outside the video", async () => {
    const id = await project(5);
    const out = await importTimedScript(id, PREMIERE, { clock: clock({ durationMs: 5000 }), startTimecode: "00;28;09;00" });
    expect(out).toMatchObject({ ok: false, status: 422, needsStartTimecode: true });
  });

  it("says the script runs on past the end when it starts inside the video but mostly falls after it", async () => {
    // A whole film's subtitles for a short clip cut from its start.
    const SRT = [
      "1", "00:00:00,500 --> 00:00:01,500", "Line one", "",
      "2", "00:00:04,000 --> 00:00:05,000", "Line two", "",
      "3", "00:00:30,000 --> 00:00:31,000", "Line three", "",
      "4", "00:00:50,000 --> 00:00:51,000", "Line four", "",
      "5", "00:01:10,000 --> 00:01:10,900", "Line five", "",
    ].join("\n");
    const id = await project(10);
    const out = await importTimedScript(id, SRT, { clock: clock({ durationMs: 10000 }) });
    expect(out).toMatchObject({ ok: false, status: 422 });
    expect((out as { error: string }).error).toMatch(/^Only 2 of the script's 5 lines fall inside this 10-second video/);
    expect((out as { error: string }).error).toMatch(/00:01:10,900/);
  });

  it("keeps the lines that fit when the words clearly match, even if most of the script runs on past the end", async () => {
    const lines = ["You're a jerk, Thom.", "We have to follow our passions.", "Admit you're freaked out by my robot hand.",
      "I have nightmares about giant claws.", "Whatever, Thom. We're done.", "Robot's memory synced and locked.",
      "This is pretty freaky.", "Shouldn't you be down there?"];
    const SRT = lines.map((t, i) => `${i + 1}\n00:00:${String(i * 4 + 1).padStart(2, "0")},000 --> 00:00:${String(i * 4 + 3).padStart(2, "0")},000\n${t}\n`).join("\n");
    const f = await storage.createFile({
      filename: "tos.mp4", originalName: "tos.mp4", fileName: "tos.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/tos.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      // Only the first three lines are on this 12-second clip, and all three are heard.
      transcript: lines.slice(0, 3).map((t, i) => ({ start: i * 4 + 1, end: i * 4 + 3, text: t, speaker: "SPEAKER_1" })),
      metadata: { duration: 12 },
    } as any);
    await getOrCreateScript(f.id);
    const out = await importTimedScript(f.id, SRT, { clock: async () => ({ fps: 25, startTimecode: null, durationMs: 12000 }) });
    expect(out).toMatchObject({ ok: true, lines: 3, offsetMs: 0, leftOut: { before: 0, after: 5 } });
  });

  it("at 23.976, reads a typed timecode the way the script's words agree with", async () => {
    // SRT times 37 s and 60 s after the typed start when read at a flat 24 fps;
    // counted in real 23.976 frames the start lands ~38 s later, before the first line.
    const SRT = [
      "1", "10:36:30,360 --> 10:36:33,000", "THE CONDUCTOR: Get a drone on Artemis please", "",
      "2", "10:36:53,000 --> 10:36:56,000", "MARSHALL: I am not able to identify them sir", "",
    ].join("\n");
    const f = await storage.createFile({
      filename: "g.mp4", originalName: "g.mp4", fileName: "g.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/g.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [
        { start: 37.3, end: 39.8, text: "get a drone on artemis please", speaker: "SPEAKER_1" },
        { start: 60, end: 62.8, text: "I'm not able to identify them sir", speaker: "SPEAKER_2" },
      ],
      metadata: { duration: 300 },
    } as any);
    await getOrCreateScript(f.id);
    const out = await importTimedScript(f.id, SRT, { clock: async () => ({ fps: 24000 / 1001, startTimecode: null, durationMs: 300000 }), startTimecode: "10:35:53:04" });
    expect(out).toMatchObject({ ok: true, lines: 2, leftOut: { before: 0, after: 0 } });
    const first = (await getOrCreateScript(f.id))!.find((r) => r.type === "dialog")!;
    expect(first.startMs).toBeGreaterThan(36500);
    expect(first.startMs).toBeLessThan(38000);
  });

  it("refuses text without timecodes, changing nothing", async () => {
    const id = await project();
    expect(await importTimedScript(id, "Let's pray.\nAmen.", { clock: clock({}) })).toMatchObject({ ok: false, status: 400 });
    expect((await getOrCreateScript(id))!.find((r) => r.type === "dialog")!.originalText).toBe("Lets pray");
  });

  it("keeps written descriptions in the gap at the same time", async () => {
    const id = await project();
    const ad = (await getOrCreateScript(id))!.find((r) => r.type === "ad" && r.startMs >= 2000)!;
    await saveSegmentEdit(id, ad.id, { description: "He bows his head." });
    const out = await importTimedScript(id, PREMIERE, { clock: clock({ startTimecode: "00;28;09;00" }) });
    expect(out).toMatchObject({ ok: true, carriedDescriptions: 1 });
    const rows = (await getOrCreateScript(id))!;
    expect(rows.filter((r) => r.description === "He bows his head.")).toHaveLength(1);
  });
});

describe("captions timed for another frame rate (drift)", () => {
  // Speech in a 24 fps film; the SRT was made for its 25 fps (PAL) version, so
  // every caption time is 24/25 of the film's and the lines slide early.
  const heard = Array.from({ length: 40 }, (_, i) => 3000 + i * 7000 + (i % 3) * 1300);
  const srtTime = (ms: number) => {
    const h = Math.floor(ms / 3_600_000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
  };
  const SRT = heard.map((t, i) => {
    const at = Math.round((t * 24) / 25);
    return `${i + 1}\n${srtTime(at)} --> ${srtTime(at + 1500)}\nLine ${i + 1}.\n`;
  }).join("\n");
  const film = async () => {
    const f = await storage.createFile({
      filename: "pal.mp4", originalName: "pal.mp4", fileName: "pal.mp4", size: 1, mimeType: "video/mp4",
      s3Key: null, s3Url: null, status: "uploaded", processingProgress: 100, metadata: { duration: 300 },
    } as any);
    await getOrCreateScript(f.id);
    return f.id;
  };
  const clock24 = async () => ({ fps: 24, startTimecode: null, durationMs: 300000 });
  const speech = async () => ({ onsets: heard, source: "speech-detector" as const });

  it("moves every line onto the speech, keeps the words, and keeps the script for Undo", async () => {
    const id = await film();
    const out = await importTimedScript(id, SRT, { clock: clock24, speech });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.drift).toMatchObject({ ratioId: "25>24", captionsFps: "25", videoFps: "24", matched: 40 });
    const f = (await storage.getFile(id))!;
    const lines = f.transcript as Array<{ start: number; text: string }>;
    lines.forEach((l, i) => {
      expect(Math.abs(l.start * 1000 - heard[i])).toBeLessThanOrEqual(300);
      expect(l.text).toBe(`Line ${i + 1}.`);
    });
    expect((f.metadata as any).driftFix).toMatchObject({ ratioId: "25>24", content: SRT });
  });

  it("Undo (no drift check) puts the script's own times back and clears the fix", async () => {
    const id = await film();
    await importTimedScript(id, SRT, { clock: clock24, speech });
    const out = await importTimedScript(id, SRT, { clock: clock24, speech, driftCheck: false });
    expect(out.ok && out.drift).toBe(null);
    const f = (await storage.getFile(id))!;
    expect((f.transcript as Array<{ start: number }>)[1].start * 1000).toBe(Math.round((heard[1] * 24) / 25));
    expect((f.metadata as any).driftFix).toBe(null);
  });

  it("changes nothing when the speech can't be heard", async () => {
    const id = await film();
    const out = await importTimedScript(id, SRT, { clock: clock24, speech: async () => null });
    expect(out.ok && out.drift).toBe(null);
  });
});

describe("finding where the video starts from its words", () => {
  const rate = { fps: 30000 / 1001 };

  it("turns a time back into the same drop-frame timecode", () => {
    for (const tc of ["00;28;09;00", "00;01;00;02", "01;00;00;00", "00;09;59;29", "00;10;00;00"]) {
      expect(formatTimecode(msToTimecode(timecodeToMs(parseTimecode(tc)!, rate), rate, true))).toBe(tc);
    }
    expect(formatTimecode(msToTimecode(1480, { fps: 25 }, false))).toBe("00:00:01:12");
  });

  it("matches the script to the automatic transcript, even when lines are split differently", () => {
    const script = [
      { startMs: 1_692_200, text: "Let's pray." },
      { startMs: 1_696_000, text: "Our gracious Lord, please give us wisdom." },
      { startMs: 1_700_500, text: "You've said in your word that if we lack wisdom we could ask in faith." },
      { startMs: 1_730_000, text: "Amen." },
    ];
    // The video starts at 28:09.0 on the script's clock (1,689,000 ms).
    const heard = [
      { startMs: 3_100, endMs: 4_000, text: "Lets pray" },
      { startMs: 7_000, endMs: 20_000, text: "our gracious lord please give us wisdom youve said in your word that if we lack wisdom we could ask in faith" },
      { startMs: 41_000, endMs: 41_600, text: "amen" },
    ];
    const m = matchScriptOffset(script, heard)!;
    expect(m.matches).toBeGreaterThanOrEqual(2);
    expect(Math.abs(m.offsetMs - 1_689_000)).toBeLessThan(1000);
  });

  it("says nothing when the words don't match", () => {
    expect(matchScriptOffset([{ startMs: 5000, text: "Welcome to the evening news." }], [{ startMs: 0, endMs: 3000, text: "Let us pray together now." }])).toBeNull();
  });

  it("places an imported script by itself when the video has no timecode", async () => {
    const f = await storage.createFile({
      filename: "m.mp4", originalName: "m.mp4", fileName: "m.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/m.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [
        { start: 3.1, end: 4, text: "Lets pray", speaker: "SPEAKER_1" },
        { start: 11, end: 15.4, text: "Join us next week same time", speaker: "SPEAKER_2" },
        { start: 21, end: 22, text: "Amen", speaker: "SPEAKER_1" },
      ],
      metadata: { duration: 60 },
    } as any);
    await getOrCreateScript(f.id);
    const out = await importTimedScript(f.id, PREMIERE, { clock: async () => ({ fps: 30000 / 1001, startTimecode: null, durationMs: 60000 }) });
    expect(out).toMatchObject({ ok: true, offsetFrom: "matched" });
    expect((out as { startTimecode: string }).startTimecode).toMatch(/^00;28;0[89];/);
  });
});

describe("speaker carry-forward (owner decision, Dec 6 2026)", () => {
  const { parseTimedScript } = require("@shared/script-import");
  test("an unnamed caption takes the last name; a dash caption stays unnamed and ends the run", () => {
    const srt = [
      "1", "00:00:01,000 --> 00:00:02,000", "BOB: Hello there.", "",
      "2", "00:00:02,500 --> 00:00:03,500", "How are you?", "",
      "3", "00:00:04,000 --> 00:00:05,000", "- Fine. - Good.", "",
      "4", "00:00:05,500 --> 00:00:06,500", "Anyway.", "",
    ].join("\n");
    expect(parseTimedScript(srt).map((c: any) => c.speaker)).toEqual(["BOB", "BOB", null, null]);
  });
});

