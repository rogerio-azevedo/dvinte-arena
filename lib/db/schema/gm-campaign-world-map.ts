import {
  boolean,
  doublePrecision,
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
  GmWorldMapAnchorStatus,
  GmWorldMapExplorationStatus,
  GmWorldMapJourneyEventKind,
  GmWorldMapPinStyle,
  GmWorldMapPoint,
  GmWorldMapRevealScope,
  GmWorldMapRouteStatus,
  GmWorldMapRouteTravelType,
  GmWorldMapScale,
  GmWorldMapStatus,
} from "@/lib/game/gm-campaign/world-map";
import { user } from "./auth";
import { gmAsset } from "./gm-campaign-assets";
import { gmMap } from "./gm-campaign-maps";
import { gmChapter, gmLocation } from "./gm-campaign-organizer";
import { gmCampaign, gmEncounter } from "./gm-campaigns";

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
    mapScale: text("map_scale").$type<GmWorldMapScale>().notNull().default("world"),
    parentPinId: text("parent_pin_id"),
    fogEnabled: boolean("fog_enabled").notNull().default(false),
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
    linkedMapVisibleToPlayers: boolean("linked_map_visible_to_players")
      .notNull()
      .default(false),
    linkedChapterIds: jsonb("linked_chapter_ids").$type<string[]>().notNull().default([]),
    linkedAssetIds: jsonb("linked_asset_ids").$type<string[]>().notNull().default([]),
    linkedEncounterIds: jsonb("linked_encounter_ids").$type<string[]>().notNull().default([]),
    childWorldMapId: text("child_world_map_id").references(() => gmWorldMap.id, {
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
    revealScope: text("reveal_scope")
      .$type<GmWorldMapRevealScope>()
      .notNull()
      .default("gm-secret"),
    revealedToUserIds: jsonb("revealed_to_user_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    explorationStatus: text("exploration_status")
      .$type<GmWorldMapExplorationStatus>()
      .notNull()
      .default("unexplored"),
    revealRadius: doublePrecision("reveal_radius").notNull().default(0.12),
    discoveredAt: time("discovered_at"),
    visitedAt: time("visited_at"),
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

export const gmWorldMapRoute = pgTable(
  "gm_world_map_route",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    worldMapId: text("world_map_id")
      .notNull()
      .references(() => gmWorldMap.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    fromPinId: text("from_pin_id").references(() => gmWorldMapPin.id, {
      onDelete: "set null",
    }),
    toPinId: text("to_pin_id").references(() => gmWorldMapPin.id, {
      onDelete: "set null",
    }),
    waypoints: jsonb("waypoints").$type<GmWorldMapPoint[]>().notNull().default([]),
    distanceValue: doublePrecision("distance_value"),
    distanceUnit: text("distance_unit").notNull().default(""),
    durationDays: doublePrecision("duration_days"),
    travelType: text("travel_type")
      .$type<GmWorldMapRouteTravelType>()
      .notNull()
      .default("road"),
    status: text("status")
      .$type<GmWorldMapRouteStatus>()
      .notNull()
      .default("draft"),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("gm-secret"),
    revealScope: text("reveal_scope")
      .$type<GmWorldMapRevealScope>()
      .notNull()
      .default("gm-secret"),
    revealedToUserIds: jsonb("revealed_to_user_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    color: text("color").notNull().default("#e0a958"),
    publicNotes: text("public_notes").notNull().default(""),
    privateHazards: text("private_hazards"),
    privateNotes: text("private_notes"),
    isCurrentRoute: boolean("is_current_route").notNull().default(false),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_world_map_route_campaign_idx").on(t.campaignId),
    index("gm_world_map_route_world_map_idx").on(t.worldMapId),
  ],
);

export const gmWorldMapPartyState = pgTable(
  "gm_world_map_party_state",
  {
    worldMapId: text("world_map_id")
      .primaryKey()
      .references(() => gmWorldMap.id, { onDelete: "cascade" }),
    campaignId: gmCampaignRef(),
    x: doublePrecision("x").notNull(),
    y: doublePrecision("y").notNull(),
    currentPinId: text("current_pin_id").references(() => gmWorldMapPin.id, {
      onDelete: "set null",
    }),
    activeRouteId: text("active_route_id").references(() => gmWorldMapRoute.id, {
      onDelete: "set null",
    }),
    label: text("label").notNull().default("Grupo"),
    statusNote: text("status_note").notNull().default(""),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("public"),
    revision: integer("revision").notNull().default(1),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => user.id),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_world_map_party_state_campaign_idx").on(t.campaignId)],
);

export const gmWorldMapJourneyEvent = pgTable(
  "gm_world_map_journey_event",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    worldMapId: text("world_map_id")
      .notNull()
      .references(() => gmWorldMap.id, { onDelete: "cascade" }),
    routeId: text("route_id").references(() => gmWorldMapRoute.id, {
      onDelete: "set null",
    }),
    pinId: text("pin_id").references(() => gmWorldMapPin.id, {
      onDelete: "set null",
    }),
    chapterId: text("chapter_id").references(() => gmChapter.id, {
      onDelete: "set null",
    }),
    encounterId: text("encounter_id").references(() => gmEncounter.id, {
      onDelete: "set null",
    }),
    kind: text("kind")
      .$type<GmWorldMapJourneyEventKind>()
      .notNull()
      .default("event"),
    title: text("title").notNull(),
    dayLabel: text("day_label").notNull().default(""),
    publicSummary: text("public_summary").notNull().default(""),
    privateNotes: text("private_notes"),
    x: doublePrecision("x"),
    y: doublePrecision("y"),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("gm-secret"),
    revealScope: text("reveal_scope")
      .$type<GmWorldMapRevealScope>()
      .notNull()
      .default("gm-secret"),
    revealedToUserIds: jsonb("revealed_to_user_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    sortOrder: integer("sort_order").notNull().default(0),
    occurredAt: time("occurred_at").defaultNow().notNull(),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_world_map_journey_campaign_idx").on(t.campaignId),
    index("gm_world_map_journey_world_map_idx").on(t.worldMapId),
    index("gm_world_map_journey_encounter_idx").on(t.encounterId),
  ],
);
