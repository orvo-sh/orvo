CREATE TYPE "public"."status_page_component_status" AS ENUM('operational', 'degraded', 'partial_outage', 'major_outage', 'maintenance');--> statement-breakpoint
CREATE TYPE "public"."status_page_domain_status" AS ENUM('pending_verification', 'pending_ssl', 'active', 'failed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."status_page_post_impact" AS ENUM('none', 'minor', 'major', 'critical', 'maintenance');--> statement-breakpoint
CREATE TYPE "public"."status_page_post_kind" AS ENUM('incident', 'maintenance');--> statement-breakpoint
CREATE TYPE "public"."status_page_post_status" AS ENUM('investigating', 'identified', 'monitoring', 'resolved', 'scheduled', 'in_progress', 'completed');--> statement-breakpoint
CREATE TYPE "public"."status_page_theme" AS ENUM('auto', 'light', 'dark');--> statement-breakpoint
CREATE TYPE "public"."status_page_visibility" AS ENUM('draft', 'public');--> statement-breakpoint
CREATE TABLE "status_page" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"logo_url" text,
	"website_url" text,
	"theme" "status_page_theme" DEFAULT 'auto' NOT NULL,
	"accent_color" text,
	"history_days" integer DEFAULT 90 NOT NULL,
	"visibility" "status_page_visibility" DEFAULT 'draft' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"published_revision" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp,
	"published_slug" text,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "status_page_history_days_check" CHECK ("status_page"."history_days" BETWEEN 7 AND 90)
);
--> statement-breakpoint
CREATE TABLE "status_page_component" (
	"id" text PRIMARY KEY NOT NULL,
	"page_id" text NOT NULL,
	"public_key" text NOT NULL,
	"display_name" text NOT NULL,
	"description" text,
	"group_name" text,
	"monitor_id" text,
	"manual_status" "status_page_component_status" DEFAULT 'operational' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "status_page_domain" (
	"id" text PRIMARY KEY NOT NULL,
	"page_id" text NOT NULL,
	"hostname" text NOT NULL,
	"verification_token" text NOT NULL,
	"status" "status_page_domain_status" DEFAULT 'pending_verification' NOT NULL,
	"status_detail" text,
	"cloudflare_hostname_id" text,
	"verified_at" timestamp,
	"activated_at" timestamp,
	"last_checked_at" timestamp,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "status_page_post" (
	"id" text PRIMARY KEY NOT NULL,
	"page_id" text NOT NULL,
	"public_key" text NOT NULL,
	"kind" "status_page_post_kind" NOT NULL,
	"title" text NOT NULL,
	"status" "status_page_post_status" NOT NULL,
	"impact" "status_page_post_impact" DEFAULT 'minor' NOT NULL,
	"component_ids" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"starts_at" timestamp,
	"ends_at" timestamp,
	"resolved_at" timestamp,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "status_page_post_update" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"status" "status_page_post_status" NOT NULL,
	"body" text NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "status_page" ADD CONSTRAINT "status_page_app_id_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page" ADD CONSTRAINT "status_page_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page" ADD CONSTRAINT "status_page_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_component" ADD CONSTRAINT "status_page_component_page_id_status_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."status_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_component" ADD CONSTRAINT "status_page_component_monitor_id_uptime_monitor_id_fk" FOREIGN KEY ("monitor_id") REFERENCES "public"."uptime_monitor"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_domain" ADD CONSTRAINT "status_page_domain_page_id_status_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."status_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_domain" ADD CONSTRAINT "status_page_domain_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_post" ADD CONSTRAINT "status_page_post_page_id_status_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."status_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_post" ADD CONSTRAINT "status_page_post_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_post_update" ADD CONSTRAINT "status_page_post_update_post_id_status_page_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."status_page_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_post_update" ADD CONSTRAINT "status_page_post_update_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "status_page_slug_idx" ON "status_page" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "status_page_app_id_idx" ON "status_page" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "status_page_component_page_id_idx" ON "status_page_component" USING btree ("page_id");--> statement-breakpoint
CREATE INDEX "status_page_component_monitor_id_idx" ON "status_page_component" USING btree ("monitor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "status_page_domain_hostname_idx" ON "status_page_domain" USING btree ("hostname");--> statement-breakpoint
CREATE INDEX "status_page_domain_page_id_idx" ON "status_page_domain" USING btree ("page_id");--> statement-breakpoint
CREATE INDEX "status_page_domain_status_idx" ON "status_page_domain" USING btree ("status");--> statement-breakpoint
CREATE INDEX "status_page_post_page_id_idx" ON "status_page_post" USING btree ("page_id","created_at");--> statement-breakpoint
CREATE INDEX "status_page_post_update_post_id_idx" ON "status_page_post_update" USING btree ("post_id","created_at");