import {describe,expect,test} from "vitest";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyGrimoireCommand} from "@/lib/server/grimoire";
import {projectAuthorizedEffectiveSheetView} from "../effective-sheet";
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

import {effectiveBab} from "../base-attack";
import {effectiveAbilityScoreFast} from "../ability-breakdown";
import {applyDamage,tickActiveEffects} from "../conditions";
import {syncLegacyCombatantBuffFields} from "../stat-breakdowns";
import {powerAttackValue} from "./feats";
import {buildCanonicalAttackSequenceSlots} from "./engine";

function powerBuild():CharacterBuild {
 const b=build();
 return {...b,feats:[...b.feats,"power-attack"],spells:["divine-power","aid","bulls-strength"],grimoire:{preparedSpells:{"4":["divine-power","divine-power"],"2":["aid","bulls-strength"]},revision:1}};
}
function castBuff(hero:Combatant,spellId:string,meta?:{featId:"persistent-spell"|"extend-spell";paidWithDmm:true},elapsedRounds=1){
 const entry=hero.preparedEntries!.find(e=>e.spellId===spellId&&!e.spent)!;
 return resolvePreparedSceneBuff({party:[hero],actorId:hero.id,targetId:hero.id,preparedEntryId:entry.entryId,metamagic:meta,map,seed:123,elapsedRounds}).party[0]!;
}
describe("Poder Divino — BBA efetivo, melhoria de Força e PV por fonte",()=>{
 test("BBA real sobe 9→13 (3 ataques), +6 FOR sem acumular Força do Touro e PV = NC, não nível",()=>{
   const b=powerBuild(), hero=combatantFromBuild(b,{x:2,y:2});
   // Progressão divina de NC oito e nível de personagem 13 são distintos.
   hero.casterProgressions!.find(p=>p.listId==="cleric")!.casterLevel=8;
   const bull=castBuff(hero,"bulls-strength"), power=castBuff(bull,"divine-power",undefined,2);
   expect(hero.bab).toBe(9);
   expect(power.bab).toBe(9);
   expect(effectiveBab(power)).toBe(13);
   expect(effectiveAbilityScoreFast(power,"str")).toBe(20);
   expect(power.tempHp).toBe(8);
   expect(power.hp).toBe(hero.hp);
   expect(power.maxHp).toBe(hero.maxHp);
   expect(power.activeEffects?.find(e=>e.effectSpecId==="spell:divine-power")).toMatchObject({remainingRounds:8,baseAttackBonusEqualsLevel:true});
   const foe=makeCombatant({id:"foe",name:"Alvo",team:"monsters",kind:"monster",position:{x:3,y:2},abilities,bab:0,hp:100,attacks:[]});
   const fight=startCombat({party:[power],monsters:[foe],map,seed:321});
   expect(buildCanonicalAttackSequenceSlots(fight,power,power.attacks[0]!).slots.map(s=>s.penalty)).toEqual([0,-5,-10]);
   expect(effectiveAttackProfileBreakdown(power,power.attacks[0]!).iterativeBonuses).toHaveLength(3);
   power.powerAttack=13;expect(powerAttackValue(power)).toBe(13);
   const e=power.activeEffects!.find(e=>e.effectSpecId==="spell:divine-power")!;
   e.remainingRounds=1;delete e.remainingSeconds;
   tickActiveEffects(power);
   expect(effectiveBab(power)).toBe(9);
   expect(effectiveAbilityScoreFast(power,"str")).toBe(18); // Força do Touro permanece.
   expect(powerAttackValue(power)).toBe(9);
   expect(power.tempHp).toBe(0);
   expect(power.hp).toBe(hero.hp);
 });
 test("fontes diferentes de PV somam, mesma magia não acumula, dano retira fonte mais antiga, dissipação só retira sua fonte",()=>{
   const hero=combatantFromBuild(powerBuild(),{x:2,y:2});
   const aid=castBuff(hero,"aid");
   const aidHp=aid.tempHp!;
   const power=castBuff(aid,"divine-power",undefined,2);
   expect(power.tempHp).toBe(aidHp+13);
   expect(power.tempHpSources?.map(p=>p.sourceId)).toEqual(["spell:aid","spell:divine-power"]);
   applyDamage(power,aidHp+3,{ignoreDr:true});
   expect(power.tempHp).toBe(10);
   expect(power.hp).toBe(hero.hp);
   expect(power.tempHpSources?.map(p=>[p.sourceId,p.remaining])).toEqual([["spell:divine-power",10]]);
   const reset=castBuff(power,"divine-power",undefined,3);
   expect(reset.tempHp).toBe(13); // nova aplicação não soma com saldo 10.
   expect(reset.tempHpSources?.length).toBe(1);
   const powerFirst=castBuff(hero,"divine-power");
   const aidAfter=castBuff(powerFirst,"aid",undefined,2);
   applyDamage(aidAfter,5,{ignoreDr:true});
   expect(aidAfter.tempHpSources?.[0]).toMatchObject({sourceId:"spell:divine-power",remaining:8});
   const survivingAid=aidAfter.tempHpSources!.find(p=>p.sourceId==="spell:aid")!.remaining;
   aidAfter.activeEffects=aidAfter.activeEffects!.filter(e=>e.effectSpecId!=="spell:divine-power");
   syncLegacyCombatantBuffFields(aidAfter);
   expect(aidAfter.tempHp).toBe(survivingAid);
   expect(aidAfter.hp).toBe(hero.hp);
 });
 test("Persistente permanece 24h e reidrata pool de PV parcialmente gasto, BBA e Força sem recarregar",()=>{
   const b=powerBuild(), hero=combatantFromBuild(b,{x:2,y:2});
   const power=castBuff(hero,"divine-power",{featId:"persistent-spell",paidWithDmm:true});
   expect(power.turnUndeadRemaining).toBe((hero.turnUndeadRemaining??0)-7);
   applyDamage(power,5,{ignoreDr:true});
   expect(power.tempHp).toBe(8);
   const vitals=extractHeroVitals(power,"2026-12-26T00:00:00Z");
   const sheet=projectAuthorizedEffectiveSheetView({build:b,vitals,context:"gm-scene",viewerRole:"owner"})!;
   expect(sheet.bab).toMatchObject({base:9,current:13,delta:4,iterativeBonuses:[13,8,3]});
   expect(sheet.hp.tempHp).toBe(8);
   const afterRest=advanceHeroVitalsGameTime(vitals,8*3600,"2026-12-26T08:00:00Z",{isLongRest:true});
   expect(afterRest.tempHp).toBe(8);
   expect(afterRest.activeEffects?.find(e=>e.effectSpecId==="spell:divine-power")).toMatchObject({remainingRounds:9600});
   const restored=combatantFromBuild(b,{x:2,y:2});applyHeroVitalsToCombatant(restored,afterRest);
   expect(restored.tempHp).toBe(8);expect(effectiveBab(restored)).toBe(13);
   const expired=advanceHeroVitalsGameTime(afterRest,16*3600,"2026-12-27T00:00:00Z");
   expect(expired.tempHp).toBeUndefined();expect(expired.tempHpSources).toEqual([]);
   const final=combatantFromBuild(b,{x:2,y:2});applyHeroVitalsToCombatant(final,expired);
   expect(effectiveBab(final)).toBe(9);expect(final.tempHp).toBe(0);
   expect(final.hp).toBe(hero.hp);
 });
});

test("Poder Divino convencional Estender exige +1, Persistente sem DMM não cabe em círculo 10",()=>{
 const b=powerBuild();
 expect(applyGrimoireCommand(b,{action:"prepare",spellId:"divine-power",slotCircle:9,metamagicFeatId:"persistent-spell"}).ok).toBe(false);
 const extended=applyGrimoireCommand(b,{action:"prepare",spellId:"divine-power",slotCircle:5,metamagicFeatId:"extend-spell"});
 if(!extended.ok)throw new Error(extended.error);
 const hero=combatantFromBuild(extended.build,{x:2,y:2});
 const e=hero.preparedEntries!.find(p=>p.circle===5)!;
 const result=resolvePreparedSceneBuff({party:[hero],map,actorId:hero.id,targetId:hero.id,preparedEntryId:e.entryId,seed:123,elapsedRounds:1}).party[0]!;
 expect(result.turnUndeadRemaining).toBe(hero.turnUndeadRemaining);
 expect(result.activeEffects?.find(x=>x.effectSpecId==="spell:divine-power")).toMatchObject({durationRounds:26,metamagic:{paidWithDmm:false}});
});

test("snapshot legado sem origem não duplica PV ao receber nova conjuração; fonte antiga inequívoca preservada",()=>{
 const hero=combatantFromBuild(powerBuild(),{x:2,y:2});hero.tempHp=10;
 const power=castBuff(hero,"divine-power");
 expect(power.tempHp).toBe(13); // desconhecido: sobrepõe conservadoramente, sem criar PV grátis
 const oldAid=combatantFromBuild(powerBuild(),{x:2,y:2});
 oldAid.tempHp=10;oldAid.activeEffects=[{id:"legacy-aid",effectSpecId:"spell:aid",appliedRound:1,conditions:[],remainingRounds:20,durationRounds:20}];
 const mixed=castBuff(oldAid,"divine-power",undefined,2);
 expect(mixed.tempHp).toBe(23);
 expect(mixed.tempHpSources?.[0]).toMatchObject({sourceId:"spell:aid",remaining:10,effectId:"legacy-aid"});
});
