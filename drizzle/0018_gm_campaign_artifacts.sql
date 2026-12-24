CREATE TABLE "gm_artifact_custody_log" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"definition_id" text NOT NULL,
	"instance_id" text,
	"session_id" text,
	"actor_user_id" text NOT NULL,
	"action" text NOT NULL,
	"from_holder_kind" text,
	"from_holder_id" text,
	"to_holder_kind" text,
	"to_holder_id" text,
	"summary" text NOT NULL,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_artifact_definition" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"created_by" text NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'relic' NOT NULL,
	"equipment_base" jsonb,
	"description_public" text DEFAULT '' NOT NULL,
	"notes_gm" text,
	"art_asset_id" text,
	"unique_in_campaign" boolean DEFAULT true NOT NULL,
	"visibility" text DEFAULT 'holder-only' NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"powers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"homebrew" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_artifact_instance" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"definition_id" text NOT NULL,
	"definition_revision" integer DEFAULT 1 NOT NULL,
	"unique_enforced" boolean DEFAULT true NOT NULL,
	"holder_kind" text DEFAULT 'vault' NOT NULL,
	"holder_id" text,
	"equip_state" text DEFAULT 'stored' NOT NULL,
	"identified" boolean DEFAULT true NOT NULL,
	"power_charges" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"rest_epoch" integer DEFAULT 1 NOT NULL,
	"provenance" text DEFAULT '' NOT NULL,
	"notes_gm" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_artifact_revelation" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"instance_id" text NOT NULL,
	"power_id" text NOT NULL,
	"created_by" text NOT NULL,
	"title" text NOT NULL,
	"draft_text" text DEFAULT '' NOT NULL,
	"draft_asset_id" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_title" text,
	"published_text" text,
	"published_asset_id" text,
	"audience_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revoked_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revealed_at" timestamp with time zone,
	"revealed_session_id" text,
	"revoked_at" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_artifact_custody_log" ADD CONSTRAINT "gm_artifact_custody_log_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_custody_log" ADD CONSTRAINT "gm_artifact_custody_log_definition_id_gm_artifact_definition_id_fk" FOREIGN KEY ("definition_id") REFERENCES "public"."gm_artifact_definition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_custody_log" ADD CONSTRAINT "gm_artifact_custody_log_instance_id_gm_artifact_instance_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."gm_artifact_instance"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_custody_log" ADD CONSTRAINT "gm_artifact_custody_log_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_custody_log" ADD CONSTRAINT "gm_artifact_custody_log_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_definition" ADD CONSTRAINT "gm_artifact_definition_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_definition" ADD CONSTRAINT "gm_artifact_definition_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_definition" ADD CONSTRAINT "gm_artifact_definition_art_asset_id_gm_asset_id_fk" FOREIGN KEY ("art_asset_id") REFERENCES "public"."gm_asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_instance" ADD CONSTRAINT "gm_artifact_instance_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_instance" ADD CONSTRAINT "gm_artifact_instance_definition_id_gm_artifact_definition_id_fk" FOREIGN KEY ("definition_id") REFERENCES "public"."gm_artifact_definition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_revelation" ADD CONSTRAINT "gm_artifact_revelation_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_revelation" ADD CONSTRAINT "gm_artifact_revelation_instance_id_gm_artifact_instance_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."gm_artifact_instance"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_revelation" ADD CONSTRAINT "gm_artifact_revelation_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_revelation" ADD CONSTRAINT "gm_artifact_revelation_draft_asset_id_gm_asset_id_fk" FOREIGN KEY ("draft_asset_id") REFERENCES "public"."gm_asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_revelation" ADD CONSTRAINT "gm_artifact_revelation_published_asset_id_gm_asset_id_fk" FOREIGN KEY ("published_asset_id") REFERENCES "public"."gm_asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_artifact_revelation" ADD CONSTRAINT "gm_artifact_revelation_revealed_session_id_gm_session_id_fk" FOREIGN KEY ("revealed_session_id") REFERENCES "public"."gm_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_artifact_log_campaign_idx" ON "gm_artifact_custody_log" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_artifact_log_instance_idx" ON "gm_artifact_custody_log" USING btree ("instance_id");--> statement-breakpoint
CREATE INDEX "gm_artifact_def_campaign_idx" ON "gm_artifact_definition" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_artifact_inst_campaign_idx" ON "gm_artifact_instance" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_artifact_inst_holder_idx" ON "gm_artifact_instance" USING btree ("campaign_id","holder_kind","holder_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gm_artifact_inst_unique_active_idx" ON "gm_artifact_instance" USING btree ("campaign_id","definition_id") WHERE "gm_artifact_instance"."unique_enforced" = true AND "gm_artifact_instance"."holder_kind" <> 'destroyed';--> statement-breakpoint
CREATE INDEX "gm_artifact_rev_campaign_idx" ON "gm_artifact_revelation" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "gm_artifact_rev_instance_idx" ON "gm_artifact_revelation" USING btree ("instance_id");