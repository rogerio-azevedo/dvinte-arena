/** Internal server adapter, deliberately not wired to commands or combat starts in Phase B. */
import {createHash} from "node:crypto";
import {applyAction} from "@/lib/rules/combat/engine";
import {companionCombatantId} from "@/lib/rules/companions";
import type {CharacterBuild,CombatState,Combatant,HeroVitals} from "@/lib/rules/types";
import {appendLedgerEntry,type JourneyResourceLedgerEntry,type JourneyResourcesState} from "@/lib/campaign/journey-resources";
import type {CampaignSaveV1} from "@/lib/campaign/types";
import {storyWardCombatObservation} from "@/lib/campaign/companions";
import {executeOutOfCombatAction,type OutOfCombatActionInput} from "@/lib/campaign/out-of-combat";
import {freshStoryCombatKind,resolveStoryCompanionWardTiming,type StoryCompanionPoisonWard,type StoryCompanionRecord,type StoryWardReceiptVerifier} from "@/lib/campaign/companion-poison-ward";

export interface CommittedWardCastEvent {
  campaignId:string;
  actorId:string;
  requestKey:string;
  revision:number;
  // Exactly the serialized campaign_event.command envelope from the store.
  command:unknown;
}

const spellId="neutralize-poison";
const effectSpecId="spell:neutralize-poison";
function eventMatches(ward:StoryCompanionPoisonWard,event:CommittedWardCastEvent):boolean {
  const p=ward.proof;
  if(!p||event.campaignId!==p.campaignId||event.actorId!==p.actorUserId||event.requestKey!==p.requestKey||event.revision!==p.eventRevision)return false;
  const envelope=event.command as {expectedRevision?:unknown;action?:{type?:unknown;action?:Record<string,unknown>}}|undefined;
  const cmd=envelope?.action,act=cmd?.action;
  return envelope?.expectedRevision===event.revision-1&&((cmd?.type==="act"&&act?.type==="cast")||(cmd?.type==="prepare-action"&&act?.kind==="cast"))&&act.spellId===spellId&&
    act.actorId===ward.sourceHeroId&&act.targetId===companionCombatantId(ward.targetCompanionId)&&act.preparedEntryId===p.entryId&&
    act.metamagic===undefined&&act.defensive!==true&&act.targetIds===undefined;
}

/** Opaque ledger key; binds the entire claim to the authoritative event without
 * sending target/effect/entry IDs in journeyResources DTO. Not a signature:
 * only the server-written ledger and committed DB event can authorize it.
 */
export function storyWardLedgerKey(ward:StoryCompanionPoisonWard):string {
  const p=ward.proof;
  return "companion-ward:"+createHash("sha256").update(JSON.stringify([
    ward.version,ward.spellId,ward.effectId,ward.sourceHeroId,ward.targetCompanionId,ward.ownerHeroId,ward.casterLevel,
    ward.anchorElapsedSeconds,ward.expiresElapsedSeconds,p?.campaignId,p?.actorUserId,p?.requestKey,p?.entryId,p?.eventRevision,...(p?.castAtSeconds!==undefined?[p.castAtSeconds]:[]),...(p?.castRestEpoch!==undefined?["epoch",p.castRestEpoch]:[]),...(p?.castDivinePrepDay!==undefined?["divinePrepDay",p.castDivinePrepDay]:[]),
  ])).digest("hex");
}

type Evidence={campaignId:string;events:readonly CommittedWardCastEvent[]};
type VerifiedInput={record:StoryCompanionRecord;heroes:readonly CharacterBuild[];clock:unknown;resources:unknown;vitals:unknown;evidence:Evidence};

/** Requires committed server event, opaque host ledger, actual spent occurrence,
 * and matching recent cast in the corresponding save/checkpoint. No config or secret.
 * A caller must load events from the selected authorized campaign transaction;
 * never pass data originating from a client DTO.
 */
export function verifyStoryCompanionWard(input:VerifiedInput) {
  const resolved=resolveStoryCompanionWardTiming(input.record,input.heroes,input.clock);
  const ward=resolved?.ward,p=ward?.proof;
  if(!resolved||!ward||!p||p.campaignId!==input.evidence.campaignId)return;
  const hero=input.heroes.find(h=>h.id===ward.sourceHeroId&&h.ownerId===p.actorUserId);
  if(!hero||!input.evidence.events.some(e=>eventMatches(ward,e)))return;
  const resources=input.resources as Partial<JourneyResourcesState>|undefined;
  const vitals=input.vitals as Record<string,HeroVitals>|undefined;
  const spent=vitals?.[hero.id]?.spentPreparedEntryIds;
  const epoch=vitals?.[hero.id]?.spellRestEpoch;
  const hasDebit=Array.isArray(spent)&&spent.includes(p.entryId);
  // The initial debit was captured from the real cast. A later authoritative
  // divine preparation can refill that occurrence before the ward expires.
  const prepDay=resources?.prepByHero?.[hero.id]?.lastDivinePrepDay;
  const resetProven=p.castRestEpoch!==undefined&&typeof epoch==="number"&&Number.isSafeInteger(epoch)&&epoch>p.castRestEpoch&&
    p.castDivinePrepDay!==undefined&&typeof prepDay==="number"&&Number.isSafeInteger(prepDay)&&prepDay>p.castDivinePrepDay;
  const key=storyWardLedgerKey(ward);
  if(!Array.isArray(resources?.settledKeys)||!resources.settledKeys.includes(key)||
    !Array.isArray(resources.ledger)||!resources.ledger.some(e=>e.key===key&&(e.kind==="combat-settle"||e.kind==="out-of-combat")&&e.atSeconds===ward.anchorElapsedSeconds)||
    !Array.isArray(resources.recentCasts)||!resources.recentCasts.some(c=>c.heroId===ward.sourceHeroId&&c.spellId===spellId&&c.entryId===p.entryId&&c.castAtSeconds===(p.castAtSeconds??ward.anchorElapsedSeconds))||
    (!hasDebit&&!resetProven))return;
  return resolved;
}

/** Restore verifier supplied only by a server host with DB events for this campaign. */
export function createStoryWardReceiptVerifier(evidence:Evidence):StoryWardReceiptVerifier {
  return (record,heroes,clock,resources,vitals)=>Boolean(verifyStoryCompanionWard({record,heroes,clock,resources,vitals,evidence}));
}

/** A prospective cast must be processed by the canonical engine, under the
 * owner's authorized action in a server transaction. This helper itself invokes
 * applyAction exactly once; the caller must use the returned state, never cast
 * a second time. The result is still dormant until committed with matching
 * campaign_event + ledger + spent slot and verified on restore.
 *
 * This phase tests direct combat casting only. No client-facing endpoint exists.
 */
export function executeProvenCompanionWardCast(input:{
  before:CombatState;
  record:StoryCompanionRecord;
  heroes:readonly CharacterBuild[];
  event:CommittedWardCastEvent;
  sourceHeroId:string;
  preparedEntryId:string;
  settledClockSeconds:number;
  castRestEpoch?:number;
  castDivinePrepDay?:number;
}):{state:CombatState;ward?:StoryCompanionPoisonWard;ledger?:JourneyResourceLedgerEntry} {
  const {before,record,heroes,event,sourceHeroId,preparedEntryId,settledClockSeconds}=input;
  const targetId=companionCombatantId(record.id);
  const caster=before.combatants.find(c=>c.id===sourceHeroId&&c.team==="party"&&!c.companionMeta&&c.ownerId===event.actorId);
  const target=before.combatants.find(c=>c.id===targetId&&c.team==="party"&&c.companionMeta?.companionId===record.id&&c.companionMeta.ownerCombatantId===record.ownerEntityId&&c.ownerId===record.ownerUserId);
  const entry=caster?.preparedEntries?.find(e=>e.entryId===preparedEntryId&&e.spellId===spellId&&e.executable&&!e.spent&&!e.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic);
  const progression=caster?.casterProgressions?.find(p=>p.listId===entry?.progressionId&&p.casting==="prepared");
  if(!caster||!target||!entry||!progression||!heroes.some(h=>h.id===caster.id&&h.ownerId===event.actorId)||
    !Number.isSafeInteger(settledClockSeconds)||settledClockSeconds<0||!Number.isSafeInteger(progression.casterLevel)||progression.casterLevel<1||
    record.status!=="active"||target.hp<=-10||target.conditions.includes("dead"))throw Error("Unproven companion ward cast");
  const prep=(event.command as {action?:{type?:string}})?.action?.type==="prepare-action";
  if(prep&&(record.ownerEntityId!==sourceHeroId||record.ownerUserId!==event.actorId||
    entry.progressionId!=="druid"||entry.circle!==3))throw Error("Companion ward preparation requires own druid native slot");
  // Preserve existing poison provenance: this pilot does not claim cleanup
  // of legacy raw poison conditions or persist arbitrary effects.
  if(target.activeEffects?.some(e=>e.effectSpecId.startsWith("poison:")))throw Error("Poison cleanup needs provenance bridge");
  const prototype:StoryCompanionPoisonWard={version:1,spellId,effectId:"pending",sourceHeroId,targetCompanionId:record.id,ownerHeroId:record.ownerEntityId,
    casterLevel:progression.casterLevel,anchorElapsedSeconds:settledClockSeconds,expiresElapsedSeconds:settledClockSeconds+progression.casterLevel*600,
    proof:{campaignId:event.campaignId,actorUserId:event.actorId,requestKey:event.requestKey,entryId:preparedEntryId,eventRevision:event.revision,...(input.castRestEpoch!==undefined?{castRestEpoch:input.castRestEpoch}:{}),...(input.castDivinePrepDay!==undefined?{castDivinePrepDay:input.castDivinePrepDay}:{})}};
  if(!eventMatches(prototype,event)||!resolveStoryCompanionWardTiming({...record,storyPoisonWard:prototype},heroes,{elapsedSeconds:settledClockSeconds}))throw Error("Unproven companion ward event");
  const state=applyAction(before,{type:"cast",actorId:sourceHeroId,targetId,spellId,preparedEntryId});
  const afterCaster=state.combatants.find(c=>c.id===sourceHeroId),afterTarget=state.combatants.find(c=>c.id===targetId);
  const effect=afterTarget?.activeEffects?.find(e=>e.effectSpecId===effectSpecId&&e.sourceActorId===sourceHeroId&&!target.activeEffects?.some(old=>old.id===e.id));
  if(!afterCaster?.preparedEntries?.find(e=>e.entryId===preparedEntryId)?.spent||!effect||effect.casterLevel!==prototype.casterLevel||
    effect.durationKind!=="minutes"||effect.remainingSeconds!==prototype.casterLevel*600||effect.remainingRounds!==prototype.casterLevel*100||
    effect.conditions.length!==0||effect.dispellable!==true||effect.metamagic||effect.hiddenFromPlayers||effect.visibility==="gm-only")return {state};
  const ward={...prototype,effectId:effect.id};
  if(!resolveStoryCompanionWardTiming({...record,storyPoisonWard:ward},heroes,{elapsedSeconds:settledClockSeconds}))return {state};
  return {state,ward,ledger:{key:storyWardLedgerKey(ward),atSeconds:settledClockSeconds,kind:prep?"out-of-combat":"combat-settle",summaryPt:"Proteção temporária do companheiro registrada."}};
}

/** Hydration produces ONLY the allowlisted ward on the correct living combatant.
 * Returns a new value, never mutates HP, conditions, other effects or input.
 */
export function materializeProvenCompanionWard(input:VerifiedInput,target:Combatant):Combatant {
  const verified=verifyStoryCompanionWard(input);
  if(!verified||target.id!==companionCombatantId(input.record.id)||target.team!=="party"||
    target.companionMeta?.companionId!==input.record.id||target.companionMeta.ownerCombatantId!==input.record.ownerEntityId||target.ownerId!==input.record.ownerUserId||
    target.hp<=-10||target.conditions.includes("dead"))return target;
  const {ward,remainingSeconds,remainingRounds}=verified;
  if(target.activeEffects?.some(e=>e.id===ward.effectId||e.effectSpecId===effectSpecId))return target;
  return {...target,activeEffects:[...(target.activeEffects??[]),{id:ward.effectId,effectSpecId,sourceActorId:ward.sourceHeroId,appliedRound:0,
    durationKind:"minutes",durationRounds:ward.casterLevel*100,durationSeconds:ward.casterLevel*600,remainingRounds,remainingSeconds,
    casterLevel:ward.casterLevel,dispellable:true,school:"conjuration",conditions:[],label:"Neutralizar Veneno (imunidade)",sourceLabel:"Magia"}]};
}

/** Capture an already proven ward after combat; a removed/dispelled/dead/mismatched
 * effect drops the receipt. Do not re-sign, extend or guess inconsistent time.
 * The next phase will supply consolidated combat clock to this helper.
 */
export function retainProvenWardAfterCombat(input:VerifiedInput,target:Combatant):StoryCompanionPoisonWard|undefined {
  const verified=verifyStoryCompanionWard(input);
  if(!verified||target.id!==companionCombatantId(input.record.id)||target.companionMeta?.companionId!==input.record.id||
    target.companionMeta.ownerCombatantId!==input.record.ownerEntityId||target.team!=="party"||target.ownerId!==input.record.ownerUserId||target.hp<=-10||target.conditions.includes("dead"))return;
  const {ward,remainingSeconds,remainingRounds}=verified;
  const result=target.activeEffects?.find(e=>e.id===ward.effectId&&e.effectSpecId===effectSpecId&&e.sourceActorId===ward.sourceHeroId);
  if(!result||result.remainingSeconds!==remainingSeconds||result.remainingRounds!==remainingRounds||result.casterLevel!==ward.casterLevel||result.durationKind!=="minutes"||result.conditions.length!==0||result.dispellable!==true||result.metamagic||result.hiddenFromPlayers||result.visibility==="gm-only")return;
  return ward;
}

/** Select only proof event revisions actually referenced by a stored snapshot.
 * Never search other campaigns or accept a client-supplied event list. The
 * roster has at most a small number of companions in four snapshot roots.
 */
function wardRoots(raw:unknown) {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return [];
  const p=(raw as {progress?:import("@/lib/campaign/types").CampaignSaveV1}).progress;
  if(!p||typeof p!=="object")return [];
  return [p.companions,p.checkpoint?.companionsSnapshot,p.dynamicCamp?.nightCheckpoint?.companionsSnapshot,p.postCombat?.secondaryEncounter?.retrySnapshot?.companions];
}
export function hasStoryWardReceipt(raw:unknown):boolean {
  return wardRoots(raw).some(list=>Array.isArray(list)&&list.some(record=>record&&Object.prototype.hasOwnProperty.call(record,"storyPoisonWard")));
}
export function referencedStoryWardEventRevisions(raw:unknown,campaignId:string,revision:number):number[] {
  const roots=wardRoots(raw);
  const results=new Set<number>();
  for(const list of roots){
    if(!Array.isArray(list))continue;
    for(const record of list){
      const proof=record?.storyPoisonWard?.proof;
      if(proof?.campaignId===campaignId&&Number.isSafeInteger(proof.eventRevision)&&proof.eventRevision>0&&proof.eventRevision<=revision)results.add(proof.eventRevision);
      if(results.size>32)return []; // malformed/bloated snapshot fails closed, no unbounded lookup
    }
  }
  return [...results];
}

/** Detached stage hook: only for new combat after any checkpoint restoration.
 * Call BEFORE the first automatic NPC action/initiative timeout, never on a
 * live encounter. Evidence is supplied by the selected DB transaction.
 * No production store caller yet.
 */
export function hydrateFreshProvenStoryWard(before:CampaignSaveV1,after:CampaignSaveV1,evidence:Evidence):CampaignSaveV1 {
  const kind=freshStoryCombatKind(before,after);
  if(!kind)return after;
  const combat=kind==="main"?after.activeCombat:after.dynamicCamp?.nightCombat;
  if(!combat)return after;
  let changed=false;
  const combatants=combat.combatants.map(target=>{
    const record=after.companions?.find(c=>c.id===target.companionMeta?.companionId);
    if(!record?.storyPoisonWard)return target;
    const next=materializeProvenCompanionWard({record,heroes:after.party,clock:after.journeyClock,resources:after.journeyResources,vitals:after.partyVitals,evidence},target);
    if(next!==target)changed=true;
    return next;
  });
  if(!changed)return after;
  const updated={...combat,combatants};
  return kind==="main"?{...after,activeCombat:updated}:after.dynamicCamp?{...after,dynamicCamp:{...after.dynamicCamp,nightCombat:updated}}:after;
}

/** Settle against the actual remaining combat effect and the final, already
 * advanced Story clock. Never subtract elapsed seconds from observed seconds
 * a second time. A shorter effect gets a new opaque ledger claim bound to the
 * ORIGINAL cast event/slot/time. Removed, dead or expired effects get no receipt.
 * A production caller must append the returned ledger and persist the returned
 * ward atomically. This function never creates a ward solely from a snapshot.
 */
export function settleProvenStoryWard(input:VerifiedInput,target:Combatant,settledClockSeconds:number):
  {ward?:StoryCompanionPoisonWard;ledger?:JourneyResourceLedgerEntry} {
  const verified=verifyStoryCompanionWard(input);
  const oldClock=(input.clock as {elapsedSeconds?:number}|undefined)?.elapsedSeconds;
  if(!verified||!Number.isSafeInteger(oldClock)||!Number.isSafeInteger(settledClockSeconds)||settledClockSeconds<oldClock!||
    target.id!==companionCombatantId(input.record.id)||target.team!=="party"||target.ownerId!==input.record.ownerUserId||
    target.companionMeta?.companionId!==input.record.id||target.companionMeta.ownerCombatantId!==input.record.ownerEntityId||
    target.hp<=-10||target.conditions.includes("dead"))return {};
  const {ward}=verified,p=ward.proof!;
  const observed=target.activeEffects?.find(e=>e.id===ward.effectId&&e.effectSpecId===effectSpecId&&e.sourceActorId===ward.sourceHeroId);
  if(!observed||observed.casterLevel!==ward.casterLevel||observed.durationKind!=="minutes"||observed.dispellable!==true||
    observed.conditions.length!==0||observed.metamagic||observed.hiddenFromPlayers||observed.visibility==="gm-only"||
    typeof observed.remainingSeconds!=="number"||!Number.isSafeInteger(observed.remainingSeconds)||observed.remainingSeconds<=0||
    observed.remainingRounds!==Math.ceil(observed.remainingSeconds/6))return {};
  const expiresElapsedSeconds=Math.min(ward.expiresElapsedSeconds,settledClockSeconds+observed.remainingSeconds);
  if(expiresElapsedSeconds<=settledClockSeconds)return {};
  if(expiresElapsedSeconds===ward.expiresElapsedSeconds)return {ward}; // same absolute expiry, no new claim
  const shortened={...ward,anchorElapsedSeconds:settledClockSeconds,expiresElapsedSeconds,proof:{...p,castAtSeconds:p.castAtSeconds??ward.anchorElapsedSeconds}};
  return {ward:shortened,ledger:{key:storyWardLedgerKey(shortened),atSeconds:settledClockSeconds,kind:"combat-settle",summaryPt:"Proteção temporária do companheiro conciliada."}};
}

/** Materialize proven wards in the synthetic OOC state, never from raw receipt shape. */
function hydrateWardOoc(save:CampaignSaveV1,state:CombatState,evidence:Evidence):CombatState {
  let changed=false;
  const combatants=state.combatants.map(unit=>{
    const record=save.companions?.find(c=>c.id===unit.companionMeta?.companionId);
    if(!record?.storyPoisonWard)return unit;
    const hydrated=materializeProvenCompanionWard({record,heroes:save.party,clock:save.journeyClock,resources:save.journeyResources,vitals:save.partyVitals,evidence},unit);
    if(hydrated!==unit)changed=true;
    return hydrated;
  });
  return changed?{...state,combatants}:state;
}

/** The victory board is an OOC display/position snapshot, not active combat.
 * Reconcile the exact previously proven ward against the new narrative clock.
 */
export function reconcileWardVictoryBoard(before:CampaignSaveV1,after:CampaignSaveV1,evidence:Evidence):CampaignSaveV1 {
  if(after.activeCombat?.status!=="party_won")return after;
  let changed=false;
  const combatants=after.activeCombat.combatants.map(unit=>{
    const prior=before.companions?.find(c=>c.id===unit.companionMeta?.companionId)?.storyPoisonWard;
    const record=after.companions?.find(c=>c.id===unit.companionMeta?.companionId);
    const current=record?.storyPoisonWard;
    if(!prior&&!current)return unit;
    const effects=unit.activeEffects??[];
    const kept=effects.filter(e=>!(e.effectSpecId===effectSpecId&&[prior,current].some(w=>w?.effectId===e.id&&w.sourceHeroId===e.sourceActorId)));
    const stripped=kept.length===effects.length?unit:{...unit,activeEffects:kept};
    const hydrated=record?materializeProvenCompanionWard({record,heroes:after.party,clock:after.journeyClock,resources:after.journeyResources,vitals:after.partyVitals,evidence},stripped):stripped;
    if(hydrated!==unit)changed=true;
    return hydrated;
  });
  return changed?{...after,activeCombat:{...after.activeCombat,combatants}}:after;
}

/** QA-only internal preparation, own druid and preventive ward only.
 * No API/CTA caller. The canonical OOC action owns the one cast/debit/clock.
 */
export function executePrivateStoryWardPreparation(save:CampaignSaveV1,action:OutOfCombatActionInput,now:string,event:CommittedWardCastEvent,evidence:Evidence={campaignId:event.campaignId,events:[]}):CampaignSaveV1 {
  const hydrate=(state:CombatState)=>hydrateWardOoc(save,state,evidence);
  const record=action.kind==="cast"&&action.spellId===spellId?save.companions?.find(c=>companionCombatantId(c.id)===action.targetId):undefined;
  if(!record)return reconcileWardVictoryBoard(save,executeOutOfCombatAction(save,action,now,{hydrate}).save,evidence);
  const oocScene=save.phase==="chapter_intro"||save.phase==="chapter_scene"||save.phase==="chapter_complete"||
    (save.phase==="combat"&&save.activeCombat?.status==="party_won"&&Boolean(save.postCombat?.active));
  if(action.kind!=="cast"||!oocScene||save.dynamicCamp||
    record.ownerUserId!==event.actorId||record.ownerEntityId!==action.actorId||record.storyPoisonWard||!action.preparedEntryId||
    action.metamagic||action.targetIds?.length||!save.journeyClock||!save.journeyResources||
    record.status!=="active"||record.vitals.conditions.length)throw Error("Private ward preparation requires own healthy companion, native slot and no live ward");
  const preparedEntryId=action.preparedEntryId,expectedClock=save.journeyClock.elapsedSeconds+6;
  const castRestEpoch=save.partyVitals?.[action.actorId]?.spellRestEpoch??1;
  const castDivinePrepDay=save.journeyResources.prepByHero[action.actorId]?.lastDivinePrepDay??0;
  let candidate:ReturnType<typeof executeProvenCompanionWardCast>|undefined;
  const result=executeOutOfCombatAction(save,action,now,{hydrate,cast:{targetId:action.targetId,execute:(state,normalized)=>{
    if(candidate||normalized.preparedEntryId!==preparedEntryId)throw Error("Companion ward cast must execute exactly once");
    candidate=executeProvenCompanionWardCast({before:state,record,heroes:save.party,event,sourceHeroId:action.actorId,preparedEntryId,settledClockSeconds:expectedClock,castRestEpoch,castDivinePrepDay});
    return candidate.state;
  }}}).save;
  const issued=candidate as ReturnType<typeof executeProvenCompanionWardCast>|undefined;
  if(!issued||result.journeyClock?.elapsedSeconds!==expectedClock||
    !result.partyVitals?.[action.actorId]?.spentPreparedEntryIds?.includes(preparedEntryId)||
    !result.journeyResources?.recentCasts.some(c=>c.heroId===action.actorId&&c.entryId===preparedEntryId&&c.spellId===spellId&&c.castAtSeconds===expectedClock))throw Error("Companion cast settlement did not commit the exact debit and clock");
  if(!issued.ward||!issued.ledger){
    if(issued.state.combatants.find(c=>c.id===action.targetId)?.activeEffects?.some(e=>e.effectSpecId===effectSpecId))
      throw Error("Companion ward effect was not provably captured");
    return reconcileWardVictoryBoard(save,result,evidence);
  }
  const withReceipt={...result,companions:result.companions?.map(c=>c.id===record.id?{...c,storyPoisonWard:issued.ward}:c),
    journeyResources:appendLedgerEntry(result.journeyResources,issued.ledger)};
  return reconcileWardVictoryBoard(save,withReceipt,{campaignId:evidence.campaignId,events:[...evidence.events,event]});
}

/** QA-only lifecycle settlement on actual terminal combat output. Standard
 * and Mímico retain the terminal board; dynamic night removes it, so use the
 * ephemeral observation generated by that same sync. Never infer from a
 * stored observation.
 */
export function settlePrivateStoryWardLifecycle(before:CampaignSaveV1,after:CampaignSaveV1,evidence:Evidence):CampaignSaveV1 {
  if(!after.journeyClock||!after.journeyResources)return after;
  const main=before.activeCombat?.status==="active"&&after.activeCombat?.status==="party_won"?after.activeCombat:undefined;
  const night=before.dynamicCamp?.nightCombat;
  const advancedClock=after.journeyClock.elapsedSeconds>(before.journeyClock?.elapsedSeconds??0);
  const nightEnded=Boolean(night&&advancedClock&&((night.status==="active"&&after.dynamicCamp?.nightCombat?.status!=="active")||
    (night.status==="party_lost"&&!after.dynamicCamp)));
  const observedTerminal=after.companions?.some(c=>{const o=storyWardCombatObservation(c);return o?.status==="party_won"||o?.status==="party_lost";});
  if(!main&&!nightEnded&&!observedTerminal)return after;
  let resources=after.journeyResources,changed=false;
  const companions=after.companions?.map(record=>{
    const prior=before.companions?.find(c=>c.id===record.id&&c.storyPoisonWard);
    if(!prior)return record;
    const observation=storyWardCombatObservation(record);
    const unit=main?.combatants.find(c=>c.companionMeta?.companionId===record.id)??observation?.unit??
      (night?.status==="party_lost"?night.combatants.find(c=>c.companionMeta?.companionId===record.id):undefined);
    const participated=Boolean(main?.combatants.some(c=>c.companionMeta?.companionId===record.id)||night?.combatants.some(c=>c.companionMeta?.companionId===record.id)||observation);
    if(!participated)return record; // reserve/nonparticipant, absolute clock still applies
    const {storyPoisonWard:_old,...base}=record;void _old;
    changed=true;
    if(!unit||record.status!=="active")return base;
    const result=settleProvenStoryWard({record:prior,heroes:before.party,clock:before.journeyClock,resources:before.journeyResources,vitals:before.partyVitals,evidence},unit,after.journeyClock!.elapsedSeconds);
    if(result.ledger)resources=appendLedgerEntry(resources,result.ledger);
    return result.ward?{...base,storyPoisonWard:result.ward}:base;
  });
  return changed?{...after,companions,journeyResources:resources}:after;
}
