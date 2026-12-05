import { Router } from "express";
import { getOrCreateScript } from "../services/script-store";
import { getEngine, renderLine } from "../services/tts";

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

    const line = await renderLine(text, { gapMs: slot.endMs - slot.startMs, voice });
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
      "Access-Control-Expose-Headers": "X-Duration-Ms, X-Available-Ms, X-Fits, X-Over-By-Ms, X-Chars-To-Cut, X-Speed, X-Stretch, X-Voice",
    });
    res.send(line.wav);
  } catch (error) {
    console.error("[voice] Render failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Could not render this line" });
  }
});
