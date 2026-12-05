/**
 * The character bank: one cast list per project, confirmed by the writer.
 * Every AI draft receives it, so names and looks stay consistent.
 *
 * Netflix AD Style Guide v2.5 naming rules (see netflix-ad-standards.ts):
 * - wait until the programme introduces a name before using it;
 * - a character the story keeps unknown on purpose is not named;
 * - well-known public figures may be named;
 * - describe before naming the first time ("a bearded man, Jack").
 * `nameFromMs` carries the first two: before that time, the AI describes
 * the person instead of naming them. Leave it empty to allow the name from
 * the start (e.g. a public figure, or a name given in the opening line).
 *
 * Pure functions: no storage, no I/O. Times in milliseconds.
 */
import type { ScriptSegment } from "./schema";

export interface Character {
  /** Stable id within the project. */
  id: string;
  /** The name to use in descriptions, e.g. "Walter". */
  name: string;
  /** One line of what they look like, e.g. "bald, goatee, wire glasses". */
  note: string;
  /** Transcript speaker label this character speaks as, if any (e.g. SPEAKER_1). */
  speakerLabel: string | null;
  /** From when the name may be used; null = from the start. */
  nameFromMs: number | null;
  /** The picture the writer chose to recognise them by: the moment (ms) it was taken from. */
  pictureMs?: number | null;
}

export const CHARACTER_LIMITS = { NAME: 60, NOTE: 200, COUNT: 100 } as const;

/** First cast list for a project: one entry per speaker in the script. */
export function seedCharacters(rows: ScriptSegment[]): Character[] {
  const speakers = Array.from(new Set(rows.filter((r) => r.type === "dialog" && r.speaker).map((r) => r.speaker as string)));
  return speakers.map((s, i) => ({ id: `c${i + 1}`, name: s, note: "", speakerLabel: s, nameFromMs: null }));
}

/**
 * Check a cast list sent by the editor. Returns the cleaned list, or the
 * first problem in plain words. Text is trimmed of outer spaces only.
 */
export function validateCharacters(input: unknown): { ok: true; characters: Character[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: "characters must be a list" };
  if (input.length > CHARACTER_LIMITS.COUNT) return { ok: false, error: `At most ${CHARACTER_LIMITS.COUNT} characters` };
  const out: Character[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (let i = 0; i < input.length; i++) {
    const c = (input[i] ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const id = typeof c.id === "string" && c.id.trim() ? c.id.trim() : "";
    const name = typeof c.name === "string" ? c.name.trim() : "";
    const note = typeof c.note === "string" ? c.note.trim() : "";
    if (!id) return { ok: false, error: `Character ${n}: missing id` };
    if (ids.has(id)) return { ok: false, error: `Character ${n}: duplicate id` };
    if (!name) return { ok: false, error: `Character ${n}: name is empty` };
    if (name.length > CHARACTER_LIMITS.NAME) return { ok: false, error: `${name}: name is longer than ${CHARACTER_LIMITS.NAME} characters` };
    if (names.has(name.toLowerCase())) return { ok: false, error: `Two characters are both called "${name}"` };
    if (note.length > CHARACTER_LIMITS.NOTE) return { ok: false, error: `${name}: note is longer than ${CHARACTER_LIMITS.NOTE} characters` };
    let nameFromMs: number | null = null;
    if (c.nameFromMs !== null && c.nameFromMs !== undefined && c.nameFromMs !== "") {
      const ms = Number(c.nameFromMs);
      if (!Number.isInteger(ms) || ms < 0) return { ok: false, error: `${name}: "name from" must be a time in whole milliseconds` };
      nameFromMs = ms;
    }
    const speakerLabel = typeof c.speakerLabel === "string" && c.speakerLabel.trim() ? c.speakerLabel.trim() : null;
    let pictureMs: number | null = null;
    if (c.pictureMs !== null && c.pictureMs !== undefined) {
      const ms = Number(c.pictureMs);
      if (!Number.isInteger(ms) || ms < 0) return { ok: false, error: `${name}: picture must be a time in whole milliseconds` };
      pictureMs = ms;
    }
    ids.add(id);
    names.add(name.toLowerCase());
    out.push({ id, name, note, speakerLabel, nameFromMs, ...(pictureMs !== null ? { pictureMs } : {}) });
  }
  return { ok: true, characters: out };
}

/** m:ss (or h:mm:ss) for prompts and the character sheet. */
export function clockTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** The cast section of an AI prompt, for a gap starting at `atMs`. */
export function castForPrompt(characters: Character[], atMs: number): string {
  if (!characters.length) return "";
  const lines = characters.map((c) => {
    const looks = c.note ? `: ${c.note}` : "";
    if (c.nameFromMs !== null && atMs < c.nameFromMs) {
      return `- Not yet named (the name "${c.name}" is introduced at ${clockTime(c.nameFromMs)}; do NOT use it yet). Describe them instead${looks}`;
    }
    return `- ${c.name}${looks}`;
  });
  return [
    "CAST, confirmed by the writer. Use these names and looks consistently:",
    ...lines,
    "Use a name only when that person is clearly on screen. The first time a name is used, put a short description before it, e.g. \"a bearded man, Jack\".",
  ].join("\n");
}

/** A plain-text character sheet for the project zip (voice talent, QC). */
export function characterSheet(characters: Character[], title: string): string {
  const lines = characters.map((c) => {
    const when = c.nameFromMs === null ? "named from the start" : `named from ${clockTime(c.nameFromMs)}`;
    const speaks = c.speakerLabel && c.speakerLabel !== c.name ? `, transcript label ${c.speakerLabel}` : "";
    return `${c.name}${c.note ? ` — ${c.note}` : ""} (${when}${speaks})`;
  });
  return [`Characters: ${title}`, "", ...(lines.length ? lines : ["(no characters entered)"]), ""].join("\n");
}
