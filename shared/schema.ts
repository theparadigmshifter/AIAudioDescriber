import { pgTable, text, serial, integer, boolean, timestamp, jsonb, json, varchar, index, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import type { Character } from "./characters";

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
