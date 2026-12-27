import {describe,it,expect} from "vitest";
import {makeCombatant} from "../combat/factory";
import {beginVerifiedR4HostCast,applyAction,expirePendingRolls,getLegalActions} from "../combat/engine";
import {createInteractiveRollsState} from "../interactive-rolls/core";
import {rollDie,restoreRng} from "../dice";
import type {CombatState} from "../types";
import {preflightR4Host,type R4Preflight,type R4CanonicalDependencies} from "./r4-host-preflight";
import {canAnchorR4Duration,type R4RuntimeHostContext} from "./r4-host-runtime";
function setup(deaf=false,spellId:"dictum"|"holy-word"="dictum"){
 const caster=makeCombatant({id:"caster",ownerId:"owner",name:"QA caster",kind:"pc",team:"party",position:{x:2,y:2},hp:50,hitDiceCount:15,abilities:{str:12,dex:12,con:12,int:10,wis:20,cha:10},bab:8,attacks:[],creatureType:"Humanoid",casterLevel:15,spellcasting:"prepared",spellAbility:"wis",spellResistance:40});
 caster.alignment=deaf?"LN":"N";caster.deityId="cause";
 caster.preparedEntries=[{entryId:"slot",spellId,progressionId:"cleric",circle:7,spent:false,executable:false,domainRestricted:false}];
 caster.casterProgressions=[{listId:"cleric",labelPt:"Clérigo",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:15,effectiveTableLevel:15,maxUnlockedCircle:8,baseSlotsPerDay:[6,5,5,4,4,3,3,2,1]}];
 const target=makeCombatant({id:"target",name:"QA target",team:"monsters",kind:"monster",position:{x:5,y:2},hp:50,hitDiceCount:15,abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},bab:0,attacks:[],creatureType:"Humanoid",spellResistance:1});target.alignment="CN";
 const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:"caster",total:20,dex:12},{id:"target",total:10,dex:12}],combatants:[caster,target],map:{width:20,height:20,walls:[]},log:[],actionLog:[],status:"active",interactiveRolls:createInteractiveRollsState({enabled:true,sessionId:"s",encounterId:"run"},"combat")};
 const deps:R4CanonicalDependencies={readCurrentRecord:()=>({sessionId:"s",currentRevision:4,state,actorAuthorized:true,plane:{currentPlaneId:"m",casterHomePlaneId:"m",currentPlaneIsTransitive:false},creatureFactsVerified:true,
  creatureFacts:Object.fromEntries(state.combatants.map(c=>[c.id,{subtypes:[],homePlaneId:"m",isExtraplanar:false,canHearNaturally:c.id!=="caster"||!deaf,canSpeakNaturally:true,perception:{knownToCaster:true}}]))}),
  deriveCastFacts:()=>({source:{kind:"cleric-list",listOrDomainId:"cleric"},deity:{status:"no-deity"},effectiveCasterLevel:15,casterLevelBeforeNegativeLevels:15,spellSaveDc:22,srPenetrationBonus:2,actionAndSlotAuthorized:true,casterLevelModifiersVerified:true}),
  verifyConditionTiming:(t,c,d)=>canAnchorR4Duration(state,caster.id,t,c,d)};
 const intent={actorId:"caster",preparedEntryId:"slot",spellId,actionId:"a",sessionId:"s",expectedRevision:4};
 return {state,caster,target,deps,intent};
}
const ctx=(r:number):R4RuntimeHostContext=>({sessionId:"s",runId:"run",currentRevision:r,nextRevision:r+1});
function ready(f=setup()):R4Preflight{const p=preflightR4Host(f.intent,f.deps);if(p.kind!=="preflight")throw Error(p.reason);return p;}
const u=(s:CombatState,id:string)=>s.combatants.find(c=>c.id===id)!;
function roll(s:CombatState,rev:number){const req=s.interactiveRolls!.pending[0]!;return applyAction(s,{type:"resolve-roll",actorId:"caster",rollRequestId:req.id},{r4HostContext:ctx(rev),nowMs:1000});}
describe("R4 host pilot runtime (not registered)",()=>{
 it("exact debit once, self SR skipped, SR request and canonical duration, source anchor; JSON reload/replay",()=>{
  const f=setup(),p=ready(f),original=structuredClone(f.state);
  expect(getLegalActions(f.state,"caster").some(a=>a.type==="cast"&&a.spellId==="dictum")).toBe(false);
  expect(()=>beginVerifiedR4HostCast(f.state,structuredClone(p),ctx(4),1000)).toThrow();
  let s=beginVerifiedR4HostCast(f.state,p,ctx(4),1000);
  expect(f.state).toEqual(original);expect(u(s,"caster").usedStandard).toBe(true);expect(u(s,"caster").preparedEntries![0]!.spent).toBe(true);
  expect(s.interactiveRolls?.pending).toHaveLength(1);
  expect(s.interactiveRolls?.pending[0]).toMatchObject({kind:"spell-resistance",sourceActorId:"target"});
  expect(s.interactiveRolls?.pendingR4Cast?.expectedRevision).toBe(5);
  expect(u(s,"caster").conditions).not.toContain("deafened");
  expect(()=>applyAction(s,{type:"end-turn",actorId:"caster"},{r4HostContext:ctx(5)})).toThrow(/pendente/);
  const request=s.interactiveRolls!.pending[0]!,loaded:CombatState=JSON.parse(JSON.stringify(s));
  s=roll(loaded,5);
  expect(s.interactiveRolls?.pendingR4Cast).toBeUndefined();
  expect(s.interactiveRolls?.settledR4Casts?.[0]).toMatchObject({status:"settled",slotSpent:true});
  expect(u(s,"caster").conditions).toContain("deafened");expect(u(s,"target").conditions).toContain("deafened");
  expect(u(s,"target").activeEffects?.[0]?.conditionClock?.mode).toBe("caster-initiative");
  const retry=applyAction(s,{type:"resolve-roll",actorId:"caster",rollRequestId:request.id},{r4HostContext:ctx(6),nowMs:1000});
  expect(retry.rngState).toBe(s.rngState);expect(u(retry,"target").activeEffects).toEqual(u(s,"target").activeEffects);
 });
 it("deaf gate failure spends once without SR or duration; success advances phase under next revision",()=>{
  for(const shouldFail of [true,false]){
   const f=setup(true),seed=Array.from({length:10000},(_,i)=>i+1).find(n=>(rollDie(restoreRng(n),100)<=20)===shouldFail)!;
   f.state.rngState=seed;
   let s=beginVerifiedR4HostCast(f.state,ready(f),ctx(4),1000);
   expect(s.interactiveRolls!.pending[0]).toMatchObject({dieSides:100,kind:"concentration"});
   s=roll(s,5);
   if(shouldFail){
    expect(s.interactiveRolls?.settledR4Casts?.[0]).toMatchObject({status:"verbal-failed",rolls:{srRolls:{},variableRolls:{}}});
    expect(u(s,"target").conditions).not.toContain("deafened");
   }else{
    expect(s.interactiveRolls?.pendingR4Cast?.expectedRevision).toBe(6);
    expect(s.interactiveRolls?.pending[0]).toMatchObject({dieSides:20,kind:"spell-resistance"});
    s=roll(s,6);expect(u(s,"target").conditions).toContain("deafened");
   }
  }
 });
 it("stale revision cancels no RNG/partial effect, timeout same canonical path, unsupported whole manual",()=>{
  const f=setup();let s=beginVerifiedR4HostCast(f.state,ready(f),ctx(4),1000);
  const rng=s.rngState;s=roll(s,8);expect(s.rngState).toBe(rng);
  expect(s.interactiveRolls?.settledR4Casts?.[0]?.status).toBe("interrupted");expect(u(s,"target").conditions).not.toContain("deafened");
  const g=setup();const pending=beginVerifiedR4HostCast(g.state,ready(g),ctx(4),1000);
  const timed=expirePendingRolls(pending,20000,{r4HostContext:ctx(5)});
  expect(timed.changed).toBe(true);expect(u(timed.combat,"target").conditions).toContain("deafened");
  const h=setup();h.target.hitDiceCount=10;
  expect(preflightR4Host(h.intent,h.deps).kind).toBe("manual");expect(h.caster.preparedEntries![0]!.spent).toBe(false);
 });
});
