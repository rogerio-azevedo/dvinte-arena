CREATE TABLE "hero_companion" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_context" text NOT NULL,
	"owner_entity_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"campaign_id" text,
	"kind" text DEFAULT 'animal-companion' NOT NULL,
	"name" text NOT NULL,
	"species_id" text NOT NULL,
	"mini_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"config" jsonb NOT NULL,
	"vitals" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hero_companion" ADD CONSTRAINT "hero_companion_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "hero_companion_one_active_per_owner_idx" ON "hero_companion" USING btree ("owner_context","owner_entity_id","kind") WHERE "hero_companion"."status" IN ('active', 'bonding');--> statement-breakpoint
CREATE INDEX "hero_companion_owner_entity_idx" ON "hero_companion" USING btree ("owner_context","owner_entity_id");--> statement-breakpoint
CREATE INDEX "hero_companion_campaign_idx" ON "hero_companion" USING btree ("campaign_id");