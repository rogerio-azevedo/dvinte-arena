import { describe, expect, test } from "vitest";
import { getMonster, MONSTERS } from "@/lib/data/srd";
import { validateCuratedMonsterOverlays } from "@/lib/data/srd/monster-abilities";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { applyAction, currentActor, getLegalActions, startCombat } from "./engine";
import { makeCombatant } from "./factory";
import { hasCondition } from "../conditions";
import type { ArenaMap, Combatant } from "../types";

const FLAT_MAP: ArenaMap = {
  width: 16,
  height: 12,
  walls: [],
};

function monsterFromCatalog(id: string, position: { x: number; y: number }, customId?: string): Combatant {
  const def = getMonster(id);
  const unit = makeCombatant({
    id: customId ?? `m-${id}`,
    name: def.name,
    team: "monsters",
    kind: "monster",
    miniId: def.id,
    templateId: def.id,
    position,
    abilities: def.abilities,
    hp: def.hp,
    bab: def.bab,
    attacks: def.attacks,
    size: def.size,
    armorBonus: def.armorBonus,
    shieldBonus: def.shieldBonus,
    naturalArmor: def.naturalArmor,
    deflection: def.deflectionBonus,
    dodge: def.miscAcBonus,
    speed: def.speed,
    reachFeet: def.reachFeet || 5,
    intelligence: def.intelligence,
    cr: def.cr,
    damageReduction: def.damageReduction,
    spellResistance: def.spellResistance,
    undead: def.undead,
    construct: def.construct,
    creatureType: def.type,
    naturalSlots: def.naturalSlots,
    abilitiesSpec: def.abilitiesSpec,
    tacticalProfile: def.tacticalProfile,
    grappleBonus: def.grappleBonus,
    tripStabilityBonus: def.tripStabilityBonus,
    incorporeal: def.incorporeal,
    extraStandardPerRound: def.extraStandardPerRound,
    damageImmunities: def.damageImmunities,
    damageVulnerabilities: def.damageVulnerabilities,
    damageResistances: def.damageResistances,
  });
  unit.saves = { ...def.saves };
  return unit;
}

function makeTargetHero(id: string, position: { x: number; y: number }, overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id,
    name: overrides.name ?? `Herói ${id}`,
    team: "party",
    kind: "pc",
    position,
    abilities: overrides.abilities ?? { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
    hp: overrides.hp ?? 90,
    bab: overrides.bab ?? 4,
    attacks: [
      {
        id: "sword",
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
    creatureType: "Humanoid",
    ...overrides,
  });
}

function advanceTo(state: ReturnType<typeof startCombat>, actorId: string) {
  let next = state;
  let guard = 0;
  while (next.status === "active" && next.initiative[next.turnIndex]!.id !== actorId && guard < 12) {
    next = applyAction(next, { type: "end-turn", actorId: next.initiative[next.turnIndex]!.id });
    guard += 1;
  }
  return next;
}

describe("Fase 5 — Habilidades Especiais de Monstros (Ondas M2 & M3) + IA Tática", () => {
  test("todos os overlays curados (incluindo Fase 5) passam validação referencial", () => {
    expect(validateCuratedMonsterOverlays(MONSTERS)).toEqual([]);
  });

  test("MM III p.40: Fleshraker NPC — rake de investida +4 (base +2), 1d6+2, sem ataque comum extra", () => {
    const dino = monsterFromCatalog("fleshraker", { x: 1, y: 2 });
    const hero = makeTargetHero("hero", { x: 5, y: 2 }, { hp: 5000, abilities: {str: 12, dex: 4, con: 14, int: 10, wis: 10, cha: 10} });
    let state = startCombat({ seed: 95, party: [hero], monsters: [dino], map: FLAT_MAP, rulesVersion: "checks-v3" });
    if (currentActor(state).id !== dino.id) state = applyAction(state,{type:"end-turn", actorId: hero.id});
    const legal = getLegalActions(state);
    const charge = legal.find(a => a.type === "charge" && a.targetId === hero.id && a.attackId === "claw-left");
    expect(charge).toBeDefined();
    const after = applyAction(state, charge!);
    const evs = after.log.slice(state.log.length);
    const attacks = evs.filter(e => (e.type === "hit" || e.type === "miss") && e.actorId === dino.id);
    expect(attacks.map(e => e.attackId)).toEqual(["claw-left","claw-right","tail","fleshraker-rake"]);
    const rake = attacks.at(-1)!;
    expect(rake.bonus).toBe(4);
    expect(rake.type).toBe("hit");
    const damage = evs.slice(evs.indexOf(rake)+1).find(e => e.type === "damage" && e.actorId === dino.id);
    expect(damage?.dice?.map(d=>d.sides)).toEqual([6]);
    expect(damage?.bonus).toBe(2);
    expect(damage?.dealt).toBe((damage?.dice?.[0]?.value ?? 0)+2);
    expect(after.combatants.find(c=>c.id===dino.id)?.usedFullRound).toBe(true);
    // An old serialized catalog revision retains the old single-charge behavior.
    const prior = applyAction({...state,catalogRevision:"checks-v3.0"},charge!);
    expect(prior.log.slice(state.log.length).some(e=>e.attackId==="fleshraker-rake")).toBe(false);
  });

  test("Onda M2 — Leão usa Bote (Pounce): investida executa ataque total completo (2 garras + mordida) e IA escolhe investir", () => {
    const lion = monsterFromCatalog("lion", { x: 8, y: 5 });
    const hero = makeTargetHero("h1", { x: 4, y: 5 }, { hp: 120, armorBonus: 0 });

    let state = startCombat({ seed: 701, party: [hero], monsters: [lion], map: FLAT_MAP });
    state = advanceTo(state, lion.id);

    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("charge");

    state = applyAction(state, chosen);
    expect(state.log.some((e) => e.sourceAbilityId === "lion-pounce")).toBe(true);
    const attackEvents = state.log.filter(
      (e) => (e.type === "hit" || e.type === "miss") && e.actorId === lion.id,
    );
    expect(attackEvents.length).toBeGreaterThanOrEqual(3);
  });

  test("Onda M2 — Troll executa Dilacerar (Rend) ao acertar 2 garras e Regeneração 5 (suprimida por fogo)", () => {
    const troll = monsterFromCatalog("troll", { x: 5, y: 5 });
    troll.hp = 40; // Ferido para testar regeneração
    const hero = makeTargetHero("h1", { x: 4, y: 5 }, {
      hp: 150,
      abilities: { str: 10, dex: 6, con: 12, int: 18, wis: 10, cha: 10 },
      spells: [{ id: "burning-hands", remaining: 1 }],
      casterLevel: 5,
      spellcasting: "prepared",
    });

    let state = startCombat({ seed: 702, party: [hero], monsters: [troll], map: FLAT_MAP });
    state = advanceTo(state, troll.id);

    // No início do turno do Troll ferido (sem fogo), Regeneração 5 curou +5 PV!
    const trollAfterRegen = state.combatants.find((c) => c.id === troll.id)!;
    expect(trollAfterRegen.hp).toBe(45);
    expect(state.log.some((e) => e.sourceAbilityId === "troll-regeneration")).toBe(true);

    // IA do Troll escolhe ataque total natural no herói (maximizando Dilacerar)
    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("full-attack");
    state = applyAction(state, chosen);

    // Com CA baixa do alvo, ambas as garras acertam e ativam Dilacerar (2d6+9)
    expect(state.log.some((e) => e.sourceAbilityId === "troll-rend")).toBe(true);

    // Herói usa Mãos Flamejantes (fogo) → suprime Regeneração na próxima rodada!
    state = applyAction(state, { type: "end-turn", actorId: troll.id });
    state = applyAction(state, {
      type: "cast",
      actorId: "h1",
      spellId: "burning-hands",
      targetId: troll.id,
    });
    const hpAfterFire = state.combatants.find((c) => c.id === troll.id)!.hp;
    state = applyAction(state, { type: "end-turn", actorId: "h1" });
    // No novo turno do Troll, regeneração foi interrompida por fogo
    expect(state.combatants.find((c) => c.id === troll.id)!.hp).toBe(hpAfterFire);
    expect(state.log.some((e) => /interrompida por fogo/i.test(e.message))).toBe(true);
  });

  test("Onda M2 — Minotauro executa Investida Poderosa (4d6+6) escolhida pela IA", () => {
    const minotaur = monsterFromCatalog("minotaur", { x: 9, y: 5 });
    const hero = makeTargetHero("h1", { x: 4, y: 5 }, {
      hp: 120,
      abilities: { str: 10, dex: 6, con: 12, int: 10, wis: 10, cha: 10 },
    });

    let state = startCombat({ seed: 703, party: [hero], monsters: [minotaur], map: FLAT_MAP });
    state = advanceTo(state, minotaur.id);

    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("charge");
    state = applyAction(state, chosen);
    expect(state.log.some((e) => /Investida Poderosa/i.test(e.message))).toBe(true);
    expect(state.combatants.find((c) => c.id === "h1")!.hp).toBeLessThan(120);
  });

  test("Onda M2 — Elefante usa Atropelar (Trample) escolhido pela IA contra 2 heróis alinhados", () => {
    const elephant = monsterFromCatalog("elephant", { x: 9, y: 5 });
    const h1 = makeTargetHero("h1", { x: 7, y: 5 }, { hp: 100 });
    const h2 = makeTargetHero("h2", { x: 5, y: 5 }, { hp: 100 });

    let state = startCombat({ seed: 704, party: [h1, h2], monsters: [elephant], map: FLAT_MAP });
    state = advanceTo(state, elephant.id);

    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("monster-ability");
    expect(chosen.abilityId).toBe("elephant-trample");

    state = applyAction(state, chosen);
    expect(state.log.some((e) => e.sourceAbilityId === "elephant-trample")).toBe(true);
    expect(state.combatants.find((c) => c.id === "h1")!.hp).toBeLessThan(100);
  });

  test("Onda M2 — Cubo Gelatinoso escolhe Engolfar na IA (mesmo com Int 0) e aplica ácido + condição engulfed", () => {
    const cube = monsterFromCatalog("gelatinous-cube", { x: 6, y: 5 });
    const hero = makeTargetHero("h1", { x: 5, y: 5 }, {
      hp: 80,
      abilities: { str: 10, dex: 4, con: 10, int: 10, wis: 10, cha: 10 },
    });
    hero.saves.ref = -5;

    let state = startCombat({ seed: 705, party: [hero], monsters: [cube], map: FLAT_MAP });
    state = advanceTo(state, cube.id);

    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("monster-ability");
    expect(chosen.abilityId).toBe("cube-engulf");

    state = applyAction(state, chosen);
    const engulfedHero = state.combatants.find((c) => c.id === "h1")!;
    expect(hasCondition(engulfedHero, "engulfed")).toBe(true);
    expect(engulfedHero.engulfedById).toBe(cube.id);
    expect(engulfedHero.hp).toBeLessThan(80);
  });

  test("Onda M3 — Dragão Vermelho Jovem prioriza Sopro de Fogo em cone contra 2 heróis e entra em recarga", () => {
    const dragon = monsterFromCatalog("red-dragon-young", { x: 8, y: 5 });
    const h1 = makeTargetHero("h1", { x: 5, y: 5 }, { hp: 100 });
    const h2 = makeTargetHero("h2", { x: 4, y: 4 }, { hp: 100 });

    let state = startCombat({ seed: 706, party: [h1, h2], monsters: [dragon], map: FLAT_MAP });
    state = advanceTo(state, dragon.id);

    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("monster-ability");
    expect(chosen.abilityId).toBe("red-young-breath");

    state = applyAction(state, chosen);
    expect(state.combatants.find((c) => c.id === "h1")!.hp).toBeLessThan(100);
    expect(state.combatants.find((c) => c.id === "h2")!.hp).toBeLessThan(100);
    // Entrou em cooldown por 3 rodadas
    const dAfter = state.combatants.find((c) => c.id === dragon.id)!;
    expect(dAfter.abilityState?.["red-young-breath"]?.cooldownUntilRound).toBeGreaterThan(state.round);
  });

  test("Onda M3 — Ettercap escolhe Teia à distância na IA e Veneno reduz Destreza no corpo a corpo", () => {
    const ettercap = monsterFromCatalog("ettercap", { x: 9, y: 5 });
    const hero = makeTargetHero("h1", { x: 5, y: 5 }, {
      hp: 80,
      abilities: { str: 12, dex: 12, con: 8, int: 10, wis: 10, cha: 10 },
    });
    hero.saves.fort = -4;

    let state = startCombat({ seed: 707, party: [hero], monsters: [ettercap], map: FLAT_MAP });
    state = advanceTo(state, ettercap.id);

    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("monster-ability");
    expect(chosen.abilityId).toBe("ettercap-web");

    // Testa também veneno pós-acerto da mordida do Ettercap adjacente
    const closeEttercap = monsterFromCatalog("ettercap", { x: 6, y: 5 });
    closeEttercap.bab = 15; // Garante acerto da mordida
    let s2 = startCombat({ seed: 708, party: [hero], monsters: [closeEttercap], map: FLAT_MAP });
    s2 = advanceTo(s2, closeEttercap.id);
    s2 = applyAction(s2, {
      type: "attack",
      actorId: closeEttercap.id,
      targetId: "h1",
      attackId: "bite",
    });
    const poisonedHero = s2.combatants.find((c) => c.id === "h1")!;
    expect(poisonedHero.abilityDamage?.dex ?? 0).toBeGreaterThan(0);
  });

  test("Onda M3 — Basilisco escolhe Olhar Petrificante e petrifica alvo que falha em Fortitude", () => {
    const basilisk = monsterFromCatalog("basilisk", { x: 8, y: 5 });
    const hero = makeTargetHero("h1", { x: 5, y: 5 }, {
      hp: 60,
      abilities: { str: 10, dex: 10, con: 6, int: 10, wis: 10, cha: 10 },
    });
    hero.saves.fort = -5;

    let state = startCombat({ seed: 712, party: [hero], monsters: [basilisk], map: FLAT_MAP });
    state = advanceTo(state, basilisk.id);

    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("monster-ability");
    expect(chosen.abilityId).toBe("basilisk-gaze");

    state = applyAction(state, chosen);
    expect(state.log.some((e) => e.sourceAbilityId === "basilisk-gaze" && e.type === "save")).toBe(true);
    expect(hasCondition(state.combatants.find((c) => c.id === "h1")!, "petrified")).toBe(true);
  });

  test("Onda M3 — Múmia usa Desespero (Medo) e Hidra usa Cura Acelerada 15 + 5 mordidas", () => {
    const mummy = monsterFromCatalog("mummy", { x: 7, y: 5 });
    const h1 = makeTargetHero("h1", { x: 5, y: 5 }, { hp: 80 });
    h1.saves.will = -5;
    const h2 = makeTargetHero("h2", { x: 5, y: 6 }, { hp: 80 });
    h2.saves.will = -5;

    let state = startCombat({ seed: 710, party: [h1, h2], monsters: [mummy], map: FLAT_MAP });
    state = advanceTo(state, mummy.id);
    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    expect(chosen.type).toBe("monster-ability");
    expect(chosen.abilityId).toBe("mummy-despair");
    state = applyAction(state, chosen);
    expect(hasCondition(state.combatants.find((c) => c.id === "h1")!, "frightened")).toBe(true);

    // Hidra de 5 cabeças: Cura Acelerada 15 + 5 mordidas no ataque total
    const hydra = monsterFromCatalog("five-headed-hydra", { x: 6, y: 5 });
    hydra.hp = 30;
    const tank = makeTargetHero("tank", { x: 4, y: 5 }, { hp: 200 });
    let s2 = startCombat({ seed: 711, party: [tank], monsters: [hydra], map: FLAT_MAP });
    s2 = advanceTo(s2, hydra.id);
    expect(s2.combatants.find((c) => c.id === hydra.id)!.hp).toBe(45);
    const hydraAction = chooseMonsterAction(s2, { difficulty: "heroic" });
    expect(hydraAction.type).toBe("full-attack");
    expect(hydraAction.sequence).toHaveLength(5);
  });
});
