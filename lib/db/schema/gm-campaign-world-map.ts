import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import type { GmContentVisibility } from "@/lib/game/gm-campaign/organizer";
import type {
  GmWorldMapAnchorStatus,
  GmWorldMapPinStyle,
  GmWorldMapStatus,
} from "@/lib/game/gm-campaign/world-map";
import { user } from "./auth";
import { gmAsset } from "./gm-campaign-assets";
import { gmMap } from "./gm-campaign-maps";
import { gmLocation } from "./gm-campaign-organizer";
import { gmCampaign } from "./gm-campaigns";

const time = (name: string) => timestamp(name, { withTimezone: true });
const gmCampaignRef = () =>
  text("campaign_id")
    .notNull()
    .references(() => gmCampaign.id);

export const gmWorldMap = pgTable(
  "gm_world_map",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    assetId: text("asset_id")
      .notNull()
      .references(() => gmAsset.id, { onDelete: "restrict" }),
    imageWidth: integer("image_width").notNull(),
    imageHeight: integer("image_height").notNull(),
    status: text("status").$type<GmWorldMapStatus>().notNull().default("draft"),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("gm-secret"),
    version: integer("version").notNull().default(1),
    revision: integer("revision").notNull().default(1),
    needsAnchorReview: boolean("needs_anchor_review").notNull().default(false),
    previousVersionId: text("previous_version_id"),
    publishedAt: time("published_at"),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_world_map_campaign_version_unique").on(t.campaignId, t.version),
    index("gm_world_map_campaign_idx").on(t.campaignId),
  ],
);

export const gmWorldMapPin = pgTable(
  "gm_world_map_pin",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    worldMapId: text("world_map_id")
      .notNull()
      .references(() => gmWorldMap.id, { onDelete: "cascade" }),
    locationId: text("location_id").references(() => gmLocation.id, {
      onDelete: "set null",
    }),
    linkedMapId: text("linked_map_id").references(() => gmMap.id, {
      onDelete: "set null",
    }),
    x: doublePrecision("x").notNull(),
    y: doublePrecision("y").notNull(),
    labelOverride: text("label_override"),
    pinStyle: text("pin_style")
      .$type<GmWorldMapPinStyle>()
      .notNull()
      .default("city"),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("gm-secret"),
    anchorStatus: text("anchor_status")
      .$type<GmWorldMapAnchorStatus>()
      .notNull()
      .default("confirmed"),
    notes: text("notes"),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_world_map_pin_campaign_idx").on(t.campaignId),
    index("gm_world_map_pin_world_map_idx").on(t.worldMapId),
    index("gm_world_map_pin_location_idx").on(t.locationId),
  ],
);
