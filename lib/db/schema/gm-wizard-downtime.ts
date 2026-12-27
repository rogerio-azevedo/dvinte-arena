/** Additive B2a pilot storage. No C1 volume or actual resource hold, no public
 * route or MCP tool yet. Window is strictly bound to a single GM scene session. */
import {sql} from "drizzle-orm";
import {boolean,check,index,integer,jsonb,pgTable,text,timestamp,unique,uniqueIndex} from "drizzle-orm/pg-core";
import type {DowntimeRequest,DowntimeWindow} from "@/lib/server/wizard-downtime-lifecycle";
import {gmCampaign,gmSession} from "./gm-campaigns";
import {user} from "./auth";

const time=(name:string)=>timestamp(name,{withTimezone:true});
export const gmWizardDowntimeWindow=pgTable("gm_wizard_downtime_window",{
 id:text("id").primaryKey(),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 sessionId:text("session_id").notNull().references(()=>gmSession.id,{onDelete:"cascade"}),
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
]);

export interface DowntimeExecutionReceipt {
 ok:true;windowId:string;status:"open"|"closed";sessionRevision:number;windowRevision:number;
 clockBeforeSeconds:number;clockAfterSeconds:number;partyAdvanceSeconds:number;
}
export const gmWizardDowntimeQuote=pgTable("gm_wizard_downtime_quote",{
 id:text("id").primaryKey(),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 sessionId:text("session_id").notNull().references(()=>gmSession.id,{onDelete:"cascade"}),
 /** For open quotes the ID is allocated before the window exists. */
 windowId:text("window_id").notNull(),
 requesterUserId:text("requester_user_id").notNull().references(()=>user.id),
 gmUserId:text("gm_user_id").notNull().references(()=>user.id),
 ownerUserIds:jsonb("owner_user_ids").$type<string[]>().notNull(),
 sessionRevision:integer("session_revision").notNull(),
 contextFingerprint:text("context_fingerprint").notNull(),
 requestFingerprint:text("request_fingerprint").notNull(),
 confirmationKey:text("confirmation_key").notNull(),
 request:jsonb("request").$type<DowntimeRequest>().notNull(),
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
