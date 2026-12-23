import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import type {
  GmMapCategory,
  GmMapDraft,
  GmMapRevisionData,
  GmMapStatus,
} from "@/lib/game/gm-campaign/map-draft";
import { user } from "./auth";
import { gmCampaign } from "./gm-campaigns";

const time = (name: string) => timestamp(name, { withTimezone: true });
const gmCampaignRef = () =>
  text("campaign_id")
    .notNull()
    .references(() => gmCampaign.id);

export const gmMap = pgTable(
  "gm_map",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").$type<GmMapCategory>().notNull().default("dungeon"),
    status: text("status").$type<GmMapStatus>().notNull().default("draft"),
    favorite: boolean("favorite").notNull().default(false),
    sourcePresetId: text("source_preset_id"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    draft: jsonb("draft").$type<GmMapDraft>().notNull(),
    thumbnailSvg: text("thumbnail_svg"),
    latestRevisionId: text("latest_revision_id"),
    latestRevisionNumber: integer("latest_revision_number").notNull().default(0),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_map_campaign_idx").on(t.campaignId)],
);

export const gmMapRevision = pgTable(
  "gm_map_revision",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    mapId: text("map_id")
      .notNull()
      .references(() => gmMap.id),
    revisionNumber: integer("revision_number").notNull(),
    data: jsonb("data").$type<GmMapRevisionData>().notNull(),
    publishedAt: time("published_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_map_rev_unique").on(t.mapId, t.revisionNumber),
    index("gm_map_rev_campaign_idx").on(t.campaignId),
  ],
);
