import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {createStoryCompanionSnapshot,syncStoryCompanionsFromCombat,storyWardCombatObservation} from "@/lib/campaign/companions";
import {createInitialCampaignSave,startChapterCombat,parseCampaignSave,updateActiveCombat} from "@/lib/campaign/storage";
import {advanceJourneyGameTime,appendLedgerEntry,buildClockFromElapsed,computeUnbuffedBaseMaxHp,createInitialJourneyResources} from "@/lib/campaign/journey-resources";
import {computeAnimalCompanionSheet,type AnimalCompanionRecord} from "@/lib/rules/companions";
import {immunityReasonForSave} from "@/lib/rules/checks";
import {FIRST_CHAPTER_ID} from "@/lib/campaign/valdoria";
import type {CharacterBuild,HeroVitals} from "@/lib/rules/types";
import {restore,snapshot,transition} from "./rules";
import {createStoryWardReceiptVerifier,executeProvenCompanionWardCast,materializeProvenCompanionWard,retainProvenWardAfterCombat,verifyStoryCompanionWard,referencedStoryWardEventRevisions,hydrateFreshProvenStoryWard,settleProvenStoryWard,storyWardLedgerKey,executePrivateStoryWardPreparation,settlePrivateStoryWardLifecycle,type CommittedWardCastEvent} from "./companion-poison-ward";
const now="2026-12-28T00:00:00Z";
function fixture() {
  const caster:CharacterBuild={...generateCharacter({level:13,classId:"cleric",seed:1302}),id:"qa-ward-cleric",ownerId:"qa-ward-user-a",name:"Clérigo QA",alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:good"],grimoire:{revision:1,preparedSpells:{"cleric:4":["neutralize-poison","neutralize-poison"]}}};
  const owner:CharacterBuild={...generateCharacter({level:13,classId:"druid",seed:1303}),id:"qa-ward-druid",ownerId:"qa-ward-user-b",name:"Druida QA",alignment:"NB",classes:[{classId:"druid",level:8},{classId:"warshaper",level:5}]};
  const draft={speciesId:"deinonychus",knownTricks:["attack","defend","heel"] as AnimalCompanionRecord["knownTricks"],bonusTricks:["come"] as AnimalCompanionRecord["bonusTricks"],feats:[] as string[],skillRanks:{} as Record<string,number>};
  const sheet=computeAnimalCompanionSheet(owner,draft);
  const global:AnimalCompanionRecord={id:"qa-ward-global",ownerContext:"character",ownerEntityId:owner.id,ownerUserId:owner.ownerId!,kind:"animal-companion",name:"Dino QA",speciesId:draft.speciesId,miniId:sheet.species.companionMiniId,status:"active",knownTricks:draft.knownTricks,bonusTricks:draft.bonusTricks,feats:[],skillRanks:{},vitals:{currentHp:17,maxHp:sheet.maxHp,nonlethalDamage:0,conditions:[],abilityDamage:{dex:2},updatedAt:now},revision:1,createdAt:now,updatedAt:now};
  const record=createStoryCompanionSnapshot({sourceCompanion:global,ownerHero:owner,ownerUserId:owner.ownerId!,timestamp:now})!;
  const heroes=[caster,owner];
  const save={...createInitialCampaignSave(heroes,now),companions:[record],settings:{version:1 as const,difficulty:"adventurer" as const,startingLevel:13},phase:"chapter_intro" as const};
  const before=startChapterCombat(save,FIRST_CHAPTER_ID,now).activeCombat!;
  const actor=before.combatants.find(c=>c.id===caster.id)!,target=before.combatants.find(c=>c.companionMeta?.companionId===record.id)!;
  before.map={width:20,height:20,walls:[]};actor.position={x:3,y:3};target.position={x:4,y:3};
  before.combatants.find(c=>c.id===owner.id)!.position={x:3,y:5};
  before.combatants.filter(c=>c.team==="monsters").forEach((c,i)=>{c.position={x:12,y:8+i};});
  before.turnIndex=before.initiative.findIndex(i=>i.id===actor.id);
  const preparedEntryId=actor.preparedEntries!.filter(e=>e.spellId==="neutralize-poison")[1]!.entryId;
  const event:CommittedWardCastEvent={campaignId:"qa-campaign-a",actorId:caster.ownerId!,requestKey:"qa-ward-event",revision:10,command:{expectedRevision:9,sessionId:"qa-session",action:{type:"act",action:{type:"cast",actorId:actor.id,targetId:target.id,spellId:"neutralize-poison",preparedEntryId}}}};
  return {caster,owner,record,global,heroes,save,before,target,preparedEntryId,event};
}
describe("Story Companion Ward Phase B: internal committed-event + ledger proof",()=>{
 test("actual cast output + exact debit, server evidence required, duration and damage preserved, nothing enabled",()=>{
  const f=fixture(),original=structuredClone(f.before),anchor=60;
  const cast=executeProvenCompanionWardCast({before:f.before,record:f.record,heroes:f.heroes,event:f.event,sourceHeroId:f.caster.id,preparedEntryId:f.preparedEntryId,settledClockSeconds:anchor});
  expect(f.before).toEqual(original);expect(cast.ward).toBeDefined();expect(cast.ledger).toBeDefined();
  const ward=cast.ward!,record={...f.record,storyPoisonWard:ward};
  const victim=cast.state.combatants.find(c=>c.id===f.target.id)!;
  expect(victim.hp).toBe(17);expect(victim.abilityDamage?.dex).toBe(2);
  expect(ward).toMatchObject({casterLevel:13,anchorElapsedSeconds:60,expiresElapsedSeconds:7860,proof:{entryId:f.preparedEntryId}});
  // Fixture emulates host's settled exact debit/ledger and committed event. No
  // claim that a DB transaction has happened yet; Phase C will prove that.
  const resources=appendLedgerEntry({...createInitialJourneyResources(),recentCasts:[{heroId:f.caster.id,entryId:f.preparedEntryId,spellId:"neutralize-poison",circle:4,progressionId:"cleric",castAtSeconds:anchor}]},cast.ledger!);
  const vitals:Record<string,HeroVitals>={[f.caster.id]:{currentHp:computeUnbuffedBaseMaxHp(f.caster),maxHpSnapshot:computeUnbuffedBaseMaxHp(f.caster),conditions:[],updatedAt:now,spentPreparedEntryIds:[f.preparedEntryId]}};
  const verified={record,heroes:f.heroes,clock:buildClockFromElapsed(66),resources,vitals,evidence:{campaignId:f.event.campaignId,events:[f.event]}};
  expect(verifyStoryCompanionWard(verified)?.remainingSeconds).toBe(7794);
  const hydrated=materializeProvenCompanionWard(verified,f.target);
  expect(hydrated.hp).toBe(17);expect(hydrated.abilityDamage?.dex).toBe(2);expect(hydrated.conditions).toEqual(f.target.conditions);
  expect(immunityReasonForSave(hydrated,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
  expect(immunityReasonForSave(hydrated,{source:"poison",descriptor:"poison",poisonWardSuppressed:true})).toBeNull();
  expect(retainProvenWardAfterCombat(verified,hydrated)).toEqual(ward);
  expect(retainProvenWardAfterCombat(verified,{...hydrated,activeEffects:[]})).toBeUndefined();
  expect(retainProvenWardAfterCombat(verified,{...hydrated,hp:-10,conditions:["dead"]})).toBeUndefined();
  expect(materializeProvenCompanionWard(verified,{...f.target,id:"different-dino"}).activeEffects).toEqual(f.target.activeEffects);
  for(const forged of [
    {...verified,evidence:{campaignId:"other-campaign",events:[f.event]}},
    {...verified,evidence:{campaignId:f.event.campaignId,events:[]}},
    {...verified,evidence:{campaignId:f.event.campaignId,events:[{...f.event,requestKey:"forged"}]}},
    {...verified,resources:{...resources,ledger:[]}},
    {...verified,resources:{...resources,recentCasts:[]}},
    {...verified,vitals:{}},
    {...verified,clock:buildClockFromElapsed(7860)},
    {...verified,clock:buildClockFromElapsed(59)},
    {...verified,record:{...record,storyPoisonWard:{...ward,expiresElapsedSeconds:7859}}},
  ]){expect(verifyStoryCompanionWard(forged)).toBeUndefined();expect(materializeProvenCompanionWard(forged,f.target)).toBe(f.target);}
  const save={...f.save,companions:[record],journeyClock:buildClockFromElapsed(66),journeyResources:resources,partyVitals:vitals};
  const members=f.heroes.map(h=>({userId:h.ownerId!,classId:h.classId,hero:h}));
  expect(restore(snapshot(save),save.revision,members).companions?.[0]?.storyPoisonWard).toBeUndefined();
  expect(restore(snapshot(save),save.revision,members,createStoryWardReceiptVerifier(verified.evidence)).companions?.[0]?.storyPoisonWard).toEqual(ward);
  expect(parseCampaignSave(JSON.stringify(save)).save.companions?.[0]?.storyPoisonWard?.proof).toBeUndefined();
  // New chapter combat and retry: receipt is materialized BEFORE initiative
  // resolves/AI, via the internal staged hook. The real store does not pass it yet.
  let hooks=0;
  const prepareFreshStoryCombat=(before:import("@/lib/campaign/types").CampaignSaveV1,after:import("@/lib/campaign/types").CampaignSaveV1)=>{
    hooks++;expect(after.activeCombat?.interactiveRolls?.phase).toBe("initiative");
    return hydrateFreshProvenStoryWard(before,after,verified.evidence);
  };
  const options={interactiveRolls:{enabled:true as const,defaultTimeoutMs:10000,nowMs:Date.parse(now)},prepareFreshStoryCombat};
  const entering=transition(save,f.caster.ownerId!,true,{type:"start"},now,options);
  expect(hooks).toBe(1);
  const unit=entering.activeCombat!.combatants.find(c=>c.id===f.target.id)!;
  expect(immunityReasonForSave(unit,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
  const dispelled={...entering,activeCombat:{...entering.activeCombat!,combatants:entering.activeCombat!.combatants.map(c=>c.id===unit.id?{...c,activeEffects:[]}:c)}};
  expect(hydrateFreshProvenStoryWard(entering,dispelled,verified.evidence)).toBe(dispelled);
  const lost={...entering,activeCombat:{...entering.activeCombat!,status:"party_lost" as const}};
  const retry=transition(lost,f.caster.ownerId!,true,{type:"retry"},now,options);
  expect(hooks).toBe(2);
  expect(retry.journeyClock).toEqual(entering.checkpoint?.journeyClockSnapshot);
  expect(immunityReasonForSave(retry.activeCombat!.combatants.find(c=>c.id===unit.id)!,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
  // Settlement min(absolute expiry, consolidated clock + observed seconds).
  // Do not subtract 6s AGAIN from an effect that the engine already ticked.
  const observed={...hydrated,activeEffects:hydrated.activeEffects!.map(e=>e.id===ward.effectId?{...e,remainingSeconds:7788,remainingRounds:1298}:e)};
  expect(settleProvenStoryWard(verified,observed,72)).toEqual({ward});
  const shorter={...observed,activeEffects:observed.activeEffects!.map(e=>e.id===ward.effectId?{...e,remainingSeconds:7782,remainingRounds:1297}:e)};
  const renewed=settleProvenStoryWard(verified,shorter,72);
  expect(renewed.ward).toMatchObject({anchorElapsedSeconds:72,expiresElapsedSeconds:7854,proof:{castAtSeconds:60}});
  const subsequent={...verified,record:{...record,storyPoisonWard:renewed.ward},clock:buildClockFromElapsed(78),resources:appendLedgerEntry(resources,renewed.ledger!)};
  expect(verifyStoryCompanionWard(subsequent)?.remainingSeconds).toBe(7776);
  expect(settleProvenStoryWard(verified,{...hydrated,activeEffects:[]},72)).toEqual({});
  expect(settleProvenStoryWard(verified,{...hydrated,hp:-10,conditions:["dead"]},72)).toEqual({});
  expect(settleProvenStoryWard(verified,hydrated,7860)).toEqual({});
  expect(settleProvenStoryWard(verified,hydrated,59)).toEqual({});

 });
 test("wrong event owner/slot and actual poison provenance refuse before cast; no fabricated cleanup",()=>{
  const f=fixture(),args={before:f.before,record:f.record,heroes:f.heroes,event:f.event,sourceHeroId:f.caster.id,preparedEntryId:f.preparedEntryId,settledClockSeconds:60};
  const unchanged=structuredClone(f.before);
  expect(()=>executeProvenCompanionWardCast({...args,event:{...f.event,actorId:f.owner.ownerId!}})).toThrow();
  expect(()=>executeProvenCompanionWardCast({...args,preparedEntryId:"nonexistent"})).toThrow();
  expect(f.before).toEqual(unchanged);
  const poisoned=structuredClone(f.before),dino=poisoned.combatants.find(c=>c.id===f.target.id)!;
  dino.activeEffects=[{id:"poison-provenance",effectSpecId:"poison:synthetic",appliedRound:1,remainingRounds:10,conditions:["fatigued"]}];
  const prior=structuredClone(poisoned);
  expect(()=>executeProvenCompanionWardCast({...args,before:poisoned})).toThrow("provenance bridge");
  expect(poisoned).toEqual(prior);
 });
});

test("proof event lookup restricted to referenced revisions and selected campaign; malformed breadth fails closed",()=>{
 const ward=(campaignId:string,eventRevision:number)=>({storyPoisonWard:{proof:{campaignId,eventRevision}}});
 const raw={progress:{companions:[ward("A",9),ward("B",4),ward("A",12)],checkpoint:{companionsSnapshot:[ward("A",7)]},
   dynamicCamp:{nightCheckpoint:{companionsSnapshot:[ward("A",9),ward("A",3)]}},postCombat:{secondaryEncounter:{retrySnapshot:{companions:[ward("A",5)]}}}}};
 expect(referencedStoryWardEventRevisions(raw,"A",10).sort()).toEqual([3,5,7,9]);
 expect(referencedStoryWardEventRevisions(raw,"B",10)).toEqual([4]);
 expect(referencedStoryWardEventRevisions({progress:{companions:Array.from({length:33},(_,i)=>ward("A",i+1))}},"A",40)).toEqual([]);
});

test("private own-druid preparation invokes real OOC cast once and yields exact clock/ledger; normal route remains denied",async()=>{
 const f=fixture();
 const druid={...f.owner,grimoire:{revision:1,preparedSpells:{"druid:3":["neutralize-poison","neutralize-poison"]}}};
 const save={...f.save,party:[druid,f.caster],companions:[f.record]};
 const entryId="prep:druid:3:1:neutralize-poison";
 const action={kind:"cast" as const,actorId:druid.id,targetId:f.target.id,spellId:"neutralize-poison",preparedEntryId:entryId};
 const event:CommittedWardCastEvent={campaignId:"private-qa",actorId:druid.ownerId!,requestKey:"private-qa-cast",revision:3,command:{expectedRevision:2,action:{type:"prepare-action",action}}};
 const {executeOutOfCombatAction}=await import("@/lib/campaign/out-of-combat");
 expect(()=>executeOutOfCombatAction(save,action,now)).toThrow();
 const before=structuredClone(save),next=executePrivateStoryWardPreparation(save,action,now,event);
 expect(save).toEqual(before);expect(next.journeyClock?.elapsedSeconds).toBe(6);
 const record=next.companions![0]!,ward=record.storyPoisonWard!;
 expect(record.vitals).toMatchObject({currentHp:17,abilityDamage:{dex:2}});
 expect(ward).toMatchObject({casterLevel:8,anchorElapsedSeconds:6,expiresElapsedSeconds:4806});
 expect(next.partyVitals?.[druid.id]?.spentPreparedEntryIds).toEqual([entryId]);
 expect(next.journeyResources?.settledKeys).toContain(storyWardLedgerKey(ward));
 expect(verifyStoryCompanionWard({record,heroes:next.party,clock:next.journeyClock,resources:next.journeyResources,vitals:next.partyVitals,evidence:{campaignId:event.campaignId,events:[event]}})).toBeDefined();
 expect(()=>executePrivateStoryWardPreparation(next,action,now,event)).toThrow();
});

test("private lifecycle: between encounters, previous ward during another OOC cast, expiry, legitimate epoch reset, actual terminal observation",async()=>{
 const f=fixture(),druid={...f.owner,grimoire:{revision:1,preparedSpells:{"druid:3":["neutralize-poison","neutralize-poison"]}}};
 const save={...f.save,party:[druid,f.caster],companions:[f.record]};
 const action={kind:"cast" as const,actorId:druid.id,targetId:f.target.id,spellId:"neutralize-poison",preparedEntryId:"prep:druid:3:1:neutralize-poison"};
 const event:CommittedWardCastEvent={campaignId:"lifecycle-qa",actorId:druid.ownerId!,requestKey:"cast1",revision:3,command:{expectedRevision:2,action:{type:"prepare-action",action}}};
 const cast=executePrivateStoryWardPreparation(save,action,now,event),ward=cast.companions![0]!.storyPoisonWard!;
 const evidence={campaignId:event.campaignId,events:[event]};
 const check=(s:typeof cast)=>verifyStoryCompanionWard({record:s.companions![0]!,heroes:s.party,clock:s.journeyClock,resources:s.journeyResources,vitals:s.partyVitals,evidence});
 expect(ward.proof?.castRestEpoch).toBe(1);expect(check(cast)?.remainingSeconds).toBe(4800);
 const reset={...cast,partyVitals:{...cast.partyVitals,[druid.id]:{...cast.partyVitals![druid.id]!,spentPreparedEntryIds:[],spellRestEpoch:2}},
   journeyResources:{...cast.journeyResources!,prepByHero:{...cast.journeyResources!.prepByHero,[druid.id]:{lastDivinePrepDay:1}}}};
 expect(check(reset)?.remainingSeconds).toBe(4800);
 expect(check({...reset,journeyResources:{...reset.journeyResources,prepByHero:{}}})).toBeUndefined();
 const entered=hydrateFreshProvenStoryWard(cast,startChapterCombat(cast,FIRST_CHAPTER_ID,now),evidence);
 // Actual canonical post-combat consolidation from synthetic terminal battle;
 // no fabricated ward observation, retain the exact materialized effect.
 const victoryState={...entered.activeCombat!,round:2,status:"party_won" as const,combatants:entered.activeCombat!.combatants.map(c=>c.team==="monsters"?{...c,hp:-10,conditions:["dead" as const]}:c)};
 const won=settlePrivateStoryWardLifecycle(entered,updateActiveCombat(entered,victoryState,now),evidence);
 expect(won.companions?.[0]?.storyPoisonWard).toBeDefined();
 expect(check(won)?.remainingSeconds).toBe(4788);
 const self={kind:"cast" as const,actorId:f.caster.id,targetId:f.caster.id,spellId:"neutralize-poison",preparedEntryId:"prep:cleric:4:0:neutralize-poison"};
 const otherEvent:CommittedWardCastEvent={campaignId:event.campaignId,actorId:f.caster.ownerId!,requestKey:"other-cast",revision:10,command:{expectedRevision:9,action:{type:"prepare-action",action:self}}};
 const ooc=executePrivateStoryWardPreparation(won,self,now,otherEvent,evidence);
 expect(ooc.journeyClock!.elapsedSeconds).toBe(won.journeyClock!.elapsedSeconds+6);
 expect(check(ooc)?.remainingSeconds).toBe(4782);
 expect(ooc.activeCombat?.combatants.find(c=>c.id===f.target.id)?.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")?.remainingSeconds).toBe(4782);
 // Night settlement discards the combat board; use only the ephemeral record
 // from the real sync. It never appears in serialized animal data.
 const terminal={...victoryState,combatants:victoryState.combatants.map(c=>c.id===f.target.id?{...c,activeEffects:[]}:c)};
 const synced=syncStoryCompanionsFromCombat(entered.companions,entered.party,terminal,now)!;
 expect(storyWardCombatObservation(synced[0]!)?.status).toBe("party_won");
 expect(storyWardCombatObservation(structuredClone(synced[0]!))).toBeUndefined();
 const detached={...won,activeCombat:null,companions:synced};
 expect(settlePrivateStoryWardLifecycle(cast,detached,evidence).companions?.[0]?.storyPoisonWard).toBeUndefined();
 const expired=advanceJourneyGameTime(cast,4800,now);
 expect(check(expired)).toBeUndefined();
 const {applyCompletedJourneyRest}=await import("@/lib/campaign/rest");
 const rested=applyCompletedJourneyRest(cast,{mode:"bed-rest-24h",includeSpellPreparation:true,ledgerKey:"ward-rest-actual"},now).save;
 expect(check(rested)).toBeUndefined(); // expiration by actual canonical rest, no ward-protection extension

 const {sanitizeStoryCompanionWardTree}=await import("@/lib/campaign/companion-poison-ward");
 const cleaned=sanitizeStoryCompanionWardTree(expired,expired.party,createStoryWardReceiptVerifier(evidence));
 expect(cleaned.companions![0]!.storyPoisonWard).toBeUndefined();
 const newAction={...action,preparedEntryId:"prep:druid:3:0:neutralize-poison"};
 const newEvent={...event,requestKey:"fresh-cast",revision:11,command:{expectedRevision:10,action:{type:"prepare-action",action:newAction}}};
 const newCast=executePrivateStoryWardPreparation(cleaned,newAction,now,newEvent,evidence);
 expect(newCast.companions![0]!.storyPoisonWard?.anchorElapsedSeconds).toBe(4812);
 expect(newCast.partyVitals?.[druid.id]?.spentPreparedEntryIds).toEqual(expect.arrayContaining([action.preparedEntryId,newAction.preparedEntryId]));
});
