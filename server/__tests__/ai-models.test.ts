import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { AI_MODELS } from "../config/ai-models";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : sourceFiles(p);
    return /\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("AI model setting", () => {
  test("defaults", () => {
    delete process.env.AI_CHAT_MODEL;
    delete process.env.AI_TRANSCRIPTION_MODEL;
    expect(AI_MODELS.chat).toBe("gpt-4o");
    expect(AI_MODELS.transcription).toBe("whisper-1");
  });

  test("can be changed with an environment variable", () => {
    process.env.AI_CHAT_MODEL = "some-other-model";
    expect(AI_MODELS.chat).toBe("some-other-model");
    delete process.env.AI_CHAT_MODEL;
  });

  test("no model name is typed anywhere else in the server", () => {
    const root = join(__dirname, "..");
    const offenders = sourceFiles(root)
      .filter((f) => !f.endsWith(join("config", "ai-models.ts")))
      .filter((f) => /model:\s*["'`]/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
