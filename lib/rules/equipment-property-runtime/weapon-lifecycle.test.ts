import {describe,it,expect} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {extractHeroVitals,applyHeroVitalsToCombatant} from "@/lib/game/gm-campaign/engine";
import {makeCombatant} from "../combat/factory";
import {startCombat,getLegalActions,applyAction,replayCombat} from "../combat/engine";
import {activeNegativeLevels,removableNegativeLevels,weaponAlignmentNegativeLevels} from "../negative-levels";
import {resolveP1bRestorationEffect} from "../spells/p1b-combat";
import {getSpell} from "../spells/catalog";
import {createRng} from "../dice";
import {applyNegativeLevels,syncNegativeLevelHpShift} from "../spells/p1b-rules";
import {resolveWeaponV2Hit} from "./weapon-v2-runtime";
import {carryWeaponElementCommands,reconcileWeaponAlignmentInCombat,reconcileWeaponAlignmentSources,weaponElementCommandOptions} from "./weapon-lifecycle";
import {applyTransformationToCombatant,revertTransformationOnCombatant} from "../transformation";
import {enlargeCarryInitiativeStats} from "../spells/enlarge-person/carry";
import {climbModifier,jumpModifier} from "../terrain";
import {effectiveSaveBreakdownDetailed} from "../checks";
import {effectiveSpellCasterLevel} from "../combat/spell-cast-metrics";
import {buildInitiativeModifiers} from "../interactive-rolls/combat-runtime";
import {concentrationBonus} from "../combat/feats";
import {detectTamperedCombatActionPayload} from "../interactive-rolls/core";
import {canonicalCombatActionFingerprint} from "../combat/engine";
import type {CharacterBuild,CombatState} from "../types";

const base:CharacterBuild={id:"align-qa",name:"Teste de arma",raceId:"human",classId:"fighter",level:13,alignment:"CM",baseScores:{str:18,dex:12,con:14,int:10,wis:10,cha:10},levelScores:{str:3},skillRanks:{climb:8,jump:12},feats:["quick-draw"],weaponId:"club",armorId:"none",shieldId:"none",gear:{},spells:[],xp:78000,goldCp:30_000_000};
function buildWith(props:string[],overrides:Partial<CharacterBuild>={}){
 const bought=applyEconomyCommand({...base,...overrides},{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:props});
 if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error(bought.ok?"no instance":bought.error);
 const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});if(!equipped.ok)throw Error(equipped.error);
 return {build:equipped.build,instanceId:bought.ledgerEntry.instanceId};
}
const map={width:16,height:16,walls:[]};
function fixture(props:string[],overrides:Partial<CharacterBuild>={},legacy=false){
 const {build,instanceId}=buildWith(props,overrides),hero=combatantFromBuild(build,{x:2,y:2});
 const target=makeCombatant({id:"foe",name:"Alvo",team:"monsters",position:{x:3,y:2},hp:1000,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]}); target.alignment="CM";
 if(legacy)delete hero.weaponPropertyRuntimeVersion;
 const state=startCombat({seed:7001,party:[hero],monsters:[target],map,rulesVersion:"tactics-v2"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===hero.id);
 return {state,build,instanceId,hero,target,actor:state.combatants.find(c=>c.id===hero.id)!,enemy:state.combatants.find(c=>c.id===target.id)!};
}
const actorIn=(s:CombatState)=>s.combatants.find(c=>c.id===base.id)!;
const props=["ability-weap-holy","ability-weap-axiomatic","ability-weap-flaming-burst","ability-weap-frost"];
describe("Fontes de tendência de arma, separadas do dreno",()=>{
 it("dois eixos: PV, ataque, iniciativa, perícias e NC; sem tirar níveis reais",()=>{
  const f=fixture(props);
  expect(f.actor.weaponAlignmentSources).toEqual([{instanceId:f.instanceId,property:"holy"},{instanceId:f.instanceId,property:"axiomatic"}]);
  expect(activeNegativeLevels(f.actor)).toBe(2);expect(removableNegativeLevels(f.actor)).toBe(0);
  expect(f.actor.maxHp).toBe(f.hero.maxHp-10);expect(f.actor.hp).toBe(f.hero.hp-10);
  expect(f.actor.level).toBe(13);expect(f.actor.bab).toBe(f.hero.bab);
  expect(enlargeCarryInitiativeStats(f.actor).bonus).toBe(enlargeCarryInitiativeStats(f.hero).bonus-2);
  expect(climbModifier(f.actor)).toBe(climbModifier(f.hero)-2);
  expect(jumpModifier(f.actor)).toBe(jumpModifier(f.hero)-2);
  expect(concentrationBonus(f.actor)).toBe(concentrationBonus(f.hero)-2);
  expect(effectiveSpellCasterLevel(f.actor,13)).toBe(11);
  expect(buildInitiativeModifiers(f.actor)).toContainEqual({label:"Tendência da arma empunhada",value:-2});
  for(const save of ["fort","ref","will"] as const)expect(effectiveSaveBreakdownDetailed(f.actor,save).total).toBe(effectiveSaveBreakdownDetailed(f.hero,save).total-2);
  const r=resolveWeaponV2Hit(f.actor,f.actor.attacks[0]!,f.enemy)!;
  expect(r.alignmentBypass).toEqual(["good","lawful"]);
  expect(r.extraDamage.filter(d=>d.type==="untyped")).toHaveLength(2);
  expect(r.adjudication).toEqual([]);
 });
 it("restauração e expiração de dreno removem somente scalar; recálculo não duplica",()=>{
  const f=fixture(props); const c=f.actor;
  expect(applyNegativeLevels(c,3).applied).toBe(3);
  expect(activeNegativeLevels(c)).toBe(5);expect(c.hp).toBe(f.hero.hp-25);
  resolveP1bRestorationEffect({state:f.state,actor:c,target:c,spell:getSpell("restoration"),action:{type:"cast",actorId:c.id,targetId:c.id,spellId:"restoration"},cl:13,rng:createRng(1),logFn:()=>{}});
  expect(activeNegativeLevels(c)).toBe(2);expect(c.hp).toBe(f.hero.hp-10);
  for(let i=0;i<5;i++)reconcileWeaponAlignmentSources(c);
  expect(c.hp).toBe(f.hero.hp-10);expect(c.maxHp).toBe(f.hero.maxHp-10);
 });
 it("teto mínimo: soltar arma não devolve HP se dreno removível continua",()=>{
  const f=fixture(["ability-weap-holy"]);const c=f.actor;
  // Synthetic 3 PV cap before the two independent sources.
  c.maxHp=1;c.hp=1;c.weaponAlignmentHpDeltaApplied=-2;
  applyNegativeLevels(c,1);expect(c.maxHp).toBe(1);
  c.weaponItemId="dagger";reconcileWeaponAlignmentSources(c);
  expect(c.maxHp).toBe(1);expect(c.negativeLevelHpDeltaApplied).toBe(-2);
  c.negativeLevels=0;syncNegativeLevelHpShift(c);expect(c.maxHp).toBe(3);
 });
 it("Campo Antimagia suspende e retoma sem perder dano sofrido nem recibo",()=>{
  const f=fixture(props); f.actor.hp-=7;
  f.enemy.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10,remainingRounds:20}];
  reconcileWeaponAlignmentInCombat(f.state);
  expect(weaponAlignmentNegativeLevels(f.actor)).toBe(0);expect(f.actor.hp).toBe(f.hero.hp-7);
  f.enemy.position={x:12,y:12};reconcileWeaponAlignmentInCombat(f.state);
  expect(weaponAlignmentNegativeLevels(f.actor)).toBe(2);expect(f.actor.hp).toBe(f.hero.hp-17);
  reconcileWeaponAlignmentInCombat(f.state);expect(f.actor.hp).toBe(f.hero.hp-17);
 });
 it("troca/queda e retorno da instância preservam dano, removem somente a penalidade",()=>{
  const f=fixture(props);const c=f.actor; const old=c.attacks[0]!,original=c.weaponItemId;
  c.spareWeapons=[{itemId:"dagger",ready:true,twoHanded:false,attack:{...old,id:"dagger",equipmentWeaponV2:undefined}}];
  c.hp-=4;
  const swap=getLegalActions(f.state,c.id).find(a=>a.type==="swap-weapon"&&a.itemId==="dagger"&&a.drop)!;
  expect(swap).toBeTruthy();const next=applyAction(f.state,swap);const unit=actorIn(next);
  expect(unit.weaponItemId).toBe("dagger");expect(unit.weaponAlignmentSources).toBeUndefined();expect(unit.hp).toBe(f.hero.hp-4);
  // Returning the exact original proof, not matching a name, restores source.
  unit.attacks=[old];unit.weaponItemId=original;reconcileWeaponAlignmentSources(unit);
  expect(unit.hp).toBe(f.hero.hp-14);expect(unit.weaponAlignmentSources).toHaveLength(2);
 });
 it("formas que fundem arma removem a fonte; o retorno recompõe",()=>{
  const f=fixture(props,{classId:"druid",spells:[],alignment:"CN"});
  expect(f.actor.weaponAlignmentSources).toHaveLength(1);
  f.enemy.position={x:8,y:8};
  const res=applyTransformationToCombatant(f.state,f.actor,{sourceKind:"wild-shape",formId:"wolf",casterLevel:13,verifiedSpellSource:true});expect(res.ok).toBe(true);
  reconcileWeaponAlignmentInCombat(f.state);expect(weaponAlignmentNegativeLevels(f.actor)).toBe(0);
  revertTransformationOnCombatant(f.state,f.actor);reconcileWeaponAlignmentInCombat(f.state);
  expect(weaponAlignmentNegativeLevels(f.actor)).toBe(1);
 });
 it("ficha/novo encontro: saldo de PV idempotente após hidratar duas vezes",()=>{
  const f=fixture(props); f.actor.hp-=8;
  const vitals=extractHeroVitals(f.actor,"2026-12-28T00:00:00Z");
  expect(vitals.weaponAlignmentHpDelta).toBe(-10);expect(vitals.weaponAlignmentSources).toEqual(f.actor.weaponAlignmentSources);expect(vitals.negativeLevels).toBeUndefined();
  const fresh=combatantFromBuild(f.build,{x:2,y:2});applyHeroVitalsToCombatant(fresh,vitals);
  expect(fresh.hp).toBe(f.actor.hp);expect(fresh.maxHp).toBe(f.actor.maxHp);
  applyHeroVitalsToCombatant(fresh,vitals);expect(fresh.hp).toBe(f.actor.hp);expect(fresh.maxHp).toBe(f.actor.maxHp);
  const without=combatantFromBuild({...f.build,weaponId:"dagger",inventoryInstances:[]},{x:2,y:2});applyHeroVitalsToCombatant(without,vitals);
  expect(without.hp).toBe(f.actor.hp+10);expect(activeNegativeLevels(without)).toBe(0);
  const forged=combatantFromBuild({...f.build,weaponId:"dagger",inventoryInstances:[]},{x:2,y:2});
  applyHeroVitalsToCombatant(forged,{...vitals,weaponAlignmentSources:undefined});
  expect(forged.hp).toBe(f.actor.hp); // never credit an unexplained delta
  const mismatched=combatantFromBuild({...f.build,weaponId:"dagger",inventoryInstances:[]},{x:2,y:2});
  applyHeroVitalsToCombatant(mismatched,{...vitals,weaponAlignmentSources:[vitals.weaponAlignmentSources![0]!]});
  expect(mismatched.hp).toBe(f.actor.hp); // claimed delta exceeds certified source count
 });
 it("sem prova, mortos-vivos/construtos e versões legadas não inventam nível negativo",()=>{
  const legacy=fixture(props,{},true);expect(activeNegativeLevels(legacy.actor)).toBe(0);
  expect(resolveWeaponV2Hit(legacy.actor,legacy.actor.attacks[0]!,legacy.enemy)?.adjudication).toContain("opposed-wielder-level-pending:holy");
  const f=fixture(props);f.actor.attacks[0]!.equipmentWeaponV2={...f.actor.attacks[0]!.equipmentWeaponV2!,instanceId:"forged"};reconcileWeaponAlignmentSources(f.actor);
  expect(activeNegativeLevels(f.actor)).toBe(0);expect(f.actor.hp).toBe(f.hero.hp);
  const u=fixture(props);u.actor.undead=true;reconcileWeaponAlignmentSources(u.actor);expect(activeNegativeLevels(u.actor)).toBe(0);
 });
});
describe("Comandos elementais por instância / ação padrão",()=>{
 it("liga/desliga propriedade, explosão preserva dado de crítico e outro elemento independe",()=>{
  const f=fixture(["ability-weap-flaming-burst","ability-weap-frost"],{alignment:"NB"});
  const command=getLegalActions(f.state,f.actor.id).find(a=>a.type==="weapon-element-command"&&a.abilityId==="ability-weap-flaming-burst")!;
  expect(command).toMatchObject({itemId:f.instanceId,armed:false});
  const next=applyAction(f.state,{...command,actionId:"off-1"});const c=actorIn(next);
  expect(c.usedStandard).toBe(true);expect(getLegalActions(next,c.id).filter(a=>a.type==="weapon-element-command")).toEqual([]);
  const r=resolveWeaponV2Hit(c,c.attacks[0]!,f.enemy,"confirmed")!;
  expect(r.extraDamage.map(d=>[d.property,d.dice.sides])).toEqual([["flaming-burst",10],["frost",6]]);
  expect(()=>applyAction(next,{...command,actionId:"off-1"})).toThrow();
  const reloaded=JSON.parse(JSON.stringify(next)) as CombatState;expect(resolveWeaponV2Hit(actorIn(reloaded),actorIn(reloaded).attacks[0]!,f.enemy)?.extraDamage.map(d=>d.property)).toEqual(["frost"]);
 });
 it("forja de ação, ator, propriedade, recibo, repetição e AMF são rejeitados",()=>{
  const f=fixture(["ability-weap-flaming"],{alignment:"NB"});
  const command=getLegalActions(f.state,f.actor.id).find(a=>a.type==="weapon-element-command")!;
  for(const patch of [{itemId:"fake"},{actorId:"foe"},{abilityId:"ability-weap-holy"},{armed:true},{weaponElementCommands:[]}])expect(()=>applyAction(f.state,{...command,...patch})).toThrow();
  expect(detectTamperedCombatActionPayload({...command,weaponAlignmentSources:[]})).not.toBeNull();
  expect(canonicalCombatActionFingerprint(command)).not.toBe(canonicalCombatActionFingerprint({...command,armed:!command.armed}));
  f.enemy.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10,remainingRounds:20}];
  expect(getLegalActions(f.state,f.actor.id).some(a=>a.type==="weapon-element-command")).toBe(false);expect(()=>applyAction(f.state,command)).toThrow();
 });
 it("estado de comando persiste em vitals e não aparece para snapshots legados",()=>{
  const f=fixture(["ability-weap-flaming"],{alignment:"NB"});
  const cmd=getLegalActions(f.state,f.actor.id).find(a=>a.type==="weapon-element-command")!;const next=applyAction(f.state,cmd);
  const vitals=extractHeroVitals(actorIn(next),"2026-12-28T00:00:00Z");
  const c=combatantFromBuild(f.build,{x:2,y:2});applyHeroVitalsToCombatant(c,vitals);
  expect(weaponElementCommandOptions(c)).toEqual([{instanceId:f.instanceId,propertyId:"ability-weap-flaming",armed:true}]);
  const arenaFresh=combatantFromBuild(f.build,{x:2,y:2});
  carryWeaponElementCommands(next,[arenaFresh]);expect(weaponElementCommandOptions(arenaFresh)[0]?.armed).toBe(true);
  const stranger=combatantFromBuild({...f.build,id:"different-owner"},{x:2,y:2});
  carryWeaponElementCommands(next,[stranger]);expect(weaponElementCommandOptions(stranger)[0]?.armed).toBe(false);
  const legacy=fixture(["ability-weap-flaming"],{alignment:"NB"},true);
  expect(getLegalActions(legacy.state,legacy.actor.id).some(a=>a.type==="weapon-element-command")).toBe(false);
  expect(resolveWeaponV2Hit(legacy.actor,legacy.actor.attacks[0]!,legacy.enemy)?.extraDamage).toHaveLength(1);
  expect(replayCombat({seed:7001,party:[legacy.hero],monsters:[legacy.target],map,actions:[],rulesVersion:"tactics-v2"}).combatants[0]?.weaponPropertyRuntimeVersion).toBeUndefined();
 });
});
