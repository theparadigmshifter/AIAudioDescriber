import express from "express";
import request from "supertest";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { storage } from "../storage";
import { projectGate } from "../auth/project-access";
import { voiceRouter } from "../routes/voice";
import { UPLOADS_DIR } from "../services/media-store";
import { inspectCue, sceneEvidence } from "@shared/cue-evidence";
import { analyzeScene, cueSnapshot, soundRanges } from "../services/scene-check";
import { speechRanges, onsetsFromScores } from "../services/speech-onsets";

const name = `check-${randomUUID()}.mp4`;
const path = join(UPLOADS_DIR, name);
const userId = 42;
let fileId: number, segmentId: number;
function check(user = userId, id = segmentId, kind = "scene-check") {
  const app = express();
  app.use(express.json());
  app.use((req, _, next) => { Object.assign(req, { session: { userId: user } }); next(); });
  app.use("/api", projectGate(storage), voiceRouter);
  return request(app).post(`/api/script/${fileId}/segments/${id}/${kind}`);
}
const snapshot = async () => (await cueSnapshot(fileId, segmentId))!;

beforeAll(async () => {
  mkdirSync(UPLOADS_DIR, { recursive: true });
  // Nonzero seek offset, small movement and a hard cut during dialogue,
  // a tone, then a reveal inside the available pause.
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i",
    "color=black:s=320x180:r=24:d=12,drawbox=x=5:y=10:w=60:h=50:color=white:t=fill:enable='gte(t,3.25)',drawbox=color=white:t=fill:enable='between(t,4.5,8.99)'",
    "-f", "lavfi", "-i", "sine=f=1100:d=0.6,adelay=6100,apad=whole_dur=12",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", path]);
  const file = await storage.createFile({ ownerId: userId, fileName: name, filename: name, originalName: name,
    mimeType: "video/mp4", size: 100, s3Key: "local/" + name, metadata: { duration: 12 } });
  fileId = file.id;
  await storage.createScriptSegment({ fileId, type: "dialog", startMs: 2100, endMs: 5500, order: 0, originalText: "Secret dialogue" });
  const ad = await storage.createScriptSegment({ fileId, type: "ad", startMs: 5000, endMs: 11000, order: 1, description: "Private narration" });
  segmentId = ad.id;
  const take = { segmentId, fileId, userId, text: ad.description, spokenText: ad.description,
    engine: "fixture", voice: "demo", baseSpeedMilli: 1000, speedMilli: 1000, durationMs: 2100, availableMs: 5800, fits: true };
  const locked = await storage.createTake(take);
  for (let i = 0; i < 21; i++) await storage.createTake({ ...take, durationMs: 1700 });
  await storage.updateScriptSegment(segmentId, { reviewStatus: "locked", lockedTakeId: locked.id });
});

afterAll(() => rmSync(path, { force: true }));

it("times changes against the original cut, protects dialogue and the tone, and checks the locked take without edits", async () => {
  const before = await snapshot();
  const response = await check().expect(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.text).not.toMatch(/Private narration|Secret dialogue|\.mp4|local\/|https?:|lockedTakeId/);
  const report = sceneEvidence.parse(response.body);
  expect(report.gap).toEqual({ startMs: 5000, endMs: 11000 });
  expect(report.take).toEqual({ startMs: 5000, durationMs: 2100 });
  expect(report.events.map(e => [e.kind, e.startMs])).toEqual([["picture_change", 3250], ["cut", 4500], ["cut", 9000]]);
  expect(report.protected).toContainEqual({ source: "script", reason: "speech", startMs: 2100, endMs: 5500 });
  const sound = report.protected.find(r => r.source === "levels" && Math.abs(r.startMs - 6100) <= 50);
  expect(sound?.endMs).toBeGreaterThanOrEqual(6700);
  const qc = inspectCue(report, before.input, "frame-4500");
  expect(qc.windows.some(w => w.startMs >= 6700 && w.endMs === 10800)).toBe(true);
  expect(qc.reasons).toEqual(expect.arrayContaining(["check_picture", "take_outside_window"]));
  expect(inspectCue(report, before.input, "frame-9000").windows).toEqual([{ startMs: 9000, endMs: 10800, maxChars: 27 }]);
  expect(() => inspectCue(report, before.input, "unknown")).toThrow();
  expect(await snapshot()).toEqual(before);
}, 30000);

it("rejects private and foreign lines before decoding", async () => {
  await check(43).expect(404);
  await check(0).expect(401);
  await check(userId, 888888).expect(404);
  const dialogue = (await storage.getScriptSegments(fileId)).find(r => r.type === "dialog")!;
  await check(userId, dialogue.id).expect(404);
});

it("checks access, revision and range before starting optional vision and keeps the locked line intact", async () => {
  const before = await snapshot();
  const payload = { revision: before.input.revision, anchorMs: 4500 };
  const visual = (user = userId) => check(user, segmentId, "visual-check");
  const previous = process.env.NARRATECUE_VISION_PYTHON;
  try {
    process.env.NARRATECUE_VISION_PYTHON = path + ".missing";
    await visual(43).send(payload).expect(404);
    await visual(0).send(payload).expect(401);
    await visual().send({ ...payload, mediaUrl: "file:///other" }).expect(400);
    await visual().send({ ...payload, revision: "0".repeat(24) }).expect(409);
    await visual().send({ ...payload, anchorMs: 0 }).expect(400);
    await visual().send({ ...payload, anchorMs: 11000 }).expect(400);
    await visual().send(payload).expect("Cache-Control", "no-store").expect(503);
    expect(await snapshot()).toEqual(before);
  } finally {
    if (previous === undefined) delete process.env.NARRATECUE_VISION_PYTHON;
    else process.env.NARRATECUE_VISION_PYTHON = previous;
  }
});

it("rejects results if the script timing changed during analysis", async () => {
  const read = storage.getScriptSegments.bind(storage);
  const spy = jest.spyOn(storage, "getScriptSegments").mockImplementationOnce(read)
    .mockImplementationOnce(async id => (await read(id)).map(r => ({ ...r, startMs: r.startMs + 1 })));
  try { await check().expect(409); } finally { spy.mockRestore(); }
}, 30000);

it("labels missing speech detection and protects a truncated soundtrack", async () => {
  const old = process.env.VAD_MODEL_PATH;
  try {
    process.env.VAD_MODEL_PATH = path + ".absent";
    const { input } = await snapshot();
    const data = await analyzeScene({ input: { ...input, take: undefined, gap: { startMs: 10_000, endMs: 15_000 }, durationMs: 15_000 }, dialogue: [] }, path);
    expect(data.speechSource).toBe("unavailable");
    expect(data.protected.some(r => r.source === "unread" && r.endMs === 15000)).toBe(true);
    expect(inspectCue(data, input).reasons).toContain("check_audio");
  } finally {
    if (old === undefined) delete process.env.VAD_MODEL_PATH;
    else process.env.VAD_MODEL_PATH = old;
  }
}, 30000);

it("joins a brief hesitation, keeps speech at EOF and retains drift onsets", () => {
  const scores = [0, .8, .1, .8, ...Array(8).fill(.1), .9];
  expect(speechRanges(scores)).toEqual([{ startMs: 32, endMs: 128 }, { startMs: 384, endMs: 416 }]);
  expect(onsetsFromScores(scores)).toEqual([32, 384]);
  expect(speechRanges([0, 0])).toEqual([]);
});

it("retains a quiet transient's tail and leaves silence alone", () => {
  const levels = [...Array(20).fill(-80), ...Array(12).fill(-48), ...Array(6).fill(-80)];
  expect(soundRanges(levels)).toEqual([{ startMs: 1000, endMs: 1600 }]);
  expect(soundRanges(Array(40).fill(-120))).toEqual([]);
  // Moment chips suppress close hits. A fit check must protect both.
  const pair = Array(50).fill(-80);
  pair[21] = pair[34] = -18;
  expect(soundRanges(pair)).toEqual([{ startMs: 1050, endMs: 1350 }, { startMs: 1700, endMs: 2000 }]);
});

it("keeps the legacy movement response and returns scoped QC only on request", async () => {
  const vision = await import("../services/visual-review");
  const before = await snapshot();
  const { projectRef, revision } = before.input;
  const payload = { revision, anchorMs: 4500 };
  const hint = { kind: "brows_up" as const, region: "frame" as const, before: 0, after: 3 };
  const report = { version: "visual-review-1" as const, projectRef, revision, segmentId,
    timeBasis: "source-ms" as const, anchorMs: 4500, samplesMs: [4100, 4200, 4300, 4400, 4500],
    reviewRequired: true as const, hints: [hint] };
  const qc = { version: "visual-qc-1" as const, report, checks: [{ ...hint, earlier: false, later: true }] };
  const enabled = jest.spyOn(vision, "localVisionAvailable").mockReturnValue(true);
  const review = jest.spyOn(vision, "reviewVisuals").mockResolvedValue(qc);
  try {
    const visual = () => check(userId, segmentId, "visual-check");
    await visual().send(payload).expect(200, report);
    await visual().set("X-NarrateCue-Visual-QC", "1").send(payload).expect(200, qc);
    await visual().set("X-NarrateCue-Visual-QC", "1").send({ ...payload, revision: "e".repeat(24) }).expect(409);
    const qc2 = { ...qc, version: "visual-qc-2" as const, objects: [
      { kind: "toward_mouth" as const, before: 0, focus: 2, after: 4, gap: true },
    ] };
    review.mockResolvedValueOnce(qc2);
    await visual().set("X-NarrateCue-Visual-QC", "2").send(payload).expect(200, qc2);
    expect(review).toHaveBeenCalledTimes(3);
    expect(review.mock.calls.map(args => args[3])).toEqual([false, false, true]);
    expect(await snapshot()).toEqual(before);
  } finally {
    enabled.mockRestore();
    review.mockRestore();
  }
});
