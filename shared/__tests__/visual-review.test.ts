import { sceneEvidence } from "../cue-evidence";
import { evidenceScore, visualQc, visualFit, visualReport } from "../visual-review";

const refs = { projectRef: "a".repeat(24), revision: "b".repeat(24), segmentId: 7 };
const scene = sceneEvidence.parse({
  ...refs, schemaVersion: "1.1", timeBasis: "source-ms", durationMs: 12000,
  gap: { startMs: 3000, endMs: 9000 }, scan: { startMs: 1000, endMs: 9000 },
  events: [{ eventId: "cut", evidence: "uncertain", kind: "cut", startMs: 4100, endMs: 4150 }],
  speechSource: "programme",
  protected: [
    { startMs: 1000, endMs: 3600, source: "script", reason: "speech" },
    { startMs: 4100, endMs: 4700, source: "levels", reason: "sound" },
  ],
});
const report = visualReport.parse({
  ...refs, version: "visual-review-1", timeBasis: "source-ms", anchorMs: 3500,
  samplesMs: [2800, 3000, 3200, 3500, 4200, 4500, 4700, 5000], reviewRequired: true,
  hints: [{ kind: "hand_up", region: "frame", before: 0, after: 3 },
          { kind: "pan_left", region: "frame", before: 4, after: 7 }],
});

it("protects dialogue and sound, warns on a cut and waits for the observed movement", () => {
  expect(visualFit(scene, report, 0, "A hand rises.")).toMatchObject({
    before: 2800, after: 3500, duringSpeech: true, cutBeforePause: true,
    window: { startMs: 4700, endMs: 8800, maxChars: 61 },
  });
  expect(visualFit(scene, report, 1, "The view shifts left.")).toMatchObject({
    duringSpeech: false, cutBeforePause: false, window: { startMs: 5000 },
  });
  expect(visualFit(scene, report, 0, "x".repeat(62)).window).toBeUndefined();
});

it("never schedules across projects, lines, revisions or scan boundaries", () => {
  for (const patch of [{ revision: "c".repeat(24) }, { projectRef: "d".repeat(24) },
    { segmentId: 8 }, { anchorMs: 0 }, { samplesMs: [999, ...report.samplesMs.slice(1)] }]) {
    expect(() => visualFit(scene, { ...report, ...patch }, 0, "A hand rises.")).toThrow();
  }
  expect(() => visualFit(scene, report, 2, "Eyes close.")).toThrow();
});

it("rejects extra data, claims about intent, invalid timing and unsupported locations", () => {
  const hint = report.hints[0];
  for (const patch of [{ reviewRequired: false }, { raw: "pixels" }, { samplesMs: [3500, 3500], hints: [] },
    { anchorMs: 9000 }, { hints: Array(9).fill(hint) }]) {
    expect(visualReport.safeParse({ ...report, ...patch }).success).toBe(false);
  }
  for (const patch of [{ kind: "lying" }, { landmarks: [] }, { region: "left" }, { kind: "face_each_other" },
    { before: 3 }, { after: 1 }, { after: 7 }, { after: 8 }]) {
    expect(visualReport.safeParse({ ...report, hints: [{ ...hint, ...patch }] }).success).toBe(false);
  }
});

it("accepts scores only for the matching movement, screen region and source samples", () => {
  const checks = report.hints.map((h, i) => ({ ...h, earlier: i === 1, later: i === 0 }));
  const qc = { version: "visual-qc-1", report, checks };
  expect(visualQc.parse(qc).checks.map(evidenceScore)).toEqual([2, 2]);
  expect(evidenceScore({ ...checks[0], later: false })).toBe(1);
  expect(evidenceScore({ ...checks[0], earlier: true })).toBe(3);
  expect(visualReport.safeParse({ ...report, checks }).success).toBe(false);
  for (const change of [{ checks: [] }, { checks: checks.slice().reverse() }, { version: "visual-qc-2" },
    ...[{ kind: "hand_down" }, { region: "left" }, { after: 5 }, { earlier: true }, { approved: true }]
      .map(fields => ({ checks: [{ ...checks[0], ...fields }, checks[1]] }))]) {
    expect(visualQc.safeParse({ ...qc, ...change }).success).toBe(false);
  }
});
