// Recheck the same actions with a shifted sample grid and a lower-resolution encode.
// Keep the original tuning cases separate from new windows and timing probes.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { deepStrictEqual, ok } from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { visualQc2 } from "../shared/visual-review.ts";

const saved = process.argv.includes("--saved");
const read = path => JSON.parse(readFileSync(path, "utf8"));
const historical = process.argv.includes("--sprint10");
const sprint11 = process.argv.includes("--sprint11");
const sprint12 = process.argv.includes("--sprint12");
const archived = [historical, sprint11, sprint12].filter(Boolean).length;
ok(!archived || (saved && archived === 1), "Use --saved with one archive flag");
const archive = historical ? "golden/results/2026-12-19-occlusion.json" :
  sprint11 ? "golden/results/2026-12-19-adaptive-occlusion.json" :
  sprint12 ? "golden/results/2026-12-19-temporal-occlusion.json" : "golden/results/2026-12-19-acquisition-occlusion.json";
const recorded = saved ? read(archive) : null;
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const [name, digest] = read("golden/vision/labels.json").files.d;
const cache = "golden/.cache/vision";
const original = cache + "/" + name;
const hallway = cache + "/face-demographics-walking-and-pause.mp4";
const hallwaySha256 = "d88ab9aa03634f66f8815db3dc940e1cdd80b098440effb20882e814fd206bf5";
const fingerprint = Object.fromEntries(["server/vision/acquisition.py", "server/services/prop-burst.ts", "scripts/benchmark-occlusion.mjs",
  "golden/vision/temporal.json", "golden/vision/objects.json", "golden/vision/detector.json",
  "server/vision/observe.py", "server/vision/object_motion.py", "server/vision/person_props.py",
  "server/vision/vessel_review.py", "server/vision/requirements.txt", "server/services/visual-review.ts",
  "shared/visual-review.ts"].map(path => [path, hash(path)]));
if (historical) {
  deepStrictEqual(hash(archive), "e65e0c0c2c96ee5ef13c8100cb19e22df1797a5b78a59fc4b402a8d398ea55de");
} else {
  deepStrictEqual(saved ? recorded.hallwaySha256 : hash(hallway), hallwaySha256);
  if (sprint11) {
    deepStrictEqual(hash(archive), "a8750e0c3601590eb56d4b36d61a359527209da12cf2c0dc401caa7689bcfd7f");
    deepStrictEqual(recorded.fingerprint["golden/vision/detector.json"], fingerprint["golden/vision/detector.json"]);
  } else if (sprint12) {
    deepStrictEqual(hash(archive), "7afbca379b9dd701ea9a2bf4f7a9af3999583212bec5aaeada363d388fcd98b5");
    for (const key of Object.keys(fingerprint).filter(k => k.startsWith("golden/"))) {
      deepStrictEqual(recorded.fingerprint[key], fingerprint[key]);
    }
  } else if (saved) deepStrictEqual(recorded.fingerprint, fingerprint, "Evaluation inputs changed");
}
deepStrictEqual(saved ? recorded.originalSha256 : hash(original), digest);
const clips = read("golden/vision/detector.json").cases.filter(c => c.file === "d" && c.events.length);
deepStrictEqual(clips.map(c => c.id), ["red-drink", "red-drink-again"]);
const alternate = cache + "/small-props-360p.mp4";
const offsetMs = 228000;
if (!saved) execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-nostdin", "-v", "error", "-y",
  "-threads", "1", "-filter_threads", "1", "-ss", String(offsetMs / 1000), "-i", original,
  "-an", "-t", "18", "-vf", "scale=640:360", "-c:v", "libx264", "-threads", "1",
  "-preset", "fast", "-crf", "24", "-pix_fmt", "yuv420p", alternate]);
async function observe(media, at, offset) {
  delete process.env.DATABASE_URL;
  delete process.env.S3_BUCKET_NAME;
  const { sampleVisuals } = await import("../server/services/visual-review.ts");
  const input = { projectRef: "a".repeat(24), revision: "b".repeat(24), segmentId: 1,
    gap: { startMs: at, endMs: at + 2000 } };
  const start = performance.now();
  const { report, checks, objects, detector } = await sampleVisuals(input, media, at, "adaptive", true, true, true);
  ok(detector?.completed && detector.association, "Incomplete detector pass");
  ok(detector.firstPass);
  for (const list of [detector.firstPass, objects]) {
    visualQc2.parse({ version: "visual-qc-2", report, checks, objects: list });
  }
  const summarize = list => list.map(({ kind, focus, gap }) => ({ kind, timeMs: report.samplesMs[focus] + offset, gap }));
  return {
    firstPass: summarize(detector.firstPass), observations: summarize(objects),
    elapsedMs: Math.round(performance.now() - start),
    samplesMs: report.samplesMs.map(ms => ms + offset),
    association: detector.association,
  };
}

const results = [];
const exchange = read("golden/vision/objects.json").filter(c => c.id === "exchange");
const unseen = read("golden/vision/temporal.json");
const [conveyorName, conveyorHash] = read("golden/vision/detector.json").files.bottles;
const conveyor = cache + "/" + conveyorName;
if (!saved) deepStrictEqual(hash(conveyor), conveyorHash);
const resume = process.argv.includes("--resume");
ok(!resume || !saved, "Only live runs can resume");
const partial = cache + "/occlusion.partial.json";
const checkpoint = resume ? read(partial) : undefined;
if (checkpoint) {
  deepStrictEqual(checkpoint.fingerprint, fingerprint);
  deepStrictEqual(checkpoint.alternateSha256, hash(alternate));
}
for (const [group, media, offset, shift, inputs] of [
  ["re-encoded", alternate, offsetMs, 0, clips],
  ["shifted", original, 0, 167, clips],
  ["control", original, 0, 0, [
    { id: "reach-across-seat", anchorMs: 251500, events: [] },
    { id: "adjust-belt", anchorMs: 266500, events: [] },
  ]],
  ...(historical ? [] : [
    ["earlier", original, 0, -167, clips],
    ["control", original, 0, 0, [
      { id: "hand-to-ear", anchorMs: 166000, events: [] },
      { id: "red-sleeve", anchorMs: 288000, events: [] },
    ]],
    ["control", hallway, 0, 0, [
      { id: "two-approaching", anchorMs: 33000, events: [] },
      { id: "standing-pair", anchorMs: 39000, events: [] },
    ]],
  ]),
  ...(historical || sprint11 ? [] : [
    ["timing", original, 0, 83, [...clips, ...exchange]],
    ["new-window", original, 0, 0, unseen.filter(c => c.file === "d")],
    ["new-window", conveyor, 0, 0, unseen.filter(c => c.file === "bottles")],
  ]),
  // Shift each Sprint 12 challenge by half a typical central sample period.
  // The groups never share detections or person tracks.
  ...(archived ? [] : [
    ["phase", original, 0, 83 + 67, [...clips, ...exchange]],
    ["phase", original, 0, 67, unseen.filter(c => c.file === "d")],
    ["phase", conveyor, 0, 67, unseen.filter(c => c.file === "bottles")],
    ["probe", original, 0, -83, [...clips, ...exchange, ...unseen.filter(c => c.id === "green-bottle-cycle")]],
  ]),
]) {
  for (const { id, anchorMs, events } of inputs) {
    const at = anchorMs + shift - offset;
    const cached = (recorded || checkpoint)?.results[results.length];
    if (cached) deepStrictEqual([cached.group, cached.id, cached.anchorMs], [group, id, at + offset]);
    if (saved) ok(cached, "Missing recorded window");
    const row = cached ?? await observe(media, at, offset);
    const clock = archived ? {} : { samplesMs: row.samplesMs, elapsedMs: row.elapsedMs };
    if (!archived) {
      ok(row.samplesMs.every((t, i, ts) => (!i || t > ts[i - 1]) && Math.abs(t - at - offset) <= 2000));
      ok(row.observations.every(o => row.samplesMs.includes(o.timeMs)));
    }
    const missed = [...events];
    const observations = row.observations.map(({ kind, timeMs, gap }) => {
      const index = missed.findIndex(([k, t]) => k === kind && Math.abs(timeMs - t) <= 500);
      if (index >= 0) missed.splice(index, 1);
      return { kind, timeMs, gap, matched: index >= 0 };
    });
    const first = historical ? {} : { firstPass: row.firstPass };
    if (!historical) {
      const retained = row.observations.filter(o => row.firstPass.some(p => p.kind === o.kind && p.timeMs === o.timeMs));
      deepStrictEqual(retained.map(({ kind, timeMs, gap }) => ({ kind, timeMs, gap })), row.firstPass);
      for (const o of row.observations.filter(o => !retained.includes(o))) {
        const a = row.association;
        const added = !archived && (o.kind === "possible_handoff" ? a.gripChecks > 0 : a.reacquired || a.tilted);
        ok(o.gap && (added || o.kind === "away_from_mouth"), "Unexpected retry output");
      }
    }
    results.push({ group, id, anchorMs: at + offset, ...first, ...clock, observations, missed, association: row.association });
    if (!saved) writeFileSync(partial, JSON.stringify({ fingerprint, alternateSha256: hash(alternate), results }));
    console.log(group, id, "matched", events.length - missed.length, "missed", missed.length,
      "extra", observations.filter(o => !o.matched).length);
  }
}
if (saved) deepStrictEqual(results, recorded.results);
else writeFileSync(cache + "/occlusion.json", JSON.stringify({
  fingerprint, hallwaySha256, originalSha256: digest, alternateSha256: hash(alternate), results,
}, null, 2) + "\n");
for (const r of results) {
  // New probes are measured without tuning against their outcomes.
  if (["phase", "probe"].includes(r.group)) continue;
  if (["timing", "new-window"].includes(r.group)) {
    if (archived) continue;
    deepStrictEqual(r.missed, [], "Lost acquisition in " + r.id);
  }
  ok(r.observations.every(o => o.matched), "Extra question in " + r.id);
  if (!(historical || sprint11) && r.group === "earlier") {
    deepStrictEqual(r.missed, []);
    if (r.id === "red-drink") {
      ok(r.association.confirmed && r.association.burstFrames === 2);
      ok(r.observations.some(o => o.kind === "away_from_mouth" && o.gap));
    }
  }
  if (!historical && ["shifted", "re-encoded"].includes(r.group)) deepStrictEqual(r.missed, []);
  if (r.group === "shifted" || r.group === "re-encoded") ok(r.observations.some(o => o.kind === "toward_mouth"), "Lost approach in " + r.id);
}
