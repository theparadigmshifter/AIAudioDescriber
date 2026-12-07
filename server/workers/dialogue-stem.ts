/**
 * Dialogue stem worker: its own process, so the split never slows or crashes
 * the app (the app lowers this process's priority; one model thread, small
 * memory). Started by server/services/dialogue-stem.ts.
 *
 *   node dist/workers/dialogue-stem.js <media> <dialogue.m4a> <me.m4a> <model.onnx>
 *
 * Prints one line per model run: {"done": n}. Exits 0 when both files are written.
 * With DIALOGUE_MAX_MB set (the image's build check), exits 3 when the
 * process's peak memory went over that many MB.
 */
import fs from "fs";
import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import { StemSplitter, STEM_RATE, PIECE } from "../services/dialogue-stem/splitter";

const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";

function encoder(out: string): ChildProcessWithoutNullStreams {
  return spawn(ffmpeg, ["-v", "error", "-f", "f32le", "-ar", String(STEM_RATE), "-ac", "2", "-i", "-",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-y", out]);
}

function write(p: ChildProcessWithoutNullStreams, data: Float32Array): Promise<void> {
  const ok = p.stdin.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  return ok ? Promise.resolve() : new Promise((r) => p.stdin.once("drain", () => r()));
}

function finished(p: ChildProcessWithoutNullStreams, what: string): Promise<void> {
  let err = "";
  p.stderr.on("data", (d) => { if (err.length < 2000) err += d; });
  return new Promise((resolve, reject) => {
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${what} failed (${code}): ${err.trim().slice(0, 300)}`))));
  });
}

async function main() {
  const [media, dialogueOut, restOut, modelPath] = process.argv.slice(2);
  if (!media || !dialogueOut || !restOut || !modelPath) throw new Error("usage: <media> <dialogue.m4a> <me.m4a> <model.onnx>");
  const ort = await import("onnxruntime-node");
  // No graph optimization: optimizing this model at load takes about 4.6 GB
  // (more than the live server has); without it, about 1.4 GB at peak and
  // about 2x real time, same results (measured Dec 7, 2026). One thread, no memory pools.
  const session = await ort.InferenceSession.create(modelPath, {
    graphOptimizationLevel: "disabled", intraOpNumThreads: 1, interOpNumThreads: 1,
    enableCpuMemArena: false, enableMemPattern: false,
  });

  const dec = spawn(ffmpeg, ["-v", "error", "-i", media, "-vn", "-ac", "2", "-ar", String(STEM_RATE), "-f", "f32le", "-"]);
  const encD = encoder(dialogueOut), encR = encoder(restOut);
  const done = [finished(dec, "Reading the sound"), finished(encD, "Writing the dialogue"), finished(encR, "Writing the music and effects")];
  done.forEach((p) => p.catch(() => {}));

  const splitter = new StemSplitter(
    async (planar) => {
      const out = await session.run({ mix: new ort.Tensor("float32", planar, [1, 2, PIECE]) });
      return out.stems.data as Float32Array;
    },
    async (d, r) => {
      await Promise.all([write(encD, d), write(encR, r)]);
      process.stdout.write(`${JSON.stringify({ done: splitter.pieces })}\n`);
    },
  );

  let left: Buffer = Buffer.alloc(0);
  for await (const chunk of dec.stdout as AsyncIterable<Buffer>) {
    const buf = left.length ? Buffer.concat([left, chunk]) : chunk;
    const whole = buf.length - (buf.length % 8); // 2 channels x 4 bytes
    if (whole) {
      const copy = new Float32Array(whole / 4);
      Buffer.from(copy.buffer).set(buf.subarray(0, whole));
      await splitter.push(copy);
    }
    left = buf.subarray(whole);
  }
  await done[0];
  await splitter.end();
  encD.stdin.end();
  encR.stdin.end();
  await Promise.all(done);
  const max = Number(process.env.DIALOGUE_MAX_MB);
  if (max > 0) {
    const peak = peakMB();
    process.stderr.write(`peak memory ${peak} MB (limit ${max})\n`);
    if (peak > max) process.exit(3);
  }
}

/** The process's peak memory in MB (Linux), or 0 when it can't be read. */
function peakMB(): number {
  try {
    const kb = /VmHWM:\s+(\d+)/.exec(fs.readFileSync("/proc/self/status", "utf8"))?.[1];
    return kb ? Math.round(Number(kb) / 1024) : 0;
  } catch { return 0; }
}

main().then(
  () => process.exit(0),
  (e) => { process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`); process.exit(1); },
);
