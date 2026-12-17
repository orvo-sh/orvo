CREATE TYPE "public"."chat_compaction_status" AS ENUM('pending', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "chat_compaction" (
	"id" text PRIMARY KEY NOT NULL,
	"chat_id" text NOT NULL,
	"status" "chat_compaction_status" DEFAULT 'pending' NOT NULL,
	"covered_message_id" text NOT NULL,
	"covered_position" integer NOT NULL,
	"format" text NOT NULL,
	"provider" text NOT NULL,
	"model_id" text NOT NULL,
	"messages" jsonb,
	"usage" jsonb,
	"error" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	CONSTRAINT "chat_compaction_completed_messages_check" CHECK ("chat_compaction"."status" <> 'completed' OR "chat_compaction"."messages" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "chat_run_lease" (
	"chat_id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat_compaction" ADD CONSTRAINT "chat_compaction_chat_id_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_compaction" ADD CONSTRAINT "chat_compaction_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_run_lease" ADD CONSTRAINT "chat_run_lease_chat_id_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_compaction_chat_id_status_position_idx" ON "chat_compaction" USING btree ("chat_id","status","covered_position");