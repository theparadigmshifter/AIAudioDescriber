// Shared constants for the application
import { MAX_UPLOAD_BYTES } from './limits';

export const FILE_CONSTRAINTS = {
  MAX_SIZE: MAX_UPLOAD_BYTES, // 2 GB (shared/limits.ts)
  // What browsers actually report (audio/mpeg, video/quicktime, ...) plus older
  // spellings. The server checks the file's real contents anyway (server/security/uploads.ts).
  SUPPORTED_AUDIO: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave', 'audio/ogg'],
  SUPPORTED_VIDEO: ['video/mp4', 'video/quicktime', 'video/mov', 'video/x-msvideo', 'video/avi', 'video/msvideo'],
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

/**
 * Audio description timing: the single source of truth.
 *
 * Every validator, prompt and editor limit derives from these values through
 * the functions in shared/timing.ts. Never hard-code a speaking rate anywhere
 * else (see CLAUDE.md).
 */
export const AD_TIMING = {
  /** Narration speaking rate. Decided Dec 4, 2026. */
  CHARS_PER_SECOND: 15,
  /** Silence left before dialogue resumes. Decided Dec 4, 2026. */
  BUFFER_SECONDS: 0.2,
  /** Shortest gap that can hold a description at all. */
  MIN_GAP_SECONDS: 0.5,
  /**
   * Gaps shorter than this hold only a word or two (1.5 s is about 19
   * characters). The editor folds them away unless they already have text;
   * the writer can still open one. Decided Dec 5, 2026; owner may tune it.
   */
  SHORT_GAP_SECONDS: 1.5,
  /**
   * Rough characters per English word, used ONLY to phrase prompt limits in
   * words for the model. Never use it to validate length.
   */
  CHARS_PER_WORD_ESTIMATE: 6,
  /**
   * Lead-in: no description starts before this, so the first words aren't
   * clipped when a player starts. Owner decision, Dec 6, 2026.
   */
  LEAD_IN_SECONDS: 0.5,
} as const;

/** The lead-in in milliseconds (see AD_TIMING.LEAD_IN_SECONDS). */
export const LEAD_IN_MS = Math.round(AD_TIMING.LEAD_IN_SECONDS * 1000);

export const OCR_CONFIG = {
  CONFIDENCE_THRESHOLD: 0.7,
  FRAME_INTERVAL: 5, // seconds
  TEXT_TYPES: ['title', 'subtitle', 'caption', 'graphic', 'other'] as const
} as const;
/**
 * How long uploaded media stays in the bucket. The bucket deletes it by
 * itself (deploy/aws/media-retention.sh sets the same number of days; change
 * both together). The app warns this many days before.
 */
export const MEDIA_RETENTION = {
  DAYS: 90,
  WARN_DAYS: 7,
} as const;

/**
 * Previewing one line in the editor: how much programme plays before and
 * after it (the "pre-roll" and "post-roll"). These are the defaults; each
 * user can change them in the editor (kept in their browser).
 */
export const PREVIEW_ROLL = {
  PRE_MS: 2000,
  POST_MS: 1000,
  /** The most either may be set to. */
  MAX_MS: 10000,
} as const;
