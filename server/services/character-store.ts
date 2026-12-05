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
  | { ok: true; characters: Character[]; relabelledLines: number; approvalWithdrawn: boolean }
  | { ok: false; status: number; error: string };

export async function saveCharacters(fileId: number, input: unknown): Promise<SaveCharactersResult> {
  const before = await getCharacters(fileId);
  if (before === null) return { ok: false, status: 404, error: "File not found" };
  const checked = validateCharacters(input);
  if (!checked.ok) return { ok: false, status: 400, error: checked.error };

  // Old name -> new name, for characters that kept their id but changed name.
  // Worked out once from the lines as they are now, so swapping two names
  // (Ann <-> Bea) doesn't merge them.
  const renames = new Map<string, string>();
  for (const c of checked.characters) {
    const old = before.find((b) => b.id === c.id);
    if (old && old.name !== c.name) renames.set(old.name, c.name);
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
  await storage.updateFile(fileId, changed ? { characters: checked.characters, castApprovedAt: null } : { characters: checked.characters });
  return { ok: true, characters: checked.characters, relabelledLines, approvalWithdrawn: changed };
}
