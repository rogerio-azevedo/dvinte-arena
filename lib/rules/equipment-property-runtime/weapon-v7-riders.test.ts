import { createInteractiveRollsState } from "@/lib/rules/interactive-rolls";
import {describe,expect,it} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,startCombat,getLegalActions} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {CharacterBuild,Combatant,CombatState} from "@/lib/rules/types";

const base:CharacterBuild={id:"v7-test-user",name:"Arqueiro sintético",raceId:"human",classId:"fighter",level:13,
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
  const state=startCombat({seed,party:[actor],monsters:[enemy],map:{width:160,height:160,walls:[]},rulesVersion:"tactics-v2"});
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  return {state,actor:state.combatants.find(c=>c.id===actor.id)!,enemy:state.combatants.find(c=>c.id===enemy.id)!};
}
function act(f:ReturnType<typeof fixture>,type:"attack"|"full-attack"="attack"){
  const actorId=f.actor.id,attackId=f.actor.attacks[0]!.id,targetId=f.enemy.id;
  expect(getLegalActions(f.state,actorId).some(a=>a.type===type&&a.attackId===attackId&&a.targetId===targetId)).toBe(true);
  return applyAction(f.state,{type,actorId,attackId,targetId});
}
const strikes=(s:CombatState)=>s.log.filter(e=>e.actorId===base.id&&["hit","miss"].includes(e.type));

import {weaponRangeIncrement,weaponMaximumRangeFeet,distanceAttackPenalty,validWeaponV7Certificate,applyWounding,applyThunderingDeafness} from "./weapon-v7-riders";
const distance="ability-weap-distance", wound="ability-weap-wounding",thunder="ability-weap-thundering";
describe("V7 exact equipped properties",()=>{
 it("distance uses doubled increments, exact boundaries, and legal target reach",()=>{
  const f=fixture(equip("shortbow",[distance]),{position:{x:27,y:2}});
  const a=f.actor.attacks[0]!;
  expect(validWeaponV7Certificate(f.actor,a)).toBeTruthy();
  expect(weaponRangeIncrement(f.actor,a)).toBe(120);
  expect(weaponMaximumRangeFeet(f.actor,a,f.state)).toBe(1200);
  expect(distanceAttackPenalty(f.actor,a,f.state,119)).toBe(0);
  expect(distanceAttackPenalty(f.actor,a,f.state,120)).toBe(-2);
  const next=act(f);
  expect(strikes(next)[0]?.modifiers).toContainEqual({label:"incremento de distância",value:-2});
  a.equipmentWeaponV7!.instanceId="forged";
  expect(weaponRangeIncrement(f.actor,a)).toBe(60);
 });
 it("thrown range uses five increments, not ten",()=>{
  const f=fixture(equip("javelin",[distance]));
  const a=f.actor.attacks[0]!;
  expect(weaponRangeIncrement(f.actor,a)).toBe(a.rangeIncrement*2);
  expect(weaponMaximumRangeFeet(f.actor,a,f.state)).toBe(a.rangeIncrement*10);
 });
 it("Wounding reduces CON once per successful hit and HP using actual hit dice",()=>{
  const build=equip("longsword",[wound]);
  const f=fixture(build,{hitDiceCount:8,level:1});
  const next=act(f);
  const e=next.combatants.find(c=>c.id===f.enemy.id)!;
  expect(e.abilityDamage?.con).toBe(1);
  expect(e.maxHp).toBe(9992);
  expect(next.log.filter(l=>l.tag==="equipment-v7-wounding")).toHaveLength(1);
 });
 it("Wounding respects critical and ability immunity and zero injury",()=>{
  const f=fixture(equip("longsword",[wound]));
  expect(applyWounding(f.enemy,0)).toBeUndefined();
  expect(applyWounding({...f.enemy,undead:true},10)).toBeUndefined();
  expect(applyWounding({...f.enemy,immuneToAbilityDamage:true},10)?.applied).toBe(0);
 });
 it("Thundering triggers only on confirmed critical and emits sonic packet",()=>{
  const build=equip("longsword",[thunder]);
  let confirmed:CombatState|undefined;
  for(let seed=1;seed<200&&!confirmed;seed++){
   const f=fixture(build,{},seed),next=act(f);
   if(next.log.some(l=>l.tag==="equipment-v7-thundering"))confirmed=next;
  }
  expect(confirmed).toBeDefined();
  const sonic=confirmed!.log.find(l=>l.tag==="equipment-v7-thundering")!;
  expect(sonic.dice).toHaveLength(1);expect(sonic.dice?.[0]?.sides).toBe(8);
  expect(confirmed!.log.some(l=>l.tag==="equipment-v7-thundering-save")).toBe(true);
 });
 it("permanent deafness does not stack, sonic immunity prevents it",()=>{
  const f=fixture(equip("longsword",[thunder]));
  expect(applyThunderingDeafness(f.state,{...f.enemy,damageImmunities:["sonic"]},f.actor.id)).toBe(false);
  expect(applyThunderingDeafness(f.state,f.enemy,f.actor.id)).toBe(true);
  expect(f.enemy.activeEffects?.find(e=>e.effectSpecId==="equipment-v7-thundering")?.durationKind).toBe("permanent");
  expect(applyThunderingDeafness(f.state,f.enemy,f.actor.id)).toBe(false);
 });
 it("player target gets a manual Fortitude prompt and can resolve after reload",()=>{
  const build=equip("longsword",[thunder]);
  let pending:CombatState|undefined;
  for(let seed=1;seed<300&&!pending;seed++){
   const f=fixture(build,{ownerId:"synthetic-defender"},seed);
   f.state.interactiveRolls=createInteractiveRollsState({enabled:true,timerMode:"narrative-no-deadline"},"combat");
   const next=act(f);
   if(next.interactiveRolls?.pending.some(r=>r.continuation.kind==="equipment-v7-thundering-save"))pending=next;
  }
  expect(pending).toBeDefined();
  const saved=JSON.parse(JSON.stringify(pending)) as CombatState;
  const req=saved.interactiveRolls!.pending.find(r=>r.continuation.kind==="equipment-v7-thundering-save")!;
  expect(req.dc).toBe(14);
  expect(saved.log.some(l=>l.tag==="equipment-v7-thundering-save")).toBe(false);
  const resolved=applyAction(saved,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id,expectedRollVersion:req.version});
  expect(resolved.log.filter(l=>l.tag==="equipment-v7-thundering-save")).toHaveLength(1);
 });
 it("confirmed critical property remains active against crit-immune, no-CON undead",()=>{
  const build=equip("longsword",[thunder]);
  let confirmed:CombatState|undefined;
  for(let seed=1;seed<300&&!confirmed;seed++){
   const f=fixture(build,{undead:true,creatureType:"Undead"},seed),next=act(f);
   if(next.log.some(l=>l.tag==="equipment-v7-thundering"))confirmed=next;
  }
  expect(confirmed?.log.some(l=>l.tag==="crit-immune")).toBe(true);
  expect(confirmed?.log.some(l=>l.tag==="equipment-v7-thundering-save")).toBe(false);
 });
 it("Thundering sonic packet obeys resistance and confirmed multiplier x3",()=>{
  const build=equip("battleaxe",[thunder]);
  let confirmed:CombatState|undefined;
  for(let seed=1;seed<300&&!confirmed;seed++){
   const f=fixture(build,{damageResistances:{sonic:100}},seed),next=act(f);
   if(next.log.some(l=>l.tag==="equipment-v7-thundering"))confirmed=next;
  }
  const ev=confirmed?.log.find(l=>l.tag==="equipment-v7-thundering");
  expect(ev?.dice).toHaveLength(2);
  expect(ev?.dealt).toBe(0);
 });
});
