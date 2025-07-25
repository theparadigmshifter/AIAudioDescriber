import { Router } from "express";
import { OpenAI } from "openai";
import { defaultADValidator, validateAudioDescription } from "../services/ad-validation";

const router = Router();
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

interface ADGenerationRequest {
  gaps: Array<{
    startTime: number;
    endTime: number;
    duration: number;
    precedingEmotion?: string;
    followingEmotion?: string;
    sceneContext?: string;
  }>;
  videoMetadata?: {
    duration: number;
    width: number;
    height: number;
  };
  style?: 'concise' | 'detailed' | 'narrative';
}

// POST /api/generateAD - Generate AI-written audio descriptions for gaps
router.post("/generateAD", async (req, res) => {
  try {
    const { gaps, videoMetadata, style = 'concise' }: ADGenerationRequest = req.body;
    
    if (!gaps || !Array.isArray(gaps) || gaps.length === 0) {
      return res.status(400).json({ error: "Missing or invalid gaps data" });
    }

    console.log(`Generating AD for ${gaps.length} gaps with ${style} style`);

    const generatedADs = [];

    for (const gap of gaps) {
      const maxCharacters = Math.floor(gap.duration * 25); // ~25 characters per second for natural speech
      const minCharacters = Math.max(10, Math.floor(gap.duration * 15)); // Minimum viable description

      // Build context for AI prompt
      const emotionContext = gap.precedingEmotion && gap.followingEmotion 
        ? `transitioning from ${gap.precedingEmotion} to ${gap.followingEmotion}`
        : gap.precedingEmotion || 'neutral';

      const styleInstructions = {
        concise: 'Use simple, clear language. Focus on essential visual information only.',
        detailed: 'Provide descriptive but efficient language. Include important visual details and context.',
        narrative: 'Use engaging, story-driven language while maintaining objectivity.'
      };

      // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
      const completion = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          {
            role: "system",
            content: `You are a professional audio description writer following Netflix/Amazon standards. Write concise, objective audio descriptions that:

1. Are between ${minCharacters}-${maxCharacters} characters (STRICT LIMIT)
2. Use present tense, active voice
3. Describe only what is visible on screen
4. Avoid redundancy with dialogue
5. Match the ${style} style: ${styleInstructions[style]}
6. Consider the emotional context: ${emotionContext}

Output ONLY the audio description text, no quotes or formatting.`
          },
          {
            role: "user", 
            content: `Write an audio description for a ${gap.duration.toFixed(1)} second gap. ${gap.sceneContext ? `Scene context: ${gap.sceneContext}` : 'Visual scene needs description.'} Keep it under ${maxCharacters} characters.`
          }
        ],
        max_tokens: 100,
        temperature: 0.3 // Lower temperature for consistency
      });

      const generatedText = completion.choices[0].message.content?.trim() || '';
      
      // Validate length and truncate if necessary
      let finalText = generatedText;
      if (finalText.length > maxCharacters) {
        finalText = finalText.substring(0, maxCharacters - 3) + '...';
        console.warn(`AD truncated for ${gap.duration}s gap: "${finalText}"`);
      }

      // Industry-standard validation
      const validation = validateAudioDescription(
        finalText,
        gap.duration,
        context?.dialogueSegments?.map(seg => seg.text) || []
      );
      
      const warnings = [
        ...validation.warnings,
        ...validation.errors,
        ...validation.suggestions
      ];

      generatedADs.push({
        startTime: gap.startTime,
        endTime: gap.endTime,
        duration: gap.duration,
        text: finalText,
        characterCount: finalText.length,
        maxCharacters,
        estimatedDuration: finalText.length / 25, // Estimate speaking time
        warnings,
        precedingEmotion: gap.precedingEmotion,
        followingEmotion: gap.followingEmotion
      });
    }

    // Calculate overall statistics
    const totalGapDuration = gaps.reduce((sum, gap) => sum + gap.duration, 0);
    const totalADDuration = generatedADs.reduce((sum, ad) => sum + ad.estimatedDuration, 0);
    const utilizationRate = (totalADDuration / totalGapDuration) * 100;

    console.log(`Generated ${generatedADs.length} AD descriptions with ${utilizationRate.toFixed(1)}% gap utilization`);

    res.json({
      success: true,
      audioDescriptions: generatedADs,
      statistics: {
        totalGaps: gaps.length,
        totalGapDuration: totalGapDuration.toFixed(1),
        totalADDuration: totalADDuration.toFixed(1),
        utilizationRate: Math.round(utilizationRate),
        averageCharactersPerSecond: Math.round(
          generatedADs.reduce((sum, ad) => sum + ad.characterCount, 0) / totalGapDuration
        )
      },
      style,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error("AD generation error:", error);
    res.status(500).json({ 
      error: "Failed to generate audio descriptions",
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// GET /api/generateAD/validate - Validate existing AD against gaps
router.post("/generateAD/validate", async (req, res) => {
  try {
    const { audioDescriptions, gaps } = req.body;
    
    if (!audioDescriptions || !gaps) {
      return res.status(400).json({ error: "Missing audioDescriptions or gaps data" });
    }

    const validationResults = audioDescriptions.map((ad: any, index: number) => {
      const correspondingGap = gaps[index];
      if (!correspondingGap) {
        return { index, warnings: ['No corresponding gap found'] };
      }

      const warnings = [];
      const maxChars = Math.floor(correspondingGap.duration * 25);
      const estimatedSpeakingTime = ad.text.length / 25;

      // Length validation
      if (ad.text.length > maxChars) {
        warnings.push(`Exceeds maximum ${maxChars} characters for ${correspondingGap.duration}s gap`);
      }

      // Timing validation  
      if (estimatedSpeakingTime > correspondingGap.duration) {
        warnings.push(`Estimated speaking time (${estimatedSpeakingTime.toFixed(1)}s) exceeds gap duration`);
      }

      // Content validation
      if (ad.text.toLowerCase().includes('says') || ad.text.toLowerCase().includes('asks')) {
        warnings.push('Contains dialogue references - should be visual description only');
      }

      return {
        index,
        text: ad.text,
        characterCount: ad.text.length,
        maxCharacters: maxChars,
        estimatedDuration: estimatedSpeakingTime,
        gapDuration: correspondingGap.duration,
        warnings,
        isValid: warnings.length === 0
      };
    });

    const validCount = validationResults.filter(r => r.isValid).length;
    
    res.json({
      success: true,
      validationResults,
      summary: {
        total: audioDescriptions.length,
        valid: validCount,
        needsRevision: audioDescriptions.length - validCount,
        overallValid: validCount === audioDescriptions.length
      }
    });

  } catch (error) {
    console.error("AD validation error:", error);
    res.status(500).json({ error: "Failed to validate audio descriptions" });
  }
});

export { router as generateADRouter };