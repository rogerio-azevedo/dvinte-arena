import {expect,test} from "vitest";
import {buildBaltazarCandidateExecutableBlueprint} from "@/lib/game/baltazar-legacy";
import {compileAndValidateCharacterBlueprint} from "@/lib/server/gm-copilot/character-build";
import {combatantFromBuild} from "@/lib/game/build-character";
import {certifyHellfireWandPractice,executeCertifiedHellfireWandPractice} from "@/lib/game/hellfire-wand-practice";
import {applyAction,executeDetachedHellfireWandEnlarge,getLegalActions,startCombat} from "./engine";
import {makeCombatant} from "./factory";
import type {InventoryItemInstance} from "@/lib/data/compendium/schema";
import type {CombatState} from "../types";

function fixture(){
 const result=compileAndValidateCharacterBlueprint(buildBaltazarCandidateExecutableBlueprint({bindNaberius:false,ectoplasmicSkinAsfAppliesToWarlock:true}),{seed:2701,allowLegacyImport:true,legacyImportActor:{userId:"synthetic",campaignId:"synthetic"}});
 expect(result.valid).toBe(true);
 const wand:InventoryItemInstance={instanceId:"wand-one",itemId:"wand-magic-missile-5th",quantity:1,charges:3,maxCharges:50,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1",resolved:{namePt:"Varinha Mísseis Mágicos (NC5)",slot:"consumable",summaryPt:"Varinha NC 5",magical:true,priceCp:375000,weightLb:0,support:"automated",bonuses:[],baseId:"magic-missile",consumable:true}};
 const build={...result.build!,id:"synthetic-baltazar",ownerId:"synthetic-owner",weaponId:"dagger",secondaryWeaponId:null,shieldId:null,skillRanks:{...result.build!.skillRanks,"use-magic-device":12},bag:[wand.itemId],inventoryInstances:[wand,{...wand,instanceId:"wand-two"}]};
 const actor=combatantFromBuild(build,{x:2,y:2}),target=makeCombatant({id:"target",name:"Alvo sintético",team:"monsters",kind:"monster",position:{x:42,y:2},hp:100,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
 const state=startCombat({seed:42,party:[actor],monsters:[target],map:{width:80,height:8,walls:[]}});state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);state.weaponThrowingPractice=true;
 const request={runId:"isolated-qa",actorId:actor.id,ownerId:build.ownerId,instanceId:wand.instanceId,itemId:wand.itemId};
 const witness=certifyHellfireWandPractice(build,state,request,0);expect(witness).not.toBeNull();
 const input={authorizedHost:true,request,witness:witness!,operationId:"op-one",targetId:target.id,expectedRound:state.round,expectedTurnIndex:state.turnIndex,expectedRngState:state.rngState,expectedCharges:3,expectedRemaining:actor.hellfireInfusionRemaining!,method:"umd-take10" as const,metamagic:"enlarge" as const};
 return {build,state,actorId:actor.id,targetId:target.id,input};
}
function owner(s:CombatState,id:string){return s.combatants.find(c=>c.id===id)!;}
test("detached Enlarge actual attack reaches 200ft with legitimate Take10, pays one of exact charges and swift only once",()=>{
 const {build,state,actorId,targetId,input}=fixture();
 const before=JSON.stringify(state);
 expect(getLegalActions(state,actorId).some(a=>a.type==="use-item"&&a.targetId===targetId)).toBe(false);
 expect(getLegalActions(state,actorId).some(a=>a.type==="hellfire-infusion")).toBe(false);
 expect(()=>applyAction(state,{type:"hellfire-infusion",actorId,infusionMetamagic:"enlarge"})).toThrow();
 const {witness:proof,...hostInput}=input;
 expect(proof.umdRanks).toBe(12);
 const result=executeCertifiedHellfireWandPractice(build,state,hostInput,0),next=result.combat,after=owner(next,actorId);
 expect(owner(next,targetId).hp).toBeLessThan(100);
 expect(next.log.filter(l=>l.type==="damage"&&l.targetId===targetId).at(-1)?.dice).toHaveLength(3);
 expect(after.consumableInstances?.map(i=>i.charges)).toEqual([2,3]);
 expect(after.usedItemInstances).toEqual([{itemId:input.request.itemId,instanceId:"wand-one",chargesSpent:1}]);
 expect(after.hellfireInfusionRemaining).toBe(input.expectedRemaining-1);expect(after.usedStandard&&after.usedMove&&after.usedSwiftAction).toBe(true);
 expect(after.abilityDamage).toEqual(owner(state,actorId).abilityDamage);expect(result.receipt).toMatchObject({held:true,instanceId:"wand-one",rangeFeet:300,chargesSpent:1,dailySpent:1});
 expect(()=>executeDetachedHellfireWandEnlarge(next,input)).toThrow();
 expect(executeDetachedHellfireWandEnlarge(state,input)).toEqual(result); // deterministic detached replay, not a durable CAS proof
 expect(JSON.stringify(state)).toBe(before);
});
test("rejects other owner, insufficient UMD, inaccessible scope, held weapon/no swift, stale identity and target RM without changing resources",()=>{
 const {state,actorId,targetId,input,build}=fixture();const before=JSON.stringify(state);
 for(const bad of [{...input,authorizedHost:false},{...input,expectedCharges:2},{...input,expectedRemaining:0},{...input,witness:{...input.witness,umdModifier:9}},{...input,witness:{...input.witness,ownerId:"wrong"}}])expect(()=>executeDetachedHellfireWandEnlarge(state,bad)).toThrow();
 for(const mutation of [(s:CombatState)=>{delete s.weaponThrowingPractice;},(s:CombatState)=>{owner(s,actorId).weaponTwoHanded=true;},(s:CombatState)=>{owner(s,actorId).usedSwiftAction=true;},(s:CombatState)=>{owner(s,targetId).spellResistance=1;},(s:CombatState)=>{owner(s,targetId).position.x=68;}]){
  const modified=structuredClone(state);mutation(modified);const snapshot=JSON.stringify(modified);expect(()=>executeDetachedHellfireWandEnlarge(modified,input)).toThrow();expect(JSON.stringify(modified)).toBe(snapshot);
 }
 expect(certifyHellfireWandPractice({...build,inventoryInstances:[]},state,input.request,0)).toBeNull();
 const {witness:ignoredProof,...hostInput}=input;
 expect(ignoredProof.umdRanks).toBe(12);
 expect(()=>executeCertifiedHellfireWandPractice({...build,skillRanks:{...build.skillRanks,"use-magic-device":0}},state,hostInput,0)).toThrow();
 expect(JSON.stringify(state)).toBe(before);
});

import {commitLocalHellfireWandPractice,dispatchLocalHellfireWandPractice,getLocalHellfireWandActions,LOCAL_HELLFIRE_WAND_JOURNAL,localHellfireAcceptsOrdinaryAction,restoreLocalHellfireWandPractice,startLocalHellfireWandPractice} from "@/lib/game/local-hellfire-wand-host";
function memoryStorage(){const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};}
test("opt-in local host selects exact wand, writes journal before restore, tracks depleted instance and requires real stow",()=>{
 const {state,actorId,targetId,build}=fixture();const storage=memoryStorage();
 expect(startLocalHellfireWandPractice(state,[build],storage,"run",false)).toBe(state);
 // One remaining charge in wand-one, another physical wand stays unchanged.
 owner(state,actorId).consumableInstances![0]!.charges=1;
 const b={...build,inventoryInstances:build.inventoryInstances!.map(i=>i.instanceId==="wand-one"?{...i,charges:1}:i)};
 const base=JSON.stringify(b),s=startLocalHellfireWandPractice(state,[b],storage,"run",true);
 expect(s.localHellfireWandPractice).toBeTruthy();
 const acts=getLocalHellfireWandActions(s,actorId);expect(acts.map(a=>a.consumableInstanceId)).toEqual(["wand-one","wand-two"]);
 const action=acts[0]!;expect(()=>applyAction(s,action)).toThrow();
 const launched=commitLocalHellfireWandPractice(s,dispatchLocalHellfireWandPractice(s,action),storage);
 expect(owner(launched,targetId).hp).toBeLessThan(100);expect(owner(launched,actorId).consumableInstances!.map(i=>i.charges)).toEqual([0,3]);
 expect(launched.localHellfireWandPractice?.heldInstanceId).toBe("wand-one");
 expect(getLocalHellfireWandActions(launched,actorId)).toEqual([]);
 expect(localHellfireAcceptsOrdinaryAction(launched,{type:"cast",actorId,spellId:"magic-missile"})).toBe(false);
 expect(localHellfireAcceptsOrdinaryAction(launched,{type:"end-turn",actorId})).toBe(true);
 expect(restoreLocalHellfireWandPractice(JSON.parse(JSON.stringify(launched)),storage,true)).toEqual(JSON.parse(JSON.stringify(launched)));
 expect(()=>restoreLocalHellfireWandPractice(s,storage,true)).toThrow();
 expect(()=>restoreLocalHellfireWandPractice(launched,storage,false)).toThrow();
 expect(commitLocalHellfireWandPractice(s,dispatchLocalHellfireWandPractice(s,action),storage)).toEqual(launched);
 expect(()=>dispatchLocalHellfireWandPractice(launched,action)).toThrow();
 let next=commitLocalHellfireWandPractice(launched,applyAction(launched,{type:"end-turn",actorId}),storage);
 if(next.initiative[next.turnIndex]?.id!==actorId)next=commitLocalHellfireWandPractice(next,applyAction(next,{type:"end-turn",actorId:next.initiative[next.turnIndex]!.id}),storage);
 const stow=getLocalHellfireWandActions(next,actorId).find(a=>a.type==="hellfire-practice-stow");expect(stow).toBeTruthy();
 const stowed=commitLocalHellfireWandPractice(next,dispatchLocalHellfireWandPractice(next,stow!),storage);
 expect(stowed.localHellfireWandPractice?.heldInstanceId).toBeUndefined();expect(owner(stowed,actorId).usedMove).toBe(true);expect(owner(stowed,actorId).usedStandard).toBe(false);
 expect(getLocalHellfireWandActions(stowed,actorId)).toEqual([]);expect(JSON.stringify(b)).toBe(base);
 storage.removeItem(LOCAL_HELLFIRE_WAND_JOURNAL);expect(()=>restoreLocalHellfireWandPractice(stowed,storage,true)).toThrow();
});
