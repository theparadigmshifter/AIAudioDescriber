/**
 * Turns a project's media into transcript lines.
 *
 * Production: Amazon Transcribe, reading the private S3 object directly (no
 * public link), with automatic language detection and speaker labels. Its
 * word timings are to the hundredth of a second (whisper-1's are whole
 * seconds). The result file and the job are deleted as soon as they are read.
 *
 * Development without a bucket: whisper-1 on the local copy, so the app still
 * works on a laptop. (whisper-1 is retired by OpenAI on 26 Feb 2027.)
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import {
  TranscribeClient,
  StartTranscriptionJobCommand,
  GetTranscriptionJobCommand,
  DeleteTranscriptionJobCommand,
  type MediaFormat,
} from "@aws-sdk/client-transcribe";
import { linesFromAmazonTranscribe, type AmazonTranscribeResult } from "@shared/amazon-transcribe";
import { lineConfidence } from "@shared/review";
import type { TranscriptLine } from "@shared/script";
import { bucketName, deleteFile, readText, s3Configured, uploadFile } from "./s3";
import { inS3, localMediaPath } from "./media-store";

export type TranscriptionEngine = "amazon-transcribe" | "whisper-1";

export interface TranscriptionOutcome {
  lines: TranscriptLine[];
  /** e.g. "en-US"; absent when unknown. */
  language?: string;
  engine: TranscriptionEngine;
}

/** File types Amazon Transcribe reads as they are. Others (MOV, AVI) get their sound extracted first. */
const TRANSCRIBE_FORMATS: Record<string, MediaFormat> = {
  ".mp3": "mp3",
  ".mp4": "mp4",
  ".m4a": "m4a",
  ".wav": "wav",
  ".flac": "flac",
  ".ogg": "ogg",
  ".webm": "webm",
  ".amr": "amr",
};

export const TRANSCRIBE_JOB = {
  /** How often to ask whether the job is done. */
  POLL_MS: 5000,
  /** Give up after this long (a 15-minute programme normally takes 2–5 minutes). */
  TIMEOUT_MS: 45 * 60 * 1000,
  /** Where the job's own files go; S3 deletes leftovers after a day. */
  PREFIX: "transcripts/",
  /** Speaker labels: Transcribe allows 2–30. */
  MAX_SPEAKERS: 10,
} as const;

/** The pieces that talk to the outside world, replaceable in tests. */
export interface TranscriptionDeps {
  send: (command: StartTranscriptionJobCommand | GetTranscriptionJobCommand | DeleteTranscriptionJobCommand) => Promise<any>;
  bucket: () => string;
  readText: (key: string) => Promise<string>;
  upload: (localPath: string, key: string, mime: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
  localCopy: (file: MediaRef) => Promise<string | null>;
  extractAudio: (input: string, output: string) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

export interface MediaRef {
  id: number;
  fileName: string | null;
  s3Key: string | null;
}

let client: TranscribeClient | null = null;
function transcribeClient(): TranscribeClient {
  client ??= new TranscribeClient({
    region: process.env.AWS_REGION || "us-east-1",
    ...(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
      ? { credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } }
      : {}),
  });
  return client;
}

/** Mono 16 kHz FLAC: lossless, small, and what speech recognition wants. */
export function extractAudioFlac(input: string, output: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = spawn(process.env.FFMPEG_PATH || "ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y", "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "flac", output,
    ]);
    let err = "";
    ff.stderr.on("data", (d) => (err += d));
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`Couldn't take the sound out of this video (ffmpeg: ${err.trim().slice(-300) || code})`))));
  });
}

const defaultDeps: TranscriptionDeps = {
  send: (command) => transcribeClient().send(command as any),
  bucket: bucketName,
  readText,
  upload: async (localPath, key, mime) => {
    await uploadFile(localPath, path.basename(localPath), mime, key);
  },
  remove: deleteFile,
  localCopy: localMediaPath,
  extractAudio: extractAudioFlac,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
};

/** A job name AWS accepts and that says which project it was for. */
export function jobNameFor(fileId: number, now: number): string {
  return `aiad-${fileId}-${now}`;
}

/**
 * Transcribes with Amazon Transcribe. `onProgress` gets 10–95 while it runs.
 * Always cleans up the job and its files in the bucket, also on failure.
 */
export async function transcribeWithAmazon(
  file: MediaRef,
  onProgress: (percent: number) => void = () => {},
  deps: TranscriptionDeps = defaultDeps,
): Promise<TranscriptionOutcome> {
  if (!inS3(file.s3Key)) throw new Error("This project's media isn't in the bucket, so Amazon Transcribe can't reach it.");
  const bucket = deps.bucket();
  const job = jobNameFor(file.id, deps.now());
  const outputKey = `${TRANSCRIBE_JOB.PREFIX}${job}.json`;
  const cleanup: string[] = [outputKey];
  let started = false;
  let tmpDir: string | null = null;

  try {
    let mediaKey = file.s3Key;
    let format = TRANSCRIBE_FORMATS[path.extname(file.s3Key).toLowerCase()];
    if (!format) {
      // MOV, AVI…: send only the sound, as FLAC.
      const local = await deps.localCopy(file);
      if (!local) throw new Error("The project's media file is missing.");
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aiad-transcribe-"));
      const flac = path.join(tmpDir, `${job}.flac`);
      await deps.extractAudio(local, flac);
      mediaKey = `${TRANSCRIBE_JOB.PREFIX}${job}.flac`;
      cleanup.push(mediaKey);
      await deps.upload(flac, mediaKey, "audio/flac");
      format = "flac";
    }
    onProgress(15);

    await deps.send(new StartTranscriptionJobCommand({
      TranscriptionJobName: job,
      Media: { MediaFileUri: `s3://${bucket}/${mediaKey}` },
      MediaFormat: format,
      IdentifyLanguage: true,
      Settings: { ShowSpeakerLabels: true, MaxSpeakerLabels: TRANSCRIBE_JOB.MAX_SPEAKERS },
      OutputBucketName: bucket,
      OutputKey: outputKey,
    }));
    started = true;

    const startedAt = deps.now();
    let language: string | undefined;
    for (;;) {
      await deps.sleep(TRANSCRIBE_JOB.POLL_MS);
      const res = await deps.send(new GetTranscriptionJobCommand({ TranscriptionJobName: job }));
      const tj = res?.TranscriptionJob ?? {};
      const status: string | undefined = tj.TranscriptionJobStatus;
      if (status === "COMPLETED") {
        language = tj.LanguageCode;
        break;
      }
      if (status === "FAILED") {
        throw new Error(`Amazon Transcribe couldn't transcribe this file: ${tj.FailureReason || "no reason given"}`);
      }
      const waited = deps.now() - startedAt;
      if (waited > TRANSCRIBE_JOB.TIMEOUT_MS) {
        throw new Error(`Amazon Transcribe didn't finish within ${Math.round(TRANSCRIBE_JOB.TIMEOUT_MS / 60000)} minutes.`);
      }
      // Creeps from 20 towards 90 (it can't know the real remaining time).
      onProgress(Math.min(90, 20 + Math.round(70 * (1 - Math.exp(-waited / 120000)))));
    }

    const result = JSON.parse(await deps.readText(outputKey)) as AmazonTranscribeResult;
    onProgress(95);
    return {
      lines: linesFromAmazonTranscribe(result),
      language: language ?? result.results?.language_code,
      engine: "amazon-transcribe",
    };
  } finally {
    // Best effort: S3's one-day rule removes anything missed here.
    await Promise.allSettled([
      ...cleanup.map((key) => deps.remove(key)),
      started ? deps.send(new DeleteTranscriptionJobCommand({ TranscriptionJobName: job })) : Promise.resolve(),
    ]);
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** Development only (no bucket): whisper-1 on the local copy. */
async function transcribeWithWhisperLocally(file: MediaRef): Promise<TranscriptionOutcome> {
  const local = await localMediaPath(file);
  if (!local) throw new Error("The project's media file is missing.");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aiad-whisper-"));
  try {
    const flac = path.join(tmpDir, "audio.flac");
    await extractAudioFlac(local, flac); // also keeps big videos under OpenAI's 25 MB limit
    const { transcribeWithWhisper } = await import("./openai");
    const res = await transcribeWithWhisper(flac);
    return {
      lines: (res.segments ?? [])
        .filter((s) => s.text.trim())
        .map((s) => ({ start: s.start, end: s.end, text: s.text.trim(), confidence: lineConfidence(s.avg_logprob, s.no_speech_prob) })),
      language: res.language,
      engine: "whisper-1",
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** Transcribes a project's media with the right engine for where it is stored. */
export async function transcribeMedia(file: MediaRef, onProgress?: (percent: number) => void): Promise<TranscriptionOutcome> {
  if (s3Configured() && inS3(file.s3Key)) return transcribeWithAmazon(file, onProgress);
  return transcribeWithWhisperLocally(file);
}
