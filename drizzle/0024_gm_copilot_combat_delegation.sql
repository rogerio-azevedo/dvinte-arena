CREATE TABLE "gm_copilot_combat_delegation" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"encounter_run_id" text NOT NULL,
	"granted_by_user_id" text NOT NULL,
	"allowed_client_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"pause_reason" text,
	"delegated_combatant_ids" text[] NOT NULL,
	"directive_json" jsonb NOT NULL,
	"turn_state_json" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_copilot_combat_delegation" ADD CONSTRAINT "gm_copilot_combat_delegation_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_combat_delegation" ADD CONSTRAINT "gm_copilot_combat_delegation_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_combat_delegation" ADD CONSTRAINT "gm_copilot_combat_delegation_encounter_run_id_gm_encounter_run_id_fk" FOREIGN KEY ("encounter_run_id") REFERENCES "public"."gm_encounter_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_combat_delegation" ADD CONSTRAINT "gm_copilot_combat_delegation_granted_by_user_id_user_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_copilot_delegation_run_status_idx" ON "gm_copilot_combat_delegation" USING btree ("encounter_run_id","status");--> statement-breakpoint
CREATE INDEX "gm_copilot_delegation_session_status_idx" ON "gm_copilot_combat_delegation" USING btree ("session_id","status");--> statement-breakpoint
CREATE INDEX "gm_copilot_delegation_expires_idx" ON "gm_copilot_combat_delegation" USING btree ("expires_at");