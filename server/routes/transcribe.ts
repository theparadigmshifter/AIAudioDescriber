import { Router } from "express";
import multer from "multer";
import fs from "fs";
import { transcribeWithWhisper, tagEmotion } from "../services/openai.js";

const router = Router();
const upload = multer({ dest: "uploads/" });

router.post("/whisper", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: "Missing file" });

  try {
    console.log(`Starting Whisper transcription for file: ${file.originalname}`);
    const transcript = await transcribeWithWhisper(file.path);

    // Split into lines to analyze emotions (basic for now)
    const lines = transcript.split(/\n|(?<=[.?!])\s+/).filter(Boolean);
    console.log(`Transcript split into ${lines.length} lines for emotion analysis`);

    const results = await Promise.all(
      lines.map(async (line) => ({
        text: line.trim(),
        emotion: await tagEmotion(line.trim())
      }))
    );

    fs.unlinkSync(file.path); // cleanup
    console.log(`Transcription completed successfully for ${file.originalname}`);

    res.json({ success: true, transcript: results });
  } catch (err) {
    console.error("[whisper] error:", err);
    // Clean up file in case of error
    if (fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
    res.status(500).json({ error: "Failed to transcribe" });
  }
});

export { router as transcribeRouter };