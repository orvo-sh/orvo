CREATE TABLE "telemetry_delivery_receipt" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"organization_id" text,
	"signal" text NOT NULL,
	"accepted_bytes" bigint NOT NULL,
	"period_start" timestamp,
	"received_at" timestamp NOT NULL,
	"delivered_at" timestamp,
	"accounting_state" text DEFAULT 'pending' NOT NULL,
	CONSTRAINT "telemetry_delivery_signal_check" CHECK ("telemetry_delivery_receipt"."signal" IN ('logs','traces','metrics','heartbeats')),
	CONSTRAINT "telemetry_delivery_bytes_check" CHECK ("telemetry_delivery_receipt"."accepted_bytes" >= 0),
	CONSTRAINT "telemetry_delivery_accounting_check" CHECK ("telemetry_delivery_receipt"."accounting_state" IN ('pending','current_period','closed_period','unmetered'))
);
--> statement-breakpoint
ALTER TABLE "telemetry_delivery_receipt" ADD CONSTRAINT "telemetry_delivery_receipt_app_id_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "telemetry_delivery_receipt_period_idx" ON "telemetry_delivery_receipt" USING btree ("organization_id","period_start");