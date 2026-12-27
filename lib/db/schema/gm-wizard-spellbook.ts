/** C1B physical-volume metadata only. No item creation, copying, consumption,
 * purchase, inventory hold or spell learning. Historical receipts immutable. */
import {sql} from "drizzle-orm";
import {boolean,check,index,integer,jsonb,pgTable,text,timestamp,unique} from "drizzle-orm/pg-core";
import type {LegacyVolumeLayoutInput,SpellbookVolumesV1} from "@/lib/server/wizard-spellbook-volumes";
import {gmCampaign,gmHero} from "./gm-campaigns";
import {user} from "./auth";
const time=(n:string)=>timestamp(n,{withTimezone:true});
export interface SpellbookReconciliationReceipt{
 ok:true;heroId:string;ledgerRevision:number;ledgerFingerprint:string;bookFingerprint:string;receiptId:string;
 ownerApprovalReceiptId:string;gmApprovalReceiptId:string;
}
export const gmWizardBookReconciliation=pgTable("gm_wizard_book_reconciliation",{
 id:text("id").primaryKey(),campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 heroId:text("hero_id").notNull().references(()=>gmHero.id,{onDelete:"cascade"}),ownerUserId:text("owner_user_id").notNull().references(()=>user.id),
 gmUserId:text("gm_user_id").notNull().references(()=>user.id),requesterUserId:text("requester_user_id").notNull().references(()=>user.id),
 heroRevision:integer("hero_revision").notNull(),buildFingerprint:text("build_fingerprint").notNull(),
 layout:jsonb("layout").$type<LegacyVolumeLayoutInput>().notNull(),ledgerFingerprint:text("ledger_fingerprint").notNull(),bookFingerprint:text("book_fingerprint").notNull(),
 approvalFingerprint:text("approval_fingerprint").notNull(),confirmationKey:text("confirmation_key").notNull(),
 status:text("status").$type<"pending"|"executed">().notNull().default("pending"),receipt:jsonb("receipt").$type<SpellbookReconciliationReceipt>(),
 expiresAt:time("expires_at").notNull(),createdAt:time("created_at").defaultNow().notNull(),executedAt:time("executed_at"),
},t=>[
 index("gm_wizard_book_reconciliation_hero_idx").on(t.heroId,t.status,t.expiresAt),
 check("gm_wizard_book_reconciliation_status_check",sql`(${t.status}='pending' and ${t.receipt} is null and ${t.executedAt} is null) or (${t.status}='executed' and ${t.receipt} is not null and ${t.executedAt} is not null)`),
]);
export const gmWizardBookApproval=pgTable("gm_wizard_book_approval",{
 id:text("id").primaryKey(),reconciliationId:text("reconciliation_id").notNull().references(()=>gmWizardBookReconciliation.id,{onDelete:"cascade"}),
 userId:text("user_id").notNull().references(()=>user.id),role:text("role").$type<"owner-book"|"gm-book">().notNull(),
 approvalFingerprint:text("approval_fingerprint").notNull(),approved:boolean("approved").notNull(),approvalReceiptId:text("approval_receipt_id").notNull(),
 updatedAt:time("updated_at").defaultNow().notNull(),
},t=>[
 unique("gm_wizard_book_approval_identity").on(t.reconciliationId,t.userId,t.role),
 check("gm_wizard_book_approval_role_check",sql`${t.role} in ('owner-book','gm-book')`),
]);
export const gmWizardSpellbookLedger=pgTable("gm_wizard_spellbook_ledger",{
 heroId:text("hero_id").primaryKey().references(()=>gmHero.id,{onDelete:"cascade"}),campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 ownerUserId:text("owner_user_id").notNull().references(()=>user.id),reconciliationId:text("reconciliation_id").notNull().unique().references(()=>gmWizardBookReconciliation.id),
 revision:integer("revision").notNull(),data:jsonb("data").$type<SpellbookVolumesV1>().notNull(),ledgerFingerprint:text("ledger_fingerprint").notNull(),bookFingerprint:text("book_fingerprint").notNull(),
 createdAt:time("created_at").defaultNow().notNull(),
},t=>[index("gm_wizard_spellbook_ledger_campaign_idx").on(t.campaignId),check("gm_wizard_spellbook_ledger_revision_check",sql`${t.revision}>0`)]);
