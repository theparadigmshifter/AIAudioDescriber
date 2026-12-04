import { AD_TIMING } from "../constants";
import {
  availableSeconds,
  maxCharsForGap,
  approxWordsForChars,
  countChars,
  estimateSpeakingSeconds,
  checkFit,
  isUsableGap,
  promptLengthLimit,
  trimToFit,
} from "../timing";

describe("the timing constants", () => {
  test("hold the decided values", () => {
    expect(AD_TIMING.CHARS_PER_SECOND).toBe(15);
    expect(AD_TIMING.BUFFER_SECONDS).toBe(0.2);
    expect(AD_TIMING.MIN_GAP_SECONDS).toBe(0.5);
  });
});

describe("isUsableGap", () => {
  test("rejects gaps shorter than the minimum", () => {
    expect(isUsableGap(0.49)).toBe(false);
    expect(isUsableGap(0)).toBe(false);
    expect(isUsableGap(-1)).toBe(false);
  });
  test("accepts the minimum gap and longer", () => {
    expect(isUsableGap(0.5)).toBe(true);
    expect(isUsableGap(12)).toBe(true);
  });
  test("rejects nonsense input", () => {
    expect(isUsableGap(NaN)).toBe(false);
    expect(isUsableGap(Infinity)).toBe(false);
  });
});

describe("availableSeconds", () => {
  test("subtracts the 0.2 s buffer", () => {
    expect(availableSeconds(3)).toBeCloseTo(2.8);
  });
  test("is zero for unusable gaps", () => {
    expect(availableSeconds(0.4)).toBe(0);
    expect(availableSeconds(-5)).toBe(0);
  });
});

describe("maxCharsForGap", () => {
  test("is 15 characters per second of available time", () => {
    // 3.0 s gap - 0.2 s buffer = 2.8 s x 15 = 42
    expect(maxCharsForGap(3)).toBe(42);
    // 10 s gap -> 9.8 s x 15 = 147
    expect(maxCharsForGap(10)).toBe(147);
  });
  test("rounds down, never up", () => {
    // 1.0 s -> 0.8 s x 15 = 12 exactly; 1.05 s -> 0.85 x 15 = 12.75 -> 12
    expect(maxCharsForGap(1)).toBe(12);
    expect(maxCharsForGap(1.05)).toBe(12);
  });
  test("does not drift on floating-point edges", () => {
    // 2.8 x 15 is 41.99999... in floating point; the answer must still be 42
    expect(maxCharsForGap(3.0)).toBe(42);
    expect(maxCharsForGap(0.7)).toBe(7); // 0.5 s x 15 = 7.5 -> 7
  });
  test("is zero below the minimum gap", () => {
    expect(maxCharsForGap(0.49)).toBe(0);
  });
  test("the minimum gap still fits a few characters", () => {
    // 0.5 - 0.2 = 0.3 s x 15 = 4.5 -> 4
    expect(maxCharsForGap(0.5)).toBe(4);
  });
});

describe("countChars", () => {
  test("counts what will be spoken, ignoring outer whitespace", () => {
    expect(countChars("  She runs.  ")).toBe(9);
    expect(countChars("")).toBe(0);
  });
  test("collapses repeated inner whitespace", () => {
    expect(countChars("She   runs.")).toBe(9);
    expect(countChars("She\nruns.")).toBe(9);
  });
});

describe("estimateSpeakingSeconds", () => {
  test("is characters divided by 15", () => {
    expect(estimateSpeakingSeconds("a".repeat(30))).toBeCloseTo(2);
    expect(estimateSpeakingSeconds("")).toBe(0);
  });
});

describe("checkFit", () => {
  test("a description at exactly the limit fits", () => {
    const r = checkFit("a".repeat(42), 3);
    expect(r.fits).toBe(true);
    expect(r.maxChars).toBe(42);
    expect(r.charCount).toBe(42);
    expect(r.overBy).toBe(0);
  });
  test("one character over does not fit, and says by how much", () => {
    const r = checkFit("a".repeat(43), 3);
    expect(r.fits).toBe(false);
    expect(r.overBy).toBe(1);
  });
  test("reports estimated time and available time", () => {
    const r = checkFit("a".repeat(30), 3);
    expect(r.estimatedSeconds).toBeCloseTo(2);
    expect(r.availableSeconds).toBeCloseTo(2.8);
  });
  test("nothing fits in an unusable gap", () => {
    const r = checkFit("Hi.", 0.3);
    expect(r.fits).toBe(false);
    expect(r.maxChars).toBe(0);
  });
  test("an empty description fits any usable gap", () => {
    expect(checkFit("", 1).fits).toBe(true);
  });
});

describe("approxWordsForChars", () => {
  test("gives a rough word count for prompt wording only", () => {
    expect(approxWordsForChars(42)).toBe(7);
    expect(approxWordsForChars(0)).toBe(0);
    expect(approxWordsForChars(5)).toBe(0);
  });
});

describe("promptLengthLimit", () => {
  test("states the same character limit the validators use", () => {
    const text = promptLengthLimit(3);
    expect(text).toContain("at most 42 characters");
    expect(text).toContain("15 characters per second");
    expect(text).toContain("2.8 seconds");
  });
});

describe("trimToFit", () => {
  test("leaves text that fits untouched", () => {
    expect(trimToFit("She runs.", 3)).toBe("She runs.");
  });
  test("cuts at a word boundary and the result fits", () => {
    const long = "A tall woman in a red coat crosses the busy street toward the cafe.";
    const out = trimToFit(long, 3); // 42 chars max
    expect(out).toBe("A tall woman in a red coat crosses the");
    expect(checkFit(out, 3).fits).toBe(true);
  });
  test("cuts mid-word only when a single word is too long", () => {
    expect(trimToFit("Supercalifragilistic", 0.6)).toBe("Superc"); // 0.4 s x 15 = 6
  });
  test("returns empty text for an unusable gap", () => {
    expect(trimToFit("She runs.", 0.3)).toBe("");
  });
});
