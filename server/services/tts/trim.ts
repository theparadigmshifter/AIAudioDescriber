/**
 * Trims silence from the start and end of a rendered line, like Pro Tools'
 * Strip Silence applied to the clip's edges only. Pauses inside the line are
 * kept: they are part of how it is spoken.
 *
 * A voice engine often pads a line with silence (Kokoro adds about 0.3 s at
 * each end). Left in, it counts against the gap and makes a line look
 * longer than it is, so it would be sped up for nothing.
 */
import { pcm16Wav } from "./wav";

export interface TrimSettings {
  /** Anything quieter than this (peak, dBFS) counts as silence. */
  thresholdDb: number;
  /** Kept before the first sound so the attack of the first word is not clipped. */
  padInMs: number;
  /** Kept after the last sound so the word's tail decays naturally. */
  padOutMs: number;
}

/** Reads a 16-bit PCM mono WAV (any chunk layout). */
export function readPcm16Mono(wav: Buffer): { samples: Int16Array; sampleRate: number } {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") throw new Error("Not a WAV file");
  let pos = 12, sampleRate = 0, channels = 0, bits = 0;
  while (pos + 8 <= wav.length) {
    const id = wav.toString("ascii", pos, pos + 4);
    const size = wav.readUInt32LE(pos + 4);
    if (id === "fmt ") {
      channels = wav.readUInt16LE(pos + 10);
      sampleRate = wav.readUInt32LE(pos + 12);
      bits = wav.readUInt16LE(pos + 22);
    } else if (id === "data") {
      if (channels !== 1 || bits !== 16) throw new Error(`Expected 16-bit mono, got ${bits}-bit, ${channels} channel(s)`);
      const end = Math.min(wav.length, pos + 8 + size);
      const samples = new Int16Array((end - pos - 8) >> 1);
      for (let i = 0; i < samples.length; i++) samples[i] = wav.readInt16LE(pos + 8 + i * 2);
      return { samples, sampleRate };
    }
    pos += 8 + size + (size & 1);
  }
  throw new Error("WAV has no audio data");
}

/**
 * Returns the WAV with its leading and trailing silence removed (pads kept).
 * A line with no sound at all (e.g. the test engine's silence) is returned unchanged.
 */
export function trimSilence(wav: Buffer, s: TrimSettings): { wav: Buffer; trimmedInMs: number; trimmedOutMs: number } {
  const { samples, sampleRate } = readPcm16Mono(wav);
  const limit = 32768 * Math.pow(10, s.thresholdDb / 20);
  let first = -1, last = -1;
  for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) > limit) { first = i; break; }
  if (first < 0) return { wav, trimmedInMs: 0, trimmedOutMs: 0 };
  for (let i = samples.length - 1; i >= first; i--) if (Math.abs(samples[i]) > limit) { last = i; break; }

  const start = Math.max(0, first - Math.round((s.padInMs / 1000) * sampleRate));
  const end = Math.min(samples.length, last + 1 + Math.round((s.padOutMs / 1000) * sampleRate));
  if (start === 0 && end === samples.length) return { wav, trimmedInMs: 0, trimmedOutMs: 0 };

  // Copy the kept samples bit for bit (no re-quantising).
  const header = pcm16Wav(new Float32Array(0), sampleRate);
  const data = Buffer.from(samples.buffer, samples.byteOffset + start * 2, (end - start) * 2);
  header.writeUInt32LE(36 + data.length, 4);
  header.writeUInt32LE(data.length, 40);
  return {
    wav: Buffer.concat([header, data]),
    trimmedInMs: Math.round((start / sampleRate) * 1000),
    trimmedOutMs: Math.round(((samples.length - end) / sampleRate) * 1000),
  };
}
