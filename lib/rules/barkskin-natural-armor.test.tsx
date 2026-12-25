// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { ActionBar } from "@/components/arena/ActionBar";
import { HeroCard, HeroLine } from "@/components/arena/HeroCard";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
import { combatantFromBuild } from "@/lib/game/build-character";
import {
  applyAction,
  getLegalActions,
  publicAc,
  publicFlatFootedAc,
  publicTouchAc,
  startCombat,
} from "./combat/engine";
import { makeCombatant } from "./combat/factory";
import {
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "./companions";
import type { ArenaMap, CharacterBuild, Combatant } from "./types";

afterEach(cleanup);

function openMap(width = 12, height = 10): ArenaMap {
  return { width, height, walls: [] };
}

function makeDruidWarshaperBuild(opts?: {
  withNaturalSpell?: boolean;
  neckNaturalArmorBonus?: number;
}): CharacterBuild {
  const amuletBonus = opts?.neckNaturalArmorBonus;
  const amuletId = amuletBonus ? `amulet-natural-armor-${amuletBonus}` : undefined;
  return {
    id: "hero-summit-barkskin",
    name: "Summit Sintético",
    ownerId: "player-jardel-synthetic",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: { concentration: 11 },
    feats: opts?.withNaturalSpell === false ? [] : ["natural-spell"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    ...(amuletId ? { gear: { neck: amuletId } } : {}),
    ...(amuletId && amuletBonus && amuletBonus > 1
      ? {
          inventoryInstances: [
            {
              instanceId: `inst-${amuletId}`,
              itemId: amuletId,
              quantity: 1,
              boundSlot: "neck",
              identified: true,
              origin: "shop",
              rulesVersion: "srd-3.5-v1",
              resolved: {
                namePt: `Amuleto de Armadura Natural +${amuletBonus}`,
                slot: "neck",
                summaryPt: `+${amuletBonus} de melhoria na armadura natural.`,
                magical: true,
                priceCp: amuletBonus * amuletBonus * 200000,
                weightLb: 0,
                support: "automated",
                bonuses: [{ target: "ac", bonusType: "natural", amount: amuletBonus }],
              },
            },
          ],
        }
      : {}),
    spells: ["barkskin", "cure-light-wounds"],
    grimoire: {
      preparedSpells: {
        "2": ["barkskin", "barkskin"],
        "1": ["cure-light-wounds"],
      },
    },
    xp: 0,
  };
}

function makeDummyEnemy(position = { x: 8, y: 4 }): Combatant {
  const enemy = makeCombatant({
    id: "enemy-barkskin-1",
    name: "Orc Alvo",
    team: "monsters",
    kind: "monster",
    miniId: "orc",
    position,
    hp: 150,
    bab: 4,
    abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
    attacks: [
      {
        id: "falchion",
        name: "Falchion",
        kind: "melee",
        damage: "2d4",
        damageType: "slashing",
        critRange: 18,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 2,
        damageBonus: 2,
      },
    ],
  });
  enemy.initiativeBonus = -20;
  return enemy;
}

describe("Fatia A — Pele de Árvore (Barkskin): AN base + maior melhoria, Toque intacto, troca de forma e feedback UI", () => {
  test("1. Repro exata (Druida 8 / Metamorfo 5 + Magia Natural + Fleshraker): ação padrão bloqueia cast no mesmo turno; turno seguinte Pele de Árvore NC 8 eleva CA 20→23 imediatamente e mantém Toque 14", () => {
    const hero = combatantFromBuild(makeDruidWarshaperBuild(), { x: 3, y: 4 });
    hero.initiativeBonus = 60;
    expect(hero.casterLevel).toBe(8);
    expect(hero.feats).toContain("natural-spell");

    let state = startCombat({
      seed: 1001,
      party: [hero],
      monsters: [makeDummyEnemy()],
      map: openMap(),
    });

    // Turno 1: transforma em Fleshraker (consome ação padrão) -> cast ilegal no mesmo turno!
    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    const afterTransform = state.combatants.find((c) => c.id === hero.id)!;
    // Fleshraker: 10 + 4 (DES 19) + 6 (AN base Fleshraker) = CA 20, Toque 14
    expect(afterTransform.naturalArmor).toBe(6);
    expect(afterTransform.naturalArmorEnhancement ?? 0).toBe(0);
    expect(publicAc(afterTransform, state)).toBe(20);
    expect(publicTouchAc(afterTransform, state)).toBe(14);
    expect(publicFlatFootedAc(afterTransform, state)).toBe(16);

    // Mesmo turno após transformar: ação padrão gasta -> nenhum cast legal!
    const sameTurnLegal = getLegalActions(state);
    expect(sameTurnLegal.some((a) => a.type === "cast" && a.spellId === "barkskin")).toBe(false);

    // Turno 2: Pele de Árvore sobre si (NC 8 -> +3 melhoria em armadura natural)
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-barkskin-1" });

    const turn2Legal = getLegalActions(state);
    const castBarkskinSelf = turn2Legal.find(
      (a) => a.type === "cast" && a.spellId === "barkskin" && a.targetId === hero.id,
    );
    expect(castBarkskinSelf).toBeDefined();

    state = applyAction(state, castBarkskinSelf!);

    const afterBarkskin = state.combatants.find((c) => c.id === hero.id)!;
    // Imediatamente no MESMO turno/rodada (sem precisar end-turn!): CA 20 -> 23 (+3 melhoria sobre AN base +6)!
    expect(state.round).toBe(2);
    expect(publicAc(afterBarkskin, state)).toBe(23);
    expect(publicFlatFootedAc(afterBarkskin, state)).toBe(19);
    // CA de Toque permanece intacta (14 -> 14)!
    expect(publicTouchAc(afterBarkskin, state)).toBe(14);
    const barkskinEff = afterBarkskin.activeEffects?.find((e) => e.effectSpecId === "spell:barkskin");
    expect(barkskinEff?.naturalArmorBonus).toBe(3);
    expect(barkskinEff?.naturalArmorBonusType).toBe("enhancement");
    expect(state.log.some((e) => e.type === "buff" && e.message.includes("Pele de Árvore"))).toBe(true);
  });

  test("2. Humano AN 0 com e sem Amuleto de Armadura Natural (+2/+4): Pele de Árvore (+3) NÃO acumula com Amuleto (prevalece maior enhancement)", () => {
    // (a) Humano sem amuleto: 10 + 2 (couro) + 3 (DES 16) = CA 15 -> com Pele de Árvore NC 8 (+3) = CA 18, Toque 13
    const humanPlain = combatantFromBuild(makeDruidWarshaperBuild(), { x: 3, y: 4 });
    humanPlain.initiativeBonus = 60;
    let stPlain = startCombat({
      seed: 1002,
      party: [humanPlain],
      monsters: [makeDummyEnemy()],
      map: openMap(),
    });
    expect(publicAc(stPlain.combatants[0]!, stPlain)).toBe(15);
    expect(publicTouchAc(stPlain.combatants[0]!, stPlain)).toBe(13);
    stPlain = applyAction(stPlain, {
      type: "cast",
      actorId: humanPlain.id,
      spellId: "barkskin",
      targetId: humanPlain.id,
    });
    expect(publicAc(stPlain.combatants[0]!, stPlain)).toBe(18);
    expect(publicTouchAc(stPlain.combatants[0]!, stPlain)).toBe(13);

    // (b) Humano com Amuleto de Armadura Natural +2: base CA 17 -> Pele de Árvore +3 substitui +2 -> CA 18 (NÃO 20!)
    const humanAmulet2 = combatantFromBuild(
      makeDruidWarshaperBuild({ neckNaturalArmorBonus: 2 }),
      { x: 3, y: 4 },
    );
    humanAmulet2.initiativeBonus = 60;
    expect(humanAmulet2.naturalArmor).toBe(0);
    expect(humanAmulet2.naturalArmorEnhancement).toBe(2);
    let stAmulet2 = startCombat({
      seed: 1003,
      party: [humanAmulet2],
      monsters: [makeDummyEnemy()],
      map: openMap(),
    });
    expect(publicAc(stAmulet2.combatants[0]!, stAmulet2)).toBe(17);
    stAmulet2 = applyAction(stAmulet2, {
      type: "cast",
      actorId: humanAmulet2.id,
      spellId: "barkskin",
      targetId: humanAmulet2.id,
    });
    expect(publicAc(stAmulet2.combatants[0]!, stAmulet2)).toBe(18); // max(+2, +3) = +3, não +5!

    // (c) Humano com Amuleto de Armadura Natural +4: base CA 19 -> Pele de Árvore +3 NÃO reduz nem soma -> CA continua 19!
    const humanAmulet4 = combatantFromBuild(
      makeDruidWarshaperBuild({ neckNaturalArmorBonus: 4 }),
      { x: 3, y: 4 },
    );
    humanAmulet4.initiativeBonus = 60;
    expect(humanAmulet4.naturalArmorEnhancement).toBe(4);
    let stAmulet4 = startCombat({
      seed: 1004,
      party: [humanAmulet4],
      monsters: [makeDummyEnemy()],
      map: openMap(),
    });
    expect(publicAc(stAmulet4.combatants[0]!, stAmulet4)).toBe(19);
    stAmulet4 = applyAction(stAmulet4, {
      type: "cast",
      actorId: humanAmulet4.id,
      spellId: "barkskin",
      targetId: humanAmulet4.id,
    });
    expect(publicAc(stAmulet4.combatants[0]!, stAmulet4)).toBe(19); // max(+4, +3) = +4!
  });

  test("3. Fleshraker ↔ Leão Atroz (Multiforme) ↔ Humano + Amuleto +2 + Armas Mórficas + dissipação + Dino Sauro separado", () => {
    const summitBuild = makeDruidWarshaperBuild({ neckNaturalArmorBonus: 2 });
    const hero = combatantFromBuild(summitBuild, { x: 3, y: 4 });
    hero.initiativeBonus = 60;

    // Companheiro Dino Sauro separado (fleshraker-dino, AN base +8)
    const dinoRecord: AnimalCompanionRecord = {
      id: "comp-dino-barkskin",
      ownerContext: "gm_hero",
      ownerEntityId: summitBuild.id,
      ownerUserId: "player-jardel-synthetic",
      kind: "animal-companion",
      name: "Dino Sauro",
      speciesId: "fleshraker",
      miniId: "fleshraker-dino",
      status: "active",
      knownTricks: ["attack", "defend", "heel"],
      bonusTricks: ["guard", "track"],
      feats: [],
      skillRanks: {},
      vitals: {
        currentHp: 39,
        maxHp: 39,
        nonlethalDamage: 0,
        conditions: [],
        updatedAt: "2026-12-25T00:00:00.000Z",
      },
      revision: 1,
      createdAt: "2026-12-25T00:00:00.000Z",
      updatedAt: "2026-12-25T00:00:00.000Z",
    };
    const dinoSheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
    const dino = combatantFromAnimalCompanion(dinoSheet, dinoRecord, hero, { x: 4, y: 4 });
    dino.initiativeBonus = 20;

    let state = startCombat({
      seed: 1005,
      party: [hero, dino],
      monsters: [makeDummyEnemy({ x: 9, y: 4 })],
      map: openMap(),
    });

    // Turno 1: Fleshraker (amuleto +2 mescla -> AN base 6, enhancement 0 -> CA 20) + Armas Mórficas em Mordida (1d6 -> 1d8)
    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    state = applyAction(state, {
      type: "morphic-weapon",
      actorId: hero.id,
      morphicWeaponKind: "bite",
    });
    let activeHero = state.combatants.find((c) => c.id === hero.id)!;
    expect(publicAc(activeHero, state)).toBe(20);
    expect(activeHero.attacks.find((a) => a.id === "bite")?.damage).toBe("1d8");
    expect(activeHero.abilitiesSpec?.some((s) => s.id === "fleshraker-poison")).toBe(true);

    // Turno 2: Pele de Árvore NC 8 (+3) em Fleshraker -> CA 20 -> 23; Dino recebe Pele de Árvore por toque no turno 3
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    state = applyAction(state, { type: "end-turn", actorId: dino.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-barkskin-1" });
    state = applyAction(state, {
      type: "cast",
      actorId: hero.id,
      spellId: "barkskin",
      targetId: hero.id,
    });
    activeHero = state.combatants.find((c) => c.id === hero.id)!;
    expect(publicAc(activeHero, state)).toBe(23);

    // Turno 3: Pele de Árvore no Dino Sauro adjacente (AN base 8 + 3 = 11 -> CA 23 -> 26, Toque 15 intacto!)
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    state = applyAction(state, { type: "end-turn", actorId: dino.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-barkskin-1" });
    const dinoBeforeBarkskin = state.combatants.find((c) => c.id === dino.id)!;
    const dinoBaseAc = publicAc(dinoBeforeBarkskin, state);
    const dinoBaseTouch = publicTouchAc(dinoBeforeBarkskin, state);
    state = applyAction(state, {
      type: "cast",
      actorId: hero.id,
      spellId: "barkskin",
      targetId: dino.id,
    });
    const dinoAfterBarkskin = state.combatants.find((c) => c.id === dino.id)!;
    expect(publicAc(dinoAfterBarkskin, state)).toBe(dinoBaseAc + 3);
    expect(publicTouchAc(dinoAfterBarkskin, state)).toBe(dinoBaseTouch);

    // Turno 4: Multiforme para Leão Atroz (Grande, DES 15 [+2], tam -1, AN base +4) com Pele de Árvore +3 ainda ativa!
    // CA esperada = 10 + 2 (DES) - 1 (Grande) + (4 base + 3 Pele de Árvore) = 18; Toque = 11!
    // Overlay de Armas Mórficas da forma anterior é revogado; ataques atualizam para Leão Atroz (sem veneno de Fleshraker!)
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    state = applyAction(state, { type: "end-turn", actorId: dino.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-barkskin-1" });
    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "dire-lion",
      transformationSource: "wild-shape",
    });
    activeHero = state.combatants.find((c) => c.id === hero.id)!;
    expect(activeHero.miniId).toBe("dire-lion");
    expect(activeHero.naturalArmor).toBe(4);
    expect(activeHero.activeTransformation?.morphicWeapons).toBeUndefined();
    expect(activeHero.abilitiesSpec?.some((s) => s.id === "fleshraker-poison")).toBe(false);
    expect(activeHero.attacks.some((a) => /garra|claw/i.test(a.name))).toBe(true);
    expect(activeHero.attacks.some((a) => /mordida|bite/i.test(a.name))).toBe(true);
    expect(publicAc(activeHero, state)).toBe(18);
    expect(publicTouchAc(activeHero, state)).toBe(11);

    // Dino Sauro continua completamente separado (fleshraker-dino, AN base 8 + 3 Pele de Árvore)
    const dinoDuringLion = state.combatants.find((c) => c.id === dino.id)!;
    expect(dinoDuringLion.miniId).toBe("fleshraker-dino");
    expect(dinoDuringLion.naturalArmor).toBe(8);
    expect(publicAc(dinoDuringLion, state)).toBe(dinoBaseAc + 3);

    // Turno 5: Reverter à forma humana -> Amuleto +2 volta, Pele de Árvore +3 continua ativa -> max(+2, +3) = +3 -> CA 18!
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    state = applyAction(state, { type: "end-turn", actorId: dino.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-barkskin-1" });
    state = applyAction(state, { type: "revert-form", actorId: hero.id });
    activeHero = state.combatants.find((c) => c.id === hero.id)!;
    expect(activeHero.naturalArmor).toBe(0);
    expect(activeHero.naturalArmorEnhancement).toBe(2);
    expect(publicAc(activeHero, state)).toBe(18); // 10 + 2 (couro) + 3 (DES) + max(2 amuleto, 3 Pele de Árvore) = 18

    // Simula dissipação / expiração de Pele de Árvore -> Amuleto +2 permanece intacto -> CA 17!
    activeHero.activeEffects = (activeHero.activeEffects ?? []).filter(
      (e) => e.effectSpecId !== "spell:barkskin",
    );
    expect(publicAc(activeHero, state)).toBe(17);

    // Poção de Pele de Árvore +3: também aplica enhancement -> max(+2 amuleto, +3 poção) = +3 -> CA 18!
    const basePotionBuild = makeDruidWarshaperBuild({ neckNaturalArmorBonus: 2 });
    const potionBuild: CharacterBuild = {
      ...basePotionBuild,
      inventoryInstances: [
        ...(basePotionBuild.inventoryInstances ?? []),
        {
          instanceId: "inst-potion-barkskin-3",
          itemId: "potion-barkskin-3",
          quantity: 1,
          charges: 1,
          maxCharges: 1,
          identified: true,
          origin: "loot",
          rulesVersion: "3.5-srd-v1",
        },
      ],
    };
    const potionHero = combatantFromBuild(potionBuild, { x: 3, y: 4 });
    potionHero.initiativeBonus = 60;
    let stPotion = startCombat({
      seed: 1008,
      party: [potionHero],
      monsters: [makeDummyEnemy()],
      map: openMap(),
    });
    expect(publicAc(stPotion.combatants[0]!, stPotion)).toBe(17);
    const usePotion = getLegalActions(stPotion).find(
      (a) => a.type === "use-item" && a.itemId === "potion-barkskin-3",
    );
    expect(usePotion).toBeDefined();
    stPotion = applyAction(stPotion, usePotion!);
    expect(publicAc(stPotion.combatants[0]!, stPotion)).toBe(18);
    expect(publicTouchAc(stPotion.combatants[0]!, stPotion)).toBe(13);
  });

  test("5. HUD de CA (HeroCard desktop e HeroLine mobile) atualiza imediatamente 20 → 23 no mesmo turno de Pele de Árvore", () => {
    const hero = combatantFromBuild(makeDruidWarshaperBuild(), { x: 3, y: 4 });
    hero.initiativeBonus = 60;
    let state = startCombat({
      seed: 1009,
      party: [hero],
      monsters: [makeDummyEnemy()],
      map: openMap(),
    });
    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-barkskin-1" });

    const beforeActor = state.combatants.find((c) => c.id === hero.id)!;
    const { rerender } = render(
      <CompendiumProvider>
        <HeroCard actor={beforeActor} combat={state} />
        <HeroLine hero={beforeActor} combat={state} />
      </CompendiumProvider>,
    );
    expect(screen.getByText(/CA 20 · Toque 14 · Surp 16/)).toBeTruthy();
    expect(screen.getAllByText(/CA 20/).length).toBeGreaterThanOrEqual(2);

    state = applyAction(state, {
      type: "cast",
      actorId: hero.id,
      spellId: "barkskin",
      targetId: hero.id,
    });
    const afterActor = state.combatants.find((c) => c.id === hero.id)!;
    rerender(
      <CompendiumProvider>
        <HeroCard actor={afterActor} combat={state} />
        <HeroLine hero={afterActor} combat={state} />
      </CompendiumProvider>,
    );
    expect(screen.getByText(/CA 23 · Toque 14 · Surp 19/)).toBeTruthy();
    expect(screen.getAllByText(/CA 23/).length).toBeGreaterThanOrEqual(2);
  });

  test("4. ActionBar esclarece ação padrão gasta após transformar, falta de Magia Natural, AoO/Defensiva e separa Ataques atuais da forma de Armas Mórficas", () => {
    const heroWithNs = combatantFromBuild(makeDruidWarshaperBuild({ withNaturalSpell: true }), {
      x: 3,
      y: 4,
    });
    heroWithNs.initiativeBonus = 60;
    let state = startCombat({
      seed: 1006,
      party: [heroWithNs],
      monsters: [makeDummyEnemy({ x: 4, y: 4 })], // adjacente -> ameaça (AoO/Defensiva)
      map: openMap(),
    });
    state = applyAction(state, {
      type: "transform",
      actorId: heroWithNs.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });

    // Logo após transformar (ação padrão gasta): abrir gaveta Magia informa explicitamente que a ação padrão foi gasta!
    const actorTurn1 = state.combatants.find((c) => c.id === heroWithNs.id)!;
    const legalTurn1 = getLegalActions(state);
    render(
      <ActionBar
        actor={actorTurn1}
        mode="attack"
        spellId={null}
        legal={legalTurn1}
        hint=""
        result={null}
        disabled={false}
        onTarget={() => {}}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
    expect(screen.getByText(/Ação padrão já gasta neste turno/i)).toBeTruthy();

    // Abre gaveta Transformar -> mostra "Ataques atuais da forma" separado de "Armas Mórficas"
    fireEvent.click(screen.getByRole("button", { name: /Forma: Fleshraker/i }));
    expect(screen.getByText(/Ataques atuais da forma/i)).toBeTruthy();
    expect(screen.getByText(/Garra esquerda \(1d6 · veneno\)/i)).toBeTruthy();
    expect(screen.getByText(/Armas Mórficas — melhoria \(\+1 passo\) ou nova arma natural/i)).toBeTruthy();
    cleanup();

    // Turno 2 ameaçado por inimigo adjacente -> gaveta Magia mostra aviso de AoO / Conjurar na defensiva (Concentração)
    state = applyAction(state, { type: "end-turn", actorId: heroWithNs.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-barkskin-1" });
    const actorTurn2 = state.combatants.find((c) => c.id === heroWithNs.id)!;
    const legalTurn2 = getLegalActions(state);
    render(
      <ActionBar
        actor={actorTurn2}
        mode="cast"
        spellId="barkskin"
        legal={legalTurn2}
        hint=""
        result={null}
        disabled={false}
        onTarget={() => {}}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
    expect(screen.getByText(/Conjurar na defensiva/i)).toBeTruthy();
    expect(screen.getByText(/conjurar provoca AoO/i)).toBeTruthy();
    cleanup();

    // Sem Magia Natural na forma animal -> informa explicitamente motivo de bloqueio!
    const heroNoNs = combatantFromBuild(makeDruidWarshaperBuild({ withNaturalSpell: false }), {
      x: 3,
      y: 4,
    });
    heroNoNs.initiativeBonus = 60;
    let stNoNs = startCombat({
      seed: 1007,
      party: [heroNoNs],
      monsters: [makeDummyEnemy()],
      map: openMap(),
    });
    stNoNs = applyAction(stNoNs, {
      type: "transform",
      actorId: heroNoNs.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    stNoNs = applyAction(stNoNs, { type: "end-turn", actorId: heroNoNs.id });
    stNoNs = applyAction(stNoNs, { type: "end-turn", actorId: "enemy-barkskin-1" });
    render(
      <ActionBar
        actor={stNoNs.combatants.find((c) => c.id === heroNoNs.id)!}
        mode="attack"
        spellId={null}
        legal={getLegalActions(stNoNs)}
        hint=""
        result={null}
        disabled={false}
        onTarget={() => {}}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
    expect(screen.getByText(/exige o talento Magia Natural/i)).toBeTruthy();
  });
});
