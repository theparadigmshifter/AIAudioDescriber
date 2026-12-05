import { Router } from 'express';
import { storage } from '../storage';
import { ocrService } from '../services/ocr-service';
import path from 'path';
import fs from 'fs';

const router = Router();

/**
 * Process video for OCR text detection
 */
router.post('/ocr/process/:fileId', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const { intervalSeconds = 2, confidenceThreshold = 60, minTextLength = 5 } = req.body;

    console.log(`[OCR API] Starting OCR processing for file ID: ${fileId}`);

    // Get file information
    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    if (!file.mimeType.startsWith('video/')) {
      return res.status(400).json({ error: 'OCR processing is only available for video files' });
    }

    // Check if file exists locally or in S3
    let videoPath = '';
    if (file.fileName && fs.existsSync(path.join('uploads', file.fileName))) {
      videoPath = path.join('uploads', file.fileName);
    } else {
      return res.status(400).json({ error: 'Video file not found for OCR processing' });
    }

    // Process video for OCR
    const ocrDetections = await ocrService.processVideoForOCR(videoPath, fileId, {
      intervalSeconds,
      confidenceThreshold,
      minTextLength,
    });

    // Store OCR results in file metadata
    await storage.updateFile(fileId, {
      metadata: {
        ...file.metadata,
        ocrDetections,
        ocrProcessedAt: new Date().toISOString(),
      }
    });

    console.log(`[OCR API] OCR processing completed for file ID: ${fileId}. Found ${ocrDetections.length} text detections`);

    res.json({
      success: true,
      fileId,
      detectionsCount: ocrDetections.length,
      detections: ocrDetections,
    });

  } catch (error) {
    console.error('[OCR API] OCR processing failed:', error);
    res.status(500).json({ 
      error: 'OCR processing failed', 
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * Get OCR detections for a file
 */
router.get('/ocr/:fileId', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);

    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const ocrDetections = file.metadata?.ocrDetections || [];

    res.json({
      success: true,
      fileId,
      detectionsCount: ocrDetections.length,
      detections: ocrDetections,
      processedAt: file.metadata?.ocrProcessedAt,
    });

  } catch (error) {
    console.error('[OCR API] Failed to get OCR detections:', error);
    res.status(500).json({ 
      error: 'Failed to get OCR detections',
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * Update OCR detection text (correction)
 */
router.patch('/ocr/:fileId/:detectionId', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const detectionId = req.params.detectionId;
    const { correctedText, isVerified, textType } = req.body;

    if (!correctedText || typeof correctedText !== 'string') {
      return res.status(400).json({ error: 'correctedText is required' });
    }

    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const ocrDetections = file.metadata?.ocrDetections || [];
    const detectionIndex = ocrDetections.findIndex((d: any) => d.id === detectionId);

    if (detectionIndex === -1) {
      return res.status(404).json({ error: 'OCR detection not found' });
    }

    // Update detection
    ocrDetections[detectionIndex] = {
      ...ocrDetections[detectionIndex],
      correctedText,
      isVerified: isVerified !== undefined ? isVerified : true,
      textType: textType || ocrDetections[detectionIndex].textType,
      correctedAt: new Date().toISOString(),
    };

    // Save updated metadata
    await storage.updateFile(fileId, {
      metadata: {
        ...file.metadata,
        ocrDetections,
      }
    });

    console.log(`[OCR API] Updated OCR detection ${detectionId}: "${correctedText}"`);

    res.json({
      success: true,
      detectionId,
      updatedDetection: ocrDetections[detectionIndex],
    });

  } catch (error) {
    console.error('[OCR API] Failed to update OCR detection:', error);
    res.status(500).json({ 
      error: 'Failed to update OCR detection',
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * Delete OCR detection
 */
router.delete('/ocr/:fileId/:detectionId', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const detectionId = req.params.detectionId;

    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const ocrDetections = file.metadata?.ocrDetections || [];
    const filteredDetections = ocrDetections.filter((d: any) => d.id !== detectionId);

    if (filteredDetections.length === ocrDetections.length) {
      return res.status(404).json({ error: 'OCR detection not found' });
    }

    // Save updated metadata
    await storage.updateFile(fileId, {
      metadata: {
        ...file.metadata,
        ocrDetections: filteredDetections,
      }
    });

    console.log(`[OCR API] Deleted OCR detection ${detectionId}`);

    res.json({
      success: true,
      detectionId,
      remainingCount: filteredDetections.length,
    });

  } catch (error) {
    console.error('[OCR API] Failed to delete OCR detection:', error);
    res.status(500).json({ 
      error: 'Failed to delete OCR detection',
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * Serve OCR thumbnail images
 */
router.get('/ocr/thumbnail/:fileId/:filename', (req, res) => {
  try {
    const fileId = req.params.fileId;
    const filename = req.params.filename;
    // Only a numeric project id and a plain image name: no folders, no "..".
    if (!/^\d+$/.test(fileId) || !/^[\w.-]+\.(jpe?g|png|webp)$/i.test(filename) || filename.includes("..")) {
      return res.status(400).json({ error: 'Invalid thumbnail name' });
    }
    const thumbnailPath = path.join('ocr', fileId, filename);
    
    if (!fs.existsSync(thumbnailPath)) {
      return res.status(404).json({ error: 'Thumbnail not found' });
    }

    res.sendFile(path.resolve(thumbnailPath));

  } catch (error) {
    console.error('[OCR API] Failed to serve thumbnail:', error);
    res.status(500).json({ error: 'Failed to serve thumbnail' });
  }
});

/**
 * Generate OCR segments for script editor
 */
router.get('/ocr/:fileId/segments', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);

    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const ocrDetections = file.metadata?.ocrDetections || [];
    
    // Generate script segments from OCR detections
    const ocrSegments = ocrService.generateOCRSegments(ocrDetections);

    res.json({
      success: true,
      fileId,
      segmentsCount: ocrSegments.length,
      segments: ocrSegments,
    });

  } catch (error) {
    console.error('[OCR API] Failed to generate OCR segments:', error);
    res.status(500).json({ 
      error: 'Failed to generate OCR segments',
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

export default router;