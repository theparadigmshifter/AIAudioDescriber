import { Router } from "express";
import { storage } from "../storage";
import { insertScriptSegmentSchema } from "../../shared/schema";

const router = Router();

// Get script segments for a file
router.get("/script/:fileId", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    
    console.log(`[SCRIPT] Getting script for file ID: ${fileId}`);
    
    const file = await storage.getFile(fileId);
    
    if (!file) {
      console.log(`[SCRIPT] File not found: ${fileId}`);
      return res.status(404).json({ error: "File not found" });
    }

    console.log(`[SCRIPT] File found: ${file.filename}, transcript length: ${file.transcript?.length || 0}`);

    // Convert transcript to script segments if available
    let segments = [];
    if (file.transcript && Array.isArray(file.transcript)) {
      segments = file.transcript.map((item: any, index: number) => {
        const speaker = item.speaker || `Speaker ${index + 1}`;
        
        // Map speaker to thumbnail from thumbnailMap
        let thumbnailPath = null;
        if (file.thumbnailMap && file.thumbnailMap[speaker]) {
          const fullPath = file.thumbnailMap[speaker];
          // Extract just the filename from the full path
          thumbnailPath = fullPath.includes('/') ? fullPath.split('/').pop() : fullPath;
          console.log(`[SCRIPT] Mapped ${speaker} to thumbnail: ${thumbnailPath}`);
        } else {
          console.log(`[SCRIPT] No thumbnail found for ${speaker}, available speakers:`, Object.keys(file.thumbnailMap || {}));
        }
        
        return {
          id: index + 1,
          startTime: item.start || 0,
          endTime: item.end || item.start + 5,
          text: item.text || '',
          emotion: 'neutral',
          speaker,
          thumbnail: thumbnailPath,
          description: '',
          isEditing: false,
          type: 'dialog' as const
        };
      });
    }
    
    console.log(`[SCRIPT] Generated ${segments.length} segments`);
    
    // Calculate total duration from file metadata (more accurate)
    const totalDuration = file.metadata?.duration || 0;

    // Generate gap segments for AI AD insertion
    const gaps = [];
    for (let i = 0; i < segments.length - 1; i++) {
      const currentEnd = segments[i].endTime;
      const nextStart = segments[i + 1].startTime;
      const gapDuration = nextStart - currentEnd;
      
      if (gapDuration >= 2.0) { // Only include gaps >= 2 seconds for AD insertion
        gaps.push({
          id: `gap_${i + 1}`,
          startTime: currentEnd,
          endTime: nextStart,
          duration: gapDuration,
          text: '', // Empty for AD gaps
          emotion: 'neutral',
          speaker: '',
          thumbnail: null,
          description: '',
          isEditing: false,
          type: 'ad' as const,
          canAddAI: true // Flag to show "Add AI AD" button
        });
      }
    }

    // Merge segments and gaps, then sort by start time
    const allSegments = [...segments, ...gaps].sort((a, b) => a.startTime - b.startTime);

    const result = {
      fileId: file.id,
      fileName: file.filename,
      s3Url: file.s3Url || `/uploads/${file.fileName}`, // Add video URL for playback
      segments: allSegments,
      totalDuration,
      gaps: gaps.map(g => ({ start: g.startTime, end: g.endTime, duration: g.duration })),
    };
    
    console.log(`[SCRIPT] Returning result with ${result.segments.length} segments`);
    res.json(result);
  } catch (error) {
    console.error("Error fetching script:", error);
    res.status(500).json({ error: "Failed to fetch script" });
  }
});

// Update script segments
router.put("/script/:fileId", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const { segments } = req.body;
    
    if (!Array.isArray(segments)) {
      return res.status(400).json({ error: "Invalid segments data" });
    }

    // Update each segment
    for (const segment of segments) {
      await storage.updateScriptSegment(segment.id, {
        description: segment.description,
        emotion: segment.emotion,
      });
    }

    res.json({ success: true, message: "Script updated successfully" });
  } catch (error) {
    console.error("Error updating script:", error);
    res.status(500).json({ error: "Failed to update script" });
  }
});

// Regenerate description for a specific segment
router.post("/script/:fileId/regenerate/:segmentId", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const segmentId = parseInt(req.params.segmentId);
    
    const segment = await storage.getScriptSegment(segmentId);
    if (!segment || segment.fileId !== fileId) {
      return res.status(404).json({ error: "Segment not found" });
    }

    // In a real implementation, this would use AI to regenerate the description
    // For now, we'll append "regenerated" to indicate it was updated
    const newDescription = `${segment.description} (regenerated)`;
    
    await storage.updateScriptSegment(segmentId, {
      description: newDescription,
    });

    res.json({ 
      success: true, 
      message: "Description regenerated successfully",
      newDescription 
    });
  } catch (error) {
    console.error("Error regenerating description:", error);
    res.status(500).json({ error: "Failed to regenerate description" });
  }
});

// Create sample script data for testing
router.post("/script/:fileId/sample", async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    
    // Check if file exists
    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Clear existing segments
    await storage.deleteScriptSegments(fileId);

    // Create sample segments
    const sampleSegments = [
      {
        fileId,
        startTime: 0,
        endTime: 15,
        originalText: "I am not in danger, Skyler. I am the danger!",
        emotion: "intense",
        description: "Walter White stands in the bedroom, his face illuminated by harsh lighting. His expression is stern and unwavering as he delivers his iconic declaration with forceful conviction.",
        order: 1,
      },
      {
        fileId,
        startTime: 15,
        endTime: 28,
        originalText: "A guy opens his door and gets shot, and you think that of me?",
        emotion: "menacing",
        description: "The camera focuses on Walter's eyes, which narrow with intensity. His voice drops to a threatening whisper as he steps closer to Skyler.",
        order: 2,
      },
      {
        fileId,
        startTime: 28,
        endTime: 35,
        originalText: "No. I am the one who knocks!",
        emotion: "powerful",
        description: "Walter raises his voice to emphasize each word, pointing his finger for dramatic effect. The lighting creates dramatic shadows across his face as he delivers the climactic line.",
        order: 3,
      },
    ];

    for (const segment of sampleSegments) {
      await storage.createScriptSegment(segment);
    }

    res.json({ 
      success: true, 
      message: "Sample script data created successfully",
      segmentCount: sampleSegments.length
    });
  } catch (error) {
    console.error("Error creating sample script data:", error);
    res.status(500).json({ error: "Failed to create sample script data" });
  }
});

// Create script segments endpoint
router.post("/script/segments", async (req, res) => {
  try {
    const segmentData = insertScriptSegmentSchema.parse(req.body);
    
    // Validate segment data
    if (!segmentData.originalText || segmentData.originalText.trim().length === 0) {
      return res.status(400).json({ error: "Segment text cannot be empty" });
    }
    
    if (segmentData.startTime < 0 || segmentData.endTime <= segmentData.startTime) {
      return res.status(400).json({ error: "Invalid time range" });
    }
    
    const segment = await storage.createScriptSegment(segmentData);
    
    res.json(segment);
  } catch (error) {
    console.error("Error creating script segment:", error);
    res.status(500).json({ error: "Failed to create script segment" });
  }
});

export { router as scriptRouter };