import { parseTimedScript, timecodeToMs, parseTimecode, placeCues } from "@shared/script-import";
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
      [null, "Amen."],
    ]);
    expect(cues[0].start).toMatchObject({ h: 0, m: 28, s: 12, f: 6, dropFrame: true, ms: false });
  });

  it("reads SRT, with 'Name: words' speakers", () => {
    const cues = parseTimedScript("1\n00:00:01,500 --> 00:00:03,000\nANA: Hello there.\n\n2\n00:00:04,000 --> 00:00:05,250\nHi.\n");
    expect(cues).toHaveLength(2);
    expect(cues[0]).toMatchObject({ speaker: "ANA", text: "Hello there." });
    expect(timecodeToMs(cues[1].end, { fps: 25 })).toBe(5250);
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
      ["Pastor", "Let's pray."], ["Female VO", "Join us next week, same time."], [null, "Amen."],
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
