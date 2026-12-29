import {extractHeroVitals,applyHeroVitalsToCombatant} from "@/lib/game/gm-campaign/engine";
import {describe,expect,it} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,startCombat,getLegalActions} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {CharacterBuild,Combatant,CombatState} from "@/lib/rules/types";

const base:CharacterBuild={id:"v9-test-user",name:"Arqueiro sintético",raceId:"human",classId:"fighter",level:13,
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
  const enemy=makeCombatant({id:"canonical-orc",name:"Inimigo",team:"monsters",position:{x:3,y:2},
    creatureType:"Humanoid",templateId:"orc-1st-level-warrior",hp:10000,bab:1,
    abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  Object.assign(enemy,overrides);
  if(actor.attacks[0]?.kind==="ranged"&&!overrides.position)enemy.position={x:5,y:2};
  const state=startCombat({seed,party:[actor],monsters:[enemy],map:{width:16,height:16,walls:[]},rulesVersion:"tactics-v2"});
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  return {state,actor:state.combatants.find(c=>c.id===actor.id)!,enemy:state.combatants.find(c=>c.id===enemy.id)!};
}
function act(f:ReturnType<typeof fixture>,type:"attack"|"full-attack"="attack"){
  const actorId=f.actor.id,attackId=f.actor.attacks[0]!.id,targetId=f.enemy.id;
  expect(getLegalActions(f.state,actorId).some(a=>a.type===type&&a.attackId===attackId&&a.targetId===targetId)).toBe(true);
  return applyAction(f.state,{type,actorId,attackId,targetId});
}
const strikes=(s:CombatState)=>s.log.filter(e=>e.actorId===base.id&&["hit","miss"].includes(e.type));


import {combatantAcBreakdown,combatantAcFast,effectiveAttackProfileBreakdown} from "../stat-breakdowns";
import {carryWeaponElementCommands,weaponElementCommandOptions} from "./weapon-lifecycle";
import {validWeaponV9Certificate,defendingValue,mercifulActive} from "./weapon-v9-runtime";
const mercy="ability-weap-merciful",defending="ability-weap-defending";
function actorIn(s:CombatState){return s.combatants.find(c=>c.id===base.id)!;}
function enemyIn(s:CombatState){return s.combatants.find(c=>c.id==="canonical-orc")!;}
describe("V9 certified properties",()=>{
 for(const baseId of ["longsword","shortbow"])it("Merciful "+baseId+" converts the entire ordinary strike, without penalty",()=>{
  const f=fixture(equip(baseId,[mercy]));
  expect(mercifulActive(f.actor,f.actor.attacks[0]!,f.state)).toBe(true);
  const next=act(f),enemy=enemyIn(next);
  expect(enemy.hp).toBe(f.enemy.hp);
  expect(enemy.nonlethalDamage).toBeGreaterThan(0);
  expect(next.log.filter(e=>e.tag==="equipment-v9-merciful")).toHaveLength(1);
  expect(strikes(next)[0]?.modifiers?.some(m=>m.value===-4&&m.label.toLowerCase().includes("letal"))).toBe(false);
  expect(next.log.find(e=>e.type==="damage"&&e.nonlethal)?.dice?.filter(d=>d.sides===6).length).toBeGreaterThan(0);
 });
 it("Merciful command is standard and carried through reload/new fight exact instance",()=>{
  const build=equip("longsword",[mercy]),f=fixture(build);
  const option=getLegalActions(f.state,f.actor.id).find(a=>a.type==="weapon-element-command"&&a.abilityId===mercy)!;
  expect(option.armed).toBe(false);
  const next=applyAction(f.state,option);
  expect(actorIn(next).usedStandard).toBe(true);
  const reloaded=JSON.parse(JSON.stringify(next)) as CombatState;
  const fresh=fixture(build);
  carryWeaponElementCommands(reloaded,[fresh.actor]);
  expect(mercifulActive(fresh.actor,fresh.actor.attacks[0]!,fresh.state)).toBe(false);
  const result=act(fresh);
  expect(enemyIn(result).hp).toBeLessThan(fresh.enemy.hp);
  expect(result.log.some(e=>e.tag==="equipment-v9-merciful")).toBe(false);
  const other=fixture(equip("longsword",[mercy]));
  carryWeaponElementCommands(reloaded,[other.actor]);
  expect(mercifulActive(other.actor,other.actor.attacks[0]!,other.state)).toBe(true);
 });
 it("Merciful misses and undead are not damaged nonlethally; uncertified extra-damage mix blocked",()=>{
  const f=fixture(equip("longsword",[mercy]),{undead:true,creatureType:"Undead"});
  const next=act(f);
  expect(enemyIn(next).hp).toBe(f.enemy.hp);
  expect(enemyIn(next).nonlethalDamage??0).toBe(0);
  const mix=fixture(equip("longsword",[mercy,"ability-weap-flaming"]));
  expect(validWeaponV9Certificate(mix.actor,mix.actor.attacks[0]!)).toBeUndefined();
 });
 it("Defensora transfers exactly enhancement to normal, touch, flat-footed; free, attack/damage deducted",()=>{
  const f=fixture(equip("longsword",[defending],3));
  const choices=getLegalActions(f.state,f.actor.id).filter(a=>a.type==="weapon-defending-allocation");
  expect(choices.map(a=>a.amount)).toEqual([1,2,3]);
  const opt=choices[1]!,next=applyAction(f.state,opt),actor=actorIn(next);
  expect(actor.usedStandard).toBe(false);
  expect(actor.usedMove).toBe(false);
  expect(defendingValue(actor,next,actor.attacks[0])).toBe(2);
  for(const kind of ["normal","touch","flat"] as const){
   expect(combatantAcFast(actor,null,kind,0,{state:next})).toBe(combatantAcFast(f.actor,null,kind,0,{state:f.state})+2);
   expect(combatantAcBreakdown(actor,null,kind,0,{state:next}).total).toBe(combatantAcFast(actor,null,kind,0,{state:next}));
  }
  const before=effectiveAttackProfileBreakdown(f.actor,f.actor.attacks[0]!);
  const stats=effectiveAttackProfileBreakdown(actor,actor.attacks[0]!);
  expect(stats.attackBonus).toBe(before.attackBonus-2);
  expect(stats.damageBonus).toBe(before.damageBonus-2);
  expect(getLegalActions(next,actor.id).some(a=>a.type==="weapon-defending-allocation")).toBe(false);
  const attacked=act({state:next,actor,enemy:enemyIn(next)});
  expect(strikes(attacked)[0]?.modifiers).toContainEqual({label:"Defensora (transferido para CA)",value:-2});
 });
 it("Defensora fails closed for forged allocation and expires on next personal turn",()=>{
  const f=fixture(equip("longsword",[defending],2));
  const opt=getLegalActions(f.state,f.actor.id).find(a=>a.type==="weapon-defending-allocation")!;
  expect(()=>applyAction(f.state,{...opt,amount:9})).toThrow();
  expect(()=>applyAction(f.state,{...opt,itemId:"invalid"})).toThrow();
  const next=applyAction(f.state,opt),actor=actorIn(next);
  const reloaded=JSON.parse(JSON.stringify(next)) as CombatState;
  expect(defendingValue(actorIn(reloaded),reloaded)).toBe(1);
  actor.attacks[0]!.equipmentWeaponV9!.instanceId="fake";
  expect(defendingValue(actor,next)).toBe(0);
  let following=applyAction(reloaded,{type:"end-turn",actorId:base.id});
  const current=following.initiative[following.turnIndex]?.id;
  if(current!==base.id)following=applyAction(following,{type:"end-turn",actorId:current!});
  expect(actorIn(following).weaponDefendingAllocation).toBeUndefined();
  expect(weaponElementCommandOptions(actorIn(following))).toEqual([]);
 });
 it("Merciful bonus die is not multiplied by a confirmed critical",()=>{
  let result:CombatState|undefined;
  const build=equip("longsword",[mercy]);
  for(let seed=1;seed<300&&!result;seed++){
   const f=fixture(build,{},seed),next=act(f);
   if(next.log.some(e=>e.type==="crit"&&e.actorId===base.id))result=next;
  }
  expect(result).toBeDefined();
  expect(result?.log.filter(e=>e.tag==="equipment-v9-merciful")).toHaveLength(1);
  expect(result?.log.find(e=>e.tag==="equipment-v9-merciful")?.dice).toHaveLength(1);
  expect(enemyIn(result!).hp).toBe(10000);
 });
 it("AMF suppresses both properties without resetting receipts; Merciful carries HeroVitals",()=>{
  const build=equip("longsword",[mercy,defending],2);
  const f=fixture(build);
  const allocation=getLegalActions(f.state,f.actor.id).find(a=>a.type==="weapon-defending-allocation")!;
  const next=applyAction(f.state,allocation),actor=actorIn(next),enemy=enemyIn(next);
  enemy.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10,remainingRounds:20}];
  expect(defendingValue(actor,next)).toBe(0);
  expect(mercifulActive(actor,actor.attacks[0]!,next,enemy)).toBe(false);
  expect(getLegalActions(next,actor.id).some(a=>a.type==="weapon-element-command"||a.type==="weapon-defending-allocation")).toBe(false);
  enemy.activeEffects=[];
  expect(defendingValue(actor,next)).toBe(1);
  const command=getLegalActions(next,actor.id).find(a=>a.type==="weapon-element-command"&&a.abilityId===mercy)!;
  const turnedOff=applyAction(next,command),holder=actorIn(turnedOff);
  const fresh=combatantFromBuild(build,{x:2,y:2});
  applyHeroVitalsToCombatant(fresh,extractHeroVitals(holder,"2026-12-28T00:00:00Z"));
  expect(mercifulActive(fresh,fresh.attacks[0]!)).toBe(false);
  expect(fresh.weaponDefendingAllocation).toBeUndefined();
 });
});
