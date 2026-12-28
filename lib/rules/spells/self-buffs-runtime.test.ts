import { expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { advanceHeroVitalsGameTime, applyHeroVitalsToCombatant, extractHeroVitals } from "@/lib/game/gm-campaign/engine";
import { makeCombatant } from "../combat/factory";
import { startCombat, getLegalActions, applyAction, remainingMoveFeet } from "../combat/engine";
import { effectiveSpeedFeet } from "../combat/monster-specials";
import { effectiveFlySpeedFeet } from "../flight";
import { jumpModifier } from "../terrain";
import { applyActiveEffect, applyDamage } from "../conditions";
import { restoreRng, rollDie } from "../dice";
import { grantTemporaryHp } from "../temporary-hp";
import { getSpellCoverage } from "./coverage-matrix";
import { getSpell } from "./catalog";
import { isSpellCastActionExecutable } from "./runtime-contract";
import type { CombatState } from "../types";

const now="2026-12-28T00:00:00Z";
const casterId="synthetic-wizard";
function fixture(seed=144,level=13){
  const build={...generateCharacter({classId:"wizard",level,seed,raceId:"human"}),id:casterId,ownerId:"synthetic-owner",baseScores:{str:10,dex:14,con:14,int:24,wis:10,cha:10},
    grimoire:{preparedSpells:{"wizard:1":["expeditious-retreat","expeditious-retreat"],"wizard:2":["false-life","false-life","false-life"]},domainPreparedSpells:{},revision:1}};
  const caster=combatantFromBuild(build,{x:2,y:2});
  const enemy=makeCombatant({id:"enemy",name:"Synthetic foe",team:"monsters",kind:"monster",hp:100,bab:3,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},position:{x:15,y:2}});
  const state=startCombat({seed,party:[caster],monsters:[enemy],map:{width:22,height:10,walls:[]},endPolicy:"manual-gm"});
  state.turnIndex=state.initiative.findIndex(e=>e.id===casterId);
  return {state,build};
}
const actor=(state:CombatState)=>state.combatants.find(c=>c.id===casterId)!;
function cast(state:CombatState,spellId:string,occurrence=0){
  const c=actor(state), entry=c.preparedEntries!.filter(e=>e.spellId===spellId)[occurrence]!;
  const actions=getLegalActions(state,c.id).filter(a=>a.spellId===spellId&&(!a.preparedEntryId||a.preparedEntryId===entry.entryId));
  expect(actions.every(a=>!a.targetId||a.targetId===c.id)).toBe(true);
  expect(actions.length).toBeGreaterThan(0);
  const next=applyAction(state,{...actions[0]!,preparedEntryId:entry.entryId});
  expect(actor(next).preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
  expect(actor(next).usedStandard).toBe(true);
  return next;
}
function ready(state:CombatState){const c=actor(state);c.usedStandard=false;c.usedFullRound=false;c.usedMove=false;}

test("Recuo Acelerado: +30 pés terrestres, sem somar Passos Longos/equipamento; voo e escalada natural intactos, salto, slot exato",()=>{
  const {state}=fixture(), c=actor(state);
  c.speed=40;c.equipmentSpeedBonus=10;c.climbSpeed=20;c.flySpeed=40;c.flyManeuverability="good";
  applyActiveEffect(c,{id:"longstrider",effectSpecId:"spell:longstrider",appliedRound:1,remainingRounds:600,conditions:[],bonusType:"enhancement",speedBonus:10,speedBonusLandOnly:true});
  const base=effectiveSpeedFeet(c), jump=jumpModifier(c), fly=effectiveFlySpeedFeet(c);
  const next=cast(state,"expeditious-retreat",1), after=actor(next);
  expect(effectiveSpeedFeet(after)).toBe(base+20);expect(remainingMoveFeet(after)).toBe(base+20); expect(jumpModifier(after)).toBe(jump+8);
  expect(effectiveFlySpeedFeet(after)).toBe(fly); expect(after.climbSpeed).toBe(20);
  expect(after.activeEffects?.find(e=>e.effectSpecId==="spell:expeditious-retreat")).toMatchObject({remainingRounds:130,durationKind:"minutes",dispellable:true,speedBonusLandOnly:true});
  expect(after.preparedEntries!.find(e=>e.spellId==="expeditious-retreat")?.spent).toBe(false);
  expect(getLegalActions(next,c.id).some(a=>a.type==="cast"&&a.spellId==="expeditious-retreat")).toBe(false);
});

test("False Life real d10+NC cap10, recast mesma fonte não soma, outra fonte preservada, sem cura e encerra descarga",()=>{
  const {state}=fixture(), c=actor(state); c.hp-=8;const hp=c.hp;
  applyActiveEffect(c,{id:"aid",effectSpecId:"spell:aid",appliedRound:1,remainingRounds:200,conditions:[]}); grantTemporaryHp(c,"spell:aid",4,"aid");
  let next=cast(state,"false-life",1), a=actor(next);
  const amount=a.tempHpSources!.find(p=>p.sourceId==="spell:false-life")!.remaining;
  expect(amount).toBeGreaterThanOrEqual(11);expect(amount).toBeLessThanOrEqual(20);expect(a.hp).toBe(hp);expect(a.tempHp).toBe(amount+4);
  expect(a.activeEffects!.find(e=>e.effectSpecId==="spell:false-life")).toMatchObject({remainingRounds:7800,durationKind:"hours",dispellable:true});
  expect(a.preparedEntries!.filter(e=>e.spellId==="false-life").map(e=>e.spent)).toEqual([false,true,false]);
  ready(next);next=cast(next,"false-life",0);a=actor(next);
  const newAmount=a.tempHpSources!.find(p=>p.sourceId==="spell:false-life")!.remaining;
  expect(newAmount).toBeGreaterThanOrEqual(amount);expect(newAmount).toBeLessThanOrEqual(20);expect(a.tempHp).toBe(newAmount+4);
  expect(a.tempHpSources!.filter(p=>p.sourceId==="spell:false-life")).toHaveLength(1);expect(a.hp).toBe(hp);
  applyDamage(a,4);expect(a.tempHp).toBe(newAmount);expect(a.hp).toBe(hp);
  applyDamage(a,newAmount+3);expect(a.tempHp).toBe(0);expect(a.hp).toBe(hp-3);
  expect(a.activeEffects!.some(e=>e.effectSpecId==="spell:false-life")).toBe(false);
  expect(a.activeEffects!.some(e=>e.effectSpecId==="spell:aid")).toBe(true);
});

test("GM HeroVitals JSON reload e relógio real: não renova slot ou PV, expira só efeito/reserva",()=>{
  const {state,build}=fixture();let next=cast(state,"expeditious-retreat");ready(next);next=cast(next,"false-life");
  const a=actor(next), hp=a.hp;applyDamage(a,3);const pool=a.tempHp;
  const vitals=JSON.parse(JSON.stringify(extractHeroVitals(a,now)));
  const reconstructed=combatantFromBuild(build,{x:2,y:2});applyHeroVitalsToCombatant(reconstructed,vitals);
  expect(reconstructed.tempHp).toBe(pool);expect(reconstructed.hp).toBe(hp);
  expect(reconstructed.preparedEntries!.filter(e=>e.spent).map(e=>e.spellId)).toEqual(["expeditious-retreat","false-life"]);
  const advanced=advanceHeroVitalsGameTime(vitals,13*60,now);
  expect(advanced.activeEffects?.some(e=>e.effectSpecId==="spell:expeditious-retreat")).toBe(false);
  expect(advanced.tempHp).toBe(pool);
  const expired=advanceHeroVitalsGameTime(advanced,13*3600,now);
  expect(expired.tempHp??0).toBe(0);expect(expired.currentHp).toBe(hp);expect(expired.spentPreparedEntryIds).toEqual(vitals.spentPreparedEntryIds);
  expect(expired.activeEffects?.some(e=>e.effectSpecId==="spell:false-life")).toBe(false);
});

test("selo parcial, listas SRD, e ausência de pré-buff exploração e MCP",()=>{
  expect(getSpell("expeditious-retreat")).toMatchObject({target:"self",rangeFeet:0,levelsByList:{wizard:1,sorcerer:1,bard:1},support:"partial"});
  expect(getSpell("false-life")).toMatchObject({target:"self",rangeFeet:0,levelsByList:{wizard:2,sorcerer:2,assassin:3},support:"partial"});
  for(const id of ["expeditious-retreat","false-life"]){expect(isSpellCastActionExecutable(id)).toBe(true);expect(getSpellCoverage(id)).toMatchObject({catalogSupport:"partial",executable:true,exactPreparedDebit:true,surfaces:{gmMesaExploration:"reference",mcpCopilot:"reference"}});}
});


test("recasts inferior/superior reais não acumulam nem recuperam PV reais, NC baixo não usa teto incorreto",()=>{
  const {state}=fixture(144,5);
  const seedFor=(die:number)=>Array.from({length:200},(_,i)=>i+1).find(i=>rollDie(restoreRng(i),10)===die)!;
  state.rngState=seedFor(10);
  let next=cast(state,"false-life",0), c=actor(next);const hp=c.hp;
  expect(c.tempHp).toBe(15);
  ready(next);next.rngState=seedFor(1);next=cast(next,"false-life",1);c=actor(next);
  expect(c.tempHp).toBe(15);expect(c.hp).toBe(hp);
  applyDamage(c,10);expect(c.tempHp).toBe(5);
  ready(next);next.rngState=seedFor(9);next=cast(next,"false-life",2);c=actor(next);
  expect(c.tempHp).toBe(14);expect(c.hp).toBe(hp);
});

test("Feiticeiro e Bardo usam slots espontâneos, não fabricam preparo; listas não autorizam Vitalidade ao Bardo",()=>{
  for(const classId of ["sorcerer","bard"] as const){
    const {state,build}=fixture();
    const b={...build,classId,baseScores:{...build.baseScores,cha:24},grimoire:{knownSpells:classId==="sorcerer"?["expeditious-retreat","false-life"]:["expeditious-retreat"],revision:1}};
    const replacement=combatantFromBuild(b,{x:2,y:2});
    const fresh=startCombat({seed:144,party:[replacement],monsters:[state.combatants.find(c=>c.id==="enemy")!],map:state.map,endPolicy:"manual-gm"});
    fresh.turnIndex=fresh.initiative.findIndex(i=>i.id===casterId);
    const before=actor(fresh).spellSlots.find(e=>e.level===1)!.remaining;
    const action=getLegalActions(fresh,casterId).find(a=>a.spellId==="expeditious-retreat"&&a.type==="cast");
    expect(action).toBeDefined();const next=applyAction(fresh,action!);expect(actor(next).spellSlots.find(e=>e.level===1)!.remaining).toBe(before-1);
    ready(next);
    const vital=getLegalActions(next,casterId).find(a=>a.spellId==="false-life"&&a.type==="cast");
    if(classId==="bard") expect(vital).toBeUndefined();
    else {expect(vital).toBeDefined();const prior=actor(next).spellSlots.find(e=>e.level===2)!.remaining;const after=applyAction(next,vital!);expect(actor(after).spellSlots.find(e=>e.level===2)!.remaining).toBe(prior-1);expect(actor(after).tempHp).toBeGreaterThan(0);}
  }
});
