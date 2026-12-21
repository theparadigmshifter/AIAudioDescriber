import { execFileSync, spawnSync } from "child_process";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { MIX } from "../config/mix";
import { duckFilter, harshEdges, measureLoudness, mixProgramme, verifyMixLength } from "../services/mix";
import { pcm16Wav } from "../services/tts/wav";

const SR = 24_000;
/** `leadMs` silence then `toneMs` of a 300 Hz tone at amplitude `amp`. */
function tone(leadMs: number, toneMs: number, amp = 0.5): Buffer {
  const s = new Float32Array(((leadMs + toneMs) * SR) / 1000);
  for (let i = (leadMs * SR) / 1000; i < s.length; i++) s[i] = amp * Math.sin((2 * Math.PI * 300 * i) / SR);
  return pcm16Wav(s, SR);
}
/** Steady noise programme made by ffmpeg, `channels` channels, `seconds` long. */
function programme(dir: string, channels: number, seconds: number, amplitude = 0.2): string {
  const path = join(dir, `prog-${channels}-${amplitude}.wav`);
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
    `anoisesrc=color=pink:seed=27:amplitude=${amplitude}:duration=${seconds}:sample_rate=48000`, "-ac", String(channels), path]);
  return path;
}
/** RMS level (dB) of `file` between two times. */
function rmsDb(file: string, fromS: number, toS: number): number {
  const log = spawnSync("ffmpeg", ["-hide_banner", "-ss", String(fromS), "-to", String(toS), "-i", file,
    "-af", "astats=measure_overall=RMS_level:measure_perchannel=none", "-f", "null", "-"]).stderr.toString();
  return Number(/RMS level dB: (-?[\d.]+)/.exec(log)?.[1]);
}
function probe(file: string) {
  return execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=sample_rate,channels,bits_per_raw_sample:format=duration",
    "-of", "default=nw=1", file]).toString();
}

test("owner's duck settings reach ffmpeg (−24 dB threshold as a linear level)", () => {
  expect(duckFilter(MIX.duck)).toBe("sidechaincompress=threshold=0.063096:ratio=2.5:attack=33:release=999");
});

test("a clip edge is harsh only when it is loud right at the cut", () => {
  expect(harshEdges(tone(0, 500), -30)).toEqual({ start: true, end: true });
  expect(harshEdges(tone(30, 500, 0.5), -30).start).toBe(false);
});

describe("mixProgramme", () => {
  const dir = mkdtempSync(join(tmpdir(), "mix-"));

  test("stereo: programme ducked under the voice, stems aligned, mix at delivery loudness", async () => {
    const r = await mixProgramme({
      programmeAudio: programme(dir, 2, 8),
      lines: [{ startMs: 3000, wav: tone(30, 2000) }],
      durationMs: 8000,
      outDir: join(dir, "out"),
      name: "t",
    });
    expect(r.stereo).toBe(true);
    for (const f of Object.values(r.files)) {
      const p = probe(f);
      expect(p).toMatch(/sample_rate=48000/);
      expect(p).toMatch(/bits_per_raw_sample=24/);
      expect(p).toMatch(/duration=8\.0/);
    }
    // Ducked during the line, back up well after the 999 ms release.
    const underVoice = rmsDb(r.files.programme, 3.5, 4.5);
    const after = rmsDb(r.files.programme, 7.0, 8.0);
    expect(after - underVoice).toBeGreaterThan(3);
    expect(Math.abs(r.loudness.mix.lufs - MIX.master.lufs)).toBeLessThan(1);
    expect(r.loudness.mix.truePeakDb).toBeLessThanOrEqual(MIX.master.truePeakDb + 0.5);
    expect(r.lines).toEqual([{ startMs: 3000, endMs: 5030, fadeIn: false, fadeOut: true }]);
  }, 60_000);

  test("the final sound survives ducking, resampling and a partial block", async () => {
    const source = join(dir, "end-marker.wav");
    // Silence between tones makes a padded or shifted ending detectable.
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i",
      "sine=frequency=950:sample_rate=44100:duration=4.013", "-af",
      "volume=if(between(t\\,0.4\\,3.9)\\,0\\,1):eval=frame", "-ac", "2", source]);
    const r = await mixProgramme({ programmeAudio: source, durationMs: 4013,
      lines: [{ startMs: 1050, wav: tone(0, 1100) }], outDir: join(dir, "marker") });
    for (const f of Object.values(r.files)) await verifyMixLength(f, 4013);
    for (const f of [r.files.programme, r.files.mix]) {
      expect(rmsDb(f, 0, 0.1)).toBeGreaterThan(-45);
      expect(rmsDb(f, 3.95, 4.013)).toBeGreaterThan(-45);
    }
    await expect(verifyMixLength(r.files.mix, 4014)).rejects.toThrow(/length mismatch/);
  }, 60_000);

  test("gain staging: a quiet programme ducks as deeply as a loud one", async () => {
    const depth = async (amp: number) => {
      const r = await mixProgramme({ programmeAudio: programme(dir, 2, 8, amp), lines: [{ startMs: 3000, wav: tone(30, 2000) }], durationMs: 8000, outDir: join(dir, `amp-${amp}`) });
      return rmsDb(r.files.programme, 7.0, 8.0) - rmsDb(r.files.programme, 3.5, 4.5);
    };
    const loud = await depth(0.2), quiet = await depth(0.01);
    expect(quiet).toBeGreaterThan(3);
    expect(Math.abs(loud - quiet)).toBeLessThan(1.5);
  }, 60_000);

  test("mono programme works (mid/side skipped)", async () => {
    const r = await mixProgramme({ programmeAudio: programme(dir, 1, 4), lines: [{ startMs: 1000, wav: tone(30, 1000) }], durationMs: 4000, outDir: join(dir, "mono") });
    expect(r.stereo).toBe(false);
    expect(probe(r.files.mix)).toMatch(/channels=1/);
  }, 60_000);

  test("more than two channels is refused", async () => {
    await expect(mixProgramme({ programmeAudio: programme(dir, 6, 2), lines: [], durationMs: 2000, outDir: join(dir, "six") }))
      .rejects.toThrow(/6 channels/);
  }, 60_000);

  test("loudness meter reads a known level", async () => {
    const l = await measureLoudness(programme(dir, 2, 4));
    expect(l.lufs).toBeLessThan(-5);
    expect(l.lufs).toBeGreaterThan(-40);
  }, 30_000);
});
