/**
 * Pronunciations: how the voice should SAY a word or phrase, e.g.
 * "bows his head" → "bowz his head". They change only the audio; the written
 * description is never touched (it stays exactly as the writer wrote it).
 */
export interface Pronunciation {
  /** The words as written (matched as whole words, any letter case). */
  word: string;
  /** How they should sound, as a plain spelling the voice reads. */
  sayAs: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Keeps the first letter's case: "Bows" → "Bowz". */
function matchCase(found: string, replacement: string): string {
  if (!found || !replacement) return replacement;
  const upper = found[0] === found[0].toUpperCase() && found[0] !== found[0].toLowerCase();
  return upper ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
}

/**
 * The text the voice reads. Longer entries win ("bows his head" before
 * "bows"); each part of the text is replaced at most once.
 */
export function applyPronunciations(text: string, list: Pronunciation[]): string {
  const entries = list
    .map((p) => ({ word: p.word.trim().replace(/\s+/g, " "), sayAs: p.sayAs.trim() }))
    .filter((p) => p.word && p.sayAs)
    .sort((a, b) => b.word.length - a.word.length);
  if (!entries.length) return text;
  const pattern = new RegExp(
    entries.map((p) => `(?<![\\p{L}\\p{N}])${escape(p.word).replace(/ /g, "\\s+")}(?![\\p{L}\\p{N}])`).join("|"),
    "giu",
  );
  return text.replace(pattern, (found) => {
    const norm = found.replace(/\s+/g, " ").toLowerCase();
    const hit = entries.find((p) => p.word.toLowerCase() === norm);
    return hit ? matchCase(found, hit.sayAs) : found;
  });
}
