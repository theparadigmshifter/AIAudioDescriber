import { JOB_KINDS } from "@shared/jobs";
import { isUsableGap, maxCharsForGap } from "@shared/timing";
import { registerJobHandlers } from "../services/job-handlers";
import { JobRunner } from "../services/jobs";
import { MemStorage } from "../storage";
import { KokoroEngine } from "../services/tts/engines";
import { voiceRouter } from "../routes/voice";
import fx from "../../contracts/narratecue/v1/fixtures.json";
import { isCompletedJob, supportsFinalSummary } from "../../contracts/narratecue/v1/checks";
import preview from "../../contracts/narratecue/v1/ai-studio.json";
import { sceneEvidence } from "@shared/cue-evidence";
import { evidenceScore, visualQc2, visualQc, visualFit, visualReport, visualRequest } from "@shared/visual-review";

test("Zol10 v1 job kinds all have a registered handler", () => {
  const runner = new JobRunner(new MemStorage(), {});
  const register = jest.spyOn(runner, "register");
  registerJobHandlers(runner);
  const expected = [...fx.jobKinds].sort();
  expect([...JOB_KINDS].sort()).toEqual(expected);
  expect(register.mock.calls.map(([kind]) => kind).sort()).toEqual(expected);
});

test("Zol10 plans cannot be mistaken for finished media", () => {
  const remote = { ok: true, jobId: "job-1", jobKind: "ad_mix", source: "remote_narratecue", status: "done" };
  const completed = (job: unknown) => isCompletedJob(job, "ad_mix", "job-1");
  expect(completed(remote)).toBe(true);
  for (const invalid of [fx.localPlan, fx.localVideo, { ...remote, source: "local_manifest" },
    { ...remote, jobId: "job-2" }, { ...remote, jobKind: "transcribe" },
    ...["queued", "running", "failed", "cancelled"].map(status => ({ ...remote, status }))]) {
    expect(completed(invalid)).toBe(false);
  }
});

test.each(fx.healthCases)("v1 service identity and capabilities, case %#", ({ status, body, compatible }) => {
  expect(supportsFinalSummary(status, body)).toBe(compatible);
});

test("the editor's gap policy and local voices stay distinct from promo defaults", () => {
  expect(isUsableGap(fx.gap.ms / 1000)).toBe(fx.gap.editorUsable);
  expect(maxCharsForGap(fx.gap.ms / 1000)).toBe(fx.gap.editorMaxChars);
  const voices = new KokoroEngine().voices();
  expect(voices.filter(v => fx.umbrellaVoices.includes(v.id))).toEqual([]);
});

test("mix and film downloads are separate registered GET routes", () => {
  const paths = voiceRouter.stack.flatMap(({ route }) =>
    route?.stack.some(handler => handler.method === "get") ? [route.path] : []);
  expect(paths).toEqual(expect.arrayContaining([...fx.outputs.ad_mix, ...fx.outputs.publish_pack]));
});

test("the AI Studio example matches the protected routes, review schema and NarrateCue timing", () => {
  const posts = voiceRouter.stack.flatMap(({ route }) =>
    route?.stack.some(handler => handler.method === "post") ? ["POST /api" + route.path] : []);
  expect(posts).toEqual(expect.arrayContaining([preview.interfaces.scene, preview.interfaces.movement]));
  expect([...preview.preserveJobs].sort()).toEqual([...JOB_KINDS].sort());
  const scene = sceneEvidence.parse(preview.scene);
  const movement = visualReport.parse(preview.movement);
  const qc = visualQc.parse({ ...preview.movementQc, report: movement });
  const qc2 = visualQc2.parse({ ...preview.objectQc, report: movement, checks: qc.checks });
  const { before, focus, after } = qc2.objects[0];
  expect([before, focus, after].map(i => movement.samplesMs[i])).toEqual([7167, 7667, 8167]);
  expect(evidenceScore(qc.checks[0])).toBe(preview.expectedPreview.evidenceScore);
  const request = visualRequest.parse(preview.interfaces.movementRequest);
  expect(request).toEqual({ revision: scene.revision, anchorMs: movement.anchorMs });
  expect(movement.hints).toHaveLength(1);
  expect(movement.hints[0]).toMatchObject({ kind: "face_each_other", region: "pair" });
  const { text, beforeMs, afterMs, duringSpeech, possibleStartMs, maxChars } = preview.expectedPreview;
  expect(visualFit(scene, movement, 0, text)).toMatchObject({
    before: beforeMs, after: afterMs, duringSpeech, window: { startMs: possibleStartMs, maxChars },
  });
});
