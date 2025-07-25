import OpenAI from "openai";
import { promises as fs } from "fs";
import path from "path";
import { NetflixADValidator, NETFLIX_AD_STANDARDS, type DescriptionContext } from "./netflix-ad-standards";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export interface SuggestionContext {
  currentSegment: {
    startTime: number;
    endTime: number;
    duration: number;
    emotion?: string;
    speaker?: string;
  };
  previousSegment?: {
    text: string;
    emotion: string;
    speaker?: string;
  };
  nextSegment?: {
    text: string;
    emotion: string;
    speaker?: string;
  };
  sceneAnalysis?: {
    visualElements: string[];
    mood: string;
    setting: string;
    characters: string[];
  };
  thumbnailText?: string;
  style: 'concise' | 'detailed' | 'cinematic' | 'narrative';
}

export interface AISuggestion {
  id: string;
  description: string;
  confidence: number;
  reasoning: string;
  category: 'action' | 'setting' | 'emotion' | 'character' | 'atmosphere';
  wordCount: number;
  estimatedDuration: number;
  alternatives: string[];
}

export interface SuggestionAnalysis {
  suggestions: AISuggestion[];
  bestMatch: AISuggestion;
  sceneContext: string;
  recommendedStyle: string;
  timingAnalysis: {
    availableTime: number;
    recommendedLength: number;
    wordsPerSecond: number;
  };
}

export class AISuggestionEngine {
  private readonly WORDS_PER_SECOND = 2.8; // Conservative speaking rate
  private readonly CHARS_PER_SECOND = 18; // Character limit for readability

  /**
   * Generate multiple AI-powered audio description suggestions
   */
  async generateSuggestions(context: SuggestionContext): Promise<SuggestionAnalysis> {
    console.log(`[AI Suggestion] Generating suggestions for ${context.currentSegment.duration}s gap`);

    try {
      // Analyze the scene context
      const sceneContext = await this.analyzeSceneContext(context);
      
      // Generate multiple suggestion variations
      const suggestions = await this.generateMultipleSuggestions(context, sceneContext);
      
      // Analyze timing constraints
      const timingAnalysis = this.analyzeTimingConstraints(context);
      
      // Select best match based on criteria
      const bestMatch = this.selectBestSuggestion(suggestions, timingAnalysis);
      
      // Recommend optimal style
      const recommendedStyle = this.recommendStyle(context, sceneContext);

      return {
        suggestions,
        bestMatch,
        sceneContext,
        recommendedStyle,
        timingAnalysis
      };

    } catch (error) {
      console.error('[AI Suggestion] Error generating suggestions:', error);
      throw new Error(`Failed to generate AI suggestions: ${error.message}`);
    }
  }

  /**
   * Analyze scene context using GPT-4o vision and text analysis
   */
  private async analyzeSceneContext(context: SuggestionContext): Promise<string> {
    const prompt = `
    Analyze this scene context for audio description generation:
    
    Timing: ${context.currentSegment.startTime}s - ${context.currentSegment.endTime}s (${context.currentSegment.duration}s available)
    
    Previous dialog: ${context.previousSegment?.text || 'None'}
    Previous emotion: ${context.previousSegment?.emotion || 'Unknown'}
    
    Next dialog: ${context.nextSegment?.text || 'None'}  
    Next emotion: ${context.nextSegment?.emotion || 'Unknown'}
    
    OCR Text detected: ${context.thumbnailText || 'None'}
    Current emotion context: ${context.currentSegment.emotion || 'neutral'}
    
    Provide a brief scene analysis focusing on:
    1. Visual elements that need description
    2. Emotional tone and atmosphere
    3. Character actions or expressions
    4. Setting or environmental details
    5. Narrative importance of this moment
    
    Respond in 2-3 sentences maximum.
    `;

    const response = await openai.chat.completions.create({
      model: "gpt-4o", // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
      messages: [{ role: "user", content: prompt }],
      max_tokens: 200,
      temperature: 0.7
    });

    return response.choices[0].message.content?.trim() || "Scene requires audio description";
  }

  /**
   * Generate multiple suggestion variations using different approaches
   */
  private async generateMultipleSuggestions(
    context: SuggestionContext, 
    sceneContext: string
  ): Promise<AISuggestion[]> {
    
    const suggestions: AISuggestion[] = [];
    const maxWords = Math.floor(context.currentSegment.duration * this.WORDS_PER_SECOND * 0.9);

    // Generate different style variations
    const styles = [
      { type: 'action', focus: 'character actions and movements' },
      { type: 'setting', focus: 'environmental and visual details' },
      { type: 'emotion', focus: 'facial expressions and emotional atmosphere' },
      { type: 'atmosphere', focus: 'mood, lighting, and cinematic elements' }
    ];

    for (const style of styles) {
      const prompt = `
      Create an audio description for this scene gap focusing on ${style.focus}.
      
      Scene Context: ${sceneContext}
      Available Time: ${context.currentSegment.duration} seconds
      Max Words: ${maxWords}
      Style Requested: ${context.style}
      
      Previous Context: ${context.previousSegment?.text || 'Scene start'}
      Next Context: ${context.nextSegment?.text || 'Scene continues'}
      
      OCR Text Visible: ${context.thumbnailText || 'None'}
      
      Requirements:
      - Focus specifically on ${style.focus}
      - Stay within ${maxWords} words
      - Match ${context.style} style
      - Avoid describing dialog or sound effects
      - Use present tense, active voice
      - Be specific and vivid
      
      Generate 2 alternative descriptions, then provide your reasoning for the best choice.
      
      Format your response as JSON:
      {
        "primary": "main description here",
        "alternative": "alternative description here", 
        "reasoning": "why this approach works best",
        "confidence": 85
      }
      `;

      try {
        const response = await openai.chat.completions.create({
          model: "gpt-4o", // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_object" },
          max_tokens: 300,
          temperature: 0.8
        });

        const result = JSON.parse(response.choices[0].message.content || '{}');
        
        const suggestion: AISuggestion = {
          id: `${style.type}_${Date.now()}`,
          description: result.primary || "Description unavailable",
          confidence: result.confidence || 70,
          reasoning: result.reasoning || `Generated focusing on ${style.focus}`,
          category: style.type as any,
          wordCount: this.countWords(result.primary || ""),
          estimatedDuration: this.estimateDuration(result.primary || ""),
          alternatives: [result.alternative || ""]
        };

        suggestions.push(suggestion);

      } catch (error) {
        console.error(`[AI Suggestion] Error generating ${style.type} suggestion:`, error);
      }
    }

    return suggestions;
  }

  /**
   * Analyze timing constraints and recommendations
   */
  private analyzeTimingConstraints(context: SuggestionContext) {
    const availableTime = context.currentSegment.duration;
    const maxWords = Math.floor(availableTime * this.WORDS_PER_SECOND * 0.9); // 90% buffer
    const recommendedLength = Math.floor(availableTime * this.WORDS_PER_SECOND * 0.8); // 80% target

    return {
      availableTime,
      recommendedLength,
      wordsPerSecond: this.WORDS_PER_SECOND,
      maxWords,
      timingBuffer: availableTime * 0.1 // 10% buffer
    };
  }

  /**
   * Select the best suggestion based on multiple criteria
   */
  private selectBestSuggestion(
    suggestions: AISuggestion[], 
    timingAnalysis: any
  ): AISuggestion {
    if (suggestions.length === 0) {
      return {
        id: 'fallback',
        description: 'Scene continues with visual action.',
        confidence: 50,
        reasoning: 'Fallback description due to generation error',
        category: 'action',
        wordCount: 5,
        estimatedDuration: 2,
        alternatives: []
      };
    }

    // Score each suggestion based on multiple factors
    const scoredSuggestions = suggestions.map(suggestion => {
      let score = suggestion.confidence;
      
      // Timing score (prefer descriptions that fit well within time limit)
      const timingRatio = suggestion.estimatedDuration / timingAnalysis.availableTime;
      if (timingRatio > 0.6 && timingRatio < 0.9) {
        score += 20; // Good timing
      } else if (timingRatio > 0.9) {
        score -= 30; // Too long
      } else {
        score -= 10; // Too short
      }
      
      // Category diversity bonus (prefer variety)
      if (suggestion.category === 'action' || suggestion.category === 'emotion') {
        score += 10;
      }
      
      // Word count optimization
      if (suggestion.wordCount >= timingAnalysis.recommendedLength * 0.8) {
        score += 10;
      }

      return { ...suggestion, score };
    });

    // Return highest scored suggestion
    return scoredSuggestions.reduce((best, current) => 
      current.score > best.score ? current : best
    );
  }

  /**
   * Recommend optimal description style based on context
   */
  private recommendStyle(context: SuggestionContext, sceneContext: string): string {
    const duration = context.currentSegment.duration;
    
    if (duration < 3) return 'concise';
    if (duration > 8) return 'detailed';
    if (sceneContext.includes('action') || sceneContext.includes('movement')) return 'cinematic';
    if (context.currentSegment.emotion && context.currentSegment.emotion !== 'neutral') return 'narrative';
    
    return 'detailed';
  }

  /**
   * Count words in a text string
   */
  private countWords(text: string): number {
    return text.trim().split(/\s+/).filter(word => word.length > 0).length;
  }

  /**
   * Estimate speaking duration for text
   */
  private estimateDuration(text: string): number {
    const wordCount = this.countWords(text);
    return Math.ceil(wordCount / this.WORDS_PER_SECOND);
  }

  /**
   * Generate context-aware suggestions for specific scene types
   */
  async generateContextualSuggestions(
    gapStartTime: number,
    gapEndTime: number,
    previousDialog?: string,
    nextDialog?: string,
    thumbnailPath?: string
  ): Promise<string[]> {
    
    const duration = gapEndTime - gapStartTime;
    const suggestions: string[] = [];

    // Analyze thumbnail if available
    let visualContext = "";
    if (thumbnailPath) {
      try {
        const thumbnailBuffer = await fs.readFile(path.join('thumbnails', thumbnailPath));
        const base64Image = thumbnailBuffer.toString('base64');
        
        const visionResponse = await openai.chat.completions.create({
          model: "gpt-4o", // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "Describe the key visual elements in this scene that would be important for audio description. Focus on actions, expressions, and setting details. Keep it under 50 words."
                },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:image/jpeg;base64,${base64Image}`
                  }
                }
              ],
            },
          ],
          max_tokens: 100,
        });

        visualContext = visionResponse.choices[0].message.content || "";
      } catch (error) {
        console.error('[AI Suggestion] Error analyzing thumbnail:', error);
      }
    }

    // Generate contextual suggestions
    const prompt = `
    Generate 3 different audio description suggestions for a ${duration}-second gap between these dialog segments:
    
    Previous: "${previousDialog || 'Scene beginning'}"
    Next: "${nextDialog || 'Scene continues'}"
    Visual Context: ${visualContext || 'General scene'}
    
    Each suggestion should:
    - Be ${Math.floor(duration * this.WORDS_PER_SECOND * 0.8)} words or less
    - Bridge the dialog naturally
    - Focus on visual elements not conveyed by audio
    - Use present tense, active voice
    
    Return as a JSON array of strings.
    `;

    try {
      const response = await openai.chat.completions.create({
        model: "gpt-4o", // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        max_tokens: 400,
        temperature: 0.9
      });

      const result = JSON.parse(response.choices[0].message.content || '{"suggestions": []}');
      return result.suggestions || [];
      
    } catch (error) {
      console.error('[AI Suggestion] Error generating contextual suggestions:', error);
      return [
        "The camera focuses on character expressions.",
        "Visual elements continue the scene's narrative.",
        "Actions unfold silently between dialog moments."
      ];
    }
  }
}

export const aiSuggestionEngine = new AISuggestionEngine();