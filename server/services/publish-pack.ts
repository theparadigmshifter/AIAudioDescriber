/**
 * Publish pack (roadmap: Described Classics, Phase 0; owner chose "film +
 * podcast" for this step, Dec 7, 2026): from a finished project,
 *   1. the film with the described soundtrack (MP4; the picture is copied,
 *      not re-encoded, unless its format can't go in an MP4);
 *   2. an "audio movie" podcast episode (MP3 with chapters): an optional
 *      spoken intro, the described mix, an optional spoken outro.
 * Built as a background job from the described audio (made first when it is
 * missing or older than the script). Only offered when the project passes the
 * final check for audio: a person approved what is published.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { storage } from "../storage";
import { getOrCreateScript } from "./script-store";
import { localMediaPath } from "./media-store";
import { mediaStatus } from "@shared/media-retention";
import { audioFingerprint } from "./final-check";
import { buildDescribedAudio, describedAudioInfo, describedFile } from "./described-audio";
import { storedMoments } from "./moments";
import { renderLine } from "./tts";
import { wavDurationMs } from "./tts/wav";
import { applyPronunciations } from "@shared/pronunciation";
import { programEnd, StoppedError, TrackError, type LineHooks } from "./vo-lines";
import { filmChapters, ffMetadata, type Chapter } from "@shared/podcast-chapters";
import { cacheDir } from "./cache-dir";
import { keep, keepJson, keptJson, restore, type KeptName } from "./kept-files";
import { captionLines } from "./take-audio";
import { adCaptionEndMs, captionCues } from "@shared/captions";
import { buildShortAss, pickShorts, SHORT_HEIGHT, SHORT_WIDTH } from "@shared/shorts";

const DIR = cacheDir("narratecue-pack");
const dirOf = (fileId: number) => path.join(DIR, String(fileId));
const infoPath = (fileId: number) => path.join(dirOf(fileId), "info.json");
/** Silence between the intro or outro and the film. */
export const PACK_PAUSE_MS = 800;
/** Intro and outro limit, in characters (a short spoken paragraph). */
export const PACK_TEXT_MAX = 600;
/** Steps after the described mix: film, intro/outro, podcast, shorts. */
const STEPS = 4;

export const SHORT_PARTS = ["short-1", "short-2", "short-3"] as const;
export type ShortPart = (typeof SHORT_PARTS)[number];
export type PackPart = "film" | "podcast" | ShortPart;
const partPath = (fileId: number, part: PackPart) =>
  path.join(dirOf(fileId), part === "film" ? "film.mp4" : part === "podcast" ? "podcast.mp3" : `${part}.mp4`);
export const packKeptName = (part: PackPart): KeptName =>
  part === "film" ? "pack-film.mp4" : part === "podcast" ? "pack-podcast.mp3" : (`pack-${part}.mp4` as KeptName);

/** A pack file on disk, brought back from the kept copy when needed. */
export async function packFile(fileId: number, part: PackPart): Promise<string | null> {
  const p = partPath(fileId, part);
  return (await restore(fileId, packKeptName(part), p)) ? p : null;
}

export interface PublishPackInfo {
  built: true;
  builtAt: string;
  audioKey: string;
  /** False when the picture had to be re-encoded to fit in an MP4. */
  pictureCopied: boolean;
  filmBytes: number;
  podcastBytes: number;
  podcastMs: number;
  /** Podcast chapters, in podcast time (after the intro). */
  chapters: Chapter[];
  intro: boolean;
  outro: boolean;
  /** Vertical clips (absent in packs made before Shorts). */
  shorts?: { startMs: number; endMs: number; bytes: number }[];
}

/** The pack's record: the disk copy, else the kept one (after a release). */
export async function publishPackInfo(fileId: number): Promise<PublishPackInfo | null> {
  try { return JSON.parse(fs.readFileSync(infoPath(fileId), "utf8")); } catch { /* look in the kept copy */ }
  const kept = await keptJson<PublishPackInfo>(fileId, "pack.json");
  if (!kept) return null;
  fs.mkdirSync(dirOf(fileId), { recursive: true });
  fs.writeFileSync(infoPath(fileId), JSON.stringify(kept));
  return kept;
}

export interface PackInput { title?: string; intro?: string; outro?: string }

/** Cleans the job's input: plain text, length-limited. */
export function packInput(raw: unknown): Required<PackInput> {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, max) : "");
  return { title: text(o.title, 200), intro: text(o.intro, PACK_TEXT_MAX), outro: text(o.outro, PACK_TEXT_MAX) };
}

/** True when a 16-bit WAV holds only silence (after its 44-byte header). */
export function isSilentWav(wav: Buffer): boolean {
  for (let i = 44; i + 1 < wav.length; i += 2) if (wav.readInt16LE(i) !== 0) return false;
  return true;
}

function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = spawn(process.env.FFMPEG_PATH || "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
    let err = "";
    ff.stderr.on("data", (d) => (err += d));
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${err.slice(-400)}`))));
  });
}

/** The film with the described mix as its sound. Returns whether the picture was copied as is. */
export async function muxFilm(video: string, mixWav: string, out: string, title: string): Promise<boolean> {
  // Only the picture and the described mix: the source's chapters (an MP4 keeps
  // them as a text track, which players such as VLC show as a subtitle, e.g.
  // "Chapter 01" over the whole film) and its other tags are left out.
  const common = ["-i", video, "-i", mixWav, "-map", "0:v:0", "-map", "1:a:0", "-map_chapters", "-1", "-map_metadata", "-1"];
  const tail = [
    "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart",
    "-metadata", `title=${title}`, "-metadata:s:a:0", "title=Described audio", "-metadata:s:a:0", "language=eng", out,
  ];
  try {
    await ffmpeg([...common, "-c:v", "copy", ...tail]);
    return true;
  } catch {
    // A picture format MP4 can't hold (rare): encode it once, at a size web players take.
    await ffmpeg([...common, "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", ...tail]);
    return false;
  }
}

/** Intro + pause + described mix + pause + outro, with chapters, as an MP3. */
export async function buildPodcast(parts: { intro: string | null; mix: string; outro: string | null; silent?: string[] }, meta: string, out: string): Promise<void> {
  const inputs = [parts.intro, parts.mix, parts.outro].filter((p): p is string => !!p);
  const pad = (PACK_PAUSE_MS / 1000).toFixed(2);
  const filters = inputs.map((p, i) => {
    // The voice is brought to the mix's web level (-14 LUFS); silence can't be measured, so it is left as is.
    const level = p === parts.mix || parts.silent?.includes(p) ? "" : ",loudnorm=I=-14:TP=-1.5:LRA=11";
    const pause = p === parts.mix || p === parts.outro ? "" : `,apad=pad_dur=${pad}`;
    const before = p === parts.outro ? `,adelay=${PACK_PAUSE_MS}:all=1` : "";
    return `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo${level}${pause}${before}[a${i}]`;
  });
  const graph = `${filters.join(";")};${inputs.map((_, i) => `[a${i}]`).join("")}concat=n=${inputs.length}:v=0:a=1[out]`;
  await ffmpeg([
    ...inputs.flatMap((p) => ["-i", p]), "-i", meta,
    "-filter_complex", graph, "-map", "[out]", "-map_metadata", String(inputs.length), "-map_chapters", String(inputs.length),
    "-c:a", "libmp3lame", "-b:a", "192k", "-id3v2_version", "3", out,
  ]);
}

/** Builds the pack. Progress: the described audio's steps when it must be made, then 3 steps. */
/**
 * One vertical short: the whole picture in the middle of a blurred copy of
 * itself (owner's choice), 720×1280, the described mix, and the subtitles
 * burned in. Only the picture and the mix; no chapters or tags.
 */
export async function renderShort(video: string, mixWav: string, clip: { startMs: number; endMs: number }, ass: string, out: string): Promise<void> {
  const assPath = `${out}.ass`;
  fs.writeFileSync(assPath, ass);
  const ss = (clip.startMs / 1000).toFixed(3), t = ((clip.endMs - clip.startMs) / 1000).toFixed(3);
  // The ass filter reads a path inside the filter text: escape what the filter syntax treats as special.
  const assArg = assPath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
  const graph = [
    `[0:v]split[a][b]`,
    `[a]scale=${SHORT_WIDTH}:${SHORT_HEIGHT}:force_original_aspect_ratio=increase,crop=${SHORT_WIDTH}:${SHORT_HEIGHT},boxblur=20:2,eq=brightness=-0.12[bg]`,
    `[b]scale=${SHORT_WIDTH}:-2[fg]`,
    `[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,ass=${assArg}[v]`,
  ].join(";");
  try {
    await ffmpeg(["-ss", ss, "-t", t, "-i", video, "-ss", ss, "-t", t, "-i", mixWav,
      "-filter_complex", graph, "-map", "[v]", "-map", "1:a:0", "-map_chapters", "-1", "-map_metadata", "-1",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-r", "30",
      "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-shortest", out]);
  } finally {
    fs.rmSync(assPath, { force: true });
  }
  // FFmpeg can finish "successfully" with an empty file (e.g. no sound in range): never keep one.
  if (!fs.existsSync(out) || fs.statSync(out).size < 10_000) {
    fs.rmSync(out, { force: true });
    throw new TrackError("A short came out empty. Make the publish pack again; if it repeats, tell us.");
  }
}

export async function buildPublishPack(fileId: number, userId: number | null, input: PackInput, hooks: LineHooks = {}, now = new Date()): Promise<PublishPackInfo> {
  const opts = packInput(input);
  const file = await storage.getFile(fileId);
  let rows = await getOrCreateScript(fileId);
  if (!file || rows === null) throw new TrackError("File not found");
  const media = mediaStatus(file).state === "expired" ? null : await localMediaPath(file);
  if (!media) throw new TrackError("The video is no longer stored, so the film can't be made. Upload it again to make the publish pack.");

  // 1. The described mix, as the script is now.
  const audioKey = audioFingerprint(rows);
  if ((await describedAudioInfo(fileId))?.audioKey !== audioKey || !(await describedFile(fileId, "wav"))) {
    await buildDescribedAudio(fileId, userId, { shouldStop: hooks.shouldStop, onLine: (d, t) => hooks.onLine?.(d, t + STEPS) }, now);
    rows = (await getOrCreateScript(fileId)) ?? rows;
  }
  const mix = await describedFile(fileId, "wav");
  if (!mix) throw new TrackError("The described audio could not be made.");
  const step = async (n: number) => {
    if (hooks.shouldStop?.()) throw new StoppedError("Stopped");
    await hooks.onLine?.(n, STEPS);
  };
  await step(0);

  const out = dirOf(fileId);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const title = opts.title || (file.originalName || file.filename || "Film").replace(/\.[^.]+$/, "");

  // 2. The film.
  const pictureCopied = await muxFilm(media, mix, path.join(out, "film.mp4"), title);
  await step(1);

  // 3. Intro and outro in the project's voice (the free voice; pronunciations applied).
  const sayAs = await storage.listPronunciations(userId);
  const voice = rows.find((r) => r.type === "ad" && r.voice)?.voice ?? null;
  const spoken = async (text: string, name: string): Promise<{ path: string; ms: number; silent: boolean } | null> => {
    if (!text) return null;
    const line = await renderLine(applyPronunciations(text, sayAs), { voice });
    const p = path.join(out, `${name}.wav`);
    fs.writeFileSync(p, line.wav);
    return { path: p, ms: wavDurationMs(line.wav), silent: isSilentWav(line.wav) };
  };
  const intro = await spoken(opts.intro, "intro");
  const outro = await spoken(opts.outro, "outro");
  await step(2);

  // 4. The podcast, with chapters.
  const filmMs = programEnd(file, rows);
  const offset = intro ? intro.ms + PACK_PAUSE_MS : 0;
  const heard = rows.filter((r) => r.type === "ad").map((r) => ({ startMs: r.startMs, description: r.description }));
  const film = filmChapters(heard, storedMoments(file.metadata)?.cutsMs ?? [], filmMs);
  const chapters: Chapter[] = [
    ...(intro ? [{ startMs: 0, endMs: offset, title: "Intro" }] : []),
    ...film.map((c) => ({ startMs: c.startMs + offset, endMs: c.endMs + offset, title: c.title })),
    ...(outro ? [{ startMs: offset + filmMs, endMs: offset + filmMs + PACK_PAUSE_MS + outro.ms, title: "Outro" }] : []),
  ];
  const meta = path.join(out, "chapters.txt");
  fs.writeFileSync(meta, ffMetadata(title, chapters));
  await buildPodcast({ intro: intro?.path ?? null, mix, outro: outro?.path ?? null, silent: [intro, outro].filter((x) => x?.silent).map((x) => x!.path) }, meta, path.join(out, "podcast.mp3"));
  for (const f of [intro?.path, outro?.path, meta]) if (f) fs.rmSync(f, { force: true });

  await step(3);

  // 5. Shorts: up to 3 vertical clips with the most description.
  const lines = await captionLines(fileId, rows);
  const cues = captionCues(lines, "all");
  const heardAd = lines.filter((l) => l.type === "ad" && l.description?.trim()).map((l) => ({ startMs: l.startMs, endMs: adCaptionEndMs(l) }));
  const clips = pickShorts(heardAd, storedMoments(file.metadata)?.cutsMs ?? [], filmMs);
  const shorts: NonNullable<PublishPackInfo["shorts"]> = [];
  for (let i = 0; i < clips.length; i++) {
    if (hooks.shouldStop?.()) throw new StoppedError("Stopped");
    const p = partPath(fileId, SHORT_PARTS[i]);
    await renderShort(media, mix, clips[i], buildShortAss(cues, clips[i], title), p);
    shorts.push({ startMs: clips[i].startMs, endMs: clips[i].endMs, bytes: fs.statSync(p).size });
  }

  const info: PublishPackInfo = {
    built: true, builtAt: now.toISOString(), audioKey, pictureCopied,
    filmBytes: fs.statSync(path.join(out, "film.mp4")).size,
    podcastBytes: fs.statSync(path.join(out, "podcast.mp3")).size,
    podcastMs: chapters.length ? chapters[chapters.length - 1].endMs : filmMs,
    chapters, intro: !!intro, outro: !!outro, shorts,
  };
  fs.writeFileSync(infoPath(fileId), JSON.stringify(info));
  // Kept past a release (the record last: it says both files are kept). A
  // failure only means the pack is made again after the next release.
  try {
    const parts: PackPart[] = ["film", "podcast", ...SHORT_PARTS.slice(0, shorts.length)];
    for (const part of parts) await keep(fileId, packKeptName(part), partPath(fileId, part));
    await keepJson(fileId, "pack.json", info, infoPath(fileId));
  } catch (e) {
    console.error("[publish-pack] could not keep the pack:", e instanceof Error ? e.message : e);
  }
  await step(4);
  return info;
}
