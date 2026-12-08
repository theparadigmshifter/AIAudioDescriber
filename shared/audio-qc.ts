/**
 * Audio QC spot check, part 1 (owner's idea, Dec 7, 2026): listens to a
 * take's audio and lists what a person should hear before delivery. It never
 * changes audio; it only points at a time.
 *
 * - dropout: a stretch of digital silence (exact zeros) inside the speech, or
 *   a long hush in the middle of a line that should be speaking.
 * - click: a sudden jump between two samples, much bigger than the sound
 *   around it (the method open-source checkers such as Essentia use).
 * - clipping: several samples in a row stuck at full scale.
 * - quiet: the voice is far quieter than a normal take.
 *
 * Times are milliseconds from the start of the take. Thresholds were set on
 * real Kokoro takes (none flagged) and on the same takes with a cut-out, a
 * click and clipping added (each one found); see shared/__tests__/audio-qc.test.ts.
 */

export type QcKind = "dropout" | "click" | "clipping" | "quiet";
export interface QcFinding { kind: QcKind; atMs: number; ms?: number; db?: number }
export interface TakeQc {
  /** Version of these rules; results from older rules are worked out again. */
  v: number;
  peakDb: number;
  /** Loudness of the speaking parts (RMS, dB full scale). */
  speechDb: number;
  findings: QcFinding[];
}
export const QC_VERSION = 1;

const WINDOW_MS = 20;
/** A window within this many dB of the take's peak counts as speech (so a quiet take still has speech). */
const SPEECH_BELOW_PEAK = 30;
/** Exact digital silence inside speech this long is a dropout (a natural pause is never exact zeros). */
const ZERO_RUN_MS = 25;
/** A hush this many dB under the peak inside speech... */
const HUSH_BELOW_PEAK = 50;
/** ...and at least this long is a dropout (natural pauses between sentences are shorter). */
const HUSH_MS = 1200;
/** Samples at or above this level count as full scale. */
const CLIP_LEVEL = 0.985;
const CLIP_RUN = 3;
/** A jump between two samples bigger than this... */
const CLICK_JUMP = 0.25;
/** ...and this many times the average jump around it is a click. */
const CLICK_RATIO = 10;
/** A take whose speech is quieter than this is flagged as quiet. */
const QUIET_DB = -32;
/** Findings of the same kind closer than this are one finding. */
const MERGE_MS = 250;

const db = (v: number) => (v > 0 ? 20 * Math.log10(v) : -120);

/** Mono samples (-1..1) from a 16-bit or 32-bit float PCM WAV; null when the file isn't one. */
export function wavSamples(wav: Uint8Array): { samples: Float32Array; sampleRate: number } | null {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (at: number) => String.fromCharCode(wav[at], wav[at + 1], wav[at + 2], wav[at + 3]);
  if (wav.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let fmt: { format: number; channels: number; rate: number; bits: number } | null = null;
  for (let at = 12; at + 8 <= wav.length;) {
    const id = tag(at), size = view.getUint32(at + 4, true), body = at + 8;
    if (id === "fmt ") fmt = { format: view.getUint16(body, true), channels: view.getUint16(body + 2, true), rate: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
    if (id === "data" && fmt) {
      const end = Math.min(wav.length, body + size), ch = Math.max(1, fmt.channels);
      const float = fmt.format === 3 || (fmt.format === 0xfffe && fmt.bits === 32);
      const step = (fmt.bits / 8) * ch;
      if (!(fmt.bits === 16 || (float && fmt.bits === 32))) return null;
      const n = Math.floor((end - body) / step), out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let c = 0; c < ch; c++) {
          const p = body + i * step + c * (fmt.bits / 8);
          sum += fmt.bits === 16 ? view.getInt16(p, true) / 32768 : view.getFloat32(p, true);
        }
        out[i] = sum / ch;
      }
      return { samples: out, sampleRate: fmt.rate };
    }
    at = body + size + (size % 2);
  }
  return null;
}

/** Listens to one take. */
export function checkTakeAudio(samples: Float32Array, sampleRate: number): TakeQc {
  const findings: QcFinding[] = [];
  const toMs = (i: number) => Math.round((i * 1000) / sampleRate);
  const add = (f: QcFinding) => {
    const last = [...findings].reverse().find((x) => x.kind === f.kind);
    if (last && f.atMs - (last.atMs + (last.ms ?? 0)) < MERGE_MS) { if (f.ms != null) last.ms = f.atMs + f.ms - last.atMs; return; }
    findings.push(f);
  };

  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));

  // Loudness per 20 ms window; speech is where windows pass SPEECH_DB.
  const win = Math.max(1, Math.round((sampleRate * WINDOW_MS) / 1000));
  const levels: number[] = [];
  for (let w = 0; w * win < samples.length; w++) {
    let s = 0; const end = Math.min(samples.length, (w + 1) * win);
    for (let i = w * win; i < end; i++) s += samples[i] * samples[i];
    levels.push(db(Math.sqrt(s / Math.max(1, end - w * win))));
  }
  const peakDb = db(peak);
  const speaking = levels.map((l) => peak > 0 && l >= Math.max(-90, peakDb - SPEECH_BELOW_PEAK));
  const first = speaking.indexOf(true), last = speaking.lastIndexOf(true);
  let speechPower = 0, speechWindows = 0;
  levels.forEach((l, w) => { if (speaking[w]) { speechPower += Math.pow(10, l / 10); speechWindows++; } });
  const speechDb = speechWindows ? Math.round(10 * Math.log10(speechPower / speechWindows) * 10) / 10 : -120;

  if (first >= 0) {
    const from = first * win, to = Math.min(samples.length, (last + 1) * win);
    // Dropouts: exact zeros inside the speech.
    const zeroRun = Math.round((sampleRate * ZERO_RUN_MS) / 1000);
    for (let i = from, run = 0; i <= to; i++) {
      if (i < to && samples[i] === 0) { run++; continue; }
      if (run >= zeroRun) add({ kind: "dropout", atMs: toMs(i - run), ms: toMs(run) });
      run = 0;
    }
    // Dropouts: a long hush between speaking parts.
    const hushWindows = Math.ceil(HUSH_MS / WINDOW_MS);
    for (let w = first, run = 0; w <= last + 1; w++) {
      if (w <= last && levels[w] < peakDb - HUSH_BELOW_PEAK) { run++; continue; }
      if (run >= hushWindows) add({ kind: "dropout", atMs: (w - run) * WINDOW_MS, ms: run * WINDOW_MS });
      run = 0;
    }
  }

  // Clicks: one jump far bigger than the jumps around it (±5 ms).
  const span = Math.max(4, Math.round(sampleRate * 0.005));
  const jumps = new Float32Array(samples.length);
  for (let i = 1; i < samples.length; i++) jumps[i] = Math.abs(samples[i] - samples[i - 1]);
  let around = 0;
  for (let i = 1; i < Math.min(samples.length, 2 * span + 1); i++) around += jumps[i];
  for (let i = 1; i < samples.length; i++) {
    const lo = i - span - 1, hi = i + span;
    if (i > span + 1 && hi < samples.length) around += jumps[hi] - jumps[lo];
    if (jumps[i] < CLICK_JUMP) continue;
    const others = (around - jumps[i]) / Math.max(1, 2 * span);
    if (jumps[i] > CLICK_RATIO * others) add({ kind: "click", atMs: toMs(i) });
  }

  // Clipping: CLIP_RUN or more samples in a row at full scale.
  for (let i = 0, run = 0; i <= samples.length; i++) {
    if (i < samples.length && Math.abs(samples[i]) >= CLIP_LEVEL) { run++; continue; }
    if (run >= CLIP_RUN) add({ kind: "clipping", atMs: toMs(i - run) });
    run = 0;
  }

  // A click at clipping, or where a dropout starts or ends, is that problem itself: list it once.
  const edges = findings.filter((f) => f.kind !== "click").flatMap((f) => [f.atMs, f.atMs + (f.ms ?? 0)]);
  for (let k = findings.length - 1; k >= 0; k--) {
    const f = findings[k];
    if (f.kind === "click" && edges.some((e) => Math.abs(e - f.atMs) < 50)) findings.splice(k, 1);
  }

  if (speechWindows && speechDb < QUIET_DB) findings.push({ kind: "quiet", atMs: first * WINDOW_MS, db: speechDb });

  return { v: QC_VERSION, peakDb: Math.round(peakDb * 10) / 10, speechDb, findings: findings.sort((a, b) => a.atMs - b.atMs) };
}

/** Listens to a WAV take; null when the file can't be read. */
export function checkTakeWav(wav: Uint8Array): TakeQc | null {
  const pcm = wavSamples(wav);
  return pcm ? checkTakeAudio(pcm.samples, pcm.sampleRate) : null;
}
