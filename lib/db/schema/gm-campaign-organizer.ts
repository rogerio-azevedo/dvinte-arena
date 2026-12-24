import {
  type AnyPgColumn,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import type {
  GmCampaignMode,
  GmChapterData,
  GmChapterStatus,
  GmContentVisibility,
  GmEntryKind,
  GmEntrySourceFormat,
  GmLocationKind,
  GmNarrativeHook,
  GmNpcAttitude,
  GmNpcStatus,
  GmProgressionMethod,
} from "@/lib/game/gm-campaign/organizer";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import { user } from "./auth";
import { gmAsset } from "./gm-campaign-assets";
import { gmCampaign, gmCreature, gmHero } from "./gm-campaigns";

const time = (name: string) => timestamp(name, { withTimezone: true });
const gmCampaignRef = () =>
  text("campaign_id")
    .notNull()
    .references(() => gmCampaign.id);

export const gmCampaignProfile = pgTable("gm_campaign_profile", {
  campaignId: text("campaign_id")
    .primaryKey()
    .references(() => gmCampaign.id),
  mode: text("mode").$type<GmCampaignMode>().notNull().default("fresh"),
  worldName: text("world_name").notNull().default(""),
  premisePrivate: text("premise_private"),
  rulesVariant: text("rules_variant").notNull().default("D&D 3.5 SRD"),
  progressionMethod: text("progression_method")
    .$type<GmProgressionMethod>()
    .notNull()
    .default("milestone"),
  startingLevel: integer("starting_level").notNull().default(1),
  currentChapterId: text("current_chapter_id"),
  currentWhereWeAre: text("current_where_we_are").notNull().default(""),
  nextSessionNote: text("next_session_note").notNull().default(""),
  narrativePending: jsonb("narrative_pending")
    .$type<GmNarrativeHook[]>()
    .notNull()
    .default([]),
  revision: integer("revision").notNull().default(1),
  createdAt: time("created_at").defaultNow().notNull(),
  updatedAt: time("updated_at").defaultNow().notNull(),
});

export const gmChapter = pgTable(
  "gm_chapter",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    chapterNumber: integer("chapter_number").notNull().default(1),
    sortOrder: integer("sort_order").notNull().default(0),
    title: text("title").notNull(),
    status: text("status").$type<GmChapterStatus>().notNull().default("not_started"),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("gm-secret"),
    data: jsonb("data").$type<GmChapterData>().notNull(),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_chapter_campaign_idx").on(t.campaignId)],
);

export const gmLocation = pgTable(
  "gm_location",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    parentLocationId: text("parent_location_id"),
    name: text("name").notNull(),
    kind: text("kind").$type<GmLocationKind>().notNull().default("settlement"),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("public"),
    publicDescription: text("public_description").notNull().default(""),
    privateNotes: text("private_notes"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_location_campaign_idx").on(t.campaignId)],
);

export const gmNpc = pgTable(
  "gm_npc",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    locationId: text("location_id").references(() => gmLocation.id, {
      onDelete: "set null",
    }),
    creatureId: text("creature_id").references(() => gmCreature.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    titleRole: text("title_role").notNull().default(""),
    portraitTokenId: text("portrait_token_id"),
    portraitAssetId: text("portrait_asset_id").references(
      (): AnyPgColumn => gmAsset.id,
      { onDelete: "set null" },
    ),
    faction: text("faction").notNull().default(""),
    attitude: text("attitude").$type<GmNpcAttitude>().notNull().default("neutral"),
    status: text("status").$type<GmNpcStatus>().notNull().default("alive"),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("public"),
    publicDescription: text("public_description").notNull().default(""),
    secrets: text("secrets"),
    goals: text("goals"),
    inventoryNotes: text("inventory_notes"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_npc_campaign_idx").on(t.campaignId)],
);

export const gmCampaignEntry = pgTable(
  "gm_campaign_entry",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    chapterId: text("chapter_id").references(() => gmChapter.id, {
      onDelete: "set null",
    }),
    kind: text("kind").$type<GmEntryKind>().notNull().default("recap"),
    title: text("title").notNull(),
    approxDateLabel: text("approx_date_label").notNull().default(""),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("gm-secret"),
    body: text("body").notNull().default(""),
    privateNotes: text("private_notes"),
    sourceFormat: text("source_format")
      .$type<GmEntrySourceFormat>()
      .notNull()
      .default("manual"),
    sourceFilename: text("source_filename"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    contentHash: text("content_hash").notNull().default(""),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_campaign_entry_campaign_idx").on(t.campaignId)],
);

export const gmCampaignRoster = pgTable(
  "gm_campaign_roster",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    name: text("name").notNull(),
    playerLabel: text("player_label").notNull().default(""),
    raceId: text("race_id").notNull().default("human"),
    classId: text("class_id").notNull().default("fighter"),
    level: integer("level").notNull().default(1),
    build: jsonb("build").$type<CharacterBuild>().notNull(),
    vitals: jsonb("vitals").$type<HeroVitals>().notNull(),
    publicSummary: text("public_summary").notNull().default(""),
    privateNotes: text("private_notes"),
    claimedByUserId: text("claimed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    linkedHeroId: text("linked_hero_id").references(() => gmHero.id, {
      onDelete: "set null",
    }),
    revision: integer("revision").notNull().default(1),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_campaign_roster_campaign_idx").on(t.campaignId)],
);

export const gmImportBatch = pgTable(
  "gm_import_batch",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadHash: text("payload_hash").notNull(),
    receipt: jsonb("receipt").$type<Record<string, unknown>>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_import_batch_idempotency").on(
      t.campaignId,
      t.actorId,
      t.idempotencyKey,
    ),
    index("gm_import_batch_campaign_idx").on(t.campaignId),
  ],
);
