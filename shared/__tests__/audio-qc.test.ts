import { checkTakeAudio, checkTakeWav, wavSamples, QC_VERSION } from "../audio-qc";
import { finalCheck, type CheckRow } from "../final-check";

const SR = 24000;
/** Speech-like test audio: two 1 s "words" (a voiced tone with a little noise and a natural envelope) and a 0.4 s pause. */
function speech(): Float32Array {
  const n = Math.round(SR * 2.8), x = new Float32Array(n);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const word = (t >= 0.2 && t < 1.2) || (t >= 1.6 && t < 2.6);
    const env = word ? Math.sin(Math.PI * ((t < 1.4 ? t - 0.2 : t - 1.6) / 1.0)) : 0;
    x[i] = env * (0.3 * Math.sin(2 * Math.PI * 180 * t) + 0.12 * Math.sin(2 * Math.PI * 540 * t) + 0.05 * rnd()) + 0.0005 * rnd();
  }
  return x;
}
const at = (sec: number) => Math.round(SR * sec);
const kinds = (x: Float32Array) => checkTakeAudio(x, SR).findings.map((f) => `${f.kind}@${(f.atMs / 1000).toFixed(1)}`);

function wav16(x: Float32Array): Buffer {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVE", 8); b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  return b;
}

describe("Audio QC: listening to a take", () => {
  it("finds nothing in clean speech, natural pause included", () => {
    expect(kinds(speech())).toEqual([]);
  });

  it("finds a cut-out (digital silence) inside the speech", () => {
    const x = speech(); x.fill(0, at(0.7), at(0.78));
    expect(kinds(x)).toEqual(["dropout@0.7"]);
  });

  it("finds a long hush between words, but not a natural pause", () => {
    const x = new Float32Array(at(4.5)); const s = speech();
    x.set(s.subarray(0, at(1.3)), 0); x.set(s.subarray(at(1.5)), at(3.0)); // 1.7 s near-silence in the middle
    expect(kinds(x)).toEqual(["dropout@1.3"]);
  });

  it("finds a click and a skip", () => {
    const x = speech(); x[at(0.9)] += 0.6;
    const skip = speech(); skip.copyWithin(at(1.9), at(1.93)); // a jump forward in the waveform
    expect(kinds(x)).toEqual(["click@0.9"]);
    expect(kinds(skip)).toContain("click@1.9");
  });

  it("finds clipping once, without a duplicate click", () => {
    const x = speech();
    for (let i = at(0.6); i < at(0.61); i++) x[i] = Math.max(-1, Math.min(1, x[i] * 20));
    expect(kinds(x)).toEqual(["clipping@0.6"]);
  });

  it("finds a take that is far too quiet", () => {
    const x = speech().map((v) => v * 0.03);
    const qc = checkTakeAudio(x, SR);
    expect(qc.findings.map((f) => f.kind)).toEqual(["quiet"]);
    expect(qc.speechDb).toBeLessThan(-32);
  });

  it("reads 16-bit WAV files and refuses other files", () => {
    const x = speech();
    const pcm = wavSamples(wav16(x))!;
    expect(pcm.sampleRate).toBe(SR);
    expect(pcm.samples.length).toBe(x.length);
    expect(checkTakeWav(wav16(x))).toMatchObject({ v: QC_VERSION, findings: [] });
    expect(checkTakeWav(Buffer.from("not a wav file at all"))).toBeNull();
  });
});

describe("Audio QC in the Final export check", () => {
  const line: CheckRow = { id: 1, type: "ad", startMs: 10_000, endMs: 16_000, description: "Barbra runs.", reviewStatus: "locked", lockedTakeId: 5 } as CheckRow;
  const facts = { lockedTakes: { 1: { id: 5, durationMs: 2800 } }, takeMs: { 1: 2800 }, openComments: {} };

  it("lists findings as warnings at their time in the film, and still lets the export through", () => {
    const qc = { v: QC_VERSION, peakDb: -6, speechDb: -21, findings: [{ kind: "dropout" as const, atMs: 700, ms: 80 }, { kind: "click" as const, atMs: 1900 }] };
    const check = finalCheck([line], { ...facts, takeQc: { 1: qc } });
    const qcItems = check.items.filter((i) => i.code.startsWith("audio_"));
    expect(qcItems.map((i) => [i.code, i.startMs, i.severity])).toEqual([["audio_dropout", 10_700, "warn"], ["audio_click", 11_900, "warn"]]);
    expect(qcItems[0].values).toEqual({ at: "0.7", s: "0.1" });
    expect(check.readyAudio).toBe(true);
  });

  it("says nothing when the take is clean or wasn't checked", () => {
    expect(finalCheck([line], { ...facts, takeQc: { 1: { v: QC_VERSION, peakDb: -6, speechDb: -21, findings: [] } } }).items.filter((i) => i.code.startsWith("audio_"))).toEqual([]);
    expect(finalCheck([line], facts).items.filter((i) => i.code.startsWith("audio_"))).toEqual([]);
  });
});
