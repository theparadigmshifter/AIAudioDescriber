import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { buildScc, dropFrameTimecode, encodeRow, parity, pac, msToFrame } from "../scc";

describe("SCC broadcast captions", () => {
  it("sets odd parity", () => {
    expect(parity(0x14)).toBe(0x94);
    expect(parity(0x20)).toBe(0x20);
    expect(parity(0x2e)).toBe(0xae);
  });

  it("counts 29.97 drop-frame timecode", () => {
    expect(dropFrameTimecode(0)).toBe("00:00:00;00");
    expect(dropFrameTimecode(1799)).toBe("00:00:59;29");
    expect(dropFrameTimecode(1800)).toBe("00:01:00;02");
    expect(dropFrameTimecode(17982)).toBe("00:10:00;00");
    expect(dropFrameTimecode(107892)).toBe("01:00:00;00");
  });

  it("encodes Spanish letters: basic, special and extended with a fallback", () => {
    expect(encodeRow("ñá").words).toEqual(["fe2a"]);
    expect(encodeRow("¿").words).toEqual(["91b3", "91b3"]);
    // ¡ = fallback "!" then the extended pair, sent twice
    expect(encodeRow("¡").words).toEqual(["a180", "92a7", "92a7"]);
    expect(encodeRow("ñ", 2).words).toEqual(["fe80"]);
    expect(encodeRow("¿", 2).words).toEqual(["19b3", "19b3"]);
  });

  it("reports what SCC can't show instead of changing it quietly", () => {
    const r = encodeRow("“Hi” 😀");
    expect(r.changed).toEqual(["“ → \"", "” → \""]);
    expect(r.dropped).toEqual(["😀"]);
  });

  it("places rows with a preamble and a tab offset", () => {
    expect(pac(15, 0)).toEqual(["9470", "9470"]);
    expect(pac(14, 10)).toEqual(["9454", "9454", "97a2", "97a2"]);
  });

  it("shows each caption on its start frame and clears it on its end frame", () => {
    const { content, report } = buildScc([{ startMs: 1000, endMs: 3000, lines: ["Hello there."] }]);
    const [load, clear] = content.split("\n").filter((l) => /^\d/.test(l));
    const [tc, data] = load.split("\t");
    const words = data.split(" ");
    const loadFrame = Number(tc.slice(-2)); // within the first second
    expect(tc.startsWith("00:00:00;")).toBe(true);
    expect(loadFrame + words.indexOf("942f")).toBe(msToFrame(1000));
    expect(clear).toBe(`${dropFrameTimecode(msToFrame(3000))}\t942c 942c`);
    expect(report.ready).toBe(true);
  });

  it("flags a caption that can't load in time, and rows that are too wide", () => {
    const { report } = buildScc([
      { startMs: 1000, endMs: 1100, lines: ["One line of text that fills it."] },
      { startMs: 1150, endMs: 3000, lines: ["Another line of text right after", "x".repeat(33)] },
    ]);
    expect(report.issues.map((i) => i.rule).sort()).toEqual(["starts-late", "too-wide"]);
    expect(report.ready).toBe(false);
  });

  const hasFfmpeg = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();
  (hasFfmpeg ? it : it.skip)("decodes back to the same words with ffmpeg", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scc-"));
    const { content } = buildScc([
      { startMs: 1000, endMs: 3000, lines: ["A door opens."] },
      { startMs: 4000, endMs: 6000, lines: ["¿Dónde está Ángel?", "¡Ñandú, mamá!"] },
    ]);
    fs.writeFileSync(path.join(dir, "a.scc"), content);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(dir, "a.scc"), path.join(dir, "a.srt")]);
    const srt = fs.readFileSync(path.join(dir, "a.srt"), "utf8");
    expect(srt).toContain("A door opens.");
    expect(srt).toContain("¿Dónde está Ángel?");
    expect(srt).toContain("¡Ñandú, mamá!");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("SCC import", () => {
  // Imports at the bottom so the export tests above stay untouched.
  const { readScc, sccFrame, sccToTimedText, isScc } = require("../scc");
  const { parseTimedScript } = require("../script-import");
  const { classify } = require("../ingest");

  it("reads drop-frame and non-drop timecodes", () => {
    expect(sccFrame("00:00:01:00")).toBe(30);
    expect(sccFrame("00:01:00;02")).toBe(1800);
    expect(sccFrame("00:10:00;00")).toBe(17982);
    expect(sccFrame("nope")).toBeNull();
  });

  it("round-trips our own export, accents and timing included", () => {
    const subs = [
      { startMs: 1000, endMs: 3000, lines: ["Hello there."] },
      { startMs: 4000, endMs: 6500, lines: ["¿Qué? ¡Sí!", "Ñandú Á É"] },
    ];
    const { content } = buildScc(subs);
    expect(isScc(content)).toBe(true);
    const { channels } = readScc(content);
    const cues = channels[1];
    expect(cues).toHaveLength(2);
    expect(cues[0].rows).toEqual(["Hello there."]);
    expect(cues[1].rows).toEqual(["¿Qué? ¡Sí!", "Ñandú Á É"]);
    // Pop-on cues show at end-of-caption, a few frames after loading starts: within a second.
    expect(Math.abs(cues[1].startFrame - msToFrame(4000))).toBeLessThanOrEqual(30);
    const script = parseTimedScript(content);
    expect(script.map((c: any) => c.text)).toEqual(["Hello there.", "¿Qué? ¡Sí! Ñandú Á É"]);
  });

  it("places non-drop captions on a film-speed clip without the 0.24 s wobble (scc-ndf, Dec 8)", () => {
    const { placeCues, parseTimedScript } = require("../script-import");
    const { frameRateInfo } = require("../timecode");
    const ctl = (b: number) => { const w = parity(0x14).toString(16) + parity(b).toString(16).padStart(2, "0"); return `${w} ${w}`; };
    const row = (t: string) => encodeRow(t).words.join(" ");
    // Roll-up, non-drop (":"). The text arrives about 4 frames after 01:00:10:25, at frame 29 of that second:
    // counted at 24 a second that showed 0.2 s late on a 23.976 clip.
    const content = [
      "Scenario_V1.0", "",
      `01:00:10:25\t${ctl(0x25)} ${pac(15, 0).join(" ")} ${row("Late frame")}`, "",
      `01:00:14:00\t${ctl(0x2c)}`, "",
    ].join("\n");
    const cues = parseTimedScript(content);
    expect(cues).toHaveLength(1);
    for (const id of ["23.976", "29.97"]) {
      const rate = frameRateInfo(id);
      const startMs = require("../script-import").timecodeToMs({ h: 1, m: 0, s: 0, f: 0, ms: false, dropFrame: false }, rate);
      const [line] = placeCues(cues, rate, startMs);
      // 10 s + 25 frames at 29.97, plus the few frames roll-up text takes to arrive (under 0.2 s).
      const expected = ((10 * 30 + 25) * 1001) / 30;
      expect(line.startMs - expected).toBeGreaterThanOrEqual(0);
      expect(line.startMs - expected).toBeLessThan(200);
    }
  });

  it("falls back to channel 2 when channel 1 is empty", () => {
    const { content } = buildScc([{ startMs: 1000, endMs: 2000, lines: ["Second channel."] }], { channel: 2 });
    const out = sccToTimedText(content);
    expect(out.channel).toBe(2);
    expect(out.cues).toBe(1);
    expect(out.text).toContain("Second channel.");
  });

  it("reads roll-up captions line by line", () => {
    const ctl = (b: number) => { const w = parity(0x14).toString(16) + parity(b).toString(16).padStart(2, "0"); return `${w} ${w}`; };
    const row = (t: string) => encodeRow(t).words.join(" ");
    const content = [
      "Scenario_V1.0", "",
      `00:00:01:00\t${ctl(0x25)} ${pac(15, 0).join(" ")} ${row("First line")}`, "",
      `00:00:03:00\t${ctl(0x2d)} ${pac(15, 0).join(" ")} ${row("Second line")}`, "",
      `00:00:05:00\t${ctl(0x2c)}`, "",
    ].join("\n");
    const cues = readScc(content).channels[1];
    expect(cues.map((c: any) => c.rows.join(" "))).toEqual(["First line", "Second line"]);
    // Roll-up text shows as its characters arrive, a few frames after the timecode.
    expect(cues[0].startFrame - 30).toBeGreaterThanOrEqual(0);
    expect(cues[0].startFrame - 30).toBeLessThan(10);
  });

  it("classifies a dropped .scc file as captions", () => {
    const { content } = buildScc([{ startMs: 1000, endMs: 3000, lines: ["Hi."] }]);
    const c = classify({ name: "show.scc", head: content });
    expect(c.role).toBe("captions");
    expect(c.why).toBe("scc");
  });
});
