-- Private synthetic Spell Storing custody guard. Do not deploy.
-- Serialize inventory/identity writers with the same campaign Tier 2 key.
-- Triggers run after a row lock may have been taken by an external writer;
-- try-lock fails closed rather than inverting the established lock hierarchy.
CREATE FUNCTION public.guard_private_spell_storage_hero() RETURNS trigger LANGUAGE plpgsql AS $$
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
      IF TG_OP='DELETE' OR NEW.id<>OLD.id OR NEW.campaign_id<>held.campaign_id OR NEW.owner_id<>held.owner_id
        OR NEW.status<>'active' OR NEW.archived_at IS NOT NULL OR old_count<>1 OR new_count<>1 OR new_item IS DISTINCT FROM old_item
        OR NEW.build->>'weaponId' IS DISTINCT FROM held.state->>'canonicalItemId' THEN
        RAISE EXCEPTION 'Spell storage custody: the charged physical weapon must remain equipped with its owner' USING ERRCODE='23514';
      END IF;
    ELSIF new_count>0 AND TG_OP<>'DELETE' AND NEW.campaign_id=held.campaign_id THEN
      RAISE EXCEPTION 'Spell storage custody: duplicate charged weapon instance' USING ERRCODE='23514';
    END IF;
  END LOOP;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_hero_guard BEFORE INSERT OR UPDATE OR DELETE ON public.gm_hero
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_hero();
--> statement-breakpoint
CREATE FUNCTION public.guard_private_spell_storage_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  hero record;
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
    IF OLD.state->'charge'<>'null'::jsonb THEN
      RAISE EXCEPTION 'Spell storage custody: charged ledger cannot be deleted or cascaded' USING ERRCODE='23514';
    END IF;
    RETURN OLD; -- empty historical ledger and expired request may be removed
  END IF;
  IF TG_OP='UPDATE' AND (NEW.id<>OLD.id OR NEW.campaign_id<>OLD.campaign_id OR NEW.hero_id<>OLD.hero_id
      OR NEW.owner_id<>OLD.owner_id OR NEW.instance_id<>OLD.instance_id) THEN
    RAISE EXCEPTION 'Spell storage custody: identity is immutable' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' AND NEW.state IS DISTINCT FROM OLD.state THEN
    last_receipt:=NEW.state->'receipts'->(jsonb_array_length(NEW.state->'receipts')-1);
    IF NEW.revision<>OLD.revision+1 OR jsonb_array_length(NEW.state->'receipts')<>jsonb_array_length(OLD.state->'receipts')+1
      OR ((NEW.state->'receipts')-(jsonb_array_length(NEW.state->'receipts')-1)) IS DISTINCT FROM OLD.state->'receipts' THEN
      RAISE EXCEPTION 'Spell storage custody: only append-only canonical receipt transitions' USING ERRCODE='23514';
    END IF;
    IF OLD.state->'charge'<>'null'::jsonb AND NEW.state->'charge'='null'::jsonb AND
       (last_receipt->>'kind' IS DISTINCT FROM 'discharge' OR OLD.state->'pending'='null'::jsonb
        OR last_receipt->>'castId' IS DISTINCT FROM OLD.state->'charge'->>'castId'
        OR last_receipt->>'hitId' IS DISTINCT FROM OLD.state->'pending'->>'hitId') THEN
      RAISE EXCEPTION 'Spell storage custody: a charged ledger cannot be silently emptied' USING ERRCODE='23514';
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
  IF item_count<>1 OR duplicate_count<>0 OR item->>'boundSlot' IS DISTINCT FROM 'weapon' OR item->>'itemId' IS DISTINCT FROM NEW.state->>'canonicalItemId'
    OR hero.build->>'weaponId' IS DISTINCT FROM NEW.state->>'canonicalItemId' OR item->>'quantity' IS DISTINCT FROM '1'
    OR item->>'identified' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Spell storage custody: charged weapon must be the unique identified equipped instance' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER private_spell_storage_ledger_guard BEFORE INSERT OR UPDATE OR DELETE ON public.gm_weapon_spell_storage
FOR EACH ROW EXECUTE FUNCTION public.guard_private_spell_storage_ledger();
