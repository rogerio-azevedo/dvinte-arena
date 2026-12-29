CREATE TABLE "gm_weapon_spell_storage_policy" (
	"campaign_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_weapon_spell_storage_policy_revision" CHECK ("gm_weapon_spell_storage_policy"."revision">0)
);
--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage_policy" ADD CONSTRAINT "gm_weapon_spell_storage_policy_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_weapon_spell_storage_policy" ADD CONSTRAINT "gm_weapon_spell_storage_policy_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.guard_private_spell_storage_hero() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  scope text;
  held record;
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
-- Hold all authoritative session/encounter/controller transitions while the
-- pending strike is awaiting the original owner. Private host commands set a
-- transaction-local exact hit marker only after role, state and ledger checks.
-- It is not a client input or a substitute for app ACL.
CREATE FUNCTION public.guard_private_spell_storage_pending_host() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  scope text;
  held record;
BEGIN
  IF TG_TABLE_NAME='gm_member' AND TG_OP='UPDATE' THEN
    IF NEW.campaign_id=OLD.campaign_id AND NEW.user_id=OLD.user_id AND
        NEW.role=OLD.role AND NEW.status=OLD.status AND
        NEW.absence_preference IS NOT DISTINCT FROM OLD.absence_preference THEN
      RETURN NEW; -- presence heartbeat/alias is never a control transition
    END IF;
  END IF;
  FOR scope IN SELECT DISTINCT c FROM unnest(ARRAY[
      CASE WHEN TG_OP<>'INSERT' THEN OLD.campaign_id END,
      CASE WHEN TG_OP<>'DELETE' THEN NEW.campaign_id END]) c WHERE c IS NOT NULL ORDER BY c LOOP
    IF NOT EXISTS(SELECT 1 FROM public.gm_weapon_spell_storage_policy p WHERE p.campaign_id=scope)
       AND NOT EXISTS(SELECT 1 FROM public.gm_weapon_spell_storage s WHERE s.campaign_id=scope) THEN CONTINUE; END IF;
    IF NOT pg_try_advisory_xact_lock(hashtext('dvinte:econ:target:v1'),hashtext('gm_campaign:'||scope)) THEN
      RAISE EXCEPTION 'Spell storage custody: campaign transaction busy' USING ERRCODE='55P03';
    END IF;
    FOR held IN SELECT s.state->'pending'->>'hitId' AS hit_id FROM public.gm_weapon_spell_storage s
      WHERE s.campaign_id=scope AND s.state->'pending'<>'null'::jsonb
    LOOP
      IF current_setting('dvinte.spell_storage_hold_key',true) IS DISTINCT FROM held.hit_id THEN
        RAISE EXCEPTION 'Spell storage custody: pending owner decision or RM holds session/controller transitions' USING ERRCODE='23514';
      END IF;
    END LOOP;
  END LOOP;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_run BEFORE INSERT OR UPDATE OR DELETE ON public.gm_encounter_run
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_pending_host();
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_session BEFORE INSERT OR UPDATE OR DELETE ON public.gm_session
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_pending_host();
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_participation BEFORE INSERT OR UPDATE OR DELETE ON public.gm_session_participation
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_pending_host();
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_pc_lease BEFORE INSERT OR UPDATE OR DELETE ON public.gm_pc_control_lease
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_pending_host();
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_peer_invite BEFORE INSERT OR UPDATE OR DELETE ON public.gm_peer_delegation_invite
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_pending_host();
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_peer_lease BEFORE INSERT OR UPDATE OR DELETE ON public.gm_peer_delegation_lease
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_pending_host();
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_copilot BEFORE INSERT OR UPDATE OR DELETE ON public.gm_copilot_combat_delegation
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_pending_host();
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_member BEFORE INSERT OR UPDATE OR DELETE ON public.gm_member
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_pending_host();
--> statement-breakpoint
-- A campaign settings change cannot change the running timer or close the
-- campaign under a pending owner decision. Ordinary descriptive edits pass.
CREATE FUNCTION public.guard_private_spell_storage_campaign() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.id=OLD.id AND NEW.owner_id=OLD.owner_id AND NEW.status=OLD.status AND NEW.settings IS NOT DISTINCT FROM OLD.settings THEN RETURN NEW; END IF;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.gm_weapon_spell_storage_policy p WHERE p.campaign_id=OLD.id)
    AND NOT EXISTS(SELECT 1 FROM public.gm_weapon_spell_storage s WHERE s.campaign_id=OLD.id) THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtext('dvinte:econ:target:v1'),hashtext('gm_campaign:'||OLD.id)) THEN
    RAISE EXCEPTION 'Spell storage custody: campaign transaction busy' USING ERRCODE='55P03';
  END IF;
  IF EXISTS(SELECT 1 FROM public.gm_weapon_spell_storage s WHERE s.campaign_id=OLD.id AND s.state->'pending'<>'null'::jsonb) THEN
    RAISE EXCEPTION 'Spell storage custody: pending owner decision or RM holds campaign policy' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_pending_campaign BEFORE UPDATE OR DELETE ON public.gm_campaign
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_campaign();
