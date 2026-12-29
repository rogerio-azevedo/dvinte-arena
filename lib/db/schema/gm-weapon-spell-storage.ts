/** Additive private QA ledger. No public controller enables load/discharge. */
import {sql} from "drizzle-orm";
import {boolean,check,integer,jsonb,pgTable,text,timestamp,uniqueIndex} from "drizzle-orm/pg-core";
import {gmCampaign,gmHero} from "./gm-campaigns";
import {user} from "./auth";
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
