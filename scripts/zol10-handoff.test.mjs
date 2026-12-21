import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { buildPackage, snapshot, verify } from "./zol10-handoff.mjs";

// Exercise working changes before commit. CI also verifies the pinned Git export.
const commit = "a".repeat(40);
const read = path => readFileSync(new URL("../" + path, import.meta.url));
const pack = buildPackage(commit, read);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

test("commit export is repeatable, data only and preserves the synthetic review", () => {
  assert.deepEqual(buildPackage(commit, read), pack);
  assert.throws(() => snapshot("main"), /full source commit/);
  const { examples } = pack;
  assert.deepEqual(Object.keys(examples).sort(), [
    "expectedPreview", "final", "finalSchema", "interfaces", "movement",
    "planning", "qc1", "qc2", "scene", "timing",
  ]);
  const { before, focus, after, gap } = examples.qc2.objects[0];
  assert.equal(gap, true);
  assert.deepEqual([before, focus, after].map(i => examples.qc2.report.samplesMs[i]), [7167, 7667, 8167]);
  assert.equal(examples.planning.jobKinds.length, 9);
  assert.equal(examples.final.deliveryAuthorized, false);
  assert.equal(examples.final.readyAudio, false);
  assert.equal(examples.expectedPreview.possibleStartMs, 10000);
});

test("verify rejects tampering and a different commit", () => {
  const bytes = Buffer.from(JSON.stringify(pack));
  const digest = hash(bytes);
  assert.deepEqual(verify(bytes, commit, digest), pack);
  assert.throws(() => verify(bytes, "0".repeat(40), digest));
  assert.throws(() => verify(Buffer.concat([bytes, Buffer.from(" ")]), commit, digest), /SHA-256/);
});

test("known checksum cannot override incompatible versions, scope or review gates", () => {
  for (const change of [
    p => { p.repository = "other/app"; },
    p => { p.versions.final = "2.0"; },
    p => { p.examples.scene.revision = "stale"; },
    p => { p.examples.movement.reviewRequired = false; },
    p => { p.examples.final.deliveryAuthorized = true; },
    p => { p.examples.qc2.report.segmentId++; },
  ]) {
    const mutated = structuredClone(pack);
    change(mutated);
    const bytes = Buffer.from(JSON.stringify(mutated));
    assert.throws(() => verify(bytes, commit, hash(bytes)));
  }
});

test("audio changes are visible independently from the umbrella preview", () => {
  const updated = buildPackage("b".repeat(40), path =>
    path === "shared/audio-qc.ts" ? Buffer.concat([read(path), Buffer.from("\n")]) : read(path));
  assert.notEqual(updated.surfaces.audio, pack.surfaces.audio);
  for (const name of ["planning", "final", "review"]) {
    assert.equal(updated.surfaces[name], pack.surfaces[name]);
  }
  assert.deepEqual(updated.examples, pack.examples);
});
