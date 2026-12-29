import { Router } from "express";
import { asTimeBasis } from "@shared/timecode";
import { getOrCreateScript } from "../services/script-store";
import { getEngine, renderLine } from "../services/tts";
import { storage } from "../storage";
import { applyPronunciations } from "@shared/pronunciation";
import { asLineStatus, reviewAgain, takeDiffers } from "@shared/line-review";
import type { Request } from "express";
import { buildVoPackage } from "../services/vo-package";
import { adTrackInfo, adTrackFile, programPeaks } from "../services/ad-track";
import { describedAudioInfo, describedFile, downloadName } from "../services/described-audio";
import { collectVoLines, programEnd } from "../services/vo-lines";
import { jobRunner } from "../services/job-runner";
import { jobView } from "../services/jobs";
import { localMediaPath } from "../services/media-store";
import type { ScriptSegment, VoiceTake } from "@shared/schema";
import { AD_TIMING } from "@shared/constants";
import { recordTake, reusableTake, takeAudio } from "../services/take-audio";
import { draftName } from "@shared/final-check";
import { visualRequest } from "@shared/visual-review";
import { localVisionAvailable, remoteVisionWorkerConfig, reviewRange, reviewVisuals } from "../services/visual-review";
import { analyzeScene, cueSnapshot } from "../services/scene-check";
import { storedMoments } from "../services/moments";
import { packFile, packInput, packKeptName, publishPackInfo, type PackPart } from "../services/publish-pack";
import { keptLink, type KeptName } from "../services/kept-files";
import { stemFile, stemsInfo, type StemPart } from "../services/dialogue-stem";
import type { Response } from "express";
import { isActiveJob } from "@shared/jobs";
import { mediaStatus } from "@shared/media-retention";
import { audioFingerprint, finalizedKey, gateFailure, getFinalCheck, wantsFinal, withFinalized } from "../services/final-check";
import { REQUEST_SCAN_WAIT_MS, scanRefusal } from "../services/malware-scan";

const userOf = (req: Request): number | null => req.session?.userId ?? null;

/**
 * A Final download of a built audio file (described audio, AD voice-over):
 * the check passes for audio, and the file was built from the script as it is now.
 */
async function finalAudioBlocked(fileId: number, builtKey: string | undefined): Promise<{ status: number; body: object } | null> {
  const got = await getFinalCheck(fileId);
  if (!got) return { status: 404, body: { error: "File not found" } };
  const blocked = gateFailure(got.check, "audio");
  if (blocked) return { status: 409, body: blocked };
  if (builtKey !== audioFingerprint(got.rows)) {
    return { status: 409, body: { error: "The script changed after this file was made. Make it again, then download the final.", stale: true } };
  }
  return null;
}
/** Text the voice reads for this user: the description with their pronunciations applied. */
async function spokenFor(req: Request, text: string): Promise<string> {
  return applyPronunciations(text, await storage.listPronunciations(userOf(req)));
}

/** Listening to description lines with the free scratch voice. */
export const voiceRouter = Router();

/**
 * Sends a finished file as a download. With a bucket, the browser gets it
 * straight from S3 through a short-lived private link (faster on phones; the
 * small server doesn't stream a film): a redirect for plain links, or
 * {link, name} when the page asked with ?link=1 (fetch can't follow a
 * redirect to another site). Without one, or when the kept copy is missing,
 * the disk copy is sent. Checks (final gate) happen before this.
 */
async function sendFinished(req: Request, res: Response, fileId: number, kept: KeptName, local: () => Promise<string | null>, as: string, missing: string) {
  res.set("Cache-Control", "no-store");
  const link = await keptLink(fileId, kept, as).catch(() => null);
  if (link) return req.query.link ? res.json({ link, name: as }) : res.redirect(302, link);
  const p = await local();
  if (!p) return res.status(404).json({ error: missing });
  res.download(p, as);
}

// Voices the current engine offers.
voiceRouter.get("/voices", (_req, res) => {
  const engine = getEngine();
  res.json({ engine: engine.id, paid: engine.paid, defaultVoice: engine.defaultVoice, voices: engine.voices() });
});

// Render one description line to WAV. Uses `text` from the body if given (so
// the writer can hear an unsaved edit), else the saved description. Timing is
// reported in headers: X-Duration-Ms, X-Available-Ms, X-Fits, X-Over-By-Ms,
// X-Chars-To-Cut, X-Speed, X-Stretch, X-Voice.
voiceRouter.post("/script/:fileId/segments/:segmentId/listen", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const segmentId = parseInt(req.params.segmentId);
    const rows = await getOrCreateScript(fileId);
    if (rows === null) return res.status(404).json({ error: "File not found" });
    const slot = rows.find((r) => r.id === segmentId);
    if (!slot) return res.status(404).json({ error: "Segment not found" });
    if (slot.type !== "ad") return res.status(400).json({ error: "Only description lines can be voiced" });

    const text = typeof req.body?.text === "string" ? req.body.text : slot.description;
    if (!text.trim()) return res.status(400).json({ error: "This description is empty" });
    // A voice or speed in the body asks for a new take ("New take"); without them,
    // Play and Listen reuse the take these words already have.
    const wantsNew = typeof req.body?.voice === "string" || Number.isFinite(Number(req.body?.baseSpeed));
    const voice = typeof req.body?.voice === "string" ? req.body.voice : slot.voice;
    const baseSpeed = Number.isFinite(Number(req.body?.baseSpeed)) ? Number(req.body.baseSpeed) : 1;

    // The written text is never changed; only what the voice reads.
    const spoken = await spokenFor(req, text);
    const before = await storage.listTakes(segmentId);
    const reuse = wantsNew ? null : reusableTake(slot, before, text, spoken);
    let take: VoiceTake;
    let wav: Buffer;
    let rendered: Awaited<ReturnType<typeof recordTake>>["line"] | null = null;
    if (reuse) {
      take = reuse;
      wav = await takeAudio(reuse, slot.endMs - slot.startMs, true);
    } else {
      const made = await recordTake(slot, text, spoken, userOf(req), { voice, baseSpeed, urgent: true });
      take = made.take;
      wav = made.line.wav;
      rendered = made.line;
      // An Approved line now renders with a different-sounding take: it needs review again (owner decision, Dec 6 2026).
      const status = asLineStatus(slot.reviewStatus);
      if (reviewAgain(status) !== status && takeDiffers(before[0], take)) {
        await storage.updateScriptSegment(segmentId, { reviewStatus: reviewAgain(status), statusAt: new Date() });
      }
    }
    const takes = reuse ? before : [take, ...before];
    const takeNumber = takes.length - takes.findIndex((t) => t.id === take.id);
    // A kept take reports what was recorded with it (its total speed-up as "speed").
    const overByMs = take.availableMs === null ? 0 : Math.max(0, take.durationMs - take.availableMs);
    const line = rendered ?? {
      durationMs: take.durationMs, availableMs: take.availableMs, fits: take.fits,
      overByMs, charsToCut: Math.ceil((overByMs / 1000) * AD_TIMING.CHARS_PER_SECOND),
      speed: take.speedMilli / 1000, stretch: 1, voice: take.voice, baseSpeed: take.baseSpeedMilli / 1000,
    };
    res.set({
      "Content-Type": "audio/wav",
      "Cache-Control": "no-store",
      "X-Duration-Ms": String(line.durationMs),
      "X-Available-Ms": String(line.availableMs ?? ""),
      "X-Fits": String(line.fits),
      "X-Over-By-Ms": String(line.overByMs),
      "X-Chars-To-Cut": String(line.charsToCut),
      "X-Speed": String(line.speed),
      "X-Stretch": String(line.stretch),
      "X-Voice": line.voice,
      "X-Base-Speed": String(line.baseSpeed),
      "X-Take-Id": String(take.id),
      "X-Take-Number": String(takeNumber),
      "X-Take-New": String(!reuse),
      "X-Pronunciations-Used": String(spoken !== text),
      "Access-Control-Expose-Headers": "X-Duration-Ms, X-Available-Ms, X-Fits, X-Over-By-Ms, X-Chars-To-Cut, X-Speed, X-Stretch, X-Voice, X-Base-Speed, X-Take-Id, X-Take-Number, X-Take-New, X-Pronunciations-Used",
    });
    res.send(wav);
  } catch (error) {
    console.error("[voice] Render failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Could not render this line" });
  }
});

// The takes of one description line, newest first.
voiceRouter.get("/script/:fileId/segments/:segmentId/takes", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const segment = await storage.getScriptSegment(parseInt(req.params.segmentId));
  if (!segment || segment.fileId !== fileId) return res.status(404).json({ error: "Segment not found" });
  const takes = await storage.listTakes(segment.id);
  res.json({ takes: takes.map((t, i) => ({
    id: t.id, number: takes.length - i, voice: t.voice, baseSpeed: t.baseSpeedMilli / 1000, speed: t.speedMilli / 1000,
    durationMs: t.durationMs, availableMs: t.availableMs, fits: t.fits, text: t.text,
    pronunciationsUsed: t.spokenText !== t.text, createdAt: t.createdAt,
  })) });
});

/** Each description line's audio for the voice-over: its locked take, else its
 *  newest take of the words as written now, else (if asked) voiced now. */
// "Voice-over for mixing": a zip with the description voice-over placed on one
// full-length track, each line as its own WAV, and a cue sheet. Each line uses
// its locked take, else its newest take of the words as written now; a line with
// neither is voiced for this download (?missing=skip leaves it out). Nothing is
// stored, and voicing with the scratch voice costs nothing.
voiceRouter.get("/script/:fileId/vo-package", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    const rows = await getOrCreateScript(fileId);
    if (!file || rows === null) return res.status(404).json({ error: "File not found" });
    const final = wantsFinal(req.query.final);
    if (final) {
      const got = await getFinalCheck(fileId);
      const blocked = got && gateFailure(got.check, "audio");
      if (blocked) return res.status(409).json(blocked);
    }
    // A final uses locked takes only (the check made sure every line has one).
    const lines = await collectVoLines(userOf(req), rows, !final && req.query.missing !== "skip");
    const built = buildVoPackage(file, lines, programEnd(file, rows), new Date(), asTimeBasis(req.query.basis));
    const { zip } = built;
    const name = final ? built.name : draftName(built.name);
    res.set({ "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" });
    res.send(zip);
  } catch (error) {
    console.error("[voice] Voice-over package failed:", error);
    res.status(500).json({ error: "Could not build the voice-over download" });
  }
});

// Stem player: the description voice-over as one track. Built only when the
// writer clicks Refresh (POST), then kept; GET info says whether one exists.
voiceRouter.get("/script/:fileId/ad-track/info", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const info = await adTrackInfo(fileId);
  const file = await storage.getFile(fileId);
  const rows = file ? await getOrCreateScript(fileId) : null;
  const key = rows ? audioFingerprint(rows) : null;
  // finalized: Finalize was clicked and nothing changed since (see services/final-check.ts).
  const finalized = key !== null && finalizedKey(file) === key;
  // current: built from the script as it is now (so it can be the final).
  const current = !!info && info.audioKey === key;
  // A finalized project whose track is missing (the server restarted) or older
  // is built again in the background; the job queue keeps it to one at a time.
  // A build that just failed isn't started again by itself for 10 minutes
  // (the Library looks every few seconds while building).
  let building = false, buildFailed = false;
  if (finalized && !current) {
    const last = (await storage.listJobs(fileId, 20)).find((j) => j.kind === "ad_track");
    buildFailed = last?.status === "failed" && !!last.finishedAt && Date.now() - new Date(last.finishedAt).getTime() < 10 * 60_000;
  }
  if (finalized && !current && !buildFailed) {
    try {
      await jobRunner.enqueue({ fileId, kind: "ad_track", userId: userOf(req) });
      building = true;
    } catch (error) {
      console.error("[voice] AD track rebuild failed to start:", error);
    }
  }
  // ready: the Library may offer +AD and AD only.
  if (!info) return res.json({ built: false, current: false, finalized, building, buildFailed, ready: false });
  res.json({ ...info, current, finalized, building, buildFailed, ready: finalized && current });
});

// Finalize (owner, Dec 6, 2026): marks the project done once its final check
// passes for audio, and builds the AD track from the locked takes if needed.
// The Library then offers +AD and AD only.
voiceRouter.post("/script/:fileId/finalize", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    const got = file ? await getFinalCheck(fileId) : null;
    if (!file || !got) return res.status(404).json({ error: "File not found" });
    const blocked = gateFailure(got.check, "audio");
    if (blocked) return res.status(409).json(blocked);
    const key = audioFingerprint(got.rows);
    await storage.updateFile(fileId, { metadata: withFinalized(file.metadata, key) });
    const building = (await adTrackInfo(fileId))?.audioKey !== key;
    if (building) await jobRunner.enqueue({ fileId, kind: "ad_track", userId: userOf(req) });
    res.json({ finalized: true, building });
  } catch (error) {
    console.error("[voice] Finalize failed:", error);
    res.status(500).json({ error: "Could not finalize the project" });
  }
});

// Explicit, read-only inspection behind the same project gate as the editor.
// Bound CPU and memory independently of browser retries. Never log media paths.
const inspecting = new Set<number>();
voiceRouter.post("/script/:fileId/segments/:segmentId/scene-check", (req, res) => inspectLine(req, res, false));
voiceRouter.post("/script/:fileId/segments/:segmentId/visual-check", (req, res) => inspectLine(req, res, true));

async function inspectLine(req: Request, res: Response, visual: boolean) {
  res.set("Cache-Control", "no-store");
  const fileId = Number(req.params.fileId), segmentId = Number(req.params.segmentId);
  if (!Number.isSafeInteger(segmentId) || segmentId < 1) return res.sendStatus(404);
  if (inspecting.has(fileId) || inspecting.size >= 2) return res.sendStatus(429);
  inspecting.add(fileId);
  try {
    const snapshot = await cueSnapshot(fileId, segmentId);
    if (!snapshot) return res.sendStatus(404);
    const { input, file } = snapshot;
    if (mediaStatus(file).state === "expired") return res.sendStatus(410);
    if (!Number.isSafeInteger(input.durationMs) || input.gap.startMs < 0 ||
        input.gap.endMs > input.durationMs || input.gap.endMs <= input.gap.startMs) return res.sendStatus(422);
    const request = visual ? visualRequest.safeParse(req.body) : null;
    if (request && !request.success) return res.sendStatus(400);
    if (request && input.revision !== request.data.revision) return res.sendStatus(409);
    if (request && !reviewRange(input, request.data.anchorMs)) return res.sendStatus(400);
    if (request && !localVisionAvailable() && !remoteVisionWorkerConfig().enabled) return res.sendStatus(503);
    const media = await localMediaPath(file, REQUEST_SCAN_WAIT_MS);
    if (!media) return res.sendStatus(410);
    const version = req.get("X-NarrateCue-Visual-QC");
    const qc = request ? await reviewVisuals(input, media, request.data.anchorMs, version === "2") : undefined;
    const evidence = qc?.report ?? await analyzeScene(snapshot, media, await stemFile(fileId, "dialogue").catch(() => null));
    const current = await cueSnapshot(fileId, segmentId);
    if (!current || mediaStatus(current.file).state === "expired" ||
        current.input.revision !== evidence.revision) return res.sendStatus(409);
    if (qc && (version === "1" || version === "2")) return res.json(qc);
    return res.json(evidence);
  } catch (error) {
    const refused = scanRefusal(error);
    if (refused) return res.status(refused.status).json(refused.body);
    return res.sendStatus(422);
  } finally {
    inspecting.delete(fileId);
  }
}

// Builds the AD track in the background (one line at a time, with progress).
/**
 * Cuts and sound hits near each description (roadmap: AD voice-over tightened
 * to the action, step 1). Found once per video in the background: the first
 * ask starts it, and the editor asks again every few seconds until ready.
 */
voiceRouter.get("/script/:fileId/moments", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    if (!file) return res.status(404).json({ error: "File not found" });
    const found = storedMoments(file.metadata);
    if (found) return res.json({ ready: true, cutsMs: found.cutsMs, hitsMs: found.hitsMs, speechHitsMs: found.speechHitsMs });
    if (mediaStatus(file).state === "expired") return res.json({ ready: false, unavailable: true });
    const last = (await storage.listJobs(fileId, 20)).find((j) => j.kind === "moments");
    // One try per video by itself; a failed search isn't started again in a loop.
    if (last?.status === "failed") return res.json({ ready: false, failed: true });
    await jobRunner.enqueue({ fileId, kind: "moments", userId: userOf(req) });
    res.json({ ready: false, building: true });
  } catch (error) {
    console.error("[voice] Moments failed:", error);
    res.status(500).json({ error: "Could not look for cuts and sounds" });
  }
});

// The screen follows the job, then reads ad-track/info.
voiceRouter.post("/script/:fileId/ad-track", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    if (!file) return res.status(404).json({ error: "File not found" });
    const { job, created } = await jobRunner.enqueue({ fileId, kind: "ad_track", userId: userOf(req) });
    res.status(created ? 202 : 200).json({ job: jobView(job), alreadyRunning: !created });
  } catch (error) {
    console.error("[voice] AD track failed:", error);
    res.status(500).json({ error: "Could not start the voice-over track" });
  }
});

voiceRouter.get("/script/:fileId/ad-track.wav", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const missing = "Click Refresh to build the voice-over track";
  // ?download=1 saves it as a file (the voice-over alone, full length, for an editing tool).
  if (req.query.download) {
    const final = wantsFinal(req.query.final);
    if (final) {
      const blocked = await finalAudioBlocked(fileId, (await adTrackInfo(fileId))?.audioKey);
      if (blocked) return res.status(blocked.status).json(blocked.body);
    }
    const file = await storage.getFile(fileId);
    const name = downloadName(file ?? {}, "AD voice-over only", "wav");
    return sendFinished(req, res, fileId, "ad.wav", () => adTrackFile(fileId), final ? name : draftName(name), missing);
  }
  const p = await adTrackFile(fileId);
  if (!p) return res.status(404).json({ error: missing });
  res.set("Cache-Control", "no-store");
  res.sendFile(p); // supports byte ranges, so the player can seek
});

// Described audio for YouTube: the programme with the descriptions mixed in,
// built as a background job (follow it at /api/files/:id/jobs/:jobId).
voiceRouter.post("/script/:fileId/described-audio", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    if (!(await storage.getFile(fileId))) return res.status(404).json({ error: "File not found" });
    const { job, created } = await jobRunner.enqueue({ fileId, kind: "ad_mix", userId: userOf(req) });
    res.status(created ? 202 : 200).json({ job: jobView(job), alreadyRunning: !created });
  } catch (error) {
    console.error("[voice] described audio failed:", error);
    res.status(500).json({ error: "Could not start the described audio" });
  }
});

voiceRouter.get("/script/:fileId/described-audio/info", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const info = await describedAudioInfo(fileId);
  if (!info) return res.json({ built: false });
  const rows = await getOrCreateScript(fileId);
  // current: made from the script as it is now (so it can be the final).
  // wav: the WAV is on this server (it isn't kept past a release; the MP3 is).
  res.json({ ...info, current: rows !== null && info.audioKey === audioFingerprint(rows), wav: !!(await describedFile(fileId, "wav")) });
});

voiceRouter.get("/script/:fileId/described-audio.:format(wav|mp3)", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const format = req.params.format as "wav" | "mp3";
  const info = await describedAudioInfo(fileId);
  if (!info) return res.status(404).json({ error: "Make the described audio first." });
  const final = wantsFinal(req.query.final);
  if (final) {
    const blocked = await finalAudioBlocked(fileId, info.audioKey);
    if (blocked) return res.status(blocked.status).json(blocked.body);
  }
  const file = await storage.getFile(fileId);
  const name = downloadName(file ?? {}, "described audio", format);
  const as = final ? name : draftName(name);
  if (format === "wav") {
    // The WAV isn't kept past a release (lean option): made again on request.
    const p = await describedFile(fileId, "wav");
    if (!p) return res.status(409).json({ error: "An app update cleared the WAV copy. Make the described audio again to download it (no cost; the MP3 is still there).", code: "wav_cleared" });
    res.set("Cache-Control", "no-store");
    return res.download(p, as);
  }
  return sendFinished(req, res, fileId, "described.mp3", () => describedFile(fileId, "mp3"), as, "Make the described audio first.");
});

// Dialogue stem: the video's sound split into dialogue and music-and-effects,
// a background job (follow it at /api/files/:id/jobs/:jobId). Free: it runs on
// this server at low priority, about twice the video's length.
voiceRouter.post("/script/:fileId/dialogue-stem", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    if (!file) return res.status(404).json({ error: "File not found" });
    if (mediaStatus(file).state === "expired") return res.status(409).json({ error: "The video is no longer stored" });
    const { job, created } = await jobRunner.enqueue({ fileId, kind: "dialogue_stem", userId: userOf(req) });
    res.status(created ? 202 : 200).json({ job: jobView(job), alreadyRunning: !created });
  } catch (error) {
    console.error("[voice] dialogue split failed to start:", error);
    res.status(500).json({ error: "Could not start the dialogue split" });
  }
});

voiceRouter.get("/script/:fileId/dialogue-stem/info", async (req, res) => {
  const info = await stemsInfo(parseInt(req.params.fileId));
  res.json(info ? { built: true, ...info } : { built: false });
});

voiceRouter.get("/script/:fileId/dialogue-stem/:part(dialogue|me).m4a", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const part = req.params.part as StemPart;
  const file = await storage.getFile(fileId);
  const name = draftName(downloadName(file ?? {}, part === "dialogue" ? "dialogue stem" : "music and effects stem", "m4a"));
  return sendFinished(req, res, fileId, part === "dialogue" ? "dialogue.m4a" : "me.m4a", () => stemFile(fileId, part), name, "Split the dialogue first.");
});

// Publish pack (roadmap: Described Classics, Phase 0): the film with AD (MP4)
// and the podcast audio movie (MP3 with chapters). Only for a project that
// passes the final check for audio: a person approved what is published.
voiceRouter.post("/script/:fileId/publish-pack", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const got = await getFinalCheck(fileId);
    if (!got) return res.status(404).json({ error: "File not found" });
    const blocked = gateFailure(got.check, "audio");
    if (blocked) return res.status(409).json(blocked);
    if ((await storage.listJobs(fileId, 20)).some((j) => j.kind === "ad_mix" && isActiveJob(j.status))) {
      return res.status(409).json({ error: "The described audio is being made. Try again when it's done." });
    }
    const { job, created } = await jobRunner.enqueue({ fileId, kind: "publish_pack", userId: userOf(req), input: packInput(req.body) });
    res.status(created ? 202 : 200).json({ job: jobView(job), alreadyRunning: !created });
  } catch (error) {
    console.error("[voice] publish pack failed:", error);
    res.status(500).json({ error: "Could not start the publish pack" });
  }
});

voiceRouter.get("/script/:fileId/publish-pack/info", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const info = await publishPackInfo(fileId);
  if (!info) return res.json({ built: false });
  const rows = await getOrCreateScript(fileId);
  res.json({ ...info, current: rows !== null && info.audioKey === audioFingerprint(rows) });
});

voiceRouter.get("/script/:fileId/publish-pack/:part(film|podcast|short-1|short-2|short-3)", async (req, res) => {
  const fileId = parseInt(req.params.fileId);
  const part = req.params.part as PackPart;
  const info = await publishPackInfo(fileId);
  if (!info) return res.status(404).json({ error: "Make the publish pack first." });
  const short = part.startsWith("short-") ? Number(part.slice(6)) : 0;
  if (short && short > (info.shorts?.length ?? 0)) return res.status(404).json({ error: "This pack has no such short. Make the pack again to get shorts." });
  const blocked = await finalAudioBlocked(fileId, info.audioKey);
  if (blocked) return res.status(blocked.status).json(blocked.body);
  const file = await storage.getFile(fileId);
  const as = part === "film" ? downloadName(file ?? {}, "with audio description", "mp4")
    : part === "podcast" ? downloadName(file ?? {}, "audio movie", "mp3")
    : downloadName(file ?? {}, `short ${short}`, "mp4");
  return sendFinished(req, res, fileId, packKeptName(part), () => packFile(fileId, part), as, "Make the publish pack first.");
});

// Stem player: waveform of the programme's own audio (worked out once per video).
voiceRouter.get("/files/:fileId/program-peaks", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    if (!file) return res.status(404).json({ error: "File not found" });
    const media = await localMediaPath(file, REQUEST_SCAN_WAIT_MS);
    if (!media) return res.status(404).json({ error: "The video is no longer stored" });
    res.json(await programPeaks(fileId, media));
  } catch (error) {
    const refused = scanRefusal(error);
    if (refused) return res.status(refused.status).json(refused.body);
    console.error("[voice] Programme waveform failed:", error);
    res.status(500).json({ error: "Could not read the programme audio" });
  }
});

// A take's audio at an address of its own (playback speed, owner, Dec 6, 2026). A take
// never changes once made, so the browser may keep it: Play and the lines fetched ahead
// come from the device. "private" and Vary: Cookie keep it to this signed-in person.
voiceRouter.get("/script/:fileId/takes/:takeId/audio", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const takeId = parseInt(req.params.takeId);
    const etag = `"take-${takeId}"`;
    const take = Number.isFinite(takeId) ? await storage.getTake(takeId) : undefined;
    if (!take || take.fileId !== fileId) return res.status(404).json({ error: "Take not found" });
    res.set({ "Cache-Control": "private, max-age=31536000, immutable", ETag: etag, Vary: "Cookie" });
    if (req.headers["if-none-match"] === etag) return res.status(304).end();
    const segment = await storage.getScriptSegment(take.segmentId);
    const wav = await takeAudio(take, segment ? segment.endMs - segment.startMs : undefined, true);
    res.set({ "Content-Type": "audio/wav", "X-Duration-Ms": String(take.durationMs) });
    res.send(wav);
  } catch (error) {
    console.error("[voice] Take audio failed:", error);
    res.status(500).json({ error: "Could not load this take" });
  }
});

// Plays a take again: the same words, voice and speed give the same audio.
voiceRouter.post("/script/:fileId/takes/:takeId/play", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const take = await storage.getTake(parseInt(req.params.takeId));
    if (!take || take.fileId !== fileId) return res.status(404).json({ error: "Take not found" });
    const segment = await storage.getScriptSegment(take.segmentId);
    const wav = await takeAudio(take, segment ? segment.endMs - segment.startMs : undefined, true);
    res.set({ "Content-Type": "audio/wav", "Cache-Control": "no-store" });
    res.send(wav);
  } catch (error) {
    console.error("[voice] Take replay failed:", error);
    res.status(500).json({ error: "Could not play this take" });
  }
});

// The signed-in user's pronunciations (audio only; descriptions are never rewritten).
voiceRouter.get("/pronunciations", async (req, res) => {
  res.json({ pronunciations: (await storage.listPronunciations(userOf(req))).map(({ id, word, sayAs }) => ({ id, word, sayAs })) });
});

voiceRouter.post("/pronunciations", async (req, res) => {
  const word = typeof req.body?.word === "string" ? req.body.word.trim().replace(/\s+/g, " ") : "";
  const sayAs = typeof req.body?.sayAs === "string" ? req.body.sayAs.trim().replace(/\s+/g, " ") : "";
  if (!word || !sayAs) return res.status(400).json({ error: "Type the word as written and how it should sound." });
  if (word.length > 60 || sayAs.length > 80) return res.status(400).json({ error: "Keep it to a word or a short phrase." });
  const mine = await storage.listPronunciations(userOf(req));
  const same = mine.find((p) => p.word.toLowerCase() === word.toLowerCase());
  if (same) await storage.deletePronunciation(same.id, userOf(req)); // the newest spelling wins
  const row = await storage.addPronunciation(userOf(req), word, sayAs);
  res.json({ pronunciation: { id: row.id, word: row.word, sayAs: row.sayAs }, replaced: !!same });
});

voiceRouter.delete("/pronunciations/:id", async (req, res) => {
  const ok = await storage.deletePronunciation(parseInt(req.params.id), userOf(req));
  if (!ok) return res.status(404).json({ error: "Not found" });
  res.json({ success: true });
});
