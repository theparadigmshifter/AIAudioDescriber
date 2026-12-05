/**
 * Guard for the rule in CLAUDE.md: never silently rewrite description text.
 * Whatever the model writes must reach the writer unchanged.
 */
const create = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ chat: { completions: { create } } })),
}));

import { EnhancedADGenerator } from "../services/enhanced-ad-generator";

// Every phrase the old post-processing would have changed
const MODEL_TEXT =
  "She walked past a red bed 20 feet away, checks the blind spot, crosses a football field and walks quickly to a disabled entrance.";

test("the generator returns the model's description unchanged", async () => {
  create.mockResolvedValueOnce({
    choices: [{ message: { content: JSON.stringify({ description: MODEL_TEXT }) } }],
  });

  const result = await new EnhancedADGenerator().generateNetflixCompliantDescription({
    fileId: 1,
    gapSegment: { startTime: 0, endTime: 12, duration: 12 },
    context: {
      speakers: [],
      sceneDescription: "",
      genre: "drama",
      visualElements: [],
      emotions: [],
    },
    style: "professional",
    netflixCompliance: true,
  });

  expect(result.success).toBe(true);
  expect(result.description).toBe(MODEL_TEXT);
});
