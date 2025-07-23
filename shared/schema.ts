import { pgTable, text, serial, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const files = pgTable("files", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  originalName: text("original_name").notNull(),
  size: integer("size").notNull(),
  mimeType: text("mime_type").notNull(),
  s3Key: text("s3_key").notNull(),
  s3Url: text("s3_url"),
  status: text("status").notNull().default("uploaded"), // uploaded, processing, completed, failed
  processingProgress: integer("processing_progress").default(0),
  description: text("description"),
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

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
