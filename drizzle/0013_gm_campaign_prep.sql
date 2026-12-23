CREATE TABLE "gm_scene" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"chapter_id" text,
	"location_id" text,
	"title" text NOT NULL,
	"kind" text DEFAULT 'exploration' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"visibility" text DEFAULT 'gm-secret' NOT NULL,
	"map_ref" jsonb NOT NULL,
	"linked_encounter_id" text,
	"npc_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"data" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_session_plan" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"chapter_id" text,
	"title" text NOT NULL,
	"scheduled_for_label" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"data" jsonb NOT NULL,
	"linked_session_id" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_session_recap" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"version" integer NOT NULL,
	"summary_public" text NOT NULL,
	"gm_notes" text,
	"decisions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"world_changes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"next_session_hook" text DEFAULT '' NOT NULL,
	"chapter_id" text,
	"author_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_session_recap_version_unique" UNIQUE("session_id","version")
);
--> statement-breakpoint
CREATE TABLE "gm_settlement" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"settlement_key" text NOT NULL,
	"xp_each" integer DEFAULT 0 NOT NULL,
	"gold_gp_each" integer DEFAULT 0 NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"applied_to_hero_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confirmed_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_settlement_session_key_unique" UNIQUE("session_id","settlement_key")
);
--> statement-breakpoint
ALTER TABLE "gm_scene" ADD CONSTRAINT "gm_scene_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_scene" ADD CONSTRAINT "gm_scene_chapter_id_gm_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."gm_chapter"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_scene" ADD CONSTRAINT "gm_scene_location_id_gm_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."gm_location"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_scene" ADD CONSTRAINT "gm_scene_linked_encounter_id_gm_encounter_id_fk" FOREIGN KEY ("linked_encounter_id") REFERENCES "public"."gm_encounter"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_plan" ADD CONSTRAINT "gm_session_plan_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_plan" ADD CONSTRAINT "gm_session_plan_chapter_id_gm_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."gm_chapter"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_plan" ADD CONSTRAINT "gm_session_plan_linked_session_id_gm_session_id_fk" FOREIGN KEY ("linked_session_id") REFERENCES "public"."gm_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_recap" ADD CONSTRAINT "gm_session_recap_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_recap" ADD CONSTRAINT "gm_session_recap_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_recap" ADD CONSTRAINT "gm_session_recap_chapter_id_gm_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."gm_chapter"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_recap" ADD CONSTRAINT "gm_session_recap_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_settlement" ADD CONSTRAINT "gm_settlement_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_settlement" ADD CONSTRAINT "gm_settlement_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_settlement" ADD CONSTRAINT "gm_settlement_confirmed_by_user_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_scene_campaign_idx" ON "gm_scene" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_scene_chapter_idx" ON "gm_scene" USING btree ("chapter_id");--> statement-breakpoint
CREATE INDEX "gm_session_plan_campaign_idx" ON "gm_session_plan" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_session_recap_campaign_idx" ON "gm_session_recap" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_settlement_campaign_idx" ON "gm_settlement" USING btree ("campaign_id");