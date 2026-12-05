import { Router } from "express";
import { IStorage } from "../storage";
import { toEditorSegment } from "@shared/script";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";

export function createWorkflowRoutes(storage: IStorage) {
  const router = Router();

  // Generate AD segments based on workflow mode
  router.post('/script/:fileId/generate-ad', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const { mode, style = 'concise' } = req.body;

      const file = storage.getFile(fileId);
      if (!file) {
        return res.status(404).json({ error: 'File not found' });
      }

      console.log(`[AD GENERATION] Generating AD for file ${fileId} in ${mode} mode`);

      // In semi-auto mode: Generate AD descriptions only
      // In full-auto mode: Generate AD descriptions + assign voices
      
      const generatedSegments = [];
      
      // Mock generation for gaps between dialog
      if (file.transcript && file.transcript.length > 1) {
        for (let i = 0; i < file.transcript.length - 1; i++) {
          const currentSegment = file.transcript[i];
          const nextSegment = file.transcript[i + 1];
          const gapStart = currentSegment.end || (currentSegment.start + 2);
          const gapEnd = nextSegment.start;
          const gapDuration = gapEnd - gapStart;
          
          if (gapDuration >= 2) { // 2 second minimum gap
            const description = generateADDescription(currentSegment, nextSegment, style);
            const voice = mode === 'full-auto' ? 'calm-female' : undefined;
            
            generatedSegments.push({
              id: `ad_${Date.now()}_${i}`,
              startTime: gapStart,
              endTime: gapEnd,
              type: 'ad',
              description,
              voice,
              duration: gapDuration
            });
          }
        }
      }

      res.json({ 
        success: true, 
        message: `Generated ${generatedSegments.length} AD segments in ${mode} mode`,
        segments: generatedSegments,
        mode,
        style
      });
    } catch (error) {
      console.error('[AD GENERATION] Error generating AD segments:', error);
      res.status(500).json({ error: 'Failed to generate AD segments' });
    }
  });

  // Save an edit to one segment (v2 editor, including voice choice)
  router.put('/script/:fileId/segments/:segmentId', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const segmentId = parseInt(req.params.segmentId);
      const { text, description, emotion, speaker, voice } = req.body;

      if ((await getOrCreateScript(fileId)) === null) {
        return res.status(404).json({ error: 'File not found' });
      }

      const updated = Number.isInteger(segmentId)
        ? await saveSegmentEdit(fileId, segmentId, { text, description, emotion, speaker, voice })
        : null;
      if (!updated) {
        return res.status(404).json({ error: 'Segment not found in this script' });
      }

      res.json({ success: true, message: 'Segment updated successfully', segment: toEditorSegment(updated) });
    } catch (error) {
      console.error('[SEGMENT UPDATE] Error updating segment:', error);
      res.status(500).json({ error: 'Failed to update segment' });
    }
  });

  // Export the saved script. SRT holds the audio description cues (the
  // description track); JSON holds the full script, dialogue included.
  router.get('/script/:fileId/export', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const format = req.query.format as 'srt' | 'json';

      const file = await storage.getFile(fileId);
      const rows = await getOrCreateScript(fileId);
      if (!file || rows === null) {
        return res.status(404).json({ error: 'File not found' });
      }

      if (format === 'srt') {
        const cues = rows.filter(r => r.type === 'ad' && r.description.trim() !== '');
        const srtContent = cues
          .map((r, i) => `${i + 1}\n${formatSRTTime(r.startMs)} --> ${formatSRTTime(r.endMs)}\n${r.description.trim()}\n`)
          .join('\n');
        res.json({ content: srtContent });
      } else if (format === 'json') {
        const metadata = (file.metadata ?? {}) as { duration?: number };
        res.json({
          fileName: file.filename,
          duration: metadata.duration ?? (rows.length ? rows[rows.length - 1].endMs / 1000 : 0),
          segments: rows.map(toEditorSegment),
          speakers: file.speakerSegments || [],
          exportedAt: new Date().toISOString(),
          format: 'json'
        });
      } else {
        res.status(400).json({ error: 'Unsupported export format. Use "srt" or "json".' });
      }
    } catch (error) {
      console.error('[EXPORT] Error exporting script:', error);
      res.status(500).json({ error: 'Failed to export script' });
    }
  });

  return router;
}

// SRT timestamp from whole milliseconds (no floating-point drift)
function formatSRTTime(totalMs: number): string {
  const ms = Math.max(0, Math.round(totalMs));
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const secs = Math.floor((ms % 60_000) / 1000);
  const millis = ms % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

// Generate contextual AD descriptions
function generateADDescription(currentSegment: any, nextSegment: any, style: string): string {
  const descriptions = {
    concise: [
      "Character moves to new position.",
      "Scene transitions with visual elements.",
      "Background activity continues.",
      "Character reacts to dialogue.",
      "Setting details become visible."
    ],
    detailed: [
      "The character adjusts their position, moving closer to the center of the frame.",
      "A smooth transition reveals new details in the background setting.",
      "Subtle facial expressions convey the character's internal reaction.",
      "The camera angle shifts to emphasize the emotional tension.",
      "Environmental sounds complement the visual storytelling."
    ]
  };

  const styleDescriptions = descriptions[style as keyof typeof descriptions] || descriptions.concise;
  return styleDescriptions[Math.floor(Math.random() * styleDescriptions.length)];
}