/**
 * A description line's score, 0–100, from free rule checks (owner, Dec 6,
 * 2026: "Approve all above X%", measured by rules, no AI cost). The same
 * number the editor's Netflix compliance panel shows: Netflix style
 * (person-first language, present tense, strong verbs), fit in its gap, and
 * the professional rules. Reports only; never edits text.
 */
import type { ScriptSegment } from "@shared/schema";
import { NETFLIX_AD_STANDARDS, NetflixADValidator } from "./netflix-ad-standards";
import { editorChecks, type EditorCheck } from "./ad-validation";

export interface LineScore {
  score: number;
  /** Why it lost points, in plain words (empty for 100). */
  reasons: string[];
}

export function scoreLine(text: string, gapSeconds: number, opts: { audience?: "general" | "children"; dialogue?: string[] } = {}): LineScore & {
  content: ReturnType<typeof NetflixADValidator.validateCharacterDescription>;
  timing: ReturnType<typeof NetflixADValidator.validateTimingConstraints>;
  professional: EditorCheck[];
} {
  const content = NetflixADValidator.validateCharacterDescription(text, NETFLIX_AD_STANDARDS);
  const timing = NetflixADValidator.validateTimingConstraints(text, gapSeconds, NETFLIX_AD_STANDARDS);
  const professional = editorChecks(text, gapSeconds, opts);
  // Timing or a professional error caps the score.
  const score = Math.min(content.complianceScore, timing.isWithinTiming ? 100 : 60, professional.some((p) => p.type === "error") ? 60 : 100);
  const reasons = [
    ...(timing.isWithinTiming ? [] : [`Too long for its gap: ${timing.recommendation.toLowerCase()}`]),
    ...content.issues,
    ...content.suggestions,
    ...professional.filter((p) => p.type !== "info").map((p) => p.message),
  ];
  return { score, reasons, content, timing, professional };
}

/** Scores of every description line with words, by line id (dialogue nearby counts for the duplication rule). */
export function scoreScript(rows: ScriptSegment[], audience: "general" | "children" = "general"): Map<number, LineScore> {
  const out = new Map<number, LineScore>();
  rows.forEach((r, idx) => {
    if (r.type !== "ad" || !r.description.trim()) return;
    const near = [...rows.slice(Math.max(0, idx - 3), idx), ...rows.slice(idx + 1, idx + 4)];
    const { score, reasons } = scoreLine(r.description, (r.endMs - r.startMs) / 1000, {
      audience, dialogue: near.filter((x) => x.type === "dialog").map((x) => x.originalText),
    });
    out.set(r.id, { score, reasons });
  });
  return out;
}
