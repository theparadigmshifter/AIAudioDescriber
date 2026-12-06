/**
 * The final export check for one project (rules in shared/final-check.ts),
 * and the gate the Final export routes go through.
 */
import crypto from "crypto";
import type { ScriptSegment } from "@shared/schema";
import { audioKey, finalCheck, type CheckFacts, type FinalCheck } from "@shared/final-check";
import { storage } from "../storage";
import { getOrCreateScript } from "./script-store";

export async function checkFacts(fileId: number, rows: ScriptSegment[]): Promise<CheckFacts> {
  const facts: CheckFacts = { lockedTakes: {}, takeMs: {}, openComments: await storage.countOpenComments(fileId) };
  for (const r of rows) {
    if (r.type !== "ad" || !r.description.trim()) continue;
    const takes = await storage.listTakes(r.id, 200); // newest first
    const locked = r.lockedTakeId != null ? takes.find((t) => t.id === r.lockedTakeId) : undefined;
    if (locked) facts.lockedTakes[r.id] = { id: locked.id, durationMs: locked.durationMs };
    const using = (r.reviewStatus === "locked" && locked) || takes.find((t) => t.text === r.description);
    facts.takeMs[r.id] = using ? using.durationMs : null;
  }
  return facts;
}

export async function getFinalCheck(fileId: number): Promise<{ check: FinalCheck; rows: ScriptSegment[] } | null> {
  const rows = await getOrCreateScript(fileId);
  if (rows === null || !(await storage.getFile(fileId))) return null;
  return { check: finalCheck(rows, await checkFacts(fileId, rows)), rows };
}

/** A short fingerprint of the script's audio (stored with a built file, compared at Final download). */
export const audioFingerprint = (rows: ScriptSegment[]) => crypto.createHash("sha256").update(audioKey(rows)).digest("hex").slice(0, 24);

/** Why a Final export can't be made now, with the check for the checklist. */
export function gateFailure(check: FinalCheck, kind: "text" | "audio"): { error: string; check: FinalCheck } | null {
  const ready = kind === "text" ? check.readyText : check.readyAudio;
  if (ready) return null;
  const n = check.items.filter((i) => i.severity === "block" && (kind === "audio" || !i.audioOnly)).length;
  return { error: n === 1 ? "Not ready for a final export: 1 thing to fix." : `Not ready for a final export: ${n} things to fix.`, check };
}

/** Reads ?final=1 (anything else is a working export). */
export const wantsFinal = (q: unknown) => q === "1" || q === "true";
