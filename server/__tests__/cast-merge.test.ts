import { storage } from "../storage";
import { getOrCreateScript, saveSegmentEdit } from "../services/script-store";
import { getCharacters, saveCharacters, lineCounts, descriptionsBeforeCast, keepDescription } from "../services/character-store";
import { approve, getReadiness } from "../services/readiness";

const tick = () => new Promise((r) => setTimeout(r, 15));

/** Three speakers, where SPEAKER_3 is really SPEAKER_1 (Transcribe split one voice in two). */
async function project() {
  const file = await storage.createFile({
    filename: "m.mp4", originalName: "m.mp4", fileName: "m.mp4", size: 1, mimeType: "video/mp4",
    s3Key: "uploads/m.mp4", s3Url: null, status: "transcribed", processingProgress: 100,
    transcript: [
      { start: 0, end: 3, text: "Morning.", speaker: "SPEAKER_1" },
      { start: 10, end: 13, text: "Is it?", speaker: "SPEAKER_2" },
      { start: 20, end: 23, text: "It is.", speaker: "SPEAKER_3" },
      { start: 30, end: 33, text: "Fine.", speaker: "SPEAKER_1" },
    ],
    metadata: { duration: 60 },
  } as any);
  await getOrCreateScript(file.id);
  const cast = (await getCharacters(file.id))!;
  const by = (label: string) => cast.find((c) => c.speakerLabel === label || c.name === label)!;
  return { id: file.id, cast, by };
}

describe("merging cast members", () => {
  it("counts each person's lines", async () => {
    const { id, by } = await project();
    const counts = (await lineCounts(id))!;
    expect(counts[by("SPEAKER_1").id]).toBe(2);
    expect(counts[by("SPEAKER_3").id]).toBe(1);
  });

  it("merging moves the lines over and leaves one card", async () => {
    const { id, cast, by } = await project();
    const keep = { ...by("SPEAKER_1"), name: "Walt" };
    const rest = cast.filter((c) => c.id !== keep.id && c.id !== by("SPEAKER_3").id);
    const out = await saveCharacters(id, [keep, ...rest], [{ from: by("SPEAKER_3").id, into: keep.id }]);
    expect(out).toMatchObject({ ok: true, merged: 1, relabelledLines: 3 });
    const rows = (await getOrCreateScript(id))!.filter((r) => r.type === "dialog");
    expect(rows.map((r) => r.speaker)).toEqual(["Walt", "SPEAKER_2", "Walt", "Walt"]);
    // The dialogue words themselves are untouched.
    expect(rows.map((r) => r.originalText)).toEqual(["Morning.", "Is it?", "It is.", "Fine."]);
    expect((await getCharacters(id))!.map((c) => c.id)).not.toContain(by("SPEAKER_3").id);
    expect((await lineCounts(id))![keep.id]).toBe(3);
  });

  it("refuses merges that don't add up, and two cards with the same name", async () => {
    const { id, cast, by } = await project();
    const a = by("SPEAKER_1").id, c = by("SPEAKER_3").id;
    // merged but still in the list
    expect(await saveCharacters(id, cast, [{ from: c, into: a }])).toMatchObject({ ok: false, status: 400 });
    // merged into someone who isn't in the list
    expect(await saveCharacters(id, cast.filter((x) => x.id !== c && x.id !== a), [{ from: c, into: a }])).toMatchObject({ ok: false, status: 400 });
    // an unknown character
    expect(await saveCharacters(id, cast, [{ from: "nobody", into: a }])).toMatchObject({ ok: false, status: 400 });
    expect(await saveCharacters(id, cast, "nope")).toMatchObject({ ok: false, status: 400 });
    // renaming onto an existing name without merging: still an error, nothing changes
    const clash = cast.map((x) => (x.id === c ? { ...x, name: by("SPEAKER_1").name.toLowerCase() } : x));
    expect(await saveCharacters(id, clash)).toMatchObject({ ok: false, status: 400 });
    expect((await getCharacters(id))!).toHaveLength(3);
  });
});

describe("descriptions written before the cast changed", () => {
  it("are listed after a cast change, and Keep doesn't change a word", async () => {
    const { id, cast, by } = await project();
    const ad = (await getOrCreateScript(id))!.filter((r) => r.type === "ad");
    expect(ad.length).toBeGreaterThan(1);
    await saveSegmentEdit(id, ad[0].id, { description: "SPEAKER_1 opens the door." });
    await saveSegmentEdit(id, ad[1].id, { description: "A gull lands." });
    expect(await descriptionsBeforeCast(id)).toEqual([]); // no cast change yet

    await tick();
    await approve(id, "cast");
    const renamed = cast.map((c) => (c.id === by("SPEAKER_1").id ? { ...c, name: "Walt" } : c));
    expect(await saveCharacters(id, renamed)).toMatchObject({ ok: true, approvalWithdrawn: true });
    expect((await getReadiness(id))!.cast.approved).toBe(false);

    const waiting = (await descriptionsBeforeCast(id))!;
    expect(waiting.map((w) => w.id).sort()).toEqual([ad[0].id, ad[1].id].sort());
    // Nothing was rewritten: the old name stays in the text until the writer chooses.
    expect(waiting.find((w) => w.id === ad[0].id)!.description).toBe("SPEAKER_1 opens the door.");

    await tick();
    expect(await keepDescription(id, ad[1].id)).toBe(true);
    const after = (await getOrCreateScript(id))!.find((r) => r.id === ad[1].id)!;
    expect(after.description).toBe("A gull lands.");
    expect((await descriptionsBeforeCast(id))!.map((w) => w.id)).toEqual([ad[0].id]);

    // Only this project's descriptions, and only descriptions.
    const dialog = (await getOrCreateScript(id))!.find((r) => r.type === "dialog")!;
    expect(await keepDescription(id, dialog.id)).toBe(false);
    expect(await keepDescription(id + 999999, ad[0].id)).toBe(false);
  });

  it("a picture choice alone isn't a cast change", async () => {
    const { id, cast } = await project();
    const ad = (await getOrCreateScript(id))!.find((r) => r.type === "ad")!;
    await saveSegmentEdit(id, ad.id, { description: "Rain." });
    await tick();
    await saveCharacters(id, cast.map((c) => ({ ...c, pictureMs: 1000 })));
    expect(await descriptionsBeforeCast(id)).toEqual([]);
  });
});
