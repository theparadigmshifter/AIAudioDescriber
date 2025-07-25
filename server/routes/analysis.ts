import { Router } from 'express';
import { storage } from '../storage';
import { transcriptAnalysisService } from '../services/transcript-analysis';

const router = Router();

/**
 * Perform comprehensive transcript analysis
 */
router.post('/analysis/transcript/:fileId', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);

    console.log(`[ANALYSIS API] Starting transcript analysis for file ID: ${fileId}`);

    // Get file information
    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    if (!file.transcript || !Array.isArray(file.transcript)) {
      return res.status(400).json({ error: 'No transcript available for analysis. Please transcribe the file first.' });
    }

    // Perform comprehensive analysis
    const analysis = await transcriptAnalysisService.analyzeTranscript(
      file.transcript,
      {
        filename: file.filename,
        duration: file.metadata?.duration
      }
    );

    // Store analysis results in file metadata
    await storage.updateFile(fileId, {
      metadata: {
        ...file.metadata,
        transcriptAnalysis: analysis,
        analysisProcessedAt: new Date().toISOString(),
      }
    });

    console.log(`[ANALYSIS API] Analysis completed for file ID: ${fileId}`);
    console.log(`[ANALYSIS API] Found ${analysis.speakerInsights.suggestedNames.length} speaker suggestions`);
    console.log(`[ANALYSIS API] Identified ${analysis.contentNotes.keyThemes.length} key themes`);

    res.json({
      success: true,
      fileId,
      analysis,
      summary: {
        speakerSuggestions: analysis.speakerInsights.suggestedNames.length,
        keyThemes: analysis.contentNotes.keyThemes.length,
        emotionalBeats: analysis.contentNotes.emotionalBeats.length,
        contextualCues: analysis.adGuidance.contextualCues.length,
      }
    });

  } catch (error) {
    console.error('[ANALYSIS API] Transcript analysis failed:', error);
    res.status(500).json({ 
      error: 'Transcript analysis failed', 
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * Get existing analysis for a file
 */
router.get('/analysis/:fileId', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);

    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const analysis = file.metadata?.transcriptAnalysis;
    if (!analysis) {
      return res.status(404).json({ error: 'No analysis found. Please run transcript analysis first.' });
    }

    res.json({
      success: true,
      fileId,
      analysis,
      processedAt: file.metadata?.analysisProcessedAt,
      summary: {
        speakerSuggestions: analysis.speakerInsights?.suggestedNames?.length || 0,
        keyThemes: analysis.contentNotes?.keyThemes?.length || 0,
        emotionalBeats: analysis.contentNotes?.emotionalBeats?.length || 0,
        contextualCues: analysis.adGuidance?.contextualCues?.length || 0,
      }
    });

  } catch (error) {
    console.error('[ANALYSIS API] Failed to get analysis:', error);
    res.status(500).json({ 
      error: 'Failed to get analysis',
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * Generate speaker name suggestions
 */
router.post('/analysis/speakers/:fileId', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);

    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    if (!file.transcript || !Array.isArray(file.transcript)) {
      return res.status(400).json({ error: 'No transcript available' });
    }

    // Get existing speakers
    const existingSpeakers = Array.from(new Set(
      file.transcript
        .map((seg: any) => seg.speaker)
        .filter(Boolean)
    ));

    // Generate speaker suggestions
    const suggestions = await transcriptAnalysisService.generateSpeakerSuggestions(
      file.transcript,
      existingSpeakers
    );

    res.json({
      success: true,
      fileId,
      existingSpeakers,
      suggestions,
      count: suggestions.length
    });

  } catch (error) {
    console.error('[ANALYSIS API] Failed to generate speaker suggestions:', error);
    res.status(500).json({ 
      error: 'Failed to generate speaker suggestions',
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * Enhance audio description context
 */
router.post('/analysis/enhance-ad/:fileId', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const { segmentText, timestamp } = req.body;

    if (!segmentText || typeof timestamp !== 'number') {
      return res.status(400).json({ error: 'segmentText and timestamp are required' });
    }

    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const analysis = file.metadata?.transcriptAnalysis;
    if (!analysis || !analysis.sceneAnalysis) {
      return res.status(400).json({ error: 'No scene analysis available. Please run transcript analysis first.' });
    }

    // Enhance AD context using scene analysis
    const enhancedContext = await transcriptAnalysisService.enhanceADContext(
      segmentText,
      analysis.sceneAnalysis,
      timestamp
    );

    res.json({
      success: true,
      fileId,
      originalText: segmentText,
      enhancedContext,
      sceneContext: analysis.sceneAnalysis,
      timestamp
    });

  } catch (error) {
    console.error('[ANALYSIS API] Failed to enhance AD context:', error);
    res.status(500).json({ 
      error: 'Failed to enhance AD context',
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

/**
 * Update analysis notes (editable by user)
 */
router.patch('/analysis/:fileId/notes', async (req, res) => {
  try {
    const fileId = parseInt(req.params.fileId);
    const { userNotes, customThemes, adPriorities } = req.body;

    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const existingAnalysis = file.metadata?.transcriptAnalysis || {};

    // Update analysis with user modifications
    const updatedAnalysis = {
      ...existingAnalysis,
      userNotes: userNotes || existingAnalysis.userNotes || '',
      customThemes: customThemes || existingAnalysis.customThemes || [],
      adPriorities: adPriorities || existingAnalysis.adPriorities || [],
      lastEditedAt: new Date().toISOString(),
    };

    await storage.updateFile(fileId, {
      metadata: {
        ...file.metadata,
        transcriptAnalysis: updatedAnalysis,
      }
    });

    res.json({
      success: true,
      fileId,
      updatedAnalysis,
      message: 'Analysis notes updated successfully'
    });

  } catch (error) {
    console.error('[ANALYSIS API] Failed to update analysis notes:', error);
    res.status(500).json({ 
      error: 'Failed to update analysis notes',
      details: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

export default router;