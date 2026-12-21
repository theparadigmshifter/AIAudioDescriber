/**
 * Storage in Postgres (roadmap item 16): the same behaviour as MemStorage,
 * but kept across restarts. Times stay in integer milliseconds; description
 * text is stored exactly as written.
 */
import { and, asc, count, desc, eq, getTableColumns, gte, inArray, isNull, sql, type Table } from "drizzle-orm";
import {
  aiUsage, type AiUsage, type InsertAiUsage, jobs, locks, type Job, type NewJob,
  files, processingConfigs, pronunciations, scriptSegments, segmentComments, users, voiceTakes,
  type InsertVoiceTake, type SegmentComment, type PronunciationRow, type VoiceTake,
  type File, type InsertFile, type InsertProcessingConfig, type InsertScriptSegment, type InsertUser,
  type ProcessingConfig, type ScriptSegment, type User,
} from "@shared/schema";
import type { TakeQc } from "@shared/audio-qc";
import type { Db } from "./db";
import type { IStorage } from "./storage";
import { afterTranscriptChange } from "./storage-rules";

/** Only real columns go to the database; unknown keys from callers are dropped. */
function columnsOf<T extends object>(table: Table, values: T): Partial<T> {
  const cols = getTableColumns(table);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) if (k in cols && v !== undefined) out[k] = v;
  return out as Partial<T>;
}

export class DbStorage implements IStorage {
  constructor(private db: () => Db) {}

  // Users
  async getUser(id: number): Promise<User | undefined> {
    const [u] = await this.db().select().from(users).where(eq(users.id, id));
    return u;
  }
  async getUserByUsername(username: string): Promise<User | undefined> {
    const [u] = await this.db().select().from(users).where(eq(users.username, username));
    return u;
  }
  async createUser(user: InsertUser): Promise<User> {
    const [u] = await this.db().insert(users).values(user).returning();
    return u;
  }
  async listUsers(): Promise<Pick<User, "id" | "username">[]> {
    return this.db().select({ id: users.id, username: users.username }).from(users).orderBy(users.id);
  }
  async setUserPassword(id: number, passwordHash: string): Promise<boolean> {
    const r = await this.db().update(users).set({ password: passwordHash }).where(eq(users.id, id)).returning({ id: users.id });
    return r.length > 0;
  }
  async setUserLanguage(id: number, language: string): Promise<boolean> {
    const r = await this.db().update(users).set({ language }).where(eq(users.id, id)).returning({ id: users.id });
    return r.length > 0;
  }
  async deleteUser(id: number): Promise<boolean> {
    const r = await this.db().delete(users).where(eq(users.id, id)).returning({ id: users.id });
    return r.length > 0;
  }

  // Files (projects)
  async getFile(id: number): Promise<File | undefined> {
    const [f] = await this.db().select().from(files).where(eq(files.id, id));
    return f;
  }
  async getFiles(): Promise<File[]> {
    return this.db().select().from(files).orderBy(desc(files.createdAt), desc(files.id));
  }
  async moveFiles(fromUserId: number, toUserId: number): Promise<number> {
    const r = await this.db().update(files).set({ ownerId: toUserId }).where(eq(files.ownerId, fromUserId)).returning({ id: files.id });
    return r.length;
  }
  async createFile(file: InsertFile & { ownerId?: number | null }): Promise<File> {
    const [f] = await this.db().insert(files).values(columnsOf(files, file) as typeof files.$inferInsert).returning();
    return f;
  }
  async updateFile(id: number, updates: Partial<File>): Promise<File> {
    // Who owns a project only changes through moveFiles.
    const { id: _id, createdAt: _c, ownerId: _o, ...rest } = updates;
    const [f] = await this.db().update(files).set({ ...columnsOf(files, rest), updatedAt: new Date() }).where(eq(files.id, id)).returning();
    if (!f) throw new Error("File not found");
    if ("transcript" in updates) await afterTranscriptChange(this, id);
    return f;
  }
  async deleteFile(id: number): Promise<void> {
    // Its script rows go with it (ON DELETE CASCADE).
    const gone = await this.db().delete(files).where(eq(files.id, id)).returning({ id: files.id });
    if (!gone.length) throw new Error("File not found");
  }

  // Processing config (one row: the default)
  async getProcessingConfig(): Promise<ProcessingConfig | undefined> {
    const [c] = await this.db().select().from(processingConfigs).orderBy(asc(processingConfigs.id)).limit(1);
    return c;
  }
  async createOrUpdateProcessingConfig(config: InsertProcessingConfig): Promise<ProcessingConfig> {
    const existing = await this.getProcessingConfig();
    if (existing) {
      const [c] = await this.db().update(processingConfigs).set(columnsOf(processingConfigs, config)).where(eq(processingConfigs.id, existing.id)).returning();
      return c;
    }
    const [c] = await this.db().insert(processingConfigs).values(config).returning();
    return c;
  }

  // Script lines
  async getScriptSegmentsOf(fileIds: number[]): Promise<ScriptSegment[]> {
    if (!fileIds.length) return [];
    return this.db().select().from(scriptSegments).where(inArray(scriptSegments.fileId, fileIds)).orderBy(asc(scriptSegments.order), asc(scriptSegments.id));
  }
  async getScriptSegments(fileId: number): Promise<ScriptSegment[]> {
    return this.db().select().from(scriptSegments).where(eq(scriptSegments.fileId, fileId)).orderBy(asc(scriptSegments.order), asc(scriptSegments.id));
  }
  async getScriptSegment(id: number): Promise<ScriptSegment | undefined> {
    const [s] = await this.db().select().from(scriptSegments).where(eq(scriptSegments.id, id));
    return s;
  }
  async createScriptSegment(segment: InsertScriptSegment): Promise<ScriptSegment> {
    const [s] = await this.db().insert(scriptSegments).values(columnsOf(scriptSegments, segment) as InsertScriptSegment).returning();
    return s;
  }
  async updateScriptSegment(id: number, updates: Partial<ScriptSegment>): Promise<ScriptSegment> {
    const { id: _id, createdAt: _c, ...rest } = updates;
    const [s] = await this.db().update(scriptSegments).set({ ...columnsOf(scriptSegments, rest), updatedAt: new Date() }).where(eq(scriptSegments.id, id)).returning();
    if (!s) throw new Error(`Script segment with id ${id} not found`);
    return s;
  }
  async createScriptIfEmpty(fileId: number, rows: InsertScriptSegment[]): Promise<ScriptSegment[]> {
    await this.db().transaction(async (tx) => {
      // Lock the project row so a second request waits, then sees the script.
      await tx.select({ id: files.id }).from(files).where(eq(files.id, fileId)).for("update");
      const [one] = await tx.select({ id: scriptSegments.id }).from(scriptSegments).where(eq(scriptSegments.fileId, fileId)).limit(1);
      if (!one && rows.length) await tx.insert(scriptSegments).values(rows.map((r) => columnsOf(scriptSegments, r) as InsertScriptSegment));
    });
    return this.getScriptSegments(fileId);
  }

  async deleteScriptSegments(fileId: number): Promise<void> {
    await this.db().delete(scriptSegments).where(eq(scriptSegments.fileId, fileId));
  }

  // Pronunciations
  private ofUser(userId: number | null) {
    return userId === null ? isNull(pronunciations.userId) : eq(pronunciations.userId, userId);
  }
  async listPronunciations(userId: number | null): Promise<PronunciationRow[]> {
    return this.db().select().from(pronunciations).where(this.ofUser(userId)).orderBy(asc(pronunciations.id));
  }
  async addPronunciation(userId: number | null, word: string, sayAs: string): Promise<PronunciationRow> {
    const [row] = await this.db().insert(pronunciations).values({ userId, word, sayAs }).returning();
    return row;
  }
  async deletePronunciation(id: number, userId: number | null): Promise<boolean> {
    const gone = await this.db().delete(pronunciations).where(and(eq(pronunciations.id, id), this.ofUser(userId))).returning({ id: pronunciations.id });
    return gone.length > 0;
  }

  // Voice takes
  async createTake(take: InsertVoiceTake): Promise<VoiceTake> {
    const [row] = await this.db().insert(voiceTakes).values(columnsOf(voiceTakes, take) as InsertVoiceTake).returning();
    return row;
  }
  async getTake(id: number): Promise<VoiceTake | undefined> {
    const [row] = await this.db().select().from(voiceTakes).where(eq(voiceTakes.id, id));
    return row;
  }
  async setTakeQc(id: number, qc: TakeQc): Promise<void> {
    await this.db().update(voiceTakes).set({ qc }).where(eq(voiceTakes.id, id));
  }
  async listTakes(segmentId: number, limit = 20): Promise<VoiceTake[]> {
    return this.db().select().from(voiceTakes).where(eq(voiceTakes.segmentId, segmentId)).orderBy(desc(voiceTakes.id)).limit(limit);
  }
  async listFileTakes(fileId: number): Promise<VoiceTake[]> {
    return this.db().select().from(voiceTakes).where(eq(voiceTakes.fileId, fileId)).orderBy(desc(voiceTakes.id));
  }

  // Review comments
  async listComments(segmentId: number): Promise<SegmentComment[]> {
    return this.db().select().from(segmentComments).where(eq(segmentComments.segmentId, segmentId)).orderBy(asc(segmentComments.id));
  }
  async addComment(c: { fileId: number; segmentId: number; userId: number | null; body: string }): Promise<SegmentComment> {
    const [row] = await this.db().insert(segmentComments).values(c).returning();
    return row;
  }
  async getComment(id: number): Promise<SegmentComment | undefined> {
    const [row] = await this.db().select().from(segmentComments).where(eq(segmentComments.id, id));
    return row;
  }
  async setCommentResolved(id: number, resolved: boolean): Promise<SegmentComment | undefined> {
    const [row] = await this.db().update(segmentComments).set({ resolvedAt: resolved ? new Date() : null }).where(eq(segmentComments.id, id)).returning();
    return row;
  }
  async countOpenComments(fileId: number): Promise<Record<number, number>> {
    const rows = await this.db().select({ segmentId: segmentComments.segmentId, n: count() }).from(segmentComments)
      .where(and(eq(segmentComments.fileId, fileId), isNull(segmentComments.resolvedAt))).groupBy(segmentComments.segmentId);
    return Object.fromEntries(rows.map((r) => [r.segmentId, Number(r.n)]));
  }

  // AI spending ledger
  async recordAiUsage(row: InsertAiUsage): Promise<AiUsage> {
    // Drizzle reads timestamp-without-time-zone values as UTC. DEFAULT now()
    // would first convert the time to the database session's local wall clock.
    const [saved] = await this.db().insert(aiUsage).values({
      ...row, createdAt: sql`now() AT TIME ZONE 'UTC'`,
    }).returning();
    return saved;
  }
  async listAiUsageSince(since: Date): Promise<AiUsage[]> {
    return this.db().select().from(aiUsage).where(gte(aiUsage.createdAt, since)).orderBy(asc(aiUsage.id));
  }

  // Background jobs
  async createJob(job: NewJob): Promise<{ job: Job; created: boolean }> {
    const [row] = await this.db().insert(jobs).values({
      fileId: job.fileId, kind: job.kind, userId: job.userId ?? null, byOwner: job.byOwner ?? false,
      input: job.input ?? null, maxAttempts: job.maxAttempts ?? 3,
    }).onConflictDoNothing().returning();
    if (row) return { job: row, created: true };
    const [active] = await this.db().select().from(jobs)
      .where(and(eq(jobs.fileId, job.fileId), eq(jobs.kind, job.kind), sql`${jobs.status} in ('queued', 'running')`));
    if (active) return { job: active, created: false };
    return this.createJob(job); // it finished in between: try once more
  }
  async getJob(id: number): Promise<Job | undefined> {
    const [j] = await this.db().select().from(jobs).where(eq(jobs.id, id));
    return j;
  }
  async listJobs(fileId: number, limit = 20): Promise<Job[]> {
    return this.db().select().from(jobs).where(eq(jobs.fileId, fileId)).orderBy(desc(jobs.id)).limit(limit);
  }
  async claimJob(worker: string, leaseMs: number, kinds: string[]): Promise<Job | undefined> {
    if (!kinds.length) return undefined;
    const kindList = sql.join(kinds.map((k) => sql`${k}`), sql`, `);
    return this.db().transaction(async (tx) => {
      // SKIP LOCKED: two servers never take the same job.
      const r = await tx.execute(sql`
        update ${jobs} set status = 'running', locked_by = ${worker},
          locked_until = now() + (${leaseMs} * interval '1 millisecond'),
          attempts = attempts + 1, started_at = coalesce(started_at, now()), updated_at = now()
        where id = (
          select id from ${jobs}
          where kind in (${kindList})
            and ((status = 'queued' and run_after <= now()) or (status = 'running' and (locked_until is null or locked_until < now())))
          order by created_at, id
          for update skip locked
          limit 1
        )
        returning id`);
      const id = (r.rows[0] as { id?: number } | undefined)?.id;
      if (!id) return undefined;
      const [j] = await tx.select().from(jobs).where(eq(jobs.id, id));
      return j;
    });
  }
  async updateHeldJob(id: number, worker: string, patch: Partial<Job>): Promise<Job | undefined> {
    const { id: _id, ...rest } = patch;
    const [j] = await this.db().update(jobs).set({ ...columnsOf(jobs, rest), updatedAt: sql`now()` })
      .where(and(eq(jobs.id, id), eq(jobs.lockedBy, worker), eq(jobs.status, "running"))).returning();
    return j;
  }
  async requestJobCancel(id: number): Promise<Job | undefined> {
    const [j] = await this.db().update(jobs).set({
      cancelRequested: true,
      status: sql`case when ${jobs.status} = 'queued' then 'cancelled' else ${jobs.status} end`,
      finishedAt: sql`case when ${jobs.status} = 'queued' then now() else ${jobs.finishedAt} end`,
      updatedAt: sql`now()`,
    }).where(eq(jobs.id, id)).returning();
    return j;
  }

  // Short locks
  async takeLock(key: string, holder: string, ttlMs: number): Promise<boolean> {
    const r = await this.db().execute(sql`
      insert into ${locks} (key, holder, expires_at) values (${key}, ${holder}, now() + (${ttlMs} * interval '1 millisecond'))
      on conflict (key) do update set holder = excluded.holder, expires_at = excluded.expires_at
        where ${locks.expiresAt} < now() or ${locks.holder} = excluded.holder
      returning key`);
    return r.rows.length > 0;
  }
  async releaseLock(key: string, holder: string): Promise<void> {
    await this.db().delete(locks).where(and(eq(locks.key, key), eq(locks.holder, holder)));
  }
}
