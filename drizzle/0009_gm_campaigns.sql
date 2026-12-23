CREATE TABLE "gm_campaign" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"private_notes" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"settings" jsonb NOT NULL,
	"creation_key" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_campaign_owner_creation_key" UNIQUE("owner_id","creation_key")
);
--> statement-breakpoint
CREATE TABLE "gm_command" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload_hash" text NOT NULL,
	"resulting_revision" integer NOT NULL,
	"receipt" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_command_idempotency" UNIQUE("session_id","actor_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "gm_creature" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"team_default" text DEFAULT 'monsters' NOT NULL,
	"spec" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_encounter" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"title" text NOT NULL,
	"draft" jsonb NOT NULL,
	"latest_revision_id" text,
	"latest_revision_number" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_encounter_revision" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"encounter_id" text NOT NULL,
	"revision_number" integer NOT NULL,
	"data" jsonb NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_encounter_rev_unique" UNIQUE("encounter_id","revision_number")
);
--> statement-breakpoint
CREATE TABLE "gm_encounter_run" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"encounter_id" text NOT NULL,
	"revision_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_event" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"seq" integer NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"audience_user_ids" jsonb,
	"kind" text NOT NULL,
	"actor_user_id" text,
	"summary" text NOT NULL,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_event_session_seq" UNIQUE("session_id","seq")
);
--> statement-breakpoint
CREATE TABLE "gm_hero" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"source_character_id" text,
	"name" text NOT NULL,
	"class_id" text NOT NULL,
	"level" integer NOT NULL,
	"build" jsonb NOT NULL,
	"vitals" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_hero_campaign_owner" UNIQUE("campaign_id","owner_id")
);
--> statement-breakpoint
CREATE TABLE "gm_invite" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"token_digest" text NOT NULL,
	"created_by" text NOT NULL,
	"max_uses" integer DEFAULT 6 NOT NULL,
	"uses_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_invite_token_digest_unique" UNIQUE("token_digest")
);
--> statement-breakpoint
CREATE TABLE "gm_member" (
	"campaign_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"alias" text NOT NULL,
	"last_seen_at" timestamp with time zone,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_member_campaign_id_user_id_pk" PRIMARY KEY("campaign_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "gm_session" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"opened_by" text NOT NULL,
	"title" text NOT NULL,
	"phase" text DEFAULT 'scene' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"scene" jsonb NOT NULL,
	"active_run_id" text,
	"paused_reason" text,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "gm_campaign" ADD CONSTRAINT "gm_campaign_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_command" ADD CONSTRAINT "gm_command_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_command" ADD CONSTRAINT "gm_command_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_command" ADD CONSTRAINT "gm_command_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_creature" ADD CONSTRAINT "gm_creature_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_encounter" ADD CONSTRAINT "gm_encounter_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_encounter_revision" ADD CONSTRAINT "gm_encounter_revision_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_encounter_revision" ADD CONSTRAINT "gm_encounter_revision_encounter_id_gm_encounter_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."gm_encounter"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_encounter_run" ADD CONSTRAINT "gm_encounter_run_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_encounter_run" ADD CONSTRAINT "gm_encounter_run_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_encounter_run" ADD CONSTRAINT "gm_encounter_run_encounter_id_gm_encounter_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."gm_encounter"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_encounter_run" ADD CONSTRAINT "gm_encounter_run_revision_id_gm_encounter_revision_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."gm_encounter_revision"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_event" ADD CONSTRAINT "gm_event_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_event" ADD CONSTRAINT "gm_event_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD CONSTRAINT "gm_hero_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero" ADD CONSTRAINT "gm_hero_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_invite" ADD CONSTRAINT "gm_invite_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_invite" ADD CONSTRAINT "gm_invite_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_member" ADD CONSTRAINT "gm_member_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_member" ADD CONSTRAINT "gm_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session" ADD CONSTRAINT "gm_session_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session" ADD CONSTRAINT "gm_session_opened_by_user_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_campaign_owner_idx" ON "gm_campaign" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "gm_command_session_idx" ON "gm_command" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "gm_creature_campaign_idx" ON "gm_creature" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_encounter_campaign_idx" ON "gm_encounter" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_encounter_rev_campaign_idx" ON "gm_encounter_revision" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_encounter_run_session_idx" ON "gm_encounter_run" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "gm_event_session_idx" ON "gm_event" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "gm_hero_campaign_idx" ON "gm_hero" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_invite_campaign_idx" ON "gm_invite" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_member_user_idx" ON "gm_member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "gm_session_campaign_idx" ON "gm_session" USING btree ("campaign_id");