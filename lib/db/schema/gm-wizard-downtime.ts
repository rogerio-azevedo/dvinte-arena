/** Additive B2a/B2b pilot storage. Campaign monotonic clock, study/decipher
 * evidence ledger, tick proofs, and downtime window/quote/approval tables. */
import {sql} from "drizzle-orm";
import {bigint,boolean,check,index,integer,jsonb,pgTable,text,timestamp,unique,uniqueIndex} from "drizzle-orm/pg-core";
import type {DowntimeRequest,DowntimeWindow} from "@/lib/server/wizard-downtime-lifecycle";
import {gmCampaign,gmHero,gmSession} from "./gm-campaigns";
import {user} from "./auth";

const time=(name:string)=>timestamp(name,{withTimezone:true});

export const gmWizardCampaignClock=pgTable("gm_wizard_campaign_clock",{
 campaignId:text("campaign_id").primaryKey().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 clockRevision:integer("clock_revision").notNull().default(0),
 totalGameSeconds:bigint("total_game_seconds",{mode:"number"}).notNull().default(0),
 anchoredSessionId:text("anchored_session_id").references(()=>gmSession.id,{onDelete:"set null"}),
 anchoredSessionRevision:integer("anchored_session_revision"),
 anchoredSessionClockSeconds:integer("anchored_session_clock_seconds"),
 createdAt:time("created_at").defaultNow().notNull(),
 updatedAt:time("updated_at").defaultNow().notNull(),
},t=>[
 check("gm_wizard_campaign_clock_nonneg_check",sql`${t.clockRevision}>=0 and ${t.totalGameSeconds}>=0`),
]);

export const gmWizardDowntimeWindow=pgTable("gm_wizard_downtime_window",{
 id:text("id").primaryKey(),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 sessionId:text("session_id").references(()=>gmSession.id,{onDelete:"cascade"}),
 clockMode:text("clock_mode").$type<"session"|"campaign">().notNull().default("session"),
 gmUserId:text("gm_user_id").notNull().references(()=>user.id),
 status:text("status").$type<"open"|"closed"|"invalidated">().notNull(),
 sessionRevision:integer("session_revision").notNull(),
 windowRevision:integer("window_revision").notNull(),
 fingerprint:text("fingerprint").notNull(),
 data:jsonb("data").$type<DowntimeWindow>().notNull(),
 invalidatedAt:time("invalidated_at"),
 invalidatedByUserId:text("invalidated_by_user_id").references(()=>user.id),
 createdAt:time("created_at").defaultNow().notNull(),updatedAt:time("updated_at").defaultNow().notNull(),
},t=>[
 uniqueIndex("gm_wizard_downtime_one_open_campaign").on(t.campaignId).where(sql`${t.status}='open'`),
 index("gm_wizard_downtime_session_idx").on(t.sessionId),
 check("gm_wizard_downtime_status_check",sql`${t.status} in ('open','closed','invalidated')`),
 check("gm_wizard_downtime_revision_check",sql`${t.sessionRevision}>=0 and ${t.windowRevision}>=0`),
 check("gm_wizard_downtime_clock_mode_check",sql`(${t.clockMode}='session' and ${t.sessionId} is not null) or ${t.clockMode}='campaign'`),
]);

export interface DowntimeExecutionReceipt {
 ok:true;windowId:string;status:"open"|"closed";sessionRevision:number;windowRevision:number;
 clockBeforeSeconds:number;clockAfterSeconds:number;partyAdvanceSeconds:number;
 clockMode?:"session"|"campaign";sessionId?:string|null;
 taskId?:string;taskStatus?:string;holdId?:string|null;
}

export interface DowntimeRebindRequest {
 campaignId:string;clockId:string;windowId:string;
 expectedWindowRevision:number;expectedWindowFingerprint:string;
 expectedClockRevision:number;expectedGameSeconds:number;
 actionId:string;
 command:{kind:"rebind-session";targetSessionId:string|null;targetSessionRevision:number|null;targetSessionClockSeconds:number|null};
}

export const gmWizardDowntimeQuote=pgTable("gm_wizard_downtime_quote",{
 id:text("id").primaryKey(),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 sessionId:text("session_id").references(()=>gmSession.id,{onDelete:"cascade"}),
 clockMode:text("clock_mode").$type<"session"|"campaign">().notNull().default("session"),
 /** For open quotes the ID is allocated before the window exists. */
 windowId:text("window_id").notNull(),
 requesterUserId:text("requester_user_id").notNull().references(()=>user.id),
 gmUserId:text("gm_user_id").notNull().references(()=>user.id),
 ownerUserIds:jsonb("owner_user_ids").$type<string[]>().notNull(),
 sessionRevision:integer("session_revision").notNull(),
 contextFingerprint:text("context_fingerprint").notNull(),
 requestFingerprint:text("request_fingerprint").notNull(),
 confirmationKey:text("confirmation_key").notNull(),
 request:jsonb("request").$type<DowntimeRequest|DowntimeRebindRequest>().notNull(),
 status:text("status").$type<"pending"|"executed">().notNull().default("pending"),
 receipt:jsonb("receipt").$type<DowntimeExecutionReceipt>(),
 expiresAt:time("expires_at").notNull(),
 createdAt:time("created_at").defaultNow().notNull(),executedAt:time("executed_at"),
},t=>[
 index("gm_wizard_downtime_quote_campaign_idx").on(t.campaignId,t.status,t.expiresAt),
 check("gm_wizard_downtime_quote_status_check",sql`(${t.status}='pending' and ${t.receipt} is null and ${t.executedAt} is null) or (${t.status}='executed' and ${t.receipt} is not null and ${t.executedAt} is not null)`),
]);

export const gmWizardDowntimeApproval=pgTable("gm_wizard_downtime_approval",{
 id:text("id").primaryKey(),
 quoteId:text("quote_id").notNull().references(()=>gmWizardDowntimeQuote.id,{onDelete:"cascade"}),
 userId:text("user_id").notNull().references(()=>user.id),
 role:text("role").$type<"gm-time"|"owner-time">().notNull(),
 requestFingerprint:text("request_fingerprint").notNull(),
 contextFingerprint:text("context_fingerprint").notNull(),
 approved:boolean("approved").notNull(),
 /** Each real role-specific approval has its own receipt ID. */
 approvalReceiptId:text("approval_receipt_id").notNull(),
 updatedAt:time("updated_at").defaultNow().notNull(),
},t=>[
 unique("gm_wizard_downtime_approval_identity").on(t.quoteId,t.userId,t.role),
 check("gm_wizard_downtime_approval_role_check",sql`${t.role} in ('gm-time','owner-time')`),
]);

export const gmWizardDowntimeTickLog=pgTable("gm_wizard_downtime_tick_log",{
 id:text("id").primaryKey(),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 windowId:text("window_id").notNull().references(()=>gmWizardDowntimeWindow.id,{onDelete:"cascade"}),
 quoteId:text("quote_id").notNull().unique().references(()=>gmWizardDowntimeQuote.id,{onDelete:"cascade"}),
 txid:text("txid").notNull(),
 deltaSeconds:integer("delta_seconds").notNull(),
 clockBeforeSeconds:bigint("clock_before_seconds",{mode:"number"}).notNull(),
 clockAfterSeconds:bigint("clock_after_seconds",{mode:"number"}).notNull(),
 createdAt:time("created_at").defaultNow().notNull(),
},t=>[
 index("gm_wizard_downtime_tick_log_campaign_txid_idx").on(t.campaignId,t.txid),
 check("gm_wizard_downtime_tick_log_delta_check",sql`${t.deltaSeconds}>0 and ${t.clockBeforeSeconds}>=0 and ${t.clockAfterSeconds}=${t.clockBeforeSeconds}+${t.deltaSeconds}`),
]);

export const gmWizardStudyEvidence=pgTable("gm_wizard_study_evidence",{
 id:text("id").primaryKey(),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 heroId:text("hero_id").notNull().references(()=>gmHero.id,{onDelete:"cascade"}),
 ownerUserId:text("owner_user_id").notNull().references(()=>user.id),
 gmUserId:text("gm_user_id").notNull().references(()=>user.id),
 windowId:text("window_id").references(()=>gmWizardDowntimeWindow.id,{onDelete:"set null"}),
 taskId:text("task_id"),
 kind:text("kind").$type<"decipher"|"study-check">().notNull(),
 method:text("method").$type<"read-magic"|"spellcraft-take10"|"spellcraft-adjudicated-roll">().notNull(),
 spellId:text("spell_id").notNull(),
 wizardCircle:integer("wizard_circle").notNull(),
 sourceInstanceId:text("source_instance_id").notNull(),
 sourceItemId:text("source_item_id").notNull(),
 dc:integer("dc").notNull(),
 skillRank:integer("skill_rank").notNull(),
 skillBonus:integer("skill_bonus").notNull(),
 specialistBonus:integer("specialist_bonus").notNull().default(0),
 d20Roll:integer("d20_roll"),
 totalResult:integer("total_result"),
 passed:boolean("passed").notNull(),
 gameSeconds:bigint("game_seconds",{mode:"number"}).notNull(),
 campaignDay:integer("campaign_day").notNull(),
 adjudicatedByUserId:text("adjudicated_by_user_id").notNull().references(()=>user.id),
 externalRollReceiptId:text("external_roll_receipt_id"),
 environmentSafe:boolean("environment_safe").notNull().default(true),
 createdAt:time("created_at").defaultNow().notNull(),
},t=>[
 index("gm_wizard_study_evidence_hero_spell_idx").on(t.heroId,t.spellId,t.kind,t.createdAt),
 index("gm_wizard_study_evidence_decipher_day_idx").on(t.heroId,t.sourceInstanceId,t.kind,t.campaignDay),
]);
