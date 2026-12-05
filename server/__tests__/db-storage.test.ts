/**
 * DbStorage against a real Postgres. Runs only when TEST_DATABASE_URL points
 * at a throwaway database (every table in it is emptied), e.g.
 *   TEST_DATABASE_URL=postgres://aiad@localhost:55432/aiad_test npx jest db-storage
 * Never point it at Neon or any database with real projects.
 */
import { sql } from "drizzle-orm";
import { DbStorage } from "../db-storage";
import { closeDatabase, getDb, migrateDatabase } from "../db";
import type { InsertFile, InsertScriptSegment } from "@shared/schema";

const url = process.env.TEST_DATABASE_URL;
const maybe = url ? describe : describe.skip;

maybe("DbStorage (Postgres)", () => {
  const storage = new DbStorage(() => getDb(url));

  beforeAll(async () => {
    await migrateDatabase(url);
  });
  beforeEach(async () => {
    await getDb(url).execute(sql`TRUNCATE files, script_segments, users, processing_configs, user_sessions RESTART IDENTITY CASCADE`);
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

  it("keeps a project with defaults and returns newest first", async () => {
    const a = await storage.createFile(file({ filename: "a.mp4" }));
    const b = await storage.createFile(file({ filename: "b.mp4" }));
    expect(a.status).toBe("uploaded");
    expect(a.audience).toBe("general");
    expect(a.s3Url).toBeNull();
    expect((await storage.getFiles()).map((f) => f.id)).toEqual([b.id, a.id]);
    expect(await storage.getFile(a.id)).toMatchObject({ filename: "a.mp4" });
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
});
