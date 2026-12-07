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
