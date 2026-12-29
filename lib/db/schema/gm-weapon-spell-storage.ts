/** Additive private QA ledger. No public controller enables load/discharge. */
import {sql} from "drizzle-orm";
import {boolean,check,integer,jsonb,pgTable,text,timestamp,uniqueIndex} from "drizzle-orm/pg-core";
import {gmCampaign,gmHero} from "./gm-campaigns";
import {user} from "./auth";
import type {InventoryItemInstance} from "@/lib/data/compendium/schema";
import type {SpellStoragePreview} from "@/lib/rules/equipment-property-runtime/spell-storing-contract";
export interface WeaponSpellStorageRequest {
  requestId:string;ownerId:string;heroId:string;instanceId:string;sessionId:string;runId:string;entryId:string;expectedSessionRevision:number;
}
export const gmWeaponSpellStorage=pgTable("gm_weapon_spell_storage",{
  id:text("id").primaryKey(),campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
  heroId:text("hero_id").notNull().references(()=>gmHero.id,{onDelete:"cascade"}),ownerId:text("owner_id").notNull().references(()=>user.id,{onDelete:"cascade"}),
  instanceId:text("instance_id").notNull(),revision:integer("revision").notNull(),state:jsonb("state").$type<SpellStoragePreview>().notNull(),
  requestId:text("request_id"),request:jsonb("request").$type<WeaponSpellStorageRequest>(),createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(),updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull(),
},t=>[
  uniqueIndex("gm_weapon_spell_storage_instance_uq").on(t.campaignId,t.instanceId),
  uniqueIndex("gm_weapon_spell_storage_request_uq").on(t.requestId),
  check("gm_weapon_spell_storage_identity_check",sql`(${t.state}->>'version'='spell-storing-preview-v1' and ${t.state}->>'scopeId'=${t.campaignId} and ${t.state}->>'actorId'=${t.heroId} and ${t.state}->>'ownerId'=${t.ownerId} and ${t.state}->>'instanceId'=${t.instanceId} and ${t.state}->>'revision'=${t.revision}::text and ${t.revision}>=0) is true`),
  check("gm_weapon_spell_storage_request_check",sql`((${t.requestId} is null and ${t.request} is null) or (${t.requestId} is not null and ${t.request} is not null and ${t.request}->>'requestId'=${t.requestId} and ${t.request}->>'heroId'=${t.heroId} and ${t.request}->>'ownerId'=${t.ownerId} and ${t.request}->>'instanceId'=${t.instanceId})) is true`),
]);

/** Explicit GM campaign opt-in. OFF by row absence; disable drains existing charges. */
export const gmWeaponSpellStoragePolicy=pgTable("gm_weapon_spell_storage_policy",{
  campaignId:text("campaign_id").primaryKey().references(()=>gmCampaign.id,{onDelete:"cascade"}),
  enabled:boolean("enabled").notNull().default(false),revision:integer("revision").notNull().default(1),
  updatedBy:text("updated_by").references(()=>user.id,{onDelete:"set null"}),
  updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[check("gm_weapon_spell_storage_policy_revision",sql`${t.revision}>0`)]);

/** Immutable quote/consent for transfer or out-of-campaign disposal of a loaded object. */
export const gmWeaponSpellStorageCustodyRequest=pgTable("gm_weapon_spell_storage_custody_request",{
  id:text("id").primaryKey(),campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
  instanceId:text("instance_id").notNull(),kind:text("kind").$type<"transfer"|"sell"|"destroy"|"account-removal">().notNull(),
  fromHeroId:text("from_hero_id").notNull().references(()=>gmHero.id,{onDelete:"cascade"}),
  fromOwnerId:text("from_owner_id").notNull().references(()=>user.id,{onDelete:"cascade"}),
  toHeroId:text("to_hero_id").references(()=>gmHero.id,{onDelete:"cascade"}),
  toOwnerId:text("to_owner_id").references(()=>user.id,{onDelete:"cascade"}),
  expectedLedgerRevision:integer("expected_ledger_revision").notNull(),expectedFromRevision:integer("expected_from_revision").notNull(),
  expectedToRevision:integer("expected_to_revision"),
  item:jsonb("item").$type<InventoryItemInstance>().notNull(),saleCp:integer("sale_cp"),
  status:text("status").$type<"pending"|"completed"|"declined"|"expired">().notNull().default("pending"),
  decidedBy:text("decided_by").references(()=>user.id,{onDelete:"set null"}),
  createdAt:timestamp("created_at",{withTimezone:true}).notNull(),expiresAt:timestamp("expires_at",{withTimezone:true}).notNull(),
  decidedAt:timestamp("decided_at",{withTimezone:true}),
},t=>[
  uniqueIndex("gm_weapon_storage_custody_open_uq").on(t.campaignId,t.instanceId).where(sql`${t.status}='pending'`),
  check("gm_weapon_storage_custody_request_kind",sql`${t.kind} IN ('transfer','sell','destroy','account-removal')`),
  check("gm_weapon_storage_custody_request_status",sql`${t.status} IN ('pending','completed','declined','expired')`),
  check("gm_weapon_storage_custody_request_target",sql`(${t.kind}='transfer' AND ${t.toHeroId} IS NOT NULL AND ${t.toOwnerId} IS NOT NULL AND ${t.expectedToRevision} IS NOT NULL AND ${t.saleCp} IS NULL) OR (${t.kind}='sell' AND ${t.toHeroId} IS NULL AND ${t.toOwnerId} IS NULL AND ${t.expectedToRevision} IS NULL AND ${t.saleCp} IS NOT NULL AND ${t.saleCp}>=0) OR (${t.kind} IN ('destroy','account-removal') AND ${t.toHeroId} IS NULL AND ${t.toOwnerId} IS NULL AND ${t.expectedToRevision} IS NULL AND ${t.saleCp} IS NULL)`),
]);
