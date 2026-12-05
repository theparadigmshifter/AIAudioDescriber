import { Router } from "express";
import { storage } from "../storage";
import { toEditorSegment } from "@shared/script";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";

const router = Router();

// Get script segments for a file
router.get("/script/:fileId", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const file = await storage.getFile(fileId);
    const rows = await getOrCreateScript(fileId);
    if (!file || rows === null) {
      return res.status(404).json({ error: "File not found" });
    }

    const segments = rows.map(toEditorSegment);
    const adSlots = segments.filter(s => s.type === "ad");
    const metadata = (file.metadata ?? {}) as { duration?: number };

    res.json({
      fileId: file.id,
      fileName: file.filename,
      s3Url: file.s3Url || `/uploads/${file.fileName}`, // video URL for playback
      segments,
      totalDuration: metadata.duration || 0,
      gaps: adSlots.map(g => ({ start: g.startTime, end: g.endTime, duration: g.duration })),
    });
  } catch (error) {
    console.error("Error fetching script:", error);
    res.status(500).json({ error: "Failed to fetch script" });
  }
});

// Save edits to several segments at once (main editor's Save)
router.put("/script/:fileId", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const { segments } = req.body;
    
    if (!Array.isArray(segments)) {
      return res.status(400).json({ error: "Invalid segments data" });
    }

    // Make sure the script exists before saving into it
    if ((await getOrCreateScript(fileId)) === null) {
      return res.status(404).json({ error: "File not found" });
    }

    const notFound: unknown[] = [];
    let saved = 0;
    for (const segment of segments) {
      const id = Number(segment?.id);
      const result = Number.isInteger(id)
        ? await saveSegmentEdit(fileId, id, { description: segment.description, emotion: segment.emotion })
        : null;
      if (result) saved++;
      else notFound.push(segment?.id);
    }

    if (notFound.length > 0) {
      return res.status(404).json({ error: "Some segments were not found in this script and were not saved; the others were saved", notFound, saved });
    }
    res.json({ success: true, message: "Script updated successfully", saved });
  } catch (error) {
    console.error("Error updating script:", error);
    res.status(500).json({ error: "Failed to update script" });
  }
});

export { router as scriptRouter };