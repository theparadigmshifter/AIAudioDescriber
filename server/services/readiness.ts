/**
 * Is this project ready for AI drafting? (Owner rule, to keep generative
 * cost under control; see shared/review.ts.)
 *   - the cast list is approved, and
 *   - the script is approved, if its transcription confidence is below the threshold.
 */
import { REVIEW, scriptConfidence, type ScriptConfidence } from "@shared/review";
import { storage } from "../storage";
import { getCharacters } from "./character-store";
import { getOrCreateScript } from "./script-store";

export interface Readiness {
  cast: { approved: boolean; approvedAt: string | null; count: number };
  script: ScriptConfidence & { threshold: number; approved: boolean; approvedAt: string | null };
  ready: boolean;
  /** What still needs doing, in plain words. Empty when ready. */
  blockers: string[];
}

export async function getReadiness(fileId: number): Promise<Readiness | null> {
  const characters = await getCharacters(fileId);
  const file = await storage.getFile(fileId);
  const rows = await getOrCreateScript(fileId);
  if (!file || rows === null || characters === null) return null;

  const conf = scriptConfidence(rows);
  const castApproved = !!file.castApprovedAt;
  const scriptApproved = !!file.scriptApprovedAt;
  const blockers: string[] = [];
  if (!castApproved) blockers.push("Approve the cast list (names and looks) before AI drafting.");
  if (conf.needsApproval && !scriptApproved) {
    blockers.push(
      `Review and approve the dialogue script: transcription confidence is ${Math.round((conf.score ?? 0) * 100)}%, ` +
        `below the ${Math.round(REVIEW.SCRIPT_CONFIDENCE_MIN * 100)}% threshold` +
        (conf.lowLines.length ? ` (${conf.lowLines.length} line${conf.lowLines.length === 1 ? "" : "s"} flagged).` : "."),
    );
  }
  return {
    cast: { approved: castApproved, approvedAt: file.castApprovedAt?.toISOString() ?? null, count: characters.length },
    script: {
      ...conf,
      threshold: REVIEW.SCRIPT_CONFIDENCE_MIN,
      approved: scriptApproved,
      approvedAt: file.scriptApprovedAt?.toISOString() ?? null,
    },
    ready: blockers.length === 0,
    blockers,
  };
}

/** Record an approval. Returns false if the file doesn't exist. */
export async function approve(fileId: number, what: "cast" | "script"): Promise<boolean> {
  if ((await getCharacters(fileId)) === null) return false;
  await storage.updateFile(fileId, what === "cast" ? { castApprovedAt: new Date() } : { scriptApprovedAt: new Date() });
  return true;
}
