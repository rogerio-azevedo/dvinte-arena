import {describe,expect,it} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,startCombat,getLegalActions} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {CharacterBuild,Combatant,CombatState} from "@/lib/rules/types";

const base:CharacterBuild={id:"v12-test-user",name:"Arqueiro sintético",raceId:"human",classId:"fighter",level:13,
  alignment:"NB",baseScores:{str:16,dex:18,con:14,int:10,wis:12,cha:8},levelScores:{dex:3},skillRanks:{},
  feats:["rapid-shot","point-blank-shot","precise-shot"],weaponId:"longsword",armorId:"chain-shirt",shieldId:null,spells:[],gear:{},xp:78000,goldCp:20_000_000};
function equip(baseId="longsword",extra:string[]=[],enhancement=1){
  const bought=applyEconomyCommand(base,{action:"compose-buy",masterwork:true,baseId,enhancement,specialAbilityIds:extra});
  if(!bought.ok||!bought.ledgerEntry?.instanceId)throw new Error(bought.ok?"missing instance":bought.error);
  const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
  if(!equipped.ok)throw new Error(equipped.error);
  return equipped.build;
}
function fixture(build:CharacterBuild,overrides:Partial<Combatant>={},seed=7001){
  const actor=combatantFromBuild(build,{x:2,y:2});
  const enemy=makeCombatant({id:"canonical-orc",name:"Inimigo",team:"monsters",position:{x:7,y:2},
    creatureType:"Humanoid",templateId:"orc-1st-level-warrior",hp:10000,bab:1,
    abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  Object.assign(enemy,overrides);
  if(actor.attacks[0]?.kind==="ranged"&&!overrides.position)enemy.position={x:5,y:2};
  const state=startCombat({seed,party:[actor],monsters:[enemy],map:{width:16,height:16,walls:[]},rulesVersion:"tactics-v2"});
  state.weaponThrowingPractice=true;
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  return {state,actor:state.combatants.find(c=>c.id===actor.id)!,enemy:state.combatants.find(c=>c.id===enemy.id)!};
}

import {RETURNING_ID,THROWING_ID,returningForgeEligible} from "@/lib/data/compendium/throwing-property";
import {validThrowCertificate,availableThrow,settleReturningAtTurnStart} from "./weapon-v12-throwing";
function actorIn(s:CombatState){return s.combatants.find(c=>c.id===base.id)!;}
function enemyIn(s:CombatState){return s.combatants.find(c=>c.id==="canonical-orc")!;}
function launch(f:ReturnType<typeof fixture>){
 const action=getLegalActions(f.state,f.actor.id).find(a=>a.type==="throw-weapon")!;
 expect(action).toBeDefined();
 return applyAction(f.state,action);
}
describe("V12 isolated ownership",()=>{
 it("Throwing allows 10 ft increment, Dex attack, Strength damage, retains exact ground item and consumes standard",()=>{
  const f=fixture(equip("longsword",[THROWING_ID],2));
  const original=f.actor.attacks[0]!;
  expect(validThrowCertificate(f.actor,original)?.increment).toBe(10);
  const next=launch(f),actor=actorIn(next);
  expect(actor.usedStandard).toBe(true);
  expect(actor.weaponItemId).toBe("unarmed-strike");
  expect(actor.droppedWeapons).toHaveLength(1);
  expect(actor.droppedWeapons?.[0]?.itemId).toBe(original.id);
  expect(actor.droppedWeapons?.[0]?.position).toEqual(enemyIn(next).position);
  expect(getLegalActions(next,actor.id).some(a=>a.type==="throw-weapon")).toBe(false);
  expect(next.log.find(e=>e.type==="hit"||e.type==="miss")?.modifiers).toContainEqual({label:"incremento de distância",value:-4});
 });
 it("Returning with Throwing comes back on own next turn, exact instance survives reload",()=>{
  const f=fixture(equip("longsword",[THROWING_ID,RETURNING_ID],2));
  const original=f.actor.attacks[0]!,instance=original.equipmentWeaponV12!.instanceId;
  let next=launch(f),actor=actorIn(next);
  expect(actor.weaponInFlight?.instanceId).toBe(instance);
  expect(actor.droppedWeapons??[]).toHaveLength(0);
  expect(settleReturningAtTurnStart(next,actor)).toBeUndefined();
  next=JSON.parse(JSON.stringify(next));
  actor=actorIn(next);
  next=applyAction(next,{type:"end-turn",actorId:actor.id});
  const current=next.initiative[next.turnIndex]?.id;
  if(current!==base.id)next=applyAction(next,{type:"end-turn",actorId:current!});
  actor=actorIn(next);
  expect(actor.weaponInFlight).toBeUndefined();
  expect(actor.weaponItemId).toBe(original.id);
  expect(actor.attacks[0]?.equipmentWeaponV12?.instanceId).toBe(instance);
  expect(next.log.filter(e=>e.tag==="equipment-v12-return-caught")).toHaveLength(1);
 });
 it("Returning native dagger, failed catch after movement drops at origin and can be picked up only once",()=>{
  const f=fixture(equip("dagger",[RETURNING_ID],1));
  const original=f.actor.attacks[0]!,origin={...f.actor.position};
  let next=launch(f),actor=actorIn(next);
  const move=getLegalActions(next,actor.id).find(a=>a.type==="five-foot-step"&&a.destination&&a.destination.x!==origin.x);
  // Some paths expose the destination as final path cell.
  const chosen=move??getLegalActions(next,actor.id).find(a=>a.type==="five-foot-step")!;
  expect(chosen).toBeDefined();
  next=applyAction(next,chosen);
  expect(actorIn(next).weaponInFlight?.moved).toBe(true);
  next=applyAction(next,{type:"end-turn",actorId:base.id});
  const current=next.initiative[next.turnIndex]?.id;
  if(current!==base.id)next=applyAction(next,{type:"end-turn",actorId:current!});
  actor=actorIn(next);
  expect(actor.weaponInFlight).toBeUndefined();
  expect(actor.droppedWeapons?.[0]?.position).toEqual(origin);
  const pickup=getLegalActions(next,actor.id).find(a=>a.type==="swap-weapon"&&a.itemId===original.id)!;
  expect(pickup).toBeDefined();
  next=applyAction(next,pickup);
  actor=actorIn(next);
  expect(actor.weaponItemId).toBe(original.id);
  expect(actor.droppedWeapons??[]).toHaveLength(0);
  expect(actor.spareWeapons?.some(w=>w.itemId==="unarmed-strike")??false).toBe(false);
 });
 it("No practice, antimagia, out of range and forged instance deny throw",()=>{
  const f=fixture(equip("longsword",[THROWING_ID],2));
  const action=getLegalActions(f.state,f.actor.id).find(a=>a.type==="throw-weapon")!;
  expect(()=>applyAction(f.state,{...action,itemId:"forged"})).toThrow();
  delete f.state.weaponThrowingPractice;
  expect(availableThrow(f.state,f.actor)).toBeUndefined();
  expect(()=>applyAction(f.state,action)).toThrow();
  f.state.weaponThrowingPractice=true;
  f.enemy.position={x:14,y:2};
  expect(getLegalActions(f.state,f.actor.id).some(a=>a.type==="throw-weapon")).toBe(false);
  f.enemy.position={x:3,y:2};
  f.enemy.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10,remainingRounds:20}];
  expect(availableThrow(f.state,f.actor)).toBeUndefined();
 });
 it("Forge rejects Returning on launcher and ordinary melee, accepts native thrown or Throwing",()=>{
  for(const id of ["longbow","longsword"]){
   expect(returningForgeEligible(id,id==="longbow"?"ranged":"melee",[])).toBe(false);
   expect(applyEconomyCommand(base,{action:"compose-buy",baseId:id,masterwork:true,enhancement:1,specialAbilityIds:[RETURNING_ID]}).ok).toBe(false);
  }
  const f=fixture(equip("dagger",[RETURNING_ID]));
  expect(validThrowCertificate(f.actor,f.actor.attacks[0]!)?.increment).toBe(10);
  f.actor.attacks[0]!.equipmentWeaponV12!.instanceId="forged";
  expect(validThrowCertificate(f.actor,f.actor.attacks[0]!)).toBeUndefined();
 });
 it("Return fails when owner occupies the free hand; ground location is the original square",()=>{
  const f=fixture(equip("longsword",[THROWING_ID,RETURNING_ID],2));
  const origin={...f.actor.position};
  f.actor.spareWeapons=[{itemId:"club",attack:{id:"club",name:"Clava",kind:"melee",damage:"1d6",damageType:"bludgeoning",critRange:20,critMultiplier:2,rangeIncrement:10,reachFeet:5,attackBonus:0,damageBonus:0},twoHanded:false,ready:true}];
  let next=launch(f);
  const swap=getLegalActions(next,base.id).find(a=>a.type==="swap-weapon"&&a.itemId==="club"&&!a.drop)!;
  expect(swap).toBeDefined();
  next=applyAction(next,swap);
  expect(actorIn(next).weaponItemId).toBe("club");
  expect(actorIn(next).spareWeapons??[]).toHaveLength(0);
  next=applyAction(next,{type:"end-turn",actorId:base.id});
  const current=next.initiative[next.turnIndex]?.id;
  if(current!==base.id)next=applyAction(next,{type:"end-turn",actorId:current!});
  expect(actorIn(next).weaponItemId).toBe("club");
  expect(actorIn(next).droppedWeapons?.[0]?.position).toEqual(origin);
 });
 it("Returning suspended at landing stays there and cannot grant a duplicate",()=>{
  const f=fixture(equip("longsword",[THROWING_ID,RETURNING_ID],2));
  let next=launch(f);const landing={...enemyIn(next).position};
  enemyIn(next).activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10,remainingRounds:20}];
  next=applyAction(next,{type:"end-turn",actorId:base.id});
  const current=next.initiative[next.turnIndex]?.id;
  if(current!==base.id)next=applyAction(next,{type:"end-turn",actorId:current!});
  expect(actorIn(next).weaponInFlight).toBeUndefined();
  expect(actorIn(next).droppedWeapons?.[0]?.position).toEqual(landing);
  expect(actorIn(next).weaponItemId).toBe("unarmed-strike");
 });
});

describe("V11/V12 serial integration",()=>{
 it("throwing a magic weapon at an incorporeal target keeps the independent V11 avoidance and ownership receipt",()=>{
  let found=false;
  for(let seed=1;seed<=90&&!found;seed++){
   const f=fixture(equip("longsword",[THROWING_ID,RETURNING_ID],2),{creatureType:"Undead (incorporeal)",incorporeal:true,undead:true},seed);
   expect(f.actor.attacks[0]?.weaponPhysicalV11Version).toBe("manufactured-primary-incorporeal-v11");
   const next=launch(f),avoid=next.log.find(e=>e.tag==="equipment-v11-incorporeal-avoidance"&&e.type==="miss");
   if(!avoid)continue;
   expect(avoid.dc).toBe(50);expect(enemyIn(next).hp).toBe(f.enemy.hp);
   expect(actorIn(next).weaponInFlight?.instanceId).toBe(f.actor.attacks[0]!.equipmentWeaponV12!.instanceId);
   expect(actorIn(next).weaponThrownEmptyHand).toBe(true);found=true;
  }
  expect(found).toBe(true);
 });
 it("an uncertified mixed Ghost Touch/Throwing composition cannot launch in the practice pilot",()=>{
  const f=fixture(equip("longsword",[THROWING_ID,"ability-weap-ghost-touch"],2));
  expect(f.actor.attacks[0]?.equipmentWeaponV11?.propertyIds).toContain("ability-weap-ghost-touch");
  expect(f.actor.attacks[0]?.equipmentWeaponV12).toBeUndefined();
  expect(getLegalActions(f.state,f.actor.id).some(a=>a.type==="throw-weapon")).toBe(false);
 });
});
