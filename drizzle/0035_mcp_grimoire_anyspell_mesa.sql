ALTER TABLE "mcp_grimoire_quote" ADD COLUMN "session_id" text;--> statement-breakpoint
ALTER TABLE "mcp_grimoire_quote" ADD COLUMN "expected_session_revision" integer;--> statement-breakpoint
ALTER TABLE "mcp_grimoire_quote" ADD COLUMN "expected_clock_seconds" integer;--> statement-breakpoint
ALTER TABLE "mcp_grimoire_quote" ADD COLUMN "requires_gm_time_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "mcp_grimoire_quote" ADD COLUMN "gm_time_approved_by_user_id" text;--> statement-breakpoint
ALTER TABLE "mcp_grimoire_quote" ADD COLUMN "gm_time_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mcp_grimoire_quote" ADD CONSTRAINT "mcp_grimoire_quote_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_grimoire_quote" ADD CONSTRAINT "mcp_grimoire_quote_gm_time_approved_by_user_id_user_id_fk" FOREIGN KEY ("gm_time_approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mcp_grimoire_quote_gm_time_idx" ON "mcp_grimoire_quote" USING btree ("campaign_id","status","requires_gm_time_approval","expires_at");