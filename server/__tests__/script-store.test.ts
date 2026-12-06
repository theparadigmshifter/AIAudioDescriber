import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";

async function newFile(transcript: unknown, duration = 20) {
  return storage.createFile({
    filename: "test.mp4",
    originalName: "test.mp4",
    size: 1,
    mimeType: "video/mp4",
    s3Key: "k",
    transcript,
    metadata: { duration },
  } as any);
}

const transcript = [
  { start: 1.25, end: 3.5, text: "Hi.", speaker: "A" },
  { start: 6.75, end: 8, text: "Bye.", speaker: "B" },
];

test("a script is built once, keeps millisecond times, and saved text survives a reload", async () => {
  const file = await newFile(transcript);
  const first = (await getOrCreateScript(file.id))!;
  expect(first.map((r) => [r.type, r.startMs, r.endMs])).toEqual([
    ["ad", 500, 1250],
    ["dialog", 1250, 3500],
    ["ad", 3500, 6750],
    ["dialog", 6750, 8000],
    ["ad", 8000, 20000],
  ]);

  const slot = first[2];
  await saveSegmentEdit(file.id, slot.id, { description: "  She waves, twice.  " });
  const again = (await getOrCreateScript(file.id))!;
  expect(again.map((r) => r.id)).toEqual(first.map((r) => r.id)); // not rebuilt
  expect(again[2].description).toBe("  She waves, twice.  "); // stored exactly as written
});

test("an edit cannot reach a segment of another file", async () => {
  const a = await newFile(transcript);
  const b = await newFile(transcript);
  const rowOfA = (await getOrCreateScript(a.id))![0];
  expect(await saveSegmentEdit(b.id, rowOfA.id, { description: "x" })).toBeNull();
});

test("a new transcript rebuilds an untouched script", async () => {
  const file = await newFile(transcript);
  await getOrCreateScript(file.id);
  await storage.updateFile(file.id, { transcript: [{ start: 2, end: 4, text: "New." }] });
  const rows = (await getOrCreateScript(file.id))!;
  expect(rows.filter((r) => r.type === "dialog").map((r) => r.originalText)).toEqual(["New."]);
});

test("a new transcript never wipes written descriptions", async () => {
  const file = await newFile(transcript);
  const rows = (await getOrCreateScript(file.id))!;
  await saveSegmentEdit(file.id, rows[0].id, { description: "Rain on a window." });
  await storage.updateFile(file.id, { transcript: [{ start: 2, end: 4, text: "New." }] });
  const after = (await getOrCreateScript(file.id))!;
  expect(after[0].description).toBe("Rain on a window.");
});

test("no transcript yet: nothing is saved", async () => {
  const file = await newFile(null);
  expect(await getOrCreateScript(file.id)).toEqual([]);
  expect(await storage.getScriptSegments(file.id)).toEqual([]);
});
