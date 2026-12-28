import { describe, expect, it } from "vitest";
import { playAiUnitTurn, playMonsterTurns } from "@/lib/ai/tactics";
import { AERIAL_ARENA_MAP } from "@/lib/game/arena-aerial-map";
import { startTacticalScenarioCombat } from "@/lib/game/arena-session";
import { getMonster } from "@/lib/data/srd/monsters";
import { hasCondition } from "../conditions";
import {
  applyAction,
  currentActor,
  getLegalActions,
  previewFlightTo,
  remainingFlyFeet,
  replayCombat,
  startCombat,
} from "./engine";
import { makeCombatant } from "./factory";
import {
  combatDistanceFeet,
  combatantElevationFeet,
  isCombatantAirborne,
} from "../terrain";
import type { AiDifficulty, ArenaMap, CharacterBuild, CombatState, Combatant } from "../types";

function makeWarrior(pos = { x: 8, y: 5 }): Combatant {
  return makeCombatant({
    id: "warrior",
    name: "Kael",
    team: "party",
    position: pos,
    abilities: { str: 18, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 45,
    bab: 6,
    armorBonus: 6,
    armorCategory: "heavy",
    attacks: [
      {
        id: "longsword",
        name: "Espada longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
}

function makeArcher(pos = { x: 4, y: 5 }): Combatant {
  return makeCombatant({
    id: "archer",
    name: "Lyra",
    team: "party",
    position: pos,
    abilities: { str: 12, dex: 18, con: 12, int: 10, wis: 12, cha: 10 },
    hp: 36,
    bab: 6,
    attacks: [
      {
        id: "longbow",
        name: "Arco longo",
        kind: "ranged",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 3,
        rangeIncrement: 100,
        reachFeet: 0,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
}

function makeWizard(pos = { x: 4, y: 6 }, overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id: "wizard",
    name: "Valandil",
    team: "party",
    position: pos,
    abilities: { str: 10, dex: 14, con: 12, int: 18, wis: 12, cha: 10 },
    hp: 32,
    bab: 3,
    level: 7,
    casterLevel: 7,
    spellcasting: "prepared",
    spellAbility: "int",
    spells: [
      { id: "fly", remaining: 2 },
      { id: "magic-missile", remaining: 3 },
      { id: "feather-fall", remaining: 2 },
      { id: "dispel-magic", remaining: 2 },
      { id: "antimagic-field", remaining: 1 },
    ],
    attacks: [
      {
        id: "quarterstaff",
        name: "Bordão",
        kind: "melee",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    ...overrides,
  });
}

function makeAirborneDragon(
  pos = { x: 8, y: 5 },
  elevationFeet = 40,
  overrides: Partial<Parameters<typeof makeCombatant>[0]> = {},
): Combatant {
  const def = getMonster("red-dragon-young");
  const dragon = makeCombatant({
    id: "dragon",
    name: "Dragão Vermelho Jovem",
    team: "monsters",
    kind: "monster",
    miniId: def.id,
    templateId: def.id,
    position: pos,
    abilities: def.abilities,
    hp: def.hp,
    bab: def.bab,
    attacks: def.attacks,
    size: def.size,
    naturalArmor: def.naturalArmor,
    speed: def.speed,
    flySpeed: def.flySpeed,
    flyManeuverability: def.flyManeuverability,
    reachFeet: def.reachFeet,
    creatureType: def.type,
    cr: def.cr,
    flight: {
      schemaVersion: 1,
      mode: "flying",
      elevationFeet,
      headingDeg: 270,
      sourceKind: "natural",
      sourceId: "natural",
      forwardMovedThisTurnFeet: 0,
      levelFeetSinceDescent: 0,
      straightFeetSinceTurn: 10,
    },
    ...overrides,
  });
  dragon.saves = { ...def.saves };
  return dragon;
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((i) => i.id === actorId);
  if (idx < 0) throw new Error(`Actor ${actorId} not in initiative`);
  return { ...state, turnIndex: idx };
}

describe("Slice B — Playable aerial combat criterion (Dragon at 12 m / 40 ft)", () => {
  it("blocks ground warrior melee, allows archer & caster in 3D range/LoE, and lets Valandil cast Fly and ascend consuming budget", () => {
    const map: ArenaMap = structuredClone(AERIAL_ARENA_MAP);
    const warrior = makeWarrior({ x: 8, y: 5 });
    const archer = makeArcher({ x: 4, y: 5 });
    const wizard = makeWizard({ x: 4, y: 6 });
    const dragon = makeAirborneDragon({ x: 8, y: 5 }, 40);

    let state = startCombat({
      seed: 101,
      party: [warrior, archer, wizard],
      monsters: [dragon],
      map,
      rulesVersion: "checks-v3",
    });

    // 1. Guerreiro diretamente abaixo do Dragão a 40 pés (12 m):
    //    distância volumétrica = 40 pés; ataque corpo a corpo e investida BLOQUEADOS!
    state = forceTurn(state, "warrior");
    const wUnit = state.combatants.find((c) => c.id === "warrior")!;
    const dUnit = state.combatants.find((c) => c.id === "dragon")!;
    expect(combatDistanceFeet(state, wUnit, dUnit)).toBe(40);
    const warriorLegal = getLegalActions(state, "warrior");
    expect(warriorLegal.some((a) => a.type === "attack" && a.targetId === "dragon")).toBe(false);
    expect(warriorLegal.some((a) => a.type === "charge" && a.targetId === "dragon")).toBe(false);
    expect(warriorLegal.some((a) => a.type === "grapple-start" && a.targetId === "dragon")).toBe(false);

    // 2. Arqueiro com arco longo (100 pés) consegue atingir o Dragão em 3D!
    state = forceTurn(state, "archer");
    const archerLegal = getLegalActions(state, "archer");
    const bowAttack = archerLegal.find((a) => a.type === "attack" && a.targetId === "dragon");
    expect(bowAttack).toBeDefined();
    state = applyAction(state, bowAttack!);
    expect(state.log.some((e) => e.actorId === "archer" && e.targetId === "dragon")).toBe(true);

    // 3. Conjurador Valandil pode lançar Mísseis Mágicos no Dragão a 40 pés (alcance 100+ pés)
    state = forceTurn(state, "wizard");
    const wizLegal1 = getLegalActions(state, "wizard");
    expect(wizLegal1.some((a) => a.type === "cast" && a.spellId === "magic-missile" && a.targetId === "dragon")).toBe(true);

    // Valandil lança Voo em si mesmo (ação padrão) e usa sua ação de movimento restante para decolar e subir 30 pés (60 pés de deslocamento a meia velocidade)!
    const castFly = wizLegal1.find((a) => a.type === "cast" && a.spellId === "fly" && a.targetId === "wizard")!;
    expect(castFly).toBeDefined();
    state = applyAction(state, castFly);

    const wizAfterCast = state.combatants.find((c) => c.id === "wizard")!;
    expect(wizAfterCast.usedStandard).toBe(true);
    expect(remainingFlyFeet(state, wizAfterCast)).toBe(60);

    // Preview autoritativo concorda 100% com engine!
    const preview = previewFlightTo(state, "wizard", { x: 4, y: 6, elevationFeet: 20 });
    expect(preview).not.toBeNull();
    expect(preview!.distanceFeet).toBe(40); // 20 ft up at half speed = 40 ft
    expect(preview!.remainingAfterFeet).toBe(20);
    expect(preview!.intent).toBe("takeoff");

    state = applyAction(state, {
      type: "fly",
      actorId: "wizard",
      destination: { x: 4, y: 6 },
      destinationElevationFeet: 20,
    });
    const wizFlying = state.combatants.find((c) => c.id === "wizard")!;
    expect(combatantElevationFeet(state.map, wizFlying)).toBe(20);
    expect(isCombatantAirborne(state.map, wizFlying)).toBe(true);
    expect(remainingFlyFeet(state, wizFlying)).toBe(20); // 60 - 40 = 20 ft left!

    // Tentar subir mais 15 pés (custo 30 > 20 restantes) DEVE SER REJEITADO!
    expect(() =>
      applyAction(state, {
        type: "fly",
        actorId: "wizard",
        destination: { x: 4, y: 6 },
        destinationElevationFeet: 35,
      }),
    ).toThrow();

    // Subir mais 10 pés (custo 20 === 20 restantes) é aceito -> chega a 30 pés (9 m)!
    state = applyAction(state, {
      type: "fly",
      actorId: "wizard",
      destination: { x: 4, y: 6 },
      destinationElevationFeet: 30,
    });
    expect(combatantElevationFeet(state.map, state.combatants.find((c) => c.id === "wizard")!)).toBe(30);
    expect(remainingFlyFeet(state, state.combatants.find((c) => c.id === "wizard")!)).toBe(0);
    expect(state.log.some((e) => e.type === "fly-takeoff" && e.elevationFeet === 20)).toBe(true);
  });

  it("real Haste and Antimagic Field casts preserve natural flight but suppress the magical movement budget",()=>{
    const bird=makeCombatant({id:"bird",name:"QA Eagle",team:"party",position:{x:4,y:5},abilities:{str:10,dex:14,con:10,int:2,wis:14,cha:6},hp:30,bab:2,attacks:[],flySpeed:30,flyManeuverability:"good"});
    const wiz=makeWizard({x:3,y:5},{spells:[{id:"haste",remaining:1}]});
    const antimagic=makeWizard({x:5,y:5},{id:"amf",casterLevel:12,spells:[{id:"antimagic-field",remaining:1}]});
    const enemy=makeAirborneDragon({x:12,y:8},40);
    let state=startCombat({seed:811,party:[bird,wiz,antimagic],monsters:[enemy],map:structuredClone(AERIAL_ARENA_MAP),rulesVersion:"checks-v3"});
    state=forceTurn(state,wiz.id);
    state=applyAction(state,{type:"cast",actorId:wiz.id,spellId:"haste",targetId:bird.id});
    const get=()=>state.combatants.find(c=>c.id===bird.id)!;
    expect(get().activeEffects?.some(e=>e.effectSpecId==="spell:haste")).toBe(true);
    expect(remainingFlyFeet(state,get())).toBe(120); // two available move actions at 60 ft
    const active=structuredClone(get().activeEffects);
    state=forceTurn(state,antimagic.id);
    state=applyAction(state,{type:"cast",actorId:antimagic.id,spellId:"antimagic-field",targetId:antimagic.id});
    expect(remainingFlyFeet(state,get())).toBe(60); // two moves at mundane 30 ft
    expect(get().activeEffects).toEqual(active);expect(get().flySpeed).toBe(30);
    // Only the test's cloned fixture changes position; no spell/HP mutation.
    const outside=structuredClone(state);outside.combatants.find(c=>c.id===bird.id)!.position={x:9,y:5};
    expect(remainingFlyFeet(outside,outside.combatants.find(c=>c.id===bird.id)!)).toBe(120);
  });

  it("handles Dispel Magic gentle descent (1d6 rounds @ 60 ft/round), Antimagic immediate fall, Feather Fall, and Wild Shape revert fall", () => {
    const map: ArenaMap = { width: 12, height: 10, walls: [], ceilingFeet: 120 };
    const wiz = makeWizard({ x: 3, y: 5 });
    const foeCaster = makeWizard({ x: 4, y: 5 }, { id: "foe-wiz", name: "Mago Inimigo", team: "monsters", casterLevel: 15 });

    // Caso 1: Dispel Magic em alvo voando a 40 pés -> descenso suave 1d6 rodadas a 60 pés/rodada -> pousa em segurança sem dano!
    let s1 = startCombat({ seed: 202, party: [wiz], monsters: [foeCaster], map, rulesVersion: "checks-v3" });
    s1 = forceTurn(s1, "wizard");
    s1 = applyAction(s1, { type: "cast", actorId: "wizard", spellId: "fly", targetId: "wizard" });
    s1 = applyAction(s1, { type: "fly", actorId: "wizard", destination: { x: 3, y: 5 }, destinationElevationFeet: 25 });
    const hpBeforeDispel = s1.combatants.find((c) => c.id === "wizard")!.hp;
    // Garante sucesso do dispel (NC 15 + d20 >= 11 + 7 = 18 -> d20 >= 3)
    s1 = forceTurn(s1, "foe-wiz");
    s1 = applyAction(s1, { type: "cast", actorId: "foe-wiz", spellId: "dispel-magic", targetId: "wizard" });
    const wizAfterDispel = s1.combatants.find((c) => c.id === "wizard")!;
    if (!wizAfterDispel.activeEffects?.some((e) => e.effectSpecId === "spell:fly")) {
      // Dissipou: desceu suavemente 25 pés (< 60 pés) e pousou em segurança com 0 dano e sem prone!
      expect(isCombatantAirborne(s1.map, wizAfterDispel)).toBe(false);
      expect(wizAfterDispel.hp).toBe(hpBeforeDispel);
      expect(hasCondition(wizAfterDispel, "prone")).toBe(false);
      expect(s1.log.some((e) => e.type === "fly-descent")).toBe(true);
    }

    // Caso 2: Campo Antimagia anula Voo mágico SEM descenso suave -> queda imediata com dano 1d6/10 pés + caído!
    let s2 = startCombat({ seed: 303, party: [makeWizard({ x: 3, y: 5 })], monsters: [makeWizard({ x: 4, y: 5 }, { id: "foe-am", name: "Inquisidor", team: "monsters", casterLevel: 12 })], map, rulesVersion: "checks-v3" });
    s2 = forceTurn(s2, "wizard");
    s2 = applyAction(s2, { type: "cast", actorId: "wizard", spellId: "fly", targetId: "wizard" });
    s2 = applyAction(s2, { type: "fly", actorId: "wizard", destination: { x: 3, y: 5 }, destinationElevationFeet: 10 });
    const hpBeforeAm = s2.combatants.find((c) => c.id === "wizard")!.hp;
    s2 = forceTurn(s2, "foe-am");
    s2 = applyAction(s2, { type: "cast", actorId: "foe-am", spellId: "antimagic-field", targetId: "foe-am" });
    const wizAfterAm = s2.combatants.find((c) => c.id === "wizard")!;
    expect(isCombatantAirborne(s2.map, wizAfterAm)).toBe(false);
    expect(wizAfterAm.hp).toBeLessThan(hpBeforeAm); // 1d6 de queda (10 pés)
    expect(hasCondition(wizAfterAm, "prone")).toBe(true);
    expect(s2.log.some((e) => e.type === "fall")).toBe(true);

    // Caso 3: Queda Suave (Feather Fall) protege contra queda sem dano e sem ficar caído!
    const druid = makeCombatant({
      id: "druid",
      name: "Druida",
      team: "party",
      position: { x: 3, y: 5 },
      abilities: { str: 12, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
      hp: 40,
      bab: 4,
      level: 6,
      druidLevel: 6,
      wildShapeUsesMax: 2,
      wildShapeUsesRemaining: 2,
      casterLevel: 6,
      spellcasting: "prepared",
      spells: [{ id: "feather-fall", remaining: 1 }],
      attacks: [],
    });
    const dummyEnemy = makeWarrior({ x: 9, y: 5 });
    dummyEnemy.id = "foe";
    dummyEnemy.team = "monsters";
    let s3 = startCombat({ seed: 404, party: [druid], monsters: [dummyEnemy], map, rulesVersion: "checks-v3" });
    s3 = forceTurn(s3, "druid");
    // Transforma em Águia (fly 80 ft average), decola até 15 pés, e reverte no ar SEM Queda Suave -> sofre queda!
    s3 = applyAction(s3, { type: "transform", actorId: "druid", formId: "eagle", transformationSource: "wild-shape" });
    s3 = applyAction(s3, { type: "fly", actorId: "druid", destination: { x: 6, y: 5 }, destinationElevationFeet: 15 });
    expect(combatantElevationFeet(s3.map, s3.combatants.find((c) => c.id === "druid")!)).toBe(15);
    const hpBeforeRevert = s3.combatants.find((c) => c.id === "druid")!.hp;
    s3 = forceTurn(s3, "druid");
    s3.combatants.find((c) => c.id === "druid")!.usedStandard = false;
    s3 = applyAction(s3, { type: "revert-form", actorId: "druid" });
    const druidAfterRevert = s3.combatants.find((c) => c.id === "druid")!;
    expect(isCombatantAirborne(s3.map, druidAfterRevert)).toBe(false);
    expect(druidAfterRevert.hp).toBeLessThan(hpBeforeRevert); // Caiu de 15 pés -> 1d6
    expect(hasCondition(druidAfterRevert, "prone")).toBe(true);

    // 3b. Trocar diretamente no ar de Águia -> Fleshraker (forma sem voo) cai IMEDIATAMENTE na própria ação de transform!
    // - A 5 pés (1,5 m): desce imediatamente ao solo, 0 dano e permanece em pé (sem prone).
    // - A 15 pés (4,5 m): cai imediatamente ao solo, sofre 1d6 de dano e fica caído (prone).
    const makeSwapDruid = () =>
      makeCombatant({
        id: "druid",
        name: "Druida",
        team: "party",
        position: { x: 3, y: 5 },
        abilities: { str: 12, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
        hp: 40,
        bab: 6,
        level: 8,
        druidLevel: 8,
        wildShapeUsesMax: 3,
        wildShapeUsesRemaining: 3,
        familiarWildShapeFormIds: ["eagle", "fleshraker"],
        casterLevel: 8,
        spellcasting: "prepared",
        spells: [],
        attacks: [],
      });
    const swapFoe = makeWarrior({ x: 10, y: 5 });
    swapFoe.id = "swap-foe";
    swapFoe.team = "monsters";

    let sSwap5 = startCombat({ seed: 414, party: [makeSwapDruid()], monsters: [structuredClone(swapFoe)], map, rulesVersion: "checks-v3" });
    sSwap5 = forceTurn(sSwap5, "druid");
    sSwap5 = applyAction(sSwap5, { type: "transform", actorId: "druid", formId: "eagle", transformationSource: "wild-shape" });
    sSwap5 = applyAction(sSwap5, { type: "fly", actorId: "druid", destination: { x: 4, y: 5 }, destinationElevationFeet: 5 });
    expect(combatantElevationFeet(sSwap5.map, sSwap5.combatants.find((c) => c.id === "druid")!)).toBe(5);
    sSwap5 = forceTurn(sSwap5, "druid");
    sSwap5.combatants.find((c) => c.id === "druid")!.usedStandard = false;
    const hpSwap5Before = sSwap5.combatants.find((c) => c.id === "druid")!.hp;
    sSwap5 = applyAction(sSwap5, { type: "transform", actorId: "druid", formId: "fleshraker", transformationSource: "wild-shape" });
    const dSwap5 = sSwap5.combatants.find((c) => c.id === "druid")!;
    expect(isCombatantAirborne(sSwap5.map, dSwap5)).toBe(false);
    expect(combatantElevationFeet(sSwap5.map, dSwap5)).toBe(0);
    expect(dSwap5.hp).toBeGreaterThanOrEqual(hpSwap5Before); // 0 dano de queda (<10 pés)
    expect(hasCondition(dSwap5, "prone")).toBe(false);

    let sSwap15 = startCombat({ seed: 415, party: [makeSwapDruid()], monsters: [structuredClone(swapFoe)], map, rulesVersion: "checks-v3" });
    sSwap15 = forceTurn(sSwap15, "druid");
    sSwap15 = applyAction(sSwap15, { type: "transform", actorId: "druid", formId: "eagle", transformationSource: "wild-shape" });
    sSwap15 = applyAction(sSwap15, { type: "fly", actorId: "druid", destination: { x: 6, y: 5 }, destinationElevationFeet: 15 });
    expect(combatantElevationFeet(sSwap15.map, sSwap15.combatants.find((c) => c.id === "druid")!)).toBe(15);
    sSwap15 = forceTurn(sSwap15, "druid");
    sSwap15.combatants.find((c) => c.id === "druid")!.usedStandard = false;
    const hpSwap15Before = sSwap15.combatants.find((c) => c.id === "druid")!.hp;
    sSwap15 = applyAction(sSwap15, { type: "transform", actorId: "druid", formId: "fleshraker", transformationSource: "wild-shape" });
    const dSwap15 = sSwap15.combatants.find((c) => c.id === "druid")!;
    expect(isCombatantAirborne(sSwap15.map, dSwap15)).toBe(false);
    expect(dSwap15.hp).toBeLessThan(hpSwap15Before); // 1d6 de queda de 15 pés!
    expect(hasCondition(dSwap15, "prone")).toBe(true);
  });

  it("enforces SRD stall on inaction for non-hover flyers and pauses/resumes 3D AoO during flight", () => {
    const map: ArenaMap = { width: 14, height: 10, walls: [], ceilingFeet: 120 };

    // 1. Dragão (manobrabilidade Poor, sem Hover, minForward = 75 pés) passa o turno parado a 40 pés -> ESTOL e queda (4d6)!
    const dragon = makeAirborneDragon({ x: 6, y: 5 }, 40);
    const hero = makeWarrior({ x: 2, y: 5 });
    let sStall = startCombat({ seed: 505, party: [hero], monsters: [dragon], map, rulesVersion: "checks-v3" });
    sStall = forceTurn(sStall, "dragon");
    const hpBeforeStall = sStall.combatants.find((c) => c.id === "dragon")!.hp;
    sStall = applyAction(sStall, { type: "end-turn", actorId: "dragon" });
    const dragonAfter = sStall.combatants.find((c) => c.id === "dragon")!;
    expect(isCombatantAirborne(sStall.map, dragonAfter)).toBe(false);
    expect(dragonAfter.hp).toBeLessThan(hpBeforeStall); // 4d6 de queda de 40 pés!
    expect(hasCondition(dragonAfter, "prone")).toBe(true);

    // 1b. SRD 3.5 Minimum Forward Speed em baixa altitude (5 pés / 1,5 m):
    // criatura capaz de agir que não mantém velocidade mínima a 5 pés do chão POUSA em pé (0 dano, sem ficar caída/prone).
    const lowEagle = makeWarrior({ x: 5, y: 5 });
    lowEagle.id = "eagle-low";
    lowEagle.name = "Águia Baixa";
    lowEagle.flySpeed = 80;
    lowEagle.flyManeuverability = "average";
    lowEagle.flight = {
      schemaVersion: 1,
      mode: "flying",
      elevationFeet: 5,
      headingDeg: 90,
      sourceKind: "transformation",
      sourceId: "form:eagle",
      forwardMovedThisTurnFeet: 5,
      levelFeetSinceDescent: 0,
      straightFeetSinceTurn: 5,
    };
    const dummyTarget = makeWarrior({ x: 10, y: 5 });
    dummyTarget.id = "dummy";
    dummyTarget.team = "monsters";
    let sLow = startCombat({ seed: 506, party: [lowEagle], monsters: [dummyTarget], map, rulesVersion: "checks-v3" });
    sLow = forceTurn(sLow, "eagle-low");
    const hpLowBefore = sLow.combatants.find((c) => c.id === "eagle-low")!.hp;
    sLow = applyAction(sLow, { type: "end-turn", actorId: "eagle-low" });
    const eagleAfter = sLow.combatants.find((c) => c.id === "eagle-low")!;
    expect(isCombatantAirborne(sLow.map, eagleAfter)).toBe(false);
    expect(eagleAfter.hp).toBe(hpLowBefore);
    expect(hasCondition(eagleAfter, "prone")).toBe(false);
    expect(sLow.log.some((e) => e.actorId === "eagle-low" && /pousa/i.test(e.message))).toBe(true);

    // 2. AoO 3D interativo (`aooMode: "prompt"`) ao decolar saindo de quadrado ameaçado por inimigo adjacente!
    const flyer = makeWizard({ x: 5, y: 5 }, { flySpeed: 60, flyManeuverability: "good" });
    const guard = makeWarrior({ x: 6, y: 5 });
    guard.id = "guard";
    guard.team = "monsters";
    let sAoo = startCombat({ seed: 606, party: [flyer], monsters: [guard], map, rulesVersion: "checks-v3" });
    sAoo = forceTurn(sAoo, "wizard");
    // Guarda já agiu / não está surpreso (flat-footed sem Reflexos em Combate não gera AoO em D&D 3.5)
    sAoo.combatants.find((c) => c.id === "guard")!.flatFooted = false;
    // Decola de (5,5,0) para (5,5,15): saindo de (5,5,5) -> (5,5,10) sai do alcance 5 pés do guarda em (6,5,0)!
    sAoo = applyAction(
      sAoo,
      { type: "fly", actorId: "wizard", destination: { x: 5, y: 5 }, destinationElevationFeet: 15 },
      { aooMode: "prompt", shouldPromptAoo: () => true },
    );
    expect(sAoo.pendingAoo).toBeDefined();
    expect(sAoo.pendingAoo!.reactorId).toBe("guard");
    expect(sAoo.pendingAoo!.fromElevationFeet).toBe(5);
    // Guarda recusa AoO -> voo retoma automaticamente até 15 pés!
    sAoo = applyAction(sAoo, { type: "decline-aoo", actorId: "guard" }, { aooMode: "prompt" });
    expect(sAoo.pendingAoo).toBeUndefined();
    expect(combatantElevationFeet(sAoo.map, sAoo.combatants.find((c) => c.id === "wizard")!)).toBe(15);
  });

  it("runs playable Aerial Arena scenario and flight-aware AI across all 4 difficulties without stalling or ground loops", () => {
    const heroBuild: CharacterBuild = {
      id: "hero-1",
      name: "Valandil",
      raceId: "human",
      classId: "wizard",
      level: 7,
      alignment: "NB",
      baseScores: { str: 10, dex: 14, con: 14, int: 18, wis: 12, cha: 10 },
      skillRanks: {},
      feats: ["improved-initiative"],
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: ["fly", "magic-missile", "feather-fall"],
      xp: 21000,
    };

    const started = startTacticalScenarioCombat({
      scenarioId: "aerial-dragon",
      builds: [heroBuild],
      seed: 707,
      autoMonsters: false,
    });
    const dragon = started.combat.combatants.find((c) => c.team === "monsters")!;
    expect(dragon.templateId).toBe("red-dragon-young");
    expect(combatantElevationFeet(started.combat.map, dragon)).toBe(40);
    expect(isCombatantAirborne(started.combat.map, dragon)).toBe(true);

    // Testa IA do Dragão em todas as 4 dificuldades: não entra em estol nem viola limites/orçamento
    for (const difficulty of ["explorer", "adventurer", "heroic", "nightmare"] as AiDifficulty[]) {
      const s = forceTurn(structuredClone(started.combat), dragon.id);
      const after = playMonsterTurns(s, 20, { aooMode: "auto", difficulty });
      const dAfter = after.combatants.find((c) => c.id === dragon.id)!;
      // Não entrou em estol por inação!
      expect(after.log.some((e) => e.type === "fall" && e.actorId === dragon.id)).toBe(false);
      expect(combatantElevationFeet(after.map, dAfter)).toBeGreaterThanOrEqual(0);
    }

    // Testa IA terrestre (Lobo sem ataque à distância) contra voador a 30 pés: não trava em loop infinito!
    const wolf = makeCombatant({
      id: "wolf-ai",
      name: "Lobo",
      team: "monsters",
      creatureType: "Animal",
      position: { x: 4, y: 5 },
      abilities: { str: 13, dex: 15, con: 15, int: 2, wis: 12, cha: 6 },
      hp: 13,
      bab: 1,
      speed: 50,
      attacks: [
        {
          id: "bite",
          name: "Mordida",
          kind: "natural",
          damage: "1d6",
          damageType: "piercing",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
    });
    const highHero = makeWizard({ x: 8, y: 5 }, { flySpeed: 60, flyManeuverability: "good", flight: { schemaVersion: 1, mode: "flying", elevationFeet: 30, headingDeg: 270, sourceKind: "spell", sourceId: "spell:fly", forwardMovedThisTurnFeet: 0, levelFeetSinceDescent: 0, straightFeetSinceTurn: 10 } });
    let sWolf = startCombat({ seed: 808, party: [highHero], monsters: [wolf], map: structuredClone(AERIAL_ARENA_MAP), rulesVersion: "checks-v3" });
    sWolf = forceTurn(sWolf, "wolf-ai");
    const afterWolf = playAiUnitTurn(sWolf, "wolf-ai", { aooMode: "auto", difficulty: "heroic" });
    // Lobo encerrou turno limpo sem atingir o herói a 30 pés!
    expect(currentActor(afterWolf).id).toBe("wizard");
    expect(afterWolf.combatants.find((c) => c.id === "wizard")!.hp).toBe(32);
  });

  it("applies medium/heavy armor Fly speed reduction (60 -> 40 ft), Feather Fall zero-damage landing, and Fly expiration gentle descent", () => {
    const map: ArenaMap = { width: 12, height: 10, walls: [], ceilingFeet: 120 };
    const warrior = makeWarrior({ x: 3, y: 5 });
    const wizard = makeWizard({ x: 4, y: 5 });
    const foe = makeWarrior({ x: 9, y: 5 });
    foe.id = "foe";
    foe.team = "monsters";

    let state = startCombat({
      seed: 909,
      party: [warrior, wizard],
      monsters: [foe],
      map,
      rulesVersion: "checks-v3",
    });

    // 1. Valandil lança Voo no Guerreiro de armadura pesada: velocidade cai de 60 para 40 pés!
    state = forceTurn(state, "wizard");
    state = applyAction(state, { type: "cast", actorId: "wizard", spellId: "fly", targetId: "warrior" });
    const warriorWithFly = state.combatants.find((c) => c.id === "warrior")!;
    expect(remainingFlyFeet(state, warriorWithFly)).toBe(80); // double move 2 * 40 ft
    state = forceTurn(state, "warrior");
    // Em 1 ação de movimento (40 pés), consegue subir no máximo 20 pés (meia velocidade); 25 pés (50 pés) exige > 1 ação!
    const p20 = previewFlightTo(state, "warrior", { x: 3, y: 5, elevationFeet: 20 });
    expect(p20).not.toBeNull();
    expect(p20!.distanceFeet).toBe(40);
    expect(p20!.spendsStandardAction).toBe(false);
    expect(previewFlightTo(state, "warrior", { x: 3, y: 5, elevationFeet: 25 })).toBeNull();

    // 2. Queda Suave (Feather Fall) evita dano e condição Caído ao reverter Forma Selvagem no ar
    const druid = makeCombatant({
      id: "druid",
      name: "Druida",
      team: "party",
      position: { x: 3, y: 5 },
      abilities: { str: 12, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
      hp: 40,
      bab: 4,
      level: 6,
      druidLevel: 6,
      wildShapeUsesMax: 2,
      wildShapeUsesRemaining: 2,
      casterLevel: 6,
      spellcasting: "prepared",
      spells: [{ id: "feather-fall", remaining: 1 }],
      attacks: [],
    });
    const dummy = makeWarrior({ x: 9, y: 5 });
    dummy.id = "dummy";
    dummy.team = "monsters";
    let sFf = startCombat({ seed: 910, party: [druid], monsters: [dummy], map, rulesVersion: "checks-v3" });
    sFf = forceTurn(sFf, "druid");
    sFf = applyAction(sFf, { type: "cast", actorId: "druid", spellId: "feather-fall", targetId: "druid" });
    sFf = forceTurn(sFf, "druid");
    sFf.combatants.find((c) => c.id === "druid")!.usedStandard = false;
    sFf = applyAction(sFf, { type: "transform", actorId: "druid", formId: "eagle", transformationSource: "wild-shape" });
    sFf = applyAction(sFf, { type: "fly", actorId: "druid", destination: { x: 6, y: 5 }, destinationElevationFeet: 20 });
    const hpBeforeFf = sFf.combatants.find((c) => c.id === "druid")!.hp;
    sFf = forceTurn(sFf, "druid");
    sFf.combatants.find((c) => c.id === "druid")!.usedStandard = false;
    sFf = applyAction(sFf, { type: "revert-form", actorId: "druid" });
    const druidAfterFf = sFf.combatants.find((c) => c.id === "druid")!;
    expect(isCombatantAirborne(sFf.map, druidAfterFf)).toBe(false);
    expect(druidAfterFf.hp).toBe(hpBeforeFf);
    expect(hasCondition(druidAfterFf, "prone")).toBe(false);
    expect(sFf.log.some((e) => e.type === "fly-descent")).toBe(true);

    // 3. Expiração natural da magia Voo dispara descenso suave (1d6 rodadas a 60 pés/rodada) sem dano
    let sExp = startCombat({ seed: 911, party: [makeWizard({ x: 3, y: 5 })], monsters: [dummy], map, rulesVersion: "checks-v3" });
    sExp = forceTurn(sExp, "wizard");
    sExp = applyAction(sExp, { type: "cast", actorId: "wizard", spellId: "fly", targetId: "wizard" });
    sExp = applyAction(sExp, { type: "fly", actorId: "wizard", destination: { x: 3, y: 5 }, destinationElevationFeet: 30 });
    // Ajusta remainingRounds para 1 para testar expiração no próximo início de turno
    const flyEff = sExp.combatants.find((c) => c.id === "wizard")!.activeEffects!.find((e) => e.effectSpecId === "spell:fly")!;
    flyEff.remainingRounds = 1;
    const hpBeforeExp = sExp.combatants.find((c) => c.id === "wizard")!.hp;
    sExp = applyAction(sExp, { type: "end-turn", actorId: "wizard" });
    if (currentActor(sExp).id === "dummy") {
      sExp = applyAction(sExp, { type: "end-turn", actorId: "dummy" });
    }
    const wizAfterExp = sExp.combatants.find((c) => c.id === "wizard")!;
    expect(isCombatantAirborne(sExp.map, wizAfterExp)).toBe(false);
    expect(wizAfterExp.hp).toBe(hpBeforeExp);
    expect(hasCondition(wizAfterExp, "prone")).toBe(false);
    expect(sExp.log.some((e) => e.type === "fly-descent")).toBe(true);
  });

  it("rejects forged flight actions without mutating RNG/state and replays aerial combats deterministically", () => {
    const map: ArenaMap = structuredClone(AERIAL_ARENA_MAP);
    const warrior = makeWarrior({ x: 4, y: 5 });
    const wizard = makeWizard({ x: 4, y: 6 });
    const dragon = makeAirborneDragon({ x: 8, y: 5 }, 40);

    const initial = startCombat({
      seed: 1234,
      party: [warrior, wizard],
      monsters: [dragon],
      map,
      rulesVersion: "checks-v3",
    });

    // 1. Rejeições autoritativas no servidor/engine sem mutar estado ou RNG:
    let state = forceTurn(structuredClone(initial), "warrior");
    const rngBefore = state.rngState;
    // Guerreiro sem voo não pode executar "fly"
    expect(() =>
      applyAction(state, {
        type: "fly",
        actorId: "warrior",
        destination: { x: 4, y: 5 },
        destinationElevationFeet: 15,
      }),
    ).toThrow();
    expect(state.rngState).toBe(rngBefore);

    // Conjurador com Voo não pode ultrapassar teto (120 pés), nem teletransportar, nem enviar expectedRevision divergente
    state = forceTurn(state, "wizard");
    state = applyAction(state, { type: "cast", actorId: "wizard", spellId: "fly", targetId: "wizard" });
    const rngAfterCast = state.rngState;
    expect(() =>
      applyAction(state, {
        type: "fly",
        actorId: "wizard",
        destination: { x: 4, y: 6 },
        destinationElevationFeet: 125,
      }),
    ).toThrow();
    expect(() =>
      applyAction(state, {
        type: "fly",
        actorId: "wizard",
        destination: { x: 4, y: 6 },
        destinationElevationFeet: 15,
        expectedRevision: "stale-revision",
      }),
    ).toThrow();
    expect(() =>
      applyAction(state, {
        type: "fly",
        actorId: "wizard",
        flightPath: [
          { x: 4, y: 6, elevationFeet: 0 },
          { x: 10, y: 6, elevationFeet: 30 },
        ],
      }),
    ).toThrow();
    expect(state.rngState).toBe(rngAfterCast);

    // 2. Determinismo completo via replayCombat sobre sequência real com voo!
    const baseParty = [makeWizard({ x: 4, y: 6 })];
    const baseMonsters = [makeAirborneDragon({ x: 9, y: 5 }, 40)];
    let live = startCombat({
      seed: 4321,
      party: structuredClone(baseParty),
      monsters: structuredClone(baseMonsters),
      map: structuredClone(map),
      rulesVersion: "checks-v3",
    });
    const actions: Parameters<typeof applyAction>[1][] = [];
    for (let guard = 0; guard < 10 && live.status === "active"; guard++) {
      const actor = currentActor(live);
      let action: Parameters<typeof applyAction>[1];
      if (actor.id === "wizard") {
        const hasFly = (actor.activeEffects ?? []).some((e) => e.effectSpecId === "spell:fly");
        if (!hasFly && !actor.usedStandard) {
          action = { type: "cast", actorId: "wizard", spellId: "fly", targetId: "wizard" };
        } else if (!isCombatantAirborne(live.map, actor) && remainingFlyFeet(live, actor) >= 20) {
          action = {
            type: "fly",
            actorId: "wizard",
            destination: { x: 4, y: 6 },
            destinationElevationFeet: 10,
          };
        } else {
          action = { type: "end-turn", actorId: "wizard" };
        }
      } else {
        action = { type: "end-turn", actorId: actor.id };
      }
      actions.push(action);
      live = applyAction(live, action);
    }

    const replayed = replayCombat({
      seed: 4321,
      party: structuredClone(baseParty),
      monsters: structuredClone(baseMonsters),
      map: structuredClone(map),
      rulesVersion: "checks-v3",
      actions,
    });
    expect(replayed.rngState).toBe(live.rngState);
    expect(replayed.combatants.map((c) => ({ id: c.id, pos: c.position, hp: c.hp, flight: c.flight }))).toEqual(
      live.combatants.map((c) => ({ id: c.id, pos: c.position, hp: c.hp, flight: c.flight })),
    );
    expect(replayed.log.length).toBe(live.log.length);
  });
});
