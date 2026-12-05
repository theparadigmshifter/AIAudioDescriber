import { applyPronunciations, pronunciationsIn } from "@shared/pronunciation";

describe("pronunciations (audio only)", () => {
  const list = [
    { word: "bows", sayAs: "bose" },
    { word: "bows his head", sayAs: "bowz his head" },
    { word: "Grover", sayAs: "Grow-ver" },
  ];

  it("prefers the longer phrase, keeps capitals and whole words", () => {
    expect(applyPronunciations("Mike bows his head.", list)).toBe("Mike bowz his head.");
    expect(applyPronunciations("Bows his head, then ties two bows.", list)).toBe("Bowz his head, then ties two bose.");
    expect(applyPronunciations("Elbows on the table.", list)).toBe("Elbows on the table.");
    expect(applyPronunciations("Adam Grover smiles.", list)).toBe("Adam Grow-ver smiles.");
  });

  it("leaves text alone with no list", () => {
    expect(applyPronunciations("A man bows.", [])).toBe("A man bows.");
  });

  it("lists only the fixes a line really uses (longer phrase wins)", () => {
    expect(pronunciationsIn("Mike bows his head.", list).map((p) => p.word)).toEqual(["bows his head"]);
    expect(pronunciationsIn("Bows his head, then ties two bows.", list).map((p) => p.word)).toEqual(["bows", "bows his head"]);
    expect(pronunciationsIn("Elbows on the table.", list)).toEqual([]);
  });
});
