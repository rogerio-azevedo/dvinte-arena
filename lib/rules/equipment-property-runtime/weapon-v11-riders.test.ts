import {describe,it,expect} from "vitest";
import {getEquipmentAbilityShard} from "@/lib/data/compendium/shards";
import {applyEconomyCommand,previewComposedPurchase} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,startCombat,getLegalActions} from "../combat/engine";
import {makeCombatant} from "../combat/factory";
import type {CharacterBuild,Combatant,CombatState} from "../types";
import {SEEKING_ID,GHOST_TOUCH_ID,validWeaponV11Certificate,PHYSICAL_V11} from "./weapon-v11-riders";

const base:CharacterBuild={id:"v11-fighter",name:"Guerreiro sintético",raceId:"human",classId:"fighter",level:13,
 alignment:"NB",baseScores:{str:18,dex:14,con:14,int:10,wis:10,cha:8},levelScores:{},skillRanks:{},
 feats:[],weaponId:"longsword",armorId:"chain-shirt",shieldId:null,spells:[],gear:{},xp:78000,goldCp:50_000_000};
function equip(ids:string[],baseId="longsword"){
 const bought=applyEconomyCommand(base,{action:"compose-buy",baseId,enhancement:1,masterwork:true,specialAbilityIds:ids});
 if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error(bought.ok?"missing instance":bought.error);
 const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
 if(!equipped.ok)throw Error(equipped.error);
 return equipped.build;
}
function setup(ids:string[],opts:{seed?:number;target?:Partial<Combatant>;actor?:Partial<Combatant>;interactive?:boolean;weapon?:string;mundane?:boolean}={}){
 const actor=combatantFromBuild(opts.mundane?{...base,weaponId:opts.weapon??"longsword"}:equip(ids,opts.weapon),{x:2,y:2});
 const target=makeCombatant({id:"v11-target",name:"Alvo sintético",team:"monsters",position:{x:3,y:2},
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
function strike(s:CombatState,type:"attack"|"full-attack"="attack",opts:Parameters<typeof applyAction>[2]={}){
 const actor=s.combatants.find(c=>c.id===base.id)!;
 expect(getLegalActions(s,actor.id).some(a=>a.type===type&&a.attackId===actor.attacks[0]!.id&&a.targetId==="v11-target")).toBe(true);
 return applyAction(s,{type,actorId:actor.id,attackId:actor.attacks[0]!.id,targetId:"v11-target"},{nowMs:3000,...opts});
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
const victim=(s:CombatState)=>s.combatants.find(c=>c.id==="v11-target")!;
const amf={id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10,remainingRounds:20} as const;
const incorporeal={creatureType:"Undead (incorporeal)",incorporeal:true,undead:true};
const effect=(spec:string,extra:Record<string,unknown>={})=>({id:spec,effectSpecId:`spell:${spec}`,appliedRound:1,remainingRounds:10,conditions:[],...extra});
describe("V11: exact physical attack and separate concealment/avoidance",()=>{
 it("real purchase/equip, only correct kind; wrong primary certificate and old snapshot fail closed",()=>{
  expect(previewComposedPurchase({mode:"equipment",baseId:"longsword",enhancement:1,masterwork:true,specialAbilityIds:[SEEKING_ID]}).ok).toBe(false);
  expect(previewComposedPurchase({mode:"equipment",baseId:"longbow",enhancement:1,masterwork:true,specialAbilityIds:[GHOST_TOUCH_ID]}).ok).toBe(false);
  const bow=source(setup([SEEKING_ID],{weapon:"longbow"})),sword=source(setup([GHOST_TOUCH_ID]));
  expect(validWeaponV11Certificate(bow,bow.attacks[0]!)?.propertyIds).toEqual([SEEKING_ID]);
  expect(validWeaponV11Certificate(sword,sword.attacks[0]!)?.propertyIds).toEqual([GHOST_TOUCH_ID]);
  const a=sword.attacks[0]!;expect(validWeaponV11Certificate(sword,{...a,equipmentWeaponV11:{...a.equipmentWeaponV11!,instanceId:"other"}})).toBeUndefined();
  expect(validWeaponV11Certificate(sword,{...a,equipmentWeaponV11:{...a.equipmentWeaponV11!,propertyIds:[GHOST_TOUCH_ID,GHOST_TOUCH_ID]}})).toBeUndefined();
  delete a.weaponPhysicalV11Version;expect(validWeaponV11Certificate(sword,a)).toBeUndefined();
 });
 it("Seeking bypasses displacement and Entropic Shield only as a roll, not hidden targeting",()=>{
  const {before,after}=onHit([SEEKING_ID],{weapon:"longbow",actor:{sneakAttackDice:5},target:{activeEffects:[effect("displacement",{concealmentPercent:50}),effect("entropic-shield",{rangedAttackRollMissChancePercent:20})]}});
  expect(logs(after,"equipment-v11-seeking")).toHaveLength(1);expect(victim(after).hp).toBeLessThan(victim(before).hp);
  expect(after.log.filter(e=>e.dice?.some(d=>d.sides===100)&&e.actorId===base.id)).toHaveLength(0);expect(after.log.some(e=>e.type==="sneak-denied"&&e.tag==="concealment")).toBe(true);
 });
 it("Seeking also suppresses a known-target external 50% concealment but retains Blink phase",()=>{
  let got=false;for(let seed=1;seed<40;seed++){
   const s=setup([SEEKING_ID],{seed,weapon:"longbow",target:{activeEffects:[effect("blink",{blinking:true})]}});
   const after=strike(s,"attack",{isTargetDetectable:()=>true,getConcealmentPercent:()=>50});
   if(after.log.some(e=>e.type==="hit"&&e.actorId===base.id)){
    expect(after.log.some(e=>e.dice?.[0]?.sides===100&&e.dc===50&&e.message.includes("Piscar"))).toBe(true);got=true;break;
   }
  }expect(got).toBe(true);
 });
 it("known-target dim light is bypassed; missing exact perceptual evidence in total darkness returns no attack/damage",()=>{
  let hit=false;for(let seed=1;seed<40;seed++){
   const s=setup([SEEKING_ID],{seed,weapon:"longbow"});const after=strike(s,"attack",{getConcealmentPercent:()=>20});
   if(logs(after,"equipment-v11-seeking").length){expect(victim(after).hp).toBeLessThan(victim(s).hp);hit=true;break;}
  }expect(hit).toBe(true);
  const s=setup([SEEKING_ID],{weapon:"longbow"});const original=JSON.stringify(s);
  expect(()=>strike(s,"attack",{getConcealmentPercent:()=>50})).toThrow(/bloqueada pelas regras de visão/);expect(JSON.stringify(s)).toBe(original);
 });
 it("copied target ID denied by perception callback or effective invisibility; no log, hit or damage",()=>{
  for(const opts of [{isTargetDetectable:()=>false},{}]){
    const s=setup([SEEKING_ID],{weapon:"longbow",target:{activeEffects:[effect("invisibility",{invisible:true})]}});
    const original=JSON.stringify(s);expect(getLegalActions(s,source(s).id).some(a=>a.type==="attack"&&a.targetId===victim(s).id)).toBe(false);
    expect(()=>applyAction(s,{type:"attack",actorId:source(s).id,attackId:source(s).attacks[0]!.id,targetId:victim(s).id},opts)).toThrow(/bloqueada pelas regras de visão/);expect(JSON.stringify(s)).toBe(original);
  }
 });
 it("Seeking on an active target is suppressed by AMF and no reroll from legacy snapshot",()=>{
  const {after}=onHit([SEEKING_ID],{weapon:"longbow",target:{activeEffects:[{...amf,conditions:[]}]}});
  expect(logs(after,"equipment-v11-seeking")).toHaveLength(0);
  const s=setup([SEEKING_ID],{weapon:"longbow"});delete source(s).attacks[0]!.equipmentWeaponV11;
  const old=strike(s,"attack",{getConcealmentPercent:()=>20});expect(logs(old,"equipment-v11-seeking")).toHaveLength(0);
 });
 it("ordinary manufactured weapons miss damage against incorporeal; magic gets separate actual d% and Ghost Touch avoids it",()=>{
  const mundane=onHit([],{mundane:true,target:incorporeal});
  expect(source(mundane.before).attacks[0]?.weaponPhysicalV11Version).toBe(PHYSICAL_V11);expect(victim(mundane.after).hp).toBe(victim(mundane.before).hp);
  expect(logs(mundane.after,"equipment-v11-incorporeal-immune")).toHaveLength(1);
  let pass=false,fail=false;
  for(let seed=1;seed<80;seed++){
   const before=setup([],{seed,target:incorporeal});const after=strike(before);const roll=logs(after,"equipment-v11-incorporeal-avoidance")[0];
   if(roll){expect(roll.dc).toBe(50);if(roll.type==="miss"){fail=true;expect(victim(after).hp).toBe(victim(before).hp);}else{pass=true;expect(victim(after).hp).toBeLessThan(victim(before).hp);}}
   if(pass&&fail)break;
  }expect(pass&&fail).toBe(true);
  const ghost=onHit([GHOST_TOUCH_ID],{target:incorporeal});expect(victim(ghost.after).hp).toBeLessThan(victim(ghost.before).hp);expect(logs(ghost.after,"equipment-v11-incorporeal-avoidance")).toHaveLength(0);
 });
 it("Ghost Touch does not defeat visual concealment or immunity to criticals; AMF removes magical access",()=>{
  const {after}=onHit([GHOST_TOUCH_ID],{target:{...incorporeal,activeEffects:[effect("displacement",{concealmentPercent:50})]}});
  expect(after.log.some(e=>e.dice?.[0]?.sides===100&&e.dc===50)).toBe(true);expect(logs(after,"equipment-v11-incorporeal-avoidance")).toHaveLength(0);
  const suppressed=onHit([GHOST_TOUCH_ID],{target:{...incorporeal,activeEffects:[{...amf,conditions:[]}]}});
  expect(victim(suppressed.after).hp).toBe(victim(suppressed.before).hp);expect(logs(suppressed.after,"equipment-v11-incorporeal-immune")).toHaveLength(1);
 });
 it("old profile is unchanged, fake certificate cannot bypass avoidance; living target unaffected",()=>{
  const forged=setup([GHOST_TOUCH_ID],{target:incorporeal});source(forged).attacks[0]!.equipmentWeaponV11!.instanceId="wrong-instance";
  const failedProof=strike(forged);if(failedProof.log.some(e=>e.actorId===base.id&&e.type==="hit"))expect(logs(failedProof,"equipment-v11-incorporeal-avoidance")).toHaveLength(1);
  const s=setup([GHOST_TOUCH_ID],{target:incorporeal});delete source(s).attacks[0]!.equipmentWeaponV11;delete source(s).attacks[0]!.weaponPhysicalV11Version;
  const old=strike(s);expect(logs(old,"equipment-v11-incorporeal-avoidance")).toHaveLength(0);
  const living=onHit([GHOST_TOUCH_ID]);expect(victim(living.after).hp).toBeLessThan(victim(living.before).hp);expect(logs(living.after,"equipment-v11-incorporeal-avoidance")).toHaveLength(0);
 });
 it("catalog distinguishes weapon ghost touch from armor ghost touch without changing pricing",()=>{
  const w=getEquipmentAbilityShard().find(e=>e.id===GHOST_TOUCH_ID)!;const p=getEquipmentAbilityShard().find(e=>e.id==="ability-prot-ghost-touch")!;
  expect(w.descriptionPt).toContain("50%");expect(w.casterLevel).toBe(9);expect(w.pricing).toEqual({kind:"bonus-equivalent",bonusEquivalent:1});expect(p.casterLevel).toBe(15);expect(p.pricing).toEqual({kind:"bonus-equivalent",bonusEquivalent:3});
 });
});
