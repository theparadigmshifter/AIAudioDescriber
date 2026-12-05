import { estimateSpeakingSeconds } from "@shared/timing";
import type { RenderedAudio, RenderOptions, VoiceEngine, VoiceInfo } from "./types";
import { pcm16Wav } from "./wav";

/**
 * Silence of the estimated speaking length. For automated tests, so they
 * never load a model or call a paid service.
 */
export class SilentEngine implements VoiceEngine {
  readonly id = "silent";
  readonly paid = false;
  readonly defaultVoice = "silent";
  voices(): VoiceInfo[] {
    return [{ id: "silent", label: "Silent (tests only)" }];
  }
  async render(text: string, opts: RenderOptions): Promise<RenderedAudio> {
    const sampleRate = 24_000;
    const durationMs = Math.round((estimateSpeakingSeconds(text) * 1000) / opts.speed);
    return { wav: pcm16Wav(new Float32Array(Math.round((durationMs / 1000) * sampleRate)), sampleRate), durationMs };
  }
}

const KOKORO_VOICES: Record<string, string> = {
  af_heart: "Heart (US, female)", af_bella: "Bella (US, female)", af_nicole: "Nicole (US, female)",
  af_sarah: "Sarah (US, female)", af_sky: "Sky (US, female)", af_nova: "Nova (US, female)",
  af_river: "River (US, female)", af_jessica: "Jessica (US, female)", af_kore: "Kore (US, female)",
  af_alloy: "Alloy (US, female)", af_aoede: "Aoede (US, female)",
  am_michael: "Michael (US, male)", am_adam: "Adam (US, male)", am_eric: "Eric (US, male)",
  am_liam: "Liam (US, male)", am_onyx: "Onyx (US, male)", am_echo: "Echo (US, male)",
  am_fenrir: "Fenrir (US, male)", am_puck: "Puck (US, male)", am_santa: "Santa (US, male)",
  bf_emma: "Emma (UK, female)", bf_isabella: "Isabella (UK, female)", bf_alice: "Alice (UK, female)",
  bf_lily: "Lily (UK, female)",
  bm_george: "George (UK, male)", bm_lewis: "Lewis (UK, male)", bm_daniel: "Daniel (UK, male)",
  bm_fable: "Fable (UK, male)",
};

/**
 * Kokoro: a free, open (Apache 2.0) voice model that runs on our own server.
 * English only in this package (US "a" voices, UK "b" voices).
 *
 * The model (~90 MB, "q8" quality) downloads from Hugging Face the first time
 * a line is rendered, then stays loaded. The first line therefore takes a
 * while; later lines take a second or two on an ordinary CPU.
 */
export class KokoroEngine implements VoiceEngine {
  readonly id = "kokoro";
  readonly paid = false;
  readonly defaultVoice = "af_heart";
  private model: Promise<any> | null = null;

  voices(): VoiceInfo[] {
    return Object.entries(KOKORO_VOICES).map(([id, label]) => ({ id, label }));
  }

  private load() {
    if (!this.model) {
      this.model = import("kokoro-js")
        .then(({ KokoroTTS }) =>
          KokoroTTS.from_pretrained(process.env.KOKORO_MODEL || "onnx-community/Kokoro-82M-v1.0-ONNX", {
            dtype: "q8",
            device: "cpu",
          }),
        )
        .catch((e) => {
          this.model = null; // allow a retry later (e.g. after the network is fixed)
          throw new Error(`Could not load the Kokoro voice model: ${e instanceof Error ? e.message : e}`);
        });
    }
    return this.model;
  }

  async render(text: string, opts: RenderOptions): Promise<RenderedAudio> {
    const voice = KOKORO_VOICES[opts.voice] ? opts.voice : this.defaultVoice;
    const tts = await this.load();
    const audio = await tts.generate(text, { voice, speed: opts.speed });
    const samples: Float32Array = audio.audio;
    return {
      wav: pcm16Wav(samples, audio.sampling_rate),
      durationMs: Math.round((samples.length / audio.sampling_rate) * 1000),
    };
  }
}
