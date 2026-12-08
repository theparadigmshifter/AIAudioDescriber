import { pgTable, text, serial, integer, boolean, timestamp, jsonb, json, varchar, index, uniqueIndex, type AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import type { Character } from "./characters";
import type { TakeQc } from "./audio-qc";

export const files = pgTable("files", {
  id: serial("id").primaryKey(),
  // Who uploaded it. Only they (and the app's owner) can open it. Null means
  // the owner's: projects from before projects were private, or from a removed tester.
  ownerId: integer("owner_id").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
  filename: text("filename").notNull(), // Clean filename for display
  originalName: text("original_name").notNull(),
  fileName: text("file_name"), // Local filename for video playback (timestamped)
  size: integer("size").notNull(),
  mimeType: text("mime_type").notNull(),
  s3Key: text("s3_key").notNull(),
  s3Url: text("s3_url"),
  status: text("status").notNull().default("uploaded"), // uploaded, transcribing, transcribed, speakers_detected, completed
  processingProgress: integer("processing_progress").default(0),
  transcript: jsonb("transcript"), // Array of {start, end, text, speaker?}
  speakerSegments: jsonb("speaker_segments"), // Array of speaker data
  thumbnailMap: jsonb("thumbnail_map"), // Map of speaker thumbnails
  hasCustomTranscript: boolean("has_custom_transcript").default(false),
  metadata: jsonb("metadata"),
  // Who the programme is for: "general" or "children". Children's content
  // turns strong language in a description into an error.
  audience: text("audience").notNull().default("general"),
  aiTier: text("ai_tier").notNull().default("fast"), // "fast" (Haiku) or "best" (Opus)
  // The character bank (see shared/characters.ts). Null until first opened.
  characters: jsonb("characters").$type<Character[]>(),
  // Approvals before AI drafting (see shared/review.ts). Null = not approved.
  castApprovedAt: timestamp("cast_approved_at"),
  scriptApprovedAt: timestamp("script_approved_at"),
  // The project's clock (see shared/timecode.ts): the first frame's timecode,
  // e.g. "10:35:53:04", and a FrameRateId such as "23.976". Display and export
  // only: times stay in ms from the first frame. Source: "file" (read from the
  // video), "set" (typed by a person). Null = not known yet.
  startTimecode: text("start_timecode"),
  frameRate: text("frame_rate"),
  timecodeSource: text("timecode_source"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [index("files_owner_id_idx").on(t.ownerId)]);

export const processingConfigs = pgTable("processing_configs", {
  id: serial("id").primaryKey(),
  audioQuality: text("audio_quality").notNull().default("high"),
  processingMode: text("processing_mode").notNull().default("balanced"),
  descriptionStyle: text("description_style").notNull().default("detailed"),
  autoProcess: boolean("auto_process").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertFileSchema = createInsertSchema(files).omit({
  id: true,
  ownerId: true, // set by the server from who is signed in, never from the request
  createdAt: true,
  updatedAt: true,
});

export const insertProcessingConfigSchema = createInsertSchema(processingConfigs).omit({
  id: true,
  createdAt: true,
});

export type File = typeof files.$inferSelect;
export type InsertFile = z.infer<typeof insertFileSchema>;
export type ProcessingConfig = typeof processingConfigs.$inferSelect;
export type InsertProcessingConfig = z.infer<typeof insertProcessingConfigSchema>;

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  /** The app language this person chose ("en", "es"); null until they choose. */
  language: text("language"),
});

// Sign-in sessions, so they survive a restart. The layout is the one
// connect-pg-simple expects; the app never reads this table itself.
export const userSessions = pgTable("user_sessions", {
  sid: varchar("sid").primaryKey(),
  sess: json("sess").notNull(),
  expire: timestamp("expire", { precision: 6 }).notNull(),
}, (t) => [index("user_sessions_expire_idx").on(t.expire)]);

/**
 * One row per line of the script: a dialogue line or an audio-description
 * slot in a gap. This table is the saved script: it is created from the
 * transcript the first time a script is opened, then edited in place.
 *
 * Times are integer milliseconds (never whole seconds) so sub-second timing
 * survives storage. The API converts to seconds at the edge.
 */
export const scriptSegments = pgTable("script_segments", {
  id: serial("id").primaryKey(),
  fileId: integer("file_id").references(() => files.id, { onDelete: "cascade" }).notNull(),
  type: text("type").notNull(), // 'dialog' | 'ad'
  startMs: integer("start_ms").notNull(),
  endMs: integer("end_ms").notNull(),
  originalText: text("original_text").notNull().default(""), // dialogue text; empty for AD slots
  emotion: text("emotion").notNull().default("neutral"),
  speaker: text("speaker"),
  // Transcription confidence, whole percent 0–100; null = unknown or typed by a person.
  confidence: integer("confidence"),
  thumbnail: text("thumbnail"),
  description: text("description").notNull().default(""), // the audio description text
  voice: text("voice"),
  order: integer("order").notNull(),
  // Line review (shared/line-review.ts): draft → needs_review → approved → locked.
  reviewStatus: text("review_status").notNull().default("draft"),
  // A locked line's take: the one the final render uses.
  lockedTakeId: integer("locked_take_id").references((): AnyPgColumn => voiceTakes.id, { onDelete: "set null" }),
  statusBy: integer("status_by").references(() => users.id, { onDelete: "set null" }),
  statusAt: timestamp("status_at"),
  // Optional paid AI review (owner, Dec 6, 2026): a second model scores the
  // line 0–100 against its frames; kept with the words it scored, so a change
  // of words makes it out of date.
  aiScore: integer("ai_score"),
  aiReasons: jsonb("ai_reasons").$type<string[]>(),
  aiReviewedText: text("ai_reviewed_text"),
  aiReviewedAt: timestamp("ai_reviewed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [
  // A script is always loaded by project, in order.
  index("script_segments_file_order_idx").on(t.fileId, t.order),
]);

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export const insertScriptSegmentSchema = createInsertSchema(scriptSegments).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type ScriptSegment = typeof scriptSegments.$inferSelect;
export type InsertScriptSegment = z.infer<typeof insertScriptSegmentSchema>;

/**
 * How the voice should say a word or phrase, per user ("bows his head" →
 * "bowz his head"). Audio only: descriptions are never rewritten.
 */
export const pronunciations = pgTable("pronunciations", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  word: text("word").notNull(),
  sayAs: text("say_as").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("pronunciations_user_idx").on(t.userId)]);

/**
 * One voiced take of a description line: what was said, how, and whether it
 * fit. The free voice reads the same input the same way every time, so a take
 * is replayed by rendering these settings again (no audio is stored).
 * Ratings, notes and common-mistake ticks are added in T2.
 */
export const voiceTakes = pgTable("voice_takes", {
  id: serial("id").primaryKey(),
  fileId: integer("file_id").references(() => files.id, { onDelete: "cascade" }).notNull(),
  segmentId: integer("segment_id").references(() => scriptSegments.id, { onDelete: "cascade" }).notNull(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  text: text("text").notNull(), // the description as written
  spokenText: text("spoken_text").notNull(), // after pronunciations
  engine: text("engine").notNull(),
  voice: text("voice").notNull(),
  /** Speed asked for, in thousandths (1000 = normal); the overrun steps may add more. */
  baseSpeedMilli: integer("base_speed_milli").notNull().default(1000),
  /** Total speed-up actually used (voice speed × stretch), in thousandths. */
  speedMilli: integer("speed_milli").notNull().default(1000),
  durationMs: integer("duration_ms").notNull(),
  availableMs: integer("available_ms"),
  fits: boolean("fits").notNull(),
  /** Audio QC of the take (shared/audio-qc.ts): dropouts, clicks, clipping, quiet. Null until checked. */
  qc: jsonb("qc").$type<TakeQc>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("voice_takes_segment_idx").on(t.segmentId), index("voice_takes_user_idx").on(t.userId)]);

export type PronunciationRow = typeof pronunciations.$inferSelect;
export type VoiceTake = typeof voiceTakes.$inferSelect;
export type InsertVoiceTake = Omit<VoiceTake, "id" | "createdAt" | "qc"> & { qc?: TakeQc | null };

/** Review notes on one line, like comments in a translation tool. */
export const segmentComments = pgTable("segment_comments", {
  id: serial("id").primaryKey(),
  fileId: integer("file_id").references(() => files.id, { onDelete: "cascade" }).notNull(),
  segmentId: integer("segment_id").references(() => scriptSegments.id, { onDelete: "cascade" }).notNull(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  resolvedAt: timestamp("resolved_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("segment_comments_segment_idx").on(t.segmentId), index("segment_comments_file_idx").on(t.fileId)]);

export type SegmentComment = typeof segmentComments.$inferSelect;

/**
 * The AI spending ledger: one row per paid call (a draft, a shorter version,
 * a Whisper transcription). Rows outlive the project and the person, so the
 * owner can always see where the money went. Cost is in millionths of a
 * dollar (whole numbers add up exactly); null when the model has no price on file.
 */
export const aiUsage = pgTable("ai_usage", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  fileId: integer("file_id").references(() => files.id, { onDelete: "set null" }),
  kind: text("kind").notNull(), // "draft" | "shorten" | "transcribe" | "review"
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  /** Audio sent for transcription, in milliseconds. */
  audioMs: integer("audio_ms"),
  costMicroUsd: integer("cost_micro_usd"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("ai_usage_created_idx").on(t.createdAt), index("ai_usage_user_idx").on(t.userId), index("ai_usage_file_idx").on(t.fileId)]);

export type AiUsage = typeof aiUsage.$inferSelect;
export type InsertAiUsage = Omit<AiUsage, "id" | "createdAt">;

/**
 * Background jobs (transcription, Draft all, the AD track): one row per job,
 * so work survives a restart and is never run twice at once. A worker holds
 * a job with a lease (lockedUntil) it renews while working; a job whose lease
 * ran out (the server stopped mid-job) is picked up again, up to maxAttempts.
 * At most one job of a kind is waiting or running per project.
 */
export const jobs = pgTable("jobs", {
  id: serial("id").primaryKey(),
  fileId: integer("file_id").references(() => files.id, { onDelete: "cascade" }).notNull(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  /** Started by the app's owner (the owner's AI limits apply). */
  byOwner: boolean("by_owner").notNull().default(false),
  kind: text("kind").notNull(), // "transcribe" | "draft_all" | "ad_track"
  status: text("status").notNull().default("queued"), // queued | running | done | failed | cancelled
  input: jsonb("input"),
  result: jsonb("result"),
  /** Plain-language reason when failed. */
  error: text("error"),
  progressDone: integer("progress_done").notNull().default(0),
  progressTotal: integer("progress_total").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  cancelRequested: boolean("cancel_requested").notNull().default(false),
  lockedBy: text("locked_by"),
  lockedUntil: timestamp("locked_until"),
  runAfter: timestamp("run_after").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  startedAt: timestamp("started_at"),
  finishedAt: timestamp("finished_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [
  index("jobs_file_idx").on(t.fileId),
  index("jobs_status_idx").on(t.status, t.runAfter),
  uniqueIndex("jobs_one_active_idx").on(t.fileId, t.kind).where(sql`status in ('queued', 'running')`),
]);

export type Job = typeof jobs.$inferSelect;
export type NewJob = Pick<Job, "fileId" | "kind"> & Partial<Pick<Job, "userId" | "byOwner" | "input" | "maxAttempts">>;

/**
 * Short locks shared by every copy of the server (during a release two run at
 * once): a double click on "Draft" must not pay twice. A lock past expiresAt is free.
 */
export const locks = pgTable("locks", {
  key: text("key").primaryKey(),
  holder: text("holder").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
});

/**
 * Failed sign-ins per key ("ip:…" or "user:…"), so the sign-in limit holds
 * across restarts and every copy of the server (H2 item 4). A row older than
 * the window no longer counts and is cleared on the next look.
 */
export const loginFails = pgTable("login_fails", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  firstAt: timestamp("first_at").notNull(),
});
