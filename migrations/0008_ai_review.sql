ALTER TABLE "script_segments" ADD COLUMN "ai_score" integer;--> statement-breakpoint
ALTER TABLE "script_segments" ADD COLUMN "ai_reasons" jsonb;--> statement-breakpoint
ALTER TABLE "script_segments" ADD COLUMN "ai_reviewed_text" text;--> statement-breakpoint
ALTER TABLE "script_segments" ADD COLUMN "ai_reviewed_at" timestamp;