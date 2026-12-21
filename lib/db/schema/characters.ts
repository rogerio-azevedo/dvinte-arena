import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { CharacterBuild } from "@/lib/rules/types";
import { user } from "./auth";

export const character = pgTable("character", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  raceId: text("race_id").notNull(),
  classId: text("class_id").notNull(),
  level: integer("level").notNull(),
  xp: integer("xp").notNull(),
  build: jsonb("build").$type<CharacterBuild>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  deletedAt: timestamp("deleted_at"),
});

export const characterProgress = pgTable("character_progress", {
  id: text("id").primaryKey(),
  characterId: text("character_id")
    .notNull()
    .references(() => character.id, { onDelete: "cascade" }),
  arenaId: text("arena_id"),
  stage: integer("stage").notNull(),
  xpGained: integer("xp_gained").notNull(),
  levelBefore: integer("level_before").notNull(),
  levelAfter: integer("level_after").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
