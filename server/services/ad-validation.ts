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
  autoFix?: string;
}

// Industry standard validation rules
const validationRules: ValidationRule[] = [
  // Timing Constraints
  {
    name: 'Gap Duration Compliance',
    severity: 'error',
    check: (ad, gap) => {
      const estimatedSpeakingTime = ad.characterCount / 25; // ~25 chars/second
      const bufferTime = 0.2; // 200ms buffer for natural flow
      
      if (estimatedSpeakingTime + bufferTime > gap.duration) {
        const maxChars = Math.floor((gap.duration - bufferTime) * 25);
        return {
          isValid: false,
          message: `Description too long for ${gap.duration.toFixed(1)}s gap`,
          suggestion: `Reduce to max ${maxChars} characters`,
          autoFix: ad.text.substring(0, maxChars - 3) + '...'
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
      if (gap.duration < 0.5) {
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

  // Character Count Limits
  {
    name: 'Character Count Standards',
    severity: 'warning',
    check: (ad, gap) => {
      const minChars = Math.max(10, Math.floor(gap.duration * 15));
      const maxChars = Math.floor(gap.duration * 25);
      
      if (ad.characterCount < minChars) {
        return {
          isValid: false,
          message: `Description too short (${ad.characterCount} chars)`,
          suggestion: `Minimum ${minChars} characters for ${gap.duration.toFixed(1)}s gap`
        };
      }
      
      if (ad.characterCount > maxChars) {
        return {
          isValid: false,
          message: `Description too long (${ad.characterCount} chars)`,
          suggestion: `Maximum ${maxChars} characters for timing`,
          autoFix: ad.text.substring(0, maxChars - 3) + '...'
        };
      }
      
      return { isValid: true };
    }
  },

  // Present Tense Requirement
  {
    name: 'Present Tense Usage',
    severity: 'warning',
    check: (ad) => {
      const pastTensePatterns = [
        /\b\w+ed\b/, // Regular past tense
        /\bwas\b/, /\bwere\b/, /\bhad\b/, /\bdid\b/
      ];
      
      const foundPastTense = pastTensePatterns.some(pattern => 
        pattern.test(ad.text.toLowerCase())
      );
      
      if (foundPastTense) {
        return {
          isValid: false,
          message: 'Uses past tense - should use present tense',
          suggestion: 'Convert to present tense for immediacy (e.g., "walks" not "walked")'
        };
      }
      return { isValid: true };
    }
  },

  // Active Voice Preference
  {
    name: 'Active Voice Usage',
    severity: 'info',
    check: (ad) => {
      const passiveIndicators = [
        /\bis\s+\w+ed\b/, /\bare\s+\w+ed\b/, /\bwas\s+\w+ed\b/, /\bwere\s+\w+ed\b/
      ];
      
      const hasPassiveVoice = passiveIndicators.some(pattern => 
        pattern.test(ad.text.toLowerCase())
      );
      
      if (hasPassiveVoice) {
        return {
          isValid: false,
          message: 'Contains passive voice',
          suggestion: 'Consider using active voice for clarity (e.g., "John opens the door" not "The door is opened")'
        };
      }
      return { isValid: true };
    }
  },

  // Content Appropriateness
  {
    name: 'Professional Content Standards',
    severity: 'error',
    check: (ad) => {
      const inappropriateContent = [
        'damn', 'hell', 'shit', 'fuck', 'bitch', 'ass'
      ];
      
      const foundInappropriate = inappropriateContent.find(word => 
        ad.text.toLowerCase().includes(word)
      );
      
      if (foundInappropriate) {
        return {
          isValid: false,
          message: `Contains inappropriate language: "${foundInappropriate}"`,
          suggestion: 'Use professional, broadcast-appropriate language'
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
        
        switch (rule.severity) {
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
      
      // Apply automatic fixes
      for (const fix of validation.autoFixes) {
        if (fix.length > 0 && fix !== ad.text) {
          fixedText = fix;
          changes.push('Auto-truncated for timing compliance');
        }
      }
      
      // Additional automatic improvements
      
      // Fix common past tense to present tense
      fixedText = fixedText.replace(/\bwalked\b/g, 'walks');
      fixedText = fixedText.replace(/\blooked\b/g, 'looks');
      fixedText = fixedText.replace(/\bturned\b/g, 'turns');
      
      if (fixedText !== ad.text) {
        changes.push('Converted to present tense');
      }
      
      // Capitalize first letter
      if (fixedText.length > 0 && fixedText[0] !== fixedText[0].toUpperCase()) {
        fixedText = fixedText[0].toUpperCase() + fixedText.slice(1);
        changes.push('Capitalized first letter');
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
    characterCount: text.length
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