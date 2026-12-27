import {describe,it,expect,vi} from "vitest";
import {makeCombatant} from "../combat/factory";
import type {CombatState} from "../types";
import {preflightR4Host,projectR4PreflightForPlayer,confirmR4HostOutcome,prepareR4Settlement,type R4CanonicalHostRecord,type R4CanonicalDependencies,type R4HostIntent,type R4Preflight} from "./r4-host-preflight";
const unit=(id:string,x:number,alignment:"LN"|"CN",hd:number)=> {
 const c=makeCombatant({id,name:id,team:id==="caster"?"party":"monsters",position:{x,y:2},hp:50,hitDiceCount:hd,abilities:{str:12,dex:12,con:12,int:10,wis:18,cha:10},bab:8,attacks:[],creatureType:"Humanoid",casterLevel:15,spellcasting:"prepared",spellAbility:"wis"});
 c.alignment=alignment;return c;
};
function fixture(){
 const caster=unit("caster",2,"LN",15),hidden=unit("hidden",4,"CN",15);
 caster.deityId="cause";
 caster.preparedEntries=[{entryId:"slot",spellId:"dictum",progressionId:"cleric",circle:7,spent:false,executable:false,domainRestricted:false}];
 caster.casterProgressions=[{listId:"cleric",labelPt:"Clérigo",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:15,effectiveTableLevel:15,maxUnlockedCircle:8,baseSlotsPerDay:[6,5,5,4,4,3,3,2,1]}];
 hidden.spellResistance=22;
 const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:caster.id,total:20,dex:12}],combatants:[caster,hidden],map:{width:20,height:20,walls:[]},log:[],actionLog:[],status:"active"};
 const record:R4CanonicalHostRecord={sessionId:"s",currentRevision:7,state,actorAuthorized:true,creatureFactsVerified:true,plane:{currentPlaneId:"material",casterHomePlaneId:"material",currentPlaneIsTransitive:false},creatureFacts:Object.fromEntries(state.combatants.map(c=>[c.id,{subtypes:[],homePlaneId:"material",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,willSaveBonus:5,perception:{knownToCaster:c.id!=="hidden"}}]))};
 const intent:R4HostIntent={actorId:"caster",preparedEntryId:"slot",spellId:"dictum",actionId:"a",sessionId:"s",expectedRevision:7};
 const deps:R4CanonicalDependencies={readCurrentRecord:()=>record,deriveCastFacts:()=>({source:{kind:"cleric-list",listOrDomainId:"cleric"},deity:{status:"no-deity"},effectiveCasterLevel:15,casterLevelBeforeNegativeLevels:15,spellSaveDc:21,srPenetrationBonus:2,actionAndSlotAuthorized:true,casterLevelModifiersVerified:true}),verifyConditionTiming:()=>true};
 return {record,state,caster,hidden,intent,deps};
}
function ready(f=fixture()):R4Preflight{const p=preflightR4Host(f.intent,f.deps);expect(p.kind).toBe("preflight");if(p.kind!=="preflight")throw Error(p.reason);return p;}
function outcome(p:R4Preflight,overrides:Partial<Parameters<typeof confirmR4HostOutcome>[0]>={}){
 const sr=p.proposal.phasePlan.phase1SpellResistance[0],duration=p.proposal.phasePlan.phase3VariableRolls[0];
 return confirmR4HostOutcome({sessionId:"s",actionId:"a",currentRevision:7,stateFingerprint:p.stateFingerprint,hostLedgerVerified:true,rolls:{
  srRolls:sr?{[sr.rollId]:{naturalD20:10}}:{},variableRolls:duration?{[duration.rollId]:{total:3,diceBreakdown:[3]}}:{}
 },...overrides});
}
describe("R4 B2 sealed host derivation / preflight and non-executable settlement",()=>{
 it("validates current record, entry/circle/progression, authorization, levels and exact domain provenance",()=>{
  const f=fixture(),p=ready(f);
  expect(p.executable).toBe(false);
  expect(preflightR4Host({...f.intent,expectedRevision:6},f.deps)).toMatchObject({kind:"manual"});
  f.record.actorAuthorized=false;expect(preflightR4Host(f.intent,f.deps)).toMatchObject({kind:"manual"});f.record.actorAuthorized=true;
  f.caster.preparedEntries![0]!.spent=true;expect(preflightR4Host(f.intent,f.deps)).toMatchObject({reason:"unverified-slot"});f.caster.preparedEntries![0]!.spent=false;
  f.caster.negativeLevels=1;expect(preflightR4Host(f.intent,f.deps)).toMatchObject({reason:"canonical-cast-values-unverified"});f.caster.negativeLevels=0;
  f.caster.preparedEntries![0]!.domainRestricted=true;f.caster.preparedEntries![0]!.nativeDomainCircle=7;
  expect(preflightR4Host(f.intent,f.deps)).toMatchObject({reason:"domain-grant-unverified"});
 });
 it("preflights whole package before deaf gate and blocks unknown timing, geometry, hidden facts, planar effects",()=>{
  const f=fixture();f.caster.conditions=["deafened"];
  expect(ready(f).verbalGate).toBe("d100-failure-1-to-20");
  f.hidden.hitDiceCount=14;
  expect(preflightR4Host(f.intent,f.deps)).toMatchObject({kind:"manual"});
  f.hidden.hitDiceCount=15;
  expect(preflightR4Host(f.intent,{...f.deps,verifyConditionTiming:()=>false})).toMatchObject({kind:"manual"});
  f.state.map.ceilingFeet=20;expect(preflightR4Host(f.intent,f.deps)).toMatchObject({kind:"manual"});delete f.state.map.ceilingFeet;
  f.record.creatureFacts={...f.record.creatureFacts,hidden:{...f.record.creatureFacts.hidden!,homePlaneId:"abyss",isExtraplanar:true}};
  const denied=preflightR4Host(f.intent,f.deps);expect(denied.kind).toBe("manual");
  f.state.combatants=f.state.combatants.filter(c=>c.id!=="hidden");
  expect(projectR4PreflightForPlayer(denied)).toEqual(projectR4PreflightForPlayer(ready(f)));
 });
 it("canonical SR, fixed/rolled duration metadata, no RNG/state mutation, binding and invalid outcome rejection",()=>{
  const f=fixture(),before=structuredClone(f.state),spy=vi.spyOn(Math,"random"),p=ready(f);
  const r=prepareR4Settlement(p,f.record,outcome(p));
  expect(r).toMatchObject({kind:"prepared-settlement",executable:false,effects:[{targetActorId:"hidden",effect:{conditions:["deafened"],durationRounds:3,remainingRounds:3,durationSeconds:18,remainingSeconds:18}}]});
  expect(f.state).toEqual(before);expect(spy).not.toHaveBeenCalled();spy.mockRestore();
  expect(prepareR4Settlement(p,f.record,outcome(p,{rolls:{}}))).toMatchObject({kind:"manual"});
  expect(prepareR4Settlement(p,f.record,outcome(p,{rolls:{srRolls:{bogus:{naturalD20:10}}}}))).toMatchObject({kind:"manual"});
  expect(prepareR4Settlement(structuredClone(p),f.record,outcome(p))).toMatchObject({kind:"manual"});
  expect(prepareR4Settlement(p,f.record,structuredClone(outcome(p)))).toMatchObject({kind:"manual"});
  expect(prepareR4Settlement(p,{...f.record,currentRevision:8},outcome(p))).toMatchObject({kind:"manual"});
  f.record.creatureFacts={...f.record.creatureFacts,hidden:{...f.record.creatureFacts.hidden!,canHearNaturally:false}};
  expect(prepareR4Settlement(p,f.record,outcome(p))).toMatchObject({kind:"manual"});
  f.hidden.hp=1;expect(prepareR4Settlement(p,f.record,outcome(p))).toMatchObject({kind:"manual"});
 });
 it("deaf gate failure never creates effects; pass still requires authoritative SR and duration ledger",()=>{
  const f=fixture();f.caster.conditions=["deafened"];
  const p=ready(f);
  expect(prepareR4Settlement(p,f.record,outcome(p,{verbalD100:20}))).toMatchObject({kind:"manual",reason:"unexpected-post-failure-rolls"});
  expect(prepareR4Settlement(p,f.record,outcome(p,{verbalD100:20,rolls:{}}))).toMatchObject({kind:"verbal-failed",executable:false});
  expect(prepareR4Settlement(p,f.record,outcome(p,{verbalD100:21,rolls:{}}))).toMatchObject({kind:"manual"});
  expect(prepareR4Settlement(p,f.record,outcome(p,{verbalD100:21}))).toMatchObject({kind:"prepared-settlement"});
 });
 it("active spell immunity auto-resists and never leaks target result",()=>{
  const f=fixture();
  f.hidden.activeEffects=[{id:"immunity",effectSpecId:"spell:spell-immunity",appliedRound:1,conditions:[],spellImmunitySpellIds:["dictum"]}];
  const p=ready(f);
  expect(p.proposal.targets.find(t=>t.actorId==="hidden")?.spellResistance.status).toBe("auto-resisted-spell-immunity");
  expect(p.proposal.phasePlan.phase1SpellResistance).toHaveLength(0);
  expect(prepareR4Settlement(p,f.record,outcome(p))).toMatchObject({kind:"prepared-settlement",effects:[]});
 });
});
