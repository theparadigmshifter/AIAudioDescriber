/**
 * Subtitle downloads shaped to a delivery spec (owner, Dec 6, 2026: Netflix
 * English first; DCMP, BBC, FCC and WCAG later, see docs/roadmap.md).
 *
 * Words are never changed (CLAUDE.md: never silently rewrite text). Shaping
 * only re-breaks lines, splits a long cue at sentence or clause ends, and
 * re-times within the gaps; what can't be fixed that way is listed for a
 * person to decide.
 *
 * Netflix English (USA) Timed Text Style Guide, checked by research job 027
 * (Dec 6, 2026): 42 characters per line, 2 lines, 20 characters per second
 * for adults and 17 for children (spaces and punctuation count), 5/6 s to
 * 7 s on screen, 2 frames between subtitles, and gaps under 0.5 s closed to
 * 2 frames.
 */
import { formatSrtTime } from "./script";

export interface SubtitleProfile {
  id: string;
  /** English name; the client translates it. */
  name: string;
  maxCharsPerLine: number;
  maxLines: number;
  cps: { adult: number; children: number };
  minDurationMs: number;
  maxDurationMs: number;
  /** Frames left between two subtitles. */
  minGapFrames: number;
  /** A gap shorter than this is closed to minGapFrames (chained subtitles). */
  closeGapsUnderMs: number;
  /** Language code (BCP 47) of the subtitles this profile is for. */
  language?: string;
  /** Subtitles (translation or same-language) or SDH (for deaf and hard-of-hearing viewers). */
  kind?: SubtitleKind;
  /** Where the numbers come from. */
  source?: string;
  /** Short name for file names, e.g. "Netflix es-419 SDH". */
  label?: string;
}
export type SubtitleKind = "subtitles" | "sdh";

/**
 * Rules engine S2, languages as data (Dec 8, 2026): each language's line
 * length and reading speeds, for subtitles and for SDH, from the Netflix
 * locale Timed Text Style Guides (research 027, Appendix 2, in
 * docs/marketing/2026-12-06-021-netflix-localization-delivery-research.md).
 * Reading speeds are characters a second, spaces and punctuation included.
 * These are reading speeds for subtitles, not the AD speaking rate (that
 * stays the one constant in shared/constants.ts). Languages that count
 * characters differently (Japanese, Chinese, Thai, Korean) need their own
 * counting first and are not listed yet.
 */
export interface SubtitleLanguage {
  code: string;
  /** English name; the client translates it. */
  name: string;
  maxCharsPerLine: number;
  cps: { adult: number; children: number };
  sdhCps: { adult: number; children: number };
  guide: string;
  /** Date of the last change seen in the locale guide. */
  changed: string;
}
const NF = "https://partnerhelp.netflixstudios.com/hc/en-us/articles/";
export const SUBTITLE_LANGUAGES: SubtitleLanguage[] = [
  { code: "en-US", name: "English (US)", maxCharsPerLine: 42, cps: { adult: 20, children: 17 }, sdhCps: { adult: 20, children: 17 }, guide: NF + "217350977", changed: "2025-12-19" },
  { code: "en-GB", name: "English (UK)", maxCharsPerLine: 42, cps: { adult: 20, children: 17 }, sdhCps: { adult: 20, children: 17 }, guide: NF + "30806198616339", changed: "2025-12-19" },
  // One Netflix guide covers both Spanish variants; since May 2026 SDH reads at the subtitle speed.
  { code: "es-419", name: "Spanish (Latin America)", maxCharsPerLine: 42, cps: { adult: 17, children: 13 }, sdhCps: { adult: 17, children: 13 }, guide: NF + "217349997", changed: "2026-05-12" },
  { code: "es-ES", name: "Spanish (Spain)", maxCharsPerLine: 42, cps: { adult: 17, children: 13 }, sdhCps: { adult: 17, children: 13 }, guide: NF + "217349997", changed: "2026-05-12" },
  { code: "fr-FR", name: "French (France)", maxCharsPerLine: 42, cps: { adult: 17, children: 13 }, sdhCps: { adult: 20, children: 17 }, guide: NF + "217351577", changed: "2025-10-17" },
  { code: "fr-CA", name: "French (Canada)", maxCharsPerLine: 42, cps: { adult: 17, children: 13 }, sdhCps: { adult: 20, children: 17 }, guide: NF + "42738240066835", changed: "2025-10-17" },
  { code: "pt-BR", name: "Portuguese (Brazil)", maxCharsPerLine: 42, cps: { adult: 17, children: 13 }, sdhCps: { adult: 20, children: 17 }, guide: NF + "215600497", changed: "2025-07-07" },
  { code: "pt-PT", name: "Portuguese (Portugal)", maxCharsPerLine: 42, cps: { adult: 17, children: 13 }, sdhCps: { adult: 20, children: 17 }, guide: NF + "216787938", changed: "2025-12-19" },
  { code: "de-DE", name: "German", maxCharsPerLine: 42, cps: { adult: 17, children: 13 }, sdhCps: { adult: 20, children: 17 }, guide: NF + "217351587", changed: "2025-12-19" },
  { code: "it-IT", name: "Italian", maxCharsPerLine: 42, cps: { adult: 17, children: 13 }, sdhCps: { adult: 20, children: 17 }, guide: NF + "215349898", changed: "2025-10-17" },
];

/** Timing rules shared by every Netflix locale (General Requirements). */
const NETFLIX_TIMING = { maxLines: 2, minDurationMs: Math.round(5000 / 6), maxDurationMs: 7000, minGapFrames: 2, closeGapsUnderMs: 500 };

export function netflixProfile(lang: SubtitleLanguage, kind: SubtitleKind): SubtitleProfile {
  const sdh = kind === "sdh";
  // "netflix-en" stays the id of US English subtitles (links and tests made before S2 use it).
  const id = lang.code === "en-US" && !sdh ? "netflix-en" : `netflix-${lang.code.toLowerCase()}${sdh ? "-sdh" : ""}`;
  return {
    id,
    name: lang.code === "en-US" && !sdh ? "Netflix English" : `Netflix ${lang.name}${sdh ? " SDH" : ""}`,
    maxCharsPerLine: lang.maxCharsPerLine,
    cps: sdh ? lang.sdhCps : lang.cps,
    ...NETFLIX_TIMING,
    language: lang.code,
    kind,
    source: `Netflix ${lang.name} Timed Text Style Guide (${lang.guide}), changed ${lang.changed}; checked Dec 6, 2026, research 027`,
    label: lang.code === "en-US" && !sdh ? "Netflix EN" : `Netflix ${lang.code}${sdh ? " SDH" : ""}`,
  };
}

export const NETFLIX_EN: SubtitleProfile = netflixProfile(SUBTITLE_LANGUAGES[0], "subtitles");

export const SUBTITLE_PROFILES: SubtitleProfile[] = SUBTITLE_LANGUAGES.flatMap((l) =>
  l.code === "en-US" ? [NETFLIX_EN, netflixProfile(l, "sdh")] : [netflixProfile(l, "subtitles"), netflixProfile(l, "sdh")]);

/** The profile for a language and kind, or US English subtitles when the language isn't listed. */
export function subtitleProfileFor(language: string | null | undefined, kind: SubtitleKind = "subtitles"): SubtitleProfile {
  return SUBTITLE_PROFILES.find((p) => p.language === language && p.kind === kind) ?? NETFLIX_EN;
}
export type Audience = "adult" | "children";
/** Frame rate used for the 2-frame gap when the project has none set (Netflix's example rate). */
export const FALLBACK_FPS = 24;

/**
 * Small words a line should not end on (from the owner's localization house
 * rules: no stranded prepositions, articles or conjunctions at the end of line
 * one). English and Spanish.
 */
const SMALL_WORDS = new Set([
  // English
  "a", "an", "the", "and", "or", "but", "nor", "so", "yet", "if", "of", "to", "in", "on", "at", "by", "for",
  "with", "from", "into", "onto", "as", "than", "that", "my", "your", "his", "her", "its", "our", "their",
  "is", "are", "was", "were", "be", "not", "very", "this", "these", "those", "who", "which", "when",
  // Spanish
  "el", "la", "los", "las", "un", "una", "unos", "unas", "y", "e", "o", "u", "ni", "pero", "que", "de", "del",
  "al", "en", "con", "por", "para", "sin", "sobre", "entre", "hacia", "hasta", "desde", "mi", "tu", "su",
  "mis", "tus", "sus", "nuestro", "nuestra", "se", "lo", "le", "les", "me", "te", "nos", "no", "muy", "como",
  "cuando", "donde", "si", "es", "son",
]);
/** A break before these reads naturally (Netflix: break before conjunctions and prepositions). */
const BREAK_BEFORE = new Set([
  "and", "or", "but", "because", "so", "if", "when", "while", "who", "which", "that", "to", "of", "in", "on",
  "with", "for", "from", "y", "o", "pero", "porque", "que", "cuando", "mientras", "quien", "de", "en", "con",
  "para", "por", "sin",
]);

const bare = (w: string) => w.toLowerCase().replace(/^[^a-z0-9\u00c0-\u024f]+|[^a-z0-9\u00c0-\u024f]+$/g, "");

/**
 * Lay a text out in at most `maxLines` lines of at most `maxChars`, choosing
 * the most natural break. Null when it doesn't fit (the cue must be split).
 */
export function breakLines(text: string, maxChars: number, maxLines = 2): string[] | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= maxChars) return [t];
  if (maxLines < 2) return null;
  const words = t.split(" ");
  let best: { lines: string[]; score: number } | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    if (a.length > maxChars || b.length > maxChars) continue;
    const last = words[i - 1], next = words[i];
    let score = Math.abs(a.length - b.length) / 4; // roughly even lines
    if (b.length < a.length) score -= 1;            // a slightly longer bottom line reads better, not a must
    if (/[.!?;:]$/.test(last)) score -= 16;         // after a sentence or clause end (preferred)
    else if (/,$/.test(last)) score -= 12;
    else if (BREAK_BEFORE.has(bare(next))) score -= 4;
    if (SMALL_WORDS.has(bare(last)) && !/[,.!?;:]$/.test(last)) score += 20; // stranded small word
    if (!best || score < best.score) best = { lines: [a, b], score };
  }
  return best?.lines ?? null;
}

/** Pieces of a text that each fit one subtitle: split at sentence ends, then clause ends, then words. */
export function splitForSubtitles(text: string, maxChars: number, maxLines = 2): string[] {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return [];
  if (breakLines(t, maxChars, maxLines)) return [t];
  for (const pattern of [/(?<=[.!?…])\s+/, /(?<=[,;:])\s+/, /\s+/]) {
    const parts = t.split(pattern);
    if (parts.length < 2) continue;
    // Join neighbours back while they still fit, so pieces stay as long as allowed.
    const out: string[] = [];
    for (const p of parts) {
      const joined = out.length ? `${out[out.length - 1]} ${p}` : p;
      if (out.length && breakLines(joined, maxChars, maxLines)) out[out.length - 1] = joined;
      else out.push(p);
    }
    if (out.every((p) => breakLines(p, maxChars, maxLines))) return out;
    if (pattern.source === "\\s+") return out; // a single word longer than a line: flagged later
    // Some piece is still too long: split those pieces further.
    return out.flatMap((p) => (breakLines(p, maxChars, maxLines) ? [p] : splitForSubtitles(p, maxChars, maxLines)));
  }
  return [t];
}

export interface TimedText { startMs: number; endMs: number; text: string }
export interface Subtitle { startMs: number; endMs: number; lines: string[] }
export type IssueKind = "too-fast" | "too-short" | "too-long" | "too-wide" | "too-many-lines";
export interface SubtitleIssue { index: number; startMs: number; kind: IssueKind; text: string; value: number; limit: number }

/** Characters counted for reading speed: everything shown, spaces and punctuation included. */
export const readingChars = (lines: string[]) => lines.join(" ").length;

/**
 * Shape timed texts into subtitles for a profile, then list what still
 * breaks it. Times in milliseconds of the video.
 */
export function shapeSubtitles(items: TimedText[], profile: SubtitleProfile, opts: { fps?: number | null; audience?: Audience } = {}):
  { subtitles: Subtitle[]; issues: SubtitleIssue[] } {
  const fps = opts.fps && opts.fps > 0 ? opts.fps : FALLBACK_FPS;
  const gapMs = Math.ceil((profile.minGapFrames * 1000) / fps);
  const cpsLimit = profile.cps[opts.audience ?? "adult"];

  // 1. Split long texts; each piece gets time in proportion to its length.
  const subs: Subtitle[] = [];
  for (const it of [...items].sort((a, b) => a.startMs - b.startMs)) {
    const pieces = splitForSubtitles(it.text, profile.maxCharsPerLine, profile.maxLines);
    const total = pieces.reduce((n, p) => n + p.length, 0) || 1;
    let at = it.startMs;
    pieces.forEach((p, i) => {
      const end = i === pieces.length - 1 ? it.endMs : Math.round(at + ((it.endMs - it.startMs) * p.length) / total);
      subs.push({ startMs: at, endMs: end, lines: breakLines(p, profile.maxCharsPerLine, profile.maxLines) ?? [p] });
      at = end;
    });
  }

  // 2. Re-time inside the gaps: keep the minimum gap, close short gaps, stretch short subtitles.
  for (let i = 0; i < subs.length; i++) {
    const s = subs[i], next = subs[i + 1];
    if (next) {
      const gap = next.startMs - s.endMs;
      if (gap < gapMs || gap < profile.closeGapsUnderMs) s.endMs = Math.max(s.startMs + 1, next.startMs - gapMs);
    }
    const room = next ? next.startMs - gapMs : Infinity;
    if (s.endMs - s.startMs < profile.minDurationMs) s.endMs = Math.max(s.endMs, Math.min(s.startMs + profile.minDurationMs, room));
  }

  // 3. What still breaks the spec, for a person to decide.
  const issues: SubtitleIssue[] = [];
  subs.forEach((s, index) => {
    const text = s.lines.join(" ");
    const dur = s.endMs - s.startMs;
    const add = (kind: IssueKind, value: number, limit: number) => issues.push({ index, startMs: s.startMs, kind, text, value, limit });
    const widest = Math.max(...s.lines.map((l) => l.length));
    if (s.lines.length > profile.maxLines) add("too-many-lines", s.lines.length, profile.maxLines);
    if (widest > profile.maxCharsPerLine) add("too-wide", widest, profile.maxCharsPerLine);
    if (dur > profile.maxDurationMs) add("too-long", dur, profile.maxDurationMs);
    // Too short is the cause when both apply: one issue per subtitle for timing.
    if (dur < profile.minDurationMs) { add("too-short", dur, profile.minDurationMs); return; }
    const cps = readingChars(s.lines) / (dur / 1000);
    if (cps > cpsLimit) add("too-fast", Math.round(cps * 10) / 10, cpsLimit);
  });
  return { subtitles: subs, issues };
}

export function buildSubtitleSrt(subs: Subtitle[], at: (ms: number) => number = (ms) => ms): string {
  return subs.map((s, i) => `${i + 1}\n${formatSrtTime(at(s.startMs))} --> ${formatSrtTime(at(s.endMs))}\n${s.lines.join("\n")}\n`).join("\n");
}
