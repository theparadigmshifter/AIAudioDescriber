import Tesseract from 'tesseract.js';
import fs from 'fs';

export interface OCRResult {
  text: string;
  confidence: number;
  timestamp: number;
}

/**
 * Extract text from thumbnail using OCR
 */
export async function extractTextFromThumbnail(
  thumbnailPath: string,
  timestamp: number
): Promise<OCRResult> {
  try {
    if (!fs.existsSync(thumbnailPath)) {
      throw new Error(`Thumbnail not found: ${thumbnailPath}`);
    }

    const { data } = await Tesseract.recognize(thumbnailPath, 'eng', {
      logger: m => console.log(`OCR Progress for ${timestamp}s: ${m.status} ${m.progress || ''}`),
    });

    return {
      text: data.text.trim(),
      confidence: data.confidence || 0,
      timestamp
    };
  } catch (error) {
    console.error(`OCR failed for thumbnail ${thumbnailPath}:`, error);
    return {
      text: '',
      confidence: 0,
      timestamp
    };
  }
}

/**
 * Extract text from multiple thumbnails
 */
export async function extractTextFromThumbnails(
  thumbnailPaths: Array<{ path: string; timestamp: number }>
): Promise<OCRResult[]> {
  console.log(`Starting OCR processing for ${thumbnailPaths.length} thumbnails`);
  
  const results = await Promise.all(
    thumbnailPaths.map(async ({ path, timestamp }) => {
      return await extractTextFromThumbnail(path, timestamp);
    })
  );

  const textFoundCount = results.filter(r => r.text.length > 0).length;
  console.log(`OCR completed: ${textFoundCount}/${results.length} thumbnails contained readable text`);
  
  return results;
}

/**
 * Summarize OCR text for context in AD generation
 */
export function summarizeOCRForContext(ocrResults: OCRResult[]): string {
  const textSegments = ocrResults
    .filter(result => result.text.length > 0 && result.confidence > 50)
    .map(result => `At ${result.timestamp}s: "${result.text}"`)
    .slice(0, 5); // Limit to first 5 text segments
  
  if (textSegments.length === 0) {
    return '';
  }
  
  return `Visual text detected: ${textSegments.join('; ')}`;
}