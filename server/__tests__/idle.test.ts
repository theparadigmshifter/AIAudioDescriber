import { idleTracker } from "../services/idle";

describe("auto-sleep idle tracker", () => {
  let t = 0;
  const lines: string[] = [];
  let busy = false;
  const make = () => idleTracker({ busy: () => busy, now: () => t, log: (l) => lines.push(l), idleAfterMs: 60_000 });
  beforeEach(() => { t = 0; lines.length = 0; busy = false; });
  const req = (userId?: number) => ({ session: userId == null ? {} : { userId } }) as any;

  it("stays quiet for the first hour after starting", () => {
    const idle = make();
    t = 59_000;
    expect(idle.check()).toBe(false);
    t = 61_000;
    expect(idle.check()).toBe(true);
    expect(lines[0]).toMatch(/^\[IDLE\] /);
  });

  it("signed-in use keeps it awake; visits that aren't signed in don't", () => {
    const idle = make();
    const next = jest.fn();
    t = 50_000; idle.middleware(req(1), {} as any, next);
    t = 100_000; expect(idle.check()).toBe(false);
    t = 105_000; idle.middleware(req(), {} as any, next);
    t = 111_000; expect(idle.check()).toBe(true);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("a running job keeps it awake and restarts the hour", () => {
    const idle = make();
    busy = true; t = 120_000;
    expect(idle.check()).toBe(false);
    busy = false; t = 170_000;
    expect(idle.check()).toBe(false);
    t = 181_000;
    expect(idle.check()).toBe(true);
  });
});
