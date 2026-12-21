import { alignObjects, alignChecks, combineTurns } from "../services/visual-review";
import { visualQc2, visualQc, visualFit, visualReport, type VisualHint } from "@shared/visual-review";

const report = (hints: VisualHint[], samplesMs = [0, 200, 400, 600, 800, 1000]) => visualReport.parse({
  version: "visual-review-1", projectRef: "a".repeat(24), revision: "b".repeat(24), segmentId: 1,
  timeBasis: "source-ms", anchorMs: 500, samplesMs, hints, reviewRequired: true,
});
const left: VisualHint = { kind: "turn_right", region: "left", before: 0, after: 3 };
const right: VisualHint = { kind: "turn_left", region: "right", before: 1, after: 5 };
const pair: VisualHint = { kind: "face_each_other", region: "pair", before: 0, after: 4 };
const hand: VisualHint = { kind: "hand_up", region: "frame", before: 1, after: 4 };

it("combines only overlapping inward components and keeps their source clock aligned with the rest", () => {
  const merged = combineTurns(report([left, right, hand]), report([pair], [100, 200, 350, 500, 900]), []);
  expect(merged.hints.map(h => [h.kind, merged.samplesMs[h.before], merged.samplesMs[h.after]]))
    .toEqual([["hand_up", 200, 800], ["face_each_other", 100, 900]]);
  expect(merged.reviewRequired).toBe(true);
  const fit = visualFit({
    projectRef: merged.projectRef, revision: merged.revision, segmentId: merged.segmentId,
    durationMs: 6000, schemaVersion: "1.1", timeBasis: "source-ms", speechSource: "programme",
    gap: { startMs: 500, endMs: 6000 }, scan: { startMs: 0, endMs: 6000 }, events: [],
    protected: [{ startMs: 850, endMs: 1300, reason: "speech", source: "detector" }],
  }, merged, 1, "Two people turn toward each other.");
  expect(fit).toMatchObject({ before: 100, after: 900, duringSpeech: true, window: { startMs: 1300 } });
  expect(combineTurns(report([pair]), report([left, right]), []).hints).toEqual([pair]);
  expect(combineTurns(report([left, right]), report([]), []).hints).toEqual([left, right]);
});

it("keeps separate actions and refuses a conflicting, foreign or cut-spanning interaction", () => {
  const away: VisualHint = { ...left, kind: "turn_left" };
  expect(combineTurns(report([away]), report([pair]), []).hints).toEqual([away]);
  const later = report([pair], [1000, 1100, 1200, 1300, 1400]);
  expect(combineTurns(report([left]), later, [900]).hints.map(h => h.kind)).toEqual(["turn_right", "face_each_other"]);
  expect(combineTurns(report([left]), report([pair]), [500]).hints).toEqual([]);
  expect(() => combineTurns(report([left]), { ...later, segmentId: 2 }, [])).toThrow();
});

it("uses the supported second pass for timing and enforces the sample budget", () => {
  const first = report([left]);
  const retry = report([{ ...left, after: 4 }]);
  expect(combineTurns(first, retry, []).hints).toEqual(retry.hints);
  const dense = report([pair], Array.from({ length: 48 }, (_, i) => 1 + i * 25));
  expect(combineTurns(first, dense, [])).toEqual(first);
  expect(combineTurns(first, dense, [400]).hints).toHaveLength(0);
});

it("keeps evidence with the right action after inserting samples and removing single turns", () => {
  const first = report([left, right, hand]);
  const second = report([pair], [100, 200, 350, 500, 900, 950]);
  const merged = combineTurns(first, second, []);
  const passes = [
    { report: second, checks: [{ ...pair, earlier: false, later: true }] },
    { report: first, checks: first.hints.map(h => ({ ...h, earlier: h.kind === "hand_up", later: false })) },
  ];
  expect(alignChecks(merged, passes)).toEqual([
    { ...merged.hints[0], earlier: true, later: false }, { ...merged.hints[1], earlier: false, later: true },
  ]);
  expect(() => alignChecks(merged, [passes[1]])).toThrow("Missing movement evidence");
});

it("keeps the original object evidence times through a dense retry and discards newly detected cuts", () => {
  const base = report([]);
  const dense = report([], [100, 300, 450]);
  const merged = combineTurns(base, dense, []);
  const objects = [{ kind: "toward_mouth" as const, before: 1, focus: 3, after: 5, gap: true }];
  const aligned = alignObjects(objects, base.samplesMs, merged.samplesMs, [200]);
  expect(aligned).toEqual([{ ...objects[0], before: 2, focus: 6, after: 8 }]);
  expect(alignObjects(objects, base.samplesMs, merged.samplesMs, [450])).toEqual([]);
  expect(alignObjects(objects, base.samplesMs, merged.samplesMs, [1000])).toEqual([]);
});

it("keeps object observations review-only and rejects invalid evidence without changing v1", () => {
  const o = { kind: "possible_handoff", before: 0, focus: 2, after: 4, gap: false };
  const qc = { version: "visual-qc-2", report: report([]), checks: [], objects: [o] };
  expect(visualQc2.parse(qc)).toEqual(qc);
  expect(visualQc.safeParse(qc).success).toBe(false);
  for (const invalid of [{ focus: 0 }, { focus: 4 }, { after: 6 }, { before: 1, after: 3 },
    { kind: "drinking" }, { actor: "A" }, { gap: undefined }]) {
    expect(visualQc2.safeParse({ ...qc, objects: [{ ...o, ...invalid }] }).success).toBe(false);
  }
  for (const invalid of [{ objects: [o, o] }, { report: report([hand]) },
    { report: { ...qc.report, reviewRequired: false } },
    { report: report([], [0, 500, 1000, 1500, 1900]) }]) {
    expect(visualQc2.safeParse({ ...qc, ...invalid }).success).toBe(false);
  }
});
