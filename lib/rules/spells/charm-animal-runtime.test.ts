import {expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild,hasArenaSpellList,validateBuild} from "@/lib/game/build-character";
import {makeCombatant} from "../combat/factory";
import {applyAction,getLegalActions,startCombat} from "../combat/engine";
import {createInteractiveRollsState} from "../interactive-rolls/core";
import {restoreRng,rollD20} from "../dice";
import {getActiveMentalInfluenceEffect} from "./p2-rules";
import {evaluateMonsterActions} from "@/lib/ai/tactics";
import {resolveCompendiumEntry} from "@/lib/data/compendium/query";
import {isSpellRuntimeExecutable} from "./runtime-contract";
import type {CombatState} from "../types";
const id="charm-animal",casterId="druid",animalId="wolf";
const get=(s:CombatState,id:string)=>s.combatants.find(c=>c.id===id)!;
function seedFor(faces:number[]){for(let i=1;i<250000;i++){const rng=restoreRng(i);if(faces.every(face=>rollD20(rng)===face))return i;}throw Error("QA seed not found");}
function fixture(sr=0){
 const caster=combatantFromBuild({...generateCharacter({classId:"druid",level:8,raceId:"human",seed:802}),id:casterId,name:"QA Druida",ownerId:"qa-owner",baseScores:{str:12,dex:12,con:14,int:12,wis:22,cha:14},spells:[],grimoire:{revision:1,preparedSpells:{"druid:1":[id,id]},domainPreparedSpells:{}}},{x:2,y:2});
 const animal=makeCombatant({id:animalId,name:"QA Lobo",team:"monsters",kind:"monster",creatureType:"Animal",position:{x:5,y:2},hp:45,bab:3,abilities:{str:14,dex:12,con:12,int:2,wis:10,cha:6},attacks:[{id:"bite",name:"Mordida",kind:"natural",damage:"1d6",damageType:"piercing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:0,damageBonus:0}],spellResistance:sr});
 const ally=makeCombatant({id:"ally",name:"QA Aliado",team:"party",kind:"pc",position:{x:6,y:2},hp:60,bab:6,abilities:{str:14,dex:12,con:12,int:10,wis:10,cha:10},attacks:[{id:"sword",name:"Espada",kind:"melee",damage:"1d8",damageType:"slashing",critRange:19,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:0,damageBonus:0}]});
 const state=startCombat({seed:802,party:[caster,ally],monsters:[animal],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);state.interactiveRolls=createInteractiveRollsState({enabled:true,nowMs:1000},"combat");state.interactiveRolls.gmUnitControl={[animalId]:"gm"};
 const entries=get(state,casterId).preparedEntries!.filter(e=>e.spellId===id);expect(entries).toHaveLength(2);
 return {state,entries,action:{type:"cast" as const,actorId:casterId,targetId:animalId,spellId:id,preparedEntryId:entries[1]!.entryId}};
}
test("real Charm Animal Druid exact C1, SR P3 then NPC GM Will, no pre-RNG, friendship and break",()=>{
 expect(isSpellRuntimeExecutable(id)).toBe(true);expect(resolveCompendiumEntry(id,"spell")).toMatchObject({support:"reference",levelsByList:{druid:1,ranger:1}});
 const f=fixture(18);f.state.rngState=seedFor([20,1]);const seed=f.state.rngState;
 let s=applyAction(f.state,f.action,{nowMs:1000});expect(s.rngState).toBe(seed);expect(s.interactiveRolls!.pending).toHaveLength(1);
 const sr=s.interactiveRolls!.pending[0]!;expect(sr.kind).toBe("spell-resistance");expect(sr.actorId).toBe(casterId);
 expect(get(s,casterId).preparedEntries!.filter(e=>e.spellId===id&&e.spent).map(e=>e.entryId)).toEqual([f.entries[1]!.entryId]);expect(getActiveMentalInfluenceEffect(s,get(s,animalId))).toBeNull();
 s=applyAction(JSON.parse(JSON.stringify(s)),{type:"resolve-roll",actorId:casterId,rollRequestId:sr.id},{nowMs:1200});
 const will=s.interactiveRolls!.pending.find(r=>r.kind==="save")!;expect(will).toBeTruthy();expect(will.actorId).toBe(animalId);expect(will.authorizedController).toBe("gm");expect(will.continuation).toMatchObject({kind:"p2-charm-person-save",spellId:id,gmAuthorizedPcControl:false,threatenedBonus:true});
 expect(will.modifiers.some(m=>m.value===5&&m.label.includes("Enfeitiçar"))).toBe(true);const afterSr=s.rngState;
 s=JSON.parse(JSON.stringify(s));expect(s.rngState).toBe(afterSr);
 s=applyAction(s,{type:"resolve-roll",actorId:animalId,rollRequestId:will.id},{nowMs:1400});
 const a=get(s,animalId);expect(a.team).toBe("monsters");expect(a.ownerId).toBeUndefined();expect(a.activeEffects?.find(e=>e.effectSpecId===`spell:${id}`)).toMatchObject({remainingRounds:4800,mentalInfluence:{kind:"charm",controllerActorId:casterId,requiresGmArbitration:false}});
 expect(getActiveMentalInfluenceEffect(s,a)?.mentalInfluence?.kind).toBe("charm");
 expect(get(s,casterId).preparedEntries!.filter(e=>e.spellId===id&&e.spent).map(e=>e.entryId)).toEqual([f.entries[1]!.entryId]);
 const frozen=structuredClone(s),replayed=applyAction(s,{type:"resolve-roll",actorId:animalId,rollRequestId:will.id},{nowMs:1500});expect(replayed.rngState).toBe(frozen.rngState);expect(replayed.combatants).toEqual(frozen.combatants);expect(replayed.interactiveRolls).toEqual(frozen.interactiveRolls);expect(replayed.log).toEqual(frozen.log);expect(s).toEqual(frozen);
 // Same real effect consumer; protective spell suppresses influence, not the ward ledger.
 a.activeEffects!.push({id:"prot",effectSpecId:"spell:protection-from-evil",appliedRound:s.round,remainingRounds:10,conditions:[],protectionFromEvil:true});expect(getActiveMentalInfluenceEffect(s,a)).toBeNull();
 a.activeEffects=a.activeEffects!.filter(e=>e.id!=="prot");expect(getActiveMentalInfluenceEffect(s,a)?.effectSpecId).toBe(`spell:${id}`);
 s.turnIndex=s.initiative.findIndex(i=>i.id===animalId);expect(evaluateMonsterActions(s).chosen.targetId).not.toBe(casterId);
 s.turnIndex=s.initiative.findIndex(i=>i.id==="ally");s=applyAction(s,{type:"attack",actorId:"ally",targetId:animalId,attackId:"sword"},{nowMs:1600});expect(s.log.some(e=>e.tag==="charm-broken")).toBe(true);expect(getActiveMentalInfluenceEffect(s,get(s,animalId))).toBeNull();
});
test.each(["humanoid","companion","owner","pc"])("Charm Animal denies %s before slot and RNG even with GM opt-in",mode=>{
 const f=fixture(18),a=get(f.state,animalId);if(mode==="humanoid")a.creatureType="Humanoid";if(mode==="owner")a.ownerId="peer";if(mode==="pc")a.kind="pc";if(mode==="companion")a.companionMeta={companionId:"companion",ownerCombatantId:"other",kind:"animal-companion",speciesId:"wolf"};
 expect(getLegalActions(f.state,casterId).some(x=>x.spellId===id&&x.targetId===animalId)).toBe(false);const frozen=structuredClone(f.state);
 expect(()=>applyAction(f.state,f.action,{nowMs:1000,allowGmArbitrationOnPc:true})).toThrow();expect(f.state).toEqual(frozen);
});
test("RM failure stops before Will and no friendship, exact slot only",()=>{
 const f=fixture(100);f.state.rngState=seedFor([1]);let s=applyAction(f.state,f.action,{nowMs:1000});const req=s.interactiveRolls!.pending[0]!;expect(req.kind).toBe("spell-resistance");s=applyAction(s,{type:"resolve-roll",actorId:casterId,rollRequestId:req.id},{nowMs:1200});expect(s.interactiveRolls!.pending).toHaveLength(0);expect(getActiveMentalInfluenceEffect(s,get(s,animalId))).toBeNull();expect(get(s,casterId).preparedEntries!.filter(e=>e.spellId===id&&e.spent)).toHaveLength(1);
});

test("successful Will prevents charm after the exact preparation is spent",()=>{
 const f=fixture(0);f.state.rngState=seedFor([20]);let s=applyAction(f.state,f.action,{nowMs:1000});const will=s.interactiveRolls!.pending[0]!;expect(will.kind).toBe("save");s=applyAction(s,{type:"resolve-roll",actorId:animalId,rollRequestId:will.id},{nowMs:1200});expect(getActiveMentalInfluenceEffect(s,get(s,animalId))).toBeNull();expect(get(s,casterId).preparedEntries!.filter(e=>e.spellId===id&&e.spent).map(e=>e.entryId)).toEqual([f.entries[1]!.entryId]);
});

test("Charm Animal divine list does not activate incomplete legacy Arena suggestions",()=>{
 for(const classId of ["druid","ranger"]){expect(hasArenaSpellList(classId)).toBe(false);for(let level=1;level<=20;level++){const b=generateCharacter({classId,level,seed:17*level});expect(b.spells).toEqual([]);expect(validateBuild(b)).toEqual([]);}}
});
