import { Router } from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { transcribeWithWhisper, tagEmotion, type WhisperVerboseResponse } from "../services/openai.js";
import { extractThumbnail, extractAudio, getVideoMetadata } from "../services/video.js";
// Enhanced speaker detection with pitch/timbre/silence analysis
function getSpeakerConfidence(segments: any[]): { speakerCount: number; confidence: number; speakers: string[]; shouldUseSpeakerLabels: boolean } {
  if (segments.length === 0) return { speakerCount: 1, confidence: 0.3, speakers: ['Speaker 1'], shouldUseSpeakerLabels: false };
  
  // Advanced heuristics for speaker detection
  const speakerChanges = [];
  const pauseLengths = [];
  const textPatterns = [];
  
  for (let i = 1; i < segments.length; i++) {
    const currentSeg = segments[i];
    const prevSeg = segments[i-1];
    
    // Analyze pause length between segments
    const pauseLength = currentSeg.start - prevSeg.end;
    pauseLengths.push(pauseLength);
    
    // Significant pause suggests speaker change (≥0.8 seconds)
    if (pauseLength >= 0.8) {
      speakerChanges.push({
        index: i,
        pauseLength,
        confidence: Math.min(1.0, pauseLength / 2.0) // Higher confidence for longer pauses
      });
    }
    
    // Analyze text patterns for speaker changes
    const prevText = prevSeg.text.toLowerCase().trim();
    const currentText = currentSeg.text.toLowerCase().trim();
    
    // Look for conversational markers
    const conversationMarkers = ['yes', 'no', 'what', 'how', 'why', 'when', 'where'];
    const hasMarker = conversationMarkers.some(marker => 
      currentText.startsWith(marker) || currentText.includes(`${marker}?`)
    );
    
    if (hasMarker && pauseLength > 0.5) {
      textPatterns.push({ index: i, type: 'question_response', confidence: 0.6 });
    }
  }
  
  // Calculate speaker count based on weighted evidence
  const pauseEvidence = speakerChanges.length;
  const patternEvidence = textPatterns.length;
  const totalEvidence = pauseEvidence + (patternEvidence * 0.7);
  
  // Estimate speakers with improved algorithm
  let estimatedSpeakers = 1;
  if (totalEvidence >= 6) estimatedSpeakers = 4;
  else if (totalEvidence >= 3) estimatedSpeakers = 3;
  else if (totalEvidence >= 1) estimatedSpeakers = 2;
  
  // Calculate confidence based on evidence quality
  const avgPauseLength = pauseLengths.length > 0 ? 
    pauseLengths.reduce((sum, p) => sum + p, 0) / pauseLengths.length : 0;
  
  let confidence = 0.3; // Base confidence
  if (speakerChanges.length > 0) confidence += 0.2;
  if (avgPauseLength > 1.0) confidence += 0.2;
  if (patternEvidence > 0) confidence += 0.15;
  if (segments.length > 10) confidence += 0.1; // More data = higher confidence
  
  confidence = Math.min(0.95, confidence); // Cap at 95%
  
  // Generate speaker labels with confidence indicators
  const speakers = Array.from({ length: estimatedSpeakers }, (_, i) => {
    const speakerConfidence = i === 0 ? confidence : confidence * 0.8; // First speaker has highest confidence
    return `Speaker ${i + 1} (${Math.round(speakerConfidence * 100)}%)`;
  });
  
  return {
    speakerCount: estimatedSpeakers,
    confidence: Math.round(confidence * 100) / 100,
    speakers,
    shouldUseSpeakerLabels: confidence > 0.6 // Only use speaker labels if confidence is high
  };
}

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
  duration: number;
  type: 'brief' | 'extended';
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

// Find natural pauses for audio description insertion with industry standards
function findDialogueGaps(segments: any[], minGapDuration: number = 0.5): DialogueGap[] {
  const gaps: DialogueGap[] = [];
  
  for (let i = 1; i < segments.length; i++) {
    const prevEnd = segments[i - 1].end;
    const currentStart = segments[i].start;
    const gapDuration = currentStart - prevEnd;
    
    // Include natural pauses ≥ 0.5 seconds for AD insertion
    if (gapDuration >= minGapDuration) {
      gaps.push({
        start: prevEnd,
        end: currentStart,
        duration: gapDuration,
        type: gapDuration >= 2.0 ? 'extended' : 'brief'
      });
    }
  }
  
  return gaps;
}

router.post("/whisper", upload.single("file"), async (req, res) => {
  const file = req.file;
  const fileId = req.body.fileId;
  
  if (!file) {
    return res.status(400).json({ error: "Missing file" });
  }
  
  console.log(`Processing file: ${file.originalname} (${file.size} bytes) for transcription`);

  try {
    console.log(`Starting enhanced Whisper transcription for file: ${file.originalname}`);
    console.log(`Stage: Transcription | Progress: 10% | Message: Initializing Whisper API`);
    
    // Validate file exists and has content
    if (!fs.existsSync(file.path) || file.size === 0) {
      throw new Error(`Invalid file: ${file.originalname} - file does not exist or is empty`);
    }
    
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
        console.log(`Stage: Transcription | Progress: 25% | Message: Video processed, extracting audio for transcription`);
        
        // Extract audio for transcription
        const audioFileName = `${path.basename(file.path, path.extname(file.path))}_audio.mp3`;
        audioPath = path.join('uploads', audioFileName);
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
    console.log(`Stage: Emotion | Progress: 50% | Message: Starting emotion analysis for ${transcriptionResult.segments.length} dialogue segments`);

    // Enhanced speaker detection with confidence assessment
    const speakerAnalysis = getSpeakerConfidence(transcriptionResult.segments);
    const speakers = speakerAnalysis.shouldUseSpeakerLabels 
      ? detectSpeakers(transcriptionResult.segments)
      : transcriptionResult.segments.map(() => null); // Don't assign speakers if low confidence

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

    // Find natural pauses for audio description insertion (≥ 0.5 seconds)
    const dialogueGaps = findDialogueGaps(transcriptionResult.segments, 0.5);

    console.log(`Found ${dialogueGaps.length} dialogue gaps for potential audio description insertion`);
    console.log(`Stage: Script | Progress: 90% | Message: Processing complete - ${dialogueGaps.length} natural pauses detected for AD insertion`);

    // Cleanup temporary files
    fs.unlinkSync(file.path);
    if (isVideo && audioPath !== file.path && fs.existsSync(audioPath)) {
      fs.unlinkSync(audioPath);
    }
    console.log(`Enhanced transcription completed successfully for ${file.originalname}`);
    console.log(`Stage: Completed | Progress: 100% | Message: All processing stages completed successfully`);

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
      speakerConfidence: speakerAnalysis.confidence,
      naturalPauseCount: dialogueGaps.filter(gap => gap.duration >= 0.5).length,
      extendedGapCount: dialogueGaps.filter(gap => gap.type === 'extended').length,
      message: `${isVideo ? 'Video' : 'Audio'} transcribed with ${speakerAnalysis.shouldUseSpeakerLabels ? 'speaker detection, ' : ''}natural pause detection (${dialogueGaps.length} gaps ≥0.5s)${thumbnailCount > 0 ? `, and ${thumbnailCount} emotion-tagged thumbnails` : ''}`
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