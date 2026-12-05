/**
 * Reading and saving a project's character bank.
 *
 * Renaming a character also relabels the dialogue lines spoken under the
 * old name (owner decision: speaker names are labels, not written text).
 * Description text is never touched.
 */
import { seedCharacters, validateCharacters, type Character } from "@shared/characters";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "./script-store";

/** The cast list; on first use, one entry per speaker in the script. Null if the file doesn't exist. */
export async function getCharacters(fileId: number): Promise<Character[] | null> {
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  if (!file || rows === null) return null;
  if (Array.isArray(file.characters)) return file.characters;
  const seeded = seedCharacters(rows);
  await storage.updateFile(fileId, { characters: seeded });
  return seeded;
}

export type SaveCharactersResult =
  | { ok: true; characters: Character[]; relabelledLines: number; approvalWithdrawn: boolean; merged: number }
  | { ok: false; status: number; error: string };

/** "This person is the same as that one": `from` leaves the cast, its lines go to `into`. Ids. */
export interface CharacterMerge {
  from: string;
  into: string;
}

/** How many dialogue lines each character speaks (by their current name). */
export async function lineCounts(fileId: number): Promise<Record<string, number> | null> {
  const characters = await getCharacters(fileId);
  const rows = await getOrCreateScript(fileId);
  if (characters === null || rows === null) return null;
  const out: Record<string, number> = {};
  for (const c of characters) out[c.id] = rows.filter((r) => r.type === "dialog" && (r.speaker === c.name || (!!c.speakerLabel && r.speaker === c.speakerLabel))).length;
  return out;
}

export async function saveCharacters(fileId: number, input: unknown, mergesInput: unknown = []): Promise<SaveCharactersResult> {
  const before = await getCharacters(fileId);
  if (before === null) return { ok: false, status: 404, error: "File not found" };
  const checked = validateCharacters(input);
  if (!checked.ok) return { ok: false, status: 400, error: checked.error };

  // Merges: the merged character must have been in the cast and be gone from
  // the new list; the one it joins must be in the new list.
  if (!Array.isArray(mergesInput)) return { ok: false, status: 400, error: "merges must be a list" };
  const merges: CharacterMerge[] = [];
  for (const m of mergesInput as Array<Record<string, unknown>>) {
    const from = before.find((b) => b.id === m?.from);
    const into = checked.characters.find((c) => c.id === m?.into);
    if (!from || !into) return { ok: false, status: 400, error: "A merge names a character that isn't in the cast" };
    if (checked.characters.some((c) => c.id === from.id)) return { ok: false, status: 400, error: `${from.name} is merged, so it can't also stay in the cast` };
    merges.push({ from: from.id, into: into.id });
  }

  // Old name -> new name, for characters that kept their id but changed name.
  // Worked out once from the lines as they are now, so swapping two names
  // (Ann <-> Bea) doesn't merge them.
  const renames = new Map<string, string>();
  for (const c of checked.characters) {
    const old = before.find((b) => b.id === c.id);
    if (old && old.name !== c.name) renames.set(old.name, c.name);
  }
  // A merged character's lines (under its name or its transcript label) go to the one it joined.
  for (const m of merges) {
    const from = before.find((b) => b.id === m.from)!;
    const into = checked.characters.find((c) => c.id === m.into)!;
    renames.set(from.name, into.name);
    if (from.speakerLabel && from.speakerLabel !== from.name) renames.set(from.speakerLabel, into.name);
  }

  let relabelledLines = 0;
  if (renames.size) {
    const rows = (await getOrCreateScript(fileId)) ?? [];
    for (const r of rows) {
      if (r.type !== "dialog" || !r.speaker || !renames.has(r.speaker)) continue;
      await saveSegmentEdit(fileId, r.id, { speaker: renames.get(r.speaker)! });
      relabelledLines++;
    }
  }

  // Any change to the cast withdraws its approval: the writer approves the new list.
  // Choosing a picture is only a memory aid, so it alone doesn't.
  const withoutPictures = (list: Character[]) => JSON.stringify(list.map(({ pictureMs: _p, ...c }) => c));
  const changed = withoutPictures(before) !== withoutPictures(checked.characters);
  if (changed) {
    // Remembered so descriptions written before this change can be offered a fresh draft.
    const file = await storage.getFile(fileId);
    const meta = (file?.metadata && typeof file.metadata === "object" ? file.metadata : {}) as Record<string, unknown>;
    await storage.updateFile(fileId, { characters: checked.characters, castApprovedAt: null, metadata: { ...meta, castChangedAt: new Date().toISOString() } });
  } else {
    await storage.updateFile(fileId, { characters: checked.characters });
  }
  return { ok: true, characters: checked.characters, relabelledLines, approvalWithdrawn: changed, merged: merges.length };
}

/**
 * Descriptions with text that were last saved before the cast last changed:
 * written with old names or looks. Offered a fresh draft; never replaced
 * without the writer's click.
 */
export async function descriptionsBeforeCast(fileId: number): Promise<Array<{ id: number; startMs: number; endMs: number; description: string }> | null> {
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  if (!file || rows === null) return null;
  const changedAt = Date.parse(String((file.metadata as Record<string, unknown> | null)?.castChangedAt ?? ""));
  if (!Number.isFinite(changedAt)) return [];
  return rows
    .filter((r) => r.type === "ad" && r.description.trim() && new Date(r.updatedAt).getTime() < changedAt)
    .map((r) => ({ id: r.id, startMs: r.startMs, endMs: r.endMs, description: r.description }));
}

/** "Keep this description as it is under the new cast": marks it reviewed without changing a word. */
export async function keepDescription(fileId: number, segmentId: number): Promise<boolean> {
  const seg = await storage.getScriptSegment(segmentId);
  if (!seg || seg.fileId !== fileId || seg.type !== "ad") return false;
  await storage.updateScriptSegment(segmentId, { description: seg.description }); // same words; the save time moves on
  return true;
}
