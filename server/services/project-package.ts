/**
 * "Download project": one zip with everything a delivery needs, built from
 * the saved script on request. Nothing is stored and nothing costs money.
 *
 *   <name>_AD.srt           description track only
 *   <name>_descriptions.vtt the descriptions as a WebVTT track for web players
 *   <name>_full.srt         dialogue and descriptions together
 *   <name>_transcript.txt   readable descriptive transcript
 *   <name>_script.json      the full script (times in milliseconds), for re-import later
 *   <name>_characters.txt   the cast list (names, looks, when named)
 *   README.txt              what's inside, and a quick count
 */
import { AD_TIMING } from "@shared/constants";
import type { File, ScriptSegment } from "@shared/schema";
import { buildDescriptiveTranscript, buildSrt, buildWebVttDescriptions, toEditorSegment } from "@shared/script";
import { buildZip } from "./zip";
import { characterSheet } from "@shared/characters";
import { basisNote, exportClock, type TimeBasis } from "@shared/timecode";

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
    // Times in the segments are always from the video's first frame; this is the project's clock.
    startTimecode: file.startTimecode,
    frameRate: file.frameRate,
    exportedAt: new Date().toISOString(),
    format: "json",
  };
}

export function buildProjectZip(file: File, rows: ScriptSegment[], now = new Date(), basis: TimeBasis = "zero"): { name: string; zip: Buffer } {
  const base = packageBaseName(file.filename);
  const at = exportClock(file, basis);
  const slots = rows.filter((r) => r.type === "ad");
  const written = slots.filter((r) => r.description.trim()).length;

  const readme = [
    `Audio description project: ${file.filename}`,
    `Exported: ${now.toISOString()}`,
    `Audience: ${file.audience === "children" ? "children's content" : "general"}`,
    `Speaking rate used for timing: ${AD_TIMING.CHARS_PER_SECOND} characters per second`,
    `Descriptions written: ${written} of ${slots.length} slots`,
    `Times in the SRT files and the transcript count from ${basisNote(file, basis)}.`,
    "The WebVTT file and the script JSON always count from the video's first frame.",
    "",
    "Files:",
    `  ${base}_AD.srt          description track only (for voicing or a description subtitle track)`,
    `  ${base}_descriptions.vtt the descriptions for web players: <track kind="descriptions">, read by a screen reader`,
    `  ${base}_full.srt        dialogue and descriptions together; descriptions start with [AD]`,
    `  ${base}_transcript.txt  readable descriptive transcript for review`,
    `  ${base}_script.json     the full script, times in milliseconds (keep this to re-open the project later)`,
    `  ${base}_characters.txt  the cast list: names, looks, and when each name is first used`,
    "",
  ].join("\n");

  const zip = buildZip(
    [
      { name: `${base}_AD.srt`, data: buildSrt(rows, "ad", at) },
      { name: `${base}_descriptions.vtt`, data: buildWebVttDescriptions(rows) },
      { name: `${base}_full.srt`, data: buildSrt(rows, "full", at) },
      { name: `${base}_transcript.txt`, data: buildDescriptiveTranscript(rows, file.filename, at) },
      {
        name: `${base}_script.json`,
        data: JSON.stringify({ ...buildScriptJson(file, rows), exportedAt: now.toISOString(), rows }, null, 2),
      },
      { name: `${base}_characters.txt`, data: characterSheet(file.characters ?? [], file.filename) },
      { name: "README.txt", data: readme },
    ],
    now,
  );
  return { name: `${base}.zip`, zip };
}
