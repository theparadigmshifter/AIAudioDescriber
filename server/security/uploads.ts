/**
 * Upload checks. A file's name and the type the browser reports are both
 * chosen by the sender, so neither is trusted:
 * - media is identified from its first bytes (the "magic numbers" every
 *   video and audio format starts with);
 * - scripts must be plain UTF-8 text;
 * - names are cleaned before they are used in any path on disk.
 */
import fs from "fs";
import path from "path";
import multer from "multer";
import { FILE_CONSTRAINTS } from "@shared/constants";

export type MediaKind = { mime: string; ext: string; video: boolean; label: string };

const KINDS = {
  mp4: { mime: "video/mp4", ext: ".mp4", video: true, label: "MP4" },
  mov: { mime: "video/quicktime", ext: ".mov", video: true, label: "MOV" },
  avi: { mime: "video/x-msvideo", ext: ".avi", video: true, label: "AVI" },
  m4a: { mime: "audio/mp4", ext: ".m4a", video: false, label: "M4A" },
  mp3: { mime: "audio/mpeg", ext: ".mp3", video: false, label: "MP3" },
  wav: { mime: "audio/wav", ext: ".wav", video: false, label: "WAV" },
  ogg: { mime: "audio/ogg", ext: ".ogg", video: false, label: "OGG" },
} satisfies Record<string, MediaKind>;

export const MEDIA_TYPES_TEXT = "video (MP4, MOV, AVI) or audio (MP3, WAV, OGG, M4A)";
export const MAX_SCRIPT_BYTES = 5 * 1024 * 1024;

/** What a file really is, from its first bytes; null if it is not a supported format. */
export function identifyMedia(head: Buffer): MediaKind | null {
  const ascii = (from: number, to: number) => head.subarray(from, to).toString("latin1");
  if (head.length >= 12 && ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (brand === "qt  ") return KINDS.mov;
    if (brand === "M4A " || brand === "M4B ") return KINDS.m4a;
    return KINDS.mp4;
  }
  if (head.length >= 12 && ascii(0, 4) === "RIFF") {
    if (ascii(8, 12) === "WAVE") return KINDS.wav;
    if (ascii(8, 12) === "AVI ") return KINDS.avi;
    return null;
  }
  if (ascii(0, 4) === "OggS") return KINDS.ogg;
  if (ascii(0, 3) === "ID3") return KINDS.mp3;
  // A bare MP3 frame: 11 sync bits, then a non-zero layer (AAC's ADTS has layer 0).
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x06) !== 0) return KINDS.mp3;
  return null;
}

function readHead(file: string, bytes = 64): Buffer {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
}

/** Checks an uploaded media file on disk. */
export function checkMediaFile(file: string): { ok: true; kind: MediaKind } | { ok: false; error: string } {
  const kind = identifyMedia(readHead(file));
  if (!kind) return { ok: false, error: `That file is not a supported ${MEDIA_TYPES_TEXT} file.` };
  return { ok: true, kind };
}

/** Checks an uploaded script: plain UTF-8 text, not too large. Returns the text. */
export function checkScriptFile(file: string): { ok: true; text: string } | { ok: false; error: string } {
  const size = fs.statSync(file).size;
  if (size > MAX_SCRIPT_BYTES) return { ok: false, error: "That script is too large (5 MB at most)." };
  const buf = fs.readFileSync(file);
  if (buf.includes(0)) return { ok: false, error: "That script is not a plain text file (.txt or .srt)." };
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return { ok: true, text: text.replace(/^﻿/, "") };
  } catch {
    return { ok: false, error: "That script is not UTF-8 text. Save it as UTF-8 and try again." };
  }
}

// Anything but letters (any language), digits, space and . _ ( ) -
const UNSAFE_CHARS = new RegExp("[^\\p{L}\\p{N} ._()-]+", "gu");

/** A file name that is safe to use on disk: no folders, no odd characters, not too long. */
export function safeFileName(original: string, fallback = "upload"): string {
  const base = original.split(/[\\/]/).pop() ?? "";
  const parsed = path.parse(base);
  const clean = (s: string) => s.normalize("NFKC").replace(UNSAFE_CHARS, "_").replace(/\s+/g, " ").trim();
  const name = clean(parsed.name).replace(/^\.+/, "").slice(0, 100) || fallback;
  const ext = clean(parsed.ext).toLowerCase().slice(0, 10);
  return name + (/^\.[a-z0-9]+$/.test(ext) ? ext : "");
}

/** Deletes an uploaded temp file, ignoring one that is already gone. */
export function discardUpload(file?: { path: string } | null): void {
  if (file?.path) fs.rm(file.path, { force: true }, () => undefined);
}

/** The one upload handler: temp files in uploads/, size and count limits. */
export function uploader(maxBytes: number = FILE_CONSTRAINTS.MAX_SIZE) {
  return multer({
    dest: "uploads/",
    limits: { fileSize: maxBytes, files: 2, fields: 20, fieldSize: 1024 * 1024, parts: 30 },
  });
}
