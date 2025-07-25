// Audio Description validation and timing utilities for industry compliance

export interface ADValidationResult {
  isValid: boolean;
  warnings: string[];
  maxLength: number;
  actualLength: number;
  estimatedDuration: number;
  availableTime: number;
}

/**
 * Validate audio description fits within available gap time
 * Following industry standards: fit within gap + 20% buffer
 */
export function validateADTiming(
  description: string, 
  availableSeconds: number,
  wordsPerSecond: number = 3.5 // Industry standard speaking rate
): ADValidationResult {
  const wordCount = description.trim().split(/\s+/).length;
  const estimatedDuration = wordCount / wordsPerSecond;
  const maxAllowedTime = availableSeconds * 1.2; // 20% buffer
  const maxRecommendedLength = 200; // Character limit
  
  const warnings: string[] = [];
  
  // Check character length
  if (description.length > maxRecommendedLength) {
    warnings.push(`Description exceeds ${maxRecommendedLength} characters (${description.length})`);
  }
  
  // Check timing constraints
  if (estimatedDuration > maxAllowedTime) {
    warnings.push(`Estimated duration ${estimatedDuration.toFixed(1)}s exceeds available time ${maxAllowedTime.toFixed(1)}s`);
  }
  
  // Check for subjective language (basic detection)
  const subjectiveWords = ['beautiful', 'ugly', 'scary', 'cute', 'weird', 'strange'];
  const hasSubjective = subjectiveWords.some(word => 
    description.toLowerCase().includes(word)
  );
  
  if (hasSubjective) {
    warnings.push('Description may contain subjective language - keep descriptions objective');
  }
  
  return {
    isValid: warnings.length === 0,
    warnings,
    maxLength: maxRecommendedLength,
    actualLength: description.length,
    estimatedDuration,
    availableTime: availableSeconds
  };
}

/**
 * Auto-truncate description to fit timing constraints
 */
export function truncateDescription(
  description: string, 
  availableSeconds: number,
  wordsPerSecond: number = 3.5
): string {
  const maxWords = Math.floor(availableSeconds * wordsPerSecond * 0.9); // 10% safety margin
  const words = description.trim().split(/\s+/);
  
  if (words.length <= maxWords) {
    return description;
  }
  
  // Truncate at sentence boundaries when possible
  const truncated = words.slice(0, maxWords).join(' ');
  const lastSentenceEnd = Math.max(
    truncated.lastIndexOf('.'),
    truncated.lastIndexOf('!'),
    truncated.lastIndexOf('?')
  );
  
  if (lastSentenceEnd > truncated.length * 0.7) {
    return truncated.substring(0, lastSentenceEnd + 1);
  }
  
  return truncated + '...';
}

/**
 * Detect speaker confidence from Whisper segments
 */
export function getSpeakerConfidence(segments: any[]): { 
  confidence: number, 
  shouldUseSpeakerLabels: boolean 
} {
  // Simple heuristic: if segments have consistent speaker patterns
  const speakerChanges = segments.reduce((changes, segment, index) => {
    if (index === 0) return 0;
    const prevGap = segment.start - segments[index - 1].end;
    return prevGap > 1.5 ? changes + 1 : changes;
  }, 0);
  
  const confidence = Math.max(0, Math.min(1, 1 - (speakerChanges / segments.length)));
  
  return {
    confidence,
    shouldUseSpeakerLabels: confidence > 0.6 && segments.length > 1
  };
}