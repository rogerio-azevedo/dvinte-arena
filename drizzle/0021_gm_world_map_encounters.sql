ALTER TABLE "gm_world_map_journey_event" ADD COLUMN "encounter_id" text;--> statement-breakpoint
ALTER TABLE "gm_world_map_pin" ADD COLUMN "linked_encounter_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "gm_world_map_journey_event" ADD CONSTRAINT "gm_world_map_journey_event_encounter_id_gm_encounter_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."gm_encounter"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gm_world_map_journey_encounter_idx" ON "gm_world_map_journey_event" USING btree ("encounter_id");