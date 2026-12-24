CREATE TABLE "gm_world_map" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"author_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"asset_id" text NOT NULL,
	"image_width" integer NOT NULL,
	"image_height" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"visibility" text DEFAULT 'gm-secret' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"needs_anchor_review" boolean DEFAULT false NOT NULL,
	"previous_version_id" text,
	"published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_world_map_campaign_version_unique" UNIQUE("campaign_id","version")
);
--> statement-breakpoint
CREATE TABLE "gm_world_map_pin" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"world_map_id" text NOT NULL,
	"location_id" text,
	"linked_map_id" text,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"label_override" text,
	"pin_style" text DEFAULT 'city' NOT NULL,
	"visibility" text DEFAULT 'gm-secret' NOT NULL,
	"anchor_status" text DEFAULT 'confirmed' NOT NULL,
	"notes" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_world_map" ADD CONSTRAINT "gm_world_map_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map" ADD CONSTRAINT "gm_world_map_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map" ADD CONSTRAINT "gm_world_map_asset_id_gm_asset_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."gm_asset"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD CONSTRAINT "gm_world_map_pin_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD CONSTRAINT "gm_world_map_pin_world_map_id_gm_world_map_id_fk" FOREIGN KEY ("world_map_id") REFERENCES "public"."gm_world_map"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD CONSTRAINT "gm_world_map_pin_location_id_gm_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."gm_location"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD CONSTRAINT "gm_world_map_pin_linked_map_id_gm_map_id_fk" FOREIGN KEY ("linked_map_id") REFERENCES "public"."gm_map"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_world_map_campaign_idx" ON "gm_world_map" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_world_map_pin_campaign_idx" ON "gm_world_map_pin" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_world_map_pin_world_map_idx" ON "gm_world_map_pin" USING btree ("world_map_id");--> statement-breakpoint
CREATE INDEX "gm_world_map_pin_location_idx" ON "gm_world_map_pin" USING btree ("location_id");