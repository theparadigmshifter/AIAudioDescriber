/**
 * The final export check for one project (rules in shared/final-check.ts),
 * and the gate the Final export routes go through.
 */
import crypto from "crypto";
import type { ScriptSegment, VoiceTake } from "@shared/schema";
import { QC_VERSION, checkTakeWav } from "@shared/audio-qc";
import { readTakeAudio } from "./take-audio";
import { audioKey, finalCheck, type CheckFacts, type FinalCheck } from "@shared/final-check";
import { storage, type IStorage } from "../storage";
import { getOrCreateScript } from "./script-store";
import { checkLeadInFix } from "@shared/retime";

export async function checkFacts(fileId: number, rows: ScriptSegment[]): Promise<CheckFacts> {
  const { facts, unchecked } = await savedCheckFacts(storage, fileId, rows);
  await checkOlderTakes(unchecked, facts);
  return facts;
}

/** Snapshot without creating a script, downloading audio or writing back QC. */
export async function savedCheckFacts(store: IStorage, fileId: number, rows: ScriptSegment[]) {
  const chosen: Record<number, number> = {};
  const facts: CheckFacts = { lockedTakes: {}, takeMs: {}, takeQc: {}, openComments: await store.countOpenComments(fileId) };
  const unchecked: { lineId: number; take: VoiceTake }[] = [];
  for (const r of rows) {
    if (r.type !== "ad" || !r.description.trim()) continue;
    const takes = await store.listTakes(r.id, 200); // newest first
    const locked = r.lockedTakeId != null ? takes.find((t) => t.id === r.lockedTakeId) : undefined;
    if (locked) facts.lockedTakes[r.id] = { id: locked.id, durationMs: locked.durationMs };
    const using = (r.reviewStatus === "locked" && locked) || takes.find((t) => t.text === r.description);
    if (using) chosen[r.id] = using.id;
    facts.takeMs[r.id] = using ? using.durationMs : null;
    if (using && using.qc?.v === QC_VERSION) facts.takeQc![r.id] = using.qc;
    else if (using) unchecked.push({ lineId: r.id, take: using });
  }
  return { facts, unchecked, chosen };
}

/**
 * Takes made before Audio QC (or under older rules) are listened to once,
 * here, and the result is kept with the take. A few at a time; a take whose
 * audio can't be read is skipped (it is checked again next time).
 */
async function checkOlderTakes(list: { lineId: number; take: VoiceTake }[], facts: CheckFacts): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const { lineId, take } = list[next++];
      const wav = await readTakeAudio(take.fileId, take.id);
      const qc = wav ? checkTakeWav(wav) : null;
      if (!qc) continue;
      facts.takeQc![lineId] = qc;
      await storage.setTakeQc(take.id, qc).catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
}

export async function getFinalCheck(fileId: number): Promise<{ check: FinalCheck; rows: ScriptSegment[] } | null> {
  const rows = await getOrCreateScript(fileId);
  if (rows === null) return null;
  const file = await storage.getFile(fileId);
  if (!file) return null;
  return { check: finalCheck(rows, { ...(await checkFacts(fileId, rows)), title: file.originalName }), rows };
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

/**
 * Finalize (owner, Dec 6, 2026): the project is marked done for listening in
 * the Library once its final check passes for audio. Stored on the file as the
 * script's audio fingerprint at that moment, so any later change to a line,
 * time, status or take undoes it by itself.
 */
export function finalizedKey(file: { metadata?: unknown } | null | undefined): string | null {
  const m = file?.metadata as { finalized?: { audioKey?: unknown } } | null | undefined;
  return typeof m?.finalized?.audioKey === "string" ? m.finalized.audioKey : null;
}

export function withFinalized(metadata: unknown, audioKey: string, at = new Date()): Record<string, unknown> {
  const base = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata as Record<string, unknown> : {};
  return { ...base, finalized: { audioKey, at: at.toISOString() } };
}

/** Moves a line out of the lead-in, keeping its status (see checkLeadInFix). */
export async function fixLeadIn(fileId: number, segmentId: number): Promise<{ ok: true; segment: ScriptSegment } | { ok: false; error: string; status: number }> {
  const file = await storage.getFile(fileId);
  const rows = file ? await getOrCreateScript(fileId) : null;
  if (!file || rows === null) return { ok: false, error: "File not found", status: 404 };
  const facts = await checkFacts(fileId, rows);
  const out = checkLeadInFix(rows, segmentId, facts.takeMs[segmentId] ?? null, { startTimecode: file.startTimecode ?? null, frameRate: file.frameRate ?? null });
  if (!out.ok) return { ok: false, error: out.error, status: out.status ?? 400 };
  return { ok: true, segment: await storage.updateScriptSegment(segmentId, { startMs: out.startMs }) };
}
