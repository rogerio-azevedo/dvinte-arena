CREATE TABLE "gm_copilot_draft" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"kind" text DEFAULT 'session_recap' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"payload_json" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gm_copilot_proposal" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"session_id" text NOT NULL,
	"batch_id" text,
	"batch_title" text,
	"created_by_user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"command_json" jsonb NOT NULL,
	"safety_summary" text NOT NULL,
	"preview_json" jsonb NOT NULL,
	"base_revision" integer NOT NULL,
	"base_phase" text NOT NULL,
	"invalidation_policy" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by_user_id" text,
	"execution_result_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gm_session_copilot_config" ADD COLUMN "propose_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_copilot_draft" ADD CONSTRAINT "gm_copilot_draft_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_draft" ADD CONSTRAINT "gm_copilot_draft_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_draft" ADD CONSTRAINT "gm_copilot_draft_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_proposal" ADD CONSTRAINT "gm_copilot_proposal_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_proposal" ADD CONSTRAINT "gm_copilot_proposal_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_proposal" ADD CONSTRAINT "gm_copilot_proposal_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_copilot_proposal" ADD CONSTRAINT "gm_copilot_proposal_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_copilot_draft_session_kind_idx" ON "gm_copilot_draft" USING btree ("session_id","kind","status");--> statement-breakpoint
CREATE INDEX "gm_copilot_draft_expires_idx" ON "gm_copilot_draft" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "gm_copilot_proposal_session_status_idx" ON "gm_copilot_proposal" USING btree ("session_id","status","created_at");--> statement-breakpoint
CREATE INDEX "gm_copilot_proposal_session_batch_idx" ON "gm_copilot_proposal" USING btree ("session_id","batch_id");--> statement-breakpoint
CREATE INDEX "gm_copilot_proposal_expires_idx" ON "gm_copilot_proposal" USING btree ("expires_at");