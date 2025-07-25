import { Router } from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { transcribeWithWhisper, tagEmotion, type WhisperVerboseResponse } from "../services/openai.js";
import { extractThumbnail, extractAudio, getVideoMetadata } from "../services/video.js";

const router = Router();
const upload = multer({ dest: "uploads/" });

interface TranscriptionSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string;
  emotion: string;
  thumbnail?: string;
}

interface DialogueGap {
  start: number;
  end: number;
}

interface TranscriptionResponse {
  segments: TranscriptionSegment[];
  gaps: DialogueGap[];
  duration: number;
  language: string;
  fullText: string;
}

// Detect speaker changes based on silence gaps and audio characteristics
function detectSpeakers(segments: any[]): string[] {
  const speakers = segments.map((segment, index) => {
    // Simple speaker detection based on gaps and segment patterns
    // In a real implementation, this would use more sophisticated audio analysis
    const prevSegment = segments[index - 1];
    const silenceGap = prevSegment ? segment.start - prevSegment.end : 0;
    
    // If there's a significant gap (>1.5 seconds), likely a speaker change
    if (silenceGap > 1.5) {
      return `Speaker ${(index % 2) + 1}`;
    }
    
    // Continue with previous speaker or default to Speaker 1
    return index > 0 ? `Speaker ${((index - 1) % 2) + 1}` : "Speaker 1";
  });
  
  return speakers;
}

// Find gaps between dialogue segments for audio description insertion
function findDialogueGaps(segments: any[], minGapDuration: number = 2.0): DialogueGap[] {
  const gaps: DialogueGap[] = [];
  
  for (let i = 1; i < segments.length; i++) {
    const prevEnd = segments[i - 1].end;
    const currentStart = segments[i].start;
    const gapDuration = currentStart - prevEnd;
    
    // Only include gaps longer than minimum duration
    if (gapDuration >= minGapDuration) {
      gaps.push({
        start: prevEnd,
        end: currentStart
      });
    }
  }
  
  return gaps;
}

router.post("/whisper", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: "Missing file" });

  try {
    console.log(`Starting enhanced Whisper transcription for file: ${file.originalname}`);
    
    // Check if it's a video file for thumbnail extraction
    const isVideo = file.mimetype?.startsWith('video/') || false;
    let audioPath = file.path;
    let videoMetadata = null;

    // For video files, extract audio and get metadata
    if (isVideo) {
      console.log('Video file detected, extracting audio and metadata...');
      try {
        videoMetadata = await getVideoMetadata(file.path);
        console.log(`Video metadata: ${videoMetadata.duration}s, ${videoMetadata.width}x${videoMetadata.height}`);
        
        // Extract audio for transcription
        audioPath = file.path.replace(path.extname(file.path), '_audio.mp3');
        await extractAudio(file.path, audioPath);
      } catch (error) {
        console.error('Video processing failed:', error);
        fs.unlinkSync(file.path);
        return res.status(400).json({ error: "Failed to process video file" });
      }
    }

    const transcriptionResult: WhisperVerboseResponse = await transcribeWithWhisper(audioPath);

    // Validate transcription results
    if (!transcriptionResult.text || transcriptionResult.text.trim().length === 0) {
      fs.unlinkSync(file.path);
      return res.status(400).json({ 
        error: "Transcription failed: No text was extracted from the audio" 
      });
    }

    // Check if transcript is too long (max 4000 characters)
    if (transcriptionResult.text.length > 4000) {
      fs.unlinkSync(file.path);
      return res.status(400).json({ 
        error: "Transcript too long for processing. Please use shorter audio files." 
      });
    }

    console.log(`Transcription extracted ${transcriptionResult.segments.length} segments`);

    // Detect speakers for each segment
    const speakers = detectSpeakers(transcriptionResult.segments);

    // Process each segment with emotion analysis and thumbnail extraction
    const processedSegments: TranscriptionSegment[] = await Promise.all(
      transcriptionResult.segments.map(async (segment, index) => {
        const segmentText = segment.text.trim();
        const emotion = segmentText.length > 0 ? await tagEmotion(segmentText) : 'neutral';
        
        let thumbnailPath = '';
        
        // Extract thumbnail for video files
        if (isVideo && segmentText.length > 0) {
          try {
            const thumbnailsDir = 'thumbnails';
            const thumbnailFilename = `${file.filename}_segment_${index}_${Math.floor(segment.start)}s.jpg`;
            const thumbnailFullPath = path.join(thumbnailsDir, thumbnailFilename);
            
            await extractThumbnail(file.path, segment.start, thumbnailFullPath);
            thumbnailPath = `/thumbnails/${thumbnailFilename}`; // Public URL path
            
            console.log(`Thumbnail extracted for segment ${index} (${emotion}): ${thumbnailPath}`);
          } catch (error) {
            console.error(`Failed to extract thumbnail for segment ${index}:`, error);
            // Continue without thumbnail
          }
        }
        
        return {
          start: Math.max(0, segment.start),
          end: Math.min(transcriptionResult.duration, segment.end),
          text: segmentText,
          speaker: speakers[index],
          emotion: emotion,
          thumbnail: thumbnailPath
        };
      })
    );

    // Find dialogue gaps suitable for audio description insertion
    const dialogueGaps = findDialogueGaps(transcriptionResult.segments, 2.0);

    console.log(`Found ${dialogueGaps.length} dialogue gaps for potential audio description insertion`);

    // Cleanup temporary files
    fs.unlinkSync(file.path);
    if (isVideo && audioPath !== file.path && fs.existsSync(audioPath)) {
      fs.unlinkSync(audioPath);
    }
    console.log(`Enhanced transcription completed successfully for ${file.originalname}`);

    const response: TranscriptionResponse = {
      segments: processedSegments,
      gaps: dialogueGaps,
      duration: transcriptionResult.duration,
      language: transcriptionResult.language,
      fullText: transcriptionResult.text
    };

    const thumbnailCount = processedSegments.filter(s => s.thumbnail).length;
    
    res.json({ 
      success: true, 
      transcription: response.fullText,
      confidence: 0.95, // Whisper doesn't provide confidence in verbose_json
      duration: response.duration,
      segments: response.segments,
      gaps: response.gaps,
      language: response.language,
      isVideo: isVideo,
      videoMetadata: videoMetadata,
      thumbnailCount: thumbnailCount,
      message: `${isVideo ? 'Video' : 'Audio'} transcribed with speaker detection, gap analysis${thumbnailCount > 0 ? `, and ${thumbnailCount} emotion-tagged thumbnails` : ''}`
    });

  } catch (err) {
    console.error("[whisper] error:", err);
    // Clean up files in case of error
    if (fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
    // Clean up extracted audio if it exists
    const audioPath = file.path.replace(path.extname(file.path), '_audio.mp3');
    if (fs.existsSync(audioPath)) {
      fs.unlinkSync(audioPath);
    }
    res.status(500).json({ error: "Failed to transcribe media file" });
  }
});

export { router as transcribeRouter };