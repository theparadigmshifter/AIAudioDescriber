import { AudioDescriptionValidator } from "../services/ad-validation";
import { NetflixADValidator, NETFLIX_AD_STANDARDS } from "../services/netflix-ad-standards";

const gap = (duration: number) => ({ startTime: 0, endTime: duration, duration, type: "natural" as const });
const ad = (text: string, duration = 5) => ({ text, startTime: 0, endTime: duration, duration, characterCount: text.length });

describe("AudioDescriptionValidator", () => {
  const v = new AudioDescriptionValidator();

  test("a clean present-tense line with -ed adjectives passes with no warnings", () => {
    const r = v.validateSingle(ad("A tired man in a red coat sits on a bed."), gap(5));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  test("past tense is a warning naming the word", () => {
    const r = v.validateSingle(ad("She walked to the door."), gap(5));
    expect(r.warnings.join(" ")).toContain('"walked"');
  });

  test("strong language is only a note for general content", () => {
    const r = v.validateSingle(ad("A sign reads: Hell's Kitchen."), gap(5));
    expect(r.errors).toEqual([]);
    expect(r.suggestions.join(" ")).toContain("strong language");
  });

  test("strong language is an error for children's content", () => {
    const r = v.validateSingle(ad("A sign reads: Hell's Kitchen."), gap(5), { allDescriptions: [], dialogueSegments: [], audience: "children" });
    expect(r.errors.join(" ")).toContain("strong language");
  });

  test("words containing strong language are not flagged", () => {
    const r = v.validateSingle(ad("Hello. She hands a glass to the class."), gap(5));
    expect(r.suggestions.join(" ")).not.toContain("strong language");
  });

  test("auto-fixes are proposals: original kept, no ellipsis, fits the gap", () => {
    const text = "She walked slowly across the crowded room toward the window overlooking the harbour.";
    const [p] = v.autoFixDescriptions([ad(text, 3)], [gap(3)]);
    expect(p.original).toBe(text);
    expect(p.fixed).not.toContain("...");
    expect(p.fixed.length).toBeLessThanOrEqual(42);
    expect(p.fixed.startsWith("She walks")).toBe(true);
    expect(p.changes.length).toBeGreaterThan(0);
  });
});

describe("NetflixADValidator.validateCharacterDescription", () => {
  const check = (t: string) => NetflixADValidator.validateCharacterDescription(t, NETFLIX_AD_STANDARDS);

  test("'grand', 'orange' and 'random' are not past tense", () => {
    const r = check("A grand orange house stands at a random corner.");
    expect(r.suggestions).toEqual([]);
    expect(r.complianceScore).toBe(100);
  });

  test("real past tense gets a suggestion", () => {
    expect(check("He ran to the car.").suggestions.join(" ")).toContain('"runs" instead of "ran"');
  });

  test("identity-first language is an issue", () => {
    expect(check("A blind woman waits.").isValid).toBe(false);
  });
});
