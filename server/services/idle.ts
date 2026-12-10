/**
 * Auto-sleep on AWS (owner's go Dec 10, 2026: "sleep after 1 hour idle, wake on visit").
 *
 * The app counts itself idle when nobody signed in has used it and no
 * background job has run for IDLE_AFTER_MS. While idle it writes one
 * "[IDLE]" log line every few minutes. deploy/aws/auto-sleep.sh turns those
 * lines into an alarm that switches the app off (0 copies). A visit while
 * it is off wakes it (the load balancer's "no server" answer raises a second
 * alarm). Visits that aren't signed in (bots, scanners, health checks) don't
 * keep it awake.
 */
import type { Request, Response, NextFunction, RequestHandler } from "express";

export const IDLE_AFTER_MS = 60 * 60 * 1000;
const CHECK_EVERY_MS = 5 * 60 * 1000;

export function idleTracker(opts: { busy: () => boolean; now?: () => number; log?: (line: string) => void; idleAfterMs?: number }) {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? ((line: string) => console.log(line));
  const idleAfterMs = opts.idleAfterMs ?? IDLE_AFTER_MS;
  let last = now(); // starting up counts as activity: a fresh copy stays on at least an hour

  /** Marks a signed-in request as activity. */
  const middleware: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    if (req.session?.userId != null) last = now();
    next();
  };

  /** One look: writes the [IDLE] line when idle long enough. Returns whether it did. */
  function check(): boolean {
    if (opts.busy()) { last = now(); return false; }
    const quietMs = now() - last;
    if (quietMs < idleAfterMs) return false;
    log(`[IDLE] ${JSON.stringify({ quietMinutes: Math.floor(quietMs / 60000) })}`);
    return true;
  }

  function start(): void {
    const t = setInterval(check, CHECK_EVERY_MS);
    t.unref?.();
  }

  return { middleware, check, start };
}
