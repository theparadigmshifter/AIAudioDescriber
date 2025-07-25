// Enhanced Audio Description Generator with Netflix Standards Implementation
import OpenAI from "openai";
import { NetflixADValidator, NETFLIX_AD_STANDARDS, type DescriptionContext } from "./netflix-ad-standards";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export interface EnhancedADRequest {
  fileId: number;
  gapSegment: {
    startTime: number;
    endTime: number;
    duration: number;
  };
  context: {
    previousDialogue?: string;
    nextDialogue?: string;
    speakers: string[];
    sceneDescription: string;
    genre: string;
    visualElements: string[];
    emotions: string[];
    ocrText?: string;
  };
  style: 'professional' | 'cinematic' | 'concise' | 'descriptive';
  netflixCompliance: boolean;
}

export interface EnhancedADResponse {
  success: boolean;
  description?: string;
  metadata?: {
    wordCount: number;
    estimatedDuration: number;
    netflixCompliance: {
      score: number;
      issues: string[];
      suggestions: string[];
    };
    timingValidation: {
      isAppropriate: boolean;
      recommendation: string;
    };
  };
  alternatives?: string[];
  error?: string;
}

export class EnhancedADGenerator {
  
  async generateNetflixCompliantDescription(request: EnhancedADRequest): Promise<EnhancedADResponse> {
    try {
      console.log(`[Enhanced AD] Generating Netflix-compliant description for ${request.gapSegment.duration}s gap`);
      
      // Create Netflix context
      const netflixContext: DescriptionContext = {
        genre: request.context.genre,
        duration: request.gapSegment.duration,
        sceneDescription: request.context.sceneDescription,
        knownCharacters: request.context.speakers,
        emotionalTone: request.context.emotions[0] || 'neutral',
        settingType: this.extractSettingType(request.context.sceneDescription)
      };

      // Generate Netflix-compliant prompt
      const systemPrompt = this.createNetflixSystemPrompt(netflixContext, request);
      
      const response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          {
            role: "system",
            content: systemPrompt
          },
          {
            role: "user",
            content: this.createUserPrompt(request)
          }
        ],
        response_format: { type: "json_object" },
        temperature: 0.6,
        max_tokens: 800
      });

      const result = JSON.parse(response.choices[0].message.content || '{}');
      
      if (!result.description) {
        throw new Error('No description generated');
      }

      // Validate Netflix compliance
      const complianceValidation = NetflixADValidator.validateCharacterDescription(
        result.description, 
        NETFLIX_AD_STANDARDS
      );

      // Validate timing constraints
      const timingValidation = NetflixADValidator.validateTimingConstraints(
        result.description,
        request.gapSegment.duration,
        NETFLIX_AD_STANDARDS
      );

      // Apply Netflix standards post-processing
      const enhancedDescription = await this.applyNetflixPostProcessing(
        result.description,
        netflixContext
      );

      return {
        success: true,
        description: enhancedDescription,
        metadata: {
          wordCount: enhancedDescription.trim().split(/\s+/).length,
          estimatedDuration: timingValidation.estimatedDuration,
          netflixCompliance: {
            score: complianceValidation.complianceScore,
            issues: complianceValidation.issues,
            suggestions: complianceValidation.suggestions
          },
          timingValidation: {
            isAppropriate: timingValidation.isWithinTiming,
            recommendation: timingValidation.recommendation
          }
        },
        alternatives: result.alternatives || []
      };

    } catch (error) {
      console.error('[Enhanced AD] Generation failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private createNetflixSystemPrompt(context: DescriptionContext, request: EnhancedADRequest): string {
    const standards = NETFLIX_AD_STANDARDS;
    
    return `You are a professional audio description writer following Netflix Audio Description Standards v2.5.

CORE NETFLIX PRINCIPLES:
1. FUNDAMENTALS:
   - Present tense, third-person omniscient, conversational tone
   - Focus on plot-critical and character-integral information only
   - Prioritize: main characters → essential actions → relevant visuals → setting
   - Avoid over-describing non-essential elements
   - Respect dialogue, sound effects, music, and intentional silence

2. CHARACTER DESCRIPTION (WHO):
   - Include physical traits that reveal identity, personality, and traits
   - Use person-first language ("person with disability" not "disabled person")
   - Describe visual attributes factually: hair texture, skin color, build, age range
   - Avoid assumptions about race, ethnicity, or gender identity
   - Include relationships when established in plot
   - Wait for dialogue introduction when possible

3. VISUAL ELEMENTS (WHAT):
   - Convey facial expressions and body language when plot-relevant
   - Include directional movement when necessary
   - Be specific, avoid general terms unless uncertain
   - Reference colors when relevant and time allows
   - Stay objective, avoid opinions unless content demands it

4. SETTING/TIMING (WHEN/WHERE):
   - Include location, time, weather when plot-relevant
   - Use viewer's perspective for directions ("to the right of the house")
   - Consider symbolic function of settings
   - Use globally relevant size comparisons

5. LANGUAGE APPROACH (HOW):
   - Strong, specific verbs over adverb-heavy descriptions ("hobbles" not "walks with difficulty")
   - Common terms when appropriate ("plié" not "bending at the knee")
   - Clear pronoun references only
   - Match content's predominant language style
   - Inclusive, non-biased terminology

CONTENT: ${context.genre} genre, ${context.duration}s available
SCENE: ${context.sceneDescription}
CHARACTERS: ${context.knownCharacters.join(', ')}
TONE: ${context.emotionalTone}

TIMING CONSTRAINTS:
- Maximum ${Math.floor(context.duration * 2.5)} words (Netflix standard: 2.5 words/second)
- Leave 0.2s buffer for natural speech flow
- Fit within ${context.duration - 0.2}s effective duration

RESPONSE FORMAT:
Return JSON with:
{
  "description": "Netflix-compliant audio description",
  "reasoning": "Why this follows Netflix standards",
  "alternatives": ["alternative 1", "alternative 2"],
  "compliance_notes": "Netflix standard adherence details"
}`;
  }

  private createUserPrompt(request: EnhancedADRequest): string {
    return `Generate a Netflix-compliant audio description for this ${request.gapSegment.duration}s gap:

CONTEXT:
- Previous dialogue: "${request.context.previousDialogue || 'Scene beginning'}"
- Next dialogue: "${request.context.nextDialogue || 'Scene continues'}"
- Visual elements: ${request.context.visualElements.join(', ')}
- OCR text detected: ${request.context.ocrText || 'None'}
- Scene emotions: ${request.context.emotions.join(', ')}

STYLE: ${request.style}
NETFLIX COMPLIANCE REQUIRED: ${request.netflixCompliance ? 'YES' : 'NO'}

Focus on the most plot-relevant visual information that would be missed by blind/low-vision viewers.`;
  }

  private async applyNetflixPostProcessing(description: string, context: DescriptionContext): Promise<string> {
    // Apply Netflix-specific language improvements
    let enhanced = description;

    // Ensure present tense
    enhanced = enhanced.replace(/(\w+)ed\b/g, (match, verb) => {
      const presentTense = this.getPresentTense(verb);
      return presentTense || match;
    });

    // Improve verb choices (Netflix guideline: strong verbs over adverb combinations)
    const verbImprovements = {
      'walks quickly': 'strides',
      'moves slowly': 'ambles',
      'looks angrily': 'glares',
      'smiles broadly': 'grins',
      'walks with difficulty': 'hobbles',
      'speaks quietly': 'whispers',
      'speaks loudly': 'shouts'
    };

    Object.entries(verbImprovements).forEach(([weak, strong]) => {
      enhanced = enhanced.replace(new RegExp(weak, 'gi'), strong);
    });

    // Ensure person-first language
    enhanced = enhanced.replace(/disabled (\w+)/gi, '$1 with a disability');
    enhanced = enhanced.replace(/blind (\w+)/gi, '$1 who is blind');

    // Global size references (avoid US-centric)
    enhanced = enhanced.replace(/football field/gi, 'soccer field');
    enhanced = enhanced.replace(/(\d+) feet/gi, '$1 meters');

    return enhanced.trim();
  }

  private getPresentTense(verb: string): string | null {
    const presentTenseMap: Record<string, string> = {
      'walked': 'walks',
      'ran': 'runs',
      'looked': 'looks',
      'smiled': 'smiles',
      'frowned': 'frowns',
      'jumped': 'jumps',
      'moved': 'moves',
      'turned': 'turns',
      'opened': 'opens',
      'closed': 'closes'
    };
    
    return presentTenseMap[verb] || null;
  }

  private extractSettingType(sceneDescription: string): string {
    const settingKeywords = {
      'indoor': ['room', 'house', 'building', 'office', 'kitchen', 'bedroom'],
      'outdoor': ['street', 'park', 'forest', 'beach', 'mountain', 'garden'],
      'vehicle': ['car', 'bus', 'train', 'plane', 'ship'],
      'commercial': ['store', 'restaurant', 'mall', 'shop', 'cafe'],
      'institutional': ['school', 'hospital', 'courthouse', 'prison']
    };

    for (const [type, keywords] of Object.entries(settingKeywords)) {
      if (keywords.some(keyword => sceneDescription.toLowerCase().includes(keyword))) {
        return type;
      }
    }

    return 'general';
  }

  // Quick generation for simple gaps
  async generateQuickDescription(
    gapDuration: number, 
    previousText: string, 
    nextText: string,
    visualContext: string[]
  ): Promise<string> {
    if (gapDuration < 1) {
      return ""; // Too short for meaningful description
    }

    const maxWords = Math.floor(gapDuration * 2.5);
    
    const prompt = `Generate a ${maxWords}-word audio description for a ${gapDuration}s gap.
Previous: "${previousText}"
Next: "${nextText}"
Visual elements: ${visualContext.join(', ')}

Netflix standards: Present tense, third-person, plot-relevant, strong verbs.`;

    try {
      const response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 150,
        temperature: 0.5
      });

      return response.choices[0].message.content?.trim() || "";
    } catch {
      return "";
    }
  }
}