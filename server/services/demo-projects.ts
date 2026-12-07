/**
 * Demo projects: three short films anyone can add to their Library with one
 * click, to try the app without uploading anything (owner, Dec 6, 2026:
 * every signed-in person, testers included).
 *
 * The clips live once in the private bucket under uploads/demo/ (put there by
 * hand; see demos/README.md). Each person gets a private copy, so deleting a
 * demo project never touches the shared clip. The dialogue comes from our
 * subtitles with speaker names (demos/<film>/stress/*speaker-names*), so the
 * project opens with its lines and a named cast: no transcription, no cost.
 * Media rules are the same as any upload (deleted after 90 days).
 */
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { storage } from "../storage";
import { copyObject, objectExists, s3Configured } from "./s3";
import { importTimedScript } from "./script-import";
import { UPLOADS_DIR } from "./media-store";
import { STORAGE_ALLOWANCE_BYTES, storageUsedBy } from "@shared/limits";
import { isUsableGap } from "@shared/timing";
import type { InsertScriptSegment, ScriptSegment } from "@shared/schema";

export interface DemoFilm {
  id: "tears-of-steel" | "sintel" | "night-of-the-living-dead";
  title: string;
  /** The clip's file in the bucket's uploads/demo/ (and in DEMO_CLIPS_DIR for development). */
  clip: string;
  bytes: number;
  frameRate: string;
  /** Subtitles with speaker names, from the repository's demos/ folder. */
  script: string;
  /** Licence credit, shown on the project's card (CC BY needs it wherever the film is shown). */
  credit: string;
  /** Public domain in the US only: say so before showing it elsewhere. */
  usOnly: boolean;
  /**
   * The main title card, read aloud as a ready-made description line (owner,
   * Dec 7, 2026: main titles are read). Times checked against the clip's frames.
   */
  titleCard?: { startMs: number; endMs: number; text: string };
}

export const DEMO_FILMS: DemoFilm[] = [
  {
    id: "tears-of-steel", title: "Tears of Steel (demo)", clip: "tears-of-steel_demo-clip_5min.mp4", bytes: 84_939_753, frameRate: "24",
    script: "tears-of-steel/stress/03_speaker-names_en.srt",
    credit: "\"Tears of Steel\" (c) copyright 2012 Blender Foundation | mango.blender.org. Licensed under Creative Commons Attribution 3.0.",
    usOnly: false,
  },
  {
    id: "sintel", title: "Sintel (demo)", clip: "sintel_demo-clip_5min.mp4", bytes: 94_121_304, frameRate: "24",
    script: "sintel/stress/06_speaker-names_en.srt",
    credit: "\"Sintel\" (c) copyright Blender Foundation | durian.blender.org. Licensed under Creative Commons Attribution 3.0.",
    usOnly: false,
    // The title fades in at about 0:31 and is fully shown from 0:32 to 0:37.
    titleCard: { startMs: 32_000, endMs: 34_500, text: "SINTEL." },
  },
  {
    id: "night-of-the-living-dead", title: "Night of the Living Dead (demo)", clip: "night-of-the-living-dead_demo-clip_5min.mp4", bytes: 44_376_901, frameRate: "23.976",
    script: "night-of-the-living-dead/stress/01_speaker-names_en.srt",
    credit: "\"Night of the Living Dead\" (1968), directed by George A. Romero. Public domain in the United States.",
    usOnly: true,
  },
];

const CLIP_SECONDS = 300;
const demosDir = () => process.env.DEMOS_DIR || path.join(process.cwd(), "demos");
export const demoClipKey = (film: DemoFilm) => `uploads/demo/${film.clip}`;

export interface DemoInfo { demo: DemoFilm["id"]; credit: string; usOnly: boolean }

/** The demo a project was made from, if any. */
export function demoOf(file: { metadata: unknown }): DemoInfo | null {
  const d = (file.metadata as { demo?: DemoInfo } | null)?.demo;
  return d && typeof d.demo === "string" ? d : null;
}

export class DemoError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/** Where a demo clip comes from: the bucket in production, a local folder in development. */
async function placeClip(film: DemoFilm, fileName: string): Promise<string> {
  if (s3Configured()) {
    if (!(await objectExists(demoClipKey(film)))) throw new DemoError("The demo videos aren't available right now. Ask the app's owner to put them back.", 503);
    const key = `uploads/${randomUUID()}.mp4`;
    await copyObject(demoClipKey(film), key);
    return key;
  }
  const dir = process.env.DEMO_CLIPS_DIR;
  const from = dir ? path.join(dir, film.clip) : null;
  if (!from || !fs.existsSync(from)) throw new DemoError("The demo videos aren't on this server (set DEMO_CLIPS_DIR in development).", 503);
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.copyFileSync(from, path.join(UPLOADS_DIR, fileName));
  return `local/${fileName}`;
}

export const isDemoId = (v: unknown): v is DemoFilm["id"] => DEMO_FILMS.some((f) => f.id === v);

/**
 * Adds the demo projects this person doesn't have yet: only the films in
 * `only` when given (the Library's picker sends the one the person chose,
 * owner, Dec 6, 2026), else all of them. Answers the projects added (ids and
 * titles); none when they already have them.
 */
export async function addDemoProjects(viewer: { userId: number | null; owner: boolean }, only?: DemoFilm["id"][], now = Date.now()): Promise<Array<{ id: number; title: string }>> {
  const all = await storage.getFiles();
  const mine = all.filter((f) => (f.ownerId ?? null) === viewer.userId);
  const have = new Set(mine.map((f) => demoOf(f)?.demo).filter(Boolean));
  const missing = DEMO_FILMS.filter((f) => !have.has(f.id) && (!only || only.includes(f.id)));
  if (!missing.length) return [];
  const need = missing.reduce((n, f) => n + f.bytes, 0);
  if (storageUsedBy(all, viewer) + need > STORAGE_ALLOWANCE_BYTES) {
    throw new DemoError("The demo projects would go over your 5 GB of storage. Delete a project you no longer need, then try again.", 413);
  }

  const added: Array<{ id: number; title: string }> = [];
  for (let i = 0; i < missing.length; i++) {
    const film = missing[i];
    const fileName = `${now + i}-${film.clip}`;
    const s3Key = await placeClip(film, fileName);
    const info: DemoInfo = { demo: film.id, credit: film.credit, usOnly: film.usOnly };
    const saved = await storage.createFile({
      filename: film.title, originalName: film.title, fileName, size: film.bytes, mimeType: "video/mp4",
      s3Key, s3Url: null, status: "uploaded", processingProgress: 0,
      transcript: null, speakerSegments: null, thumbnailMap: null, hasCustomTranscript: false,
      startTimecode: "00:00:00:00", frameRate: film.frameRate, timecodeSource: "file",
      metadata: { duration: CLIP_SECONDS, hasScriptFile: true, scriptFileName: path.basename(film.script), demo: info },
      // Demos show the app at its best: the stronger AI model (owner, Dec 6, 2026).
      aiTier: "best",
      ownerId: viewer.userId,
    } as Parameters<typeof storage.createFile>[0]);
    const text = fs.readFileSync(path.join(demosDir(), film.script), "utf8");
    const imported = await importTimedScript(saved.id, text, {
      startTimecode: "00:00:00:00",
      clock: async () => ({ fps: Number(film.frameRate), startTimecode: "00:00:00:00", durationMs: CLIP_SECONDS * 1000 }),
    });
    if (!imported.ok) throw new Error(`Demo ${film.id}: subtitles didn't load: ${imported.error}`);
    if (film.titleCard) await addTitleLine(saved.id, film.titleCard);
    added.push({ id: saved.id, title: film.title });
  }
  return added;
}

/**
 * Puts the title card's line in the description gap around it: the gap is
 * split into the part before (left empty for drafting), the title line, and
 * the part after. Nothing changes when no empty gap holds the card's time.
 */
export async function addTitleLine(fileId: number, card: { startMs: number; endMs: number; text: string }): Promise<boolean> {
  const rows = (await storage.getScriptSegments(fileId)).sort((a, b) => a.order - b.order);
  const at = rows.findIndex((r) => r.type === "ad" && !r.description.trim() && r.startMs <= card.startMs && r.endMs >= card.endMs);
  if (at < 0) return false;
  const gap = rows[at];
  const plain = (r: ScriptSegment) => {
    const { id: _id, ...rest } = r;
    return rest as InsertScriptSegment;
  };
  const parts: InsertScriptSegment[] = [];
  const empty = (startMs: number, endMs: number) => ({ ...plain(gap), startMs, endMs, description: "" });
  if (isUsableGap((card.startMs - gap.startMs) / 1000)) parts.push(empty(gap.startMs, card.startMs));
  parts.push({ ...plain(gap), startMs: card.startMs, endMs: card.endMs, description: card.text });
  if (isUsableGap((gap.endMs - card.endMs) / 1000)) parts.push(empty(card.endMs, gap.endMs));
  const next = [...rows.slice(0, at).map(plain), ...parts, ...rows.slice(at + 1).map(plain)].map((r, order) => ({ ...r, order }));
  await storage.deleteScriptSegments(fileId);
  for (const r of next) await storage.createScriptSegment(r);
  return true;
}
