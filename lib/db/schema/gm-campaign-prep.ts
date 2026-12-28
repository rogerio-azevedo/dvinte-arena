import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import type { GmContentVisibility } from "@/lib/game/gm-campaign/organizer";
import type {
  GmSceneData,
  GmSceneKind,
  GmSceneStatus,
  GmSessionPlanData,
  GmSessionPlanStatus,
} from "@/lib/game/gm-campaign/prep";
import type { GmSettlementDistributionSnapshot } from "@/lib/game/gm-campaign/session-participation";
import type { GmMapRef } from "@/lib/game/gm-campaign/types";
import { user } from "./auth";
import { gmCampaign, gmEncounter, gmSession } from "./gm-campaigns";
import { gmChapter, gmLocation } from "./gm-campaign-organizer";

const time = (name: string) => timestamp(name, { withTimezone: true });
const gmCampaignRef = () =>
  text("campaign_id")
    .notNull()
    .references(() => gmCampaign.id);

export const gmScene = pgTable(
  "gm_scene",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    chapterId: text("chapter_id").references(() => gmChapter.id),
    locationId: text("location_id").references(() => gmLocation.id),
    title: text("title").notNull(),
    kind: text("kind").$type<GmSceneKind>().notNull().default("exploration"),
    sortOrder: integer("sort_order").notNull().default(0),
    status: text("status").$type<GmSceneStatus>().notNull().default("draft"),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("gm-secret"),
    mapRef: jsonb("map_ref").$type<GmMapRef>().notNull(),
    linkedEncounterId: text("linked_encounter_id").references(() => gmEncounter.id),
    npcIds: jsonb("npc_ids").$type<string[]>().notNull().default([]),
    data: jsonb("data").$type<GmSceneData>().notNull(),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_scene_campaign_idx").on(t.campaignId),
    index("gm_scene_chapter_idx").on(t.chapterId),
  ],
);

export const gmSessionPlan = pgTable(
  "gm_session_plan",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    chapterId: text("chapter_id").references(() => gmChapter.id),
    title: text("title").notNull(),
    scheduledForLabel: text("scheduled_for_label").notNull().default(""),
    status: text("status").$type<GmSessionPlanStatus>().notNull().default("draft"),
    data: jsonb("data").$type<GmSessionPlanData>().notNull(),
    linkedSessionId: text("linked_session_id").references(() => gmSession.id),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_session_plan_campaign_idx").on(t.campaignId)],
);

export const gmSessionRecap = pgTable(
  "gm_session_recap",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id),
    version: integer("version").notNull(),
    summaryPublic: text("summary_public").notNull(),
    gmNotes: text("gm_notes"),
    decisions: jsonb("decisions").$type<string[]>().notNull().default([]),
    worldChanges: jsonb("world_changes").$type<string[]>().notNull().default([]),
    nextSessionHook: text("next_session_hook").notNull().default(""),
    chapterId: text("chapter_id").references(() => gmChapter.id),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_session_recap_version_unique").on(t.sessionId, t.version),
    index("gm_session_recap_campaign_idx").on(t.campaignId),
  ],
);

export const gmSettlement = pgTable(
  "gm_settlement",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id),
    settlementKey: text("settlement_key").notNull(),
    xpEach: integer("xp_each").notNull().default(0),
    goldGpEach: integer("gold_gp_each").notNull().default(0),
    items: jsonb("items").$type<string[]>().notNull().default([]),
    notes: text("notes").notNull().default(""),
    appliedToHeroIds: jsonb("applied_to_hero_ids").$type<string[]>().notNull().default([]),
    distribution: jsonb("distribution").$type<GmSettlementDistributionSnapshot | null>(),
    confirmedBy: text("confirmed_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_settlement_session_key_unique").on(t.sessionId, t.settlementKey),
    index("gm_settlement_campaign_idx").on(t.campaignId),
  ],
);
