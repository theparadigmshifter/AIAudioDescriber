/**
 * Time-stretch a rendered line without changing its pitch, using ffmpeg.
 *
 * - "atempo": built into every ffmpeg; clean on speech for small changes.
 * - "rubberband": higher-end library, only if ffmpeg was built with it.
 *   Kept as an option to compare by ear (VOICE_STRETCH_ENGINE=rubberband).
 *
 * The audio is sent through ffmpeg as raw 16-bit mono samples and wrapped
 * back into a WAV here, so the length in the header is always exact.
 */
import { spawn } from "child_process";
import { wavDurationMs } from "./wav";

export type StretchEngine = "atempo" | "rubberband";

function filterFor(engine: StretchEngine, factor: number): string {
  const f = factor.toFixed(4);
  return engine === "rubberband" ? `rubberband=tempo=${f}:pitch=1:pitchq=quality` : `atempo=${f}`;
}

/** Speed `wav` up by `factor` (1.1 = 10% faster, same pitch). Returns a new WAV. */
export function stretchWav(wav: Buffer, factor: number, engine: StretchEngine = "atempo"): Promise<Buffer> {
  if (!(factor >= 0.5 && factor <= 2)) return Promise.reject(new Error(`Stretch factor ${factor} is outside 0.5–2`));
  const sampleRate = wav.readUInt32LE(24);
  const pcm = wav.subarray(44);
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-hide_banner", "-loglevel", "error",
      "-f", "s16le", "-ar", String(sampleRate), "-ac", "1", "-i", "pipe:0",
      "-filter:a", filterFor(engine, factor),
      "-f", "s16le", "-ar", String(sampleRate), "-ac", "1", "pipe:1",
    ]);
    const out: Buffer[] = [];
    let err = "";
    ff.stdout.on("data", (d: Buffer) => out.push(d));
    ff.stderr.on("data", (d: Buffer) => (err += d.toString()));
    ff.on("error", reject);
    ff.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg stretch failed: ${err.trim() || `exit ${code}`}`));
      const data = Buffer.concat(out);
      const header = Buffer.from(wav.subarray(0, 44));
      header.writeUInt32LE(36 + data.length, 4);
      header.writeUInt32LE(data.length, 40);
      resolve(Buffer.concat([header, data]));
    });
    ff.stdin.on("error", () => {}); // ffmpeg may close early on error; reported above
    ff.stdin.end(pcm);
  });
}

export { wavDurationMs };
