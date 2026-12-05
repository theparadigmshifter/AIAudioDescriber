import { estimateSpeakingSeconds, promptLengthLimit } from "@shared/timing";
import { Router } from "express";
import { aiSuggestionEngine, type SuggestionContext } from "../services/ai-suggestion-engine.js";
import { storage } from "../storage.js";

const router = Router();

/**
 * Generate AI-powered audio description suggestions for a specific gap
 */
router.post("/suggestions/generate", async (req, res) => {
  try {
    const { 
      fileId, 
      gapStart, 
      gapEnd, 
      previousSegment, 
      nextSegment, 
      style = 'detailed' 
    } = req.body;

    console.log(`[AI Suggestions] Generating suggestions for file ${fileId}, gap ${gapStart}-${gapEnd}s`);

    // Validate required parameters
    if (!fileId || gapStart === undefined || gapEnd === undefined) {
      return res.status(400).json({ 
        error: "Missing required parameters: fileId, gapStart, gapEnd" 
      });
    }

    // Get file information for context
    const file = await storage.getFile(fileId);
    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Find relevant thumbnail for the gap timeframe
    const midpoint = (gapStart + gapEnd) / 2;
    let thumbnailPath = null;
    let thumbnailText = null;

    // Try to find a thumbnail close to the gap timeframe
    if (file.speakerSegments) {
      const nearestSegment = file.speakerSegments
        .filter(seg => Math.abs(seg.start - midpoint) < 10) // Within 10 seconds
        .sort((a, b) => Math.abs(a.start - midpoint) - Math.abs(b.start - midpoint))[0];
      
      if (nearestSegment && file.thumbnailMap && file.thumbnailMap[nearestSegment.speaker]) {
        thumbnailPath = file.thumbnailMap[nearestSegment.speaker];
        thumbnailText = nearestSegment.ocrText || null;
      }
    }

    // Build suggestion context
    const context: SuggestionContext = {
      currentSegment: {
        startTime: gapStart,
        endTime: gapEnd,
        duration: gapEnd - gapStart,
        emotion: 'neutral'
      },
      previousSegment,
      nextSegment,
      thumbnailText,
      style: style as any
    };

    // Generate AI suggestions
    const analysis = await aiSuggestionEngine.generateSuggestions(context);

    res.json({
      success: true,
      analysis,
      context: {
        fileId,
        gapDuration: gapEnd - gapStart,
        thumbnailUsed: !!thumbnailPath,
        ocrTextFound: !!thumbnailText
      }
    });

  } catch (error) {
    console.error("[AI Suggestions] Error generating suggestions:", error);
    res.status(500).json({ 
      error: "Failed to generate AI suggestions", 
      details: error.message 
    });
  }
});

/**
 * Generate quick contextual suggestions for a gap (simpler endpoint)
 */
router.post("/suggestions/quick", async (req, res) => {
  try {
    const { 
      gapStart, 
      gapEnd, 
      previousDialog, 
      nextDialog,
      thumbnailPath 
    } = req.body;

    console.log(`[AI Suggestions] Quick suggestions for ${gapStart}-${gapEnd}s gap`);

    if (gapStart === undefined || gapEnd === undefined) {
      return res.status(400).json({ 
        error: "Missing required parameters: gapStart, gapEnd" 
      });
    }

    const suggestions = await aiSuggestionEngine.generateContextualSuggestions(
      gapStart,
      gapEnd,
      previousDialog,
      nextDialog,
      thumbnailPath
    );

    res.json({
      success: true,
      suggestions,
      gapDuration: gapEnd - gapStart,
      count: suggestions.length
    });

  } catch (error) {
    console.error("[AI Suggestions] Error generating quick suggestions:", error);
    res.status(500).json({ 
      error: "Failed to generate quick suggestions", 
      details: error.message 
    });
  }
});

/**
 * Analyze and improve existing audio description
 */
router.post("/suggestions/improve", async (req, res) => {
  try {
    const { 
      currentDescription, 
      availableTime, 
      context,
      targetStyle = 'detailed'
    } = req.body;

    console.log(`[AI Suggestions] Improving description: "${currentDescription?.substring(0, 50)}..."`);

    if (!currentDescription || !availableTime) {
      return res.status(400).json({ 
        error: "Missing required parameters: currentDescription, availableTime" 
      });
    }

    const prompt = `
    Improve this audio description to be more effective:
    
    Current: "${currentDescription}"
    Available Time: ${availableTime} seconds
    Target Style: ${targetStyle}
    Context: ${context || 'General scene'}
    
    Provide improvements focusing on:
    1. Clarity and conciseness
    2. Visual specificity 
    3. Proper timing: the description must be ${promptLengthLimit(availableTime)}
    4. Active voice and present tense
    5. Avoiding redundancy with dialog
    
    Return JSON with:
    {
      "improved": "improved description",
      "changes": ["list of specific improvements made"],
      "wordCount": number,
      "estimatedDuration": number,
      "confidence": number (1-100)
    }
    `;

    const response = await aiSuggestionEngine.generateMultipleSuggestions({
      currentSegment: {
        startTime: 0,
        endTime: availableTime,
        duration: availableTime
      },
      style: targetStyle as any
    }, context || "Scene improvement analysis");

    // For improvement, we'll use the first suggestion as the improved version
    const improved = response[0] || {
      description: currentDescription,
      reasoning: "No improvements generated",
      confidence: 50,
      wordCount: currentDescription.split(' ').length,
      estimatedDuration: estimateSpeakingSeconds(currentDescription)
    };

    res.json({
      success: true,
      improved: improved.description,
      changes: [improved.reasoning],
      wordCount: improved.wordCount,
      estimatedDuration: improved.estimatedDuration,
      confidence: improved.confidence,
      original: currentDescription
    });

  } catch (error) {
    console.error("[AI Suggestions] Error improving description:", error);
    res.status(500).json({ 
      error: "Failed to improve description", 
      details: error.message 
    });
  }
});

/**
 * Get suggestion templates based on scene type
 */
router.get("/suggestions/templates", async (req, res) => {
  try {
    const { sceneType, duration } = req.query;
    
    const templates = {
      action: [
        "Character moves decisively across the frame.",
        "Quick gestures emphasize the intensity.",
        "Physical actions convey urgency."
      ],
      dialogue: [
        "Expressions shift during the conversation.",
        "Eye contact intensifies between speakers.",
        "Subtle reactions play across character faces."
      ],
      transition: [
        "The scene transitions smoothly.",
        "Visual elements establish the new setting.",
        "Camera movement guides viewer attention."
      ],
      emotional: [
        "Facial expressions reveal inner conflict.",
        "Body language conveys deep emotion.",
        "The character's posture reflects their state."
      ]
    };

    const sceneTemplates = templates[sceneType as keyof typeof templates] || templates.dialogue;
    
    res.json({
      success: true,
      templates: sceneTemplates,
      sceneType,
      duration: duration ? parseFloat(duration as string) : null,
      count: sceneTemplates.length
    });

  } catch (error) {
    console.error("[AI Suggestions] Error getting templates:", error);
    res.status(500).json({ 
      error: "Failed to get suggestion templates", 
      details: error.message 
    });
  }
});

export default router;