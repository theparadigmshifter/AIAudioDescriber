/**
 * DbStorage against a real Postgres. Runs only when TEST_DATABASE_URL points
 * at a throwaway database (every table in it is emptied), e.g.
 *   TEST_DATABASE_URL=postgres://aiad@localhost:55432/aiad_test npx jest db-storage
 * Never point it at Neon or any database with real projects.
 */
import { sql } from "drizzle-orm";
import { JobRunner } from "../services/jobs";
import { DbStorage } from "../db-storage";
import { closeDatabase, getDb, migrateDatabase } from "../db";
import { endSessionsOf } from "../auth";
import type { InsertFile, InsertScriptSegment } from "@shared/schema";

const url = process.env.TEST_DATABASE_URL;
const maybe = url ? describe : describe.skip;

maybe("DbStorage (Postgres)", () => {
  const storage = new DbStorage(() => getDb(url));

  beforeAll(async () => {
    await migrateDatabase(url);
  });
  beforeEach(async () => {
    await getDb(url).execute(sql`TRUNCATE files, script_segments, users, processing_configs, user_sessions, pronunciations, voice_takes, segment_comments, jobs, locks RESTART IDENTITY CASCADE`);
  });
  afterAll(async () => {
    await closeDatabase();
  });

  const file = (over: Partial<InsertFile> = {}): InsertFile => ({
    filename: "clip.mp4", originalName: "clip.mp4", size: 1234, mimeType: "video/mp4", s3Key: "uploads/clip.mp4", ...over,
  } as InsertFile);
  const line = (fileId: number, order: number, over: Partial<InsertScriptSegment> = {}): InsertScriptSegment => ({
    fileId, type: "ad", startMs: 1000 * order + 250, endMs: 1000 * order + 900, order, ...over,
  } as InsertScriptSegment);

  it("lists, re-passwords and removes accounts (testers page)", async () => {
    const a = await storage.createUser({ username: "studio-owner", password: "h1" });
    const b = await storage.createUser({ username: "ana", password: "h2" });
    expect(await storage.listUsers()).toEqual([{ id: a.id, username: "studio-owner" }, { id: b.id, username: "ana" }]);
    expect(await storage.setUserPassword(b.id, "h3")).toBe(true);
    expect((await storage.getUser(b.id))!.password).toBe("h3");
    expect(await storage.setUserPassword(999, "x")).toBe(false);
    expect(await storage.deleteUser(b.id)).toBe(true);
    expect(await storage.deleteUser(b.id)).toBe(false);
    expect((await storage.listUsers()).map((u) => u.username)).toEqual(["studio-owner"]);
  });

  it("signs one person out everywhere, leaving everyone else signed in", async () => {
    const add = (sid: string, sess: object) =>
      getDb(url).execute(sql`INSERT INTO user_sessions (sid, sess, expire) VALUES (${sid}, ${JSON.stringify(sess)}::json, now() + interval '1 day')`);
    await add("a1", { cookie: {}, userId: 2, username: "ana" });
    await add("a2", { cookie: {}, userId: 2, username: "ana" });
    await add("o1", { cookie: {}, userId: 1, username: "studio-owner" });
    await add("x1", { cookie: {} }); // signed out visitor
    const saved = process.env.DATABASE_URL;
    process.env.DATABASE_URL = url;
    try {
      await endSessionsOf(2);
    } finally {
      process.env.DATABASE_URL = saved;
    }
    const left = await getDb(url).execute(sql`SELECT sid FROM user_sessions ORDER BY sid`);
    expect(left.rows.map((r) => r.sid)).toEqual(["o1", "x1"]);
  });

  it("keeps a project with defaults and returns newest first", async () => {
    const a = await storage.createFile(file({ filename: "a.mp4" }));
    const b = await storage.createFile(file({ filename: "b.mp4" }));
    expect(a.status).toBe("uploaded");
    expect(a.audience).toBe("general");
    expect(a.s3Url).toBeNull();
    expect((await storage.getFiles()).map((f) => f.id)).toEqual([b.id, a.id]);
    expect(await storage.getFile(a.id)).toMatchObject({ filename: "a.mp4" });
  });

  it("keeps who owns a project; only moveFiles changes it; removing the person leaves it ownerless", async () => {
    const ana = await storage.createUser({ username: "own-ana", password: "x" });
    const boss = await storage.createUser({ username: "own-boss", password: "x" });
    const f = await storage.createFile({ ...file(), ownerId: ana.id });
    expect(f.ownerId).toBe(ana.id);
    await storage.updateFile(f.id, { ownerId: boss.id, status: "transcribed" });
    expect((await storage.getFile(f.id))!.ownerId).toBe(ana.id);
    expect(await storage.moveFiles(ana.id, boss.id)).toBe(1);
    expect((await storage.getFile(f.id))!.ownerId).toBe(boss.id);
    await storage.deleteUser(boss.id); // the database clears the link rather than refusing
    expect((await storage.getFile(f.id))!.ownerId).toBeNull();
  });

  it("drops unknown fields instead of failing", async () => {
    const f = await storage.createFile({ ...file(), notAColumn: "x" } as unknown as InsertFile);
    const g = await storage.updateFile(f.id, { status: "transcribed", notAColumn: 1 } as never);
    expect(g.status).toBe("transcribed");
  });

  it("stores times in milliseconds and description text exactly as written", async () => {
    const f = await storage.createFile(file());
    const text = "  She opens the door — slowly.\nRain.  ";
    const s = await storage.createScriptSegment(line(f.id, 1, { startMs: 61_237, endMs: 63_004, description: text }));
    const back = await storage.getScriptSegment(s.id);
    expect(back).toMatchObject({ startMs: 61_237, endMs: 63_004, description: text });
  });

  it("returns script lines in order", async () => {
    const f = await storage.createFile(file());
    await storage.createScriptSegment(line(f.id, 2));
    await storage.createScriptSegment(line(f.id, 0));
    await storage.createScriptSegment(line(f.id, 1));
    expect((await storage.getScriptSegments(f.id)).map((s) => s.order)).toEqual([0, 1, 2]);
  });

  it("deleting a project deletes its script lines", async () => {
    const f = await storage.createFile(file());
    await storage.createScriptSegment(line(f.id, 0));
    await storage.deleteFile(f.id);
    expect(await storage.getFile(f.id)).toBeUndefined();
    expect(await storage.getScriptSegments(f.id)).toEqual([]);
    await expect(storage.deleteFile(f.id)).rejects.toThrow("File not found");
  });

  it("a new transcript clears an unwritten script but keeps written work", async () => {
    const blank = await storage.createFile(file());
    await storage.createScriptSegment(line(blank.id, 0));
    await storage.updateFile(blank.id, { transcript: [] });
    expect(await storage.getScriptSegments(blank.id)).toEqual([]);

    const written = await storage.createFile(file());
    await storage.createScriptSegment(line(written.id, 0, { description: "A lighthouse at dusk." }));
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    await storage.updateFile(written.id, { transcript: [] });
    warn.mockRestore();
    expect(await storage.getScriptSegments(written.id)).toHaveLength(1);
  });

  it("two requests building the same script at once make one copy", async () => {
    const f = await storage.createFile(file());
    const rows = [0, 1, 2].map((i) => line(f.id, i));
    const [x, y] = await Promise.all([storage.createScriptIfEmpty(f.id, rows), storage.createScriptIfEmpty(f.id, rows)]);
    expect(x).toHaveLength(3);
    expect(y).toHaveLength(3);
    expect(await storage.getScriptSegments(f.id)).toHaveLength(3);
  });

  it("keeps users and one processing config", async () => {
    const u = await storage.createUser({ username: "tester", password: "scrypt$x" });
    expect(await storage.getUserByUsername("tester")).toMatchObject({ id: u.id });
    await expect(storage.createUser({ username: "tester", password: "y" })).rejects.toThrow();
    const c1 = await storage.createOrUpdateProcessingConfig({ audioQuality: "high" } as never);
    const c2 = await storage.createOrUpdateProcessingConfig({ audioQuality: "low" } as never);
    expect(c2.id).toBe(c1.id);
    expect((await storage.getProcessingConfig())?.audioQuality).toBe("low");
  });

  it("keeps each user's pronunciations and a line's takes", async () => {
    const ana = await storage.createUser({ username: "ana", password: "h" });
    const ben = await storage.createUser({ username: "ben", password: "h" });
    const p = await storage.addPronunciation(ana.id, "bows his head", "bowz his head");
    expect((await storage.listPronunciations(ana.id)).map((r) => r.sayAs)).toEqual(["bowz his head"]);
    expect(await storage.listPronunciations(ben.id)).toEqual([]);
    expect(await storage.deletePronunciation(p.id, ben.id)).toBe(false); // not ben's
    expect(await storage.deletePronunciation(p.id, ana.id)).toBe(true);

    const f = await storage.createFile(file());
    const seg = await storage.createScriptSegment(line(f.id, 0));
    const t = { fileId: f.id, segmentId: seg.id, userId: ana.id, text: "He bows.", spokenText: "He bowz.", engine: "silent",
      voice: "af_heart", baseSpeedMilli: 1000, speedMilli: 1000, durationMs: 900, availableMs: 450, fits: false };
    await storage.createTake(t);
    const second = await storage.createTake({ ...t, baseSpeedMilli: 950 });
    expect((await storage.listTakes(seg.id)).map((x) => x.id)).toEqual([second.id, second.id - 1]);
    expect((await storage.getTake(second.id))?.baseSpeedMilli).toBe(950);
  });

  it("keeps line review: status, locked take and comments", async () => {
    const f = await storage.createFile(file());
    const seg = await storage.createScriptSegment(line(f.id, 0, { description: "She waves." }));
    expect(seg.reviewStatus).toBe("draft");
    const take = await storage.createTake({
      fileId: f.id, segmentId: seg.id, userId: null, text: "She waves.", spokenText: "She waves.", engine: "silent", voice: "v",
      baseSpeedMilli: 1000, speedMilli: 1000, durationMs: 900, availableMs: 650, fits: false,
    });
    const locked = await storage.updateScriptSegment(seg.id, { reviewStatus: "locked", lockedTakeId: take.id });
    expect(locked).toMatchObject({ reviewStatus: "locked", lockedTakeId: take.id });

    const c1 = await storage.addComment({ fileId: f.id, segmentId: seg.id, userId: null, body: "Who waves?" });
    await storage.addComment({ fileId: f.id, segmentId: seg.id, userId: null, body: "Name her." });
    expect(await storage.countOpenComments(f.id)).toEqual({ [seg.id]: 2 });
    await storage.setCommentResolved(c1.id, true);
    expect(await storage.countOpenComments(f.id)).toEqual({ [seg.id]: 1 });
    expect((await storage.listComments(seg.id)).map((c) => c.resolvedAt !== null)).toEqual([true, false]);
  });

  it("keeps the AI spending ledger after the project is deleted", async () => {
    const f = await storage.createFile(file());
    const before = new Date(Date.now() - 1000);
    const row = await storage.recordAiUsage({
      userId: null, fileId: f.id, kind: "draft", provider: "anthropic", model: "claude-haiku-5-5",
      inputTokens: 1200, outputTokens: 40, audioMs: null, costMicroUsd: 140,
    });
    expect(row.id).toBeGreaterThan(0);
    await storage.deleteFile(f.id);
    const rows = (await storage.listAiUsageSince(before)).filter((r) => r.id === row.id);
    expect(rows).toEqual([expect.objectContaining({ fileId: null, costMicroUsd: 140, model: "claude-haiku-5-5" })]);
    expect(await storage.listAiUsageSince(new Date(Date.now() + 60_000))).toEqual([]);
  });

  it("stores ledger instants in UTC even in a non-UTC session", async () => {
    await getDb(url).transaction(async tx => {
      await tx.execute(sql`SET LOCAL TIME ZONE 'America/New_York'`);
      const ledger = new DbStorage(() => tx);
      const before = Date.now() - 1000;
      const row = await ledger.recordAiUsage({
        userId: null, fileId: null, kind: "draft", provider: "fixture", model: "test",
        inputTokens: 1, outputTokens: 1, audioMs: null, costMicroUsd: 1,
      });
      expect(row.createdAt.getTime()).toBeGreaterThanOrEqual(before);
      expect(row.createdAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
      // The daily limit resets at UTC midnight, even during daylight saving.
      await tx.execute(sql`UPDATE ai_usage SET created_at = '2026-07-02 00:00:00' WHERE id = ${row.id}`);
      const since = (iso: string) => ledger.listAiUsageSince(new Date(iso)).then(rows => rows.map(r => r.id));
      expect(await since("2026-07-02T00:00:00.000Z")).toContain(row.id);
      expect(await since("2026-07-02T00:00:00.001Z")).not.toContain(row.id);
    });
  });

  it("jobs: one active per kind and project; two servers never take the same job", async () => {
    const f = await storage.createFile(file());
    const g = await storage.createFile(file());
    const a = await storage.createJob({ fileId: f.id, kind: "draft_all" });
    const again = await storage.createJob({ fileId: f.id, kind: "draft_all" });
    expect(a.created).toBe(true);
    expect(again).toMatchObject({ created: false, job: { id: a.job.id } });
    await storage.createJob({ fileId: g.id, kind: "draft_all" });
    await storage.createJob({ fileId: f.id, kind: "transcribe" });

    // Three servers at the same moment: each takes a different job.
    const taken = await Promise.all(["s1", "s2", "s3"].map((w) => storage.claimJob(w, 60_000, ["draft_all", "transcribe"])));
    const ids = taken.map((j) => j?.id);
    expect(new Set(ids).size).toBe(3);
    expect(await storage.claimJob("s4", 60_000, ["draft_all", "transcribe"])).toBeUndefined();

    // Only the holder can change it; progress and outcome stick.
    const mine = taken[0]!;
    expect(await storage.updateHeldJob(mine.id, "someone-else", { progressDone: 9 })).toBeUndefined();
    expect(await storage.updateHeldJob(mine.id, mine.lockedBy!, { progressDone: 3, progressTotal: 5 })).toMatchObject({ progressDone: 3, progressTotal: 5 });

    // A running job asked to stop keeps running until its next step; a waiting one stops now.
    expect(await storage.requestJobCancel(mine.id)).toMatchObject({ status: "running", cancelRequested: true });
    const h = await storage.createFile(file());
    const w = await storage.createJob({ fileId: h.id, kind: "ad_track" });
    expect(await storage.requestJobCancel(w.job.id)).toMatchObject({ status: "cancelled" });
    expect((await storage.listJobs(f.id)).map((j) => j.kind)).toEqual(["transcribe", "draft_all"]);
  });

  it("jobs: a job whose lease ran out is taken again, counting an attempt", async () => {
    const f = await storage.createFile(file());
    const { job } = await storage.createJob({ fileId: f.id, kind: "ad_track" });
    await storage.claimJob("crashed", -1000, ["ad_track"]);
    const next = await storage.claimJob("new", 60_000, ["ad_track"]);
    expect(next).toMatchObject({ id: job.id, attempts: 2, lockedBy: "new" });
  });

  it.each([true, false])("job recovery after a provider step, saved=%s", async (saved) => {
    const f = await storage.createFile(file());
    const { job } = await storage.createJob({ fileId: f.id, kind: "draft_all", maxAttempts: 3 });
    const first = new JobRunner(storage, {
      draft_all: { maxAttempts: 3, timeoutMs: 10_000, async run(ctx) {
        await ctx.beforePaidStep();
        if (saved) await ctx.progress(1, 2, true);
        // Simulate a stopped process before the job can finish.
        await storage.updateHeldJob(job.id, ctx.job.lockedBy!, { lockedBy: null, lockedUntil: new Date(0) });
      } },
    });
    await first.tick();
    await first.idle();
    const resume = jest.fn(async () => "resumed");
    const next = new JobRunner(storage, { draft_all: { maxAttempts: 3, timeoutMs: 10_000, run: resume } });
    await next.tick();
    await next.idle();
    expect(resume).toHaveBeenCalledTimes(saved ? 1 : 0);
    expect(await storage.getJob(job.id)).toMatchObject({ attempts: 2, status: saved ? "done" : "failed", result: saved ? "resumed" : null });
  });

  it("locks: held by one at a time, free again when released or expired", async () => {
    expect(await storage.takeLock("ai:draft:1:2", "a", 60_000)).toBe(true);
    expect(await storage.takeLock("ai:draft:1:2", "b", 60_000)).toBe(false);
    await storage.releaseLock("ai:draft:1:2", "b"); // not b's: nothing happens
    expect(await storage.takeLock("ai:draft:1:2", "b", 60_000)).toBe(false);
    await storage.releaseLock("ai:draft:1:2", "a");
    expect(await storage.takeLock("ai:draft:1:2", "b", 60_000)).toBe(true);
    expect(await storage.takeLock("ai:x", "a", -1)).toBe(true); // already expired
    expect(await storage.takeLock("ai:x", "b", 60_000)).toBe(true);
  });
});
