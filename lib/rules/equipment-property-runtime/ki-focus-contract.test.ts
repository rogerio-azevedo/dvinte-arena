import {describe,expect,it} from "vitest";
import {getEquipmentAbilityShard} from "@/lib/data/compendium/shards";
import {applyEconomyCommand,previewComposedPurchase} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {FEATS} from "@/lib/data/srd/feats";
import {KI_FOCUS_ID,inspectKiFocusCandidate} from "./ki-focus-contract";
import type {CharacterBuild} from "../types";
function fixture(classId:"monk"|"fighter"="monk",level=16,feats:string[]=[]){
 const base:CharacterBuild={id:"ki-qa",ownerId:"owner",name:"Monge sintético",raceId:"human",classId,level,alignment:"LN",baseScores:{str:14,dex:16,con:12,int:10,wis:16,cha:8},levelScores:{},skillRanks:{},feats,weaponId:"club",armorId:null,shieldId:null,spells:[],gear:{},xp:120000,goldCp:50000000};
 const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",enhancement:1,masterwork:true,specialAbilityIds:[KI_FOCUS_ID]});if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error("purchase failed");
 const eq=equipItemByInstance(bought.build,{slot:"weapon",instanceId:bought.ledgerEntry.instanceId});if(!eq.ok)throw Error(eq.error);
 const actor=combatantFromBuild(eq.build,{x:1,y:1});actor.ownerId="owner";
 return {build:eq.build,actor,attack:actor.attacks.find(a=>a.id===actor.weaponItemId)!};
}
describe("Ki Focus private prerequisite contract",()=>{
 it("remains Consulta, costs +1, no ranged and Stunning Fist has no native effect",()=>{
  expect(getEquipmentAbilityShard().find(x=>x.id===KI_FOCUS_ID)).toMatchObject({support:"reference",pricing:{kind:"bonus-equivalent",bonusEquivalent:1}});
  expect(previewComposedPurchase({mode:"equipment",baseId:"shortbow",masterwork:true,enhancement:1,specialAbilityIds:[KI_FOCUS_ID]}).ok).toBe(false);
  expect(FEATS.find(x=>x.id==="stunning-fist")?.effect).toBe("none");
 });
 it("does not grant any of the wielder's missing native abilities",()=>{
  const f=fixture("fighter",16);for(const ability of ["stunning-fist","ki-strike","quivering-palm"] as const)expect(inspectKiFocusCandidate(f.build,f.actor,f.attack,ability,false)).toEqual({kind:"native-source-absent"});
 });
 it("source-level gates use actual monk class and explicit feat",()=>{
  const low=fixture("monk",3),high=fixture("monk",14);expect(inspectKiFocusCandidate(low.build,low.actor,low.attack,"ki-strike",false)).toEqual({kind:"native-source-absent"});expect(inspectKiFocusCandidate(high.build,high.actor,high.attack,"quivering-palm",false)).toEqual({kind:"native-source-absent"});expect(inspectKiFocusCandidate(high.build,high.actor,high.attack,"stunning-fist",false)).toEqual({kind:"native-source-absent"});
 });
 it("known native sources yield only required host contracts, no action, debit, DR or damage",()=>{
  const f=fixture("monk",16,["stunning-fist"]),b=JSON.stringify(f.actor);for(const ability of ["stunning-fist","ki-strike","quivering-palm"] as const)expect(inspectKiFocusCandidate(f.build,f.actor,f.attack,ability,false)).toMatchObject({kind:"requires-native-host",ability,canExecute:false,grantsAbility:false,treatAsUnarmedOnlyForAbility:true});
  expect(JSON.stringify(f.actor)).toBe(b);
 });
 it("known feat on nonmonk still requires the native Stunning Fist host",()=>{
  const f=fixture("fighter",16,["stunning-fist"]);expect(inspectKiFocusCandidate(f.build,f.actor,f.attack,"stunning-fist",false)).toMatchObject({kind:"requires-native-host",canExecute:false});
 });
 it("malformed source, AMF, other attack, changed owner or melded weapon cannot even propose",()=>{
  const f=fixture("monk",16);
  expect(inspectKiFocusCandidate(f.build,f.actor,f.attack,"ki-strike",true)).toEqual({kind:"ineligible"});expect(inspectKiFocusCandidate(f.build,{...f.actor,ownerId:"other"},f.attack,"ki-strike",false)).toEqual({kind:"ineligible"});expect(inspectKiFocusCandidate(f.build,{...f.actor,meldedEquipment:true},f.attack,"ki-strike",false)).toEqual({kind:"ineligible"});expect(inspectKiFocusCandidate(f.build,f.actor,{...f.attack,unarmed:true},"ki-strike",false)).toEqual({kind:"ineligible"});expect(inspectKiFocusCandidate({...f.build,inventoryInstances:[]},f.actor,f.attack,"ki-strike",false)).toEqual({kind:"ineligible"});
 });
});
