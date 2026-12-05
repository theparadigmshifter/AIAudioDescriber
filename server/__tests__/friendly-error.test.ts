import { friendlyError, GENERIC_ERROR } from "@shared/friendly-error";
import { isShortGap, maxCharsForGap } from "@shared/timing";

describe("plain-language errors", () => {
  it("turns cloud and network errors into something a writer can act on", () => {
    expect(friendlyError(new Error("Failed to generate file URL: Could not load credentials from any providers")))
      .toMatch(/couldn't reach its media storage/);
    expect(friendlyError("Connection error.")).toMatch(/Couldn't reach the service/);
    expect(friendlyError("The server answered 504")).toMatch(/took too long/);
    expect(friendlyError("429 Too Many Requests")).toMatch(/busy/);
    expect(friendlyError("The server answered 500")).toMatch(/on our side/);
  });

  it("keeps the app's own plain messages", () => {
    expect(friendlyError(new Error("This description is empty."))).toBe("This description is empty.");
    expect(friendlyError("Approve the cast first.")).toBe("Approve the cast first.");
  });

  it("hides stack traces and code errors", () => {
    expect(friendlyError(new Error("TypeError: Cannot read properties of undefined (reading 'x')"))).toBe(GENERIC_ERROR);
    expect(friendlyError("")).toBe(GENERIC_ERROR);
    expect(friendlyError(undefined, "Could not draft.")).toBe("Could not draft.");
  });
});

describe("short gaps", () => {
  it("folds gaps under 1.5 s, which hold only a word or two", () => {
    expect(isShortGap(1)).toBe(true);
    expect(maxCharsForGap(1)).toBe(12);
    expect(isShortGap(1.5)).toBe(false);
    expect(isShortGap(4)).toBe(false);
  });
});
