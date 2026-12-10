CREATE TYPE "public"."deployment_status" AS ENUM('in_progress', 'success', 'failed', 'rolled_back');--> statement-breakpoint
CREATE TABLE "deployment" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"service" text NOT NULL,
	"environment" text NOT NULL,
	"version" text NOT NULL,
	"commit_sha" text,
	"commit_message" text,
	"repository_url" text,
	"author" text,
	"author_avatar_url" text,
	"status" "deployment_status" DEFAULT 'success' NOT NULL,
	"deployed_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deployment" ADD CONSTRAINT "deployment_app_id_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deployment_app_idempotency_uidx" ON "deployment" USING btree ("app_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "deployment_app_deployed_at_idx" ON "deployment" USING btree ("app_id","deployed_at","id");--> statement-breakpoint
CREATE INDEX "deployment_app_service_env_deployed_at_idx" ON "deployment" USING btree ("app_id","service","environment","deployed_at");