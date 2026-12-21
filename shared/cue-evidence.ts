/**
 * Local Zol10 v1 sidecar for an AD candidate. All intervals are half-open
 * milliseconds on the source cut. Observation and narration need not overlap.
 * Keep media, names, prompts, URLs and delivery permissions out of this object.
 */
import { z } from "zod";
import { availableSeconds, isUsableGap, maxCharsForGap } from "./timing";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const ms = z.number().int().nonnegative().safe();
const timeRange = { startMs: ms, endMs: ms };
type Range = { startMs: number; endMs: number };
const ordered = (r: Range) => r.endMs > r.startMs;
const interval = z.object(timeRange).strict().refine(ordered, "Empty or reversed interval");

const observation = z.object({
  ...timeRange, eventId: id,
  kind: z.enum(["action", "reaction", "camera", "text", "reveal"]),
  evidence: z.enum(["observed", "uncertain", "disputed"]),
}).strict().refine(ordered);
const protectedInterval = z.object({
  ...timeRange,
  reason: z.enum(["speech", "lyrics", "sound", "silence", "uncertain"]),
}).strict().refine(ordered);

const base = z.object({
  timeBasis: z.literal("source-ms"),
  projectRef: id, revision: id, segmentId: ms.refine(n => n > 0),
  durationMs: ms,
  gap: interval,
  take: z.object({ startMs: ms, durationMs: ms.refine(n => n > 0) }).strict().optional(),
}).strict();

export const cueEvidenceV1 = base.extend({
  schemaVersion: z.literal("1.0"),
  events: z.array(observation).min(1),
  protected: z.array(protectedInterval),
}).superRefine((cue, ctx) => {
  if ([cue.gap, ...cue.events, ...cue.protected].some(r => r.endMs > cue.durationMs) ||
      (cue.take && cue.take.startMs + cue.take.durationMs > cue.durationMs)) {
    ctx.addIssue({ code: "custom", message: "Interval outside source cut" });
  }
  if (new Set(cue.events.map(e => e.eventId)).size !== cue.events.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate event ID" });
  }
});
export type CueEvidence = z.infer<typeof cueEvidenceV1>;

// A detector can locate a change without knowing who moved or what it meant.
// Keep these signals out of the 1.0 observations read by older consumers.
export const sceneEvidence = base.extend({
  schemaVersion: z.literal("1.1"),
  scan: interval,
  speechSource: z.enum(["programme", "dialogue", "unavailable"]),
  events: z.array(z.object({
    ...timeRange, eventId: id, kind: z.enum(["cut", "picture_change"]),
    evidence: z.literal("uncertain"),
  }).strict().refine(ordered)),
  protected: z.array(z.object({
    ...timeRange, reason: z.enum(["speech", "sound", "uncertain"]),
    source: z.enum(["script", "detector", "levels", "unread"]),
  }).strict().refine(ordered)),
}).superRefine((cue, ctx) => {
  const { scan, gap, take } = cue;
  if (gap.endMs > cue.durationMs || gap.startMs < scan.startMs || gap.startMs >= scan.endMs || scan.endMs > gap.endMs ||
      cue.events.some(r => r.startMs < scan.startMs || r.endMs > scan.endMs) ||
      cue.protected.some(r => r.startMs < scan.startMs || r.endMs > gap.endMs) ||
      (gap.endMs > scan.endMs && !cue.protected.some(r => r.source === "unread" && r.startMs <= scan.endMs && r.endMs === gap.endMs)) ||
      (take && take.startMs !== gap.startMs)) {
    ctx.addIssue({ code: "custom", message: "Timing outside the checked range" });
  }
  if (new Set(cue.events.map(e => e.eventId)).size !== cue.events.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate event ID" });
  }
});
export type SceneEvidence = z.infer<typeof sceneEvidence>;
const supported = z.union([cueEvidenceV1, sceneEvidence]);

/**
 * Protected intervals include any required decay. Use the existing safety
 * margin once before each protected onset or return to dialogue. Overlapping
 * protections merge implicitly. Never add disjoint fragments to fit one take.
 */
export function narrationWindows(gap: Range, protectedTimes: readonly Range[]) {
  const windows: Array<Range & { maxChars: number }> = [];
  let startMs = gap.startMs;
  function add(untilMs: number) {
    const seconds = (untilMs - startMs) / 1000;
    if (isUsableGap(seconds)) windows.push({
      startMs, endMs: startMs + Math.round(availableSeconds(seconds) * 1000),
      maxChars: maxCharsForGap(seconds),
    });
  }
  for (const r of [...protectedTimes].sort((a, b) => a.startMs - b.startMs)) {
    if (r.endMs <= startMs) continue;
    if (r.startMs >= gap.endMs) break;
    add(r.startMs);
    startMs = r.endMs;
  }
  add(gap.endMs);
  return windows;
}

/** Read-only candidate QC. A passing preview conveys no approval or Final rights. */
export function inspectCue(input: unknown, current: Pick<CueEvidence, "projectRef" | "revision">, eventId?: string) {
  const cue = supported.parse(input);
  if (cue.projectRef !== current.projectRef || cue.revision !== current.revision) {
    throw new Error("Evidence belongs to a different project or cut");
  }
  const event = cue.events.find(e => e.eventId === eventId);
  if (eventId !== undefined && !event) throw new Error("Unknown picture change");
  // Selection is an editorial choice. Never suggest narrating a later reveal early.
  const startMs = Math.max(cue.gap.startMs, event?.startMs ?? 0);
  const windows = narrationWindows({ ...cue.gap, startMs }, cue.protected);
  const reasons: string[] = [];
  if (cue.schemaVersion === "1.1" && cue.speechSource === "unavailable") reasons.push("check_audio");
  if (!cue.events.length || cue.events.some(event => event.evidence !== "observed")) reasons.push("check_picture");
  if (!windows.length) reasons.push("no_safe_window");
  const take = cue.take;
  if (!take) reasons.push("take_unmeasured");
  else if (windows.length && !windows.some(w => take.startMs >= w.startMs && take.startMs + take.durationMs <= w.endMs)) {
    reasons.push("take_outside_window");
  }
  return { schemaVersion: cue.schemaVersion, revision: cue.revision, segmentId: cue.segmentId, windows, reasons };
}
