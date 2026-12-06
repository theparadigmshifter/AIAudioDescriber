/** Small helpers for the editor's video: skip steps and the on-video subtitles. */
export type SubtitleMode = "off" | "dialogue" | "all" | "ad";
export const SKIP_STEPS = [3, 5, 10] as const;

interface Line { id: number | string; startTime: number; endTime: number; text: string; description: string; type?: string; speaker?: string }

/**
 * The subtitle to show at a time (seconds). Dialogue shows its words; with
 * "all", a description shows in brackets, using the text being edited if any;
 * "ad" shows the descriptions alone (owner, Dec 6, 2026).
 */
export function captionAt(lines: Line[], time: number, mode: SubtitleMode, edited: Record<string, string | undefined> = {}): { kind: "dialogue" | "ad"; text: string } | null {
  if (mode === "off") return null;
  let found: { kind: "dialogue" | "ad"; text: string } | null = null;
  for (const l of lines) {
    if (time < l.startTime || time >= l.endTime) continue;
    if (l.type === "ad") {
      if (mode === "dialogue") continue;
      const words = (edited[String(l.id)] ?? l.description ?? "").trim();
      if (words) return { kind: "ad", text: `[${words}]` };
    } else if (mode !== "ad" && !found && l.text?.trim()) {
      found = { kind: "dialogue", text: l.text.trim() };
    }
  }
  return found;
}
