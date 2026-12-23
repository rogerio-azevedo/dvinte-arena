CREATE TABLE "gm_campaign_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"chapter_id" text,
	"kind" text DEFAULT 'recap' NOT NULL,
	"title" text NOT NULL,
	"approx_date_label" text DEFAULT '' NOT NULL,
	"visibility" text DEFAULT 'gm-secret' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"private_notes" text,
	"source_format" text DEFAULT 'manual' NOT NULL,
	"source_filename" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"content_hash" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_campaign_profile" (
	"campaign_id" text PRIMARY KEY NOT NULL,
	"mode" text DEFAULT 'fresh' NOT NULL,
	"world_name" text DEFAULT '' NOT NULL,
	"premise_private" text,
	"rules_variant" text DEFAULT 'D&D 3.5 SRD' NOT NULL,
	"progression_method" text DEFAULT 'milestone' NOT NULL,
	"starting_level" integer DEFAULT 1 NOT NULL,
	"current_chapter_id" text,
	"current_where_we_are" text DEFAULT '' NOT NULL,
	"next_session_note" text DEFAULT '' NOT NULL,
	"narrative_pending" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_campaign_roster" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"name" text NOT NULL,
	"player_label" text DEFAULT '' NOT NULL,
	"race_id" text DEFAULT 'human' NOT NULL,
	"class_id" text DEFAULT 'fighter' NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	"build" jsonb NOT NULL,
	"vitals" jsonb NOT NULL,
	"public_summary" text DEFAULT '' NOT NULL,
	"private_notes" text,
	"claimed_by_user_id" text,
	"linked_hero_id" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_chapter" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"chapter_number" integer DEFAULT 1 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'not_started' NOT NULL,
	"visibility" text DEFAULT 'gm-secret' NOT NULL,
	"data" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_import_batch" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload_hash" text NOT NULL,
	"receipt" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_import_batch_idempotency" UNIQUE("campaign_id","actor_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "gm_location" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"parent_location_id" text,
	"name" text NOT NULL,
	"kind" text DEFAULT 'settlement' NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"public_description" text DEFAULT '' NOT NULL,
	"private_notes" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_npc" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"location_id" text,
	"creature_id" text,
	"name" text NOT NULL,
	"title_role" text DEFAULT '' NOT NULL,
	"portrait_token_id" text,
	"faction" text DEFAULT '' NOT NULL,
	"attitude" text DEFAULT 'neutral' NOT NULL,
	"status" text DEFAULT 'alive' NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"public_description" text DEFAULT '' NOT NULL,
	"secrets" text,
	"goals" text,
	"inventory_notes" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_campaign_entry" ADD CONSTRAINT "gm_campaign_entry_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_campaign_entry" ADD CONSTRAINT "gm_campaign_entry_chapter_id_gm_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."gm_chapter"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_campaign_profile" ADD CONSTRAINT "gm_campaign_profile_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_campaign_roster" ADD CONSTRAINT "gm_campaign_roster_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_campaign_roster" ADD CONSTRAINT "gm_campaign_roster_claimed_by_user_id_user_id_fk" FOREIGN KEY ("claimed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_campaign_roster" ADD CONSTRAINT "gm_campaign_roster_linked_hero_id_gm_hero_id_fk" FOREIGN KEY ("linked_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_chapter" ADD CONSTRAINT "gm_chapter_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_import_batch" ADD CONSTRAINT "gm_import_batch_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_import_batch" ADD CONSTRAINT "gm_import_batch_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_location" ADD CONSTRAINT "gm_location_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_npc" ADD CONSTRAINT "gm_npc_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_npc" ADD CONSTRAINT "gm_npc_location_id_gm_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."gm_location"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_npc" ADD CONSTRAINT "gm_npc_creature_id_gm_creature_id_fk" FOREIGN KEY ("creature_id") REFERENCES "public"."gm_creature"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_campaign_entry_campaign_idx" ON "gm_campaign_entry" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_campaign_roster_campaign_idx" ON "gm_campaign_roster" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_chapter_campaign_idx" ON "gm_chapter" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_import_batch_campaign_idx" ON "gm_import_batch" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_location_campaign_idx" ON "gm_location" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_npc_campaign_idx" ON "gm_npc" USING btree ("campaign_id");