import Tesseract from 'tesseract.js';
import path from 'path';
import fs from 'fs';

interface OCRResult {
  text: string;
  confidence: number;
  timestamp: number;
}

export class OCRService {
  static async extractTextFromThumbnail(thumbnailPath: string, timestamp: number): Promise<OCRResult | null> {
    try {
      const fullPath = path.join(process.cwd(), thumbnailPath);
      
      // Check if file exists
      if (!fs.existsSync(fullPath)) {
        console.log(`[OCR] Thumbnail not found: ${fullPath}`);
        return null;
      }

      console.log(`[OCR] Processing thumbnail: ${thumbnailPath} at ${timestamp}s`);
      
      const result = await Tesseract.recognize(fullPath, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            console.log(`[OCR] Progress: ${Math.round(m.progress * 100)}%`);
          }
        }
      });

      const extractedText = result.data.text.trim();
      const confidence = result.data.confidence / 100;

      // Only return results with reasonable confidence and non-empty text
      if (extractedText.length > 2 && confidence > 0.5) {
        console.log(`[OCR] Extracted text: "${extractedText}" (confidence: ${Math.round(confidence * 100)}%)`);
        return {
          text: extractedText,
          confidence,
          timestamp
        };
      }

      console.log(`[OCR] Low confidence or empty text, skipping: "${extractedText}" (confidence: ${Math.round(confidence * 100)}%)`);
      return null;
    } catch (error) {
      console.error(`[OCR] Error processing ${thumbnailPath}:`, error);
      return null;
    }
  }

  static async extractTextFromMultipleThumbnails(thumbnails: Array<{ path: string; timestamp: number }>): Promise<OCRResult[]> {
    console.log(`[OCR] Processing ${thumbnails.length} thumbnails for text extraction`);
    
    const results: OCRResult[] = [];
    
    // Process thumbnails in parallel for better performance
    const promises = thumbnails.map(thumbnail => 
      this.extractTextFromThumbnail(thumbnail.path, thumbnail.timestamp)
    );
    
    const ocrResults = await Promise.all(promises);
    
    // Filter out null results
    for (const result of ocrResults) {
      if (result) {
        results.push(result);
      }
    }
    
    console.log(`[OCR] Successfully extracted text from ${results.length} thumbnails`);
    return results;
  }

  static formatTextForAudioDescription(ocrResults: OCRResult[]): string {
    if (ocrResults.length === 0) return '';
    
    const textCards = ocrResults
      .filter(result => result.confidence > 0.7) // Higher confidence for text cards
      .map(result => {
        const cleanText = result.text.replace(/\n/g, ' ').trim();
        return `Text appears: "${cleanText}"`;
      });
    
    return textCards.length > 0 ? textCards.join('. ') + '.' : '';
  }
}