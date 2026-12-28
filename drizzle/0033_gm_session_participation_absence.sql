CREATE TABLE "gm_session_participation" (
	"session_id" text NOT NULL,
	"campaign_id" text NOT NULL,
	"gm_hero_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"mode" text DEFAULT 'available' NOT NULL,
	"deferred_after_run_id" text,
	"coverage_controller" text,
	"coverage_ai_tactic" text,
	"coverage_allowed_resources" jsonb,
	"coverage_policy_version" integer,
	"was_ever_excluded" boolean DEFAULT false NOT NULL,
	"was_ever_covered" boolean DEFAULT false NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"decided_by_user_id" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	"late_arrival_detected_at" timestamp with time zone,
	"late_arrival_acknowledged_at" timestamp with time zone,
	"rejoined_at" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_session_participation_session_id_gm_hero_id_pk" PRIMARY KEY("session_id","gm_hero_id"),
	CONSTRAINT "gm_session_participation_mode_check" CHECK ("gm_session_participation"."mode" IN ('available', 'absent_excluded', 'absent_covered')),
	CONSTRAINT "gm_session_participation_coverage_check" CHECK ("gm_session_participation"."mode" <> 'absent_covered' OR "gm_session_participation"."coverage_controller" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD COLUMN "granted_by_user_id" text;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD COLUMN "delegate_user_id" text;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD COLUMN "grant_origin" text DEFAULT 'punctual_absence' NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_settlement" ADD COLUMN "distribution" jsonb;--> statement-breakpoint
ALTER TABLE "gm_session_participation" ADD CONSTRAINT "gm_session_participation_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_participation" ADD CONSTRAINT "gm_session_participation_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_participation" ADD CONSTRAINT "gm_session_participation_gm_hero_id_gm_hero_id_fk" FOREIGN KEY ("gm_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_participation" ADD CONSTRAINT "gm_session_participation_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_participation" ADD CONSTRAINT "gm_session_participation_deferred_after_run_id_gm_encounter_run_id_fk" FOREIGN KEY ("deferred_after_run_id") REFERENCES "public"."gm_encounter_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_participation" ADD CONSTRAINT "gm_session_participation_decided_by_user_id_user_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_session_participation_session_mode_idx" ON "gm_session_participation" USING btree ("session_id","mode");--> statement-breakpoint
CREATE INDEX "gm_session_participation_campaign_owner_idx" ON "gm_session_participation" USING btree ("campaign_id","owner_user_id");--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_granted_by_user_id_user_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_pc_control_lease" ADD CONSTRAINT "gm_pc_control_lease_delegate_user_id_user_id_fk" FOREIGN KEY ("delegate_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;