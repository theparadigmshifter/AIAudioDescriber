/**
 * Error replies that do not leak how the app is built. When the server fails
 * (status 500 and up) a user gets a plain message and a short reference; the
 * real error goes only to the server log under that reference. Problems with
 * the request itself (4xx) keep their own message, which is written for users.
 *
 * On in production; set AIAD_SHOW_ERRORS=1 to see full errors while testing.
 */
import type { NextFunction, Request, Response } from "express";
import { randomBytes } from "crypto";

export const SERVER_ERROR = "Something went wrong on our side. If it keeps happening, send us the reference.";
const LEAKY_KEYS = ["error", "message", "details", "detail", "stack", "cause", "code"];

export function hidingErrors(): boolean {
  return process.env.NODE_ENV === "production" && process.env.AIAD_SHOW_ERRORS !== "1";
}

const newRef = () => randomBytes(4).toString("hex");

/**
 * A short reference for every request (H2 item 5): sent back as X-Request-Id,
 * written next to any server error in the log, and shown to the person as the
 * reference to send us. A safe id from the load balancer is kept.
 */
export function requestId() {
  return (req: Request, res: Response, next: NextFunction) => {
    const given = req.get("x-request-id");
    const id = given && /^[\w-]{1,64}$/.test(given) ? given : newRef();
    res.locals.requestId = id;
    res.set("X-Request-Id", id);
    next();
  };
}
const refOf = (res: Response): string => (typeof res.locals?.requestId === "string" ? res.locals.requestId : newRef());

/**
 * One log line that alarms can watch for (CloudWatch metric filter on "[ALERT]").
 * Only what's needed to find the problem: never passwords, keys or script text.
 */
export function alert(what: string, details: Record<string, unknown> = {}) {
  console.error("[ALERT] " + JSON.stringify({ what, at: new Date().toISOString(), ...details }));
}

/** Replaces the error text in any 5xx JSON reply with a plain message and a reference. */
export function hideServerErrors(enabled = hidingErrors()) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!enabled) return next();
    const json = res.json.bind(res);
    res.json = (body?: unknown) => {
      if (res.statusCode < 500 || !body || typeof body !== "object" || Array.isArray(body)) return json(body);
      const ref = refOf(res);
      console.error(`[error ${ref}] ${req.method} ${req.path} ${res.statusCode}`, body);
      if (!res.locals.alerted) alert("server_error", { ref, method: req.method, path: req.path, status: res.statusCode });
      const safe: Record<string, unknown> = { ...(body as Record<string, unknown>) };
      for (const k of LEAKY_KEYS) delete safe[k];
      return json({ ...safe, error: SERVER_ERROR, ref });
    };
    next();
  };
}

/** Last stop for thrown errors: a short, safe reply, the details in the log. Never re-throws. */
export function errorHandler(show = !hidingErrors()) {
  // Express knows an error handler by its four arguments.
  return (err: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const known = knownProblem(err);
    if (known) return res.status(known.status).json({ error: known.message });
    const status = Number(err?.status || err?.statusCode) || 500;
    if (status < 500 && err?.expose) return res.status(status).json({ error: String(err.message) });
    const ref = refOf(res);
    console.error(`[error ${ref}] ${req.method} ${req.path}`, err);
    if (status >= 500 || status < 400) {
      alert("server_error", { ref, method: req.method, path: req.path, status: status >= 400 ? status : 500 });
      res.locals.alerted = true; // the reply passes hideServerErrors next: one alert per error
    }
    res.status(status >= 400 ? status : 500).json(show ? { error: String(err?.message ?? err), ref } : { error: SERVER_ERROR, ref });
  };
}

/** Upload and request-body problems users can fix themselves. */
function knownProblem(err: any): { status: number; message: string } | null {
  switch (err?.code) {
    case "LIMIT_FILE_SIZE": return { status: 413, message: "That file is too large." };
    case "LIMIT_FILE_COUNT":
    case "LIMIT_UNEXPECTED_FILE": return { status: 400, message: "Unexpected file in the upload." };
    case "LIMIT_FIELD_VALUE":
    case "LIMIT_FIELD_COUNT":
    case "LIMIT_PART_COUNT": return { status: 400, message: "The upload form was too large." };
  }
  switch (err?.type) {
    case "entity.too.large": return { status: 413, message: "That request is too large." };
    case "entity.parse.failed": return { status: 400, message: "That request was not valid JSON." };
  }
  return null;
}
