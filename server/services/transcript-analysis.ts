import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

interface AnalysisResult {
  sceneAnalysis: {
    genre: string;
    mood: string;
    setting: string;
    timeOfDay: string;
    visualStyle: string;
    overallTone: string;
  };
  speakerInsights: {
    speakerCount: number;
    suggestedNames: Array<{
      speakerId: string;
      suggestedName: string;
      confidence: number;
      reasoning: string;
      characteristics: string[];
    }>;
    relationships: string[];
  };
  contentNotes: {
    keyThemes: string[];
    emotionalBeats: Array<{
      timestamp: number;
      emotion: string;
      intensity: number;
      description: string;
    }>;
    narrativeStructure: string;
    pacing: string;
  };
  adGuidance: {
    visualPriorities: string[];
    descriptionStyle: 'concise' | 'detailed' | 'dramatic' | 'technical';
    avoidList: string[];
    contextualCues: Array<{
      timeRange: { start: number; end: number };
      visualContext: string;
      adSuggestion: string;
    }>;
  };
  processedAt: string;
}

export class TranscriptAnalysisService {
  /**
   * Analyze transcript to extract scene context and speaker insights
   */
  async analyzeTranscript(
    transcript: TranscriptSegment[],
    fileMetadata?: { filename?: string; duration?: number }
  ): Promise<AnalysisResult> {
    console.log(`[ANALYSIS] Starting transcript analysis for ${transcript.length} segments`);

    try {
      // Prepare transcript text for analysis
      const transcriptText = transcript
        .map(seg => `[${this.formatTime(seg.start)}-${this.formatTime(seg.end)}] ${seg.speaker || 'UNKNOWN'}: ${seg.text}`)
        .join('\n');

      // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
      const response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          {
            role: "system",
            content: `You are an expert media analyst specializing in audio description preparation and speaker identification. 
            
            Analyze the provided transcript to extract:
            1. Scene analysis (genre, mood, setting, visual style)
            2. Speaker insights (suggested names, characteristics, relationships)
            3. Content notes (themes, emotional beats, narrative structure)
            4. Audio description guidance (visual priorities, style recommendations)

            Focus on information that would help:
            - Assign meaningful names to speakers based on context clues
            - Guide professional audio description writing
            - Understand the visual and emotional context of scenes

            Respond with structured JSON containing all analysis categories.`
          },
          {
            role: "user",
            content: `Analyze this transcript for speaker identification and audio description context:

TRANSCRIPT:
${transcriptText}

METADATA:
Filename: ${fileMetadata?.filename || 'Unknown'}
Duration: ${fileMetadata?.duration ? this.formatTime(fileMetadata.duration) : 'Unknown'}

Please provide comprehensive analysis for professional audio description production.`
          }
        ],
        response_format: { type: "json_object" },
        temperature: 0.3,
        max_tokens: 2000
      });

      const analysisContent = response.choices[0].message.content;
      if (!analysisContent) {
        throw new Error('No analysis content received from OpenAI');
      }

      const rawAnalysis = JSON.parse(analysisContent);

      // Structure and validate the analysis result
      const analysis: AnalysisResult = {
        sceneAnalysis: {
          genre: rawAnalysis.sceneAnalysis?.genre || 'unknown',
          mood: rawAnalysis.sceneAnalysis?.mood || 'neutral',
          setting: rawAnalysis.sceneAnalysis?.setting || 'unspecified',
          timeOfDay: rawAnalysis.sceneAnalysis?.timeOfDay || 'unknown',
          visualStyle: rawAnalysis.sceneAnalysis?.visualStyle || 'standard',
          overallTone: rawAnalysis.sceneAnalysis?.overallTone || 'conversational'
        },
        speakerInsights: {
          speakerCount: rawAnalysis.speakerInsights?.speakerCount || transcript.length,
          suggestedNames: (rawAnalysis.speakerInsights?.suggestedNames || []).map((suggestion: any) => ({
            speakerId: suggestion.speakerId || 'SPEAKER_1',
            suggestedName: suggestion.suggestedName || 'Character',
            confidence: Math.min(100, Math.max(0, suggestion.confidence || 70)),
            reasoning: suggestion.reasoning || 'Based on context analysis',
            characteristics: Array.isArray(suggestion.characteristics) ? suggestion.characteristics : []
          })),
          relationships: Array.isArray(rawAnalysis.speakerInsights?.relationships) 
            ? rawAnalysis.speakerInsights.relationships 
            : []
        },
        contentNotes: {
          keyThemes: Array.isArray(rawAnalysis.contentNotes?.keyThemes) 
            ? rawAnalysis.contentNotes.keyThemes 
            : [],
          emotionalBeats: (rawAnalysis.contentNotes?.emotionalBeats || []).map((beat: any) => ({
            timestamp: beat.timestamp || 0,
            emotion: beat.emotion || 'neutral',
            intensity: Math.min(10, Math.max(1, beat.intensity || 5)),
            description: beat.description || 'Emotional moment'
          })),
          narrativeStructure: rawAnalysis.contentNotes?.narrativeStructure || 'Standard dialogue',
          pacing: rawAnalysis.contentNotes?.pacing || 'moderate'
        },
        adGuidance: {
          visualPriorities: Array.isArray(rawAnalysis.adGuidance?.visualPriorities) 
            ? rawAnalysis.adGuidance.visualPriorities 
            : ['facial expressions', 'body language', 'setting details'],
          descriptionStyle: this.validateDescriptionStyle(rawAnalysis.adGuidance?.descriptionStyle),
          avoidList: Array.isArray(rawAnalysis.adGuidance?.avoidList) 
            ? rawAnalysis.adGuidance.avoidList 
            : ['obvious dialogue repetition'],
          contextualCues: (rawAnalysis.adGuidance?.contextualCues || []).map((cue: any) => ({
            timeRange: {
              start: cue.timeRange?.start || 0,
              end: cue.timeRange?.end || 30
            },
            visualContext: cue.visualContext || 'Scene context',
            adSuggestion: cue.adSuggestion || 'Describe visual elements'
          }))
        },
        processedAt: new Date().toISOString()
      };

      console.log(`[ANALYSIS] Analysis complete: ${analysis.speakerInsights.suggestedNames.length} speaker suggestions, ${analysis.contentNotes.keyThemes.length} themes identified`);

      return analysis;

    } catch (error) {
      console.error('[ANALYSIS] Failed to analyze transcript:', error);
      
      // Return minimal fallback structure
      return {
        sceneAnalysis: {
          genre: 'unknown',
          mood: 'neutral',
          setting: 'unspecified',
          timeOfDay: 'unknown',
          visualStyle: 'standard',
          overallTone: 'conversational'
        },
        speakerInsights: {
          speakerCount: transcript.length,
          suggestedNames: [],
          relationships: []
        },
        contentNotes: {
          keyThemes: [],
          emotionalBeats: [],
          narrativeStructure: 'Standard dialogue',
          pacing: 'moderate'
        },
        adGuidance: {
          visualPriorities: ['facial expressions', 'body language', 'setting details'],
          descriptionStyle: 'detailed',
          avoidList: ['obvious dialogue repetition'],
          contextualCues: []
        },
        processedAt: new Date().toISOString()
      };
    }
  }

  /**
   * Generate speaker name suggestions based on analysis
   */
  async generateSpeakerSuggestions(
    transcript: TranscriptSegment[],
    existingSpeakers: string[]
  ): Promise<Array<{ speakerId: string; suggestedName: string; reasoning: string }>> {
    try {
      const transcriptText = transcript
        .filter(seg => existingSpeakers.includes(seg.speaker || ''))
        .map(seg => `${seg.speaker}: ${seg.text}`)
        .join('\n');

      // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
      const response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          {
            role: "system",
            content: `Analyze the dialogue to suggest meaningful character names based on context clues, speech patterns, relationships, and content. Provide realistic names that fit the apparent genre and context.`
          },
          {
            role: "user",
            content: `Suggest character names for these speakers based on their dialogue:

${transcriptText}

Current speaker IDs: ${existingSpeakers.join(', ')}

Respond with JSON array of suggestions with speakerId, suggestedName, and reasoning.`
          }
        ],
        response_format: { type: "json_object" },
        temperature: 0.4,
        max_tokens: 800
      });

      const content = response.choices[0].message.content;
      if (!content) return [];

      const result = JSON.parse(content);
      return result.suggestions || [];

    } catch (error) {
      console.error('[ANALYSIS] Failed to generate speaker suggestions:', error);
      return [];
    }
  }

  /**
   * Enhance audio description context with scene analysis
   */
  async enhanceADContext(
    segmentText: string,
    sceneContext: AnalysisResult['sceneAnalysis'],
    timestamp: number
  ): Promise<string> {
    try {
      const contextPrompt = `
Scene Context:
- Genre: ${sceneContext.genre}
- Mood: ${sceneContext.mood}
- Setting: ${sceneContext.setting}
- Time: ${sceneContext.timeOfDay}
- Style: ${sceneContext.visualStyle}
- Tone: ${sceneContext.overallTone}

Dialogue at ${this.formatTime(timestamp)}: "${segmentText}"

Provide enhanced context for audio description writing that captures the visual and emotional elements fitting this scene analysis.`;

      // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
      const response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          {
            role: "system",
            content: "You are an expert audio description writer. Provide concise but vivid contextual insights for visual elements that should be described."
          },
          {
            role: "user",
            content: contextPrompt
          }
        ],
        temperature: 0.4,
        max_tokens: 200
      });

      return response.choices[0].message.content || segmentText;

    } catch (error) {
      console.error('[ANALYSIS] Failed to enhance AD context:', error);
      return segmentText;
    }
  }

  private formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  private validateDescriptionStyle(style: string): 'concise' | 'detailed' | 'dramatic' | 'technical' {
    const validStyles = ['concise', 'detailed', 'dramatic', 'technical'];
    return validStyles.includes(style) ? style as any : 'detailed';
  }
}

// Singleton instance
export const transcriptAnalysisService = new TranscriptAnalysisService();