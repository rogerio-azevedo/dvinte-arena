import { describe, expect, test } from "vitest";
import { makeCombatant } from "./combat/factory";
import { combatantVisionObserver } from "./combat-vision";
import { collectCombatSpellLightSources, isCombatantInvisible, computeTargetConcealmentPercent } from "./vision";
import { visionMagicSuppressedAt } from "./vision-magic";
import type { ActiveEffect, ArenaMap, Combatant, CombatState } from "./types";

function effect(id:string, overrides:Partial<ActiveEffect>={}):ActiveEffect {
  return {id,effectSpecId:"spell:"+id,appliedRound:1,remainingRounds:5,conditions:[],...overrides};
}
function fixture(){
  const make=(id:string,x:number,y:number,race?:string)=>makeCombatant({id,name:id,kind:"pc",team:"party",
    position:{x,y},hp:20,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[],raceId:race});
  const source=make("source",2,3), human=make("human",3,3,"human"), dwarf=make("dwarf",3,4,"dwarf");
  source.activeEffects=[effect("antimagic-field",{antimagicFieldRadiusFeet:10})];
  human.activeEffects=[effect("darkvision"),effect("see-invisibility"),effect("true-seeing"),effect("invisibility"),effect("light"),effect("darkness")];
  dwarf.activeEffects=[effect("see-invisibility")];
  const map:ArenaMap={width:12,height:10,walls:[],ceilingFeet:100};
  const state:Pick<CombatState,"map"|"combatants">={map,combatants:[source,human,dwarf]};
  const observer=(c:Combatant)=>combatantVisionObserver(map,c,undefined,state);
  return {state,map,source,human,dwarf,observer};
}
describe("Antimagia · efeitos de percepção",()=>{
 test("suprime sentidos mágicos, invisibilidade e fonte ancorada; sentidos raciais permanecem; sem destruir efeitos",()=>{
   const {state,source,human,dwarf,observer}=fixture();
   const initial=structuredClone(human.activeEffects);
   expect(visionMagicSuppressedAt(state,source)).toBe(true);
   expect(visionMagicSuppressedAt(state,human)).toBe(true);
   expect(observer(human).profile).toMatchObject({darkvisionFeet:0,seeInvisibility:false});
   expect(observer(human).profile.trueSeeingFeet).toBeUndefined();
   expect(observer(dwarf).profile).toMatchObject({darkvisionFeet:60,seeInvisibility:false});
   expect(isCombatantInvisible(human,visionMagicSuppressedAt(state,human))).toBe(false);
   expect(collectCombatSpellLightSources(state)).toEqual([]);
   human.position={x:6,y:3};
   expect(visionMagicSuppressedAt(state,human)).toBe(false);
   expect(observer(human).profile).toMatchObject({darkvisionFeet:60,seeInvisibility:true,trueSeeingFeet:120});
   expect(isCombatantInvisible(human,visionMagicSuppressedAt(state,human))).toBe(true);
   expect(collectCombatSpellLightSources(state).map(s=>s.kind)).toEqual(["spell-light","custom"]);
   expect(human.activeEffects).toEqual(initial);
   human.position={x:3,y:3};
   const torch={id:"torch-static",label:"Tocha",kind:"torch" as const,anchor:{kind:"cell" as const,position:human.position},brightFeet:20,dimFeet:40,active:true};
   expect(computeTargetConcealmentPercent({map:state.map,attacker:observer(human),
     target:{position:dwarf.position,size:dwarf.size},ambientLight:"darkness",lightSources:[torch,...collectCombatSpellLightSources(state)]})).toBe(0);
 });
 test("parede física, altitude e expiração delimitam a emanação",()=>{
   const {state,map,source,human,observer}=fixture();
   human.position={x:4,y:3};
   expect(visionMagicSuppressedAt(state,human)).toBe(true);
   map.walls=["3,3"];map.transparentWalls=["3,3"];
   expect(visionMagicSuppressedAt(state,human)).toBe(false);
   map.walls=[];map.transparentWalls=[];
   human.flight={schemaVersion:1,mode:"flying",elevationFeet:40,headingDeg:0,forwardMovedThisTurnFeet:0,
     levelFeetSinceDescent:0,straightFeetSinceTurn:0,sourceKind:"natural",sourceId:"natural"};
   expect(visionMagicSuppressedAt(state,human)).toBe(false);
   human.flight=undefined;
   source.activeEffects![0]!.remainingRounds=0;
   expect(visionMagicSuppressedAt(state,human)).toBe(false);
   expect(observer(human).profile.seeInvisibility).toBe(true);
   source.activeEffects![0]!.remainingRounds=5;source.activeEffects![0]!.remainingSeconds=0;
   expect(visionMagicSuppressedAt(state,human)).toBe(false);
 });
});
