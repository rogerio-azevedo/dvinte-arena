CREATE TABLE "lobby_attempt" (
	"user_id" text NOT NULL,
	"scope" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"attempts" integer NOT NULL,
	CONSTRAINT "lobby_attempt_user_id_scope_pk" PRIMARY KEY("user_id","scope")
);
--> statement-breakpoint
ALTER TABLE "lobby" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "lobby" ADD COLUMN "password_hash" text;--> statement-breakpoint
ALTER TABLE "lobby_attempt" ADD CONSTRAINT "lobby_attempt_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;