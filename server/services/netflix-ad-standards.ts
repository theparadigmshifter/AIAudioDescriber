import { checkFit, promptLengthLimit } from "@shared/timing";
import { findIdentityFirst, findPastTense, findWeakVerbs } from "./language-checks";
// Netflix Audio Description Standards v2.5 Implementation
// Based on: https://partnerhelp.netflixstudios.com/hc/en-us/articles/215510667-Audio-Description-Style-Guide-v2-5

export interface NetflixADStandards {
  fundamentals: ADFundamentals;
  content: ContentGuidelines;
  voicing: VoicingStandards;
  genres: GenreSpecificGuidelines;
  technical: TechnicalRequirements;
}

export interface ADFundamentals {
  // 1.1 THE BASICS
  priorityOrder: string[];
  avoidOverDescribing: boolean;
  respectDialogue: boolean;
  plotPertinentFocus: boolean;
  
  // 1.2 DESCRIBING ACTIONS
  characterFocus: CharacterDescription;
  visualElements: VisualDescription;
  locationTiming: LocationDescription;
  linguisticApproach: LinguisticGuidelines;
}

export interface CharacterDescription {
  // WHO - Focus on main and supporting characters
  includePhysicalTraits: boolean;
  diversityRepresentation: boolean; 
  personFirstApproach: boolean;
  avoidAssumptions: boolean;
  gradualIntroduction: boolean;
  includeRelationships: boolean;
  namingConventions: NamingRules;
}

export interface NamingRules {
  waitForDialogueIntroduction: boolean;
  allowPopCultureNaming: boolean;
  avoidPurposefullyUnknown: boolean;
  useDescriptorBeforeName: boolean; // "a bearded man, Jack"
}

export interface VisualDescription {
  // WHAT - Visual elements to include
  facialExpressions: boolean;
  bodyLanguage: boolean;
  filmLanguage: boolean; // shaky camera work, etc.
  directionalMovement: boolean;
  specificityOverGeneral: boolean;
  includeColors: boolean;
  avoidOpinions: boolean;
}

export interface LocationDescription {
  // WHEN/WHERE - Setting and context
  includeLocation: boolean;
  includeTimeWeather: boolean;
  symbolicFunction: boolean;
  viewerReferenceDirections: boolean; // "to the right of the house"
  culturalContext: boolean;
}

export interface LinguisticGuidelines {
  // HOW - Language and style approach
  presentTense: boolean;
  thirdPersonOmniscient: boolean;
  conversationalTone: boolean;
  matchContentLanguage: boolean; // American vs British English
  inclusiveLanguage: boolean;
  strongVerbs: boolean; // "hobbles" vs "walks with difficulty"
  commonTerms: boolean; // "plié" vs "bending at the knee"
  clearPronouns: boolean;
  globalReferences: boolean; // avoid US-centric comparisons
  respectDialoguePriority: boolean;
  limitedMusicInterruption: boolean;
}

export interface ContentGuidelines {
  onScreenText: TextHandling;
  subtitles: SubtitleHandling;
  logos: LogoDescription;
  credits: CreditHandling;
}

export interface TextHandling {
  checkDialogueRedundancy: boolean;
  synchronousAsync: 'synchronous' | 'asynchronous' | 'both';
  verbatimParaphrased: 'verbatim' | 'paraphrased' | 'both';
  introductionTechniques: string[];
  readLegalDisclaimer: boolean;
}

export interface VoicingStandards {
  casting: VoiceCasting;
  approach: VocalApproach;
  consistency: ConsistencyRules;
}

export interface VoiceCasting {
  genderConsideration: 'complement' | 'contrast' | 'case-by-case';
  ageMatching: boolean;
  qualityMatching: boolean; // mellifluous for love story, gritty for western
  accentMatching: boolean;
  emotionalReflection: boolean;
}

export interface VocalApproach {
  matchVolume: boolean;
  matchPace: boolean;
  matchEmotionalTone: boolean;
  matchRhythm: boolean;
  avoidMonotonous: boolean;
  distinguishableVoice: boolean;
  clearEnunciation: boolean;
  sceneAppropriateSpeed: boolean;
}

export interface GenreSpecificGuidelines {
  children: ChildrenContent;
  horror: HorrorSuspenseContent;
  educational: EducationalContent;
}

export interface SubtitleHandling {
  readVerbatim: boolean;
  dipOriginalAudio: boolean;
  stateSubtitles: boolean;
  multipleVoicesForHeavySubtitles: boolean;
}

export interface LogoDescription {
  includeStudioCompany: boolean;
  includeImageDetails: boolean;
  maintainConsistency: boolean;
  describeNetflixIdent: boolean;
}

export interface CreditHandling {
  includeOpeningClosing: boolean;
  adjustTone: boolean;
  groupingAllowed: boolean;
  prioritizeByAppearance: boolean;
  requiredCredits: string[];
}

export interface ConsistencyRules {
  sameVoiceTalentSeries: boolean;
  sameVoiceTalentSequels: boolean;
  consultForExceptions: boolean;
}

export interface EducationalContent {
  clarifyAudienceAddress: boolean;
  identifyViewerInstructions: boolean;
  supportFollowAlongActions: boolean;
}

export interface TechnicalRequirements {
  centerChannelMix: boolean;
  dipCenterChannelOnly: boolean;
  loudnessCompliance: boolean;
  /** dB range for dipping the programme under narration. */
  dipRange: { min: number; max: number };
  clearIntelligible: boolean;
  naturalPresence: boolean;
}

export interface ChildrenContent {
  ageAppropriateVocabulary: boolean;
  intimateStyle: boolean;
  directAudience: boolean; // "to us", "let's have a go"
}

export interface HorrorSuspenseContent {
  respectPauses: boolean;
  allowDramaticSilence: boolean;
  considerMusicalScore: boolean;
  matchSuspenseBuildup: boolean;
}

// Netflix Standard Configuration
export const NETFLIX_AD_STANDARDS: NetflixADStandards = {
  fundamentals: {
    priorityOrder: [
      'plot-critical dialogue',
      'main character actions', 
      'relevant supporting characters',
      'essential visual elements',
      'setting/location',
      'secondary details'
    ],
    avoidOverDescribing: true,
    respectDialogue: true,
    plotPertinentFocus: true,
    
    characterFocus: {
      includePhysicalTraits: true,
      diversityRepresentation: true,
      personFirstApproach: true,
      avoidAssumptions: true,
      gradualIntroduction: true,
      includeRelationships: true,
      namingConventions: {
        waitForDialogueIntroduction: true,
        allowPopCultureNaming: true,
        avoidPurposefullyUnknown: true,
        useDescriptorBeforeName: true
      }
    },
    
    visualElements: {
      facialExpressions: true,
      bodyLanguage: true,
      filmLanguage: true,
      directionalMovement: true,
      specificityOverGeneral: true,
      includeColors: true,
      avoidOpinions: true
    },
    
    locationTiming: {
      includeLocation: true,
      includeTimeWeather: true,
      symbolicFunction: true,
      viewerReferenceDirections: true,
      culturalContext: true
    },
    
    linguisticApproach: {
      presentTense: true,
      thirdPersonOmniscient: true,
      conversationalTone: true,
      matchContentLanguage: true,
      inclusiveLanguage: true,
      strongVerbs: true,
      commonTerms: true,
      clearPronouns: true,
      globalReferences: true,
      respectDialoguePriority: true,
      limitedMusicInterruption: true
    }
  },
  
  content: {
    onScreenText: {
      checkDialogueRedundancy: true,
      synchronousAsync: 'both',
      verbatimParaphrased: 'both',
      introductionTechniques: ['explanation', 'tone change', 'multiple voices'],
      readLegalDisclaimer: true
    },
    
    subtitles: {
      readVerbatim: true,
      dipOriginalAudio: true,
      stateSubtitles: true,
      multipleVoicesForHeavySubtitles: true
    },
    
    logos: {
      includeStudioCompany: true,
      includeImageDetails: true,
      maintainConsistency: true,
      describeNetflixIdent: true
    },
    
    credits: {
      includeOpeningClosing: true,
      adjustTone: true,
      groupingAllowed: true,
      prioritizeByAppearance: true,
      requiredCredits: [
        'Creator', 'Writer', 'Director', 'Main Cast', 
        'Producer', 'Executive Producer', 'Director of Photography', 
        'Editor', 'Music & Sound by'
      ]
    }
  },
  
  voicing: {
    casting: {
      genderConsideration: 'case-by-case',
      ageMatching: true,
      qualityMatching: true,
      accentMatching: true,
      emotionalReflection: true
    },
    
    approach: {
      matchVolume: true,
      matchPace: true,
      matchEmotionalTone: true,
      matchRhythm: true,
      avoidMonotonous: true,
      distinguishableVoice: true,
      clearEnunciation: true,
      sceneAppropriateSpeed: true
    },
    
    consistency: {
      sameVoiceTalentSeries: true,
      sameVoiceTalentSequels: true,
      consultForExceptions: true
    }
  },
  
  genres: {
    children: {
      ageAppropriateVocabulary: true,
      intimateStyle: true,
      directAudience: true
    },
    
    horror: {
      respectPauses: true,
      allowDramaticSilence: true,
      considerMusicalScore: true,
      matchSuspenseBuildup: true
    },
    
    educational: {
      clarifyAudienceAddress: true,
      identifyViewerInstructions: true,
      supportFollowAlongActions: true
    }
  },
  
  technical: {
    centerChannelMix: true,
    dipCenterChannelOnly: true,
    loudnessCompliance: true,
    dipRange: { min: -6, max: -12 },
    clearIntelligible: true,
    naturalPresence: true
  }
};

// Helper functions for implementing Netflix standards
export class NetflixADValidator {
  
  static validateCharacterDescription(description: string, standards: NetflixADStandards): ValidationResult {
    const issues: string[] = [];
    const suggestions: string[] = [];
    
    // All checks match whole words only (see ./language-checks).

    // Check for person-first language
    if (standards.fundamentals.characterFocus.personFirstApproach) {
      const phrase = findIdentityFirst(description);
      if (phrase) {
        issues.push(`Use person-first language ("${phrase}"): e.g. "a man who is blind", not "a blind man"`);
      }
    }

    // Check for present tense
    if (standards.fundamentals.linguisticApproach.presentTense) {
      const hits = findPastTense(description);
      if (hits.length > 0) {
        suggestions.push(`Consider present tense: ${hits.map(h => `"${h.suggestion}" instead of "${h.word}"`).join(', ')}`);
      }
    }

    // Check for strong verbs
    if (standards.fundamentals.linguisticApproach.strongVerbs) {
      for (const weak of findWeakVerbs(description)) {
        suggestions.push(`Use a stronger verb: "${weak.suggestion}" instead of "${weak.phrase}"`);
      }
    }

    return {
      isValid: issues.length === 0,
      issues,
      suggestions,
      complianceScore: Math.max(0, 100 - (issues.length * 20) - (suggestions.length * 10))
    };
  }
  
  static validateTimingConstraints(description: string, gapDuration: number, standards: NetflixADStandards): TimingValidation {
    const fit = checkFit(description, gapDuration);
    return {
      isWithinTiming: fit.fits,
      estimatedDuration: fit.estimatedSeconds,
      availableDuration: fit.availableSeconds,
      wordCount: description.trim() ? description.trim().split(/\s+/).length : 0,
      charCount: fit.charCount,
      maxChars: fit.maxChars,
      recommendation: fit.fits
        ? 'Timing is appropriate'
        : `Reduce by ${fit.overBy} characters (${fit.charCount} of ${fit.maxChars} allowed)`
    };
  }
  
  static generateNetflixCompliantPrompt(context: DescriptionContext): string {
    const standards = NETFLIX_AD_STANDARDS;
    
    return `You are creating professional audio description following Netflix Standards v2.5.

CORE PRINCIPLES:
- Present tense, third-person omniscient, conversational tone
- Focus on plot-critical and character-integral information
- Prioritize: main characters → actions → essential visuals → setting
- Use person-first language and inclusive terminology
- Strong, specific verbs over adverb-heavy descriptions
- Avoid over-describing non-essential elements

CONTEXT: ${context.genre} content, ${context.duration}s gap available
SCENE: ${context.sceneDescription}
CHARACTERS: ${context.knownCharacters.join(', ')}

REQUIREMENTS:
${context.genre === 'children' ? '- Age-appropriate vocabulary and intimate style' : ''}
${context.genre === 'horror' ? '- Respect dramatic pauses and suspense buildup' : ''}
- Include physical traits, expressions, and body language when plot-relevant
- Reference viewer's perspective for directions ("to the right")
- Avoid assumptions about race, ethnicity, or gender identity
- Use globally relevant size comparisons
- Match emotional tone of the content

Generate a concise, Netflix-compliant audio description, ${promptLengthLimit(context.duration)}:`;
  }
}

export interface ValidationResult {
  isValid: boolean;
  issues: string[];
  suggestions: string[];
  complianceScore: number;
}

export interface TimingValidation {
  isWithinTiming: boolean;
  estimatedDuration: number;
  availableDuration: number;
  wordCount: number;
  charCount: number;
  maxChars: number;
  recommendation: string;
}

export interface DescriptionContext {
  genre: string;
  duration: number;
  sceneDescription: string;
  knownCharacters: string[];
  emotionalTone?: string;
  settingType?: string;
}