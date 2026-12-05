/**
 * "Suggest a shorter version" for a description line that doesn't fit.
 *
 * Returns a SUGGESTION only. Nothing is saved: the writer reads it, and
 * may put it in the edit box and save it themselves (CLAUDE.md: never
 * silently rewrite description text).
 */
import { AI_MODELS, estimateCostUsd } from "../config/ai-models";
import { storage } from "../storage";
import { getOrCreateScript } from "./script-store";
import { getDescriber, type Describer } from "./describers";
import { DraftError } from "./gap-describer";
import { maxCharsForGap, countChars } from "@shared/timing";

export interface ShortenResult {
  original: string;
  suggestion: string;
  targetChars: number;
  suggestionChars: number;
  fits: boolean;
  usage: { model: string; costUsd: number | null };
}

export async function suggestShorter(
  fileId: number,
  segmentId: number,
  opts: { text?: string; charsToCut?: number; describer?: Describer } = {},
): Promise<ShortenResult> {
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  if (!file || rows === null) throw new DraftError("File not found", 404);
  const slot = rows.find((r) => r.id === segmentId);
  if (!slot) throw new DraftError("Segment not found", 404);
  if (slot.type !== "ad") throw new DraftError("Only description lines can be shortened", 400);

  const original = (opts.text ?? slot.description).trim();
  if (!original) throw new DraftError("This description is empty", 400);

  // Target: what the gap allows at the app's speaking rate, and, when the
  // voice test said how much it overran, at least that much shorter.
  const byTiming = maxCharsForGap((slot.endMs - slot.startMs) / 1000);
  const byVoice = opts.charsToCut ? countChars(original) - Math.ceil(opts.charsToCut) : Infinity;
  const targetChars = Math.max(1, Math.min(byTiming, byVoice));

  const system = [
    "You edit audio description lines so they fit their gap in the dialogue.",
    "Follow the Netflix Audio Description Style Guide v2.5: present tense, third person, objective, plot-critical detail first.",
    `Rewrite the line in at most ${targetChars} characters, counting spaces.`,
    "Keep the most important visual information. Do not add anything that is not in the original line.",
    "Keep character names exactly as written.",
    "Reply with the shortened line only: no quotes, no notes.",
    ...(file.audience === "children" ? ["This is children's content: simple words, no strong language."] : []),
  ].join("\n");

  const result = await (opts.describer ?? getDescriber()).describe({
    system,
    text: `Original line (${countChars(original)} characters):\n${original}`,
    frames: [],
    model: AI_MODELS.claudeFor(file.aiTier),
    maxTokens: 4000,
  });
  const suggestion = result.text.replace(/^["“]|["”]$/g, "").trim();
  return {
    original,
    suggestion,
    targetChars,
    suggestionChars: countChars(suggestion),
    fits: countChars(suggestion) <= targetChars,
    usage: { model: result.model, costUsd: estimateCostUsd(result.model, result.inputTokens, result.outputTokens) },
  };
}
