/**
 * Applying a timed script (Premiere transcript export or SRT) to a project.
 *
 * The script becomes the project's transcript: the writer's words and
 * speaker names, exactly as written, at the script's times. Its timecodes
 * are put on the video's clock using the video's own start timecode.
 * Descriptions already written are carried to the new gap at the same time;
 * if one has nowhere to go, nothing is changed and the writer is told.
 */
import { spawn } from "child_process";
import { buildScriptFromTranscript, type TranscriptLine } from "@shared/script";
import { parseTimedScript, parseTimecode, placeCues, timecodeToMs, formatTimecode, msToTimecode, matchScriptOffset, type FrameRate, type Timecode } from "@shared/script-import";
import { seedCharacters, type Character } from "@shared/characters";
import type { InsertScriptSegment, ScriptSegment } from "@shared/schema";
import { storage } from "../storage";
import { localMediaPath } from "./media-store";
import { detectDrift, driftTime } from "@shared/drift";
import { findSpeechOnsets, LISTEN_MS, type SpeechOnsets } from "./speech-onsets";
import { stemFile } from "./dialogue-stem";
import { frameRateInfo, parseTimecodeEntry } from "@shared/timecode";
import { REQUEST_SCAN_WAIT_MS, scanRefusal } from "./malware-scan";

/** What the video itself says: frame rate, start timecode (if recorded), length. */
export interface MediaClock {
  fps: number | null;
  startTimecode: string | null;
  durationMs: number | null;
}

export function probeMediaClock(mediaPath: string, timeoutMs = 30_000): Promise<MediaClock> {
  return new Promise((resolve) => {
    const p = spawn(process.env.FFPROBE_PATH || "ffprobe", [
      "-v", "error", "-show_entries", "format=duration:format_tags=timecode:stream=codec_type,r_frame_rate:stream_tags=timecode", "-of", "json", mediaPath,
    ]);
    let out = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stdout.on("data", (d) => (out += d));
    p.on("error", () => { clearTimeout(timer); resolve({ fps: null, startTimecode: null, durationMs: null }); });
    p.on("close", () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out) as { format?: { duration?: string; tags?: { timecode?: string } }; streams?: Array<{ codec_type?: string; r_frame_rate?: string; tags?: { timecode?: string } }> };
        const video = j.streams?.find((s) => s.codec_type === "video");
        const [n, d] = (video?.r_frame_rate ?? "").split("/").map(Number);
        const tc = j.format?.tags?.timecode ?? j.streams?.map((s) => s.tags?.timecode).find(Boolean) ?? null;
        const dur = Number(j.format?.duration);
        resolve({ fps: n && d ? n / d : null, startTimecode: tc ?? null, durationMs: Number.isFinite(dur) ? Math.round(dur * 1000) : null });
      } catch {
        resolve({ fps: null, startTimecode: null, durationMs: null });
      }
    });
  });
}

export type ImportResult =
  | { ok: true; lines: number; speakers: string[]; offsetMs: number; offsetFrom: OffsetFrom; startTimecode: string | null; carriedDescriptions: number; leftOut: { before: number; after: number }; drift: DriftFix | null }
  | { ok: false; status: number; error: string; needsStartTimecode?: boolean; suggestedStartTimecode?: string };

/** Where the video's start came from: its own timecode, typed by the writer, matched by words, or none needed. */
type OffsetFrom = "video" | "project" | "typed" | "matched" | "none";

/** Caption times corrected for a different frame rate (shown on the card, with Undo). */
export interface DriftFix {
  ratioId: string;
  captionsFps: string;
  videoFps: string;
  factor: number;
  offsetMs: number;
  /** Caption starts that land on speech after the fix, and before it. */
  matched: number;
  unchangedMatched: number;
  /** Caption starts checked (those in the part of the video listened to). */
  checked: number;
  source: SpeechOnsets["source"];
  at: string;
}

export interface ImportOptions {
  /** Typed by the writer when the video has no start timecode, e.g. "00;28;09;00". */
  startTimecode?: string;
  /** Replaceable in tests. */
  clock?: (fileId: number) => Promise<MediaClock>;
  /** Check for caption drift against the video's speech (default on; Undo turns it off). */
  driftCheck?: boolean;
  /** Replaceable in tests: speech starts in the video's sound. */
  speech?: (fileId: number) => Promise<SpeechOnsets | null>;
}

/** The virus check isn't done (or blocked the file): the script imports without reading the video. */
const skipIfScan = (e: unknown): null => { if (scanRefusal(e)) return null; throw e; };

async function defaultSpeech(fileId: number): Promise<SpeechOnsets | null> {
  // Tests pass their own speech starts and never fetch media from the bucket.
  if (process.env.NODE_ENV === "test") return null;
  // A dialogue stem (made with Split dialogue) hides music and effects: speech starts show clearly.
  const stem = await stemFile(fileId, "dialogue").catch(() => null);
  if (stem) return findSpeechOnsets(stem);
  const file = await storage.getFile(fileId);
  const local = file ? await localMediaPath(file, REQUEST_SCAN_WAIT_MS).catch(skipIfScan) : null;
  return local ? findSpeechOnsets(local) : null;
}

async function defaultClock(fileId: number): Promise<MediaClock> {
  const file = await storage.getFile(fileId);
  const local = file ? await localMediaPath(file, REQUEST_SCAN_WAIT_MS).catch(skipIfScan) : null;
  return local ? probeMediaClock(local) : { fps: null, startTimecode: null, durationMs: null };
}

const overlap = (a: { startMs: number; endMs: number }, b: { startMs: number; endMs: number }) =>
  Math.max(0, Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs));

export async function importTimedScript(fileId: number, content: string, opts: ImportOptions = {}): Promise<ImportResult> {
  const file = await storage.getFile(fileId);
  if (!file) return { ok: false, status: 404, error: "File not found" };

  const cues = parseTimedScript(content);
  if (!cues.length) {
    return {
      ok: false, status: 400,
      error: "This file has no timecodes, so its lines can't be placed on the video. Export the transcript from Premiere Pro with \"Export to text file\" (it includes timecodes and speakers), or use an SRT caption file.",
    };
  }

  const clock = await (opts.clock ?? defaultClock)(fileId);
  const meta = (file.metadata && typeof file.metadata === "object" ? file.metadata : {}) as Record<string, unknown>;
  const durationMs = clock.durationMs ?? (typeof meta.duration === "number" ? Math.round(meta.duration * 1000) : null);
  // The project's saved clock (set by a person, or read from the video on upload) comes first.
  const projectRate = frameRateInfo(file.frameRate);
  const rate: FrameRate = { fps: projectRate?.fps ?? clock.fps ?? (cues[0].start.dropFrame ? 30000 / 1001 : 30) };

  // Where the video's first frame sits on the script's clock.
  let startTc: Timecode | null = null;
  let offsetFrom: OffsetFrom = "none";
  if (opts.startTimecode?.trim()) {
    startTc = parseTimecode(opts.startTimecode.trim());
    if (!startTc) return { ok: false, status: 400, error: `"${opts.startTimecode}" isn't a timecode. Use hh:mm:ss:ff, e.g. 00:28:09:00.` };
    offsetFrom = "typed";
  } else if (projectRate && file.startTimecode && parseTimecodeEntry(file.startTimecode, projectRate.id).ok) {
    const entry = parseTimecodeEntry(file.startTimecode, projectRate.id);
    if (entry.ok) startTc = entry.tc;
    offsetFrom = "project";
  } else if (clock.startTimecode && parseTimecode(clock.startTimecode)) {
    startTc = parseTimecode(clock.startTimecode);
    offsetFrom = "video";
  }
  // The video's timecode is written in the same style as the script's (drop-frame or not).
  if (startTc && !startTc.ms) startTc = { ...startTc, dropFrame: cues[0].start.dropFrame };
  let offsetMs = startTc ? timecodeToMs(startTc, rate) : 0;

  const firstAt = formatTimecode(cues[0].start);
  const fits = (l: { startMs: number; endMs: number }) => l.startMs >= -500 && (durationMs === null || l.endMs <= durationMs + 1000);
  const insideAt = (off: number) => placeCues(cues, rate, off).filter(fits).length;

  // The script's words matched against the video's own transcript (the
  // automatic one, or an earlier import): an independent check of the start.
  const dropFrame = cues[0].start.dropFrame;
  const heard = (Array.isArray(file.transcript) ? (file.transcript as TranscriptLine[]) : [])
    .filter((l) => typeof l.start === "number" && typeof l.text === "string")
    .map((l) => ({ startMs: Math.round(l.start * 1000), endMs: Math.round((l.end ?? l.start) * 1000), text: String(l.text) }));
  const m = heard.length ? matchScriptOffset(placeCues(cues, rate, 0), heard) : null;
  // Accept the match if most of the script lands on the video (a clip may be shorter than its script),
  // or if the words clearly place it: at least 3 lines, and at least half of the lines that land
  // on the video, match what is heard (e.g. a whole film's subtitles on a clip cut from it;
  // owner's decision, Dec 6, 2026).
  const strong = !!m && m.matches >= 3 && m.matches * 2 >= insideAt(m.offsetMs);
  const matched = m && (insideAt(m.offsetMs) * 2 >= cues.length || strong) ? m.offsetMs : null;
  const suggestion = matched !== null ? formatTimecode(msToTimecode(matched, rate, dropFrame)) : undefined;
  const agrees = (off: number) => matched === null || Math.abs(off - matched) <= 2000;

  // At 23.976 or 29.97 non-drop, a typed timecode can mean two places on an
  // SRT's clock: counted in real frames (the video's clock) or read as if the
  // frames ran at 24 or 30 (how some tools write SRT times). Ten hours in,
  // the two are about 36 s apart. Take the one the words agree with, else the
  // one that puts more lines on the video.
  if (startTc && !startTc.ms && !startTc.dropFrame && cues[0].start.ms && Math.abs(rate.fps - Math.round(rate.fps)) > 0.001) {
    const nominalMs = Math.round(((startTc.h * 60 + startTc.m) * 60 + startTc.s) * 1000 + (startTc.f * 1000) / Math.round(rate.fps));
    const pick = matched !== null
      ? [offsetMs, nominalMs].sort((a, b) => Math.abs(a - matched) - Math.abs(b - matched))[0]
      : insideAt(nominalMs) > insideAt(offsetMs) ? nominalMs : offsetMs;
    offsetMs = pick;
  }
  let placed = placeCues(cues, rate, offsetMs);

  if (!placed.every(fits) && offsetFrom === "none" && matched !== null) {
    offsetMs = matched;
    placed = placeCues(cues, rate, offsetMs);
    offsetFrom = "matched";
  }
  // Captions timed for another frame rate (e.g. a 25 fps caption file on a
  // 24 fps film) slide out of sync line by line. Compare their starts with
  // where speech starts and, when one speed clearly fits better, use it
  // (owner, Dec 7, 2026: fix it, say so, offer Undo). Words never change.
  let drift: DriftFix | null = null;
  if (opts.driftCheck !== false) {
    const heardAt = await (opts.speech ?? defaultSpeech)(fileId).catch(() => null);
    if (heardAt) {
      const starts = placed.map((l) => l.startMs).filter((t) => t >= 0 && t <= LISTEN_MS);
      const d = detectDrift(starts, heardAt.onsets, rate.fps);
      if (d.apply && d.best.ratio) {
        placed = placed.map((l) => ({ ...l, startMs: driftTime(l.startMs, d.best), endMs: driftTime(l.endMs, d.best) }));
        drift = {
          ratioId: d.best.ratio.id, captionsFps: d.best.ratio.captionsFps, videoFps: d.best.ratio.videoFps,
          factor: d.best.factor, offsetMs: d.best.offsetMs, matched: d.best.matched, unchangedMatched: d.unchanged.matched,
          checked: starts.length, source: heardAt.source, at: new Date().toISOString(),
        };
      }
      console.log(`[drift] file ${fileId}: ${d.reason} (${heardAt.source}, ${heardAt.onsets.length} speech starts, ${d.best.matched}/${starts.length} vs ${d.unchanged.matched} unchanged)`);
    }
  }
  // Some lines fit and some don't (e.g. the script runs on past the end of a
  // clip cut from a longer program): keep the lines inside the video and set
  // the others aside, as long as most of the script lands on the video and
  // the script's words don't place it somewhere else.
  const inside = placed.filter(fits);
  const placedByWords = strong && matched !== null && Math.abs(offsetMs - matched) <= 2000;
  const mostlyInside = inside.length > 0 && (inside.length * 2 >= placed.length || placedByWords) && agrees(offsetMs);
  const leftOut = { before: 0, after: 0 };
  if (!placed.every(fits) && mostlyInside) {
    leftOut.before = placed.filter((l) => !fits(l) && l.startMs < -500).length;
    leftOut.after = placed.length - inside.length - leftOut.before;
    placed = inside;
  }
  if (!placed.every(fits)) {
    const seconds = Math.round((durationMs ?? 0) / 1000);
    // The start fits but most of the script runs on past the end (e.g. a whole
    // film's subtitles for a short clip cut from its start): say that, not "past the end".
    const runsOn = offsetFrom !== "typed" && placed.length > 0 && fits(placed[0]);
    return {
      ok: false, status: 422, needsStartTimecode: true, suggestedStartTimecode: suggestion,
      error: runsOn
        ? `Only ${inside.length} of the script's ${placed.length} lines fall inside this ${seconds}-second video; the rest run on past its end (the script ends at ${formatTimecode(cues[cues.length - 1].end)}). Use a script for just this clip, or type the timecode of the video's first frame if the video starts later in the script.`
        : offsetFrom === "typed" || offsetFrom === "project"
        ? `With the video starting at ${offsetFrom === "typed" ? opts.startTimecode : file.startTimecode}${offsetFrom === "project" ? " (the project's start timecode)" : ""}, some lines fall outside the video.` +
          (suggestion ? ` The script's words match the video if it starts at ${suggestion}.` : " Check the start timecode (the timecode of the video's first frame).")
        : `The script's times start at ${firstAt}, past the end of this ${Math.round((durationMs ?? 0) / 1000)}-second video, the video file doesn't record its own start timecode, and its words couldn't be matched to the video's transcript. Type the timecode of the video's first frame (often burned into the picture, e.g. 00;28;09;00).`,
    };
  }

  const transcript: TranscriptLine[] = placed.map((l) => ({
    start: Math.max(0, l.startMs) / 1000,
    end: Math.max(l.startMs, l.endMs) / 1000,
    text: l.text,
    ...(l.speaker ? { speaker: l.speaker } : {}),
    confidence: null, // written by a person: nothing to check
  }));

  // The new script, with written descriptions carried to the gap at the same time.
  const rows: InsertScriptSegment[] = buildScriptFromTranscript(fileId, transcript, {
    totalSeconds: durationMs !== null ? durationMs / 1000 : undefined,
  });
  const old = await storage.getScriptSegments(fileId);
  const written = old.filter((r) => r.type === "ad" && r.description.trim());
  const taken = new Set<number>();
  const homeless: ScriptSegment[] = [];
  for (const w of written) {
    let best = -1, bestOverlap = 0;
    rows.forEach((r, i) => {
      if (r.type !== "ad" || taken.has(i)) return;
      const o = overlap(r, w);
      if (o > bestOverlap) { best = i; bestOverlap = o; }
    });
    if (best < 0) { homeless.push(w); continue; }
    taken.add(best);
    rows[best] = { ...rows[best], description: w.description, voice: w.voice ?? null, emotion: w.emotion };
  }
  if (homeless.length) {
    const at = homeless.map((h) => `${Math.floor(h.startMs / 60000)}:${String(Math.floor((h.startMs % 60000) / 1000)).padStart(2, "0")}`).join(", ");
    return {
      ok: false, status: 409,
      error: `Nothing was changed: ${homeless.length} written description(s) (at ${at}) would have no gap in the new script. Move or clear them first, then import again.`,
    };
  }

  // The cast follows the script's speaker names; looks and pictures carry over by name.
  const before = Array.isArray(file.characters) ? (file.characters as Character[]) : [];
  const seeded = seedCharacters(rows.map((r, i) => ({ ...r, id: i } as unknown as ScriptSegment)));
  const characters = seeded.map((c) => {
    const same = before.find((b) => b.name.toLowerCase() === c.name.toLowerCase());
    return same ? { ...c, note: same.note, nameFromMs: same.nameFromMs ?? null } : c;
  });

  await storage.deleteScriptSegments(fileId);
  await storage.updateFile(fileId, {
    transcript,
    status: "transcribed",
    processingProgress: 100,
    hasCustomTranscript: true,
    characters,
    castApprovedAt: null,
    metadata: {
      ...meta,
      transcribedWith: "imported-script",
      scriptImport: { at: new Date().toISOString(), lines: transcript.length, leftOut, offsetMs, offsetFrom, firstTimecode: firstAt, fps: rate.fps },
      // Kept with the script itself so Undo can import it again unchanged.
      driftFix: drift ? { ...drift, content, startTimecode: opts.startTimecode ?? null } : null,
      castChangedAt: new Date().toISOString(),
    },
  });
  await storage.createScriptIfEmpty(fileId, rows);

  return {
    ok: true,
    lines: transcript.length,
    speakers: characters.map((c) => c.name),
    offsetMs,
    offsetFrom,
    startTimecode: offsetMs ? formatTimecode(msToTimecode(offsetMs, rate, dropFrame)) : null,
    carriedDescriptions: written.length,
    leftOut,
    drift,
  };
}
