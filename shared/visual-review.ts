import { z } from "zod";
import type { SceneEvidence } from "./cue-evidence";
import { narrationWindows } from "./cue-evidence";
import { countChars } from "./timing";

// A separate optional report. Raw frames and coordinates never cross this boundary.
const ms = z.number().int().nonnegative().safe();
const ref = z.string().regex(/^[0-9a-f]{24}$/);
export const visualRequest = z.object({ revision: ref, anchorMs: ms }).strict();
export const hintKind = z.enum([
  "turn_right", "turn_left", "brows_up", "eyes_close", "smile", "smile_fades",
  "hand_up", "hand_down", "face_each_other",
  "pan_right", "pan_left", "tilt_down", "tilt_up", "widen", "tighten",
]);
export const visualHint = z.object({
  kind: hintKind, region: z.enum(["frame", "left", "right", "pair"]),
  before: ms, after: ms,
}).strict();

export const visualReport = z.object({
  version: z.literal("visual-review-1"), projectRef: ref, revision: ref, segmentId: ms.positive(),
  timeBasis: z.literal("source-ms"), anchorMs: ms, reviewRequired: z.literal(true),
  samplesMs: z.array(ms).min(1).max(48),
  hints: z.array(visualHint).max(8),
}).strict().superRefine(({ samplesMs, hints, anchorMs }, ctx) => {
  if (samplesMs.some((t, i) => (i > 0 && t <= samplesMs[i - 1]) || Math.abs(t - anchorMs) > 2000)) {
    ctx.addIssue({ code: "custom", message: "Outside visual review window" });
  }
  for (const hint of hints) {
    if (hint.after < hint.before + 3 || hint.after >= samplesMs.length ||
        samplesMs[hint.after] - samplesMs[hint.before] > 1100 ||
        (["left", "right"].includes(hint.region) &&
          !["turn_right", "turn_left", "brows_up", "eyes_close", "smile", "smile_fades"].includes(hint.kind)) ||
        (hint.kind === "face_each_other") !== (hint.region === "pair")) {
      ctx.addIssue({ code: "custom", message: "Invalid visual evidence" });
    }
  }
});

export type VisualReport = z.infer<typeof visualReport>;
export type VisualHint = z.infer<typeof visualHint>;

// The v1 report remains byte-compatible. Only readers requesting the QC
// envelope receive support checks, bound to the exact hint and sample indices.
export const checkedHint = visualHint.extend({ earlier: z.boolean(), later: z.boolean() }).strict();
export type CheckedHint = z.infer<typeof checkedHint>;
const qcBase = z.object({
  version: z.literal("visual-qc-1"), report: visualReport, checks: z.array(checkedHint).max(8),
}).strict();
function matchingChecks({ report, checks }: z.infer<typeof qcBase>) {
  return checks.length === report.hints.length && checks.every((c, i) => {
    const h = report.hints[i];
    return c.kind === h.kind && c.region === h.region && c.before === h.before && c.after === h.after &&
      (!c.earlier || c.before > 0) && (!c.later || c.after < report.samplesMs.length - 1);
  });
}
export const visualQc = qcBase.refine(matchingChecks, "Movement checks do not match the review");

export const objectHint = z.object({
  kind: z.enum(["toward_mouth", "away_from_mouth", "possible_handoff"]),
  before: ms, focus: ms, after: ms, gap: z.boolean(),
}).strict();
export type ObjectHint = z.infer<typeof objectHint>;
export const visualQc2 = qcBase.extend({
  version: z.literal("visual-qc-2"), objects: z.array(objectHint).max(4),
}).refine(({ report, checks }) => matchingChecks({ report, checks, version: "visual-qc-1" }),
  "Movement checks do not match the review").refine(({ report: { samplesMs }, objects }) =>
  objects.every(({ kind, before, focus, after }, i) =>
    before < focus && focus < after && after >= before + 3 && after < samplesMs.length &&
    samplesMs[after] - samplesMs[before] <= 1800 && (!i || focus >= objects[i - 1].focus) &&
    !objects.slice(0, i).some(previous => previous.kind === kind &&
      samplesMs[focus] - samplesMs[previous.focus] < 1500)), "Invalid object evidence");

// One point for passing pixel QC, plus one per supported timing variation.
// This is an ordinal measure of stability, never a probability or approval.
export function evidenceScore(check: CheckedHint) {
  return 1 + Number(check.earlier) + Number(check.later);
}

/** Wait for the visible result, preserve protected audio, and measure a
 * wording suggestion separately from the take saved for the existing script. */
export function visualFit(scene: SceneEvidence, report: VisualReport, index: number, text: string) {
  const hint = report.hints[index];
  if (!hint || scene.projectRef !== report.projectRef || scene.segmentId !== report.segmentId ||
      scene.revision !== report.revision || report.anchorMs < scene.scan.startMs ||
      report.anchorMs >= scene.scan.endMs || report.samplesMs.some(t => t < scene.scan.startMs || t >= scene.scan.endMs)) {
    throw new Error("This suggestion belongs to another scene");
  }
  const before = report.samplesMs[hint.before], after = report.samplesMs[hint.after];
  const windows = narrationWindows({ startMs: Math.max(scene.gap.startMs, after), endMs: scene.gap.endMs }, scene.protected);
  const chars = countChars(text);
  const window = windows.find(w => w.maxChars >= chars);
  const duringSpeech = scene.protected.some(r => r.reason === "speech" && r.startMs <= after && before < r.endMs);
  const cutBeforePause = !!window && scene.events.some(e =>
    e.kind === "cut" && e.startMs > after && e.startMs <= window.startMs);
  return { before, after, chars, window, duringSpeech, cutBeforePause };
}
