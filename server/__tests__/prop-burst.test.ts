import { selectBurst } from "../services/prop-burst";

const samples = [1000, 1150, 1350];
const select = (stamps: number[], index = 1) => selectBurst(samples, index, stamps, stamps.map(() => false));

it("chooses the nearest new source times around a gap on an irregular clock", () => {
  expect(select([1000, 1068, 1117, 1150, 1179, 1258, 1350])).toEqual([{ t: 1117, i: 2 }, { t: 1179, i: 4 }]);
  expect(selectBurst([1000, 1100, 1200], 1, [1000, 1100, 1200], [false, false, false])).toEqual([]);
});

it("declines one-sided, duplicated, disordered, invalid or distant frames", () => {
  for (const stamps of [[1100], [1150, 1183], [1117, 1183, 1183], [1183, 1117],
    [1117, NaN], [1039, 1183], [1117, 1261]]) expect(select(stamps)).toEqual([]);
  for (const index of [-1, 0, 0.5, 2, 3]) expect(select([1117, 1183], index)).toEqual([]);
});

it("rejects cuts even on frames outside the requested pair", () => {
  expect(selectBurst(samples, 1, [1100, 1117, 1183], [true, false, false])).toEqual([]);
  expect(selectBurst(samples, 1, [1117, 1183], [false])).toEqual([]);
});
