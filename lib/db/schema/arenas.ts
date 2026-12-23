import { integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { ArenaTrade } from "@/lib/game/trade";
import type { CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";
import { user } from "./auth";
import { character } from "./characters";
import { lobby } from "./lobbies";

export const arena = pgTable("arena", {
  id: text("id").primaryKey(),
  mode: text("mode").$type<"hotseat" | "multiplayer" | "pvp">().notNull(),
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
});

export const arenaParticipant = pgTable(
  "arena_participant",
  {
    arenaId: text("arena_id")
      .notNull()
      .references(() => arena.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    characterId: text("character_id")
      .notNull()
      .references(() => character.id, { onDelete: "cascade" }),
    buildSnapshot: jsonb("build_snapshot").$type<CharacterBuild>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.arenaId, table.userId] })],
);
