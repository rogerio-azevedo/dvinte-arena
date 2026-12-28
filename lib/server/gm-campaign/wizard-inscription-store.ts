/** C2 real wizard spellbook inscription store (fail-closed pilot flags OFF by default).
 * Enforces SRD 3.5 deciphering (DC 20+circle or Read Magic, 1/day retry),
 * 24h study + Spellcraft check (DC 15+circle, +2 specialist bonus, no Take 20,
 * durable cross-window retry gated on +1 full rank), 24h writing, active
 * resource hold, dual owner+GM approval, atomic ink debit/scroll consumption/
 * page allocation/ledger progression, idempotency, and rollback. */
import {createHash,randomUUID} from "node:crypto";
import {and,asc,desc,eq,gt,inArray,isNull,or,sql} from "drizzle-orm";
import {z} from "zod";
import {findCompendiumEntry} from "@/lib/data/compendium/query";
import type {EconomyLedgerEntry,SpellEntry} from "@/lib/data/compendium/schema";
import {db} from "@/lib/db/client";
import {
 arena,arenaParticipant,gmCampaign,gmCommand,gmCopilotCombatDelegation,gmEncounterRun,gmEvent,gmHero,gmMember,gmPcControlLease,gmPeerDelegationLease,gmSession,
 gmWizardCampaignClock,gmWizardBookReconciliation,gmWizardDowntimeQuote,gmWizardDowntimeWindow,gmWizardInscriptionApproval,gmWizardInscriptionCommit,gmWizardInscriptionQuote,
 gmWizardResourceHold,gmWizardSpellbookLedger,gmWizardStudyEvidence,lobby,lobbyPlayer,type WizardInscriptionExecutionReceipt,
} from "@/lib/db/schema";
import {withoutOne} from "@/lib/game/inventory";
import {effectiveCasterProgressions} from "@/lib/game/multiclass";
import type {CharacterBuild,CharacterGrimoire,GrimoireSpellSnapshot} from "@/lib/rules/types";
import {lockGmCampaignEconomyTx} from "@/lib/server/economy-locks";
import {assertCharacterGrimoireInvariants} from "@/lib/server/grimoire-quote-exec";
import {
 STUDY_SECONDS,WRITING_SECONDS,downtimeFingerprint,isConfirmedDowntimeProposal,proposeWizardDowntime,
 type DowntimeHost,type DowntimeHostSnapshot,type DowntimeRequest,
} from "@/lib/server/wizard-downtime-lifecycle";
import {
 applyScrollInscriptionToLedger,assessWizardStudyAndDecipher,quoteWizardVolumeInscription,
 type WizardVolumeInscriptionInput,
} from "@/lib/server/wizard-spellbook-volumes";
import {GmCampaignError} from "./errors";
import {isWizardInscriptionEnabled} from "./wizard-pilot-config";
import {loadVerifiedMesaSpellbookSnapshotInTx} from "./wizard-spellbook-store";
import {isWizardDowntimeTasksEnabled} from "./wizard-downtime-store";

type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
type InscriptionQuoteRow=typeof gmWizardInscriptionQuote.$inferSelect;
type InscriptionRole="owner-inscribe"|"gm-inscribe";

const QUOTE_TTL_MS=5*60_000;
const idSchema=z.string().min(1).max(180);

const decipherInputSchema=z.object({
 sourceInstanceId:idSchema,
 destinationBookInstanceId:idSchema,
 spellId:idSchema,
 method:z.enum(["read-magic","spellcraft-take10","spellcraft-adjudicated-roll"]),
 environmentSafe:z.boolean().optional(),
 d20Roll:z.number().int().min(1).max(20).optional(),
 externalRollReceiptId:idSchema.optional(),
}).strict();

const studyCheckInputSchema=z.object({
 windowId:idSchema,
 taskId:idSchema,
 method:z.enum(["spellcraft-take10","spellcraft-adjudicated-roll"]),
 environmentSafe:z.boolean().optional(),
 d20Roll:z.number().int().min(1).max(20).optional(),
 externalRollReceiptId:idSchema.optional(),
}).strict();

const prepareInscriptionInputSchema=z.object({
 windowId:idSchema,
 taskId:idSchema,
 idempotencyKey:z.string().regex(/^[a-zA-Z0-9:_-]{1,120}$/).optional(),
}).strict();

const NEUTRAL_DENY="Inscrição física indisponível; verifique as condições com o Mestre.";
const deny=(msg=NEUTRAL_DENY,status=409):never=>{throw new GmCampaignError(msg,status);};
const authDeny=():never=>{throw new GmCampaignError("Inscrição indisponível.",403);};

function requireInscriptionFlag(){
 if(!isWizardInscriptionEnabled())throw new GmCampaignError("Inscrição indisponível.",404);
}
function stable(v:unknown):string{
 if(v===null||typeof v!=="object")return JSON.stringify(v)??"undefined";
 if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";
 const o=v as Record<string,unknown>;
 return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
}
const hash=(v:unknown)=>createHash("sha256").update(stable(v)).digest("hex");

function clockSeconds(scene:typeof gmSession.$inferSelect["scene"]):number|null{
 const clock=scene.explorationClock;
 if(!clock)return null;
 const value=clock.elapsedSeconds??clock.elapsedMinutes*60;
 return Number.isSafeInteger(value)&&value>=0&&value<Number.MAX_SAFE_INTEGER?value:null;
}

async function lockedMembership(tx:Tx,campaignId:string){
 const [campaign]=await tx.select().from(gmCampaign).where(eq(gmCampaign.id,campaignId)).for("update");
 if(!campaign||campaign.status!=="active")return authDeny();
 const members=await tx.select().from(gmMember).where(eq(gmMember.campaignId,campaignId)).orderBy(asc(gmMember.userId)).for("update");
 const gm=members.find(m=>m.userId===campaign.ownerId&&m.status==="active"&&m.role==="gm");
 if(!gm)return authDeny();
 return {campaign,members,gmUserId:gm.userId};
}
type Membership=Awaited<ReturnType<typeof lockedMembership>>;
const activeMember=(m:Membership,userId:string)=>m.members.some(x=>x.userId===userId&&x.status==="active");

async function assertNoConflictingActivities(tx:Tx,campaignId:string,heroId:string){
 const runs=await tx.select({id:gmEncounterRun.id}).from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),inArray(gmEncounterRun.status,["active","paused"]))).orderBy(asc(gmEncounterRun.id)).for("update");
 if(runs.length)return deny();
 const now=new Date();
 const [activeArena]=await tx.select({id:arena.id}).from(arenaParticipant).innerJoin(arena,eq(arena.id,arenaParticipant.arenaId)).where(and(eq(arenaParticipant.sourceCampaignId,campaignId),eq(arenaParticipant.sourceGmHeroId,heroId),eq(arena.status,"active"))).limit(1);
 const [activeLobby]=await tx.select({id:lobby.id}).from(lobbyPlayer).innerJoin(lobby,eq(lobby.id,lobbyPlayer.lobbyId)).where(and(eq(lobbyPlayer.gmCampaignId,campaignId),eq(lobbyPlayer.gmHeroId,heroId),inArray(lobby.status,["open","running"]))).limit(1);
 const [activeLease]=await tx.select({id:gmPcControlLease.id}).from(gmPcControlLease).where(and(eq(gmPcControlLease.campaignId,campaignId),eq(gmPcControlLease.gmHeroId,heroId),eq(gmPcControlLease.status,"active"),isNull(gmPcControlLease.revokedAt),gt(gmPcControlLease.expiresAt,now))).limit(1);
 const [peerLease]=await tx.select({id:gmPeerDelegationLease.id}).from(gmPeerDelegationLease).where(and(eq(gmPeerDelegationLease.campaignId,campaignId),eq(gmPeerDelegationLease.gmHeroId,heroId),eq(gmPeerDelegationLease.status,"active"),isNull(gmPeerDelegationLease.revokedAt),gt(gmPeerDelegationLease.expiresAt,now))).limit(1);
 const [activeDelegation]=await tx.select({id:gmCopilotCombatDelegation.id}).from(gmCopilotCombatDelegation).where(and(eq(gmCopilotCombatDelegation.campaignId,campaignId),inArray(gmCopilotCombatDelegation.status,["active","paused_for_gm"]),gt(gmCopilotCombatDelegation.expiresAt,now))).limit(1);
 if(activeArena||activeLobby||activeLease||peerLease||activeDelegation)return deny();
}

/** Resolves canonical game seconds strictly from an open downtime window,
 * active scene session explorationClock, or persisted campaign clock.
 * NEVER falls back to wall-clock time. */
async function resolveAuthoritativeGameSecondsTx(tx:Tx,campaignId:string):Promise<{gameSeconds:number;windowId:string|null}>{
 const [openWin]=await tx.select().from(gmWizardDowntimeWindow).where(and(
  eq(gmWizardDowntimeWindow.campaignId,campaignId),
  eq(gmWizardDowntimeWindow.status,"open"),
 )).for("share");
 if(openWin){
  if(openWin.clockMode==="session"){
   if(!openWin.sessionId)return deny();
   const [sess]=await tx.select().from(gmSession).where(eq(gmSession.id,openWin.sessionId)).for("share");
   const sec=sess&&sess.phase==="scene"&&sess.closedAt===null?clockSeconds(sess.scene):null;
   if(sec===null||sec!==openWin.data.cursorGameSeconds)return deny();
   return {gameSeconds:sec,windowId:openWin.id};
  }
  const [cclock]=await tx.select().from(gmWizardCampaignClock).where(eq(gmWizardCampaignClock.campaignId,campaignId)).for("share");
  if(!cclock||cclock.totalGameSeconds!==openWin.data.cursorGameSeconds)return deny();
  return {gameSeconds:cclock.totalGameSeconds,windowId:openWin.id};
 }
 const sessions=await tx.select().from(gmSession).where(and(
  eq(gmSession.campaignId,campaignId),
  or(isNull(gmSession.closedAt),inArray(gmSession.phase,["scene","combat","paused"])),
 )).for("share");
 if(sessions.length===1&&sessions[0]!.phase==="scene"&&sessions[0]!.closedAt===null&&sessions[0]!.activeRunId===null&&sessions[0]!.pausedReason===null){
  const sec=clockSeconds(sessions[0]!.scene);
  if(sec!==null)return {gameSeconds:sec,windowId:null};
 }
 if(sessions.length===0){
  const [cclock]=await tx.select().from(gmWizardCampaignClock).where(eq(gmWizardCampaignClock.campaignId,campaignId)).for("share");
  if(cclock)return {gameSeconds:cclock.totalGameSeconds,windowId:null};
 }
 return deny();
}

function snapshotSpell(spell:SpellEntry,circle:number):GrimoireSpellSnapshot{
 return {
  id:spell.id,namePt:spell.namePt,nameEn:spell.nameEn,school:spell.school,circle,support:spell.support,
  summaryPt:spell.summaryPt,castingTimePt:spell.castingTimePt,rangeTextPt:spell.range.textPt,
  saveTextPt:spell.savingThrow.textPt,srTextPt:spell.spellResistance.textPt,
 };
}

function cloneGrimoireWithInscribedSpell(current:CharacterBuild,spell:SpellEntry,circle:number):CharacterGrimoire{
 return {
  spellbook:[...(current.grimoire?.spellbook??[]),spell.id],
  knownSpells:[...(current.grimoire?.knownSpells??[])],
  preparedSpells:Object.fromEntries(Object.entries(current.grimoire?.preparedSpells??{}).map(([k,v])=>[k,[...v]])),
  ...(current.grimoire?.preparedMetamagic?{preparedMetamagic:structuredClone(current.grimoire.preparedMetamagic)}:{}),
  ...(current.grimoire?.domainPreparedMetamagic?{domainPreparedMetamagic:structuredClone(current.grimoire.domainPreparedMetamagic)}:{}),
  ...(current.grimoire?.domainPreparedSpells?{domainPreparedSpells:{...current.grimoire.domainPreparedSpells}}:{}),
  ...(current.grimoire?.anyspellPreparations?{anyspellPreparations:structuredClone(current.grimoire.anyspellPreparations)}:{}),
  spellSnapshots:{...(current.grimoire?.spellSnapshots??{}),[spell.id]:snapshotSpell(spell,circle)},
  revision:(current.grimoire?.revision??0)+1,
 };
}

// =========================================================================
// 1. SRD 3.5 Decipher Evidence (DC 20 + circle or Read Magic, 1/day retry)
// =========================================================================

export async function recordMesaWizardDecipherAttempt(actorUserId:string,campaignId:string,heroId:string,rawInput:unknown){
 requireInscriptionFlag();
 const parsed=decipherInputSchema.safeParse(rawInput);if(!parsed.success)return deny();
 const input=parsed.data;
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const m=await lockedMembership(tx,campaignId);
  if(!activeMember(m,actorUserId))return authDeny();
  await assertNoConflictingActivities(tx,campaignId,heroId);
  const {gameSeconds,windowId}=await resolveAuthoritativeGameSecondsTx(tx,campaignId);
  const loaded=await loadVerifiedMesaSpellbookSnapshotInTx(tx,{campaignId,heroId,actorUserId});
  if(!loaded)return deny();
  const {snapshot,hero,gmUserId,ledgerRow}=loaded;

  // Anti-oracle: check identification of sourceInstanceId BEFORE inspecting spell/tradition
  const rawSource=(hero.build.inventoryInstances??[]).find(i=>i.instanceId===input.sourceInstanceId);
  if(!rawSource||rawSource.identified!==true)return deny();

  if(input.method==="spellcraft-adjudicated-roll"&&actorUserId!==gmUserId)return authDeny();
  if(snapshot.build.shopRevision===undefined||snapshot.build.grimoire?.revision===undefined)return deny();
  const volumeInput:WizardVolumeInscriptionInput={
   context:snapshot.context,
   expectedInventoryRevision:snapshot.build.shopRevision,
   expectedGrimoireRevision:snapshot.build.grimoire.revision,
   expectedVolumeRevision:ledgerRow.revision,
   sourceInstanceId:input.sourceInstanceId,
   destinationBookInstanceId:input.destinationBookInstanceId,
   spellId:input.spellId,
  };
  const vQuote=quoteWizardVolumeInscription(volumeInput,{readCurrent:()=>snapshot});
  if(vQuote.kind!=="volume-inscription-preview")return deny();

  const environmentSafe=input.environmentSafe??true;
  const assessment=assessWizardStudyAndDecipher({build:snapshot.build,quote:vQuote,environmentSafe});
  if(!assessment)return deny();

  const campaignDay=Math.floor(gameSeconds/STUDY_SECONDS);
  const [failedToday]=await tx.select({id:gmWizardStudyEvidence.id}).from(gmWizardStudyEvidence).where(and(
   eq(gmWizardStudyEvidence.campaignId,campaignId),
   eq(gmWizardStudyEvidence.heroId,hero.id),
   eq(gmWizardStudyEvidence.sourceInstanceId,input.sourceInstanceId),
   eq(gmWizardStudyEvidence.spellId,vQuote.spell.id),
   eq(gmWizardStudyEvidence.kind,"decipher"),
   eq(gmWizardStudyEvidence.passed,false),
   eq(gmWizardStudyEvidence.campaignDay,campaignDay),
  )).limit(1);
  if(failedToday)return deny("Decifração já falhou neste dia de jogo; aguarde o próximo dia legítimo.",409);

  let d20Roll:number|null=null;
  let totalResult:number|null=null;
  let passed=false;

  if(input.method==="read-magic"){
   if(input.d20Roll!==undefined)return deny();
   passed=true;
  }else if(input.method==="spellcraft-take10"){
   if(input.d20Roll!==undefined||!environmentSafe||assessment.spellcraftRanks<1)return deny();
   if(!assessment.decipherTake10Passes){
    throw new GmCampaignError(
     `Tomar 10 em Identificar Mágica (${assessment.decipherTake10Total}) não atinge a CD ${assessment.decipherDc} para decifrar; use Ler Magia ou rolagem adjudicada pelo Mestre.`,
     422,
    );
   }
   totalResult=assessment.decipherTake10Total;
   passed=true;
  }else{
   if(typeof input.d20Roll!=="number"||assessment.spellcraftRanks<1)return deny();
   d20Roll=input.d20Roll;
   totalResult=d20Roll+assessment.spellcraftBaseBonus;
   passed=totalResult>=assessment.decipherDc;
  }

  const evidenceId=randomUUID(),now=new Date();
  await tx.insert(gmWizardStudyEvidence).values({
   id:evidenceId,campaignId,heroId:hero.id,ownerUserId:hero.ownerId,gmUserId,windowId,taskId:null,
   kind:"decipher",method:input.method,spellId:vQuote.spell.id,wizardCircle:vQuote.spell.wizardCircle,
   sourceInstanceId:vQuote.source.instanceId,sourceItemId:vQuote.source.itemId,
   dc:assessment.decipherDc,skillRank:Math.floor(assessment.spellcraftRanks),skillBonus:assessment.spellcraftBaseBonus,specialistBonus:0,
   d20Roll,totalResult,passed,gameSeconds,campaignDay,adjudicatedByUserId:actorUserId,
   externalRollReceiptId:input.externalRollReceiptId??null,environmentSafe,createdAt:now,
  });

  return {
   evidenceId,kind:"decipher" as const,method:input.method,spellId:vQuote.spell.id,wizardCircle:vQuote.spell.wizardCircle,
   dc:assessment.decipherDc,skillRank:Math.floor(assessment.spellcraftRanks),skillBonus:assessment.spellcraftBaseBonus,specialistBonus:0,
   d20Roll,totalResult,passed,gameSeconds,campaignDay,
   ...(passed?{}:{nextRetryCampaignDay:campaignDay+1}),
  };
 });
}

// =========================================================================
// 2. SRD 3.5 Study Check Evidence (DC 15 + circle, +2 specialist, no Take 20)
// =========================================================================

export async function recordMesaWizardStudyCheck(actorUserId:string,campaignId:string,heroId:string,rawInput:unknown){
 requireInscriptionFlag();
 const parsed=studyCheckInputSchema.safeParse(rawInput);if(!parsed.success)return deny();
 const input=parsed.data;
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const m=await lockedMembership(tx,campaignId);
  if(!activeMember(m,actorUserId))return authDeny();
  await assertNoConflictingActivities(tx,campaignId,heroId);

  const [window]=await tx.select().from(gmWizardDowntimeWindow).where(and(
   eq(gmWizardDowntimeWindow.id,input.windowId),
   eq(gmWizardDowntimeWindow.campaignId,campaignId),
   eq(gmWizardDowntimeWindow.status,"open"),
  )).for("update");
  if(!window||window.fingerprint!==downtimeFingerprint(window.data))return deny();
  const task=window.data.tasks.find(t=>t.taskId===input.taskId&&t.heroId===heroId);
  if(!task||task.status!=="awaiting-study-check"||task.studySeconds!==STUDY_SECONDS||task.studyCompletedAt!==window.data.cursorGameSeconds)return deny();

  const [hold]=await tx.select().from(gmWizardResourceHold).where(and(
   eq(gmWizardResourceHold.windowId,window.id),
   eq(gmWizardResourceHold.heroId,heroId),
   eq(gmWizardResourceHold.taskId,task.taskId),
   eq(gmWizardResourceHold.status,"active"),
  )).for("share");
  if(!hold)return deny();

  const loaded=await loadVerifiedMesaSpellbookSnapshotInTx(tx,{campaignId,heroId,actorUserId});
  if(!loaded||loaded.hero.wizardDowntimeHoldId!==hold.id)return deny();
  const {snapshot,hero,gmUserId}=loaded;
  if(input.method==="spellcraft-adjudicated-roll"&&actorUserId!==gmUserId)return authDeny();

  const vQuote=quoteWizardVolumeInscription(task.volumeInput,{readCurrent:()=>snapshot});
  if(vQuote.kind!=="volume-inscription-preview"||vQuote.quoteFingerprint!==task.volumeFingerprint||vQuote.stateFingerprint!==task.volumeStateFingerprint)return deny();

  const environmentSafe=input.environmentSafe??true;
  const assessment=assessWizardStudyAndDecipher({build:snapshot.build,quote:vQuote,environmentSafe});
  if(!assessment||assessment.spellcraftRanks<1)return deny();

  let d20Roll:number|null=null;
  let totalResult:number;
  let passed:boolean;

  if(input.method==="spellcraft-take10"){
   if(input.d20Roll!==undefined||!environmentSafe)return deny();
   if(!assessment.studyTake10Passes){
    throw new GmCampaignError(
     `Tomar 10 em Identificar Mágica (${assessment.studyTake10Total}) não atinge a CD ${assessment.studyDc} para compreender a magia (Tomar 20 é proibido na SRD 3.5); realize rolagem adjudicada pelo Mestre.`,
     422,
    );
   }
   totalResult=assessment.studyTake10Total;
   passed=true;
  }else{
   if(typeof input.d20Roll!=="number")return deny();
   d20Roll=input.d20Roll;
   totalResult=d20Roll+assessment.studyBonus;
   passed=totalResult>=assessment.studyDc;
  }

  const gameSeconds=window.data.cursorGameSeconds;
  const campaignDay=Math.floor(gameSeconds/STUDY_SECONDS);
  const evidenceId=randomUUID(),now=new Date();
  await tx.insert(gmWizardStudyEvidence).values({
   id:evidenceId,campaignId,heroId:hero.id,ownerUserId:hero.ownerId,gmUserId,
   windowId:window.id,taskId:task.taskId,kind:"study-check",method:input.method,
   spellId:vQuote.spell.id,wizardCircle:vQuote.spell.wizardCircle,
   sourceInstanceId:vQuote.source.instanceId,sourceItemId:vQuote.source.itemId,
   dc:assessment.studyDc,skillRank:Math.floor(assessment.spellcraftRanks),skillBonus:assessment.spellcraftBaseBonus,
   specialistBonus:assessment.studySpecialistBonus,d20Roll,totalResult,passed,gameSeconds,campaignDay,
   adjudicatedByUserId:actorUserId,externalRollReceiptId:input.externalRollReceiptId??null,environmentSafe,createdAt:now,
  });

  return {
   evidenceId,kind:"study-check" as const,method:input.method,spellId:vQuote.spell.id,wizardCircle:vQuote.spell.wizardCircle,
   dc:assessment.studyDc,skillRank:Math.floor(assessment.spellcraftRanks),skillBonus:assessment.spellcraftBaseBonus,
   specialistBonus:assessment.studySpecialistBonus,d20Roll,totalResult,passed,gameSeconds,campaignDay,
  };
 });
}

// =========================================================================
// 3. C2 Atomic Physical Inscription Quote / Dual Approval / Commit
// =========================================================================

function inscriptionRoles(ownerUserId:string,gmUserId:string,actorUserId:string):InscriptionRole[]{
 return [...(ownerUserId===actorUserId?["owner-inscribe" as const]:[]),...(gmUserId===actorUserId?["gm-inscribe" as const]:[])];
}
function computeInscriptionApprovalFingerprint(q:Pick<InscriptionQuoteRow,
 "id"|"campaignId"|"heroId"|"ownerUserId"|"gmUserId"|"requesterUserId"|"windowId"|"holdId"|"taskId"|"sessionId"|
 "decipherEvidenceId"|"studyEvidenceId"|"spellId"|"wizardCircle"|"pageCount"|"sourceInstanceId"|"sourceItemId"|
 "destinationBookInstanceId"|"destinationBookItemId"|"firstPage"|"lastPage"|"inkCostCp"|
 "expectedHeroRevision"|"expectedInventoryRevision"|"expectedGrimoireRevision"|"expectedVolumeRevision"|
 "expectedWindowRevision"|"expectedSessionRevision"|"volumeQuoteFingerprint"|"volumeStateFingerprint"|"ledgerFingerprint"|"windowFingerprint"
>){
 return hash({
  id:q.id,campaignId:q.campaignId,heroId:q.heroId,ownerUserId:q.ownerUserId,gmUserId:q.gmUserId,requesterUserId:q.requesterUserId,
  windowId:q.windowId,holdId:q.holdId,taskId:q.taskId,sessionId:q.sessionId,
  decipherEvidenceId:q.decipherEvidenceId,studyEvidenceId:q.studyEvidenceId,spellId:q.spellId,wizardCircle:q.wizardCircle,pageCount:q.pageCount,
  sourceInstanceId:q.sourceInstanceId,sourceItemId:q.sourceItemId,destinationBookInstanceId:q.destinationBookInstanceId,destinationBookItemId:q.destinationBookItemId,
  firstPage:q.firstPage,lastPage:q.lastPage,inkCostCp:q.inkCostCp,
  expectedHeroRevision:q.expectedHeroRevision,expectedInventoryRevision:q.expectedInventoryRevision,expectedGrimoireRevision:q.expectedGrimoireRevision,
  expectedVolumeRevision:q.expectedVolumeRevision,expectedWindowRevision:q.expectedWindowRevision,expectedSessionRevision:q.expectedSessionRevision,
  volumeQuoteFingerprint:q.volumeQuoteFingerprint,volumeStateFingerprint:q.volumeStateFingerprint,ledgerFingerprint:q.ledgerFingerprint,windowFingerprint:q.windowFingerprint,
 });
}

function summarizeInscriptionQuote(q:InscriptionQuoteRow,actorUserId:string,extra?:{spellNamePt?:string;goldBeforeCp?:number;usedBefore?:number;capacityPages?:number}){
 return {
  inscriptionId:q.id,confirmationKey:q.confirmationKey,status:q.status,
  campaignId:q.campaignId,heroId:q.heroId,windowId:q.windowId,holdId:q.holdId,taskId:q.taskId,
  spellId:q.spellId,...(extra?.spellNamePt?{spellNamePt:extra.spellNamePt}:{}),
  wizardCircle:q.wizardCircle,pageCount:q.pageCount,
  destinationBookInstanceId:q.destinationBookInstanceId,destinationBookItemId:q.destinationBookItemId,
  firstPage:q.firstPage,lastPage:q.lastPage,inkCostCp:q.inkCostCp,usesBlessedBook:q.destinationBookItemId==="blessed-book",
  ...(extra?.goldBeforeCp!==undefined?{goldBeforeCp:extra.goldBeforeCp,goldAfterCp:extra.goldBeforeCp-q.inkCostCp}:{}),
  ...(extra?.usedBefore!==undefined&&extra?.capacityPages!==undefined?{usedPagesBefore:extra.usedBefore,usedPagesAfter:extra.usedBefore+q.pageCount,capacityPages:extra.capacityPages}:{}),
  sourceInstanceId:q.sourceInstanceId,sourceItemId:q.sourceItemId,sourceConsumedOnCommit:true,
  elapsedStudySeconds:STUDY_SECONDS,elapsedWritingSeconds:WRITING_SECONDS,
  ownRoles:inscriptionRoles(q.ownerUserId,q.gmUserId,actorUserId),
  expiresAt:q.expiresAt.toISOString(),
  ...(q.receipt?{receipt:q.receipt}:{}),
 };
}

async function loadReadyTaskContextTx(tx:Tx,params:{campaignId:string;heroId:string;actorUserId:string;windowId:string;taskId:string}){
 const {campaignId,heroId,actorUserId,windowId,taskId}=params;
 const m=await lockedMembership(tx,campaignId);
 if(!activeMember(m,actorUserId))return authDeny();
 await assertNoConflictingActivities(tx,campaignId,heroId);

 const [window]=await tx.select().from(gmWizardDowntimeWindow).where(and(
  eq(gmWizardDowntimeWindow.id,windowId),
  eq(gmWizardDowntimeWindow.campaignId,campaignId),
  eq(gmWizardDowntimeWindow.status,"open"),
 )).for("update");
 if(!window||window.fingerprint!==downtimeFingerprint(window.data))return deny();

 let session:typeof gmSession.$inferSelect|null=null;
 let cclock:typeof gmWizardCampaignClock.$inferSelect|null=null;
 if(window.clockMode==="session"){
  if(!window.sessionId)return deny();
  const openSessions=await tx.select().from(gmSession).where(and(
   eq(gmSession.campaignId,campaignId),
   or(isNull(gmSession.closedAt),inArray(gmSession.phase,["scene","combat","paused"])),
  )).orderBy(asc(gmSession.id)).for("update");
  const s=openSessions[0];
  if(openSessions.length!==1||!s||s.id!==window.sessionId||s.phase!=="scene"||s.closedAt!==null||s.activeRunId!==null||s.pausedReason!==null||s.revision!==window.sessionRevision)return deny();
  const sec=clockSeconds(s.scene);if(sec===null||sec!==window.data.cursorGameSeconds)return deny();
  session=s;
 }else{
  const [cc]=await tx.select().from(gmWizardCampaignClock).where(eq(gmWizardCampaignClock.campaignId,campaignId)).for("update");
  if(!cc||cc.totalGameSeconds!==window.data.cursorGameSeconds)return deny();
  cclock=cc;
  const openSessions=await tx.select().from(gmSession).where(and(
   eq(gmSession.campaignId,campaignId),
   or(isNull(gmSession.closedAt),inArray(gmSession.phase,["scene","combat","paused"])),
  )).orderBy(asc(gmSession.id)).for("update");
  if(window.sessionId!==null){
   const s=openSessions[0];
   if(openSessions.length!==1||!s||s.id!==window.sessionId||s.phase!=="scene"||s.closedAt!==null||s.activeRunId!==null||s.pausedReason!==null||s.revision!==window.sessionRevision)return deny();
   const sec=clockSeconds(s.scene);if(sec===null||cc.anchoredSessionId!==s.id||cc.anchoredSessionRevision!==s.revision||cc.anchoredSessionClockSeconds!==sec)return deny();
   session=s;
  }else if(openSessions.length!==0){
   return deny();
  }
 }

 const task=window.data.tasks.find(t=>t.taskId===taskId&&t.heroId===heroId);
 if(!task||task.status!=="ready-to-inscribe"||task.studyPassed!==true||task.studySeconds!==STUDY_SECONDS||task.writingSeconds!==WRITING_SECONDS||
  task.writingCompletedAt===undefined||!task.studyReceiptId)return deny();

 const [hold]=await tx.select().from(gmWizardResourceHold).where(and(
  eq(gmWizardResourceHold.campaignId,campaignId),
  eq(gmWizardResourceHold.windowId,window.id),
  eq(gmWizardResourceHold.heroId,heroId),
  eq(gmWizardResourceHold.taskId,task.taskId),
  eq(gmWizardResourceHold.status,"active"),
 )).for("update");
 if(!hold)return deny();

 const loaded=await loadVerifiedMesaSpellbookSnapshotInTx(tx,{campaignId,heroId,actorUserId});
 if(!loaded||loaded.hero.wizardDowntimeHoldId!==hold.id)return deny();
 const {snapshot,ledgerRow,hero,gmUserId}=loaded;

 const [dec]=await tx.select().from(gmWizardStudyEvidence).where(and(
  eq(gmWizardStudyEvidence.id,task.decipherReceiptId),
  eq(gmWizardStudyEvidence.campaignId,campaignId),
  eq(gmWizardStudyEvidence.heroId,hero.id),
  eq(gmWizardStudyEvidence.kind,"decipher"),
  eq(gmWizardStudyEvidence.passed,true),
 )).for("share");
 const [stu]=await tx.select().from(gmWizardStudyEvidence).where(and(
  eq(gmWizardStudyEvidence.id,task.studyReceiptId),
  eq(gmWizardStudyEvidence.campaignId,campaignId),
  eq(gmWizardStudyEvidence.heroId,hero.id),
  eq(gmWizardStudyEvidence.kind,"study-check"),
  eq(gmWizardStudyEvidence.passed,true),
 )).for("share");
 if(!dec||!stu||dec.spellId!==task.volumeInput.spellId||stu.spellId!==task.volumeInput.spellId||
  dec.sourceInstanceId!==task.volumeInput.sourceInstanceId||stu.sourceInstanceId!==task.volumeInput.sourceInstanceId)return deny();

 const vQuote=quoteWizardVolumeInscription(task.volumeInput,{readCurrent:()=>snapshot});
 if(vQuote.kind!=="volume-inscription-preview"||vQuote.quoteFingerprint!==task.volumeFingerprint||vQuote.stateFingerprint!==task.volumeStateFingerprint)return deny();
 if(hold.sourceInstanceId!==vQuote.source.instanceId||hold.destinationBookInstanceId!==vQuote.destination.bookInstanceId||
  hold.firstPage!==vQuote.destination.firstPage||hold.lastPage!==vQuote.destination.lastPage||
  hold.ledgerFingerprint!==ledgerRow.ledgerFingerprint||stu.dc!==15+vQuote.spell.wizardCircle)return deny();

 const goldBeforeCp=hero.build.goldCp??0;
 if(!Number.isSafeInteger(goldBeforeCp)||goldBeforeCp<vQuote.destination.inkCostCp)return deny("Ouro insuficiente para tinta de inscrição.",409);

 return {m,window,session,cclock,task,hold,snapshot,ledgerRow,hero,gmUserId,dec,stu,vQuote,goldBeforeCp};
}

export async function prepareMesaInscriptionCommitQuote(actorUserId:string,campaignId:string,heroId:string,rawInput:unknown){
 requireInscriptionFlag();
 const parsed=prepareInscriptionInputSchema.safeParse(rawInput);if(!parsed.success)return deny();
 const input=parsed.data;
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  if(input.idempotencyKey){
   const [existing]=await tx.select().from(gmWizardInscriptionQuote).where(and(
    eq(gmWizardInscriptionQuote.campaignId,campaignId),
    eq(gmWizardInscriptionQuote.heroId,heroId),
    eq(gmWizardInscriptionQuote.idempotencyKey,input.idempotencyKey),
   )).for("update");
   if(existing){
    if(existing.windowId!==input.windowId||existing.taskId!==input.taskId||existing.requesterUserId!==actorUserId)return deny("Chave de idempotência já utilizada para outra inscrição.",409);
    return summarizeInscriptionQuote(existing,actorUserId);
   }
  }
  const ctx=await loadReadyTaskContextTx(tx,{campaignId,heroId,actorUserId,windowId:input.windowId,taskId:input.taskId});
  if(!inscriptionRoles(ctx.hero.ownerId,ctx.gmUserId,actorUserId).length)return authDeny();
  const now=new Date(),inscriptionId=randomUUID();
  const baseFields={
   id:inscriptionId,campaignId,heroId:ctx.hero.id,ownerUserId:ctx.hero.ownerId,gmUserId:ctx.gmUserId,requesterUserId:actorUserId,
   windowId:ctx.window.id,holdId:ctx.hold.id,taskId:ctx.task.taskId,sessionId:ctx.session?.id??null,
   decipherEvidenceId:ctx.dec.id,studyEvidenceId:ctx.stu.id,
   spellId:ctx.vQuote.spell.id,wizardCircle:ctx.vQuote.spell.wizardCircle,pageCount:ctx.vQuote.spell.pageCount,
   sourceInstanceId:ctx.vQuote.source.instanceId,sourceItemId:ctx.vQuote.source.itemId,
   destinationBookInstanceId:ctx.vQuote.destination.bookInstanceId,destinationBookItemId:ctx.vQuote.destination.bookItemId,
   firstPage:ctx.vQuote.destination.firstPage,lastPage:ctx.vQuote.destination.lastPage,inkCostCp:ctx.vQuote.destination.inkCostCp,
   expectedHeroRevision:ctx.hero.revision,expectedInventoryRevision:ctx.vQuote.expectedInventoryRevision,
   expectedGrimoireRevision:ctx.vQuote.expectedGrimoireRevision,expectedVolumeRevision:ctx.vQuote.expectedVolumeRevision,
   expectedWindowRevision:ctx.window.windowRevision,expectedSessionRevision:ctx.session?.revision??null,
   volumeQuoteFingerprint:ctx.vQuote.quoteFingerprint,volumeStateFingerprint:ctx.vQuote.stateFingerprint,
   ledgerFingerprint:ctx.ledgerRow.ledgerFingerprint,windowFingerprint:ctx.window.fingerprint,
  };
  const [q]=await tx.insert(gmWizardInscriptionQuote).values({
   ...baseFields,
   approvalFingerprint:computeInscriptionApprovalFingerprint(baseFields),
   confirmationKey:randomUUID(),
   idempotencyKey:input.idempotencyKey??null,
   status:"pending",
   expiresAt:new Date(now.getTime()+QUOTE_TTL_MS),
   createdAt:now,
  }).returning();
  return summarizeInscriptionQuote(q!,actorUserId,{
   spellNamePt:ctx.vQuote.spell.namePt,goldBeforeCp:ctx.goldBeforeCp,
   usedBefore:ctx.vQuote.destination.usedBefore,capacityPages:ctx.vQuote.destination.capacityPages,
  });
 });
}

export async function readMesaInscriptionCommitQuote(actorUserId:string,campaignId:string,inscriptionId:string){
 requireInscriptionFlag();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const [q]=await tx.select().from(gmWizardInscriptionQuote).where(and(
   eq(gmWizardInscriptionQuote.campaignId,campaignId),
   eq(gmWizardInscriptionQuote.id,inscriptionId),
  )).for("update");
  if(!q)return authDeny();
  const m=await lockedMembership(tx,campaignId);
  if(!activeMember(m,actorUserId)||!inscriptionRoles(q.ownerUserId,q.gmUserId,actorUserId).length)return authDeny();
  if(q.status==="pending"){
   if(q.expiresAt.getTime()<=Date.now())return deny();
   const ctx=await loadReadyTaskContextTx(tx,{campaignId,heroId:q.heroId,actorUserId,windowId:q.windowId,taskId:q.taskId});
   if(q.approvalFingerprint!==computeInscriptionApprovalFingerprint(q)||q.holdId!==ctx.hold.id||q.expectedHeroRevision!==ctx.hero.revision||
    q.expectedWindowRevision!==ctx.window.windowRevision||q.windowFingerprint!==ctx.window.fingerprint||
    q.ledgerFingerprint!==ctx.ledgerRow.ledgerFingerprint||q.volumeQuoteFingerprint!==ctx.vQuote.quoteFingerprint||
    q.volumeStateFingerprint!==ctx.vQuote.stateFingerprint)return deny();
   return summarizeInscriptionQuote(q,actorUserId,{
    spellNamePt:ctx.vQuote.spell.namePt,goldBeforeCp:ctx.goldBeforeCp,
    usedBefore:ctx.vQuote.destination.usedBefore,capacityPages:ctx.vQuote.destination.capacityPages,
   });
  }
  return summarizeInscriptionQuote(q,actorUserId);
 });
}

export async function setMesaInscriptionApproval(
 actorUserId:string,
 campaignId:string,
 inscriptionId:string,
 input:{role:InscriptionRole;confirmationKey:string;choice:"approve"|"revoke"},
){
 requireInscriptionFlag();
 if(!["owner-inscribe","gm-inscribe"].includes(input.role)||!["approve","revoke"].includes(input.choice)||typeof input.confirmationKey!=="string")return deny();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const [q]=await tx.select().from(gmWizardInscriptionQuote).where(and(
   eq(gmWizardInscriptionQuote.campaignId,campaignId),
   eq(gmWizardInscriptionQuote.id,inscriptionId),
  )).for("update");
  if(!q)return authDeny();
  const m=await lockedMembership(tx,campaignId);
  if(!activeMember(m,actorUserId)||q.confirmationKey!==input.confirmationKey)return authDeny();
  if(input.role==="gm-inscribe"&&(m.gmUserId!==actorUserId||q.gmUserId!==actorUserId))return authDeny();
  if(input.role==="owner-inscribe"&&q.ownerUserId!==actorUserId)return authDeny();
  if(q.status!=="pending")return deny();

  const approved=input.choice==="approve";
  if(approved){
   if(q.expiresAt.getTime()<=Date.now()||q.approvalFingerprint!==computeInscriptionApprovalFingerprint(q))return deny();
   const ctx=await loadReadyTaskContextTx(tx,{campaignId,heroId:q.heroId,actorUserId,windowId:q.windowId,taskId:q.taskId});
   if(ctx.hero.ownerId!==q.ownerUserId||ctx.gmUserId!==q.gmUserId||q.holdId!==ctx.hold.id||
    q.expectedHeroRevision!==ctx.hero.revision||q.expectedWindowRevision!==ctx.window.windowRevision||
    q.windowFingerprint!==ctx.window.fingerprint||q.ledgerFingerprint!==ctx.ledgerRow.ledgerFingerprint||
    q.volumeQuoteFingerprint!==ctx.vQuote.quoteFingerprint||q.volumeStateFingerprint!==ctx.vQuote.stateFingerprint)return deny();
  }
  const [old]=await tx.select().from(gmWizardInscriptionApproval).where(and(
   eq(gmWizardInscriptionApproval.inscriptionId,q.id),
   eq(gmWizardInscriptionApproval.userId,actorUserId),
   eq(gmWizardInscriptionApproval.role,input.role),
  )).for("update");
  if(old&&old.approved===approved)return {approved,role:input.role};
  const values={approved,approvalFingerprint:q.approvalFingerprint,approvalReceiptId:randomUUID(),updatedAt:new Date()};
  if(old)await tx.update(gmWizardInscriptionApproval).set(values).where(eq(gmWizardInscriptionApproval.id,old.id));
  else await tx.insert(gmWizardInscriptionApproval).values({id:randomUUID(),inscriptionId:q.id,userId:actorUserId,role:input.role,...values});
  return {approved,role:input.role};
 });
}

export async function executeMesaInscriptionCommit(actorUserId:string,campaignId:string,inscriptionId:string):Promise<WizardInscriptionExecutionReceipt>{
 requireInscriptionFlag();
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const [q]=await tx.select().from(gmWizardInscriptionQuote).where(and(
   eq(gmWizardInscriptionQuote.campaignId,campaignId),
   eq(gmWizardInscriptionQuote.id,inscriptionId),
  )).for("update");
  if(!q)return authDeny();
  const m=await lockedMembership(tx,campaignId);
  if(!activeMember(m,actorUserId)||q.requesterUserId!==actorUserId||!inscriptionRoles(q.ownerUserId,q.gmUserId,actorUserId).length)return authDeny();

  // Idempotent replay: returns exact historical receipt without touching hero, gold, scroll, or ledger
  if(q.status==="executed"){
   if(!q.receipt)return deny();
   return structuredClone(q.receipt);
  }
  if(q.status!=="pending")return deny();

  const approvals=await tx.select().from(gmWizardInscriptionApproval).where(eq(gmWizardInscriptionApproval.inscriptionId,q.id)).orderBy(asc(gmWizardInscriptionApproval.id)).for("update");
  const ctx=await loadReadyTaskContextTx(tx,{campaignId,heroId:q.heroId,actorUserId,windowId:q.windowId,taskId:q.taskId});

  // Re-check wall-clock auth TTL & exact state AFTER all locks!
  if(q.expiresAt.getTime()<=Date.now()||q.approvalFingerprint!==computeInscriptionApprovalFingerprint(q)||
   ctx.hero.ownerId!==q.ownerUserId||ctx.gmUserId!==q.gmUserId||q.holdId!==ctx.hold.id||
   q.expectedHeroRevision!==ctx.hero.revision||q.expectedInventoryRevision!==ctx.vQuote.expectedInventoryRevision||
   q.expectedGrimoireRevision!==ctx.vQuote.expectedGrimoireRevision||q.expectedVolumeRevision!==ctx.ledgerRow.revision||
   q.expectedWindowRevision!==ctx.window.windowRevision||q.windowFingerprint!==ctx.window.fingerprint||
   q.ledgerFingerprint!==ctx.ledgerRow.ledgerFingerprint||q.volumeQuoteFingerprint!==ctx.vQuote.quoteFingerprint||
   q.volumeStateFingerprint!==ctx.vQuote.stateFingerprint||
   q.sessionId!==(ctx.session?.id??null)||q.expectedSessionRevision!==(ctx.session?.revision??null))return deny();

  const ownerApp=approvals.find(a=>a.role==="owner-inscribe"&&a.userId===ctx.hero.ownerId&&a.approved&&a.approvalFingerprint===q.approvalFingerprint);
  const gmApp=approvals.find(a=>a.role==="gm-inscribe"&&a.userId===ctx.gmUserId&&a.approved&&a.approvalFingerprint===q.approvalFingerprint);
  if(!ownerApp||!gmApp||ownerApp.approvalReceiptId===gmApp.approvalReceiptId)return deny();

  const spell=findCompendiumEntry(q.spellId,"spell") as SpellEntry|null;
  if(!spell||spell.kind!=="spell"||spell.levelsByList.wizard!==q.wizardCircle)return deny();

  // Pure ledger progression (checks sealed C1 quote + snapshot hash + non-overlapping pages)
  const appliedLedger=applyScrollInscriptionToLedger({snapshot:ctx.snapshot,quote:ctx.vQuote,inscriptionReceiptId:q.id});
  if(!appliedLedger)return deny();

  // Pure B1 downtime window transition (ready-to-inscribe -> inscribed)
  const b1Request:DowntimeRequest={
   campaignId,clockId:ctx.window.data.clockId,windowId:ctx.window.id,
   expectedWindowRevision:ctx.window.windowRevision,expectedWindowFingerprint:ctx.window.fingerprint,
   expectedClockRevision:ctx.window.data.clockRevision,expectedGameSeconds:ctx.window.data.cursorGameSeconds,
   actionId:`inscribe:${q.id}`,command:{kind:"complete-inscription",taskId:q.taskId,inscriptionReceiptId:q.id},
  };
  const b1Snap:DowntimeHostSnapshot={
   campaignId,clockId:ctx.window.data.clockId,windowId:ctx.window.id,authoritative:true,
   clockRevision:ctx.window.data.clockRevision,gameSeconds:ctx.window.data.cursorGameSeconds,
   activeGmUserId:ctx.gmUserId,callerUserId:actorUserId,
   phase:ctx.session?"scene":"between-sessions",noConflictingRunOrActivity:true,
   affectedParticipants:ctx.window.data.participants,window:ctx.window.data,windowFingerprint:ctx.window.fingerprint,
  };
  const b1Host:DowntimeHost={
   readCurrent:()=>b1Snap,
   verifyAuthority:i=>({requestFingerprint:i.requestFingerprint,gmApprovalReceiptId:gmApp.approvalReceiptId,ownerApprovals:[{ownerUserId:ctx.hero.ownerId,receiptId:ownerApp.approvalReceiptId}]}),
   readVolumeQuote:()=>ctx.vQuote,
   verifyWorkingFacts:()=>true,
   verifyStudyEligibility:()=>null,
   verifyStudyCheck:()=>null,
   verifyInscriptionCompletion:(t,rid)=>t.taskId===q.taskId&&rid===q.id,
  };
  const winProposal=proposeWizardDowntime(b1Request,b1Host);
  if(winProposal.kind!=="transition"||!isConfirmedDowntimeProposal(winProposal))return deny();

  // Build atomic hero mutation (gold debit, scroll consumption, economyLog, grimoire.spellbook + revision)
  const now=new Date(),nowIso=now.toISOString();
  const beforeBuild=ctx.hero.build;
  const beforeGoldCp=ctx.goldBeforeCp;
  const afterGoldCp=beforeGoldCp-q.inkCostCp;
  if(!Number.isSafeInteger(afterGoldCp)||afterGoldCp<0)return deny();

  const nextInstances=structuredClone(beforeBuild.inventoryInstances??[]);
  const srcIdx=nextInstances.findIndex(i=>i.instanceId===q.sourceInstanceId);
  if(srcIdx<0)return deny();
  const srcItem=nextInstances[srcIdx]!;
  if(srcItem.identified!==true||srcItem.quantity!==1||srcItem.charges!==1||srcItem.itemId!==q.sourceItemId)return deny();
  nextInstances.splice(srcIdx,1);

  let nextBag=beforeBuild.bag?[...beforeBuild.bag]:undefined;
  if(nextBag&&nextBag.includes(q.sourceItemId))nextBag=withoutOne(nextBag,q.sourceItemId);

  const economyLedgerTxId=randomUUID();
  const usesBlessedBook=q.destinationBookItemId==="blessed-book";
  const ledgerEntry:EconomyLedgerEntry={
   txId:economyLedgerTxId,at:nowIso,kind:"consume",itemId:q.sourceItemId,instanceId:q.sourceInstanceId,
   labelPt:`Inscrição física no grimório: ${spell.namePt} (${q.wizardCircle}º círculo)`,
   quantity:1,deltaCp:-q.inkCostCp,balanceAfterCp:afterGoldCp,idempotencyKey:`wizard-inscription:${q.id}`,
   notePt:`Págs. ${q.firstPage}–${q.lastPage} (${usesBlessedBook?"Grimório Abençoado — 0 PO":`${q.inkCostCp/100} PO tinta`}) · 24h estudo + 24h escrita.`,
  };

  const beforeGrimoireRevision=beforeBuild.grimoire?.revision??0;
  const beforeShopRevision=beforeBuild.shopRevision??0;
  const nextBuild:CharacterBuild={
   ...beforeBuild,
   goldCp:afterGoldCp,
   ...(nextBag!==undefined?{bag:nextBag}:{}),
   inventoryInstances:nextInstances,
   shopRevision:beforeShopRevision+1,
   economyLog:[...(beforeBuild.economyLog??[]),ledgerEntry].slice(-200),
   grimoire:cloneGrimoireWithInscribedSpell(beforeBuild,spell,q.wizardCircle),
  };

  // Strict pre-commit invariants: identity, XP, level, class, feats, skills, worn gear untouched; exact gold delta!
  assertCharacterGrimoireInvariants(beforeBuild,nextBuild,{
   allowInscriptionResourceChanges:true,
   expectedGoldDeltaCp:-q.inkCostCp,
  });

  const nextHeroRevision=ctx.hero.revision+1;
  const nextSessionRevision=ctx.session?ctx.session.revision+1:0;

  // 1. Insert trigger-verified transactional commit proof bound to txid_current()
  await tx.insert(gmWizardInscriptionCommit).values({
   id:q.id,campaignId,heroId:ctx.hero.id,windowId:ctx.window.id,holdId:ctx.hold.id,taskId:q.taskId,
   txid:sql`txid_current()::text` as unknown as string,
   spellId:q.spellId,sourceInstanceId:q.sourceInstanceId,destinationBookInstanceId:q.destinationBookInstanceId,
   firstPage:q.firstPage,lastPage:q.lastPage,inkCostCp:q.inkCostCp,
   goldBeforeCp:beforeGoldCp,goldAfterCp:afterGoldCp,
   heroRevisionBefore:ctx.hero.revision,heroRevisionAfter:nextHeroRevision,
   ledgerRevisionBefore:ctx.ledgerRow.revision,ledgerRevisionAfter:appliedLedger.nextLedger.revision,
   nextLedgerFingerprint:appliedLedger.ledgerFingerprint,createdAt:now,
  });

  // 2. Transition resource hold active -> committed
  const [holdUpdated]=await tx.update(gmWizardResourceHold).set({
   status:"committed",releasedAt:now,releasedByUserId:actorUserId,
  }).where(and(eq(gmWizardResourceHold.id,ctx.hold.id),eq(gmWizardResourceHold.status,"active"))).returning({id:gmWizardResourceHold.id});
  if(!holdUpdated)return deny();

  // 3. Atomic hero update (clears hold pointer + writes exact inscribed build & revision)
  const [heroUpdated]=await tx.update(gmHero).set({
   build:nextBuild,revision:nextHeroRevision,wizardDowntimeHoldId:null,updatedAt:now,
  }).where(and(
   eq(gmHero.id,ctx.hero.id),eq(gmHero.campaignId,campaignId),
   eq(gmHero.revision,ctx.hero.revision),eq(gmHero.wizardDowntimeHoldId,ctx.hold.id),
  )).returning({id:gmHero.id});
  if(!heroUpdated)return deny();

  // 4. Advance physical spellbook ledger atomically
  await tx.update(gmWizardSpellbookLedger).set({
   revision:appliedLedger.nextLedger.revision,
   data:appliedLedger.nextLedger,
   ledgerFingerprint:appliedLedger.ledgerFingerprint,
   bookFingerprint:appliedLedger.bookFingerprint,
   lastInscriptionId:q.id,
   updatedAt:now,
  }).where(and(eq(gmWizardSpellbookLedger.heroId,ctx.hero.id),eq(gmWizardSpellbookLedger.revision,ctx.ledgerRow.revision)));

  // 5. Sync open session party build + revision (if session-bound)
  if(ctx.session){
   const nextParty=ctx.session.scene.sceneState.party.map(p=>p.id===ctx.hero.id?nextBuild:p);
   const [sessUpdated]=await tx.update(gmSession).set({
    revision:nextSessionRevision,
    scene:{...ctx.session.scene,sceneState:{...ctx.session.scene.sceneState,party:nextParty}},
    updatedAt:now,
   }).where(and(eq(gmSession.id,ctx.session.id),eq(gmSession.revision,ctx.session.revision))).returning({id:gmSession.id});
   if(!sessUpdated)return deny();
   if(ctx.cclock){
    await tx.update(gmWizardCampaignClock).set({anchoredSessionRevision:nextSessionRevision,updatedAt:now}).where(eq(gmWizardCampaignClock.campaignId,campaignId));
   }
  }

  // 6. Advance downtime window task ready-to-inscribe -> inscribed
  const [winUpdated]=await tx.update(gmWizardDowntimeWindow).set({
   windowRevision:winProposal.next.revision,
   sessionRevision:nextSessionRevision,
   fingerprint:winProposal.nextWindowFingerprint,
   data:winProposal.next,
   updatedAt:now,
  }).where(and(
   eq(gmWizardDowntimeWindow.id,ctx.window.id),
   eq(gmWizardDowntimeWindow.windowRevision,ctx.window.windowRevision),
   eq(gmWizardDowntimeWindow.fingerprint,ctx.window.fingerprint),
  )).returning({id:gmWizardDowntimeWindow.id});
  if(!winUpdated)return deny();

  const receipt:WizardInscriptionExecutionReceipt={
   ok:true,status:"inscribed",inscriptionId:q.id,campaignId,heroId:ctx.hero.id,windowId:ctx.window.id,taskId:q.taskId,holdId:ctx.hold.id,
   spellId:spell.id,spellNamePt:spell.namePt,wizardCircle:q.wizardCircle,pageCount:q.pageCount,
   destinationBookInstanceId:q.destinationBookInstanceId,destinationBookItemId:q.destinationBookItemId,
   firstPage:q.firstPage,lastPage:q.lastPage,
   usedPagesBefore:ctx.vQuote.destination.usedBefore,usedPagesAfter:ctx.vQuote.destination.usedAfter,capacityPages:ctx.vQuote.destination.capacityPages,
   usesBlessedBook,inkCostCp:q.inkCostCp,goldBeforeCp:beforeGoldCp,goldAfterCp:afterGoldCp,
   sourceInstanceId:q.sourceInstanceId,sourceItemId:q.sourceItemId,sourceConsumed:true,
   elapsedStudySeconds:STUDY_SECONDS,elapsedWritingSeconds:WRITING_SECONDS,
   decipherEvidenceId:q.decipherEvidenceId,studyEvidenceId:q.studyEvidenceId,
   heroRevisionBefore:ctx.hero.revision,heroRevisionAfter:nextHeroRevision,
   grimoireRevisionBefore:beforeGrimoireRevision,grimoireRevisionAfter:beforeGrimoireRevision+1,
   shopRevisionBefore:beforeShopRevision,shopRevisionAfter:beforeShopRevision+1,
   ledgerRevisionBefore:ctx.ledgerRow.revision,ledgerRevisionAfter:appliedLedger.nextLedger.revision,
   windowRevisionBefore:ctx.window.windowRevision,windowRevisionAfter:winProposal.next.revision,
   sessionRevisionAfter:ctx.session?nextSessionRevision:null,
   ownerApprovalReceiptId:ownerApp.approvalReceiptId,gmApprovalReceiptId:gmApp.approvalReceiptId,
   economyLedgerTxId,
  };

  // 7. Public event + idempotent gm_command when session-bound
  if(ctx.session){
   const [latest]=await tx.select({seq:sql<number>`coalesce(max(${gmEvent.seq}),0)`}).from(gmEvent).where(eq(gmEvent.sessionId,ctx.session.id));
   await tx.insert(gmEvent).values({
    id:randomUUID(),campaignId,sessionId:ctx.session.id,seq:Number(latest?.seq??0)+1,visibility:"public",kind:"scene",actorUserId,
    summary:`${ctx.hero.name} inscreveu ${spell.namePt} (${q.wizardCircle}º círculo) no grimório físico (págs. ${q.firstPage}–${q.lastPage}${usesBlessedBook?", Grimório Abençoado 0 PO":`, ${q.inkCostCp/100} PO`}).`,
    payload:{inscriptionId:q.id,heroId:ctx.hero.id,spellId:spell.id,firstPage:q.firstPage,lastPage:q.lastPage,inkCostCp:q.inkCostCp},
    createdAt:now,
   });
   await tx.insert(gmCommand).values({
    id:randomUUID(),campaignId,sessionId:ctx.session.id,actorId:actorUserId,
    idempotencyKey:`wizard-inscription:${q.id}`,payloadHash:q.approvalFingerprint,
    resultingRevision:nextSessionRevision,receipt:{...receipt},createdAt:now,
   });
  }

  // 8. Finalize quote as executed
  const [done]=await tx.update(gmWizardInscriptionQuote).set({
   status:"executed",receipt,executedAt:now,
  }).where(and(eq(gmWizardInscriptionQuote.id,q.id),eq(gmWizardInscriptionQuote.status,"pending"))).returning({id:gmWizardInscriptionQuote.id});
  if(!done)return deny();

  return receipt;
 });
}

// =========================================================================
// 4. Privacy-safe overview loader for isolated Wizard Studies pilot UI
// =========================================================================

export async function readMesaWizardStudiesOverview(actorUserId:string,campaignId:string,requestedHeroId?:string){
 const flags={
  gmCampaignEnabled:process.env.GM_CAMPAIGN_ENABLED==="true",
  downtimeEnabled:process.env.MCP_WIZARD_DOWNTIME_ENABLED==="true",
  downtimeTasksEnabled:isWizardDowntimeTasksEnabled(),
  reconciliationEnabled:process.env.MCP_WIZARD_SPELLBOOK_RECONCILIATION_ENABLED==="true",
  inscriptionEnabled:isWizardInscriptionEnabled(),
 };
 if(!flags.gmCampaignEnabled)throw new GmCampaignError("Modo Campanha indisponível.",404);
 return db.transaction(async tx=>{
  await lockGmCampaignEconomyTx(tx,campaignId);
  const m=await lockedMembership(tx,campaignId);
  if(!activeMember(m,actorUserId))return authDeny();
  const isGm=actorUserId===m.gmUserId;
  const heroes=await tx.select().from(gmHero).where(and(
   eq(gmHero.campaignId,campaignId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt),
  )).orderBy(asc(gmHero.id));

  const wizardHeroes=heroes.filter(h=>{
   if(!isGm&&h.ownerId!==actorUserId)return false;
   return effectiveCasterProgressions(h.build).some(p=>p.listId==="wizard"&&p.sourceClassId==="wizard"&&p.caster==="arcane"&&p.casting==="prepared");
  });
  const selectedHero=(requestedHeroId?wizardHeroes.find(h=>h.id===requestedHeroId):wizardHeroes[0])??null;

  const openSessions=await tx.select({id:gmSession.id,title:gmSession.title,phase:gmSession.phase,revision:gmSession.revision,scene:gmSession.scene}).from(gmSession).where(and(
   eq(gmSession.campaignId,campaignId),or(isNull(gmSession.closedAt),inArray(gmSession.phase,["scene","combat","paused"])),
  ));
  const [openWin]=await tx.select().from(gmWizardDowntimeWindow).where(and(
   eq(gmWizardDowntimeWindow.campaignId,campaignId),eq(gmWizardDowntimeWindow.status,"open"),
  ));
  const [cclock]=await tx.select().from(gmWizardCampaignClock).where(eq(gmWizardCampaignClock.campaignId,campaignId));

  let selectedState:Record<string,unknown>|null=null;
  if(selectedHero){
   const loaded=await loadVerifiedMesaSpellbookSnapshotInTx(tx,{campaignId,heroId:selectedHero.id,actorUserId});
   const identifiedBooks=(selectedHero.build.inventoryInstances??[])
    .filter(i=>i.identified===true&&i.quantity===1&&!i.boundSlot&&!i.campaignArtifact&&(i.itemId==="spellbook-wizards-blank"||i.itemId==="blessed-book"))
    .map(i=>({instanceId:i.instanceId,itemId:i.itemId,capacityPages:i.itemId==="blessed-book"?1000:100,inkCostCpPerPage:i.itemId==="blessed-book"?0:10000}));
   // Anti-oracle: ONLY expose identified unitary arcane scrolls; unidentified items are NEVER listed by spell/itemId!
   const identifiedScrolls=(selectedHero.build.inventoryInstances??[])
    .filter(i=>i.identified===true&&i.quantity===1&&i.charges===1&&!i.boundSlot&&!i.campaignArtifact&&i.itemId.startsWith("scroll-arcane-"))
    .map(i=>({instanceId:i.instanceId,itemId:i.itemId,labelPt:i.resolved?.namePt??i.itemId}));
   const evidence=await tx.select({
    id:gmWizardStudyEvidence.id,taskId:gmWizardStudyEvidence.taskId,windowId:gmWizardStudyEvidence.windowId,kind:gmWizardStudyEvidence.kind,method:gmWizardStudyEvidence.method,spellId:gmWizardStudyEvidence.spellId,
    wizardCircle:gmWizardStudyEvidence.wizardCircle,sourceInstanceId:gmWizardStudyEvidence.sourceInstanceId,dc:gmWizardStudyEvidence.dc,
    skillRank:gmWizardStudyEvidence.skillRank,totalResult:gmWizardStudyEvidence.totalResult,passed:gmWizardStudyEvidence.passed,
    campaignDay:gmWizardStudyEvidence.campaignDay,createdAt:gmWizardStudyEvidence.createdAt,
   }).from(gmWizardStudyEvidence).where(and(
    eq(gmWizardStudyEvidence.campaignId,campaignId),eq(gmWizardStudyEvidence.heroId,selectedHero.id),
   )).orderBy(desc(gmWizardStudyEvidence.createdAt)).limit(30);

   const pendingInscriptions=await tx.select().from(gmWizardInscriptionQuote).where(and(
    eq(gmWizardInscriptionQuote.campaignId,campaignId),eq(gmWizardInscriptionQuote.heroId,selectedHero.id),
    eq(gmWizardInscriptionQuote.status,"pending"),gt(gmWizardInscriptionQuote.expiresAt,new Date()),
   )).orderBy(desc(gmWizardInscriptionQuote.createdAt)).limit(10);

   const pendingReconciliations=await tx.select().from(gmWizardBookReconciliation).where(and(
    eq(gmWizardBookReconciliation.campaignId,campaignId),eq(gmWizardBookReconciliation.heroId,selectedHero.id),
    eq(gmWizardBookReconciliation.status,"pending"),gt(gmWizardBookReconciliation.expiresAt,new Date()),
   )).orderBy(desc(gmWizardBookReconciliation.createdAt)).limit(10);

   selectedState={
    heroId:selectedHero.id,name:selectedHero.name,ownerUserId:selectedHero.ownerId,revision:selectedHero.revision,
    goldCp:selectedHero.build.goldCp??0,
    spellcraftRanks:selectedHero.build.skillRanks?.spellcraft??0,
    wizardSpecialtySchool:selectedHero.build.wizardSpecialtySchool??null,
    wizardProhibitedSchools:selectedHero.build.wizardProhibitedSchools??[],
    legacySpellbook:[...(selectedHero.build.grimoire?.spellbook??[])],
    activeHoldId:selectedHero.wizardDowntimeHoldId??null,
    reconciled:Boolean(loaded?.snapshot.volumes),
    ledgerRevision:loaded?.ledgerRow.revision??null,
    volumes:loaded?.snapshot.volumes?.volumes.map(v=>({
     bookInstanceId:v.bookInstanceId,bookItemId:v.bookItemId,
     capacityPages:v.bookItemId==="blessed-book"?1000:100,
     usedPages:v.entries.reduce((sum,e)=>sum+e.pageCount,0),
     entries:v.entries.map(e=>({spellId:e.spellId,circle:e.circle,firstPage:e.firstPage,pageCount:e.pageCount,provenanceKind:e.provenance.kind})),
    }))??[],
    identifiedBooks,identifiedScrolls,evidence,
    pendingReconciliations:pendingReconciliations.filter(q=>q.ownerUserId===selectedHero.ownerId&&q.gmUserId===m.gmUserId).map(q=>({
     reconciliationId:q.id,confirmationKey:q.confirmationKey,layout:q.layout,
     ownRoles:[...(q.ownerUserId===actorUserId?["owner-book"]:[]),...(q.gmUserId===actorUserId?["gm-book"]:[])],
     canExecute:q.requesterUserId===actorUserId,expiresAt:q.expiresAt.toISOString(),
    })),

    pendingInscriptions:pendingInscriptions.map(q=>summarizeInscriptionQuote(q,actorUserId)),
   };
  }

  const pendingDowntimeQuotes=await tx.select().from(gmWizardDowntimeQuote).where(and(
   eq(gmWizardDowntimeQuote.campaignId,campaignId),eq(gmWizardDowntimeQuote.status,"pending"),gt(gmWizardDowntimeQuote.expiresAt,new Date()),
  )).orderBy(desc(gmWizardDowntimeQuote.createdAt)).limit(10);

  return {
   campaignId,campaignTitle:m.campaign.title,viewerRole:isGm?"gm":"player",flags,
   openSessions:openSessions.map(s=>({sessionId:s.id,title:s.title,phase:s.phase,revision:s.revision,clockSeconds:clockSeconds(s.scene)})),
   campaignClock:cclock?{clockRevision:cclock.clockRevision,totalGameSeconds:cclock.totalGameSeconds,anchoredSessionId:cclock.anchoredSessionId}:null,
   openWindow:openWin?{
    windowId:openWin.id,clockMode:openWin.clockMode,sessionId:openWin.sessionId,windowRevision:openWin.windowRevision,
    startGameSeconds:openWin.data.startGameSeconds,cursorGameSeconds:openWin.data.cursorGameSeconds,budgetSeconds:openWin.data.budgetSeconds,
    tasks:openWin.data.tasks.filter(t=>isGm||t.ownerUserId===actorUserId).map(t=>({
     taskId:t.taskId,heroId:t.heroId,spellId:t.volumeInput.spellId,status:t.status,
     studySeconds:t.studySeconds,writingSeconds:t.writingSeconds,studyPassed:t.studyPassed??null,
     destinationBookInstanceId:t.volumeInput.destinationBookInstanceId,sourceInstanceId:t.volumeInput.sourceInstanceId,
    })),
   }:null,
   pendingDowntimeQuotes:pendingDowntimeQuotes
    .filter(q=>isGm||q.ownerUserIds.includes(actorUserId))
    .map(q=>({
     quoteId:q.id,confirmationKey:q.confirmationKey,kind:q.request.command.kind,windowId:q.windowId,clockMode:q.clockMode,
     expiresAt:q.expiresAt.toISOString(),requiredOwnerCount:q.ownerUserIds.length,
     partyAdvanceSeconds:q.request.command.kind==="advance"?q.request.command.seconds:0,
     beforeGameSeconds:q.request.expectedGameSeconds,
     afterGameSeconds:q.request.expectedGameSeconds+(q.request.command.kind==="advance"?q.request.command.seconds:0),
     budgetSeconds:q.request.command.kind==="open"?q.request.command.budgetSeconds:null,
     canExecute:q.requesterUserId===actorUserId,
     taskSummary:q.request.command.kind==="begin-study"?{spellId:q.request.command.volumeInput.spellId,sourceInstanceId:q.request.command.volumeInput.sourceInstanceId,destinationBookInstanceId:q.request.command.volumeInput.destinationBookInstanceId}:null,

     ownRoles:[...(q.gmUserId===actorUserId?["gm-time"]:[]),...(q.ownerUserIds.includes(actorUserId)?["owner-time"]:[])],
    })),
   wizardHeroes:wizardHeroes.map(h=>({heroId:h.id,name:h.name,ownerUserId:h.ownerId,hasActiveHold:Boolean(h.wizardDowntimeHoldId)})),
   selectedHero:selectedState,
  };
 });
}
