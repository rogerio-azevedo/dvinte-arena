import { describe, expect, test } from "vitest";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import { combatantFromBuild } from "@/lib/game/build-character";
import { extractHeroVitals, applyHeroVitalsToCombatant, advanceHeroVitalsGameTime } from "@/lib/game/gm-campaign/engine";
import { tickActiveEffects } from "../conditions";
import { makeCombatant } from "../combat/factory";
import { applyAction, startCombat, resolvePreparedSceneBuff } from "../combat/engine";
import type { CharacterBuild, CombatState } from "../types";
import { validateDivineMetamagic, metamagicDuration } from "./metamagic";

const scores = { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 18 };
const persistent = { featId: "persistent-spell", paidWithDmm: true } as const;
const extend = { featId: "extend-spell", paidWithDmm: true } as const;
function build(featId = "persistent-spell"): CharacterBuild {
  return {
    id:"meta-fixture", name:"Clérigo teste", raceId:"human", classId:"cleric", level:13,
    alignment:"NB", deityId:"pelor", domains:["domain:sun"], baseScores:scores,
    levelScores:{wis:3}, skillRanks:{concentration:16}, feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning","extra-turning"],
    divineMetamagicFeatId:featId, weaponId:"mace", armorId:"full-plate", shieldId:"heavy-steel",
    spells:["bless","bulls-strength"], xp:78000, goldCp:0, ownerId:"fixture",
    grimoire:{preparedSpells:{"1":["bless","bless","bless"],"2":["bulls-strength"]},domainPreparedSpells:{},revision:1},
  };
}
function fixture(featId?: string) {
  const hero = combatantFromBuild(build(featId),{x:2,y:2});
  const foe = makeCombatant({id:"foe",name:"Alvo",team:"monsters",kind:"monster",position:{x:10,y:10},abilities:scores,bab:0,hp:100,attacks:[]});
  const state = startCombat({seed:101, party:[hero],monsters:[foe],map:{width:18,height:12,walls:[]}});
  return {hero,state:advance(state,hero.id)};
}
function advance(state: CombatState, id: string) {
  let next = state;
  for(let i=0;i<5;i++) {
    const actorId = next.initiative[next.turnIndex].id;
    if(actorId === id && !next.combatants.find(c=>c.id===id)?.usedStandard) return next;
    next = applyAction(next,{type:"end-turn",actorId});
  }
  throw new Error("Turno não encontrado");
}
describe("Metamagia Divina no motor",()=>{
  test("persistente cobra 7, ocupa preparação exata, dura 24h, rejeita terceiro gasto e preserva saldo entre encontros",()=>{
    const {hero,state} = fixture();
    expect(hero.turnUndeadRemaining).toBe(15);
    let next=state;
    for(let i=0;i<2;i++) {
      const actor=next.combatants.find(c=>c.id===hero.id)!;
      const entry=actor.preparedEntries!.find(e=>e.spellId==="bless"&&!e.spent)!;
      next=applyAction(next,{type:"cast",actorId:hero.id,targetId:hero.id,spellId:"bless",preparedEntryId:entry.entryId,metamagic:persistent});
      const updated=next.combatants.find(c=>c.id===hero.id)!;
      expect(updated.turnUndeadRemaining).toBe(15-(i+1)*7);
      expect(updated.activeEffects?.find(e=>e.effectSpecId==="spell:bless")).toMatchObject({durationRounds:14400,durationKind:"hours-24",isPersistentSpell:true,metamagic:{turnUndeadSpent:7}});
      next=advance(next,hero.id);
    }
    const actor=next.combatants.find(c=>c.id===hero.id)!;
    const finalEntry=actor.preparedEntries!.find(e=>e.spellId==="bless"&&!e.spent)!;
    expect(()=>applyAction(next,{type:"cast",actorId:hero.id,targetId:hero.id,spellId:"bless",preparedEntryId:finalEntry.entryId,metamagic:persistent})).toThrow(/insuficientes/);
    expect(actor.turnUndeadRemaining).toBe(1);
    const vitals=extractHeroVitals(actor,"2026-12-26T00:00:00Z");
    const recreated=combatantFromBuild(build(),{x:2,y:2});
    applyHeroVitalsToCombatant(recreated,vitals);
    expect(recreated.turnUndeadRemaining).toBe(1);
    expect(recreated.turnUndeadSpent).toBe(14);
  });
  test("Estender permite toque, dobra duração e cobra 2; DMM não aceita troca de talento",()=>{
    const {hero,state}=fixture("extend-spell");
    const actor=state.combatants.find(c=>c.id===hero.id)!;
    const entry=actor.preparedEntries!.find(e=>e.spellId==="bulls-strength")!;
    expect(validateDivineMetamagic(actor,entry,persistent)).toMatch(/escolhido/);
    const next=applyAction(state,{type:"cast",actorId:hero.id,targetId:hero.id,spellId:"bulls-strength",preparedEntryId:entry.entryId,metamagic:extend});
    const updated=next.combatants.find(c=>c.id===hero.id)!;
    expect(updated.turnUndeadRemaining).toBe(13);
    expect(updated.activeEffects?.find(e=>e.effectSpecId==="spell:bulls-strength")).toMatchObject({durationRounds:260,metamagic:{featId:"extend-spell",turnUndeadSpent:2}});
  });
  test("persistente rejeita toque, arcana e magia não homologada; tempo não se torna permanente",()=>{
    const {hero}=fixture();
    const entry=hero.preparedEntries!.find(e=>e.spellId==="bulls-strength")!;
    expect(validateDivineMetamagic(hero,entry,persistent)).toMatch(/alcance/);
    expect(validateDivineMetamagic({...hero,casterProgressions:hero.casterProgressions!.map(p=>({...p,caster:"arcane"}))},entry,persistent)).toMatch(/divina/);
    expect(metamagicDuration(10,"rounds",persistent)).toMatchObject({durationKind:"hours-24",durationRounds:14400});
  });
});

describe("Preparo convencional metamágico",()=>{
  test("slot +6 exato, por ocorrência, sem pagar expulsão e sem acumular DMM",()=>{
    const base = build();
    const bad = applyGrimoireCommand(base,{action:"prepare",spellId:"bless",slotCircle:6,metamagicFeatId:"persistent-spell"});
    expect(bad.ok).toBe(false);
    const prepared = applyGrimoireCommand(base,{action:"prepare",spellId:"bless",slotCircle:7,metamagicFeatId:"persistent-spell"});
    expect(prepared.ok).toBe(true);
    if(!prepared.ok) throw new Error(prepared.error);
    const hero = combatantFromBuild(prepared.build,{x:2,y:2});
    const entry = hero.preparedEntries!.find(e=>e.circle===7&&e.spellId==="bless")!;
    expect(entry.executable).toBe(true);
    expect(entry.preparedMetamagic).toMatchObject({featId:"persistent-spell",nativeCircle:1});
    const foe = makeCombatant({id:"foe",name:"Alvo",team:"monsters",kind:"monster",position:{x:10,y:10},abilities:scores,bab:0,hp:100,attacks:[]});
    const state = advance(startCombat({seed:101,party:[hero],monsters:[foe],map:{width:18,height:12,walls:[]}}),hero.id);
    const action = {type:"cast",actorId:hero.id,targetId:hero.id,spellId:"bless",preparedEntryId:entry.entryId} as const;
    expect(()=>applyAction(state,{...action,metamagic:persistent})).toThrow();
    const onlyMeta = structuredClone(state);
    onlyMeta.combatants.find(a=>a.id===hero.id)!.preparedEntries!.forEach(e=>{ if(e.entryId!==entry.entryId) e.spent=true; });
    expect(()=>applyAction(onlyMeta,{...action,preparedEntryId:undefined})).toThrow();
    const next=applyAction(state,action);
    const updated=next.combatants.find(a=>a.id===hero.id)!;
    expect(updated.turnUndeadRemaining).toBe(15);
    expect(updated.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
    expect(updated.activeEffects?.find(e=>e.effectSpecId==="spell:bless")).toMatchObject({durationRounds:14400,metamagic:{featId:"persistent-spell",paidWithDmm:false}});
  });
  test("remove ocorrência e não transfere metamagia para uma cópia normal",()=>{
    const a = applyGrimoireCommand(build(),{action:"prepare",spellId:"bulls-strength",slotCircle:3});
    if(!a.ok) throw new Error(a.error);
    const b = applyGrimoireCommand(a.build,{action:"prepare",spellId:"bulls-strength",slotCircle:3,metamagicFeatId:"extend-spell"});
    if(!b.ok) throw new Error(b.error);
    const source = b.build.grimoire!;
    const key = Object.keys(source.preparedSpells!).find(k=>k.endsWith("3"))!;
    expect(source.preparedMetamagic?.[key]).toEqual([null,{spellId:"bulls-strength",featId:"extend-spell",nativeCircle:2}]);
    const c=applyGrimoireCommand(b.build,{action:"unprepare",spellId:"bulls-strength",slotCircle:3,storageKey:key,occurrenceIndex:0,slotKind:"normal"});
    if(!c.ok) throw new Error(c.error);
    expect(c.build.grimoire?.preparedMetamagic?.[key]).toEqual([{spellId:"bulls-strength",featId:"extend-spell",nativeCircle:2}]);
    const d=applyGrimoireCommand(c.build,{action:"unprepare",spellId:"bulls-strength",slotCircle:3,storageKey:key,occurrenceIndex:0,slotKind:"normal"});
    if(!d.ok) throw new Error(d.error);
    expect(d.build.grimoire?.preparedMetamagic?.[key]).toEqual([]);
  });
});

test("descanso normal preserva duração finita restante, recupera fadiga comum e não limpa condição indefinida", () => {
  const {hero}=fixture();
  hero.conditions=["fatigued","blinded"];
  hero.activeEffects=[
    {id:"p",effectSpecId:"spell:bless",appliedRound:1,conditions:[],...metamagicDuration(13,"rounds",persistent),remainingRounds:9600},
    {id:"q",effectSpecId:"spell:shield",appliedRound:1,conditions:[],durationRounds:10,remainingRounds:3,durationKind:"rounds"},
    {id:"z",effectSpecId:"spell:aid",appliedRound:1,conditions:[],durationRounds:20,remainingRounds:0,durationKind:"rounds"},
  ];
  const vitals=extractHeroVitals(hero,"2026-12-26T00:00:00Z");
  const rested=advanceHeroVitalsGameTime(vitals,8*3600,"2026-12-26T08:00:00Z",{isLongRest:true});
  expect(rested.conditions).toEqual(["blinded"]);
  expect(rested.activeEffects?.map(e=>[e.id,e.remainingRounds])).toEqual([["p",4800]]);
  const cleared=advanceHeroVitalsGameTime(vitals,8*3600,"2026-12-26T08:00:00Z",{isLongRest:true,clearTemporaryConditions:true});
  expect(cleared.conditions).toEqual([]);
  expect(cleared.activeEffects).toEqual([]);
  const fatigued={...vitals,activeEffects:[{id:"f",effectSpecId:"gm-fatigue",appliedRound:1,conditions:["fatigued"] as const,durationKind:"hours" as const,remainingRounds:9600,durationRounds:9600}]};
  const stillFatigued=advanceHeroVitalsGameTime({...fatigued,activeEffects:fatigued.activeEffects.map(e=>({...e,conditions:[...e.conditions]}))},8*3600,"2026-12-26T08:00:00Z",{isLongRest:true});
  expect(stillFatigued.conditions).toContain("fatigued");
});

test("pré-buff no motor impede atravessar parede, aplica efeito/slot exato e mantém relógio ao entrar em combate",()=>{
  const {hero}=fixture();
  const ally=combatantFromBuild({...build(),id:"ally"},{x:4,y:2});
  const entry=hero.preparedEntries!.find(e=>e.spellId==="bulls-strength")!;
  const base={party:[hero,ally],actorId:hero.id,targetId:ally.id,preparedEntryId:entry.entryId,seed:123,elapsedRounds:1};
  const closeAlly={...ally,position:{x:3,y:2}};
  // Força do Touro é de toque: aliado duas células distante não é alvo legal.
  expect(()=>resolvePreparedSceneBuff({...base,map:{width:12,height:10,walls:[]}})).toThrow(/alcance/);
  const bless=hero.preparedEntries!.find(e=>e.spellId==="bless")!;
  const acrossWall=resolvePreparedSceneBuff({...base,targetId:hero.id,preparedEntryId:bless.entryId,map:{width:12,height:10,walls:["3,2"]}});
  expect(acrossWall.party.find(c=>c.id===ally.id)?.activeEffects??[]).not.toContainEqual(expect.objectContaining({effectSpecId:"spell:bless"}));
  const results=resolvePreparedSceneBuff({...base,party:[hero,closeAlly],map:{width:12,height:10,walls:[]}});
  expect(results.party.find(c=>c.id===ally.id)?.activeEffects?.find(e=>e.effectSpecId==="spell:bulls-strength")?.remainingRounds).toBe(130);
  expect(results.party.find(c=>c.id===hero.id)?.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
  expect(hero.preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(false);
  const affected=results.party.find(c=>c.id===ally.id)!;
  affected.activeEffects=[{id:"p",effectSpecId:"spell:bless",appliedRound:1,conditions:[],durationKind:"hours-24",durationRounds:14400,remainingRounds:9600,remainingSeconds:57600}];
  tickActiveEffects(affected);
  expect(extractHeroVitals(affected,"2026-12-26T00:00:00").activeEffects?.[0]).toMatchObject({remainingRounds:9599,remainingSeconds:57594});
});
