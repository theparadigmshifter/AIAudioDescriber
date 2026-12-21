import { storage } from "../storage";
import { getOrCreateScript } from "../services/script-store";
import { runTranscription, applyPendingScript, pendingScriptOf } from "../routes/library";

const clock = { clock: async () => ({ fps: 25, startTimecode: null, durationMs: 60000 }) };

const SRT = [
  "1", "10:00:10,000 --> 10:00:12,000", "BOB: Let's get a drone on Artemis please", "",
  "2", "10:00:20,000 --> 10:00:23,000", "ANN: I am not able to identify them sir", "",
].join("\n");

async function waitingProject() {
  const f = await storage.createFile({
    filename: "w.mp4", originalName: "w.mp4", fileName: "w.mp4", size: 1, mimeType: "video/mp4",
    s3Key: "uploads/w.mp4", s3Url: null, status: "transcribing", processingProgress: 5,
    metadata: { duration: 60, pendingScript: { text: SRT, name: "w.srt" } },
  } as any);
  return f.id;
}

describe("a script that arrives with the video and waits for its transcript", () => {
  it("is placed by its words once transcription finishes", async () => {
    const id = await waitingProject();
    await runTranscription(storage, id, async () => ({
      engine: "whisper-1", language: "en",
      lines: [
        { start: 5, end: 7, text: "get a drone on artemis please", speaker: "SPEAKER_1" },
        { start: 15, end: 18, text: "I'm not able to identify them sir", speaker: "SPEAKER_2" },
      ],
    }), clock);
    const f = (await storage.getFile(id))!;
    expect(pendingScriptOf(f)).toBeNull();
    expect(f.hasCustomTranscript).toBe(true);
    const dialog = (await getOrCreateScript(id))!.filter((r) => r.type === "dialog");
    expect(dialog.map((r) => r.speaker)).toEqual(["BOB", "ANN"]);
    expect(dialog[0].startMs).toBeGreaterThan(4500);
    expect(dialog[0].startMs).toBeLessThan(5500);
  });

  it("keeps waiting, with the reason, when it still can't be placed; a typed start then places it", async () => {
    const id = await waitingProject();
    await runTranscription(storage, id, async () => ({ engine: "whisper-1", language: "en", lines: [{ start: 1, end: 2, text: "something else entirely", speaker: "S1" }] }), clock);
    const waiting = pendingScriptOf((await storage.getFile(id))!);
    expect(waiting?.error).toMatch(/start/i);
    const out = await applyPendingScript(storage, id, "10:00:05:00", clock);
    expect(out).toMatchObject({ ok: true, lines: 2 });
    expect(pendingScriptOf((await storage.getFile(id))!)).toBeNull();
  });
});
