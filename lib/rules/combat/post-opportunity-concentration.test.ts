import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,getLegalActions,startCombat} from "./engine";
import {makeCombatant} from "./factory";
import {createInteractiveRollsState} from "../interactive-rolls/core";
import {projectInteractiveRollsForViewer} from "../interactive-rolls/projection";
import type {CombatState,CombatAction,CharacterBuild} from "../types";

function fixture(kind:"normal"|"cure"|"inflict",bonus:number,essence=true){
 const wizard=kind==="normal";
 const b:CharacterBuild={...generateCharacter({classId:wizard?"wizard":"cleric",level:5,seed:701,raceId:"human"}),id:"caster",ownerId:"owner",name:"Conjurador sintético",alignment:(kind==="inflict"?"NM":"NB") as "NM"|"NB",deityId:kind==="inflict"?"cause":"pelor",domains:["domain:sun","domain:healing"],baseScores:{str:14,dex:14,con:14,int:20,wis:20,cha:14},spells:[],grimoire:{preparedSpells:wizard?{"wizard:1":["magic-missile","magic-missile"]}:{"cleric:1":["bless","bless"],"cleric:2":["bulls-strength"]},revision:1}};
 const caster=combatantFromBuild(b,{x:2,y:2});caster.hp=caster.maxHp=1000;caster.concentration=bonus;caster.saves={fort:-20,ref:-20,will:-20};caster.bab=20;
 const foe=makeCombatant({id:"foe",name:"Bruxo NPC",team:"monsters",kind:"monster",position:{x:3,y:2},hp:1000,bab:20,abilities:{str:14,dex:14,con:14,int:14,wis:14,cha:20},attacks:[{id:"sword",name:"Espada",kind:"melee",damage:"1d6",damageType:"slashing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:100,damageBonus:0}]});
 foe.warlockClassLevel=10;foe.effectiveInvokingLevel=10;foe.invocationCasterLevel=10;foe.warlockInvocations=["eldritch-glaive","hellrime-blast"];foe.eldritchBlastDice=6;foe.eldritchGlaiveActive={reachFeet:10,...(essence?{essenceId:"hellrime-blast"}:{})};
 const ally=makeCombatant({id:"ally",name:"Aliado",team:"party",kind:"pc",position:{x:2,y:3},hp:100,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});ally.hp=20;
 const state=startCombat({seed:7,party:[caster,ally],monsters:[foe],map:{width:10,height:8,walls:[]}});state.turnIndex=state.initiative.findIndex(i=>i.id==="caster");state.interactiveRolls=createInteractiveRollsState({enabled:true},"combat");const a=unit(state,"caster"),r=unit(state,"foe");r.flatFooted=false;r.aooRemaining=1;r.eldritchGlaiveActive={reachFeet:10,...(essence?{essenceId:"hellrime-blast"}:{})};
 const entry=a.preparedEntries!.find(e=>e.spellId===(wizard?"magic-missile":"bulls-strength")&&!e.spent)!;expect(entry).toBeTruthy();const type=wizard?"cast":kind==="cure"?"convert-cleric-cure":"convert-cleric-inflict",spellId=wizard?"magic-missile":kind==="cure"?"cure-light-wounds":"inflict-light-wounds",targetId=kind==="cure"?"ally":"foe";
 const action=getLegalActions(state,a.id).find(x=>x.type===type&&x.spellId===spellId&&x.targetId===targetId&&(wizard?!x.preparedEntryId||x.preparedEntryId===entry.entryId:x.preparedEntryId===entry.entryId)&&!x.defensive)!;expect(action).toBeTruthy();return {state,entry,action:{...action,preparedEntryId:entry.entryId}};
}
function unit(s:CombatState,id:string){return s.combatants.find(c=>c.id===id)!;}
function settledEssence(s:CombatState,action:CombatAction){const paused=applyAction(s,action,{aooMode:"auto",nowMs:1000}),save=paused.interactiveRolls!.pending.find(r=>r.continuation.kind==="warlock-essence-save")!;expect(save).toBeTruthy();expect(save.continuation).toMatchObject({aooResume:{pending:{warlockEssencePauseAllowed:true,interrupted:{type:action.type}}}});return applyAction(paused,{type:"resolve-roll",actorId:"caster",rollRequestId:save.id},{nowMs:save.availableAtMs});}

describe("P3 concentration after opportunity damage: exact prepared occurrence",()=>{
 test.each(["normal","cure","inflict"] as const)("%s success waits for two separate player rolls then spends the original occurrence exactly once",kind=>{
  const {state,entry,action}=fixture(kind,100);const before=unit(state,"caster").preparedEntries!.filter(e=>!e.spent).length;
  const awaiting=settledEssence(state,action),req=awaiting.interactiveRolls!.pending.find(r=>r.kind==="concentration")!;
  expect(req.continuation).toMatchObject({kind:"combat-action-check",checkType:"post-aoo-prepared-concentration",preparedEntryId:entry.entryId,effectiveSpellLevel:1});expect(req.dc).toBe(10+1000-unit(awaiting,"caster").hp+1);
  expect(projectInteractiveRollsForViewer(awaiting.interactiveRolls,{viewerRole:"player",viewerUserId:"spectator"})?.pending[0]?.continuation).toEqual({kind:"combat-action-check"});
  expect(unit(awaiting,"caster").preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(false);expect(unit(awaiting,"caster").usedStandard).toBe(false);
  const click={type:"resolve-roll",actorId:"caster",rollRequestId:req.id} as const;
  const next=applyAction(JSON.parse(JSON.stringify(awaiting)),click,{nowMs:req.availableAtMs});
  expect(unit(next,"caster").preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);expect(unit(next,"caster").preparedEntries!.filter(e=>!e.spent).length).toBe(before-1);expect(unit(next,"caster").usedStandard).toBe(true);expect(next.log.filter(e=>e.type==="concentration"&&e.actorId==="caster")).toHaveLength(1);
  if(kind==="normal")expect(unit(next,"foe").hp).toBeLessThan(1000);if(kind==="cure")expect(unit(next,"ally").hp).toBeGreaterThan(20);
  const replay=applyAction(next,click,{nowMs:req.availableAtMs});expect(replay.rngState).toBe(next.rngState);expect(unit(replay,"caster").preparedEntries!.filter(e=>!e.spent).length).toBe(before-1);
 });
 test("damage entirely absorbed by temporary HP still prompts concentration at the correct DC",()=>{
  const {state,entry,action}=fixture("normal",100);unit(state,"caster").tempHp=1000;
  const awaiting=settledEssence(state,action),req=awaiting.interactiveRolls!.pending.find(r=>r.kind==="concentration")!;
  expect(unit(awaiting,"caster").hp).toBe(1000);expect(unit(awaiting,"caster").tempHp).toBeLessThan(1000);
  expect(req.dc).toBe(11+1000-unit(awaiting,"caster").tempHp!);
  expect(unit(awaiting,"caster").preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(false);
 });
 test.each(["normal","cure","inflict"] as const)("%s failed concentration pays exact occurrence without effect, including timeout",kind=>{
  const {state,entry,action}=fixture(kind,-100);const before=unit(state,"caster").preparedEntries!.filter(e=>!e.spent).length,awaiting=settledEssence(state,action),req=awaiting.interactiveRolls!.pending.find(r=>r.kind==="concentration")!;
  const next=applyAction(awaiting,{type:"resolve-roll",actorId:"caster",rollRequestId:req.id},{nowMs:req.deadlineAtMs!,rollResolutionSource:"timeout"});expect(next.interactiveRolls!.recentResolved.find(r=>r.id===req.id)?.resolutionSource).toBe("timeout");
  expect(unit(next,"caster").preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);expect(unit(next,"caster").preparedEntries!.filter(e=>!e.spent).length).toBe(before-1);expect(unit(next,"caster").usedStandard).toBe(true);expect(unit(next,"foe").hp).toBe(1000);expect(unit(next,"ally").hp).toBe(20);
 });
 test.each(["cure","inflict"] as const)("declined manual AoO, %s conversion resumes without a concentration check or second slot",kind=>{
  const {state,entry,action}=fixture(kind,100,false);const paused=applyAction(state,action,{aooMode:"prompt",shouldPromptAoo:()=>true});expect(paused.pendingAoo).toBeTruthy();const next=applyAction(paused,{type:"decline-aoo",actorId:"foe"});expect(unit(next,"caster").preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);expect(unit(next,"caster").usedStandard).toBe(true);expect(next.interactiveRolls!.pending.some(r=>r.kind==="concentration")).toBe(false);expect(next.log.some(e=>e.type==="concentration")).toBe(false);
 });
});
