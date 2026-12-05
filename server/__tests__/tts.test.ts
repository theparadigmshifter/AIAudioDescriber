import { mkdtempSync, readdirSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { renderLine, getEngine } from "../services/tts";
import { SilentEngine } from "../services/tts/engines";
import type { RenderOptions, VoiceEngine } from "../services/tts/types";
import { pcm16Wav, wavDurationMs } from "../services/tts/wav";

beforeEach(() => {
  process.env.TTS_CACHE_DIR = mkdtempSync(join(tmpdir(), "tts-"));
});

/** Speaks at a fixed 2 s at normal speed, counting calls. */
class FixedEngine implements VoiceEngine {
  readonly id = "fixed";
  readonly paid = false;
  readonly defaultVoice = "v1";
  calls: RenderOptions[] = [];
  constructor(private ms = 2000) {}
  voices() { return [{ id: "v1", label: "V1" }, { id: "v2", label: "V2" }]; }
  async render(_text: string, opts: RenderOptions) {
    this.calls.push(opts);
    const durationMs = Math.round(this.ms / opts.speed);
    return { wav: pcm16Wav(new Float32Array(Math.round(durationMs * 24)), 24_000), durationMs };
  }
}

test("WAV length is measured from the file", () => {
  expect(wavDurationMs(pcm16Wav(new Float32Array(24_000), 24_000))).toBe(1000);
});

test("fits: rendered once at normal speed", async () => {
  const e = new FixedEngine(2000);
  const r = await renderLine("She runs.", { gapMs: 3000, engine: e });
  expect(r).toMatchObject({ fits: true, speed: 1, overByMs: 0, availableMs: 2800 });
  expect(e.calls).toHaveLength(1);
});

test("slight overrun: re-rendered once a little faster, and then fits", async () => {
  const e = new FixedEngine(3000);
  const r = await renderLine("A longer line.", { gapMs: 3000, engine: e }); // 2800 ms available
  expect(e.calls.map((c) => c.speed)).toEqual([1, 1.08]);
  expect(r.fits).toBe(true);
});

test("big overrun: speed-up is capped and the cut is reported, text untouched", async () => {
  const e = new FixedEngine(5000);
  const r = await renderLine("A very long line.", { gapMs: 3000, engine: e });
  expect(e.calls.map((c) => c.speed)).toEqual([1, 1.15]);
  expect(r.fits).toBe(false);
  expect(r.overByMs).toBe(Math.round(5000 / 1.15) - 2800);
  expect(r.charsToCut).toBe(Math.ceil((r.overByMs / 1000) * 15));
});

test("an unchanged line is never rendered twice", async () => {
  const e = new FixedEngine(1000);
  await renderLine("Same words.", { gapMs: 3000, engine: e });
  const again = await renderLine("Same words.", { gapMs: 3000, engine: e });
  expect(e.calls).toHaveLength(1);
  expect(again.cached).toBe(true);
  expect(again.durationMs).toBe(1000);
  await renderLine("Same words.", { gapMs: 3000, engine: e, voice: "v2" });
  expect(e.calls).toHaveLength(2);
  expect(readdirSync(process.env.TTS_CACHE_DIR!)).toHaveLength(2);
});

test("an unknown voice falls back to the engine's default", async () => {
  const r = await renderLine("Hi.", { engine: new FixedEngine(), voice: "calm-female" });
  expect(r.voice).toBe("v1");
});

test("silent engine and engine lookup", async () => {
  expect(getEngine("silent")).toBeInstanceOf(SilentEngine);
  expect(getEngine("kokoro").voices().length).toBe(28);
  expect(() => getEngine("nope")).toThrow("Unknown voice engine");
  const r = await renderLine("Fifteen chars!!", { engine: getEngine("silent") });
  expect(r.durationMs).toBe(1000);
});
