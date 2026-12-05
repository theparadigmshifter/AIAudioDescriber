/**
 * Every voice engine (Kokoro now; ElevenLabs and booth recordings later)
 * takes the same input and returns the same thing, so the rest of the app
 * never cares which one made the audio.
 */
export interface RenderOptions {
  /** Engine-specific voice id, e.g. "af_heart" for Kokoro. */
  voice: string;
  /** 1 = the engine's normal pace; 1.1 = 10% faster. */
  speed: number;
}

export interface RenderedAudio {
  /** A complete WAV file. */
  wav: Buffer;
  /** Measured length of the audio, in whole milliseconds. */
  durationMs: number;
}

export interface VoiceInfo {
  id: string;
  label: string;
}

export interface VoiceEngine {
  readonly id: string;
  /** True when using it costs money per line. Paid engines need a confirmed estimate before batch renders. */
  readonly paid: boolean;
  readonly defaultVoice: string;
  voices(): VoiceInfo[];
  render(text: string, opts: RenderOptions): Promise<RenderedAudio>;
}
