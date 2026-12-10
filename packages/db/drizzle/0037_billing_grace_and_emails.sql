CREATE TABLE "billing_email" (
	"id" text PRIMARY KEY NOT NULL,
	"subscription_id" text NOT NULL,
	"user_id" text NOT NULL,
	"event_key" text NOT NULL,
	"sent_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "payment_grace_end" timestamp;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "payment_grace_invoice_id" text;--> statement-breakpoint
ALTER TABLE "billing_email" ADD CONSTRAINT "billing_email_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscription"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_email" ADD CONSTRAINT "billing_email_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_email_delivery_uidx" ON "billing_email" USING btree ("subscription_id","user_id","event_key");