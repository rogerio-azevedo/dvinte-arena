import type { ArenaDifficulty } from "@/lib/game/arena-difficulty";
import type { ArenaParticipantSourceKind } from "@/lib/game/arena-sandbox";
import type { PvpTeams } from "@/lib/game/pvp";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { character } from "./characters";
import { gmCampaign, gmHero } from "./gm-campaigns";

export const lobby = pgTable("lobby", {
  id: text("id").primaryKey(),
  name: text("name"),
  passwordHash: text("password_hash"),
  code: text("code").notNull().unique(),
  hostId: text("host_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  status: text("status").$type<"open" | "running" | "closed">().notNull(),
  difficulty: text("difficulty")
    .$type<ArenaDifficulty>()
    .notNull()
    .default("adventurer"),
  pvpTeams: jsonb("pvp_teams").$type<PvpTeams>(),
  arenaId: text("arena_id"),
  startsAt: timestamp("starts_at"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const lobbyPlayer = pgTable(
  "lobby_player",
  {
    lobbyId: text("lobby_id")
      .notNull()
      .references(() => lobby.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    characterId: text("character_id").references(() => character.id, {
      onDelete: "set null",
    }),
    heroSourceKind: text("hero_source_kind").$type<ArenaParticipantSourceKind>(),
    gmCampaignId: text("gm_campaign_id").references(() => gmCampaign.id, {
      onDelete: "set null",
    }),
    gmHeroId: text("gm_hero_id").references(() => gmHero.id, {
      onDelete: "set null",
    }),
    heroSourceRevision: text("hero_source_revision"),
    ready: boolean("ready").notNull().default(false),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    joinedAt: timestamp("joined_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.lobbyId, table.userId] }),
    check(
      "lobby_player_source_kind_check",
      sql`${table.heroSourceKind} is null or ${table.heroSourceKind} in ('account-character', 'campaign-hero')`,
    ),
    check(
      "lobby_player_source_exclusive_check",
      sql`not (${table.characterId} is not null and (${table.gmCampaignId} is not null or ${table.gmHeroId} is not null))`,
    ),
    check(
      "lobby_player_campaign_pair_check",
      sql`(${table.gmCampaignId} is null) = (${table.gmHeroId} is null)`,
    ),
    check(
      "lobby_player_source_discriminator_check",
      sql`(${table.heroSourceKind} is distinct from 'account-character' or (${table.gmCampaignId} is null and ${table.gmHeroId} is null)) and (${table.heroSourceKind} is distinct from 'campaign-hero' or ${table.characterId} is null)`,
    ),
  ],
);

export const lobbyAttempt = pgTable(
  "lobby_attempt",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.scope] })],
);
