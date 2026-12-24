import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  GmArtifactCategory,
  GmArtifactCustodyAction,
  GmArtifactEquipState,
  GmArtifactEquipmentBase,
  GmArtifactHolderKind,
  GmArtifactPower,
  GmArtifactPowerCharges,
  GmArtifactRevelationStatus,
  GmArtifactState,
  GmArtifactVisibility,
} from "@/lib/game/gm-campaign/artifacts";
import { user } from "./auth";
import { gmAsset } from "./gm-campaign-assets";
import { gmCampaign, gmSession } from "./gm-campaigns";

const time = (name: string) => timestamp(name, { withTimezone: true });
const gmCampaignRef = () =>
  text("campaign_id")
    .notNull()
    .references(() => gmCampaign.id);

export const gmArtifactDefinition = pgTable(
  "gm_artifact_definition",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    name: text("name").notNull(),
    category: text("category").$type<GmArtifactCategory>().notNull().default("relic"),
    equipmentBase: jsonb("equipment_base").$type<GmArtifactEquipmentBase | null>(),
    descriptionPublic: text("description_public").notNull().default(""),
    notesGm: text("notes_gm"),
    artAssetId: text("art_asset_id").references(() => gmAsset.id, {
      onDelete: "set null",
    }),
    uniqueInCampaign: boolean("unique_in_campaign").notNull().default(true),
    visibility: text("visibility").$type<GmArtifactVisibility>().notNull().default("holder-only"),
    state: text("state").$type<GmArtifactState>().notNull().default("draft"),
    powers: jsonb("powers").$type<GmArtifactPower[]>().notNull().default([]),
    homebrew: boolean("homebrew").notNull().default(true),
    revision: integer("revision").notNull().default(1),
    publishedAt: time("published_at"),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_artifact_def_campaign_idx").on(t.campaignId)],
);

export const gmArtifactInstance = pgTable(
  "gm_artifact_instance",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    definitionId: text("definition_id")
      .notNull()
      .references(() => gmArtifactDefinition.id),
    definitionRevision: integer("definition_revision").notNull().default(1),
    uniqueEnforced: boolean("unique_enforced").notNull().default(true),
    holderKind: text("holder_kind").$type<GmArtifactHolderKind>().notNull().default("vault"),
    holderId: text("holder_id"),
    equipState: text("equip_state").$type<GmArtifactEquipState>().notNull().default("stored"),
    identified: boolean("identified").notNull().default(true),
    powerCharges: jsonb("power_charges").$type<GmArtifactPowerCharges>().notNull().default({}),
    restEpoch: integer("rest_epoch").notNull().default(1),
    provenance: text("provenance").notNull().default(""),
    notesGm: text("notes_gm"),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_artifact_inst_campaign_idx").on(t.campaignId),
    index("gm_artifact_inst_holder_idx").on(t.campaignId, t.holderKind, t.holderId),
    uniqueIndex("gm_artifact_inst_unique_active_idx")
      .on(t.campaignId, t.definitionId)
      .where(sql`${t.uniqueEnforced} = true AND ${t.holderKind} <> 'destroyed'`),
  ],
);

export const gmArtifactCustodyLog = pgTable(
  "gm_artifact_custody_log",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    definitionId: text("definition_id")
      .notNull()
      .references(() => gmArtifactDefinition.id),
    instanceId: text("instance_id").references(() => gmArtifactInstance.id, {
      onDelete: "set null",
    }),
    sessionId: text("session_id").references(() => gmSession.id, {
      onDelete: "set null",
    }),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id),
    action: text("action").$type<GmArtifactCustodyAction>().notNull(),
    fromHolderKind: text("from_holder_kind").$type<GmArtifactHolderKind>(),
    fromHolderId: text("from_holder_id"),
    toHolderKind: text("to_holder_kind").$type<GmArtifactHolderKind>(),
    toHolderId: text("to_holder_id"),
    summary: text("summary").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown> | null>(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_artifact_log_campaign_idx").on(t.campaignId),
    index("gm_artifact_log_instance_idx").on(t.instanceId),
  ],
);

export const gmArtifactRevelation = pgTable(
  "gm_artifact_revelation",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    instanceId: text("instance_id")
      .notNull()
      .references(() => gmArtifactInstance.id, { onDelete: "cascade" }),
    powerId: text("power_id").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    title: text("title").notNull(),
    draftText: text("draft_text").notNull().default(""),
    draftAssetId: text("draft_asset_id").references(() => gmAsset.id, {
      onDelete: "set null",
    }),
    status: text("status").$type<GmArtifactRevelationStatus>().notNull().default("draft"),
    publishedTitle: text("published_title"),
    publishedText: text("published_text"),
    publishedAssetId: text("published_asset_id").references(() => gmAsset.id, {
      onDelete: "set null",
    }),
    audienceUserIds: jsonb("audience_user_ids").$type<string[]>().notNull().default([]),
    revokedUserIds: jsonb("revoked_user_ids").$type<string[]>().notNull().default([]),
    revealedAt: time("revealed_at"),
    revealedSessionId: text("revealed_session_id").references(() => gmSession.id, {
      onDelete: "set null",
    }),
    revokedAt: time("revoked_at"),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_artifact_rev_campaign_idx").on(t.campaignId),
    index("gm_artifact_rev_instance_idx").on(t.instanceId),
  ],
);
