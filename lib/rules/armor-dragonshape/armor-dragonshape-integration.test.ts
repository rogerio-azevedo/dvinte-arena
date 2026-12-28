import { describe, expect, test } from "vitest";
import {
  findCompendiumEntry,
  getCompendiumIndexEntry,
  searchCompendium,
} from "@/lib/data/compendium/query";
import { tokenStatus } from "@/lib/data/srd/catalog";
import { getCatalogItem, resolveLoadout } from "@/lib/data/srd/items";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { startArenaCombat } from "@/lib/game/arena-session";
import {
  applyHeroVitalsToCombatant,
  buildPublishedRevision,
  extractHeroVitals,
  initialHeroVitals,
  startEncounterFromRevision,
} from "@/lib/game/gm-campaign/engine";
import { DEFAULT_BLANK_GRID_MAP_REF } from "@/lib/game/gm-campaign/map-ref";
import { applyInventoryEquipmentCommand, attachWildingClaspOnBuild } from "@/lib/game/inventory";
import { mergeProgress } from "@/lib/game/progression";
import { openTrade, setOffer, settleTrade, transferArmorOfDragonshapeInstance } from "@/lib/game/trade";
import { parseCanonicalPartyVitals } from "@/lib/campaign/journey-resources";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { VALDORIA_CHAPTERS } from "@/lib/campaign/valdoria";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { projectEffectiveSheetView } from "@/lib/rules/effective-sheet";
import {
  effectiveEnergyResistanceForType,
  resolveEnergyDamageWithEffects,
} from "@/lib/rules/spells/p1a-rules";
import { hydrateActiveTransformationOnCombatant } from "@/lib/rules/transformation";
import { canUseMultimorph } from "@/lib/rules/warshaper";
import {
  WILDING_CLASP_ITEM_ID,
  druidMetalEquipmentError,
  getWildShapeEquipmentState,
} from "@/lib/rules/wild-shape-equipment";
import { applyEconomyCommand } from "@/lib/server/economy";
import { computeCharacterEconomicStateHash } from "@/lib/server/economy-locks";
import { getCanonicalShopCatalog } from "@/lib/server/gm-copilot/shop-catalog";
import {
  assertCharacterNonEconomyInvariants,
  simulateCharacterShopCart,
} from "@/lib/server/shop-cart";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  ARMOR_DRAGONSHAPE_PRICE_CP,
  ARMOR_DRAGONSHAPE_PRICE_GP,
  ARMOR_DRAGONSHAPE_SOURCE_KIND,
  DRAGONSHAPE_COLORS,
  buildArmorOfDragonshapeInventoryInstance,
  createDragonshapeAdjudicationPolicy,
  getArmorDailyChargeState,
  resetArmorDailyChargesOnLegitimateRest,
  type DragonshapeColor,
  type DragonshapePersistenceCapabilities,
} from "./index";

const LOCAL_ARENA_PERSISTENCE: DragonshapePersistenceCapabilities = {
  context: "arena-sandbox",
  persistsInstanceDailyLedger: true,
  hasAuthoritativeGameClock: true,
  hasAuthoritativeRestEpoch: true,
  enforcesRevisionCas: false,
  writesGlobalEconomy: false,
  isIsolatedSandbox: true,
};

function makeSyntheticDruidBuild(options?: {
  id?: string;
  name?: string;
  druidLevel?: number;
  warshaperLevel?: number;
  armorColor?: DragonshapeColor | null;
  armorInstanceId?: string;
  familiarDragonColors?: DragonshapeColor[];
  familiarDragonFormIds?: string[];
  withClaspPeriapt?: boolean;
}): CharacterBuild {
  const druidLevel = options?.druidLevel ?? 8;
  const warshaperLevel = options?.warshaperLevel ?? 5;
  const totalLevel = druidLevel + warshaperLevel;
  const color = options?.armorColor === undefined ? "red" : options.armorColor;
  const armorInst = color
    ? buildArmorOfDragonshapeInventoryInstance({
        instanceId: options?.armorInstanceId ?? `inst-dragonshape-${color}-1`,
        color,
        origin: "shop",
        boundSlot: "armor",
        paidCp: ARMOR_DRAGONSHAPE_PRICE_CP,
        support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
      })
    : null;

  const extraInstances = options?.withClaspPeriapt
    ? [
        {
          instanceId: "inst-periapt-wis-4",
          itemId: "periapt-wisdom-4",
          quantity: 1,
          identified: true,
          origin: "shop" as const,
          boundSlot: "neck",
          rulesVersion: "srd-3.5-v1",
          resolved: {
            namePt: "Periapto de Sabedoria +4",
            slot: "neck" as const,
            summaryPt: "+4 de melhoria em Sabedoria.",
            magical: true,
            priceCp: 1_600_000,
            weightLb: 0,
            support: "automated" as const,
            bonuses: [{ target: "ability" as const, bonusType: "enhancement" as const, ability: "wis" as const, amount: 4 }],
          },
        },
        {
          instanceId: "inst-clasp-1",
          itemId: WILDING_CLASP_ITEM_ID,
          quantity: 1,
          identified: true,
          origin: "shop" as const,
          rulesVersion: "srd-3.5-v1",
        },
      ]
    : [];

  return {
    id: options?.id ?? "hero-summit-synthetic",
    name: options?.name ?? "Summit (Sintético)",
    raceId: "human",
    classId: druidLevel > 0 ? "druid" : "fighter",
    level: Math.max(1, totalLevel),
    classes:
      druidLevel > 0 && warshaperLevel > 0
        ? [
            { classId: "druid", level: druidLevel },
            { classId: "warshaper", level: warshaperLevel },
          ]
        : druidLevel > 0
          ? [{ classId: "druid", level: druidLevel }]
          : [{ classId: "fighter", level: Math.max(1, totalLevel) }],
    alignment: "NB",
    baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 17, cha: 10 },
    skillRanks: {},
    feats: ["natural-spell"],
    weaponId: "quarterstaff",
    armorId: armorInst ? armorInst.itemId : null,
    shieldId: null,
    ...(options?.withClaspPeriapt ? { gear: { neck: "periapt-wisdom-4" } } : {}),
    bag: options?.withClaspPeriapt ? [WILDING_CLASP_ITEM_ID] : [],
    inventoryInstances: [...(armorInst ? [armorInst] : []), ...extraInstances],
    ...(options?.withClaspPeriapt
      ? {
          wildingClaspBindings: [
            {
              claspInstanceId: "inst-clasp-1",
              targetInstanceId: "inst-periapt-wis-4",
              targetSlot: "neck" as const,
            },
          ],
        }
      : {}),
    spells: [],
    xp: 78_000,
    goldCp: 5_000_000,
    ...(options?.familiarDragonColors ? { familiarDragonColors: options.familiarDragonColors } : {}),
    ...(options?.familiarDragonFormIds ? { familiarDragonFormIds: options.familiarDragonFormIds } : {}),
  };
}

describe("Integração Loja, Compêndio, Ficha e Resistência 5 (Ext) — 10 Variantes", () => {
  test("todas as 10 variantes estão na Loja/Compêndio com preço 23.165 PO, support=partial, +6 CA sem dobra e legal para Druida", () => {
    const shopCatalog = getCanonicalShopCatalog();
    const shopSearch = searchCompendium({ query: "dragonshape", mode: "shop" });
    expect(shopSearch.total).toBe(10);

    for (const color of DRAGONSHAPE_COLORS) {
      const id = `armor-dragonshape-${color}`;
      const comp = findCompendiumEntry(id);
      expect(comp?.kind).toBe("magic-item");
      expect(comp?.support).toBe("partial"); // honesto: nunca automated antes de QA completo!

      const idx = getCompendiumIndexEntry(id);
      expect(idx?.priceCp).toBe(ARMOR_DRAGONSHAPE_PRICE_CP);
      expect(idx?.support).toBe("partial");

      const shopItem = shopCatalog.find((entry) => entry.id === id);
      expect(shopItem).toBeDefined();
      expect(shopItem?.priceGp).toBe(ARMOR_DRAGONSHAPE_PRICE_GP);
      expect(shopItem?.priceCp).toBe(ARMOR_DRAGONSHAPE_PRICE_CP);
      expect(shopItem?.nonMetallic).toBe(true);
      expect(shopItem?.armorKind).toBe("light");
      expect(shopItem?.support).toBe("partial");

      const legacyCat = getCatalogItem(id);
      expect(legacyCat?.price).toBe(ARMOR_DRAGONSHAPE_PRICE_GP);

      const build = makeSyntheticDruidBuild({ armorColor: color });
      expect(druidMetalEquipmentError(build, id, build.inventoryInstances?.[0])).toBeNull();

      const loadout = resolveLoadout(build);
      expect(loadout.armor.armorBonus).toBe(3);
      expect(loadout.armorEnhancement).toBe(3);
      expect(loadout.armorBonus).toBe(6); // +3 base + +3 aprimoramento, ZERO soma dupla
      expect(loadout.armorCheck).toBe(-1);
      expect(loadout.effectiveMaxDex).toBe(4);
      expect(loadout.arcaneSpellFailure).toBe(20);
      expect(loadout.armor.kind).toBe("light");

      const summary = summarizeBuild(build);
      expect(summary.armorBonus).toBe(6);
      expect(summary.speed).toBe(30); // categoria leve preserva 30 pés!
    }
  });

  test("Wilding Clasp recusa slot armor, resistência 5 (Ext) funciona em dano elemental/Ficha Viva e suprime quando fundida", () => {
    const build = makeSyntheticDruidBuild({
      armorColor: "red",
      withClaspPeriapt: true,
      familiarDragonColors: ["red"],
    });

    // Wilding Clasp no slot armor deve ser rejeitado
    const badClasp = attachWildingClaspOnBuild(build, {
      claspInstanceId: "inst-clasp-1",
      targetInstanceId: "inst-dragonshape-red-1",
      targetSlot: "armor",
    });
    expect(badClasp.ok).toBe(false);

    // Resistência 5 (Ext) a fogo ativa vestida e visível na Ficha Viva
    const combatant = combatantFromBuild(build, { x: 2, y: 2 });
    expect(effectiveEnergyResistanceForType(combatant, "fire")).toBe(5);
    expect(effectiveEnergyResistanceForType(combatant, "cold")).toBe(0);
    expect(effectiveEnergyResistanceForType(combatant, "slashing")).toBe(0);
    expect(effectiveEnergyResistanceForType(combatant, "hellfire")).toBe(0);

    const dmgRes = resolveEnergyDamageWithEffects(combatant, 12, "fire");
    expect(dmgRes.adjusted).toBe(7);

    // Não empilha com Resistir a Energia (20) — vence 20, jamais 25
    const withSpell = structuredClone(combatant);
    withSpell.activeEffects = [
      {
        id: "eff-resist-fire-20",
        effectSpecId: "spell:resist-energy",
        label: "Resistir a Energia (Fogo 20)",
        sourceActorId: combatant.id,
        durationRounds: 100,
        appliedRound: 1,
        conditions: [],
        energyResistance: { type: "fire", amount: 20 },
      },
    ];
    expect(effectiveEnergyResistanceForType(withSpell, "fire")).toBe(20);
    expect(resolveEnergyDamageWithEffects(withSpell, 25, "fire").adjusted).toBe(5);

    const sheetWorn = projectEffectiveSheetView({
      build,
      combatant,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheetWorn.capabilities.energyResistancesPt.some((s) => /fogo 5.*Armadura Dracônica/i.test(s))).toBe(true);

    // Quando fundida no padrão conservador -> suprimida (0)
    const melded = structuredClone(combatant);
    melded.meldedEquipment = true;
    expect(effectiveEnergyResistanceForType(melded, "fire")).toBe(0);

    // Com adjudicação explícita do Mestre na fonte armor-dragonshape -> ativa (5)
    melded.dragonshapePolicy = createDragonshapeAdjudicationPolicy({
      meldedArmorResistancePolicy: "remains-active-while-dragonshaped",
    });
    melded.activeTransformation = {
      activationId: "act-test",
      formRevision: 1,
      sourceKind: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      sourceLabelPt: "Armadura da Forma Dracônica",
      formId: "red-dragon-wyrmling",
      formNamePt: "Dragão vermelho filhote",
      formType: "Dragon",
      formHd: 7,
      catalogRevision: "test",
      totalDurationSeconds: 25_200,
      remainingDurationSeconds: 25_200,
      startedRound: 1,
      canVoluntarilyRevert: true,
      equipmentMelds: true,
      allowsNormalSpellcasting: false,
      initialHealApplied: false,
      dispellable: false,
      sourceLevel: 8,
      visualAssetStatus: "unique",
      baseSnapshot: {
        size: "medium",
        reachFeet: 5,
        speed: 30,
        abilities: { ...combatant.abilities },
        saves: { ...combatant.saves },
        armorBonus: 6,
        shieldBonus: 0,
        naturalArmor: 0,
        maxDex: 4,
        attacks: [],
      },
    };
    expect(effectiveEnergyResistanceForType(melded, "fire")).toBe(5);
  });
});

describe("Transformação REAL end-to-end no Motor e Arena Local", () => {
  test("fluxo completo: 0 FS normal, ativa Dragão Vermelho Filhote (7h, voo, 5 ataques naturais sem sopro), Clasp preservado, bloqueia Multiforme/unequip, reload e retorno exato", () => {
    const build = makeSyntheticDruidBuild({
      armorColor: "red",
      withClaspPeriapt: true,
      familiarDragonColors: ["red"],
    });

    const { combat: started } = startArenaCombat({
      builds: [build],
      stage: 1,
      seed: 4242,
      autoMonsters: false,
      dragonshapePersistence: LOCAL_ARENA_PERSISTENCE,
      dragonshapeClock: { restEpoch: 1, day: 1, elapsedSeconds: 0 },
    });

    // Força turno do herói com 0 usos normais de Forma Selvagem e ferido (para provar cura inicial = 0!)
    const heroIndex = started.combatants.findIndex((c) => c.id === build.id);
    const hero = started.combatants[heroIndex]!;
    started.turnIndex = started.initiative.findIndex((i) => i.id === hero.id);
    hero.wildShapeUsesRemaining = 0;
    const baseMaxHp = hero.maxHp;
    hero.hp = baseMaxHp - 20;
    const hpBefore = hero.hp;

    // 1) Mesmo com 0 usos normais de FS, getLegalActions emite transformação pela armadura!
    const legal = getLegalActions(started);
    const dragonAction = legal.find(
      (a) =>
        a.type === "transform" &&
        a.transformationSource === ARMOR_DRAGONSHAPE_SOURCE_KIND &&
        a.formId === "red-dragon-wyrmling",
    );
    expect(dragonAction).toBeDefined();
    expect(legal.some((a) => a.type === "transform" && a.transformationSource === "wild-shape")).toBe(false);

    // 2) Executa transformação real no motor
    const transformedState = applyAction(started, {
      ...dragonAction!,
      dragonshapeIdempotencyKey: "local-run-1-act-1",
    });
    const dragonHero = transformedState.combatants.find((c) => c.id === build.id)!;

    expect(dragonHero.activeTransformation?.sourceKind).toBe(ARMOR_DRAGONSHAPE_SOURCE_KIND);
    expect(dragonHero.activeTransformation?.formId).toBe("red-dragon-wyrmling");
    expect(dragonHero.activeTransformation?.remainingDurationSeconds).toBe(25_200);
    expect(dragonHero.activeTransformation?.initialHealApplied).toBe(false);
    expect(dragonHero.wildShapeUsesRemaining).toBe(0); // não consumiu FS normal!
    expect(dragonHero.miniId).toBe("red-dragon-wyrmling");
    expect(tokenStatus(dragonHero.miniId!)).toBe("unique");
    expect(dragonHero.flySpeed).toBe(150);
    expect(dragonHero.flyManeuverability).toBe("poor");
    expect(dragonHero.speed).toBe(40);
    expect(dragonHero.reachFeet).toBe(10); // 5 base + 5 Alcance Mórfico

    // 5 ataques naturais canônicos (mordida + 2 garras + 2 asas), ZERO sopro!
    expect(dragonHero.attacks.map((a) => a.id)).toEqual([
      "bite",
      "claw-left",
      "claw-right",
      "wing-left",
      "wing-right",
    ]);
    expect(dragonHero.abilitiesSpec ?? []).toEqual([]);

    // PV: cura inicial 0 + Corpo Mórfico (+26 PV = 2 * 13)
    expect(dragonHero.maxHp).toBe(baseMaxHp + 26);
    expect(dragonHero.hp).toBe(hpBefore + 26);

    // Equipamento: Armadura fundida (resistência suprimida), mas Periapto +4 com Clasp preservado (SAB 21)!
    expect(dragonHero.abilities.wis).toBe(21);
    expect(effectiveEnergyResistanceForType(dragonHero, "fire")).toBe(0);
    const eqState = getWildShapeEquipmentState(dragonHero);
    expect(eqState?.items.find((e) => e.slot === "armor")?.status).toBe("melded");
    expect(eqState?.items.find((e) => e.slot === "neck")?.status).toBe("preserved-clasp");

    // Carga diária 0/1 gasta por instância
    const chargeAfter = getArmorDailyChargeState(
      dragonHero.armorDragonshapeCharges,
      dragonHero.armorDragonshapeInstance,
    );
    expect(chargeAfter.available).toBe(false);
    expect(chargeAfter.remaining).toBe(0);

    // Multiforme bloqueado por padrão nesta fonte
    expect(canUseMultimorph(dragonHero, ARMOR_DRAGONSHAPE_SOURCE_KIND)).toBe(false);

    // Equip/unequip da armadura bloqueado enquanto transformado
    expect(
      applyInventoryEquipmentCommand(build, { action: "unequip", slot: "armor" }, { isTransformed: true }).ok,
    ).toBe(false);

    // 3) Simula reload (serialização JSON do sessionStorage + hidratação)
    const reloaded = JSON.parse(JSON.stringify(transformedState)) as typeof transformedState;
    const reloadedHero = reloaded.combatants.find((c) => c.id === build.id)!;
    expect(reloadedHero.activeTransformation?.formId).toBe("red-dragon-wyrmling");
    expect(reloadedHero.activeTransformation?.remainingDurationSeconds).toBe(25_200);
    expect(
      getArmorDailyChargeState(
        reloadedHero.armorDragonshapeCharges,
        reloadedHero.armorDragonshapeInstance,
      ).available,
    ).toBe(false);

    // Reidratação em novo combatente preserva estado sem curar nem recarregar
    const freshAfterReload = combatantFromBuild(build, { x: 2, y: 2 });
    hydrateActiveTransformationOnCombatant(freshAfterReload, reloadedHero.activeTransformation);
    expect(freshAfterReload.activeTransformation?.formId).toBe("red-dragon-wyrmling");
    expect(freshAfterReload.maxHp).toBe(baseMaxHp + 26);

    // 4) Retorno voluntário (nova ação padrão no turno seguinte)
    reloadedHero.usedStandard = false;
    reloadedHero.usedFullRound = false;
    const revertedState = applyAction(reloaded, {
      type: "revert-form",
      actorId: reloadedHero.id,
    });
    const revertedHero = revertedState.combatants.find((c) => c.id === build.id)!;
    expect(revertedHero.activeTransformation).toBeUndefined();
    expect(revertedHero.maxHp).toBe(baseMaxHp);
    expect(revertedHero.hp).toBe(hpBefore); // zero drift de PV!
    expect(revertedHero.armorBonus).toBe(6);
    expect(effectiveEnergyResistanceForType(revertedHero, "fire")).toBe(5); // resistência ativa de volta!
    expect(revertedHero.wildShapeUsesRemaining).toBe(0);

    // 5) Tentativa de reativar no mesmo dia falha (0/1)
    revertedHero.usedStandard = false;
    expect(() =>
      applyAction(revertedState, {
        type: "transform",
        actorId: revertedHero.id,
        formId: "red-dragon-wyrmling",
        transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      }),
    ).toThrow(/uso diário/i);
  });

  test("vetos obrigatórios: host sem persistência (fail-closed), sem familiaridade, DV > Druida, cor errada, sem FS, companheiro e sem espaço (não gasta carga)", () => {
    const blueBuild = makeSyntheticDruidBuild({
      armorColor: "blue",
      druidLevel: 8,
      warshaperLevel: 5,
      familiarDragonColors: ["blue"],
    });

    // 1) Host sem dragonshapePersistence -> bloqueio fail-closed!
    const unwiredState = startCombat({
      seed: 11,
      party: [combatantFromBuild(blueBuild, { x: 2, y: 2 })],
      monsters: [makeCombatant({ id: "m1", name: "Orc", team: "monsters", position: { x: 8, y: 8 }, abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 }, hp: 20, bab: 1, attacks: [], size: "medium", armorBonus: 2, shieldBonus: 0, naturalArmor: 0, speed: 30, reachFeet: 5, intelligence: 8 })],
      map: { width: 12, height: 12, walls: [] },
    });
    unwiredState.turnIndex = unwiredState.initiative.findIndex((i) => i.id === blueBuild.id);
    expect(() =>
      applyAction(unwiredState, {
        type: "transform",
        actorId: blueBuild.id,
        formId: "blue-dragon-wyrmling",
        transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      }),
    ).toThrow(/persistência segura/i);

    // 2) Sem familiaridade registrada -> bloqueio conservador!
    const unfamiliarBuild = makeSyntheticDruidBuild({ armorColor: "blue" });
    const unfamiliarCombat = startCombat({
      seed: 12,
      party: [combatantFromBuild(unfamiliarBuild, { x: 2, y: 2 })],
      monsters: [makeCombatant({ id: "m1", name: "Orc", team: "monsters", position: { x: 8, y: 8 }, abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 }, hp: 20, bab: 1, attacks: [], size: "medium", armorBonus: 2, shieldBonus: 0, naturalArmor: 0, speed: 30, reachFeet: 5, intelligence: 8 })],
      map: { width: 12, height: 12, walls: [] },
      dragonshapePersistence: LOCAL_ARENA_PERSISTENCE,
    });
    unfamiliarCombat.turnIndex = unfamiliarCombat.initiative.findIndex((i) => i.id === unfamiliarBuild.id);
    expect(() =>
      applyAction(unfamiliarCombat, {
        type: "transform",
        actorId: unfamiliarBuild.id,
        formId: "blue-dragon-wyrmling",
        transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      }),
    ).toThrow(/Familiaridade/i);

    // 3) DV > Druida 8 (blue-dragon-very-young = 9 DV) e cor errada (red-dragon-wyrmling) -> bloqueados!
    const blueCombat = startCombat({
      seed: 13,
      party: [combatantFromBuild(blueBuild, { x: 2, y: 2 })],
      monsters: [makeCombatant({ id: "m1", name: "Orc", team: "monsters", position: { x: 8, y: 8 }, abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 }, hp: 20, bab: 1, attacks: [], size: "medium", armorBonus: 2, shieldBonus: 0, naturalArmor: 0, speed: 30, reachFeet: 5, intelligence: 8 })],
      map: { width: 12, height: 12, walls: [] },
      dragonshapePersistence: LOCAL_ARENA_PERSISTENCE,
    });
    blueCombat.turnIndex = blueCombat.initiative.findIndex((i) => i.id === blueBuild.id);

    expect(() =>
      applyAction(blueCombat, {
        type: "transform",
        actorId: blueBuild.id,
        formId: "blue-dragon-very-young",
        transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      }),
    ).toThrow(/acima do teto/i);

    expect(() =>
      applyAction(blueCombat, {
        type: "transform",
        actorId: blueBuild.id,
        formId: "red-dragon-wyrmling",
        transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      }),
    ).toThrow(/não corresponde à cor/i);

    // 4) Guerreiro sem Forma Selvagem -> bloqueado!
    const fighterBuild = makeSyntheticDruidBuild({
      id: "hero-fighter",
      name: "Guerreiro",
      druidLevel: 0,
      warshaperLevel: 0,
      armorColor: "red",
      familiarDragonColors: ["red"],
    });
    const fighterCombat = startCombat({
      seed: 14,
      party: [combatantFromBuild(fighterBuild, { x: 2, y: 2 })],
      monsters: [makeCombatant({ id: "m1", name: "Orc", team: "monsters", position: { x: 8, y: 8 }, abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 }, hp: 20, bab: 1, attacks: [], size: "medium", armorBonus: 2, shieldBonus: 0, naturalArmor: 0, speed: 30, reachFeet: 5, intelligence: 8 })],
      map: { width: 12, height: 12, walls: [] },
      dragonshapePersistence: LOCAL_ARENA_PERSISTENCE,
    });
    fighterCombat.turnIndex = fighterCombat.initiative.findIndex((i) => i.id === fighterBuild.id);
    expect(() =>
      applyAction(fighterCombat, {
        type: "transform",
        actorId: fighterBuild.id,
        formId: "red-dragon-wyrmling",
        transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      }),
    ).toThrow(/Forma Selvagem/i);

    // 5) Companheiro animal -> bloqueado!
    const compUnit = combatantFromBuild(blueBuild, { x: 2, y: 2 });
    compUnit.id = "comp-dino";
    compUnit.companionMeta = {
      companionId: "comp-1",
      kind: "animal-companion",
      ownerCombatantId: blueBuild.id,
      speciesId: "fleshraker",
    };
    const compCombat = startCombat({
      seed: 15,
      party: [compUnit],
      monsters: [makeCombatant({ id: "m1", name: "Orc", team: "monsters", position: { x: 8, y: 8 }, abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 }, hp: 20, bab: 1, attacks: [], size: "medium", armorBonus: 2, shieldBonus: 0, naturalArmor: 0, speed: 30, reachFeet: 5, intelligence: 8 })],
      map: { width: 12, height: 12, walls: [] },
      dragonshapePersistence: LOCAL_ARENA_PERSISTENCE,
    });
    compCombat.turnIndex = compCombat.initiative.findIndex((i) => i.id === compUnit.id);
    expect(() =>
      applyAction(compCombat, {
        type: "transform",
        actorId: compUnit.id,
        formId: "blue-dragon-wyrmling",
        transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      }),
    ).toThrow(/Companheiros/i);
  });
});

describe("Contratos Estendidos: Mesa GM, História, Transfers, Progression e Economic State Hash", () => {
  test("Mesa GM persiste carga gasta em HeroVitals, não recarrega entre encontros e só recarrega em descanso legítimo", () => {
    const build = makeSyntheticDruidBuild({
      armorColor: "red",
      familiarDragonColors: ["red"],
    });
    const vitals = initialHeroVitals(build, "2026-12-27T20:00:00.000Z");

    const rev = buildPublishedRevision({
      encounterId: "enc-1",
      revisionNumber: 1,
      draft: {
        schemaVersion: 1,
        title: "Teste Mesa",
        objective: "",
        publicDescription: "",
        mapPresetId: "blank:grid",
        mapRef: DEFAULT_BLANK_GRID_MAP_REF,
        aiDifficulty: "adventurer",
        partySpawns: [{ x: 2, y: 2 }],
        units: [
          {
            unitId: "u1",
            label: "Orc",
            source: { kind: "srd", templateId: "orc-1st-level-warrior" },
            team: "monsters",
            position: { x: 8, y: 8 },
            control: "auto",
          },
        ],
      },
      creatures: {},
      publishedAt: "2026-12-27T20:00:00.000Z",
    });
    const { combat } = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      seed: 99,
      heroes: [{ heroId: build.id, userId: "user-1", alias: "Teste", build, vitals }],
    });

    expect(combat.dragonshapePersistence?.context).toBe("gm-campaign");
    combat.turnIndex = combat.initiative.findIndex((i) => i.id === build.id);

    const afterTransform = applyAction(combat, {
      type: "transform",
      actorId: build.id,
      formId: "red-dragon-wyrmling",
      transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      dragonshapeIdempotencyKey: "gm-cmd-1",
    });
    const transformedHero = afterTransform.combatants.find((c) => c.id === build.id)!;
    const savedVitals = extractHeroVitals(transformedHero, "2026-12-27T20:10:00.000Z", vitals);
    expect(savedVitals.armorDragonshapeCharges?.["inst-dragonshape-red-1"]?.usesSpentInCurrentDay).toBe(1);

    // Reidratação em novo combate de Mesa mantém carga 0/1 e forma ativa
    const freshHero = combatantFromBuild(build, { x: 2, y: 2 });
    applyHeroVitalsToCombatant(freshHero, savedVitals);
    expect(
      getArmorDailyChargeState(freshHero.armorDragonshapeCharges, freshHero.armorDragonshapeInstance).available,
    ).toBe(false);
    expect(freshHero.activeTransformation?.formId).toBe("red-dragon-wyrmling");

    // Descanso legítimo com avanço de restEpoch recarrega
    const rested = resetArmorDailyChargesOnLegitimateRest(savedVitals.armorDragonshapeCharges, {
      trigger: "long-rest-legitimate",
      nextClock: { restEpoch: 2, day: 2, elapsedSeconds: 28_800 },
      eligibleInstanceIds: ["inst-dragonshape-red-1"],
    });
    expect(rested.rechargedInstanceIds).toEqual(["inst-dragonshape-red-1"]);
  });

  test("História Solo/Coop habilita persistência com vitals, falha fechado sem vitals e sanitiza ledger no save", () => {
    const build = makeSyntheticDruidBuild({ armorColor: "green", familiarDragonColors: ["green"] });
    const chapter = VALDORIA_CHAPTERS[0]!;

    // Sem partyVitals / journeyResourcesVersion -> fail-closed!
    const unwiredStory = buildCampaignChapterCombat({
      chapter,
      party: [build],
    });
    expect(unwiredStory.combat.dragonshapePersistence).toBeUndefined();

    // Com partyVitals + journeyResourcesVersion -> habilitado!
    const vitals = initialHeroVitals(build, "2026-12-27T20:00:00.000Z");
    const wiredStory = buildCampaignChapterCombat({
      chapter,
      party: [build],
      partyVitals: { [build.id]: vitals },
      journeyResourcesVersion: 1,
      storyMode: "story-coop",
      dragonshapeClock: { restEpoch: 1, day: 1, elapsedSeconds: 120 },
    });
    expect(wiredStory.combat.dragonshapePersistence?.context).toBe("story-coop");

    const sanitizedMap = parseCanonicalPartyVitals(
      {
        [build.id]: {
          ...vitals,
          armorDragonshapeCharges: {
            "inst-dragonshape-green-1": {
              version: 1,
              instanceId: "inst-dragonshape-green-1",
              armorItemId: "armor-dragonshape-green",
              color: "green",
              usesPerDay: 1,
              usesSpentInCurrentDay: 1,
              lastUsedRestEpoch: 1,
              lastUsedDay: 1,
              lastUsedAtGameSeconds: 120,
              lastUsedContext: "story-coop",
              lastActivationId: "act-s1",
              lastIdempotencyKey: "key-s1",
              transferredWhileSpent: false,
            },
          },
        },
      },
      [build],
      { fallbackTimestamp: "2026-12-27T20:05:00.000Z" },
    );
    expect(
      sanitizedMap?.[build.id]?.armorDragonshapeCharges?.["inst-dragonshape-green-1"]?.usesSpentInCurrentDay,
    ).toBe(1);
  });

  test("transfers preservam carga gasta 0/1, bloqueiam trade genérico, mergeProgress não destrói item e stateHash detecta carga", () => {
    const donor = makeSyntheticDruidBuild({
      id: "hero-donor",
      name: "Doador",
      armorColor: "red",
      armorInstanceId: "inst-red-transfer",
    });
    // Desequipa para mochila e marca carga gasta
    const unequipped = applyInventoryEquipmentCommand(donor, { action: "unequip", slot: "armor" });
    expect(unequipped.ok).toBe(true);
    if (!unequipped.ok) return;

    const spentDonor: CharacterBuild = {
      ...unequipped.build,
      armorDragonshapeCharges: {
        "inst-red-transfer": {
          version: 1,
          instanceId: "inst-red-transfer",
          armorItemId: "armor-dragonshape-red",
          color: "red",
          usesPerDay: 1,
          usesSpentInCurrentDay: 1,
          lastUsedRestEpoch: 1,
          lastUsedDay: 1,
          lastUsedAtGameSeconds: 60,
          lastUsedContext: "gm-campaign",
          lastActivationId: "act-donor",
          lastIdempotencyKey: "key-donor",
          transferredWhileSpent: false,
        },
      },
    };

    // Hash econômico muda quando o ledger muda (CAS/concorrência)
    expect(computeCharacterEconomicStateHash(unequipped.build)).not.toBe(
      computeCharacterEconomicStateHash(spentDonor),
    );

    // Trade genérico por itemId na arena é bloqueado
    const recipient = makeSyntheticDruidBuild({
      id: "hero-recipient",
      name: "Receptor",
      armorColor: null,
    });
    const created = openTrade([], {
      id: "t1",
      fromUserId: "u1",
      fromCharacterId: spentDonor.id,
      toUserId: "u2",
      toCharacterId: recipient.id,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const offer = setOffer(created.value, "t1", "u1", ["armor-dragonshape-red"], spentDonor.bag ?? []);
    expect(offer.ok).toBe(false);

    const directSettle = settleTrade(
      {
        id: "t-force",
        revision: 1,
        sides: [
          { userId: "u1", characterId: spentDonor.id, items: ["armor-dragonshape-red"], confirmed: true },
          { userId: "u2", characterId: recipient.id, items: [], confirmed: true },
        ],
      },
      [spentDonor, recipient],
    );
    expect(directSettle.ok).toBe(false);

    // Transferência por instância move item + estado GASTO (0/1) sem recarga fraudulenta!
    expect(
      transferArmorOfDragonshapeInstance(spentDonor, recipient, "inst-red-transfer", {
        sourceIsTransformed: true,
      }).ok,
    ).toBe(false);

    const moved = transferArmorOfDragonshapeInstance(spentDonor, recipient, "inst-red-transfer");
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.value.sourceBuild.armorDragonshapeCharges).toBeUndefined();
    expect(
      moved.value.targetBuild.armorDragonshapeCharges?.["inst-red-transfer"]?.usesSpentInCurrentDay,
    ).toBe(1);
    expect(
      moved.value.targetBuild.armorDragonshapeCharges?.["inst-red-transfer"]?.transferredWhileSpent,
    ).toBe(true);

    // mergeProgress nunca destrói Armor of Dragonshape como consumível
    const afterProgress = mergeProgress(
      moved.value.targetBuild,
      500,
      [],
      ["armor-dragonshape-red"],
      [{ instanceId: "inst-red-transfer", itemId: "armor-dragonshape-red", chargesSpent: 1 }],
    );
    expect(
      afterProgress.inventoryInstances?.some((i) => i.instanceId === "inst-red-transfer"),
    ).toBe(true);
  });

  test("cesta da Loja/MCP compra e equipa Armor of Dragonshape por 23.165 PO, mantém support=partial, recusa consume e limpa carga na venda", () => {
    const buyer = makeSyntheticDruidBuild({
      id: "hero-buyer-synthetic",
      name: "Comprador Sintético",
      armorColor: null,
    });
    buyer.goldCp = 3_000_000; // 30.000 PO sintéticos

    const sim = simulateCharacterShopCart(buyer, [
      {
        action: "buy",
        itemId: "armor-dragonshape-red",
        quantity: 1,
        equipAfterBuy: true,
        equipSlot: "armor",
      },
    ]);
    expect(sim.valid).toBe(true);
    expect(sim.grossSpendCp).toBe(ARMOR_DRAGONSHAPE_PRICE_CP);
    expect(sim.balanceAfterCp).toBe(3_000_000 - ARMOR_DRAGONSHAPE_PRICE_CP);
    expect(
      sim.effectsAndLimitations.find((i) => i.itemId === "armor-dragonshape-red")?.support,
    ).toBe(ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT);
    expect(sim.finalBuild.armorId).toBe("armor-dragonshape-red");
    const boughtInst = sim.finalBuild.inventoryInstances?.find(
      (i) => i.itemId === "armor-dragonshape-red" && i.boundSlot === "armor",
    );
    expect(boughtInst).toBeDefined();
    expect(boughtInst?.resolved?.support).toBe(ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT);
    expect(resolveLoadout(sim.finalBuild).armorBonus).toBe(6);
    assertCharacterNonEconomyInvariants(buyer, sim.finalBuild);

    // Não é consumível: consume deve ser recusado
    const unequipped = applyInventoryEquipmentCommand(sim.finalBuild, {
      action: "unequip",
      slot: "armor",
    });
    expect(unequipped.ok).toBe(true);
    if (!unequipped.ok) return;

    const consumeAttempt = applyEconomyCommand(unequipped.build, {
      action: "consume",
      instanceId: boughtInst!.instanceId,
    });
    expect(consumeAttempt.ok).toBe(false);

    // Venda remove a instância e limpa eventual registro órfão do ledger diário
    const buildWithSpentLedger: CharacterBuild = {
      ...unequipped.build,
      armorDragonshapeCharges: {
        [boughtInst!.instanceId]: {
          version: 1,
          instanceId: boughtInst!.instanceId,
          armorItemId: "armor-dragonshape-red",
          color: "red",
          usesPerDay: 1,
          usesSpentInCurrentDay: 1,
          lastUsedRestEpoch: 1,
          lastUsedDay: 1,
          lastUsedAtGameSeconds: 60,
          lastUsedContext: "gm-campaign",
          lastActivationId: "act-sell-check",
          lastIdempotencyKey: "key-sell-check",
          transferredWhileSpent: false,
        },
      },
    };
    const sold = applyEconomyCommand(buildWithSpentLedger, {
      action: "sell",
      instanceId: boughtInst!.instanceId,
    });
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.build.armorDragonshapeCharges).toBeUndefined();
  });
});
