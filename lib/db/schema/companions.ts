import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { CompanionEquipmentState } from "@/lib/rules/companion-equipment";
import type {
  AnimalCompanionTrickId,
  CompanionKind,
  CompanionLegacyAudit,
  CompanionLifecycleStatus,
  CompanionOwnerContext,
  CompanionVitals,
} from "@/lib/rules/companions";
import { user } from "./auth";

const time = (name: string) => timestamp(name, { withTimezone: true });

export interface HeroCompanionConfigJson {
  knownTricks: AnimalCompanionTrickId[];
  bonusTricks: AnimalCompanionTrickId[];
  feats: string[];
  skillRanks: Record<string, number>;
  bardingArmorId?: string | null;
  equipment?: CompanionEquipmentState;
  allowedGearNotes?: string[];
  notes?: string;
  legacyAudit?: CompanionLegacyAudit;
}

/**
 * Tabela aditiva de companheiros animais (e futura extensão para familiares/montarias especiais).
 * - Vinculada explicitamente ao dono (`owner_context`: `'character' | 'gm_hero'` + `owner_entity_id`).
 * - Não conta como jogador, não ocupa slot de convite e não recebe XP/loot independente.
 * - Índice único parcial garante no máximo 1 companheiro ativo ou em ritual por personagem/tipo,
 *   prevenindo duplicação por retry, reload ou transferência de dono.
 *
 * NOTA DE ROLLOUT: migration SQL e entrada no `_journal.json` devem ser geradas/aplicadas
 * somente após revisão explícita e com `ANIMAL_COMPANIONS_ENABLED=false` (fail-closed) por padrão.
 */
export const heroCompanion = pgTable(
  "hero_companion",
  {
    id: text("id").primaryKey(),
    ownerContext: text("owner_context").$type<CompanionOwnerContext>().notNull(),
    ownerEntityId: text("owner_entity_id").notNull(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id"),
    kind: text("kind").$type<CompanionKind>().notNull().default("animal-companion"),
    name: text("name").notNull(),
    speciesId: text("species_id").notNull(),
    miniId: text("mini_id").notNull(),
    status: text("status").$type<CompanionLifecycleStatus>().notNull().default("active"),
    config: jsonb("config").$type<HeroCompanionConfigJson>().notNull(),
    vitals: jsonb("vitals").$type<CompanionVitals>().notNull(),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("hero_companion_one_active_per_owner_idx")
      .on(t.ownerContext, t.ownerEntityId, t.kind)
      .where(sql`${t.status} IN ('active', 'bonding')`),
    index("hero_companion_owner_entity_idx").on(t.ownerContext, t.ownerEntityId),
    index("hero_companion_campaign_idx").on(t.campaignId),
  ],
);
