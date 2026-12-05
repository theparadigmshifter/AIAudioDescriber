/**
 * Private projects. Each project belongs to the person who uploaded it; only
 * they and the app's owner can open it. A project with no owner (made before
 * projects were private, or left by a removed tester) is the owner's.
 *
 * One gatekeeper sits in front of every route that opens a project, so a new
 * route is covered without remembering to add a check. Someone else's project
 * answers "not found", the same as one that does not exist.
 */
import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { File } from "@shared/schema";
import type { IStorage } from "../storage";
import { isOwner } from "./index";

export interface Viewer {
  userId: number;
  owner: boolean;
}

export function viewerOf(req: Request): Viewer | null {
  const userId = req.session?.userId;
  if (!userId) return null;
  return { userId, owner: isOwner(req.session?.username) };
}

export function canSee(file: Pick<File, "ownerId">, viewer: Viewer): boolean {
  if (viewer.owner) return true;
  return file.ownerId != null && file.ownerId === viewer.userId;
}

/** The project list a person may see. */
export function visibleTo<T extends Pick<File, "ownerId">>(list: T[], viewer: Viewer): T[] {
  return list.filter((f) => canSee(f, viewer));
}

// Paths (under /api) whose next part is a project number. Some put a word in
// between: /analysis/transcript/12, /ocr/process/12, /ocr/thumbnail/12/x.jpg.
const PROJECT_PATHS = new Set(["files", "script", "analysis", "ocr"]);
const IN_BETWEEN = new Set(["transcript", "speakers", "enhance-ad", "process", "thumbnail"]);
// The only non-numeric word allowed where a project number would go.
const NOT_A_PROJECT: Record<string, Set<string>> = { files: new Set(["upload"]) };

const NUMBER = /^[0-9]{1,9}$/;

/**
 * Every project number a request names: in its path, its JSON body or its
 * query. `"bad"` if one is malformed (e.g. "12abc", which parseInt would read as 12).
 */
export function projectIdsIn(req: Request): number[] | "bad" {
  const ids: number[] = [];
  // Express matches paths without regard to case, so compare in lower case.
  const parts = req.path.split("/").filter(Boolean);
  const head = parts[0]?.toLowerCase();
  if (head && PROJECT_PATHS.has(head)) {
    let i = 1;
    if (parts[i] && IN_BETWEEN.has(parts[i].toLowerCase()) && parts[i + 1] !== undefined) i++;
    const part = parts[i];
    if (part !== undefined && !NOT_A_PROJECT[head]?.has(part.toLowerCase())) {
      if (!NUMBER.test(part)) return "bad";
      ids.push(Number(part));
    }
  }
  for (const source of [req.body, req.query] as unknown[]) {
    if (!source || typeof source !== "object" || !("fileId" in source)) continue;
    const v = (source as Record<string, unknown>).fileId;
    if (v === undefined || v === null || v === "") continue;
    if ((typeof v !== "number" && typeof v !== "string") || !NUMBER.test(String(v))) return "bad";
    ids.push(Number(v));
  }
  return ids;
}

function notFound(res: Response) {
  res.status(404).json({ error: "File not found" });
}

/** Mount once on /api, after sign-in and body parsing, before the project routes. */
export function projectGate(storage: IStorage): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ids = projectIdsIn(req);
      if (ids === "bad") return notFound(res);
      if (ids.length === 0) return next();
      const viewer = viewerOf(req);
      if (!viewer) return res.status(401).json({ error: "Please sign in." });
      for (const id of ids) {
        const file = await storage.getFile(id);
        if (!file || !canSee(file, viewer)) return notFound(res);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

// Speaker thumbnails are named speaker_<project>_<speaker>_<second>.jpg.
const SPEAKER_THUMB = /^speaker_([0-9]{1,9})_/i;

/** In front of /thumbnails/:name: a speaker picture is shown only to whoever may open its project. */
export function thumbnailGate(storage: IStorage): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const m = SPEAKER_THUMB.exec(req.params.name ?? "");
      if (!m) return next();
      const viewer = viewerOf(req);
      const file = await storage.getFile(Number(m[1]));
      if (!viewer || !file || !canSee(file, viewer)) return res.status(404).end();
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * In front of /uploads: a project's working copy of its video is served only
 * to whoever may open the project. A file that belongs to no project is the owner's.
 */
export function uploadsGate(storage: IStorage): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const viewer = viewerOf(req);
      if (!viewer) return res.status(404).end();
      if (viewer.owner) return next();
      let name: string;
      try {
        name = decodeURIComponent(req.path.replace(/^\/+/, ""));
      } catch {
        return res.status(404).end();
      }
      const file = name ? (await storage.getFiles()).find((f) => f.fileName === name) : undefined;
      if (!file || !canSee(file, viewer)) return res.status(404).end();
      next();
    } catch (err) {
      next(err);
    }
  };
}
