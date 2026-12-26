CREATE TABLE "gm_hero_shop_permission" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"allow_read" boolean DEFAULT true NOT NULL,
	"allow_write" boolean DEFAULT false NOT NULL,
	"max_cart_gp" integer,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mcp_campaign_hero_grant" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"client_name" text NOT NULL,
	"campaign_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"access_mode" text NOT NULL,
	"resource" text NOT NULL,
	"scopes" text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mcp_character_grant" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"client_name" text NOT NULL,
	"character_id" text NOT NULL,
	"resource" text NOT NULL,
	"scopes" text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mcp_shop_cart_quote" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"client_name" text NOT NULL,
	"context_type" text NOT NULL,
	"character_id" text NOT NULL,
	"character_name" text NOT NULL,
	"campaign_id" text,
	"target_owner_user_id" text NOT NULL,
	"actor_role" text NOT NULL,
	"expected_revision" integer NOT NULL,
	"expected_shop_revision" integer NOT NULL,
	"preview_hash" text NOT NULL,
	"policy_snapshot_hash" text NOT NULL,
	"max_budget_cp" integer,
	"on_slot_conflict" text DEFAULT 'displace_to_bag' NOT NULL,
	"operations_json" jsonb NOT NULL,
	"summary_json" jsonb NOT NULL,
	"status" text DEFAULT 'pending_approval' NOT NULL,
	"approved_by_user_id" text,
	"approved_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	"executed_at" timestamp with time zone,
	"executed_by_idempotency_key" text,
	"execution_receipt_json" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mcp_shop_idempotency" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"context_type" text NOT NULL,
	"character_id" text NOT NULL,
	"campaign_key" text NOT NULL,
	"operation" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload_hash" text NOT NULL,
	"quote_id" text,
	"response_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "mcp_shop_idempotency_unique" UNIQUE("user_id","client_id","context_type","character_id","campaign_key","operation","idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "gm_hero_shop_permission" ADD CONSTRAINT "gm_hero_shop_permission_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_shop_permission" ADD CONSTRAINT "gm_hero_shop_permission_hero_id_gm_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_hero_shop_permission" ADD CONSTRAINT "gm_hero_shop_permission_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_campaign_hero_grant" ADD CONSTRAINT "mcp_campaign_hero_grant_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_campaign_hero_grant" ADD CONSTRAINT "mcp_campaign_hero_grant_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_campaign_hero_grant" ADD CONSTRAINT "mcp_campaign_hero_grant_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_campaign_hero_grant" ADD CONSTRAINT "mcp_campaign_hero_grant_hero_id_gm_hero_id_fk" FOREIGN KEY ("hero_id") REFERENCES "public"."gm_hero"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_character_grant" ADD CONSTRAINT "mcp_character_grant_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_character_grant" ADD CONSTRAINT "mcp_character_grant_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_character_grant" ADD CONSTRAINT "mcp_character_grant_character_id_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."character"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_shop_cart_quote" ADD CONSTRAINT "mcp_shop_cart_quote_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_shop_cart_quote" ADD CONSTRAINT "mcp_shop_cart_quote_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_shop_cart_quote" ADD CONSTRAINT "mcp_shop_cart_quote_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_shop_cart_quote" ADD CONSTRAINT "mcp_shop_cart_quote_target_owner_user_id_user_id_fk" FOREIGN KEY ("target_owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_shop_cart_quote" ADD CONSTRAINT "mcp_shop_cart_quote_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_shop_idempotency" ADD CONSTRAINT "mcp_shop_idempotency_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_hero_shop_perm_campaign_hero_idx" ON "gm_hero_shop_permission" USING btree ("campaign_id","hero_id","revoked_at");--> statement-breakpoint
CREATE INDEX "gm_hero_shop_perm_owner_idx" ON "gm_hero_shop_permission" USING btree ("owner_user_id","revoked_at");--> statement-breakpoint
CREATE INDEX "mcp_campaign_hero_grant_lookup_idx" ON "mcp_campaign_hero_grant" USING btree ("user_id","client_id","campaign_id","hero_id","resource");--> statement-breakpoint
CREATE INDEX "mcp_campaign_hero_grant_user_idx" ON "mcp_campaign_hero_grant" USING btree ("user_id","revoked_at");--> statement-breakpoint
CREATE INDEX "mcp_campaign_hero_grant_hero_idx" ON "mcp_campaign_hero_grant" USING btree ("campaign_id","hero_id");--> statement-breakpoint
CREATE INDEX "mcp_character_grant_lookup_idx" ON "mcp_character_grant" USING btree ("user_id","client_id","character_id","resource");--> statement-breakpoint
CREATE INDEX "mcp_character_grant_user_idx" ON "mcp_character_grant" USING btree ("user_id","revoked_at");--> statement-breakpoint
CREATE INDEX "mcp_character_grant_char_idx" ON "mcp_character_grant" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "mcp_shop_cart_quote_user_status_idx" ON "mcp_shop_cart_quote" USING btree ("user_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "mcp_shop_cart_quote_target_idx" ON "mcp_shop_cart_quote" USING btree ("context_type","character_id","status");--> statement-breakpoint
CREATE INDEX "mcp_shop_cart_quote_expires_idx" ON "mcp_shop_cart_quote" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "mcp_shop_idempotency_expires_idx" ON "mcp_shop_idempotency" USING btree ("expires_at");