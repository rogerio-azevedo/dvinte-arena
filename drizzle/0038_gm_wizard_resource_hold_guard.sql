CREATE TABLE "gm_wizard_resource_hold" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"session_id" text NOT NULL,
	"window_id" text NOT NULL,
	"ledger_hero_id" text NOT NULL,
	"task_id" text NOT NULL,
	"expected_window_revision" integer NOT NULL,
	"expected_session_revision" integer NOT NULL,
	"expected_hero_revision" integer NOT NULL,
	"expected_inventory_revision" integer NOT NULL,
	"expected_grimoire_revision" integer NOT NULL,
	"expected_volume_revision" integer NOT NULL,
	"ledger_fingerprint" text NOT NULL,
	"volume_quote_fingerprint" text NOT NULL,
	"volume_state_fingerprint" text NOT NULL,
	"source_instance_id" text NOT NULL,
	"source_item_id" text NOT NULL,
	"destination_book_instance_id" text NOT NULL,
	"destination_book_item_id" text NOT NULL,
	"wizard_circle" integer NOT NULL,
	"first_page" integer NOT NULL,
	"last_page" integer NOT NULL,
	"status" text NOT NULL,
	"released_at" timestamp with time zone,
	"released_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_resource_hold_identity_check" CHECK ("gm_wizard_resource_hold"."ledger_hero_id"="gm_wizard_resource_hold"."hero_id" and "gm_wizard_resource_hold"."source_instance_id"<>"gm_wizard_resource_hold"."destination_book_instance_id"),
	CONSTRAINT "gm_wizard_resource_hold_pages_check" CHECK ("gm_wizard_resource_hold"."wizard_circle" between 0 and 9 and "gm_wizard_resource_hold"."first_page">=1 and "gm_wizard_resource_hold"."last_page"-"gm_wizard_resource_hold"."first_page"+1=greatest(1,"gm_wizard_resource_hold"."wizard_circle") and (("gm_wizard_resource_hold"."destination_book_item_id"='spellbook-wizards-blank' and "gm_wizard_resource_hold"."last_page"<=100) or ("gm_wizard_resource_hold"."destination_book_item_id"='blessed-book' and "gm_wizard_resource_hold"."last_page"<=1000))),
	CONSTRAINT "gm_wizard_resource_hold_status_check" CHECK (("gm_wizard_resource_hold"."status"='active' and "gm_wizard_resource_hold"."released_at" is null and "gm_wizard_resource_hold"."released_by_user_id" is null) or ("gm_wizard_resource_hold"."status" in ('released','invalidated') and "gm_wizard_resource_hold"."released_at" is not null and "gm_wizard_resource_hold"."released_by_user_id" is not null)),
	CONSTRAINT "gm_wizard_resource_hold_fingerprints_check" CHECK ("gm_wizard_resource_hold"."ledger_fingerprint" ~ '^[a-f0-9]{64}$' and "gm_wizard_resource_hold"."volume_quote_fingerprint" ~ '^[a-f0-9]{64}$' and "gm_wizard_resource_hold"."volume_state_fingerprint" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "gm_hero" ADD COLUMN "wizard_downtime_hold_id" text;--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ADD CONSTRAINT "gm_wizard_resource_hold_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ADD CONSTRAINT "gm_wizard_resource_hold_hero_id_gm_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ADD CONSTRAINT "gm_wizard_resource_hold_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ADD CONSTRAINT "gm_wizard_resource_hold_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ADD CONSTRAINT "gm_wizard_resource_hold_window_id_gm_wizard_downtime_window_id_fk" FOREIGN KEY ("window_id") REFERENCES "public"."gm_wizard_downtime_window"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ADD CONSTRAINT "gm_wizard_resource_hold_ledger_hero_id_gm_wizard_spellbook_ledger_hero_id_fk" FOREIGN KEY ("ledger_hero_id") REFERENCES "public"."gm_wizard_spellbook_ledger"("hero_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ADD CONSTRAINT "gm_wizard_resource_hold_released_by_user_id_user_id_fk" FOREIGN KEY ("released_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gm_wizard_resource_hold_one_active_hero" ON "gm_wizard_resource_hold" USING btree ("hero_id") WHERE "gm_wizard_resource_hold"."status"='active';--> statement-breakpoint
CREATE INDEX "gm_wizard_resource_hold_window_idx" ON "gm_wizard_resource_hold" USING btree ("window_id","status");
--> statement-breakpoint
-- EXPERIMENTAL GUARD ONLY. No application acquisition or release is mounted.
-- No permission is derived from a hash; future host must verify C1/B1/B2
-- receipts and all ingress writers before activating real work.
CREATE FUNCTION public.gm_wizard_hold_row_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  win public.gm_wizard_downtime_window%ROWTYPE;
  sess public.gm_session%ROWTYPE;
  hero public.gm_hero%ROWTYPE;
  led public.gm_wizard_spellbook_ledger%ROWTYPE;
  att public.gm_wizard_book_reconciliation%ROWTYPE;
  task jsonb;
  source_item jsonb;
  book_item jsonb;
  volume jsonb;
  n integer;
  clock_seconds numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'active' THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: active hold cannot be deleted' USING ERRCODE='23514';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - ARRAY['status','released_at','released_by_user_id']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','released_at','released_by_user_id']) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: hold identity is immutable' USING ERRCODE='23514';
    END IF;
    IF to_jsonb(NEW) = to_jsonb(OLD) THEN RETURN NEW; END IF;
    IF OLD.status <> 'active' OR NEW.status NOT IN ('released','invalidated') OR NEW.released_at IS NULL OR
       NEW.released_at < OLD.created_at OR NEW.released_by_user_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.gm_member m JOIN public.gm_campaign c ON c.id=m.campaign_id
        WHERE m.campaign_id=OLD.campaign_id AND m.user_id=NEW.released_by_user_id AND m.status='active'
          AND (m.user_id=OLD.owner_user_id OR (m.role='gm' AND c.owner_id=m.user_id))
       ) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: invalid release' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status <> 'active' OR NEW.released_at IS NOT NULL OR NEW.released_by_user_id IS NOT NULL THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: initial status invalid' USING ERRCODE='23514';
  END IF;

  -- Order matches the future Tier-2 application transaction: window -> session
  -- -> hero -> ledger. The row-level hero write below is the serialization
  -- barrier against old writers using stale snapshots, even without Tier 2.
  SELECT * INTO win FROM public.gm_wizard_downtime_window WHERE id=NEW.window_id FOR UPDATE;
  IF NOT FOUND OR win.status <> 'open' OR win.campaign_id <> NEW.campaign_id OR win.session_id <> NEW.session_id OR
     win.window_revision <> NEW.expected_window_revision OR win.session_revision <> NEW.expected_session_revision OR
     win.data->>'windowId' IS DISTINCT FROM win.id OR win.data->>'clockId' IS DISTINCT FROM NEW.session_id OR
     win.data->>'campaignId' IS DISTINCT FROM NEW.campaign_id OR win.data->>'status' IS DISTINCT FROM 'open' OR
     win.data->'revision' IS DISTINCT FROM to_jsonb(win.window_revision) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: invalid window' USING ERRCODE='23514';
  END IF;
  SELECT * INTO sess FROM public.gm_session WHERE id=NEW.session_id FOR UPDATE;
  IF NOT FOUND OR sess.campaign_id <> NEW.campaign_id OR sess.phase <> 'scene' OR sess.closed_at IS NOT NULL OR
     sess.paused_reason IS NOT NULL OR sess.active_run_id IS NOT NULL OR sess.revision <> NEW.expected_session_revision OR
     COALESCE(jsonb_array_length(sess.scene->'pendingCheckRequests'),0) <> 0 THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: invalid session' USING ERRCODE='23514';
  END IF;
  IF jsonb_typeof(sess.scene#>'{explorationClock,elapsedSeconds}')='number' THEN
    clock_seconds := (sess.scene#>>'{explorationClock,elapsedSeconds}')::numeric;
  ELSIF sess.scene#>'{explorationClock,elapsedSeconds}' IS NULL AND jsonb_typeof(sess.scene#>'{explorationClock,elapsedMinutes}')='number' THEN
    clock_seconds := 60*(sess.scene#>>'{explorationClock,elapsedMinutes}')::numeric;
  ELSE
    RAISE EXCEPTION 'Wizard downtime resource guard: missing canonical clock' USING ERRCODE='23514';
  END IF;
  IF clock_seconds<0 OR clock_seconds<>trunc(clock_seconds) OR win.data->'cursorGameSeconds' IS DISTINCT FROM to_jsonb(clock_seconds) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: stale canonical clock' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.gm_session s WHERE s.campaign_id=NEW.campaign_id AND s.id<>NEW.session_id AND (s.closed_at IS NULL OR s.phase IN ('scene','combat','paused')))
     OR EXISTS (SELECT 1 FROM public.gm_encounter_run r WHERE r.campaign_id=NEW.campaign_id AND r.status IN ('active','paused'))
     OR EXISTS (SELECT 1 FROM public.arena_participant p JOIN public.arena a ON a.id=p.arena_id WHERE p.source_gm_hero_id=NEW.hero_id AND a.status='active')
     OR EXISTS (SELECT 1 FROM public.lobby_player p JOIN public.lobby l ON l.id=p.lobby_id WHERE p.gm_hero_id=NEW.hero_id AND l.status IN ('open','running')) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: conflicting activity' USING ERRCODE='23514';
  END IF;
  SELECT * INTO hero FROM public.gm_hero WHERE id=NEW.hero_id FOR UPDATE;
  IF NOT FOUND OR hero.campaign_id <> NEW.campaign_id OR hero.owner_id <> NEW.owner_user_id OR hero.status <> 'active' OR
     hero.archived_at IS NOT NULL OR hero.wizard_downtime_hold_id IS NOT NULL OR hero.revision <> NEW.expected_hero_revision OR
     hero.build->'shopRevision' IS DISTINCT FROM to_jsonb(NEW.expected_inventory_revision) OR
     hero.build#>'{grimoire,revision}' IS DISTINCT FROM to_jsonb(NEW.expected_grimoire_revision) OR
     NOT EXISTS (SELECT 1 FROM public.gm_member m WHERE m.campaign_id=NEW.campaign_id AND m.user_id=NEW.owner_user_id AND m.status='active') THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: stale hero' USING ERRCODE='23514';
  END IF;
  SELECT * INTO led FROM public.gm_wizard_spellbook_ledger WHERE hero_id=NEW.hero_id FOR UPDATE;
  IF NOT FOUND OR led.hero_id <> NEW.ledger_hero_id OR led.campaign_id <> NEW.campaign_id OR led.owner_user_id <> NEW.owner_user_id OR
     led.revision <> NEW.expected_volume_revision OR led.ledger_fingerprint <> NEW.ledger_fingerprint THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: stale volume' USING ERRCODE='23514';
  END IF;
  SELECT * INTO att FROM public.gm_wizard_book_reconciliation WHERE id=led.reconciliation_id FOR SHARE;
  IF NOT FOUND OR att.status<>'executed' OR att.hero_id<>hero.id OR att.campaign_id<>hero.campaign_id OR att.owner_user_id<>hero.owner_id OR
     att.receipt->>'ledgerFingerprint' IS DISTINCT FROM led.ledger_fingerprint OR att.receipt->>'receiptId' IS DISTINCT FROM att.id OR
     att.receipt->>'bookFingerprint' IS DISTINCT FROM led.book_fingerprint OR att.executed_at IS NULL OR att.executed_at>att.expires_at OR
     att.receipt->>'ownerApprovalReceiptId' IS NOT DISTINCT FROM att.receipt->>'gmApprovalReceiptId' OR
     NOT EXISTS (SELECT 1 FROM public.gm_wizard_book_approval a WHERE a.reconciliation_id=att.id AND a.user_id=att.owner_user_id AND a.role='owner-book'
        AND a.approved AND a.approval_fingerprint=att.approval_fingerprint AND a.approval_receipt_id=att.receipt->>'ownerApprovalReceiptId' AND a.updated_at BETWEEN att.created_at AND att.executed_at) OR
     NOT EXISTS (SELECT 1 FROM public.gm_wizard_book_approval a WHERE a.reconciliation_id=att.id AND a.user_id=att.gm_user_id AND a.role='gm-book'
        AND a.approved AND a.approval_fingerprint=att.approval_fingerprint AND a.approval_receipt_id=att.receipt->>'gmApprovalReceiptId' AND a.updated_at BETWEEN att.created_at AND att.executed_at) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: missing volume provenance' USING ERRCODE='23514';
  END IF;
  SELECT count(*) INTO n FROM jsonb_array_elements(win.data->'tasks') t WHERE t->>'taskId'=NEW.task_id;
  IF n<>1 THEN RAISE EXCEPTION 'Wizard downtime resource guard: missing task' USING ERRCODE='23514'; END IF;
  SELECT t INTO task FROM jsonb_array_elements(win.data->'tasks') t WHERE t->>'taskId'=NEW.task_id;
  IF task->>'status' IS DISTINCT FROM 'studying' OR task->'studySeconds' IS DISTINCT FROM '0'::jsonb OR
     task->'writingSeconds' IS DISTINCT FROM '0'::jsonb OR task->>'heroId' IS DISTINCT FROM NEW.hero_id OR
     task->>'ownerUserId' IS DISTINCT FROM NEW.owner_user_id OR task->>'volumeFingerprint' IS DISTINCT FROM NEW.volume_quote_fingerprint OR
     task->>'volumeStateFingerprint' IS DISTINCT FROM NEW.volume_state_fingerprint OR
     task#>>'{volumeInput,sourceInstanceId}' IS DISTINCT FROM NEW.source_instance_id OR
     task#>>'{volumeInput,destinationBookInstanceId}' IS DISTINCT FROM NEW.destination_book_instance_id OR
     task#>'{volumeInput,expectedInventoryRevision}' IS DISTINCT FROM to_jsonb(NEW.expected_inventory_revision) OR
     task#>'{volumeInput,expectedGrimoireRevision}' IS DISTINCT FROM to_jsonb(NEW.expected_grimoire_revision) OR
     task#>'{volumeInput,expectedVolumeRevision}' IS DISTINCT FROM to_jsonb(NEW.expected_volume_revision) OR
     task#>>'{volumeInput,context,campaignId}' IS DISTINCT FROM NEW.campaign_id OR
     task#>>'{volumeInput,context,entityId}' IS DISTINCT FROM NEW.hero_id OR
     task#>>'{volumeInput,context,ownerUserId}' IS DISTINCT FROM NEW.owner_user_id THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: task binding invalid' USING ERRCODE='23514';
  END IF;

  SELECT count(*) INTO n FROM jsonb_array_elements(hero.build->'inventoryInstances') i WHERE i->>'instanceId'=NEW.source_instance_id;
  IF n<>1 THEN RAISE EXCEPTION 'Wizard downtime resource guard: unavailable source' USING ERRCODE='23514'; END IF;
  SELECT i INTO source_item FROM jsonb_array_elements(hero.build->'inventoryInstances') i WHERE i->>'instanceId'=NEW.source_instance_id;
  SELECT count(*) INTO n FROM jsonb_array_elements(hero.build->'inventoryInstances') i WHERE i->>'instanceId'=NEW.destination_book_instance_id;
  IF n<>1 THEN RAISE EXCEPTION 'Wizard downtime resource guard: unavailable book' USING ERRCODE='23514'; END IF;
  SELECT i INTO book_item FROM jsonb_array_elements(hero.build->'inventoryInstances') i WHERE i->>'instanceId'=NEW.destination_book_instance_id;
  IF source_item->'identified' IS DISTINCT FROM 'true'::jsonb OR book_item->'identified' IS DISTINCT FROM 'true'::jsonb OR
     source_item->'quantity' IS DISTINCT FROM '1'::jsonb OR book_item->'quantity' IS DISTINCT FROM '1'::jsonb OR
     source_item->'charges' IS DISTINCT FROM '1'::jsonb OR (source_item->'maxCharges' IS NOT NULL AND source_item->'maxCharges' IS DISTINCT FROM 'null'::jsonb AND source_item->'maxCharges' IS DISTINCT FROM '1'::jsonb) OR
     source_item->>'itemId' IS DISTINCT FROM NEW.source_item_id OR book_item->>'itemId' IS DISTINCT FROM NEW.destination_book_item_id OR
     source_item->>'boundSlot' IS NOT NULL OR book_item->>'boundSlot' IS NOT NULL OR
     source_item->>'campaignArtifact' IS NOT NULL OR book_item->>'campaignArtifact' IS NOT NULL OR
     (source_item->>'campaignId' IS NOT NULL AND source_item->>'campaignId' IS DISTINCT FROM NEW.campaign_id) OR
     (book_item->>'campaignId' IS NOT NULL AND book_item->>'campaignId' IS DISTINCT FROM NEW.campaign_id) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: physical source or book invalid' USING ERRCODE='23514';
  END IF;

  SELECT count(*) INTO n FROM jsonb_array_elements(led.data->'volumes') v WHERE v->>'bookInstanceId'=NEW.destination_book_instance_id;
  IF n<>1 THEN RAISE EXCEPTION 'Wizard downtime resource guard: volume missing' USING ERRCODE='23514'; END IF;
  SELECT v INTO volume FROM jsonb_array_elements(led.data->'volumes') v WHERE v->>'bookInstanceId'=NEW.destination_book_instance_id;
  IF volume->>'bookItemId' IS DISTINCT FROM NEW.destination_book_item_id OR EXISTS (
     SELECT 1 FROM jsonb_array_elements(volume->'entries') e
     WHERE (e->>'firstPage')::integer <= NEW.last_page AND (e->>'firstPage')::integer+(e->>'pageCount')::integer-1 >= NEW.first_page
  ) THEN RAISE EXCEPTION 'Wizard downtime resource guard: page overlap' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_hold_row_guard_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.gm_wizard_resource_hold
FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_hold_row_guard();
--> statement-breakpoint
CREATE FUNCTION public.gm_wizard_hero_hold_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE h public.gm_wizard_resource_hold%ROWTYPE;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.wizard_downtime_hold_id IS NOT NULL THEN RAISE EXCEPTION 'Wizard downtime resource guard: pointer cannot be imported' USING ERRCODE='23514'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN
    IF OLD.wizard_downtime_hold_id IS NOT NULL THEN RAISE EXCEPTION 'Wizard downtime resource guard: held hero cannot be deleted' USING ERRCODE='23514'; END IF;
    RETURN OLD;
  END IF;

  IF OLD.wizard_downtime_hold_id IS NULL AND NEW.wizard_downtime_hold_id IS NULL THEN RETURN NEW; END IF;
  IF OLD.wizard_downtime_hold_id IS NOT NULL AND OLD.wizard_downtime_hold_id IS NOT DISTINCT FROM NEW.wizard_downtime_hold_id THEN
    -- Intentionally conservative: even non-economic build/vitals mutations
    -- are blocked in this EXPERIMENTAL guard. No work feature is enabled.
    IF to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: held hero is frozen' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW)-'wizard_downtime_hold_id') IS DISTINCT FROM (to_jsonb(OLD)-'wizard_downtime_hold_id') THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: pointer transition cannot alter hero' USING ERRCODE='23514';
  END IF;
  IF OLD.wizard_downtime_hold_id IS NULL THEN
    SELECT * INTO h FROM public.gm_wizard_resource_hold WHERE id=NEW.wizard_downtime_hold_id;
    IF NOT FOUND OR h.status<>'active' OR h.hero_id<>OLD.id OR h.campaign_id<>OLD.campaign_id OR h.owner_user_id<>OLD.owner_id OR h.expected_hero_revision<>OLD.revision THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: pointer proof invalid' USING ERRCODE='23514';
    END IF;
  ELSE
    IF NEW.wizard_downtime_hold_id IS NOT NULL THEN RAISE EXCEPTION 'Wizard downtime resource guard: pointer replacement forbidden' USING ERRCODE='23514'; END IF;
    SELECT * INTO h FROM public.gm_wizard_resource_hold WHERE id=OLD.wizard_downtime_hold_id;
    IF NOT FOUND OR h.hero_id<>OLD.id OR h.status NOT IN ('released','invalidated') THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: release proof missing' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_hero_hold_guard_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.gm_hero
FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_hero_hold_guard();
--> statement-breakpoint
CREATE FUNCTION public.gm_wizard_hold_pointer_consistency() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE hold_id text; hero_id text; current_status text; hero_pointer text;
BEGIN
  IF TG_OP='DELETE' THEN hold_id:=OLD.id; hero_id:=OLD.hero_id;
  ELSE hold_id:=NEW.id; hero_id:=NEW.hero_id; END IF;
  SELECT status INTO current_status FROM public.gm_wizard_resource_hold WHERE id=hold_id;
  SELECT wizard_downtime_hold_id INTO hero_pointer FROM public.gm_hero WHERE id=hero_id;
  IF (current_status='active' AND hero_pointer IS DISTINCT FROM hold_id) OR
     (current_status IS DISTINCT FROM 'active' AND hero_pointer IS NOT DISTINCT FROM hold_id) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: hold/pointer must commit atomically' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER gm_wizard_hold_pointer_consistency_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.gm_wizard_resource_hold
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_hold_pointer_consistency();
