import {describe,expect,it} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {startCombat,applyAction,getLegalActions} from "@/lib/rules/combat/engine";
import {createInitialCampaignSave,startChapterCombat,parseCampaignSave} from "@/lib/campaign/storage";
import {FIRST_CHAPTER_ID} from "@/lib/campaign/valdoria";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {applyTransformationToCombatant} from "@/lib/rules/transformation";
import {computeP2SpellConcealment} from "@/lib/rules/spells/p2-rules";
import {hasActiveMajorCloak,majorCloakCommandOptions,tickMajorCloakAtOwnerTurn,suspendMajorCloakIfIncompatible,type RoundItemCombatContext} from "./major-cloak-runtime";
import type {CombatState,CharacterBuild,CombatAction} from "@/lib/rules/types";

const base:CharacterBuild={id:"ramza-cloak-synthetic",name:"Ramza sintético",raceId:"human",classId:"cleric",level:13,
  alignment:"NB",baseScores:{str:14,dex:10,con:14,int:10,wis:17,cha:16},levelScores:{wis:3},
  skillRanks:{concentration:16},feats:["toughness"],weaponId:"mace",armorId:"full-plate",shieldId:"heavy-steel",
  gear:{},spells:["polymorph"],xp:78000,goldCp:15000000};
function buildFixture(source:CharacterBuild=base){
  const b=applyEconomyCommand(source,{action:"buy",itemId:"cloak-of-displacement-major",quantity:1});
  if(!b.ok||!b.ledgerEntry?.instanceId)throw new Error(b.ok?"missing cloak":b.error);
  const e=equipItemByInstance(b.build,{instanceId:b.ledgerEntry.instanceId,slot:"shoulders"});
  if(!e.ok)throw new Error(e.error);
  return {build:e.build,instanceId:b.ledgerEntry.instanceId};
}
const actorIn=(state:CombatState,id:string)=>state.combatants.find(c=>c.id===id)!;
function fixture(seed:number,build:CharacterBuild,instanceId:string,contextEnabled=true,spentIds:string[]=[]){
  const wearer=combatantFromBuild(build,{x:2,y:2});
  const enemy=makeCombatant({id:"attacker",name:"Atacante",team:"monsters",position:{x:3,y:2},
    hp:1000,bab:10,abilities:{str:20,dex:10,con:10,int:10,wis:10,cha:10},
    attacks:[{id:"sword",name:"Espada",kind:"melee",damage:"1d6",damageType:"slashing",critRange:20,critMultiplier:2,
      rangeIncrement:0,reachFeet:10,attackBonus:40,damageBonus:0}]});
  const context:RoundItemCombatContext={contextId:"test-context",dayId:"day-a",encounterId:"encounter-a",ledgers:{
    [instanceId]:{itemId:"cloak-of-displacement-major",instanceId,contextId:"test-context",dayId:"day-a",
      chargedRoundIds:spentIds,active:false,activeWearerId:null}
  }};
  const state=startCombat({seed,party:[wearer],monsters:[enemy],map:{width:16,height:16,walls:[]},
    rulesVersion:"tactics-v2",transformationAbilityVersion:"srd-ex-trigger-v1",...(contextEnabled?{roundItemContext:context}:{})});
  state.turnIndex=state.initiative.findIndex(i=>i.id===wearer.id);
  return {state,wearerId:wearer.id,enemyId:enemy.id,context};
}
function command(state:CombatState,wearerId:string,instanceId:string,armed:boolean){
  const a:CombatAction={type:"major-cloak-command",actorId:wearerId,itemId:instanceId,armed,actionId:"cloak-"+state.round+"-"+armed};
  expect(getLegalActions(state,wearerId).some(x=>x.type===a.type&&x.itemId===instanceId&&x.armed===armed)).toBe(true);
  return applyAction(state,a);
}
function turnTo(state:CombatState,id:string){
  for(let i=0;i<4;i++){
    const active=state.initiative[state.turnIndex]?.id;
    if(!active)throw new Error("missing initiative");
    if(active===id)return state;
    state=applyAction(state,{type:"end-turn",actorId:active});
  }
  throw new Error("turn not reached");
}
function end(state:CombatState){return applyAction(state,{type:"end-turn",actorId:state.initiative[state.turnIndex]!.id});}
describe("Major Cloak runtime, host-gated synthetic daily ledger",()=>{
  it("requires actual bound instance and host-injected day ledger; action consumes standard and only one interval",()=>{
    const {build,instanceId}=buildFixture();
    const off=fixture(7001,build,instanceId,false);
    expect(getLegalActions(off.state,off.wearerId).some(a=>a.type==="major-cloak-command")).toBe(false);
    const f=fixture(7001,build,instanceId);
    const active=command(f.state,f.wearerId,instanceId,true);
    const actor=actorIn(active,f.wearerId);
    expect(actor.usedStandard).toBe(true);expect(actor.usedMove).toBe(false);
    expect(active.pendingAoo).toBeUndefined();expect(active.log.some(e=>e.type==="hit"||e.type==="miss")).toBe(false);
    expect(active.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(1);
    expect(f.context.ledgers[instanceId]!.chargedRoundIds).toEqual([]); // input not mutated
    expect(hasActiveMajorCloak(active,actor)).toBe(true);
    expect(majorCloakCommandOptions(active,actor)).toEqual([]);
    expect(()=>applyAction(active,{type:"major-cloak-command",actorId:f.wearerId,itemId:instanceId,armed:true,actionId:"cloak-1-true"})).toThrow(/duplicada/);
    const cloned=JSON.parse(JSON.stringify(active)) as CombatState;
    tickMajorCloakAtOwnerTurn(cloned,actorIn(cloned,f.wearerId));
    expect(cloned.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(1);
    expect(hasActiveMajorCloak(cloned,actorIn(cloned,f.wearerId))).toBe(true);
  });
  it("after ordinary CA hit, d100 threshold produces real miss and hit, no second roll when spell overlaps",()=>{
    const {build,instanceId}=buildFixture();let sawMiss=false;let sawHit=false;
    for(let seed=1;seed<=50&&! (sawHit&&sawMiss);seed++){
      const f=fixture(seed,build,instanceId);
      let active=command(f.state,f.wearerId,instanceId,true);
      active=turnTo(end(active),f.enemyId);
      const defender=actorIn(active,f.wearerId),attacker=actorIn(active,f.enemyId);
      defender.activeEffects=[{id:"displacement",effectSpecId:"spell:displacement",label:"Deslocamento",appliedRound:active.round,remainingRounds:5,conditions:[]}];
      expect(computeP2SpellConcealment(active,attacker,defender).percent).toBe(50);
      const before=defender.hp;
      const attackAction:CombatAction={type:"attack",actorId:f.enemyId,targetId:f.wearerId,attackId:"sword",actionId:"attack-cloak-id"};
      const result=applyAction(active,attackAction);
      expect(()=>applyAction(result,attackAction)).toThrow(/duplicada/);
      const checks=result.log.filter(e=>e.actorId===f.enemyId&&e.dice?.some(d=>d.sides===100));
      if(!checks.length) continue; // natural 1 fails CA independently
      expect(checks).toHaveLength(1);
      const d100=checks[0]!.dice![0]!.value;
      expect(checks[0]?.dc).toBe(50);
      if(d100<=50){sawMiss=true;expect(actorIn(result,f.wearerId).hp).toBe(before);}
      else {sawHit=true;expect(actorIn(result,f.wearerId).hp).toBeLessThan(before);}
    }
    expect(sawHit&&sawMiss).toBe(true);
  });
  it("True Seeing removes illusion but not unrelated physical concealment, no attack disclosure separate from P2",()=>{
    const {build,instanceId}=buildFixture();const f=fixture(7001,build,instanceId);
    let active=command(f.state,f.wearerId,instanceId,true);active=turnTo(end(active),f.enemyId);
    const wearer=actorIn(active,f.wearerId),enemy=actorIn(active,f.enemyId);
    expect(computeP2SpellConcealment(active,enemy,wearer).percent).toBe(50);
    enemy.activeEffects=[{id:"true",effectSpecId:"spell:true-seeing",label:"Visão da Verdade",appliedRound:active.round,remainingRounds:5,conditions:[]}];
    expect(computeP2SpellConcealment(active,enemy,wearer).percent).toBe(0);
    const result=applyAction(active,{type:"attack",actorId:f.enemyId,targetId:f.wearerId,attackId:"sword"},{getConcealmentPercent:()=>20});
    const d100=result.log.filter(e=>e.actorId===f.enemyId&&e.dice?.some(d=>d.sides===100));
    expect(d100).toHaveLength(1);expect(d100[0]?.dc).toBe(20);
  });
  it("15 intervals exhausted after owner turn; no debit at every opposing turn; persists prior encounter/daily spend",()=>{
    const {build,instanceId}=buildFixture();
    const earlier=Array.from({length:13},(_,i)=>"previous-encounter-"+i);
    const f=fixture(7001,build,instanceId,true,earlier);
    let s=command(f.state,f.wearerId,instanceId,true);
    expect(s.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(14);
    s=turnTo(end(s),f.enemyId);expect(s.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(14);
    s=turnTo(end(s),f.wearerId);expect(s.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(15);
    expect(hasActiveMajorCloak(s,actorIn(s,f.wearerId))).toBe(true);
    s=turnTo(end(s),f.enemyId);expect(hasActiveMajorCloak(s,actorIn(s,f.wearerId))).toBe(true);
    s=turnTo(end(s),f.wearerId);expect(hasActiveMajorCloak(s,actorIn(s,f.wearerId))).toBe(false);
    expect(s.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(15);
    expect(majorCloakCommandOptions(s,actorIn(s,f.wearerId))).toEqual([]);
  });
  it("explicitly deactivate standard command and later reactivate; no reset on context/day mismatch",()=>{
    const {build,instanceId}=buildFixture();const f=fixture(7001,build,instanceId);
    let s=command(f.state,f.wearerId,instanceId,true);
    s=turnTo(end(s),f.enemyId);s=turnTo(end(s),f.wearerId);
    s=command(s,f.wearerId,instanceId,false);
    expect(s.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(2);
    expect(hasActiveMajorCloak(s,actorIn(s,f.wearerId))).toBe(false);
    s=turnTo(end(s),f.enemyId);s=turnTo(end(s),f.wearerId);
    s=turnTo(end(s),f.enemyId);s=turnTo(end(s),f.wearerId);
    expect(s.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(2);
    s=command(s,f.wearerId,instanceId,true);
    expect(s.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(3);
    s.roundItemContext!.dayId="day-other"; // no authorized daily boundary/ledger replacement
    expect(hasActiveMajorCloak(s,actorIn(s,f.wearerId))).toBe(false);
  });
  it.each([{sourceKind:"polymorph",formId:"cave-troll"},{sourceKind:"polymorph",formId:"war-troll"},{sourceKind:"draconic-polymorph",formId:"war-troll"}] as const)("Forma $sourceKind / $formId conserva manto compatível e não recarrega",({sourceKind,formId})=>{
    const initial=buildFixture();let build=initial.build;const instanceId=initial.instanceId;
    const b=applyEconomyCommand(build,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:[]});
    if(!b.ok||!b.ledgerEntry?.instanceId)throw new Error("club fixture");
    const e=equipItemByInstance(b.build,{instanceId:b.ledgerEntry.instanceId,slot:"weapon"});if(!e.ok)throw new Error(e.error);
    build=e.build;
    const f=fixture(7001,build,instanceId);
    const active=command(f.state,f.wearerId,instanceId,true);
    const wearer=actorIn(active,f.wearerId);actorIn(active,f.enemyId).position={x:5,y:2};
    expect(applyTransformationToCombatant(active,wearer,{sourceKind,formId,casterLevel:13,verifiedSpellSource:true}).ok).toBe(true);
    expect(hasActiveMajorCloak(active,wearer)).toBe(true);
    wearer.meldedEquipment=true; // adversarial incompatible mask; suspend via engine hook
    suspendMajorCloakIfIncompatible(active,wearer);
    expect(hasActiveMajorCloak(active,wearer)).toBe(false);
    expect(active.roundItemContext!.ledgers[instanceId]!.chargedRoundIds).toHaveLength(1);
    expect(active.roundItemContext!.ledgers[instanceId]!.active).toBe(false);
  });
  it("Story real: own equipped cloak remains unavailable without durable host ledger, including reload",()=>{
    const {build}=buildFixture({...generateCharacter({level:13,classId:"fighter",seed:1301}),id:"story-cloak-fixture",ownerId:"story-owner-fixture",goldCp:15000000});
    const at="2026-12-28T04:00:00.000Z";
    const initial=createInitialCampaignSave([build],at);
    const save=startChapterCombat(initial,FIRST_CHAPTER_ID,at);
    const state=save.activeCombat!;
    expect(state).toBeTruthy();
    expect(state.roundItemContext).toBeUndefined();
    const parsed=parseCampaignSave(JSON.stringify(save));
    expect(parsed.source).toBe("restored");
    const reloaded=parsed.save.activeCombat!;
    expect(reloaded.roundItemContext).toBeUndefined();
    const actor=reloaded.combatants.find(c=>c.id===build.id)!;
    expect(actor).toBeTruthy();
    expect(majorCloakCommandOptions(reloaded,actor)).toEqual([]);
    expect(hasActiveMajorCloak(reloaded,actor)).toBe(false);
  });
});
