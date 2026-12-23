import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { GmContentVisibility } from "@/lib/game/gm-campaign/organizer";
import type { GmAssetKind } from "@/lib/server/gm-campaign/asset-validation";
import { user } from "./auth";
import { gmMap } from "./gm-campaign-maps";
import { gmCampaignEntry } from "./gm-campaign-organizer";
import { gmCampaign } from "./gm-campaigns";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const gmAsset = pgTable(
  "gm_asset",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id),
    kind: text("kind").$type<GmAssetKind>().notNull(),
    visibility: text("visibility")
      .$type<GmContentVisibility>()
      .notNull()
      .default("gm-secret"),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    storageProvider: text("storage_provider").notNull().default("r2"),
    storageKey: text("storage_key").notNull(),
    extractedText: text("extracted_text"),
    linkedMapId: text("linked_map_id").references(() => gmMap.id, {
      onDelete: "set null",
    }),
    linkedEntryId: text("linked_entry_id").references(() => gmCampaignEntry.id, {
      onDelete: "set null",
    }),
    archivedAt: time("archived_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_asset_campaign_idx").on(t.campaignId)],
);
