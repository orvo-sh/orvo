CREATE TYPE "public"."uptime_http_method" AS ENUM('GET', 'HEAD', 'POST');--> statement-breakpoint
CREATE TYPE "public"."uptime_keyword_mode" AS ENUM('contains', 'absent');--> statement-breakpoint
CREATE TYPE "public"."uptime_monitor_status" AS ENUM('pending', 'up', 'degraded', 'down');--> statement-breakpoint
ALTER TYPE "public"."incident_event_type" ADD VALUE 'uptime.down';--> statement-breakpoint
ALTER TYPE "public"."incident_event_type" ADD VALUE 'uptime.recovered';--> statement-breakpoint
ALTER TYPE "public"."incident_source_type" ADD VALUE 'uptime';--> statement-breakpoint
ALTER TYPE "public"."incident_type" ADD VALUE 'uptime_down';--> statement-breakpoint
ALTER TYPE "public"."notification_event_type" ADD VALUE 'uptime.down' BEFORE 'destination.test';--> statement-breakpoint
ALTER TYPE "public"."notification_event_type" ADD VALUE 'uptime.recovered' BEFORE 'destination.test';--> statement-breakpoint
ALTER TYPE "public"."notification_source_kind" ADD VALUE 'uptime';--> statement-breakpoint
CREATE TABLE "uptime_monitor" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"method" "uptime_http_method" DEFAULT 'GET' NOT NULL,
	"follow_redirects" boolean DEFAULT true NOT NULL,
	"expected_status" text[] DEFAULT ARRAY['200-299']::text[] NOT NULL,
	"keyword" text,
	"keyword_mode" "uptime_keyword_mode" DEFAULT 'contains' NOT NULL,
	"interval_seconds" integer DEFAULT 60 NOT NULL,
	"timeout_ms" integer DEFAULT 10000 NOT NULL,
	"degraded_after_ms" integer,
	"failures_to_down" integer DEFAULT 2 NOT NULL,
	"successes_to_up" integer DEFAULT 2 NOT NULL,
	"status" "uptime_monitor_status" DEFAULT 'pending' NOT NULL,
	"status_changed_at" timestamp,
	"last_checked_at" timestamp,
	"last_evaluated_at" timestamp,
	"revision" integer DEFAULT 1 NOT NULL,
	"paused_at" timestamp,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "uptime_monitor_interval_check" CHECK ("uptime_monitor"."interval_seconds" IN (30, 60, 300, 600, 1800, 3600)),
	CONSTRAINT "uptime_monitor_timeout_check" CHECK ("uptime_monitor"."timeout_ms" BETWEEN 1000 AND 30000),
	CONSTRAINT "uptime_monitor_streaks_check" CHECK ("uptime_monitor"."failures_to_down" BETWEEN 1 AND 10 AND "uptime_monitor"."successes_to_up" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "uptime_monitor_destination" (
	"uptime_monitor_id" text NOT NULL,
	"destination_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "uptime_monitor_destination_pk" PRIMARY KEY("uptime_monitor_id","destination_id")
);
--> statement-breakpoint
CREATE TABLE "uptime_monitor_region" (
	"monitor_id" text NOT NULL,
	"region" text NOT NULL,
	"revision" integer NOT NULL,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"consecutive_successes" integer DEFAULT 0 NOT NULL,
	"last_checked_at" timestamp NOT NULL,
	"last_ok" boolean NOT NULL,
	"last_status_code" integer,
	"last_duration_ms" integer NOT NULL,
	"last_error" text,
	"colo" text NOT NULL,
	"prober_version" text NOT NULL,
	CONSTRAINT "uptime_monitor_region_pk" PRIMARY KEY("monitor_id","region")
);
--> statement-breakpoint
ALTER TABLE "telemetry_delivery_receipt" DROP CONSTRAINT "telemetry_delivery_signal_check";--> statement-breakpoint
ALTER TABLE "uptime_monitor" ADD CONSTRAINT "uptime_monitor_app_id_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_monitor" ADD CONSTRAINT "uptime_monitor_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_monitor" ADD CONSTRAINT "uptime_monitor_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_monitor_destination" ADD CONSTRAINT "uptime_monitor_destination_uptime_monitor_id_uptime_monitor_id_fk" FOREIGN KEY ("uptime_monitor_id") REFERENCES "public"."uptime_monitor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_monitor_destination" ADD CONSTRAINT "uptime_monitor_destination_destination_id_notification_destination_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."notification_destination"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_monitor_region" ADD CONSTRAINT "uptime_monitor_region_monitor_id_uptime_monitor_id_fk" FOREIGN KEY ("monitor_id") REFERENCES "public"."uptime_monitor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "uptime_monitor_app_id_idx" ON "uptime_monitor" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "uptime_monitor_app_status_idx" ON "uptime_monitor" USING btree ("app_id","status");--> statement-breakpoint
CREATE INDEX "uptime_monitor_destination_destination_id_idx" ON "uptime_monitor_destination" USING btree ("destination_id");--> statement-breakpoint
ALTER TABLE "telemetry_delivery_receipt" ADD CONSTRAINT "telemetry_delivery_signal_check" CHECK ("telemetry_delivery_receipt"."signal" IN ('logs','traces','metrics','heartbeats','uptime'));