import os from "os";
import path from "path";

/**
 * A folder on the server's disk for files made from a project (stems,
 * described audio, publish pack). Each test worker gets its own, so test
 * files running side by side never share a project's folder.
 */
export function cacheDir(name: string): string {
  const worker = process.env.JEST_WORKER_ID;
  return path.join(os.tmpdir(), worker ? `${name}-w${worker}` : name);
}
