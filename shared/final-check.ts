/**
 * The final export check (roadmap H2 item 2): what still stands between a
 * project and a Final export. Working exports stay free and are named DRAFT;
 * a Final export needs this check to pass.
 *
 * Rules (owner decisions, Dec 6, 2026):
 * - Every description with words is approved or locked (text exports), and
 *   locked with its take (audio exports: the final mix uses locked takes only).
 * - Every line fits its time: the take's real length when there is one, else
 *   the speaking-rate estimate.
 * - No open review comments.
 * - A line that runs into dialogue is a warning, never a block.
 * - No description starts before the lead-in (LEAD_IN_MS), so its voice isn't
 *   clipped when a player starts (audio exports; owner, Dec 6, 2026).
 * - Empty description slots (gaps nobody wrote for) are not lines; they are skipped.
 * Times are milliseconds from the video's first frame.
 */
import { asLineStatus } from "./line-review";
import { lineFit, type TimedRow } from "./retime";
import { LEAD_IN_MS } from "./constants";
import type { QcFinding, TakeQc } from "./audio-qc";

export interface CheckRow extends TimedRow {
  lockedTakeId?: number | null;
}

/** What the server knows about each line's audio and comments. */
export interface CheckFacts {
  /** The locked take, by line id (missing: no locked take, or it was deleted). */
  lockedTakes: Record<number, { id: number; durationMs: number | null }>;
  /** Length of the take a line would use now (locked, else newest of its words), by line id. */
  takeMs: Record<number, number | null>;
  /** Open comments, by line id. */
  openComments: Record<number, number>;
  /** The project's name, to look for a line that reads the film's main title. */
  title?: string;
  /** Audio QC of the take each line uses (shared/audio-qc.ts), by line id; missing: not checked. */
  takeQc?: Record<number, TakeQc | null>;
}

export type CheckCode =
  | "no_lines" | "not_approved" | "not_locked" | "take_missing" | "too_long" | "open_comments" | "runs_into_dialogue" | "starts_too_early" | "title_not_read"
  | "audio_dropout" | "audio_click" | "audio_clipping" | "audio_quiet";

export interface CheckItem {
  code: CheckCode;
  /** The line it is about (null for the whole project). */
  segmentId: number | null;
  startMs: number | null;
  /** block: stops a Final export. warn: shown, never stops one. */
  severity: "block" | "warn";
  /** True when it only stops audio exports (voice-over, described audio). */
  audioOnly: boolean;
  /** Plain words for the checklist (English; the editor translates by code). */
  message: string;
  /** Numbers the message uses (seconds, counts), for translation. */
  values?: Record<string, string | number>;
}

export interface FinalCheck {
  /** Description lines with words. */
  lines: number;
  /** Ready for Final text exports (script, SRT, WebVTT, project zip). */
  readyText: boolean;
  /** Ready for Final audio exports (voice-over zip, described audio, AD voice-over). */
  readyAudio: boolean;
  items: CheckItem[];
}

const s1 = (ms: number) => (Math.abs(ms) / 1000).toFixed(1);

export function finalCheck(rows: CheckRow[], facts: CheckFacts): FinalCheck {
  const items: CheckItem[] = [];
  const lines = rows.filter((r) => r.type === "ad" && (r.description ?? "").trim()).sort((a, b) => a.startMs - b.startMs);
  if (!lines.length) {
    items.push({ code: "no_lines", segmentId: null, startMs: null, severity: "block", audioOnly: false, message: "No description line has words yet." });
  }
  for (const r of lines) {
    const at = { segmentId: r.id, startMs: r.startMs };
    const status = asLineStatus(r.reviewStatus);
    if (status === "draft" || status === "needs_review") {
      items.push({ ...at, code: "not_approved", severity: "block", audioOnly: false,
        message: status === "draft" ? "Still a draft: approve or lock it." : "Needs review: approve or lock it." });
    } else if (status === "approved") {
      items.push({ ...at, code: "not_locked", severity: "block", audioOnly: true, message: "Approved, but its take isn't locked: listen, then lock it." });
    } else if (!facts.lockedTakes[r.id]) {
      items.push({ ...at, code: "take_missing", severity: "block", audioOnly: true, message: "Locked, but its take is gone: unlock, listen, and lock it again." });
    }
    if (r.startMs < LEAD_IN_MS) {
      items.push({ ...at, code: "starts_too_early", severity: "block", audioOnly: true,
        message: `Starts in the first ${s1(LEAD_IN_MS)} s: move it later so its voice isn't cut off on play.`, values: { s: s1(LEAD_IN_MS) } });
    }
    const fit = lineFit(r, rows, facts.takeMs[r.id] ?? null);
    if (fit.spareMs !== null && fit.spareMs < 0) {
      items.push({ ...at, code: "too_long", severity: "block", audioOnly: false,
        message: fit.measured ? `Its take is ${s1(fit.spareMs)} s longer than its time.` : `About ${s1(fit.spareMs)} s too long for its time (estimated).`,
        values: { s: s1(fit.spareMs), measured: fit.measured ? 1 : 0 } });
    }
    const open = facts.openComments[r.id] ?? 0;
    if (open > 0) {
      items.push({ ...at, code: "open_comments", severity: "block", audioOnly: false,
        message: open === 1 ? "1 open comment: resolve it." : `${open} open comments: resolve them.`, values: { n: open } });
    }
    for (const f of facts.takeQc?.[r.id]?.findings ?? []) items.push(qcItem(r, f));
    if (fit.overlapsDialogueMs > 0) {
      items.push({ ...at, code: "runs_into_dialogue", severity: "warn", audioOnly: false,
        message: `Runs into dialogue by ${s1(fit.overlapsDialogueMs)} s.`, values: { s: s1(fit.overlapsDialogueMs) } });
    }
  }
  const name = filmTitle(facts.title ?? "");
  if (lines.length && name && !lines.some((r) => readsTitle(r.description ?? "", name))) {
    items.push({ code: "title_not_read", segmentId: null, startMs: null, severity: "warn", audioOnly: false,
      message: `No description reads the film's title. If it appears on screen, add a line that reads it (for example: "${name.toUpperCase()}.").`,
      values: { title: name.toUpperCase() } });
  }
  const blocks = items.filter((i) => i.severity === "block");
  return {
    lines: lines.length,
    readyText: !blocks.some((i) => !i.audioOnly),
    readyAudio: blocks.length === 0,
    items,
  };
}

/**
 * Audio QC findings are warnings: a person listens and decides (the check
 * never changes audio). The time points into the line, where the take plays.
 */
function qcItem(r: CheckRow, f: QcFinding): CheckItem {
  const at = { segmentId: r.id, startMs: r.startMs + f.atMs, severity: "warn" as const, audioOnly: true };
  const into = s1(f.atMs);
  switch (f.kind) {
    case "dropout":
      return { ...at, code: "audio_dropout", message: `Its take drops out ${into} s in (${s1(f.ms ?? 0)} s of silence): listen, and make a new take if you hear a gap.`, values: { at: into, s: s1(f.ms ?? 0) } };
    case "click":
      return { ...at, code: "audio_click", message: `Its take has a click or skip ${into} s in: listen, and make a new take if you hear it.`, values: { at: into } };
    case "clipping":
      return { ...at, code: "audio_clipping", message: `Its take is distorted (clipping) ${into} s in: listen, and make a new take if it sounds harsh.`, values: { at: into } };
    case "quiet":
      return { ...at, startMs: r.startMs, code: "audio_quiet", message: `Its take is much quieter than a normal take (${f.db ?? "?"} dB): listen, and make a new take if it's hard to hear.`, values: { db: f.db ?? "?" } };
  }
}

/** A working (not final) export's file name: "DRAFT" before the extension (names have one extension only). */
export function draftName(name: string): string {
  const m = /^(.+)(\.[A-Za-z0-9]{1,5})$/.exec(name);
  return m ? `${m[1]} - DRAFT${m[2]}` : `${name} - DRAFT`;
}

/** Whether the audio in a built file still matches the script (same lines, times, words and locked takes). */
export function audioKey(rows: CheckRow[]): string {
  return rows
    .filter((r) => r.type === "ad" && (r.description ?? "").trim())
    .sort((a, b) => a.startMs - b.startMs)
    .map((r) => [r.id, r.startMs, r.endMs, asLineStatus(r.reviewStatus), r.lockedTakeId ?? "", r.description ?? ""].join("|"))
    .join("\n");
}

/**
 * The film's name from the project's name: no file extension, nothing in
 * brackets ("(demo)"), underscores as spaces. Empty when nothing is left.
 */
export function filmTitle(projectName: string): string {
  return projectName.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[([][^)\]]*[)\]]/g, " ").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Main titles are read aloud (Netflix AD Style Guide: on-screen text). A line
 * counts as reading the title when it says "title" (or "título"), has the
 * name in capitals as on a title card, or is just the name.
 */
export function readsTitle(text: string, name: string): boolean {
  if (/\btitle\b|título/i.test(text)) return true;
  if (/[a-z]/i.test(name) && name !== name.toUpperCase() && text.includes(name.toUpperCase())) return true;
  const bare = (x: string) => x.toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]+/g, " ").trim();
  return bare(text) === bare(name);
}
