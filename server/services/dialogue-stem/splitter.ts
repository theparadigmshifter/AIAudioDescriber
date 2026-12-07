/**
 * Dialogue stem: splits a programme's sound into dialogue (voices) and
 * everything else (music and effects, "M&E"), with htdemucs, a free
 * open-source separation model (MIT; ONNX copy in server/assets/models,
 * fetched at build time by scripts/fetch-dialogue-model.mjs).
 *
 * The model hears 7.8 s of 44.1 kHz stereo at a time. Pieces overlap by a
 * quarter and are cross-faded, as in the model's reference code. This splitter
 * streams: it keeps only one piece in memory, so a feature film fits in the
 * live server's small memory (owner's choice, Dec 7, 2026: run on the current
 * server, in the background, at low priority). No model code here: the model
 * is passed in, so tests can use a stand-in.
 */

export const STEM_RATE = 44_100;
/** Samples per channel the model takes at once (7.8 s). */
export const PIECE = Math.floor(7.8 * STEM_RATE);
export const OVERLAP = Math.floor(PIECE / 4);
export const STRIDE = PIECE - OVERLAP;
/** The model's output order: drums, bass, other, vocals. */
const VOCALS = 3;
const STEMS = 4;

/**
 * Runs the model on one piece: planar stereo [L(PIECE), R(PIECE)] in,
 * [stem][channel][PIECE] out (4 x 2 x PIECE values).
 */
export type RunModel = (planar: Float32Array) => Promise<Float32Array>;
/** Receives finished sound, interleaved stereo: dialogue, and music and effects. */
export type Emit = (dialogue: Float32Array, rest: Float32Array) => Promise<void>;

/** How many model runs a programme of this many samples (per channel) takes. */
export function piecesFor(samples: number): number {
  if (samples <= 0) return 0;
  if (samples <= PIECE) return 1;
  return 1 + Math.ceil((samples - PIECE) / STRIDE);
}

export class StemSplitter {
  /** Model runs so far (for progress). */
  pieces = 0;
  private input = new Float32Array(2 * PIECE); // interleaved, starts at the next piece
  private have = 0; // frames in `input`
  // Cross-faded sums from the piece start onwards, and their weights.
  private accD = new Float32Array(2 * PIECE);
  private accR = new Float32Array(2 * PIECE);
  private weight = new Float32Array(PIECE);
  private carried = 0; // frames at the start of acc already holding sound from the last piece
  private ended = false;

  constructor(private run: RunModel, private emit: Emit) {}

  /** Adds interleaved stereo sound (any length). */
  async push(interleaved: Float32Array): Promise<void> {
    if (this.ended) throw new Error("push after end");
    let at = 0;
    const frames = interleaved.length >> 1;
    while (at < frames) {
      const take = Math.min(PIECE - this.have, frames - at);
      this.input.set(interleaved.subarray(at * 2, (at + take) * 2), this.have * 2);
      this.have += take;
      at += take;
      if (this.have === PIECE) await this.piece(PIECE, false);
    }
  }

  /** Finishes: the last, shorter piece, then whatever is still held. */
  async end(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    // Frames past what the last piece already covered need one more run.
    if (this.have > this.carried || (this.pieces === 0 && this.have > 0)) {
      await this.piece(this.have, true);
    } else if (this.have > 0) {
      await this.flush(this.have);
    }
  }

  private async piece(len: number, last: boolean): Promise<void> {
    const planar = new Float32Array(2 * PIECE);
    for (let i = 0; i < len; i++) {
      planar[i] = this.input[i * 2];
      planar[PIECE + i] = this.input[i * 2 + 1];
    }
    const out = await this.run(planar);
    if (out.length !== STEMS * 2 * PIECE) throw new Error(`The model gave ${out.length} values, expected ${STEMS * 2 * PIECE}`);
    const first = this.pieces === 0;
    this.pieces++;
    for (let i = 0; i < len; i++) {
      // Fade in over the overlap (not on the first piece), fade out over the
      // last quarter (not on the last piece): the two fades add up to 1.
      let w = 1;
      if (!first && i < OVERLAP) w = i / (OVERLAP - 1);
      if (!last && i >= PIECE - OVERLAP) w = Math.min(w, (PIECE - 1 - i) / (OVERLAP - 1));
      // Keep a whisper of weight so no sample is divided by zero.
      w = Math.max(w, 1e-4);
      this.weight[i] += w;
      for (let ch = 0; ch < 2; ch++) {
        let rest = 0;
        for (let s = 0; s < STEMS - 1; s++) rest += out[(s * 2 + ch) * PIECE + i];
        this.accD[i * 2 + ch] += out[(VOCALS * 2 + ch) * PIECE + i] * w;
        this.accR[i * 2 + ch] += rest * w;
      }
    }
    if (last) return this.flush(len);
    // The first STRIDE frames are finished; the overlap waits for the next piece.
    await this.flush(STRIDE);
    this.input.copyWithin(0, STRIDE * 2, PIECE * 2);
    this.have = PIECE - STRIDE;
    this.carried = this.have;
  }

  /** Sends the first `frames` finished frames and moves the rest to the front. */
  private async flush(frames: number): Promise<void> {
    const d = new Float32Array(frames * 2), r = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i++) {
      const w = this.weight[i];
      for (let ch = 0; ch < 2; ch++) {
        d[i * 2 + ch] = this.accD[i * 2 + ch] / w;
        r[i * 2 + ch] = this.accR[i * 2 + ch] / w;
      }
    }
    for (const a of [this.accD, this.accR]) { a.copyWithin(0, frames * 2); a.fill(0, a.length - frames * 2); }
    this.weight.copyWithin(0, frames);
    this.weight.fill(0, PIECE - frames);
    await this.emit(d, r);
  }
}
