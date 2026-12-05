jest.mock("openai");
jest.mock("@anthropic-ai/sdk");

import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { draftEmptySlots, draftForSlot, DraftError, DraftStageError, explainStageFailure } from "../services/gap-describer";
import type { DescribeRequest, Describer } from "../services/describers";
import type { GapFrame } from "../services/frames";
import { approve } from "../services/readiness";

const fakeFrames = async (_src: string, startMs: number, endMs: number): Promise<GapFrame[]> => [
  { ms: startMs - 500, role: "before", jpeg: Buffer.from("a") },
  { ms: Math.round((startMs + endMs) / 2), role: "inside", jpeg: Buffer.from("b") },
  { ms: endMs + 500, role: "after", jpeg: Buffer.from("c") },
];

function fakeDescriber(reply: string) {
  const calls: DescribeRequest[] = [];
  const describer: Describer = {
    async describe(req) {
      calls.push(req);
      return { text: reply, provider: "openai", model: "gpt-4o", inputTokens: 1000, outputTokens: 20 };
    },
  };
  return { describer, calls };
}

const deps = (d: Describer) => ({ describer: d, resolveSource: async () => "local.mp4", grabFrames: fakeFrames });

async function newFile() {
  const file = await storage.createFile({
    filename: "t.mp4", originalName: "t.mp4", fileName: "t.mp4", size: 1, mimeType: "video/mp4",
    s3Key: "uploads/t.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: [
      { start: 0, end: 2, text: "Where were you?", speaker: "ANNA" },
      { start: 6, end: 8, text: "Out.", speaker: "BEN" },
    ],
    metadata: { duration: 12 },
  } as any);
  const rows = (await getOrCreateScript(file.id))!;
  const slots = rows.filter((r) => r.type === "ad");
  await approve(file.id, "cast"); // drafting needs an approved cast
  return { file, rows, slots };
}

describe("draftForSlot", () => {
  test("sends frames with labels, the dialogue around the gap, and the length limit", async () => {
    const { file, slots } = await newFile();
    const middle = slots.find((s) => s.startMs === 2000)!;
    const { describer, calls } = fakeDescriber("Ben drops his keys on the table.");
    const d = await draftForSlot(file.id, middle.id, deps(describer));

    expect(calls).toHaveLength(1);
    expect(calls[0].frames.map((f) => f.label)).toEqual([
      expect.stringContaining("BEFORE"),
      expect.stringContaining("inside the gap"),
      expect.stringContaining("AFTER"),
    ]);
    expect(calls[0].text).toContain("ANNA: Where were you?");
    expect(calls[0].text).toContain("BEN: Out.");
    expect(calls[0].system).toContain("Netflix");
    expect(calls[0].system).toContain("at most 57 characters"); // 4 s gap: (4000-200)*15/1000
    expect(d.text).toBe("Ben drops his keys on the table.");
    expect(d.fit.fits).toBe(true);
    expect(d.usage.costUsd).toBeCloseTo((1000 * 2.5 + 20 * 10) / 1e6);
  });

  test("returns a too-long draft unchanged, flagged as over", async () => {
    const { file, slots } = await newFile();
    const middle = slots.find((s) => s.startMs === 2000)!;
    const long = "Ben walks slowly through the crowded kitchen, drops his keys, and stares out of the window at the rain.";
    const d = await draftForSlot(file.id, middle.id, deps(fakeDescriber(long).describer));
    expect(d.text).toBe(long);
    expect(d.fit.fits).toBe(false);
    expect(d.fit.overBy).toBeGreaterThan(0);
  });

  test("refuses dialogue rows and unknown ids", async () => {
    const { file, rows } = await newFile();
    const dialog = rows.find((r) => r.type === "dialog")!;
    await expect(draftForSlot(file.id, dialog.id, deps(fakeDescriber("x").describer))).rejects.toBeInstanceOf(DraftError);
    await expect(draftForSlot(file.id, 999999, deps(fakeDescriber("x").describer))).rejects.toMatchObject({ status: 404 });
  });
});

describe("draftEmptySlots", () => {
  test("fills empty slots and never touches written ones", async () => {
    const { file, slots } = await newFile();
    const written = slots[0];
    await saveSegmentEdit(file.id, written.id, { description: "Anna waits by the door." });

    const { describer, calls } = fakeDescriber("A drafted line.");
    const result = await draftEmptySlots(file.id, deps(describer));

    expect(result.skippedWithText).toBe(1);
    expect(result.drafted).toBe(slots.length - 1);
    expect(calls).toHaveLength(slots.length - 1);
    const after = (await getOrCreateScript(file.id))!;
    expect(after.find((r) => r.id === written.id)!.description).toBe("Anna waits by the door.");
    expect(after.filter((r) => r.type === "ad" && r.id !== written.id).every((r) => r.description === "A drafted line.")).toBe(true);
  });

  test("one failing slot does not stop the rest", async () => {
    const { file, slots } = await newFile();
    let n = 0;
    const flaky: Describer = {
      async describe() {
        if (n++ === 0) throw new Error("network blip");
        return { text: "Fine.", provider: "anthropic", model: "claude-opus-5-5", inputTokens: 10, outputTokens: 2 };
      },
    };
    const result = await draftEmptySlots(file.id, deps(flaky));
    expect(result.failed).toHaveLength(1);
    expect(result.drafted).toBe(slots.length - 1);
  });

  test("one slot at a time (the editor's progress bar): only that slot, and never one with text", async () => {
    const { file, slots } = await newFile();
    await saveSegmentEdit(file.id, slots[1].id, { description: "Written by hand." });
    const { describer, calls } = fakeDescriber("Just this one.");
    const one = await draftEmptySlots(file.id, deps(describer), [slots[0].id]);
    expect(one).toMatchObject({ drafted: 1, skippedWithText: 0 });
    expect(calls).toHaveLength(1);
    const written = await draftEmptySlots(file.id, deps(describer), [slots[1].id]);
    expect(written).toMatchObject({ drafted: 0, skippedWithText: 1 });
    expect(calls).toHaveLength(1);
    const after = (await getOrCreateScript(file.id))!;
    expect(after.find((r) => r.id === slots[1].id)!.description).toBe("Written by hand.");
    expect(after.filter((r) => r.type === "ad" && r.description === "Just this one.")).toHaveLength(1);
  });
});

describe("when a draft fails, the writer is told which step", () => {
  test("names the storage, picture or AI step, without the raw error", async () => {
    const { file, slots } = await newFile();
    const slot = slots.find((s) => s.startMs === 2000)!;
    const ok = fakeDescriber("x").describer;
    const boom = (msg: string) => async () => { throw new Error(msg); };

    await expect(draftForSlot(file.id, slot.id, { ...deps(ok), resolveSource: boom("AccessDenied secret-bucket") }))
      .rejects.toMatchObject({ stage: "storage" });
    await expect(draftForSlot(file.id, slot.id, { ...deps(ok), grabFrames: boom("ffmpeg exited 1") }))
      .rejects.toMatchObject({ stage: "frames" });
    const bad: Describer = { describe: boom("401 invalid x-api-key") };
    const err = await draftForSlot(file.id, slot.id, deps(bad)).catch((e) => e);
    expect(err).toBeInstanceOf(DraftStageError);
    expect(err.stage).toBe("ai");
    expect(err.reason).toMatch(/refused the app's key/);
    expect(err.reason).not.toMatch(/x-api-key/);
  });

  test("gives a plain reason for common AI service problems", () => {
    expect(explainStageFailure("ai", new Error("Your credit balance is too low"))).toMatch(/out of credit/);
    expect(explainStageFailure("ai", new Error("529 overloaded_error"))).toMatch(/busy/);
    expect(explainStageFailure("ai", new Error("Request timed out."))).toMatch(/too long/);
    expect(explainStageFailure("ai", new Error("404 not_found_error model: claude-x"))).toMatch(/model/);
    expect(explainStageFailure("ai", new Error("weird"))).toMatch(/answered with an error/);
  });
});

describe("saving a description slot", () => {
  test("words sent as text are saved as the description", async () => {
    const { file, slots } = await newFile();
    const updated = await saveSegmentEdit(file.id, slots[0].id, { text: "A man bows his head, hands clasped." });
    expect(updated?.description).toBe("A man bows his head, hands clasped.");
  });
});
