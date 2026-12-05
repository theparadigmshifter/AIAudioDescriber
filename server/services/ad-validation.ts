import { checkFit, countChars, isUsableGap, trimToFit } from "@shared/timing";
import { findPassiveWithAgent, findPastTense, findStrongLanguage } from "./language-checks";
// Professional Audio Description Validation Service
// Following Netflix/Amazon industry standards

interface ValidationRule {
  name: string;
  severity: 'error' | 'warning' | 'info';
  check: (ad: AudioDescription, gap: DialogueGap, context?: ValidationContext) => ValidationResult;
}

interface AudioDescription {
  text: string;
  startTime: number;
  endTime: number;
  duration: number;
  characterCount: number;
}

interface DialogueGap {
  startTime: number;
  endTime: number;
  duration: number;
  type: 'natural' | 'extended';
  precedingEmotion?: string;
  followingEmotion?: string;
}

interface ValidationContext {
  allDescriptions: AudioDescription[];
  dialogueSegments: any[];
  /** Who the programme is for. Strong language is an error only for children's content. */
  audience?: 'general' | 'children';
  videoMetadata?: {
    duration: number;
    width: number;
    height: number;
  };
}

interface ValidationResult {
  isValid: boolean;
  message?: string;
  suggestion?: string;
  /** A proposed rewrite for the writer to accept or ignore. Never applied automatically. */
  autoFix?: string;
  /** Overrides the rule's default severity for this result. */
  severity?: 'error' | 'warning' | 'info';
}

// Industry standard validation rules
const validationRules: ValidationRule[] = [
  // Timing Constraints
  {
    name: 'Gap Duration Compliance',
    severity: 'error',
    check: (ad, gap) => {
      const fit = checkFit(ad.text, gap.duration);
      if (!fit.fits) {
        return {
          isValid: false,
          message: `Description too long for ${gap.duration.toFixed(1)}s gap (${fit.charCount} of ${fit.maxChars} characters)`,
          suggestion: `Reduce to max ${fit.maxChars} characters`,
          autoFix: trimToFit(ad.text, gap.duration)
        };
      }
      return { isValid: true };
    }
  },

  // Natural Pause Requirements
  {
    name: 'Natural Pause Threshold',
    severity: 'warning',
    check: (ad, gap) => {
      if (!isUsableGap(gap.duration)) {
        return {
          isValid: false,
          message: 'Gap too short for professional AD insertion',
          suggestion: 'Consider combining with adjacent gap or skip this insertion'
        };
      }
      return { isValid: true };
    }
  },

  // Content Quality Standards
  {
    name: 'Objective Description Language',
    severity: 'error',
    check: (ad) => {
      const subjectiveWords = [
        'beautiful', 'ugly', 'amazing', 'terrible', 'wonderful', 'awful',
        'gorgeous', 'hideous', 'fantastic', 'horrible', 'lovely', 'disgusting'
      ];
      
      const foundSubjective = subjectiveWords.find(word => 
        ad.text.toLowerCase().includes(word)
      );
      
      if (foundSubjective) {
        return {
          isValid: false,
          message: `Contains subjective language: "${foundSubjective}"`,
          suggestion: 'Use objective, neutral descriptive language only'
        };
      }
      return { isValid: true };
    }
  },

  // Dialogue Redundancy Prevention
  {
    name: 'Dialogue Duplication Check',
    severity: 'error',
    check: (ad, gap, context) => {
      if (!context?.dialogueSegments) return { isValid: true };
      
      const adWords = ad.text.toLowerCase().split(/\s+/);
      const dialogueText = context.dialogueSegments
        .map(seg => seg.text.toLowerCase())
        .join(' ');
      
      // Check for significant word overlap (more than 3 consecutive words)
      for (let i = 0; i <= adWords.length - 3; i++) {
        const phrase = adWords.slice(i, i + 3).join(' ');
        if (dialogueText.includes(phrase)) {
          return {
            isValid: false,
            message: `Duplicates dialogue content: "${phrase}"`,
            suggestion: 'Focus on visual elements not covered in dialogue'
          };
        }
      }
      return { isValid: true };
    }
  },

  // Present Tense Requirement (whole known verbs only, so "red" or "hundred" never trigger)
  {
    name: 'Present Tense Usage',
    severity: 'warning',
    check: (ad) => {
      const hits = findPastTense(ad.text);
      if (hits.length > 0) {
        return {
          isValid: false,
          message: `Uses past tense: ${hits.map(h => `"${h.word}"`).join(', ')}`,
          suggestion: `Consider present tense: ${hits.map(h => `"${h.word}" \u2192 "${h.suggestion}"`).join(', ')}`
        };
      }
      return { isValid: true };
    }
  },

  // Active Voice Preference (only passive with a named agent; states like "the door is closed" are fine)
  {
    name: 'Active Voice Usage',
    severity: 'info',
    check: (ad) => {
      const phrase = findPassiveWithAgent(ad.text);
      if (phrase) {
        return {
          isValid: false,
          message: `Contains passive voice ("${phrase}")`,
          suggestion: 'Consider active voice for clarity (e.g., "Tom opens the door" not "The door is opened by Tom")'
        };
      }
      return { isValid: true };
    }
  },

  // Strong language. Description may need to quote on-screen text or match the
  // programme's register, so this is a note for general content and an error
  // only for children's content.
  {
    name: 'Strong Language',
    severity: 'info',
    check: (ad, _gap, context) => {
      const found = findStrongLanguage(ad.text);
      if (found.length > 0) {
        const forChildren = context?.audience === 'children';
        return {
          isValid: false,
          severity: forChildren ? 'error' : 'info',
          message: `Contains strong language: ${found.map(w => `"${w}"`).join(', ')}`,
          suggestion: forChildren
            ? 'Remove strong language from description for children\'s content'
            : 'Check this matches the programme\'s register and is needed'
        };
      }
      return { isValid: true };
    }
  }
];

export class AudioDescriptionValidator {
  private rules: ValidationRule[];
  
  constructor(customRules?: ValidationRule[]) {
    this.rules = customRules || validationRules;
  }

  validateSingle(
    ad: AudioDescription, 
    gap: DialogueGap, 
    context?: ValidationContext
  ): {
    isValid: boolean;
    errors: string[];
    warnings: string[];
    suggestions: string[];
    autoFixes: string[];
  } {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];
    const autoFixes: string[] = [];

    for (const rule of this.rules) {
      const result = rule.check(ad, gap, context);
      
      if (!result.isValid) {
        const message = `${rule.name}: ${result.message}`;
        
        switch (result.severity ?? rule.severity) {
          case 'error':
            errors.push(message);
            break;
          case 'warning':
            warnings.push(message);
            break;
          case 'info':
            suggestions.push(message);
            break;
        }
        
        if (result.suggestion) {
          suggestions.push(result.suggestion);
        }
        
        if (result.autoFix) {
          autoFixes.push(result.autoFix);
        }
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions,
      autoFixes
    };
  }

  validateBatch(
    audioDescriptions: AudioDescription[],
    gaps: DialogueGap[],
    context?: ValidationContext
  ): {
    overallValid: boolean;
    results: Array<{
      index: number;
      ad: AudioDescription;
      gap: DialogueGap;
      validation: ReturnType<typeof this.validateSingle>;
    }>;
    summary: {
      total: number;
      valid: number;
      errors: number;
      warnings: number;
    };
  } {
    const results = audioDescriptions.map((ad, index) => {
      const gap = gaps[index];
      return {
        index,
        ad,
        gap,
        validation: this.validateSingle(ad, gap, context)
      };
    });

    const summary = {
      total: results.length,
      valid: results.filter(r => r.validation.isValid).length,
      errors: results.reduce((sum, r) => sum + r.validation.errors.length, 0),
      warnings: results.reduce((sum, r) => sum + r.validation.warnings.length, 0)
    };

    return {
      overallValid: summary.errors === 0,
      results,
      summary
    };
  }

  /**
   * Proposed rewrites for the writer to review. This NEVER changes stored
   * text: the caller shows `fixed` next to `original` and the writer decides.
   */
  autoFixDescriptions(
    audioDescriptions: AudioDescription[],
    gaps: DialogueGap[],
    context?: ValidationContext
  ): Array<{
    original: string;
    fixed: string;
    changes: string[];
  }> {
    return audioDescriptions.map((ad, index) => {
      const gap = gaps[index];
      const validation = this.validateSingle(ad, gap, context);

      let fixedText = ad.text;
      const changes: string[] = [];

      // Past tense to present, whole known verbs only, keeping a leading capital.
      for (const hit of findPastTense(fixedText)) {
        fixedText = fixedText.replace(new RegExp(`\\b${hit.word}\\b`, 'gi'), (m) =>
          m[0] === m[0].toUpperCase() ? hit.suggestion[0].toUpperCase() + hit.suggestion.slice(1) : hit.suggestion
        );
        changes.push(`Suggest "${hit.suggestion}" for "${hit.word}"`);
      }

      // Too long: suggest a cut at a word boundary (no "...", which a voice would not speak).
      if (validation.autoFixes.length > 0 && gap) {
        const trimmed = trimToFit(fixedText, gap.duration);
        if (trimmed !== fixedText) {
          fixedText = trimmed;
          changes.push('Suggest shortening to fit the gap');
        }
      }

      if (fixedText.length > 0 && fixedText[0] !== fixedText[0].toUpperCase()) {
        fixedText = fixedText[0].toUpperCase() + fixedText.slice(1);
        changes.push('Suggest capitalising the first letter');
      }

      return {
        original: ad.text,
        fixed: fixedText,
        changes
      };
    });
  }
}

// Export default validator instance
export const defaultADValidator = new AudioDescriptionValidator();

// Utility function for quick validation
export function validateAudioDescription(
  text: string,
  gapDuration: number,
  dialogueContext?: string[]
): {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  suggestions: string[];
} {
  const ad: AudioDescription = {
    text,
    startTime: 0,
    endTime: gapDuration,
    duration: gapDuration,
    characterCount: countChars(text)
  };
  
  const gap: DialogueGap = {
    startTime: 0,
    endTime: gapDuration,
    duration: gapDuration,
    type: gapDuration >= 2.0 ? 'extended' : 'natural'
  };
  
  const context: ValidationContext = {
    allDescriptions: [ad],
    dialogueSegments: dialogueContext ? dialogueContext.map(text => ({ text })) : []
  };
  
  return defaultADValidator.validateSingle(ad, gap, context);
}