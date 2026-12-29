ALTER TABLE "app" ADD COLUMN "deletion_requested_at" timestamp;--> statement-breakpoint
ALTER TABLE "app" ADD COLUMN "deletion_requested_by" text;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD COLUMN "lease_token" text;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD COLUMN "lease_expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "organization_usage" ADD COLUMN "scout_run_id" text;--> statement-breakpoint
ALTER TABLE "organization_usage" ADD COLUMN "scout_run_expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "deletion_requested_at" timestamp;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "deletion_requested_by" text;