import {describe,expect,it} from "vitest";
import {releaseHold,syncGrappledConditions,hasLegalExitForPair} from "../../combat/maneuvers";
import {findFreeAdjacentSquare} from "../../combat/monster-specials";
import {canOccupySpace3D} from "../../flight";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "../../combat/factory";
import {applyAction,getLegalActions,startCombat} from "../../combat/engine";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {combatantAcBreakdown,effectiveAttackProfileBreakdown} from "../../stat-breakdowns";
import {tickActiveEffects} from "../../conditions";
import {revertSizeGrowthEffectsOnCombatant} from "../p1a-combat";
import {effectiveAttackDamageDice,effectiveAttackReachFeet} from "../p1a-rules";
import {prepareEnlargePerson} from "./contract";
import {applyEnlargePersonAfterHostCompletion,currentFootprintShrinkAnchor,reconcileEnlargePersonSuppression} from "./lifecycle";
import type {CharacterBuild} from "../../types";

function fixture(){
  const sourceBuild:CharacterBuild={...generateCharacter({classId:"cleric",level:13,seed:802,raceId:"human"}),
    id:"caster",ownerId:"owner",name:"Ramza synthetic",alignment:"NB",deityId:"cause",
    domains:["domain:strength","domain:healing"],baseScores:{str:14,dex:10,con:14,int:10,wis:20,cha:14},
    grimoire:{preparedSpells:{},domainPreparedSpells:{"cleric:1":"enlarge-person"},revision:1}};
  const caster=combatantFromBuild(sourceBuild,{x:2,y:2});
  const fighterBuild:CharacterBuild={...generateCharacter({classId:"fighter",level:13,raceId:"human",seed:32,weaponId:"longsword"}),
    id:"target",ownerId:"other-owner",name:"Gunther synthetic",baseScores:{str:16,dex:12,con:14,int:10,wis:10,cha:10},
    feats:[],weaponId:"longsword",armorId:null,shieldId:null,gear:{}};
  const ally=combatantFromBuild(fighterBuild,{x:6,y:3});
  ally.creatureType="Humanoid (human)";
  const enemy=makeCombatant({id:"enemy",name:"Enemy QA",kind:"monster",team:"monsters",position:{x:8,y:3},hp:1000,bab:1,
    attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
  const state=startCombat({seed:13,party:[caster,ally],monsters:[enemy],map:{width:16,height:12,walls:[]},endPolicy:"manual-gm",rulesVersion:"tactics-v2"});
  state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
  state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
  const owner=state.combatants.find(c=>c.id===caster.id)!;
  const target=state.combatants.find(c=>c.id===ally.id)!;
  const entry=owner.preparedEntries!.find(e=>e.spellId==="enlarge-person")!;
  const req={casterId:caster.id,targetId:ally.id,preparedEntryId:entry.entryId,sourceBuild,targetWillingVerifiedByHost:true};
  return {state,owner,target,entry,req};
}
const proof={completedUninterruptedFullRound:true,resistanceSatisfiedByHost:true,fortitudeSatisfiedByHost:true};
function settle(f:ReturnType<typeof fixture>){
  const p=prepareEnlargePerson(f.state,f.req);
  if(!p.ok)throw Error(p.reason);
  expect(applyEnlargePersonAfterHostCompletion(f.state,f.req,p.value,proof).ok).toBe(false);
  f.entry.spent=true;f.state.round+=1;
  const result=applyEnlargePersonAfterHostCompletion(f.state,f.req,p.value,proof);
  if(!result.ok)throw Error(result.reason);
  return result.effect;
}
describe("Aumentar Pessoa - physical runtime after trusted host settlement (no cast route)",()=>{
  it("grounded grapple: finite size suppression while linked, regrowth at same anchor, and legal full-volume release",()=>{
    const f=fixture();const t=f.target,e=settle(f), enemy=f.state.combatants.find(c=>c.id==="enemy")!;
    e.enlargeSelfCarryReceipt={sourceRunId:"run",castId:"cast",entryId:"prep:cleric:1:dom:enlarge-person"};
    t.position={x:6,y:3};enemy.position={...t.position};
    f.state.holds=[{id:"hold",grapplerId:enemy.id,targetId:t.id,mode:"normal",sourceAbilityId:"basic-grapple",initiatingAttackId:"unarmed",anchor:{...t.position},escapeSquare:{x:8,y:3},roundStarted:f.state.round}];
    syncGrappledConditions(f.state);
    const initialAnchor={...t.position}, initialHp=t.hp, remaining=e.remainingSeconds;
    expect(currentFootprintShrinkAnchor(f.state,t,"medium")).toEqual(initialAnchor);
    // The field is created on the linked enemy, so entering it never breaks the link.
    enemy.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",sourceActorId:enemy.id,label:"AMF",conditions:[],appliedRound:f.state.round,antimagicFieldRadiusFeet:10}];
    expect(reconcileEnlargePersonSuppression(f.state).has(t.id)).toBe(true);expect(t.size).toBe("medium");expect(t.position).toEqual(initialAnchor);
    expect(f.state.holds).toHaveLength(1);expect(t.sizeGrowthRepairRequired).toBeUndefined();expect(t.hp).toBe(initialHp);
    enemy.activeEffects=[];expect(reconcileEnlargePersonSuppression(f.state).has(t.id)).toBe(true);expect(t.size).toBe("large");expect(t.position).toEqual(initialAnchor);
    expect(e.remainingSeconds).toBe(remaining);
    // Preferred exit has free anchor but its large footprint hits a wall.
    f.state.map.walls=["9,3"];
    const released=releaseHold(f.state,"hold");expect(released.released?.id).toBe("hold");expect(released.movedId).toBe(t.id);
    expect(t.position).not.toEqual({x:8,y:3});expect(canOccupySpace3D(f.state,t,t.position,0)).toMatchObject({ok:true});
    expect(f.state.holds).toHaveLength(0);expect(t.hp).toBe(initialHp);
  });
  it("does not ignore third bodies; staged entry and release require a legal adjacent full volume",()=>{
    const f=fixture();const t=f.target,e=settle(f),enemy=f.state.combatants.find(c=>c.id==="enemy")!;
    e.enlargeSelfCarryReceipt={sourceRunId:"run",castId:"cast",entryId:"prep:cleric:1:dom:enlarge-person"};
    t.position={x:6,y:3};enemy.position={x:8,y:3};
    f.state.map.walls=["9,3"];
    expect(hasLegalExitForPair(f.state,t.id,enemy.position,t.position)).toBe(false);
    f.state.map.walls=[];enemy.position={...t.position};f.owner.position={...t.position};
    f.state.holds=[{id:"hold",grapplerId:enemy.id,targetId:t.id,mode:"normal",sourceAbilityId:"basic-grapple",initiatingAttackId:"unarmed",anchor:{...t.position},escapeSquare:{x:8,y:3},roundStarted:f.state.round}];
    expect(currentFootprintShrinkAnchor(f.state,t,"medium")).toBeNull();
    f.owner.position={x:2,y:2};
    expect(currentFootprintShrinkAnchor(f.state,t,"medium")).toEqual(t.position);
    f.state.holds=[];t.conditions.push("engulfed");t.engulfedById=enemy.id;
    expect(currentFootprintShrinkAnchor(f.state,t,"medium")).toEqual(t.position);
    f.state.map.walls=["9,3","8,2"];
    const exit=findFreeAdjacentSquare(f.state,enemy.position,t);
    expect(exit).toBeTruthy();expect(canOccupySpace3D(f.state,t,exit!,0)).toMatchObject({ok:true});
  });

  it("invalid forced displacement locks staged growth without teleport and recovers only at actual valid placement",()=>{
    const f=fixture(),t=f.target,e=settle(f);
    e.enlargeSelfCarryReceipt={sourceRunId:"run",castId:"cast",entryId:"prep:cleric:1:dom:enlarge-person"};
    const enemy=f.state.combatants.find(c=>c.id==="enemy")!;
    t.position={...enemy.position};
    const pos={...t.position},spent=f.entry.spent;
    expect(reconcileEnlargePersonSuppression(f.state).has(t.id)).toBe(true);
    expect(t.sizeGrowthRepairRequired).toBeTruthy();expect(t.position).toEqual(pos);expect(t.size).toBe("large");expect(f.entry.spent).toBe(spent);
    f.state.turnIndex=f.state.initiative.findIndex(i=>i.id===t.id);
    expect(getLegalActions(f.state,t.id)).toEqual([{type:"end-turn",actorId:t.id}]);
    // Simulate an explicit new placement after GM adjudication.
    t.position={x:11,y:6};
    reconcileEnlargePersonSuppression(f.state);expect(t.sizeGrowthRepairRequired).toBeUndefined();expect(t.size).toBe("large");
  });
  it("verified settlement grants only actual +2/-2 size, CA/reach/dice and attack, no healing",()=>{
    const f=fixture();const t=f.target; t.hp-=10;t.flatFooted=false;t.conditions=t.conditions.filter(c=>c!=="flat-footed");
    const hp=t.hp,maxHp=t.maxHp,speed=t.speed,str=effectiveAbilityScoreFast(t,"str")!,dex=effectiveAbilityScoreFast(t,"dex")!;
    const ac=combatantAcBreakdown(t,null,"normal").total;
    const atk=effectiveAttackProfileBreakdown(t,t.attacks[0]!).attackBonus;
    const effect=settle(f);
    expect(t.size).toBe("large");expect(t.reachFeet).toBe(10);
    expect(t.hp).toBe(hp);expect(t.maxHp).toBe(maxHp);expect(t.speed).toBe(speed);
    expect(effectiveAbilityScoreFast(t,"str")).toBe(str+2);expect(effectiveAbilityScoreFast(t,"dex")).toBe(dex-2);
    expect(combatantAcBreakdown(t,null,"normal").total).toBe(ac-2);
    expect(effectiveAttackProfileBreakdown(t,t.attacks[0]!).attackBonus).toBe(atk); // +1 FOR, -1 size
    expect(effectiveAttackDamageDice(t,t.attacks[0]!)).toBe("2d6");
    expect(effectiveAttackReachFeet(t,t.attacks[0]!)).toBe(10);
    expect(effect.remainingRounds).toBe(130);expect(effect.remainingSeconds).toBe(780);
    f.state.turnIndex=f.state.initiative.findIndex(i=>i.id===t.id);
    const action=getLegalActions(f.state,t.id).find(a=>a.type==="attack"&&a.targetId==="enemy");
    expect(action).toBeTruthy();
    const attacked=applyAction(f.state,action!);
    expect(attacked.actionLog.some(a=>a.type==="attack")).toBe(true);
  });
  it("rejects reusing same settlement after early dispel even if round didn't advance",()=>{
    const f=fixture();
    const p=prepareEnlargePerson(f.state,f.req);if(!p.ok)throw Error(p.reason);
    f.entry.spent=true;f.state.round++;
    expect(applyEnlargePersonAfterHostCompletion(f.state,f.req,p.value,proof).ok).toBe(true);
    const t=f.target,removed=t.activeEffects!;t.activeEffects=[];
    revertSizeGrowthEffectsOnCombatant(f.state,t,removed);
    expect(applyEnlargePersonAfterHostCompletion(f.state,f.req,p.value,proof)).toEqual({ok:false,reason:"continuation"});
  });
  it("expiry/dispel after movement shrink within actual footprint, retain combat wounds",()=>{
    const f=fixture();settle(f);
    const t=f.target;t.position={x:10,y:6};t.hp-=15;
    const hp=t.hp,max=t.maxHp;
    t.activeEffects!.find(e=>e.effectSpecId==="spell:enlarge-person")!.remainingRounds=1;
    const removed=tickActiveEffects(t);
    revertSizeGrowthEffectsOnCombatant(f.state,t,removed);
    expect(t.size).toBe("medium");expect(t.position).toEqual({x:10,y:6});expect(t.hp).toBe(hp);expect(t.maxHp).toBe(max);
    expect(effectiveAttackDamageDice(t,t.attacks[0]!)).toBe("1d8");
    expect(effectiveAttackReachFeet(t,t.attacks[0]!)).toBe(5);
  });
  it("AMF suppresses size/DES/reach/dice, ticks remaining time, resumes only when safe",()=>{
    const f=fixture();settle(f);
    const t=f.target, enemy=f.state.combatants.find(c=>c.id==="enemy")!;
    t.position={x:8,y:3};
    enemy.position={x:12,y:3};enemy.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:20}];
    expect(reconcileEnlargePersonSuppression(f.state).has(t.id)).toBe(true);
    expect(t.size).toBe("medium");expect(t.reachFeet).toBe(5);expect(effectiveAttackDamageDice(t,t.attacks[0]!)).toBe("1d8");
    expect(t.activeEffects!.find(e=>e.effectSpecId==="spell:enlarge-person")!.enlargePersonSuppressed).toBe(true);
    tickActiveEffects(t);
    expect(t.activeEffects!.find(e=>e.effectSpecId==="spell:enlarge-person")!.remainingRounds).toBe(129);
    enemy.activeEffects=[];
    expect(reconcileEnlargePersonSuppression(f.state).has(t.id)).toBe(true);
    expect(t.size).toBe("large");expect(t.reachFeet).toBe(10);
    expect(t.activeEffects!.find(e=>e.effectSpecId==="spell:enlarge-person")!.remainingRounds).toBe(129);
  });
  it("invalid old volume uses other cell in current footprint, or locks instead of teleporting",()=>{
    const f=fixture();settle(f);const t=f.target;
    t.position={x:10,y:6};
    f.state.map.walls=["10,6"];
    expect(currentFootprintShrinkAnchor(f.state,t,"medium")).toEqual({x:11,y:6});
    f.state.map.walls=["10,6","11,6","10,7","11,7"];
    const effects=t.activeEffects!;t.activeEffects=[];
    revertSizeGrowthEffectsOnCombatant(f.state,t,effects);
    expect(t.position).toEqual({x:10,y:6});expect(t.sizeGrowthRepairRequired).toBeTruthy();
    f.state.turnIndex=f.state.initiative.findIndex(i=>i.id===t.id);
    expect(getLegalActions(f.state,t.id)).toEqual([{type:"end-turn",actorId:t.id}]);
  });
});
