CREATE TABLE "campaign" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"creation_key" text NOT NULL,
	"revision" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_owner_id_creation_key_unique" UNIQUE("owner_id","creation_key")
);
--> statement-breakpoint
CREATE TABLE "campaign_event" (
	"campaign_id" text NOT NULL,
	"revision" integer NOT NULL,
	"actor_id" text NOT NULL,
	"session_id" text,
	"request_key" text NOT NULL,
	"command" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_event_campaign_id_revision_pk" PRIMARY KEY("campaign_id","revision"),
	CONSTRAINT "campaign_event_campaign_id_actor_id_request_key_unique" UNIQUE("campaign_id","actor_id","request_key")
);
--> statement-breakpoint
CREATE TABLE "campaign_member" (
	"campaign_id" text NOT NULL,
	"user_id" text NOT NULL,
	"class_id" text,
	"cohost" boolean DEFAULT false NOT NULL,
	"invite_id" text,
	"expires_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"hero" jsonb,
	CONSTRAINT "campaign_member_campaign_id_user_id_pk" PRIMARY KEY("campaign_id","user_id"),
	CONSTRAINT "campaign_member_invite_id_unique" UNIQUE("invite_id")
);
--> statement-breakpoint
CREATE TABLE "campaign_reward" (
	"campaign_id" text NOT NULL,
	"encounter_id" text NOT NULL,
	"hero_id" text NOT NULL,
	"user_id" text NOT NULL,
	"xp" integer NOT NULL,
	"loot" jsonb NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_reward_campaign_id_encounter_id_hero_id_pk" PRIMARY KEY("campaign_id","encounter_id","hero_id")
);
--> statement-breakpoint
CREATE TABLE "campaign_session" (
	"id" text PRIMARY KEY NOT NULL,
	"campaign_id" text NOT NULL,
	"opened_by" text NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"participants" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "campaign" ADD CONSTRAINT "campaign_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_event" ADD CONSTRAINT "campaign_event_campaign_id_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_event" ADD CONSTRAINT "campaign_event_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_event" ADD CONSTRAINT "campaign_event_session_id_campaign_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."campaign_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_member" ADD CONSTRAINT "campaign_member_campaign_id_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_member" ADD CONSTRAINT "campaign_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_reward" ADD CONSTRAINT "campaign_reward_campaign_id_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_reward" ADD CONSTRAINT "campaign_reward_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_session" ADD CONSTRAINT "campaign_session_campaign_id_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaign"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_session" ADD CONSTRAINT "campaign_session_opened_by_user_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_one_open_session" ON "campaign_session" USING btree ("campaign_id") WHERE "campaign_session"."closed_at" is null;