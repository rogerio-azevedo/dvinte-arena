import { describe,expect,it,vi } from "vitest";
import { makeCombatant } from "../combat/factory";
import type { Combatant,CombatState } from "../types";
import {
  confirmR4HostContext,flatR4SpreadDistances,planConfirmedR4HostCast,projectR4HostPlanForPlayer,r4HostContinuationMetadata,r4HostRuntimeGaps,R4_EXISTING_CONDITION_IDS,
  type R4VerifiedHostContext,
} from "./r4-host-adapter";
const C=(id:string,x:number,y:number,team:Combatant["team"],alignment:Combatant["alignment"],hd:number):Combatant=>{
  const c=makeCombatant({id,name:id,team,position:{x,y},hp:50,hitDiceCount:hd,abilities:{str:12,dex:12,con:12,int:10,wis:18,cha:10},bab:8,attacks:[],creatureType:"Humanoid",casterLevel:15,spellcasting:"prepared",spellAbility:"wis"});
  c.alignment=alignment;
  return c;
};
function fixture(){
  const actor=C("caster",2,2,"party","NB",15);
  actor.deityId="cause";
  actor.spellResistance=30;
  actor.preparedEntries=[{entryId:"slot",spellId:"dictum",progressionId:"cleric",circle:7,spent:false,executable:false,domainRestricted:false}];
  actor.casterProgressions=[{listId:"cleric",labelPt:"Clérigo",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:15,effectiveTableLevel:15,maxUnlockedCircle:8,baseSlotsPerDay:[6,5,5,4,4,3,3,2,1]}];
  const ally=C("ally",4,2,"party","CN",10), hidden=C("hidden",4,3,"monsters","CM",14), lawful=C("lawful",3,3,"monsters","LN",12), far=C("far",15,15,"monsters","CM",1);
  hidden.spellResistance=22;
  const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:actor.id,total:20,dex:12}],combatants:[actor,ally,hidden,lawful,far],map:{width:20,height:20,walls:[]},log:[],actionLog:[],status:"active"};
  const ctx:R4VerifiedHostContext={actorId:actor.id,preparedEntryId:"slot",proposalId:"proposal-1",stateRevision:3,spellId:"dictum",source:{kind:"cleric-list",listOrDomainId:"cleric"},deity:{status:"no-deity"},casterLevel:15,spellSaveDc:21,srPenetrationBonus:2,plane:{currentPlaneId:"material",casterHomePlaneId:"material",currentPlaneIsTransitive:false},creatureFacts:Object.fromEntries(state.combatants.map(c=>[c.id,{subtypes:[],homePlaneId:"material",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,willSaveBonus:5,perception:{knownToCaster:c.id!=="hidden"}}]))};
  return {state,ctx,actor,ally,hidden,lawful,far};
}
describe("R4-B1 host-only non-executable adapter",()=>{
 it("requires sealed host confirmation and immutable exact prepared source; does not draw or mutate",()=>{
  const {state,ctx,actor}=fixture(),old=structuredClone(state),spy=vi.spyOn(Math,"random");
  expect(planConfirmedR4HostCast(state,ctx).kind).toBe("manual");
  const sealed=confirmR4HostContext(ctx);
  expect(Object.isFrozen(sealed.creatureFacts)).toBe(true);
  const plan=planConfirmedR4HostCast(state,sealed);
  expect(plan.kind).toBe("proposal");
  if(plan.kind!=="proposal")throw Error("missing proposal");
  expect(plan.proposal.status).toBe("ready-for-resolution");
  expect(plan.proposal.mutatesEngineState).toBe(false);
  expect(plan.proposal.resourceCommitment.spendsResourcesNow).toBe(false);
  expect(plan.proposal.promotesCompendiumBadge).toBe(false);
  expect(state).toEqual(old);expect(spy).not.toHaveBeenCalled();spy.mockRestore();
  expect(r4HostRuntimeGaps(plan)).toContain("effect:slowed");
  expect(r4HostContinuationMetadata(plan)).toBeNull();
  // Only highest-DV targets have existing conditions, metadata is still non-executable.
  for(const target of state.combatants) target.hitDiceCount=15;
  const shallow=planConfirmedR4HostCast(state,sealed);
  expect(r4HostContinuationMetadata(shallow)).toMatchObject({preparedEntryId:"slot",stateRevision:3,phase:"spell-resistance-first",executable:false});
  actor.preparedEntries![0]!.spent=true;
  expect(planConfirmedR4HostCast(state,sealed).kind).toBe("manual");
 });
 it("includes caster & allies, excludes out of radius, lawful target qualifies false, own RM bypass; player status independent of hidden target",()=>{
  const {state,ctx,hidden}=fixture(),sealed=confirmR4HostContext(ctx);
  const plan=planConfirmedR4HostCast(state,sealed);
  if(plan.kind!=="proposal")throw Error("missing proposal");
  expect(plan.proposal.targets.map(t=>t.actorId)).toContain("caster");
  expect(plan.proposal.targets.map(t=>t.actorId)).toContain("ally");
  expect(plan.proposal.targets.map(t=>t.actorId)).toContain("hidden");
  expect(plan.proposal.targets.map(t=>t.actorId)).not.toContain("far");
  expect(plan.proposal.phasePlan.phase1SpellResistance.map(r=>r.targetActorId)).toEqual(["hidden"]);
  expect(plan.proposal.targets.find(t=>t.actorId==="ally")?.mainEffects.map(e=>e.kind)).toContain("paralyzed");
  expect(plan.proposal.targets.find(t=>t.actorId==="lawful")?.mainEffects.length).toBe(0);
  state.combatants=state.combatants.filter(c=>c.id!==hidden.id);
  const without=planConfirmedR4HostCast(state,sealed);
  expect(projectR4HostPlanForPlayer(plan)).toEqual(projectR4HostPlanForPlayer(without));
 });
 it("routes spread around a wall, never through a closed corner or >40 feet; unsupported geometry manual",()=>{
  const {state,actor,ctx}=fixture();
  state.map.walls=["3,2"];
  expect(flatR4SpreadDistances(state,actor)?.get("4,2")).toBe(20);
  expect(flatR4SpreadDistances(state,actor)?.has("3,2")).toBe(false);
  expect(flatR4SpreadDistances(state,actor)?.has("15,15")).toBe(false);
  state.map.walls=Array.from({length:20},(_,y)=>"3,"+y);
  expect(flatR4SpreadDistances(state,actor)?.has("4,2")).toBe(false);
  state.map.ceilingFeet=20;
  expect(planConfirmedR4HostCast(state,confirmR4HostContext(ctx)).kind).toBe("manual");
 });
 it("applies hearing clauses and known physical flags without inventing condition/banishment settlement",()=>{
  const {state,ctx,ally,hidden}=fixture();
  ally.conditions=["deafened"];ally.freedomOfMovement=true;hidden.hitDiceCount=16;
  const plan=planConfirmedR4HostCast(state,confirmR4HostContext(ctx));
  if(plan.kind!=="proposal")throw Error("missing proposal");
  const a=plan.proposal.targets.find(t=>t.actorId==="ally")!;
  expect(a.mainEffects.find(e=>e.kind==="paralyzed")?.status).toBe("immune");
  expect(a.mainEffects.some(e=>e.kind==="slowed")).toBe(true);
  expect(plan.proposal.phasePlan.phase1SpellResistance).toHaveLength(0);
  const holy={...ctx,spellId:"holy-word" as const};state.combatants[0]!.preparedEntries![0]!.spellId="holy-word";
  const p2=planConfirmedR4HostCast(state,confirmR4HostContext(holy));
  if(p2.kind!=="proposal")throw Error("missing holy proposal");
  expect(p2.proposal.targets.find(t=>t.actorId==="ally")?.mainEffects.every(e=>e.status==="immune")).toBe(true);
  expect(R4_EXISTING_CONDITION_IDS.paralyzed).toEqual(["paralyzed","helpless"]);
  expect(R4_EXISTING_CONDITION_IDS.weakened).toBeUndefined();
  expect(R4_EXISTING_CONDITION_IDS.killed).toBeUndefined();
 });
 it("never pretends to apply planar banishment, even with explicit host plane facts",()=>{
  const {state,ctx,hidden}=fixture();
  hidden.hitDiceCount=15;
  const extra={...ctx,creatureFacts:{...ctx.creatureFacts,hidden:{...ctx.creatureFacts.hidden!,homePlaneId:"abyss",isExtraplanar:true}}};
  const plan=planConfirmedR4HostCast(state,confirmR4HostContext(extra));
  if(plan.kind!=="proposal")throw Error("missing proposal");
  expect(plan.proposal.targets.find(t=>t.actorId==="hidden")?.banishment.status).toBe("applicable");
  expect(r4HostRuntimeGaps(plan)).toContain("planar-banishment-unmodeled");
  expect(r4HostContinuationMetadata(plan)).toBeNull();
  expect(plan.proposal.phasePlan.phase2BanishmentWillSaves).toHaveLength(1);
  expect(projectR4HostPlanForPlayer(plan)).toEqual(projectR4HostPlanForPlayer(planConfirmedR4HostCast(state,confirmR4HostContext(ctx))));
 });
 it("deaf caster needs host-only 20% verbal gate, missing plane/facts fail closed and projected status never leaks",()=>{
  const {state,ctx,actor}=fixture();actor.conditions=["deafened"];
  const plan=planConfirmedR4HostCast(state,confirmR4HostContext(ctx));
  expect(plan.kind).toBe("verbal-gate");
  expect(plan).toMatchObject({percentFailure:20,noPreRoll:true});
  expect(r4HostContinuationMetadata(plan)).toBeNull();
  const unknown={...ctx,creatureFacts:{...ctx.creatureFacts,hidden:undefined}} as unknown as R4VerifiedHostContext;
  const missing=planConfirmedR4HostCast(state,confirmR4HostContext(unknown));
  expect(missing.kind).toBe("manual");
  expect(projectR4HostPlanForPlayer(plan)).toEqual(projectR4HostPlanForPlayer(missing));
 });
 it("handles natural deafness verbal gate, parenthesized creature types, canonical active effects and full 4-word gap analysis",()=>{
  const {state,ctx,actor,ally,hidden}=fixture();
  // Natural deafness (without deafened condition) also requires 20% verbal gate.
  const natDeafCtx={...ctx,creatureFacts:{...ctx.creatureFacts,caster:{...ctx.creatureFacts.caster!,canHearNaturally:false}}};
  expect(planConfirmedR4HostCast(state,confirmR4HostContext(natDeafCtx))).toMatchObject({kind:"verbal-gate",percentFailure:20,dice:"d100",noPreRoll:true});

  // Parenthesized creatureType mismatch fails closed (e.g. "Humanoid (Elf)" vs facts "outsider").
  ally.creatureType="Humanoid (Elf)";
  const badTypeCtx={...ctx,creatureFacts:{...ctx.creatureFacts,ally:{...ctx.creatureFacts.ally!,creatureType:"outsider" as const}}};
  expect(planConfirmedR4HostCast(state,confirmR4HostContext(badTypeCtx))).toMatchObject({kind:"manual",reason:"creature-type-mismatch"});
  ally.creatureType="Humanoid";

  // Active Death Ward does NOT block killed; active Haste annotates Dictum slowed; Spell Immunity target does NOT report false runtime gaps.
  hidden.hitDiceCount=5;
  hidden.activeEffects=[{id:"dw",effectSpecId:"spell:death-ward",appliedRound:1,conditions:[],grantsDeathWard:true},{id:"haste",effectSpecId:"spell:haste",appliedRound:1,conditions:[]}];
  const dwPlan=planConfirmedR4HostCast(state,confirmR4HostContext(ctx));
  if(dwPlan.kind!=="proposal")throw Error("expected proposal");
  const hiddenPlan=dwPlan.proposal.targets.find(t=>t.actorId==="hidden")!;
  expect(hiddenPlan.mainEffects.find(e=>e.kind==="killed")?.status).toBe("applicable");
  expect(hiddenPlan.mainEffects.find(e=>e.kind==="slowed")?.notesPt.some(n=>n.includes("Haste"))).toBe(true);
  hidden.activeEffects=[{id:"si",effectSpecId:"spell:spell-immunity-greater",appliedRound:1,conditions:[],spellImmunitySpellIds:["dictum"]}];
  ally.hitDiceCount=15;
  const immunePlan=planConfirmedR4HostCast(state,confirmR4HostContext(ctx));
  expect(r4HostRuntimeGaps(immunePlan)).toEqual([]);

  // Holy Word (<= CL-5): paralyzed + blinded + deafened are all supported (0 gaps).
  actor.alignment="LB";actor.preparedEntries![0]!.spellId="holy-word";
  hidden.activeEffects=[];hidden.hitDiceCount=10;ally.hitDiceCount=10;
  const hwPlan=planConfirmedR4HostCast(state,confirmR4HostContext({...ctx,spellId:"holy-word"}));
  expect(r4HostRuntimeGaps(hwPlan)).toEqual([]);

  // Blasphemy (= CL -> dazed 1r): 0 gaps; <= CL-1 corporeal living reports effect:weakened; incorporeal undead at <= CL-1 has 0 gaps.
  actor.alignment="LM";actor.preparedEntries![0]!.spellId="blasphemy";
  for(const u of state.combatants)u.hitDiceCount=15;
  const blPlan=planConfirmedR4HostCast(state,confirmR4HostContext({...ctx,spellId:"blasphemy"}));
  expect(r4HostRuntimeGaps(blPlan)).toEqual([]);
  ally.hitDiceCount=14;
  expect(r4HostRuntimeGaps(planConfirmedR4HostCast(state,confirmR4HostContext({...ctx,spellId:"blasphemy"})))).toContain("effect:weakened");
  ally.undead=true;ally.incorporeal=true;
  expect(r4HostRuntimeGaps(planConfirmedR4HostCast(state,confirmR4HostContext({...ctx,spellId:"blasphemy"})))).toEqual([]);
  ally.undead=false;ally.incorporeal=false;

  // Word of Chaos (<= CL-1 -> stunned + deafened): 0 gaps; <= CL-5 humanoid reports effect:confused; mindless/0-INT immune to confused -> 0 gaps.
  actor.alignment="CB";actor.preparedEntries![0]!.spellId="word-of-chaos";
  ally.alignment="LN";ally.hitDiceCount=14;hidden.alignment="LB";hidden.hitDiceCount=14;
  expect(r4HostRuntimeGaps(planConfirmedR4HostCast(state,confirmR4HostContext({...ctx,spellId:"word-of-chaos"})))).toEqual([]);
  ally.hitDiceCount=10;
  expect(r4HostRuntimeGaps(planConfirmedR4HostCast(state,confirmR4HostContext({...ctx,spellId:"word-of-chaos"})))).toContain("effect:confused");
  ally.intelligence=0;
  expect(r4HostRuntimeGaps(planConfirmedR4HostCast(state,confirmR4HostContext({...ctx,spellId:"word-of-chaos"})))).toEqual([]);
 });
});
