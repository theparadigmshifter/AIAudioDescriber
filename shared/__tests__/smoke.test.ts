import { AD_TIMING } from "../constants";
import { estimateWordCount } from "@shared/utils";

test("test runner can import shared code", () => {
  expect(AD_TIMING.BUFFER_TIME).toBeGreaterThan(0);
  expect(estimateWordCount("one two three")).toBe(3);
});
