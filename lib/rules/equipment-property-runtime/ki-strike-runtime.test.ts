import {describe,it,expect} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {getEquipmentAbilityShard} from "@/lib/data/compendium/shards";
import {applyAction,startCombat} from "../combat/engine";
import {makeCombatant} from "../combat/factory";
import {getCombatantEquipmentProfile} from "../wild-shape-equipment";
import {bypassesDrClause} from "../ability-damage";
import type {CharacterBuild,Combatant} from "../types";
import {KI_FOCUS_ID,kiStrikeDrQualifiers} from "./ki-strike-runtime";
type Kind="unarmed"|"focus"|"normal";
function fixture(level:number,kind:Kind,classId:CharacterBuild["classId"]="monk",classes?:CharacterBuild["classes"]){
 const base:CharacterBuild={id:"monk-qa",ownerId:"owner-qa",name:"Monk QA",classId,level,...(classes?{classes}:{}),raceId:"human",alignment:"LN",
  baseScores:{str:18,dex:14,con:14,int:10,wis:16,cha:8},levelScores:{},skillRanks:{},feats:[],
  weaponId:kind==="unarmed"?"unarmed-strike":"mace",armorId:null,shieldId:null,spells:[],gear:{},xp:120000,goldCp:50_000_000};
 let build=base;
 if(kind==="unarmed")build={...base,inventoryInstances:[{instanceId:"qa-unarmed",itemId:"unarmed-strike",quantity:1,identified:true,origin:"starting",boundSlot:"weapon",rulesVersion:"srd-3.5-v1",resolved:{namePt:"Ataque desarmado",slot:"weapon",summaryPt:"Fixture ataque desarmado",magical:false,priceCp:null,weightLb:0,support:"automated",bonuses:[],baseId:"unarmed-strike",twoHanded:false,proficiency:"simple",weaponStats:{kind:"melee",damageMedium:"1d3",damageSmall:"1d2",damageType:"bludgeoning",critRange:20,critMultiplier:2,rangeIncrement:0,light:true}}}]};
 if(kind==="focus"){
  const purchased=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",enhancement:1,masterwork:true,specialAbilityIds:[KI_FOCUS_ID]});
  if(!purchased.ok||!purchased.ledgerEntry?.instanceId)throw Error("Synthetic purchase failed");
  const equipped=equipItemByInstance(purchased.build,{slot:"weapon",instanceId:purchased.ledgerEntry.instanceId});
  if(!equipped.ok)throw Error(equipped.error);
  build=equipped.build;
 }
 return combatantFromBuild(build,{x:2,y:2});
}
function strike(actor:Combatant,bypass:string,targetPatch:Partial<Combatant>={}){
 for(let seed=1;seed<80;seed++){
  const target=makeCombatant({id:"target",name:"Target QA",team:"monsters",position:{x:3,y:2},creatureType:"Humanoid",hp:1000,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  Object.assign(target,{damageReduction:100,damageReductionBypass:bypass},targetPatch);
  const state=startCombat({seed,party:[structuredClone(actor)],monsters:[target],map:{width:10,height:10,walls:[]},rulesVersion:"checks-v3"});
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  const after=applyAction(state,{type:"attack",actorId:actor.id,attackId:actor.attacks[0]!.id,targetId:target.id});
  if(after.log.some(e=>e.type==="hit"&&e.actorId===actor.id)){
   const victim=after.combatants.find(x=>x.id===target.id)!;
   return 1000-victim.hp;
  }
 }
 throw Error("no hit");
}
describe("Ki Strike is a native monk ability, Ki Focus channels only qualifying DR traits",()=>{
 it("unarmed magic at monk 4, lawful at 10, adamantine at 16 through real attacks",()=>{
  expect(strike(fixture(3,"unarmed"),"magic")).toBe(0);
  expect(strike(fixture(4,"unarmed"),"magic")).toBeGreaterThan(0);
  expect(strike(fixture(9,"unarmed"),"lawful")).toBe(0);
  expect(strike(fixture(10,"unarmed"),"lawful")).toBeGreaterThan(0);
  expect(strike(fixture(15,"unarmed"),"adamantine")).toBe(0);
  expect(strike(fixture(16,"unarmed"),"adamantine")).toBeGreaterThan(0);
 });
 it("certified purchased Ki Focus channels native lawful/adamantine without replacing weapon damage",()=>{
  expect(strike(fixture(9,"focus"),"lawful")).toBe(0);
  expect(strike(fixture(10,"focus"),"lawful")).toBeGreaterThan(0);
  expect(strike(fixture(15,"focus"),"adamantine")).toBe(0);
  const actor=fixture(16,"focus");
  expect(strike(actor,"lawful and adamantine")).toBeGreaterThan(0);
  expect(actor.attacks[0]?.unarmed).not.toBe(true);expect(actor.attacks[0]?.damage).toBe("1d6");
  expect(strike(actor,"silver")).toBe(0);
  expect(strike(fixture(16,"normal"),"lawful")).toBe(0);
  expect(strike(fixture(16,"focus","fighter"),"lawful")).toBe(0);
 });
 it("depends on class levels, not total level or a forged snapshot of equipment",()=>{
  const actor=fixture(16,"focus","monk",[{classId:"monk",level:3},{classId:"fighter",level:13}]);
  expect(actor.kiStrikeMonkLevel).toBeUndefined();expect(strike(actor,"lawful")).toBe(0);
  const real=fixture(16,"focus"),attack=real.attacks[0]!;
  const proof=getCombatantEquipmentProfile(real)?.items.find(x=>x.slot==="weapon")?.weaponV2Evidence;
  if(!proof)throw Error("Missing forged weapon evidence");
  expect(kiStrikeDrQualifiers(real,attack,false).adamantine).toBe(true);
  expect(kiStrikeDrQualifiers(real,{...attack,equipmentPhysicalInstanceId:"different"},false).adamantine).toBe(false);
  expect(kiStrikeDrQualifiers({...real,kiStrikeMonkLevel:undefined},attack,false).adamantine).toBe(false);
  expect(kiStrikeDrQualifiers({...real,meldedEquipment:true},attack,false).adamantine).toBe(false);
  proof.propertyIds.push("fake");
  expect(kiStrikeDrQualifiers(real,attack,false).adamantine).toBe(false);
 });
 it("antimagic suppresses Su qualification; adamantine qualifier is additive and not an actual material",()=>{
  const actor=fixture(16,"focus"),field={id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,remainingRounds:20,conditions:[],antimagicFieldRadiusFeet:10};
  expect(strike(actor,"lawful",{activeEffects:[field]})).toBe(0);
  expect(kiStrikeDrQualifiers(actor,actor.attacks[0]!,true).adamantine).toBe(false);
  expect(bypassesDrClause("silver and adamantine",{material:"silver",adamantineDrBypass:true})).toBe(true);
  expect(bypassesDrClause("silver",{adamantineDrBypass:true})).toBe(false);
  expect(actor.attacks[0]?.material).toBeUndefined();
 });
 it("honest catalogue remains reference, no grant of Stunning Fist or Quivering Palm",()=>{
  expect(getEquipmentAbilityShard().find(x=>x.id===KI_FOCUS_ID)?.support).toBe("reference");
  const actor=fixture(16,"focus");expect(actor.feats.includes("stunning-fist")).toBe(false);
 });
});
