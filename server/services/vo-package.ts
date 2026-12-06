/**
 * "Voice-over for mixing": the description voice-over as files an editor can
 * mix by hand (Premiere, Pro Tools, Audition…). Built on request; nothing is stored.
 *
 *   <name>_AD_full-track.wav one track as long as the program: every line already
 *                           placed at its time. Drop it at the video's first frame and mix.
 *   lines/NNN_<start>.wav   each line on its own, named by its start time
 *   cue-sheet.csv           line, start, end, length, fits, status, take, voice, text
 *   README.txt              how to use it, and which lines need attention
 *
 * Which audio each line uses: the locked take; otherwise the newest take of the
 * words as written now; otherwise (if asked) the line is voiced for this download.
 * Times are milliseconds from the start of the program.
 */
import type { File, ScriptSegment } from "@shared/schema";
import { LINE_STATUS_LABEL, asLineStatus } from "@shared/line-review";
import { buildZip, type ZipEntry } from "./zip";
import { packageBaseName } from "./project-package";
import { readPcm16Mono } from "./tts/trim";
import { basisNote, exportClock, frameRateInfo, projectTimecode, type TimeBasis } from "@shared/timecode";

export type VoSource = "locked take" | "newest take" | "voiced for this download" | "no audio";

export interface VoLine {
  row: ScriptSegment;
  source: VoSource;
  /** 16-bit mono WAV, or null when the line has no audio. */
  wav: Buffer | null;
  voice: string | null;
  durationMs: number | null;
  fits: boolean | null;
}

/** 00:01:02.500 */
export function clockMs(ms: number): string {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000), m = Math.floor((t % 3_600_000) / 60_000), s = Math.floor((t % 60_000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(t % 1000).padStart(3, "0")}`;
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One mono track with every line placed at its start time (lines that overlap are summed). */
export function placeLines(lines: { startMs: number; wav: Buffer }[], minLengthMs = 0): { wav: Buffer; sampleRate: number } | null {
  const decoded = lines.map((l) => ({ startMs: l.startMs, ...readPcm16Mono(l.wav) }));
  if (!decoded.length) return null;
  const sampleRate = decoded[0].sampleRate;
  const usable = decoded.filter((d) => d.sampleRate === sampleRate);
  const at = (ms: number) => Math.round((ms * sampleRate) / 1000);
  const total = Math.max(at(minLengthMs), ...usable.map((d) => at(d.startMs) + d.samples.length));
  const mix = new Int32Array(total);
  for (const d of usable) {
    const o = at(d.startMs);
    for (let i = 0; i < d.samples.length; i++) mix[o + i] += d.samples[i];
  }
  const data = Buffer.alloc(total * 2);
  for (let i = 0; i < total; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, mix[i])), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVE", 8);
  header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(data.length, 40);
  return { wav: Buffer.concat([header, data]), sampleRate };
}

export function buildVoPackage(file: File, lines: VoLine[], programEndMs: number, now = new Date(), basis: TimeBasis = "zero"): { name: string; zip: Buffer } {
  const base = packageBaseName(file.filename);
  const at = exportClock(file, basis);
  const atProject = basis === "project" && !!frameRateInfo(file.frameRate);
  const when = (ms: number) => clockMs(at(ms));
  const dropAt = atProject ? projectTimecode(0, file)! : "00:00:00:00";
  const voiced = lines.filter((l) => l.wav);
  const entries: ZipEntry[] = [];
  const names = new Map<VoLine, string>();
  voiced.forEach((l, i) => {
    const name = `lines/${String(i + 1).padStart(3, "0")}_${when(l.row.startMs).replace(/[:.;]/g, "-")}.wav`;
    names.set(l, name);
    entries.push({ name, data: l.wav! });
  });
  const track = placeLines(voiced.map((l) => ({ startMs: l.row.startMs, wav: l.wav! })), programEndMs);
  if (track) entries.unshift({ name: `${base}_AD_full-track.wav`, data: track.wav });

  const header = ["line", "file", "start", "end", ...(atProject ? ["start_timecode"] : []), "start_ms", "end_ms", "gap_ms", "voice_ms", "fits", "status", "audio", "voice", "text"];
  const rows = lines.map((l, i) => [
    i + 1, names.get(l) ?? "", when(l.row.startMs), when(l.row.endMs), ...(atProject ? [projectTimecode(l.row.startMs, file)] : []), l.row.startMs, l.row.endMs, l.row.endMs - l.row.startMs,
    l.durationMs ?? "", l.fits === null ? "" : l.fits ? "yes" : "NO", LINE_STATUS_LABEL[asLineStatus(l.row.reviewStatus)], l.source, l.voice ?? "", l.row.description,
  ].map(csvCell).join(","));
  entries.push({ name: "cue-sheet.csv", data: "﻿" + [header.join(","), ...rows].join("\r\n") + "\r\n" });

  const count = (f: (l: VoLine) => boolean) => lines.filter(f).length;
  const attention = lines
    .map((l, i) => ({ l, n: i + 1 }))
    .filter(({ l }) => l.source !== "locked take" || l.fits === false)
    .map(({ l, n }) => `  Line ${n} at ${when(l.row.startMs)}: ${[
      l.source === "no audio" ? "no audio (empty line, or no take yet)" : l.source !== "locked take" ? `${l.source}, not locked` : "",
      l.fits === false ? "runs past its gap" : "",
    ].filter(Boolean).join("; ")}`);
  const readme = [
    `${file.filename}: description voice-over for mixing`,
    `Made ${now.toISOString()} by NarrateCue. Times count from ${basisNote(file, basis)}.`,
    "start_ms and end_ms in the cue sheet are always from the video's first frame.",
    "",
    "HOW TO USE IT",
    `  Easiest: put ${base}_AD_full-track.wav on its own track at ${dropAt}, where the video starts. Every line is already in place.`,
    "  Or place the files in lines/ yourself: each name starts with its start time (hours-minutes-seconds-milliseconds, or the timecode).",
    "  cue-sheet.csv lists every line with its times, status and text (opens in Excel or Google Sheets).",
    track ? `  Audio: WAV, 16-bit, mono, ${track.sampleRate} Hz. The voice is not yet mixed or ducked under the program sound.` : "  No line has audio yet.",
    "",
    "COUNT",
    `  ${lines.length} description lines: ${count((l) => l.source === "locked take")} locked, ${count((l) => l.source === "newest take")} from their newest take, ${count((l) => l.source === "voiced for this download")} voiced for this download, ${count((l) => l.source === "no audio")} without audio.`,
    "",
    "NEEDS ATTENTION BEFORE A FINAL MIX",
    ...(attention.length ? attention : ["  Nothing: every line is locked and fits its gap."]),
    "",
  ].join("\r\n");
  entries.push({ name: "README.txt", data: readme });

  return { name: `${base}_AD_voice-over.zip`, zip: buildZip(entries, now) };
}
