CREATE TABLE "gm_peer_delegation_idempotency" (
	"session_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload_hash" text NOT NULL,
	"resulting_revision" integer NOT NULL,
	"receipt" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_peer_delegation_idempotency_session_id_actor_id_idempotency_key_pk" PRIMARY KEY("session_id","actor_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "gm_peer_delegation_invite" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"encounter_run_id" text,
	"gm_hero_id" text NOT NULL,
	"combatant_id" text NOT NULL,
	"hero_name" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"owner_alias" text NOT NULL,
	"recipient_user_id" text NOT NULL,
	"recipient_alias" text NOT NULL,
	"grant_origin" text DEFAULT 'voluntary_peer' NOT NULL,
	"scope_kind" text NOT NULL,
	"max_rounds_count" integer,
	"ttl_minutes" integer NOT NULL,
	"allowed_resources" jsonb NOT NULL,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"resolution_reason" text,
	"resolved_by_user_id" text,
	"accepted_lease_id" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_peer_delegation_invite_status_check" CHECK ("gm_peer_delegation_invite"."status" IN ('pending', 'accepted', 'declined', 'expired')),
	CONSTRAINT "gm_peer_delegation_invite_scope_check" CHECK ("gm_peer_delegation_invite"."scope_kind" IN ('single_turn', 'max_rounds', 'until_encounter_end', 'until_reclaimed'))
);
--> statement-breakpoint
CREATE TABLE "gm_peer_delegation_lease" (
	"id" text PRIMARY KEY NOT NULL,
	"invite_id" text NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"encounter_run_id" text,
	"gm_hero_id" text NOT NULL,
	"combatant_id" text NOT NULL,
	"hero_name" text NOT NULL,
	"granted_by_user_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"owner_alias" text NOT NULL,
	"recipient_user_id" text NOT NULL,
	"recipient_alias" text NOT NULL,
	"controller" text DEFAULT 'peer_player' NOT NULL,
	"grant_origin" text DEFAULT 'voluntary_peer' NOT NULL,
	"scope_kind" text NOT NULL,
	"allowed_resources" jsonb NOT NULL,
	"allowed_action_kinds" text[] NOT NULL,
	"allowed_resource_kinds" text[] NOT NULL,
	"note" text,
	"start_round" integer,
	"start_turn_index" integer,
	"max_round" integer,
	"status" text DEFAULT 'active' NOT NULL,
	"termination_reason" text,
	"terminated_by_user_id" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_peer_delegation_lease_status_check" CHECK ("gm_peer_delegation_lease"."status" IN ('active', 'completed', 'revoked', 'expired')),
	CONSTRAINT "gm_peer_delegation_lease_scope_check" CHECK ("gm_peer_delegation_lease"."scope_kind" IN ('single_turn', 'max_rounds', 'until_encounter_end', 'until_reclaimed'))
);
--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_idempotency" ADD CONSTRAINT "gm_peer_delegation_idempotency_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_invite" ADD CONSTRAINT "gm_peer_delegation_invite_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_invite" ADD CONSTRAINT "gm_peer_delegation_invite_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_invite" ADD CONSTRAINT "gm_peer_delegation_invite_encounter_run_id_gm_encounter_run_id_fk" FOREIGN KEY ("encounter_run_id") REFERENCES "public"."gm_encounter_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_invite" ADD CONSTRAINT "gm_peer_delegation_invite_gm_hero_id_gm_hero_id_fk" FOREIGN KEY ("gm_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_invite" ADD CONSTRAINT "gm_peer_delegation_invite_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_invite" ADD CONSTRAINT "gm_peer_delegation_invite_recipient_user_id_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_invite" ADD CONSTRAINT "gm_peer_delegation_invite_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_invite_id_gm_peer_delegation_invite_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."gm_peer_delegation_invite"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_encounter_run_id_gm_encounter_run_id_fk" FOREIGN KEY ("encounter_run_id") REFERENCES "public"."gm_encounter_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_gm_hero_id_gm_hero_id_fk" FOREIGN KEY ("gm_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_granted_by_user_id_user_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_recipient_user_id_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_peer_delegation_lease" ADD CONSTRAINT "gm_peer_delegation_lease_terminated_by_user_id_user_id_fk" FOREIGN KEY ("terminated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_peer_delegation_idempotency_created_idx" ON "gm_peer_delegation_idempotency" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "gm_peer_delegation_invite_session_status_idx" ON "gm_peer_delegation_invite" USING btree ("session_id","status");--> statement-breakpoint
CREATE INDEX "gm_peer_delegation_invite_recipient_status_idx" ON "gm_peer_delegation_invite" USING btree ("campaign_id","recipient_user_id","status");--> statement-breakpoint
CREATE INDEX "gm_peer_delegation_invite_owner_status_idx" ON "gm_peer_delegation_invite" USING btree ("campaign_id","owner_user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "gm_peer_delegation_lease_active_unique" ON "gm_peer_delegation_lease" USING btree ("session_id","gm_hero_id") WHERE "gm_peer_delegation_lease"."status" = 'active';--> statement-breakpoint
CREATE INDEX "gm_peer_delegation_lease_session_status_idx" ON "gm_peer_delegation_lease" USING btree ("session_id","status");--> statement-breakpoint
CREATE INDEX "gm_peer_delegation_lease_recipient_status_idx" ON "gm_peer_delegation_lease" USING btree ("campaign_id","recipient_user_id","status");--> statement-breakpoint
CREATE INDEX "gm_peer_delegation_lease_owner_status_idx" ON "gm_peer_delegation_lease" USING btree ("campaign_id","owner_user_id","status");