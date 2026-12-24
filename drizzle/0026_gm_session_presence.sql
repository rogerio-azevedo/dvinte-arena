CREATE TABLE "gm_session_presence" (
	"session_id" text NOT NULL,
	"campaign_id" text NOT NULL,
	"user_id" text NOT NULL,
	"client_tab_id" text NOT NULL,
	"auth_session_id" text NOT NULL,
	"visibility_state" text DEFAULT 'visible' NOT NULL,
	"last_heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disconnected_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gm_session_presence_session_id_user_id_client_tab_id_pk" PRIMARY KEY("session_id","user_id","client_tab_id")
);
--> statement-breakpoint
ALTER TABLE "gm_session_presence" ADD CONSTRAINT "gm_session_presence_session_id_gm_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."gm_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_presence" ADD CONSTRAINT "gm_session_presence_campaign_id_gm_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."gm_campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_session_presence" ADD CONSTRAINT "gm_session_presence_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_session_presence_session_user_idx" ON "gm_session_presence" USING btree ("session_id","user_id","last_heartbeat_at");--> statement-breakpoint
CREATE INDEX "gm_session_presence_heartbeat_idx" ON "gm_session_presence" USING btree ("last_heartbeat_at");