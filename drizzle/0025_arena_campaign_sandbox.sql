ALTER TABLE "arena_participant" DROP CONSTRAINT "arena_participant_character_id_character_id_fk";
--> statement-breakpoint
ALTER TABLE "arena_participant" ALTER COLUMN "character_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lobby_player" ADD COLUMN "hero_source_kind" text;--> statement-breakpoint
ALTER TABLE "lobby_player" ADD COLUMN "gm_campaign_id" text;--> statement-breakpoint
ALTER TABLE "lobby_player" ADD COLUMN "gm_hero_id" text;--> statement-breakpoint
ALTER TABLE "lobby_player" ADD COLUMN "hero_source_revision" text;--> statement-breakpoint
ALTER TABLE "arena" ADD COLUMN "progression_policy" text DEFAULT 'legacy-persistent' NOT NULL;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD COLUMN "instance_id" text;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD COLUMN "source_kind" text DEFAULT 'account-character' NOT NULL;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD COLUMN "source_character_id" text;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD COLUMN "source_campaign_id" text;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD COLUMN "source_gm_hero_id" text;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD COLUMN "source_revision" text;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD COLUMN "initial_build_snapshot" jsonb;--> statement-breakpoint
UPDATE "lobby_player" SET "hero_source_kind" = 'account-character' WHERE "character_id" IS NOT NULL AND "hero_source_kind" IS NULL;--> statement-breakpoint
UPDATE "arena_participant" SET "instance_id" = COALESCE(NULLIF("build_snapshot"->>'id', ''), "character_id", "user_id"), "source_character_id" = "character_id", "initial_build_snapshot" = COALESCE("initial_build_snapshot", "build_snapshot") WHERE "instance_id" IS NULL;--> statement-breakpoint
ALTER TABLE "arena_participant" ALTER COLUMN "instance_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lobby_player" ADD CONSTRAINT "lobby_player_gm_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("gm_campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lobby_player" ADD CONSTRAINT "lobby_player_gm_hero_id_gm_hero_id_fk" FOREIGN KEY ("gm_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD CONSTRAINT "arena_participant_source_character_id_character_id_fk" FOREIGN KEY ("source_character_id") REFERENCES "public"."character"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD CONSTRAINT "arena_participant_source_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("source_campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD CONSTRAINT "arena_participant_source_gm_hero_id_gm_hero_id_fk" FOREIGN KEY ("source_gm_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arena_participant" ADD CONSTRAINT "arena_participant_character_id_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."character"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "arena_participant_arena_instance_uidx" ON "arena_participant" USING btree ("arena_id","instance_id");--> statement-breakpoint
CREATE INDEX "arena_participant_source_gm_hero_idx" ON "arena_participant" USING btree ("source_campaign_id","source_gm_hero_id");--> statement-breakpoint
ALTER TABLE "lobby_player" ADD CONSTRAINT "lobby_player_source_kind_check" CHECK ("lobby_player"."hero_source_kind" is null or "lobby_player"."hero_source_kind" in ('account-character', 'campaign-hero'));--> statement-breakpoint
ALTER TABLE "lobby_player" ADD CONSTRAINT "lobby_player_source_exclusive_check" CHECK (not ("lobby_player"."character_id" is not null and ("lobby_player"."gm_campaign_id" is not null or "lobby_player"."gm_hero_id" is not null)));--> statement-breakpoint
ALTER TABLE "lobby_player" ADD CONSTRAINT "lobby_player_campaign_pair_check" CHECK (("lobby_player"."gm_campaign_id" is null) = ("lobby_player"."gm_hero_id" is null));--> statement-breakpoint
ALTER TABLE "lobby_player" ADD CONSTRAINT "lobby_player_source_discriminator_check" CHECK (("lobby_player"."hero_source_kind" is distinct from 'account-character' or ("lobby_player"."gm_campaign_id" is null and "lobby_player"."gm_hero_id" is null)) and ("lobby_player"."hero_source_kind" is distinct from 'campaign-hero' or "lobby_player"."character_id" is null));--> statement-breakpoint
ALTER TABLE "arena" ADD CONSTRAINT "arena_progression_policy_check" CHECK ("arena"."progression_policy" in ('legacy-persistent', 'sandbox'));--> statement-breakpoint
ALTER TABLE "arena_participant" ADD CONSTRAINT "arena_participant_source_kind_check" CHECK ("arena_participant"."source_kind" in ('account-character', 'campaign-hero'));--> statement-breakpoint
ALTER TABLE "arena_participant" ADD CONSTRAINT "arena_participant_source_exclusive_check" CHECK (not (("arena_participant"."character_id" is not null or "arena_participant"."source_character_id" is not null) and ("arena_participant"."source_campaign_id" is not null or "arena_participant"."source_gm_hero_id" is not null)));--> statement-breakpoint
ALTER TABLE "arena_participant" ADD CONSTRAINT "arena_participant_campaign_pair_check" CHECK (("arena_participant"."source_campaign_id" is null) = ("arena_participant"."source_gm_hero_id" is null));--> statement-breakpoint
ALTER TABLE "arena_participant" ADD CONSTRAINT "arena_participant_source_discriminator_check" CHECK (("arena_participant"."source_kind" <> 'account-character' or ("arena_participant"."source_campaign_id" is null and "arena_participant"."source_gm_hero_id" is null)) and ("arena_participant"."source_kind" <> 'campaign-hero' or ("arena_participant"."character_id" is null and "arena_participant"."source_character_id" is null)));
