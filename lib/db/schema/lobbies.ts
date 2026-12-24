import type { ArenaDifficulty } from "@/lib/game/arena-difficulty";
import type { PvpTeams } from "@/lib/game/pvp";
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { character } from "./characters";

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
    ready: boolean("ready").notNull().default(false),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    joinedAt: timestamp("joined_at").defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.lobbyId, table.userId] })],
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
