/**
 * The app's own texts in Spanish: every text the app shows must be wrapped
 * for translation and have a Spanish version with the same {{placeholders}}.
 * When this fails after you change an English text, add or update its entry in
 * client/src/i18n/locales/es.json.
 */
import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import path from "path";

const root = path.join(__dirname, "..", "..");
const run = () => JSON.parse(execFileSync("node", [path.join(root, "scripts", "i18n-extract.cjs"), "--check"], { encoding: "utf8" })) as { keys: string[]; unwrapped: string[] };
const es = JSON.parse(readFileSync(path.join(root, "client", "src", "i18n", "locales", "es.json"), "utf8")) as Record<string, string>;
const holes = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");

describe("app language: Spanish", () => {
  const { keys, unwrapped } = run();

  it("wraps every on-screen text for translation", () => {
    expect(unwrapped).toEqual([]);
  });

  it("has a Spanish text for every English text", () => {
    expect(keys.filter((k) => !es[k]?.trim())).toEqual([]);
  });

  it("keeps the same {{placeholders}} in Spanish", () => {
    expect(keys.filter((k) => es[k] && holes(k) !== holes(es[k]))).toEqual([]);
  });
});
