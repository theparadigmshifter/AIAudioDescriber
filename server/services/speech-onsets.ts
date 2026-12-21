/**
 * Where speech starts in a video's sound, in ms: the evidence the caption
 * drift check (shared/drift.ts) compares caption starts against.
 *
 * First choice: Silero VAD, a small free speech detector (MIT, 2 MB model in
 * server/assets/models) that listens for voices and ignores most music and
 * effects. About 100x faster than real time on the server's processor.
 * If it can't run, ffmpeg's silence finder (speech band only) is the fallback.
 * Only the first LISTEN_MS of the video is read: enough to see drift, quick
 * enough to run during an import.
 * When the project has a dialogue stem (Split dialogue), it is used instead of the
 * programme's sound (script-import.ts): music and effects no longer hide speech.
 */
import path from "path";
import fs from "fs";
import { spawn } from "child_process";

/** How much of the video is listened to (30 minutes). */
export const LISTEN_MS = 30 * 60_000;
const SR = 16_000;
const WINDOW = 512; // 32 ms at 16 kHz
const CONTEXT = 64;
/** Speech starts above this score, and ends after QUIET_MS below QUIET_SCORE. */
const ON_SCORE = 0.5;
const QUIET_SCORE = 0.35;
const QUIET_MS = 250;

export interface SpeechOnsets {
  onsets: number[];
  source: "speech-detector" | "silence-finder";
}

const modelPath = () => process.env.VAD_MODEL_PATH || path.join(process.cwd(), "server", "assets", "models", "silero_vad.onnx");

/** Turns per-window speech scores into the times speech starts. */
export function onsetsFromScores(scores: number[], windowMs = (WINDOW * 1000) / SR): number[] {
  return speechRanges(scores, windowMs).map(r => r.startMs);
}

/** Keep the last voiced frame and bridge brief pauses within a phrase. */
export function speechRanges(scores: number[], windowMs = WINDOW * 1000 / SR) {
  const ranges: { startMs: number; endMs: number }[] = [];
  let speaking = false;
  let quietMs = 0;
  scores.forEach((p, k) => {
    if (!speaking) {
      if (p > ON_SCORE) { speaking = true; quietMs = 0; ranges.push({ startMs: Math.round(k * windowMs), endMs: Math.round((k + 1) * windowMs) }); }
      return;
    }
    if (p < QUIET_SCORE) {
      quietMs += windowMs;
      if (quietMs >= QUIET_MS) speaking = false;
    } else {
      ranges[ranges.length - 1].endMs = Math.round((k + 1) * windowMs);
      quietMs = 0;
    }
  });
  return ranges;
}

/** 16 kHz mono 16-bit sound from the start of a media file, streamed to onChunk. */
function decode(mediaPath: string, onChunk: (b: Buffer) => void, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const p = spawn(process.env.FFMPEG_PATH || "ffmpeg", [
      "-v", "error", "-t", String(LISTEN_MS / 1000), "-i", mediaPath, "-vn", "-ac", "1", "-ar", String(SR), "-f", "s16le", "-",
    ]);
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stdout.on("data", onChunk);
    p.stderr.on("data", () => {});
    p.on("error", () => { clearTimeout(timer); resolve(false); });
    p.on("close", (code) => { clearTimeout(timer); resolve(code === 0); });
  });
}

async function withSpeechDetector(mediaPath: string, timeoutMs: number): Promise<number[] | null> {
  if (!fs.existsSync(modelPath())) return null;
  const chunks: Buffer[] = [];
  const ok = await decode(mediaPath, (b) => chunks.push(b), timeoutMs);
  if (!ok && !chunks.length) return null;
  const scores = await speechScores(chunks);
  return scores && onsetsFromScores(scores);
}

/** Same Silero model and stateful windows for a short local cue inspection. */
export async function speechScores(chunks: Buffer[]): Promise<number[] | null> {
  if (!fs.existsSync(modelPath())) return null;
  let ort: typeof import("onnxruntime-node");
  try {
    ort = await import("onnxruntime-node");
  } catch {
    return null;
  }
  const session = await ort.InferenceSession.create(modelPath(), { intraOpNumThreads: 1 });
  try {
    const sr = new ort.Tensor("int64", BigInt64Array.from([BigInt(SR)]), []);
    let state = new ort.Tensor("float32", new Float32Array(2 * 128), [2, 1, 128]);
    const input = new Float32Array(CONTEXT + WINDOW);
    const scores: number[] = [];
    // Windows are scored one after another (each needs the state the last one left).
    let pending: Buffer = Buffer.alloc(0);
    for (const c of chunks) {
      pending = pending.length ? Buffer.concat([pending, c]) : c;
      let at = 0;
      while (pending.length - at >= WINDOW * 2) {
        input.copyWithin(0, WINDOW); // keep the last CONTEXT samples
        for (let i = 0; i < WINDOW; i++) input[CONTEXT + i] = pending.readInt16LE(at + i * 2) / 32768;
        at += WINDOW * 2;
        const out = await session.run({ input: new ort.Tensor("float32", input.slice(), [1, CONTEXT + WINDOW]), state, sr });
        scores.push((out.output.data as Float32Array)[0]);
        state = out.stateN as typeof state;
      }
      pending = pending.subarray(at);
    }
    return scores;
  } finally {
    await session.release();
  }
}

/** ffmpeg's silence finder on the speech band: where sound rises out of quiet. */
function withSilenceFinder(mediaPath: string, timeoutMs: number): Promise<number[] | null> {
  return new Promise((resolve) => {
    const p = spawn(process.env.FFMPEG_PATH || "ffmpeg", [
      "-v", "info", "-t", String(LISTEN_MS / 1000), "-i", mediaPath, "-vn",
      "-af", "highpass=f=200,lowpass=f=3500,silencedetect=n=-32dB:d=0.25", "-f", "null", "-",
    ]);
    let err = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stderr.on("data", (d) => (err += d));
    p.on("error", () => { clearTimeout(timer); resolve(null); });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) return resolve(null);
      resolve(Array.from(err.matchAll(/silence_end: ([\d.]+)/g)).map((m) => Math.round(Number(m[1]) * 1000)));
    });
  });
}

/** Speech starts in the first LISTEN_MS of a media file; null when the sound can't be read. */
export async function findSpeechOnsets(mediaPath: string, timeoutMs = 120_000): Promise<SpeechOnsets | null> {
  try {
    const heard = await withSpeechDetector(mediaPath, timeoutMs);
    if (heard) return { onsets: heard, source: "speech-detector" };
  } catch (e) {
    console.warn("[drift] speech detector failed, using the silence finder:", (e as Error).message);
  }
  const quiet = await withSilenceFinder(mediaPath, timeoutMs);
  return quiet ? { onsets: quiet, source: "silence-finder" } : null;
}
