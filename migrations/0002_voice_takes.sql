CREATE TABLE "pronunciations" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"word" text NOT NULL,
	"say_as" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voice_takes" (
	"id" serial PRIMARY KEY NOT NULL,
	"file_id" integer NOT NULL,
	"segment_id" integer NOT NULL,
	"user_id" integer,
	"text" text NOT NULL,
	"spoken_text" text NOT NULL,
	"engine" text NOT NULL,
	"voice" text NOT NULL,
	"base_speed_milli" integer DEFAULT 1000 NOT NULL,
	"speed_milli" integer DEFAULT 1000 NOT NULL,
	"duration_ms" integer NOT NULL,
	"available_ms" integer,
	"fits" boolean NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pronunciations" ADD CONSTRAINT "pronunciations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_takes" ADD CONSTRAINT "voice_takes_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_takes" ADD CONSTRAINT "voice_takes_segment_id_script_segments_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."script_segments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_takes" ADD CONSTRAINT "voice_takes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pronunciations_user_idx" ON "pronunciations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "voice_takes_segment_idx" ON "voice_takes" USING btree ("segment_id");--> statement-breakpoint
CREATE INDEX "voice_takes_user_idx" ON "voice_takes" USING btree ("user_id");