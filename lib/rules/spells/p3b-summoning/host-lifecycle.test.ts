import {describe,it,expect,vi} from "vitest";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {getMonster} from "@/lib/data/srd/monsters";
import type {CombatState} from "@/lib/rules/types";
import {prepareSummonHostStart,prepareSummonHostCompletion,prepareSummonHostTransition,projectSummonHostDelta,
 type SummonHostRecord,type SummonHostDependencies,type SummonStartIntent,type SummonHostLocator} from "./host-lifecycle";
const cells=Array.from({length:20},(_,y)=>Array.from({length:20},(_,x)=>x+","+y)).flat();
function fixture(){
 const caster=makeCombatant({id:"pc",name:"Summit QA",team:"party",kind:"pc",ownerId:"owner",position:{x:2,y:2},abilities:{str:12,dex:12,con:12,int:10,wis:18,cha:10},hp:50,bab:4,attacks:[],casterLevel:5,spellcasting:"prepared",spellAbility:"wis"});
 caster.alignment="N";caster.preparedEntries=[{entryId:"druid-slot",spellId:"summon-natures-ally-iii",progressionId:"druid",circle:3,spent:false,executable:false,domainRestricted:false}];
 caster.casterProgressions=[{listId:"druid",labelPt:"Druida",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:5,effectiveTableLevel:5,maxUnlockedCircle:3,baseSlotsPerDay:[5,3,2,1]}];
 const hidden=makeCombatant({id:"hidden",name:"Host secret",team:"monsters",position:{x:5,y:5},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},hp:10,bab:1,attacks:[]});
 const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:"pc",total:20,dex:12}],combatants:[caster,hidden],map:{width:20,height:20,walls:[]},log:[],actionLog:[],status:"active"};
 const record:SummonHostRecord={sessionId:"s",encounterId:"e",revision:3,state,casterTurn:4,actorAuthorized:true,lease:{id:"lease",actorId:"pc",controllerId:"owner",active:true},row:null};
 const intent:SummonStartIntent={sessionId:"s",encounterId:"e",actionId:"a",actorId:"pc",expectedRevision:3,preparedEntryId:"druid-slot",spellId:"summon-natures-ally-iii",optionKey:"wolf",optionTier:1,count:"d4+1"};
 const deps:SummonHostDependencies={readCurrent:()=>record,deriveStartFacts:()=>({actionAndSlotAuthorized:true,componentsAvailable:true,canConcentrate:true,startEnvironmentVerified:true,actorIdNamespace:"123e4567-e89b-42d3-a456-426614174000",casterLevelBeforeNegativeLevels:5,effectiveCasterLevel:5,divineNoDeity:true}),deriveCompletionFacts:()=>({uninterrupted:true,concentrationSucceeded:true,canonicalCountDie:1,countLedgerVerified:true,knownCells:cells,aquaticCells:[],environmentVerified:true,placementSupported:true}),deriveTransitionFacts:()=>({kind:"expire",verified:true})};
 const loc=():SummonHostLocator=>({sessionId:"s",encounterId:"e",actionId:"a",actorId:"pc",expectedRevision:record.revision});
 return{state,caster,hidden,record,intent,deps,loc};
}
function accepted(f=fixture()){
 const d=prepareSummonHostStart(f.intent,f.deps);expect(d.kind).toBe("prepared-host-delta");if(d.kind!=="prepared-host-delta")throw Error(d.reason);
 // Synthetic host CAS: persists only the returned row and exact debit. No
 // production engine mutation exercised by these pure tests.
 f.record.row=structuredClone(d.row);f.record.revision=d.row.lastCommittedRevision;
 f.caster.preparedEntries![0]!.spent=true;f.record.casterTurn=5;f.record.state.round=2;
 f.record.revision+=2; // unrelated intervening authoritative turns/revisions
 return{f,d};
}
const positions=[{x:3,y:2},{x:4,y:2}];
function completed(f=accepted().f){
 const d=prepareSummonHostCompletion(f.loc(),positions,f.deps);expect(d.kind).toBe("prepared-host-delta");if(d.kind!=="prepared-host-delta")throw Error(d.reason);
 expect(d.actorsToCreate).toHaveLength(2);
 f.record.row=structuredClone(d.row);f.record.revision=d.row.lastCommittedRevision;
 // The proposal wrapper, not a global character or companion, is the future
 // actor host. The fixture below merely checks that no re-spawn happens.
 return{f,d};
}
describe("P3B B1 pure host lifecycle and canonical temporary actor factory",()=>{
 it("authorizes exact prepared druida slot, stable lease/host revision, full round start proposal and no bit of state is changed",()=>{
  const f=fixture(),before=structuredClone(f.record),spy=vi.spyOn(Math,"random");
  const d=prepareSummonHostStart(f.intent,f.deps);expect(d).toMatchObject({kind:"prepared-host-delta",executable:false,noOpReplay:false,expectedRevision:3,spend:{entryId:"druid-slot",progressListId:"druid",actionKind:"one-round-cast",commitment:"at-start-even-if-interrupted"},actorsToCreate:[],initiativeEntriesToCreate:[]});
  expect(f.record).toEqual(before);expect(spy).not.toHaveBeenCalled();spy.mockRestore();
  expect(prepareSummonHostStart({...f.intent,expectedRevision:2},f.deps).kind).toBe("manual");
  f.record.actorAuthorized=false;expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");
  f.record.actorAuthorized=true;f.record.lease.controllerId="wrong";expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");
 });
 it("refuses wrong, spent, domain, Anyspell, lower class circle and forged spell source; does not confuse companion variants",()=>{
  const f=fixture();
  expect(prepareSummonHostStart({...f.intent,preparedEntryId:"not-slot"},f.deps).kind).toBe("manual");
  const e=f.caster.preparedEntries![0]!;
  e.spent=true;expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");e.spent=false;
  e.domainRestricted=true;expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");e.domainRestricted=false;
  f.caster.casterProgressions![0]!.maxUnlockedCircle=2;expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");f.caster.casterProgressions![0]!.maxUnlockedCircle=3;
  expect(prepareSummonHostStart({...f.intent,optionKey:"fleshraker"},f.deps).kind).toBe("manual");
  expect(prepareSummonHostStart({...f.intent,optionKey:"small-air-elemental",optionTier:2,count:"d3"},f.deps).kind).toBe("manual");
  f.caster.negativeLevels=1;expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");
 });
 it("casts only on actual current caster turn; no full action if moved, silence/vertical or unresolved action",()=>{
  const f=fixture();f.caster.usedMove=true;expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");
  f.caster.usedMove=false;f.caster.usedStandard=true;expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");f.caster.usedStandard=false;
  f.state.map.ceilingFeet=20;expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");delete f.state.map.ceilingFeet;
  f.state.status="party_won";expect(prepareSummonHostStart(f.intent,f.deps).kind).toBe("manual");
 });
 it("reconstructs canonical row after reload, creates wolf combatants with real stats, attacks and independent identities but no extra initiative/global ownership",()=>{
  const {f}=accepted(),before=structuredClone(f.record),d=prepareSummonHostCompletion(f.loc(),positions,f.deps);
  expect(d.kind).toBe("prepared-host-delta");if(d.kind!=="prepared-host-delta")throw Error(d.reason);
  const m=getMonster("wolf");
  expect(d.actorsToCreate).toHaveLength(2);expect(d.initiativeEntriesToCreate).toEqual([]);expect(d.spend).toBeUndefined();
  for(const a of d.actorsToCreate){
    expect(a.meta).toMatchObject({kind:"temporary-summon",ownerActorId:"pc",controllerId:"owner",leaseId:"lease",turnAnchorActorId:"pc",expiresBeforeCasterTurn:10,initiativeRoll:false,companion:false,globalCharacter:false,gmHero:false,awardsXP:false,dropsLoot:false,persistentInventory:false,cannotSummon:true,cannotTeleportOrPlanarTravel:true,cannotUseXpCostEffects:true});
    expect(a.combatant).toMatchObject({templateId:"wolf",team:"party",kind:"monster",hp:m.hp,maxHp:m.hp,bab:m.bab,abilities:m.abilities,saves:m.saves});
    expect(a.combatant.attacks.map(a=>a.id)).toEqual(m.attacks.map(a=>a.id));expect(a.combatant.ownerId).toBeUndefined();expect(a.combatant.companionMeta).toBeUndefined();expect(a.combatant.spells).toEqual([]);
  }
  expect(d.actorsToCreate.map(a=>a.combatant.id)).toEqual(["summon:123e4567-e89b-42d3-a456-426614174000:0","summon:123e4567-e89b-42d3-a456-426614174000:1"]);
  expect(d.actorsToCreate.map(a=>a.combatant.position)).toEqual(positions);expect(f.record).toEqual(before);
 });
 it("requires persisted exact debit, current boundary and host count outcome; refuses stale/forged lifecycle",()=>{
  const {f}=accepted();f.caster.preparedEntries![0]!.spent=false;
  expect(prepareSummonHostCompletion(f.loc(),positions,f.deps).kind).toBe("manual");f.caster.preparedEntries![0]!.spent=true;
  f.record.casterTurn=4;expect(prepareSummonHostCompletion(f.loc(),positions,f.deps).kind).toBe("manual");f.record.casterTurn=5;
  const fn=f.deps.deriveCompletionFacts;f.deps.deriveCompletionFacts=()=>({...fn(f.record,f.record.row!)!,countLedgerVerified:false});expect(prepareSummonHostCompletion(f.loc(),positions,f.deps).kind).toBe("manual");f.deps.deriveCompletionFacts=fn;
  expect(prepareSummonHostCompletion({...f.loc(),expectedRevision:4},positions,f.deps).kind).toBe("manual");
  f.record.row!.start.optionKey="dog";expect(prepareSummonHostCompletion(f.loc(),positions,f.deps).kind).toBe("manual");
 });
 it("revalidates actual hidden occupancy, walls, known cells, positions and count; neutral projection indistinguishable",()=>{
  const {f}=accepted(),occupied=prepareSummonHostCompletion(f.loc(),[{x:5,y:5},{x:4,y:2}],f.deps);
  expect(occupied.kind).toBe("manual");
  const duplicate=prepareSummonHostCompletion(f.loc(),[positions[0]!,positions[0]!],f.deps);expect(duplicate.kind).toBe("manual");
  expect(projectSummonHostDelta(occupied)).toEqual(projectSummonHostDelta(duplicate));
  f.state.map.walls=["3,2"];expect(prepareSummonHostCompletion(f.loc(),positions,f.deps).kind).toBe("manual");
  f.state.map.walls=[];expect(prepareSummonHostCompletion(f.loc(),[positions[0]!],f.deps).kind).toBe("manual");
 });
 it("replay of completed row is no-op, no extra actors, no debit or revision; tampered terminal fingerprint rejected",()=>{
  const {f,d}=completed(),again=prepareSummonHostCompletion(f.loc(),positions,f.deps);
  expect(again).toMatchObject({kind:"prepared-host-delta",noOpReplay:true,actorsToCreate:[],initiativeEntriesToCreate:[],row:d.row});
  f.record.row!.lifecycleFingerprint+="bad";expect(prepareSummonHostCompletion(f.loc(),positions,f.deps).kind).toBe("manual");
 });
 it("authoritative interruption at completion or earlier produces no spawn, no refund and replay no duplicate",()=>{
  const {f}=accepted(),fn=f.deps.deriveCompletionFacts;
  f.deps.deriveCompletionFacts=()=>({...fn(f.record,f.record.row!)!,concentrationSucceeded:false,canonicalCountDie:undefined});
  const d=prepareSummonHostCompletion(f.loc(),positions,f.deps);expect(d.kind).toBe("prepared-host-delta");if(d.kind!=="prepared-host-delta")throw Error(d.reason);
  expect(d.actorsToCreate).toEqual([]);expect(d.spend).toBeUndefined();
  f.record.row=structuredClone(d.row);f.record.revision=d.row.lastCommittedRevision;
  expect(prepareSummonHostCompletion(f.loc(),positions,f.deps)).toMatchObject({kind:"prepared-host-delta",noOpReplay:true,actorsToCreate:[]});
 });
 it("expired before owner turn even if owner absent and lease withdrawn, only authoritative clock; independent slain creature and group removal",()=>{
  const {f,d}=completed();
  f.deps.deriveTransitionFacts=()=>({kind:"despawn",despawnReason:"slain",temporaryActorId:d.actorsToCreate[0]!.combatant.id,verified:true});
  const summoned=structuredClone(d.actorsToCreate.map(a=>a.combatant));f.state.combatants.push(...summoned);
  expect(prepareSummonHostTransition(f.loc(),f.deps)).toMatchObject({kind:"manual",reason:"unverified-summon-defeat"});
  summoned[0]!.hp=0;
  let next=prepareSummonHostTransition(f.loc(),f.deps);expect(next).toMatchObject({kind:"prepared-host-delta",actorIdsToRemove:[d.actorsToCreate[0]!.combatant.id]});
  if(next.kind!=="prepared-host-delta")throw Error(next.reason);
  f.record.row=structuredClone(next.row);f.record.revision=next.row.lastCommittedRevision;
  expect(prepareSummonHostTransition(f.loc(),f.deps)).toMatchObject({kind:"prepared-host-delta",noOpReplay:true,actorIdsToRemove:[]});
  f.deps.deriveTransitionFacts=()=>({kind:"expire",verified:true});
  f.record.actorAuthorized=false;f.record.lease.active=false;f.state.combatants=f.state.combatants.filter(c=>c.id!=="pc");
  f.record.casterTurn=10;expect(prepareSummonHostTransition(f.loc(),f.deps).kind).toBe("manual");
  f.record.systemTransitionAuthorized=true;f.record.casterTurn=9;expect(prepareSummonHostTransition(f.loc(),f.deps)).toMatchObject({kind:"prepared-host-delta",noOpReplay:true});
  f.record.casterTurn=10;next=prepareSummonHostTransition(f.loc(),f.deps);expect(next).toMatchObject({kind:"prepared-host-delta",actorIdsToRemove:[d.actorsToCreate[1]!.combatant.id]});
 });
 it("dismissal requires separately verified verbal/range and caster lease, spends only standard action proposal",()=>{
  const {f,d}=completed();
  f.deps.deriveTransitionFacts=()=>({kind:"despawn",despawnReason:"dismissed",verified:true});
  expect(prepareSummonHostTransition(f.loc(),f.deps).kind).toBe("manual");
  f.deps.deriveTransitionFacts=()=>({kind:"despawn",despawnReason:"dismissed",dismissalAccessVerified:true,verified:true});
  f.caster.usedStandard=true;expect(prepareSummonHostTransition(f.loc(),f.deps).kind).toBe("manual");f.caster.usedStandard=false;
  expect(prepareSummonHostTransition(f.loc(),f.deps)).toMatchObject({kind:"prepared-host-delta",dismissAction:{actorId:"pc",actionKind:"standard"},actorIdsToRemove:d.actorsToCreate.map(a=>a.combatant.id)});
 });
});
