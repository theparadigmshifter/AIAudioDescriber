import { pgTable, text, serial, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const files = pgTable("files", {
  id: serial("id").primaryKey(),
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
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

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

export const scriptSegments = pgTable("script_segments", {
  id: serial("id").primaryKey(),
  fileId: integer("file_id").references(() => files.id).notNull(),
  startTime: integer("start_time").notNull(), // in seconds
  endTime: integer("end_time").notNull(), // in seconds
  originalText: text("original_text").notNull(),
  emotion: text("emotion").notNull().default("neutral"),
  speaker: text("speaker"), // Speaker information from enhanced transcription
  thumbnail: text("thumbnail"), // Thumbnail path for video segments
  description: text("description").notNull(),
  order: integer("order").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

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
