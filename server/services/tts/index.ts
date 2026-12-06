/**
 * Renders one description line to audio and checks it against its gap.
 *
 * - The text is never changed. If the audio overruns the gap:
 *     1. the voice renders it once more, a little faster (at most VOICE.MAX_SPEEDUP);
 *     2. if it still overruns, the audio is time-stretched with the pitch kept
 *        (total speed-up at most VOICE.MAX_TOTAL_SPEEDUP).
 *   If it still overruns, the result says by how much and roughly how many
 *   characters to cut; the writer can ask for a shorter version to approve.
 * - Silence at the start and end of each render is trimmed first
 *   (VOICE.TRIM), so the engine's padding never counts as speech.
 * - Rendered lines are cached on disk by engine + voice + speed + text, so
 *   an unchanged line is never rendered (or, on a paid engine, paid) twice.
 */
import { createHash } from "crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { AD_TIMING } from "@shared/constants";
import { VOICE } from "../../config/voice";
import { KokoroEngine, SilentEngine } from "./engines";
import { stretchWav } from "./stretch";
import { trimSilence } from "./trim";
import type { RenderedAudio, VoiceEngine } from "./types";
import { wavDurationMs } from "./wav";

export type { VoiceEngine, VoiceInfo, RenderedAudio } from "./types";

const engines: Record<string, VoiceEngine> = {};
export function getEngine(id = VOICE.engine): VoiceEngine {
  if (!engines[id]) {
    if (id === "kokoro") engines[id] = new KokoroEngine();
    else if (id === "silent") engines[id] = new SilentEngine();
    else throw new Error(`Unknown voice engine "${id}"`);
  }
  return engines[id];
}

function cacheDir(): string {
  const dir = VOICE.cacheDir || join(tmpdir(), "aiad-tts-cache");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * One render at a time. The live server has one processor and 2 GB; the voice
 * model rendering several lines at once (Auto voicing while someone presses
 * Play) slowed every request past the web server's time limit. A person
 * waiting on Play goes ahead of background work (urgent).
 */
const waiting: Array<{ urgent: boolean; go: () => void }> = [];
let rendering = false;
async function oneAtATime<T>(urgent: boolean, run: () => Promise<T>): Promise<T> {
  if (rendering) {
    await new Promise<void>((go) => {
      const at = urgent ? waiting.findIndex((w) => !w.urgent) : -1;
      if (at >= 0) waiting.splice(at, 0, { urgent, go });
      else waiting.push({ urgent, go });
    });
  }
  rendering = true;
  try {
    return await run();
  } finally {
    const next = waiting.shift();
    if (next) next.go();
    else rendering = false;
  }
}

async function renderCached(engine: VoiceEngine, text: string, voice: string, speed: number, urgent = false): Promise<RenderedAudio & { cached: boolean }> {
  const key = createHash("sha256").update(JSON.stringify([engine.id, voice, speed.toFixed(2), text, VOICE.TRIM])).digest("hex");
  const path = join(cacheDir(), `${key}.wav`);
  if (existsSync(path)) {
    const wav = readFileSync(path);
    return { wav, durationMs: wavDurationMs(wav), cached: true };
  }
  const raw = await oneAtATime(urgent, () => engine.render(text, { voice, speed }));
  const { wav } = trimSilence(raw.wav, VOICE.TRIM);
  writeFileSync(path, wav);
  return { wav, durationMs: wavDurationMs(wav), cached: false };
}

export interface LineAudio extends RenderedAudio {
  engine: string;
  voice: string;
  /** The speed the take was asked to start at (1 = normal). */
  baseSpeed: number;
  speed: number;
  /** Extra time-stretch applied after rendering (1 = none). Total speed-up = speed × stretch. */
  stretch: number;
  /** Time the line may take: gap minus the safety buffer. Null if no gap given. */
  availableMs: number | null;
  fits: boolean;
  overByMs: number;
  /** Rough number of characters to cut if it still overruns (at the app's speaking rate). */
  charsToCut: number;
  cached: boolean;
}

export async function renderLine(
  text: string,
  opts: { gapMs?: number; voice?: string | null; engine?: VoiceEngine; baseSpeed?: number; urgent?: boolean } = {},
): Promise<LineAudio> {
  const engine = opts.engine ?? getEngine();
  const voice = opts.voice && engine.voices().some((v) => v.id === opts.voice) ? opts.voice : engine.defaultVoice;
  const availableMs = opts.gapMs === undefined ? null : Math.max(0, Math.round(opts.gapMs - AD_TIMING.BUFFER_SECONDS * 1000));

  // The writer may ask a take to start slower or faster (a "new take").
  const base = Math.min(VOICE.MAX_SPEEDUP, Math.max(VOICE.MIN_SPEED, Math.round((opts.baseSpeed ?? 1) * 100) / 100));
  let speed = base;
  let out = await renderCached(engine, text, voice, speed, opts.urgent);
  if (availableMs !== null && out.durationMs > availableMs && availableMs > 0 && speed < VOICE.MAX_SPEEDUP) {
    speed = Math.min(VOICE.MAX_SPEEDUP, Math.ceil(((speed * out.durationMs) / availableMs) * 100) / 100);
    out = await renderCached(engine, text, voice, speed, opts.urgent);
  }

  let stretch = 1;
  if (availableMs !== null && out.durationMs > availableMs && availableMs > 0) {
    const wanted = out.durationMs / availableMs;
    stretch = Math.min(wanted, VOICE.MAX_TOTAL_SPEEDUP / speed);
    if (stretch > 1.005) {
      // Round up a hair so rounding never leaves it a millisecond over.
      stretch = Math.ceil(stretch * 1000) / 1000;
      const wav = await stretchWav(out.wav, stretch, VOICE.stretchEngine);
      out = { ...out, wav, durationMs: wavDurationMs(wav) };
    } else {
      stretch = 1;
    }
  }

  const overByMs = availableMs === null ? 0 : Math.max(0, out.durationMs - availableMs);
  return {
    ...out,
    engine: engine.id,
    voice,
    baseSpeed: base,
    speed,
    stretch,
    availableMs,
    fits: overByMs === 0,
    overByMs,
    charsToCut: Math.ceil((overByMs / 1000) * AD_TIMING.CHARS_PER_SECOND),
  };
}
