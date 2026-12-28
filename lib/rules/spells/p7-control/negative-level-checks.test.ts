import {describe,it,expect} from "vitest";
import {makeCombatant} from "../../combat/factory";
import {resolveCriticalNonDamagingSpellRay,startCombat} from "../../combat/engine";
import {effectiveBab} from "../../base-attack";
import {concentrationBonus} from "../../combat/feats";
import {tripAttackerBonus,tripDefenderBonus,grappleModifier,escapeArtistModifier} from "../../combat/maneuvers";
import type {Rng} from "../../dice";
describe("níveis negativos não alteram BBA nem descontam duas vezes",()=>{
 it("reutiliza o scalar nos checks opostos e perícias de combate",()=>{
  const actor=makeCombatant({id:"a",name:"A",team:"party",position:{x:1,y:1},hp:40,abilities:{str:14,dex:12,con:12,int:10,wis:10,cha:10},bab:6,attacks:[],speed:30});
  actor.escapeArtist=8;actor.concentration=9;
  const checks=[tripAttackerBonus,tripDefenderBonus,grappleModifier,escapeArtistModifier,concentrationBonus];
  const before=checks.map(fn=>fn(actor)!);
  actor.negativeLevels=2;
  expect(checks.map(fn=>fn(actor))).toEqual(before.map(v=>v-2));
  expect(effectiveBab(actor)).toBe(6);
 });
 it("ataque de toque real desconta uma vez e conserva BBA, sem criar dano",()=>{
  const caster=makeCombatant({id:"a",name:"A",team:"party",position:{x:1,y:1},hp:50,abilities:{str:10,dex:14,con:12,int:18,wis:10,cha:10},bab:5,attacks:[],speed:30});
  const target=makeCombatant({id:"b",name:"B",team:"monsters",position:{x:3,y:1},hp:50,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:1,attacks:[],speed:30});
  const state=startCombat({seed:22,party:[caster],monsters:[target],map:{width:8,height:8,walls:[]},rulesVersion:"checks-v3"});
  const actor=state.combatants.find(c=>c.id===caster.id)!;
  actor.negativeLevels=2;
  const rng:Rng={next:()=>0.45,state:()=>1};
  expect(resolveCriticalNonDamagingSpellRay(state,"a","b",{id:"enervation",name:"Enervação"},35,rng)).toEqual({hit:true,criticalConfirmed:false});
  const hit=state.log.findLast(e=>e.type==="hit"&&e.actorId==="a")!;
  expect(hit.bonus).toBe(5);
  expect(hit.modifiers?.filter(m=>m.label==="níveis negativos")).toEqual([{label:"níveis negativos",value:-2}]);
  expect(effectiveBab(actor)).toBe(5);
  expect(state.combatants.find(c=>c.id==="b")!.hp).toBe(50);
 });
});
