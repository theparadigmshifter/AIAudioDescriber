import { Router } from "express";
import { asTimeBasis } from "@shared/timecode";
import { getOrCreateScript } from "../services/script-store";
import { getEngine, renderLine } from "../services/tts";
import { storage } from "../storage";
import { applyPronunciations } from "@shared/pronunciation";
import { asLineStatus, reviewAgain, takeDiffers } from "@shared/line-review";
import type { Request } from "express";
import { buildVoPackage, placeLines, type VoLine } from "../services/vo-package";
import { saveAdTrack, adTrackInfo, adTrackFile, programPeaks } from "../services/ad-track";
import { localMediaPath } from "../services/media-store";
import type { ScriptSegment } from "@shared/schema";

const userOf = (req: Request): number | null => req.session?.userId ?? null;
/** Text the voice reads for this user: the description with their pronunciations applied. */
async function spokenFor(req: Request, text: string): Promise<string> {
  return applyPronunciations(text, await storage.listPronunciations(userOf(req)));
}

/** Listening to description lines with the free scratch voice. */
export const voiceRouter = Router();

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
    const voice = typeof req.body?.voice === "string" ? req.body.voice : slot.voice;
    const baseSpeed = Number.isFinite(Number(req.body?.baseSpeed)) ? Number(req.body.baseSpeed) : 1;

    // The written text is never changed; only what the voice reads.
    const spoken = await spokenFor(req, text);
    const line = await renderLine(spoken, { gapMs: slot.endMs - slot.startMs, voice, baseSpeed });
    const [previous] = await storage.listTakes(segmentId, 1);
    const take = await storage.createTake({
      fileId, segmentId, userId: userOf(req), text, spokenText: spoken, engine: line.engine, voice: line.voice,
      baseSpeedMilli: Math.round(line.baseSpeed * 1000), speedMilli: Math.round(line.speed * line.stretch * 1000),
      durationMs: line.durationMs, availableMs: line.availableMs, fits: line.fits,
    });
    // An Approved line now renders with a different-sounding take: it needs review again (owner decision, Dec 6 2026).
    const status = asLineStatus(slot.reviewStatus);
    if (reviewAgain(status) !== status && takeDiffers(previous, take)) {
      await storage.updateScriptSegment(segmentId, { reviewStatus: reviewAgain(status), statusAt: new Date() });
    }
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
      "X-Pronunciations-Used": String(spoken !== text),
      "Access-Control-Expose-Headers": "X-Duration-Ms, X-Available-Ms, X-Fits, X-Over-By-Ms, X-Chars-To-Cut, X-Speed, X-Stretch, X-Voice, X-Base-Speed, X-Take-Id, X-Pronunciations-Used",
    });
    res.send(line.wav);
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
async function collectVoLines(req: Request, rows: ScriptSegment[], voiceMissing: boolean): Promise<VoLine[]> {
    const lines: VoLine[] = [];
    for (const row of rows.filter((r) => r.type === "ad").sort((a, b) => a.startMs - b.startMs)) {
      const gapMs = row.endMs - row.startMs;
      const takes = await storage.listTakes(row.id); // newest first
      const take = (row.reviewStatus === "locked" && takes.find((t) => t.id === row.lockedTakeId))
        || takes.find((t) => t.text === row.description && row.description.trim());
      if (take) {
        const line = await renderLine(take.spokenText, { gapMs, voice: take.voice, baseSpeed: take.baseSpeedMilli / 1000 });
        lines.push({ row, source: row.reviewStatus === "locked" && take.id === row.lockedTakeId ? "locked take" : "newest take", wav: line.wav, voice: line.voice, durationMs: line.durationMs, fits: line.fits });
      } else if (voiceMissing && row.description.trim()) {
        const line = await renderLine(await spokenFor(req, row.description), { gapMs, voice: row.voice });
        lines.push({ row, source: "voiced for this download", wav: line.wav, voice: line.voice, durationMs: line.durationMs, fits: line.fits });
      } else {
        lines.push({ row, source: "no audio", wav: null, voice: null, durationMs: null, fits: null });
      }
    }
  return lines;
}

const programEnd = (file: { metadata: unknown }, rows: ScriptSegment[]) => {
  const videoMs = Math.round(Number((file.metadata as { duration?: unknown } | null)?.duration) * 1000);
  return Math.max(Number.isFinite(videoMs) ? videoMs : 0, ...rows.map((r) => r.endMs));
};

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
    const lines = await collectVoLines(req, rows, req.query.missing !== "skip");
    const { name, zip } = buildVoPackage(file, lines, programEnd(file, rows), new Date(), asTimeBasis(req.query.basis));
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
  res.json(adTrackInfo(parseInt(req.params.fileId)) ?? { built: false });
});

voiceRouter.post("/script/:fileId/ad-track", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    const rows = await getOrCreateScript(fileId);
    if (!file || rows === null) return res.status(404).json({ error: "File not found" });
    const lines = (await collectVoLines(req, rows, true)).filter((l) => l.wav);
    const end = programEnd(file, rows);
    const track = placeLines(lines.map((l) => ({ startMs: l.row.startMs, wav: l.wav! })), end);
    if (!track) return res.status(400).json({ error: "No description line has words yet." });
    const cues = lines.map((l) => ({ startMs: l.row.startMs, endMs: l.row.startMs + (l.durationMs ?? 0) }));
    res.json(saveAdTrack(fileId, track.wav, cues));
  } catch (error) {
    console.error("[voice] AD track failed:", error);
    res.status(500).json({ error: "Could not build the voice-over track" });
  }
});

voiceRouter.get("/script/:fileId/ad-track.wav", (req, res) => {
  const p = adTrackFile(parseInt(req.params.fileId));
  if (!p) return res.status(404).json({ error: "Click Refresh to build the voice-over track" });
  res.set("Cache-Control", "no-store");
  res.sendFile(p); // supports byte ranges, so the player can seek
});

// Stem player: waveform of the programme's own audio (worked out once per video).
voiceRouter.get("/files/:fileId/program-peaks", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    if (!file) return res.status(404).json({ error: "File not found" });
    const media = await localMediaPath(file);
    if (!media) return res.status(404).json({ error: "The video is no longer stored" });
    res.json(await programPeaks(fileId, media));
  } catch (error) {
    console.error("[voice] Programme waveform failed:", error);
    res.status(500).json({ error: "Could not read the programme audio" });
  }
});

// Plays a take again: the same words, voice and speed give the same audio.
voiceRouter.post("/script/:fileId/takes/:takeId/play", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const take = await storage.getTake(parseInt(req.params.takeId));
    if (!take || take.fileId !== fileId) return res.status(404).json({ error: "Take not found" });
    const segment = await storage.getScriptSegment(take.segmentId);
    const line = await renderLine(take.spokenText, {
      gapMs: segment ? segment.endMs - segment.startMs : undefined, voice: take.voice, baseSpeed: take.baseSpeedMilli / 1000,
    });
    res.set({ "Content-Type": "audio/wav", "Cache-Control": "no-store" });
    res.send(line.wav);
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
