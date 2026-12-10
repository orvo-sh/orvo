CREATE TABLE "scout_navigation" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"href" text,
	"credits" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "scout_navigation" ADD CONSTRAINT "scout_navigation_app_id_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scout_navigation" ADD CONSTRAINT "scout_navigation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scout_navigation" ADD CONSTRAINT "scout_navigation_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scout_navigation_user_created_at_idx" ON "scout_navigation" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "scout_navigation_created_at_idx" ON "scout_navigation" USING btree ("created_at");