// Manual source-clock labels. Retain indices and times only, never frames or landmarks.
import { createHash } from "node:crypto";
import { deepStrictEqual, ok } from "node:assert";
import { readFileSync, writeFileSync } from "node:fs";
import { sampleVisuals } from "../server/services/visual-review.ts";
import { visualQc2 } from "../shared/visual-review.ts";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const hash = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const files = read("golden/vision/labels.json").files;
const cases = read("golden/vision/objects.json");
const fingerprint = Object.fromEntries(["golden/vision/labels.json", "golden/vision/objects.json",
  "server/vision/observe.py", "server/vision/object_motion.py", "server/vision/requirements.txt",
  "server/services/visual-review.ts", "shared/visual-review.ts", "scripts/benchmark-objects.mjs"].map(path => [path, hash(path)]));
const output = "golden/.cache/vision/objects.json";
const saved = process.argv.includes("--saved");
const run = saved ? read("golden/results/2026-12-19-objects.json") : { fingerprint, results: [] };
if (saved) {
  // Pin the original Sprint 8 artifact while the live worker evolves.
  deepStrictEqual(hash("golden/results/2026-12-19-objects.json"),
    "2b591f12ce63876d6d31182d9ae35d38fceab56c5b5a578a1ed19613f6aec344");
  for (const key of ["golden/vision/labels.json", "golden/vision/objects.json"]) {
    deepStrictEqual(run.fingerprint[key], fingerprint[key]);
  }
}
if (!saved) {
  const media = {};
  for (const id of new Set(cases.map(c => c.file))) {
    const [file, sha] = files[id];
    media[id] = "golden/.cache/vision/" + file;
    ok(hash(media[id]) === sha, "Unexpected media");
  }
  for (const { id, anchorMs, file } of cases) {
    const context = { projectRef: "a".repeat(24), revision: "b".repeat(24), segmentId: 1,
      gap: { startMs: anchorMs, endMs: anchorMs + 2000 } };
    const start = performance.now();
    const { report, checks, objects, peakKiB } = await sampleVisuals(context, media[file], anchorMs, "adaptive", true, true);
    visualQc2.parse({ version: "visual-qc-2", report, checks, objects });
    run.results.push({ id, elapsedMs: Math.round(performance.now() - start), peakKiB, samplesMs: report.samplesMs, objects });
  }
  writeFileSync(output, JSON.stringify(run, null, 2) + "\n");
}
deepStrictEqual(run.results.map(r => r.id), cases.map(c => c.id));
for (const fresh of [false, true]) {
  let hits = 0, misses = 0, extra = 0;
  console.log(fresh ? "Fresh windows" : "Development windows");
  for (const { id, events } of cases.filter(c => !!c.fresh === fresh)) {
    const { samplesMs, objects } = run.results.find(r => r.id === id);
    const left = [...events];
    const details = objects.map(o => {
      const t = samplesMs[o.focus];
      const match = left.findIndex(([kind, ms]) => kind === o.kind && Math.abs(t - ms) <= 500);
      if (match >= 0) { hits++; left.splice(match, 1); } else extra++;
      return [o.kind, t, o.gap ? "gap" : "continuous"].join(" ");
    });
    misses += left.length;
    console.log(id, ...details, ...left.map(([kind]) => "missed " + kind));
  }
  console.log({ hits, misses, extra });
}
