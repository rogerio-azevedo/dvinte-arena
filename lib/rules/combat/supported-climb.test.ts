import { describe, expect, it } from "vitest";
import { VERTICAL_HANDHOLD_ARENA_MAP, VERTICAL_LONG_JUMP_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { evaluateMonsterActions } from "@/lib/ai/tactics";
import { combatantFromBuild } from "@/lib/game/build-character";
import { defaultHandholdDemoParty, startTacticalScenarioCombat } from "@/lib/game/arena-session";
import { hasTwoClimbingHands, validateTerrainLayout } from "../terrain";
import type { Combatant, CombatState } from "../types";
import { makeCombatant } from "./factory";
import { applyAction, currentActor, getLegalActions, replayCombat, startCombat } from "./engine";

const origin = {x:10,y:5}, ledge = {x:11,y:5}, top = {x:12,y:5};
const hero=(overrides:Partial<Combatant>={})=>({
  ...makeCombatant({id:"pc",name:"Escalador",team:"party",position:origin,hp:40,bab:3,speed:30,
    abilities:{str:14,dex:14,con:14,int:10,wis:10,cha:10},climb:100,attacks:[]}), initiativeBonus:100,...overrides,
});
const foe=(position={x:9,y:8})=>({
  ...makeCombatant({id:"foe",name:"Oponente",team:"monsters",position,hp:20,bab:1,
    abilities:{str:12,dex:10,con:12,int:10,wis:10,cha:10},attacks:[{
       id:"dagger",name:"Adaga",kind:"melee",damage:"1d6",damageType:"piercing",critRange:19,critMultiplier:2,
       rangeIncrement:0,reachFeet:5,attackBonus:2,damageBonus:0,
    }]}),initiativeBonus:-100,
});
function fixture(pc=hero(),enemy=foe(),map=VERTICAL_HANDHOLD_ARENA_MAP){
 const input={seed:9,party:[pc],monsters:[enemy],map,rulesVersion:"tactics-v2" as const};
 return {input,state:startCombat(input)};
}
const actor=(s:CombatState)=>s.combatants.find(c=>c.id==="pc")!;
const action=(s:CombatState,edgeId="handhold-up-1",accelerated=false)=>getLegalActions(s,"pc").find(a=>a.type==="climb"&&a.edgeId===edgeId&&Boolean(a.accelerated)===accelerated);

describe("Escalada com apoios e patamares reais",()=>{
 it("autoriza apenas novas faces e comprova mãos livres na ficha",()=>{
   expect(validateTerrainLayout(VERTICAL_HANDHOLD_ARENA_MAP)).toEqual([]);
   expect(action(fixture(undefined,undefined,VERTICAL_LONG_JUMP_ARENA_MAP).state)).toBeUndefined();
   const build = { ...defaultHandholdDemoParty()[0]!, id: "pc" };
   const actual={...combatantFromBuild(build,origin),initiativeBonus:100};
   expect(hasTwoClimbingHands(actual)).toBe(true);
   expect(action(fixture(actual).state)).toBeDefined();
   for(const blocked of [hero({weaponItemId:"longsword"}),hero({weaponItemId:"unarmed-strike",shieldItemId:"heavy-steel"}),hero({shieldBonus:2}),hero({drawnRestraint:"rope"}),hero({size:"large"}),hero({canClimb:false})]){
     expect(hasTwoClimbingHands(blocked)).toBe(false);
     expect(action(fixture(blocked).state)).toBeUndefined();
   }
   expect(hasTwoClimbingHands(hero({shieldBonus:4,spellShieldBonus:4}))).toBe(true);
   const own = { ...build, id: "owned-real", weaponId: "longsword" };
   const before = structuredClone(own);
   const demo = startTacticalScenarioCombat({ scenarioId: "vertical-climb-practice", builds: [own], seed: 7, autoMonsters: false });
   expect(demo.combat.combatants.some(c => c.id === "owned-real")).toBe(false);
   const trainee = demo.combat.combatants.find(c => c.id === "handhold-demo")!;
   expect(trainee.position).toEqual(origin);
   expect(hasTwoClimbingHands(trainee)).toBe(true);
   expect(trainee.attacks[0]?.unarmed).toBe(true);
   expect(own).toEqual(before);
 });
 it("normal 20 pés, acelerada 10 pés (-5), sem consumir resto do deslocamento",()=>{
   const {input,state}=fixture();
   const normal=action(state)!;
   const after=applyAction(state,normal);
   expect(actor(after).position).toEqual(ledge);
   expect(actor(after).movedFeet).toBe(20);
   expect(actor(after).usedStandard).toBe(false);
   expect(action(after,"handhold-up-2")).toBeUndefined(); // não cruza duas ações com um único teste
   const accelerated=action(after,"handhold-up-2",true)!;
   const afterFast=applyAction(after,accelerated);
   expect(actor(afterFast).position).toEqual(top);
   expect(actor(afterFast).movedFeet).toBe(30);
   expect(actor(afterFast).usedStandard).toBe(false);
   expect(afterFast.log.filter(e=>e.type==="climb")).toHaveLength(2);
   expect(afterFast.log.findLast(e=>e.type==="climb")?.bonus).toBe(95);
   expect(replayCombat({...input,actions:[normal,accelerated]})).toEqual(afterFast);
   expect(actor(state).position).toEqual(origin);
   const fast=applyAction(state,action(state,"handhold-up-1",true)!);
   expect(actor(fast).movedFeet).toBe(10);
 });
 it("10 pés reais custa 40 normal ou 20 acelerado, falha grave cai da altura já alcançada",()=>{
   const {state}=fixture(hero({position:top,climb:-100,damageReduction:100}));
   expect(action(state,"handhold-down-south")).toBeUndefined();
   const a=action(state,"handhold-down-south",true)!;
   const after=applyAction(state,a);
   expect(actor(after).position).toEqual({x:12,y:6});
   expect(actor(after).movedFeet).toBe(20);
   expect(actor(after).conditions).toContain("prone");
   const fall=after.log.find(e=>e.type==="fall")!;
   expect(fall.dice).toHaveLength(1);expect(fall.dealt).toBe(fall.total);expect(actor(after).hp).toBe(40-fall.dealt!);
   const feather=fixture(hero({position:top,climb:-100,activeEffects:[{
     id:"ff",effectSpecId:"spell:feather-fall",featherFall:true,appliedRound:1,conditions:[],remainingRounds:10,
   }]})).state;
   const safe=applyAction(feather,action(feather,"handhold-down-south",true)!);
   expect(actor(safe).position).toEqual({x:12,y:6});expect(actor(safe).hp).toBe(40);
   expect(safe.log.some(e=>e.type==="fall")).toBe(false);
 });
 it("rejeita ocupação, teto, IA e custo insuficiente, e conserva legado",()=>{
   expect(action(fixture(undefined,foe(ledge)).state)).toBeUndefined();
   const low=structuredClone(VERTICAL_HANDHOLD_ARENA_MAP);
   low.terrainLayout!.ceilings=[{cell:"10,5",ceilingFeet:5}];
   expect(action(fixture(undefined,undefined,low).state)).toBeUndefined();
   const state=fixture(hero({speed:10})).state;
   expect(action(state)).toBeUndefined();expect(action(state,"handhold-up-1",true)).toBeDefined();
   expect(evaluateMonsterActions(state).candidates.some(c=>c.action.edgeId==="handhold-up-1")).toBe(false);
   expect(()=>applyAction(state,action(state,"handhold-up-1",true)!,{aiAuto:true})).toThrow();
   const invalid=structuredClone(VERTICAL_HANDHOLD_ARENA_MAP);
   invalid.terrainLayout!.transitions.find(e=>e.id==="handhold-up-1")!.traverseFeet=1;
   expect(validateTerrainLayout(invalid).length).toBeGreaterThan(0);
   const legacy=fixture(hero({position:{x:4,y:6},weaponItemId:"longsword"}),undefined,VERTICAL_LONG_JUMP_ARENA_MAP).state;
   expect(getLegalActions(legacy,"pc").some(a=>a.type==="climb"&&a.edgeId==="crate-w-up-west")).toBe(true);
 });
 it("AoO na origem resolve antes e revalida face ocupada, sem dado ou deslocamento forjado",()=>{
   const {state}=fixture(undefined,foe({x:9,y:5}));
   const enemy=state.combatants.find(c=>c.id==="foe")!;
   enemy.flatFooted=false;enemy.conditions=enemy.conditions.filter(c=>c!=="flat-footed");enemy.aooRemaining=1;
   const opts={aooMode:"prompt" as const,shouldPromptAoo:()=>true};
   const pending=applyAction(state,action(state)!,opts);
   expect(pending.pendingAoo).toBeDefined();expect(actor(pending).position).toEqual(origin);
   expect(pending.log.some(e=>e.type==="climb")).toBe(false);
   const occupied=structuredClone(pending);occupied.combatants.find(c=>c.id==="foe")!.position=ledge;
   const continued=applyAction(occupied,{type:"decline-aoo",actorId:enemy.id,targetId:"pc"},opts);
   expect(actor(continued).position).toEqual(origin);expect(actor(continued).movedFeet).toBe(20);
   expect(continued.log.some(e=>e.type==="climb")).toBe(false);
 });
 it("salva e recarrega posição real entre patamares, com combate normal disponível",()=>{
   const {state}=fixture();
   const first=applyAction(state,action(state)!);
   const persisted=JSON.parse(JSON.stringify(first)) as CombatState;
   expect(currentActor(persisted).position).toEqual(ledge);
   expect(action(persisted,"handhold-up-2",true)).toBeDefined();
 });
});
