// Compare object review passes on identical decoded frames. Never send media to a provider.
import { createHash } from "node:crypto";
import { deepStrictEqual, ok } from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { visualQc2 } from "../shared/visual-review.ts";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const root = "golden/.cache/vision";
const spec = read("golden/vision/detector.json");
const cases = [...read("golden/vision/objects.json").map(c => ({ ...c, regression: true })), ...spec.cases];
const saved = process.argv.includes("--saved");
const historical = process.argv.includes("--sprint9");
const sprint10 = process.argv.includes("--sprint10");
const sprint11 = process.argv.includes("--sprint11");
const sprint12 = process.argv.includes("--sprint12");
const archived = [historical, sprint10, sprint11, sprint12].filter(Boolean).length;
ok(!archived || (saved && archived === 1), "Use --saved and one archive flag");
const sources = ["server/vision/acquisition.py", "server/services/prop-burst.ts", "server/vision/person_props.py", "golden/vision/labels.json", "golden/vision/objects.json", "golden/vision/detector.json",
  "server/vision/observe.py", "server/vision/object_motion.py", "server/vision/vessel_review.py",
  "server/vision/requirements.txt", "server/services/visual-review.ts", "shared/visual-review.ts",
  "server/services/scene-check.ts", "server/assets/models/silero_vad.onnx", "scripts/benchmark-detector.mjs"];
const fingerprint = Object.fromEntries(sources.map(path => [path, hash(path)]));
const output = root + "/detector.json";
const archive = historical ? "golden/results/2026-12-19-detector.json" :
  sprint10 ? "golden/results/2026-12-19-person-props.json" :
  sprint11 ? "golden/results/2026-12-19-adaptive.json" :
  sprint12 ? "golden/results/2026-12-19-temporal.json" : "golden/results/2026-12-19-acquisition.json";
const partial = root + "/detector.partial.json";
const resume = process.argv.includes("--resume");
ok(!resume || !saved, "Only live runs can resume");
const result = saved ? read(archive) : resume ? read(partial) : { fingerprint, results: [] };
if (archived) {
  deepStrictEqual(hash(archive), sprint12 ? "02be31c0b900a1d76a9bfc070933d27f03f02da4fc50d833328d3ef92b2b608a" :
    sprint11 ? "26466db330355831e9bdef45bc85f9b4589511bc60fed9175ad20fae32870445" :
    sprint10 ? "256fd594b2de6159904e795178e785aa6d0352d4244a5288d028c1a7d03ba86d" : "6d33bd43fff1242f5a36ed443984ddd976bf674ad3310aec53778523a2aeb0ec");
  for (const key of sources.filter(k => k.startsWith("golden/"))) deepStrictEqual(result.fingerprint[key], fingerprint[key]);
} else {
  deepStrictEqual(result.fingerprint, fingerprint, "Evaluation inputs changed");
}
if (!saved) {
  delete process.env.DATABASE_URL;
  delete process.env.S3_BUCKET_NAME;
  const { sampleVisuals } = await import("../server/services/visual-review.ts");
  const { analyzeScene } = await import("../server/services/scene-check.ts");
  const files = { ...read("golden/vision/labels.json").files, ...spec.files };
  const media = {};
  for (const key of new Set(cases.map(c => c.file))) {
    const [name, sha] = files[key];
    media[key] = root + "/" + name;
    deepStrictEqual(hash(media[key]), sha, "Unexpected media " + name);
  }
  // Checkpoint only complete windows. The code, labels and media hashes must
  // still match before any measurements from an interrupted run can be reused.
  const order = [...spec.cases, ...cases.filter(c => c.regression)];
  deepStrictEqual(result.results.map(r => r.id), order.slice(0, result.results.length).map(c => c.id));
  for (const { id, file, anchorMs, speech } of order.slice(result.results.length)) {
    const input = { projectRef: "a".repeat(24), revision: "b".repeat(24), segmentId: 1,
      gap: { startMs: anchorMs, endMs: anchorMs + 2000 } };
    const started = performance.now();
    const { report, checks, objects, detector, peakKiB } = await sampleVisuals(input, media[file], anchorMs, "adaptive", true, true, true);
    const elapsedMs = Math.round(performance.now() - started);
    ok(detector?.completed, `Detector incomplete in ${id}. Check the model and CPU load, then use --resume.`);
    const { baseline, previous, firstPass, association, elapsedMs: detectorMs } = detector;
    ok(previous && firstPass && association, `Incomplete person association in ${id}. Use --resume after checking CPU load.`);
    for (const observations of [baseline, previous, firstPass, objects]) {
      visualQc2.parse({ version: "visual-qc-2", report, checks, objects: observations });
    }
    let protectedMs;
    if (speech) {
      const scene = await analyzeScene({ input: { ...input, durationMs: input.gap.endMs }, dialogue: [] }, media[file], null);
      const ranges = scene.protected.filter(r => r.reason === "speech" && r.source === "detector");
      let cursor = anchorMs - 2000;
      protectedMs = 0;
      for (const range of ranges.sort((a, b) => a.startMs - b.startMs)) {
        protectedMs += Math.max(0, range.endMs - Math.max(range.startMs, cursor));
        cursor = Math.max(cursor, range.endMs);
      }
    }
    console.log(id, elapsedMs, detectorMs, objects.map(o => o.kind + "@" + report.samplesMs[o.focus]), protectedMs ?? "");
    result.results.push({ id, samplesMs: report.samplesMs, baseline, previous, firstPass, association, objects, elapsedMs, detectorMs, peakKiB, protectedMs });
    writeFileSync(partial, JSON.stringify(result));
  }
  result.results = cases.map(c => result.results.find(row => row.id === c.id));
  writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
}
deepStrictEqual(result.results.map(row => row.id), cases.map(c => c.id));
for (const regression of [true, false]) {
  for (const field of historical ? ["baseline", "objects"] : sprint10 ? ["baseline", "previous", "objects"] : ["baseline", "previous", "firstPass", "objects"]) {
    let hits = 0, missed = 0, extra = 0, protectedMs = 0;
    for (const c of cases.filter(c => !!c.regression === regression)) {
      const row = result.results.find(r => r.id === c.id);
      if (c.speech) {
        ok(row.protectedMs > 0 && row.protectedMs <= 4000, "Missing speech protection in " + c.id);
        protectedMs += row.protectedMs;
      }
      const left = [...c.events];
      for (const event of row[field]) {
        const t = row.samplesMs[event.focus];
        const i = left.findIndex(([kind, at]) => event.kind === kind && Math.abs(t - at) <= 500);
        if (i < 0) extra++;
        else { hits++; left.splice(i, 1); }
      }
      missed += left.length;
    }
    console.log(regression ? "Regression" : "Additional footage", field, { hits, missed, extra, protectedMs });
    if ((field === "objects" || field === "firstPass") && (regression || !historical)) {
      deepStrictEqual([hits, extra], [regression ? 6 : 4, 0]);
    }
  }
}
