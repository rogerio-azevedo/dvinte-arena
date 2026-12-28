CREATE TABLE "gm_wizard_downtime_approval" (
	"id" text PRIMARY KEY NOT NULL,
	"quote_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"request_fingerprint" text NOT NULL,
	"context_fingerprint" text NOT NULL,
	"approved" boolean NOT NULL,
	"approval_receipt_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_downtime_approval_identity" UNIQUE("quote_id","user_id","role"),
	CONSTRAINT "gm_wizard_downtime_approval_role_check" CHECK ("gm_wizard_downtime_approval"."role" in ('gm-time','owner-time'))
);
--> statement-breakpoint
CREATE TABLE "gm_wizard_downtime_quote" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"window_id" text NOT NULL,
	"requester_user_id" text NOT NULL,
	"gm_user_id" text NOT NULL,
	"owner_user_ids" jsonb NOT NULL,
	"session_revision" integer NOT NULL,
	"context_fingerprint" text NOT NULL,
	"request_fingerprint" text NOT NULL,
	"confirmation_key" text NOT NULL,
	"request" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"receipt" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"executed_at" timestamp with time zone,
	CONSTRAINT "gm_wizard_downtime_quote_status_check" CHECK (("gm_wizard_downtime_quote"."status"='pending' and "gm_wizard_downtime_quote"."receipt" is null and "gm_wizard_downtime_quote"."executed_at" is null) or ("gm_wizard_downtime_quote"."status"='executed' and "gm_wizard_downtime_quote"."receipt" is not null and "gm_wizard_downtime_quote"."executed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "gm_wizard_downtime_window" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"gm_user_id" text NOT NULL,
	"status" text NOT NULL,
	"session_revision" integer NOT NULL,
	"window_revision" integer NOT NULL,
	"fingerprint" text NOT NULL,
	"data" jsonb NOT NULL,
	"invalidated_at" timestamp with time zone,
	"invalidated_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_wizard_downtime_status_check" CHECK ("gm_wizard_downtime_window"."status" in ('open','closed','invalidated')),
	CONSTRAINT "gm_wizard_downtime_revision_check" CHECK ("gm_wizard_downtime_window"."session_revision">=0 and "gm_wizard_downtime_window"."window_revision">=0)
);
--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_approval" ADD CONSTRAINT "gm_wizard_downtime_approval_quote_id_gm_wizard_downtime_quote_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."gm_wizard_downtime_quote"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_approval" ADD CONSTRAINT "gm_wizard_downtime_approval_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_quote" ADD CONSTRAINT "gm_wizard_downtime_quote_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_quote" ADD CONSTRAINT "gm_wizard_downtime_quote_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_quote" ADD CONSTRAINT "gm_wizard_downtime_quote_requester_user_id_user_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_quote" ADD CONSTRAINT "gm_wizard_downtime_quote_gm_user_id_user_id_fk" FOREIGN KEY ("gm_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_window" ADD CONSTRAINT "gm_wizard_downtime_window_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_window" ADD CONSTRAINT "gm_wizard_downtime_window_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_window" ADD CONSTRAINT "gm_wizard_downtime_window_gm_user_id_user_id_fk" FOREIGN KEY ("gm_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_wizard_downtime_window" ADD CONSTRAINT "gm_wizard_downtime_window_invalidated_by_user_id_user_id_fk" FOREIGN KEY ("invalidated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_wizard_downtime_quote_campaign_idx" ON "gm_wizard_downtime_quote" USING btree ("campaign_id","status","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "gm_wizard_downtime_one_open_campaign" ON "gm_wizard_downtime_window" USING btree ("campaign_id") WHERE "gm_wizard_downtime_window"."status"='open';--> statement-breakpoint
CREATE INDEX "gm_wizard_downtime_session_idx" ON "gm_wizard_downtime_window" USING btree ("session_id");