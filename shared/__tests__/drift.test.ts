import { detectDrift, driftTime, DRIFT_RATIOS } from "../drift";

// A made-up programme: speech starts at uneven times, as in real dialogue.
function speech(n: number, seed = 7): number[] {
  let x = seed, t = 2000;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    t += 1500 + (x % 9000);
    out.push(t);
  }
  return out;
}
const ratio = (id: string) => DRIFT_RATIOS.find((r) => r.id === id)!;

describe("caption drift", () => {
  const onsets = speech(200);

  it("finds captions timed for 25 fps on a 24 fps video, and the fix lands them on speech", () => {
    const r = ratio("25>24");
    // Captions made for the 25 fps version: every time is 24/25 of the film's.
    const starts = onsets.slice(0, 120).map((t) => Math.round(t / r.factor));
    const d = detectDrift(starts, onsets, 24);
    expect(d).toMatchObject({ apply: true, reason: "fixed" });
    expect(d.best.ratio?.id).toBe("25>24");
    const fixed = starts.map((s) => driftTime(s, d.best));
    fixed.forEach((t, i) => expect(Math.abs(t - onsets[i])).toBeLessThanOrEqual(300));
  });

  it("prefers the ratio that matches the video's own frame rate when two are this close", () => {
    const r = ratio("25>23.976");
    const starts = onsets.slice(0, 60).map((t) => Math.round(t / r.factor));
    const d = detectDrift(starts, onsets, 24000 / 1001);
    expect(d.apply).toBe(true);
    expect(d.best.ratio?.videoFps).toBe("23.976");
  });

  it("leaves captions that already fit alone, even when they start a little late", () => {
    const starts = onsets.slice(0, 100).map((t) => t + 120);
    expect(detectDrift(starts, onsets, 24)).toMatchObject({ apply: false, reason: "no-drift" });
  });

  it("doesn't guess with too few lines or too little speech", () => {
    expect(detectDrift(onsets.slice(0, 5), onsets).reason).toBe("too-few-lines");
    expect(detectDrift(onsets.slice(0, 100), onsets.slice(0, 15)).reason).toBe("too-little-speech");
  });

  it("doesn't change times when speech starts don't line up with any speed (e.g. music)", () => {
    const starts = speech(80, 99);
    expect(detectDrift(starts, onsets, 24).apply).toBe(false);
  });

  it("moves times in whole milliseconds, never before zero", () => {
    expect(driftTime(1000, { factor: 25 / 24, offsetMs: 0 })).toBe(1042);
    expect(driftTime(100, { factor: 1, offsetMs: -500 })).toBe(0);
  });
});
