import {describe,it,expect} from "vitest";
import {resolveComposedWeaponById} from "@/lib/data/compendium/query";
import {applyEconomyCommand,previewComposedPurchase} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,startCombat,getLegalActions} from "../combat/engine";
import {makeCombatant} from "../combat/factory";
import type {CharacterBuild,Combatant,CombatState} from "../types";
import {BRILLIANT_ENERGY_ID,MIGHTY_CLEAVING_ID,validWeaponV10Certificate} from "./weapon-v10-riders";
import {combatantAcFast} from "../stat-breakdowns";
import {validWeaponV9Certificate} from "./weapon-v9-runtime";
import {collectCombatSpellLightSources,buildViewerVisionProjection,createInitialSessionVisionState,resolveVisionProfile} from "../vision";

const base:CharacterBuild={id:"v10-fighter",name:"Guerreiro sintético",raceId:"human",classId:"fighter",level:13,
 alignment:"NB",baseScores:{str:18,dex:14,con:14,int:10,wis:10,cha:8},levelScores:{},skillRanks:{},
 feats:[],weaponId:"longsword",armorId:"chain-shirt",shieldId:null,spells:[],gear:{},xp:78000,goldCp:50_000_000};
function equip(ids:string[],baseId="longsword"){
 const bought=applyEconomyCommand(base,{action:"compose-buy",baseId,enhancement:1,masterwork:true,specialAbilityIds:ids});
 if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error(bought.ok?"missing instance":bought.error);
 const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
 if(!equipped.ok)throw Error(equipped.error);
 return equipped.build;
}
function setup(ids:string[],opts:{seed?:number;target?:Partial<Combatant>;actor?:Partial<Combatant>;interactive?:boolean;weapon?:string}={}){
 const actor=combatantFromBuild(equip(ids,opts.weapon),{x:2,y:2});
 const target=makeCombatant({id:"v10-target",name:"Alvo sintético",team:"monsters",position:{x:3,y:2},
   creatureType:"Humanoid",hp:1000,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
 Object.assign(actor,opts.actor);
 Object.assign(target,opts.target);
 const state=startCombat({seed:opts.seed??42,party:[actor],monsters:[target],map:{width:10,height:10,walls:[]},
   rulesVersion:"checks-v3",...(opts.interactive?{interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}}:{})});
 let cur=state;
 while(cur.interactiveRolls?.phase==="initiative"){
  const req=cur.interactiveRolls.pending.find(r=>r.status==="pending");
  if(!req)break;
  cur=applyAction(cur,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{nowMs:2000,rollResolutionSource:"manual"});
 }
 cur.turnIndex=cur.initiative.findIndex(i=>i.id===actor.id);
 return cur;
}
function strike(s:CombatState,type:"attack"|"full-attack"="attack"){
 const actor=s.combatants.find(c=>c.id===base.id)!;
 expect(getLegalActions(s,actor.id).some(a=>a.type===type&&a.attackId===actor.attacks[0]!.id&&a.targetId==="v10-target")).toBe(true);
 return applyAction(s,{type,actorId:actor.id,attackId:actor.attacks[0]!.id,targetId:"v10-target"},{nowMs:3000});
}
function onHit(ids:string[],opts:Parameters<typeof setup>[1]={},type:"attack"|"full-attack"="attack"){
 for(let seed=1;seed<80;seed++){
  const before=setup(ids,{...opts,seed});
  const after=strike(before,type);
  if(after.log.some(e=>e.type==="hit"&&e.actorId===base.id))return {before,after};
 }
 throw Error("no hit");
}
const logs=(s:CombatState,tag:string)=>s.log.filter(e=>e.tag===tag);
const source=(s:CombatState)=>s.combatants.find(c=>c.id===base.id)!;
const victim=(s:CombatState)=>s.combatants.find(c=>c.id==="v10-target")!;
const amf={id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10,remainingRounds:20} as const;
describe("V10 certified primary weapon",()=>{
 it("rejects BE on bows and preserves legacy lookup; thrown remains reference-only",()=>{
   for(const baseId of ["longbow","light-crossbow","sling"])expect(previewComposedPurchase({mode:"equipment",baseId,enhancement:1,masterwork:true,specialAbilityIds:[BRILLIANT_ENERGY_ID]}).ok).toBe(false);
   expect(previewComposedPurchase({mode:"equipment",baseId:"javelin",enhancement:1,masterwork:true,specialAbilityIds:[BRILLIANT_ENERGY_ID]}).ok).toBe(true);
   const legacy=`longbow--plus1--ab-${BRILLIANT_ENERGY_ID}`;expect(resolveComposedWeaponById(legacy)?.composedId).toBe(legacy);
   expect(applyEconomyCommand(base,{action:"buy",itemId:legacy,quantity:1}).ok).toBe(false);
 });
 it("authorizes exact physical instance; duplicate, wrong instance and historical attack do not carry effects",()=>{
   const s=setup([BRILLIANT_ENERGY_ID,MIGHTY_CLEAVING_ID]);const actor=source(s);const a=actor.attacks[0]!;
   expect(validWeaponV10Certificate(actor,a)?.propertyIds).toEqual([MIGHTY_CLEAVING_ID,BRILLIANT_ENERGY_ID]);
   expect(validWeaponV10Certificate(actor,{...a,equipmentWeaponV10:{...a.equipmentWeaponV10!,instanceId:"fake"}})).toBeUndefined();
   expect(validWeaponV10Certificate(actor,{...a,equipmentWeaponV10:{...a.equipmentWeaponV10!,propertyIds:[MIGHTY_CLEAVING_ID,MIGHTY_CLEAVING_ID]}})).toBeUndefined();
   delete a.equipmentWeaponV10;expect(collectCombatSpellLightSources(s)).toHaveLength(0);
 });
 it("ignores armor and shield only; natural armor and dexterity retained on actual attack/crit",()=>{
   const s=setup([BRILLIANT_ENERGY_ID],{target:{armorBonus:8,shieldBonus:4,naturalArmor:3,deflection:2,abilities:{str:10,dex:16,con:10,int:10,wis:10,cha:10}}});
   const actor=source(s),target=victim(s);target.flatFooted=false;
   const normal=combatantAcFast(target,actor,"normal",0,{state:s,attackRange:"melee"});
   const brilliant=combatantAcFast(target,actor,"normal",0,{state:s,attackRange:"melee",ignoreArmorShield:true});
   const touch=combatantAcFast(target,actor,"touch",0,{state:s,attackRange:"melee"});
   expect(normal-brilliant).toBe(12);expect(brilliant-touch).toBe(3);
   const after=strike(s);const roll=after.log.find(e=>(e.type==="hit"||e.type==="miss")&&e.actorId===base.id&&e.dice?.[0]?.sides===20);
   expect(roll?.dc).toBe(brilliant);expect(victim(after).armorBonus).toBe(8);expect(victim(after).shieldBonus).toBe(4);
 });
 it("removes spell armor/shield enhancements but keeps natural armor and dodge",()=>{
   const s=setup([BRILLIANT_ENERGY_ID],{target:{armorBonus:4,shieldBonus:2,naturalArmor:4,dodge:1, activeEffects:[{id:"mage-armor",effectSpecId:"spell:mage-armor",appliedRound:1,remainingRounds:10,conditions:[],armorBonus:8},{id:"shield",effectSpecId:"spell:shield",appliedRound:1,remainingRounds:10,conditions:[],shieldBonus:4}]}});
   const t=victim(s),a=source(s);t.flatFooted=false;
   const normal=combatantAcFast(t,a,"normal",0,{state:s});const brilliant=combatantAcFast(t,a,"normal",0,{state:s,ignoreArmorShield:true});
   expect(normal-brilliant).toBe(12);expect(brilliant-combatantAcFast(t,a,"touch",0,{state:s})).toBe(4);
 });
 it.each(["Undead","Construct","Object","Mystery"])("no damage or other riders to %s, even natural 20",(creatureType)=>{
   const {before,after}=onHit([BRILLIANT_ENERGY_ID],{target:{creatureType}});
   expect(victim(after).hp).toBe(victim(before).hp);expect(logs(after,"equipment-v10-brilliant-no-harm")).toHaveLength(1);
   expect(after.log.filter(e=>e.type==="damage"&&e.actorId===base.id)).toHaveLength(0);
 });
 it("antimagic returns ordinary strike and suppresses derived light; no certificate rewrite",()=>{
   const {before,after}=onHit([BRILLIANT_ENERGY_ID],{target:{creatureType:"Undead",undead:true,activeEffects:[{...amf,conditions:[]}]}});
   expect(victim(after).hp).toBeLessThan(victim(before).hp);expect(logs(after,"equipment-v10-brilliant-no-harm")).toHaveLength(0);
   expect(collectCombatSpellLightSources(after)).toHaveLength(0);expect(source(after).attacks[0]?.equipmentWeaponV10).toBeDefined();
 });
 it("legacy dry-run without attack list and malformed certificate do not emit Brilliant light or throw",()=>{
   const state=setup([BRILLIANT_ENERGY_ID]);
   const original=source(state).attacks;
   delete (source(state) as Partial<Combatant>).attacks;
   expect(collectCombatSpellLightSources(state)).toHaveLength(0);
   source(state).attacks=original;
   delete (source(state).attacks[0]!.equipmentWeaponV10 as Partial<NonNullable<typeof original[0]["equipmentWeaponV10"]>>).propertyIds;
   expect(collectCombatSpellLightSources(state)).toHaveLength(0);
 });
 it("emits 20/40 feet light on exact equipped weapon only, no duplicate on reload",()=>{
   const s=setup([BRILLIANT_ENERGY_ID]);const l=collectCombatSpellLightSources(s);expect(l).toHaveLength(1);
   expect(l[0]).toMatchObject({anchor:{kind:"actor",actorId:base.id},brightFeet:20,dimFeet:40});
   expect(collectCombatSpellLightSources(JSON.parse(JSON.stringify(s)))).toEqual(l);
   const proj=buildViewerVisionProjection({map:s.map,vision:createInitialSessionVisionState({enabled:false}),observers:[{id:"viewer",position:{x:3,y:3},size:"medium",profile:resolveVisionProfile({raceId:"human"})}],actorPositions:new Map([[base.id,source(s).position]]),extraLightSources:l});
   expect(proj.visibleLightSources[0]?.id).toBe("weapon-light:2:2");expect(JSON.stringify(proj.visibleLightSources)).not.toContain(base.id);
   source(s).meldedEquipment=true;expect(collectCombatSpellLightSources(s)).toHaveLength(0);
 });
});
function cleaveFight(feats:string[],cert:boolean,opts:{hide?:boolean;amf?:boolean}={}){
 for(let seed=1;seed<80;seed++){
   const s=setup([MIGHTY_CLEAVING_ID],{seed,actor:{feats},target:{hp:1,maxHp:1}});
   const a=source(s);a.attacks[0]!.attackBonus=100;a.attacks[0]!.damageBonus=100;
   if(!cert)delete a.attacks[0]!.equipmentWeaponV10;
   if(opts.amf)a.activeEffects=[{...amf,conditions:[]}];
   for(const [i,position] of [{x:2,y:3},{x:1,y:2},{x:2,y:1}].entries())s.combatants.push(makeCombatant({id:`cleave-${i}`,name:`Alvo ${i}`,team:"monsters",position,hp:1,bab:1,attacks:[],creatureType:"Humanoid",abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}}));
   const after=applyAction(s,{type:"attack",actorId:a.id,targetId:victim(s).id,attackId:a.attacks[0]!.id},{nowMs:3000,...(opts.hide?{isTargetDetectable:(_actor:Combatant,target:Combatant)=>target.id!=="cleave-1"&&target.id!=="cleave-2"}:{})});
   if(after.log.some(e=>e.type==="hit"&&e.targetId===victim(s).id)&&!after.log.some(e=>e.type==="miss"&&e.actorId===base.id))return after;
 }
 throw Error("no successful chain");
}
describe("Mighty Cleaving",()=>{
 it("requires Cleave, adds exactly one attempt, never adds more to Great Cleave",()=>{
  const count=(s:CombatState)=>s.log.filter(e=>e.type==="cleave").length;
  expect(count(cleaveFight([],true))).toBe(0);
  expect(count(cleaveFight(["cleave"],false))).toBe(1);
  const extra=cleaveFight(["cleave"],true);expect(count(extra)).toBe(2);expect(logs(extra,"equipment-v10-mighty-cleaving")).toHaveLength(1);
  expect(count(cleaveFight(["cleave","great-cleave"],true))).toBe(3);
 });
 it("additional chain never uses hidden target and is suppressed by AMF",()=>{
  expect(cleaveFight(["cleave"],true,{hide:true}).log.filter(e=>e.type==="cleave")).toHaveLength(1);
  expect(cleaveFight(["cleave"],true,{amf:true}).log.filter(e=>e.type==="cleave")).toHaveLength(1);
 });
});

describe("V9/V10 integrated contracts",()=>{
 it("Brilliant Energy ignores shield/armor but keeps the defender's untyped Defending allocation",()=>{
   const state=setup([BRILLIANT_ENERGY_ID],{});
   const defender=combatantFromBuild({...equip(["ability-weap-defending"]),id:"v10-target",name:"Defensor"},{x:3,y:2});
   defender.team="monsters";defender.flatFooted=false;
   defender.armorBonus=8;defender.wornArmorBonus=8;defender.shieldBonus=4;defender.wornShieldBonus=4;
   defender.naturalArmor=3;defender.abilities.dex=14;
   state.combatants=state.combatants.map(c=>c.id===defender.id?defender:c);
   const prior=combatantAcFast(defender,source(state),"normal",0,{state,ignoreArmorShield:true});
   defender.weaponDefendingAllocation={instanceId:defender.attacks[0]!.equipmentWeaponV9!.instanceId,amount:1};
   const brilliant=combatantAcFast(defender,source(state),"normal",0,{state,ignoreArmorShield:true});
   const normal=combatantAcFast(defender,source(state),"normal",0,{state});
   expect(brilliant-prior).toBe(1);expect(normal-brilliant).toBe(12);
   const result=strike(state);
   const d20=result.log.find(e=>["hit","miss"].includes(e.type)&&e.actorId===base.id&&e.dice?.[0]?.sides===20);
   expect(d20?.dc).toBe(brilliant);
 });
 it("Merciful stays unimplemented on unsafe Brilliant Energy combination; Defending and V10 remain certified",()=>{
   const state=setup(["ability-weap-merciful","ability-weap-defending",BRILLIANT_ENERGY_ID]);
   const actor=source(state),attack=actor.attacks[0]!;
   expect(validWeaponV9Certificate(actor,attack)?.propertyIds).toEqual(["ability-weap-defending"]);
   expect(validWeaponV10Certificate(actor,attack)?.propertyIds).toEqual([BRILLIANT_ENERGY_ID]);
   const result=strike(state);
   expect(logs(result,"equipment-v9-merciful")).toHaveLength(0);
 });
});
