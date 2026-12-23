CREATE TABLE "gm_asset" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"uploaded_by" text NOT NULL,
	"kind" text NOT NULL,
	"visibility" text DEFAULT 'gm-secret' NOT NULL,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"storage_provider" text DEFAULT 'r2' NOT NULL,
	"storage_key" text NOT NULL,
	"extracted_text" text,
	"linked_map_id" text,
	"linked_entry_id" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_asset" ADD CONSTRAINT "gm_asset_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_asset" ADD CONSTRAINT "gm_asset_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_asset" ADD CONSTRAINT "gm_asset_linked_map_id_gm_map_id_fk" FOREIGN KEY ("linked_map_id") REFERENCES "public"."gm_map"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_asset" ADD CONSTRAINT "gm_asset_linked_entry_id_gm_campaign_entry_id_fk" FOREIGN KEY ("linked_entry_id") REFERENCES "public"."gm_campaign_entry"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_asset_campaign_idx" ON "gm_asset" USING btree ("campaign_id");