import { formatTimecode, msToTimecode, parseTimecode, timecodeToMs } from "@shared/script-import";
import {
  FRAME_RATES, elapsedClock, frameFloorMs, frameMs, msFromProjectTimecode, parseTimecodeEntry, projectTimecode,
  snapFrameRate, startOffsetMs,
} from "@shared/timecode";

describe("frame rates", () => {
  it("snaps what a file reports to the nearest standard rate", () => {
    expect(snapFrameRate(24000 / 1001)).toBe("23.976");
    expect(snapFrameRate(25)).toBe("25");
    expect(snapFrameRate(30000 / 1001)).toBe("29.97");
    expect(snapFrameRate(30000 / 1001, true)).toBe("29.97df");
    expect(snapFrameRate(60000 / 1001, true)).toBe("59.94df");
    // ffprobe can mangle 29.97 into 29 and 59.94 into 59.
    expect(snapFrameRate(29)).toBe("29.97");
    expect(snapFrameRate(59)).toBe("59.94");
    // Drop-frame only exists at 29.97 and 59.94.
    expect(snapFrameRate(25, true)).toBe("25");
  });

  it("doesn't trust a rate far from any standard", () => {
    expect(snapFrameRate(12)).toBeNull();
    expect(snapFrameRate(0)).toBeNull();
    expect(snapFrameRate(null)).toBeNull();
  });
});

describe("typing a timecode", () => {
  it("reads the usual forms", () => {
    expect(parseTimecodeEntry("10:35:53:04", "23.976")).toMatchObject({ ok: true, text: "10:35:53:04" });
    expect(parseTimecodeEntry("10.35.53.04", "25")).toMatchObject({ ok: true, text: "10:35:53:04" });
    expect(parseTimecodeEntry("1:2:3:4", "25")).toMatchObject({ ok: true, text: "01:02:03:04" });
  });

  it("fills digits from the right, like editing tools", () => {
    expect(parseTimecodeEntry("1000", "25")).toMatchObject({ ok: true, text: "00:00:10:00" });
    expect(parseTimecodeEntry("10355304", "25")).toMatchObject({ ok: true, text: "10:35:53:04" });
  });

  it("lets the rate decide drop-frame, whatever separator was typed", () => {
    expect(parseTimecodeEntry("00:28:09:00", "29.97df")).toMatchObject({ ok: true, text: "00;28;09;00" });
    expect(parseTimecodeEntry("00;28;09;00", "29.97")).toMatchObject({ ok: true, text: "00:28:09:00" });
  });

  it("refuses frame numbers drop-frame skips, and impossible values", () => {
    expect(parseTimecodeEntry("00;01;00;00", "29.97df").ok).toBe(false);
    expect(parseTimecodeEntry("00;01;00;01", "29.97df").ok).toBe(false);
    expect(parseTimecodeEntry("00;01;00;02", "29.97df").ok).toBe(true);
    expect(parseTimecodeEntry("00;10;00;00", "29.97df").ok).toBe(true); // every tenth minute keeps them
    expect(parseTimecodeEntry("00;01;00;03", "59.94df").ok).toBe(false);
    expect(parseTimecodeEntry("00:00:00:24", "23.976")).toMatchObject({ ok: false, error: expect.stringContaining("00 to 23") });
    expect(parseTimecodeEntry("00:61:00:00", "25").ok).toBe(false);
    expect(parseTimecodeEntry("ten o'clock", "25").ok).toBe(false);
  });
});

describe("drop-frame counting", () => {
  const rate = (id: string) => FRAME_RATES.find((r) => r.id === id)!;
  it.each(["29.97df", "59.94df"])("turns times back into the same timecode at %s", (id) => {
    const r = rate(id);
    const sep = ";";
    const ff = id.startsWith("59") ? "04" : "02";
    for (const tc of [`00${sep}00${sep}59${sep}29`, `00${sep}01${sep}00${sep}${ff}`, `00${sep}09${sep}59${sep}29`, `00${sep}10${sep}00${sep}00`, `01${sep}00${sep}00${sep}00`]) {
      const parsed = parseTimecode(tc)!;
      expect(formatTimecode(msToTimecode(timecodeToMs(parsed, r), r, true))).toBe(tc);
    }
  });

  it("keeps 29.97 drop-frame within a frame of the wall clock after an hour", () => {
    expect(Math.abs(timecodeToMs(parseTimecode("01;00;00;00")!, rate("29.97df")) - 3_600_000)).toBeLessThan(40);
  });
});

describe("a project's clock", () => {
  const clock = { startTimecode: "10:35:53:04", frameRate: "23.976" };

  it("shows a point in the video as project timecode", () => {
    expect(projectTimecode(0, clock)).toBe("10:35:53:04");
    // One second of video is 24 frames at 23.976.
    expect(projectTimecode(1001, clock)).toBe("10:35:54:04");
  });

  it("counts from 00:00:00:00 without a start timecode, and says nothing without a rate", () => {
    expect(projectTimecode(2000, { startTimecode: null, frameRate: "25" })).toBe("00:00:02:00");
    expect(projectTimecode(2000, { startTimecode: "10:00:00:00", frameRate: null })).toBeNull();
    expect(startOffsetMs({ startTimecode: "10:00:00:00", frameRate: null })).toBe(0);
  });

  it("turns a typed project timecode back into time in the video", () => {
    const tc = parseTimecodeEntry("10:35:54:04", "23.976");
    expect(tc.ok && msFromProjectTimecode(tc.tc, clock)).toBe(1001);
  });

  it("steps by whole frames", () => {
    expect(frameMs({ frameRate: "25" })).toBe(40);
    expect(frameFloorMs(1039, { frameRate: "25" })).toBe(1000);
    expect(frameFloorMs(1040, { frameRate: "25" })).toBe(1040);
  });

  it("shows elapsed time too", () => {
    expect(elapsedClock(245_000)).toBe("4:05");
    expect(elapsedClock(3_723_000)).toBe("1:02:03");
  });
});
