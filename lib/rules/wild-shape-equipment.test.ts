import { describe, expect, test } from "vitest";
import { getMonster, resolveLoadout } from "@/lib/data/srd";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { equipmentForSave } from "@/lib/game/equipment-guard";
import {
  attachWildingClaspOnBuild,
  detachWildingClaspOnBuild,
  equipItemByInstance,
  unequipItemByInstance,
} from "@/lib/game/inventory";
import { effectiveAbilityBreakdown, effectiveAbilityScoreFast } from "@/lib/rules/ability-breakdown";
import { effectiveSaveBreakdownDetailed } from "@/lib/rules/checks";
import { applyAction, startCombat, getLegalActions, swapCost } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { projectEffectiveSheetView } from "@/lib/rules/effective-sheet";
import {
  activeEffectAttackBreakdown,
  activeEffectMeleeDamageBreakdown,
  combatantAcBreakdown,
  combatantAcFast,
  effectiveSpeedBreakdown,
} from "@/lib/rules/stat-breakdowns";
import {
  applyTransformationToCombatant,
  hydrateActiveTransformationOnCombatant,
  revertTransformationOnCombatant,
} from "@/lib/rules/transformation";
import type {
  ActiveEffect,
  ActiveTransformation,
  ArenaMap,
  CharacterBuild,
  CombatState,
  Combatant,
  EquipSlot,
} from "@/lib/rules/types";
import {
  WILD_PROPERTY_ID,
  WILDING_CLASP_ITEM_ID,
  WILDING_CLASP_PRICE_CP,
  attachWildingClasp,
  canAnimalFormWearSlot,
  detachWildingClasp,
  druidMetalEquipmentError,
  getCombatantNaturalAttackEnhancement,
  getWildShapeEquipmentState,
  getWildingClaspBindings,
  isDragonhideEligibleBase,
  isMetalArmorOrShield,
  itemHasWildProperty,
  listUnboundWildingClaspInstances,
} from "@/lib/rules/wild-shape-equipment";
import { applyEconomyCommand, previewComposedPurchase } from "@/lib/server/economy";
import { simulateCharacterShopCart } from "@/lib/server/shop-cart";

const OPEN_MAP: ArenaMap = { width: 16, height: 16, walls: [] };

/**
 * Fixture sintética inspirada no perfil Summit (Druida 8 / Metamorfo de Guerra 5, nível 13):
 * - SAB base 14 + 3 (níveis) = 17
 * - Cinto da Força do Gigante +4 (waist)
 * - Peitoral de Couro de Dragão +1 Selvagem (forjado via economia canônica)
 * Nunca toca fichas reais.
 */
function makeSyntheticSummitBase(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "synth-summit-ws-13",
    ownerId: "user-synth-summit",
    name: "Summit Sintético (Forma Selvagem)",
    raceId: "human",
    classId: "druid",
    level: 13,
    alignment: "NB",
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    // 16 / 16 / 14 / 12 / 14 (+3 níveis = 17 SAB) / 8
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 14, cha: 8 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, listen: 10, spot: 10, hide: 8 },
    feats: ["natural-spell", "power-attack", "toughness", "improved-initiative"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    gear: {
      waist: "belt-giant-strength-4",
    },
    spells: ["barkskin", "longstrider", "greater-magic-fang", "owls-wisdom", "bulls-strength"],
    xp: 78_000,
    goldCp: 10_000_000, // 100.000 PO sintético para composição/compras
    ...overrides,
  };
}

/** Fixture sintética Druida 15 para homologar formas Enormes (Orca, 9 DV) e Miúdas (Falcão). */
function makeSyntheticDruid15(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return makeSyntheticSummitBase({
    id: "synth-druid-15",
    name: "Druida 15 Sintético",
    level: 15,
    classes: [{ classId: "druid", level: 15 }],
    ...overrides,
  });
}

function forgeAndEquipWildDragonhideBreastplate(build: CharacterBuild): CharacterBuild {
  const bought = applyEconomyCommand(build, {
    action: "compose-buy",
    baseId: "breastplate",
    materialId: "dragonhide",
    masterwork: true,
    enhancement: 1,
    specialAbilityIds: [WILD_PROPERTY_ID],
  });
  expect(bought.ok).toBe(true);
  if (!bought.ok || !bought.ledgerEntry?.instanceId) throw new Error(bought.ok ? "missing instanceId" : bought.error);
  const instId = bought.ledgerEntry.instanceId;
  const equipped = equipItemByInstance(bought.build, { instanceId: instId, slot: "armor" });
  expect(equipped.ok).toBe(true);
  if (!equipped.ok) throw new Error(equipped.error);
  return equipped.build;
}

function forgeAndEquipWildWoodenShield(build: CharacterBuild): CharacterBuild {
  const bought = applyEconomyCommand(build, {
    action: "compose-buy",
    baseId: "shield-heavy-wooden",
    masterwork: true,
    enhancement: 1,
    specialAbilityIds: [WILD_PROPERTY_ID],
  });
  expect(bought.ok).toBe(true);
  if (!bought.ok || !bought.ledgerEntry?.instanceId) throw new Error(bought.ok ? "missing instanceId" : bought.error);
  const instId = bought.ledgerEntry.instanceId;
  const equipped = equipItemByInstance(bought.build, { instanceId: instId, slot: "shield" });
  expect(equipped.ok).toBe(true);
  if (!equipped.ok) throw new Error(equipped.error);
  return equipped.build;
}

function buyWildingClasp(build: CharacterBuild): { build: CharacterBuild; claspInstanceId: string } {
  const bought = applyEconomyCommand(build, {
    action: "buy",
    itemId: WILDING_CLASP_ITEM_ID,
    quantity: 1,
  });
  expect(bought.ok).toBe(true);
  if (!bought.ok || !bought.ledgerEntry?.instanceId) throw new Error(bought.ok ? "missing instanceId" : bought.error);
  return { build: bought.build, claspInstanceId: bought.ledgerEntry.instanceId };
}

function buyAndEquip(
  build: CharacterBuild,
  itemId: string,
  slot: EquipSlot,
): { build: CharacterBuild; instanceId: string } {
  const bought = applyEconomyCommand(build, {
    action: "buy",
    itemId,
    quantity: 1,
  });
  expect(bought.ok).toBe(true);
  if (!bought.ok || !bought.ledgerEntry?.instanceId) throw new Error(bought.ok ? "missing instanceId" : bought.error);
  const instId = bought.ledgerEntry.instanceId;
  const equipped = equipItemByInstance(bought.build, { instanceId: instId, slot });
  expect(equipped.ok).toBe(true);
  if (!equipped.ok) throw new Error(equipped.error);
  return { build: equipped.build, instanceId: instId };
}

function makeDummyState(hero: Combatant, extraCombatants: Combatant[] = []): CombatState {
  const foe = makeCombatant({
    id: "foe-dummy",
    name: "Alvo Sintético",
    team: "monsters",
    position: { x: 10, y: 5 },
    hp: 100,
    bab: 4,
    abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
    attacks: [],
  });
  const state = startCombat({ map: OPEN_MAP, party: [hero, ...extraCombatants], monsters: [foe], seed: 7001 });
  // Limpa flatFooted inicial de 1ª rodada para verificar CA normal com DES ativa (e CA surpresa separadamente)
  hero.flatFooted = false;
  for (const c of extraCombatants) c.flatFooted = false;
  for (const c of state.combatants) c.flatFooted = false;
  return state;
}

function advanceTo(state: CombatState, actorId: string): CombatState {
  let cur = state;
  for (let i = 0; i < 16; i += 1) {
    const active = cur.initiative[cur.turnIndex];
    if (!active || active.id === actorId) return cur;
    cur = applyAction(cur, { type: "end-turn", actorId: active.id });
  }
  return cur;
}

function makeSpellEffect(
  partial: Partial<ActiveEffect> & { id: string; effectSpecId: string; label: string },
): ActiveEffect {
  return {
    appliedRound: 1,
    conditions: [],
    remainingRounds: 100,
    ...partial,
  };
}

// ============================================================================
// P0 — Propriedade Selvagem (Wild, SRD 3.5) + Composição + Restrições Druida
// ============================================================================
describe("P0 — Propriedade Selvagem (Wild, SRD 3.5), composição, preços e restrições de Druida", () => {
  test("compõe Peitoral de Couro de Dragão +1 Selvagem (700 + 16.000 = 16.700 PO) e Escudo Grande de Madeira +1 Selvagem (157 + 16.000 = 16.157 PO)", () => {
    const breastplateWild = previewComposedPurchase({
      mode: "equipment",
      baseId: "breastplate",
      materialId: "dragonhide",
      masterwork: true,
      enhancement: 1,
      specialAbilityIds: [WILD_PROPERTY_ID],
    });
    expect(breastplateWild.ok).toBe(true);
    if (!breastplateWild.ok || !("armorOrShieldBonus" in breastplateWild.result)) return;
    // Dragonhide breastplate = 2 * (200 + 150) = 700 PO; equiv +4 (+1 enh + +3 Wild) = 4^2 * 1.000 = 16.000 PO -> 16.700 PO
    expect(breastplateWild.result.totalPriceCp).toBe(1_670_000);
    expect(breastplateWild.result.equivalentBonus).toBe(4);
    expect(breastplateWild.result.armorOrShieldBonus).toBe(6); // +5 base + +1 enh
    expect(breastplateWild.result.checkPenalty).toBe(-3); // -4 base + 1 obra-prima
    expect(breastplateWild.result.maxDex).toBe(3);
    expect(breastplateWild.result.notesPt.some((n) => /Forma Selvagem/i.test(n))).toBe(true);

    const shieldWild = previewComposedPurchase({
      mode: "equipment",
      baseId: "shield-heavy-wooden",
      masterwork: true,
      enhancement: 1,
      specialAbilityIds: [WILD_PROPERTY_ID],
    });
    expect(shieldWild.ok).toBe(true);
    if (!shieldWild.ok || !("armorOrShieldBonus" in shieldWild.result)) return;
    // Heavy wooden shield = 7 PO + 150 PO obra-prima = 157 PO; equiv +4 = 16.000 PO -> 16.157 PO
    expect(shieldWild.result.totalPriceCp).toBe(1_615_700);
    expect(shieldWild.result.armorOrShieldBonus).toBe(3); // +2 base + +1 enh

    // Rejeições legais SRD 3.5:
    // 1. Wild sem +1 mínimo de aprimoramento
    const noEnh = previewComposedPurchase({
      mode: "equipment",
      baseId: "breastplate",
      materialId: "dragonhide",
      masterwork: true,
      enhancement: 0,
      specialAbilityIds: [WILD_PROPERTY_ID],
    });
    expect(noEnh.ok).toBe(false);

    // 2. Wild em arma -> rejeitado
    const onWeapon = previewComposedPurchase({
      mode: "equipment",
      baseId: "quarterstaff",
      masterwork: true,
      enhancement: 1,
      specialAbilityIds: [WILD_PROPERTY_ID],
    });
    expect(onWeapon.ok).toBe(false);

    // 3. Equivalente total > +10 -> rejeitado (+5 enh + +3 Wild + +5 Fortificação Pesada = +13)
    const overCap = previewComposedPurchase({
      mode: "equipment",
      baseId: "breastplate",
      materialId: "dragonhide",
      masterwork: true,
      enhancement: 5,
      specialAbilityIds: [WILD_PROPERTY_ID, "ability-prot-heavy-fortification"],
    });
    expect(overCap.ok).toBe(false);

    // 4. Dragonhide em base inelegível (ex.: camisa de cota) -> rejeitado
    expect(isDragonhideEligibleBase("breastplate")).toBe(true);
    expect(isDragonhideEligibleBase("full-plate")).toBe(true);
    expect(isDragonhideEligibleBase("armor-hide")).toBe(true);
    expect(isDragonhideEligibleBase("chain-shirt")).toBe(false);
    const badDragonhide = previewComposedPurchase({
      mode: "equipment",
      baseId: "chain-shirt",
      materialId: "dragonhide",
      masterwork: true,
      enhancement: 1,
      specialAbilityIds: [WILD_PROPERTY_ID],
    });
    expect(badDragonhide.ok).toBe(false);
  });

  test("corrige dupla contagem histórica de aprimoramento e penalidade de armadura em armaduras forjadas", () => {
    const summit = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    const loadout = resolveLoadout(summit);
    // Peitoral (+5) + aprimoramento (+1) = +6 CA (NÃO +7!)
    expect(loadout.armorBonus).toBe(6);
    expect(loadout.armorEnhancement).toBe(1);
    // Penalidade de armadura = -3 (-4 peitoral + 1 obra-prima, NÃO -2!)
    expect(loadout.armorCheck).toBe(-3);
    expect(loadout.effectiveMaxDex).toBe(3);

    const combatant = combatantFromBuild(summit, { x: 2, y: 2 });
    expect(combatant.armorBonus).toBe(6);
    expect(combatant.wornArmorBonus).toBe(6);
    expect(combatant.wornArmorEnhancement).toBe(1);
    expect(combatant.armorCheckPenalty).toBe(-3);
    expect(combatant.maxDex).toBe(3);
  });

  test("restrição não-metálica do Druida bloqueia armaduras e escudos metálicos e libera couro/gibão/madeira/dragonhide", () => {
    const summit = makeSyntheticSummitBase();
    expect(isMetalArmorOrShield("breastplate")).toBe(true);
    expect(isMetalArmorOrShield("full-plate")).toBe(true);
    expect(isMetalArmorOrShield("studded-leather")).toBe(true);
    expect(isMetalArmorOrShield("heavy-steel")).toBe(true);
    expect(isMetalArmorOrShield("buckler")).toBe(true);

    // Não metálicos permitidos (inclusive Gibão de Peles / armor-hide)
    expect(isMetalArmorOrShield("armor-hide")).toBe(false);
    expect(isMetalArmorOrShield("leather")).toBe(false);
    expect(isMetalArmorOrShield("shield-heavy-wooden")).toBe(false);
    expect(isMetalArmorOrShield("breastplate--mat-dragonhide--e1--ab-ability-prot-wild")).toBe(false);

    expect(druidMetalEquipmentError(summit, "breastplate")).toMatch(/não podem usar armaduras ou escudos metálicos/i);
    expect(druidMetalEquipmentError(summit, "heavy-steel")).toMatch(/não podem usar armaduras ou escudos metálicos/i);
    expect(druidMetalEquipmentError(summit, "armor-hide")).toBeNull();
    expect(druidMetalEquipmentError(summit, "breastplate--mat-dragonhide--e1--ab-ability-prot-wild")).toBeNull();

    // Se um Druida de alguma forma vestir armadura metálica com Wild, a preservação Wild é bloqueada
    const illegalMetalWild = applyEconomyCommand(summit, {
      action: "compose-buy",
      baseId: "breastplate",
      masterwork: true,
      enhancement: 1,
      specialAbilityIds: [WILD_PROPERTY_ID],
    });
    expect(illegalMetalWild.ok).toBe(true);
    if (!illegalMetalWild.ok || !illegalMetalWild.ledgerEntry?.instanceId) return;
    const eqIllegal = equipItemByInstance(illegalMetalWild.build, {
      instanceId: illegalMetalWild.ledgerEntry.instanceId,
      slot: "armor",
    });
    expect(eqIllegal.ok).toBe(true);
    if (!eqIllegal.ok) return;

    const actor = combatantFromBuild(eqIllegal.build, { x: 2, y: 2 });
    const state = makeDummyState(actor);
    const res = applyTransformationToCombatant(state, actor, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    expect(res.ok).toBe(true);
    const wsEq = getWildShapeEquipmentState(actor);
    expect(wsEq?.preservedArmorBonus).toBe(0);
    expect(wsEq?.items.find((i) => i.slot === "armor")?.status).toBe("unavailable");
  });

  test("Wild ativo na Forma Selvagem preserva APENAS CA de armadura/escudo + aprimoramento, sem ACP, sem MaxDex, sem penalidade de deslocamento e sem ativar outros itens", () => {
    let summit = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    summit = { ...summit, weaponId: "shortspear" }; // arma de 1 mão de Druida para poder usar escudo também
    summit = forgeAndEquipWildWoodenShield(summit);
    // Coloca itens adicionais NÃO presos com Wilding Clasp (devem continuar fundidos!)
    summit = buyAndEquip(summit, "periapt-wisdom-4", "neck").build;
    summit = buyAndEquip(summit, "cloak-resistance-2", "shoulders").build;
    summit = buyAndEquip(summit, "ring-protection-2", "ring1").build;

    const actor = combatantFromBuild(summit, { x: 2, y: 2 });
    actor.flatFooted = false;
    // Forma normal: SAB 17+4=21, FOR 16+4=20, CA = 10 + 6 (arm) + 3 (esc) + 3 (DES cap 3) + 2 (defl) = 24
    expect(effectiveAbilityScoreFast(actor, "wis")).toBe(21);
    expect(effectiveAbilityScoreFast(actor, "str")).toBe(20);
    expect(combatantAcFast(actor, null, "normal")).toBe(24);
    expect(actor.armorCheckPenalty).toBe(-4); // -3 peitoral + -1 escudo madeira obra-prima
    expect(actor.maxDex).toBe(3);
    expect(actor.speed).toBe(20); // peitoral = armadura média reduz deslocamento humano 30 -> 20 pés

    const state = makeDummyState(actor);
    const transformed = applyTransformationToCombatant(state, actor, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    expect(transformed.ok).toBe(true);

    const wsEq = getWildShapeEquipmentState(actor);
    expect(wsEq).toBeDefined();
    expect(wsEq?.preservedArmorBonus).toBe(6);
    expect(wsEq?.preservedArmorEnhancement).toBe(1);
    expect(wsEq?.preservedArmorIsWild).toBe(true);
    expect(wsEq?.preservedShieldBonus).toBe(3);
    expect(wsEq?.preservedShieldEnhancement).toBe(1);
    expect(wsEq?.preservedShieldIsWild).toBe(true);

    // Demais itens NÃO presos com Clasp estão fundidos e inativos!
    expect(wsEq?.preservedAbilities).toEqual({});
    expect(wsEq?.preservedResistance).toBe(0);
    expect(wsEq?.preservedDeflection).toBe(0);
    expect(effectiveAbilityScoreFast(actor, "wis")).toBe(17); // Periapto fundido!
    // Fleshraker FOR 17 + Warshaper Morphic Body (+4) = 21 (Cinto +4 fundido!)
    expect(effectiveAbilityScoreFast(actor, "str")).toBe(21);

    // Sem ACP, sem Max Dex (Fleshraker DES 19 => +4 inteiro!), sem redução de deslocamento (50 pés)
    expect(actor.armorCheckPenalty).toBe(0);
    expect(actor.maxDex).toBeNull();
    expect(effectiveSpeedBreakdown(actor).totalFeet).toBe(50);

    // CA Normal = 10 + 6 (Wild armadura) + 3 (Wild escudo) + 4 (DES 19) + 6 (armadura natural Fleshraker) = 29
    const acNormal = combatantAcBreakdown(actor, null, "normal");
    expect(acNormal.total).toBe(29);
    expect(combatantAcFast(actor, null, "normal")).toBe(29);
    // CA de Toque = 10 + 4 (DES) = 14 (Wild armadura/escudo/natural NÃO somam em toque, Anel fundido!)
    expect(combatantAcBreakdown(actor, null, "touch").total).toBe(14);
    expect(combatantAcFast(actor, null, "touch")).toBe(14);
    // Resistência do Manto (+2) foi suspensa enquanto fundido!
    const willUnclasped = effectiveSaveBreakdownDetailed(actor, "will");
    expect(
      willUnclasped.contributions.some(
        (c) => c.bonusType === "resistance" && c.status === "applied",
      ),
    ).toBe(false);
  });

  test("Wild NÃO ativa em Metamorfose (Polymorph) genérica quando equipamento funde; formas compatíveis (Ramza -> Troll das Cavernas) continuam intactas", () => {
    // 1. Polymorph em animal (equipamento funde -> Wild NÃO ativa!)
    const druidWithWild = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    const polyActor = combatantFromBuild(druidWithWild, { x: 2, y: 2 });
    const polyState = makeDummyState(polyActor);
    const polyRes = applyTransformationToCombatant(polyState, polyActor, {
      sourceKind: "polymorph",
      formId: "fleshraker",
      casterLevel: 13,
      verifiedSpellSource: true,
    });
    expect(polyRes.ok).toBe(true);
    expect(polyActor.meldedEquipment).toBe(true);
    const polyWsEq = getWildShapeEquipmentState(polyActor);
    expect(polyWsEq?.preservedArmorBonus).toBe(0);
    expect(polyWsEq?.items.find((i) => i.slot === "armor")?.status).toBe("melded");
    // Fleshraker sem armadura Wild: 10 + 4 (DES 19) + 6 (natural) = 20
    expect(combatantAcFast(polyActor, null, "normal")).toBe(20);

    // 2. Forma gigante compatível: Ramza (Clérigo 13) -> Troll das Cavernas (Polymorph, equipmentMelds = false)
    let ramzaBuild: CharacterBuild = {
      id: "synth-ramza-poly",
      name: "Ramza Sintético",
      raceId: "human",
      classId: "cleric",
      level: 13,
      alignment: "LB",
      baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 17, cha: 16 },
      levelScores: { wis: 3 },
      skillRanks: { concentration: 16 },
      feats: ["toughness"],
      weaponId: "mace",
      armorId: "breastplate",
      shieldId: "heavy-steel",
      gear: {},
      spells: ["polymorph"],
      xp: 78_000,
      goldCp: 10_000_000,
    };
    ramzaBuild = buyAndEquip(ramzaBuild, "periapt-wisdom-4", "neck").build;
    ramzaBuild = buyAndEquip(ramzaBuild, "cloak-resistance-2", "shoulders").build;
    ramzaBuild = buyAndEquip(ramzaBuild, "ring-protection-2", "ring1").build;
    const ramza = combatantFromBuild(ramzaBuild, { x: 2, y: 2 });
    const ramzaState = makeDummyState(ramza);
    const trollRes = applyTransformationToCombatant(ramzaState, ramza, {
      sourceKind: "polymorph",
      formId: "cave-troll",
      casterLevel: 13,
      verifiedSpellSource: true,
    });
    expect(trollRes.ok).toBe(true);
    expect(ramza.meldedEquipment).toBe(false);
    expect(effectiveAbilityScoreFast(ramza, "wis")).toBe(24); // 20 + 4 Periapto mantido
    expect(
      effectiveSaveBreakdownDetailed(ramza, "will").contributions.some(
        (c) => c.bonusType === "resistance" && c.value === 2 && c.status === "applied",
      ),
    ).toBe(true); // Manto +2 mantido
    expect(ramza.deflection).toBe(2); // Anel +2 mantido
    const ramzaEqState = getWildShapeEquipmentState(ramza);
    expect(ramzaEqState?.items.every((i) => i.status === "compatible")).toBe(true);
  });

  test("empilhamento tipado de CA com Wild: Pele de Árvore, Armadura Arcana, Armadura Luminosa Maior, Vestimenta Mágica e Escudo Arcano", () => {
    let summit = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase({ weaponId: "shortspear" }));
    summit = forgeAndEquipWildWoodenShield(summit);
    const actor = combatantFromBuild(summit, { x: 2, y: 2 });
    const state = makeDummyState(actor);
    applyTransformationToCombatant(state, actor, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });

    // Base Fleshraker + Wild Peitoral (+6) + Wild Escudo (+3) = 29
    expect(combatantAcBreakdown(actor, null, "normal").total).toBe(29);

    // 1. Pele de Árvore (+3 melhoria natural) acumula com Wild armadura (+6) e Wild escudo (+3): 29 + 3 = 32
    actor.activeEffects = [
      makeSpellEffect({
        id: "eff-barkskin",
        effectSpecId: "spell:barkskin",
        label: "Pele de Árvore (+3)",
        naturalArmorBonus: 3,
      }),
    ];
    expect(combatantAcBreakdown(actor, null, "normal").total).toBe(32);

    // 2. Armadura Arcana (+4 armadura) NÃO soma sobre Wild Peitoral (+6): continua 32 (suprimida)
    actor.activeEffects.push(
      makeSpellEffect({
        id: "eff-mage-armor",
        effectSpecId: "spell:mage-armor",
        label: "Armadura Arcana",
        armorBonus: 4,
      }),
    );
    const withMageArmor = combatantAcBreakdown(actor, null, "normal");
    expect(withMageArmor.total).toBe(32);
    expect(
      withMageArmor.contributions.some((c) => c.label === "Armadura Arcana" && c.status === "suppressed"),
    ).toBe(true);

    // 3. Armadura Luminosa Maior (+8 armadura) supera Wild Peitoral (+6): ganho líquido +2 -> 34
    actor.activeEffects.push(
      makeSpellEffect({
        id: "eff-luminous",
        effectSpecId: "spell:greater-luminous-armor",
        label: "Armadura Luminosa Maior",
        armorBonus: 8,
      }),
    );
    const withLuminous = combatantAcBreakdown(actor, null, "normal");
    expect(withLuminous.total).toBe(34);
    expect(
      withLuminous.contributions.some(
        (c) => c.status === "suppressed" && /Couro de dragão|Peitoral/i.test(c.label),
      ),
    ).toBe(true);

    // 4. Sem Armadura Luminosa, Vestimenta Mágica (+3 melhoria em armadura) sobre Peitoral +1 Wild: ganho líquido +2 (+8 total, NÃO +9!) -> 32 + 2 = 34
    actor.activeEffects = [
      makeSpellEffect({
        id: "eff-barkskin",
        effectSpecId: "spell:barkskin",
        label: "Pele de Árvore (+3)",
        naturalArmorBonus: 3,
      }),
      makeSpellEffect({
        id: "eff-mv-armor",
        effectSpecId: "spell:magic-vestment:armor",
        label: "Vestimenta Mágica (armadura +3)",
        armorEnhancementBonus: 3,
      }),
    ];
    expect(combatantAcBreakdown(actor, null, "normal").total).toBe(34);

    // 5. Escudo Arcano (+4 escudo) sobre Wild Escudo (+3): ganho líquido +1 -> 34 + 1 = 35 (NÃO +7!)
    actor.activeEffects.push(
      makeSpellEffect({
        id: "eff-shield",
        effectSpecId: "spell:shield",
        label: "Escudo Arcano",
        shieldBonus: 4,
      }),
    );
    expect(combatantAcBreakdown(actor, null, "normal").total).toBe(35);

    // 6. Vestimenta Mágica em armadura NÃO-Wild durante Forma Selvagem é suprimida (armadura/roupa fundida!)
    const plainSummit = makeSyntheticSummitBase();
    const plainActor = combatantFromBuild(plainSummit, { x: 2, y: 2 });
    const plainState = makeDummyState(plainActor);
    applyTransformationToCombatant(plainState, plainActor, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    plainActor.activeEffects = [
      makeSpellEffect({
        id: "eff-mv-melded",
        effectSpecId: "spell:magic-vestment:armor",
        label: "Vestimenta Mágica (+3)",
        armorEnhancementBonus: 3,
      }),
    ];
    const meldedVestmentAc = combatantAcBreakdown(plainActor, null, "normal");
    expect(meldedVestmentAc.total).toBe(20); // 10 + 4 DES + 6 natural (Vestimenta fundida = +0!)
    expect(
      meldedVestmentAc.contributions.some(
        (c) => c.label.includes("Vestimenta Mágica") && c.status === "suppressed",
      ),
    ).toBe(true);
  });
});

// ============================================================================
// P1 — Wilding Clasp (MIC p. 190), Máscara por Instância e Amulet of Mighty Fists
// ============================================================================
describe("P1 — Wilding Clasp (MIC p. 190, 4.000 PO), preservação por instância e Amulet of Mighty Fists", () => {
  test("compra (4.000 PO), revenda (2.000 PO), bloqueio de equipar direto e vínculo estável 1:1 por instanceId", () => {
    let build = makeSyntheticSummitBase();
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;
    build = buyAndEquip(build, "cloak-resistance-2", "shoulders").build;
    build = forgeAndEquipWildDragonhideBreastplate(build);

    // Compra 1 Fecho Selvagem por exatamente 4.000 PO (400.000 PC)
    const goldBefore = build.goldCp!;
    const bought = buyWildingClasp(build);
    build = bought.build;
    const clasp1Id = bought.claspInstanceId;
    expect(goldBefore - build.goldCp!).toBe(WILDING_CLASP_PRICE_CP);
    expect(listUnboundWildingClaspInstances(build)).toHaveLength(1);

    // Bloqueado de equipar diretamente num espaço corporal
    const directEquip = equipItemByInstance(build, { instanceId: clasp1Id, slot: "neck" });
    expect(directEquip.ok).toBe(false);

    // Bloqueado em armadura, escudo, arma
    expect(
      attachWildingClasp(build, { claspInstanceId: clasp1Id, targetSlot: "armor" }).ok,
    ).toBe(false);
    expect(
      attachWildingClasp(build, { claspInstanceId: clasp1Id, targetSlot: "weapon" }).ok,
    ).toBe(false);
    expect(
      attachWildingClasp(build, { claspInstanceId: clasp1Id, targetSlot: "neck", isTransformed: true }).ok,
    ).toBe(false);

    // Prende 1:1 no Periapto da Sabedoria (neck) sem consumir slot adicional
    const attached = attachWildingClaspOnBuild(build, {
      claspInstanceId: clasp1Id,
      targetSlot: "neck",
    });
    expect(attached.ok).toBe(true);
    if (!attached.ok) return;
    build = attached.build;
    expect(getWildingClaspBindings(build)).toHaveLength(1);
    expect(listUnboundWildingClaspInstances(build)).toHaveLength(0);
    expect(build.gear?.neck).toBe("periapt-wisdom-4");

    // Não permite reutilizar o mesmo clasp em um 2º item!
    const reuseSameClasp = attachWildingClaspOnBuild(build, {
      claspInstanceId: clasp1Id,
      targetSlot: "shoulders",
    });
    expect(reuseSameClasp.ok).toBe(false);

    // Não permite prender 2 clasps no mesmo item!
    const bought2 = buyWildingClasp(build);
    build = bought2.build;
    const doubleOnSameTarget = attachWildingClaspOnBuild(build, {
      claspInstanceId: bought2.claspInstanceId,
      targetSlot: "neck",
    });
    expect(doubleOnSameTarget.ok).toBe(false);

    // Não permite vender clasp enquanto preso a um item!
    const sellWhileAttached = applyEconomyCommand(build, {
      action: "sell",
      instanceId: clasp1Id,
    });
    expect(sellWhileAttached.ok).toBe(false);

    // Desequipar o Periapto solta automaticamente o clasp sem perdê-lo!
    const unequippedNeck = unequipItemByInstance(build, { slot: "neck" });
    expect(unequippedNeck.ok).toBe(true);
    if (!unequippedNeck.ok) return;
    expect(getWildingClaspBindings(unequippedNeck.build)).toHaveLength(0);
    expect(listUnboundWildingClaspInstances(unequippedNeck.build)).toHaveLength(2);

    // Soltar manualmente e vender clasp livre devolve 50% = 2.000 PO (200.000 PC)
    const detached = detachWildingClaspOnBuild(build, { claspInstanceId: clasp1Id });
    expect(detached.ok).toBe(true);
    if (!detached.ok) return;
    const goldPreSell = detached.build.goldCp!;
    const sold = applyEconomyCommand(detached.build, {
      action: "sell",
      instanceId: clasp1Id,
    });
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.build.goldCp! - goldPreSell).toBe(200_000);
  });

  test("Summit com Wild + 2 Wilding Clasps (Periapto +4 SAB e Manto +2 Res): preserva apenas itens protegidos, mantém Cinto +4 FOR e Anel +2 fundidos e impede empilhamento tipado", () => {
    let build = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;
    build = buyAndEquip(build, "cloak-resistance-2", "shoulders").build;
    build = buyAndEquip(build, "ring-protection-2", "ring1").build;

    const c1 = buyWildingClasp(build);
    build = c1.build;
    const c2 = buyWildingClasp(build);
    build = c2.build;

    const a1 = attachWildingClaspOnBuild(build, { claspInstanceId: c1.claspInstanceId, targetSlot: "neck" });
    expect(a1.ok).toBe(true);
    if (!a1.ok) return;
    const a2 = attachWildingClaspOnBuild(a1.build, {
      claspInstanceId: c2.claspInstanceId,
      targetSlot: "shoulders",
    });
    expect(a2.ok).toBe(true);
    if (!a2.ok) return;
    build = a2.build;

    const actor = combatantFromBuild(build, { x: 2, y: 2 });
    const state = makeDummyState(actor);
    const res = applyTransformationToCombatant(state, actor, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    expect(res.ok).toBe(true);

    const wsEq = getWildShapeEquipmentState(actor)!;
    expect(wsEq.items.find((i) => i.slot === "armor")?.status).toBe("preserved-wild");
    expect(wsEq.items.find((i) => i.slot === "neck")?.status).toBe("preserved-clasp");
    expect(wsEq.items.find((i) => i.slot === "shoulders")?.status).toBe("preserved-clasp");
    expect(wsEq.items.find((i) => i.slot === "waist")?.status).toBe("melded");
    expect(wsEq.items.find((i) => i.slot === "ring1")?.status).toBe("melded");

    // SAB = 17 base + 4 (Periapto preso) = 21 (+5 mod!)
    const wisInfo = effectiveAbilityBreakdown(actor, "wis");
    expect(wisInfo.score).toBe(21);
    expect(wisInfo.modifier).toBe(5);

    // FOR = 17 (Fleshraker) + 4 (Morphic Body Warshaper) = 21 (Cinto +4 fundido!)
    expect(effectiveAbilityScoreFast(actor, "str")).toBe(21);

    // Resistência = +2 preservada pelo Manto preso!
    const willBreak = effectiveSaveBreakdownDetailed(actor, "will");
    expect(willBreak.contributions.some((c) => c.bonusType === "resistance" && c.value === 2 && c.status === "applied")).toBe(true);

    // Anel de Proteção +2 fundido -> deflexão = 0; Wild Peitoral +6 -> CA = 10 + 6 + 4 DES + 6 natural = 26
    expect(combatantAcBreakdown(actor, null, "normal").total).toBe(26);
    expect(combatantAcBreakdown(actor, null, "touch").total).toBe(14);

    // Bônus tipados NÃO acumulam com itens preservados por Clasp:
    // 1) Sabedoria da Coruja (+4 melhoria SAB) sobre Periapto +4 preso -> SAB continua 21 (NÃO 25!)
    actor.activeEffects = [
      makeSpellEffect({
        id: "eff-owls",
        effectSpecId: "spell:owls-wisdom",
        label: "Sabedoria da Coruja",
        abilityBonus: { wis: 4 },
      }),
      // 2) Força do Touro (+4 melhoria FOR) acumula com Fleshraker+Warshaper (morfológico) porque Cinto está fundido! -> 21 + 4 = 25
      makeSpellEffect({
        id: "eff-bulls",
        effectSpecId: "spell:bulls-strength",
        label: "Força do Touro",
        abilityBonus: { str: 4 },
      }),
      // 3) Resistência (+1 resistência): suprimida pelo Manto da Resistência +2 preso!
      makeSpellEffect({
        id: "eff-resistance",
        effectSpecId: "spell:resistance",
        label: "Resistência (+1)",
        saveBonus: 1,
        bonusType: "resistance",
      }),
      // 4) Escudo da Fé (+3 deflexão): como Anel +2 está fundido, aplica +3 completo -> CA 29, Toque 17!
      makeSpellEffect({
        id: "eff-sof",
        effectSpecId: "spell:shield-of-faith",
        label: "Escudo da Fé (+3)",
        deflectionBonus: 3,
      }),
    ];
    expect(effectiveAbilityScoreFast(actor, "wis")).toBe(21);
    expect(effectiveAbilityScoreFast(actor, "str")).toBe(25);
    expect(effectiveSaveBreakdownDetailed(actor, "will").total).toBe(willBreak.total); // Resistência +1 suprimida por Manto +2
    expect(combatantAcBreakdown(actor, null, "normal").total).toBe(29);
    expect(combatantAcBreakdown(actor, null, "touch").total).toBe(17);

    // Verifica Ficha Efetiva (projectEffectiveSheetView) expondo equipmentStatus e CDs refletindo SAB 21 (+5)
    const sheet = projectEffectiveSheetView({
      build,
      combatant: actor,
      combat: state,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheet.equipmentStatus?.items.some((i) => i.status === "preserved-wild")).toBe(true);
    expect(sheet.equipmentStatus?.items.some((i) => i.status === "preserved-clasp")).toBe(true);
    expect(sheet.ac.normal.current).toBe(29);
    expect(sheet.abilities.wis.currentScore).toBe(21);
    expect(sheet.abilities.wis.currentMod).toBe(5);
  });

  test("anatomia por forma e tamanhos (Fleshraker -> Morcego Atroz -> Orca -> Gorila Atroz): luvas/anéis/botas ficam indisponíveis quando anatomia não comporta, nunca concedem mãos ou fala", () => {
    // 1. Verificação direta de anatomia
    expect(canAnimalFormWearSlot(getMonster("fleshraker"), "neck").wearable).toBe(true);
    expect(canAnimalFormWearSlot(getMonster("fleshraker"), "hands").wearable).toBe(false);
    expect(canAnimalFormWearSlot(getMonster("dire-bat"), "hands").wearable).toBe(false);
    expect(canAnimalFormWearSlot(getMonster("dire-ape"), "hands").wearable).toBe(true);
    expect(canAnimalFormWearSlot(getMonster("orca"), "neck").wearable).toBe(true);
    expect(canAnimalFormWearSlot(getMonster("orca"), "shoulders").wearable).toBe(true);
    expect(canAnimalFormWearSlot(getMonster("orca"), "ring1").wearable).toBe(false);
    expect(canAnimalFormWearSlot(getMonster("orca"), "feet").wearable).toBe(false);
    expect(canAnimalFormWearSlot(getMonster("orca"), "hands").wearable).toBe(false);

    // 2. Druida 15 com Wild + Clasps em Periapto (neck), Luvas de Destreza +2 (hands), Anel de Proteção +2 (ring1), Botas (feet) e Coroa das Chamas (head, palavra de comando!)
    let build = forgeAndEquipWildDragonhideBreastplate(makeSyntheticDruid15());
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;
    build = buyAndEquip(build, "gloves-dexterity-2", "hands").build;
    build = buyAndEquip(build, "ring-protection-2", "ring1").build;
    build = buyAndEquip(build, "boots-striding", "feet").build;
    build = buyAndEquip(build, "crown-of-flames", "head").build;

    for (const slot of ["neck", "hands", "ring1", "feet", "head"] as const) {
      const c = buyWildingClasp(build);
      const a = attachWildingClaspOnBuild(c.build, {
        claspInstanceId: c.claspInstanceId,
        targetSlot: slot,
      });
      expect(a.ok).toBe(true);
      if (!a.ok) return;
      build = a.build;
    }

    const actor = combatantFromBuild(build, { x: 4, y: 4 });
    const state = makeDummyState(actor);

    // Forma 1: Fleshraker (Médio) -> neck, ring1, feet, head ativos; hands = indisponível (sem mãos humanoides); Coroa mantém +2 CAR mas suprime palavra de comando!
    expect(
      applyTransformationToCombatant(state, actor, {
        sourceKind: "wild-shape",
        formId: "fleshraker",
      }).ok,
    ).toBe(true);
    let wsEq = getWildShapeEquipmentState(actor)!;
    expect(wsEq.items.find((i) => i.slot === "neck")?.status).toBe("preserved-clasp");
    expect(wsEq.items.find((i) => i.slot === "hands")?.status).toBe("unavailable");
    expect(wsEq.items.find((i) => i.slot === "ring1")?.status).toBe("preserved-clasp");
    expect(wsEq.items.find((i) => i.slot === "feet")?.status).toBe("preserved-clasp");
    const crownFlesh = wsEq.items.find((i) => i.slot === "head")!;
    expect(crownFlesh.status).toBe("preserved-clasp");
    expect(crownFlesh.suppressedEffectsPt.some((s) => /palavra de comando|fala/i.test(s))).toBe(true);
    expect(effectiveAbilityScoreFast(actor, "dex")).toBe(19); // Luvas +2 indisponíveis em Fleshraker!
    expect(effectiveSpeedBreakdown(actor).totalFeet).toBe(60); // 50 base + 10 Botas presas!

    // Forma 2: Morcego Atroz (Grande, voo) -> hands indisponível (asas), neck/ring1/feet preservados
    expect(
      applyTransformationToCombatant(state, actor, {
        sourceKind: "wild-shape",
        formId: "dire-bat",
      }).ok,
    ).toBe(true);
    wsEq = getWildShapeEquipmentState(actor)!;
    expect(actor.size).toBe("large");
    expect(wsEq.items.find((i) => i.slot === "hands")?.status).toBe("unavailable");
    expect(wsEq.items.find((i) => i.slot === "neck")?.status).toBe("preserved-clasp");
    expect(effectiveAbilityScoreFast(actor, "wis")).toBe(21);

    // Forma 3: Orca (Enorme, aquática) -> ring1, feet, hands INDISPONÍVEIS; neck e Wild armadura PRESERVADOS!
    expect(
      applyTransformationToCombatant(state, actor, {
        sourceKind: "wild-shape",
        formId: "orca",
      }).ok,
    ).toBe(true);
    wsEq = getWildShapeEquipmentState(actor)!;
    expect(actor.size).toBe("huge");
    expect(wsEq.items.find((i) => i.slot === "armor")?.status).toBe("preserved-wild");
    expect(wsEq.items.find((i) => i.slot === "neck")?.status).toBe("preserved-clasp");
    expect(wsEq.items.find((i) => i.slot === "ring1")?.status).toBe("unavailable");
    expect(wsEq.items.find((i) => i.slot === "feet")?.status).toBe("unavailable");
    expect(wsEq.items.find((i) => i.slot === "hands")?.status).toBe("unavailable");
    expect(wsEq.preservedDeflection).toBe(0);
    expect(wsEq.preservedSpeedBonus).toBe(0);
    expect(effectiveAbilityScoreFast(actor, "wis")).toBe(21);

    // Forma 4: Gorila Atroz (Grande, primata) -> mãos compatíveis! Luvas +2 DES ativam!
    expect(
      applyTransformationToCombatant(state, actor, {
        sourceKind: "wild-shape",
        formId: "dire-ape",
      }).ok,
    ).toBe(true);
    wsEq = getWildShapeEquipmentState(actor)!;
    expect(wsEq.items.find((i) => i.slot === "hands")?.status).toBe("preserved-clasp");
    expect(wsEq.preservedAbilities.dex).toBe(2);
    expect(effectiveAbilityScoreFast(actor, "dex")).toBe(getMonster("dire-ape").abilities.dex + 2);
  });

  test("Amulet of Mighty Fists (+2): conflita no pescoço com Periapto, aplica só em armas naturais/desarmados, funde sem Clasp e não acumula com Presa Mágica Maior", () => {
    let build = makeSyntheticSummitBase();
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;

    // 1. Conflito de slot Pescoço no simulador de cesta (modo fail bloqueia)
    const conflictFail = simulateCharacterShopCart(
      build,
      [{ action: "buy", itemId: "amulet-of-mighty-fists-2", quantity: 1, equipAfterBuy: true }],
      undefined,
      { onSlotConflict: "fail" },
    );
    expect(conflictFail.valid).toBe(false);
    expect(conflictFail.errors.some((e) => e.code === "SLOT_CONFLICT")).toBe(true);

    // 2. Equipar Amuleto dos Punhos Poderosos +2 (deslocando Periapto)
    build = buyAndEquip(build, "amulet-of-mighty-fists-2", "neck").build;
    expect(build.gear?.neck).toBe("amulet-of-mighty-fists-2");
    expect(resolveLoadout(build).naturalAttackEnhancement).toBe(2);

    // 3. Forma normal com bordão (arma manufaturada) NÃO recebe +2 do Amuleto; ataque natural/desarmado recebe +2
    const actorUnclasped = combatantFromBuild(build, { x: 2, y: 2 });
    expect(getCombatantNaturalAttackEnhancement(actorUnclasped)).toBe(2);
    const staffAttack = { kind: "melee" as const, enhancementBonus: 0 };
    const clawAttack = { kind: "natural" as const, enhancementBonus: 0 };
    expect(activeEffectAttackBreakdown(actorUnclasped, staffAttack).total).toBe(0);
    expect(activeEffectAttackBreakdown(actorUnclasped, clawAttack).total).toBe(2);
    expect(activeEffectMeleeDamageBreakdown(actorUnclasped, staffAttack).total).toBe(0);
    expect(activeEffectMeleeDamageBreakdown(actorUnclasped, clawAttack).total).toBe(2);

    // 4. Sem Wilding Clasp, em Forma Selvagem (Fleshraker), o Amuleto FUNDE e fica inativo!
    const stateUnclasped = makeDummyState(actorUnclasped);
    applyTransformationToCombatant(stateUnclasped, actorUnclasped, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    expect(getCombatantNaturalAttackEnhancement(actorUnclasped)).toBe(0);
    expect(activeEffectAttackBreakdown(actorUnclasped, clawAttack).total).toBe(0);

    // 5. Com Wilding Clasp preso no Amuleto +2, ativa na Forma Selvagem, torna armas naturais mágicas e compete com Presa Mágica Maior!
    const c = buyWildingClasp(build);
    const attached = attachWildingClaspOnBuild(c.build, {
      claspInstanceId: c.claspInstanceId,
      targetSlot: "neck",
    });
    expect(attached.ok).toBe(true);
    if (!attached.ok) return;

    const actorClasped = combatantFromBuild(attached.build, { x: 2, y: 2 });
    const stateClasped = makeDummyState(actorClasped);
    applyTransformationToCombatant(stateClasped, actorClasped, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    expect(getCombatantNaturalAttackEnhancement(actorClasped)).toBe(2);
    expect(actorClasped.attacks.every((a) => a.kind === "natural" && a.magical)).toBe(true);
    expect(activeEffectAttackBreakdown(actorClasped, clawAttack).total).toBe(2);
    expect(activeEffectMeleeDamageBreakdown(actorClasped, clawAttack).total).toBe(2);

    // Presa Mágica Maior (+1) é SUPRIMIDA pelo Amuleto +2 (nunca soma +3!)
    actorClasped.activeEffects = [
      makeSpellEffect({
        id: "eff-gmf-1",
        effectSpecId: "spell:greater-magic-fang",
        label: "Presa Mágica Maior (+1)",
        attackBonus: 1,
        weaponDamageBonus: 1,
        bonusType: "enhancement",
        weaponEnhancementScope: "natural-all",
      }),
    ];
    const atkVsGmf1 = activeEffectAttackBreakdown(actorClasped, clawAttack);
    expect(atkVsGmf1.total).toBe(2);
    expect(atkVsGmf1.contributions.some((c) => c.label.includes("Presa Mágica") && c.status === "suppressed")).toBe(true);

    // Presa Mágica Maior (+3) SUPERA o Amuleto +2 (total +3, nunca +5!)
    actorClasped.activeEffects = [
      makeSpellEffect({
        id: "eff-gmf-3",
        effectSpecId: "spell:greater-magic-fang",
        label: "Presa Mágica Maior (+3)",
        attackBonus: 3,
        weaponDamageBonus: 3,
        bonusType: "enhancement",
        weaponEnhancementScope: "natural-all",
      }),
    ];
    const atkVsGmf3 = activeEffectAttackBreakdown(actorClasped, clawAttack);
    const dmgVsGmf3 = activeEffectMeleeDamageBreakdown(actorClasped, clawAttack);
    expect(atkVsGmf3.total).toBe(3);
    expect(dmgVsGmf3.total).toBe(3);
    expect(
      atkVsGmf3.contributions.some(
        (c) => /Amuleto dos Punhos|Amulet of mighty fists/i.test(c.label) && c.status === "suppressed",
      ),
    ).toBe(true);
  });

  test("Pele de Árvore vs Amuleto de Armadura Natural preso e Escudo da Fé vs Anel de Proteção preso nunca somam mesmo tipo", () => {
    let build = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    build = buyAndEquip(build, "amulet-natural-armor-2", "neck").build;
    build = buyAndEquip(build, "ring-protection-2", "ring1").build;
    for (const slot of ["neck", "ring1"] as const) {
      const c = buyWildingClasp(build);
      const a = attachWildingClaspOnBuild(c.build, {
        claspInstanceId: c.claspInstanceId,
        targetSlot: slot,
      });
      expect(a.ok).toBe(true);
      if (!a.ok) return;
      build = a.build;
    }

    const actor = combatantFromBuild(build, { x: 2, y: 2 });
    const state = makeDummyState(actor);
    applyTransformationToCombatant(state, actor, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });

    // Fleshraker: 10 + 6 (Wild) + 4 (DES) + 6 (natural) + 2 (Amuleto preso) + 2 (Anel preso) = 30
    expect(combatantAcBreakdown(actor, null, "normal").total).toBe(30);

    // Pele de Árvore (+3) sobre Amuleto (+2) => ganho líquido +1 (NÃO +3!); Escudo da Fé (+3) sobre Anel (+2) => ganho líquido +1!
    actor.activeEffects = [
      makeSpellEffect({
        id: "eff-bark",
        effectSpecId: "spell:barkskin",
        label: "Pele de Árvore (+3)",
        naturalArmorBonus: 3,
      }),
      makeSpellEffect({
        id: "eff-sof",
        effectSpecId: "spell:shield-of-faith",
        label: "Escudo da Fé (+3)",
        deflectionBonus: 3,
      }),
    ];
    expect(combatantAcBreakdown(actor, null, "normal").total).toBe(32); // 30 + 1 + 1 = 32 (NÃO 36!)
    expect(combatantAcBreakdown(actor, null, "touch").total).toBe(17); // 10 + 4 DES + 3 deflexão
  });
});

// ============================================================================
// P2 — Reversão Exata, Reload/F5, Saves Antigos, Dino Companion e Isolamento/Guard
// ============================================================================
describe("P2 — Reversão exata, reload/F5, saves legados, companheiro independente e proteção de persistência", () => {
  test("reversão após Wild + Clasps + múltiplas formas + buffs restaura exatamente atributos, CA, ACP, MaxDex, velocidade, TRs e PV sem drift", () => {
    let build = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;
    build = buyAndEquip(build, "cloak-resistance-2", "shoulders").build;
    build = buyAndEquip(build, "ring-protection-2", "ring1").build;

    const c1 = buyWildingClasp(build);
    const a1 = attachWildingClaspOnBuild(c1.build, {
      claspInstanceId: c1.claspInstanceId,
      targetSlot: "neck",
    });
    expect(a1.ok).toBe(true);
    if (!a1.ok) return;
    build = a1.build;

    const actor = combatantFromBuild(build, { x: 2, y: 2 });
    actor.flatFooted = false;
    const baseline = {
      hp: actor.hp,
      maxHp: actor.maxHp,
      ac: combatantAcFast(actor, null, "normal"),
      touchAc: combatantAcFast(actor, null, "touch"),
      abilities: { ...actor.abilities },
      saves: { ...actor.saves },
      willRes: effectiveSaveBreakdownDetailed(actor, "will").contributions
        .filter((c) => c.bonusType === "resistance" && c.status === "applied")
        .reduce((sum, c) => sum + c.value, 0),
      acp: actor.armorCheckPenalty,
      maxDex: actor.maxDex,
      speed: actor.speed,
      deflection: actor.deflection,
      armorBonus: actor.armorBonus,
      wornArmorBonus: actor.wornArmorBonus,
    };

    const state = makeDummyState(actor);
    // Transforma em Fleshraker -> troca para Águia (Pequeno) -> troca para Morcego Atroz (Grande) -> reverte
    expect(applyTransformationToCombatant(state, actor, { sourceKind: "wild-shape", formId: "fleshraker" }).ok).toBe(true);
    expect(applyTransformationToCombatant(state, actor, { sourceKind: "wild-shape", formId: "eagle" }).ok).toBe(true);
    expect(applyTransformationToCombatant(state, actor, { sourceKind: "wild-shape", formId: "dire-bat" }).ok).toBe(true);
    expect(revertTransformationOnCombatant(state, actor).reverted).toBe(true);

    expect(actor.activeTransformation).toBeUndefined();
    expect(actor.meldedEquipment).toBe(false);
    expect(getWildShapeEquipmentState(actor)).toBeUndefined();
    expect(actor.hp).toBe(baseline.hp);
    expect(actor.maxHp).toBe(baseline.maxHp);
    expect(combatantAcFast(actor, null, "normal")).toBe(baseline.ac);
    expect(combatantAcFast(actor, null, "touch")).toBe(baseline.touchAc);
    expect(actor.abilities).toEqual(baseline.abilities);
    expect(actor.saves).toEqual(baseline.saves);
    const restoredWillRes = effectiveSaveBreakdownDetailed(actor, "will").contributions
      .filter((c) => c.bonusType === "resistance" && c.status === "applied")
      .reduce((sum, c) => sum + c.value, 0);
    expect(restoredWillRes).toBe(baseline.willRes);
    expect(actor.armorCheckPenalty).toBe(baseline.acp);
    expect(actor.maxDex).toBe(baseline.maxDex);
    expect(actor.speed).toBe(baseline.speed);
    expect(actor.deflection).toBe(baseline.deflection);
    expect(actor.armorBonus).toBe(baseline.armorBonus);
    expect(actor.wornArmorBonus).toBe(baseline.wornArmorBonus);
  });

  test("reload/F5 via JSON round-trip + hydrateActiveTransformationOnCombatant mantém Wild + Clasps sem duplicar PV ou gastar uso extra", () => {
    let build = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;
    build = buyAndEquip(build, "cloak-resistance-2", "shoulders").build;

    const c1 = buyWildingClasp(build);
    const a1 = attachWildingClaspOnBuild(c1.build, { claspInstanceId: c1.claspInstanceId, targetSlot: "neck" });
    expect(a1.ok).toBe(true);
    if (!a1.ok) return;
    build = a1.build;

    const actor = combatantFromBuild(build, { x: 2, y: 2 });
    const state = makeDummyState(actor);
    const usesBefore = actor.wildShapeUsesRemaining;
    expect(
      applyTransformationToCombatant(state, actor, {
        sourceKind: "wild-shape",
        formId: "fleshraker",
      }).ok,
    ).toBe(true);
    const usesAfterTransform = actor.wildShapeUsesRemaining;
    expect(usesAfterTransform).toBe((usesBefore ?? 0) - 1);

    const savedTransformation = JSON.parse(
      JSON.stringify(actor.activeTransformation),
    ) as ActiveTransformation;
    const expectedHp = actor.hp;
    const expectedMaxHp = actor.maxHp;
    const expectedAc = combatantAcFast(actor, null, "normal");
    const expectedWis = effectiveAbilityScoreFast(actor, "wis");

    // Simula F5 / recarga limpa da ficha a partir do build salvo + vitals persistidos
    const reloaded = combatantFromBuild(build, { x: 2, y: 2 });
    reloaded.flatFooted = false;
    reloaded.wildShapeUsesRemaining = usesAfterTransform;
    hydrateActiveTransformationOnCombatant(reloaded, savedTransformation);
    reloaded.hp = expectedHp;

    expect(reloaded.maxHp).toBe(expectedMaxHp);
    expect(reloaded.hp).toBe(expectedHp);
    expect(reloaded.wildShapeUsesRemaining).toBe(usesAfterTransform);
    expect(combatantAcFast(reloaded, null, "normal")).toBe(expectedAc);
    expect(effectiveAbilityScoreFast(reloaded, "wis")).toBe(expectedWis);
    expect(getWildShapeEquipmentState(reloaded)?.preservedArmorIsWild).toBe(true);
    expect(getWildShapeEquipmentState(reloaded)?.items.find((i) => i.slot === "neck")?.status).toBe(
      "preserved-clasp",
    );
  });

  test("saves antigos (sem equipmentMaskVersion/wildShapeEquipmentState) mantêm bloqueio conservador (tudo fundido) sem quebrar nem vazar bônus", () => {
    let build = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;
    build = buyAndEquip(build, "cloak-resistance-2", "shoulders").build;

    const actor = combatantFromBuild(build, { x: 2, y: 2 });
    const state = makeDummyState(actor);
    applyTransformationToCombatant(state, actor, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });

    // Constrói snapshot legado (removendo os campos novos da máscara por instância)
    const legacyTx: ActiveTransformation = JSON.parse(JSON.stringify(actor.activeTransformation));
    delete (legacyTx as unknown as Record<string, unknown>).equipmentMaskVersion;
    delete (legacyTx as unknown as Record<string, unknown>).wildShapeEquipmentState;
    delete (legacyTx.baseSnapshot as unknown as Record<string, unknown>).baseEquipmentSnapshot;

    const reloadedLegacy = combatantFromBuild(build, { x: 2, y: 2 });
    reloadedLegacy.flatFooted = false;
    hydrateActiveTransformationOnCombatant(reloadedLegacy, legacyTx);

    // Bloqueio conservador: sem máscara gravada no save antigo, TUDO permanece fundido (sem ativar Wild/Clasp retroativamente!)
    expect(reloadedLegacy.meldedEquipment).toBe(true);
    expect(getWildShapeEquipmentState(reloadedLegacy)).toBeUndefined();
    expect(combatantAcFast(reloadedLegacy, null, "normal")).toBe(20); // 10 + 4 DES + 6 natural (sem +6 Wild!)
    expect(effectiveAbilityScoreFast(reloadedLegacy, "wis")).toBe(17); // Periapto fundido!
    expect(
      effectiveSaveBreakdownDetailed(reloadedLegacy, "will").contributions.some(
        (c) => c.bonusType === "resistance" && c.status === "applied",
      ),
    ).toBe(false);

    // Reversão de save antigo continua funcionando com zero crash
    const revertState = makeDummyState(reloadedLegacy);
    expect(revertTransformationOnCombatant(revertState, reloadedLegacy).reverted).toBe(true);
    expect(reloadedLegacy.meldedEquipment).toBe(false);
    expect(effectiveAbilityScoreFast(reloadedLegacy, "wis")).toBe(21);
  });

  test("companheiro animal independente (Dino) não herda Wild, Clasps nem sofre mutação durante transformações e reversão do Druida", () => {
    let build = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;
    const c = buyWildingClasp(build);
    const attached = attachWildingClaspOnBuild(c.build, {
      claspInstanceId: c.claspInstanceId,
      targetSlot: "neck",
    });
    expect(attached.ok).toBe(true);
    if (!attached.ok) return;
    build = attached.build;

    const summit = combatantFromBuild(build, { x: 2, y: 2 });
    const dino = makeCombatant({
      id: "companion-dino-synth",
      name: "Dino (Companheiro Sintético)",
      team: "party",
      position: { x: 4, y: 2 },
      hp: 62,
      bab: 6,
      naturalArmor: 6,
      abilities: { str: 17, dex: 19, con: 15, int: 2, wis: 14, cha: 12 },
      attacks: [],
      ownerId: summit.id,
    });
    const dinoBefore = {
      hp: dino.hp,
      maxHp: dino.maxHp,
      ac: combatantAcFast({ ...dino, flatFooted: false }, null, "normal"),
      abilities: { ...dino.abilities },
    };

    let state = makeDummyState(summit, [dino]);
    state = advanceTo(state, summit.id);
    // Garante Dino também já agiu / não-surpreso para comparar CA idêntica antes/durante/depois
    for (const c of state.combatants) c.flatFooted = false;
    state = applyAction(state, {
      type: "transform",
      actorId: summit.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });

    const dinoDuring = state.combatants.find((u) => u.id === dino.id)!;
    const summitDuring = state.combatants.find((u) => u.id === summit.id)!;
    expect(getWildShapeEquipmentState(summitDuring)?.preservedArmorIsWild).toBe(true);
    expect(getWildShapeEquipmentState(dinoDuring)).toBeUndefined();
    expect(combatantAcFast(dinoDuring, null, "normal")).toBe(dinoBefore.ac);
    expect(dinoDuring.hp).toBe(dinoBefore.hp);
    expect(dinoDuring.maxHp).toBe(dinoBefore.maxHp);
    expect(dinoDuring.abilities).toEqual(dinoBefore.abilities);

    // Reverte Summit e confirma Dino intocado
    const rev = revertTransformationOnCombatant(state, summitDuring);
    expect(rev.reverted).toBe(true);
    expect(combatantAcFast(dinoDuring, null, "normal")).toBe(dinoBefore.ac);
    expect(dinoDuring.abilities).toEqual(dinoBefore.abilities);
  });

  test("equipmentForSave protege wildingClaspBindings contra adulteração via PUT de ficha e summarizeBuild calcula sem erro", () => {
    let build = forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    build = buyAndEquip(build, "periapt-wisdom-4", "neck").build;
    const c = buyWildingClasp(build);
    const attached = attachWildingClaspOnBuild(c.build, {
      claspInstanceId: c.claspInstanceId,
      targetSlot: "neck",
    });
    expect(attached.ok).toBe(true);
    if (!attached.ok) return;
    const persisted = attached.build;

    // Cliente tenta forjar ou apagar `wildingClaspBindings` no PUT comum da ficha
    const tamperedIncoming: CharacterBuild = {
      ...structuredClone(persisted),
      name: "Summit Renomeado",
    };
    const tamperedWithBindings = detachWildingClasp(tamperedIncoming, {
      claspInstanceId: c.claspInstanceId,
    });
    expect(tamperedWithBindings.ok).toBe(true);
    if (!tamperedWithBindings.ok) return;

    const mergedRes = equipmentForSave(persisted, tamperedWithBindings.build);
    expect(mergedRes.ok).toBe(true);
    if (!mergedRes.ok) return;
    const merged = mergedRes.build;
    // `equipmentForSave` preserva os vínculos autoritativos do banco (`persisted`), ignorando adulteração do cliente
    expect(getWildingClaspBindings(merged)).toEqual(getWildingClaspBindings(persisted));
    expect(itemHasWildProperty(merged.armorId, merged.inventoryInstances?.find((i) => i.boundSlot === "armor"))).toBe(
      true,
    );

    const summary = summarizeBuild(merged);
    expect(summary.scores.wis).toBe(21);
    expect(summary.ac).toBe(19); // 10 + 6 (Peitoral Dragão +1 Wild) + 3 (DES cap 3)
  });
});


describe("Metamorfose Cave Troll — máscara de tamanho piloto por instância real", () => {
  test("Ramza sintético forjado conserva clava Média, suprime proteção incompatível e retorna sem drift", () => {
    let build: CharacterBuild = {
      id:"ramza-club-synth", name:"Ramza sintético", raceId:"human", classId:"cleric", level:13,
      alignment:"NB",baseScores:{str:14,dex:10,con:14,int:10,wis:17,cha:16},levelScores:{wis:3},
      skillRanks:{concentration:16},feats:["toughness"],weaponId:"mace",armorId:"full-plate",shieldId:"heavy-steel",
      gear:{},spells:["polymorph"],xp:78000,goldCp:10000000,
    };
    const bought=applyEconomyCommand(build,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:["ability-weap-flaming"]});
    expect(bought.ok).toBe(true);
    if(!bought.ok||!bought.ledgerEntry?.instanceId) throw new Error("missing synthetic club");
    const weaponInstance=bought.ledgerEntry.instanceId;
    const equip=equipItemByInstance(bought.build,{instanceId:weaponInstance,slot:"weapon"});
    expect(equip.ok).toBe(true);if(!equip.ok) throw new Error(equip.error);
    build=equip.build;
    build=buyAndEquip(build,"cloak-of-displacement-major","shoulders").build;
    const hero=combatantFromBuild(build,{x:2,y:2});
    const state=makeDummyState(hero);
    state.transformationAbilityVersion="srd-ex-trigger-v1";
    state.rulesVersion="tactics-v2";
    const actor=state.combatants.find(c=>c.id===hero.id)!;
    actor.spareWeapons=[{itemId:"spare-synth",attack:{...actor.attacks[0]!,id:"spare-synth"},twoHanded:false,ready:true}];
    expect(swapCost(actor,"spare-synth").allowed).toBe(true);
    const base=structuredClone(actor);
    const result=applyTransformationToCombatant(state,actor,{sourceKind:"polymorph",formId:"cave-troll",casterLevel:13,verifiedSpellSource:true});
    expect(result.ok).toBe(true);
    const mask=getWildShapeEquipmentState(actor)!;
    expect(mask.polymorphCaveTrollFit).toMatchObject({weaponInstanceId:weaponInstance,sizeAttackPenalty:-2,effort:"light"});
    expect(mask.items.find(i=>i.slot==="armor")?.status).toBe("melded");
    expect(mask.items.find(i=>i.slot==="shield")?.status).toBe("unavailable");
    expect(mask.items.find(i=>i.slot==="shoulders")?.status).toBe("compatible");
    expect(actor.wornArmorBonus).toBe(0);expect(actor.wornShieldBonus).toBe(0);
    expect(actor.armorCheckPenalty).toBe(0);expect(actor.maxDex).toBeNull();
    expect(base.arcaneSpellFailurePercent).toBeGreaterThan(0);expect(actor.arcaneSpellFailurePercent).toBe(0);
    expect(actor.bab).toBe(base.bab);expect(actor.abilities.str).toBe(29);
    const weapon=actor.attacks.find(a=>a.id===base.weaponItemId)!;
    expect(weapon).toMatchObject({damage:base.attacks[0]!.damage,damageBonus:base.attacks[0]!.damageBonus,
      attackBonus:base.attacks[0]!.attackBonus-2,light:true,twoHanded:false,reachFeet:10,
      extraDamage:base.attacks[0]!.extraDamage});
    expect(actor.attacks[0]?.id).toBe(weapon.id);
    expect(actor.naturalSlots?.map(s=>s.id)).toEqual(["claw-left","bite"]);
    expect(actor.attacks.some(a=>a.id==="claw-right")).toBe(false);
    expect(swapCost(actor,"spare-synth").allowed).toBe(false);
    const sheet=projectEffectiveSheetView({build,combatant:actor,combat:state,context:"arena-local",viewerRole:"owner"});
    expect(sheet.equipmentStatus?.items.find(i=>i.slot==="armor")?.status).toBe("melded");
    expect(sheet.attacks.find(a=>a.id===weapon.id)?.damageDice).toBe(weapon.damage);
    const copy=JSON.parse(JSON.stringify(actor.activeTransformation)) as ActiveTransformation;
    const reloaded=combatantFromBuild(build,{x:2,y:2});
    hydrateActiveTransformationOnCombatant(reloaded,copy);
    expect(reloaded.attacks.find(a=>a.id===base.weaponItemId)?.attackBonus).toBe(weapon.attackBonus);
    expect(getWildShapeEquipmentState(reloaded)?.polymorphCaveTrollFit).toEqual(mask.polymorphCaveTrollFit);
    const foe=state.combatants.find(c=>c.team!=="party") ?? state.combatants.find(c=>c.id!==actor.id)!;
    foe.position={x:4,y:2};
    const turn=advanceTo(state,actor.id);
    expect(getLegalActions(turn,actor.id).some(a=>a.type==="attack"&&a.attackId===weapon.id)).toBe(true);
    const resolved=applyAction(turn,{type:"attack",actorId:actor.id,attackId:weapon.id,targetId:foe.id});
    const hit=resolved.log.find(e=>e.type==="hit"&&e.actorId===actor.id&&e.attackId===weapon.id);
    expect(hit?.bonus).toBe(actor.bab+9-1+weapon.attackBonus);
    expect(resolved.log.some(e=>e.type==="damage"&&e.message.includes("Flamejante"))).toBe(true);
    const live=resolved.combatants.find(c=>c.id===actor.id)!;
    live.turnUndeadSpent=2;live.hp-=3;
    const hpBeforeRevert=live.hp;
    expect(revertTransformationOnCombatant(resolved,live).reverted).toBe(true);
    expect(live.attacks).toEqual(base.attacks);expect(live.wornArmorBonus).toBe(base.wornArmorBonus);
    expect(live.wornShieldBonus).toBe(base.wornShieldBonus);expect(live.weaponItemId).toBe(base.weaponItemId);
    expect(live.arcaneSpellFailurePercent).toBe(base.arcaneSpellFailurePercent);
    expect(live.turnUndeadSpent).toBe(2);expect(live.hp).toBe(hpBeforeRevert);
    expect(live.usedStandard).toBe(true);
    expect(getWildShapeEquipmentState(live)).toBeUndefined();
  });
  test("Fleshraker Forma Selvagem não recebe máscara Polymorph",()=>{
    const build=forgeAndEquipWildDragonhideBreastplate(makeSyntheticSummitBase());
    const hero=combatantFromBuild(build,{x:2,y:2});const state=makeDummyState(hero);
    state.transformationAbilityVersion="srd-ex-trigger-v1";
    const actor=state.combatants.find(c=>c.id===hero.id)!;
    expect(applyTransformationToCombatant(state,actor,{sourceKind:"wild-shape",formId:"fleshraker"}).ok).toBe(true);
    expect(getWildShapeEquipmentState(actor)?.polymorphCaveTrollFit).toBeUndefined();
    expect(actor.weaponItemId).toBeUndefined();
    expect(getWildShapeEquipmentState(actor)?.preservedArmorIsWild).toBe(true);
  });
});
