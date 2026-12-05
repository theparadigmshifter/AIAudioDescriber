import { planFrames } from "../frames";

const inside = (f: ReturnType<typeof planFrames>) => f.filter((x) => x.role === "inside" || x.role === "cut");

describe("planFrames", () => {
  test("about one frame per second inside, plus one either side", () => {
    const f = planFrames(10_000, 15_000);
    expect(inside(f)).toHaveLength(5);
    expect(f[0]).toEqual({ ms: 9_500, role: "before" });
    expect(f[f.length - 1]).toEqual({ ms: 15_500, role: "after" });
    expect(inside(f).every((x) => x.ms > 10_000 && x.ms < 15_000)).toBe(true);
  });

  test("at least 3 inside even for a short gap", () => {
    expect(inside(planFrames(2_000, 2_600))).toHaveLength(3);
  });

  test("at most 8 inside for a long gap", () => {
    expect(inside(planFrames(0, 60_000))).toHaveLength(8);
  });

  test("no frame before the start of the video or after its end", () => {
    const f = planFrames(0, 3_000, { videoEndMs: 3_200 });
    expect(f.some((x) => x.role === "before")).toBe(false);
    expect(f.some((x) => x.role === "after")).toBe(false);
  });

  test("camera cuts replace the nearest frame and keep the total", () => {
    const f = planFrames(10_000, 15_000, { cutsMs: [12_100, 99_000] });
    expect(inside(f)).toHaveLength(5);
    expect(f.filter((x) => x.role === "cut")).toEqual([{ ms: 12_140, role: "cut" }]);
    const ms = f.map((x) => x.ms);
    expect([...ms].sort((a, b) => a - b)).toEqual(ms);
  });

  test("more cuts than slots: capped", () => {
    const cuts = Array.from({ length: 20 }, (_, i) => 10_000 + i * 240 + 100);
    expect(inside(planFrames(10_000, 15_000, { cutsMs: cuts })).length).toBe(5);
  });

  test("whole milliseconds only", () => {
    expect(planFrames(1_000.4, 3_333.3).every((x) => Number.isInteger(x.ms))).toBe(true);
  });
});
