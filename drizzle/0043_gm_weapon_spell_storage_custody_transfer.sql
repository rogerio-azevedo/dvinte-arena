CREATE TABLE "gm_weapon_spell_storage_custody_request" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"instance_id" text NOT NULL,
	"kind" text NOT NULL,
	"from_hero_id" text NOT NULL,
	"from_owner_id" text NOT NULL,
	"to_hero_id" text,
	"to_owner_id" text,
	"expected_ledger_revision" integer NOT NULL,
	"expected_from_revision" integer NOT NULL,
	"expected_to_revision" integer,
	"item" jsonb NOT NULL,
	"sale_cp" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" text,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "gm_weapon_storage_custody_request_kind" CHECK ("gm_weapon_spell_storage_custody_request"."kind" IN ('transfer','sell','destroy','account-removal')),
	CONSTRAINT "gm_weapon_storage_custody_request_status" CHECK ("gm_weapon_spell_storage_custody_request"."status" IN ('pending','completed','declined','expired')),
	CONSTRAINT "gm_weapon_storage_custody_request_target" CHECK (("gm_weapon_spell_storage_custody_request"."kind"='transfer' AND "gm_weapon_spell_storage_custody_request"."to_hero_id" IS NOT NULL AND "gm_weapon_spell_storage_custody_request"."to_owner_id" IS NOT NULL AND "gm_weapon_spell_storage_custody_request"."expected_to_revision" IS NOT NULL AND "gm_weapon_spell_storage_custody_request"."sale_cp" IS NULL) OR ("gm_weapon_spell_storage_custody_request"."kind"='sell' AND "gm_weapon_spell_storage_custody_request"."to_hero_id" IS NULL AND "gm_weapon_spell_storage_custody_request"."to_owner_id" IS NULL AND "gm_weapon_spell_storage_custody_request"."expected_to_revision" IS NULL AND "gm_weapon_spell_storage_custody_request"."sale_cp" IS NOT NULL AND "gm_weapon_spell_storage_custody_request"."sale_cp">=0) OR ("gm_weapon_spell_storage_custody_request"."kind" IN ('destroy','account-removal') AND "gm_weapon_spell_storage_custody_request"."to_hero_id" IS NULL AND "gm_weapon_spell_storage_custody_request"."to_owner_id" IS NULL AND "gm_weapon_spell_storage_custody_request"."expected_to_revision" IS NULL AND "gm_weapon_spell_storage_custody_request"."sale_cp" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage_custody_request" ADD CONSTRAINT "gm_weapon_spell_storage_custody_request_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage_custody_request" ADD CONSTRAINT "gm_weapon_spell_storage_custody_request_from_hero_id_gm_hero_id_fk" FOREIGN KEY ("from_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage_custody_request" ADD CONSTRAINT "gm_weapon_spell_storage_custody_request_from_owner_id_user_id_fk" FOREIGN KEY ("from_owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage_custody_request" ADD CONSTRAINT "gm_weapon_spell_storage_custody_request_to_hero_id_gm_hero_id_fk" FOREIGN KEY ("to_hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage_custody_request" ADD CONSTRAINT "gm_weapon_spell_storage_custody_request_to_owner_id_user_id_fk" FOREIGN KEY ("to_owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage_custody_request" ADD CONSTRAINT "gm_weapon_spell_storage_custody_request_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gm_weapon_storage_custody_open_uq" ON "gm_weapon_spell_storage_custody_request" USING btree ("campaign_id","instance_id") WHERE "gm_weapon_spell_storage_custody_request"."status"='pending';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.guard_private_spell_storage_hero() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  scope text;
  held record;
  custody public.gm_weapon_spell_storage_custody_request%ROWTYPE;
  old_items jsonb;
  new_items jsonb;
  old_item jsonb;
  new_item jsonb;
  old_count integer;
  new_count integer;
BEGIN
  IF TG_OP='UPDATE' AND NEW.campaign_id=OLD.campaign_id AND NEW.id=OLD.id AND NEW.owner_id=OLD.owner_id
    AND NEW.status=OLD.status AND NEW.archived_at IS NOT DISTINCT FROM OLD.archived_at
    AND NEW.build->'inventoryInstances' IS NOT DISTINCT FROM OLD.build->'inventoryInstances'
    AND NEW.build->'weaponId' IS NOT DISTINCT FROM OLD.build->'weaponId' THEN
    RETURN NEW; -- vitals, permitted non-custodial build edits
  END IF;
  FOR scope IN SELECT DISTINCT c FROM unnest(ARRAY[
      CASE WHEN TG_OP<>'INSERT' THEN OLD.campaign_id END,
      CASE WHEN TG_OP<>'DELETE' THEN NEW.campaign_id END]) c WHERE c IS NOT NULL ORDER BY c LOOP
    IF NOT EXISTS(SELECT 1 FROM public.gm_weapon_spell_storage_policy p WHERE p.campaign_id=scope)
       AND NOT EXISTS(SELECT 1 FROM public.gm_weapon_spell_storage s WHERE s.campaign_id=scope) THEN CONTINUE; END IF;
    IF NOT pg_try_advisory_xact_lock(hashtext('dvinte:econ:target:v1'),hashtext('gm_campaign:'||scope)) THEN
      RAISE EXCEPTION 'Spell storage custody: campaign transaction busy' USING ERRCODE='55P03';
    END IF;
  END LOOP;
  old_items:=CASE WHEN TG_OP='INSERT' THEN '[]'::jsonb ELSE coalesce(OLD.build->'inventoryInstances','[]'::jsonb) END;
  new_items:=CASE WHEN TG_OP='DELETE' THEN '[]'::jsonb ELSE coalesce(NEW.build->'inventoryInstances','[]'::jsonb) END;
  IF jsonb_typeof(old_items)<>'array' OR jsonb_typeof(new_items)<>'array' THEN
    RAISE EXCEPTION 'Spell storage custody: invalid inventory' USING ERRCODE='23514';
  END IF;
  FOR held IN SELECT * FROM public.gm_weapon_spell_storage s
    WHERE s.state->'charge'<>'null'::jsonb
      AND ((TG_OP<>'INSERT' AND s.campaign_id=OLD.campaign_id) OR (TG_OP<>'DELETE' AND s.campaign_id=NEW.campaign_id))
  LOOP
    SELECT count(*), (array_agg(i))[1] INTO old_count,old_item FROM jsonb_array_elements(old_items) i WHERE i->>'instanceId'=held.instance_id;
    SELECT count(*), (array_agg(i))[1] INTO new_count,new_item FROM jsonb_array_elements(new_items) i WHERE i->>'instanceId'=held.instance_id;
    -- Canonical bilateral transfer/GM-approved sale or destruction takes
    -- exact unbound inventory out of its holder under the same request lock.
    SELECT * INTO custody FROM public.gm_weapon_spell_storage_custody_request r
      WHERE r.id=current_setting('dvinte.spell_storage_custody_key',true) AND r.campaign_id=held.campaign_id
        AND r.instance_id=held.instance_id AND r.expected_ledger_revision=held.revision AND r.status='pending' AND r.expires_at>clock_timestamp()
        AND r.from_hero_id=held.hero_id AND r.from_owner_id=held.owner_id;
    IF FOUND AND held.state->'pending'='null'::jsonb AND TG_OP='UPDATE' THEN
      IF OLD.id=custody.from_hero_id AND NEW.id=OLD.id AND NEW.owner_id=OLD.owner_id AND NEW.campaign_id=OLD.campaign_id
        AND old_count=1 AND new_count=0 AND old_item=custody.item AND old_item->>'boundSlot' IS NULL THEN CONTINUE; END IF;
      IF custody.kind='transfer' AND OLD.id=custody.to_hero_id AND NEW.id=OLD.id AND NEW.owner_id=custody.to_owner_id AND NEW.campaign_id=custody.campaign_id
        AND old_count=0 AND new_count=1 AND new_item=custody.item AND new_item->>'boundSlot' IS NULL THEN CONTINUE; END IF;
    END IF;
    IF TG_OP='DELETE' AND OLD.id=held.hero_id AND held.state->'pending'='null'::jsonb AND
       (NOT EXISTS(SELECT 1 FROM public."user" u WHERE u.id=OLD.owner_id) OR NOT EXISTS(SELECT 1 FROM public.gm_campaign c WHERE c.id=OLD.campaign_id)) AND
       NOT EXISTS(SELECT 1 FROM public.gm_encounter_run r WHERE r.campaign_id=OLD.campaign_id AND r.status IN ('active','paused')) THEN
      CONTINUE; -- actual parent cascade destroys the physical holder; no combat can retain a held item.
    END IF;
    IF TG_OP<>'INSERT' AND OLD.id=held.hero_id THEN
      -- Charge belongs to the same physical object, not to its equipped slot.
      -- A pending strike/RM holds the exact original combat/equipment state;
      -- after decline/discharge, or an offer expires, a charged weapon may
      -- be put away with its owner or parked in an archived hero inventory.
      IF TG_OP='DELETE' OR NEW.id<>OLD.id OR NEW.campaign_id<>held.campaign_id OR NEW.owner_id<>held.owner_id
        OR old_count<>1 OR new_count<>1 OR (new_item-'boundSlot') IS DISTINCT FROM (old_item-'boundSlot')
        OR (new_item->>'boundSlot' IS NOT NULL AND new_item->>'boundSlot'<>'weapon')
        OR (new_item->>'boundSlot'='weapon' AND NEW.build->>'weaponId' IS DISTINCT FROM held.state->>'canonicalItemId') THEN
        RAISE EXCEPTION 'Spell storage custody: the charged physical weapon must remain with its owner' USING ERRCODE='23514';
      END IF;
      IF held.state->'pending'<>'null'::jsonb AND
        (NEW.status<>'active' OR NEW.archived_at IS NOT NULL OR new_item IS DISTINCT FROM old_item
         OR NEW.build->>'weaponId' IS DISTINCT FROM held.state->>'canonicalItemId') THEN
        RAISE EXCEPTION 'Spell storage custody: pending strike holds physical equipment and participation' USING ERRCODE='23514';
      END IF;
    ELSIF new_count>0 AND TG_OP<>'DELETE' AND NEW.campaign_id=held.campaign_id THEN
      RAISE EXCEPTION 'Spell storage custody: duplicate charged weapon instance' USING ERRCODE='23514';
    END IF;
  END LOOP;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;


--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.guard_private_spell_storage_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  hero record;
  custody public.gm_weapon_spell_storage_custody_request%ROWTYPE;
  custody_ok boolean:=false;
  item jsonb;
  item_count integer;
  duplicate_count integer;
  last_receipt jsonb;
  scope text;
BEGIN
  scope:=CASE WHEN TG_OP='DELETE' THEN OLD.campaign_id ELSE NEW.campaign_id END;
  IF NOT pg_try_advisory_xact_lock(hashtext('dvinte:econ:target:v1'),hashtext('gm_campaign:'||scope)) THEN
    RAISE EXCEPTION 'Spell storage custody: campaign transaction busy' USING ERRCODE='55P03';
  END IF;
  IF TG_OP='DELETE' THEN
    IF OLD.state->'charge'<>'null'::jsonb AND NOT (
      OLD.state->'pending'='null'::jsonb AND
      (NOT EXISTS(SELECT 1 FROM public."user" u WHERE u.id=OLD.owner_id) OR NOT EXISTS(SELECT 1 FROM public.gm_campaign c WHERE c.id=OLD.campaign_id)) AND
      NOT EXISTS(SELECT 1 FROM public.gm_encounter_run r WHERE r.campaign_id=OLD.campaign_id AND r.status IN ('active','paused'))) THEN
      RAISE EXCEPTION 'Spell storage custody: charged ledger cannot be deleted or cascaded' USING ERRCODE='23514';
    END IF;
    RETURN OLD; -- empty historical ledger and expired request may be removed
  END IF;
  IF TG_OP='UPDATE' THEN
    SELECT * INTO custody FROM public.gm_weapon_spell_storage_custody_request r
      WHERE r.id=current_setting('dvinte.spell_storage_custody_key',true) AND r.campaign_id=OLD.campaign_id
        AND r.instance_id=OLD.instance_id AND r.expected_ledger_revision=OLD.revision AND r.status='pending' AND r.expires_at>clock_timestamp()
        AND r.from_hero_id=OLD.hero_id AND r.from_owner_id=OLD.owner_id;
    custody_ok:=FOUND AND OLD.state->'pending'='null'::jsonb AND OLD.state->'charge'<>'null'::jsonb;
    IF NEW.id<>OLD.id OR NEW.campaign_id<>OLD.campaign_id OR NEW.instance_id<>OLD.instance_id OR
      ((NEW.hero_id<>OLD.hero_id OR NEW.owner_id<>OLD.owner_id) AND
        (custody_ok AND custody.kind='transfer' AND NEW.hero_id=custody.to_hero_id AND NEW.owner_id=custody.to_owner_id AND NEW.state->'charge'=OLD.state->'charge') IS NOT TRUE) THEN
      RAISE EXCEPTION 'Spell storage custody: identity is immutable without exact consent' USING ERRCODE='23514';
    END IF;
  END IF;
  IF TG_OP='UPDATE' AND NEW.state IS DISTINCT FROM OLD.state THEN
    last_receipt:=NEW.state->'receipts'->(jsonb_array_length(NEW.state->'receipts')-1);
    IF NEW.revision<>OLD.revision+1 OR jsonb_array_length(NEW.state->'receipts')<>jsonb_array_length(OLD.state->'receipts')+1
      OR ((NEW.state->'receipts')-(jsonb_array_length(NEW.state->'receipts')-1)) IS DISTINCT FROM OLD.state->'receipts' THEN
      RAISE EXCEPTION 'Spell storage custody: only append-only canonical receipt transitions' USING ERRCODE='23514';
    END IF;
    IF OLD.state->'charge'<>'null'::jsonb AND NEW.state->'charge'='null'::jsonb THEN
      IF (last_receipt->>'kind'='discharge' AND OLD.state->'pending'<>'null'::jsonb
        AND last_receipt->>'castId'=OLD.state->'charge'->>'castId' AND last_receipt->>'hitId'=OLD.state->'pending'->>'hitId') IS NOT TRUE AND
        (custody_ok AND custody.kind IN ('sell','destroy','account-removal') AND last_receipt->>'kind'='retire'
          AND last_receipt->>'retireReason'=custody.kind AND last_receipt->>'castId'=OLD.state->'charge'->>'castId'
          AND NOT EXISTS(SELECT 1 FROM public.gm_hero h CROSS JOIN LATERAL jsonb_array_elements(coalesce(h.build->'inventoryInstances','[]'::jsonb)) i WHERE h.campaign_id=OLD.campaign_id AND i->>'instanceId'=OLD.instance_id)) IS NOT TRUE THEN
        RAISE EXCEPTION 'Spell storage custody: a charged ledger cannot be silently emptied' USING ERRCODE='23514';
      END IF;
    END IF;
    IF (NEW.hero_id<>OLD.hero_id OR NEW.owner_id<>OLD.owner_id) AND
      (custody_ok AND last_receipt->>'kind'='transfer' AND last_receipt->>'fromActorId'=OLD.hero_id AND last_receipt->>'fromOwnerId'=OLD.owner_id
        AND last_receipt->>'toActorId'=NEW.hero_id AND last_receipt->>'toOwnerId'=NEW.owner_id AND last_receipt->>'castId'=OLD.state->'charge'->>'castId') IS NOT TRUE THEN
      RAISE EXCEPTION 'Spell storage custody: transfer receipt is not the accepted exact physical operation' USING ERRCODE='23514';
    END IF;
  END IF;
  IF NEW.state->'charge'='null'::jsonb THEN RETURN NEW; END IF;
  SELECT * INTO hero FROM public.gm_hero h WHERE h.id=NEW.hero_id AND h.campaign_id=NEW.campaign_id AND h.owner_id=NEW.owner_id
    AND h.status='active' AND h.archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Spell storage custody: unavailable holder' USING ERRCODE='23514'; END IF;
  SELECT count(*), (array_agg(i))[1] INTO item_count,item FROM jsonb_array_elements(coalesce(hero.build->'inventoryInstances','[]'::jsonb)) i
    WHERE i->>'instanceId'=NEW.instance_id;
  SELECT count(*) INTO duplicate_count FROM public.gm_hero h CROSS JOIN LATERAL jsonb_array_elements(coalesce(h.build->'inventoryInstances','[]'::jsonb)) i
    WHERE h.campaign_id=NEW.campaign_id AND h.id<>NEW.hero_id AND i->>'instanceId'=NEW.instance_id;
  IF item_count<>1 OR duplicate_count<>0 OR item->>'itemId' IS DISTINCT FROM NEW.state->>'canonicalItemId'
    OR item->>'quantity' IS DISTINCT FROM '1' OR item->>'identified' IS DISTINCT FROM 'true' OR
    (NOT custody_ok AND (item->>'boundSlot' IS DISTINCT FROM 'weapon' OR hero.build->>'weaponId' IS DISTINCT FROM NEW.state->>'canonicalItemId')) OR
    (custody_ok AND custody.kind='transfer' AND (item IS DISTINCT FROM custody.item OR item->>'boundSlot' IS NOT NULL)) THEN
    RAISE EXCEPTION 'Spell storage custody: charged weapon must be the unique identified equipped instance' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

