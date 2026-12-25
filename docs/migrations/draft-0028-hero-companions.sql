-- RASCUNHO DE MIGRATION ADITIVA — NÃO REGISTRADA NO drizzle/meta/_journal.json ATÉ REVISÃO FORMAL
-- Referência: docs/plans/companheiros-animais-familiares.md (Seção C.4)
-- Feature flag fail-closed: ANIMAL_COMPANIONS_ENABLED=false por padrão em todos os ambientes.

CREATE TABLE IF NOT EXISTS "hero_companion" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_context" text NOT NULL,
  "owner_entity_id" text NOT NULL,
  "owner_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "campaign_id" text,
  "kind" text NOT NULL DEFAULT 'animal-companion',
  "name" text NOT NULL,
  "species_id" text NOT NULL,
  "mini_id" text NOT NULL,
  "status" text NOT NULL DEFAULT 'active',
  "config" jsonb NOT NULL,
  "vitals" jsonb NOT NULL,
  "revision" integer NOT NULL DEFAULT 1,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "hero_companion_one_active_per_owner_idx"
  ON "hero_companion" ("owner_context", "owner_entity_id", "kind")
  WHERE "status" IN ('active', 'bonding');

CREATE INDEX IF NOT EXISTS "hero_companion_owner_entity_idx"
  ON "hero_companion" ("owner_context", "owner_entity_id");

CREATE INDEX IF NOT EXISTS "hero_companion_campaign_idx"
  ON "hero_companion" ("campaign_id");
