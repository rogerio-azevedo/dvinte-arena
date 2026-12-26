import { describe, expect, test } from "vitest";
import { maxTurningHitDice, parseTurnResistance, resolveUndeadTurning, spendTurningAttempts, spendGreaterTurningAttempt } from "./turn-undead";
import { combatantFromBuild } from "@/lib/game/build-character";
import { buildGrimoireView } from "@/lib/game/grimoire-view";
import { makeCombatant } from "./combat/factory";
import { applyAction, getLegalActions, publicAc, publicTouchAc, startCombat } from "./combat/engine";
import { getCatalogItem, getMonster } from "@/lib/data/srd";
import { canAct } from "./conditions";
import { visionMagicSuppressedAt } from "./vision-magic";
import { isCombatantInvisible } from "./vision";
import { segmentByTurn } from "@/lib/game/dice-feed";
import { extractHeroVitals, applyHeroVitalsToCombatant } from "@/lib/game/gm-campaign/engine";
import { hydrateReadOnlyCombatantFromVitals } from "./effective-sheet";
import type { CharacterBuild, Combatant } from "./types";

const build: CharacterBuild = {
  id: "synthetic-turner", name: "Clérigo sintético", raceId: "human", classId: "cleric", level: 13,
  classes: [{ classId: "cleric", level: 3 }, { classId: "church-inquisitor", level: 3, advancesClassId: "cleric" },
    { classId: "radiant-servant-of-pelor", level: 6, advancesClassId: "cleric" }, { classId: "contemplative", level: 1, advancesClassId: "cleric" }],
  deityId: "pelor", domains: ["domain:sun", "domain:healing"], alignment: "NB",
  pointBuyBudget: 32, baseScores: { str: 10, dex: 10, con: 12, int: 10, wis: 18, cha: 14 },
  levelScores: { wis: 3 }, skillRanks: { "knowledge-religion": 9, concentration: 9 },
  feats: ["extra-turning", "extend-spell", "divine-metamagic"], divineMetamagicFeatId: "extend-spell",
  weaponId: "mace", armorId: "chain-shirt", shieldId: "heavy-steel", spells: [], xp: 78000, goldCp: 0,
  bag: ["holy-symbol-wooden", "nightstick", "nightstick"],
};
const map = { width: 24, height: 12, walls: [] as string[] };
const abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
function monster(id: string, x: number, hd: number, resistance = 0, y = 3): Combatant {
  return makeCombatant({id,name:id,team:"monsters",kind:"monster",position:{x,y},abilities,hp:75,
    hitDiceCount:hd,turnResistance:resistance,bab:2,attacks:[],undead:true,creatureType:"Undead",spellResistance:99});
}
function fixture(targets: Combatant[], patch: Partial<CharacterBuild> = {}, seed = 11, walls: string[] = []) {
  const hero = combatantFromBuild({...build,...patch}, {x:2,y:3});
  const state = startCombat({seed,party:[hero],monsters:targets,map:{...map,walls}});
  state.turnIndex = state.initiative.findIndex(i => i.id===hero.id);
  return {state, hero:state.combatants.find(c=>c.id===hero.id)!};
}
const action = {type:"turn-undead",actorId:build.id} as const;
describe("SRD 3.5 expulsar/repreender — resolução e pool", () => {
  test("tabela exata sem sucesso/falha natural", () => {
    const totals=[-4,0,1,3,4,6,7,9,10,12,13,15,16,18,19,21,22,40];
    expect(totals.map(n=>maxTurningHitDice(9,n))).toEqual([5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13]);
    expect(maxTurningHitDice(1,0)).toBe(0);
  });
  test("resistência extra, frações, distância, orçamento, quatro resultados sem confundir DV e PV", () => {
    expect(parseTurnResistance("+2 turn resistance")).toBe(2);
    expect(parseTurnResistance("turn resistance +20")).toBe(20);
    expect(parseTurnResistance("undead traits")).toBe(0);
    expect(parseTurnResistance("turn resistance special")).toBeUndefined();
    expect(parseTurnResistance(undefined)).toBeUndefined();
    expect(parseTurnResistance(getMonster("ghoul").specialQualitiesText)).toBe(2);
    const candidates=[
      {id:"resistente",distanceFeet:5,hitDice:3,resistance:6},
      {id:"fracao",distanceFeet:10,hitDice:.5,resistance:0},
      {id:"grande",distanceFeet:15,hitDice:5,resistance:0},
      {id:"pequeno",distanceFeet:20,hitDice:1,resistance:0},
    ];
    const common={level:7,checkTotal:10,damageTotal:6,candidates};
    expect(resolveUndeadTurning({...common,mode:"turn"}).map(r=>[r.id,r.effect])).toEqual([["fracao","destroy"],["grande","turn"]]);
    expect(resolveUndeadTurning({...common,mode:"rebuke"}).map(r=>r.effect)).toEqual(["command","rebuke"]);
    expect(resolveUndeadTurning({...common,mode:"turn",greater:true}).map(r=>r.effect)).toEqual(["destroy","destroy"]);
    expect(resolveUndeadTurning({...common,mode:"turn",damageTotal:3}).map(r=>r.id)).toEqual(["fracao"]);
  });
  test("pool canônico não aceita débito ausente, negativo ou insuficiente", () => {
    const resource={turnUndeadRemaining:9,turnUndeadSpent:0};
    expect(spendTurningAttempts(resource,7)).toBe(true);
    expect(spendTurningAttempts(resource,3)).toBe(false);
    expect(spendTurningAttempts(resource,-1)).toBe(false);
    expect(spendTurningAttempts(resource,1)).toBe(true);
    expect(resource).toEqual({turnUndeadRemaining:1,turnUndeadSpent:8});
  });
  test("nível efetivo 9 (3+6), não NC13; símbolo, sinergia Religião, Nightstick único", () => {
    const {hero}=fixture([monster("esqueleto",4,1)]);
    expect(hero.turnUndeadMode).toBe("turn");
    expect(hero.turnUndeadLevel).toBe(9);
    expect(hero.turnUndeadReligionBonus).toBe(2);
    expect(hero.turnUndeadMax).toBe(13);
    expect(hero.turnUndeadHasHolySymbol).toBe(true);
    expect(getCatalogItem("holy-symbol-wooden")?.price).toBe(1);
    expect(getCatalogItem("holy-symbol-silver")?.price).toBe(25);
    expect(combatantFromBuild({...build,feats:[...build.feats,"improved-turning"]},{x:1,y:1}).turnUndeadLevel).toBe(10);
  });
  test("destruição real, RM alta, sem AoO e sem consumir slots, dados em playback", () => {
    const {state,hero}=fixture([monster("esqueleto",3,1),monster("zumbi",5,2),monster("longe",20,20)]);
    expect(getLegalActions(state)).toContainEqual(action);
    const next=applyAction(state,action);
    const actor=next.combatants.find(c=>c.id===hero.id)!;
    expect(actor.turnUndeadRemaining).toBe(12);
    expect(actor.turnUndeadSpent).toBe(1);
    expect(actor.usedStandard).toBe(true);
    expect(actor.spellSlots).toEqual(hero.spellSlots);
    for(const id of ["esqueleto","zumbi"]) expect(next.combatants.find(c=>c.id===id)?.conditions).toEqual(["dead"]);
    expect(next.combatants.find(c=>c.id==="longe")?.hp).toBe(75);
    expect(next.log.filter(e=>e.type==="turn-undead-destroy")).toHaveLength(2);
    const rolls=segmentByTurn(next.log.filter(e=>e.tag?.startsWith("turn-undead")),next.combatants).flatMap(s=>s.batches).flatMap(b=>b.stages);
    expect(rolls.map(r=>r.dice.map(d=>d.sides))).toEqual([[20],[6,6]]);
    expect(next.pendingAoo).toBeUndefined();
    expect(hero.turnUndeadRemaining).toBe(13);
    expect(()=>applyAction(next,action)).toThrow();
  });
  test("rejeita fuga, DV desconhecidos, ausência de símbolo e pool zerado sem gasto", () => {
    const contexts=[
      fixture([monster("forte",3,3,2)]), fixture([monster("desconhecido",3,1)]),
      fixture([monster("esqueleto",3,1)],{bag:[]}), fixture([monster("esqueleto",3,1)]),
      fixture([monster("repreender",3,1)],{alignment:"NM"}),
    ];
    delete contexts[1].state.combatants.find(c=>c.id==="desconhecido")!.hitDiceCount;
    contexts[3].hero.turnUndeadRemaining=0;
    for(const {state,hero} of contexts) {
      expect(getLegalActions(state)).not.toContainEqual(action);
      const before=structuredClone(hero);
      expect(()=>applyAction(state,action)).toThrow();
      expect(hero).toEqual(before);
    }
  });
  test("linha de efeito bloqueia alvo por parede", () => {
    const {state}=fixture([monster("esqueleto",3,1,0,3),monster("forte",5,8,2,3)],{},11,["4,3"]);
    expect(getLegalActions(state)).toContainEqual(action);
    const next=applyAction(state,action);
    expect(next.combatants.find(c=>c.id==="forte")?.hp).toBe(75);
    expect(next.combatants.find(c=>c.id==="esqueleto")?.conditions).toContain("dead");
  });
});

describe("Repreensão sem comando — cower real", () => {
  const evil = {alignment:"NM" as const,deityId:"hextor"};
  test("dez turnos completos, sem ação/AoO, sem vitória falsa; penaliza CA e toque uma única vez", () => {
    const {state,hero}=fixture([monster("carniçal-resistente",3,3,2)],evil);
    const foe=state.combatants.find(c=>c.team==="monsters")!;
    foe.abilities.dex=16;
    foe.flatFooted=false;
    foe.conditions=foe.conditions.filter(c=>c!=="flat-footed");
    const normal=publicAc(foe,state);
    const touch=publicTouchAc(foe,state);
    expect(hero.turnUndeadMode).toBe("rebuke");
    expect(getLegalActions(state)).toContainEqual(action);
    let next=applyAction(state,action);
    let target=next.combatants.find(c=>c.id===foe.id)!;
    expect(next.status).toBe("active");
    expect(target.hp).toBe(75);
    expect(target.conditions).toContain("rebuked");
    expect(target.activeEffects?.find(e=>e.effectSpecId==="divine:rebuke-undead")).toMatchObject({
      durationRounds:10, remainingRounds:10, durationSeconds:60, remainingSeconds:60, dispellable:false,
    });
    expect(canAct(target)).toBe(false);
    expect(publicAc(target,next)).toBe(normal-5);
    expect(publicTouchAc(target,next)).toBe(touch-5);
    expect(next.combatants.find(c=>c.id===hero.id)?.turnUndeadSpent).toBe(1);
    // Forced turn in a synthetic snapshot does not authorize offensive actions.
    const forged=structuredClone(next);
    forged.turnIndex=forged.initiative.findIndex(i=>i.id===foe.id);
    expect(getLegalActions(forged)).toEqual([{type:"end-turn",actorId:foe.id}]);
    for(let i=0;i<10;i++){
      expect(next.initiative[next.turnIndex].id).toBe(hero.id);
      next=applyAction(next,{type:"end-turn",actorId:hero.id});
      target=next.combatants.find(c=>c.id===foe.id)!;
      if(i<9){
        expect(target.activeEffects?.find(e=>e.effectSpecId==="divine:rebuke-undead")?.remainingRounds).toBe(9-i);
        expect(canAct(target)).toBe(false);
      }
    }
    expect(next.log.filter(e=>e.tag==="rebuked" && e.message.includes("perde o turno"))).toHaveLength(10);
    expect(target.activeEffects).toEqual([]);
    expect(canAct(target)).toBe(true);
    expect(next.status).toBe("active");
    next=applyAction(next,{type:"end-turn",actorId:hero.id});
    expect(next.initiative[next.turnIndex].id).toBe(foe.id);
  });
  test("AoO de carniçal armado adjacente é suprimido enquanto repreendido", () => {
    const foe=monster("guard",3,3,2);
    foe.attacks=[{id:"claw",name:"Garra",kind:"melee",damage:"1d6",damageType:"slashing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:5,damageBonus:0}];
    const {state,hero}=fixture([foe],evil);
    const liveFoe=state.combatants.find(c=>c.id===foe.id)!;
    liveFoe.flatFooted=false; liveFoe.aooRemaining=1; liveFoe.conditions=liveFoe.conditions.filter(c=>c!=="flat-footed");
    const move={type:"move",actorId:hero.id,path:[{x:2,y:3},{x:1,y:3}]} as const;
    const before=applyAction(state,{...move,path:[...move.path]},{aooMode:"prompt",shouldPromptAoo:()=>true});
    expect(before.pendingAoo?.reactorId).toBe(foe.id);
    const rebuked=applyAction(state,action);
    const after=applyAction(rebuked,{...move,path:[...move.path]},{aooMode:"prompt",shouldPromptAoo:()=>true});
    expect(after.pendingAoo).toBeUndefined();
    expect(after.combatants.find(c=>c.id===hero.id)?.position).toEqual({x:1,y:3});
  });
  test("se qualquer alvo pode ser comandado ou está no ar, não executa efeito parcial nem gasta", () => {
    const {state,hero}=fixture([monster("forte",3,3,2),monster("esqueleto",4,1)],evil);
    expect(getLegalActions(state)).not.toContainEqual(action);
    expect(()=>applyAction(state,action)).toThrow();
    expect(hero.turnUndeadSpent).toBe(0);
    const flying=fixture([monster("forte-voador",3,3,2)],evil);
    flying.state.combatants.find(c=>c.team==="monsters")!.flight={
      schemaVersion:1,mode:"flying",elevationFeet:10,headingDeg:0,
      forwardMovedThisTurnFeet:0,levelFeetSinceDescent:0,straightFeetSinceTurn:0,
    };
    expect(getLegalActions(flying.state)).not.toContainEqual(action);
    expect(()=>applyAction(flying.state,action)).toThrow();
    expect(flying.hero.turnUndeadSpent).toBe(0);
  });
  test("antimagia suprime temporariamente condição sem pausar relógio", () => {
    const {state,hero}=fixture([monster("wight",3,3,2)],evil);
    let next=applyAction(state,action);
    const actor=next.combatants.find(c=>c.id===hero.id)!;
    actor.activeEffects=[{id:"synthetic-amf",effectSpecId:"spell:antimagic-field",sourceActorId:actor.id,
      appliedRound:next.round,durationRounds:100,remainingRounds:100,conditions:[],antimagicFieldRadiusFeet:10}];
    next=applyAction(next,{type:"end-turn",actorId:hero.id});
    const victim=next.combatants.find(c=>c.team==="monsters")!;
    expect(next.initiative[next.turnIndex].id).toBe(victim.id);
    expect(canAct(victim)).toBe(true);
    expect(victim.activeEffects?.find(e=>e.effectSpecId==="divine:rebuke-undead")?.remainingRounds).toBe(9);
    next.combatants.find(c=>c.id===hero.id)!.activeEffects=[];
    next=applyAction(next,{type:"end-turn",actorId:victim.id});
    expect(canAct(next.combatants.find(c=>c.id===victim.id)!)).toBe(false);
  });
});

describe("Expulsão Maior — domínio Solar e Servo Radiante", () => {
  const greater={type:"greater-turn-undead",actorId:build.id} as const;
  test("3+CAR é teto total do Servo, sem +1 solar nem Nightstick; clérigo comum tem 1",()=>{
    const {hero}=fixture([monster("forte",3,3,2)]);
    expect(hero.turnUndeadMax).toBe(13);
    expect(hero.greaterTurningMax).toBe(5);
    expect(hero.greaterTurningRemaining).toBe(5);
    const ordinary=combatantFromBuild({...build,classes:[{classId:"cleric",level:13}]},{x:1,y:1});
    expect(ordinary.greaterTurningMax).toBe(1);
    const withoutSun=combatantFromBuild({...build,domains:["domain:healing","domain:strength"]},{x:1,y:1});
    expect(withoutSun.greaterTurningMax).toBeUndefined();
    const evil=combatantFromBuild({...build,alignment:"NM",deityId:"hextor"},{x:1,y:1});
    expect(evil.greaterTurningMax).toBeUndefined();
  });
  test("mata alvo que a expulsão normal apenas afastaria; não ignora teste, resistência, distância ou orçamento",()=>{
    const {state,hero}=fixture([monster("forte",3,3,2),monster("impossivel",4,20),monster("longe",20,1)]);
    expect(getLegalActions(state)).not.toContainEqual(action);
    expect(getLegalActions(state)).toContainEqual(greater);
    const after=applyAction(state,greater);
    expect(after.combatants.find(c=>c.id==="forte")?.conditions).toContain("dead");
    expect(after.combatants.find(c=>c.id==="impossivel")?.hp).toBe(75);
    expect(after.combatants.find(c=>c.id==="longe")?.hp).toBe(75);
    const updated=after.combatants.find(c=>c.id===hero.id)!;
    expect(updated).toMatchObject({turnUndeadRemaining:12,turnUndeadSpent:1,greaterTurningRemaining:4,greaterTurningSpent:1,usedStandard:true});
    expect(updated.spellSlots).toEqual(hero.spellSlots);
    expect(after.log.find(e=>e.type==="turn-undead-destroy")?.message).toContain("Expulsão Maior");
    expect(()=>applyAction(after,greater)).toThrow();
    const vitals=extractHeroVitals(updated,"2026-12-26T12:00:00Z");
    expect(vitals.dailyClassResources).toMatchObject({turnUndeadSpent:1,greaterTurningSpent:1});
    const hydrated=combatantFromBuild(build,{x:1,y:1});
    applyHeroVitalsToCombatant(hydrated,vitals);
    expect(hydrated).toMatchObject({turnUndeadRemaining:12,greaterTurningRemaining:4,greaterTurningSpent:1});
    expect(hydrateReadOnlyCombatantFromVitals(build,vitals)).toMatchObject({turnUndeadRemaining:12,greaterTurningRemaining:4});
    expect(buildGrimoireView(build,{source:"session",greaterTurningRemaining:4,greaterTurningMax:5}).metamagic).toMatchObject({greaterTurningPerDay:5,greaterTurningRemaining:4});
    expect(hydrateReadOnlyCombatantFromVitals(build,{...vitals,dailyClassResources:undefined})).toMatchObject({turnUndeadRemaining:13,greaterTurningRemaining:5});
  });
  test("ação ofensiva válida quebra Invisibilidade comum na superfície autoritativa, não a Maior",()=>{
    const {state,hero}=fixture([monster("forte",3,3,2)]);
    hero.activeEffects=[
      {id:"invis-a",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:9,conditions:[]},
      {id:"invis-b",effectSpecId:"spell:invisibility-greater",appliedRound:1,remainingRounds:9,conditions:[]},
    ];
    const next=applyAction(state,greater,{enforceAdjudicatedInvisibility:true});
    const after=next.combatants.find(c=>c.id===hero.id)!;
    expect(after.activeEffects?.map(e=>e.id)).toEqual(["invis-b"]);
  });
  test("Antimagia suprime percepção e Expulsão Maior conjuntamente, sem débito; ao sair restaura ação",()=>{
    const {state,hero}=fixture([monster("forte",3,3,2)]);
    hero.activeEffects=[
      {id:"invis-a",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:9,conditions:[]},
      {id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,remainingRounds:9,conditions:[],antimagicFieldRadiusFeet:10},
    ];
    expect(visionMagicSuppressedAt(state,hero)).toBe(true);
    expect(isCombatantInvisible(hero,visionMagicSuppressedAt(state,hero))).toBe(false);
    expect(getLegalActions(state)).not.toContainEqual(greater);
    const before=structuredClone(state);
    expect(()=>applyAction(state,greater,{enforceAdjudicatedInvisibility:true})).toThrow();
    expect(state).toEqual(before);
    expect(hero).toMatchObject({turnUndeadRemaining:13,turnUndeadSpent:0,greaterTurningRemaining:5,greaterTurningSpent:0});
    hero.activeEffects=hero.activeEffects.filter(e=>e.id!=="amf");
    expect(isCombatantInvisible(hero,visionMagicSuppressedAt(state,hero))).toBe(true);
    expect(getLegalActions(state)).toContainEqual(greater);
    const next=applyAction(state,greater,{enforceAdjudicatedInvisibility:true});
    const updated=next.combatants.find(c=>c.id===hero.id)!;
    expect(updated).toMatchObject({turnUndeadRemaining:12,turnUndeadSpent:1,greaterTurningRemaining:4,greaterTurningSpent:1});
    expect(isCombatantInvisible(updated,visionMagicSuppressedAt(next,updated))).toBe(false);
  });
  test("dois contadores: não debita nenhum quando o outro está zerado; tentativa válida frustrada gasta ambos",()=>{
    const counters={turnUndeadRemaining:1,turnUndeadSpent:7,greaterTurningRemaining:1,greaterTurningSpent:0};
    expect(spendGreaterTurningAttempt(counters)).toBe(true);
    expect(counters).toEqual({turnUndeadRemaining:0,turnUndeadSpent:8,greaterTurningRemaining:0,greaterTurningSpent:1});
    for(const [normal,solar] of [[0,1],[1,0]]) {
      const invalid={turnUndeadRemaining:normal,turnUndeadSpent:0,greaterTurningRemaining:solar,greaterTurningSpent:0};
      expect(spendGreaterTurningAttempt(invalid)).toBe(false);
      expect(invalid).toEqual({turnUndeadRemaining:normal,turnUndeadSpent:0,greaterTurningRemaining:solar,greaterTurningSpent:0});
    }
    for(const [normal,solar] of [[0,1],[1,0]]) {
      const {state,hero}=fixture([monster("forte",3,3,2)]);
      hero.turnUndeadRemaining=normal;
      hero.greaterTurningRemaining=solar;
      expect(getLegalActions(state)).not.toContainEqual(greater);
      expect(()=>applyAction(state,greater)).toThrow();
      expect(hero.turnUndeadSpent).toBe(0);
      expect(hero.greaterTurningSpent).toBe(0);
    }
    let observed=false;
    for(let seed=1;seed<=50;seed++){
      const {state}=fixture([monster("resistente",3,10,2)],{},seed);
      expect(getLegalActions(state)).toContainEqual(greater);
      const next=applyAction(state,greater);
      if(next.combatants.find(c=>c.id==="resistente")?.hp===75) {
        expect(next.combatants.find(c=>c.id===build.id)).toMatchObject({turnUndeadSpent:1,greaterTurningSpent:1});
        observed=true;
        break;
      }
    }
    expect(observed).toBe(true);
  });
});
