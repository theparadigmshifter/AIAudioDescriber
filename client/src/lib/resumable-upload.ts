/**
 * Sends a video in pieces (server/routes/resumable-uploads.ts). A piece that
 * fails is sent again after a short wait; while the device is offline it waits
 * for the connection to come back. The upload's number is remembered in this
 * browser, so dropping the same file again (after closing the tab, say)
 * continues where it stopped.
 */
import { t as tx } from "@/i18n";

/** Pause and Resume for one upload. */
export class UploadPauser {
  paused = false;
  private wake: (() => void) | null = null;
  private stopPiece: (() => void) | null = null;
  pause() { this.paused = true; this.stopPiece?.(); }
  resume() { this.paused = false; this.wake?.(); this.wake = null; }
  /** Resolves at once, or when Resume is pressed. */
  wait(): Promise<void> { return this.paused ? new Promise((ok) => { this.wake = ok; }) : Promise.resolve(); }
  onPause(stop: (() => void) | null) { this.stopPiece = stop; }
}

export type UploadNote = "retrying" | "offline" | "resumed" | "finishing" | null;

class UploadError extends Error {}

const keyOf = (f: File) => `nc-upload:${f.name}:${f.size}:${f.lastModified}`;
const remember = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode: no resume after closing */ } },
  drop: (k: string) => { try { localStorage.removeItem(k); } catch { /* nothing kept */ } } };
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const online = () => (navigator.onLine === false ? new Promise<void>((ok) => window.addEventListener("online", () => ok(), { once: true })) : Promise.resolve());

async function json(url: string, init?: RequestInit): Promise<{ status: number; body: any }> {
  const r = await fetch(url, { credentials: "include", ...init });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

/** One piece, with progress; status 0 when the connection failed or Pause stopped it. */
function putPiece(url: string, blob: Blob, onBytes: (n: number) => void, pauser: UploadPauser): Promise<{ status: number; body: any }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => onBytes(e.loaded);
    const done = (status: number) => {
      pauser.onPause(null);
      let body: any = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      resolve({ status, body });
    };
    xhr.onload = () => done(xhr.status);
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => done(0);
    pauser.onPause(() => xhr.abort());
    xhr.send(blob);
  });
}

/** Waits between tries: 1, 2, 4, 8, 15, 30 s, then gives up. */
const WAITS = [1000, 2000, 4000, 8000, 15000, 30000];

export async function uploadResumable(
  file: File,
  extra: { scriptFile?: File; startTimecode?: string; frameRate?: string },
  onProgress: (pct: number, note: UploadNote) => void,
  pauser: UploadPauser,
): Promise<any> {
  const key = keyOf(file);
  let session: { id: string; pieceBytes: number; pieces: number; have: number[]; state: string; result?: { status: number; body: any } } | null = null;

  // A stopped upload of this same file: continue it.
  const known = remember.get(key);
  if (known) {
    const r = await json(`/api/uploads/${encodeURIComponent(known)}`).catch(() => null);
    if (r?.status === 200 && r.body.state === "done") { remember.drop(key); return r.body.result.body; }
    if (r?.status === 200 && (r.body.state === "sending" || r.body.state === "finishing")) session = r.body;
    else remember.drop(key);
  }
  if (!session) {
    const r = await json("/api/uploads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size }) });
    if (r.status !== 201) throw new UploadError(r.body.error || `${tx("Upload failed")} (${r.status})`);
    session = r.body;
    remember.set(key, session!.id);
  }
  const s = session!;
  const size = (n: number) => Math.min(s.pieceBytes, file.size - n * s.pieceBytes);
  let sent = s.have.reduce((sum, n) => sum + size(n), 0);
  const pct = (extra = 0) => Math.min(99, Math.floor(((sent + extra) / file.size) * 100));
  onProgress(pct(), s.have.length ? "resumed" : null);

  if (s.state === "sending") {
    const have = new Set(s.have);
    for (let n = 0; n < s.pieces; n++) {
      if (have.has(n)) continue;
      for (let tries = 0; ; ) {
        await pauser.wait();
        await online();
        const blob = file.slice(n * s.pieceBytes, n * s.pieceBytes + size(n));
        const r = await putPiece(`/api/uploads/${s.id}/pieces/${n}`, blob, (b) => onProgress(pct(b), null), pauser);
        if (r.status === 200) break;
        if (pauser.paused) continue; // stopped by Pause: send this piece again on Resume
        const final = r.status === 400 || r.status === 404 || r.status === 413;
        if (final) { remember.drop(key); throw new UploadError(r.body.error || `${tx("Upload failed")} (${r.status})`); }
        if (r.status === 409) break; // already complete on the server
        if (tries >= WAITS.length) throw new UploadError(tx("The connection keeps dropping. Pick Try again: the upload continues where it stopped."));
        onProgress(pct(), navigator.onLine === false ? "offline" : "retrying");
        await sleep(WAITS[tries++]);
      }
      sent += size(n);
      onProgress(pct(), null);
    }

    const form = new FormData();
    if (extra.scriptFile) form.append("scriptFile", extra.scriptFile);
    if (extra.startTimecode) form.append("startTimecode", extra.startTimecode);
    if (extra.frameRate) form.append("frameRate", extra.frameRate);
    const fin = await json(`/api/uploads/${s.id}/finish`, { method: "POST", body: form });
    if (fin.status !== 202) { if (fin.status === 404) remember.drop(key); throw new UploadError(fin.body.error || `${tx("Upload failed")} (${fin.status})`); }
  }

  // The server joins the pieces and checks the file; this can take a minute for a large one.
  onProgress(99, "finishing");
  for (let misses = 0; ; ) {
    await sleep(1500);
    const r = await json(`/api/uploads/${s.id}`).catch(() => null);
    if (!r) { if (++misses > 40) throw new UploadError(tx("Lost touch with the server. Pick Try again to see if the upload finished.")); continue; }
    if (r.status === 404) { remember.drop(key); throw new UploadError(tx("This upload is no longer on the server. Start it again.")); }
    if (r.body.state === "done") { remember.drop(key); onProgress(100, null); return r.body.result.body; }
    if (r.body.state === "failed") { remember.drop(key); throw new UploadError(r.body.result?.body?.error || tx("Upload failed")); }
  }
}
