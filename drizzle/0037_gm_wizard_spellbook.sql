CREATE TABLE "gm_wizard_book_approval" (
	"id" text PRIMARY KEY NOT NULL,
	"reconciliation_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"approval_fingerprint" text NOT NULL,
	"approved" boolean NOT NULL,
	"approval_receipt_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_book_approval_identity" UNIQUE("reconciliation_id","user_id","role"),
	CONSTRAINT "gm_wizard_book_approval_role_check" CHECK ("gm_wizard_book_approval"."role" in ('owner-book','gm-book'))
);
--> statement-breakpoint
CREATE TABLE "gm_wizard_book_reconciliation" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"gm_user_id" text NOT NULL,
	"requester_user_id" text NOT NULL,
	"hero_revision" integer NOT NULL,
	"build_fingerprint" text NOT NULL,
	"layout" jsonb NOT NULL,
	"ledger_fingerprint" text NOT NULL,
	"book_fingerprint" text NOT NULL,
	"approval_fingerprint" text NOT NULL,
	"confirmation_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"receipt" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"executed_at" timestamp with time zone,
	CONSTRAINT "gm_wizard_book_reconciliation_status_check" CHECK (("gm_wizard_book_reconciliation"."status"='pending' and "gm_wizard_book_reconciliation"."receipt" is null and "gm_wizard_book_reconciliation"."executed_at" is null) or ("gm_wizard_book_reconciliation"."status"='executed' and "gm_wizard_book_reconciliation"."receipt" is not null and "gm_wizard_book_reconciliation"."executed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "gm_wizard_spellbook_ledger" (
	"hero_id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"reconciliation_id" text NOT NULL,
	"revision" integer NOT NULL,
	"data" jsonb NOT NULL,
	"ledger_fingerprint" text NOT NULL,
	"book_fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_spellbook_ledger_reconciliation_id_unique" UNIQUE("reconciliation_id"),
	CONSTRAINT "gm_wizard_spellbook_ledger_revision_check" CHECK ("gm_wizard_spellbook_ledger"."revision">0)
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_book_approval" ADD CONSTRAINT "gm_wizard_book_approval_reconciliation_id_gm_wizard_book_reconciliation_id_fk" FOREIGN KEY ("reconciliation_id") REFERENCES "public"."gm_wizard_book_reconciliation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_book_approval" ADD CONSTRAINT "gm_wizard_book_approval_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_book_reconciliation" ADD CONSTRAINT "gm_wizard_book_reconciliation_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_book_reconciliation" ADD CONSTRAINT "gm_wizard_book_reconciliation_hero_id_gm_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_book_reconciliation" ADD CONSTRAINT "gm_wizard_book_reconciliation_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_book_reconciliation" ADD CONSTRAINT "gm_wizard_book_reconciliation_gm_user_id_user_id_fk" FOREIGN KEY ("gm_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_book_reconciliation" ADD CONSTRAINT "gm_wizard_book_reconciliation_requester_user_id_user_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_spellbook_ledger" ADD CONSTRAINT "gm_wizard_spellbook_ledger_hero_id_gm_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_spellbook_ledger" ADD CONSTRAINT "gm_wizard_spellbook_ledger_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_spellbook_ledger" ADD CONSTRAINT "gm_wizard_spellbook_ledger_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_spellbook_ledger" ADD CONSTRAINT "gm_wizard_spellbook_ledger_reconciliation_id_gm_wizard_book_reconciliation_id_fk" FOREIGN KEY ("reconciliation_id") REFERENCES "public"."gm_wizard_book_reconciliation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_wizard_book_reconciliation_hero_idx" ON "gm_wizard_book_reconciliation" USING btree ("hero_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "gm_wizard_spellbook_ledger_campaign_idx" ON "gm_wizard_spellbook_ledger" USING btree ("campaign_id");