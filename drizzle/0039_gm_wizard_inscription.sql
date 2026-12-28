-- Additive B2b + C2 migration: durable campaign monotonic clock, decipher/study
-- evidence ledger, scroll circle attestations, transactional tick & inscription
-- commit proofs, updated hold triggers, and active-hold activity conflict guards.
-- Preserves published 0033–0034 and earlier private 0035–0038; pilots remain OFF by default.

CREATE TABLE "gm_wizard_campaign_clock" (
	"campaign_id" text PRIMARY KEY NOT NULL,
	"clock_revision" integer DEFAULT 0 NOT NULL,
	"total_game_seconds" bigint DEFAULT 0 NOT NULL,
	"anchored_session_id" text,
	"anchored_session_revision" integer,
	"anchored_session_clock_seconds" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_campaign_clock_nonneg_check" CHECK ("clock_revision" >= 0 AND "total_game_seconds" >= 0)
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_campaign_clock" ADD CONSTRAINT "gm_wizard_campaign_clock_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_campaign_clock" ADD CONSTRAINT "gm_wizard_campaign_clock_anchored_session_id_gm_session_id_fk" FOREIGN KEY ("anchored_session_id") REFERENCES "public"."gm_session"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_window" ALTER COLUMN "session_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_window" ADD COLUMN "clock_mode" text DEFAULT 'session' NOT NULL;
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_window" ADD CONSTRAINT "gm_wizard_downtime_clock_mode_check" CHECK (("clock_mode" = 'session' AND "session_id" IS NOT NULL) OR "clock_mode" = 'campaign');
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_quote" ALTER COLUMN "session_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_quote" ADD COLUMN "clock_mode" text DEFAULT 'session' NOT NULL;
--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ALTER COLUMN "session_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" DROP CONSTRAINT "gm_wizard_resource_hold_status_check";
--> statement-breakpoint
ALTER TABLE "gm_wizard_resource_hold" ADD CONSTRAINT "gm_wizard_resource_hold_status_check" CHECK (("status" = 'active' AND "released_at" IS NULL AND "released_by_user_id" IS NULL) OR ("status" IN ('released','invalidated','committed') AND "released_at" IS NOT NULL AND "released_by_user_id" IS NOT NULL));
--> statement-breakpoint
CREATE UNIQUE INDEX "gm_wizard_resource_hold_one_active_source" ON "gm_wizard_resource_hold" USING btree ("campaign_id","source_instance_id") WHERE "status" = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX "gm_wizard_resource_hold_one_active_book" ON "gm_wizard_resource_hold" USING btree ("campaign_id","destination_book_instance_id") WHERE "status" = 'active';
--> statement-breakpoint
CREATE TABLE "gm_wizard_downtime_tick_log" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"window_id" text NOT NULL,
	"quote_id" text NOT NULL,
	"txid" text NOT NULL,
	"delta_seconds" integer NOT NULL,
	"clock_before_seconds" bigint NOT NULL,
	"clock_after_seconds" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_downtime_tick_log_quote_id_unique" UNIQUE("quote_id"),
	CONSTRAINT "gm_wizard_downtime_tick_log_delta_check" CHECK ("delta_seconds" > 0 AND "clock_before_seconds" >= 0 AND "clock_after_seconds" = "clock_before_seconds" + "delta_seconds")
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_tick_log" ADD CONSTRAINT "gm_wizard_downtime_tick_log_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_tick_log" ADD CONSTRAINT "gm_wizard_downtime_tick_log_window_id_gm_wizard_downtime_window_id_fk" FOREIGN KEY ("window_id") REFERENCES "public"."gm_wizard_downtime_window"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_tick_log" ADD CONSTRAINT "gm_wizard_downtime_tick_log_quote_id_gm_wizard_downtime_quote_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."gm_wizard_downtime_quote"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "gm_wizard_downtime_tick_log_campaign_txid_idx" ON "gm_wizard_downtime_tick_log" USING btree ("campaign_id","txid");
--> statement-breakpoint
CREATE TABLE "gm_wizard_study_evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"gm_user_id" text NOT NULL,
	"window_id" text,
	"task_id" text,
	"kind" text NOT NULL,
	"method" text NOT NULL,
	"spell_id" text NOT NULL,
	"wizard_circle" integer NOT NULL,
	"source_instance_id" text NOT NULL,
	"source_item_id" text NOT NULL,
	"dc" integer NOT NULL,
	"skill_rank" integer NOT NULL,
	"skill_bonus" integer NOT NULL,
	"specialist_bonus" integer DEFAULT 0 NOT NULL,
	"d20_roll" integer,
	"total_result" integer,
	"passed" boolean NOT NULL,
	"game_seconds" bigint NOT NULL,
	"campaign_day" integer NOT NULL,
	"adjudicated_by_user_id" text NOT NULL,
	"external_roll_receipt_id" text,
	"environment_safe" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_study_evidence_kind_check" CHECK ("kind" IN ('decipher','study-check')),
	CONSTRAINT "gm_wizard_study_evidence_method_check" CHECK ("method" IN ('read-magic','spellcraft-take10','spellcraft-adjudicated-roll')),
	CONSTRAINT "gm_wizard_study_evidence_circle_dc_check" CHECK (
		"wizard_circle" BETWEEN 0 AND 9
		AND (("kind" = 'decipher' AND "dc" = 20 + "wizard_circle" AND "specialist_bonus" = 0)
		  OR ("kind" = 'study-check' AND "dc" = 15 + "wizard_circle" AND "method" <> 'read-magic' AND "specialist_bonus" IN (0, 2)))
	),
	CONSTRAINT "gm_wizard_study_evidence_math_check" CHECK (
		"skill_rank" >= 0 AND "game_seconds" >= 0 AND "campaign_day" >= 0 AND (
			("method" = 'read-magic' AND "kind" = 'decipher' AND "d20_roll" IS NULL AND "total_result" IS NULL AND "passed" = true)
			OR ("method" = 'spellcraft-take10' AND "skill_rank" >= 1 AND "environment_safe" = true AND "d20_roll" IS NULL AND "total_result" = 10 + "skill_bonus" + "specialist_bonus" AND "passed" = ("total_result" >= "dc"))
			OR ("method" = 'spellcraft-adjudicated-roll' AND "skill_rank" >= 1 AND "d20_roll" BETWEEN 1 AND 20 AND "total_result" = "d20_roll" + "skill_bonus" + "specialist_bonus" AND "passed" = ("total_result" >= "dc"))
		)
	)
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_study_evidence" ADD CONSTRAINT "gm_wizard_study_evidence_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_study_evidence" ADD CONSTRAINT "gm_wizard_study_evidence_hero_id_gm_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_study_evidence" ADD CONSTRAINT "gm_wizard_study_evidence_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_study_evidence" ADD CONSTRAINT "gm_wizard_study_evidence_gm_user_id_user_id_fk" FOREIGN KEY ("gm_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_study_evidence" ADD CONSTRAINT "gm_wizard_study_evidence_window_id_gm_wizard_downtime_window_id_fk" FOREIGN KEY ("window_id") REFERENCES "public"."gm_wizard_downtime_window"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_study_evidence" ADD CONSTRAINT "gm_wizard_study_evidence_adjudicated_by_user_id_user_id_fk" FOREIGN KEY ("adjudicated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "gm_wizard_study_evidence_hero_spell_idx" ON "gm_wizard_study_evidence" USING btree ("hero_id","spell_id","kind","created_at");
--> statement-breakpoint
CREATE INDEX "gm_wizard_study_evidence_decipher_day_idx" ON "gm_wizard_study_evidence" USING btree ("hero_id","source_instance_id","kind","campaign_day");
--> statement-breakpoint
CREATE TABLE "gm_wizard_scroll_attestation" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"gm_user_id" text NOT NULL,
	"requester_user_id" text NOT NULL,
	"source_instance_id" text NOT NULL,
	"source_item_id" text NOT NULL,
	"spell_id" text NOT NULL,
	"arcane_list_id" text NOT NULL,
	"circle" integer NOT NULL,
	"approval_fingerprint" text NOT NULL,
	"confirmation_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"owner_approval_receipt_id" text,
	"gm_approval_receipt_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"executed_at" timestamp with time zone,
	CONSTRAINT "gm_wizard_scroll_attestation_circle_check" CHECK ("circle" BETWEEN 0 AND 9),
	CONSTRAINT "gm_wizard_scroll_attestation_status_check" CHECK (("status" = 'pending' AND "executed_at" IS NULL AND "owner_approval_receipt_id" IS NULL AND "gm_approval_receipt_id" IS NULL) OR ("status" = 'executed' AND "executed_at" IS NOT NULL AND "owner_approval_receipt_id" IS NOT NULL AND "gm_approval_receipt_id" IS NOT NULL AND "owner_approval_receipt_id" <> "gm_approval_receipt_id"))
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_scroll_attestation" ADD CONSTRAINT "gm_wizard_scroll_attestation_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_scroll_attestation" ADD CONSTRAINT "gm_wizard_scroll_attestation_hero_id_gm_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_scroll_attestation" ADD CONSTRAINT "gm_wizard_scroll_attestation_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_scroll_attestation" ADD CONSTRAINT "gm_wizard_scroll_attestation_gm_user_id_user_id_fk" FOREIGN KEY ("gm_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_scroll_attestation" ADD CONSTRAINT "gm_wizard_scroll_attestation_requester_user_id_user_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "gm_wizard_scroll_attestation_one_executed" ON "gm_wizard_scroll_attestation" USING btree ("hero_id","source_instance_id") WHERE "status" = 'executed';
--> statement-breakpoint
CREATE TABLE "gm_wizard_scroll_approval" (
	"id" text PRIMARY KEY NOT NULL,
	"attestation_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"approval_fingerprint" text NOT NULL,
	"approved" boolean NOT NULL,
	"approval_receipt_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_scroll_approval_identity" UNIQUE("attestation_id","user_id","role"),
	CONSTRAINT "gm_wizard_scroll_approval_role_check" CHECK ("role" IN ('owner-scroll','gm-scroll'))
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_scroll_approval" ADD CONSTRAINT "gm_wizard_scroll_approval_attestation_id_fk" FOREIGN KEY ("attestation_id") REFERENCES "public"."gm_wizard_scroll_attestation"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_scroll_approval" ADD CONSTRAINT "gm_wizard_scroll_approval_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "gm_wizard_inscription_quote" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"gm_user_id" text NOT NULL,
	"requester_user_id" text NOT NULL,
	"window_id" text NOT NULL,
	"hold_id" text NOT NULL,
	"task_id" text NOT NULL,
	"session_id" text,
	"decipher_evidence_id" text NOT NULL,
	"study_evidence_id" text NOT NULL,
	"spell_id" text NOT NULL,
	"wizard_circle" integer NOT NULL,
	"page_count" integer NOT NULL,
	"source_instance_id" text NOT NULL,
	"source_item_id" text NOT NULL,
	"destination_book_instance_id" text NOT NULL,
	"destination_book_item_id" text NOT NULL,
	"first_page" integer NOT NULL,
	"last_page" integer NOT NULL,
	"ink_cost_cp" integer NOT NULL,
	"expected_hero_revision" integer NOT NULL,
	"expected_inventory_revision" integer NOT NULL,
	"expected_grimoire_revision" integer NOT NULL,
	"expected_volume_revision" integer NOT NULL,
	"expected_window_revision" integer NOT NULL,
	"expected_session_revision" integer,
	"volume_quote_fingerprint" text NOT NULL,
	"volume_state_fingerprint" text NOT NULL,
	"ledger_fingerprint" text NOT NULL,
	"window_fingerprint" text NOT NULL,
	"approval_fingerprint" text NOT NULL,
	"confirmation_key" text NOT NULL,
	"idempotency_key" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"receipt" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"executed_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	CONSTRAINT "gm_wizard_inscription_quote_status_check" CHECK (("status" = 'pending' AND "receipt" IS NULL AND "executed_at" IS NULL AND "rejected_at" IS NULL) OR ("status" = 'executed' AND "receipt" IS NOT NULL AND "executed_at" IS NOT NULL AND "rejected_at" IS NULL) OR ("status" = 'rejected' AND "receipt" IS NULL AND "executed_at" IS NULL AND "rejected_at" IS NOT NULL)),
	CONSTRAINT "gm_wizard_inscription_quote_pages_check" CHECK ("wizard_circle" BETWEEN 0 AND 9 AND "page_count" = greatest(1, "wizard_circle") AND "first_page" >= 1 AND "last_page" - "first_page" + 1 = "page_count" AND "ink_cost_cp" >= 0 AND (("destination_book_item_id" = 'spellbook-wizards-blank' AND "last_page" <= 100 AND "ink_cost_cp" = "page_count" * 10000) OR ("destination_book_item_id" = 'blessed-book' AND "last_page" <= 1000 AND "ink_cost_cp" = 0)))
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_owner_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_gm_user_id_fk" FOREIGN KEY ("gm_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_requester_user_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_window_id_fk" FOREIGN KEY ("window_id") REFERENCES "public"."gm_wizard_downtime_window"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_hold_id_fk" FOREIGN KEY ("hold_id") REFERENCES "public"."gm_wizard_resource_hold"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_decipher_fk" FOREIGN KEY ("decipher_evidence_id") REFERENCES "public"."gm_wizard_study_evidence"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_quote" ADD CONSTRAINT "gm_wizard_inscription_quote_study_fk" FOREIGN KEY ("study_evidence_id") REFERENCES "public"."gm_wizard_study_evidence"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "gm_wizard_inscription_quote_hero_idx" ON "gm_wizard_inscription_quote" USING btree ("hero_id","status","expires_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "gm_wizard_inscription_quote_idem_idx" ON "gm_wizard_inscription_quote" USING btree ("campaign_id","hero_id","idempotency_key") WHERE "idempotency_key" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE "gm_wizard_inscription_approval" (
	"id" text PRIMARY KEY NOT NULL,
	"inscription_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"approval_fingerprint" text NOT NULL,
	"approved" boolean NOT NULL,
	"approval_receipt_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_inscription_approval_identity" UNIQUE("inscription_id","user_id","role"),
	CONSTRAINT "gm_wizard_inscription_approval_role_check" CHECK ("role" IN ('owner-inscribe','gm-inscribe'))
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_approval" ADD CONSTRAINT "gm_wizard_inscription_approval_inscription_id_fk" FOREIGN KEY ("inscription_id") REFERENCES "public"."gm_wizard_inscription_quote"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_approval" ADD CONSTRAINT "gm_wizard_inscription_approval_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "gm_wizard_inscription_commit" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"window_id" text NOT NULL,
	"hold_id" text NOT NULL,
	"task_id" text NOT NULL,
	"txid" text NOT NULL,
	"spell_id" text NOT NULL,
	"source_instance_id" text NOT NULL,
	"destination_book_instance_id" text NOT NULL,
	"first_page" integer NOT NULL,
	"last_page" integer NOT NULL,
	"ink_cost_cp" integer NOT NULL,
	"gold_before_cp" integer NOT NULL,
	"gold_after_cp" integer NOT NULL,
	"hero_revision_before" integer NOT NULL,
	"hero_revision_after" integer NOT NULL,
	"ledger_revision_before" integer NOT NULL,
	"ledger_revision_after" integer NOT NULL,
	"next_ledger_fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_inscription_commit_hold_id_unique" UNIQUE("hold_id"),
	CONSTRAINT "gm_wizard_inscription_commit_gold_check" CHECK ("ink_cost_cp" >= 0 AND "gold_after_cp" >= 0 AND "gold_before_cp" - "gold_after_cp" = "ink_cost_cp"),
	CONSTRAINT "gm_wizard_inscription_commit_rev_check" CHECK ("hero_revision_after" = "hero_revision_before" + 1 AND "ledger_revision_after" = "ledger_revision_before" + 1 AND "next_ledger_fingerprint" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_commit" ADD CONSTRAINT "gm_wizard_inscription_commit_id_fk" FOREIGN KEY ("id") REFERENCES "public"."gm_wizard_inscription_quote"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_commit" ADD CONSTRAINT "gm_wizard_inscription_commit_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_commit" ADD CONSTRAINT "gm_wizard_inscription_commit_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_commit" ADD CONSTRAINT "gm_wizard_inscription_commit_window_id_fk" FOREIGN KEY ("window_id") REFERENCES "public"."gm_wizard_downtime_window"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gm_wizard_inscription_commit" ADD CONSTRAINT "gm_wizard_inscription_commit_hold_id_fk" FOREIGN KEY ("hold_id") REFERENCES "public"."gm_wizard_resource_hold"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "gm_wizard_inscription_commit_hero_rev_idx" ON "gm_wizard_inscription_commit" USING btree ("hero_id","ledger_revision_after");
--> statement-breakpoint
ALTER TABLE "gm_wizard_spellbook_ledger" ADD COLUMN "last_inscription_id" text;
--> statement-breakpoint
ALTER TABLE "gm_wizard_spellbook_ledger" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "gm_wizard_spellbook_ledger" ADD CONSTRAINT "gm_wizard_spellbook_ledger_last_inscription_fk" FOREIGN KEY ("last_inscription_id") REFERENCES "public"."gm_wizard_inscription_quote"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Transactional proof guard for authorized downtime advance vitals ticks.
-- Eliminates spoofable SQL session variables; binds tick permission strictly
-- to current PostgreSQL txid + pending approved advance quote.
CREATE FUNCTION public.gm_wizard_tick_log_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  q public.gm_wizard_downtime_quote%ROWTYPE;
  win public.gm_wizard_downtime_window%ROWTYPE;
  owner_id text;
  gm_receipt text;
  owner_receipt text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Wizard downtime tick log is immutable' USING ERRCODE='23514';
  END IF;
  IF NEW.txid IS DISTINCT FROM txid_current()::text THEN
    RAISE EXCEPTION 'Wizard downtime tick log: txid mismatch' USING ERRCODE='23514';
  END IF;
  SELECT * INTO q FROM public.gm_wizard_downtime_quote WHERE id = NEW.quote_id FOR SHARE;
  IF NOT FOUND OR q.status <> 'pending' OR q.campaign_id <> NEW.campaign_id OR q.window_id <> NEW.window_id
     OR q.expires_at <= now() OR q.request->'command'->>'kind' IS DISTINCT FROM 'advance'
     OR (q.request->'command'->>'seconds')::integer IS DISTINCT FROM NEW.delta_seconds
     OR (q.request->>'expectedGameSeconds')::bigint IS DISTINCT FROM NEW.clock_before_seconds THEN
    RAISE EXCEPTION 'Wizard downtime tick log: invalid or expired advance quote' USING ERRCODE='23514';
  END IF;
  SELECT * INTO win FROM public.gm_wizard_downtime_window WHERE id = NEW.window_id FOR SHARE;
  IF NOT FOUND OR win.status <> 'open' OR win.campaign_id <> NEW.campaign_id THEN
    RAISE EXCEPTION 'Wizard downtime tick log: window not open' USING ERRCODE='23514';
  END IF;
  SELECT a.approval_receipt_id INTO gm_receipt
  FROM public.gm_wizard_downtime_approval a
  JOIN public.gm_campaign c ON c.id = q.campaign_id
  JOIN public.gm_member m ON m.campaign_id = q.campaign_id AND m.user_id = a.user_id
  WHERE a.quote_id = q.id AND a.role = 'gm-time' AND a.user_id = q.gm_user_id
    AND a.approved = true AND a.request_fingerprint = q.request_fingerprint
    AND a.context_fingerprint = q.context_fingerprint
    AND c.owner_id = a.user_id AND m.role = 'gm' AND m.status = 'active';
  IF gm_receipt IS NULL THEN
    RAISE EXCEPTION 'Wizard downtime tick log: missing valid GM approval' USING ERRCODE='23514';
  END IF;
  FOR owner_id IN SELECT jsonb_array_elements_text(q.owner_user_ids) LOOP
    SELECT a.approval_receipt_id INTO owner_receipt
    FROM public.gm_wizard_downtime_approval a
    JOIN public.gm_member m ON m.campaign_id = q.campaign_id AND m.user_id = a.user_id
    WHERE a.quote_id = q.id AND a.role = 'owner-time' AND a.user_id = owner_id
      AND a.approved = true AND a.request_fingerprint = q.request_fingerprint
      AND a.context_fingerprint = q.context_fingerprint
      AND m.status = 'active';
    IF owner_receipt IS NULL OR owner_receipt = gm_receipt THEN
      RAISE EXCEPTION 'Wizard downtime tick log: missing valid owner approval' USING ERRCODE='23514';
    END IF;
  END LOOP;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_tick_log_guard_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.gm_wizard_downtime_tick_log
FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_tick_log_guard();
--> statement-breakpoint
-- Transactional proof guard for C2 real wizard inscription commits.
CREATE FUNCTION public.gm_wizard_inscription_commit_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  q public.gm_wizard_inscription_quote%ROWTYPE;
  win public.gm_wizard_downtime_window%ROWTYPE;
  h public.gm_wizard_resource_hold%ROWTYPE;
  hero public.gm_hero%ROWTYPE;
  led public.gm_wizard_spellbook_ledger%ROWTYPE;
  dec public.gm_wizard_study_evidence%ROWTYPE;
  stu public.gm_wizard_study_evidence%ROWTYPE;
  task jsonb;
  owner_rcpt text;
  gm_rcpt text;
  n integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Wizard inscription commit proof is immutable' USING ERRCODE='23514';
  END IF;
  IF NEW.txid IS DISTINCT FROM txid_current()::text THEN
    RAISE EXCEPTION 'Wizard inscription commit: txid mismatch' USING ERRCODE='23514';
  END IF;
  SELECT * INTO q FROM public.gm_wizard_inscription_quote WHERE id = NEW.id FOR SHARE;
  IF NOT FOUND OR q.status <> 'pending' OR q.expires_at <= now()
     OR q.campaign_id <> NEW.campaign_id OR q.hero_id <> NEW.hero_id
     OR q.window_id <> NEW.window_id OR q.hold_id <> NEW.hold_id OR q.task_id <> NEW.task_id
     OR q.spell_id <> NEW.spell_id OR q.source_instance_id <> NEW.source_instance_id
     OR q.destination_book_instance_id <> NEW.destination_book_instance_id
     OR q.first_page <> NEW.first_page OR q.last_page <> NEW.last_page
     OR q.ink_cost_cp <> NEW.ink_cost_cp
     OR q.expected_hero_revision <> NEW.hero_revision_before
     OR q.expected_volume_revision <> NEW.ledger_revision_before THEN
    RAISE EXCEPTION 'Wizard inscription commit: invalid or expired inscription quote' USING ERRCODE='23514';
  END IF;
  SELECT a.approval_receipt_id INTO owner_rcpt
  FROM public.gm_wizard_inscription_approval a
  JOIN public.gm_member m ON m.campaign_id = q.campaign_id AND m.user_id = a.user_id
  WHERE a.inscription_id = q.id AND a.role = 'owner-inscribe' AND a.user_id = q.owner_user_id
    AND a.approved = true AND a.approval_fingerprint = q.approval_fingerprint AND m.status = 'active';
  SELECT a.approval_receipt_id INTO gm_rcpt
  FROM public.gm_wizard_inscription_approval a
  JOIN public.gm_campaign c ON c.id = q.campaign_id
  JOIN public.gm_member m ON m.campaign_id = q.campaign_id AND m.user_id = a.user_id
  WHERE a.inscription_id = q.id AND a.role = 'gm-inscribe' AND a.user_id = q.gm_user_id
    AND a.approved = true AND a.approval_fingerprint = q.approval_fingerprint
    AND c.owner_id = a.user_id AND m.role = 'gm' AND m.status = 'active';
  IF owner_rcpt IS NULL OR gm_rcpt IS NULL OR owner_rcpt = gm_rcpt THEN
    RAISE EXCEPTION 'Wizard inscription commit: distinct owner and GM approvals required' USING ERRCODE='23514';
  END IF;
  SELECT * INTO dec FROM public.gm_wizard_study_evidence WHERE id = q.decipher_evidence_id FOR SHARE;
  IF NOT FOUND OR dec.kind <> 'decipher' OR dec.passed <> true OR dec.campaign_id <> q.campaign_id
     OR dec.hero_id <> q.hero_id OR dec.spell_id <> q.spell_id OR dec.source_instance_id <> q.source_instance_id THEN
    RAISE EXCEPTION 'Wizard inscription commit: decipher evidence missing or failed' USING ERRCODE='23514';
  END IF;
  SELECT * INTO stu FROM public.gm_wizard_study_evidence WHERE id = q.study_evidence_id FOR SHARE;
  IF NOT FOUND OR stu.kind <> 'study-check' OR stu.passed <> true OR stu.campaign_id <> q.campaign_id
     OR stu.hero_id <> q.hero_id OR stu.spell_id <> q.spell_id OR stu.source_instance_id <> q.source_instance_id
     OR stu.dc <> 15 + q.wizard_circle THEN
    RAISE EXCEPTION 'Wizard inscription commit: study check evidence missing or failed' USING ERRCODE='23514';
  END IF;
  SELECT * INTO win FROM public.gm_wizard_downtime_window WHERE id = q.window_id FOR SHARE;
  IF NOT FOUND OR win.status <> 'open' OR win.campaign_id <> q.campaign_id OR win.window_revision <> q.expected_window_revision THEN
    RAISE EXCEPTION 'Wizard inscription commit: stale or closed downtime window' USING ERRCODE='23514';
  END IF;
  SELECT count(*) INTO n FROM jsonb_array_elements(win.data->'tasks') t WHERE t->>'taskId' = q.task_id;
  IF n <> 1 THEN
    RAISE EXCEPTION 'Wizard inscription commit: task missing from window' USING ERRCODE='23514';
  END IF;
  SELECT t INTO task FROM jsonb_array_elements(win.data->'tasks') t WHERE t->>'taskId' = q.task_id;
  IF task->>'status' IS DISTINCT FROM 'ready-to-inscribe'
     OR task->'studySeconds' IS DISTINCT FROM '86400'::jsonb
     OR task->'writingSeconds' IS DISTINCT FROM '86400'::jsonb
     OR task->'studyPassed' IS DISTINCT FROM 'true'::jsonb
     OR task->>'decipherReceiptId' IS DISTINCT FROM q.decipher_evidence_id
     OR task->>'studyReceiptId' IS DISTINCT FROM q.study_evidence_id
     OR task->>'heroId' IS DISTINCT FROM q.hero_id THEN
    RAISE EXCEPTION 'Wizard inscription commit: task not ready-to-inscribe with 24h study + 24h writing' USING ERRCODE='23514';
  END IF;
  SELECT * INTO h FROM public.gm_wizard_resource_hold WHERE id = q.hold_id FOR SHARE;
  IF NOT FOUND OR h.status <> 'active' OR h.hero_id <> q.hero_id OR h.window_id <> q.window_id
     OR h.task_id <> q.task_id OR h.source_instance_id <> q.source_instance_id
     OR h.destination_book_instance_id <> q.destination_book_instance_id
     OR h.first_page <> q.first_page OR h.last_page <> q.last_page THEN
    RAISE EXCEPTION 'Wizard inscription commit: active resource hold mismatch' USING ERRCODE='23514';
  END IF;
  SELECT * INTO hero FROM public.gm_hero WHERE id = q.hero_id FOR SHARE;
  IF NOT FOUND OR hero.wizard_downtime_hold_id IS DISTINCT FROM q.hold_id
     OR hero.revision <> NEW.hero_revision_before
     OR COALESCE((hero.build->>'goldCp')::integer, -1) <> NEW.gold_before_cp THEN
    RAISE EXCEPTION 'Wizard inscription commit: hero revision, hold pointer, or gold mismatch' USING ERRCODE='23514';
  END IF;
  SELECT * INTO led FROM public.gm_wizard_spellbook_ledger WHERE hero_id = q.hero_id FOR SHARE;
  IF NOT FOUND OR led.revision <> NEW.ledger_revision_before OR led.ledger_fingerprint <> q.ledger_fingerprint THEN
    RAISE EXCEPTION 'Wizard inscription commit: spellbook ledger revision mismatch' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_inscription_commit_guard_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.gm_wizard_inscription_commit
FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_inscription_commit_guard();
--> statement-breakpoint
-- Updated hold row guard: preserves all 0036 invariants, adds support for
-- campaign-clock windows, multi-revision C2 ledger provenance, authorized
-- cross-session rebind, and atomic C2 'committed' transitions.
CREATE OR REPLACE FUNCTION public.gm_wizard_hold_row_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  win public.gm_wizard_downtime_window%ROWTYPE;
  sess public.gm_session%ROWTYPE;
  cclock public.gm_wizard_campaign_clock%ROWTYPE;
  hero public.gm_hero%ROWTYPE;
  led public.gm_wizard_spellbook_ledger%ROWTYPE;
  att public.gm_wizard_book_reconciliation%ROWTYPE;
  last_commit public.gm_wizard_inscription_commit%ROWTYPE;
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
    IF to_jsonb(NEW) = to_jsonb(OLD) THEN RETURN NEW; END IF;
    -- Authorized cross-session rebind on an active campaign-clock hold:
    -- only session_id and expected_session_revision may change, and must match
    -- the already-rebound open campaign-clock window and live scene session.
    IF OLD.status = 'active' AND NEW.status = 'active'
       AND (to_jsonb(NEW) - ARRAY['session_id','expected_session_revision']) IS NOT DISTINCT FROM
           (to_jsonb(OLD) - ARRAY['session_id','expected_session_revision']) THEN
      SELECT * INTO win FROM public.gm_wizard_downtime_window WHERE id = OLD.window_id FOR SHARE;
      IF NOT FOUND OR win.status <> 'open' OR win.clock_mode <> 'campaign'
         OR win.session_id IS DISTINCT FROM NEW.session_id
         OR win.session_revision <> NEW.expected_session_revision THEN
        RAISE EXCEPTION 'Wizard downtime resource guard: invalid hold session rebind' USING ERRCODE='23514';
      END IF;
      IF NEW.session_id IS NOT NULL THEN
        SELECT * INTO sess FROM public.gm_session WHERE id = NEW.session_id FOR SHARE;
        IF NOT FOUND OR sess.campaign_id <> OLD.campaign_id OR sess.phase <> 'scene'
           OR sess.closed_at IS NOT NULL OR sess.revision <> NEW.expected_session_revision THEN
          RAISE EXCEPTION 'Wizard downtime resource guard: rebind target session invalid' USING ERRCODE='23514';
        END IF;
      END IF;
      RETURN NEW;
    END IF;

    IF (to_jsonb(NEW) - ARRAY['status','released_at','released_by_user_id']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','released_at','released_by_user_id']) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: hold identity is immutable' USING ERRCODE='23514';
    END IF;
    IF OLD.status <> 'active' OR NEW.status NOT IN ('released','invalidated','committed') OR NEW.released_at IS NULL OR
       NEW.released_at < OLD.created_at OR NEW.released_by_user_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.gm_member m JOIN public.gm_campaign c ON c.id=m.campaign_id
        WHERE m.campaign_id=OLD.campaign_id AND m.user_id=NEW.released_by_user_id AND m.status='active'
          AND (m.user_id=OLD.owner_user_id OR (m.role='gm' AND c.owner_id=m.user_id))
       ) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: invalid release' USING ERRCODE='23514';
    END IF;
    IF NEW.status = 'committed' AND NOT EXISTS (
      SELECT 1 FROM public.gm_wizard_inscription_commit c
      WHERE c.hold_id = OLD.id AND c.txid = txid_current()::text
    ) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: committed hold requires C2 commit proof' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status <> 'active' OR NEW.released_at IS NOT NULL OR NEW.released_by_user_id IS NOT NULL THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: initial status invalid' USING ERRCODE='23514';
  END IF;

  SELECT * INTO win FROM public.gm_wizard_downtime_window WHERE id=NEW.window_id FOR UPDATE;
  IF NOT FOUND OR win.status <> 'open' OR win.campaign_id <> NEW.campaign_id
     OR win.session_id IS DISTINCT FROM NEW.session_id
     OR win.window_revision <> NEW.expected_window_revision
     OR win.session_revision <> NEW.expected_session_revision
     OR win.data->>'windowId' IS DISTINCT FROM win.id
     OR win.data->>'campaignId' IS DISTINCT FROM NEW.campaign_id
     OR win.data->>'status' IS DISTINCT FROM 'open'
     OR win.data->'revision' IS DISTINCT FROM to_jsonb(win.window_revision) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: invalid window' USING ERRCODE='23514';
  END IF;

  IF win.clock_mode = 'session' THEN
    IF NEW.session_id IS NULL OR win.data->>'clockId' IS DISTINCT FROM NEW.session_id THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: invalid session clock binding' USING ERRCODE='23514';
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
    IF EXISTS (SELECT 1 FROM public.gm_session s WHERE s.campaign_id=NEW.campaign_id AND s.id<>NEW.session_id AND (s.closed_at IS NULL OR s.phase IN ('scene','combat','paused'))) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: conflicting activity' USING ERRCODE='23514';
    END IF;
  ELSE
    -- Campaign monotonic clock mode (session-attached or between-sessions)
    IF win.data->>'clockId' IS DISTINCT FROM ('campaign:' || NEW.campaign_id) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: invalid campaign clock binding' USING ERRCODE='23514';
    END IF;
    SELECT * INTO cclock FROM public.gm_wizard_campaign_clock WHERE campaign_id = NEW.campaign_id FOR UPDATE;
    IF NOT FOUND OR win.data->'cursorGameSeconds' IS DISTINCT FROM to_jsonb(cclock.total_game_seconds) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: stale campaign clock' USING ERRCODE='23514';
    END IF;
    IF NEW.session_id IS NOT NULL THEN
      SELECT * INTO sess FROM public.gm_session WHERE id=NEW.session_id FOR UPDATE;
      IF NOT FOUND OR sess.campaign_id <> NEW.campaign_id OR sess.phase <> 'scene' OR sess.closed_at IS NOT NULL OR
         sess.paused_reason IS NOT NULL OR sess.active_run_id IS NOT NULL OR sess.revision <> NEW.expected_session_revision OR
         COALESCE(jsonb_array_length(sess.scene->'pendingCheckRequests'),0) <> 0 THEN
        RAISE EXCEPTION 'Wizard downtime resource guard: invalid session' USING ERRCODE='23514';
      END IF;
      IF EXISTS (SELECT 1 FROM public.gm_session s WHERE s.campaign_id=NEW.campaign_id AND s.id<>NEW.session_id AND (s.closed_at IS NULL OR s.phase IN ('scene','combat','paused'))) THEN
        RAISE EXCEPTION 'Wizard downtime resource guard: conflicting activity' USING ERRCODE='23514';
      END IF;
    ELSE
      IF EXISTS (SELECT 1 FROM public.gm_session s WHERE s.campaign_id=NEW.campaign_id AND (s.closed_at IS NULL OR s.phase IN ('scene','combat','paused'))) THEN
        RAISE EXCEPTION 'Wizard downtime resource guard: conflicting open session for between-sessions hold' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;

  SELECT * INTO hero FROM public.gm_hero WHERE id=NEW.hero_id FOR UPDATE;
  IF NOT FOUND OR hero.campaign_id <> NEW.campaign_id OR hero.owner_id <> NEW.owner_user_id OR hero.status <> 'active' OR
     hero.archived_at IS NOT NULL OR hero.wizard_downtime_hold_id IS NOT NULL OR hero.revision <> NEW.expected_hero_revision OR
     hero.build->'shopRevision' IS DISTINCT FROM to_jsonb(NEW.expected_inventory_revision) OR
     hero.build#>'{grimoire,revision}' IS DISTINCT FROM to_jsonb(NEW.expected_grimoire_revision) OR
     NOT EXISTS (SELECT 1 FROM public.gm_member m WHERE m.campaign_id=NEW.campaign_id AND m.user_id=NEW.owner_user_id AND m.status='active') THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: stale hero' USING ERRCODE='23514';
  END IF;

  -- Checked AFTER locking hero FOR UPDATE to guarantee serializable mutual
  -- exclusion with Arena/Lobby/Encounter entry triggers without AB-BA deadlock.
  IF EXISTS (SELECT 1 FROM public.gm_encounter_run r WHERE r.campaign_id=NEW.campaign_id AND r.status IN ('active','paused'))
     OR EXISTS (SELECT 1 FROM public.arena_participant p JOIN public.arena a ON a.id=p.arena_id WHERE p.source_gm_hero_id=NEW.hero_id AND a.status='active')
     OR EXISTS (SELECT 1 FROM public.lobby_player p JOIN public.lobby l ON l.id=p.lobby_id WHERE p.gm_hero_id=NEW.hero_id AND l.status IN ('open','running'))
     OR EXISTS (SELECT 1 FROM public.gm_pc_control_lease l WHERE l.gm_hero_id=NEW.hero_id AND l.status='active' AND l.revoked_at IS NULL AND l.expires_at>now())
     OR EXISTS (SELECT 1 FROM public.gm_peer_delegation_lease l WHERE l.gm_hero_id=NEW.hero_id AND l.status='active' AND l.revoked_at IS NULL AND l.expires_at>now())
     OR EXISTS (SELECT 1 FROM public.gm_copilot_combat_delegation d WHERE d.campaign_id=NEW.campaign_id AND d.status IN ('active','paused_for_gm') AND d.expires_at>now()) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: conflicting activity' USING ERRCODE='23514';
  END IF;

  SELECT * INTO led FROM public.gm_wizard_spellbook_ledger WHERE hero_id=NEW.hero_id FOR UPDATE;
  IF NOT FOUND OR led.hero_id <> NEW.ledger_hero_id OR led.campaign_id <> NEW.campaign_id OR led.owner_user_id <> NEW.owner_user_id OR
     led.revision <> NEW.expected_volume_revision OR led.ledger_fingerprint <> NEW.ledger_fingerprint THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: stale volume' USING ERRCODE='23514';
  END IF;
  SELECT * INTO att FROM public.gm_wizard_book_reconciliation WHERE id=led.reconciliation_id FOR SHARE;
  IF NOT FOUND OR att.status<>'executed' OR att.hero_id<>hero.id OR att.campaign_id<>hero.campaign_id OR att.owner_user_id<>hero.owner_id OR
     att.receipt->>'receiptId' IS DISTINCT FROM att.id OR
     att.executed_at IS NULL OR att.executed_at>att.expires_at OR
     att.receipt->>'ownerApprovalReceiptId' IS NOT DISTINCT FROM att.receipt->>'gmApprovalReceiptId' OR
     NOT EXISTS (SELECT 1 FROM public.gm_wizard_book_approval a WHERE a.reconciliation_id=att.id AND a.user_id=att.owner_user_id AND a.role='owner-book'
        AND a.approved AND a.approval_fingerprint=att.approval_fingerprint AND a.approval_receipt_id=att.receipt->>'ownerApprovalReceiptId' AND a.updated_at BETWEEN att.created_at AND att.executed_at) OR
     NOT EXISTS (SELECT 1 FROM public.gm_wizard_book_approval a WHERE a.reconciliation_id=att.id AND a.user_id=att.gm_user_id AND a.role='gm-book'
        AND a.approved AND a.approval_fingerprint=att.approval_fingerprint AND a.approval_receipt_id=att.receipt->>'gmApprovalReceiptId' AND a.updated_at BETWEEN att.created_at AND att.executed_at) THEN
    RAISE EXCEPTION 'Wizard downtime resource guard: missing volume provenance' USING ERRCODE='23514';
  END IF;
  IF led.revision = 1 THEN
    IF att.receipt->>'ledgerFingerprint' IS DISTINCT FROM led.ledger_fingerprint
       OR att.receipt->>'bookFingerprint' IS DISTINCT FROM led.book_fingerprint THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: missing volume provenance' USING ERRCODE='23514';
    END IF;
  ELSE
    IF led.last_inscription_id IS NULL THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: missing C2 ledger chain proof' USING ERRCODE='23514';
    END IF;
    SELECT * INTO last_commit FROM public.gm_wizard_inscription_commit WHERE id = led.last_inscription_id FOR SHARE;
    IF NOT FOUND OR last_commit.hero_id <> hero.id OR last_commit.campaign_id <> hero.campaign_id
       OR last_commit.ledger_revision_after <> led.revision
       OR last_commit.next_ledger_fingerprint <> led.ledger_fingerprint THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: invalid C2 ledger chain proof' USING ERRCODE='23514';
    END IF;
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
-- Updated hero hold guard: still freezes held heroes against ALL arbitrary/old
-- writers, allowing ONLY (1) vitals-only tick with verified current-txid
-- gm_wizard_downtime_tick_log and (2) atomic C2 inscription commit with verified
-- current-txid gm_wizard_inscription_commit + committed hold + cleared pointer.
CREATE OR REPLACE FUNCTION public.gm_wizard_hero_hold_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  h public.gm_wizard_resource_hold%ROWTYPE;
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
    IF to_jsonb(NEW) IS NOT DISTINCT FROM to_jsonb(OLD) THEN
      RETURN NEW;
    END IF;
    -- Authorized B2 downtime advance: vitals/updated_at ONLY, proved by sibling
    -- gm_wizard_downtime_tick_log row in the exact same transaction.
    IF (to_jsonb(NEW) - ARRAY['vitals','updated_at']) IS NOT DISTINCT FROM (to_jsonb(OLD) - ARRAY['vitals','updated_at'])
       AND EXISTS (
         SELECT 1 FROM public.gm_wizard_downtime_tick_log t
         WHERE t.campaign_id = OLD.campaign_id AND t.txid = txid_current()::text
       ) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Wizard downtime resource guard: held hero is frozen' USING ERRCODE='23514';
  END IF;

  IF OLD.wizard_downtime_hold_id IS NULL THEN
    IF (to_jsonb(NEW)-'wizard_downtime_hold_id') IS DISTINCT FROM (to_jsonb(OLD)-'wizard_downtime_hold_id') THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: pointer transition cannot alter hero' USING ERRCODE='23514';
    END IF;
    SELECT * INTO h FROM public.gm_wizard_resource_hold WHERE id=NEW.wizard_downtime_hold_id;
    IF NOT FOUND OR h.status<>'active' OR h.hero_id<>OLD.id OR h.campaign_id<>OLD.campaign_id OR h.owner_user_id<>OLD.owner_id OR h.expected_hero_revision<>OLD.revision THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: pointer proof invalid' USING ERRCODE='23514';
    END IF;
  ELSE
    IF NEW.wizard_downtime_hold_id IS NOT NULL THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: pointer replacement forbidden' USING ERRCODE='23514';
    END IF;
    SELECT * INTO h FROM public.gm_wizard_resource_hold WHERE id=OLD.wizard_downtime_hold_id;
    IF NOT FOUND OR h.hero_id<>OLD.id THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: release proof missing' USING ERRCODE='23514';
    END IF;
    IF h.status IN ('released','invalidated') THEN
      IF (to_jsonb(NEW)-'wizard_downtime_hold_id') IS DISTINCT FROM (to_jsonb(OLD)-'wizard_downtime_hold_id') THEN
        RAISE EXCEPTION 'Wizard downtime resource guard: pointer transition cannot alter hero' USING ERRCODE='23514';
      END IF;
    ELSIF h.status = 'committed' THEN
      IF (to_jsonb(NEW) - ARRAY['build','revision','wizard_downtime_hold_id','updated_at']) IS DISTINCT FROM
         (to_jsonb(OLD) - ARRAY['build','revision','wizard_downtime_hold_id','updated_at'])
         OR NOT EXISTS (
           SELECT 1 FROM public.gm_wizard_inscription_commit c
           WHERE c.hold_id = OLD.wizard_downtime_hold_id
             AND c.hero_id = OLD.id
             AND c.campaign_id = OLD.campaign_id
             AND c.txid = txid_current()::text
             AND NEW.revision = c.hero_revision_after
             AND COALESCE((NEW.build->>'goldCp')::integer, -1) = c.gold_after_cp
             AND (NEW.build->'grimoire'->'spellbook') ? c.spell_id
             AND NOT EXISTS (
               SELECT 1 FROM jsonb_array_elements(NEW.build->'inventoryInstances') i
               WHERE i->>'instanceId' = c.source_instance_id
             )
         ) THEN
        RAISE EXCEPTION 'Wizard downtime resource guard: invalid C2 inscription commit hero mutation' USING ERRCODE='23514';
      END IF;
    ELSE
      RAISE EXCEPTION 'Wizard downtime resource guard: release proof missing' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
-- Defensive activity-conflict guards: prevent held heroes from being pulled
-- into encounter runs, active arenas, or open/running lobbies concurrently
-- without touching shared combat/arena/lobby application writers.
CREATE FUNCTION public.gm_wizard_block_run_on_hold() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.campaign_id IS NOT DISTINCT FROM OLD.campaign_id AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  END IF;
  IF NEW.status IN ('active','paused') THEN
    -- Lock the eligible rows even if no hold exists yet, then reread.
    PERFORM h.id FROM public.gm_hero h
      WHERE h.campaign_id=NEW.campaign_id AND h.status='active' AND h.archived_at IS NULL
      ORDER BY h.id FOR SHARE;
    IF EXISTS (
      SELECT 1 FROM public.gm_hero h
      WHERE h.campaign_id = NEW.campaign_id
        AND h.status = 'active'
        AND h.archived_at IS NULL
        AND h.wizard_downtime_hold_id IS NOT NULL
      FOR SHARE
    ) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: active hero downtime hold blocks encounter run' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_block_run_on_hold_trigger
BEFORE INSERT OR UPDATE ON public.gm_encounter_run
FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_block_run_on_hold();
--> statement-breakpoint
CREATE FUNCTION public.gm_wizard_block_arena_on_hold() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.arena_id IS NOT DISTINCT FROM OLD.arena_id AND NEW.source_gm_hero_id IS NOT DISTINCT FROM OLD.source_gm_hero_id THEN RETURN NEW; END IF;
  END IF;
  IF NEW.source_gm_hero_id IS NOT NULL THEN
    -- Serialize parent status transition with entry, then serialize hero hold.
    PERFORM a.id FROM public.arena a WHERE a.id=NEW.arena_id FOR SHARE;
    PERFORM h.id FROM public.gm_hero h WHERE h.id=NEW.source_gm_hero_id FOR SHARE;
    IF EXISTS (
      SELECT 1 FROM public.arena a
      WHERE a.id = NEW.arena_id AND a.status = 'active'
    ) AND EXISTS (
      SELECT 1 FROM public.gm_hero h
      WHERE h.id = NEW.source_gm_hero_id
        AND h.wizard_downtime_hold_id IS NOT NULL
      FOR SHARE
    ) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: active hero downtime hold blocks arena entry' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_block_arena_on_hold_trigger
BEFORE INSERT OR UPDATE ON public.arena_participant
FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_block_arena_on_hold();
--> statement-breakpoint
CREATE FUNCTION public.gm_wizard_block_lobby_on_hold() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.lobby_id IS NOT DISTINCT FROM OLD.lobby_id AND NEW.gm_hero_id IS NOT DISTINCT FROM OLD.gm_hero_id THEN RETURN NEW; END IF;
  END IF;
  IF NEW.gm_hero_id IS NOT NULL THEN
    PERFORM l.id FROM public.lobby l WHERE l.id=NEW.lobby_id FOR SHARE;
    PERFORM h.id FROM public.gm_hero h WHERE h.id=NEW.gm_hero_id FOR SHARE;
    IF EXISTS (
      SELECT 1 FROM public.lobby l
      WHERE l.id = NEW.lobby_id AND l.status IN ('open','running')
    ) AND EXISTS (
      SELECT 1 FROM public.gm_hero h
      WHERE h.id = NEW.gm_hero_id
        AND h.wizard_downtime_hold_id IS NOT NULL
      FOR SHARE
    ) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: active hero downtime hold blocks lobby entry' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_block_lobby_on_hold_trigger
BEFORE INSERT OR UPDATE ON public.lobby_player
FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_block_lobby_on_hold();

--> statement-breakpoint
-- Protect reactivation of already-created snapshots, not just participants.
CREATE FUNCTION public.gm_wizard_block_arena_reactivation_on_hold() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status='active' AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM h.id FROM public.gm_hero h
      WHERE EXISTS (SELECT 1 FROM public.arena_participant p WHERE p.arena_id=NEW.id AND p.source_gm_hero_id=h.id)
      ORDER BY h.id FOR SHARE;
    IF EXISTS (SELECT 1 FROM public.gm_hero h JOIN public.arena_participant p ON p.source_gm_hero_id=h.id
       WHERE p.arena_id=NEW.id AND h.wizard_downtime_hold_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: active hero downtime hold blocks arena reactivation' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_block_arena_reactivation_on_hold_trigger
BEFORE UPDATE OF status ON public.arena FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_block_arena_reactivation_on_hold();
--> statement-breakpoint
CREATE FUNCTION public.gm_wizard_block_lobby_reactivation_on_hold() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('open','running') AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM h.id FROM public.gm_hero h
      WHERE EXISTS (SELECT 1 FROM public.lobby_player p WHERE p.lobby_id=NEW.id AND p.gm_hero_id=h.id)
      ORDER BY h.id FOR SHARE;
    IF EXISTS (SELECT 1 FROM public.gm_hero h JOIN public.lobby_player p ON p.gm_hero_id=h.id
       WHERE p.lobby_id=NEW.id AND h.wizard_downtime_hold_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: active hero downtime hold blocks lobby reactivation' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_block_lobby_reactivation_on_hold_trigger
BEFORE UPDATE OF status ON public.lobby FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_block_lobby_reactivation_on_hold();
--> statement-breakpoint
-- The temporary-control hosts introduced by published 0033/0034 must
-- participate in the same row-lock order before acquiring control of a held hero.
CREATE FUNCTION public.gm_wizard_block_hero_control_on_hold() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.gm_hero_id IS NOT DISTINCT FROM OLD.gm_hero_id AND NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.revoked_at IS NOT DISTINCT FROM OLD.revoked_at AND NEW.expires_at IS NOT DISTINCT FROM OLD.expires_at THEN RETURN NEW; END IF;
  END IF;
  IF NEW.status='active' AND NEW.revoked_at IS NULL AND NEW.expires_at>now() THEN
    PERFORM h.id FROM public.gm_hero h WHERE h.id=NEW.gm_hero_id FOR SHARE;
    IF EXISTS (SELECT 1 FROM public.gm_hero h WHERE h.id=NEW.gm_hero_id AND h.wizard_downtime_hold_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: active hero downtime hold blocks temporary control' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_block_pc_control_on_hold_trigger
BEFORE INSERT OR UPDATE ON public.gm_pc_control_lease FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_block_hero_control_on_hold();
--> statement-breakpoint
CREATE TRIGGER gm_wizard_block_peer_control_on_hold_trigger
BEFORE INSERT OR UPDATE ON public.gm_peer_delegation_lease FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_block_hero_control_on_hold();
--> statement-breakpoint
CREATE FUNCTION public.gm_wizard_block_copilot_control_on_hold() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.campaign_id IS NOT DISTINCT FROM OLD.campaign_id AND NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.expires_at IS NOT DISTINCT FROM OLD.expires_at THEN RETURN NEW; END IF;
  END IF;
  IF NEW.status IN ('active','paused_for_gm') AND NEW.expires_at>now() THEN
    PERFORM h.id FROM public.gm_hero h WHERE h.campaign_id=NEW.campaign_id AND h.status='active' AND h.archived_at IS NULL
      ORDER BY h.id FOR SHARE;
    IF EXISTS (SELECT 1 FROM public.gm_hero h WHERE h.campaign_id=NEW.campaign_id AND h.wizard_downtime_hold_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Wizard downtime resource guard: active hero downtime hold blocks copilot control' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER gm_wizard_block_copilot_control_on_hold_trigger
BEFORE INSERT OR UPDATE ON public.gm_copilot_combat_delegation FOR EACH ROW EXECUTE FUNCTION public.gm_wizard_block_copilot_control_on_hold();
