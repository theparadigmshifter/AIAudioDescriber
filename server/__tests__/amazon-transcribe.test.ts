import { linesFromAmazonTranscribe, speakerName, TRANSCRIPT_SPLIT } from "@shared/amazon-transcribe";
import {
  transcribeWithAmazon,
  jobNameFor,
  TRANSCRIBE_JOB,
  type TranscriptionDeps,
} from "../services/transcription";
import { runTranscription } from "../routes/library";
import { MemStorage } from "../storage";

const word = (content: string, start: number, end: number, speaker = "spk_0", confidence = "0.99") => ({
  type: "pronunciation",
  start_time: String(start),
  end_time: String(end),
  speaker_label: speaker,
  alternatives: [{ content, confidence }],
});
const punct = (content: string) => ({ type: "punctuation", alternatives: [{ content, confidence: "0.0" }] });

describe("Amazon Transcribe result -> transcript lines", () => {
  it("keeps exact times (to the millisecond), the words unchanged, and names speakers from 1", () => {
    const lines = linesFromAmazonTranscribe({
      results: {
        items: [
          word("Hello", 0.519, 0.88), punct(","), word("Proog", 0.89, 1.31, "spk_0", "0.62"), punct("."),
          word("Wait", 1.8, 2.05, "spk_1"), punct("!"),
        ],
      },
    });
    expect(lines).toEqual([
      { start: 0.519, end: 1.31, text: "Hello, Proog.", speaker: "SPEAKER_1", confidence: 0.81 },
      { start: 1.8, end: 2.05, text: "Wait!", speaker: "SPEAKER_2", confidence: 0.99 },
    ]);
  });

  it("starts a new line at a long pause, even mid-sentence (every gap can hold a description)", () => {
    const pause = TRANSCRIPT_SPLIT.PAUSE_MS / 1000;
    const lines = linesFromAmazonTranscribe({
      results: { items: [word("and", 1, 1.2), word("then", 1.2 + pause, 1.5 + pause)] },
    });
    expect(lines.map((l) => l.text)).toEqual(["and", "then"]);
  });

  it("splits after a full stop with a short breath, but not after a comma", () => {
    const breath = TRANSCRIPT_SPLIT.SENTENCE_PAUSE_MS / 1000;
    const lines = linesFromAmazonTranscribe({
      results: {
        items: [
          word("One", 0, 0.3), punct(","), word("two", 0.3 + breath, 0.9), punct("."),
          word("Three", 0.9 + breath, 1.4),
        ],
      },
    });
    expect(lines.map((l) => l.text)).toEqual(["One, two.", "Three"]);
  });

  it("breaks a very long run at punctuation", () => {
    const items = [];
    for (let i = 0; i < 30; i++) {
      items.push(word(`w${i}`, i * 0.5, i * 0.5 + 0.4));
      if (i % 5 === 4) items.push(punct(","));
    }
    const lines = linesFromAmazonTranscribe({ results: { items } });
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(((l.end ?? 0) - l.start) * 1000).toBeLessThan(TRANSCRIPT_SPLIT.LONG_LINE_MS + 3000);
    expect(lines.map((l) => l.text).join(" ")).toBe(items.filter((i) => i.type === "pronunciation").map((i) => i.alternatives[0].content).join(" ").replace(/(w4|w9|w14|w19|w24|w29)\b/g, "$1,"));
  });

  it("handles no speech and missing speaker labels", () => {
    expect(linesFromAmazonTranscribe({})).toEqual([]);
    expect(linesFromAmazonTranscribe({ results: { items: [] } })).toEqual([]);
    const [line] = linesFromAmazonTranscribe({
      results: { items: [{ type: "pronunciation", start_time: "2", end_time: "2.5", alternatives: [{ content: "hi" }] }] },
    });
    expect(line).toEqual({ start: 2, end: 2.5, text: "hi", confidence: null });
    expect(speakerName("spk_9")).toBe("SPEAKER_10");
    expect(speakerName("other")).toBeUndefined();
  });
});

/** A fake AWS: records what was asked, answers Get with the given statuses in turn. */
function fakeDeps(statuses: Array<Record<string, unknown>>, output: unknown = { results: { items: [word("Hi", 1, 1.4)], language_code: "en-US" } }) {
  const sent: Array<{ name: string; input: any }> = [];
  const removed: string[] = [];
  const uploaded: string[] = [];
  let t = 1_700_000_000_000;
  const deps: TranscriptionDeps = {
    send: async (command: any) => {
      const name = command.constructor.name;
      sent.push({ name, input: command.input });
      if (name === "GetTranscriptionJobCommand") return { TranscriptionJob: statuses.shift() ?? { TranscriptionJobStatus: "IN_PROGRESS" } };
      return {};
    },
    bucket: () => "test-bucket",
    readText: async () => JSON.stringify(output),
    upload: async (_p, key) => void uploaded.push(key),
    remove: async (key) => void removed.push(key),
    localCopy: async () => "/tmp/does-not-matter.mov",
    extractAudio: async () => {},
    sleep: async (ms) => void (t += ms),
    now: () => t,
  };
  return { deps, sent, removed, uploaded };
}

describe("transcribeWithAmazon", () => {
  const mp4 = { id: 7, fileName: "clip.mp4", s3Key: "uploads/abc.mp4" };

  it("reads the private object directly, detects the language, labels speakers, then cleans up", async () => {
    const { deps, sent, removed } = fakeDeps([
      { TranscriptionJobStatus: "IN_PROGRESS" },
      { TranscriptionJobStatus: "COMPLETED", LanguageCode: "en-GB" },
    ]);
    const progress: number[] = [];
    const out = await transcribeWithAmazon(mp4, (p) => progress.push(p), deps);

    expect(out).toEqual({ engine: "amazon-transcribe", language: "en-GB", lines: [{ start: 1, end: 1.4, text: "Hi", speaker: "SPEAKER_1", confidence: 0.99 }] });
    const start = sent.find((s) => s.name === "StartTranscriptionJobCommand")!.input;
    const job = jobNameFor(7, 1_700_000_000_000);
    expect(start).toEqual({
      TranscriptionJobName: job,
      Media: { MediaFileUri: "s3://test-bucket/uploads/abc.mp4" },
      MediaFormat: "mp4",
      IdentifyLanguage: true,
      Settings: { ShowSpeakerLabels: true, MaxSpeakerLabels: TRANSCRIBE_JOB.MAX_SPEAKERS },
      OutputBucketName: "test-bucket",
      OutputKey: `transcripts/${job}.json`,
    });
    expect(removed).toEqual([`transcripts/${job}.json`]); // never the upload itself
    expect(sent.at(-1)!.name).toBe("DeleteTranscriptionJobCommand");
    expect(progress.length).toBeGreaterThan(1);
    expect(Math.max(...progress)).toBeLessThanOrEqual(95);
  });

  it("sends only the sound, as FLAC, for formats Transcribe can't read (MOV), and deletes it after", async () => {
    const { deps, sent, removed, uploaded } = fakeDeps([{ TranscriptionJobStatus: "COMPLETED" }]);
    await transcribeWithAmazon({ id: 8, fileName: "c.mov", s3Key: "uploads/x.MOV" }, undefined, deps);
    const start = sent.find((s) => s.name === "StartTranscriptionJobCommand")!.input;
    expect(start.MediaFormat).toBe("flac");
    expect(start.Media.MediaFileUri).toMatch(/^s3:\/\/test-bucket\/transcripts\/aiad-8-\d+\.flac$/);
    expect(uploaded).toHaveLength(1);
    expect(removed).toEqual(expect.arrayContaining(uploaded));
  });

  it("reports Amazon's reason when the job fails, and still cleans up", async () => {
    const { deps, sent, removed } = fakeDeps([{ TranscriptionJobStatus: "FAILED", FailureReason: "Unsupported audio" }]);
    await expect(transcribeWithAmazon(mp4, undefined, deps)).rejects.toThrow(/Unsupported audio/);
    expect(removed).toHaveLength(1);
    expect(sent.at(-1)!.name).toBe("DeleteTranscriptionJobCommand");
  });

  it("gives up after the time limit", async () => {
    const { deps, sent } = fakeDeps([]); // forever IN_PROGRESS
    await expect(transcribeWithAmazon(mp4, undefined, deps)).rejects.toThrow(/didn't finish/);
    expect(sent.at(-1)!.name).toBe("DeleteTranscriptionJobCommand");
  });

  it("refuses media that isn't in the bucket", async () => {
    const { deps, sent } = fakeDeps([]);
    await expect(transcribeWithAmazon({ id: 1, fileName: "a.mp4", s3Key: "local/a.mp4" }, undefined, deps)).rejects.toThrow(/isn't in the bucket/);
    expect(sent).toHaveLength(0);
  });
});

describe("runTranscription (the library's Transcribe step)", () => {
  async function project() {
    const storage = new MemStorage();
    const f = await storage.createFile({
      filename: "clip.mp4", originalName: "clip.mp4", fileName: "clip.mp4", size: 1, mimeType: "video/mp4",
      s3Key: "uploads/clip.mp4", status: "transcribing", metadata: { duration: 90, transcribeError: "old" },
    } as any);
    return { storage, id: f.id };
  }

  it("saves the engine's lines unchanged, with language and engine noted", async () => {
    const { storage, id } = await project();
    const lines = [{ start: 1.23, end: 2.5, text: "Exactly as heard", speaker: "SPEAKER_1", confidence: 0.9 }];
    await runTranscription(storage, id, async () => ({ lines, language: "en-US", engine: "amazon-transcribe" }));
    const f = await storage.getFile(id);
    expect(f!.status).toBe("transcribed");
    expect(f!.transcript).toEqual(lines);
    expect(f!.metadata).toMatchObject({ duration: 90, transcribedWith: "amazon-transcribe", language: "en-US" });
    expect((f!.metadata as any).transcribeError).toBeUndefined();
  });

  it("marks the project failed with a plain message", async () => {
    const { storage, id } = await project();
    await runTranscription(storage, id, async () => {
      throw new Error("Amazon Transcribe couldn't transcribe this file: Unsupported audio");
    });
    const f = await storage.getFile(id);
    expect(f!.status).toBe("failed");
    expect((f!.metadata as any).transcribeError).toMatch(/Unsupported audio/);
    expect((f!.metadata as any).duration).toBe(90);
  });
});
