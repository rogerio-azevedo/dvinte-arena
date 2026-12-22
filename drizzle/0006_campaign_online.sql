ALTER TABLE "campaign" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "campaign_member" ADD COLUMN "alias" text;--> statement-breakpoint
ALTER TABLE "campaign_member" ADD COLUMN "request_id" text;--> statement-breakpoint
ALTER TABLE "campaign_member" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "campaign_session" ADD COLUMN "turn_since" timestamp with time zone;