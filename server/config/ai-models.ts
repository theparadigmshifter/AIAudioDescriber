/**
 * The ONE place that names the AI models the app uses. Change a model here
 * (or with the environment variable) and every feature follows.
 *
 * Read at call time, so a changed environment variable takes effect on the
 * next restart without code changes.
 */
export const AI_MODELS = {
  /** Writing and checking descriptions, analysing scenes, reading frames. */
  get chat(): string {
    return process.env.AI_CHAT_MODEL || "gpt-4o";
  },
  /** Speech to text for the dialogue transcript. */
  get transcription(): string {
    return process.env.AI_TRANSCRIPTION_MODEL || "whisper-1";
  },
};
