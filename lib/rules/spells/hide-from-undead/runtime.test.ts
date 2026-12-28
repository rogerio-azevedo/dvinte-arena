import { expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "../../combat/factory";
import { beginVerifiedHideWardSelfCast, getLegalActions, startCombat, applyAction } from "../../combat/engine";
import { createInteractiveRollsState } from "../../interactive-rolls/core";
import { sanitizeActiveEffectsForViewer } from "../../effective-sheet";
import { resolveAiVisibleEnemyIds } from "@/lib/ai/tactics";
import { computeHiddenEnemyIdsForTeam } from "../../combat-vision";
import { createInitialSessionVisionState } from "../../vision";
import { HIDE_WARD_EFFECT, hideWardBlocksObserver, breakHideWardForActor } from "./runtime";
import { tickActiveEffectsGameTime } from "../../effect-duration";
import { projectInteractiveRollsForViewer } from "../../interactive-rolls/projection";

function fixture() {
  const b = {...generateCharacter({classId:"cleric",level:13,seed:802,raceId:"human"}), id:"ward-pc", ownerId:"owner",
    baseScores:{str:14,dex:10,con:14,int:10,wis:20,cha:14},
    bag:["holy-symbol-wooden"], grimoire:{preparedSpells:{"cleric:1":["hide-from-undead","hide-from-undead","cure-light-wounds"],"cleric:3":["searing-light"],"cleric:5":["flame-strike"]},domainPreparedSpells:{},revision:1}};
  const caster=combatantFromBuild(b,{x:2,y:2});
  const base={hitDiceCount:2,turnResistance:0,team:"monsters" as const, kind:"monster" as const, hp:50,bab:5,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}};
  const sk=makeCombatant({...base,id:"secret-skeleton",name:"Secret Skeleton",templateId:"human-warrior-skeleton",undead:true,creatureType:"Undead",tacticalProfile:"mindless",position:{x:7,y:2}});
  const lich=makeCombatant({...base,id:"secret-lich",name:"Secret Lich",templateId:"ghoul",undead:true,creatureType:"Undead",position:{x:8,y:2}});
  const living=makeCombatant({...base,id:"living",name:"Living",position:{x:9,y:2}});
  const state=startCombat({rulesVersion:"tactics-v2",seed:13,party:[caster],monsters:[sk,lich,living],map:{width:14,height:10,walls:[]},endPolicy:"manual-gm"});
  state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
  state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
  const entries=state.combatants.find(c=>c.id===caster.id)!.preparedEntries!.filter(e=>e.spellId==="hide-from-undead");
  return {state,entries,casterId:caster.id};
}
function cast(f:ReturnType<typeof fixture>) {
  return beginVerifiedHideWardSelfCast(f.state,{actorId:f.casterId,entryId:f.entries[1]!.entryId,castId:"self-one",authorizedHost:true,nowMs:1000});
}
test("self pilot debits exact slot and standard, doesn't spend another; ward persisted after JSON",()=>{
  const f=fixture(); const next=cast(f); const c=next.combatants.find(c=>c.id===f.casterId)!;
  expect(c.usedStandard).toBe(true);
  expect(c.preparedEntries!.find(e=>e.entryId===f.entries[1]!.entryId)?.spent).toBe(true);
  expect(c.preparedEntries!.find(e=>e.entryId===f.entries[0]!.entryId)?.spent).toBe(false);
  expect(c.activeEffects?.find(e=>e.effectSpecId===HIDE_WARD_EFFECT)).toMatchObject({remainingSeconds:7800});
  expect(hideWardBlocksObserver(JSON.parse(JSON.stringify(next)),"secret-skeleton",c.id)).toBe(true);
  expect(hideWardBlocksObserver(next,"living",c.id)).toBe(false);
  expect(()=>cast({...f,state:next})).toThrow();
});
test("NPC intelligent save one private P3 request, no blocker, projection strips hidden IDs",()=>{
  const f=fixture(), next=cast(f);
  const req=next.interactiveRolls!.pending.find(r=>r.subkind==="hide-ward-will");
  expect(req).toMatchObject({actorId:"secret-lich",visibility:"gm-only",blocksTurnProgression:false});
  const c=next.combatants.find(c=>c.id===f.casterId)!;
  expect(JSON.stringify(sanitizeActiveEffectsForViewer(c.activeEffects,{viewerRole:"player",isOwner:true}))).not.toContain("hideWardPrivate");
  expect(hideWardBlocksObserver(next,"secret-lich",c.id)).toBe(true);
  expect(next.interactiveRolls!.pending.filter(r=>r.subkind==="hide-ward-will")).toHaveLength(1);
  const publicBefore=projectInteractiveRollsForViewer(f.state.interactiveRolls,{viewerRole:"player",viewerUserId:"owner"});
  expect(projectInteractiveRollsForViewer(next.interactiveRolls,{viewerRole:"player",viewerUserId:"owner"})).toEqual(publicBefore);
  const resolved=applyAction(next,{type:"resolve-roll",actorId:"secret-lich",rollRequestId:req!.id},
    {rollResolutionSource:"manual",rollResolvedByUserId:"gm",nowMs:1100});
  const effect=resolved.combatants.find(c=>c.id===f.casterId)!.activeEffects!.find(e=>e.effectSpecId===HIDE_WARD_EFFECT)!;
  expect(["pass","fail"]).toContain(effect.hideWardPrivate!.ward.observerWill["secret-lich"]);
  expect(resolved.interactiveRolls!.pending.some(r=>r.subkind==="hide-ward-will")).toBe(false);
  expect(hideWardBlocksObserver(resolved,"secret-lich",f.casterId)).toBe(effect.hideWardPrivate!.ward.observerWill["secret-lich"]==="fail");
  expect(JSON.stringify(resolved.log)).not.toContain("Vontade superada");
  expect(JSON.stringify(resolved.log)).not.toContain("Não percebe a proteção");
  expect(projectInteractiveRollsForViewer(resolved.interactiveRolls,{viewerRole:"player",viewerUserId:"owner"})).toEqual(publicBefore);
  expect(projectInteractiveRollsForViewer(resolved.interactiveRolls,{viewerRole:"gm"})?.recentResolved).toHaveLength(1);
});
test("mindless hidden even Fog OFF, living enemy still sees, legal targets filtered",()=>{
  const f=fixture(), next=cast(f);
  const sk=next.combatants.find(c=>c.id==="secret-skeleton")!, living=next.combatants.find(c=>c.id==="living")!;
  expect(resolveAiVisibleEnemyIds(next,sk,null)?.has(f.casterId)).toBe(false);
  const fog=createInitialSessionVisionState({enabled:true,mode:"individual",ambientLight:"bright"});
  expect(resolveAiVisibleEnemyIds(next,sk,fog)?.has(f.casterId)).toBe(false);
  expect(resolveAiVisibleEnemyIds(next,living,null)).toBeNull();
  const mixed=computeHiddenEnemyIdsForTeam(next,"monsters");
  expect(mixed.has(f.casterId)).toBe(false);
  next.combatants=next.combatants.filter(c=>c.id!=="living");
  expect(computeHiddenEnemyIdsForTeam(next,"monsters").has(f.casterId)).toBe(true);
});
test("ward expires game clock or breaks only recipient cast; unauthorized/focus missing denied",()=>{
  const f=fixture(), next=cast(f), c=next.combatants.find(c=>c.id===f.casterId)!;
  expect(tickActiveEffectsGameTime(c.activeEffects!,7800).next.some(e=>e.effectSpecId===HIDE_WARD_EFFECT)).toBe(false);
  breakHideWardForActor(next,c); expect(hideWardBlocksObserver(next,"secret-skeleton",c.id)).toBe(false);
  expect(next.interactiveRolls!.pending.some(r=>r.subkind==="hide-ward-will")).toBe(false);
  const no=fixture(); no.state.combatants.find(c=>c.id===no.casterId)!.turnUndeadHasHolySymbol=false;
  expect(()=>cast(no)).toThrow();
  expect(()=>beginVerifiedHideWardSelfCast(f.state,{actorId:f.casterId,entryId:f.entries[0]!.entryId,castId:"x",authorizedHost:false,nowMs:1000})).toThrow();
});

test("legal direct attack from ward recipient ends effect; undead targeting by id denied",()=>{
  const f=fixture(), next=cast(f);
  const caster=next.combatants.find(c=>c.id===f.casterId)!;
  const sk=next.combatants.find(c=>c.id==="secret-skeleton")!;
  sk.position={x:3,y:2};
  sk.attacks=[{id:"claw",name:"Garra",kind:"natural",damage:"1d4",damageType:"slashing",attackBonus:0,damageBonus:0,reachFeet:5,rangeIncrement:0,critRange:20,critMultiplier:2}];
  next.turnIndex=next.initiative.findIndex(i=>i.id===sk.id);
  expect(getLegalActions(next,sk.id).some(a=>a.type==="attack"&&a.targetId===caster.id)).toBe(false);
  expect(()=>applyAction(next,{type:"attack",actorId:sk.id,targetId:caster.id,attackId:"claw"})).toThrow();
  next.turnIndex=next.initiative.findIndex(i=>i.id===caster.id); caster.usedStandard=false;
  const attack=getLegalActions(next,caster.id).find(a=>a.type==="attack"&&a.targetId===sk.id);
  expect(attack).toBeDefined();
  const after=applyAction(next,attack!);
  expect(after.combatants.find(c=>c.id===caster.id)?.activeEffects?.some(e=>e.effectSpecId===HIDE_WARD_EFFECT)).toBe(false);
});

test("AMF suppresses ward without deleting/resetting clock; known undead remains hidden again outside",()=>{
  const f=fixture(), next=cast(f), c=next.combatants.find(c=>c.id===f.casterId)!;
  const field=next.combatants.find(c=>c.id==="living")!;
  field.position={x:3,y:2};
  field.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,remainingRounds:5,conditions:[],antimagicFieldRadiusFeet:10}];
  expect(hideWardBlocksObserver(next,"secret-skeleton",c.id)).toBe(false);
  expect(c.activeEffects?.find(e=>e.effectSpecId===HIDE_WARD_EFFECT)?.remainingSeconds).toBe(7800);
  field.position={x:13,y:9};
  expect(hideWardBlocksObserver(next,"secret-skeleton",c.id)).toBe(true);
});

function readyCaster(f:ReturnType<typeof fixture>, next:ReturnType<typeof cast>) {
  const c=next.combatants.find(c=>c.id===f.casterId)!;
  c.usedStandard=false; c.usedMove=false; c.usedFullRound=false;
  return c;
}
function protectedByWard(state:ReturnType<typeof cast>,id:string) {
  return state.combatants.find(c=>c.id===id)?.activeEffects?.some(e=>e.effectSpecId===HIDE_WARD_EFFECT) ?? false;
}
test("turn undead and attempted grapple break ward; nonoffensive defense and healing potion preserve it",()=>{
  const f=fixture(), next=cast(f), c=readyCaster(f,next);
  c.consumables=["potion-cure-light"]; c.hp-=5; c.turnUndeadLevel=13; c.turnUndeadMode="turn"; c.turnUndeadRemaining=3;
  const potion=getLegalActions(next,c.id).find(a=>a.type==="use-item"&&a.itemId==="potion-cure-light");
  expect(potion).toBeDefined(); expect(protectedByWard(applyAction(next,potion!),c.id)).toBe(true);
  const defense=getLegalActions(next,c.id).find(a=>a.type==="total-defense");
  expect(defense).toBeDefined(); expect(protectedByWard(applyAction(next,defense!),c.id)).toBe(true);
  const turn=getLegalActions(next,c.id).find(a=>a.type==="turn-undead");
  expect(turn).toBeDefined(); expect(protectedByWard(applyAction(next,turn!),c.id)).toBe(false);
  next.combatants.find(a=>a.id==="secret-skeleton")!.position={x:3,y:2};
  const grapple=getLegalActions(next,c.id).find(a=>a.type==="grapple-start"&&a.targetId==="secret-skeleton");
  expect(grapple).toBeDefined(); expect(protectedByWard(applyAction(next,grapple!),c.id)).toBe(false);
});
test("offensive prepared spell ends before RM pending is resolved",()=>{
  const f=fixture(), next=cast(f), c=readyCaster(f,next);
  const target=next.combatants.find(a=>a.id==="living")!; target.spellResistance=100;
  const castAction=getLegalActions(next,c.id).find(a=>a.type==="cast"&&a.spellId==="searing-light"&&a.targetId===target.id);
  expect(castAction).toBeDefined();
  const after=applyAction(next,castAction!,{nowMs:1100});
  expect(protectedByWard(after,c.id)).toBe(false);
  expect(after.interactiveRolls!.pending.some(r=>r.visibility!=="gm-only")).toBe(true);
});

test("point area attempt breaks protection both in empty area and with unseen creature",()=>{
  for(const occupied of [false,true]){
    const f=fixture(), next=cast(f), c=readyCaster(f,next);
    const foe=next.combatants.find(a=>a.id==="secret-skeleton")!;
    if(occupied) foe.position={x:5,y:6};
    const entry=c.preparedEntries!.find(e=>e.spellId==="flame-strike")!;
    const action={type:"cast" as const,actorId:c.id,spellId:"flame-strike",preparedEntryId:entry.entryId,destination:{x:5,y:6}};
    const after=applyAction(next,action,{nowMs:1100});
    expect(protectedByWard(after,c.id)).toBe(false);
  }
});

test("duplicated group effects share a single sealed Will outcome and break whole group",()=>{
  const f=fixture(), next=cast(f), c=readyCaster(f,next);
  const member=makeCombatant({id:"ally",team:"party",kind:"pc",name:"Ally",hp:30,position:{x:3,y:2},bab:1,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
  const effect=c.activeEffects!.find(e=>e.effectSpecId===HIDE_WARD_EFFECT)!;
  effect.hideWardPrivate!.ward={...effect.hideWardPrivate!.ward,plan:{...effect.hideWardPrivate!.ward.plan,recipientIds:[c.id,member.id]}};
  member.activeEffects=[structuredClone(effect)]; next.combatants.push(member);
  const req=next.interactiveRolls!.pending.find(r=>r.subkind==="hide-ward-will")!;
  const after=applyAction(next,{type:"resolve-roll",actorId:"secret-lich",rollRequestId:req.id},{rollResolutionSource:"manual",rollResolvedByUserId:"gm",nowMs:1100});
  const a=after.combatants.find(a=>a.id===c.id)!, b=after.combatants.find(a=>a.id===member.id)!;
  expect(a.activeEffects![0]!.hideWardPrivate!.ward.observerWill).toEqual(b.activeEffects![0]!.hideWardPrivate!.ward.observerWill);
  expect(hideWardBlocksObserver(after,"secret-lich",a.id)).toBe(hideWardBlocksObserver(after,"secret-lich",b.id));
  breakHideWardForActor(after,b);
  expect(protectedByWard(after,a.id)).toBe(false); expect(protectedByWard(after,b.id)).toBe(false);
});


test("undead Whirlwind anchored to visible ally never sweeps a warded identity",()=>{
  const f=fixture(), next=cast(f), c=readyCaster(f,next);
  const visible=makeCombatant({id:"visible",team:"party",kind:"pc",name:"Visible",hp:30,position:{x:3,y:3},bab:1,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
  next.combatants.push(visible); next.initiative.push({id:visible.id,total:1,dex:10});
  const sk=next.combatants.find(a=>a.id==="secret-skeleton")!; sk.position={x:3,y:2};
  sk.feats=["whirlwind-attack"]; sk.attacks=[{id:"claw",name:"Garra",kind:"natural",damage:"1d4",damageType:"slashing",attackBonus:0,damageBonus:0,reachFeet:5,rangeIncrement:0,critRange:20,critMultiplier:2}];
  next.turnIndex=next.initiative.findIndex(i=>i.id===sk.id);
  const whirlwind=getLegalActions(next,sk.id).find(a=>a.type==="full-attack"&&a.style==="whirlwind"&&a.targetId===visible.id);
  expect(whirlwind).toBeDefined();
  const after=applyAction(next,whirlwind!);
  expect(after.log.slice(next.log.length).some(e=>e.targetId===c.id)).toBe(false);
  expect(protectedByWard(after,c.id)).toBe(true);
});
