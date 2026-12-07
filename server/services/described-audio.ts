/**
 * Described audio for YouTube and other players that take a second audio
 * track: the programme's own sound with the descriptions mixed in (ducked and
 * mastered by the mix engine, server/services/mix.ts), as long as the video.
 * Built as a background job; the WAV and an MP3 copy are kept on the server's
 * disk as a cache (rebuilt on request), like the stem player's AD track.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { MIX_WEB } from "../config/mix";
import { mixProgramme, type Loudness } from "./mix";
import { storage } from "../storage";
import { getOrCreateScript } from "./script-store";
import { collectVoLines, programEnd, TrackError, type LineHooks } from "./vo-lines";
import { localMediaPath } from "./media-store";
import { mediaStatus } from "@shared/media-retention";
import { audioFingerprint } from "./final-check";
import { cacheDir } from "./cache-dir";
import { keep, keepJson, keptJson, restore } from "./kept-files";

const DIR = cacheDir("narratecue-described");
const dirOf = (fileId: number) => path.join(DIR, String(fileId));
const filePath = (fileId: number, format: "wav" | "mp3") => path.join(dirOf(fileId), `described.${format === "wav" ? "mix.wav" : "mp3"}`);

/**
 * The described audio on disk. The MP3 is kept past a release and brought back
 * when needed; the WAV (about 1 GB for a feature film) isn't kept (owner chose
 * the lean option, Dec 7, 2026): after a release it is made again on request.
 */
export async function describedFile(fileId: number, format: "wav" | "mp3"): Promise<string | null> {
  const p = filePath(fileId, format);
  if (format === "wav") return fs.existsSync(p) ? p : null;
  return (await restore(fileId, "described.mp3", p)) ? p : null;
}
const infoPath = (fileId: number) => path.join(dirOf(fileId), "info.json");

export interface DescribedAudioInfo {
  built: true;
  builtAt: string;
  durationMs: number;
  /** Lines heard in the mix, and lines left out because they have no words. */
  lines: number;
  skipped: number;
  loudness: Loudness;
  /** The script's audio fingerprint when it was made (a Final download needs it to match). */
  audioKey?: string;
}

/** The described audio's record: the disk copy, else the kept one (after a release). */
export async function describedAudioInfo(fileId: number): Promise<DescribedAudioInfo | null> {
  try { return JSON.parse(fs.readFileSync(infoPath(fileId), "utf8")); } catch { /* look in the kept copy */ }
  const kept = await keptJson<DescribedAudioInfo>(fileId, "described.json");
  if (!kept) return null;
  fs.mkdirSync(dirOf(fileId), { recursive: true });
  fs.writeFileSync(infoPath(fileId), JSON.stringify(kept));
  return kept;
}

function toMp3(wav: string, mp3: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = spawn(process.env.FFMPEG_PATH || "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-c:a", "libmp3lame", "-b:a", "320k", mp3]);
    let err = "";
    ff.stderr.on("data", (d) => (err += d));
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`MP3 failed: ${err.slice(-400)}`))));
  });
}

/** Builds the described mix. `onLine` counts the lines voiced, plus one step for the mix itself. */
export async function buildDescribedAudio(fileId: number, userId: number | null, hooks: LineHooks = {}, now = new Date()): Promise<DescribedAudioInfo> {
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  if (!file || rows === null) throw new TrackError("File not found");
  const media = mediaStatus(file).state === "expired" ? null : await localMediaPath(file);
  if (!media) throw new TrackError("The video is no longer stored, so its sound can't be mixed. Upload it again to make described audio.");
  let steps = 1;
  const voiced = await collectVoLines(userId, rows, true, {
    shouldStop: hooks.shouldStop,
    onLine: (done, total) => { steps = total + 1; return hooks.onLine?.(done, steps); },
  });
  const lines = voiced.filter((l) => l.wav);
  if (!lines.length) throw new TrackError("No description line has words yet.");
  const durationMs = programEnd(file, rows);
  const out = dirOf(fileId);
  fs.rmSync(out, { recursive: true, force: true });
  const mix = await mixProgramme({
    programmeAudio: media, lines: lines.map((l) => ({ startMs: l.row.startMs, wav: l.wav! })),
    durationMs, outDir: out, name: "described", settings: MIX_WEB,
  });
  // Keep only what people download; the stems are steps of the mix.
  for (const f of [mix.files.adRaw, mix.files.ad, mix.files.programme]) fs.rmSync(f, { force: true });
  await toMp3(mix.files.mix, path.join(out, "described.mp3"));
  const info: DescribedAudioInfo = {
    built: true, builtAt: now.toISOString(), durationMs, lines: lines.length, skipped: voiced.length - lines.length, loudness: mix.loudness.mix, audioKey: audioFingerprint(rows),
  };
  fs.writeFileSync(infoPath(fileId), JSON.stringify(info));
  try {
    await keep(fileId, "described.mp3", path.join(out, "described.mp3"));
    await keepJson(fileId, "described.json", info, infoPath(fileId)); // last: says the MP3 is kept
  } catch (e) {
    console.error("[described-audio] could not keep the MP3:", e instanceof Error ? e.message : e);
  }
  await hooks.onLine?.(steps, steps);
  return info;
}

/** The download's file name: the video's name, then what it is. */
export function downloadName(file: { originalName?: string | null; filename?: string | null }, what: string, ext: string): string {
  const base = (file.originalName || file.filename || "project").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim() || "project";
  return `${base} - ${what}.${ext}`;
}
