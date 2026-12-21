import type { File, ScriptSegment } from "@shared/schema";
import { buildDescriptiveTranscript, buildSrt, buildWebVttDescriptions } from "@shared/script";
import { asTimeBasis, basisNote, exportClock } from "@shared/timecode";
import { buildProjectZip } from "../services/project-package";
import { buildVoPackage } from "../services/vo-package";
import { inflateRawSync } from "zlib";

/** Every file in a zip made by buildZip, joined as text. */
function zipText(buf: Buffer): string {
  const out: string[] = [];
  let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const method = buf.readUInt16LE(p + 8), size = buf.readUInt32LE(p + 18), nameLen = buf.readUInt16LE(p + 26), extra = buf.readUInt16LE(p + 28);
    const data = buf.subarray(p + 30 + nameLen + extra, p + 30 + nameLen + extra + size);
    out.push((method === 8 ? inflateRawSync(data) : Buffer.from(data)).toString("utf8"));
    p += 30 + nameLen + extra + size;
  }
  return out.join("\n");
}

const row = (p: Partial<ScriptSegment>): ScriptSegment => ({
  id: 1, fileId: 1, type: "ad", startMs: 2000, endMs: 4500, originalText: "", emotion: "neutral", speaker: null,
  confidence: null, thumbnail: null, description: "A door opens.", voice: null, order: 0, reviewStatus: "draft",
  aiScore: null, aiReasons: null, aiReviewedText: null, aiReviewedAt: null,
  lockedTakeId: null, statusBy: null, statusAt: null, createdAt: new Date(), updatedAt: new Date(), ...p,
});
const rows = [row({}), row({ id: 2, type: "dialog", startMs: 5000, endMs: 6000, originalText: "Hello.", speaker: "ANA", description: "", order: 1 })];

describe("export times: at project timecode or from zero", () => {
  it("writes the time that reads the same as the project timecode", () => {
    const at = exportClock({ startTimecode: "10:00:00:00", frameRate: "23.976" }, "project");
    // 10 hours in, never 36 seconds late (adding the start as real time would be).
    expect(at(0)).toBe(36_000_000);
    expect(at(2002)).toBe(36_002_000); // 48 frames at 23.976 = 00:00:02:00 on the timecode
    expect(at(1001 / 2)).toBe(36_000_500); // 12 frames = half a second of timecode
  });

  it("drop-frame and plain rates", () => {
    expect(exportClock({ startTimecode: "01:00:00:00", frameRate: "25" }, "project")(2000)).toBe(3_602_000);
    expect(exportClock({ startTimecode: "00;28;09;00", frameRate: "29.97df" }, "project")(0)).toBe(28 * 60_000 + 9000);
  });

  it("counts from zero when asked, or when no frame rate is known", () => {
    expect(exportClock({ startTimecode: "10:00:00:00", frameRate: "25" }, "zero")(2000)).toBe(2000);
    expect(exportClock({ startTimecode: "10:00:00:00", frameRate: null }, "project")(2000)).toBe(2000);
    expect(asTimeBasis("project")).toBe("project");
    expect(asTimeBasis("anything")).toBe("zero");
  });

  it("SRT and transcript move; WebVTT never does", () => {
    const at = exportClock({ startTimecode: "01:00:00:00", frameRate: "25" }, "project");
    // At project timecode, times land on whole frames (4.5 s is frame 112.5 at 25 → 113).
    expect(buildSrt(rows, "full", at)).toContain("01:00:02,000 --> 01:00:04,520");
    expect(buildSrt(rows, "full")).toContain("00:00:02,000 --> 00:00:04,500");
    expect(buildDescriptiveTranscript(rows, "t", at)).toContain("[01:00:05.000 - 01:00:06.000]  ANA: Hello.");
    expect(buildWebVttDescriptions(rows)).toContain("00:00:02.000 --> 00:00:04.500");
  });

  it("the downloads say where their times count from", () => {
    const file = { id: 1, filename: "reel.mp4", audience: "general", metadata: { duration: 10 }, characters: [], startTimecode: "01:00:00:00", frameRate: "25" } as unknown as File;
    expect(basisNote(file, "project")).toBe("project timecode (the video starts at 01:00:00:00, 25)");
    const zip = zipText(buildProjectZip(file, rows, new Date("2026-12-06T12:00:00Z"), "project").zip);
    expect(zip).toContain("01:00:02,000 --> 01:00:04,520");
    expect(zip).toContain("count from project timecode");
    const vo = zipText(buildVoPackage(file, [{ row: rows[0], source: "no audio", wav: null, voice: null, durationMs: null, fits: null }], 10_000, new Date("2026-12-06T12:00:00Z"), "project").zip);
    expect(vo).toContain("Line 1 at 01:00:02.000");
    expect(vo).toContain("start_timecode");
  });
});
