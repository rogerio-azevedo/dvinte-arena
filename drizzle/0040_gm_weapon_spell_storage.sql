CREATE TABLE "gm_weapon_spell_storage" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"instance_id" text NOT NULL,
	"revision" integer NOT NULL,
	"state" jsonb NOT NULL,
	"request_id" text,
	"request" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_weapon_spell_storage_identity_check" CHECK (("gm_weapon_spell_storage"."state"->>'version'='spell-storing-preview-v1' and "gm_weapon_spell_storage"."state"->>'scopeId'="gm_weapon_spell_storage"."campaign_id" and "gm_weapon_spell_storage"."state"->>'actorId'="gm_weapon_spell_storage"."hero_id" and "gm_weapon_spell_storage"."state"->>'ownerId'="gm_weapon_spell_storage"."owner_id" and "gm_weapon_spell_storage"."state"->>'instanceId'="gm_weapon_spell_storage"."instance_id" and "gm_weapon_spell_storage"."state"->>'revision'="gm_weapon_spell_storage"."revision"::text and "gm_weapon_spell_storage"."revision">=0) is true),
	CONSTRAINT "gm_weapon_spell_storage_request_check" CHECK ((("gm_weapon_spell_storage"."request_id" is null and "gm_weapon_spell_storage"."request" is null) or ("gm_weapon_spell_storage"."request_id" is not null and "gm_weapon_spell_storage"."request" is not null and "gm_weapon_spell_storage"."request"->>'requestId'="gm_weapon_spell_storage"."request_id" and "gm_weapon_spell_storage"."request"->>'heroId'="gm_weapon_spell_storage"."hero_id" and "gm_weapon_spell_storage"."request"->>'ownerId'="gm_weapon_spell_storage"."owner_id" and "gm_weapon_spell_storage"."request"->>'instanceId'="gm_weapon_spell_storage"."instance_id")) is true)
);
--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage" ADD CONSTRAINT "gm_weapon_spell_storage_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage" ADD CONSTRAINT "gm_weapon_spell_storage_hero_id_gm_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage" ADD CONSTRAINT "gm_weapon_spell_storage_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gm_weapon_spell_storage_instance_uq" ON "gm_weapon_spell_storage" USING btree ("campaign_id","instance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gm_weapon_spell_storage_request_uq" ON "gm_weapon_spell_storage" USING btree ("request_id");