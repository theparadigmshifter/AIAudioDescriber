import type { Character } from "@shared/characters";
import { databaseUrl, getDb } from "./db";
import { DbStorage } from "./db-storage";
import { afterTranscriptChange } from "./storage-rules";
import { files, processingConfigs, users, scriptSegments, type File, type InsertFile, type ProcessingConfig, type InsertProcessingConfig, type User, type InsertUser, type ScriptSegment, type InsertScriptSegment, type PronunciationRow, type VoiceTake, type InsertVoiceTake, type SegmentComment, type AiUsage, type InsertAiUsage, type Job, type NewJob } from "@shared/schema";
import type { TakeQc } from "@shared/audio-qc";

export interface IStorage {
  // User methods
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  listUsers(): Promise<Pick<User, "id" | "username">[]>;
  setUserPassword(id: number, passwordHash: string): Promise<boolean>;
  setUserLanguage(id: number, language: string): Promise<boolean>;
  deleteUser(id: number): Promise<boolean>;
  
  // File methods
  getFile(id: number): Promise<File | undefined>;
  getFiles(): Promise<File[]>;
  createFile(file: InsertFile & { ownerId?: number | null }): Promise<File>;
  /** Hands every project of one person to another (a removed tester's work goes to the owner). */
  moveFiles(fromUserId: number, toUserId: number): Promise<number>;
  updateFile(id: number, updates: Partial<File>): Promise<File>;
  deleteFile(id: number): Promise<void>;
  
  // Processing config methods
  getProcessingConfig(): Promise<ProcessingConfig | undefined>;
  createOrUpdateProcessingConfig(config: InsertProcessingConfig): Promise<ProcessingConfig>;
  
  // Script segment methods
  getScriptSegments(fileId: number): Promise<ScriptSegment[]>;
  /** Script lines of several projects in one go (the Library's progress). */
  getScriptSegmentsOf(fileIds: number[]): Promise<ScriptSegment[]>;
  getScriptSegment(id: number): Promise<ScriptSegment | undefined>;
  createScriptSegment(segment: InsertScriptSegment): Promise<ScriptSegment>;
  updateScriptSegment(id: number, updates: Partial<ScriptSegment>): Promise<ScriptSegment>;
  deleteScriptSegments(fileId: number): Promise<void>;
  /**
   * Saves a whole new script in one step, only if the file has none yet
   * (all lines or none; two people opening it at once cannot make two).
   * Returns the saved script either way.
   */
  createScriptIfEmpty(fileId: number, rows: InsertScriptSegment[]): Promise<ScriptSegment[]>;

  // Pronunciations (per user; null = no signed-in user, development only)
  listPronunciations(userId: number | null): Promise<PronunciationRow[]>;
  addPronunciation(userId: number | null, word: string, sayAs: string): Promise<PronunciationRow>;
  /** Deletes only the user's own entry. */
  deletePronunciation(id: number, userId: number | null): Promise<boolean>;

  // Voice takes
  createTake(take: InsertVoiceTake): Promise<VoiceTake>;
  getTake(id: number): Promise<VoiceTake | undefined>;
  /** Saves a take's audio QC result (shared/audio-qc.ts). */
  setTakeQc(id: number, qc: TakeQc): Promise<void>;
  /** Newest first. */
  listTakes(segmentId: number, limit?: number): Promise<VoiceTake[]>;
  /** Every take of one project, newest first (the editor's take numbers). */
  listFileTakes(fileId: number): Promise<VoiceTake[]>;

  // Review comments on lines
  /** Oldest first. */
  listComments(segmentId: number): Promise<SegmentComment[]>;
  addComment(comment: { fileId: number; segmentId: number; userId: number | null; body: string }): Promise<SegmentComment>;
  getComment(id: number): Promise<SegmentComment | undefined>;
  setCommentResolved(id: number, resolved: boolean): Promise<SegmentComment | undefined>;
  /** Unresolved comments per line of one project: { segmentId: count }. */
  countOpenComments(fileId: number): Promise<Record<number, number>>;

  // AI spending ledger
  recordAiUsage(row: InsertAiUsage): Promise<AiUsage>;
  /** Every paid call since `since`, oldest first. */
  listAiUsageSince(since: Date): Promise<AiUsage[]>;

  // Background jobs (see shared/schema.ts, jobs)
  /** Adds a job, unless one of the same kind is already waiting or running for the project: then that one comes back. */
  createJob(job: NewJob): Promise<{ job: Job; created: boolean }>;
  getJob(id: number): Promise<Job | undefined>;
  /** A project's jobs, newest first. */
  listJobs(fileId: number, limit?: number): Promise<Job[]>;
  /**
   * Takes the oldest job that is waiting (and due), or running with a lease
   * that ran out (its server stopped). Each take counts an attempt; the
   * worker gives up on a job taken more than maxAttempts times.
   */
  claimJob(worker: string, leaseMs: number, kinds: string[]): Promise<Job | undefined>;
  /** Changes a job this worker holds (progress, lease, outcome); undefined if it no longer holds it. */
  updateHeldJob(id: number, worker: string, patch: Partial<Job>): Promise<Job | undefined>;
  /** Asks a job to stop: a waiting one is cancelled now, a running one at its next step. */
  requestJobCancel(id: number): Promise<Job | undefined>;

  // Short locks shared by every server copy
  takeLock(key: string, holder: string, ttlMs: number): Promise<boolean>;
  releaseLock(key: string, holder: string): Promise<void>;
}

/** Data kept in memory: development and tests only (lost on restart). */
export class MemStorage implements IStorage {
  private users: Map<number, User>;
  private files: Map<number, File>;
  private processingConfigs: Map<number, ProcessingConfig>;
  private scriptSegments: Map<number, ScriptSegment>;
  private currentUserId: number;
  private currentFileId: number;
  private currentConfigId: number;
  private currentSegmentId: number;

  constructor() {
    this.users = new Map();
    this.files = new Map();
    this.processingConfigs = new Map();
    this.scriptSegments = new Map();
    this.currentUserId = 1;
    this.currentFileId = 1;
    this.currentConfigId = 1;
    this.currentSegmentId = 1;
    
    // Initialize with sample data for demo
    this.initializeSampleData();
  }

  private async initializeSampleData() {
    // A made-up sample project for development and tests (memory storage only).
    const sampleFile: File = {
      id: 1,
      ownerId: null, // the owner's
      filename: "Sample clip - The Lighthouse Keeper.mp4",
      originalName: "Sample clip - The Lighthouse Keeper (1080p-h264).mp4",
      fileName: "1753466854346-Sample clip - The Lighthouse Keeper (1080p-h264).mp4",
      size: 19125106,
      mimeType: "video/mp4",
      s3Key: "sample-lighthouse-keeper.mp4",
      s3Url: null,
      status: "transcribed",
      processingProgress: 100,
      transcript: [
        { start: 0, end: 5, text: "You don't know this coast, so let me tell you how it works.", speaker: "SPEAKER_1" },
        { start: 5, end: 10, text: "The light goes on at dusk, Mara. Every night, no matter what.", speaker: "SPEAKER_1" },
        { start: 15, end: 20, text: "A storm takes the power out and you think I just sat here?", speaker: "SPEAKER_2" },
        { start: 25, end: 30, text: "No. You climbed all ninety steps.", speaker: "SPEAKER_3" }
      ],
      speakerSegments: [
        { start: 0, end: 5, speaker: "SPEAKER_1", confidence: 0.9 },
        { start: 5, end: 10, speaker: "SPEAKER_1", confidence: 0.9 },
        { start: 15, end: 20, speaker: "SPEAKER_2", confidence: 0.9 },
        { start: 25, end: 30, speaker: "SPEAKER_3", confidence: 0.9 }
      ],
      thumbnailMap: {
        "SPEAKER_1": "thumbnails/speaker_1_speaker_1_3.jpg",
        "SPEAKER_2": "thumbnails/speaker_1_speaker_2_18.jpg", 
        "SPEAKER_3": "thumbnails/speaker_1_speaker_3_28.jpg"
      },
      hasCustomTranscript: false,
      metadata: { duration: 132.024, confidence: 0.95 },
      audience: "general",
      aiTier: "fast",
      characters: null,
      castApprovedAt: null,
      scriptApprovedAt: null,
      startTimecode: null,
      frameRate: "25",
      timecodeSource: "set",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.files.set(1, sampleFile);
    this.currentFileId = 2;

    // Its script is built from the transcript the first time it is opened.
  }

  // User methods
  async getUser(id: number): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = this.currentUserId++;
    const user: User = { language: null, ...insertUser, id };
    this.users.set(id, user);
    return user;
  }

  async listUsers(): Promise<Pick<User, "id" | "username">[]> {
    return Array.from(this.users.values()).map(({ id, username }) => ({ id, username })).sort((a, b) => a.id - b.id);
  }

  async setUserLanguage(id: number, language: string): Promise<boolean> {
    const u = this.users.get(id);
    if (!u) return false;
    this.users.set(id, { ...u, language });
    return true;
  }

  async setUserPassword(id: number, passwordHash: string): Promise<boolean> {
    const u = this.users.get(id);
    if (!u) return false;
    this.users.set(id, { ...u, password: passwordHash });
    return true;
  }

  async deleteUser(id: number): Promise<boolean> {
    return this.users.delete(id);
  }

  // File methods
  async getFile(id: number): Promise<File | undefined> {
    return this.files.get(id);
  }

  async moveFiles(fromUserId: number, toUserId: number): Promise<number> {
    let n = 0;
    for (const f of Array.from(this.files.values())) {
      if (f.ownerId === fromUserId) { f.ownerId = toUserId; n++; }
    }
    return n;
  }

  async getFiles(): Promise<File[]> {
    return Array.from(this.files.values()).sort((a, b) => 
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async createFile(insertFile: InsertFile & { ownerId?: number | null }): Promise<File> {
    const id = this.currentFileId++;
    const now = new Date();
    const file: File = { 
      ...insertFile, 
      id, 
      ownerId: insertFile.ownerId ?? null,
      createdAt: now,
      updatedAt: now,
      status: insertFile.status ?? "uploaded",
      fileName: insertFile.fileName ?? null,
      s3Url: insertFile.s3Url ?? null,
      processingProgress: insertFile.processingProgress ?? 0,
      transcript: insertFile.transcript ?? null,
      speakerSegments: insertFile.speakerSegments ?? null,
      thumbnailMap: insertFile.thumbnailMap ?? null,
      hasCustomTranscript: insertFile.hasCustomTranscript ?? false,
      metadata: insertFile.metadata || null,
      audience: insertFile.audience || "general",
      aiTier: insertFile.aiTier || "fast",
      characters: (insertFile.characters as Character[] | null | undefined) ?? null,
      castApprovedAt: insertFile.castApprovedAt ?? null,
      scriptApprovedAt: insertFile.scriptApprovedAt ?? null,
      startTimecode: insertFile.startTimecode ?? null,
      frameRate: insertFile.frameRate ?? null,
      timecodeSource: insertFile.timecodeSource ?? null,
    };
    this.files.set(id, file);
    return file;
  }

  async updateFile(id: number, updates: Partial<File>): Promise<File> {
    const existingFile = this.files.get(id);
    if (!existingFile) {
      throw new Error("File not found");
    }
    
    const { ownerId: _o, ...rest } = updates; // the owner only changes through moveFiles
    const updatedFile: File = { 
      ...existingFile, 
      ...rest, 
      updatedAt: new Date() 
    };
    this.files.set(id, updatedFile);

    if ("transcript" in updates) await afterTranscriptChange(this, id);
    return updatedFile;
  }

  async deleteFile(id: number): Promise<void> {
    if (!this.files.has(id)) {
      throw new Error("File not found");
    }
    this.files.delete(id);
    await this.deleteScriptSegments(id);
  }

  // Processing config methods
  async getProcessingConfig(): Promise<ProcessingConfig | undefined> {
    const configs = Array.from(this.processingConfigs.values());
    return configs[0]; // Return the first/default config
  }

  async createOrUpdateProcessingConfig(insertConfig: InsertProcessingConfig): Promise<ProcessingConfig> {
    const existingConfig = await this.getProcessingConfig();
    
    if (existingConfig) {
      const updatedConfig: ProcessingConfig = { 
        ...existingConfig, 
        ...insertConfig 
      };
      this.processingConfigs.set(existingConfig.id, updatedConfig);
      return updatedConfig;
    } else {
      const id = this.currentConfigId++;
      const config: ProcessingConfig = { 
        id, 
        createdAt: new Date(),
        audioQuality: insertConfig.audioQuality || "high",
        processingMode: insertConfig.processingMode || "balanced", 
        descriptionStyle: insertConfig.descriptionStyle || "detailed",
        autoProcess: insertConfig.autoProcess !== undefined ? insertConfig.autoProcess : true
      };
      this.processingConfigs.set(id, config);
      return config;
    }
  }

  // Script segment methods
  async getScriptSegmentsOf(fileIds: number[]): Promise<ScriptSegment[]> {
    const ids = new Set(fileIds);
    return Array.from(this.scriptSegments.values()).filter((s) => ids.has(s.fileId)).sort((a, b) => a.order - b.order);
  }

  async getScriptSegments(fileId: number): Promise<ScriptSegment[]> {
    return Array.from(this.scriptSegments.values())
      .filter(segment => segment.fileId === fileId)
      .sort((a, b) => a.order - b.order);
  }

  async getScriptSegment(id: number): Promise<ScriptSegment | undefined> {
    return this.scriptSegments.get(id);
  }

  async createScriptSegment(insertSegment: InsertScriptSegment): Promise<ScriptSegment> {
    const id = this.currentSegmentId++;
    const segment: ScriptSegment = {
      originalText: "",
      emotion: "neutral",
      speaker: null,
      confidence: null,
      thumbnail: null,
      description: "",
      voice: null,
      reviewStatus: "draft",
      lockedTakeId: null,
      statusBy: null,
      statusAt: null,
      ...insertSegment,
      aiScore: insertSegment.aiScore ?? null,
      aiReasons: (insertSegment.aiReasons as string[] | null | undefined) ?? null,
      aiReviewedText: insertSegment.aiReviewedText ?? null,
      aiReviewedAt: insertSegment.aiReviewedAt ?? null,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.scriptSegments.set(id, segment);
    return segment;
  }

  async updateScriptSegment(id: number, updates: Partial<ScriptSegment>): Promise<ScriptSegment> {
    const existing = this.scriptSegments.get(id);
    if (!existing) {
      throw new Error(`Script segment with id ${id} not found`);
    }
    
    const updated: ScriptSegment = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };
    this.scriptSegments.set(id, updated);
    return updated;
  }

  async createScriptIfEmpty(fileId: number, rows: InsertScriptSegment[]): Promise<ScriptSegment[]> {
    if ((await this.getScriptSegments(fileId)).length === 0) {
      for (const row of rows) await this.createScriptSegment(row);
    }
    return this.getScriptSegments(fileId);
  }

  private pronunciationRows = new Map<number, PronunciationRow>();
  private takes = new Map<number, VoiceTake>();
  private nextPronunciationId = 1;
  private nextTakeId = 1;

  async listPronunciations(userId: number | null): Promise<PronunciationRow[]> {
    return Array.from(this.pronunciationRows.values()).filter((p) => p.userId === userId).sort((a, b) => a.id - b.id);
  }
  async addPronunciation(userId: number | null, word: string, sayAs: string): Promise<PronunciationRow> {
    const row: PronunciationRow = { id: this.nextPronunciationId++, userId, word, sayAs, createdAt: new Date() };
    this.pronunciationRows.set(row.id, row);
    return row;
  }
  async deletePronunciation(id: number, userId: number | null): Promise<boolean> {
    const row = this.pronunciationRows.get(id);
    if (!row || row.userId !== userId) return false;
    return this.pronunciationRows.delete(id);
  }
  async createTake(take: InsertVoiceTake): Promise<VoiceTake> {
    const row: VoiceTake = { ...take, qc: take.qc ?? null, id: this.nextTakeId++, createdAt: new Date() };
    this.takes.set(row.id, row);
    return row;
  }
  async getTake(id: number): Promise<VoiceTake | undefined> {
    return this.takes.get(id);
  }
  async listTakes(segmentId: number, limit = 20): Promise<VoiceTake[]> {
    return Array.from(this.takes.values()).filter((t) => t.segmentId === segmentId).sort((a, b) => b.id - a.id).slice(0, limit);
  }
  async setTakeQc(id: number, qc: TakeQc): Promise<void> {
    const row = this.takes.get(id);
    if (row) row.qc = qc;
  }
  async listFileTakes(fileId: number): Promise<VoiceTake[]> {
    return Array.from(this.takes.values()).filter((t) => t.fileId === fileId).sort((a, b) => b.id - a.id);
  }

  private comments = new Map<number, SegmentComment>();
  private nextCommentId = 1;
  async listComments(segmentId: number): Promise<SegmentComment[]> {
    return Array.from(this.comments.values()).filter((c) => c.segmentId === segmentId).sort((a, b) => a.id - b.id);
  }
  async addComment(c: { fileId: number; segmentId: number; userId: number | null; body: string }): Promise<SegmentComment> {
    const row: SegmentComment = { ...c, id: this.nextCommentId++, resolvedAt: null, createdAt: new Date() };
    this.comments.set(row.id, row);
    return row;
  }
  async getComment(id: number): Promise<SegmentComment | undefined> {
    return this.comments.get(id);
  }
  async setCommentResolved(id: number, resolved: boolean): Promise<SegmentComment | undefined> {
    const row = this.comments.get(id);
    if (!row) return undefined;
    const next = { ...row, resolvedAt: resolved ? new Date() : null };
    this.comments.set(id, next);
    return next;
  }
  async countOpenComments(fileId: number): Promise<Record<number, number>> {
    const out: Record<number, number> = {};
    for (const c of Array.from(this.comments.values())) if (c.fileId === fileId && !c.resolvedAt) out[c.segmentId] = (out[c.segmentId] ?? 0) + 1;
    return out;
  }

  private jobRows: Job[] = [];
  private lockRows = new Map<string, { holder: string; expiresAt: number }>();
  async createJob(job: NewJob): Promise<{ job: Job; created: boolean }> {
    const active = this.jobRows.find((j) => j.fileId === job.fileId && j.kind === job.kind && (j.status === "queued" || j.status === "running"));
    if (active) return { job: { ...active }, created: false };
    const now = new Date();
    const row: Job = {
      id: this.jobRows.length + 1, fileId: job.fileId, userId: job.userId ?? null, byOwner: job.byOwner ?? false, kind: job.kind,
      status: "queued", input: job.input ?? null, result: null, error: null, progressDone: 0, progressTotal: 0, attempts: 0,
      maxAttempts: job.maxAttempts ?? 3, cancelRequested: false, lockedBy: null, lockedUntil: null, runAfter: now,
      createdAt: now, startedAt: null, finishedAt: null, updatedAt: now,
    };
    this.jobRows.push(row);
    return { job: { ...row }, created: true };
  }
  async getJob(id: number): Promise<Job | undefined> {
    const j = this.jobRows.find((r) => r.id === id);
    return j && { ...j };
  }
  async listJobs(fileId: number, limit = 20): Promise<Job[]> {
    return this.jobRows.filter((j) => j.fileId === fileId).sort((a, b) => b.id - a.id).slice(0, limit).map((j) => ({ ...j }));
  }
  async claimJob(worker: string, leaseMs: number, kinds: string[]): Promise<Job | undefined> {
    const now = new Date();
    const expired = (j: Job) => j.status === "running" && (!j.lockedUntil || j.lockedUntil < now);
    const next = this.jobRows
      .filter((j) => kinds.includes(j.kind) && ((j.status === "queued" && j.runAfter <= now) || expired(j)))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id)[0];
    if (!next) return undefined;
    Object.assign(next, {
      status: "running", lockedBy: worker, lockedUntil: new Date(now.getTime() + leaseMs),
      attempts: next.attempts + 1, startedAt: next.startedAt ?? now, updatedAt: now,
    });
    return { ...next };
  }
  async updateHeldJob(id: number, worker: string, patch: Partial<Job>): Promise<Job | undefined> {
    const j = this.jobRows.find((r) => r.id === id);
    if (!j || j.lockedBy !== worker || j.status !== "running") return undefined;
    const { id: _id, ...rest } = patch;
    Object.assign(j, rest, { updatedAt: new Date() });
    return { ...j };
  }
  async requestJobCancel(id: number): Promise<Job | undefined> {
    const j = this.jobRows.find((r) => r.id === id);
    if (!j) return undefined;
    const now = new Date();
    if (j.status === "queued") Object.assign(j, { status: "cancelled", cancelRequested: true, finishedAt: now, updatedAt: now });
    else if (j.status === "running") Object.assign(j, { cancelRequested: true, updatedAt: now });
    return { ...j };
  }
  async takeLock(key: string, holder: string, ttlMs: number): Promise<boolean> {
    const now = Date.now();
    const l = this.lockRows.get(key);
    if (l && l.expiresAt > now && l.holder !== holder) return false;
    this.lockRows.set(key, { holder, expiresAt: now + ttlMs });
    return true;
  }
  async releaseLock(key: string, holder: string): Promise<void> {
    if (this.lockRows.get(key)?.holder === holder) this.lockRows.delete(key);
  }

  private aiUsageRows: AiUsage[] = [];
  async recordAiUsage(row: InsertAiUsage): Promise<AiUsage> {
    const saved: AiUsage = { ...row, id: this.aiUsageRows.length + 1, createdAt: new Date() };
    this.aiUsageRows.push(saved);
    return saved;
  }
  async listAiUsageSince(since: Date): Promise<AiUsage[]> {
    return this.aiUsageRows.filter((r) => r.createdAt >= since);
  }

  async deleteScriptSegments(fileId: number): Promise<void> {
    const segmentsToDelete = Array.from(this.scriptSegments.entries())
      .filter(([_, segment]) => segment.fileId === fileId);
    
    for (const [id] of segmentsToDelete) {
      this.scriptSegments.delete(id);
    }
  }
}

/**
 * The app's storage: the database when DATABASE_URL is set, otherwise memory.
 * Production refuses to start without a database, so nothing is lost on restart.
 */
function chooseStorage(): IStorage {
  if (databaseUrl()) return new DbStorage(() => getDb());
  if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL must be set in production (projects would be lost on restart).");
  return new MemStorage();
}

export const storage: IStorage = chooseStorage();
