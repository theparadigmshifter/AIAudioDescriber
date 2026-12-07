/**
 * Chapters for the podcast "audio movie" (Publish pack, roadmap: Described
 * Classics, Phase 0). A chapter starts roughly every CHAPTER_EVERY_MS, moved to
 * the nearest scene cut when one is close, and is named after the first
 * description heard in it (its first sentence, shortened for the list only:
 * the script's text is never changed).
 */
export const CHAPTER_EVERY_MS = 8 * 60_000;
/** How far a chapter start may move to land on a scene cut. */
export const CHAPTER_SNAP_MS = 90_000;
const TITLE_MAX = 60;

export interface Chapter { startMs: number; endMs: number; title: string }

export function chapterTitle(text: string): string {
  const t = text.trim();
  const first = (t.match(/^[\s\S]*?[.!?](?=\s|$)/) ?? [t])[0];
  if (first.length <= TITLE_MAX) return first;
  const cut = first.slice(0, TITLE_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 20 ? cut.slice(0, space) : cut).replace(/[,;:]$/, "")}…`;
}

/**
 * Chapters of the film part, in programme time (0 = the film's first frame).
 * `lines` are the description lines heard, `cutsMs` the scene cuts found by
 * the moments detector (may be empty).
 */
export function filmChapters(
  lines: Array<{ startMs: number; description: string }>,
  cutsMs: number[],
  durationMs: number,
  labels: { part: (n: number) => string } = { part: (n) => `Part ${n}` },
  everyMs = CHAPTER_EVERY_MS,
): Chapter[] {
  if (durationMs <= 0) return [];
  const starts = [0];
  // The last chapter lasts at least a quarter of the usual length.
  for (let target = everyMs; target <= durationMs - everyMs / 4; target += everyMs) {
    const near = cutsMs
      .filter((c) => Math.abs(c - target) <= CHAPTER_SNAP_MS && c > starts[starts.length - 1] + everyMs / 2)
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
    starts.push(Math.round(near ?? target));
  }
  const heard = lines.filter((l) => l.description.trim()).sort((a, b) => a.startMs - b.startMs);
  return starts.map((startMs, i) => {
    const endMs = starts[i + 1] ?? durationMs;
    const first = heard.find((l) => l.startMs >= startMs && l.startMs < endMs);
    return { startMs, endMs, title: first ? chapterTitle(first.description) : labels.part(i + 1) };
  });
}

/** FFmpeg's metadata file (chapters and title), with its special characters escaped. */
export function ffMetadata(title: string, chapters: Chapter[]): string {
  const esc = (s: string) => s.replace(/[\\=;#\n]/g, (c) => (c === "\n" ? " " : `\\${c}`));
  const out = [";FFMETADATA1", `title=${esc(title)}`];
  for (const c of chapters) {
    out.push("[CHAPTER]", "TIMEBASE=1/1000", `START=${Math.round(c.startMs)}`, `END=${Math.round(c.endMs)}`, `title=${esc(c.title)}`);
  }
  return out.join("\n") + "\n";
}

/** "1:02:03" or "2:03": how YouTube and podcast apps read chapter times. */
export function chapterClock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
