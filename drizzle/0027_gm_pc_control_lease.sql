CREATE TABLE "gm_pc_control_lease" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"encounter_run_id" text NOT NULL,
	"gm_hero_id" text NOT NULL,
	"combatant_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"granted_by_gm_user_id" text NOT NULL,
	"controller" text NOT NULL,
	"authorized_client_id" text,
	"authorized_grant_id" text,
	"reason" text NOT NULL,
	"policy_version" integer NOT NULL,
	"scope_kind" text NOT NULL,
	"allowed_action_kinds" text[] NOT NULL,
	"allowed_resource_kinds" text[] NOT NULL,
	"ai_tactic" text DEFAULT 'balanced' NOT NULL,
	"start_round" integer NOT NULL,
	"start_turn_index" integer NOT NULL,
	"max_round" integer,
	"status" text DEFAULT 'active' NOT NULL,
	"revocation_reason" text,
	"revoked_by_user_id" text,
	"revoked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_member" ADD COLUMN "absence_preference" jsonb;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_encounter_run_id_gm_encounter_run_id_fk" FOREIGN KEY ("encounter_run_id") REFERENCES "public"."gm_encounter_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_gm_hero_id_gm_hero_id_fk" FOREIGN KEY ("gm_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_granted_by_gm_user_id_user_id_fk" FOREIGN KEY ("granted_by_gm_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_revoked_by_user_id_user_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gm_pc_control_lease_active_unique" ON "gm_pc_control_lease" USING btree ("encounter_run_id","combatant_id") WHERE "gm_pc_control_lease"."status" = 'active';--> statement-breakpoint
CREATE INDEX "gm_pc_control_lease_session_status_idx" ON "gm_pc_control_lease" USING btree ("session_id","status");--> statement-breakpoint
CREATE INDEX "gm_pc_control_lease_owner_status_idx" ON "gm_pc_control_lease" USING btree ("campaign_id","owner_user_id","status");--> statement-breakpoint
CREATE INDEX "gm_pc_control_lease_expires_idx" ON "gm_pc_control_lease" USING btree ("expires_at");