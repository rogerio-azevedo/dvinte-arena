import { expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "../combat/factory";
import { applyAction, getLegalActions, startCombat } from "../combat/engine";
import { createInteractiveRollsState } from "../interactive-rolls/core";
import { rollDie, restoreRng } from "../dice";
import { advanceConditionClocks } from "../condition-clock";
import { hasCondition, applyActiveEffect } from "../conditions";
import { sanitizeActiveEffectsForViewer } from "../effective-sheet";
import { getSpell, type SpellDef } from "./catalog";
import { powerWordDuration, type SingleConditionSpellId } from "./single-condition-spells";
import type { CombatState } from "../types";

const casterId="synthetic-caster",targetId="synthetic-target";
function fixture(id:SingleConditionSpellId,hp:number,hd:number|undefined=6,interactive=false){
  const build={...generateCharacter({classId:"wizard",level:17,seed:453,raceId:"human"}),id:casterId,ownerId:"caster-owner",baseScores:{str:10,dex:14,con:14,int:24,wis:10,cha:10},
    grimoire:{preparedSpells:{"wizard:2":["daze-monster","daze-monster"],"wizard:7":["power-word-blind","power-word-blind"],"wizard:8":["power-word-stun","power-word-stun"]},domainPreparedSpells:{},revision:1}};
  const caster=combatantFromBuild(build,{x:2,y:2});
  const target=makeCombatant({id:targetId,name:"Synthetic target",team:"monsters",kind:"monster",ownerId:interactive?"target-owner":undefined,hp:250,bab:5,hitDiceCount:hd,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},position:{x:5,y:2}});
  if(interactive)target.kind="pc";
  target.hp=hp;target.hitDiceCount=hd;
  const state=startCombat({seed:453,party:[caster],monsters:[target],map:{width:14,height:10,walls:[]},endPolicy:"manual-gm",rulesVersion:"checks-v3"});
  // Canonical target can have hp well below its maximum; no inference from hp.
  state.combatants.find(c=>c.id===targetId)!.hp=hp;
  state.turnIndex=state.initiative.findIndex(i=>i.id===casterId);
  if(interactive)state.interactiveRolls=createInteractiveRollsState({enabled:true,nowMs:1000},"combat");
  return {state,id};
}
const target=(s:CombatState)=>s.combatants.find(c=>c.id===targetId)!;
const caster=(s:CombatState)=>s.combatants.find(c=>c.id===casterId)!;
function cast(s:CombatState,id:SingleConditionSpellId){
  const e=caster(s).preparedEntries!.filter(e=>e.spellId===id)[1]!;
  const legal=getLegalActions(s,casterId).find(a=>a.spellId===id&&a.targetId===targetId);
  expect(legal).toBeDefined();
  const after=applyAction(s,{...legal!,preparedEntryId:e.entryId},{nowMs:1100});
  expect(caster(after).preparedEntries!.find(x=>x.entryId===e.entryId)?.spent).toBe(true);
  expect(caster(after).preparedEntries!.filter(x=>x.spellId===id)[0]?.spent).toBe(false);
  expect(caster(after).usedStandard).toBe(true);
  return after;
}
const rngFor=(die:number)=>Array.from({length:500},(_,i)=>i+1).find(i=>rollDie(restoreRng(i),20)===die)!;
const ef=(s:CombatState,id:string)=>target(s).activeEffects?.find(e=>e.effectSpecId===`spell:${id}`);

test("PW blind and stun boundaries, rolls ranges, no max HP or temp HP as threshold, no saving throw",()=>{
  for(const [id,hp,min,max] of [["power-word-blind",50,0,0],["power-word-blind",51,20,50],["power-word-blind",100,20,50],["power-word-blind",101,2,5],["power-word-blind",200,2,5],["power-word-stun",50,4,16],["power-word-stun",51,2,8],["power-word-stun",100,2,8],["power-word-stun",101,1,4],["power-word-stun",150,1,4]] as const){
    const {state}=fixture(id,hp);target(state).tempHp=500;
    const next=cast(state,id), effect=ef(next,id)!;
    expect(target(next).hp).toBe(hp);expect(target(next).tempHp).toBe(500);
    expect(effect).toBeDefined();expect(next.log.slice(state.log.length).some(e=>e.type==="save")).toBe(false);
    if(min===0)expect(effect).toMatchObject({durationKind:"permanent",remainingRounds:null});
    else {expect(effect.remainingRounds).toBeGreaterThanOrEqual(min);expect(effect.remainingRounds).toBeLessThanOrEqual(max);expect(effect.conditionClock?.mode).toBe("caster-initiative");}
  }
  for(const [id,hp] of [["power-word-blind",201],["power-word-stun",151]] as const){const {state}=fixture(id,hp);const next=cast(state,id);expect(ef(next,id)).toBeUndefined();expect(next.log.slice(state.log.length).some(e=>e.message.includes("não produz efeito"))).toBe(true);expect(JSON.stringify(next.log.slice(state.log.length))).not.toContain(`\"hp\":${hp}`);}
});

test("pure spell duration boundaries have no random work on permanent/ineffective cases",()=>{
  let n=0;const rng={next:()=>{n++;return 0;},state:()=>0};
  expect(powerWordDuration("power-word-blind",50,rng)).toBeNull();expect(powerWordDuration("power-word-blind",201,rng)).toBeUndefined();expect(n).toBe(0);
  expect(powerWordDuration("power-word-stun",150,rng)).toBe(1);expect(powerWordDuration("power-word-stun",100,rng)).toBe(2);expect(powerWordDuration("power-word-stun",50,rng)).toBe(4);expect(n).toBe(7);
});

test("mind blank, undead/plant and specific stun/blind immunity produce no effect, slot spent",()=>{
  for(const id of ["daze-monster","power-word-blind","power-word-stun"] as const){
    const {state}=fixture(id,40);applyActiveEffect(target(state),{id:"mb",effectSpecId:"spell:mind-blank",appliedRound:1,remainingRounds:100,conditions:[],grantsMindBlank:true});
    expect(ef(cast(state,id),id)).toBeUndefined();
    const plant=fixture(id,40).state;target(plant).creatureType="Plant";expect(ef(cast(plant,id),id)).toBeUndefined();
  }
  const b=fixture("power-word-blind",40).state;target(b).blindnessImmune=true;expect(ef(cast(b,"power-word-blind"),"power-word-blind")).toBeUndefined();
  const st=fixture("power-word-stun",40).state;target(st).creatureType="Elemental";expect(ef(cast(st,"power-word-stun"),"power-word-stun")).toBeUndefined();
});

test("Daze Monster only actual HD, Will natural 1/20, no false target preflight even unknown HD",()=>{
  for(const [hd,natural,affected] of [[6,1,true],[7,1,false],[6,20,false],[undefined,1,false]] as const){
    const {state}=fixture("daze-monster",175,hd);target(state).hitDiceCount=hd;state.rngState=rngFor(natural);
    const next=cast(state,"daze-monster");expect(Boolean(ef(next,"daze-monster"))).toBe(affected);
    if(affected){expect(hasCondition(target(next),"dazed")).toBe(true);expect(ef(next,"daze-monster")).toMatchObject({remainingRounds:1,remainingSeconds:6,conditionClock:{mode:"caster-initiative"}});
      // Next target turn is still dazed, expiration at the caster's next initiative boundary.
      const reload=JSON.parse(JSON.stringify(next)) as CombatState;reload.round++;advanceConditionClocks(reload);expect(hasCondition(target(reload),"dazed")).toBe(false);}
  }
});

test("RM manual resumes without second debit and no fabricated Will in Power Word; Daze Will P3 persists exactly once",()=>{
  const {state}=fixture("power-word-stun",70,6,true);target(state).spellResistance=1;
  let next=cast(state,"power-word-stun");let req=next.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;expect(req).toBeDefined();expect(ef(next,"power-word-stun")).toBeUndefined();
  next=applyAction(JSON.parse(JSON.stringify(next)),{type:"resolve-roll",actorId:casterId,rollRequestId:req.id},{rollResolutionSource:"manual",rollResolvedByUserId:"caster-owner",nowMs:1200});
  expect(ef(next,"power-word-stun")?.conditionClock?.mode).toBe("caster-initiative");expect(next.interactiveRolls!.pending.some(r=>r.kind==="save")).toBe(false);
  expect(caster(next).preparedEntries!.filter(e=>e.spellId==="power-word-stun"&&e.spent)).toHaveLength(1);
  const f=fixture("daze-monster",200,6,true), s=f.state;target(s).spellResistance=1;
  let daze=cast(s,"daze-monster");req=daze.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
  daze=applyAction(daze,{type:"resolve-roll",actorId:casterId,rollRequestId:req.id},{rollResolutionSource:"manual",rollResolvedByUserId:"caster-owner",nowMs:1200});
  const will=daze.interactiveRolls!.pending.find(r=>r.kind==="save")!;expect(will).toBeDefined();expect(will.continuation).not.toHaveProperty("targetHd");expect(ef(daze,"daze-monster")).toBeUndefined();daze.rngState=rngFor(1);
  const settled=applyAction(JSON.parse(JSON.stringify(daze)),{type:"resolve-roll",actorId:targetId,rollRequestId:will.id},{rollResolutionSource:"manual",rollResolvedByUserId:"target-owner",nowMs:1300});
  expect(ef(settled,"daze-monster")?.conditionClock?.mode).toBe("caster-initiative");expect(caster(settled).preparedEntries!.filter(e=>e.spellId==="daze-monster"&&e.spent)).toHaveLength(1);
  const replayed=applyAction(settled,{type:"resolve-roll",actorId:targetId,rollRequestId:will.id},{rollResolutionSource:"manual",rollResolvedByUserId:"target-owner",nowMs:1400});
  expect(target(replayed).activeEffects?.filter(e=>e.effectSpecId==="spell:daze-monster")).toHaveLength(1);
  const projected=sanitizeActiveEffectsForViewer(target(replayed).activeEffects,{viewerRole:"player",isOwner:true,hiddenActorIds:new Set([casterId])});
  expect(projected[0]).not.toHaveProperty("conditionClock");expect(projected[0]).not.toHaveProperty("sourceActorId");
});

test("RM blocked / no fabricated effect, spell definitions retain true lists and components",()=>{
  const {state}=fixture("power-word-blind",60,6,true);target(state).spellResistance=100;let next=cast(state,"power-word-blind");const req=next.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
  next=applyAction(next,{type:"resolve-roll",actorId:casterId,rollRequestId:req.id},{rollResolutionSource:"manual",rollResolvedByUserId:"caster-owner",nowMs:1200});expect(ef(next,"power-word-blind")).toBeUndefined();
  const defs:SpellDef[]=[getSpell("power-word-blind"),getSpell("power-word-stun"),getSpell("daze-monster")];expect(defs[0]).toMatchObject({levelsByList:{wizard:7,sorcerer:7,"domain:war":7},components:{verbal:true,somatic:false,material:false}});expect(defs[1]).toMatchObject({levelsByList:{wizard:8,sorcerer:8,"domain:war":8}});expect(defs[2]).toMatchObject({levelsByList:{wizard:2,sorcerer:2,bard:2},save:"will"});
});


test("invisible or host-unperceived target has no legal direct action and rejected cast spends no slot",()=>{
  for(const id of ["daze-monster","power-word-blind","power-word-stun"] as const){
    const {state}=fixture(id,150);const slot=caster(state).preparedEntries!.find(e=>e.spellId===id)!;
    const action={type:"cast" as const,actorId:casterId,targetId,spellId:id,preparedEntryId:slot.entryId};
    expect(()=>applyAction(state,action,{isTargetDetectable:()=>false})).toThrow();expect(slot.spent).toBe(false);
    applyActiveEffect(target(state),{id:"invis",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:10,conditions:[]});
    expect(getLegalActions(state,casterId).some(a=>a.spellId===id&&a.targetId===targetId)).toBe(false);
    expect(()=>applyAction(state,action)).toThrow();expect(slot.spent).toBe(false);
  }
});


test("Power Word does not require target hearing; AMF on target suppresses incoming effect",()=>{
  const {state}=fixture("power-word-stun",100);target(state).conditions.push("deafened");
  const result=cast(state,"power-word-stun");expect(hasCondition(target(result),"stunned")).toBe(true);
  expect(result.log.slice(state.log.length).some(e=>e.type==="attack"||e.type==="crit")).toBe(false);
  const hidden=fixture("power-word-blind",100).state;target(hidden).position={x:8,y:2};
  applyActiveEffect(target(hidden),{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,remainingRounds:3,conditions:[],antimagicFieldRadiusFeet:10});
  expect(ef(cast(hidden,"power-word-blind"),"power-word-blind")).toBeUndefined();
});
