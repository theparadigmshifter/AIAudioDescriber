// Shared constants for the application
export const FILE_CONSTRAINTS = {
  MAX_SIZE: 500 * 1024 * 1024, // 500MB
  SUPPORTED_AUDIO: ['audio/mp3', 'audio/wav', 'audio/ogg'],
  SUPPORTED_VIDEO: ['video/mp4', 'video/mov', 'video/avi'],
  SUPPORTED_SCRIPT: ['text/plain', 'application/x-subrip'],
} as const;

export const PROCESSING_STAGES = {
  UPLOAD: 'upload',
  TRANSCRIBE: 'transcription', 
  EMOTION: 'emotion',
  SCRIPT: 'script',
  COMPLETED: 'completed',
  ERROR: 'error'
} as const;

export const EMOTION_COLORS = {
  happy: 'bg-yellow-100 text-yellow-800',
  sad: 'bg-blue-100 text-blue-800',
  angry: 'bg-red-100 text-red-800',
  excited: 'bg-orange-100 text-orange-800', 
  calm: 'bg-green-100 text-green-800',
  tense: 'bg-purple-100 text-purple-800',
  dramatic: 'bg-indigo-100 text-indigo-800',
  neutral: 'bg-gray-100 text-gray-800'
} as const;

export const SPEAKER_VOICES = {
  'female-calm': 'Female Calm',
  'male-narrator': 'Male Narrator', 
  'professional': 'Professional',
  'warm': 'Warm',
  'authoritative': 'Authoritative'
} as const;

export const AD_TIMING = {
  WORDS_PER_SECOND: 2.8,
  CHARS_PER_SECOND: 18,
  MIN_GAP_DURATION: 0.5,
  BUFFER_TIME: 0.2
} as const;

export const OCR_CONFIG = {
  CONFIDENCE_THRESHOLD: 0.7,
  FRAME_INTERVAL: 5, // seconds
  TEXT_TYPES: ['title', 'subtitle', 'caption', 'graphic', 'other'] as const
} as const;