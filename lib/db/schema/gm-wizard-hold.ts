/** B2b/C2 resource hold storage. Deferred trigger ties active row to the hero
 * pointer; transactional proofs guard vitals ticks and atomic C2 commits. */
import {sql} from "drizzle-orm";
import {check,index,integer,pgTable,text,timestamp,uniqueIndex} from "drizzle-orm/pg-core";
import {gmCampaign,gmHero,gmSession} from "./gm-campaigns";
import {gmWizardDowntimeWindow} from "./gm-wizard-downtime";
import {gmWizardSpellbookLedger} from "./gm-wizard-spellbook";
import {user} from "./auth";
const time=(name:string)=>timestamp(name,{withTimezone:true});
export const gmWizardResourceHold=pgTable("gm_wizard_resource_hold",{
 id:text("id").primaryKey(),campaignId:text("campaign_id").notNull().references(()=>gmCampaign.id,{onDelete:"cascade"}),
 heroId:text("hero_id").notNull().references(()=>gmHero.id,{onDelete:"cascade"}),ownerUserId:text("owner_user_id").notNull().references(()=>user.id),
 sessionId:text("session_id").references(()=>gmSession.id,{onDelete:"cascade"}),windowId:text("window_id").notNull().references(()=>gmWizardDowntimeWindow.id,{onDelete:"cascade"}),
 ledgerHeroId:text("ledger_hero_id").notNull().references(()=>gmWizardSpellbookLedger.heroId),
 taskId:text("task_id").notNull(),expectedWindowRevision:integer("expected_window_revision").notNull(),expectedSessionRevision:integer("expected_session_revision").notNull(),
 expectedHeroRevision:integer("expected_hero_revision").notNull(),expectedInventoryRevision:integer("expected_inventory_revision").notNull(),
 expectedGrimoireRevision:integer("expected_grimoire_revision").notNull(),expectedVolumeRevision:integer("expected_volume_revision").notNull(),
 ledgerFingerprint:text("ledger_fingerprint").notNull(),volumeQuoteFingerprint:text("volume_quote_fingerprint").notNull(),volumeStateFingerprint:text("volume_state_fingerprint").notNull(),
 sourceInstanceId:text("source_instance_id").notNull(),sourceItemId:text("source_item_id").notNull(),
 destinationBookInstanceId:text("destination_book_instance_id").notNull(),destinationBookItemId:text("destination_book_item_id").notNull(),
 wizardCircle:integer("wizard_circle").notNull(),firstPage:integer("first_page").notNull(),lastPage:integer("last_page").notNull(),
 status:text("status").$type<"active"|"released"|"invalidated"|"committed">().notNull(),
 releasedAt:time("released_at"),releasedByUserId:text("released_by_user_id").references(()=>user.id),createdAt:time("created_at").defaultNow().notNull(),
},t=>[
 uniqueIndex("gm_wizard_resource_hold_one_active_hero").on(t.heroId).where(sql`${t.status}='active'`),
 uniqueIndex("gm_wizard_resource_hold_one_active_source").on(t.campaignId,t.sourceInstanceId).where(sql`${t.status}='active'`),
 uniqueIndex("gm_wizard_resource_hold_one_active_book").on(t.campaignId,t.destinationBookInstanceId).where(sql`${t.status}='active'`),
 index("gm_wizard_resource_hold_window_idx").on(t.windowId,t.status),
 check("gm_wizard_resource_hold_identity_check",sql`${t.ledgerHeroId}=${t.heroId} and ${t.sourceInstanceId}<>${t.destinationBookInstanceId}`),
 check("gm_wizard_resource_hold_pages_check",sql`${t.wizardCircle} between 0 and 9 and ${t.firstPage}>=1 and ${t.lastPage}-${t.firstPage}+1=greatest(1,${t.wizardCircle}) and ((${t.destinationBookItemId}='spellbook-wizards-blank' and ${t.lastPage}<=100) or (${t.destinationBookItemId}='blessed-book' and ${t.lastPage}<=1000))`),
 check("gm_wizard_resource_hold_status_check",sql`(${t.status}='active' and ${t.releasedAt} is null and ${t.releasedByUserId} is null) or (${t.status} in ('released','invalidated','committed') and ${t.releasedAt} is not null and ${t.releasedByUserId} is not null)`),
 check("gm_wizard_resource_hold_fingerprints_check",sql`${t.ledgerFingerprint} ~ '^[a-f0-9]{64}$' and ${t.volumeQuoteFingerprint} ~ '^[a-f0-9]{64}$' and ${t.volumeStateFingerprint} ~ '^[a-f0-9]{64}$'`),
]);
