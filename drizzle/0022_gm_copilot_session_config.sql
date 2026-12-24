CREATE TABLE "gm_session_copilot_config" (
	"session_id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"read_enabled" boolean DEFAULT false NOT NULL,
	"enabled_by_user_id" text,
	"enabled_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_session_copilot_config" ADD CONSTRAINT "gm_session_copilot_config_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_copilot_config" ADD CONSTRAINT "gm_session_copilot_config_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_copilot_config" ADD CONSTRAINT "gm_session_copilot_config_enabled_by_user_id_user_id_fk" FOREIGN KEY ("enabled_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_session_copilot_campaign_read_idx" ON "gm_session_copilot_config" USING btree ("campaign_id","read_enabled");