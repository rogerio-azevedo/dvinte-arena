import {describe,expect,it} from "vitest";
import {makeCombatant} from "./factory";
import {applyAction,getLegalActions,getAttackOverlay,startCombat} from "./engine";
import {applyTransformationToCombatant,revertTransformationOnCombatant} from "../transformation";
import {canMeleeReach,combatCoverBonus,isCombatThreatenedBy} from "../terrain";
import type {AttackProfile,Position,Size} from "../types";

const blade:AttackProfile={id:"blade",name:"Blade fixture",kind:"melee",damage:"1d8",damageType:"slashing",
  critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:10,attackBonus:5,damageBonus:0};
function fixture(attackerSize:Size,targetSize:Size,attackerPos:Position,targetPos:Position,reachFeet:number,walls:string[]=[]){
  const hero=makeCombatant({id:"hero",name:"Hero",team:"party",position:attackerPos,size:attackerSize,hp:1000,bab:13,level:13,
    abilities:{str:20,dex:10,con:14,int:10,wis:10,cha:10},attacks:[{...blade,reachFeet}]});
  const foe=makeCombatant({id:"target",name:"Target",team:"monsters",position:targetPos,size:targetSize,hp:1000,bab:1,
    abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  const state=startCombat({seed:7002,party:[hero],monsters:[foe],map:{width:18,height:18,walls},rulesVersion:"tactics-v2"});
  state.turnIndex=state.initiative.findIndex(i=>i.id===hero.id);
  return {state,hero:state.combatants.find(c=>c.id===hero.id)!,foe:state.combatants.find(c=>c.id===foe.id)!};
}
describe("flat melee uses occupied footprint",()=>{
  it("Grande reaches 10 feet from far edge for actual normal and total attack",()=>{
    for(const type of ["attack","full-attack"] as const){
      const {state,hero,foe}=fixture("large","medium",{x:2,y:2},{x:5,y:2},10);
      expect(isCombatThreatenedBy(state,foe.position,foe.size,hero.position,hero.size,10)).toBe(true);
      const choice=getLegalActions(state,hero.id).find(a=>a.type===type&&a.targetId===foe.id&&a.attackId==="blade");
      expect(choice).toBeTruthy();
      const result=applyAction(state,choice!);
      expect(result.log.some(e=>e.message?.includes("fora de alcance"))).toBe(false);
      expect(result.log.some(e=>e.type==="hit"&&e.actorId===hero.id)).toBe(true);
      expect(result.log.some(e=>e.type==="damage"&&e.targetId===foe.id&&(e.dealt??0)>0)).toBe(true);
    }
  });
  it("Médio reaches nearest edge of Grande with 5 feet, and not outside reach",()=>{
    const {state,hero,foe}=fixture("medium","large",{x:4,y:2},{x:2,y:2},5);
    expect(canMeleeReach(state,hero.position,hero.size,5,foe.position,foe.size)).toBe(true);
    expect(getAttackOverlay(state,hero.id).melee).toContainEqual(foe.position);
    const a=getLegalActions(state,hero.id).find(a=>a.type==="attack"&&a.targetId===foe.id);
    expect(a).toBeTruthy();
    expect(applyAction(state,a!).log.some(e=>e.type==="hit"&&e.actorId===hero.id)).toBe(true);
    const outside=fixture("large","medium",{x:2,y:2},{x:6,y:2},10);
    expect(getLegalActions(outside.state,outside.hero.id).some(a=>a.type==="attack"&&a.targetId===outside.foe.id)).toBe(false);
  });
  it("Grande versus Grande has adjacent footprints, no own-cell highlight and real full attack",()=>{
    const {state,hero,foe}=fixture("large","large",{x:2,y:2},{x:4,y:2},5);
    expect(getAttackOverlay(state,hero.id).melee).toContainEqual(foe.position);
    expect(getAttackOverlay(state,hero.id).melee).not.toContainEqual({x:3,y:3});
    const action=getLegalActions(state,hero.id).find(a=>a.type==="full-attack"&&a.targetId===foe.id);
    expect(action).toBeTruthy();
    expect(applyAction(state,action!).log.some(e=>e.type==="hit"&&e.actorId===hero.id)).toBe(true);
  });
  it("nearest diagonal uses alternating 5/10; medium parity preserved",()=>{
    const {state}=fixture("large","medium",{x:2,y:2},{x:5,y:5},10);
    expect(canMeleeReach(state,{x:2,y:2},"large",5,{x:4,y:4},"medium")).toBe(true);
    expect(canMeleeReach(state,{x:2,y:2},"large",10,{x:5,y:5},"medium")).toBe(false);
    expect(canMeleeReach(state,{x:2,y:2},"large",15,{x:5,y:5},"medium")).toBe(true);
    expect(canMeleeReach(state,{x:2,y:2},"medium",10,{x:4,y:4},"medium")).toBe(false);
    expect(canMeleeReach(state,{x:2,y:2},"medium",15,{x:4,y:4},"medium")).toBe(true);
  });
  it("supplemental target anchor is not displayed for invisible or host-hidden creature",()=>{
    const {state,hero,foe}=fixture("medium","large",{x:4,y:2},{x:2,y:2},5);
    expect(getAttackOverlay(state,hero.id,{isTargetVisible:()=>false}).melee).not.toContainEqual(foe.position);
    foe.activeEffects=[{id:"hidden",effectSpecId:"spell:invisibility",label:"Invisibilidade",appliedRound:state.round,remainingRounds:5,conditions:[]}];
    expect(getAttackOverlay(state,hero.id).melee).not.toContainEqual(foe.position);
  });
  it.each(["cave-troll","war-troll"] as const)("actual transformed %s attacks from its occupied edge and reverts reach",formId=>{
    const {state,hero,foe}=fixture("medium","medium",{x:2,y:2},{x:5,y:2},5);
    expect(applyTransformationToCombatant(state,hero,{sourceKind:"polymorph",formId,casterLevel:13,verifiedSpellSource:true}).ok).toBe(true);
    expect(hero.size).toBe("large");
    const action=getLegalActions(state,hero.id).find(a=>a.type==="attack"&&a.targetId===foe.id);
    expect(action).toBeTruthy();
    expect(getAttackOverlay(state,hero.id).melee).toContainEqual(foe.position);
    const result=applyAction(state,action!);
    expect(result.log.some(e=>e.message?.includes("fora de alcance"))).toBe(false);
    const current=result.combatants.find(c=>c.id===hero.id)!;
    expect(revertTransformationOnCombatant(result,current).reverted).toBe(true);
    expect(current.size).toBe("medium");
    expect(canMeleeReach(result,current.position,current.size,5,foe.position,foe.size)).toBe(false);
  });
  it("no melee through fully obstructed flat footprint; exposed edge has valid ray",()=>{
    const blocked=fixture("large","medium",{x:2,y:2},{x:5,y:2},10,["4,1","4,2","4,3","4,4"]);
    expect(getLegalActions(blocked.state,blocked.hero.id).some(a=>a.type==="attack"&&a.targetId===blocked.foe.id)).toBe(false);
    expect(combatCoverBonus(blocked.state,blocked.hero,blocked.foe,{melee:true,reachFeet:10})).toBe(99);
    const open=fixture("large","medium",{x:2,y:2},{x:5,y:3},10,["4,2"]);
    expect(getLegalActions(open.state,open.hero.id).some(a=>a.type==="attack"&&a.targetId===open.foe.id)).toBe(true);
    expect(combatCoverBonus(open.state,open.hero,open.foe,{melee:true,reachFeet:10})).toBe(0);
  });
});
