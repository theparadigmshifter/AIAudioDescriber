import express from "express";
import request from "supertest";
import { z } from "zod/v4";
import { setupAuth } from "../auth";
import { hashPassword } from "../auth/passwords";
import { projectGate } from "../auth/project-access";
import { MemStorage } from "../storage";
import { QC_VERSION } from "@shared/audio-qc";
import { createLocalBridge, localBridgeEnabled } from "../routes/zol10";
import { readFinalSummary, summaryPaths, summaryReference, summaryShape, type SummaryReference } from "../../contracts/narratecue/v1/final-summary";
import sample from "../../contracts/narratecue/v1/final-example.json";
import schema from "../../contracts/narratecue/v1/final-summary.schema.json";

const env = { ...process.env };
const app = express();
const store = new MemStorage();
const password = "local test fixture only";
const signIn = async (username: string) => {
  const agent = request.agent(app);
  await agent.post("/api/auth/login").send({ username, password }).expect(200);
  return agent;
};
let alice: Awaited<ReturnType<typeof signIn>>;
let userId: number;
let now = 0;
const path = (fileId: number) => "/api" + summaryPaths.reference.replace(":fileId", String(fileId));
const summary = "/api" + summaryPaths.summary;
const reference = async (fileId: number) => summaryReference.parse((await alice.post(path(fileId)).expect(200)).body);
const read = async (url: string, body?: SummaryReference) =>
  body ? alice.post("/api" + url).send(body) : alice.get("/api" + url);

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.AIAD_OWNER_USERNAME;
  app.use(express.json());
  setupAuth(app, store);
  app.use("/api", projectGate(store), createLocalBridge(store, () => now));
  const hash = await hashPassword(password);
  userId = (await store.createUser({ username: "alice", password: hash })).id;
  await store.createUser({ username: "other", password: hash });
  alice = await signIn("alice");
});
afterAll(() => { process.env = env; });
afterEach(() => { jest.restoreAllMocks(); });

async function project() {
  const name = "Secret feature.mp4";
  return store.createFile({ ownerId: userId, fileName: name, filename: name, originalName: name,
    mimeType: "video/mp4", size: 100, s3Key: "local/" + name, metadata: { duration: 12 } });
}
async function line() {
  const { id: fileId } = await project();
  return store.createScriptSegment({ fileId, type: "ad", startMs: 1200, endMs: 6000,
    order: 0, description: "Private narration", reviewStatus: "approved" });
}

test("development opt-in only, signed-in loopback, no forwarded hosts", async () => {
  const enabled = { NODE_ENV: "development", NARRATECUE_ZOL10_LOCAL: "1" };
  expect(localBridgeEnabled(enabled)).toBe(true);
  expect(localBridgeEnabled({ ...enabled, NODE_ENV: "production" })).toBe(false);
  expect(localBridgeEnabled({ NODE_ENV: "development" })).toBe(false);
  const health = "/api" + summaryPaths.health;
  await request(app).get(health).expect(401);
  await request(app).post(summary).send({}).expect(401);
  await alice.get(health).set("Host", "example.invalid").expect(404);
  await alice.get(health).set("X-Forwarded-For", "127.0.0.1").expect(404);
  await alice.get(health).expect("Cache-Control", "no-store").expect(200,
    { ok: true, service: "narratecue", schemaVersion: "1.0" });
});

test("the JSON schema and synthetic AI Studio response match the real route and reader", async () => {
  expect(z.toJSONSchema(summaryShape)).toEqual(schema);
  const row = await line();
  const ref = await reference(row.fileId);
  const result = await readFinalSummary(read, ref);
  expect(result).toEqual({ mode: "review", blocks: 1, warnings: 1, deliveryAuthorized: false,
    summary: { ...sample, ...ref } });
  expect(JSON.stringify(result)).not.toMatch(/secret|private|alice|local\/|sid|message|values/i);
  await alice.post(summary).send({ ...ref, approvedForExport: true }).expect(400);
  await alice.post(summary).send({ ...ref, revision: "0".repeat(32) }).expect(409);
});

test("an empty project stays empty", async () => {
  const file = await project();
  const create = jest.spyOn(store, "createScriptSegment");
  const result = await readFinalSummary(read, await reference(file.id));
  expect(result).toMatchObject({ mode: "review", summary: { lines: 0, readyText: false, readyAudio: false, items: [{ code: "no_lines" }] } });
  expect(create).not.toHaveBeenCalled();
  expect(await store.getScriptSegments(file.id)).toEqual([]);
});

test("other users, other sessions, revoked ownership and expired links cannot read", async () => {
  const file = await project();
  const ref = await reference(file.id);
  const other = await signIn("other");
  await other.post(path(file.id)).expect(404);
  await other.post(summary).send(ref).expect(404);
  await (await signIn("alice")).post(summary).send(ref).expect(404);
  now += 600_000;
  await alice.post(summary).send(ref).expect(404);
  const renewed = await reference(file.id);
  expect(renewed.projectRef).not.toBe(ref.projectRef);
  await alice.post(summary).send(ref).expect(404);
  await store.moveFiles(userId, 777);
  await alice.post(summary).send(renewed).expect(404);
});

test("text edits and new open comments invalidate earlier reviews, even at the same timecode", async () => {
  const row = await line();
  const first = await reference(row.fileId);
  await store.updateScriptSegment(row.id, { description: "New wording" });
  expect(await readFinalSummary(read, first)).toMatchObject({ mode: "plan-only", reason: "stale" });
  const second = await reference(row.fileId);
  await store.addComment({ fileId: row.fileId, segmentId: row.id, userId, body: "unpublished note" });
  await alice.post(summary).send(second).expect(409);
  const result = await readFinalSummary(read, await reference(row.fileId));
  expect(result).toMatchObject({ mode: "review", blocks: 2, summary: { readyText: false } });
  expect(JSON.stringify(result)).not.toContain("unpublished note");
});

test("a concurrent retime while reading saved takes cannot return a stale green light", async () => {
  const row = await line();
  const ref = await reference(row.fileId);
  jest.spyOn(store, "listTakes").mockImplementationOnce(async () => {
    await store.updateScriptSegment(row.id, { startMs: 1400 });
    return [];
  });
  await alice.post(summary).send(ref).expect(409);
});

test("missing QC is reported without saving it, a stored click is advisory, a take swap invalidates the reference", async () => {
  const row = await line();
  const take = { segmentId: row.id, fileId: row.fileId, userId, text: row.description,
    spokenText: row.description, engine: "fixture", voice: "demo", baseSpeedMilli: 1000,
    speedMilli: 1000, durationMs: 1600, availableMs: 4600, fits: true };
  const first = await store.createTake(take);
  await store.updateScriptSegment(row.id, { reviewStatus: "locked", lockedTakeId: first.id });
  const save = jest.spyOn(store, "setTakeQc");
  const ref = await reference(row.fileId);
  expect(await readFinalSummary(read, ref)).toMatchObject({ mode: "review", blocks: 1,
    summary: { readyText: true, readyAudio: false, items: expect.arrayContaining([expect.objectContaining({ code: "qc_pending" })]) } });
  expect(save).not.toHaveBeenCalled();
  const qc = { v: QC_VERSION, peakDb: -10, speechDb: -20, findings: [{ kind: "click" as const, atMs: 100 }] };
  await store.setTakeQc(first.id, qc);
  await alice.post(summary).send(ref).expect(409);
  const checked = await reference(row.fileId);
  expect(await readFinalSummary(read, checked)).toMatchObject({ mode: "review", blocks: 0, warnings: 2,
    summary: { readyAudio: true, deliveryAuthorized: false,
      items: expect.arrayContaining([expect.objectContaining({ code: "audio_click", startMs: 1300 })]) } });
  const replacement = await store.createTake(take);
  await store.setTakeQc(replacement.id, qc);
  await store.updateScriptSegment(row.id, { lockedTakeId: replacement.id });
  await alice.post(summary).send(checked).expect(409);
});

const caps = { status: 200, body: { ok: true, service: "narratecue", schemaVersion: "1.0", capabilities: ["final-summary"] } };
const expected = { projectRef: sample.projectRef, revision: sample.revision };
test("capability and transport failures keep the local plan without retries", async () => {
  for (const reply of [{ status: 401 }, { status: 200, body: "<html>" }, { ...caps, body: { ...caps.body, capabilities: [] } }]) {
    const send = jest.fn().mockResolvedValue(reply);
    expect(await readFinalSummary(send, expected)).toMatchObject({ mode: "plan-only", deliveryAuthorized: false });
    expect(send).toHaveBeenCalledTimes(1);
  }
  const send = jest.fn().mockRejectedValue(new Error("unavailable"));
  expect(await readFinalSummary(send, expected)).toMatchObject({ mode: "plan-only", reason: "offline" });
  expect(send).toHaveBeenCalledTimes(1);
});

test.each([
  { projectRef: "c".repeat(32) }, { revision: "d".repeat(32) }, { schemaVersion: "2.0" },
  { source: "local_manifest" }, { deliveryAuthorized: true }, { readyAudio: true }, { rawText: "private" },
  { items: [{ ...sample.items[0], severity: "warn" }] }, { lines: 0 },
])("the consumer rejects mismatched or inconsistent responses %#", async patch => {
  const send = jest.fn().mockResolvedValueOnce(caps).mockResolvedValueOnce({ status: 200, body: { ...sample, ...patch } });
  expect(await readFinalSummary(send, expected)).toMatchObject({ mode: "plan-only", deliveryAuthorized: false });
  expect(send).toHaveBeenCalledTimes(2);
});
