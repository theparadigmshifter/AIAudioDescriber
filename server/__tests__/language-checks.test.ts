import { findIdentityFirst, findPassiveWithAgent, findPastTense, findStrongLanguage, findWeakVerbs } from "../services/language-checks";

describe("findPastTense", () => {
  test("ignores ordinary description words that end in -ed or contain 'ran'", () => {
    const text =
      "A red bed sits in a sacred, crowded room. A hundred bearded men, tired and named, stand by a curved, pointed shed. " +
      "An orange, grand, strange brand of random France.";
    expect(findPastTense(text)).toEqual([]);
  });
  test("ignores adjectives and directions that look like verbs", () => {
    expect(findPastTense("She is dressed in red, covered in paint, and turns left under a lit lamp.")).toEqual([]);
  });
  test("finds real past tense and suggests the present", () => {
    expect(findPastTense("He walked in and ran. She was angry. He walked again.")).toEqual([
      { word: "walked", suggestion: "walks" },
      { word: "ran", suggestion: "runs" },
      { word: "was", suggestion: "is" },
    ]);
  });
  test("present-tense description is clean", () => {
    expect(findPastTense("Maria walks to the window and opens it.")).toEqual([]);
  });
});

describe("findPassiveWithAgent", () => {
  test("flags passive with a named agent", () => {
    expect(findPassiveWithAgent("The door is opened by Tom.")).toBe("is opened by");
    expect(findPassiveWithAgent("The letters were written by her mother.")).toBe("were written by");
  });
  test("does not flag states", () => {
    expect(findPassiveWithAgent("The door is closed. She is dressed in red.")).toBeNull();
  });
});

describe("findStrongLanguage", () => {
  test("matches whole words only", () => {
    expect(findStrongLanguage("Hello from the shell; she passes a glass to the class in Scunthorpe.")).toEqual([]);
  });
  test("finds the words themselves", () => {
    expect(findStrongLanguage("His shirt reads 'Hell yeah'. Damn.")).toEqual(["hell", "damn"]);
  });
});

describe("findWeakVerbs", () => {
  test("suggests a stronger verb", () => {
    expect(findWeakVerbs("He walks quickly to the car.")).toEqual([{ phrase: "walks quickly", suggestion: "strides" }]);
  });
});

describe("findIdentityFirst", () => {
  test("flags identity-first phrases", () => {
    expect(findIdentityFirst("A blind man waits.")).toBe("blind man");
  });
  test("does not flag unrelated uses", () => {
    expect(findIdentityFirst("She checks the blind spot and lowers the window blind.")).toBeNull();
  });
});
