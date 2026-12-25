CREATE TABLE "gm_hero_binding_audit" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"action" text NOT NULL,
	"actor_user_id" text NOT NULL,
	"issued_by_gm_user_id" text,
	"target_user_id" text NOT NULL,
	"source_roster_id" text,
	"source_roster_revision" integer,
	"previous_hero_id" text,
	"previous_hero_revision" integer,
	"previous_hero_name" text,
	"new_hero_id" text,
	"new_hero_name" text,
	"preserved_roster_id" text,
	"invite_id" text,
	"idempotency_key" text,
	"payload_hash" text,
	"receipt" jsonb NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_hero_binding_audit_action_check" CHECK ("gm_hero_binding_audit"."action" IN ('gm_bind_roster', 'invite_accept_bind', 'gm_unlink_hero', 'invite_created', 'invite_revoked'))
);
--> statement-breakpoint
CREATE TABLE "gm_hero_binding_invite" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"token_digest" text NOT NULL,
	"intended_user_id" text NOT NULL,
	"roster_id" text NOT NULL,
	"expected_roster_revision" integer NOT NULL,
	"expected_active_hero_id" text,
	"expected_active_hero_revision" integer,
	"preserve_previous_hero_as_roster" boolean DEFAULT true NOT NULL,
	"previous_hero_artifacts_policy" text DEFAULT 'block' NOT NULL,
	"created_by_gm_user_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" text,
	"accepted_at" timestamp with time zone,
	"accepted_by_user_id" text,
	"resulting_hero_id" text,
	"audit_id" text,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_hero_binding_invite_token_digest_unique" UNIQUE("token_digest"),
	CONSTRAINT "gm_hero_binding_invite_status_check" CHECK ("gm_hero_binding_invite"."status" IN ('pending', 'accepted', 'revoked', 'expired')),
	CONSTRAINT "gm_hero_binding_invite_artifacts_policy_check" CHECK ("gm_hero_binding_invite"."previous_hero_artifacts_policy" IN ('block', 'return_to_vault', 'keep_archived'))
);
--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "source_roster_id" text;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "archived_reason" text;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "archived_by_user_id" text;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "superseded_by_hero_id" text;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "preserved_roster_id" text;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_issued_by_gm_user_id_user_id_fk" FOREIGN KEY ("issued_by_gm_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_target_user_id_user_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_source_roster_id_gm_campaign_roster_id_fk" FOREIGN KEY ("source_roster_id") REFERENCES "public"."gm_campaign_roster"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_previous_hero_id_gm_hero_id_fk" FOREIGN KEY ("previous_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_new_hero_id_gm_hero_id_fk" FOREIGN KEY ("new_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_preserved_roster_id_gm_campaign_roster_id_fk" FOREIGN KEY ("preserved_roster_id") REFERENCES "public"."gm_campaign_roster"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_audit" ADD CONSTRAINT "gm_hero_binding_audit_invite_id_gm_hero_binding_invite_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."gm_hero_binding_invite"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_invite" ADD CONSTRAINT "gm_hero_binding_invite_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_invite" ADD CONSTRAINT "gm_hero_binding_invite_intended_user_id_user_id_fk" FOREIGN KEY ("intended_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_invite" ADD CONSTRAINT "gm_hero_binding_invite_roster_id_gm_campaign_roster_id_fk" FOREIGN KEY ("roster_id") REFERENCES "public"."gm_campaign_roster"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_invite" ADD CONSTRAINT "gm_hero_binding_invite_expected_active_hero_id_gm_hero_id_fk" FOREIGN KEY ("expected_active_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_invite" ADD CONSTRAINT "gm_hero_binding_invite_created_by_gm_user_id_user_id_fk" FOREIGN KEY ("created_by_gm_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_invite" ADD CONSTRAINT "gm_hero_binding_invite_revoked_by_user_id_user_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_invite" ADD CONSTRAINT "gm_hero_binding_invite_accepted_by_user_id_user_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_binding_invite" ADD CONSTRAINT "gm_hero_binding_invite_resulting_hero_id_gm_hero_id_fk" FOREIGN KEY ("resulting_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_hero_binding_audit_campaign_idx" ON "gm_hero_binding_audit" USING btree ("campaign_id","created_at");--> statement-breakpoint
CREATE INDEX "gm_hero_binding_audit_target_idx" ON "gm_hero_binding_audit" USING btree ("campaign_id","target_user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "gm_hero_binding_audit_idem_uidx" ON "gm_hero_binding_audit" USING btree ("campaign_id","actor_user_id","action","idempotency_key") WHERE "gm_hero_binding_audit"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "gm_hero_binding_invite_campaign_idx" ON "gm_hero_binding_invite" USING btree ("campaign_id","status");--> statement-breakpoint
CREATE INDEX "gm_hero_binding_invite_target_idx" ON "gm_hero_binding_invite" USING btree ("campaign_id","intended_user_id","status");--> statement-breakpoint
CREATE INDEX "gm_hero_binding_invite_roster_idx" ON "gm_hero_binding_invite" USING btree ("campaign_id","roster_id","status");--> statement-breakpoint
CREATE INDEX "gm_hero_binding_invite_expires_idx" ON "gm_hero_binding_invite" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "gm_hero_binding_invite_create_idem_uidx" ON "gm_hero_binding_invite" USING btree ("campaign_id","created_by_gm_user_id","idempotency_key") WHERE "gm_hero_binding_invite"."idempotency_key" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD CONSTRAINT "gm_hero_archived_by_user_id_user_id_fk" FOREIGN KEY ("archived_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gm_hero_active_campaign_owner_uidx" ON "gm_hero" USING btree ("campaign_id","owner_id") WHERE "gm_hero"."status" = 'active' AND "gm_hero"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "gm_hero_campaign_owner_status_idx" ON "gm_hero" USING btree ("campaign_id","owner_id","status");--> statement-breakpoint
ALTER TABLE "gm_hero" ADD CONSTRAINT "gm_hero_status_archived_check" CHECK (("gm_hero"."status" = 'active' AND "gm_hero"."archived_at" IS NULL) OR ("gm_hero"."status" = 'archived' AND "gm_hero"."archived_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "gm_hero" DROP CONSTRAINT IF EXISTS "gm_hero_campaign_owner";