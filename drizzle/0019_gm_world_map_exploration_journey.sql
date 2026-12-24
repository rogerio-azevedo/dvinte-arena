CREATE TABLE "gm_world_map_journey_event" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"world_map_id" text NOT NULL,
	"route_id" text,
	"pin_id" text,
	"chapter_id" text,
	"kind" text DEFAULT 'event' NOT NULL,
	"title" text NOT NULL,
	"day_label" text DEFAULT '' NOT NULL,
	"public_summary" text DEFAULT '' NOT NULL,
	"private_notes" text,
	"x" double precision,
	"y" double precision,
	"visibility" text DEFAULT 'gm-secret' NOT NULL,
	"reveal_scope" text DEFAULT 'gm-secret' NOT NULL,
	"revealed_to_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_world_map_party_state" (
	"world_map_id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"current_pin_id" text,
	"active_route_id" text,
	"label" text DEFAULT 'Grupo' NOT NULL,
	"status_note" text DEFAULT '' NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_world_map_route" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"world_map_id" text NOT NULL,
	"name" text NOT NULL,
	"from_pin_id" text,
	"to_pin_id" text,
	"waypoints" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"distance_value" double precision,
	"distance_unit" text DEFAULT '' NOT NULL,
	"duration_days" double precision,
	"travel_type" text DEFAULT 'road' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"visibility" text DEFAULT 'gm-secret' NOT NULL,
	"reveal_scope" text DEFAULT 'gm-secret' NOT NULL,
	"revealed_to_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"color" text DEFAULT '#e0a958' NOT NULL,
	"public_notes" text DEFAULT '' NOT NULL,
	"private_hazards" text,
	"private_notes" text,
	"is_current_route" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_world_map" ADD COLUMN "map_scale" text DEFAULT 'world' NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map" ADD COLUMN "parent_pin_id" text;--> statement-breakpoint
ALTER TABLE "gm_world_map" ADD COLUMN "fog_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "linked_map_visible_to_players" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "linked_chapter_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "linked_asset_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "child_world_map_id" text;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "reveal_scope" text DEFAULT 'gm-secret' NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "revealed_to_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "exploration_status" text DEFAULT 'unexplored' NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "reveal_radius" double precision DEFAULT 0.12 NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "discovered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "visited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gm_world_map_journey_event" ADD CONSTRAINT "gm_world_map_journey_event_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_journey_event" ADD CONSTRAINT "gm_world_map_journey_event_world_map_id_gm_world_map_id_fk" FOREIGN KEY ("world_map_id") REFERENCES "public"."gm_world_map"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_journey_event" ADD CONSTRAINT "gm_world_map_journey_event_route_id_gm_world_map_route_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."gm_world_map_route"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_journey_event" ADD CONSTRAINT "gm_world_map_journey_event_pin_id_gm_world_map_pin_id_fk" FOREIGN KEY ("pin_id") REFERENCES "public"."gm_world_map_pin"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_journey_event" ADD CONSTRAINT "gm_world_map_journey_event_chapter_id_gm_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."gm_chapter"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_party_state" ADD CONSTRAINT "gm_world_map_party_state_world_map_id_gm_world_map_id_fk" FOREIGN KEY ("world_map_id") REFERENCES "public"."gm_world_map"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_party_state" ADD CONSTRAINT "gm_world_map_party_state_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_party_state" ADD CONSTRAINT "gm_world_map_party_state_current_pin_id_gm_world_map_pin_id_fk" FOREIGN KEY ("current_pin_id") REFERENCES "public"."gm_world_map_pin"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_party_state" ADD CONSTRAINT "gm_world_map_party_state_active_route_id_gm_world_map_route_id_fk" FOREIGN KEY ("active_route_id") REFERENCES "public"."gm_world_map_route"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_party_state" ADD CONSTRAINT "gm_world_map_party_state_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_route" ADD CONSTRAINT "gm_world_map_route_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_route" ADD CONSTRAINT "gm_world_map_route_world_map_id_gm_world_map_id_fk" FOREIGN KEY ("world_map_id") REFERENCES "public"."gm_world_map"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_route" ADD CONSTRAINT "gm_world_map_route_from_pin_id_gm_world_map_pin_id_fk" FOREIGN KEY ("from_pin_id") REFERENCES "public"."gm_world_map_pin"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_route" ADD CONSTRAINT "gm_world_map_route_to_pin_id_gm_world_map_pin_id_fk" FOREIGN KEY ("to_pin_id") REFERENCES "public"."gm_world_map_pin"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_world_map_journey_campaign_idx" ON "gm_world_map_journey_event" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_world_map_journey_world_map_idx" ON "gm_world_map_journey_event" USING btree ("world_map_id");--> statement-breakpoint
CREATE INDEX "gm_world_map_party_state_campaign_idx" ON "gm_world_map_party_state" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_world_map_route_campaign_idx" ON "gm_world_map_route" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_world_map_route_world_map_idx" ON "gm_world_map_route" USING btree ("world_map_id");--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD CONSTRAINT "gm_world_map_pin_child_world_map_id_gm_world_map_id_fk" FOREIGN KEY ("child_world_map_id") REFERENCES "public"."gm_world_map"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "gm_world_map_pin" SET "reveal_scope" = 'public' WHERE "visibility" = 'public' AND "reveal_scope" = 'gm-secret';