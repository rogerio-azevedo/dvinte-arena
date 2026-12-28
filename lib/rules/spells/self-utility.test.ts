import { expect, test } from "vitest";
import { queryCharacterCatalog } from "@/lib/server/gm-copilot/character-catalog";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { VERTICAL_HOP_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { advanceHeroVitalsGameTime, applyHeroVitalsToCombatant, extractHeroVitals } from "@/lib/game/gm-campaign/engine";
import { makeCombatant } from "../combat/factory";
import { startCombat, getLegalActions, applyAction } from "../combat/engine";
import { applyActiveEffect, hasCondition, tickActiveEffects } from "../conditions";
import { jumpModifier } from "../terrain";
import { hasAntimagicSuppressionAt } from "../flight";
import { getSpellCoverage } from "./coverage-matrix";
import { getSpell } from "./catalog";
import { jumpEnhancementAtCasterLevel, jumpSpellNetBonus } from "./self-utility";
import type { ActiveEffect, CombatState } from "../types";

const id="synthetic-self-utility", now="2026-12-28T00:00:00Z";
function fixture(level=9,boots=false){
  const build={...generateCharacter({classId:"wizard",level,seed:144,raceId:"human"}),id,ownerId:"synthetic-owner",baseScores:{str:10,dex:14,con:14,int:24,wis:10,cha:10},
    gear:boots?{feet:"boots-striding"}:undefined,
    grimoire:{preparedSpells:{"wizard:1":["spell-jump","spell-jump"],"wizard:4":["remove-curse"]},domainPreparedSpells:{},revision:1}};
  const caster=combatantFromBuild(build,{x:4,y:6});
  const enemy=makeCombatant({id:"enemy",name:"Synthetic enemy",team:"monsters",kind:"monster",hp:100,bab:3,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},position:{x:12,y:8}});
  const ally=makeCombatant({id:"ally",name:"Synthetic ally",team:"party",kind:"pc",hp:30,bab:1,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},position:{x:3,y:6}});
  const state=startCombat({seed:144,party:[caster,ally],monsters:[enemy],map:VERTICAL_HOP_ARENA_MAP,rulesVersion:"tactics-v2",endPolicy:"manual-gm"});
  state.turnIndex=state.initiative.findIndex(e=>e.id===id);
  return {state,build};
}
const actor=(s:CombatState)=>s.combatants.find(c=>c.id===id)!;
const ready=(s:CombatState)=>{actor(s).usedStandard=false;actor(s).usedFullRound=false;};
function cast(s:CombatState,spellId:string,index=0){
  const entry=actor(s).preparedEntries!.filter(e=>e.spellId===spellId)[index]!;
  const candidates=getLegalActions(s,id).filter(a=>a.spellId===spellId);
  expect(candidates.every(a=>a.targetId===id)).toBe(true);
  const action=candidates.find(a=>a.preparedEntryId===entry.entryId);
  expect(action).toBeDefined();const next=applyAction(s,action!);
  expect(actor(next).preparedEntries!.find(e=>e.entryId===entry.entryId)!.spent).toBe(true);
  expect(actor(next).usedStandard).toBe(true);return next;
}
const curse=(effectSpecId:string,partial:Partial<ActiveEffect>={}):ActiveEffect=>({id:effectSpecId,effectSpecId,appliedRound:1,durationKind:"permanent",remainingRounds:null,conditions:[],dispellable:false,school:"necromancy",...partial});

test("Salto: limiares de NC e débito de ocorrência exata, competência de botas não é melhoria em Saltar",()=>{
  expect([1,4,5,8,9,20].map(jumpEnhancementAtCasterLevel)).toEqual([10,10,20,20,30,30]);
  for(const [level,expected] of [[1,10],[5,20],[9,30]] as const){
    const {state}=fixture(level,true);const c=actor(state);
    expect(c.equipmentJumpBonuses).toEqual({enhancement:0,other:5,included:5});
    const before=jumpModifier(c), next=cast(state,"spell-jump",1), a=actor(next);
    expect(jumpModifier(a)).toBe(before+expected);
    expect(a.activeEffects?.find(e=>e.effectSpecId==="spell:spell-jump")).toMatchObject({jumpEnhancementBonus:expected,remainingRounds:level*10,durationKind:"minutes"});
    expect(a.preparedEntries!.filter(e=>e.spellId==="spell-jump")[0]?.spent).toBe(false);
    const hop=getLegalActions(next,id).find(a=>a.type==="hop-up");expect(hop).toBeDefined();
    const jumped=applyAction(next,hop!);
    expect(jumped.log.slice(next.log.length).find(e=>e.type==="hop-up"||e.type==="hop-up-fail")?.bonus).toBe(before+expected);
  }
});

test("Salto: item melhoria concorrente, recast NC menor não apaga maior e AMF suprime bônus",()=>{
  const {state}=fixture(9);const c=actor(state);c.equipmentJumpBonuses={enhancement:12,other:5,included:12};c.jump=(c.jump??0)+12;
  const next=cast(state,"spell-jump",1), a=actor(next);expect(jumpSpellNetBonus(a)).toBe(23);
  ready(next);a.negativeLevels=5;const again=cast(next,"spell-jump",0), active=actor(again);
  const occurrences=active.activeEffects!.filter(e=>e.effectSpecId==="spell:spell-jump");
  expect(occurrences).toHaveLength(2);expect(occurrences.map(e=>[e.jumpEnhancementBonus,e.remainingRounds])).toEqual([[30,90],[10,40]]);expect(jumpSpellNetBonus(active)).toBe(23);
  applyActiveEffect(active,curse("spell:antimagic-field",{durationKind:"rounds",remainingRounds:10,antimagicFieldRadiusFeet:10,dispellable:false}));
  expect(hasAntimagicSuppressionAt(again,active)).toBe(true);expect(jumpSpellNetBonus(active,true)).toBe(0);
});

test("Salto: recast menor sobrevive à expiração do maior, sem somar ou duplicar replay",()=>{
  const {state,build}=fixture(9,true), first=cast(state,"spell-jump",1), a=actor(first);
  for(let n=0;n<70;n++)tickActiveEffects(a);
  ready(first);a.negativeLevels=5;
  const second=cast(first,"spell-jump",0), active=actor(second);
  const occurrences=active.activeEffects!.filter(e=>e.effectSpecId==="spell:spell-jump");
  expect(occurrences.map(e=>[e.jumpEnhancementBonus,e.remainingRounds])).toEqual([[30,20],[10,40]]);
  applyActiveEffect(active,occurrences[1]!);
  expect(active.activeEffects!.filter(e=>e.effectSpecId==="spell:spell-jump")).toHaveLength(2);
  expect(jumpSpellNetBonus(active)).toBe(30);
  const vitals=JSON.parse(JSON.stringify(extractHeroVitals(active,now)));
  const restored=combatantFromBuild(build,{x:4,y:6});applyHeroVitalsToCombatant(restored,vitals);
  expect(jumpSpellNetBonus(restored)).toBe(30);
  for(let n=0;n<20;n++)tickActiveEffects(restored);
  expect(jumpSpellNetBonus(restored)).toBe(10);
  for(let n=0;n<20;n++)tickActiveEffects(restored);
  expect(jumpSpellNetBonus(restored)).toBe(0);
  expect(restored.preparedEntries!.filter(e=>e.spellId==="spell-jump").every(e=>e.spent)).toBe(true);
});

test("Salto: reload via HeroVitals, duração real, expiração não devolve slot ou altera PV",()=>{
  const {state,build}=fixture(9,true), c=actor(state), before=jumpModifier(c), next=cast(state,"spell-jump",1), after=actor(next);
  const vitals=JSON.parse(JSON.stringify(extractHeroVitals(after,now)));
  const rebuilt=combatantFromBuild(build,{x:4,y:6});applyHeroVitalsToCombatant(rebuilt,vitals);
  expect(jumpModifier(rebuilt)).toBe(before+30);expect(rebuilt.hp).toBe(after.hp);
  const ended=advanceHeroVitalsGameTime(vitals,9*60,now), cleared=combatantFromBuild(build,{x:4,y:6});applyHeroVitalsToCombatant(cleared,ended);
  expect(jumpModifier(cleared)).toBe(before);expect(ended.spentPreparedEntryIds).toEqual(vitals.spentPreparedEntryIds);expect(ended.currentHp).toBe(after.hp);
});

test("Remover Maldição: remove somente efeitos explicitamente removíveis, não item, especial, oculto ou condição independente; RM própria não interfere",()=>{
  const {state}=fixture(), c=actor(state);c.spellResistance=100;c.hp-=5;const hp=c.hp;
  for(const e of [curse("spell:bestow-curse:rolls-penalty",{isCurse:true,removableByRemoveCurse:true,attackBonus:-4,saveBonus:-4,conditions:["shaken"]}),
    curse("spell:bestow-curse:ability-str",{isCurse:true,removableByRemoveCurse:true,abilityBonus:{str:-6}}),
    curse("item:curse",{isCurse:true,removableByRemoveCurse:true,isCursedItemEffect:true}),
    curse("story:curse",{isCurse:true,removableByRemoveCurse:false}),
    curse("hidden:curse",{isCurse:true,removableByRemoveCurse:true,visibility:"gm-only"}),
    curse("unknown:curse",{isCurse:true}),curse("spell:other-shaken",{conditions:["shaken"],durationKind:"rounds",remainingRounds:4})])applyActiveEffect(c,e);
  const next=cast(state,"remove-curse"), a=actor(next);expect(a.hp).toBe(hp);
  expect(a.activeEffects?.map(e=>e.effectSpecId)).toEqual(expect.arrayContaining(["item:curse","story:curse","hidden:curse","unknown:curse","spell:other-shaken"]));
  expect(a.activeEffects?.some(e=>e.effectSpecId.startsWith("spell:bestow-curse"))).toBe(false);expect(hasCondition(a,"shaken")).toBe(true);
  expect(next.log.slice(state.log.length).some(e=>e.type==="save"||e.type==="spell-resistance")).toBe(false);
});

test("sem consentimento implícito: target alheio, preparação ambígua e snapshot legado de Salto rejeitados sem pagar; Consulta preservada",()=>{
  const {state}=fixture(), c=actor(state);
  for(const spellId of ["spell-jump","remove-curse"]){const slot=c.preparedEntries!.find(e=>e.spellId===spellId)!;
    expect(()=>applyAction(state,{type:"cast",actorId:id,targetId:"ally",spellId,preparedEntryId:slot.entryId})).toThrow();expect(slot.spent).toBe(false);
    expect(getSpell(spellId)).toMatchObject({target:"self",support:"reference",rangeSpec:{kind:"touch"}});expect(getSpellCoverage(spellId)).toMatchObject({catalogSupport:"reference",executable:true,surfaces:{gmMesaExploration:"reference",mcpCopilot:"reference"}});}
  expect(()=>applyAction(state,{type:"cast",actorId:id,targetId:id,spellId:"spell-jump"})).toThrow();
  delete c.equipmentJumpBonuses;expect(getLegalActions(state,id).some(a=>a.spellId==="spell-jump")).toBe(false);
  expect(()=>applyAction(state,{type:"cast",actorId:id,targetId:id,spellId:"spell-jump",preparedEntryId:c.preparedEntries!.find(e=>e.spellId==="spell-jump")!.entryId})).toThrow();
});


test("Utilitários pessoais permanecem referência no MCP global até homologação",()=>{
  for(const id of ["spell-jump","remove-curse"]){
    const all=queryCharacterCatalog({category:"spells",search:id,onlyExecutable:false,limit:20}) as {items:Array<{id:string;supportStatus:string;inCombatList:boolean;compendiumSupport:string}>};
    expect(all.items.find(x=>x.id===id)).toMatchObject({supportStatus:"sheet-only",inCombatList:false,compendiumSupport:"reference"});
    const playable=queryCharacterCatalog({category:"spells",search:id,onlyExecutable:true,limit:20}) as {items:Array<{id:string}>};
    expect(playable.items.some(x=>x.id===id)).toBe(false);
  }
});
