import { syncStep, SYNC_NUDGE, SYNC_SETTLE_MS } from "../../client/src/components/stem-player-math";

const settled = SYNC_SETTLE_MS + 1;

describe("narrator sync (no jumps for small gaps)", () => {
  it("leaves a narrator that is in step alone", () => {
    expect(syncStep(50, 1, 1, settled)).toEqual({ jump: false, rate: 1 });
  });
  it("speeds a narrator that is a little behind, slows one a little ahead, at any speed", () => {
    expect(syncStep(200, 1, 1, settled)).toEqual({ jump: false, rate: 1 + SYNC_NUDGE });
    expect(syncStep(-200, 1.5, 1.5, settled)).toEqual({ jump: false, rate: 1.5 * (1 - SYNC_NUDGE) });
  });
  it("keeps nudging until the gap is nearly closed, then plays at the picture's speed", () => {
    expect(syncStep(60, 1, 1 + SYNC_NUDGE, settled).rate).toBe(1 + SYNC_NUDGE);
    expect(syncStep(20, 1, 1 + SYNC_NUDGE, settled).rate).toBe(1);
  });
  it("jumps only for a big gap, and not again while the last jump settles", () => {
    expect(syncStep(2000, 1, 1, settled)).toEqual({ jump: true, rate: 1 });
    expect(syncStep(2000, 1, 1, 200)).toEqual({ jump: false, rate: 1 });
  });
});
