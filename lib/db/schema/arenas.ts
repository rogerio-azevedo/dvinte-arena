import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  ArenaParticipantSourceKind,
  ArenaProgressionPolicy,
} from "@/lib/game/arena-sandbox";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { ArenaTrade } from "@/lib/game/trade";
import type { CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";
import { user } from "./auth";
import { character } from "./characters";
import { gmCampaign, gmHero } from "./gm-campaigns";
import { lobby } from "./lobbies";

export const arena = pgTable(
  "arena",
  {
    id: text("id").primaryKey(),
    mode: text("mode").$type<"hotseat" | "multiplayer" | "pvp">().notNull(),
    progressionPolicy: text("progression_policy")
      .$type<ArenaProgressionPolicy>()
      .notNull()
      .default("legacy-persistent"),
    lobbyId: text("lobby_id").references(() => lobby.id, { onDelete: "set null" }),
    stage: integer("stage").notNull(),
    seed: integer("seed").notNull(),
    title: text("title").notNull(),
    combat: jsonb("combat").$type<CombatState>().notNull(),
    actionLog: jsonb("action_log").$type<CombatAction[]>().notNull(),
    status: text("status").$type<CombatState["status"]>().notNull(),
    version: integer("version").notNull().default(1),
    settledStage: integer("settled_stage"),
    reward: jsonb("reward").$type<StageReward | null>(),
    damageHistory: jsonb("damage_history").$type<DamageTally>().notNull().default({}),
    trades: jsonb("trades").$type<ArenaTrade[]>().notNull().default([]),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    check(
      "arena_progression_policy_check",
      sql`${table.progressionPolicy} in ('legacy-persistent', 'sandbox')`,
    ),
  ],
);

export const arenaParticipant = pgTable(
  "arena_participant",
  {
    arenaId: text("arena_id")
      .notNull()
      .references(() => arena.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /**
     * FK legada preenchida exclusivamente para participantes `account-character`
     * em arenas `legacy-persistent`. Permanece NULL em arenas `sandbox` para que
     * nenhum escritor legado consiga casar linhas sandbox com a tabela `character`.
     */
    characterId: text("character_id").references(() => character.id, {
      onDelete: "set null",
    }),
    instanceId: text("instance_id").notNull(),
    sourceKind: text("source_kind")
      .$type<ArenaParticipantSourceKind>()
      .notNull()
      .default("account-character"),
    sourceCharacterId: text("source_character_id").references(() => character.id, {
      onDelete: "set null",
    }),
    sourceCampaignId: text("source_campaign_id").references(() => gmCampaign.id, {
      onDelete: "set null",
    }),
    sourceGmHeroId: text("source_gm_hero_id").references(() => gmHero.id, {
      onDelete: "set null",
    }),
    sourceRevision: text("source_revision"),
    initialBuildSnapshot: jsonb("initial_build_snapshot").$type<CharacterBuild>(),
    buildSnapshot: jsonb("build_snapshot").$type<CharacterBuild>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.arenaId, table.userId] }),
    uniqueIndex("arena_participant_arena_instance_uidx").on(
      table.arenaId,
      table.instanceId,
    ),
    index("arena_participant_source_gm_hero_idx").on(
      table.sourceCampaignId,
      table.sourceGmHeroId,
    ),
    check(
      "arena_participant_source_kind_check",
      sql`${table.sourceKind} in ('account-character', 'campaign-hero')`,
    ),
    check(
      "arena_participant_source_exclusive_check",
      sql`not ((${table.characterId} is not null or ${table.sourceCharacterId} is not null) and (${table.sourceCampaignId} is not null or ${table.sourceGmHeroId} is not null))`,
    ),
    check(
      "arena_participant_campaign_pair_check",
      sql`(${table.sourceCampaignId} is null) = (${table.sourceGmHeroId} is null)`,
    ),
    check(
      "arena_participant_source_discriminator_check",
      sql`(${table.sourceKind} <> 'account-character' or (${table.sourceCampaignId} is null and ${table.sourceGmHeroId} is null)) and (${table.sourceKind} <> 'campaign-hero' or (${table.characterId} is null and ${table.sourceCharacterId} is null))`,
    ),
  ],
);
