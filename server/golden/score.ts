/**
 * Golden-set scoring: how a model's draft for one gap compares with the
 * reference description. Pure functions, no AI calls (the optional judge's
 * prompt is built and read here, but sent by the runner).
 */
import { checkFit, maxCharsForGap } from "@shared/timing";
import { editorChecks } from "../services/ad-validation";
import { NETFLIX_AD_STANDARDS, NetflixADValidator } from "../services/netflix-ad-standards";

const STOP = new Set(
  "a an the and or but of to in on at by for with from into onto as is are was were be been being it its this that these those there their they them he she his her him who whom which what while than then so up out over under through".split(" "),
);

/** Content words, lowercased, with a light plural/tense trim ("walks" ~ "walk"). */
export function contentWords(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    if (w.length < 3 || STOP.has(w)) continue;
    out.add(w.replace(/(ing|ed|es|s)$/, "") || w);
  }
  return out;
}

/** Share of the reference's content words that the draft also uses (0–1). Rough, free. */
export function keywordOverlap(reference: string, draft: string): number {
  const ref = contentWords(reference);
  if (!ref.size) return 0;
  const got = contentWords(draft);
  let hit = 0;
  ref.forEach((w) => { if (got.has(w)) hit++; });
  return Math.round((hit / ref.size) * 100) / 100;
}

export interface DraftScore {
  chars: number;
  maxChars: number;
  fits: boolean;
  styleErrors: number;
  styleWarnings: number;
  /** Plain-language notes from the checks, for the report. */
  notes: string[];
  overlap: number;
}

export function scoreDraft(draft: string, reference: string, gapMs: number, audience: "general" | "children" = "general"): DraftScore {
  const gapSeconds = gapMs / 1000;
  const fit = checkFit(draft, gapSeconds);
  const pro = editorChecks(draft, gapSeconds, { audience });
  const netflix = NetflixADValidator.validateCharacterDescription(draft, NETFLIX_AD_STANDARDS);
  const errors = pro.filter((p) => p.type === "error").length + netflix.issues.length;
  const warnings = pro.filter((p) => p.type === "warning").length + netflix.suggestions.length;
  return {
    chars: fit.charCount,
    maxChars: maxCharsForGap(gapSeconds),
    fits: fit.fits,
    styleErrors: errors,
    styleWarnings: warnings,
    notes: [...netflix.issues, ...pro.filter((p) => p.type !== "info").map((p) => p.message)],
    overlap: keywordOverlap(reference, draft),
  };
}

/** The optional judge: a third model rates the draft next to the reference. */
export function judgePrompt(reference: string, draft: string, gapSeconds: number) {
  const system = [
    "You review audio description for blind and low-vision audiences, using the Netflix Audio Description Style Guide v2.5.",
    "You compare a DRAFT with a REFERENCE description written for the same moment of a film.",
    "The reference is a careful amateur description: it can have small mistakes, and a draft may legitimately describe different but equally useful details.",
    "Score the draft from 1 to 5:",
    "5 = as accurate and useful as the reference or better; 4 = minor gaps; 3 = usable but misses something important;",
    "2 = misleading or mostly unhelpful; 1 = wrong or empty.",
    'Reply with JSON only: {"score": <1-5>, "reason": "<one short sentence>"}',
  ].join("\n");
  const text = `Gap length: ${gapSeconds.toFixed(1)} seconds.\nREFERENCE: ${reference}\nDRAFT: ${draft}`;
  return { system, text };
}

export function parseJudge(reply: string): { score: number; reason: string } | null {
  const m = /\{[\s\S]*\}/.exec(reply);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const score = Number(j.score);
    if (!Number.isInteger(score) || score < 1 || score > 5) return null;
    return { score, reason: String(j.reason ?? "").slice(0, 300) };
  } catch {
    return null;
  }
}

/**
 * Rough dry-run estimate. Per gap: about 6 frames at 512 px (~200 tokens
 * each on Claude) plus about 1,500 tokens of instructions and dialogue in,
 * and up to ~600 out (adaptive thinking included). Real costs are logged.
 */
export const ESTIMATE = { inputTokensPerGap: 2700, outputTokensPerGap: 600, judgeInputTokens: 500, judgeOutputTokens: 300 } as const;
