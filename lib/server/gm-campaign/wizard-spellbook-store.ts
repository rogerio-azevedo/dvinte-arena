/** C1B physical-volume reconciliation + multi-revision C2 provenance chain +
 * dual-approved scroll circle attestation (fail-closed pilot flags OFF by default). */
import {createHash,randomUUID} from "node:crypto";
import {and,asc,eq,gt,inArray,isNull,or} from "drizzle-orm";
import {z} from "zod";
import {composeScroll} from "@/lib/data/compendium/compose";
import {findCompendiumEntry} from "@/lib/data/compendium/query";
import {db} from "@/lib/db/client";
import {
 arena,arenaParticipant,gmCampaign,gmCopilotCombatDelegation,gmEncounterRun,gmHero,gmMember,gmPcControlLease,gmPeerDelegationLease,gmSession,
 gmWizardBookApproval,gmWizardBookReconciliation,gmWizardDowntimeWindow,gmWizardInscriptionApproval,gmWizardInscriptionCommit,
 gmWizardInscriptionQuote,gmWizardScrollApproval,gmWizardScrollAttestation,gmWizardSpellbookLedger,lobby,lobbyPlayer,
 type SpellbookReconciliationReceipt,
} from "@/lib/db/schema";
import {listArcaneLevelsForSpell,parseScrollItemId} from "@/lib/rules/anyspell";
import {canonicalizeSpellId} from "@/lib/rules/spells/canonical-id";
import {lockGmCampaignEconomyTx} from "@/lib/server/economy-locks";
import {
 SPELLBOOK_VOLUME_RULE_VERSION,computeSpellbookBooksFingerprint,computeSpellbookLedgerFingerprint,deriveLegacyVolumeLayout,
 inspectPhysicalSpellbookLedger,previewUnreservedVolumeHold,publicWizardVolumeQuote,quoteWizardVolumeInscription,wizardSpellPages,
 type AuthorizedSpellbookSnapshot,type LegacyVolumeLayoutInput,type LegacyVolumeLayoutPreview,type PhysicalSpellbookEntry,
 type PhysicalSpellbookVolume,type SpellbookContext,type SpellbookVolumesV1,type VerifiedWrittenScrollCircle,type WizardVolumeInscriptionInput,
} from "@/lib/server/wizard-spellbook-volumes";
import {GmCampaignError} from "./errors";

type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
type Quote=typeof gmWizardBookReconciliation.$inferSelect;
type ScrollAttestationRow=typeof gmWizardScrollAttestation.$inferSelect;
type Role="owner-book"|"gm-book";
type ScrollRole="owner-scroll"|"gm-scroll";
const id=z.string().min(1).max(180);
const layoutSchema=z.object({books:z.array(z.object({bookInstanceId:id,entries:z.array(z.object({spellId:id,firstPage:z.number().int().min(1).max(1000)}).strict()).max(1000)}).strict()).min(1).max(100)}).strict();
const previewSchema=z.object({sourceInstanceId:id,destinationBookInstanceId:id,spellId:id}).strict();
const scrollAttestSchema=z.object({sourceInstanceId:id,spellId:id,arcaneListId:id,circle:z.number().int().min(0).max(9)}).strict();
const DENIED="Reconciliação de volume indisponível; consulte o Mestre.";
const deny=():never=>{throw new GmCampaignError(DENIED,409);};
const authDeny=():never=>{throw new GmCampaignError("Volume indisponível.",403);};
function flag(){if(process.env.GM_CAMPAIGN_ENABLED!=="true"||process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED!=="true")throw new GmCampaignError("Volume indisponível.",404);}
function stable(v:unknown):string{
 if(v===null||typeof v!=="object")return JSON.stringify(v)??"undefined";
 if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";
 const o=v as Record<string,unknown>;
 return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
}
const hash=(v:unknown)=>createHash("sha256").update(stable(v)).digest("hex");

async function lockedHeroContext(tx:Tx,campaignId:string,heroId:string,actorUserId:string){
 const [camp]=await tx.select().from(gmCampaign).where(eq(gmCampaign.id,campaignId)).for("update");
 if(!camp||camp.status!=="active")return authDeny();
 const members=await tx.select().from(gmMember).where(eq(gmMember.campaignId,campaignId)).orderBy(asc(gmMember.userId)).for("update");
 const gm=members.find(m=>m.userId===camp.ownerId&&m.role==="gm"&&m.status==="active");
 if(!gm||!members.some(m=>m.userId===actorUserId&&m.status==="active"))return authDeny();
 const [hero]=await tx.select().from(gmHero).where(and(eq(gmHero.campaignId,campaignId),eq(gmHero.id,heroId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).for("update");
 if(!hero||!members.some(m=>m.userId===hero.ownerId&&m.status==="active")||actorUserId!==hero.ownerId&&actorUserId!==gm.userId)return authDeny();
 if(hero.build.id!==hero.id||hero.build.ownerId!==hero.ownerId)return deny();
 const context:SpellbookContext={contextType:"gm_hero",entityId:hero.id,ownerUserId:hero.ownerId,campaignId};
 return {hero,gmUserId:gm.userId,context,buildFingerprint:hash({heroId:hero.id,ownerUserId:hero.ownerId,revision:hero.revision,build:hero.build})};
}
type Context=Awaited<ReturnType<typeof lockedHeroContext>>;
async function requireIdle(tx:Tx,c:Context){
 const campaignId=c.context.campaignId!,heroId=c.hero.id;
 const [session]=await tx.select({id:gmSession.id}).from(gmSession).where(and(eq(gmSession.campaignId,campaignId),or(isNull(gmSession.closedAt),inArray(gmSession.phase,["scene","combat","paused"])))).limit(1);
 const [run]=await tx.select({id:gmEncounterRun.id}).from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),inArray(gmEncounterRun.status,["active","paused"]))).limit(1);
 const [window]=await tx.select({id:gmWizardDowntimeWindow.id}).from(gmWizardDowntimeWindow).where(and(eq(gmWizardDowntimeWindow.campaignId,campaignId),eq(gmWizardDowntimeWindow.status,"open"))).limit(1);
 const [activeArena]=await tx.select({id:arena.id}).from(arenaParticipant).innerJoin(arena,eq(arena.id,arenaParticipant.arenaId)).where(and(eq(arenaParticipant.sourceCampaignId,campaignId),eq(arenaParticipant.sourceGmHeroId,heroId),eq(arena.status,"active"))).limit(1);
 const [activeLobby]=await tx.select({id:lobby.id}).from(lobbyPlayer).innerJoin(lobby,eq(lobby.id,lobbyPlayer.lobbyId)).where(and(eq(lobbyPlayer.gmCampaignId,campaignId),eq(lobbyPlayer.gmHeroId,heroId),inArray(lobby.status,["open","running"]))).limit(1);
 const [lease]=await tx.select({id:gmPcControlLease.id}).from(gmPcControlLease).where(and(eq(gmPcControlLease.campaignId,campaignId),eq(gmPcControlLease.gmHeroId,heroId),eq(gmPcControlLease.status,"active"),gt(gmPcControlLease.expiresAt,new Date()))).limit(1);
 const [peerLease]=await tx.select({id:gmPeerDelegationLease.id}).from(gmPeerDelegationLease).where(and(eq(gmPeerDelegationLease.campaignId,campaignId),eq(gmPeerDelegationLease.gmHeroId,heroId),eq(gmPeerDelegationLease.status,"active"),isNull(gmPeerDelegationLease.revokedAt),gt(gmPeerDelegationLease.expiresAt,new Date()))).limit(1);
 const [delegation]=await tx.select({id:gmCopilotCombatDelegation.id}).from(gmCopilotCombatDelegation).where(and(eq(gmCopilotCombatDelegation.campaignId,campaignId),inArray(gmCopilotCombatDelegation.status,["active","paused_for_gm"]),gt(gmCopilotCombatDelegation.expiresAt,new Date()))).limit(1);
 if(session||run||window||activeArena||activeLobby||lease||peerLease||delegation)return deny();
}
async function lockedLedger(tx:Tx,heroId:string){
 const [row]=await tx.select().from(gmWizardSpellbookLedger).where(eq(gmWizardSpellbookLedger.heroId,heroId)).for("update");return row??null;
}
async function lockedQuote(tx:Tx,campaignId:string,quoteId:string){
 const [q]=await tx.select().from(gmWizardBookReconciliation).where(and(eq(gmWizardBookReconciliation.campaignId,campaignId),eq(gmWizardBookReconciliation.id,quoteId))).for("update");
 if(!q)return authDeny();return q;
}
const roles=(c:Context,userId:string):Role[]=>[...(c.hero.ownerId===userId?["owner-book" as const]:[]),...(c.gmUserId===userId?["gm-book" as const]:[])];
const scrollRoles=(c:Context,userId:string):ScrollRole[]=>[...(c.hero.ownerId===userId?["owner-scroll" as const]:[]),...(c.gmUserId===userId?["gm-scroll" as const]:[])];
function approvalFingerprint(q:Pick<Quote,"id"|"campaignId"|"heroId"|"ownerUserId"|"gmUserId"|"requesterUserId"|"heroRevision"|"buildFingerprint"|"layout"|"ledgerFingerprint"|"bookFingerprint">){
 return hash({id:q.id,campaignId:q.campaignId,heroId:q.heroId,owner:q.ownerUserId,gm:q.gmUserId,requester:q.requesterUserId,
 heroRevision:q.heroRevision,build:q.buildFingerprint,layout:q.layout,ledger:q.ledgerFingerprint,books:q.bookFingerprint});
}
function checkQuoteIdentity(q:Quote,c:Context){
 if(q.campaignId!==c.context.campaignId||q.heroId!==c.hero.id||q.ownerUserId!==c.hero.ownerId||q.gmUserId!==c.gmUserId||
    !layoutSchema.safeParse(q.layout).success||q.approvalFingerprint!==approvalFingerprint(q))return deny();
}
function verifyPending(q:Quote,c:Context):LegacyVolumeLayoutPreview{
 checkQuoteIdentity(q,c);
 if(q.status!=="pending"||q.expiresAt.getTime()<=Date.now()||q.heroRevision!==c.hero.revision||q.buildFingerprint!==c.buildFingerprint)return deny();
 const p=deriveLegacyVolumeLayout(c.hero.build,c.context,q.layout,q.id);
 if(!p||p.ledgerFingerprint!==q.ledgerFingerprint||p.bookFingerprint!==q.bookFingerprint)return deny();return p;
}
function volumeView(p:LegacyVolumeLayoutPreview){
 return p.ledger.volumes.map(v=>({bookInstanceId:v.bookInstanceId,bookItemId:v.bookItemId,
  entries:v.entries.map(e=>({spellId:e.spellId,firstPage:e.firstPage,pageCount:e.pageCount,circle:e.circle}))}));
}
function summary(q:Quote,p:LegacyVolumeLayoutPreview,c:Context,userId:string){
 return {reconciliationId:q.id,confirmationKey:q.confirmationKey,status:q.status,heroId:q.heroId,expiresAt:q.expiresAt.toISOString(),ownRoles:roles(c,userId),
  volumes:volumeView(p),metadataOnly:true,learnsSpell:false,reservationActive:false};
}
function publicReceipt(r:SpellbookReconciliationReceipt){return {ok:true,heroId:r.heroId,ledgerRevision:r.ledgerRevision,metadataOnly:true,learnsSpell:false,reservationActive:false};}

/** Rebuilds the base revision-1 SpellbookVolumesV1 solely from the attested
 * reconciliation layout and current live physical book items (without requiring
 * the hero's spellbook to still match revision 1 after subsequent C2 writes). */
function rebuildBaseReconciledLedger(q:Quote,c:Context):SpellbookVolumesV1|null{
 const volumes:PhysicalSpellbookVolume[]=[];
 for(const b of q.layout.books){
  const inv=(c.hero.build.inventoryInstances??[]).filter(i=>i.instanceId===b.bookInstanceId);
  if(inv.length!==1)return null;
  const item=inv[0]!;
  if(item.identified!==true||item.quantity!==1||item.boundSlot||item.campaignArtifact||(item.campaignId&&item.campaignId!==c.context.campaignId))return null;
  if(item.itemId!=="spellbook-wizards-blank"&&item.itemId!=="blessed-book")return null;
  const entries:PhysicalSpellbookEntry[]=[];
  for(const e of b.entries){
   const spell=findCompendiumEntry(canonicalizeSpellId(e.spellId),"spell");
   if(spell?.kind!=="spell"||spell.id!==e.spellId)return null;
   const circle=spell.levelsByList.wizard;
   const pageCount=wizardSpellPages(circle??-1);
   if(circle===undefined||pageCount===null)return null;
   entries.push({spellId:spell.id,progressionId:"wizard",circle,firstPage:e.firstPage,pageCount,provenance:{kind:"legacy-import",receiptId:q.id}});
  }
  volumes.push({bookInstanceId:b.bookInstanceId,bookItemId:item.itemId,reconciliationReceiptId:q.id,entries:entries.sort((a,b)=>a.firstPage-b.firstPage)});
 }
 return {schemaVersion:1,ruleVersion:SPELLBOOK_VOLUME_RULE_VERSION,context:structuredClone(c.context),revision:1,unresolvedLegacySpellIds:[],volumes:volumes.sort((a,b)=>a.bookInstanceId.localeCompare(b.bookInstanceId))};
}

/** Loads dual-attested written scroll arcane-circle proofs for live inventory
 * scrolls of this hero. Only fully executed rows with verified distinct owner
 * and GM approvals are trusted. */
async function loadVerifiedScrollProofsTx(tx:Tx,c:Context):Promise<VerifiedWrittenScrollCircle[]>{
 const rows=await tx.select().from(gmWizardScrollAttestation).where(and(
  eq(gmWizardScrollAttestation.campaignId,c.context.campaignId!),
  eq(gmWizardScrollAttestation.heroId,c.hero.id),
  eq(gmWizardScrollAttestation.status,"executed"),
 ));
 if(!rows.length)return [];
 const liveById=new Map((c.hero.build.inventoryInstances??[]).map(i=>[i.instanceId,i]));
 const proofs:VerifiedWrittenScrollCircle[]=[];
 for(const row of rows){
  const item=liveById.get(row.sourceInstanceId);
  if(!item||item.identified!==true||item.itemId!==row.sourceItemId)continue;
  if(!row.executedAt||row.executedAt.getTime()>row.expiresAt.getTime()||row.executedAt.getTime()<row.createdAt.getTime()||
   !row.ownerApprovalReceiptId||!row.gmApprovalReceiptId||row.ownerApprovalReceiptId===row.gmApprovalReceiptId||
   row.ownerUserId!==c.hero.ownerId||row.gmUserId!==c.gmUserId)continue;
  const approvals=await tx.select().from(gmWizardScrollApproval).where(eq(gmWizardScrollApproval.attestationId,row.id));
  const ok=(role:ScrollRole,userId:string,receiptId:string)=>approvals.some(a=>
   a.role===role&&a.userId===userId&&a.approved&&a.approvalReceiptId===receiptId&&a.approvalFingerprint===row.approvalFingerprint&&
   a.updatedAt.getTime()>=row.createdAt.getTime()&&a.updatedAt.getTime()<=row.executedAt!.getTime());
  if(!ok("owner-scroll",row.ownerUserId,row.ownerApprovalReceiptId)||!ok("gm-scroll",row.gmUserId,row.gmApprovalReceiptId))continue;
  proofs.push({sourceInstanceId:row.sourceInstanceId,sourceItemId:row.sourceItemId,spellId:row.spellId,arcaneListId:row.arcaneListId,circle:row.circle,receiptId:row.id});
 }
 return proofs;
}

/** Host-only proof loader, called under Tier 2 and locked actual hero.
 * Verifies revision-1 dual-attested reconciliation PLUS every subsequent C2
 * executed inscription commit & dual approval up to the live ledger revision,
 * and checks live physical books + canonical repertoire union. */
async function verifiedSnapshot(tx:Tx,c:Context):Promise<AuthorizedSpellbookSnapshot|null>{
 const row=await lockedLedger(tx,c.hero.id);if(!row||row.campaignId!==c.context.campaignId||row.ownerUserId!==c.hero.ownerId||row.revision<1)return null;
 const [q]=await tx.select().from(gmWizardBookReconciliation).where(eq(gmWizardBookReconciliation.id,row.reconciliationId)).for("update");
 if(!q||q.status!=="executed"||!q.receipt||!q.executedAt||q.executedAt.getTime()>q.expiresAt.getTime()||q.executedAt.getTime()<q.createdAt.getTime())return null;
 try{checkQuoteIdentity(q,c);}catch{return null;}
 const r=q.receipt;
 if(r.ok!==true||r.receiptId!==q.id||r.heroId!==c.hero.id||r.ledgerRevision!==1||r.ledgerFingerprint!==q.ledgerFingerprint||r.bookFingerprint!==q.bookFingerprint||r.ownerApprovalReceiptId===r.gmApprovalReceiptId)return null;
 const approvals=await tx.select().from(gmWizardBookApproval).where(eq(gmWizardBookApproval.reconciliationId,q.id)).orderBy(asc(gmWizardBookApproval.id)).for("update");
 const proof=(role:Role,userId:string,receiptId:string)=>approvals.some(a=>a.role===role&&a.userId===userId&&a.approved&&a.approvalReceiptId===receiptId&&a.approvalFingerprint===q.approvalFingerprint&&a.updatedAt.getTime()>=q.createdAt.getTime()&&a.updatedAt.getTime()<=q.executedAt!.getTime());
 if(!proof("owner-book",q.ownerUserId,r.ownerApprovalReceiptId)||!proof("gm-book",q.gmUserId,r.gmApprovalReceiptId))return null;

 let currentLedger:SpellbookVolumesV1|null=null;
 if(row.revision===1){
  const p=deriveLegacyVolumeLayout(c.hero.build,c.context,q.layout,q.id);
  if(!p||p.ledgerFingerprint!==row.ledgerFingerprint||p.bookFingerprint!==row.bookFingerprint||p.ledgerFingerprint!==r.ledgerFingerprint||p.bookFingerprint!==r.bookFingerprint)return null;
  currentLedger=p.ledger;
 }else{
  const base=rebuildBaseReconciledLedger(q,c);
  if(!base||computeSpellbookLedgerFingerprint(base)!==q.ledgerFingerprint)return null;
  const commits=await tx.select().from(gmWizardInscriptionCommit).where(eq(gmWizardInscriptionCommit.heroId,c.hero.id)).orderBy(asc(gmWizardInscriptionCommit.ledgerRevisionAfter));
  if(commits.length!==row.revision-1||!row.lastInscriptionId||commits.at(-1)?.id!==row.lastInscriptionId)return null;
  let working=structuredClone(base);
  for(let i=0;i<commits.length;i++){
   const cm=commits[i]!;
   if(cm.campaignId!==c.context.campaignId||cm.ledgerRevisionBefore!==i+1||cm.ledgerRevisionAfter!==i+2)return null;
   const [iq]=await tx.select().from(gmWizardInscriptionQuote).where(eq(gmWizardInscriptionQuote.id,cm.id));
   if(!iq||iq.status!=="executed"||!iq.receipt||!iq.executedAt||iq.executedAt.getTime()>iq.expiresAt.getTime()||iq.executedAt.getTime()<iq.createdAt.getTime()||
    iq.heroId!==c.hero.id||iq.campaignId!==c.context.campaignId||iq.ownerUserId!==c.hero.ownerId||iq.gmUserId!==c.gmUserId||
    iq.receipt.ownerApprovalReceiptId===iq.receipt.gmApprovalReceiptId)return null;
   const iApprovals=await tx.select().from(gmWizardInscriptionApproval).where(eq(gmWizardInscriptionApproval.inscriptionId,iq.id));
   const iProof=(role:"owner-inscribe"|"gm-inscribe",userId:string,receiptId:string)=>iApprovals.some(a=>
    a.role===role&&a.userId===userId&&a.approved&&a.approvalReceiptId===receiptId&&a.approvalFingerprint===iq.approvalFingerprint&&
    a.updatedAt.getTime()>=iq.createdAt.getTime()&&a.updatedAt.getTime()<=iq.executedAt!.getTime());
   if(!iProof("owner-inscribe",iq.ownerUserId,iq.receipt.ownerApprovalReceiptId)||!iProof("gm-inscribe",iq.gmUserId,iq.receipt.gmApprovalReceiptId))return null;
   const entry:PhysicalSpellbookEntry={spellId:cm.spellId,progressionId:"wizard",circle:iq.wizardCircle,firstPage:cm.firstPage,pageCount:iq.pageCount,
    provenance:{kind:"scroll-copy",receiptId:cm.id,sourceInstanceId:cm.sourceInstanceId,sourceItemId:iq.sourceItemId}};
   let foundBook=false;
   working={...working,revision:cm.ledgerRevisionAfter,volumes:working.volumes.map(v=>{
    if(v.bookInstanceId!==cm.destinationBookInstanceId)return v;
    foundBook=true;
    return {...v,entries:[...v.entries,entry].sort((a,b)=>a.firstPage-b.firstPage)};
   }).sort((a,b)=>a.bookInstanceId.localeCompare(b.bookInstanceId))};
   if(!foundBook||computeSpellbookLedgerFingerprint(working)!==cm.nextLedgerFingerprint)return null;
  }
  const liveBooksFp=computeSpellbookBooksFingerprint(c.context,c.hero.build,working.volumes.map(v=>v.bookInstanceId));
  if(!liveBooksFp||liveBooksFp!==row.bookFingerprint||computeSpellbookLedgerFingerprint(working)!==row.ledgerFingerprint)return null;
  currentLedger=working;
 }

 if(!currentLedger||stable(row.data)!==stable(currentLedger))return null;
 const writtenScrollProofs=await loadVerifiedScrollProofsTx(tx,c);
 const snapshot:AuthorizedSpellbookSnapshot={
  context:c.context,build:structuredClone(c.hero.build),volumes:structuredClone(currentLedger),
  authorized:true,provenanceVerified:true,
  ...(writtenScrollProofs.length?{writtenScrollProofs}:{}),
 };
 if(!inspectPhysicalSpellbookLedger(snapshot))return null;
 return snapshot;
}

/** Internal cross-store helper: caller MUST hold Tier 2 lock (`lockGmCampaignEconomyTx`)
 * and have already verified membership/actor ACL. Reuses the exact verified
 * multi-revision provenance chain and scroll proofs under lock. */
export async function loadVerifiedMesaSpellbookSnapshotInTx(
 tx:Tx,
 params:{campaignId:string;heroId:string;actorUserId:string},
):Promise<{snapshot:AuthorizedSpellbookSnapshot;ledgerRow:typeof gmWizardSpellbookLedger.$inferSelect;hero:typeof gmHero.$inferSelect;gmUserId:string}|null>{
 const c=await lockedHeroContext(tx,params.campaignId,params.heroId,params.actorUserId);
 const ledgerRow=await lockedLedger(tx,c.hero.id);
 if(!ledgerRow)return null;
 const snapshot=await verifiedSnapshot(tx,c);
 if(!snapshot)return null;
 return {snapshot,ledgerRow,hero:c.hero,gmUserId:c.gmUserId};
}

/** Owner or GM supplies the explicit existing layout, no inferred page/book or
 * provenance. The quote stores the proposal only; both actors attest it. */
export async function prepareMesaBookReconciliation(actorUserId:string,campaignId:string,heroId:string,rawLayout:unknown){
 flag();const parsed=layoutSchema.safeParse(rawLayout);if(!parsed.success)return deny();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const c=await lockedHeroContext(tx,campaignId,heroId,actorUserId);await requireIdle(tx,c);
  if(await lockedLedger(tx,heroId))return deny();
  const quoteId=randomUUID(),layout:LegacyVolumeLayoutInput=parsed.data,p=deriveLegacyVolumeLayout(c.hero.build,c.context,layout,quoteId);
  if(!p)return deny();
  const now=new Date(),fields={id:quoteId,campaignId,heroId,ownerUserId:c.hero.ownerId,gmUserId:c.gmUserId,requesterUserId:actorUserId,
   heroRevision:c.hero.revision,buildFingerprint:c.buildFingerprint,layout,ledgerFingerprint:p.ledgerFingerprint,bookFingerprint:p.bookFingerprint};
  const [q]=await tx.insert(gmWizardBookReconciliation).values({...fields,approvalFingerprint:approvalFingerprint(fields),confirmationKey:randomUUID(),expiresAt:new Date(now.getTime()+5*60_000),createdAt:now}).returning();
  return summary(q!,p,c,actorUserId);
 });
}
export async function readMesaBookReconciliationQuote(actorUserId:string,campaignId:string,reconciliationId:string){
 flag();return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const q=await lockedQuote(tx,campaignId,reconciliationId),c=await lockedHeroContext(tx,campaignId,q.heroId,actorUserId);await requireIdle(tx,c);
  if(!roles(c,actorUserId).length||await lockedLedger(tx,q.heroId))return deny();
  return summary(q,verifyPending(q,c),c,actorUserId);
 });
}
export async function setMesaBookApproval(actorUserId:string,campaignId:string,reconciliationId:string,input:{role:Role;confirmationKey:string;choice:"attest-existing"|"withdraw"}){
 flag();
 if(!["owner-book","gm-book"].includes(input.role)||!["attest-existing","withdraw"].includes(input.choice)||typeof input.confirmationKey!=="string")return deny();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const q=await lockedQuote(tx,campaignId,reconciliationId),c=await lockedHeroContext(tx,campaignId,q.heroId,actorUserId);
  checkQuoteIdentity(q,c);
  if(!roles(c,actorUserId).includes(input.role)||q.confirmationKey!==input.confirmationKey)return authDeny();
  if(q.status!=="pending")return deny();
  const approved=input.choice==="attest-existing";
  if(approved){await requireIdle(tx,c);if(await lockedLedger(tx,q.heroId))return deny();verifyPending(q,c);}
  const [old]=await tx.select().from(gmWizardBookApproval).where(and(eq(gmWizardBookApproval.reconciliationId,q.id),eq(gmWizardBookApproval.userId,actorUserId),eq(gmWizardBookApproval.role,input.role))).for("update");
  if(old&&old.approved===approved)return {approved,role:input.role};
  const values={approved,approvalFingerprint:q.approvalFingerprint,approvalReceiptId:randomUUID(),updatedAt:new Date()};
  if(old)await tx.update(gmWizardBookApproval).set(values).where(eq(gmWizardBookApproval.id,old.id));
  else await tx.insert(gmWizardBookApproval).values({id:randomUUID(),reconciliationId:q.id,userId:actorUserId,role:input.role,...values});
  return {approved,role:input.role};
 });
}
export async function executeMesaBookReconciliation(actorUserId:string,campaignId:string,reconciliationId:string){
 flag();return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const q=await lockedQuote(tx,campaignId,reconciliationId),c=await lockedHeroContext(tx,campaignId,q.heroId,actorUserId);
  checkQuoteIdentity(q,c);
  if(q.requesterUserId!==actorUserId||!roles(c,actorUserId).length)return authDeny();
  if(q.status==="executed"){await requireIdle(tx,c);if(!q.receipt||q.receipt.receiptId!==q.id||!await verifiedSnapshot(tx,c))return deny();return publicReceipt(q.receipt);}
  await requireIdle(tx,c);
  if(await lockedLedger(tx,q.heroId))return deny();
  const approvals=await tx.select().from(gmWizardBookApproval).where(eq(gmWizardBookApproval.reconciliationId,q.id)).orderBy(asc(gmWizardBookApproval.id)).for("update");
  const owner=approvals.find(a=>a.role==="owner-book"&&a.userId===c.hero.ownerId&&a.approved&&a.approvalFingerprint===q.approvalFingerprint);
  const gm=approvals.find(a=>a.role==="gm-book"&&a.userId===c.gmUserId&&a.approved&&a.approvalFingerprint===q.approvalFingerprint);
  const p=verifyPending(q,c),now=new Date();
  if(!owner||!gm||owner.approvalReceiptId===gm.approvalReceiptId)return deny();
  const receipt:SpellbookReconciliationReceipt={ok:true,heroId:q.heroId,ledgerRevision:p.ledger.revision,ledgerFingerprint:p.ledgerFingerprint,
   bookFingerprint:p.bookFingerprint,receiptId:q.id,ownerApprovalReceiptId:owner.approvalReceiptId,gmApprovalReceiptId:gm.approvalReceiptId};
  await tx.insert(gmWizardSpellbookLedger).values({heroId:q.heroId,campaignId,ownerUserId:q.ownerUserId,reconciliationId:q.id,revision:p.ledger.revision,data:p.ledger,ledgerFingerprint:p.ledgerFingerprint,bookFingerprint:p.bookFingerprint,createdAt:now,updatedAt:now});
  const [changed]=await tx.update(gmWizardBookReconciliation).set({status:"executed",receipt,executedAt:now}).where(and(eq(gmWizardBookReconciliation.id,q.id),eq(gmWizardBookReconciliation.status,"pending"))).returning({id:gmWizardBookReconciliation.id});
  if(!changed)return deny();
  return publicReceipt(receipt);
 });
}

export async function readMesaVerifiedBookVolumes(actorUserId:string,campaignId:string,heroId:string,options?:{allowOpenSession?:boolean}){
 flag();return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const c=await lockedHeroContext(tx,campaignId,heroId,actorUserId);
  if(!options?.allowOpenSession)await requireIdle(tx,c);
  const s=await verifiedSnapshot(tx,c);if(!s?.volumes)return {status:"manual-required" as const};
  return {status:"recognized-metadata" as const,heroId,revision:s.volumes.revision,
   volumes:s.volumes.volumes.map(v=>({bookInstanceId:v.bookInstanceId,bookItemId:v.bookItemId,entries:v.entries.map(e=>({spellId:e.spellId,circle:e.circle,firstPage:e.firstPage,pageCount:e.pageCount,provenanceKind:e.provenance.kind}))})),
   reservationActive:Boolean(c.hero.wizardDowntimeHoldId)};
 });
}
export async function previewMesaWizardInscription(actorUserId:string,campaignId:string,heroId:string,raw:unknown,options?:{allowOpenSession?:boolean}){
 flag();const parsed=previewSchema.safeParse(raw);if(!parsed.success)return {status:"manual-required" as const,reservationActive:false};
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const c=await lockedHeroContext(tx,campaignId,heroId,actorUserId);
  if(!options?.allowOpenSession)await requireIdle(tx,c);
  const s=await verifiedSnapshot(tx,c);
  if(!s?.volumes||s.build.shopRevision===undefined||s.build.grimoire?.revision===undefined)return {status:"manual-required" as const,reservationActive:false};
  const input:WizardVolumeInscriptionInput={context:c.context,expectedInventoryRevision:s.build.shopRevision,expectedGrimoireRevision:s.build.grimoire.revision,expectedVolumeRevision:s.volumes.revision,...parsed.data};
  const q=quoteWizardVolumeInscription(input,{readCurrent:()=>s});
  if(q.kind!=="volume-inscription-preview"||!previewUnreservedVolumeHold(q))return {status:"manual-required" as const,reservationActive:false};
  return {...publicWizardVolumeQuote(q),reservationActive:false,learnsSpell:false};
 });
}

// =========================================================================
// Dual-approved scroll circle provenance (ambiguous multi-list arcane scrolls)
// =========================================================================

function scrollAttestationFingerprint(a:Pick<ScrollAttestationRow,"id"|"campaignId"|"heroId"|"ownerUserId"|"gmUserId"|"requesterUserId"|"sourceInstanceId"|"sourceItemId"|"spellId"|"arcaneListId"|"circle">){
 return hash({id:a.id,campaignId:a.campaignId,heroId:a.heroId,owner:a.ownerUserId,gm:a.gmUserId,requester:a.requesterUserId,
  sourceInstanceId:a.sourceInstanceId,sourceItemId:a.sourceItemId,spellId:a.spellId,arcaneListId:a.arcaneListId,circle:a.circle});
}
function validateScrollInstanceForAttestation(c:Context,input:{sourceInstanceId:string;spellId:string;arcaneListId:string;circle:number}){
 const matches=(c.hero.build.inventoryInstances??[]).filter(i=>i.instanceId===input.sourceInstanceId);
 if(matches.length!==1)return null;
 const item=matches[0]!;
 // Anti-oracle: check identification BEFORE inspecting itemId or spell
 if(item.identified!==true||item.quantity!==1||item.charges!==1||(item.maxCharges!==undefined&&item.maxCharges!==1)||
  item.boundSlot||item.campaignArtifact||(item.campaignId&&item.campaignId!==c.context.campaignId))return null;
 const parsed=parseScrollItemId(item.itemId);
 const canonical=canonicalizeSpellId(input.spellId);
 const spell=findCompendiumEntry(canonical,"spell");
 if(!parsed||parsed.tradition!=="arcane"||canonicalizeSpellId(parsed.spellId)!==canonical||spell?.kind!=="spell"||spell.id!==canonical)return null;
 const levels=listArcaneLevelsForSpell(spell.levelsByList);
 if(!levels.some(l=>l.listId===input.arcaneListId&&l.circle===input.circle))return null;
 try{
  const composed=composeScroll(spell,{tradition:"arcane",spellLevel:input.circle,casterLevel:parsed.casterLevel});
  if(composed.composedId!==item.itemId)return null;
 }catch{return null;}
 return {item,canonical};
}

export async function prepareMesaScrollAttestation(actorUserId:string,campaignId:string,heroId:string,raw:unknown){
 flag();const parsed=scrollAttestSchema.safeParse(raw);if(!parsed.success)return deny();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const c=await lockedHeroContext(tx,campaignId,heroId,actorUserId);
  const validated=validateScrollInstanceForAttestation(c,parsed.data);
  if(!validated)return deny();
  const [existing]=await tx.select({id:gmWizardScrollAttestation.id}).from(gmWizardScrollAttestation).where(and(
   eq(gmWizardScrollAttestation.heroId,heroId),
   eq(gmWizardScrollAttestation.sourceInstanceId,parsed.data.sourceInstanceId),
   eq(gmWizardScrollAttestation.status,"executed"),
  )).limit(1);
  if(existing)return deny();
  const now=new Date(),attestationId=randomUUID();
  const fields={id:attestationId,campaignId,heroId,ownerUserId:c.hero.ownerId,gmUserId:c.gmUserId,requesterUserId:actorUserId,
   sourceInstanceId:parsed.data.sourceInstanceId,sourceItemId:validated.item.itemId,spellId:validated.canonical,arcaneListId:parsed.data.arcaneListId,circle:parsed.data.circle};
  const [row]=await tx.insert(gmWizardScrollAttestation).values({...fields,approvalFingerprint:scrollAttestationFingerprint(fields),confirmationKey:randomUUID(),expiresAt:new Date(now.getTime()+5*60_000),createdAt:now}).returning();
  return {attestationId:row!.id,confirmationKey:row!.confirmationKey,status:row!.status,sourceInstanceId:row!.sourceInstanceId,spellId:row!.spellId,arcaneListId:row!.arcaneListId,circle:row!.circle,ownRoles:scrollRoles(c,actorUserId),expiresAt:row!.expiresAt.toISOString()};
 });
}
export async function setMesaScrollAttestationApproval(actorUserId:string,campaignId:string,attestationId:string,input:{role:ScrollRole;confirmationKey:string;choice:"attest"|"withdraw"}){
 flag();
 if(!["owner-scroll","gm-scroll"].includes(input.role)||!["attest","withdraw"].includes(input.choice)||typeof input.confirmationKey!=="string")return deny();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const [att]=await tx.select().from(gmWizardScrollAttestation).where(and(eq(gmWizardScrollAttestation.campaignId,campaignId),eq(gmWizardScrollAttestation.id,attestationId))).for("update");
  if(!att)return authDeny();
  const c=await lockedHeroContext(tx,campaignId,att.heroId,actorUserId);
  if(!scrollRoles(c,actorUserId).includes(input.role)||att.confirmationKey!==input.confirmationKey)return authDeny();
  if(att.status!=="pending")return deny();
  const approved=input.choice==="attest";
  if(approved){
   if(att.expiresAt.getTime()<=Date.now()||att.approvalFingerprint!==scrollAttestationFingerprint(att)||
    !validateScrollInstanceForAttestation(c,{sourceInstanceId:att.sourceInstanceId,spellId:att.spellId,arcaneListId:att.arcaneListId,circle:att.circle}))return deny();
  }
  const [old]=await tx.select().from(gmWizardScrollApproval).where(and(eq(gmWizardScrollApproval.attestationId,att.id),eq(gmWizardScrollApproval.userId,actorUserId),eq(gmWizardScrollApproval.role,input.role))).for("update");
  if(old&&old.approved===approved)return {approved,role:input.role};
  const values={approved,approvalFingerprint:att.approvalFingerprint,approvalReceiptId:randomUUID(),updatedAt:new Date()};
  if(old)await tx.update(gmWizardScrollApproval).set(values).where(eq(gmWizardScrollApproval.id,old.id));
  else await tx.insert(gmWizardScrollApproval).values({id:randomUUID(),attestationId:att.id,userId:actorUserId,role:input.role,...values});
  return {approved,role:input.role};
 });
}
export async function executeMesaScrollAttestation(actorUserId:string,campaignId:string,attestationId:string){
 flag();return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const [att]=await tx.select().from(gmWizardScrollAttestation).where(and(eq(gmWizardScrollAttestation.campaignId,campaignId),eq(gmWizardScrollAttestation.id,attestationId))).for("update");
  if(!att)return authDeny();
  const c=await lockedHeroContext(tx,campaignId,att.heroId,actorUserId);
  if(att.requesterUserId!==actorUserId||!scrollRoles(c,actorUserId).length)return authDeny();
  if(att.status==="executed"){
   if(!att.ownerApprovalReceiptId||!att.gmApprovalReceiptId)return deny();
   return {ok:true as const,attestationId:att.id,sourceInstanceId:att.sourceInstanceId,spellId:att.spellId,arcaneListId:att.arcaneListId,circle:att.circle};
  }
  if(att.expiresAt.getTime()<=Date.now()||att.approvalFingerprint!==scrollAttestationFingerprint(att)||
   !validateScrollInstanceForAttestation(c,{sourceInstanceId:att.sourceInstanceId,spellId:att.spellId,arcaneListId:att.arcaneListId,circle:att.circle}))return deny();
  const approvals=await tx.select().from(gmWizardScrollApproval).where(eq(gmWizardScrollApproval.attestationId,att.id)).orderBy(asc(gmWizardScrollApproval.id)).for("update");
  const owner=approvals.find(a=>a.role==="owner-scroll"&&a.userId===c.hero.ownerId&&a.approved&&a.approvalFingerprint===att.approvalFingerprint);
  const gm=approvals.find(a=>a.role==="gm-scroll"&&a.userId===c.gmUserId&&a.approved&&a.approvalFingerprint===att.approvalFingerprint);
  if(!owner||!gm||owner.approvalReceiptId===gm.approvalReceiptId)return deny();
  const now=new Date();
  const [updated]=await tx.update(gmWizardScrollAttestation).set({
   status:"executed",ownerApprovalReceiptId:owner.approvalReceiptId,gmApprovalReceiptId:gm.approvalReceiptId,executedAt:now,
  }).where(and(eq(gmWizardScrollAttestation.id,att.id),eq(gmWizardScrollAttestation.status,"pending"))).returning({id:gmWizardScrollAttestation.id});
  if(!updated)return deny();
  return {ok:true as const,attestationId:att.id,sourceInstanceId:att.sourceInstanceId,spellId:att.spellId,arcaneListId:att.arcaneListId,circle:att.circle};
 });
}
