/**
 * One-drop ingest: what each dropped file is, and which video it belongs to.
 *
 * Runs in the browser before anything is uploaded, so the "Files found"
 * checklist can show each file's role and the reason for each match. The
 * server still checks every file's real contents when it arrives.
 */
import { parseTimedScript } from "./script-import";

export type IngestRole = "video" | "audio" | "captions" | "screenplay" | "unknown";

export interface DroppedFile {
  name: string;
  size: number;
  /** The browser's type, if any (it can be wrong; the name and contents decide). */
  type?: string;
  /** The first few KB as text, for text-like files (captions, Fountain). */
  head?: string;
}

export type ClassifyReason = "video" | "audio" | "pdf" | "fdx" | "fountain" | "srt" | "premiere" | "vtt" | "scc" | "noTimecodes" | "other";
export type MatchReason = "sameName" | "closeName" | "onlyVideo" | "noVideo" | "choose";

export interface Classified {
  role: IngestRole;
  /** Why, as a code the app turns into words (English or Spanish). */
  why: ClassifyReason;
  /** For captions: how many timed lines were found in the part read (the start of the file). */
  cues?: number;
}

const VIDEO_EXT = ["mp4", "mov", "m4v", "avi"];
const AUDIO_EXT = ["mp3", "wav", "ogg", "m4a"];
const SCREENPLAY_EXT = ["pdf", "fdx", "fountain"];
const TEXT_EXT = ["srt", "txt", "vtt", "scc"];

export function extOf(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}

/** Which files need their first bytes read as text before they can be classified. */
export function needsHead(name: string): boolean {
  return TEXT_EXT.includes(extOf(name)) || extOf(name) === "fountain";
}

export function classify(f: DroppedFile): Classified {
  const ext = extOf(f.name);
  if (VIDEO_EXT.includes(ext) || (!ext && f.type?.startsWith("video/"))) return { role: "video", why: "video" };
  if (AUDIO_EXT.includes(ext) || (!ext && f.type?.startsWith("audio/"))) return { role: "audio", why: "audio" };
  if (ext === "pdf") return { role: "screenplay", why: "pdf" };
  if (ext === "fdx") return { role: "screenplay", why: "fdx" };
  if (ext === "fountain") return { role: "screenplay", why: "fountain" };
  if (TEXT_EXT.includes(ext)) {
    const head = f.head ?? "";
    const isVtt = ext === "vtt" || /^\uFEFF?WEBVTT/.test(head);
    const cues = parseTimedScript(head).length;
    if (cues > 0) {
      const isScc = ext === "scc" || /^\uFEFF?\s*Scenario_V1\.0/.test(head);
      return { role: "captions", why: isVtt ? "vtt" : isScc ? "scc" : /-->/.test(head) ? "srt" : "premiere", cues };
    }
    return { role: "unknown", why: "noTimecodes" };
  }
  return { role: "unknown", why: "other" };
}

/**
 * A name reduced to what identifies the programme: no extension, no version,
 * language or delivery words, lower case, letters and digits only.
 * "Gamb_Rec709_HD_2ch_h264_20261125_v2.mp4" and "gamb_rec709_hd_2ch_h264_20261125.en.srt" match.
 */
export function baseKey(name: string): string {
  let s = name.toLowerCase().replace(/\.[a-z0-9]+$/, "");
  // Trailing language codes (".en", "_eng", "-es-419", "(en)") and version or
  // status words (_v2, _final, _sdh, _cc, _captions, _subs), in any order.
  for (let i = 0; i < 4; i++) {
    s = s.replace(/[._\-\s(]+(en|eng|english|es|spa|spanish|es-419|es-us|fr|de|pt|it)\)?$/, "");
    s = s.replace(/[._\-\s]+(v\d+|final|sdh|cc|captions?|subs?|subtitles?|transcript|script|ad)$/, "");
  }
  return s.replace(/[^a-z0-9]+/g, "");
}

/** How alike two file names are (0..1), on their base keys. */
export function nameScore(a: string, b: string): number {
  const x = baseKey(a), y = baseKey(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.startsWith(y) || y.startsWith(x)) return 0.85;
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  return p / Math.max(x.length, y.length);
}

export interface Match {
  /** Index of the video in the drop, or null when the user has to choose. */
  video: number | null;
  why: MatchReason;
}

/** Which video a supporting file belongs to. */
export function matchToVideo(file: string, videos: string[]): Match {
  if (videos.length === 0) return { video: null, why: "noVideo" };
  if (videos.length === 1) {
    const s = nameScore(file, videos[0]);
    return { video: 0, why: s >= 0.85 ? "sameName" : "onlyVideo" };
  }
  const scored = videos.map((v, i) => ({ i, s: nameScore(file, v) })).sort((a, b) => b.s - a.s);
  const [best, next] = scored;
  const clear = (best.s === 1 && (next?.s ?? 0) < 1) || (best.s >= 0.6 && best.s - (next?.s ?? 0) >= 0.15);
  if (clear) {
    return { video: best.i, why: best.s >= 0.85 ? "sameName" : "closeName" };
  }
  return { video: null, why: "choose" };
}
