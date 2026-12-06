-- 0004's journal date was ahead of 0005's, and the migrator only runs files
-- dated after the newest one it applied, so a database migrated step by step
-- may have skipped 0005. Its table is created here if it is missing.
CREATE TABLE IF NOT EXISTS "ai_usage" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"file_id" integer,
	"kind" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"audio_ms" integer,
	"cost_micro_usd" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_usage_created_idx" ON "ai_usage" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_usage_user_idx" ON "ai_usage" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_usage_file_idx" ON "ai_usage" USING btree ("file_id");--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN IF NOT EXISTS "start_timecode" text;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN IF NOT EXISTS "frame_rate" text;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN IF NOT EXISTS "timecode_source" text;
