/**
 * Dialogue stem (roadmap item, owner's Go now, Dec 7, 2026): a project's sound
 * split into dialogue and music-and-effects (M&E), for music-heavy films.
 * Owner's choice: a "Split dialogue" button per project, run in the background
 * on the current server at low priority, no extra cost. About 2x the film's
 * length (a 5-minute clip about 10 minutes; a 90-minute film about 3 hours).
 *
 * The split runs in its own process (server/workers/dialogue-stem.ts) at the
 * lowest priority, so the app stays quick; only one split runs at a time
 * (JobHandler.background). The two files are kept in the private bucket
 * (kept-files: uploads/derived/<project>/), like the AD track.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { storage } from "../storage";
import { cacheDir } from "./cache-dir";
import { localMediaPath } from "./media-store";
import { probeDurationSec } from "./duration";
import { keep, keepJson, keptJson, restore, forgetKept } from "./kept-files";
import { piecesFor, STEM_RATE } from "./dialogue-stem/splitter";

export const STEM_MODEL_FILE = "htdemucs_fp16weights.onnx";
export const stemModelPath = () => process.env.DIALOGUE_MODEL_PATH || path.join(process.cwd(), "server", "assets", "models", STEM_MODEL_FILE);

export interface StemsInfo {
  builtAt: string;
  durationMs: number;
  /** How long the split took, in ms. */
  tookMs: number;
  engine: "htdemucs";
}

export type StemPart = "dialogue" | "me";
const KEPT = { dialogue: "dialogue.m4a", me: "me.m4a" } as const;
const DIR = () => cacheDir("narratecue-dialogue");
const workPath = (fileId: number, part: StemPart) => path.join(DIR(), String(fileId), KEPT[part]);

/**
 * Memory settings for the split's process: give freed memory back to the
 * system between pieces. Without them the process grew to about 1.7 GB on a
 * 2-minute clip; with them about 1.0 GB (measured Dec 7, 2026). The live
 * server has 2 GB, shared with the app.
 */
export const STEM_MALLOC_ENV = { MALLOC_ARENA_MAX: "1", MALLOC_TRIM_THRESHOLD_: "131072", MALLOC_MMAP_THRESHOLD_: "131072" };

/** A failure the person can act on (shown as is). */
export class StemError extends Error {}

/** How the worker is started: the built file in production, TypeScript through tsx otherwise. */
function workerCommand(): { cmd: string; args: string[] } {
  const built = path.join(path.dirname(process.argv[1] ?? ""), "workers", "dialogue-stem.js");
  if (fs.existsSync(built)) return { cmd: process.execPath, args: [built] };
  return { cmd: process.execPath, args: ["--import", "tsx", path.join(process.cwd(), "server", "workers", "dialogue-stem.ts")] };
}

export interface SplitOptions {
  onProgress?: (done: number, total: number) => Promise<void> | void;
  shouldStop?: () => boolean;
}

/** Runs the worker. Resolves true when both files were written, false when stopped. */
export function runWorker(media: string, dialogueOut: string, meOut: string, opts: SplitOptions & { total: number }): Promise<boolean> {
  const { cmd, args } = workerCommand();
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, [...args, media, dialogueOut, meOut, stemModelPath()], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...STEM_MALLOC_ENV } });
    // Lowest priority: the app's requests and other jobs come first.
    try { if (p.pid) os.setPriority(p.pid, 19); } catch { /* not allowed here: still runs */ }
    let err = "", line = "", stopped = false;
    const watch = setInterval(() => {
      if (opts.shouldStop?.() && !stopped) { stopped = true; p.kill("SIGKILL"); }
    }, 1000);
    p.stdout.on("data", (d: Buffer) => {
      line += d.toString();
      const lines = line.split("\n");
      line = lines.pop() ?? "";
      for (const l of lines) {
        try {
          const { done } = JSON.parse(l) as { done: number };
          Promise.resolve(opts.onProgress?.(Math.min(done, opts.total), opts.total)).catch(() => {});
        } catch { /* not a progress line */ }
      }
    });
    p.stderr.on("data", (d) => { if (err.length < 4000) err += d; });
    p.on("error", (e) => { clearInterval(watch); reject(e); });
    p.on("close", (code, signal) => {
      clearInterval(watch);
      if (stopped) return resolve(false);
      if (code === 0) return resolve(true);
      console.error(`[dialogue] the split failed (code ${code}, signal ${signal}):`, err.trim().slice(0, 1000));
      // Killed without being asked to stop: the server ran out of memory.
      if (signal === "SIGKILL") return reject(new StemError("The server ran out of memory for the dialogue split. Try again later, when it is less busy."));
      reject(new StemError("The dialogue split failed. Try again; if it fails again, the video's sound may not be readable."));
    });
  });
}

/** Splits a project's sound and keeps both files. Null when stopped. */
export async function splitDialogue(fileId: number, opts: SplitOptions = {}): Promise<StemsInfo | null> {
  if (!fs.existsSync(stemModelPath())) throw new StemError("The dialogue splitter isn't installed on this server yet.");
  const file = await storage.getFile(fileId);
  const media = file ? await localMediaPath(file) : null;
  if (!media) throw new StemError("The video is no longer stored");
  const seconds = await probeDurationSec(media);
  if (!seconds) throw new StemError("The video's length can't be read, so its sound can't be split.");
  const total = piecesFor(Math.ceil(seconds * STEM_RATE));
  await opts.onProgress?.(0, total);

  const dir = path.join(DIR(), String(fileId));
  fs.mkdirSync(dir, { recursive: true });
  const tmp = { dialogue: path.join(dir, "dialogue.part.m4a"), me: path.join(dir, "me.part.m4a") };
  const started = Date.now();
  try {
    const ok = await runWorker(media, tmp.dialogue, tmp.me, { ...opts, total });
    if (!ok) return null;
    for (const part of ["dialogue", "me"] as const) fs.renameSync(tmp[part], workPath(fileId, part));
  } finally {
    for (const p of Object.values(tmp)) fs.rmSync(p, { force: true });
  }
  await keep(fileId, KEPT.dialogue, workPath(fileId, "dialogue"));
  await keep(fileId, KEPT.me, workPath(fileId, "me"));
  const info: StemsInfo = { builtAt: new Date().toISOString(), durationMs: Math.round(seconds * 1000), tookMs: Date.now() - started, engine: "htdemucs" };
  // Written last: it says both files are complete.
  await keepJson(fileId, "stems.json", info, path.join(dir, "stems.json"));
  return info;
}

/** What was made, or null before the first split. */
export function stemsInfo(fileId: number): Promise<StemsInfo | null> {
  return keptJson<StemsInfo>(fileId, "stems.json");
}

/** The working copy of one part, brought back from the bucket if needed. Null when not made. */
export async function stemFile(fileId: number, part: StemPart): Promise<string | null> {
  if (!(await stemsInfo(fileId))) return null;
  const p = workPath(fileId, part);
  return (await restore(fileId, KEPT[part], p)) ? p : null;
}

/** Forgets a project's split (both files and the record). */
export async function forgetStems(fileId: number): Promise<void> {
  await forgetKept(fileId, ["dialogue.m4a", "me.m4a", "stems.json"]);
  fs.rmSync(path.join(DIR(), String(fileId)), { recursive: true, force: true });
}
