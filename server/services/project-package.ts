/**
 * "Download project": one zip with everything a delivery needs, built from
 * the saved script on request. Nothing is stored and nothing costs money.
 *
 *   <name>.ad.srt           description track only
 *   <name>.descriptions.vtt the descriptions as a WebVTT track for web players
 *   <name>.full.srt         dialogue and descriptions together
 *   <name>.transcript.txt   readable descriptive transcript
 *   <name>.script.json      the full script (times in milliseconds), for re-import later
 *   <name>.characters.txt   the cast list (names, looks, when named)
 *   README.txt              what's inside, and a quick count
 */
import { AD_TIMING } from "@shared/constants";
import type { File, ScriptSegment } from "@shared/schema";
import { buildDescriptiveTranscript, buildSrt, buildWebVttDescriptions, toEditorSegment } from "@shared/script";
import { buildZip } from "./zip";
import { characterSheet } from "@shared/characters";

/** A safe file name: letters, digits, dash, underscore (no dots, so never hidden). */
export function packageBaseName(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, "");
  const safe = stem.normalize("NFKD").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "");
  return safe || "project";
}

export function buildScriptJson(file: File, rows: ScriptSegment[]) {
  const metadata = (file.metadata ?? {}) as { duration?: number };
  return {
    fileName: file.filename,
    duration: metadata.duration ?? (rows.length ? rows[rows.length - 1].endMs / 1000 : 0),
    audience: file.audience,
    segments: rows.map(toEditorSegment),
    speakers: file.speakerSegments || [],
    characters: file.characters ?? [],
    exportedAt: new Date().toISOString(),
    format: "json",
  };
}

export function buildProjectZip(file: File, rows: ScriptSegment[], now = new Date()): { name: string; zip: Buffer } {
  const base = packageBaseName(file.filename);
  const slots = rows.filter((r) => r.type === "ad");
  const written = slots.filter((r) => r.description.trim()).length;

  const readme = [
    `Audio description project: ${file.filename}`,
    `Exported: ${now.toISOString()}`,
    `Audience: ${file.audience === "children" ? "children's content" : "general"}`,
    `Speaking rate used for timing: ${AD_TIMING.CHARS_PER_SECOND} characters per second`,
    `Descriptions written: ${written} of ${slots.length} slots`,
    "",
    "Files:",
    `  ${base}.ad.srt          description track only (for voicing or a description subtitle track)`,
    `  ${base}.descriptions.vtt the descriptions for web players: <track kind="descriptions">, read by a screen reader`,
    `  ${base}.full.srt        dialogue and descriptions together; descriptions start with [AD]`,
    `  ${base}.transcript.txt  readable descriptive transcript for review`,
    `  ${base}.script.json     the full script, times in milliseconds (keep this to re-open the project later)`,
    `  ${base}.characters.txt  the cast list: names, looks, and when each name is first used`,
    "",
  ].join("\n");

  const zip = buildZip(
    [
      { name: `${base}.ad.srt`, data: buildSrt(rows, "ad") },
      { name: `${base}.descriptions.vtt`, data: buildWebVttDescriptions(rows) },
      { name: `${base}.full.srt`, data: buildSrt(rows, "full") },
      { name: `${base}.transcript.txt`, data: buildDescriptiveTranscript(rows, file.filename) },
      {
        name: `${base}.script.json`,
        data: JSON.stringify({ ...buildScriptJson(file, rows), exportedAt: now.toISOString(), rows }, null, 2),
      },
      { name: `${base}.characters.txt`, data: characterSheet(file.characters ?? [], file.filename) },
      { name: "README.txt", data: readme },
    ],
    now,
  );
  return { name: `${base}.zip`, zip };
}
