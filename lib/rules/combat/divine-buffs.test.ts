import {describe,expect,test} from "vitest";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyGrimoireCommand} from "@/lib/server/grimoire";
import {extractHeroVitals,applyHeroVitalsToCombatant,advanceHeroVitalsGameTime} from "@/lib/game/gm-campaign/engine";
import {activeEffectAttackBreakdown,activeEffectMeleeDamageBreakdown,effectiveAttackProfileBreakdown} from "../stat-breakdowns";
import type {CharacterBuild,Combatant,AttackProfile} from "../types";
import {resolvePreparedSceneBuff,applyAction,startCombat} from "./engine";
import {makeCombatant} from "./factory";
import {getSpell} from "../spells/catalog";

const map={width:12,height:10,walls:[]};
const abilities={str:14,dex:16,con:14,int:10,wis:18,cha:18};
const build=(level=13,feat="persistent-spell"):CharacterBuild=>({
  id:"qa-cleric",name:"Clérigo QA",ownerId:"qa-user",raceId:"human",classId:"cleric",level,alignment:"NB",
  deityId:"pelor",domains:["domain:sun"],baseScores:abilities,levelScores:{},skillRanks:{concentration:10},
  feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning"],divineMetamagicFeatId:feat,
  weaponId:"mace",armorId:null,shieldId:null,spells:["divine-favor"],xp:78000,
  grimoire:{preparedSpells:{"1":["divine-favor"]},revision:1},
});
function castFavor(hero:Combatant,meta?:{featId:"persistent-spell"|"extend-spell";paidWithDmm:true}) {
 const entry=hero.preparedEntries!.find(e=>e.spellId==="divine-favor"&&!e.spent)!;
 return resolvePreparedSceneBuff({party:[hero],actorId:hero.id,targetId:hero.id,preparedEntryId:entry.entryId,metamagic:meta,map,seed:123,elapsedRounds:1}).party[0]!;
}
const ranged:AttackProfile={id:"bow-qa",name:"Arco QA",kind:"ranged",damage:"1d6",damageType:"piercing",critRange:20,critMultiplier:2,rangeIncrement:60,reachFeet:0,attackBonus:0,damageBonus:0};
const touch:AttackProfile={...ranged,id:"touch",kind:"touch"};

describe("Favor Divino — PHB errata 3.5",()=>{
 test.each([[1,1],[6,2],[9,3],[13,3],[18,3]])("NC %i: sorte +%i em arma e acerto (não dano de magia)",(level,bonus)=>{
   const hero=combatantFromBuild(build(level),{x:2,y:2});
   const buffed=castFavor(hero);
   expect(getSpell("divine-favor")).toMatchObject({target:"self",rangeFeet:0,level:1});
   expect(buffed.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")).toMatchObject({
     durationRounds:10,remainingRounds:10,bonusType:"luck",attackBonus:bonus,weaponDamageBonus:bonus,
   });
   const melee=buffed.attacks[0]!;
   expect(activeEffectAttackBreakdown(buffed,melee).total).toBe(bonus);
   expect(activeEffectAttackBreakdown(buffed,ranged).total).toBe(bonus);
   expect(activeEffectMeleeDamageBreakdown(buffed,melee).total).toBe(bonus);
   expect(activeEffectMeleeDamageBreakdown(buffed,ranged).total).toBe(bonus);
   expect(activeEffectMeleeDamageBreakdown(buffed,touch).total).toBe(0);
   expect(effectiveAttackProfileBreakdown(buffed,ranged).damageBonus-effectiveAttackProfileBreakdown(hero,ranged).damageBonus).toBe(bonus);
 });
 test("DMM Persistente e Estender debitam pool, respeitam duração, sorte não acumula e reidratação não altera ficha",()=>{
   const hero=combatantFromBuild(build(),{x:2,y:2});
   const persisted=castFavor(hero,{featId:"persistent-spell",paidWithDmm:true});
   expect(persisted.turnUndeadRemaining).toBe((hero.turnUndeadRemaining??0)-7);
   const favor=persisted.activeEffects!.find(e=>e.effectSpecId==="spell:divine-favor")!;
   expect(favor).toMatchObject({durationKind:"hours-24",remainingRounds:14400,attackBonus:3,weaponDamageBonus:3});
   persisted.activeEffects!.push({id:"other-luck",effectSpecId:"qa-luck",appliedRound:1,conditions:[],durationRounds:10,remainingRounds:10,bonusType:"luck",attackBonus:2,weaponDamageBonus:2});
   expect(activeEffectAttackBreakdown(persisted,ranged).total).toBe(3);
   expect(activeEffectMeleeDamageBreakdown(persisted,ranged).total).toBe(3);
   const restored=combatantFromBuild(build(),{x:2,y:2});
   const after8=advanceHeroVitalsGameTime(extractHeroVitals(persisted,"2026-12-26T00:00:00Z"),8*3600,"2026-12-26T08:00:00Z",{isLongRest:true});
   applyHeroVitalsToCombatant(restored,after8);
   expect(restored.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")?.remainingRounds).toBe(9600);
   expect(activeEffectMeleeDamageBreakdown(restored,ranged).total).toBe(3);
   const extendHero=combatantFromBuild(build(13,"extend-spell"),{x:2,y:2});
   const extended=castFavor(extendHero,{featId:"extend-spell",paidWithDmm:true});
   expect(extended.turnUndeadRemaining).toBe((extendHero.turnUndeadRemaining??0)-2);
   expect(extended.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")?.durationRounds).toBe(20);
 });
 test("preparo convencional +6 ocupa ocorrência certa e efeito pessoal rejeita aliado",()=>{
   const base=build();
   const prepared=applyGrimoireCommand(base,{action:"prepare",spellId:"divine-favor",slotCircle:7,metamagicFeatId:"persistent-spell"});
   if(!prepared.ok) throw new Error(prepared.error);
   const hero=combatantFromBuild(prepared.build,{x:2,y:2});
   const entry=hero.preparedEntries!.find(e=>e.circle===7)!;
   const ally=combatantFromBuild({...base,id:"ally"},{x:3,y:2});
   const input={party:[hero,ally],actorId:hero.id,targetId:ally.id,preparedEntryId:entry.entryId,map,seed:123,elapsedRounds:1};
   expect(()=>resolvePreparedSceneBuff(input)).toThrow(/pessoal/);
   const actual=resolvePreparedSceneBuff({...input,targetId:hero.id}).party[0]!;
   expect(actual.turnUndeadRemaining).toBe(hero.turnUndeadRemaining);
   expect(actual.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
   expect(actual.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")).toMatchObject({durationRounds:14400,metamagic:{paidWithDmm:false}});
 });
 test("motor real de dano de arco recebe +3, com RNG igual e sem multiplicador crítico",()=>{
   const hero=combatantFromBuild(build(),{x:2,y:2}); hero.attacks=[ranged];hero.initiativeBonus=99;hero.bab=20;
   const buffed=castFavor(hero);
   const foe=makeCombatant({id:"qa-foe",name:"Alvo",team:"monsters",kind:"monster",position:{x:5,y:2},abilities,bab:0,hp:100,attacks:[]});
   const fight=(actor:Combatant)=>{
     const state=startCombat({party:[actor],monsters:[foe],map,seed:300});
     return applyAction(state,{type:"attack",actorId:actor.id,targetId:foe.id,attackId:ranged.id});
   };
   const normal=fight(hero), boosted=fight(buffed);
   expect(normal.combatants.find(c=>c.id===foe.id)!.hp-boosted.combatants.find(c=>c.id===foe.id)!.hp).toBe(3);
 });
});
