CREATE TABLE "segment_comments" (
	"id" serial PRIMARY KEY NOT NULL,
	"file_id" integer NOT NULL,
	"segment_id" integer NOT NULL,
	"user_id" integer,
	"body" text NOT NULL,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "script_segments" ADD COLUMN "review_status" text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "script_segments" ADD COLUMN "locked_take_id" integer;--> statement-breakpoint
ALTER TABLE "script_segments" ADD COLUMN "status_by" integer;--> statement-breakpoint
ALTER TABLE "script_segments" ADD COLUMN "status_at" timestamp;--> statement-breakpoint
ALTER TABLE "segment_comments" ADD CONSTRAINT "segment_comments_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_comments" ADD CONSTRAINT "segment_comments_segment_id_script_segments_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."script_segments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_comments" ADD CONSTRAINT "segment_comments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "segment_comments_segment_idx" ON "segment_comments" USING btree ("segment_id");--> statement-breakpoint
CREATE INDEX "segment_comments_file_idx" ON "segment_comments" USING btree ("file_id");--> statement-breakpoint
ALTER TABLE "script_segments" ADD CONSTRAINT "script_segments_locked_take_id_voice_takes_id_fk" FOREIGN KEY ("locked_take_id") REFERENCES "public"."voice_takes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_segments" ADD CONSTRAINT "script_segments_status_by_users_id_fk" FOREIGN KEY ("status_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;