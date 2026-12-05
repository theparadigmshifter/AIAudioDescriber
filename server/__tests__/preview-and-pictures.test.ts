import fs from "fs";
import path from "path";
import { previewPlan, cleanRoll } from "@shared/preview";
import { PREVIEW_ROLL } from "@shared/constants";
import { speakerMoments, speakerFrameName, SPEAKER_FRAMES } from "@shared/speaker-frames";
import { validateCharacters } from "@shared/characters";
import { storage } from "../storage";
import { getOrCreateScript } from "../services/script-store";
import { getCharacters, saveCharacters } from "../services/character-store";
import { approve, getReadiness } from "../services/readiness";
import { speakerFrames } from "../services/speaker-frames";
import { THUMBNAILS_DIR } from "../services/media-store";

describe("line preview plan (ms)", () => {
  const roll = { preMs: 2000, postMs: 1000 };

  it("a description: starts before the slot, voices at the slot, stops after the voice ends", () => {
    expect(previewPlan(10000, 15000, 1400, roll)).toEqual({ fromMs: 8000, voiceAtMs: 10000, stopAtMs: 12400 });
  });

  it("a dialogue line (no voice-over): the line plus the rolls", () => {
    expect(previewPlan(15000, 20000, null, roll)).toEqual({ fromMs: 13000, voiceAtMs: null, stopAtMs: 21000 });
  });

  it("never before 0:00 or past the end", () => {
    expect(previewPlan(500, 1000, null, roll, 1500)).toEqual({ fromMs: 0, voiceAtMs: null, stopAtMs: 1500 });
  });

  it("odd roll values fall back or are clamped", () => {
    expect(cleanRoll("abc", 2000)).toBe(2000);
    expect(cleanRoll(-5, 2000)).toBe(0);
    expect(cleanRoll(99999, 2000)).toBe(PREVIEW_ROLL.MAX_MS);
    expect(cleanRoll(1234.4, 0)).toBe(1234);
    expect(previewPlan(10000, 11000, null, { preMs: NaN, postMs: NaN })).toEqual({
      fromMs: 10000 - PREVIEW_ROLL.PRE_MS, voiceAtMs: null, stopAtMs: 11000 + PREVIEW_ROLL.POST_MS,
    });
  });
});

describe("speaker pictures", () => {
  const line = (speaker: string, startMs: number, endMs: number) => ({ type: "dialog", speaker, startMs, endMs });

  it("picks the middles of the speaker's longest lines, spread apart, in time order", () => {
    const rows = [
      line("A", 0, 2000), line("A", 3000, 9000), line("B", 9000, 30000),
      line("A", 10000, 14000), line("A", 40000, 41000), line("pastor", 50000, 58000),
      { type: "ad", speaker: null, startMs: 60000, endMs: 70000 },
    ];
    // 54000 (pastor, the renamed A), 6000, 12000 (too close to 6000? no: 6 s apart) -> top three
    expect(speakerMoments(rows, ["A", "pastor"])).toEqual([6000, 12000, 54000]);
    expect(speakerMoments(rows, ["B"])).toEqual([19500]);
    expect(speakerMoments(rows, ["nobody", null])).toEqual([]);
    // Lines closer than MIN_APART_MS give one picture, not two of the same moment.
    expect(speakerMoments([line("C", 0, 4000), line("C", 4000, 7000)], ["C"])).toHaveLength(1);
    expect(SPEAKER_FRAMES.PER_SPEAKER).toBe(3);
  });

  it("names pictures so only that project's people can open them", () => {
    expect(speakerFrameName(42, "c1", 6000.4)).toBe("speaker_42_c1_6000.jpg");
    expect(speakerFrameName(42, "../x y", 1)).toBe("speaker_42_xy_1.jpg");
    expect(speakerFrameName(42, "", 1)).toMatch(/^speaker_42_[A-Za-z0-9-]+_1\.jpg$/);
  });

  it("the chosen picture is saved with the cast, and choosing one doesn't undo the approval", async () => {
    expect(validateCharacters([{ id: "a", name: "Ann", pictureMs: 1.5 }])).toMatchObject({ ok: false });
    const file = await storage.createFile({
      filename: "p.mp4", originalName: "p.mp4", fileName: "p.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/p.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
      transcript: [{ start: 0, end: 4, text: "Hello there.", speaker: "SPEAKER_1" }, { start: 10, end: 16, text: "Again.", speaker: "SPEAKER_1" }],
      metadata: { duration: 20 },
    } as any);
    await getOrCreateScript(file.id);
    const cast = (await getCharacters(file.id))!;
    await approve(file.id, "cast");
    const out = await saveCharacters(file.id, cast.map((c) => ({ ...c, pictureMs: 13000 })));
    expect(out).toMatchObject({ ok: true, approvalWithdrawn: false });
    expect((await getCharacters(file.id))![0].pictureMs).toBe(13000);
    expect((await getReadiness(file.id))!.cast.approved).toBe(true);

    // Frames: made once from the video, then reused; remembered for clean-up on delete.
    for (const ms of [2000, 13000]) fs.rmSync(path.join(THUMBNAILS_DIR, speakerFrameName(file.id, cast[0].id, ms)), { force: true });
    const grabbed: number[] = [];
    const deps = { source: async () => "video.mp4", grab: async (_s: string, ms: number) => { grabbed.push(ms); return Buffer.from("jpeg"); } };
    const frames = (await speakerFrames(file.id, deps))!;
    const id = cast[0].id;
    expect(frames[id].map((f) => f.atMs)).toEqual([2000, 13000]);
    expect(frames[id][0].url).toBe(`/thumbnails/${speakerFrameName(file.id, id, 2000)}`);
    expect(grabbed).toEqual([2000, 13000]);
    await speakerFrames(file.id, deps);
    expect(grabbed).toHaveLength(2);
    const meta = (await storage.getFile(file.id))!.metadata as { speakerFrames: string[] };
    expect(meta.speakerFrames).toHaveLength(2);
    for (const n of meta.speakerFrames) fs.rmSync(path.join(THUMBNAILS_DIR, n), { force: true });
  });
});
