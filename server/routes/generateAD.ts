import { Router } from "express";
import { OpenAI } from "openai";
import { NetflixADValidator, NETFLIX_AD_STANDARDS, type DescriptionContext } from "../services/netflix-ad-standards";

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
      // Enforce gap-based character limit: ~2.8 words per second for natural AD speech
      const maxWords = Math.floor(gap.duration * 2.8);
      const maxCharacters = Math.floor(gap.duration * 18); // More conservative character limit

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
            content: `You are a professional audio description writer following Netflix/Amazon standards. Write clear, concise audio descriptions that fit timing constraints.`
          },
          {
            role: "user", 
            content: `Describe the scene between ${gap.startTime} and ${gap.endTime} seconds. Only describe non-verbal, visual actions or settings. Avoid describing what any character says. Scene context: ${emotionContext}. Limit your response to ${maxWords} words. Style: ${styleInstructions[style]} Return only the description text, no quotes or formatting.`
          }
        ],
        max_tokens: Math.min(80, Math.floor(maxCharacters / 4)), // More conservative token limit
        temperature: 0.7
      });

      const generatedText = completion.choices[0].message.content?.trim() || '';
      
      // Validate length and truncate if necessary
      let finalText = generatedText;
      if (finalText.length > maxCharacters) {
        finalText = finalText.substring(0, maxCharacters - 3) + '...';
        console.warn(`AD truncated for ${gap.duration}s gap: "${finalText}"`);
      }

      generatedADs.push({
        startTime: gap.startTime,
        endTime: gap.endTime,
        duration: gap.duration,
        description: finalText,
        maxLength: maxCharacters,
        wordCount: finalText.split(' ').length,
        validation: {
          lengthValid: finalText.length <= maxCharacters,
          timingValid: finalText.split(' ').length <= maxWords
        }
      });
    }

    res.json({
      success: true,
      generatedDescriptions: generatedADs,
      totalGaps: gaps.length,
      style: style
    });

  } catch (error) {
    console.error('AD generation failed:', error);
    res.status(500).json({ 
      error: "Failed to generate audio descriptions",
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// POST /api/generateAD/segment - Generate AI-written AD for single segment with context
router.post("/generateAD/segment", async (req, res) => {
  try {
    const { 
      gap, 
      sceneContext, 
      previousSegment, 
      nextSegment, 
      style = 'detailed' 
    } = req.body;
    
    if (!gap || !gap.duration) {
      return res.status(400).json({ error: "Missing gap data" });
    }

    const maxWords = Math.floor(gap.duration * 2.8);
    const maxCharacters = Math.floor(gap.duration * 18);

    const contextPrompt = [
      sceneContext && `Scene: ${sceneContext}`,
      previousSegment && `Previous dialogue: "${previousSegment.text}" (${previousSegment.emotion})`,
      nextSegment && `Next dialogue: "${nextSegment.text}" (${nextSegment.emotion})`
    ].filter(Boolean).join('\n');

    const completion = await openai.chat.completions.create({
      model: "gpt-4o", // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
      messages: [
        {
          role: "system",
          content: `You are a professional audio description writer following Netflix/Amazon standards. Only describe visual, non-verbal elements. Avoid describing what characters say.`
        },
        {
          role: "user",
          content: `Describe the scene between ${gap.startTime} and ${gap.endTime} seconds. Only describe non-verbal, visual actions or settings. Avoid describing what any character says. ${contextPrompt ? `Context: ${contextPrompt}` : ''} Limit your response to ${maxWords} words.`
        }
      ],
      max_tokens: 60,
      temperature: 0.7
    });

    const description = completion.choices[0].message.content?.trim() || '';
    
    res.json({
      success: true,
      description: description.length > maxCharacters ? description.substring(0, maxCharacters - 3) + '...' : description,
      duration: gap.duration,
      wordCount: description.split(' ').length,
      maxWords: maxWords
    });

  } catch (error) {
    console.error('Segment AD generation failed:', error);
    res.status(500).json({ 
      error: "Failed to generate segment audio description",
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export { router as generateADRouter };