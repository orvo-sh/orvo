ALTER TABLE "organization" ADD COLUMN "metadata" text;--> statement-breakpoint
ALTER TABLE "oauth_client" ADD COLUMN "client_discovery_id" text;--> statement-breakpoint
ALTER TABLE "oauth_client" ADD COLUMN "client_credentials_scopes" text[];--> statement-breakpoint
ALTER TABLE "oauth_client" ADD COLUMN "application_type" text;--> statement-breakpoint
UPDATE "oauth_client"
SET "application_type" = CASE
  WHEN "type" = 'native' THEN 'native'
  WHEN "type" IN ('web', 'user-agent-based') THEN 'web'
END
WHERE "type" IN ('native', 'web', 'user-agent-based');
