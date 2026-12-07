/**
 * The stem player under the editor's video: the description voice-over as one
 * full-length track (built when the writer clicks Refresh, then kept), its
 * cue times (for the "duck the original" preview), and waveform data for both
 * the voice-over and the original programme audio. The disk copy is the
 * working copy; each file is also kept (services/kept-files.ts), so a release
 * (which starts on an empty disk) doesn't lose a finished track.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { readPcm16Mono } from "./tts/trim";
import { cacheDir } from "./cache-dir";
import { forgetKept, keep, keepJson, keptJson, restore } from "./kept-files";

export const PEAKS_PER_SECOND = 20;
const DIR = cacheDir("narratecue-stems");

export interface AdTrackInfo {
  built: true;
  builtAt: string;
  durationMs: number;
  /** When each description is heard, in ms. */
  cues: { startMs: number; endMs: number }[];
  peaks: number[];
  peaksPerSecond: number;
  /** The script's audio fingerprint when it was built (a Final download needs it to match). */
  audioKey?: string;
}

const wavPath = (fileId: number) => path.join(DIR, `ad-${fileId}.wav`);
const infoPath = (fileId: number) => path.join(DIR, `ad-${fileId}.json`);
const programPeaksPath = (fileId: number) => path.join(DIR, `program-${fileId}.json`);

/** Loudest sample in each slice, 0–100, so a waveform can be drawn. */
export function peaksOf(samples: Int16Array, sampleRate: number, perSecond = PEAKS_PER_SECOND): number[] {
  const step = Math.max(1, Math.round(sampleRate / perSecond));
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += step) {
    let max = 0;
    const end = Math.min(samples.length, i + step);
    for (let j = i; j < end; j++) { const v = Math.abs(samples[j]); if (v > max) max = v; }
    out.push(Math.round((max / 32768) * 100));
  }
  return out;
}

export async function saveAdTrack(fileId: number, wav: Buffer, cues: AdTrackInfo["cues"], now = new Date(), audioKey?: string): Promise<AdTrackInfo> {
  const { samples, sampleRate } = readPcm16Mono(wav);
  const info: AdTrackInfo = {
    built: true, builtAt: now.toISOString(), durationMs: Math.round((samples.length / sampleRate) * 1000),
    cues, peaks: peaksOf(samples, sampleRate), peaksPerSecond: PEAKS_PER_SECOND, audioKey,
  };
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(wavPath(fileId), wav);
  fs.writeFileSync(infoPath(fileId), JSON.stringify(info));
  try {
    // The record last: a kept record means its track is kept too.
    await keep(fileId, "ad.wav", wavPath(fileId));
    await keepJson(fileId, "ad.json", info, infoPath(fileId));
  } catch (e) {
    // The track works until the next release; it is built again then if needed.
    console.error("[ad-track] could not keep the track:", e instanceof Error ? e.message : e);
  }
  return info;
}

/** The track's record: the disk copy, else the kept one (after a release). */
export async function adTrackInfo(fileId: number): Promise<AdTrackInfo | null> {
  try {
    if (fs.existsSync(wavPath(fileId)) && fs.existsSync(infoPath(fileId))) return JSON.parse(fs.readFileSync(infoPath(fileId), "utf8"));
  } catch { /* unreadable: look in the kept copy */ }
  const kept = await keptJson<AdTrackInfo>(fileId, "ad.json");
  if (!kept) return null;
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(infoPath(fileId), JSON.stringify(kept));
  return kept;
}

/** The track's audio on disk, brought back from the kept copy when needed. */
export async function adTrackFile(fileId: number): Promise<string | null> {
  return (await restore(fileId, "ad.wav", wavPath(fileId))) ? wavPath(fileId) : null;
}

/** Waveform of the programme's own audio, worked out once per video with ffmpeg. */
export async function programPeaks(fileId: number, mediaPath: string): Promise<{ peaks: number[]; peaksPerSecond: number }> {
  const cached = programPeaksPath(fileId);
  if (await restore(fileId, "program-peaks.json", cached)) return JSON.parse(fs.readFileSync(cached, "utf8"));
  const rate = 8000;
  const pcm = await new Promise<Buffer>((resolve, reject) => {
    const p = spawn("ffmpeg", ["-v", "error", "-i", mediaPath, "-vn", "-ac", "1", "-ar", String(rate), "-f", "s16le", "-"]);
    const chunks: Buffer[] = [];
    p.stdout.on("data", (c: Buffer) => chunks.push(c));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`ffmpeg exited with ${code}`))));
  });
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length >> 1);
  const out = { peaks: peaksOf(samples, rate), peaksPerSecond: PEAKS_PER_SECOND };
  fs.mkdirSync(DIR, { recursive: true });
  await keepJson(fileId, "program-peaks.json", out, cached).catch(() => {}); // only saves time
  return out;
}

/** Forget a project's stems, its disk copies and kept copies (when the project is deleted). */
export async function forgetStems(fileId: number): Promise<void> {
  for (const p of [wavPath(fileId), infoPath(fileId), programPeaksPath(fileId)]) fs.rmSync(p, { force: true });
  // The described audio for YouTube and the publish pack hold the programme's sound too.
  for (const dir of ["narratecue-described", "narratecue-pack"]) fs.rmSync(path.join(cacheDir(dir), String(fileId)), { recursive: true, force: true });
  await forgetKept(fileId);
}
