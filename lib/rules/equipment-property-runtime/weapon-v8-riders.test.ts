import {describe,it,expect} from "vitest";
import {resolveComposedWeaponById} from "@/lib/data/compendium/query";
import {applyEconomyCommand,previewComposedPurchase} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,startCombat,getLegalActions,expirePendingRolls} from "../combat/engine";
import {makeCombatant} from "../combat/factory";
import {hasCondition} from "../conditions";
import type {CharacterBuild,Combatant,CombatState} from "../types";
import {VICIOUS_ID,DISRUPTION_ID,validWeaponV8Certificate} from "./weapon-v8-riders";
import {projectInteractiveRollsForViewer} from "../interactive-rolls/projection";

const base:CharacterBuild={id:"v8-fighter",name:"Guerreiro sintético",raceId:"human",classId:"fighter",level:13,
 alignment:"NB",baseScores:{str:18,dex:14,con:14,int:10,wis:10,cha:8},levelScores:{},skillRanks:{},
 feats:[],weaponId:"club",armorId:"chain-shirt",shieldId:null,spells:[],gear:{},xp:78000,goldCp:50_000_000};
function equip(ids:string[],baseId="club"){
 const bought=applyEconomyCommand(base,{action:"compose-buy",baseId,enhancement:1,masterwork:true,specialAbilityIds:ids});
 if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error(bought.ok?"missing instance":bought.error);
 const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
 if(!equipped.ok)throw Error(equipped.error);
 return equipped.build;
}
function setup(ids:string[],opts:{seed?:number;target?:Partial<Combatant>;actor?:Partial<Combatant>;interactive?:boolean;weapon?:string}={}){
 const actor=combatantFromBuild(equip(ids,opts.weapon),{x:2,y:2});
 const target=makeCombatant({id:"v8-target",name:"Alvo sintético",team:"monsters",position:{x:3,y:2},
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
 expect(getLegalActions(s,actor.id).some(a=>a.type===type&&a.attackId===actor.attacks[0]!.id&&a.targetId==="v8-target")).toBe(true);
 return applyAction(s,{type,actorId:actor.id,attackId:actor.attacks[0]!.id,targetId:"v8-target"},{nowMs:3000});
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
describe("V8 equipment authorization and attack riders",()=>{
 it("rejects invalid forge pairings, preserves primary physical proof",()=>{
  for(const baseId of ["longsword","longbow"]){
   expect(previewComposedPurchase({mode:"equipment",baseId,enhancement:1,masterwork:true,specialAbilityIds:[DISRUPTION_ID]}).ok).toBe(false);
  }
  expect(previewComposedPurchase({mode:"equipment",baseId:"longbow",enhancement:1,masterwork:true,specialAbilityIds:[VICIOUS_ID]}).ok).toBe(false);
  const legacy="longsword--plus1--ab-ability-weap-disruption";
  expect(resolveComposedWeaponById(legacy)?.composedId).toBe(legacy);
  expect(applyEconomyCommand(base,{action:"buy",itemId:legacy,quantity:1}).ok).toBe(false);
  const s=setup([VICIOUS_ID,DISRUPTION_ID]);
  const c=s.combatants.find(c=>c.id===base.id)!;
  const weapon=c.attacks[0]!;
  expect(validWeaponV8Certificate(c,weapon)?.propertyIds).toEqual([VICIOUS_ID,DISRUPTION_ID]);
  expect(validWeaponV8Certificate(c,{...weapon,equipmentWeaponV8:{...weapon.equipmentWeaponV8!,instanceId:"forged"}})).toBeUndefined();
  expect(validWeaponV8Certificate(c,{...weapon,equipmentWeaponV8:{...weapon.equipmentWeaponV8!,propertyIds:[VICIOUS_ID,VICIOUS_ID]}})).toBeUndefined();
  delete weapon.equipmentWeaponV8;
  expect(logs(strike(s),"equipment-v8-vicious")).toHaveLength(0);
 });
 it("vicious rolls 2d6 and 1d6 once, bypasses physical DR and does not multiply on critical",()=>{
  const {before,after}=onHit([VICIOUS_ID],{target:{damageReduction:99,damageReductionBypass:"silver"},actor:{damageReduction:99,damageReductionBypass:"silver"}});
  const harm=logs(after,"equipment-v8-vicious"),self=logs(after,"equipment-v8-vicious-self");
  expect(harm).toHaveLength(1);expect(self).toHaveLength(1);
  expect(harm[0]?.dice?.map(x=>x.sides)).toEqual([6,6]);expect(self[0]?.dice?.map(x=>x.sides)).toEqual([6]);
  expect(harm[0]?.dealt).toBe(harm[0]?.total);expect(self[0]?.dealt).toBe(self[0]?.total);
  expect(after.combatants.find(c=>c.id===base.id)?.hp).toBe(before.combatants.find(c=>c.id===base.id)!.hp-self[0]!.dealt!);
  for(let seed=1;seed<=250;seed++){
   const c=strike(setup([VICIOUS_ID],{seed,weapon:"longsword"}));
   if(c.log.some(e=>e.type==="crit")){
    expect(logs(c,"equipment-v8-vicious")[0]?.dice).toHaveLength(2);
    expect(logs(c,"equipment-v8-vicious-self")[0]?.dice).toHaveLength(1);
    return;
   }
  }
  throw Error("no confirmed crit");
 });
 it("miss and legacy no certificate do not add damage or self damage",()=>{
  const s=setup([VICIOUS_ID],{target:{naturalArmor:10000}});
  let miss=false;
  for(let seed=1;seed<20;seed++){
   const after=strike(setup([VICIOUS_ID],{seed,target:{naturalArmor:10000}}));
   if(after.log.some(e=>e.type==="miss")){
    expect(logs(after,"equipment-v8-vicious")).toHaveLength(0);expect(logs(after,"equipment-v8-vicious-self")).toHaveLength(0);miss=true;break;
   }
  }
  expect(miss).toBe(true);
  expect(s.combatants.find(c=>c.id===base.id)?.attacks[0]?.equipmentWeaponV8).toBeDefined();
 });
 it("self damage still triggers if ordinary hit defeats opponent",()=>{
  const {after}=onHit([VICIOUS_ID],{target:{hp:1,maxHp:1}});
  expect(logs(after,"equipment-v8-vicious-self")).toHaveLength(1);
 });
 it("disruption only targets actual undead; applies a fixed Will CD14 and natural 1/20",()=>{
  const living=onHit([DISRUPTION_ID],{target:{name:"Zombie falso"}});
  expect(logs(living.after,"equipment-v8-disruption")).toHaveLength(0);
  expect(logs(onHit([DISRUPTION_ID],{target:{undead:true,creatureType:"Humanoid"}}).after,"equipment-v8-disruption")).toHaveLength(0);
  const failed=onHit([DISRUPTION_ID],{target:{creatureType:"Undead",undead:true,saves:{fort:0,ref:0,will:-100}}});
  expect(logs(failed.after,"equipment-v8-disruption")[0]?.dc).toBe(14);
  // Avoid natural 20 through stable search rather than forcing dice.
  let fail=false,pass=false;
  for(let seed=1;seed<80;seed++){
   const after=strike(setup([DISRUPTION_ID],{seed,target:{creatureType:"Undead",undead:true,saves:{fort:0,ref:0,will:-100}}}));
   const save=logs(after,"equipment-v8-disruption")[0];
   if(save?.natural===20){expect(hasCondition(after.combatants.find(c=>c.id==="v8-target")!,"dead")).toBe(false);pass=true;}
   else if(save){expect(hasCondition(after.combatants.find(c=>c.id==="v8-target")!,"dead")).toBe(true);fail=true;}
   if(fail&&pass)break;
  }
  expect(fail&&pass).toBe(true);
 });
 it("P3 queues an owner-only saving roll; reload and retry do not repeat rolls or effects",()=>{
  const {after}=onHit([DISRUPTION_ID],{interactive:true,target:{creatureType:"Undead",undead:true,ownerId:"defender",saves:{fort:0,ref:0,will:-100}}});
  const req=after.interactiveRolls?.pending.find(r=>r.status==="pending"&&r.continuation.kind==="weapon-disruption-save");
  expect(req?.saveType).toBe("will");expect(req?.dc).toBe(14);
  expect(logs(after,"equipment-v8-disruption")).toHaveLength(0);
  const p=projectInteractiveRollsForViewer(after.interactiveRolls,{viewerRole:"player",viewerUserId:"other",visibleCombatantIds:new Set(after.combatants.map(c=>c.id))});
  expect(p?.pending.some(r=>r.id===req?.id)).toBe(false);
  const reload=JSON.parse(JSON.stringify(after)) as CombatState;
  const resolved=applyAction(reload,{type:"resolve-roll",actorId:req!.actorId,rollRequestId:req!.id},{nowMs:4000,rollResolutionSource:"manual"});
  expect(logs(resolved,"equipment-v8-disruption")).toHaveLength(1);
  const retry=applyAction(resolved,{type:"resolve-roll",actorId:req!.actorId,rollRequestId:req!.id},{nowMs:5000,rollResolutionSource:"manual"});
  expect(logs(retry,"equipment-v8-disruption")).toHaveLength(1);
 });
 it("AMF suppresses both riders on struck undead, without modifying the certified weapon",()=>{
  const {after}=onHit([VICIOUS_ID,DISRUPTION_ID],{target:{undead:true,creatureType:"Undead",activeEffects:[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10,remainingRounds:20}]}});
  expect(logs(after,"equipment-v8-vicious")).toHaveLength(0);
  expect(logs(after,"equipment-v8-disruption-trigger")).toHaveLength(0);
  expect(after.combatants.find(c=>c.id===base.id)?.attacks[0]?.equipmentWeaponV8).toBeDefined();
 });
 it("full attack stops at a human Disruption save; manual timeout settles once and retains remaining strikes",()=>{
  const {after}=onHit([DISRUPTION_ID],{interactive:true,target:{undead:true,creatureType:"Undead",ownerId:"defender",saves:{fort:0,ref:0,will:100}}},"full-attack");
  const req=after.interactiveRolls?.pending.find(r=>r.status==="pending"&&r.continuation.kind==="weapon-disruption-save");
  expect(req).toBeDefined();
  const owner=after.combatants.find(c=>c.id===base.id)!;
  expect(owner.usedFullRound).toBe(true);
  expect(owner.attackSequence?.committed).toBe(true);
  expect(after.log.filter(e=>e.actorId===base.id&&["hit","miss"].includes(e.type))).toHaveLength(1);
  expect(getLegalActions(after,owner.id)).toHaveLength(0);
  const expired=expirePendingRolls(after,(req!.deadlineAtMs??13000)+1).combat;
  expect(logs(expired,"equipment-v8-disruption")).toHaveLength(1);
  expect(logs(expirePendingRolls(expired,30000).combat,"equipment-v8-disruption")).toHaveLength(1);
 });
 it("incapacitation from own Vicious return ends the attack sequence",()=>{
  const {after}=onHit([VICIOUS_ID],{actor:{hp:1,maxHp:1}},"full-attack");
  expect(logs(after,"equipment-v8-vicious-self")).toHaveLength(1);
  expect(after.log.filter(e=>e.actorId===base.id&&["hit","miss"].includes(e.type))).toHaveLength(1);
  expect(after.combatants.find(c=>c.id===base.id)?.hp).toBeLessThanOrEqual(0);
 });

 it("one canonical weapon combines V2 Speed/Holy, V7 Wounding/Thundering and V8 Vicious without duplicate packets",()=>{
  const props=[VICIOUS_ID,"ability-weap-wounding","ability-weap-thundering","ability-weap-speed","ability-weap-holy"];
  const {before,after}=onHit(props,{target:{alignment:"CM"}},"full-attack");
  const atk=before.combatants.find(c=>c.id===base.id)!.attacks[0]!;
  expect(atk.equipmentWeaponV2?.instanceId).toBe(atk.equipmentWeaponV7?.instanceId);
  expect(atk.equipmentWeaponV7?.instanceId).toBe(atk.equipmentWeaponV8?.instanceId);
  const hits=after.log.filter(e=>e.actorId===base.id&&e.type==="hit").length;
  expect(hits).toBeGreaterThan(0);
  expect(logs(after,"equipment-v8-vicious")).toHaveLength(hits);
  expect(logs(after,"equipment-v8-vicious-self")).toHaveLength(hits);
  expect(logs(after,"equipment-v7-wounding")).toHaveLength(hits);
  expect(logs(after,"equipment-v2-holy")).toHaveLength(hits);
  expect(logs(after,"equipment-v3-weapon-speed")).toHaveLength(1);
  const old=JSON.parse(JSON.stringify(before)) as CombatState;
  delete old.combatants.find(c=>c.id===base.id)!.attacks[0]!.equipmentWeaponV7;
  delete old.combatants.find(c=>c.id===base.id)!.attacks[0]!.equipmentWeaponV8;
  const oldAfter=strike(old);
  expect(logs(oldAfter,"equipment-v7-wounding")).toHaveLength(0);
  expect(logs(oldAfter,"equipment-v8-vicious")).toHaveLength(0);
 });
 it("V7 Thundering manual save pauses attack total even with simultaneous Vicious; retry does not duplicate self damage",()=>{
  const props=[VICIOUS_ID,"ability-weap-thundering","ability-weap-wounding"];
  let found:CombatState|undefined;
  for(let seed=1;seed<=250;seed++){
   const before=setup(props,{seed,interactive:true,target:{ownerId:"defender",saves:{fort:100,ref:0,will:0}}});
   const after=strike(before,"full-attack");
   if(after.interactiveRolls?.pending.some(r=>r.status==="pending"&&r.continuation.kind==="equipment-v7-thundering-save")&&after.log.filter(e=>e.actorId===base.id&&["hit","miss"].includes(e.type)).length===1){found=after;break;}
  }
  expect(found).toBeDefined();
  const req=found!.interactiveRolls!.pending.find(r=>r.status==="pending"&&r.continuation.kind==="equipment-v7-thundering-save")!;
  expect(req.visibility).toBe("owner-and-gm");
  expect(logs(found!,"equipment-v8-vicious-self")).toHaveLength(1);
  expect(logs(found!,"equipment-v7-thundering")).toHaveLength(1);
  expect(found!.combatants.find(c=>c.id===base.id)?.attackSequence?.committed).toBe(true);
  const next=applyAction(JSON.parse(JSON.stringify(found)),{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{nowMs:4000,rollResolutionSource:"manual"});
  const replay=applyAction(next,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{nowMs:4500,rollResolutionSource:"manual"});
  expect(logs(replay,"equipment-v7-thundering-save")).toHaveLength(1);
  expect(logs(replay,"equipment-v8-vicious-self")).toHaveLength(1);
 });

});
