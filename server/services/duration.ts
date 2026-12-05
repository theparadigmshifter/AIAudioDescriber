/**
 * Fills in a video's length when it is missing ("Duration: Unknown" in the
 * Library). Measured once with ffprobe from the private, presigned link;
 * only the file's header is read, not the whole video.
 */
import { spawn } from "child_process";
import type { File } from "@shared/schema";
import type { IStorage } from "../storage";
import { getFileUrl } from "./s3";

const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";
const tried = new Set<number>();

export function probeDurationSec(source: string, timeoutMs = 30_000): Promise<number | null> {
  return new Promise((resolve) => {
    const p = spawn(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source], { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stdout.on("data", (d) => (out += d.toString()));
    p.on("error", () => { clearTimeout(timer); resolve(null); });
    p.on("close", () => {
      clearTimeout(timer);
      const sec = parseFloat(out.trim());
      resolve(Number.isFinite(sec) && sec > 0 ? sec : null);
    });
  });
}

const hasDuration = (f: File) => typeof (f.metadata as { duration?: unknown } | null)?.duration === "number";

/** Measures, in the background and one at a time, the files that have no length yet. Tries each file once per server run. */
export function fillMissingDurations(storage: IStorage, files: File[], resolve: (key: string) => Promise<string> = getFileUrl): void {
  const todo = files.filter((f) => !hasDuration(f) && f.s3Key && !tried.has(f.id));
  if (!todo.length) return;
  todo.forEach((f) => tried.add(f.id));
  (async () => {
    for (const f of todo) {
      try {
        const sec = await probeDurationSec(await resolve(f.s3Key!));
        if (sec === null) continue;
        const fresh = await storage.getFile(f.id);
        if (!fresh || hasDuration(fresh)) continue;
        await storage.updateFile(f.id, { metadata: { ...((fresh.metadata as object) ?? {}), duration: Math.round(sec * 1000) / 1000 } });
        console.log(`[duration] project ${f.id}: ${sec.toFixed(2)} s`);
      } catch (e) {
        console.warn(`[duration] project ${f.id}: could not measure`, e instanceof Error ? e.message : e);
      }
    }
  })();
}
