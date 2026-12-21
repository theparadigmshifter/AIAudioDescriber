import { cueEvidenceV1, inspectCue, narrationWindows } from "../cue-evidence";
import scene from "../../contracts/narratecue/v1/key-and-chime.json";

const current = { projectRef: scene.projectRef, revision: scene.revision };
const inspect = (overrides: object = {}) => inspectCue({ ...scene, ...overrides }, current);

test("keeps action during speech separate from narration after the chime", () => {
  expect(cueEvidenceV1.parse(JSON.parse(JSON.stringify(scene)))).toEqual(scene);
  expect(inspect()).toEqual({
    schemaVersion: "1.0", revision: scene.revision, segmentId: 7, reasons: [],
    windows: [{ startMs: 843000, endMs: 845900, maxChars: 43 }],
  });
  expect(inspect({ take: { startMs: 843000, durationMs: 2900 } }).reasons).toEqual([]);
  for (const take of [{ startMs: 843000, durationMs: 2901 }, { startMs: 842999, durationMs: 10 }]) {
    expect(inspect({ take }).reasons).toContain("take_outside_window");
  }
});

test("combines overlapping protections, ignores outside sounds and preserves separate slots", () => {
  const gap = { startMs: 1000, endMs: 5000 };
  const cuts = [{ startMs: 2350, endMs: 3000 }, { startMs: 2000, endMs: 2600 },
    { startMs: 6000, endMs: 6500 }, { startMs: 0, endMs: 1000 }];
  expect(narrationWindows(gap, cuts)).toEqual([
    { startMs: 1000, endMs: 1800, maxChars: 12 },
    { startMs: 3000, endMs: 4800, maxChars: 27 },
  ]);
  expect(cuts[0].startMs).toBe(2350);
  expect(inspect({ gap, protected: cuts.map(r => ({ ...r, reason: "lyrics" })),
    take: { startMs: 1000, durationMs: 2000 } }).reasons).toContain("take_outside_window");
});

test("no slot, missing take and disputed action all require review", () => {
  expect(inspect({ events: [{ ...scene.events[0], evidence: "disputed" }],
    protected: [{ ...scene.gap, reason: "silence" }], take: undefined }).reasons)
    .toEqual(["check_picture", "no_safe_window", "take_unmeasured"]);
});

test.each([
  { projectRef: "other" }, { revision: "other" }, { schemaVersion: "2.0" },
  { timeBasis: "timecode" }, { durationMs: 500 }, { segmentId: -1 },
  { events: [...scene.events, ...scene.events] }, { take: { startMs: 1.5, durationMs: 5 } },
  { mediaUrl: "https://example.invalid" }, { approvedForExport: true },
  { gap: { startMs: 3000, endMs: 2000 } },
])("invalid or stale evidence fails closed, case %#", bad => {
  expect(() => inspect(bad)).toThrow();
});

describe("1.1 local picture signals", () => {
  const evidence = {
    ...scene, schemaVersion: "1.1", speechSource: "unavailable", scan: { startMs: 840000, endMs: 846100 },
    events: [], protected: [], take: { startMs: scene.gap.startMs, durationMs: 2650 },
  };

  test("a static scene still offers provisional timing without inventing an action", () => {
    expect(inspectCue(evidence, current).reasons).toEqual(["check_audio", "check_picture"]);
    expect(cueEvidenceV1.safeParse(evidence).success).toBe(false);
    expect(cueEvidenceV1.parse(scene)).toEqual(scene);
  });

  test("an unread tail must stay protected", () => {
    const partial = { ...evidence, scan: { startMs: 840000, endMs: 844000 } };
    expect(() => inspectCue(partial, current)).toThrow();
    const protectedTail = [{ startMs: 844000, endMs: 846100, reason: "uncertain", source: "unread" }];
    const qc = inspectCue({ ...partial, protected: protectedTail }, current);
    expect(qc.windows).toEqual([{ startMs: 842400, endMs: 843800, maxChars: 21 }]);
    expect(qc.reasons).toContain("take_outside_window");
  });

  test("cannot assert a character action, leak a URL, use a stale cut or claim approval", () => {
    for (const extra of [{ events: scene.events }, { mediaUrl: "https://example.invalid" },
      { revision: "stale" }, { approved: true }, { take: { startMs: 1, durationMs: 20 } }]) {
      expect(() => inspectCue({ ...evidence, ...extra }, current)).toThrow();
    }
  });
});
