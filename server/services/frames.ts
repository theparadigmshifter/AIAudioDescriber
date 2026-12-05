/**
 * Pulls still frames out of a video for the AI to look at.
 *
 * `source` is a local path or a presigned HTTPS link to the private S3 object
 * (see s3.getFileUrl). ffmpeg seeks with range requests, so only the bytes
 * around each moment are downloaded, never the whole file.
 */
import { spawn } from "child_process";
import { planFrames, type PlannedFrame } from "@shared/frames";

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
/** Frames are scaled to this width: enough to read action and faces, cheap to send. */
const FRAME_WIDTH = 512;
/** ffmpeg's scene-change score above which a camera cut is assumed (0–1). */
const CUT_THRESHOLD = 0.3;

function run(args: string[], timeoutMs = 60_000): Promise<{ stdout: Buffer; stderr: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => (err += d.toString()));
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); resolve({ stdout: Buffer.concat(out), stderr: err, code }); });
  });
}

const sec = (ms: number) => (ms / 1000).toFixed(3);

/** Times (ms, absolute) of camera cuts between startMs and endMs. */
export async function detectCuts(source: string, startMs: number, endMs: number): Promise<number[]> {
  if (endMs <= startMs) return [];
  const { stderr } = await run([
    "-hide_banner", "-ss", sec(startMs), "-t", sec(endMs - startMs), "-i", source,
    "-an", "-vf", `select='gt(scene,${CUT_THRESHOLD})',showinfo`, "-f", "null", "-",
  ]);
  return Array.from(stderr.matchAll(/pts_time:([\d.]+)/g)).map((m) => startMs + Math.round(parseFloat(m[1]) * 1000));
}

/** One JPEG frame at `ms`, scaled to FRAME_WIDTH. */
export async function grabFrame(source: string, ms: number): Promise<Buffer> {
  const { stdout, stderr, code } = await run([
    "-hide_banner", "-loglevel", "error", "-ss", sec(ms), "-i", source,
    "-frames:v", "1", "-vf", `scale=${FRAME_WIDTH}:-2`, "-q:v", "4",
    "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1",
  ]);
  if (code !== 0 || stdout.length === 0) {
    // Never pass the (private, presigned) video link on in an error message.
    const reason = stderr.replace(/https?:\/\/\S+/g, "<video link>").replace(/\s+/g, " ").trim().slice(0, 200);
    throw new Error(`Could not read a frame at ${sec(ms)}s: ${reason}`);
  }
  return stdout;
}

export interface GapFrame extends PlannedFrame {
  jpeg: Buffer;
}

/** Plans and grabs the frames for one gap. Logs which moments were used. */
export async function framesForGap(
  source: string,
  gapStartMs: number,
  gapEndMs: number,
  videoEndMs?: number,
): Promise<GapFrame[]> {
  let cutsMs: number[] = [];
  try {
    cutsMs = await detectCuts(source, gapStartMs, gapEndMs);
  } catch (e) {
    console.warn("[frames] Cut detection failed; using evenly spaced frames only.", e);
  }
  const plan = planFrames(gapStartMs, gapEndMs, { videoEndMs, cutsMs });
  const frames: GapFrame[] = [];
  let lastError: unknown = null;
  for (const p of plan) {
    // A moment past the end of the video (common for the last gap, or when the
    // video's length is unknown) has no picture: step back a little, then skip it.
    const tries = [p.ms, p.ms - 500, p.ms - 1500].filter((ms, i) => i === 0 || ms >= Math.max(0, gapStartMs - 2000));
    let jpeg: Buffer | null = null;
    for (const ms of tries) {
      try {
        jpeg = await grabFrame(source, ms);
        break;
      } catch (e) {
        lastError = e;
      }
    }
    if (jpeg) frames.push({ ...p, jpeg });
    else console.warn(`[frames] skipped the ${p.role} frame at ${sec(p.ms)}s (no picture there)`);
  }
  // Only fail when not a single picture could be taken.
  if (frames.length === 0) throw lastError ?? new Error("No frames could be read");
  console.log(`[frames] gap ${sec(gapStartMs)}–${sec(gapEndMs)}s: ${plan.map((p) => `${p.role}@${sec(p.ms)}`).join(", ")}`);
  return frames;
}
