/**
 * Writes a draft description for one description slot by showing the AI the
 * frames of that gap, the dialogue around it, and the Netflix v2.5 rules.
 *
 * The draft is returned exactly as the model wrote it. If it is too long the
 * result says so (fit.overBy); nothing here shortens or edits it.
 */
import type { ScriptSegment } from "@shared/schema";
import { checkFit, promptLengthLimit } from "@shared/timing";
import { AI_MODELS, estimateCostUsd } from "../config/ai-models";
import { castForPrompt, type Character } from "@shared/characters";
import { getCharacters } from "./character-store";
import { getReadiness } from "./readiness";
import { getDescriber, type Describer } from "./describers";
import { AiBusyError, AiLimitError, MAX_DRAFT_BATCH } from "./ai-guard";
import { framesForGap, type GapFrame } from "./frames";
import { NetflixADValidator, NETFLIX_AD_STANDARDS } from "./netflix-ad-standards";
import { getOrCreateScript, saveSegmentEdit } from "./script-store";
import { getFileUrl } from "./s3";
import { inS3, localMediaPath } from "./media-store";
import { storage } from "../storage";
import { JOB_SCAN_WAIT_MS, requireClean } from "./malware-scan";

export interface DraftDeps {
  describer?: Describer;
  /** Where ffmpeg reads the video: by default a presigned link to the private S3 object. */
  resolveSource?: (s3Key: string) => Promise<string>;
  /** Override frame grabbing (tests). */
  grabFrames?: (source: string, startMs: number, endMs: number, videoEndMs?: number) => Promise<GapFrame[]>;
  /** Internal: the batch has already checked approvals once. */
  skipReadinessCheck?: boolean;
}

export interface Draft {
  segmentId: number;
  text: string;
  fit: ReturnType<typeof checkFit>;
  style: { issues: string[]; suggestions: string[] };
  frames: Array<{ ms: number; role: string }>;
  usage: { provider: string; model: string; inputTokens: number; outputTokens: number; costUsd: number | null };
}

const seconds = (ms: number) => (ms / 1000).toFixed(1);

function frameLabel(f: GapFrame, gapStartMs: number): string {
  const where =
    f.role === "before" ? "just BEFORE the gap (context only)" :
    f.role === "after" ? "just AFTER the gap (context only)" :
    f.role === "cut" ? "inside the gap, first frame after a camera cut" :
    "inside the gap";
  return `Frame at ${seconds(f.ms)}s (${seconds(f.ms - gapStartMs)}s into the gap), ${where}:`;
}

/**
 * `media` says what the model is given: still frames (Claude, OpenAI) or the
 * video itself (Gemini, golden-set comparison). Only the paragraph about what
 * it is looking at changes; the Netflix rules, cast and length limit are the same.
 */
export function buildPrompt(
  rows: ScriptSegment[],
  slot: ScriptSegment,
  gapSeconds: number,
  audience = "general",
  characters: Character[] = [],
  media: "frames" | "video" = "frames",
) {
  const idx = rows.findIndex((r) => r.id === slot.id);
  const line = (r: ScriptSegment) => `[${seconds(r.startMs)}s] ${r.speaker ? r.speaker + ": " : ""}${r.originalText}`;
  const dialogueBefore = rows.slice(0, idx).filter((r) => r.type === "dialog").slice(-3).map(line);
  const dialogueAfter = rows.slice(idx + 1).filter((r) => r.type === "dialog").slice(0, 2).map(line);
  const earlierAD = rows
    .slice(0, idx)
    .filter((r) => r.type === "ad" && r.description.trim())
    .slice(-2)
    .map((r) => `[${seconds(r.startMs)}s] ${r.description}`);
  const speakers = Array.from(new Set(rows.map((r) => r.speaker).filter((s): s is string => !!s)));
  const cast = castForPrompt(characters, slot.startMs);

  const system =
    NetflixADValidator.generateNetflixCompliantPrompt({
      genre: audience === "children" ? "children" : "general",
      duration: gapSeconds,
      sceneDescription: media === "video" ? "Shown in the video." : "Shown in the frames.",
      knownCharacters: characters.length ? characters.map((c) => c.name) : speakers,
    }) +
    `

${media === "video"
  ? `You are given the video itself, picture and sound. Describe only what is
seen on screen between the gap's start and end times; everything before and
after is context only.`
  : `You are given still frames from the video. Describe only what the frames
show happening in the gap; frames marked BEFORE or AFTER are context only.`}
Describe only what you can actually see happen in the gap. Never infer an
action from the dialogue: if someone talks about food, do not say anyone eats
unless a frame shows it. Say who does what only when the frames make clear
which person it is.
If text appears on screen in the gap (the film's main title, a credit, a sign,
a caption), read it as written: for the main title, say the title itself
(for example "SINTEL."), before anything else in the gap.
Do not invent names: use a name only if the cast list below or the dialogue
makes it clear who is on screen; otherwise describe the person briefly.
Speaker names in the dialogue are for identification only: a name from the
cast list marked "Not yet named" must not be used. Do not repeat what the
dialogue already says. Reply with the description text only: no quotes, no
labels, no timecodes. Length: ${promptLengthLimit(gapSeconds)}.` +
    (cast ? `\n\n${cast}` : "");

  const text = [
    `Description gap: ${seconds(slot.startMs)}s to ${seconds(slot.endMs)}s (${gapSeconds.toFixed(1)} seconds).`,
    dialogueBefore.length ? `Dialogue before:\n${dialogueBefore.join("\n")}` : "No dialogue before this gap.",
    dialogueAfter.length ? `Dialogue after:\n${dialogueAfter.join("\n")}` : "No dialogue after this gap.",
    earlierAD.length ? `Most recent descriptions (for continuity; do not repeat them):\n${earlierAD.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, text };
}

export class DraftError extends Error {
  constructor(message: string, readonly status: number, readonly blockers: string[] = []) {
    super(message);
  }
}

/** Which step of drafting failed, with a fixed, safe sentence for the screen. */
export type DraftStage = "storage" | "frames" | "ai";
export class DraftStageError extends Error {
  constructor(readonly stage: DraftStage, readonly reason: string, readonly cause: unknown) {
    super(reason);
  }
}

/** A plain reason for a failed step. Never includes the raw error text. */
export function explainStageFailure(stage: DraftStage, error: unknown): string {
  const raw = error instanceof Error ? `${error.name} ${error.message} ${(error as { status?: number }).status ?? ""}` : String(error);
  if (stage === "storage") return "Couldn't open the video in storage, so no pictures could be taken.";
  if (stage === "frames") return "Couldn't take still pictures from the video for the AI to look at.";
  if (/\b401\b|authentication|invalid x-api-key|api key|not configured|missing.*key/i.test(raw))
    return "The AI service refused the app's key. The owner needs to check the AI key.";
  if (/credit|billing|insufficient|quota/i.test(raw)) return "The AI service account is out of credit. Tell the owner.";
  if (/\b429\b|\b529\b|rate.?limit|overloaded/i.test(raw)) return "The AI service is busy right now. Try again in a minute.";
  if (/timed? ?out|timeout|ETIMEDOUT/i.test(raw)) return "The AI service took too long to answer. Try again.";
  if (/\b404\b|not_found|model/i.test(raw)) return "The AI service didn't recognise the model the app asked for. Tell the owner.";
  if (/\b400\b|invalid_request|image/i.test(raw)) return "The AI service rejected the request (often the pictures). Tell the owner.";
  return "The AI service answered with an error. Try again; if it keeps happening, tell the owner.";
}

async function step<T>(stage: DraftStage, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof DraftError || e instanceof DraftStageError || e instanceof AiLimitError || e instanceof AiBusyError) throw e;
    throw new DraftStageError(stage, explainStageFailure(stage, e), e);
  }
}

/** Refuses (409) until the cast, and a low-confidence script, are approved. */
export async function assertReady(fileId: number): Promise<void> {
  const r = await getReadiness(fileId);
  if (!r) throw new DraftError("File not found", 404);
  if (!r.ready) throw new DraftError(`Not ready for AI drafting: ${r.blockers.join(" ")}`, 409, r.blockers);
}

/** A draft for one slot. Nothing is saved. */
export async function draftForSlot(fileId: number, segmentId: number, deps: DraftDeps = {}): Promise<Draft> {
  if (!deps.skipReadinessCheck) await assertReady(fileId);
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  if (!file || rows === null) throw new DraftError("File not found", 404);
  const slot = rows.find((r) => r.id === segmentId);
  if (!slot) throw new DraftError("Segment not found", 404);
  if (slot.type !== "ad") throw new DraftError("Only description slots can be drafted", 400);

  const gapSeconds = (slot.endMs - slot.startMs) / 1000;
  const durationSec = (file.metadata as { duration?: number } | null)?.duration;
  const videoEndMs = typeof durationSec === "number" ? Math.round(durationSec * 1000) : undefined;

  // Media kept on this server's disk (no S3 in development, demo copies there) is read in place.
  const source = await step("storage", async () => {
    if (deps.resolveSource) return deps.resolveSource(file.s3Key);
    if (inS3(file.s3Key)) { await requireClean(file.s3Key, JOB_SCAN_WAIT_MS); return getFileUrl(file.s3Key); }
    const local = await localMediaPath(file);
    if (!local) throw new Error("No copy of the video on this server.");
    return local;
  });
  const frames = await step("frames", () => (deps.grabFrames ?? framesForGap)(source, slot.startMs, slot.endMs, videoEndMs));
  const { system, text } = buildPrompt(rows, slot, gapSeconds, file.audience, (await getCharacters(fileId)) ?? []);

  const result = await step("ai", () =>
    (deps.describer ?? getDescriber()).describe({
      system,
      text,
      frames: frames.map((f) => ({ label: frameLabel(f, slot.startMs), jpeg: f.jpeg })),
      model: AI_MODELS.claudeFor(file.aiTier),
    }),
  );
  const style = NetflixADValidator.validateCharacterDescription(result.text, NETFLIX_AD_STANDARDS);
  const costUsd = estimateCostUsd(result.model, result.inputTokens, result.outputTokens);
  console.log(
    `[draft] file ${fileId} slot ${segmentId}: ${result.provider}/${result.model}, ` +
      `${result.inputTokens} in / ${result.outputTokens} out tokens, ~$${costUsd?.toFixed(4) ?? "?"}`,
  );

  return {
    segmentId,
    text: result.text,
    fit: checkFit(result.text, gapSeconds),
    style: { issues: style.issues, suggestions: style.suggestions },
    frames: frames.map((f) => ({ ms: f.ms, role: f.role })),
    usage: {
      provider: result.provider,
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      costUsd,
    },
  };
}

/**
 * Drafts every EMPTY description slot and saves the drafts. Slots that
 * already have text (from a person or an earlier draft) are never touched.
 */
/**
 * `onlyIds`: draft just these slots (the editor sends one at a time, so each
 * request is short and it can show progress). Omitted: every empty slot.
 */
export async function draftEmptySlots(fileId: number, deps: DraftDeps = {}, onlyIds?: number[]) {
  const rows = await getOrCreateScript(fileId);
  if (rows === null) throw new DraftError("File not found", 404);
  await assertReady(fileId);
  const adSlots = rows.filter((r) => r.type === "ad");
  const wanted = onlyIds ? new Set(onlyIds) : null;
  const allEmpty = adSlots.filter((r) => r.description.trim() === "" && (!wanted || wanted.has(r.id)));
  // One request never drafts more than MAX_DRAFT_BATCH slots; the rest wait for the next request.
  const empty = allEmpty.slice(0, MAX_DRAFT_BATCH);
  const drafts: Draft[] = [];
  const failed: Array<{ segmentId: number; error: string }> = [];
  const describer = deps.describer ?? getDescriber();

  for (const slot of empty) {
    try {
      const d = await draftForSlot(fileId, slot.id, { ...deps, describer, skipReadinessCheck: true });
      // Re-check just before saving, in case the writer typed something meanwhile.
      const current = (await getOrCreateScript(fileId))?.find((r) => r.id === slot.id);
      if (current && current.description.trim() === "" && d.text) {
        await saveSegmentEdit(fileId, slot.id, { description: d.text });
        drafts.push(d);
      }
    } catch (e) {
      if (e instanceof AiLimitError) throw e; // a limit stops the whole batch, not just this slot
      failed.push({ segmentId: slot.id, error: e instanceof Error ? e.message : String(e) });
    }
  }

  const costs = drafts.map((d) => d.usage.costUsd);
  return {
    drafted: drafts.length,
    /** Empty slots left for a later request (more than MAX_DRAFT_BATCH were asked for). */
    remaining: allEmpty.length - empty.length,
    skippedWithText: (wanted ? adSlots.filter((r) => wanted.has(r.id)) : adSlots).filter((r) => r.description.trim() !== "").length,
    failed,
    overLength: drafts.filter((d) => !d.fit.fits).map((d) => ({ segmentId: d.segmentId, overBy: d.fit.overBy })),
    estimatedCostUsd: costs.every((c) => c !== null) ? costs.reduce<number>((a, c) => a + (c ?? 0), 0) : null,
    drafts,
  };
}
