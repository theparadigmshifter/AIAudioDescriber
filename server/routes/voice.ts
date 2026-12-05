import { Router } from "express";
import { getOrCreateScript } from "../services/script-store";
import { getEngine, renderLine } from "../services/tts";
import { storage } from "../storage";
import { applyPronunciations } from "@shared/pronunciation";
import type { Request } from "express";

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
    const take = await storage.createTake({
      fileId, segmentId, userId: userOf(req), text, spokenText: spoken, engine: line.engine, voice: line.voice,
      baseSpeedMilli: Math.round(line.baseSpeed * 1000), speedMilli: Math.round(line.speed * line.stretch * 1000),
      durationMs: line.durationMs, availableMs: line.availableMs, fits: line.fits,
    });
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
