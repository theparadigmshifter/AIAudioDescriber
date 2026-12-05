import ffmpeg from 'fluent-ffmpeg';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { OCRService } from './ocr-service.js';
import { keepThumbnail } from "./media-store";

const writeFile = promisify(fs.writeFile);
const mkdir = promisify(fs.mkdir);

interface SpeakerSegment {
  start: number;
  end: number;
  speaker: string;
  confidence: number;
}

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

interface SpeakerDetectionResult {
  speakers: SpeakerSegment[];
  thumbnails: { [speakerId: string]: string };
  updatedTranscript: TranscriptSegment[];
  speakerCount: number;
}

export class SpeakerDetectionService {
  private ensureDirectoryExists(dirPath: string): Promise<void> {
    return mkdir(dirPath, { recursive: true }).catch(() => {
      // Directory might already exist, ignore error
    });
  }

  /**
   * Detect speakers using audio gap analysis and vocal pattern matching
   * This is a simplified implementation - in production you'd use pyannote-audio or similar
   */
  async detectSpeakers(
    transcript: TranscriptSegment[], 
    videoPath: string, 
    fileId: number
  ): Promise<SpeakerDetectionResult> {
    console.log(`[Speaker Detection] Starting detection for file ${fileId}`);
    
    // Ensure thumbnails directory exists
    await this.ensureDirectoryExists('thumbnails');
    
    // Step 1: Analyze gaps and vocal patterns to identify speaker changes
    const speakerSegments = await this.analyzeSpeakerPatterns(transcript);
    
    // Step 2: Generate thumbnails for each unique speaker
    const thumbnails = await this.generateSpeakerThumbnails(videoPath, speakerSegments, fileId);
    
    // Step 3: Update transcript with speaker assignments
    const updatedTranscript = this.assignSpeakersToTranscript(transcript, speakerSegments);
    
    const uniqueSpeakers = [...new Set(speakerSegments.map(s => s.speaker))];
    
    console.log(`[Speaker Detection] Detected ${uniqueSpeakers.length} speakers with ${Object.keys(thumbnails).length} thumbnails`);
    
    return {
      speakers: speakerSegments,
      thumbnails,
      updatedTranscript,
      speakerCount: uniqueSpeakers.length
    };
  }

  /**
   * Analyze transcript patterns to detect speaker changes
   * Uses gap analysis, text patterns, and estimated vocal changes
   */
  private async analyzeSpeakerPatterns(transcript: TranscriptSegment[]): Promise<SpeakerSegment[]> {
    const speakerSegments: SpeakerSegment[] = [];
    let currentSpeaker = 'SPEAKER_1';
    let speakerCount = 1;
    
    for (let i = 0; i < transcript.length; i++) {
      const segment = transcript[i];
      const nextSegment = transcript[i + 1];
      
      // Check for speaker change indicators
      let shouldChangeSpeaker = false;
      let confidence = 0.7;
      
      if (nextSegment) {
        const gap = nextSegment.start - segment.end;
        const textLength = segment.text.length;
        const nextTextLength = nextSegment.text.length;
        
        // Indicators for speaker change:
        // 1. Long pause (>2 seconds)
        if (gap > 2.0) {
          shouldChangeSpeaker = true;
          confidence = 0.8;
        }
        
        // 2. Dramatic change in speaking pattern (sentence length)
        const lengthRatio = Math.abs(textLength - nextTextLength) / Math.max(textLength, nextTextLength);
        if (lengthRatio > 0.5 && gap > 1.0) {
          shouldChangeSpeaker = true;
          confidence = 0.6;
        }
        
        // 3. Question/answer pattern detection
        if (segment.text.trim().endsWith('?') && gap > 0.5) {
          shouldChangeSpeaker = true;
          confidence = 0.7;
        }
        
        // 4. Conversational cues
        const conversationalCues = ['yes', 'no', 'well', 'so', 'but', 'and', 'ok', 'okay', 'right', 'exactly'];
        const nextTextStart = nextSegment.text.toLowerCase().trim();
        if (conversationalCues.some(cue => nextTextStart.startsWith(cue)) && gap > 0.3) {
          shouldChangeSpeaker = true;
          confidence = 0.6;
        }
      }
      
      // Create speaker segment
      speakerSegments.push({
        start: segment.start,
        end: segment.end,
        speaker: currentSpeaker,
        confidence
      });
      
      // Change speaker for next segment if indicated
      if (shouldChangeSpeaker && nextSegment) {
        speakerCount++;
        currentSpeaker = `SPEAKER_${speakerCount}`;
      }
      
      // Limit to reasonable number of speakers (max 4)
      if (speakerCount > 4) {
        speakerCount = 1;
        currentSpeaker = 'SPEAKER_1';
      }
    }
    
    return speakerSegments;
  }

  /**
   * Generate thumbnail images for each unique speaker at their first appearance
   */
  private async generateSpeakerThumbnails(
    videoPath: string, 
    speakerSegments: SpeakerSegment[], 
    fileId: number
  ): Promise<{ [speakerId: string]: string }> {
    const thumbnails: { [speakerId: string]: string } = {};
    const seenSpeakers = new Set<string>();
    
    // Only generate thumbnails for video files
    if (!videoPath || !fs.existsSync(videoPath)) {
      console.log('[Speaker Detection] No video file found, skipping thumbnail generation');
      return thumbnails;
    }
    
    console.log(`[Speaker Detection] Generating thumbnails from video: ${videoPath}`);
    
    for (const segment of speakerSegments) {
      if (seenSpeakers.has(segment.speaker)) {
        continue; // Already have thumbnail for this speaker
      }
      
      seenSpeakers.add(segment.speaker);
      
      // Use middle of segment for best speaker representation
      const timestamp = segment.start + (segment.end - segment.start) / 2;
      const thumbnailPath = `thumbnails/speaker_${fileId}_${segment.speaker.toLowerCase()}_${Math.round(timestamp)}.jpg`;
      
      try {
        await new Promise<void>((resolve, reject) => {
          ffmpeg(videoPath)
            .seekInput(timestamp)
            .frames(1)
            .size('320x240')
            .format('image2')
            .on('end', () => {
              console.log(`[Speaker Detection] Generated thumbnail: ${thumbnailPath}`);
              resolve();
            })
            .on('error', (err) => {
              console.error(`[Speaker Detection] Thumbnail generation failed: ${err.message}`);
              reject(err);
            })
            .save(thumbnailPath);
        });
        await keepThumbnail(thumbnailPath);
        
        // Extract text from thumbnail using OCR
        try {
          const ocrResult = await OCRService.extractTextFromThumbnail(
            thumbnailPath, 
            timestamp
          );
          
          if (ocrResult && ocrResult.text.length > 0) {
            console.log(`[OCR] Extracted text from ${thumbnailPath}: "${ocrResult.text}" (confidence: ${Math.round(ocrResult.confidence * 100)}%)`);
            
            // Add OCR text to segment metadata if confidence is high
            if (ocrResult.confidence > 0.7) {
              (segment as any)['ocrText'] = ocrResult.text;
              (segment as any)['ocrConfidence'] = ocrResult.confidence;
            }
          }
        } catch (ocrError) {
          console.log(`[OCR] Failed to extract text from ${thumbnailPath}:`, ocrError);
        }

        thumbnails[segment.speaker] = thumbnailPath;
      } catch (error) {
        console.error(`[Speaker Detection] Failed to generate thumbnail for ${segment.speaker}:`, error);
        // Continue with other speakers even if one fails
      }
    }
    
    return thumbnails;
  }

  /**
   * Assign detected speakers to original transcript segments
   */
  private assignSpeakersToTranscript(
    transcript: TranscriptSegment[], 
    speakerSegments: SpeakerSegment[]
  ): TranscriptSegment[] {
    return transcript.map(transcriptSegment => {
      // Find the speaker segment that matches this transcript segment
      const matchingSpeaker = speakerSegments.find(speakerSeg => 
        speakerSeg.start === transcriptSegment.start && 
        speakerSeg.end === transcriptSegment.end
      );
      
      return {
        ...transcriptSegment,
        speaker: matchingSpeaker?.speaker || 'SPEAKER_1'
      };
    });
  }

  /**
   * Validate and update speaker assignments based on user input
   */
  validateSpeakerAssignments(
    transcript: TranscriptSegment[], 
    userCorrections: { [timestamp: string]: string }
  ): TranscriptSegment[] {
    return transcript.map(segment => {
      const key = `${segment.start}-${segment.end}`;
      if (userCorrections[key]) {
        return {
          ...segment,
          speaker: userCorrections[key]
        };
      }
      return segment;
    });
  }
}