import { describe, expect, test } from "vitest";
import { applyAction, getLegalActions, publicAc, remainingMoveFeet, startCombat } from "./engine";
import { makeCombatant } from "./factory";
import { hasCondition } from "../conditions";
import { effectiveSaveBreakdown } from "../checks";
import { effectiveAbilityScore } from "./maneuvers";
import { combatantFromBuild } from "@/lib/game/build-character";
import { mergeProgress } from "@/lib/game/progression";
import type { ArenaMap, CharacterBuild, Combatant } from "../types";

const OPEN_MAP: ArenaMap = {
  width: 14,
  height: 10,
  walls: [],
};

function makeHero(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id: overrides.id ?? "hero",
    name: overrides.name ?? "Valandil",
    team: overrides.team ?? "party",
    kind: overrides.kind ?? "pc",
    position: overrides.position ?? { x: 2, y: 5 },
    abilities: overrides.abilities ?? { str: 12, dex: 14, con: 14, int: 18, wis: 16, cha: 12 },
    hp: overrides.hp ?? 60,
    bab: overrides.bab ?? 6,
    attacks: overrides.attacks ?? [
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
    casterLevel: overrides.casterLevel ?? 12,
    spellcasting: overrides.spellcasting ?? "prepared",
    spellAbility: overrides.spellAbility ?? "int",
    ...overrides,
  });
}

function makeTarget(id: string, x: number, y: number, overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id,
    name: overrides.name ?? `Inimigo ${id}`,
    team: "monsters",
    kind: "monster",
    position: { x, y },
    abilities: overrides.abilities ?? { str: 14, dex: 10, con: 14, int: 8, wis: 10, cha: 8 },
    hp: overrides.hp ?? 80,
    bab: overrides.bab ?? 4,
    attacks: [
      {
        id: "club",
        name: "Clava",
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
    creatureType: overrides.creatureType ?? "Humanoid",
    ...overrides,
  });
}

describe("Fase 5 — Motor de Magias Tipadas e Consumíveis com Cargas", () => {
  test("Escudo Arcano bloqueia Mísseis Mágicos completamente e registra efeito dissipável", () => {
    const hero = makeHero({
      id: "wizard",
      position: { x: 2, y: 5 },
      spells: [{ id: "shield", remaining: 1 }],
      abilities: { str: 10, dex: 20, con: 14, int: 18, wis: 12, cha: 10 },
    });
    const enemy = makeTarget("enemy-mage", 6, 5, {
      abilities: { str: 10, dex: 8, con: 12, int: 16, wis: 10, cha: 10 },
      spells: [{ id: "magic-missile", remaining: 1 }],
      casterLevel: 5,
      spellcasting: "prepared",
      spellAbility: "int",
    });

    let state = startCombat({ seed: 101, party: [hero], monsters: [enemy], map: OPEN_MAP });
    if (state.initiative[0]!.id !== "wizard") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[0]!.id });
    }
    state = applyAction(state, { type: "cast", actorId: "wizard", spellId: "shield", targetId: "wizard" });
    const wizAfterShield = state.combatants.find((c) => c.id === "wizard")!;
    expect(wizAfterShield.spellShieldBonus).toBe(4);
    expect(wizAfterShield.activeEffects?.some((e) => e.blocksMagicMissile)).toBe(true);

    state = applyAction(state, { type: "end-turn", actorId: "wizard" });
    const hpBefore = state.combatants.find((c) => c.id === "wizard")!.hp;
    state = applyAction(state, {
      type: "cast",
      actorId: "enemy-mage",
      spellId: "magic-missile",
      targetId: "wizard",
    });
    const hpAfter = state.combatants.find((c) => c.id === "wizard")!.hp;
    expect(hpAfter).toBe(hpBefore);
    expect(state.log.some((e) => /Escudo Arcano.*bloqueia.*Mísseis Mágicos/i.test(e.message))).toBe(true);
  });

  test("Raio Ardente dispara 3 raios em NC 11+, Escudo da Fé escala até +5 em NC 18 e Bênção concede +1 vs medo", () => {
    const caster = makeHero({
      id: "archmage",
      casterLevel: 18,
      abilities: { str: 10, dex: 24, con: 14, int: 20, wis: 20, cha: 12 },
      spells: [
        { id: "scorching-ray", remaining: 1 },
        { id: "shield-of-faith", remaining: 1 },
        { id: "bless", remaining: 1 },
      ],
    });
    const dummy = makeTarget("dummy", 5, 5, { hp: 200 });
    let state = startCombat({ seed: 202, party: [caster], monsters: [dummy], map: OPEN_MAP });
    if (state.initiative[0]!.id !== "archmage") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[0]!.id });
    }

    // 1. Raio Ardente em NC 18 dispara exatamente 3 raios
    state = applyAction(state, {
      type: "cast",
      actorId: "archmage",
      spellId: "scorching-ray",
      targetId: "dummy",
    });
    const rayRolls = state.log.filter(
      (e) => (e.type === "hit" || e.type === "miss") && e.actorId === "archmage" && e.targetId === "dummy",
    );
    expect(rayRolls).toHaveLength(3);

    // Próximo turno: Escudo da Fé em NC 18 concede +5 de deflexão
    state = applyAction(state, { type: "end-turn", actorId: "archmage" });
    state = applyAction(state, { type: "end-turn", actorId: "dummy" });
    state = applyAction(state, {
      type: "cast",
      actorId: "archmage",
      spellId: "shield-of-faith",
      targetId: "archmage",
    });
    expect(state.combatants.find((c) => c.id === "archmage")!.deflection).toBe(5);

    // Próximo turno: Bênção concede +1 moral em ataques e +1 moral contra medo
    state = applyAction(state, { type: "end-turn", actorId: "archmage" });
    state = applyAction(state, { type: "end-turn", actorId: "dummy" });
    state = applyAction(state, {
      type: "cast",
      actorId: "archmage",
      spellId: "bless",
      targetId: "archmage",
    });
    const blessed = state.combatants.find((c) => c.id === "archmage")!;
    const normalWill = effectiveSaveBreakdown(blessed, "will", { source: "spell" }).total;
    const fearWill = effectiveSaveBreakdown(blessed, "will", { source: "ability", descriptor: "fear" }).total;
    expect(fearWill).toBe(normalWill + 1);
  });

  test("Toque da Fadiga exige teste de Fortitude para aplicar fadiga", () => {
    const caster = makeHero({
      id: "caster",
      position: { x: 2, y: 5 },
      casterLevel: 3,
      bab: 12,
      abilities: { str: 18, dex: 24, con: 14, int: 12, wis: 10, cha: 10 },
      spells: [{ id: "touch-of-fatigue", remaining: 1 }],
    });
    const sturdy = makeTarget("sturdy", 3, 5, {
      abilities: { str: 14, dex: 8, con: 30, int: 10, wis: 10, cha: 10 },
    });
    sturdy.saves.fort = 25; // Passa com folga na Fortitude CD 11

    let state = startCombat({ seed: 303, party: [caster], monsters: [sturdy], map: OPEN_MAP });
    if (state.initiative[0]!.id !== "caster") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[0]!.id });
    }
    state = applyAction(state, {
      type: "cast",
      actorId: "caster",
      spellId: "touch-of-fatigue",
      targetId: "sturdy",
    });
    const fortSaveEvent = state.log.find(
      (e) => e.type === "save" && e.saveType === "fort" && e.targetId === "sturdy",
    );
    expect(fortSaveEvent).toBeTruthy();
    expect(hasCondition(state.combatants.find((c) => c.id === "sturdy")!, "fatigued")).toBe(false);
  });

  test("Tempestade Glacial cria zona de terreno difícil que dobra custo de movimento", () => {
    const caster = makeHero({
      id: "mage",
      position: { x: 1, y: 5 },
      abilities: { str: 10, dex: 24, con: 14, int: 18, wis: 10, cha: 10 },
      spells: [{ id: "ice-storm", remaining: 1 }],
    });
    const enemy = makeTarget("foe", 6, 5, { speed: 20, hp: 100 });
    let state = startCombat({ seed: 404, party: [caster], monsters: [enemy], map: OPEN_MAP });
    if (state.initiative[0]!.id !== "mage") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[0]!.id });
    }
    state = applyAction(state, {
      type: "cast",
      actorId: "mage",
      spellId: "ice-storm",
      targetId: "foe",
    });
    expect(state.zones?.length).toBe(1);
    expect(state.zones![0]!.kind).toBe("difficult-terrain");

    state = applyAction(state, { type: "end-turn", actorId: "mage" });
    // Mover 1 quadrado (5 pés base) dentro do terreno difícil custa 10 pés!
    const afterStep = applyAction(state, {
      type: "move",
      actorId: "foe",
      path: [
        { x: 6, y: 5 },
        { x: 5, y: 5 },
      ],
      destination: { x: 5, y: 5 },
    });
    expect(afterStep.combatants.find((c) => c.id === "foe")!.movedFeet).toBe(10);
  });

  test("Novas magias Fase 5: Relâmpago em linha, Velocidade, Pele de Árvore, Flecha Ácida DoT, Toque Vampírico e Dissipar Magia", () => {
    const mage = makeHero({
      id: "mage",
      position: { x: 1, y: 5 },
      casterLevel: 10,
      bab: 12,
      abilities: { str: 16, dex: 26, con: 14, int: 20, wis: 16, cha: 12 },
      spells: [
        { id: "lightning-bolt", remaining: 1 },
        { id: "haste", remaining: 1 },
        { id: "barkskin", remaining: 1 },
        { id: "acid-arrow", remaining: 1 },
        { id: "vampiric-touch", remaining: 1 },
        { id: "dispel-magic", remaining: 1 },
      ],
    });
    const foeA = makeTarget("foe-a", 4, 5, { hp: 120 });
    const foeB = makeTarget("foe-b", 7, 5, { hp: 120 });

    let state = startCombat({ seed: 505, party: [mage], monsters: [foeA, foeB], map: OPEN_MAP });
    while (state.initiative[state.turnIndex]!.id !== "mage") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[state.turnIndex]!.id });
    }

    // 1. Relâmpago em linha acerta AMBOS os inimigos alinhados em y=5!
    state = applyAction(state, {
      type: "cast",
      actorId: "mage",
      spellId: "lightning-bolt",
      targetId: "foe-a",
    });
    expect(state.combatants.find((c) => c.id === "foe-a")!.hp).toBeLessThan(120);
    expect(state.combatants.find((c) => c.id === "foe-b")!.hp).toBeLessThan(120);

    // 2. Próximo turno: Velocidade (+30 pés, +1 CA, ataque extra)
    state = applyAction(state, { type: "end-turn", actorId: "mage" });
    while (state.initiative[state.turnIndex]!.id !== "mage") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[state.turnIndex]!.id });
    }
    const acBefore = publicAc(state.combatants.find((c) => c.id === "mage")!, state);
    state = applyAction(state, { type: "cast", actorId: "mage", spellId: "haste", targetId: "mage" });
    const hasted = state.combatants.find((c) => c.id === "mage")!;
    expect(publicAc(hasted, state)).toBe(acBefore + 1);
    expect(remainingMoveFeet(hasted)).toBe(60); // 30 base + 30 Velocidade

    // 3. Próximo turno: Pele de Árvore em NC 10 (+4 armadura natural)
    state = applyAction(state, { type: "end-turn", actorId: "mage" });
    while (state.initiative[state.turnIndex]!.id !== "mage") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[state.turnIndex]!.id });
    }
    state = applyAction(state, { type: "cast", actorId: "mage", spellId: "barkskin", targetId: "mage" });
    expect(publicAc(state.combatants.find((c) => c.id === "mage")!, state)).toBe(acBefore + 1 + 4);

    // 4. Dissipar Magia: aplica efeito mágico no inimigo e dissipa
    state = applyAction(state, { type: "end-turn", actorId: "mage" });
    while (state.initiative[state.turnIndex]!.id !== "mage") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[state.turnIndex]!.id });
    }
    state = applyAction(state, {
      type: "cast",
      actorId: "mage",
      spellId: "acid-arrow",
      targetId: "foe-a",
    });
    const foeAAfterArrow = state.combatants.find((c) => c.id === "foe-a")!;
    expect(foeAAfterArrow.activeEffects?.some((e) => e.dotDamageDice === "2d4")).toBe(true);

    // Próximo turno de foe-a sofre dano contínuo de ácido
    const hpBeforeDot = foeAAfterArrow.hp;
    state = applyAction(state, { type: "end-turn", actorId: "mage" });
    expect(state.combatants.find((c) => c.id === "foe-a")!.hp).toBeLessThan(hpBeforeDot);

    // Volta para mage e dissipa o efeito mágico de foe-a
    while (state.initiative[state.turnIndex]!.id !== "mage") {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[state.turnIndex]!.id });
    }
    state = applyAction(state, {
      type: "cast",
      actorId: "mage",
      spellId: "dispel-magic",
      targetId: "foe-a",
    });
    expect(state.log.some((e) => e.type === "dispel" && e.targetId === "foe-a")).toBe(true);
  });

  test("Consumíveis instanciados (varinha 50 cargas e pergaminho): não perde carga em uso inválido e reconcilia em mergeProgress", () => {
    const build: CharacterBuild = {
      id: "hero-wand",
      name: "Lyra",
      raceId: "human",
      classId: "wizard",
      level: 5,
      alignment: "NB",
      baseScores: { str: 10, dex: 16, con: 14, int: 18, wis: 12, cha: 10 },
      skillRanks: {},
      feats: [],
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 10000,
      bag: ["wand-magic-missile-5th", "scroll-arcane-cats-grace-cl3"],
      inventoryInstances: [
        {
          instanceId: "inst-wand-mm",
          itemId: "wand-magic-missile-5th",
          quantity: 1,
          charges: 50,
          maxCharges: 50,
          identified: true,
          origin: "shop",
          rulesVersion: "srd-3.5-v1",
          resolved: {
            namePt: "Varinha de Mísseis Mágicos (5º)",
            slot: "consumable",
            summaryPt: "Dispara Mísseis Mágicos (NC 5º).",
            magical: true,
            priceCp: 375000,
            weightLb: 0,
            support: "automated",
            bonuses: [],
            baseId: "magic-missile",
            consumable: true,
          },
        },
        {
          instanceId: "inst-scroll-cat",
          itemId: "scroll-arcane-cats-grace-cl3",
          quantity: 1,
          charges: 1,
          maxCharges: 1,
          identified: true,
          origin: "shop",
          rulesVersion: "srd-3.5-v1",
          resolved: {
            namePt: "Pergaminho arcano de Agilidade do Gato",
            slot: "consumable",
            summaryPt: "Pergaminho arcano de Agilidade do Gato (2º círculo, NC 3º).",
            magical: true,
            priceCp: 15000,
            weightLb: 0,
            support: "automated",
            bonuses: [],
            baseId: "cats-grace",
            consumable: true,
          },
        },
      ],
    };

    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    expect(hero.consumableInstances).toHaveLength(2);
    const enemy = makeTarget("goblin", 6, 5, { hp: 50 });

    let state = startCombat({ seed: 606, party: [hero], monsters: [enemy], map: OPEN_MAP });
    if (state.initiative[0]!.id !== hero.id) {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[0]!.id });
    }

    // Tentativa inválida (alvo inexistente): NÃO pode perder carga!
    expect(() =>
      applyAction(state, {
        type: "use-item",
        actorId: hero.id,
        itemId: "wand-magic-missile-5th",
        consumableInstanceId: "inst-wand-mm",
        targetId: "nao-existe",
      }),
    ).toThrow();
    expect(
      state.combatants.find((c) => c.id === hero.id)!.consumableInstances![0]!.charges,
    ).toBe(50);

    // Instancia explicita inexistente ou de outro item nunca cai no fallback de catalogo.
    for (const consumableInstanceId of ["missing-wand", "inst-scroll-cat"]) {
      expect(() => applyAction(state, {
        type: "use-item", actorId: hero.id, itemId: "wand-magic-missile-5th",
        consumableInstanceId, targetId: "goblin",
      })).toThrow();
      expect(state.combatants.find(c => c.id === hero.id)!.consumableInstances!.map(i => i.charges)).toEqual([50,1]);
    }

    // O snapshot moderno esgotado/duplicado nao pode reativar uma copia legada.
    for (const mode of ["empty", "duplicate"]) {
      const invalid = structuredClone(state);
      const owner = invalid.combatants.find(c => c.id === hero.id)!;
      const wand = owner.consumableInstances![0]!;
      if (mode === "empty") wand.charges = 0;
      else owner.consumableInstances!.push({...wand});
      expect(getLegalActions(invalid, hero.id).some(a => a.type === "use-item" && a.itemId === wand.itemId)).toBe(false);
      expect(() => applyAction(invalid,{type:"use-item",actorId:hero.id,itemId:wand.itemId,targetId:"goblin"})).toThrow();
    }

    // Uso válido da varinha: causa dano e gasta exatamente 1 carga (50 -> 49)
    state = applyAction(state, {
      type: "use-item",
      actorId: hero.id,
      itemId: "wand-magic-missile-5th",
      consumableInstanceId: "inst-wand-mm",
      targetId: "goblin",
    });
    expect(state.combatants.find((c) => c.id === "goblin")!.hp).toBeLessThan(50);
    const heroAfterWand = state.combatants.find((c) => c.id === hero.id)!;
    expect(heroAfterWand.consumableInstances!.find((c) => c.instanceId === "inst-wand-mm")!.charges).toBe(49);

    // Próximo turno: usa o pergaminho de Agilidade do Gato (1 -> 0 cargas, +4 DES)
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    state = applyAction(state, { type: "end-turn", actorId: "goblin" });
    state = applyAction(state, {
      type: "use-item",
      actorId: hero.id,
      itemId: "scroll-arcane-cats-grace-cl3",
      consumableInstanceId: "inst-scroll-cat",
      targetId: hero.id,
    });
    const heroAfterScroll = state.combatants.find((c) => c.id === hero.id)!;
    expect(effectiveAbilityScore(heroAfterScroll, "dex")).toBe(20); // 16 + 4

    // Reconciliação pós-combate em mergeProgress: varinha volta com 49 cargas e pergaminho é removido!
    const updated = mergeProgress(
      build,
      300,
      [],
      heroAfterScroll.usedItems,
      heroAfterScroll.usedItemInstances,
    );
    expect(updated.inventoryInstances).toHaveLength(1);
    expect(updated.inventoryInstances![0]!.instanceId).toBe("inst-wand-mm");
    expect(updated.inventoryInstances![0]!.charges).toBe(49);
    expect(updated.bag).toEqual(["wand-magic-missile-5th"]);
  });
});
