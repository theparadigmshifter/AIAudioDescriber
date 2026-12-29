/**
 * The mix engine (roadmap item 22). Takes the programme audio and the voiced
 * description lines and builds the described mix with the owner's chain
 * (settings and the order of the chain: server/config/mix.ts).
 *
 * Voice clips are used exactly as rendered (text and timing untouched);
 * the only change to a clip is a short fade on an edge that is harsh.
 * All times are in milliseconds. Output files are 48 kHz / 24-bit WAV and
 * all start at 0:00, so they line up in a DAW.
 */
import { execFileSync, spawn } from "child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { MIX, type MixSettings } from "../config/mix";
import { readPcm16Mono } from "./tts/trim";

const FFMPEG = () => process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = () => process.env.FFPROBE_PATH || "ffprobe";
const WAV24 = ["-ar", "48000", "-c:a", "pcm_s24le"];

let cachedFilterScriptFlag: string | null = null;
function filterComplexScriptFlag(): string {
  if (cachedFilterScriptFlag) return cachedFilterScriptFlag;
  try {
    const out = execFileSync(FFMPEG(), ["-version"], { encoding: "utf8", timeout: 3000 });
    const major = Number(out.match(/ffmpeg version (\d+)\./)?.[1] ?? 0);
    cachedFilterScriptFlag = major >= 7 ? "-/filter_complex" : "-filter_complex_script";
  } catch {
    cachedFilterScriptFlag = "-filter_complex_script";
  }
  return cachedFilterScriptFlag;
}

export interface MixLine {
  /** Where the line starts in the programme (ms). */
  startMs: number;
  /** The rendered line (16-bit mono WAV, as the voice module returns it). */
  wav: Buffer;
}

export interface Loudness { lufs: number; truePeakDb: number }

export interface MixResult {
  files: {
    /** Voice clips only, placed at their times, before the voice bus (mono). */
    adRaw: string;
    /** The processed voice bus (mono). */
    ad: string;
    /** The programme after mid/side and ducking. */
    programme: string;
    /** The mastered mix. */
    mix: string;
  };
  lines: Array<{ startMs: number; endMs: number; fadeIn: boolean; fadeOut: boolean }>;
  stereo: boolean;
  /** Gain applied to the programme to reach the working level (dB; capped so it never passes −1 dBTP). */
  programmeGainDb: number;
  /** Gain applied to the voice bus to reach its level (dB). */
  voiceGainDb: number;
  loudness: { programme: Loudness; voice: Loudness; mix: Loudness };
}

function run(cmd: string, args: string[], what: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let err = "", out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => reject(new Error(`${what}: ${e.message}`)));
    p.on("close", (code) => (code === 0 ? resolve(out + err) : reject(new Error(`${what} failed: ${err.slice(-800)}`))));
  });
}
const ff = (args: string[], what: string) => run(FFMPEG(), ["-hide_banner", "-loglevel", "error", "-y", ...args], what);
const secs = (ms: number) => (ms / 1000).toFixed(3);
const lin = (db: number) => Math.pow(10, db / 20).toFixed(6);

/** Integrated loudness and true peak (EBU R128 meter). */
export async function measureLoudness(wav: string): Promise<Loudness> {
  const log = await run(FFMPEG(), ["-hide_banner", "-nostats", "-i", wav, "-af", "ebur128=peak=true", "-f", "null", "-"], "Loudness");
  const summary = log.slice(log.lastIndexOf("Summary:"));
  return {
    lufs: Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]),
    truePeakDb: Number(summary.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]),
  };
}

/** Which edges of a clip are harsh: already louder than the threshold within 5 ms of the cut. */
export function harshEdges(wav: Buffer, harshAboveDb: number): { start: boolean; end: boolean } {
  const { samples, sampleRate } = readPcm16Mono(wav);
  const n = Math.min(samples.length, Math.round(sampleRate * 0.005));
  const limit = 32768 * Math.pow(10, harshAboveDb / 20);
  const peak = (from: number, to: number) => { let p = 0; for (let i = from; i < to; i++) p = Math.max(p, Math.abs(samples[i])); return p; };
  return { start: peak(0, n) > limit, end: peak(samples.length - n, samples.length) > limit };
}

/** The ffmpeg filters for the voice bus, in chain order. */
export function voiceBusFilters(v: MixSettings["voice"]): string {
  return [
    `highpass=f=${v.highpassHz}:poles=2`,
    ...v.eq.map((b) => `equalizer=f=${b.hz}:t=o:w=${b.widthOct}:g=${b.db}`),
    `deesser=i=${v.deesser.intensity}:m=${v.deesser.maxReduction}:f=${v.deesser.freq}`,
    `acompressor=threshold=${lin(v.compressor.thresholdDb)}:ratio=${v.compressor.ratio}:attack=${v.compressor.attackMs}:release=${v.compressor.releaseMs}:knee=${Math.pow(10, v.compressor.kneeDb / 20).toFixed(3)}`,
  ].join(",");
}

/** The side-chain duck (threshold converted from dB to ffmpeg's linear scale). */
export function duckFilter(d: MixSettings["duck"]): string {
  return `sidechaincompress=threshold=${lin(d.thresholdDb)}:ratio=${d.ratio}:attack=${d.attackMs}:release=${d.releaseMs}`;
}

/** PCM WAV timestamps are sample counts at the stream's sample rate. Never
 * pad a short result here: that would hide a missing end of the programme. */
export async function verifyMixLength(file: string, durationMs: number): Promise<void> {
  const raw = await run(FFPROBE(), ["-v", "error", "-select_streams", "a:0",
    "-show_entries", "stream=sample_rate,time_base,duration_ts", "-of", "json", file], "Mix duration");
  const stream = JSON.parse(raw).streams?.[0];
  const expected = Math.round(durationMs * 48);
  if (stream?.time_base !== "1/48000" || Number(stream.sample_rate) !== 48000 || Number(stream.duration_ts) !== expected) {
    throw new Error(`Mix length mismatch: expected ${expected} samples at 48 kHz, got ${stream?.duration_ts ?? "unknown"} at ${stream?.sample_rate ?? "unknown"} Hz.`);
  }
}

/** Two-pass EBU R128 loudness normalisation to the delivery target. */
async function master(input: string, output: string, m: MixSettings["master"]) {
  const base = `loudnorm=I=${m.lufs}:TP=${m.truePeakDb}:LRA=${m.lra}`;
  const log = await run(FFMPEG(), ["-hide_banner", "-nostats", "-i", input, "-af", `${base}:print_format=json`, "-f", "null", "-"], "Loudness measurement");
  const j = JSON.parse(log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1));
  await ff(["-i", input, "-af",
    `${base}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`,
    ...WAV24, output], "Master");
}

/**
 * Builds the described mix.
 * @param programmeAudio the programme's audio (any format ffmpeg reads), from 0:00
 * @param durationMs     length of the output (the programme is cut or padded to it)
 * @param outDir         where the four output WAVs go (created if missing)
 * @param name           file-name prefix for the outputs
 */
export async function mixProgramme(opts: {
  programmeAudio: string;
  lines: MixLine[];
  durationMs: number;
  outDir: string;
  name?: string;
  settings?: MixSettings;
}): Promise<MixResult> {
  const s = opts.settings ?? MIX;
  const name = opts.name ?? "mix";
  mkdirSync(opts.outDir, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "aiad-mix-"));
  const trim = `atrim=end_sample=${Math.round(opts.durationMs * 48)}`;
  const files = {
    adRaw: join(opts.outDir, `${name}.ad-raw.wav`),
    ad: join(opts.outDir, `${name}.ad.wav`),
    programme: join(opts.outDir, `${name}.programme.wav`),
    mix: join(opts.outDir, `${name}.mix.wav`),
  };

  try {
    const channels = Number((await run(FFPROBE(), ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", opts.programmeAudio], "Probe")).trim());
    if (!(channels >= 1)) throw new Error("The programme has no audio track.");
    if (channels > 2) throw new Error(`The programme has ${channels} channels; the mix takes mono or stereo.`);
    const stereo = channels === 2;
    const layout = stereo ? "stereo|c0=c0|c1=c0" : "mono|c0=c0";

    // Programme, cut or padded to the output length, then staged to the working level.
    const progRaw = join(work, "programme-raw.wav");
    await ff(["-i", opts.programmeAudio, "-vn", "-af", `aresample=48000,apad,${trim}`, "-ar", "48000", "-c:a", "pcm_f32le", progRaw], "Programme");
    const progLoud = await measureLoudness(progRaw);
    const programmeGainDb = Number.isFinite(progLoud.lufs)
      ? Math.min(s.workingLufs - progLoud.lufs, -1 - progLoud.truePeakDb) : 0;
    const prog = join(work, "programme.wav");
    await ff(["-i", progRaw, "-af", `volume=${programmeGainDb.toFixed(2)}dB`, "-c:a", "pcm_f32le", prog], "Programme level");

    // 1. Voice clips: a short fade only on a harsh edge, then each placed at its time.
    const lines: MixResult["lines"] = [];
    const clips: string[] = [];
    for (let i = 0; i < opts.lines.length; i++) {
      const l = opts.lines[i];
      const { samples, sampleRate } = readPcm16Mono(l.wav);
      const lenMs = Math.round((samples.length / sampleRate) * 1000);
      const harsh = harshEdges(l.wav, s.clipFade.harshAboveDb);
      const clip = join(work, `line-${i}.wav`);
      writeFileSync(clip, l.wav);
      const fades = [
        harsh.start && `afade=t=in:d=${s.clipFade.ms / 1000}`,
        harsh.end && `afade=t=out:st=${secs(lenMs - s.clipFade.ms)}:d=${s.clipFade.ms / 1000}`,
      ].filter(Boolean);
      if (fades.length) {
        const faded = join(work, `line-${i}.faded.wav`);
        await ff(["-i", clip, "-af", fades.join(","), faded], "Clip fade");
        clips.push(faded);
      } else clips.push(clip);
      lines.push({ startMs: l.startMs, endMs: l.startMs + lenMs, fadeIn: harsh.start, fadeOut: harsh.end });
    }
    const place = join(work, "place.filter");
    writeFileSync(place, clips.length
      ? clips.map((_, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=mono,adelay=${lines[i].startMs}:all=1[l${i}]`).join(";") +
        `;${clips.map((_, i) => `[l${i}]`).join("")}amix=inputs=${clips.length}:normalize=0:dropout_transition=0,apad,${trim}[ad]`
      : `anullsrc=r=48000:cl=mono,${trim}[ad]`);
    await ff([...clips.flatMap((c) => ["-i", c]), filterComplexScriptFlag(), place, "-map", "[ad]", ...WAV24, files.adRaw], "Voice placement");

    // 2. Voice bus, then its level: the working level plus the voice offset.
    const busPre = join(work, "bus.wav");
    await ff(["-i", files.adRaw, "-af", voiceBusFilters(s.voice), "-c:a", "pcm_f32le", busPre], "Voice bus");
    const busLoud = await measureLoudness(busPre);
    const voiceGainDb = Number.isFinite(busLoud.lufs) ? s.workingLufs + s.voice.vsWorkingLu - busLoud.lufs : 0;
    await ff(["-i", busPre, "-af", `volume=${voiceGainDb.toFixed(2)}dB`, ...WAV24, files.ad], "Voice level");

    // 3. Programme: mid/side touch (stereo only), ducked by the voice bus.
    const duck = join(work, "duck.filter");
    // FFmpeg 7 can stop sidechaincompress early when the float programme
    // and 24-bit key arrive in different packet sizes. Match their blocks,
    // retaining the actual length of the last partial block on both inputs.
    const blocks = "asetnsamples=n=1024:p=0";
    writeFileSync(duck,
      `[0:a]${stereo ? `stereotools=mlev=${s.programme.midLevel}` : "anull"},${blocks}[prog];` +
      `[1:a]pan=${layout},${blocks}[key];[prog][key]${duckFilter(s.duck)}[out]`);
    await ff(["-i", prog, "-i", files.ad, filterComplexScriptFlag(), duck, "-map", "[out]", ...WAV24, files.programme], "Duck");

    await verifyMixLength(files.programme, opts.durationMs);

    // 4. Master: programme + centred voice, then loudness to the delivery level.
    const sum = join(work, "sum.wav"); // 32-bit float: the sum may pass 0 dBFS before mastering
    const sumFilter = join(work, "sum.filter");
    writeFileSync(sumFilter, `[1:a]pan=${layout}[vo];[0:a][vo]amix=inputs=2:normalize=0:duration=first[out]`);
    await ff(["-i", files.programme, "-i", files.ad, filterComplexScriptFlag(), sumFilter, "-map", "[out]", "-ar", "48000", "-c:a", "pcm_f32le", sum], "Sum");
    const pending = `${files.mix}.pending.wav`;
    try {
      await master(sum, pending, s.master);
      await verifyMixLength(pending, opts.durationMs);
      renameSync(pending, files.mix);
    } finally {
      rmSync(pending, { force: true });
    }

    return {
      files, lines, stereo, programmeGainDb, voiceGainDb,
      loudness: { programme: progLoud, voice: await measureLoudness(files.ad), mix: await measureLoudness(files.mix) },
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
