import { modes, scoreCase, scoreRuns } from "../test-support/vision-score";

const clip = { id: "turn", anchorMs: 6000, events: [["turn_left", "left", 6100]] };
const hint = { kind: "turn_left", region: "left", beforeMs: 5600, afterMs: 6200 };
const run = { id: clip.id, mode: "adaptive", samples: 12, elapsedMs: 2100, rgbBytes: 100, hints: [hint] };

it("matches only once at the closest supported time and keeps direction, side and clock errors visible", () => {
  const wrong = [{ ...hint, region: "right" }, { ...hint, kind: "turn_right" }, { ...hint, afterMs: 6601 }];
  expect(scoreCase(clip, { ...run, hints: wrong }).missed).toEqual(clip.events);
  const duplicate = { ...hint, afterMs: 6600 };
  expect(scoreCase(clip, { ...run, hints: [duplicate, hint] })).toMatchObject({
    matched: [{ errorMs: 100 }], extra: [duplicate], missed: [],
  });
  expect(scoreCase(clip, { ...run, hints: [duplicate] }).matched).toHaveLength(1);
});

it("rejects wrong cases, duplicate references, invalid timestamps and invented actions", () => {
  expect(() => scoreCase({ ...clip, id: "x" }, run)).toThrow();
  expect(() => scoreCase({ ...clip, events: [...clip.events, ...clip.events] }, run)).toThrow();
  for (const patch of [{ beforeMs: 3999 }, { afterMs: 8000 }, { kind: "intent" }]) {
    expect(() => scoreCase(clip, { ...run, hints: [{ ...hint, ...patch }] })).toThrow();
  }
});

it("keeps negative windows in the exposure denominator and leaves undefined metrics empty", () => {
  const runs = modes.map(mode => ({ ...run, mode }));
  expect(scoreRuns([{ ...clip, events: [] }], runs)[0]).toMatchObject({
    extraPerMin: 15, recall: null, medianAbsoluteErrorMs: null, peakWorkerKiB: null,
  });
  expect(scoreRuns([clip], runs)[0]).toMatchObject({ recall: 1, extraPerMin: 0, medianAbsoluteErrorMs: 100 });
  expect(() => scoreRuns([clip], runs.slice(1))).toThrow();
  expect(() => scoreRuns([clip], [...runs.slice(1), runs[1]])).toThrow();
});

it("reproduces the recorded movement baseline separately from generated controls", () => {
  const { cases } = require("../../golden/vision/labels.json");
  const { results } = require("../../golden/results/2026-12-18-movement.json");
  const scores = scoreRuns(cases, results.filter(({ id }: { id: string }) => !["pan", "cuts"].includes(id)));
  expect(scores.find(s => s.mode === "adaptive")).toMatchObject({
    matched: 9, expected: 18, extra: 2, extraPerMin: 1.5, medianAbsoluteErrorMs: 167,
  });
  expect(scores.find(s => s.mode === "burst")).toMatchObject({ matched: 11, extra: 4 });
});

it("counts retry work separately from unique timestamps and includes it in total frame cost", () => {
  const runs = modes.map(mode => ({ ...run, mode, refinedFrames: mode === "adaptive" ? 20 : 0 }));
  const scores = scoreRuns([clip], runs);
  expect(scores.find(s => s.mode === "adaptive")).toMatchObject({ samples: 32, refinements: 1 });
  expect(scores.find(s => s.mode === "4fps")).toMatchObject({ samples: 12, refinements: 0 });
});
