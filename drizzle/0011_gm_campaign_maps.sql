CREATE TABLE "gm_map" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"author_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" text DEFAULT 'dungeon' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"source_preset_id" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"draft" jsonb NOT NULL,
	"thumbnail_svg" text,
	"latest_revision_id" text,
	"latest_revision_number" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_map_revision" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"map_id" text NOT NULL,
	"revision_number" integer NOT NULL,
	"data" jsonb NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_map_rev_unique" UNIQUE("map_id","revision_number")
);
--> statement-breakpoint
ALTER TABLE "gm_map" ADD CONSTRAINT "gm_map_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_map" ADD CONSTRAINT "gm_map_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_map_revision" ADD CONSTRAINT "gm_map_revision_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_map_revision" ADD CONSTRAINT "gm_map_revision_map_id_gm_map_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."gm_map"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_map_campaign_idx" ON "gm_map" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_map_rev_campaign_idx" ON "gm_map_revision" USING btree ("campaign_id");