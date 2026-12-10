/**
 * Optional AI review of description lines (owner's choice, Dec 6, 2026).
 * A second model (the reviewer, Sonnet) looks at the frames of the gap, the
 * dialogue around it and the line, and answers a score 0–100 with short
 * reasons. Paid: the editor shows the estimated cost before it runs.
 *
 * The review only scores. It never changes the line's words (CLAUDE.md).
 * A score belongs to the exact words it reviewed (aiReviewedText): after an
 * edit it no longer counts and the line can be reviewed again.
 */
import type { ScriptSegment } from "@shared/schema";
import { castForPrompt } from "@shared/characters";
import { promptLengthLimit } from "@shared/timing";
import { AI_MODELS } from "../config/ai-models";
import { getCharacters } from "./character-store";
import type { Describer } from "./describers";
import { framesForGap, type GapFrame } from "./frames";
import { getFileUrl } from "./s3";
import { inS3, localMediaPath } from "./media-store";
import { storage } from "../storage";
import { JOB_SCAN_WAIT_MS, requireClean } from "./malware-scan";

export interface ReviewDeps {
  resolveSource?: (s3Key: string) => Promise<string>;
  grabFrames?: (source: string, startMs: number, endMs: number, videoEndMs?: number) => Promise<GapFrame[]>;
}

/** A description line the review has not scored in its current words. */
export const needsAiReview = (r: ScriptSegment) =>
  r.type === "ad" && r.description.trim() !== "" && !(r.aiScore !== null && r.aiReviewedText === r.description);

const seconds = (ms: number) => (ms / 1000).toFixed(1);

export function buildReviewPrompt(rows: ScriptSegment[], slot: ScriptSegment, audience = "general", cast = "") {
  const idx = rows.findIndex((r) => r.id === slot.id);
  const line = (r: ScriptSegment) => `[${seconds(r.startMs)}s] ${r.speaker ? r.speaker + ": " : ""}${r.originalText}`;
  const before = rows.slice(0, idx).filter((r) => r.type === "dialog").slice(-3).map(line);
  const after = rows.slice(idx + 1).filter((r) => r.type === "dialog").slice(0, 2).map(line);
  const gapSeconds = (slot.endMs - slot.startMs) / 1000;
  const system = `You review one audio description line for blind and low-vision viewers,
against the Netflix Audio Description Style Guide v2.5. You are given still
frames from the gap the line is spoken in (frames marked BEFORE or AFTER are
context only), the dialogue around it, and the line.

Score the line from 0 to 100:
- accuracy: does it describe what the frames actually show, without guessing
  or inventing names, actions or feelings? (most important)
- usefulness: does it give what a blind viewer most needs at this moment,
  without repeating the dialogue?
- style: present tense, third person, objective, concise, plain words.
- fit: ${promptLengthLimit(gapSeconds)}
${audience === "children" ? "The audience is children: simple words.\n" : ""}
90–100: ready to approve. 70–89: fine with small doubts. Below 70: a person
should look. Do not rewrite the line.

Answer with JSON only, no other text:
{"score": <integer 0-100>, "reasons": ["<short reason>", ...]}
At most 3 reasons, each under 15 words. Give no reasons for a perfect line.` + (cast ? `\n\n${cast}` : "");
  const text = [
    `Gap: ${seconds(slot.startMs)}s to ${seconds(slot.endMs)}s (${gapSeconds.toFixed(1)} seconds).`,
    before.length ? `Dialogue before:\n${before.join("\n")}` : "No dialogue before.",
    after.length ? `Dialogue after:\n${after.join("\n")}` : "No dialogue after.",
    `The description line to review:\n${slot.description}`,
  ].join("\n\n");
  return { system, text };
}

/** Reads the reviewer's answer. Null if it isn't a usable score. */
export function parseReview(raw: string): { score: number; reasons: string[] } | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as { score?: unknown; reasons?: unknown };
    const score = Number(j.score);
    if (!Number.isFinite(score)) return null;
    const reasons = Array.isArray(j.reasons) ? j.reasons.filter((r): r is string => typeof r === "string" && !!r.trim()).slice(0, 3).map((r) => r.trim().slice(0, 160)) : [];
    return { score: Math.max(0, Math.min(100, Math.round(score))), reasons };
  } catch {
    return null;
  }
}

/** Reviews one line and saves its score. Returns false if the line changed meanwhile or the answer was unusable. */
export async function reviewLine(fileId: number, rows: ScriptSegment[], slot: ScriptSegment, describer: Describer, deps: ReviewDeps = {}): Promise<boolean> {
  const file = await storage.getFile(fileId);
  if (!file) throw new Error("File not found");
  const durationSec = (file.metadata as { duration?: number } | null)?.duration;
  const videoEndMs = typeof durationSec === "number" ? Math.round(durationSec * 1000) : undefined;
  let source: string;
  if (deps.resolveSource) source = await deps.resolveSource(file.s3Key);
  else if (inS3(file.s3Key)) { await requireClean(file.s3Key, JOB_SCAN_WAIT_MS); source = await getFileUrl(file.s3Key); }
  else {
    const local = await localMediaPath(file);
    if (!local) throw new Error("No copy of the video on this server.");
    source = local;
  }
  const frames = await (deps.grabFrames ?? framesForGap)(source, slot.startMs, slot.endMs, videoEndMs);
  const cast = castForPrompt((await getCharacters(fileId)) ?? [], slot.startMs);
  const { system, text } = buildReviewPrompt(rows, slot, file.audience, cast);
  const reviewedText = slot.description;
  const result = await describer.describe({
    system,
    text,
    frames: frames.map((f) => ({ label: `Frame at ${seconds(f.ms)}s${f.role === "before" ? " (BEFORE the gap)" : f.role === "after" ? " (AFTER the gap)" : ""}:`, jpeg: f.jpeg })),
    // Sonnet when the app uses Claude; with another provider (tests), its own model.
    model: AI_MODELS.descriptionProvider === "anthropic" ? AI_MODELS.reviewer : undefined,
    maxTokens: 1000,
  });
  const parsed = parseReview(result.text);
  if (!parsed) return false;
  const current = await storage.getScriptSegment(slot.id);
  if (current && current.description !== reviewedText) return false; // edited while the reviewer looked
  await storage.updateScriptSegment(slot.id, { aiScore: parsed.score, aiReasons: parsed.reasons, aiReviewedText: reviewedText, aiReviewedAt: new Date() });
  return true;
}

export interface AiReviewJobOptions extends ReviewDeps {
  describer: Describer;
  shouldStop: () => boolean;
  progress: (done: number, total: number) => Promise<void>;
}
