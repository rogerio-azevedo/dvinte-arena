import { describe, expect, test } from "vitest";
import { initialSave, newHero, projectCoopStateForPlayer, transition } from "./rules";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { startCombat } from "@/lib/rules/combat/engine";
import { createInitialSessionVisionState } from "@/lib/rules/vision";
import { campaignActionTargetsVisible, projectCampaignCombatForViewer, resolveCampaignActionWithFogBump } from "@/lib/campaign/vision";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import type { Combatant, CombatAction } from "@/lib/rules/types";

const now="2026-12-26T12:00:00.000Z";
const hiddenId="enemy-privacy-001";
const hiddenName="SEGREDO HISTORIA 001";
function fixture() {
  const a=newHero({userId:"player-a",classId:"fighter",hero:null},5,"fixture-a",21);
  const b=newHero({userId:"player-b",classId:"fighter",hero:null},5,"fixture-b",22);
  const make=(id:string,team:Combatant["team"],x:number,y:number,ownerId?:string)=>makeCombatant({
    id,name:id===hiddenId?hiddenName:id,team,kind:team==="party"?"pc":"monster",ownerId,position:{x,y},
    hp:100,bab:5,abilities:{str:14,dex:10,con:12,int:10,wis:10,cha:10},
    attacks:[{id:"sword",name:"Espada",kind:"melee",reachFeet:5,rangeIncrement:0,attackBonus:0,damageBonus:0,
      damage:"1d8",damageType:"slashing",critRange:20,critMultiplier:2}]});
  const heroA=make(a.id,"party",3,3,"player-a"), heroB=make(b.id,"party",3,4,"player-b");
  const unseen=make(hiddenId,"monsters",4,3);
  const other=make("other-enemy-visible","monsters",2,3);
  const combat=startCombat({seed:24,party:[heroA,heroB],monsters:[unseen,other],map:{width:12,height:10,walls:[]}});
  const hA=combat.combatants.find(c=>c.id===a.id)!;
  const hB=combat.combatants.find(c=>c.id===b.id)!;
  const hidden=combat.combatants.find(c=>c.id===hiddenId)!;
  hidden.activeEffects=[
    {id:"invisibility",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:10,conditions:[]},
    {id:"secret-light",effectSpecId:"spell:light",appliedRound:1,remainingRounds:10,conditions:[]},
  ];
  hB.activeEffects=[{id:"see-invisibility",effectSpecId:"spell:see-invisibility",appliedRound:1,conditions:[]}];
  hA.activeEffects=[{id:`buff-${hiddenId}`,effectSpecId:"spell:bless",sourceActorId:hiddenId,
    sourceLabel:hiddenName,appliedRound:1,conditions:[]}];
  hA.aooMovementFrom=[hiddenId];
  combat.log.push({type:"info",actorId:hiddenId,message:hiddenName+" observa a equipe."});
  combat.log.push({type:"move",actorId:a.id,targetId:hiddenId,message:"Esbarra em "+hiddenName});
  combat.actionLog.push({type:"attack",actorId:hiddenId,targetId:a.id,attackId:"sword"});
  combat.lastMove={actorId:hiddenId,path:[{x:4,y:2},{x:4,y:3}]};
  combat.zones=[{id:`zone-${hiddenId}`,kind:"web",sourceActorId:hiddenId,cells:["4,3"],expiresRound:4}];
  combat.turnIndex=combat.initiative.findIndex(i=>i.id===a.id);
  const vision=createInitialSessionVisionState({enabled:true,mode:"individual",ambientLight:"bright"});
  const save:CampaignSaveV1={...initialSave(a,{version:1,startingLevel:5,difficulty:"explorer"},now),
    party:[a,b], phase:"combat",activeCombat:combat,activeCombatVision:vision};
  return {save,combat,vision,a,b,hA,hB,hidden};
}

describe("História co-op · projeção autoritativa",()=>{
 test("duas perspectivas, fonte de luz e log sem ID/posição de invisível; detecção real compartilha apenas no modo party",()=>{
   const {save,combat,vision,a,b}=fixture();
   const pA=projectCoopStateForPlayer(save,"player-a");
   const pB=projectCoopStateForPlayer(save,"player-b");
   const json=JSON.stringify(pA);
   expect(json).not.toContain(hiddenId);
   expect(json).not.toContain(hiddenName);
   expect(json).not.toContain("secret-light");
   expect(pA.progress.activeCombat?.combatants.some(c=>c.id===b.id)).toBe(true);
   expect(pA.progress.activeCombat?.combatants.some(c=>c.id==="other-enemy-visible")).toBe(true);
   expect(pA.progress.activeCombat?.combatants.some(c=>c.id===hiddenId)).toBe(false);
   expect(pA.progress.activeCombat?.actionLog).toEqual([]);
   expect(pA.progress.activeCombat?.lastMove).toBeUndefined();
   expect(pA.progress.activeCombat?.zones?.[0]?.sourceActorId).toBe("origem-oculta");
   expect(pA.combatVision?.visibleLightSources.some(l=>l.id.includes(hiddenId))).toBe(false);
   expect(pB.progress.activeCombat?.combatants.some(c=>c.id===hiddenId)).toBe(true);
   expect(pB.combatVision?.visibleLightSources.some(l=>l.id.includes(hiddenId))).toBe(true);
   expect(combat.combatants.find(c=>c.id===a.id)?.activeEffects?.[0]?.sourceActorId).toBe(hiddenId);
   vision.mode="party";
   expect(projectCoopStateForPlayer(save,"player-a").progress.activeCombat?.combatants.some(c=>c.id===hiddenId)).toBe(true);
   vision.mode="individual";
   vision.gmOverride.forcedHidden=["4,3"];
   expect(JSON.stringify(projectCoopStateForPlayer(save,"player-b"))).not.toContain(hiddenId);
 });
 test("campo antimagia suprime sentidos e invisibilidade sem revelar portador oculto nem gastar duração",()=>{
   const {save,combat,vision,hB,hidden}=fixture();
   const source=combat.combatants.find(c=>c.id==="other-enemy-visible")!;
   source.activeEffects=[{id:"SECRET_FIELD",effectSpecId:"spell:antimagic-field",antimagicFieldRadiusFeet:10,
     remainingRounds:7,appliedRound:1,conditions:[]}];
   vision.gmOverride.forcedHidden=["2,3"];
   hidden.position={x:6,y:3};
   const before=JSON.stringify(combat.combatants.map(c=>c.activeEffects));
   const inField=projectCoopStateForPlayer(save,"player-b");
   expect(JSON.stringify(inField)).not.toContain(source.id);
   expect(JSON.stringify(inField)).not.toContain("SECRET_FIELD");
   expect(JSON.stringify(inField)).not.toContain(hiddenId);
   hB.position={x:5,y:4};
   const outside=projectCoopStateForPlayer(save,"player-b");
   expect(outside.progress.activeCombat?.combatants.some(c=>c.id===hiddenId)).toBe(true);
   expect(JSON.stringify(outside)).not.toContain(source.id);
   hidden.position={x:4,y:3};
   const suppressedTarget=projectCoopStateForPlayer(save,"player-a");
   expect(suppressedTarget.progress.activeCombat?.combatants.some(c=>c.id===hiddenId)).toBe(true);
   expect(suppressedTarget.combatVision?.visibleLightSources.some(l=>l.id.includes(hiddenId))).toBe(false);
   expect(JSON.stringify(suppressedTarget)).not.toContain(source.id);
   expect(JSON.stringify(combat.combatants.map(c=>c.activeEffects))).toBe(before);
   hidden.position={x:6,y:3};
   expect(JSON.stringify(projectCoopStateForPlayer(save,"player-a"))).not.toContain(hiddenId);
   expect(projectCoopStateForPlayer(save,"player-b").combatVision?.visibleLightSources.some(l=>l.id.includes(hiddenId))).toBe(true);
   expect(JSON.stringify(combat.combatants.map(c=>c.activeEffects))).toBe(before);
 });
 test("alvos desconhecidos e ocultos, sequência e hold forjados recusados igualmente, sem consumir recursos",()=>{
   const {save,combat,vision,a,b}=fixture();
   const before=JSON.stringify(save);
   const direct=(id:string):CombatAction=>({type:"attack",actorId:a.id,targetId:id,attackId:"sword"});
   expect(campaignActionTargetsVisible(combat,direct("other-enemy-visible"),vision,[a.id])).toBe(true);
   for (const action of [direct(hiddenId),direct("desconhecido"),{
     type:"full-attack" as const,actorId:a.id,targetId:"other-enemy-visible",sequence:[{slotId:"one",attackId:"sword",targetId:hiddenId}]},
     {type:"grapple-release" as const,actorId:a.id,holdId:"inventado"}]) {
     expect(()=>transition(save,"player-a",true,{type:"act",action},now)).toThrow(/^denied$/);
     expect(JSON.stringify(save)).toBe(before);
   }
   expect(campaignActionTargetsVisible(combat,{...direct(hiddenId),actorId:b.id},vision,[b.id])).toBe(true);
   expect(()=>resolveCampaignActionWithFogBump({combat,vision,action:direct(hiddenId),viewerHeroIds:[a.id]})).toThrow("Ação indisponível");
   expect(JSON.stringify(save)).toBe(before);
 });
 test("Expulsar/repreender indisponível sob Fog de história, independente de inimigo oculto",()=>{
   const {save,combat,vision,a,hA,hidden}=fixture();
   Object.assign(hA,{turnUndeadLevel:9,turnUndeadMax:3,turnUndeadRemaining:3,turnUndeadSpent:0,
     turnUndeadMode:"turn",turnUndeadHasHolySymbol:true,greaterTurningMax:2,greaterTurningRemaining:2});
   Object.assign(hidden,{undead:true,creatureType:"Undead",hitDiceCount:5,turnResistance:0});
   const initialEffects=structuredClone(hidden.activeEffects);
   for (const type of ["turn-undead","greater-turn-undead"] as const) {
   const action:CombatAction={type,actorId:a.id};
   for (const visible of [false,true]) {
     hidden.activeEffects=visible?[]:structuredClone(initialEffects);
     const before=JSON.stringify(save);
     expect(campaignActionTargetsVisible(combat,action,vision,[a.id])).toBe(false);
     expect(()=>transition(save,"player-a",true,{type:"act",action},now)).toThrow(/^denied$/);
     expect(()=>resolveCampaignActionWithFogBump({combat,vision,action,viewerHeroIds:[a.id]})).toThrow("Ação indisponível");
     expect(JSON.stringify(save)).toBe(before);
     expect(hA.turnUndeadRemaining).toBe(3);
     expect(hA.greaterTurningRemaining).toBe(2);
   }
   expect(campaignActionTargetsVisible(combat,action,{...vision,mode:"off"},[a.id])).toBe(true);
   }
 });
 test("Giratório atinge apenas alvos detectados, mesmo quando invisível está adjacente",()=>{
   const {combat,vision,a,hA,hidden}=fixture();
   hA.feats.push("whirlwind-attack");
   hA.attacks[0]!.attackBonus=30;
   const action:CombatAction={type:"full-attack",actorId:a.id,targetId:"other-enemy-visible",attackId:"sword",style:"whirlwind"};
   const result=resolveCampaignActionWithFogBump({combat,vision,action,viewerHeroIds:[a.id]}).combat;
   expect(result.log.slice(combat.log.length).some(e=>e.targetId==="other-enemy-visible")).toBe(true);
   expect(result.log.slice(combat.log.length).some(e=>e.targetId===hiddenId)).toBe(false);
   expect(result.combatants.find(c=>c.id===hiddenId)?.hp).toBe(hidden.hp);
   hA.activeEffects!.push({id:"see-self",effectSpecId:"spell:see-invisibility",appliedRound:1,conditions:[]});
   const visible=resolveCampaignActionWithFogBump({combat,vision,action,viewerHeroIds:[a.id]}).combat;
   expect(visible.log.slice(combat.log.length).some(e=>e.targetId===hiddenId)).toBe(true);
 });
 test("AoO e Escudo Infernal não exportam referências secundárias ocultas",()=>{
   const {combat,vision,a,b}=fixture();
   combat.pendingAoo={reactorId:b.id,moverId:a.id,from:{x:3,y:3},reason:"movimento",remainingPath:[{x:4,y:3}],
     remainingReactorIds:[hiddenId],interrupted:{type:"charge",actorId:a.id,targetId:hiddenId},moveOpts:{}};
   combat.pendingHellfireShield={attackerId:hiddenId,defenderId:a.id,triggerReason:"ataque",saveDc:14,damageDice:"2d6",conCost:1};
   const projected=projectCampaignCombatForViewer({combat,vision,viewerHeroIds:[a.id],stripSecrets:true});
   expect(projected.combat.pendingAoo?.reactorId).toBe(b.id);
   expect(JSON.stringify(projected.combat)).not.toContain(hiddenId);
   expect(projected.combat.pendingAoo?.remainingPath).toEqual([]);
   expect(projected.combat.pendingHellfireShield).toBeUndefined();
   expect(combat.pendingAoo?.interrupted.targetId).toBe(hiddenId);
 });
});
