/** C1B physical-volume reconciliation + scroll circle attestation + C2 atomic
 * wizard spellbook inscription quotes, approvals, and commit proofs. */
import {sql} from "drizzle-orm";
import {boolean,check,index,integer,jsonb,pgTable,text,timestamp,unique,uniqueIndex} from "drizzle-orm/pg-core";
import type {LegacyVolumeLayoutInput,SpellbookVolumesV1} from "@/lib/server/wizard-spellbook-volumes";
import {gmCampaign,gmHero,gmSession} from "./gm-campaigns";
import {gmWizardDowntimeWindow,gmWizardStudyEvidence} from "./gm-wizard-downtime";
import {user} from "./auth";

const time=(n:string)=>timestamp(n,{withTimezone:true});

export interface SpellbookReconciliationReceipt{
 ok:true;heroId:string;ledgerRevision:number;ledgerFingerprint:string;bookFingerprint:string;receiptId:string;
 ownerApprovalReceiptId:string;gmApprovalReceiptId:string;
}

export interface WizardInscriptionExecutionReceipt{
 ok:true;
 status:"inscribed";
 inscriptionId:string;
 campaignId:string;
 heroId:string;
 windowId:string;
 taskId:string;
 holdId:string;
 spellId:string;
 spellNamePt:string;
 wizardCircle:number;
 pageCount:number;
 destinationBookInstanceId:string;
 destinationBookItemId:"spellbook-wizards-blank"|"blessed-book";
 firstPage:number;
 lastPage:number;
 usedPagesBefore:number;
 usedPagesAfter:number;
 capacityPages:number;
 usesBlessedBook:boolean;
 inkCostCp:number;
 goldBeforeCp:number;
 goldAfterCp:number;
 sourceInstanceId:string;
 sourceItemId:string;
 sourceConsumed:true;
 elapsedStudySeconds:number;
 elapsedWritingSeconds:number;
 decipherEvidenceId:string;
 studyEvidenceId:string;
 heroRevisionBefore:number;
 heroRevisionAfter:number;
 grimoireRevisionBefore:number;
 grimoireRevisionAfter:number;
 shopRevisionBefore:number;
 shopRevisionAfter:number;
 ledgerRevisionBefore:number;
 ledgerRevisionAfter:number;
 windowRevisionBefore:number;
 windowRevisionAfter:number;
 sessionRevisionAfter:number|null;
 ownerApprovalReceiptId:string;
 gmApprovalReceiptId:string;
 economyLedgerTxId:string;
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
 lastInscriptionId:text("last_inscription_id"),
 createdAt:time("created_at").defaultNow().notNull(),
 updatedAt:time("updated_at").defaultNow().notNull(),
},t=>[index("gm_wizard_spellbook_ledger_campaign_idx").on(t.campaignId),check("gm_wizard_spellbook_ledger_revision_check",sql`${t.revision}>0`)]);

export const gmWizardScrollAttestation=pgTable("gm_wizard_scroll_attestation",{
 id:text("id").primaryKey(),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 heroId:text("hero_id").notNull().references(()=>gmHero.id,{onDelete:"cascade"}),
 ownerUserId:text("owner_user_id").notNull().references(()=>user.id),
 gmUserId:text("gm_user_id").notNull().references(()=>user.id),
 requesterUserId:text("requester_user_id").notNull().references(()=>user.id),
 sourceInstanceId:text("source_instance_id").notNull(),
 sourceItemId:text("source_item_id").notNull(),
 spellId:text("spell_id").notNull(),
 arcaneListId:text("arcane_list_id").notNull(),
 circle:integer("circle").notNull(),
 approvalFingerprint:text("approval_fingerprint").notNull(),
 confirmationKey:text("confirmation_key").notNull(),
 status:text("status").$type<"pending"|"executed">().notNull().default("pending"),
 ownerApprovalReceiptId:text("owner_approval_receipt_id"),
 gmApprovalReceiptId:text("gm_approval_receipt_id"),
 expiresAt:time("expires_at").notNull(),
 createdAt:time("created_at").defaultNow().notNull(),
 executedAt:time("executed_at"),
},t=>[
 uniqueIndex("gm_wizard_scroll_attestation_one_executed").on(t.heroId,t.sourceInstanceId).where(sql`${t.status}='executed'`),
 check("gm_wizard_scroll_attestation_circle_check",sql`${t.circle} between 0 and 9`),
 check("gm_wizard_scroll_attestation_status_check",sql`(${t.status}='pending' and ${t.executedAt} is null and ${t.ownerApprovalReceiptId} is null and ${t.gmApprovalReceiptId} is null) or (${t.status}='executed' and ${t.executedAt} is not null and ${t.ownerApprovalReceiptId} is not null and ${t.gmApprovalReceiptId} is not null and ${t.ownerApprovalReceiptId}<>${t.gmApprovalReceiptId})`),
]);

export const gmWizardScrollApproval=pgTable("gm_wizard_scroll_approval",{
 id:text("id").primaryKey(),
 attestationId:text("attestation_id").notNull().references(()=>gmWizardScrollAttestation.id,{onDelete:"cascade"}),
 userId:text("user_id").notNull().references(()=>user.id),
 role:text("role").$type<"owner-scroll"|"gm-scroll">().notNull(),
 approvalFingerprint:text("approval_fingerprint").notNull(),
 approved:boolean("approved").notNull(),
 approvalReceiptId:text("approval_receipt_id").notNull(),
 updatedAt:time("updated_at").defaultNow().notNull(),
},t=>[
 unique("gm_wizard_scroll_approval_identity").on(t.attestationId,t.userId,t.role),
 check("gm_wizard_scroll_approval_role_check",sql`${t.role} in ('owner-scroll','gm-scroll')`),
]);

export const gmWizardInscriptionQuote=pgTable("gm_wizard_inscription_quote",{
 id:text("id").primaryKey(),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 heroId:text("hero_id").notNull().references(()=>gmHero.id,{onDelete:"cascade"}),
 ownerUserId:text("owner_user_id").notNull().references(()=>user.id),
 gmUserId:text("gm_user_id").notNull().references(()=>user.id),
 requesterUserId:text("requester_user_id").notNull().references(()=>user.id),
 windowId:text("window_id").notNull().references(()=>gmWizardDowntimeWindow.id,{onDelete:"cascade"}),
 holdId:text("hold_id").notNull(),
 taskId:text("task_id").notNull(),
 sessionId:text("session_id").references(()=>gmSession.id,{onDelete:"set null"}),
 decipherEvidenceId:text("decipher_evidence_id").notNull().references(()=>gmWizardStudyEvidence.id),
 studyEvidenceId:text("study_evidence_id").notNull().references(()=>gmWizardStudyEvidence.id),
 spellId:text("spell_id").notNull(),
 wizardCircle:integer("wizard_circle").notNull(),
 pageCount:integer("page_count").notNull(),
 sourceInstanceId:text("source_instance_id").notNull(),
 sourceItemId:text("source_item_id").notNull(),
 destinationBookInstanceId:text("destination_book_instance_id").notNull(),
 destinationBookItemId:text("destination_book_item_id").$type<"spellbook-wizards-blank"|"blessed-book">().notNull(),
 firstPage:integer("first_page").notNull(),
 lastPage:integer("last_page").notNull(),
 inkCostCp:integer("ink_cost_cp").notNull(),
 expectedHeroRevision:integer("expected_hero_revision").notNull(),
 expectedInventoryRevision:integer("expected_inventory_revision").notNull(),
 expectedGrimoireRevision:integer("expected_grimoire_revision").notNull(),
 expectedVolumeRevision:integer("expected_volume_revision").notNull(),
 expectedWindowRevision:integer("expected_window_revision").notNull(),
 expectedSessionRevision:integer("expected_session_revision"),
 volumeQuoteFingerprint:text("volume_quote_fingerprint").notNull(),
 volumeStateFingerprint:text("volume_state_fingerprint").notNull(),
 ledgerFingerprint:text("ledger_fingerprint").notNull(),
 windowFingerprint:text("window_fingerprint").notNull(),
 approvalFingerprint:text("approval_fingerprint").notNull(),
 confirmationKey:text("confirmation_key").notNull(),
 idempotencyKey:text("idempotency_key"),
 status:text("status").$type<"pending"|"executed"|"rejected">().notNull().default("pending"),
 receipt:jsonb("receipt").$type<WizardInscriptionExecutionReceipt>(),
 expiresAt:time("expires_at").notNull(),
 createdAt:time("created_at").defaultNow().notNull(),
 executedAt:time("executed_at"),
 rejectedAt:time("rejected_at"),
},t=>[
 index("gm_wizard_inscription_quote_hero_idx").on(t.heroId,t.status,t.expiresAt),
 uniqueIndex("gm_wizard_inscription_quote_idem_idx").on(t.campaignId,t.heroId,t.idempotencyKey).where(sql`${t.idempotencyKey} is not null`),
 check("gm_wizard_inscription_quote_status_check",sql`(${t.status}='pending' and ${t.receipt} is null and ${t.executedAt} is null and ${t.rejectedAt} is null) or (${t.status}='executed' and ${t.receipt} is not null and ${t.executedAt} is not null and ${t.rejectedAt} is null) or (${t.status}='rejected' and ${t.receipt} is null and ${t.executedAt} is null and ${t.rejectedAt} is not null)`),
]);

export const gmWizardInscriptionApproval=pgTable("gm_wizard_inscription_approval",{
 id:text("id").primaryKey(),
 inscriptionId:text("inscription_id").notNull().references(()=>gmWizardInscriptionQuote.id,{onDelete:"cascade"}),
 userId:text("user_id").notNull().references(()=>user.id),
 role:text("role").$type<"owner-inscribe"|"gm-inscribe">().notNull(),
 approvalFingerprint:text("approval_fingerprint").notNull(),
 approved:boolean("approved").notNull(),
 approvalReceiptId:text("approval_receipt_id").notNull(),
 updatedAt:time("updated_at").defaultNow().notNull(),
},t=>[
 unique("gm_wizard_inscription_approval_identity").on(t.inscriptionId,t.userId,t.role),
 check("gm_wizard_inscription_approval_role_check",sql`${t.role} in ('owner-inscribe','gm-inscribe')`),
]);

export const gmWizardInscriptionCommit=pgTable("gm_wizard_inscription_commit",{
 id:text("id").primaryKey().references(()=>gmWizardInscriptionQuote.id,{onDelete:"cascade"}),
 campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 heroId:text("hero_id").notNull().references(()=>gmHero.id,{onDelete:"cascade"}),
 windowId:text("window_id").notNull().references(()=>gmWizardDowntimeWindow.id,{onDelete:"cascade"}),
 holdId:text("hold_id").notNull().unique(),
 taskId:text("task_id").notNull(),
 txid:text("txid").notNull(),
 spellId:text("spell_id").notNull(),
 sourceInstanceId:text("source_instance_id").notNull(),
 destinationBookInstanceId:text("destination_book_instance_id").notNull(),
 firstPage:integer("first_page").notNull(),
 lastPage:integer("last_page").notNull(),
 inkCostCp:integer("ink_cost_cp").notNull(),
 goldBeforeCp:integer("gold_before_cp").notNull(),
 goldAfterCp:integer("gold_after_cp").notNull(),
 heroRevisionBefore:integer("hero_revision_before").notNull(),
 heroRevisionAfter:integer("hero_revision_after").notNull(),
 ledgerRevisionBefore:integer("ledger_revision_before").notNull(),
 ledgerRevisionAfter:integer("ledger_revision_after").notNull(),
 nextLedgerFingerprint:text("next_ledger_fingerprint").notNull(),
 createdAt:time("created_at").defaultNow().notNull(),
},t=>[
 index("gm_wizard_inscription_commit_hero_rev_idx").on(t.heroId,t.ledgerRevisionAfter),
 check("gm_wizard_inscription_commit_gold_check",sql`${t.inkCostCp}>=0 and ${t.goldAfterCp}>=0 and ${t.goldBeforeCp}-${t.goldAfterCp}=${t.inkCostCp}`),
 check("gm_wizard_inscription_commit_rev_check",sql`${t.heroRevisionAfter}=${t.heroRevisionBefore}+1 and ${t.ledgerRevisionAfter}=${t.ledgerRevisionBefore}+1 and ${t.nextLedgerFingerprint} ~ '^[a-f0-9]{64}$'`),
]);
