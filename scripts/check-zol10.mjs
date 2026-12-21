// Run with npm run check:zol10 in a workspace containing the two sibling
// checkouts. Replay the real router on loopback with synthetic calls only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import express from "express";
import request from "supertest";
import { checkTakeAudio } from "../shared/audio-qc.ts";
import { isCompletedJob, supportsFinalSummary } from "../contracts/narratecue/v1/checks.ts";
const fx = JSON.parse(readFileSync(new URL("../contracts/narratecue/v1/fixtures.json", import.meta.url)));
for (const key of ["ZERORUN_SERVICE_URL", "GEMINI_API_KEY", "GOOGLE_API_KEY", "UMBRELLA_TOOL_SECRET"]) delete process.env[key];
process.env.NARRATECUE_SERVICE_URL = "https://narratecue.invalid";
const calls = [];
globalThis.fetch = async url => {
  calls.push(String(url));
  return new Response("<html>Application</html>", { status: 200, headers: { "Content-Type": "text/html" } });
};

const { createUmbrellaBridgeRouter } = await import("../../neurolynx-bci/server/umbrellaBridge.ts");
const { evaluateAdGapFit } = await import("../../neurolynx-bci/src/utils/narratecueBridge.ts");
const { checkTakeAudio: zeroRunQc } = await import("../../ZeroRunStudio/src/lib/narratecue/audioQc.ts");
const app = express().use(express.json()).use("/api/umbrella", createUmbrellaBridgeRouter());
const api = request(app);
const { body: manifest } = await api.get("/api/umbrella/narratecue-manifest").expect(200);
assert.deepEqual(manifest.jobKinds.sort(), [...fx.jobKinds].sort());
assert.deepEqual(manifest.voices.sort(), [...fx.umbrellaVoices].sort());
assert.equal(evaluateAdGapFit(fx.gap.text, fx.gap.ms / 1000).usableGap, fx.gap.promoUsable);
const plan = payload => api.post("/api/umbrella/narratecue-job").send({ brand: "narratecue", ...payload });
await plan({ jobKind: "unknown" }).expect(400);
for (const jobKind of fx.jobKinds) {
  for (const approvedForExport of [false, true]) {
    const { body } = await plan({ jobKind, approvedForExport }).expect(200);
    assert.equal(body.jobKind, jobKind);
    assert.equal(body.source, "local_manifest");
    assert.equal(body.exportLocked, !approvedForExport && fx.approvalRequiredForPlanning.includes(jobKind));
    assert.equal(isCompletedJob(body, jobKind, body.jobId), false);
    if (jobKind === "ad_mix" && approvedForExport) {
      for (const [key, value] of Object.entries(fx.localPlan)) assert.equal(body[key], value);
    }
  }
}
const video = { brand: "narratecue", title: "Fixture", scriptText: fx.gap.text };
await api.post("/api/umbrella/render-video").send(video).expect(403);
assert.deepEqual(calls, []);
const { body: status } = await api.get("/api/umbrella/status").expect(200);
assert.equal(supportsFinalSummary(200, "<html>Application</html>"), false);
console.log("Legacy HTTP reachability on HTML:", status.narrateCueReachable, "· v1 rejects HTML");
delete process.env.NARRATECUE_SERVICE_URL;
const { body: dry } = await api.post("/api/umbrella/render-video").send({ ...video, approvedForExport: true }).expect(200);
for (const [key, value] of Object.entries(fx.localVideo)) assert.equal(dry[key], value);
assert.deepEqual(calls, ["https://narratecue.invalid/api/tools/health"]);

const audio = Float32Array.from({ length: 24000 }, (_, i) => 0.3 * Math.sin(i / 12));
for (const sample of [audio, audio.slice().fill(1, 5000, 5100), audio.slice().fill(0, 9000, 14500)]) {
  assert.deepEqual(zeroRunQc(sample, 24000).findings, checkTakeAudio(sample, 24000).findings);
}
console.log("Zol10: 9 local job plans, approval gates, dry-run video, gap policy, voices and 3 ZeroRun audio fixtures passed.");

// Exercise the current umbrella probe against the new local router. A URL
// alone grants no session. No real transport or credentials are configured.
for (const key of ["DATABASE_URL", "TEST_DATABASE_URL", "S3_BUCKET_NAME"]) delete process.env[key];
process.env.NODE_ENV = "test";
const { MemStorage } = await import("../server/storage.ts");
const { createLocalBridge } = await import("../server/routes/zol10.ts");
const bridge = express().use("/api", createLocalBridge(new MemStorage()));
process.env.NARRATECUE_SERVICE_URL = "https://narratecue.invalid";
const probes = [];
globalThis.fetch = async url => {
  const reply = await request(bridge).get("/api/tools/health");
  probes.push([String(url), reply.status]);
  return Response.json(reply.body, { status: reply.status });
};
const denied = await api.get("/api/umbrella/status").expect(200);
assert.deepEqual(probes, [["https://narratecue.invalid/api/tools/health", 401]]);
assert.equal(denied.body.narrateCueReachable, false);
const fallback = await plan({ jobKind: "ad_mix", approvedForExport: true }).expect(200);
assert.equal(fallback.body.source, "local_manifest");
assert.equal(probes.length, 1);
console.log("Zol10: unsigned umbrella probe denied, local planning preserved.");
