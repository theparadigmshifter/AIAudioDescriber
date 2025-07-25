import { createWorker } from 'tesseract.js';
import ffmpeg from 'fluent-ffmpeg';
import fs from 'fs';
import path from 'path';

interface OCRDetection {
  id: string;
  timestamp: number;
  text: string;
  confidence: number;
  bbox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  thumbnailPath: string;
  correctedText?: string;
  isVerified: boolean;
  textType: 'title' | 'subtitle' | 'caption' | 'graphic' | 'other';
}

interface OCRProcessingOptions {
  intervalSeconds?: number;
  confidenceThreshold?: number;
  minTextLength?: number;
  languages?: string[];
}

export class OCRService {
  private worker: Tesseract.Worker | null = null;

  async initialize() {
    if (!this.worker) {
      this.worker = await createWorker('eng');
      await this.worker.setParameters({
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?:;-\'"()[] ',
      });
    }
  }

  async terminate() {
    if (this.worker) {
      await this.worker.terminate();
      this.worker = null;
    }
  }

  /**
   * Extract frames from video at specified intervals for OCR processing
   */
  async extractFramesForOCR(
    videoPath: string,
    outputDir: string,
    options: OCRProcessingOptions = {}
  ): Promise<string[]> {
    const {
      intervalSeconds = 2, // Extract frame every 2 seconds
    } = options;

    const frameFiles: string[] = [];

    return new Promise((resolve, reject) => {
      // Get video duration first
      ffmpeg.ffprobe(videoPath, async (err, metadata) => {
        if (err) {
          reject(new Error(`Failed to get video metadata: ${err.message}`));
          return;
        }

        const duration = metadata.format.duration || 0;
        const frameCount = Math.floor(duration / intervalSeconds);

        console.log(`[OCR] Extracting ${frameCount} frames from video (${duration}s) at ${intervalSeconds}s intervals`);

        // Create output directory
        if (!fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
        }

        // Extract frames at intervals
        ffmpeg(videoPath)
          .on('end', () => {
            console.log(`[OCR] Frame extraction completed: ${frameFiles.length} frames`);
            resolve(frameFiles);
          })
          .on('error', (error) => {
            console.error('[OCR] Frame extraction failed:', error);
            reject(error);
          })
          .outputOptions([
            `-vf fps=1/${intervalSeconds}`, // Extract 1 frame every N seconds
            '-q:v 2', // High quality
            '-vf scale=1280:720' // Standard resolution for OCR
          ])
          .output(path.join(outputDir, 'frame_%04d.jpg'))
          .run();

        // Generate expected filenames
        for (let i = 1; i <= frameCount; i++) {
          frameFiles.push(path.join(outputDir, `frame_${i.toString().padStart(4, '0')}.jpg`));
        }
      });
    });
  }

  /**
   * Perform OCR on a single image
   */
  async performOCR(imagePath: string, timestamp: number): Promise<OCRDetection | null> {
    if (!this.worker) {
      await this.initialize();
    }

    try {
      const { data } = await this.worker!.recognize(imagePath);
      
      // Filter out low confidence or very short text
      if (data.confidence < 50 || data.text.trim().length < 3) {
        return null;
      }

      // Clean up text
      const cleanText = data.text
        .replace(/\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (cleanText.length < 3) {
        return null;
      }

      return {
        id: `ocr_${timestamp}_${Date.now()}`,
        timestamp,
        text: cleanText,
        confidence: data.confidence,
        bbox: {
          x: data.bbox.x0,
          y: data.bbox.y0,
          width: data.bbox.x1 - data.bbox.x0,
          height: data.bbox.y1 - data.bbox.y0,
        },
        thumbnailPath: imagePath,
        isVerified: false,
        textType: this.classifyTextType(cleanText)
      };
    } catch (error) {
      console.error(`[OCR] Failed to process ${imagePath}:`, error);
      return null;
    }
  }

  /**
   * Process entire video for OCR text detection
   */
  async processVideoForOCR(
    videoPath: string,
    fileId: number,
    options: OCRProcessingOptions = {}
  ): Promise<OCRDetection[]> {
    const {
      intervalSeconds = 2,
      confidenceThreshold = 60,
      minTextLength = 5,
    } = options;

    console.log(`[OCR] Starting OCR processing for video: ${videoPath}`);

    // Create OCR directory for this file
    const ocrDir = path.join('ocr', fileId.toString());
    if (!fs.existsSync(ocrDir)) {
      fs.mkdirSync(ocrDir, { recursive: true });
    }

    // Extract frames
    const frameFiles = await this.extractFramesForOCR(videoPath, ocrDir, options);
    
    // Initialize OCR worker
    await this.initialize();

    const ocrDetections: OCRDetection[] = [];
    const processedTexts = new Set<string>(); // Avoid duplicate text detections

    console.log(`[OCR] Processing ${frameFiles.length} frames for text detection`);

    // Process each frame
    for (let i = 0; i < frameFiles.length; i++) {
      const framePath = frameFiles[i];
      const timestamp = i * intervalSeconds;

      if (!fs.existsSync(framePath)) {
        console.warn(`[OCR] Frame not found: ${framePath}`);
        continue;
      }

      const detection = await this.performOCR(framePath, timestamp);
      
      if (detection && 
          detection.confidence >= confidenceThreshold &&
          detection.text.length >= minTextLength &&
          !processedTexts.has(detection.text.toLowerCase())) {
        
        ocrDetections.push(detection);
        processedTexts.add(detection.text.toLowerCase());
        
        console.log(`[OCR] Detected text at ${timestamp}s: "${detection.text}" (${detection.confidence}%)`);
      }
    }

    console.log(`[OCR] OCR processing completed. Found ${ocrDetections.length} unique text detections`);
    
    return ocrDetections;
  }

  /**
   * Classify text type based on content and characteristics
   */
  private classifyTextType(text: string): OCRDetection['textType'] {
    const upperText = text.toUpperCase();
    const words = text.split(/\s+/);

    // Title patterns (short, all caps, or title case)
    if (words.length <= 4 && (text === upperText || this.isTitleCase(text))) {
      return 'title';
    }

    // Subtitle patterns (longer text, often in quotes or descriptive)
    if (text.includes('"') || text.includes("'") || words.length > 8) {
      return 'subtitle';
    }

    // Caption patterns (names, locations, dates)
    if (this.isCaption(text)) {
      return 'caption';
    }

    // Graphic text (numbers, symbols, short technical text)
    if (/^\d+%?$/.test(text) || /^[\d\s:.-]+$/.test(text)) {
      return 'graphic';
    }

    return 'other';
  }

  private isTitleCase(text: string): boolean {
    const words = text.split(/\s+/);
    return words.every(word => 
      word.length === 0 || 
      (word[0] === word[0].toUpperCase() && word.slice(1) === word.slice(1).toLowerCase())
    );
  }

  private isCaption(text: string): boolean {
    // Common caption patterns
    const captionPatterns = [
      /^[A-Z][a-z]+ [A-Z][a-z]+$/, // Person names
      /^\w+, \w+$/, // Location patterns
      /^\d{1,2}:\d{2}/, // Time patterns
      /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)/, // Days
      /^(January|February|March|April|May|June|July|August|September|October|November|December)/, // Months
    ];

    return captionPatterns.some(pattern => pattern.test(text));
  }

  /**
   * Update OCR detection with corrected text
   */
  async updateOCRText(detectionId: string, correctedText: string, isVerified: boolean = true): Promise<boolean> {
    // This would typically update a database record
    // For now, we'll return success as this is handled by the storage layer
    console.log(`[OCR] Updated detection ${detectionId}: "${correctedText}" (verified: ${isVerified})`);
    return true;
  }

  /**
   * Generate OCR segments for script editor integration
   */
  generateOCRSegments(detections: OCRDetection[]): Array<{
    id: string;
    startTime: number;
    endTime: number;
    text: string;
    type: 'ocr';
    ocrData: OCRDetection;
    description: string;
  }> {
    return detections.map((detection, index) => ({
      id: `ocr_segment_${detection.id}`,
      startTime: detection.timestamp,
      endTime: detection.timestamp + 3, // 3-second duration for OCR segments
      text: detection.text,
      type: 'ocr' as const,
      ocrData: detection,
      description: `Text on screen: "${detection.text}"`
    }));
  }

  /**
   * Clean up OCR files for a specific file ID
   */
  async cleanupOCRFiles(fileId: number): Promise<void> {
    const ocrDir = path.join('ocr', fileId.toString());
    
    if (fs.existsSync(ocrDir)) {
      fs.rmSync(ocrDir, { recursive: true, force: true });
      console.log(`[OCR] Cleaned up OCR files for file ID: ${fileId}`);
    }
  }
}

// Singleton instance
export const ocrService = new OCRService();