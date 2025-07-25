import { FILE_CONSTRAINTS, EMOTION_COLORS, AD_TIMING } from './constants';

// File validation utilities
export function validateFile(file: File): { valid: boolean; error?: string } {
  const supportedTypes = [
    ...FILE_CONSTRAINTS.SUPPORTED_AUDIO,
    ...FILE_CONSTRAINTS.SUPPORTED_VIDEO
  ];
  
  if (!supportedTypes.includes(file.type)) {
    return { valid: false, error: 'Unsupported file type. Please use MP4, MOV, AVI, MP3, WAV, or OGG files.' };
  }
  
  if (file.size > FILE_CONSTRAINTS.MAX_SIZE) {
    return { valid: false, error: 'File size exceeds 500MB limit.' };
  }
  
  return { valid: true };
}

// Time formatting utilities
export function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const remainingSecs = Math.round(seconds % 60);
  return remainingSecs > 0 ? `${mins}m ${remainingSecs}s` : `${mins}m`;
}

// File size formatting
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Emotion utilities
export function getEmotionColor(emotion: string): string {
  return EMOTION_COLORS[emotion.toLowerCase() as keyof typeof EMOTION_COLORS] || EMOTION_COLORS.neutral;
}

// Audio description timing
export function estimateSpeakingTime(text: string): number {
  return text.length / AD_TIMING.CHARS_PER_SECOND;
}

export function estimateWordCount(text: string): number {
  return text.trim().split(/\s+/).length;
}

export function validateTimingConstraints(text: string, gapDuration: number): {
  isValid: boolean;
  estimatedTime: number;
  maxChars: number;
  suggestion?: string;
} {
  const estimatedTime = estimateSpeakingTime(text);
  const availableTime = gapDuration - AD_TIMING.BUFFER_TIME;
  const maxChars = Math.floor(availableTime * AD_TIMING.CHARS_PER_SECOND);
  
  if (estimatedTime <= availableTime) {
    return { isValid: true, estimatedTime, maxChars };
  }
  
  return {
    isValid: false,
    estimatedTime,
    maxChars,
    suggestion: `Reduce to max ${maxChars} characters (current: ${text.length})`
  };
}

// Generic debounce utility
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

// Array utilities for managing segments
export function sortSegmentsByTime<T extends { startTime?: number; start?: number }>(segments: T[]): T[] {
  return segments.sort((a, b) => {
    const aTime = a.startTime ?? a.start ?? 0;
    const bTime = b.startTime ?? b.start ?? 0;
    return aTime - bTime;
  });
}

// Safe JSON parsing
export function safeParseJSON<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}