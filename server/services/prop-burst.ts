import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CUT_SCENE_SCORE } from "./moments";

const run = promisify(execFile);
const empty = Buffer.from("[]\n");

// Keep the nearest previously unseen source frame on each side.
// A shift in the playhead must never turn one repeated timestamp into two votes.
export function selectBurst(samples: number[], index: number, stamps: number[], cuts: boolean[]) {
  if (!Number.isInteger(index) || index <= 0 || index >= samples.length - 1 ||
      stamps.length !== cuts.length || cuts.some(Boolean) ||
      stamps.some((t, i) => !Number.isSafeInteger(t) || (i > 0 && t <= stamps[i - 1]))) return [];
  const center = samples[index];
  const fresh = stamps.map((t, i) => ({ t, i })).filter(({ t }) =>
    Math.abs(t - center) <= 110 && samples[index - 1] < t && t < samples[index + 1] && !samples.includes(t));
  const left = fresh.filter(({ t }) => t < center).slice(-1);
  const right = fresh.filter(({ t }) => t > center).slice(0, 1);
  return left.length && right.length ? [...left, ...right] : [];
}

export async function decodeBurst(media: string, startMs: number, samples: number[], index: number,
    width: number, height: number): Promise<Buffer> {
  if (!Number.isInteger(index) || index <= 0 || index >= samples.length - 1) return empty;
  const offset = samples[index] - startMs;
  // Seek from exactly the same origin as the primary pass, including for
  // variable-rate media. The select filter evaluates scene scores before thinning.
  const { stdout, stderr } = await run(process.env.FFMPEG_PATH || "ffmpeg", [
    "-nostdin", "-hide_banner", "-nostats", "-threads", "2", "-filter_threads", "1",
    "-ss", String(startMs / 1000), "-t", String(Math.min(offset + 111, samples.at(-1)! - startMs) / 1000),
    "-i", media, "-map", "0:v:0", "-frames:v", "33", "-vf",
    `scale=720:540:force_original_aspect_ratio=decrease:force_divisible_by=2,select='gte(scene,0)*between(t,${(offset - 110) / 1000},${(offset + 110) / 1000})',metadata=mode=print:key=lavfi.scene_score,format=rgb24,showinfo`,
    "-fps_mode", "passthrough", "-f", "rawvideo", "pipe:1",
  ], { encoding: "buffer", timeout: 3000, killSignal: "SIGKILL", maxBuffer: 40 * 1024 * 1024 });
  const log = stderr.toString();
  const frames = Array.from(log.matchAll(/pts_time:([\d.e+-]+)[^\n]*\n[^\n]*lavfi\.scene_score=([\d.]+)/g));
  const bytes = width * height * 3;
  if (frames.length > 32 || stdout.length !== frames.length * bytes ||
      !log.includes(` s:${width}x${height} `)) return empty;
  const selected = selectBurst(samples, index,
    frames.map(m => startMs + Math.round(Number(m[1]) * 1000)),
    frames.map(m => Number(m[2]) >= CUT_SCENE_SCORE));
  if (selected.length !== 2) return empty;
  const views = selected.map(({ i }) => stdout.subarray(i * bytes, (i + 1) * bytes));
  if (views[0].equals(views[1])) return empty;
  return Buffer.concat([Buffer.from(JSON.stringify(selected.map(f => f.t)) + "\n"), ...views]);
}
