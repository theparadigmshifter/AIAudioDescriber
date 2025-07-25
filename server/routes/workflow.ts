import { Router } from "express";
import { IStorage } from "../storage";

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

  // Update segment with voice support
  router.put('/script/:fileId/segments/:segmentId', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const segmentId = req.params.segmentId;
      const { text, description, emotion, speaker, voice } = req.body;

      const file = storage.getFile(fileId);
      if (!file) {
        return res.status(404).json({ error: 'File not found' });
      }

      console.log(`[SEGMENT UPDATE] Updating segment ${segmentId} for file ${fileId}`);

      // In a real implementation, this would update the database
      // For now, we simulate the update
      
      res.json({ 
        success: true, 
        message: 'Segment updated successfully',
        segmentId,
        text,
        description,
        emotion,
        speaker,
        voice
      });
    } catch (error) {
      console.error('[SEGMENT UPDATE] Error updating segment:', error);
      res.status(500).json({ error: 'Failed to update segment' });
    }
  });

  // Export script in SRT or JSON format
  router.get('/script/:fileId/export', async (req, res) => {
    try {
      const fileId = parseInt(req.params.fileId);
      const format = req.query.format as 'srt' | 'json';

      const file = storage.getFile(fileId);
      if (!file) {
        return res.status(404).json({ error: 'File not found' });
      }

      console.log(`[EXPORT] Exporting file ${fileId} as ${format}`);

      if (format === 'srt') {
        // Generate SRT format
        let srtContent = '';
        let index = 1;

        if (file.transcript) {
          for (const segment of file.transcript) {
            const startTime = formatSRTTime(segment.start);
            const endTime = formatSRTTime(segment.end || segment.start + 2);
            const text = segment.text || segment.speaker || 'Audio Description Segment';
            
            srtContent += `${index}\n${startTime} --> ${endTime}\n${text}\n\n`;
            index++;
          }
        }

        res.json({ content: srtContent });
      } else if (format === 'json') {
        // Generate JSON format
        const jsonData = {
          fileName: file.filename,
          duration: file.transcript ? Math.max(...file.transcript.map(s => s.end || s.start + 2)) : 0,
          segments: file.transcript || [],
          speakers: file.speakerSegments || [],
          exportedAt: new Date().toISOString(),
          format: 'json'
        };

        res.json(jsonData);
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

// Helper function to format time for SRT
function formatSRTTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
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