/**
 * Shorts for the publish pack (owner, Dec 7, 2026): 3 vertical clips of
 * 30-60 s from a finished project, each starting and ending on a scene cut,
 * chosen for the most description, with the description sound and the
 * subtitles burned in ("what a blind viewer hears"). Framing: the whole
 * picture in the middle on a blurred copy of itself; 720×1280.
 */
import type { Cue } from "./captions";

export const SHORT_COUNT = 3;
export const SHORT_MIN_MS = 30_000;
export const SHORT_MAX_MS = 60_000;
/** A short starts this much before its first description, so the scene can set in. */
export const SHORT_LEAD_MS = 1_500;
/** How far a start or end may move to land on a scene cut. */
const SNAP_MS = 4_000;
/** Shorts this close together would repeat each other. */
const MIN_APART_MS = 5_000;
export const SHORT_WIDTH = 720;
export const SHORT_HEIGHT = 1280;

export interface ShortClip { startMs: number; endMs: number; adMs: number }

const nearestCut = (cuts: number[], ms: number, lo: number, hi: number): number | null => {
  let best: number | null = null;
  for (const c of cuts) if (c >= lo && c <= hi && (best === null || Math.abs(c - ms) < Math.abs(best - ms))) best = c;
  return best;
};

/** Milliseconds of description heard between a and b. */
function adWithin(lines: { startMs: number; endMs: number }[], a: number, b: number): number {
  let ms = 0;
  for (const l of lines) ms += Math.max(0, Math.min(b, l.endMs) - Math.max(a, l.startMs));
  return ms;
}

/**
 * Up to 3 non-overlapping clips, in film order. Candidates start just before
 * each description (on a nearby cut when there is one) and end on a cut
 * between 30 and 60 s later (else at 45 s); the ones with the most
 * description heard win. A film shorter than 30 s has none.
 */
export function pickShorts(adLines: { startMs: number; endMs: number }[], cutsMs: number[], filmMs: number, count = SHORT_COUNT): ShortClip[] {
  if (filmMs < SHORT_MIN_MS) return [];
  const lines = adLines.filter((l) => l.endMs > l.startMs).sort((a, b) => a.startMs - b.startMs);
  const cuts = [...cutsMs].sort((a, b) => a - b);
  const candidates: ShortClip[] = [];
  for (const l of lines) {
    const want = Math.max(0, l.startMs - SHORT_LEAD_MS);
    let start = nearestCut(cuts, want, Math.max(0, want - SNAP_MS), l.startMs) ?? want;
    start = Math.min(start, filmMs - SHORT_MIN_MS);
    const ends = cuts.filter((c) => c >= start + SHORT_MIN_MS && c <= start + SHORT_MAX_MS);
    // Of the cuts in range, the one with the most description, the shorter on a tie.
    let end = ends.length
      ? ends.reduce((best, c) => (adWithin(lines, start, c) > adWithin(lines, start, best) ? c : best), ends[0])
      : Math.min(filmMs, start + 45_000);
    if (end - start < SHORT_MIN_MS) end = Math.min(filmMs, start + SHORT_MIN_MS);
    candidates.push({ startMs: Math.round(start), endMs: Math.round(end), adMs: adWithin(lines, start, end) });
  }
  candidates.sort((a, b) => b.adMs - a.adMs || a.startMs - b.startMs);
  const chosen: ShortClip[] = [];
  for (const c of candidates) {
    if (c.adMs <= 0 || chosen.length >= count) continue;
    if (chosen.some((o) => c.startMs < o.endMs + MIN_APART_MS && o.startMs < c.endMs + MIN_APART_MS)) continue;
    chosen.push(c);
  }
  return chosen.sort((a, b) => a.startMs - b.startMs);
}

/** Text as ASS wants it: no override braces, backslashes kept literal, new lines as \N. */
export function assText(text: string): string {
  return text.replace(/\\/g, "\\​").replace(/[{}]/g, (c) => (c === "{" ? "(" : ")")).replace(/\r?\n/g, "\\N");
}

const assClock = (ms: number) => {
  const cs = Math.max(0, Math.round(ms / 10));
  const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, s = Math.floor(cs / 100) % 60, c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
};

/**
 * The burned-in subtitles of one short (ASS, the format FFmpeg's libass
 * draws): the film's title at the top, then each cue in the clip, in clip
 * time, under the picture. Descriptions keep their [brackets] and are
 * yellow, dialogue is white, as in the app's player. Words are never changed.
 */
export function buildShortAss(cues: Cue[], clip: { startMs: number; endMs: number }, title: string): string {
  const len = clip.endMs - clip.startMs;
  const events = cues
    .filter((c) => c.endMs > clip.startMs && c.startMs < clip.endMs)
    .map((c) => {
      const a = Math.max(0, c.startMs - clip.startMs), b = Math.min(len, c.endMs - clip.startMs);
      return `Dialogue: 0,${assClock(a)},${assClock(b)},${c.kind === "ad" ? "AD" : "Speech"},,0,0,0,,${assText(c.text)}`;
    });
  const head = title.trim() ? [`Dialogue: 0,${assClock(0)},${assClock(len)},Title,,0,0,0,,${assText(title.trim())}`] : [];
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${SHORT_WIDTH}`,
    `PlayResY: ${SHORT_HEIGHT}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    // Colours are &HAABBGGRR. Bottom subtitles sit in the blurred band under the picture.
    "Style: Speech,DejaVu Sans,40,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,1,2,48,48,230,1",
    "Style: AD,DejaVu Sans,40,&H0000E6FF,&H0000E6FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,1,2,48,48,230,1",
    "Style: Title,DejaVu Sans,44,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,1,8,48,48,170,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...head,
    ...events,
    "",
  ].join("\n");
}
