/**
 * SCC broadcast captions (roadmap S5, owner's go Dec 7, 2026): CEA-608
 * pop-on captions in the Scenarist SCC file that broadcasters and caption
 * embedders (e.g. a delivery system that muxes captions into MXF/MOV) take.
 *
 * - Timecode is 29.97 drop-frame, as broadcast SCC expects.
 * - 32 characters a row; lines sit on the bottom rows, centred.
 * - Each caption is loaded off screen, then shown on its start frame
 *   (End Of Caption), and cleared on its end frame. Loading takes one frame
 *   per two bytes, so a caption that follows another too closely starts a
 *   few frames late: the check reports it.
 * - Spanish letters: á é í ó ú ñ Ñ ç are in the basic set; ¿ is a special
 *   character; ¡ and capitals Á É Ó Ú Ü (and more) are extended characters,
 *   sent after a plain fallback letter for older decoders.
 * - Words are never changed silently: anything SCC can't show is listed in
 *   the report (typographic quotes become straight ones, other characters
 *   are dropped).
 * Data channel 1 (CC1) or 2 (CC2), both in field 1, which is what an SCC
 * file holds. CC3/CC4 live in field 2: ask the embedding tool to map them.
 */
import type { Issue, Report } from "./rules/core";
import { makeReport } from "./rules/core";
import type { SubtitleProfile, Subtitle } from "./subtitle-spec";

/** Broadcast caption limits (CEA-608 screen: 32 columns; two rows is the house norm). */
export const CEA608: SubtitleProfile = {
  id: "cea608",
  name: "Broadcast captions (CEA-608 / SCC)",
  maxCharsPerLine: 32,
  maxLines: 2,
  cps: { adult: 20, children: 17 },
  minDurationMs: 1000,
  maxDurationMs: 7000,
  minGapFrames: 2,
  closeGapsUnderMs: 500,
};

export type SccChannel = 1 | 2;
const FPS = 30000 / 1001;

/** Odd parity on the top bit, as 608 bytes are sent. */
export function parity(b: number): number {
  let n = 0;
  for (let x = b & 0x7f; x; x >>= 1) n += x & 1;
  return n % 2 === 0 ? (b & 0x7f) | 0x80 : b & 0x7f;
}
const hex = (a: number, b: number) => parity(a).toString(16).padStart(2, "0") + parity(b).toString(16).padStart(2, "0");

/** Basic characters that differ from ASCII. */
const BASIC_SWAP: Record<string, number> = { "á": 0x2a, "é": 0x5c, "í": 0x5e, "ó": 0x5f, "ú": 0x60, "ç": 0x7b, "÷": 0x7c, "Ñ": 0x7d, "ñ": 0x7e, "█": 0x7f };
/** ASCII codes that mean something else in 608 (sent as extended characters instead). */
const BASIC_TAKEN = new Set(["*", "\\", "^", "_", "`", "{", "|", "}", "~"]);
/** Special characters: first byte 0x11 (channel 1). */
const SPECIAL: Record<string, number> = { "®": 0x30, "°": 0x31, "½": 0x32, "¿": 0x33, "™": 0x34, "¢": 0x35, "£": 0x36, "♪": 0x37, "à": 0x38, "è": 0x3a, "â": 0x3b, "ê": 0x3c, "î": 0x3d, "ô": 0x3e, "û": 0x3f };
/** Extended characters: [first byte (channel 1), second byte, plain fallback]. */
const EXTENDED: Record<string, [number, number, string]> = {
  "Á": [0x12, 0x20, "A"], "É": [0x12, 0x21, "E"], "Ó": [0x12, 0x22, "O"], "Ú": [0x12, 0x23, "U"], "Ü": [0x12, 0x24, "U"], "ü": [0x12, 0x25, "u"],
  "¡": [0x12, 0x27, "!"], "*": [0x12, 0x28, "'"], "—": [0x12, 0x2a, "-"], "©": [0x12, 0x2b, "c"], "•": [0x12, 0x2d, "."],
  "À": [0x12, 0x30, "A"], "Â": [0x12, 0x31, "A"], "Ç": [0x12, 0x32, "C"], "È": [0x12, 0x33, "E"], "Ê": [0x12, 0x34, "E"], "Ë": [0x12, 0x35, "E"],
  "ë": [0x12, 0x36, "e"], "Î": [0x12, 0x37, "I"], "Ï": [0x12, 0x38, "I"], "ï": [0x12, 0x39, "i"], "Ô": [0x12, 0x3a, "O"], "Ù": [0x12, 0x3b, "U"],
  "ù": [0x12, 0x3c, "u"], "Û": [0x12, 0x3d, "U"], "«": [0x12, 0x3e, "\""], "»": [0x12, 0x3f, "\""],
  "Ã": [0x13, 0x20, "A"], "ã": [0x13, 0x21, "a"], "Í": [0x13, 0x22, "I"], "Ì": [0x13, 0x23, "I"], "ì": [0x13, 0x24, "i"], "Ò": [0x13, 0x25, "O"],
  "ò": [0x13, 0x26, "o"], "Õ": [0x13, 0x27, "O"], "õ": [0x13, 0x28, "o"], "{": [0x13, 0x29, "("], "}": [0x13, 0x2a, ")"], "\\": [0x13, 0x2b, "/"],
  "^": [0x13, 0x2c, "'"], "_": [0x13, 0x2d, "-"], "|": [0x13, 0x2e, "!"], "~": [0x13, 0x2f, "-"], "Ä": [0x13, 0x30, "A"], "ä": [0x13, 0x31, "a"],
  "Ö": [0x13, 0x32, "O"], "ö": [0x13, 0x33, "o"], "ß": [0x13, 0x34, "s"], "Å": [0x13, 0x38, "A"], "å": [0x13, 0x39, "a"], "Ø": [0x13, 0x3a, "O"], "ø": [0x13, 0x3b, "o"],
};
/** Typographic characters SCC has no code for, and what is sent instead (reported). */
const PLAIN: Record<string, string> = { "‘": "'", "’": "'", "“": "\"", "”": "\"", "–": "-", "…": "...", " ": " " };

export interface SccLineResult { words: string[]; changed: string[]; dropped: string[] }

/** One row of text as 608 words (two bytes each). */
export function encodeRow(text: string, channel: SccChannel = 1): SccLineResult {
  const add = channel === 2 ? 0x08 : 0;
  const words: string[] = [], changed: string[] = [], dropped: string[] = [];
  let pending: number | null = null;
  const byte = (b: number) => { if (pending === null) pending = b; else { words.push(hex(pending, b)); pending = null; } };
  const flush = () => { if (pending !== null) { words.push(hex(pending, 0x00)); pending = null; } };
  for (const raw of Array.from(text.normalize("NFC"))) {
    let ch = raw;
    if (PLAIN[ch] !== undefined) { changed.push(`${ch} → ${PLAIN[ch]}`); for (const c of PLAIN[ch]) byte(c.charCodeAt(0)); continue; }
    if (BASIC_SWAP[ch] !== undefined) { byte(BASIC_SWAP[ch]); continue; }
    if (SPECIAL[ch] !== undefined) { flush(); words.push(hex(0x11 + add, SPECIAL[ch]), hex(0x11 + add, SPECIAL[ch])); continue; }
    if (EXTENDED[ch]) {
      const [a, b, fallback] = EXTENDED[ch];
      byte(fallback.charCodeAt(0)); flush();
      words.push(hex(a + add, b), hex(a + add, b));
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code < 0x7f && !BASIC_TAKEN.has(ch)) { byte(code); continue; }
    dropped.push(ch);
  }
  flush();
  return { words, changed, dropped };
}

/** Preamble address code: row 1-15, starting column (rounded down to a multiple of 4; the rest by tab offset). */
const ROW_PAC: Record<number, [number, number]> = {
  1: [0x11, 0x40], 2: [0x11, 0x60], 3: [0x12, 0x40], 4: [0x12, 0x60], 5: [0x15, 0x40], 6: [0x15, 0x60], 7: [0x16, 0x40], 8: [0x16, 0x60],
  9: [0x17, 0x40], 10: [0x17, 0x60], 11: [0x10, 0x40], 12: [0x13, 0x40], 13: [0x13, 0x60], 14: [0x14, 0x40], 15: [0x14, 0x60],
};
export function pac(row: number, column: number, channel: SccChannel = 1): string[] {
  const add = channel === 2 ? 0x08 : 0;
  const [a, base] = ROW_PAC[row];
  const indent = Math.min(28, Math.floor(column / 4) * 4);
  const code = hex(a + add, base + 0x10 + (indent / 4) * 2);
  const out = [code, code];
  const tab = column - indent;
  if (tab > 0) { const t = hex(0x17 + add, 0x20 + tab); out.push(t, t); }
  return out;
}

const ctrl = (second: number, channel: SccChannel) => { const c = hex(0x14 + (channel === 2 ? 0x08 : 0), second); return [c, c]; };

/** Frame count (29.97) as drop-frame timecode "HH:MM:SS;FF". */
export function dropFrameTimecode(frame: number): string {
  const f = Math.max(0, Math.round(frame));
  const per10 = 17982, perMin = 1798;
  const tens = Math.floor(f / per10), rest = f % per10;
  const extra = rest < 2 ? 0 : 2 * Math.floor((rest - 2) / perMin);
  const n = f + 18 * tens + extra;
  const two = (x: number) => String(x).padStart(2, "0");
  return `${two(Math.floor(n / 108000) % 24)}:${two(Math.floor(n / 1800) % 60)}:${two(Math.floor(n / 30) % 60)};${two(n % 30)}`;
}
export const msToFrame = (ms: number) => Math.round((ms * FPS) / 1000);

export interface SccOptions { channel?: SccChannel; /** Moves video ms onto the delivery clock (project timecode or zero). */ at?: (ms: number) => number }

/** Subtitles (already shaped to 32 characters and 2 lines) as an SCC file, plus what the 608 check found. */
export function buildScc(subs: Subtitle[], opts: SccOptions = {}): { content: string; report: Report } {
  const channel = opts.channel ?? 1;
  const at = opts.at ?? ((ms: number) => ms);
  const issues: Issue[] = [];
  const issue = (rule: string, severity: "block" | "warn", startMs: number, index: number, message: string, values?: Record<string, string | number>) =>
    issues.push({ rule, domain: "broadcast-captions", severity, startMs, ref: { index }, message, ...(values ? { values } : {}) });
  const lines: string[] = ["Scenario_V1.0", ""];
  let busyUntil = -1; // last frame already used by data
  subs.forEach((s, i) => {
    const rows = s.lines.slice(0, 4);
    if (s.lines.length > 4) issue("too-many-rows", "block", s.startMs, i + 1, `${s.lines.length} rows; broadcast captions show at most 4.`);
    const data: string[] = [...ctrl(0x2e, channel), ...ctrl(0x20, channel)];
    rows.forEach((text, r) => {
      const row = 15 - (rows.length - 1 - r);
      const len = Array.from(text).length;
      if (len > 32) issue("too-wide", "block", s.startMs, i + 1, `A row has ${len} characters; broadcast captions fit 32.`, { value: len, limit: 32 });
      const col = Math.max(0, Math.floor((32 - Math.min(32, len)) / 2));
      const enc = encodeRow(text, channel);
      if (enc.changed.length) issue("char-changed", "warn", s.startMs, i + 1, `Sent as plain characters for SCC: ${Array.from(new Set(enc.changed)).join(", ")}.`);
      if (enc.dropped.length) issue("char-dropped", "warn", s.startMs, i + 1, `SCC can't show: ${Array.from(new Set(enc.dropped)).join(" ")} (left out).`);
      data.push(...pac(row, col, channel), ...enc.words);
    });
    const show = msToFrame(at(s.startMs));
    // EOC lands on the start frame: data before it takes one frame per word.
    let loadAt = show - data.length;
    if (loadAt <= busyUntil) {
      const late = busyUntil + 1 - loadAt;
      loadAt += late;
      issue("starts-late", "warn", s.startMs, i + 1, `Shows ${late} frame${late === 1 ? "" : "s"} late: not enough time to load it after the previous caption.`, { frames: late });
    }
    data.push(...ctrl(0x2f, channel));
    lines.push(`${dropFrameTimecode(loadAt)}\t${data.join(" ")}`, "");
    busyUntil = loadAt + data.length - 1;
    const hide = Math.max(msToFrame(at(s.endMs)), busyUntil + 1);
    const next = subs[i + 1];
    // Clear the screen unless the next caption replaces it before then.
    const nextLoad = next ? msToFrame(at(next.startMs)) - 1 : Infinity;
    if (hide < nextLoad - 4) {
      const clear = ctrl(0x2c, channel);
      lines.push(`${dropFrameTimecode(hide)}\t${clear.join(" ")}`, "");
      busyUntil = hide + clear.length - 1;
    }
  });
  return { content: lines.join("\n"), report: makeReport(CEA608.id, "broadcast-captions", issues) };
}

// ---------------------------------------------------------------------------
// Reading SCC (roadmap S5, second half): an SCC file brought in as a timed
// script, e.g. the subtitling team's broadcast captions. Pop-on captions are
// read exactly (shown on End Of Caption, gone on Erase Displayed Memory or
// the next caption); roll-up and paint-on lines become one line each. The
// words are kept as broadcast: special and extended characters (¿ ¡ Á ...)
// come back as the letters they stand for.

const BASIC_BACK: Record<number, string> = Object.fromEntries(Object.entries(BASIC_SWAP).map(([ch, b]) => [b, ch]));
const SPECIAL_BACK: Record<number, string> = Object.fromEntries(Object.entries(SPECIAL).map(([ch, b]) => [b, ch]));
const EXTENDED_BACK: Record<string, string> = Object.fromEntries(Object.entries(EXTENDED).map(([ch, [a, b]]) => [`${a}:${b}`, ch]));
const PAC_ROW: Record<string, number> = Object.fromEntries(Object.entries(ROW_PAC).map(([row, [a, b]]) => [`${a}:${b}`, Number(row)]));

/** A caption read from an SCC file, on the file's own frame count. */
export interface SccCue { startFrame: number; endFrame: number; rows: string[] }

/** "01:00:00;00" (drop-frame) or "01:00:00:00" as a frame count. */
export function sccFrame(tc: string): number | null {
  const m = tc.match(/^(\d{2}):(\d{2}):(\d{2})([:;.,])(\d{2})$/);
  if (!m) return null;
  const [h, mi, s, f] = [+m[1], +m[2], +m[3], +m[5]];
  const nominal = (h * 3600 + mi * 60 + s) * 30 + f;
  if (m[4] !== ";" && m[4] !== ",") return nominal;
  const minutes = h * 60 + mi;
  return nominal - 2 * (minutes - Math.floor(minutes / 10));
}

/** A non-drop frame count as "HH:MM:SS,mmm" (milliseconds), at 29.97 frames a second. */
const ndfAsMs = (frame: number) => {
  const ms = Math.round((frame * 1001) / 30);
  const two = (x: number) => String(x).padStart(2, "0");
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, "0")}`;
};

interface Channel {
  mode: "pop" | "roll" | "paint";
  row: number;
  hidden: Map<number, string>;
  shown: { rows: Map<number, string>; start: number } | null;
  roll: { text: string; start: number } | null;
  cues: SccCue[];
}

const rowsOf = (m: Map<number, string>) => Array.from(m.entries()).sort((a, b) => a[0] - b[0]).map(([, t]) => t.replace(/\s+/g, " ").trim()).filter(Boolean);

/** Every caption in an SCC file, per data channel (CC1, CC2), plus whether its timecode is drop-frame. */
export function readScc(content: string): { channels: Record<SccChannel, SccCue[]>; dropFrame: boolean } {
  const ch: Record<SccChannel, Channel> = {
    1: { mode: "pop", row: 15, hidden: new Map(), shown: null, roll: null, cues: [] },
    2: { mode: "pop", row: 15, hidden: new Map(), shown: null, roll: null, cues: [] },
  };
  let dropFrame = false;
  let active: SccChannel = 1;
  let prevCtrl = "";
  let lastFrame = 0;
  const endShown = (c: Channel, at: number) => {
    if (c.shown) {
      const rows = rowsOf(c.shown.rows);
      if (rows.length) c.cues.push({ startFrame: c.shown.start, endFrame: Math.max(at, c.shown.start + 1), rows });
    }
    c.shown = null;
  };
  const endRoll = (c: Channel, at: number) => {
    const t = c.roll?.text.replace(/\s+/g, " ").trim();
    if (c.roll && t) c.cues.push({ startFrame: c.roll.start, endFrame: Math.max(at, c.roll.start + 1), rows: [t] });
    c.roll = null;
  };
  const write = (c: Channel, text: string, at: number, replaceLast = false) => {
    const edit = (s: string) => (replaceLast ? s.slice(0, -1) : s) + text;
    if (c.mode === "pop") { c.hidden.set(c.row, edit(c.hidden.get(c.row) ?? "")); return; }
    if (c.mode === "paint") {
      if (!c.shown) c.shown = { rows: new Map(), start: at };
      c.shown.rows.set(c.row, edit(c.shown.rows.get(c.row) ?? ""));
      return;
    }
    if (!c.roll) c.roll = { text: "", start: at };
    c.roll.text = edit(c.roll.text);
  };

  for (const line of content.replace(/^﻿/, "").split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{2}:\d{2}:\d{2}[:;.,]\d{2})\s+(.+)$/);
    if (!m) continue;
    if (/[;,]/.test(m[1])) dropFrame = true;
    const first = sccFrame(m[1]);
    if (first === null) continue;
    m[2].trim().split(/\s+/).forEach((word, k) => {
      if (!/^[0-9a-fA-F]{4}$/.test(word)) return;
      const at = first + k;
      lastFrame = Math.max(lastFrame, at);
      const a = parseInt(word.slice(0, 2), 16) & 0x7f, b = parseInt(word.slice(2), 16) & 0x7f;
      if (a >= 0x10 && a <= 0x1f) {
        // Control codes are sent twice: the repeat is ignored.
        if (word.toLowerCase() === prevCtrl) { prevCtrl = ""; return; }
        prevCtrl = word.toLowerCase();
        active = a >= 0x18 ? 2 : 1;
        const c = ch[active];
        const base = a & 0xf7;
        if ((base === 0x14 || base === 0x15) && b >= 0x20 && b <= 0x2f) {
          switch (b) {
            case 0x20: c.mode = "pop"; break;
            case 0x25: case 0x26: case 0x27: if (c.mode !== "roll") endShown(c, at); c.mode = "roll"; break;
            case 0x29: c.mode = "paint"; break;
            case 0x21: write(c, "", at, true); break;
            case 0x2c: endShown(c, at); endRoll(c, at); break;
            case 0x2d: endRoll(c, at); break;
            case 0x2e: c.hidden.clear(); break;
            case 0x2f: endShown(c, at); c.shown = { rows: new Map(c.hidden), start: at }; c.hidden.clear(); break;
          }
          return;
        }
        if (base === 0x17 && b >= 0x21 && b <= 0x23) return; // tab offset
        if (b >= 0x40) {
          const row = PAC_ROW[`${base}:${b >= 0x60 ? 0x60 : 0x40}`];
          if (row) {
            if (c.mode === "roll" && c.roll && row !== c.row) write(c, " ", at);
            c.row = row;
          }
          return;
        }
        if (base === 0x11 && b >= 0x20 && b <= 0x2f) { write(c, " ", at); return; } // mid-row style: shows as a space
        if (base === 0x11 && b >= 0x30) { write(c, SPECIAL_BACK[b] ?? "", at); return; }
        if (base === 0x12 || base === 0x13) {
          const x = EXTENDED_BACK[`${base}:${b}`];
          if (x) write(c, x, at, true); // replaces the plain fallback letter
          return;
        }
        return;
      }
      prevCtrl = "";
      const text = [a, b].filter((x) => x >= 0x20).map((x) => BASIC_BACK[x] ?? String.fromCharCode(x)).join("");
      if (text) write(ch[active], text, at);
    });
  }
  for (const c of [ch[1], ch[2]]) {
    // Anything still on screen at the end of the file stays up for 3 seconds.
    if (c.shown) endShown(c, Math.max(lastFrame, c.shown.start + 90));
    if (c.roll) endRoll(c, Math.max(lastFrame, c.roll.start + 90));
    c.cues.sort((x, y) => x.startFrame - y.startFrame);
    // A caption stays up until the next one replaces it.
    c.cues.forEach((cue, i) => { const next = c.cues[i + 1]; if (next && cue.endFrame > next.startFrame) cue.endFrame = next.startFrame; });
  }
  return { channels: { 1: ch[1].cues, 2: ch[2].cues }, dropFrame };
}

/** True when the text is an SCC file. */
export const isScc = (content: string) => /^﻿?\s*Scenario_V1\.0/.test(content);

/**
 * An SCC file as timed text the script reader understands ("start --> end",
 * then the words, rows joined into one line). Uses CC1, or CC2 when CC1 is
 * empty. Times stay on the file's own timecode.
 */
export function sccToTimedText(content: string): { text: string; channel: SccChannel; cues: number; otherChannelCues: number } {
  const { channels, dropFrame } = readScc(content);
  const channel: SccChannel = channels[1].length || !channels[2].length ? 1 : 2;
  // Non-drop SCC counts 30 frame numbers a second on 29.97 video. Written as
  // frames, the script reader counted them at the clip's own rate (24 on a
  // 23.976 clip), so a line landed up to 0.24 s late (owner's go, Dec 8, 2026).
  // Written as milliseconds instead: frame x 1001/30. That clock runs 0.1% slow
  // like 23.976 and 29.97 non-drop timecode, so a start timecode still lines up.
  const tc = dropFrame ? dropFrameTimecode : ndfAsMs;
  const text = channels[channel].map((c) => `${tc(c.startFrame)} --> ${tc(c.endFrame)}\n${c.rows.join(" ")}\n`).join("\n");
  return { text, channel, cues: channels[channel].length, otherChannelCues: channels[channel === 1 ? 2 : 1].length };
}
