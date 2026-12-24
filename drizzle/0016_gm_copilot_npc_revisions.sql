ALTER TABLE "gm_creature" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_encounter" ADD COLUMN "draft_revision" integer DEFAULT 1 NOT NULL;