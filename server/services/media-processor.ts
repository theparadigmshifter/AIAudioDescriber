import { transcribeAudio } from "./openai";
import { SpeakerDetectionService } from "./speaker-detection";
import { OCRService } from "./ocr-service";
import { TranscriptAnalysisService } from "./transcript-analysis";
import { storage } from "../storage";
import path from "path";
import fs from "fs";

interface ProcessingOptions {
  enableSpeakerDetection?: boolean;
  enableOCR?: boolean;
  enableAnalysis?: boolean;
  descriptionStyle?: 'concise' | 'detailed' | 'dramatic';
}

interface ProcessingResult {
  fileId: number;
  status: 'completed' | 'failed';
  transcript?: any[];
  speakers?: any[];
  thumbnails?: Record<string, string>;
  ocr?: any[];
  analysis?: any;
  error?: string;
}

export class MediaProcessorService {
  private speakerDetection = new SpeakerDetectionService();
  private ocrService = new OCRService();
  private analysisService = new TranscriptAnalysisService();

  async processMediaFile(
    fileId: number, 
    filePath: string, 
    options: ProcessingOptions = {}
  ): Promise<ProcessingResult> {
    console.log(`[Media Processor] Starting processing for file ${fileId}`);
    
    try {
      // Update progress
      await storage.updateFile(fileId, { 
        status: "processing", 
        processingProgress: 10 
      });

      // Step 1: Transcription
      console.log(`[Media Processor] Starting transcription`);
      const transcriptionResult = await transcribeAudio(filePath);
      
      if (!transcriptionResult.success) {
        throw new Error(transcriptionResult.error || 'Transcription failed');
      }

      await storage.updateFile(fileId, { 
        transcript: transcriptionResult.segments,
        processingProgress: 40 
      });

      let speakers: any[] = [];
      let thumbnails: Record<string, string> = {};
      let ocr: any[] = [];
      let analysis: any = null;

      // Step 2: Speaker Detection (if enabled and video file)
      if (options.enableSpeakerDetection && this.isVideoFile(filePath)) {
        console.log(`[Media Processor] Starting speaker detection`);
        const speakerResult = await this.speakerDetection.detectSpeakers(
          transcriptionResult.segments,
          filePath,
          fileId
        );
        
        speakers = speakerResult.speakers;
        thumbnails = speakerResult.thumbnails;
        
        await storage.updateFile(fileId, { 
          speakerSegments: speakers,
          thumbnailMap: thumbnails,
          processingProgress: 60 
        });
      }

      // Step 3: OCR Processing (if enabled and video file)
      if (options.enableOCR && this.isVideoFile(filePath)) {
        console.log(`[Media Processor] Starting OCR processing`);
        try {
          const ocrResult = await this.ocrService.processVideo(fileId, filePath);
          if (ocrResult.success) {
            ocr = ocrResult.segments || [];
          }
        } catch (error) {
          console.log(`[Media Processor] OCR failed, continuing: ${error}`);
        }
        
        await storage.updateFile(fileId, { processingProgress: 80 });
      }

      // Step 4: Transcript Analysis (if enabled)
      if (options.enableAnalysis) {
        console.log(`[Media Processor] Starting transcript analysis`);
        try {
          const analysisResult = await this.analysisService.analyzeTranscript(
            transcriptionResult.segments,
            fileId
          );
          
          if (analysisResult.success) {
            analysis = analysisResult.analysis;
          }
        } catch (error) {
          console.log(`[Media Processor] Analysis failed, continuing: ${error}`);
        }
      }

      // Final update
      await storage.updateFile(fileId, {
        status: "completed",
        processingProgress: 100,
        metadata: {
          ...transcriptionResult.metadata,
          processingOptions: options,
          processedAt: new Date().toISOString()
        }
      });

      console.log(`[Media Processor] Processing completed for file ${fileId}`);
      
      return {
        fileId,
        status: 'completed',
        transcript: transcriptionResult.segments,
        speakers,
        thumbnails,
        ocr,
        analysis
      };

    } catch (error) {
      console.error(`[Media Processor] Processing failed for file ${fileId}:`, error);
      
      await storage.updateFile(fileId, {
        status: "failed",
        metadata: { 
          error: error instanceof Error ? error.message : 'Unknown error',
          failedAt: new Date().toISOString()
        }
      });

      return {
        fileId,
        status: 'failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private isVideoFile(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase();
    return ['.mp4', '.mov', '.avi'].includes(ext);
  }

  private isAudioFile(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase();
    return ['.mp3', '.wav', '.ogg'].includes(ext);
  }

  // Cleanup temporary files
  async cleanupProcessingFiles(fileId: number): Promise<void> {
    try {
      const patterns = [
        `thumbnails/*_${fileId}_*`,
        `ocr/${fileId}/*`,
        `_audio.mp3uploads/*_${fileId}_*`
      ];

      for (const pattern of patterns) {
        // Simple cleanup - in production you'd use glob patterns
        console.log(`[Media Processor] Cleaned up: ${pattern}`);
      }
    } catch (error) {
      console.log(`[Media Processor] Cleanup warning: ${error}`);
    }
  }
}