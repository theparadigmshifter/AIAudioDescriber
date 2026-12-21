// Node built-ins only. Export from one commit, independent of the editor and working tree.
// Verification can run in a consumer checkout with a previously reviewed copy of this file.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { deepStrictEqual, ok } from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const contract = "contracts/narratecue/v1/";
const repository = "theparadigmshifter/AIAudioDescriber";
const format = "narratecue-zol10-1";
const versions = { scene: "1.1", movement: "visual-review-1", qc1: "visual-qc-1",
  qc2: "visual-qc-2", final: "1.0", timing: "1.0" };
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const fullSha = commit => ok(/^[a-f0-9]{40}$/.test(commit), "Expected a full source commit SHA");

// These fingerprints are review triggers, not declarations of API compatibility.
// No implementation source, free-form agent instructions, environment or media is exported.
const surfaces = {
  review: [contract + "ai-studio.json", contract + "key-and-chime.json",
    "shared/cue-evidence.ts", "shared/visual-review.ts", "shared/timing.ts"],
  final: [contract + "final-example.json", contract + "final-summary.schema.json",
    contract + "final-summary.ts", "server/routes/zol10.ts", "server/services/final-check.ts"],
  planning: [contract + "fixtures.json", contract + "checks.ts", "shared/jobs.ts",
    "server/routes/voice.ts", "server/services/job-handlers.ts"],
  audio: ["shared/audio-qc.ts", "server/config/mix.ts", "server/services/mix.ts",
    "server/services/described-audio.ts", "server/services/publish-pack.ts"],
};

function check(data, commit) {
  fullSha(commit);
  deepStrictEqual([data.format, data.repository, data.commit], [format, repository, commit]);
  deepStrictEqual(data.versions, versions, "Unknown contract version. Review the migration first.");
  deepStrictEqual(Object.keys(data.surfaces).sort(), Object.keys(surfaces).sort());
  for (const digest of Object.values(data.surfaces)) ok(/^[0-9a-f]{64}$/.test(digest));
  const { scene, movement, qc1, qc2, final, timing, planning } = data.examples;
  deepStrictEqual([scene.schemaVersion, movement.version, qc1.version, qc2.version,
    final.schemaVersion, timing.schemaVersion], Object.values(versions));
  deepStrictEqual([movement.reviewRequired, final.deliveryAuthorized], [true, false]);
  deepStrictEqual([scene, movement, final, timing].map(x => x.timeBasis), Array(4).fill("source-ms"));
  for (const key of ["projectRef", "revision", "segmentId"]) deepStrictEqual(scene[key], movement[key]);
  deepStrictEqual(qc1.report, movement);
  deepStrictEqual(qc2.report, movement);
  deepStrictEqual(qc2.checks, qc1.checks);
  deepStrictEqual(planning.localPlan.source, "local_manifest");
  return data;
}

export function snapshot(commit) {
  fullSha(commit);
  const git = (...args) => execFileSync("git", ["--no-replace-objects", ...args], { cwd: root });
  deepStrictEqual(git("cat-file", "-t", commit).toString().trim(), "commit");
  return buildPackage(commit, path => git("cat-file", "blob", commit + ":" + path));
}

export function buildPackage(commit, readBlob) {
  const files = new Map();
  function read(path) {
    if (!files.has(path)) files.set(path, readBlob(path));
    return files.get(path);
  }
  const json = name => JSON.parse(read(contract + name + ".json").toString("utf8"));
  const { scene, movement, movementQc, objectQc, expectedPreview, interfaces, preserveJobs } = json("ai-studio");
  const planning = json("fixtures");
  deepStrictEqual([...preserveJobs].sort(), [...planning.jobKinds].sort());
  const digests = Object.fromEntries(Object.entries(surfaces).map(([name, paths]) =>
    [name, hash(JSON.stringify(paths.map(path => [path, hash(read(path))])))]));
  return check({ format, repository, commit, versions, surfaces: digests,
    examples: { scene, movement, qc1: { ...movementQc, report: movement },
      qc2: { ...objectQc, report: movement, checks: movementQc.checks }, expectedPreview,
      interfaces, planning, timing: json("key-and-chime"), final: json("final-example"),
      finalSchema: json("final-summary.schema") } }, commit);
}

export function verify(bytes, commit, expected) {
  ok(/^[0-9a-f]{64}$/.test(expected) && hash(bytes) === expected, "Unexpected package SHA-256");
  return check(JSON.parse(bytes.toString("utf8")), commit);
}

function main([action, commit, path, ...rest]) {
  if (action === "export" && path && !rest.length) {
    const bytes = Buffer.from(JSON.stringify(snapshot(commit), null, 2) + "\n");
    writeFileSync(path, bytes, { flag: "wx" });
    console.log(hash(bytes));
  } else if (action === "verify" && path && rest.length === 1) {
    const { surfaces } = verify(readFileSync(path), commit, rest[0]);
    console.log(JSON.stringify({ commit, surfaces }, null, 2));
  } else {
    throw Error("Use export <full-commit> <new-file> or verify <full-commit> <file> <trusted-sha256>");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (err) { console.error(err.message); process.exitCode = 1; }
}
