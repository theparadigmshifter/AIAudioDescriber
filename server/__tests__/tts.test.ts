import { mkdtempSync, readdirSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { renderLine, getEngine } from "../services/tts";
import { SilentEngine } from "../services/tts/engines";
import type { RenderOptions, VoiceEngine } from "../services/tts/types";
import { pcm16Wav, wavDurationMs } from "../services/tts/wav";
import { stretchWav } from "../services/tts/stretch";
import { readPcm16Mono, trimSilence } from "../services/tts/trim";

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

test("moderate overrun: voice speed-up, then a pitch-safe stretch makes it fit", async () => {
  const e = new FixedEngine(3400);
  const r = await renderLine("A longer line.", { gapMs: 3000, engine: e }); // 2800 ms available
  expect(e.calls.map((c) => c.speed)).toEqual([1, 1.15]);
  expect(r.stretch).toBeGreaterThan(1);
  expect(r.speed * r.stretch).toBeLessThanOrEqual(1.25 + 0.001);
  expect(r.durationMs).toBeLessThanOrEqual(2800);
  expect(r.fits).toBe(true);
});

test("big overrun: total speed-up capped at 25%, and the cut is reported, text untouched", async () => {
  const e = new FixedEngine(5000);
  const r = await renderLine("A very long line.", { gapMs: 3000, engine: e });
  expect(e.calls.map((c) => c.speed)).toEqual([1, 1.15]);
  expect(r.speed * r.stretch).toBeCloseTo(1.25, 2);
  expect(Math.abs(r.durationMs - 4000)).toBeLessThan(30); // 5 s played 25% faster
  expect(r.fits).toBe(false);
  expect(r.overByMs).toBe(r.durationMs - 2800);
  expect(r.charsToCut).toBe(Math.ceil((r.overByMs / 1000) * 15));
});

test("stretching keeps the pitch: a 440 Hz tone is still 440 Hz", async () => {
  const rate = 24_000;
  const tone = new Float32Array(rate).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / rate));
  const out = await stretchWav(pcm16Wav(tone, rate), 1.2);
  expect(Math.abs(wavDurationMs(out) - 1000 / 1.2)).toBeLessThan(30);
  // Count rising zero crossings in the middle half to measure the pitch.
  const n = (out.length - 44) / 2;
  let crossings = 0;
  for (let i = Math.floor(n / 4) + 1; i < Math.floor((3 * n) / 4); i++) {
    if (out.readInt16LE(44 + (i - 1) * 2) < 0 && out.readInt16LE(44 + i * 2) >= 0) crossings++;
  }
  const hz = crossings / ((n / 2) / rate);
  expect(Math.abs(hz - 440)).toBeLessThan(5);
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

describe("silence trim", () => {
  const SR = 24_000;
  /** `leadMs` of silence, `toneMs` of a 440 Hz tone, `tailMs` of silence. */
  const padded = (leadMs: number, toneMs: number, tailMs: number) => {
    const s = new Float32Array(((leadMs + toneMs + tailMs) * SR) / 1000);
    const a = (leadMs * SR) / 1000, b = a + (toneMs * SR) / 1000;
    for (let i = a; i < b; i++) s[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / SR);
    return pcm16Wav(s, SR);
  };

  test("leading and trailing silence is removed, pads kept", () => {
    const r = trimSilence(padded(300, 1000, 300), { thresholdDb: -50, padInMs: 30, padOutMs: 80 });
    expect(wavDurationMs(r.wav)).toBe(30 + 1000 + 80);
    expect(r.trimmedInMs).toBe(270);
    expect(r.trimmedOutMs).toBe(220);
  });

  test("a pause inside the line is kept", () => {
    const a = readPcm16Mono(padded(0, 500, 400)).samples;
    const b = readPcm16Mono(padded(0, 500, 0)).samples;
    const joined = new Float32Array(a.length + b.length);
    [...a, ...b].forEach((v, i) => (joined[i] = v / 32768));
    const r = trimSilence(pcm16Wav(joined, SR), { thresholdDb: -50, padInMs: 0, padOutMs: 0 });
    expect(wavDurationMs(r.wav)).toBeGreaterThanOrEqual(1399);
  });

  test("audio is copied bit for bit, and all-silent audio is left alone", () => {
    const src = padded(100, 200, 100);
    const r = trimSilence(src, { thresholdDb: -50, padInMs: 0, padOutMs: 0 });
    const kept = readPcm16Mono(r.wav).samples;
    const orig = readPcm16Mono(src).samples;
    const off = (100 * SR) / 1000 + 1; // sin(0) = 0 at the tone's first sample
    expect(Array.from(kept.slice(0, 50))).toEqual(Array.from(orig.slice(off, off + 50)));
    const silent = pcm16Wav(new Float32Array(SR), SR);
    expect(trimSilence(silent, { thresholdDb: -50, padInMs: 0, padOutMs: 0 }).wav).toBe(silent);
  });

  test("engine padding no longer counts against the gap", async () => {
    class PaddedEngine extends FixedEngine {
      async render(_t: string, opts: RenderOptions) {
        this.calls.push(opts);
        return { wav: padded(300, Math.round(1700 / opts.speed), 300), durationMs: 0 };
      }
    }
    const e = new PaddedEngine();
    // 1.7 s of speech + 0.6 s of padding in a 2.1 s gap (1.9 s usable): fits once trimmed.
    const r = await renderLine("He gapes.", { gapMs: 2100, engine: e });
    expect(r).toMatchObject({ fits: true, speed: 1, stretch: 1 });
    expect(r.durationMs).toBe(30 + 1700 + 80);
    expect(e.calls).toHaveLength(1);
  });
});

describe("one render at a time", () => {
  test("renders never overlap, and a Play request goes ahead of waiting background lines", async () => {
    const order: string[] = [];
    let busy = 0;
    let most = 0;
    const slow: VoiceEngine = {
      id: "slow-test", paid: false, defaultVoice: "v",
      voices: () => [{ id: "v", label: "V" }],
      async render(text: string) {
        busy++; most = Math.max(most, busy);
        await new Promise((r) => setTimeout(r, 20));
        order.push(text); busy--;
        return { wav: pcm16Wav(new Float32Array(240), 24000), durationMs: 10 };
      },
    };
    const tag = `${Date.now()}`; // fresh text, so nothing comes from the disk cache
    const bg = [1, 2, 3].map((i) => renderLine(`background ${i} ${tag}`, { engine: slow }));
    await new Promise((r) => setTimeout(r, 5)); // the first background line is rendering
    const play = renderLine(`play ${tag}`, { engine: slow, urgent: true });
    await Promise.all([...bg, play]);
    expect(most).toBe(1);
    expect(order.map((t) => t.split(" ")[0] + (t.startsWith("background") ? t.split(" ")[1] : ""))).toEqual(["background1", "play", "background2", "background3"]);
  });
});
