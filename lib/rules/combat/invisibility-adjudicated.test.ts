import { describe, expect, test } from "vitest";
import { combatConcealmentForAttack } from "@/lib/game/gm-campaign/engine";
import { createInitialSessionVisionState, isCombatantInvisible } from "../vision";
import type { ActiveEffect, CombatState } from "../types";
import { applyAction, currentActor, getLegalActions, startCombat, type ApplyActionOptions } from "./engine";
import { makeCombatant } from "./factory";

const map = { width: 10, height: 8, walls: [] };
function effect(id: string): ActiveEffect {
  return { id, effectSpecId: "spell:" + id, appliedRound: 1, remainingRounds: 10, conditions: [] };
}
function fixture(id = "invisibility", see = false, uncanny = false, seed = 42) {
  const hero = makeCombatant({ id:"hero", name:"Hero", team:"party", position:{x:2,y:2}, hp:80, bab:6,
    kind:"pc", abilities:{str:14,dex:12,con:12,int:18,wis:10,cha:10}, attacks:[{id:"sword", name:"Sword",
      kind:"melee", reachFeet:5, rangeIncrement:0, attackBonus:0, damageBonus:0, damage:"1d8", damageType:"slashing", critRange:20, critMultiplier:2}],
    casterLevel:6, spellcasting:"prepared", spellAbility:"int", spells:[{id:"magic-missile",remaining:1},{id:"shield",remaining:1}] });
  const foe = makeCombatant({ id:"foe", name:"Foe", team:"monsters", position:{x:3,y:2}, hp:100, bab:1,
    abilities:{str:10,dex:18,con:12,int:10,wis:10,cha:10}, armorBonus:4, dodge:1, attacks:[] });
  const state = startCombat({seed, party:[hero], monsters:[foe], map, endPolicy:"manual-gm"});
  const a = state.combatants.find(c=>c.id===hero.id)!; const d = state.combatants.find(c=>c.id===foe.id)!;
  a.activeEffects = id ? [effect(id)] : [];
  d.activeEffects = see ? [effect("see-invisibility")] : [];
  d.flatFooted = false; d.conditions = d.conditions.filter(c=>c!=="flat-footed"); d.uncannyDodge = uncanny;
  state.turnIndex = state.initiative.findIndex(i=>i.id===a.id);
  expect(currentActor(state).id).toBe(a.id);
  const vision = {...createInitialSessionVisionState({enabled:true,mode:"individual",ambientLight:"bright"}),enforceConcealment:true};
  const opts: ApplyActionOptions = { enforceAdjudicatedInvisibility:true,
    getConcealmentPercent:(attacker,target,current)=>combatConcealmentForAttack({combat:current,vision},attacker,target) };
  return {state,opts,vision};
}
function attacks(s:CombatState) { return s.log.filter(e=>e.actorId==="hero"&&e.targetId==="foe"&&(e.type==="hit"||e.type==="miss")&&e.attackId==="sword"); }
function strike(s:CombatState,opts:ApplyActionOptions) {
  const a=getLegalActions(s,"hero").find(a=>a.type==="attack"&&a.targetId==="foe")!;
  expect(a).toBeDefined();
  return applyAction(s,a,opts);
}
function remains(s:CombatState) {return isCombatantInvisible(s.combatants.find(c=>c.id==="hero")!);}
describe("Invisibilidade adjudicada · resolução ofensiva",()=>{
 test("primeiro golpe ganha +2 e nega DES/esquiva; o segundo não: mesmo se o primeiro errar",()=>{
   const missSeed = Array.from({length:80},(_,i)=>i+1).find(seed=>{
     const {state,opts}=fixture("invisibility",false,false,seed);
     return attacks(strike(state,opts))[0]?.type==="miss";
   })!;
   expect(missSeed).toBeDefined();
   const {state,opts}=fixture("invisibility",false,false,missSeed);
   const ordinary=strike(state,opts);
   const first=attacks(ordinary)[0]!;
   expect(first.type).toBe("miss"); expect(first.bonus).toBe(10); expect(first.dc).toBe(14);
   expect(first.modifiers?.some(m=>m.label==="atacante invisível"&&m.value===2)).toBe(true);
   expect(remains(ordinary)).toBe(false);
   const second=strike(ordinary,opts);
   expect(attacks(second)[1]?.dc).toBe(19);
   expect(attacks(second)[1]?.modifiers?.some(m=>m.label==="atacante invisível")).toBe(false);
 });
 test("Maior conserva efeito, Ver o Invisível evita bônus, Esquiva Sobrenatural preserva DES",()=>{
   let f=fixture("invisibility-greater");
   let result=strike(f.state,f.opts); expect(remains(result)).toBe(true);
   result=strike(result,f.opts); expect(attacks(result).every(a=>a.modifiers?.some(m=>m.label==="atacante invisível"))).toBe(true);
   f=fixture("invisibility",true); result=strike(f.state,f.opts);
   expect(attacks(result)[0]?.dc).toBe(19); expect(attacks(result)[0]?.bonus).toBe(8); expect(remains(result)).toBe(false);
   f=fixture("invisibility",false,true); result=strike(f.state,f.opts);
   expect(attacks(result)[0]?.dc).toBe(19); expect(attacks(result)[0]?.bonus).toBe(10);
 });
 test("modo desligado não injeta mecânica parcial nem altera salvamento existente",()=>{
   const {state,opts,vision}=fixture(); vision.mode="off";
   const result=strike(state,{...opts,enforceAdjudicatedInvisibility:false});
   expect(attacks(result)[0]?.dc).toBe(19);expect(attacks(result)[0]?.bonus).toBe(8);expect(remains(result)).toBe(true);
 });
 test("invisível não provoca AoO de quem não o percebe; Ver o Invisível permite reação",()=>{
   for (const see of [false,true]) {
     const {state,opts}=fixture("invisibility",see);
     const mover=state.combatants.find(c=>c.id==="hero")!;
     const foe=state.combatants.find(c=>c.id==="foe")!;
     foe.attacks=structuredClone(mover.attacks); foe.aooRemaining=1;
     const result=applyAction(state,{type:"move",actorId:"hero",path:[{x:2,y:2},{x:1,y:2},{x:0,y:2}]},{...opts,aooMode:"prompt",shouldPromptAoo:()=>true});
     expect(Boolean(result.pendingAoo)).toBe(see);
     expect(remains(result)).toBe(true);
   }
 });
 test("conjuração hostil concluída encerra invisibilidade comum, buff pessoal não",()=>{
   const first=fixture();
   const shield=getLegalActions(first.state,"hero").find(a=>a.type==="cast"&&a.spellId==="shield")!;
   expect(shield).toBeDefined(); expect(remains(applyAction(first.state,shield,first.opts))).toBe(true);
   const foe=getLegalActions(first.state,"hero").find(a=>a.type==="cast"&&a.spellId==="magic-missile"&&a.targetId==="foe")!;
   expect(foe).toBeDefined(); expect(remains(applyAction(first.state,foe,first.opts))).toBe(false);
 });
});
