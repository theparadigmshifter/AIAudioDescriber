import fs from "fs";
import path from "path";

// The migrator only runs a migration dated after the newest one already
// applied, so a migration dated earlier than the one before it is silently
// skipped on a database that is migrated step by step (like production).
test("each migration is dated after the one before it", () => {
  const journal = JSON.parse(fs.readFileSync(path.join(process.cwd(), "migrations/meta/_journal.json"), "utf8"));
  const entries: { tag: string; when: number }[] = journal.entries;
  // 0005 is dated before 0004; 0006 repairs that (it creates 0005's table if missing).
  const known = new Set(["0005_ai_usage"]);
  for (let i = 1; i < entries.length; i++) {
    if (known.has(entries[i].tag)) continue;
    const newest = Math.max(...entries.slice(0, i).map((e) => e.when));
    expect({ tag: entries[i].tag, after: entries[i].when > newest }).toEqual({ tag: entries[i].tag, after: true });
  }
});
