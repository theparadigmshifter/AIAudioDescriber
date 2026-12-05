jest.mock("openai");
jest.mock("@anthropic-ai/sdk");

import express from "express";
import type { AddressInfo } from "net";
import { castForPrompt, characterSheet, seedCharacters, validateCharacters, type Character } from "@shared/characters";
import { lineConfidence, scriptConfidence, REVIEW } from "@shared/review";
import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { getCharacters, saveCharacters } from "../services/character-store";
import { approve, getReadiness } from "../services/readiness";
import { draftEmptySlots, draftForSlot, buildPrompt } from "../services/gap-describer";
import { createWorkflowRoutes } from "../routes/workflow";
import type { Describer } from "../services/describers";

const describer: Describer = { describe: async () => ({ text: "x", provider: "anthropic", model: "m", inputTokens: 1, outputTokens: 1 }) };
const deps = { describer, resolveSource: async () => "v.mp4", grabFrames: async () => [] };

async function newFile(lines: Array<{ start: number; end: number; text: string; speaker?: string; confidence?: number }>) {
  const file = await storage.createFile({
    filename: "c.mp4", originalName: "c.mp4", fileName: "c.mp4", size: 1, mimeType: "video/mp4",
    s3Key: "uploads/c.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: lines, metadata: { duration: 20 },
  } as any);
  return { file, rows: (await getOrCreateScript(file.id))! };
}

const walter: Character = { id: "c1", name: "Walter", note: "bald, goatee, wire glasses", speakerLabel: "SPEAKER_1", nameFromMs: 5000 };

describe("cast list rules", () => {
  test("validation: names required, unique, and limits", () => {
    expect(validateCharacters([{ id: "a", name: " Ann ", note: "red coat" }])).toEqual({
      ok: true, characters: [{ id: "a", name: "Ann", note: "red coat", speakerLabel: null, nameFromMs: null }],
    });
    expect(validateCharacters([{ id: "a", name: "" }])).toMatchObject({ ok: false });
    expect(validateCharacters([{ id: "a", name: "Ann" }, { id: "b", name: "ann" }])).toMatchObject({ ok: false, error: expect.stringContaining("both called") });
    expect(validateCharacters([{ id: "a", name: "Ann", nameFromMs: -1 }])).toMatchObject({ ok: false });
    expect(validateCharacters("nope")).toMatchObject({ ok: false });
  });

  test("prompt: name withheld before it is introduced, used after; describe-then-name rule", () => {
    const early = castForPrompt([walter], 1000);
    expect(early).toContain("Not yet named");
    expect(early).toContain("do NOT use it yet");
    expect(early).toContain("bald, goatee");
    const later = castForPrompt([walter], 6000);
    expect(later).toContain("- Walter: bald, goatee, wire glasses");
    expect(later).toContain('"a bearded man, Jack"');
    expect(castForPrompt([], 0)).toBe("");
  });

  test("character sheet for the zip", () => {
    const sheet = characterSheet([walter], "Pilot");
    expect(sheet).toContain("Walter — bald, goatee, wire glasses (named from 0:05, transcript label SPEAKER_1)");
  });
});

describe("character bank", () => {
  test("starts from the speakers; renaming relabels dialogue, swaps don't merge, descriptions untouched", async () => {
    const { file, rows } = await newFile([
      { start: 0, end: 2, text: "Hi.", speaker: "SPEAKER_1" },
      { start: 6, end: 8, text: "Hey.", speaker: "SPEAKER_2" },
    ]);
    const slot = rows.find((r) => r.type === "ad")!;
    await saveSegmentEdit(file.id, slot.id, { description: "SPEAKER_1 waves." });

    const seeded = (await getCharacters(file.id))!;
    expect(seeded.map((c) => c.name)).toEqual(["SPEAKER_1", "SPEAKER_2"]);
    expect(seedCharacters(rows)).toHaveLength(2);

    // Name them, then swap the names: lines must follow their character.
    let r = await saveCharacters(file.id, [{ ...seeded[0], name: "Ann" }, { ...seeded[1], name: "Bea" }]);
    expect(r).toMatchObject({ ok: true, relabelledLines: 2 });
    r = await saveCharacters(file.id, [{ ...seeded[0], name: "Bea" }, { ...seeded[1], name: "Ann" }]);
    expect(r).toMatchObject({ ok: true, relabelledLines: 2 });
    const after = (await getOrCreateScript(file.id))!;
    expect(after.filter((x) => x.type === "dialog").map((x) => x.speaker)).toEqual(["Bea", "Ann"]);
    expect(after.find((x) => x.id === slot.id)!.description).toBe("SPEAKER_1 waves.");
  });

  test("the drafting prompt carries the cast", async () => {
    const { rows } = await newFile([{ start: 6, end: 8, text: "Hey.", speaker: "Walter" }]);
    const slot = rows.find((r) => r.type === "ad")!; // 0–6 s, before Walter is named at 5 s
    const { system } = buildPrompt(rows, slot, 6, "general", [walter]);
    expect(system).toContain("CAST, confirmed by the writer");
    expect(system).toContain("Not yet named");
  });
});

describe("approvals before AI drafting", () => {
  test("Whisper confidence: word certainty × speech certainty", () => {
    expect(lineConfidence(Math.log(0.9), 0.1)).toBe(0.81);
    expect(lineConfidence(undefined, 0.1)).toBeNull();
  });

  test("cast must be approved; editing the cast withdraws approval", async () => {
    const { file } = await newFile([{ start: 0, end: 2, text: "Hi.", speaker: "S1" }]);
    await expect(draftEmptySlots(file.id, deps)).rejects.toMatchObject({ status: 409 });
    const slot = (await getOrCreateScript(file.id))!.find((r) => r.type === "ad")!;
    await expect(draftForSlot(file.id, slot.id, deps)).rejects.toMatchObject({ status: 409 });

    await approve(file.id, "cast");
    expect((await getReadiness(file.id))!.ready).toBe(true);

    const cast = (await getCharacters(file.id))!;
    const r = await saveCharacters(file.id, [{ ...cast[0], note: "tall" }]);
    expect(r).toMatchObject({ ok: true, approvalWithdrawn: true });
    expect((await getReadiness(file.id))!.cast.approved).toBe(false);
    // Saving the same list again does not withdraw anything.
    await approve(file.id, "cast");
    expect(await saveCharacters(file.id, (await getCharacters(file.id))!)).toMatchObject({ approvalWithdrawn: false });
  });

  test("confident transcript: no script approval needed", async () => {
    const { file } = await newFile([{ start: 0, end: 2, text: "Hi.", confidence: 0.95 }]);
    await approve(file.id, "cast");
    const r = (await getReadiness(file.id))!;
    expect(r.script).toMatchObject({ score: 0.95, needsApproval: false });
    expect(r.ready).toBe(true);
  });

  test("low-confidence transcript: script approval required, weak lines flagged; a corrected line counts as checked", async () => {
    const { file, rows } = await newFile([
      { start: 0, end: 4, text: "Hi there.", confidence: 0.9 },
      { start: 10, end: 14, text: "Mumble mumble.", confidence: 0.4 },
    ]);
    await approve(file.id, "cast");
    let r = (await getReadiness(file.id))!;
    expect(r.script.score).toBeCloseTo(0.65, 2);
    expect(r.script.score! < REVIEW.SCRIPT_CONFIDENCE_MIN).toBe(true);
    expect(r.script.lowLines).toHaveLength(1);
    expect(r.ready).toBe(false);
    expect(r.blockers[0]).toContain("65%");

    // Correcting the weak line removes it from the machine-guess average.
    const weak = rows.find((x) => x.originalText === "Mumble mumble.")!;
    await saveSegmentEdit(file.id, weak.id, { text: "Come with me." });
    r = (await getReadiness(file.id))!;
    expect(r.script).toMatchObject({ score: 0.9, needsApproval: false, lowLines: [] });
    expect(r.ready).toBe(true);
  });

  test("approving the script unblocks a low-confidence project", async () => {
    const { file } = await newFile([{ start: 0, end: 4, text: "Hm.", confidence: 0.3 }]);
    await approve(file.id, "cast");
    expect((await getReadiness(file.id))!.ready).toBe(false);
    await approve(file.id, "script");
    expect((await getReadiness(file.id))!.ready).toBe(true);
  });
});

describe("routes", () => {
  let base = "";
  let server: ReturnType<express.Express["listen"]>;
  beforeAll(() => {
    const app = express();
    app.use(express.json());
    app.use("/api", createWorkflowRoutes(storage));
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server.close());
  const call = (method: string, path: string, body?: unknown) =>
    fetch(base + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  test("characters, approval and the 409 on generate", async () => {
    const { file } = await newFile([{ start: 0, end: 2, text: "Hi.", speaker: "S1" }]);
    const list = await (await call("GET", `/files/${file.id}/characters`)).json();
    expect(list.characters).toHaveLength(1);
    expect((await call("PUT", `/files/${file.id}/characters`, { characters: [{ id: "x", name: "" }] })).status).toBe(400);

    const gen = await call("POST", `/script/${file.id}/generate-ad`);
    expect(gen.status).toBe(409);
    expect((await gen.json()).blockers[0]).toContain("Approve the cast");

    expect((await call("POST", `/files/${file.id}/approve/everything`)).status).toBe(400);
    const ok = await (await call("POST", `/files/${file.id}/approve/cast`)).json();
    expect(ok.readiness.ready).toBe(true);
    expect((await call("GET", `/files/99999/readiness`)).status).toBe(404);
  });
});
