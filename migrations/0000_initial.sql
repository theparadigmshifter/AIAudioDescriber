CREATE TABLE "files" (
	"id" serial PRIMARY KEY NOT NULL,
	"filename" text NOT NULL,
	"original_name" text NOT NULL,
	"file_name" text,
	"size" integer NOT NULL,
	"mime_type" text NOT NULL,
	"s3_key" text NOT NULL,
	"s3_url" text,
	"status" text DEFAULT 'uploaded' NOT NULL,
	"processing_progress" integer DEFAULT 0,
	"transcript" jsonb,
	"speaker_segments" jsonb,
	"thumbnail_map" jsonb,
	"has_custom_transcript" boolean DEFAULT false,
	"metadata" jsonb,
	"audience" text DEFAULT 'general' NOT NULL,
	"ai_tier" text DEFAULT 'fast' NOT NULL,
	"characters" jsonb,
	"cast_approved_at" timestamp,
	"script_approved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "processing_configs" (
	"id" serial PRIMARY KEY NOT NULL,
	"audio_quality" text DEFAULT 'high' NOT NULL,
	"processing_mode" text DEFAULT 'balanced' NOT NULL,
	"description_style" text DEFAULT 'detailed' NOT NULL,
	"auto_process" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "script_segments" (
	"id" serial PRIMARY KEY NOT NULL,
	"file_id" integer NOT NULL,
	"type" text NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer NOT NULL,
	"original_text" text DEFAULT '' NOT NULL,
	"emotion" text DEFAULT 'neutral' NOT NULL,
	"speaker" text,
	"confidence" integer,
	"thumbnail" text,
	"description" text DEFAULT '' NOT NULL,
	"voice" text,
	"order" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" json NOT NULL,
	"expire" timestamp (6) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password" text NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
ALTER TABLE "script_segments" ADD CONSTRAINT "script_segments_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "script_segments_file_order_idx" ON "script_segments" USING btree ("file_id","order");--> statement-breakpoint
CREATE INDEX "user_sessions_expire_idx" ON "user_sessions" USING btree ("expire");