import { describe, expect, test } from "vitest";
import { MONSTERS } from "@/lib/data/srd/monsters";
import {
  ANIMAL_COMPANION_SPECIES,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  COMPANION_BASE_ARMORS,
  COMPANION_EQUIPMENT_HOST_SUPPORT,
  COMPANION_EQUIPMENT_RULE_REFERENCES,
  COMPANION_EQUIPMENT_SRD_COMMIT,
  COMPANION_SLOT_POLICIES,
  COMPANION_SPECIES_ANATOMIES,
  FEAT_ARMOR_PROFICIENCY_HEAVY,
  FEAT_ARMOR_PROFICIENCY_LIGHT,
  FEAT_ARMOR_PROFICIENCY_MEDIUM,
  HOMOLOGATED_ACTIVE_COMPANION_SLOTS,
  MASTERWORK_BARDING_SURCHARGE_CP,
  SANDBOX_COMPANION_ITEM_PREFIX,
  applyCompanionBardingPurchase,
  applyCompanionItemSale,
  buildCompanionEquipmentSheetInput,
  cloneCompanionEquipmentForSandbox,
  companionBardingItemId,
  composeCompanionBarding,
  computeCompanionCarryingCapacity,
  computeCompanionEquipmentEffects,
  computeCompanionEquipmentEffectsForSheet,
  computeReducedEncumberedSpeed,
  createEmptyCompanionEquipmentState,
  createReplacementCompanionEquipmentState,
  equipCompanionInstance,
  evaluateCompanionArmorProficiency,
  evaluateCompanionEquipmentHostGate,
  getCompanionRuleReference,
  getCompanionSlotPolicy,
  getCompanionSpeciesAnatomy,
  isCompanionSlotEnabled,
  listCompanionBardingCatalogForSpecies,
  parseCompanionBardingItemId,
  projectCompanionBardingComparison,
  quoteCompanionBardingPurchase,
  quoteCompanionItemSale,
  resolveCompanionBardingById,
  resolveEffectiveCompanionBarding,
  unequipCompanionSlot,
  validateCompanionInventoryIsolation,
  validateCompanionTargetSlot,
  type CompanionEquipmentHostId,
  type CompanionEquipmentHostSupportEntry,
  type CompanionRecordEquipmentInput,
} from "./index";

function makeSyntheticSummit(opts?: {
  druidLevel?: number;
  warshaperLevel?: number;
}): CharacterBuild {
  const druidLevel = opts?.druidLevel ?? 8;
  const warshaperLevel = opts?.warshaperLevel ?? 5;
  return {
    id: "hero-summit-synthetic-slice-a",
    name: "Summit Sintético",
    ownerId: "player-synthetic-1",
    raceId: "human",
    classId: "druid",
    level: druidLevel + warshaperLevel,
    classes: [
      { classId: "druid", level: druidLevel },
      ...(warshaperLevel > 0 ? [{ classId: "warshaper", level: warshaperLevel }] : []),
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
  };
}

function makeDinoRecord(
  overrides?: Partial<AnimalCompanionRecord & CompanionRecordEquipmentInput>,
): AnimalCompanionRecord & CompanionRecordEquipmentInput {
  const now = "2026-12-27T20:00:00.000Z";
  return {
    id: "comp-dino-synthetic-a",
    ownerContext: "character",
    ownerEntityId: "hero-summit-synthetic-slice-a",
    ownerUserId: "player-synthetic-1",
    kind: "animal-companion",
    name: "Dino Sauro (Sintético)",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel", "stay", "down", "flank"],
    bonusTricks: ["guard", "track"],
    feats: ["improved-initiative"],
    skillRanks: { listen: 4, spot: 5 },
    bardingArmorId: null,
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: now,
    },
    revision: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeSheetAndInput(
  recordOverrides?: Partial<AnimalCompanionRecord & CompanionRecordEquipmentInput>,
  options?: {
    druidLevel?: number;
    warshaperLevel?: number;
    additionalCarriedWeightLb?: number;
    externalNaturalArmorEnhancement?: number;
    warTrained?: boolean;
  },
) {
  const owner = makeSyntheticSummit({
    druidLevel: options?.druidLevel,
    warshaperLevel: options?.warshaperLevel,
  });
  const record = makeDinoRecord(recordOverrides);
  const sheet = computeAnimalCompanionSheet(owner, record);
  const sheetInput = buildCompanionEquipmentSheetInput(sheet, record, {
    additionalCarriedWeightLb: options?.additionalCarriedWeightLb,
    externalNaturalArmorEnhancement: options?.externalNaturalArmorEnhancement,
    warTrained: options?.warTrained,
  });
  return { owner, record, sheet, sheetInput };
}

describe("Fatia A — Anatomia, Espaços Homologados e Referências D&D 3.5", () => {
  test("1. Todas as 29 espécies de ANIMAL_COMPANION_SPECIES estão homologadas e alinhadas com MONSTERS (Fleshraker Médio prioritário)", () => {
    expect(COMPANION_SPECIES_ANATOMIES.length).toBe(ANIMAL_COMPANION_SPECIES.length);

    for (const species of ANIMAL_COMPANION_SPECIES) {
      const anatomy = getCompanionSpeciesAnatomy(species.id);
      expect(anatomy, `Anatomia ausente para espécie ${species.id}`).toBeDefined();
      const monster = MONSTERS.find((m) => m.id === species.monsterId);
      expect(monster, `Monstro ausente para espécie ${species.id}`).toBeDefined();
      expect(anatomy!.size).toBe(monster!.size);
      expect(anatomy!.bodyForm).toBe("nonhumanoid");
      expect(anatomy!.canFly).toBe(Boolean(monster!.flySpeed && monster!.flySpeed > 0));
      expect(anatomy!.allowsBarding).toBe(true);
    }

    const fleshraker = getCompanionSpeciesAnatomy("fleshraker");
    expect(fleshraker?.prioritySpecies).toBe(true);
    expect(fleshraker?.size).toBe("medium");
    expect(fleshraker?.posture).toBe("biped");
    expect(fleshraker?.anatomyGroup).toBe("theropod-dinosaur");
    expect(fleshraker?.neckCollarAnatomicallyCompatible).toBe(true);
  });

  test("2. Política de slots: somente `armor` (barda) ativo; `neck` avaliado mas fail-closed; armas, escudos e vestimenta humana proibidos", () => {
    expect(HOMOLOGATED_ACTIVE_COMPANION_SLOTS).toEqual(["armor"]);
    expect(isCompanionSlotEnabled("armor")).toBe(true);
    expect(isCompanionSlotEnabled("neck")).toBe(false);
    expect(isCompanionSlotEnabled("shield")).toBe(false);
    expect(isCompanionSlotEnabled("weapon")).toBe(false);
    expect(isCompanionSlotEnabled("hands")).toBe(false);

    const neck = getCompanionSlotPolicy("neck");
    expect(neck?.status).toBe("planned-not-enabled");
    expect(neck?.anatomicallyCompatible).toBe(true);
    expect(neck?.enabledInCurrentSlice).toBe(false);

    const neckCheck = validateCompanionTargetSlot("neck");
    expect(neckCheck.ok).toBe(false);
    if (!neckCheck.ok) expect(neckCheck.blocker.code).toBe("SLOT_NOT_ENABLED");

    for (const forbidden of [
      "weapon",
      "weapon2",
      "shield",
      "hands",
      "ring1",
      "ring2",
      "feet",
      "waist",
      "shoulders",
      "head",
      "eyes",
      "body",
      "torso",
      "arms",
    ]) {
      const check = validateCompanionTargetSlot(forbidden);
      expect(check.ok).toBe(false);
      if (!check.ok) expect(check.blocker.code).toBe("FORBIDDEN_SLOT");
    }

    expect(COMPANION_SLOT_POLICIES.length).toBe(16);
  });

  test("3. Referências D&D 3.5 locais estão registradas e apontam para o commit SRD fixado e livros locais", () => {
    expect(COMPANION_EQUIPMENT_SRD_COMMIT).toBe("c7f30a0ce11a579f75456746f278a4c75f67b4c1");
    expect(COMPANION_EQUIPMENT_RULE_REFERENCES.length).toBeGreaterThanOrEqual(10);
    for (const id of [
      "phb-unusual-armor",
      "phb-barding",
      "dmg-unusual-armor-masterwork",
      "srd-special-materials",
      "mm-animal-proficiency",
      "phb-nonproficient-armor",
      "phb-carrying-capacity",
      "phb-evasion-armor",
      "phb-ac-stacking",
      "mm3-fleshraker",
      "dmg-body-slots",
    ]) {
      const ref = getCompanionRuleReference(id);
      expect(ref, `Referência ausente: ${id}`).toBeDefined();
      expect(ref!.summaryPt.length).toBeGreaterThan(20);
    }
  });
});

describe("Fatia A — Catálogo de Barda, Preço, Peso e Restrições (PHB 3.5 / DMG 3.5 / SRD)", () => {
  test("4. Todas as 12 armaduras corporais SRD são carregadas, com gibão de peles corretamente não metálico", () => {
    expect(COMPANION_BASE_ARMORS.length).toBe(12);
    const hide = COMPANION_BASE_ARMORS.find((a) => a.id === "armor-hide")!;
    expect(hide.primarilyMetal).toBe(false);
    expect(hide.containsMetal).toBe(false);
    expect(hide.dragonhideEligible).toBe(true);

    const catalogFleshraker = listCompanionBardingCatalogForSpecies("fleshraker");
    expect(catalogFleshraker.length).toBeGreaterThan(20);
    expect(catalogFleshraker.every((e) => e.size === "medium" && e.bodyForm === "nonhumanoid")).toBe(true);
  });

  test("5. Preço e peso não humanoides (Médio ×2/×1, Grande ×4/×2, Pequeno ×2/×0,5, Miúdo ×1/×0,1 + CA÷2, Enorme ×8/×5)", () => {
    // Médio (Fleshraker): 2× custo base, 1× peso base, 5× tempo vestir/retirar
    const medLeather = composeCompanionBarding({ baseArmorId: "leather", size: "medium" });
    expect(medLeather.ok).toBe(true);
    if (medLeather.ok) {
      expect(medLeather.entry.priceCp).toBe(2_000); // 10 PO × 2 = 20 PO
      expect(medLeather.entry.weightLb).toBe(15); // 15 lb × 1
      expect(medLeather.entry.armorBonus).toBe(2);
      expect(medLeather.entry.checkPenalty).toBe(0);
      expect(medLeather.entry.donMinutes).toBe(5); // 1 min × 5
      expect(medLeather.entry.removeMinutes).toBe(5);
    }

    const medChainShirt = composeCompanionBarding({ baseArmorId: "chain-shirt", size: "medium" });
    expect(medChainShirt.ok).toBe(true);
    if (medChainShirt.ok) {
      expect(medChainShirt.entry.priceCp).toBe(20_000); // 100 PO × 2 = 200 PO
      expect(medChainShirt.entry.weightLb).toBe(25);
      expect(medChainShirt.entry.armorBonus).toBe(4);
      expect(medChainShirt.entry.maxDex).toBe(4);
      expect(medChainShirt.entry.checkPenalty).toBe(-2);
    }

    // Grande (Lobo Atroz / Leão): 4× custo base, 2× peso base (PHB p. 111)
    const largeChainShirt = composeCompanionBarding({ baseArmorId: "chain-shirt", size: "large" });
    expect(largeChainShirt.ok).toBe(true);
    if (largeChainShirt.ok) {
      expect(largeChainShirt.entry.priceCp).toBe(40_000); // 100 PO × 4 = 400 PO
      expect(largeChainShirt.entry.weightLb).toBe(50); // 25 lb × 2
    }

    // Pequeno (Águia / Texugo): 2× custo base, 1/2 peso base
    const smallLeather = composeCompanionBarding({ baseArmorId: "leather", size: "small" });
    expect(smallLeather.ok).toBe(true);
    if (smallLeather.ok) {
      expect(smallLeather.entry.priceCp).toBe(2_000); // 20 PO
      expect(smallLeather.entry.weightLb).toBe(7.5); // 15 lb × 0.5
    }

    // Miúdo (Falcão / Coruja): 1× custo base, 1/10 peso base, bônus de armadura ÷ 2 (PHB Tabela 7-6 nota 1)
    const tinyLeather = composeCompanionBarding({ baseArmorId: "leather", size: "tiny" });
    expect(tinyLeather.ok).toBe(true);
    if (tinyLeather.ok) {
      expect(tinyLeather.entry.priceCp).toBe(1_000); // 10 PO × 1
      expect(tinyLeather.entry.weightLb).toBe(1.5); // 15 lb × 0.1
      expect(tinyLeather.entry.armorBonus).toBe(1); // floor(2 / 2)
    }

    const tinyStudded = composeCompanionBarding({ baseArmorId: "studded-leather", size: "tiny" });
    expect(tinyStudded.ok).toBe(true);
    if (tinyStudded.ok) {
      expect(tinyStudded.entry.armorBonus).toBe(1); // floor(3 / 2)
      expect(tinyStudded.entry.weightLb).toBe(2); // 20 lb × 0.1
    }

    // Enorme (Triceratops / Elefante): 8× custo, 5× peso
    const hugeBreastplate = composeCompanionBarding({ baseArmorId: "breastplate", size: "huge" });
    expect(hugeBreastplate.ok).toBe(true);
    if (hugeBreastplate.ok) {
      expect(hugeBreastplate.entry.priceCp).toBe(160_000); // 200 PO × 8 = 1.600 PO
      expect(hugeBreastplate.entry.weightLb).toBe(150); // 30 lb × 5
    }
  });

  test("6. Obra-prima (+150 PO fixos sem multiplicar), Mithral e Couro de Dragão em bardas Médias", () => {
    // Obra-prima (DMG p. 217): +150 PO fixo, ACP −1 → Couro batido obra-prima Médio = 25×2 + 150 = 200 PO, ACP 0
    const mwStudded = composeCompanionBarding({
      baseArmorId: "studded-leather",
      size: "medium",
      masterwork: true,
    });
    expect(mwStudded.ok).toBe(true);
    if (mwStudded.ok) {
      expect(mwStudded.entry.priceCp).toBe(5_000 + MASTERWORK_BARDING_SURCHARGE_CP); // 200 PO
      expect(mwStudded.entry.checkPenalty).toBe(0);
      expect(mwStudded.entry.maxDex).toBe(5);
      expect(mwStudded.entry.weightLb).toBe(20);
      expect(parseCompanionBardingItemId(mwStudded.entry.id)).toEqual(mwStudded.entry.spec);
      expect(resolveCompanionBardingById(mwStudded.entry.id)?.priceCp).toBe(20_000);
    }

    // Camisão de malha de Mithral Médio: 100×2 + 1.000 = 1.200 PO, peso 12,5 lb, DES máx +6, ACP 0
    const mithralChainShirt = composeCompanionBarding({
      baseArmorId: "chain-shirt",
      size: "medium",
      materialId: "mithral",
    });
    expect(mithralChainShirt.ok).toBe(true);
    if (mithralChainShirt.ok) {
      expect(mithralChainShirt.entry.priceCp).toBe(120_000); // 1.200 PO
      expect(mithralChainShirt.entry.weightLb).toBe(12.5);
      expect(mithralChainShirt.entry.maxDex).toBe(6);
      expect(mithralChainShirt.entry.checkPenalty).toBe(0);
      expect(mithralChainShirt.entry.effectiveCategory).toBe("light");
      expect(mithralChainShirt.entry.proficiencyCategory).toBe("light");
      expect(mithralChainShirt.entry.arcaneSpellFailure).toBe(10); // 20% - 10%
    }

    // Peitoral de Mithral Médio: 200×2 + 4.000 = 4.400 PO, peso 15 lb, DES máx +5, ACP −1, efetiva leve / prof. média
    const mithralBreastplate = composeCompanionBarding({
      baseArmorId: "breastplate",
      size: "medium",
      materialId: "mithral",
    });
    expect(mithralBreastplate.ok).toBe(true);
    if (mithralBreastplate.ok) {
      expect(mithralBreastplate.entry.priceCp).toBe(440_000); // 4.400 PO
      expect(mithralBreastplate.entry.weightLb).toBe(15);
      expect(mithralBreastplate.entry.maxDex).toBe(5);
      expect(mithralBreastplate.entry.checkPenalty).toBe(-1);
      expect(mithralBreastplate.entry.baseCategory).toBe("medium");
      expect(mithralBreastplate.entry.effectiveCategory).toBe("light");
      expect(mithralBreastplate.entry.proficiencyCategory).toBe("medium");
    }

    // Peitoral de Couro de Dragão Médio: (200×2 + 150)×2 = 1.100 PO, sem metal, ACP −3
    const dragonBreastplate = composeCompanionBarding({
      baseArmorId: "breastplate",
      size: "medium",
      materialId: "dragonhide",
    });
    expect(dragonBreastplate.ok).toBe(true);
    if (dragonBreastplate.ok) {
      expect(dragonBreastplate.entry.priceCp).toBe(110_000); // 1.100 PO
      expect(dragonBreastplate.entry.isMetal).toBe(false);
      expect(dragonBreastplate.entry.checkPenalty).toBe(-3);
      expect(dragonBreastplate.entry.weightLb).toBe(30);
    }

    expect(
      companionBardingItemId({
        baseArmorId: "chain-shirt",
        size: "medium",
        bodyForm: "nonhumanoid",
        masterwork: true,
        materialId: "mithral",
      }),
    ).toBe("barding--medium--chain-shirt--mat-mithral");
  });

  test("7. Rejeita fail-closed bardas mágicas, escudos, armas, acessórios extras e materiais incompatíveis", () => {
    const magicPlus1 = composeCompanionBarding({
      baseArmorId: "chain-shirt",
      size: "medium",
      enhancement: 1,
    });
    expect(magicPlus1.ok).toBe(false);
    if (!magicPlus1.ok) expect(magicPlus1.blocker.code).toBe("MAGIC_BARDING_UNSUPPORTED");

    const magicWild = composeCompanionBarding({
      baseArmorId: "breastplate",
      size: "medium",
      specialAbilityIds: ["ability-prot-wild"],
    });
    expect(magicWild.ok).toBe(false);
    if (!magicWild.ok) expect(magicWild.blocker.code).toBe("MAGIC_BARDING_UNSUPPORTED");

    for (const invalidBase of ["buckler", "heavy-steel", "longsword", "armor-spikes", "gauntlet-locked", "robe"]) {
      const res = composeCompanionBarding({ baseArmorId: invalidBase, size: "medium" });
      expect(res.ok, `${invalidBase} deveria ser bloqueado`).toBe(false);
      if (!res.ok) expect(res.blocker.code).toBe("UNSUPPORTED_ITEM");
    }

    const adamantine = composeCompanionBarding({
      baseArmorId: "breastplate",
      size: "medium",
      materialId: "adamantine",
    });
    expect(adamantine.ok).toBe(false);
    if (!adamantine.ok) expect(adamantine.blocker.code).toBe("UNSUPPORTED_MATERIAL");

    // Mithral proibido em couro, couro batido e gibão de peles (não primariamente metálicas)
    for (const nonMetal of ["padded", "leather", "studded-leather", "armor-hide"]) {
      const res = composeCompanionBarding({
        baseArmorId: nonMetal,
        size: "medium",
        materialId: "mithral",
      });
      expect(res.ok, `mithral em ${nonMetal} deveria falhar`).toBe(false);
      if (!res.ok) expect(res.blocker.code).toBe("MATERIAL_INCOMPATIBLE_WITH_ARMOR");
    }

    // Couro de dragão proibido em camisão de malha e couro comum
    for (const ineligible of ["leather", "chain-shirt", "scale-mail"]) {
      const res = composeCompanionBarding({
        baseArmorId: ineligible,
        size: "medium",
        materialId: "dragonhide",
      });
      expect(res.ok, `dragonhide em ${ineligible} deveria falhar`).toBe(false);
      if (!res.ok) expect(res.blocker.code).toBe("MATERIAL_INCOMPATIBLE_WITH_ARMOR");
    }
  });
});

describe("Fatia A — Fleshraker Médio (Druida 8 / Metamorfo 5 → 6 DV): CA, Proficiência, Ataques Naturais e Carga", () => {
  test("8. Fleshraker sem barda vs com barda de Couro vs Camisão de Malha (sem proficiência) vs Mithral Chain Shirt", () => {
    const { sheetInput } = makeSheetAndInput();

    // Base sem barda: FOR 18 (+4), DES 20 (+5), AN +8, BBA +4, Desl 50 pés
    const unarmored = computeCompanionEquipmentEffects(sheetInput, null, "none");
    expect(unarmored.ac.totalAc).toBe(23); // 10 + 5 DES + 8 AN
    expect(unarmored.ac.touchAc).toBe(15);
    expect(unarmored.ac.flatFootedAc).toBe(18);
    expect(unarmored.attackRollPenalty).toBe(0);
    expect(unarmored.initiativePenalty).toBe(0);
    expect(unarmored.effectiveSpeed).toBe(50);
    expect(unarmored.evasionActive).toBe(true);
    expect(unarmored.attacks.find((a) => a.id === "claw-left")?.effectiveAttackBonus).toBe(8);
    expect(unarmored.attacks.find((a) => a.id === "bite")?.effectiveAttackBonus).toBe(3);
    expect(unarmored.attacks.find((a) => a.id === "tail")?.effectiveAttackBonus).toBe(3);

    // 1) Barda de Couro (ACP 0, DES máx +6): armadura (+2) ACUMULA com armadura natural (+8); sem penalidade em ataques
    const leather = composeCompanionBarding({ baseArmorId: "leather", size: "medium" });
    expect(leather.ok).toBe(true);
    const withLeather = computeCompanionEquipmentEffects(
      sheetInput,
      leather.ok ? leather.entry : null,
      "instance",
    );
    expect(withLeather.proficiency.proficientWithCurrentBarding).toBe(false);
    expect(withLeather.ac.armorBonus).toBe(2);
    expect(withLeather.ac.naturalArmor).toBe(8);
    expect(withLeather.ac.totalAc).toBe(25); // 10 + 2 armadura + 5 DES + 8 AN
    expect(withLeather.ac.touchAc).toBe(15); // armadura e AN não entram no toque
    expect(withLeather.ac.flatFootedAc).toBe(20); // 10 + 2 armadura + 8 AN
    expect(withLeather.attackRollPenalty).toBe(0); // ACP 0 -> sem penalidade mesmo sem proficiência
    expect(withLeather.attacks.find((a) => a.id === "claw-left")?.effectiveAttackBonus).toBe(8);

    // 2) Camisão de Malha comum (ACP −2, DES máx +4) SEM proficiência:
    // limita DES de +5 para +4, aplica −2 em TODOS os ataques naturais e Iniciativa!
    const chainShirt = composeCompanionBarding({ baseArmorId: "chain-shirt", size: "medium" });
    expect(chainShirt.ok).toBe(true);
    const withChain = computeCompanionEquipmentEffects(
      sheetInput,
      chainShirt.ok ? chainShirt.entry : null,
      "instance",
    );
    expect(withChain.proficiency.proficientWithCurrentBarding).toBe(false);
    expect(withChain.ac.dexRaw).toBe(5);
    expect(withChain.ac.dexApplied).toBe(4);
    expect(withChain.ac.totalAc).toBe(26); // 10 + 4 armadura + 4 DES + 8 AN
    expect(withChain.ac.touchAc).toBe(14); // 10 + 4 DES (limitado por DES máx +4)
    expect(withChain.ac.flatFootedAc).toBe(22); // 10 + 4 armadura + 8 AN
    expect(withChain.attackRollPenalty).toBe(-2);
    expect(withChain.initiativePenalty).toBe(-2);
    expect(withChain.effectiveArmorCheckPenalty).toBe(-2);
    expect(withChain.swimCheckPenalty).toBe(-4);
    expect(withChain.attacks.find((a) => a.id === "claw-left")?.effectiveAttackBonus).toBe(6); // +8 - 2
    expect(withChain.attacks.find((a) => a.id === "claw-right")?.effectiveAttackBonus).toBe(6);
    expect(withChain.attacks.find((a) => a.id === "bite")?.effectiveAttackBonus).toBe(1); // +3 - 2
    expect(withChain.attacks.find((a) => a.id === "tail")?.effectiveAttackBonus).toBe(1);
    expect(withChain.effectiveSpeed).toBe(50);
    expect(withChain.evasionActive).toBe(true);

    // 3) Camisão de Malha de Mithral (ACP 0, DES máx +6) SEM proficiência:
    // CA 27 (+4 arm + 5 DES + 8 AN), toque 15, surpresa 22, 0 penalidade nos ataques naturais!
    const mithralChain = composeCompanionBarding({
      baseArmorId: "chain-shirt",
      size: "medium",
      materialId: "mithral",
    });
    expect(mithralChain.ok).toBe(true);
    const withMithralChain = computeCompanionEquipmentEffects(
      sheetInput,
      mithralChain.ok ? mithralChain.entry : null,
      "instance",
    );
    expect(withMithralChain.proficiency.proficientWithCurrentBarding).toBe(false);
    expect(withMithralChain.ac.totalAc).toBe(27);
    expect(withMithralChain.ac.touchAc).toBe(15);
    expect(withMithralChain.ac.flatFootedAc).toBe(22);
    expect(withMithralChain.attackRollPenalty).toBe(0);
    expect(withMithralChain.initiativePenalty).toBe(0);
    expect(withMithralChain.effectiveSpeed).toBe(50);
    expect(withMithralChain.evasionActive).toBe(true);
    expect(withMithralChain.encumbrance.carriedWeightLb).toBe(12.5);
  });

  test("9. Proficiência adquirida por talento de DV (Usar Armadura leve/média) remove penalidade em ataques e valida pré-requisitos", () => {
    const chainShirt = composeCompanionBarding({ baseArmorId: "chain-shirt", size: "medium" });
    const mithralBp = composeCompanionBarding({
      baseArmorId: "breastplate",
      size: "medium",
      materialId: "mithral",
    });
    expect(chainShirt.ok && mithralBp.ok).toBe(true);
    if (!chainShirt.ok || !mithralBp.ok) return;

    // Fleshraker 6 DV tem 3 talentos (1 + floor(6/3)); com Usar Armadura (leve), zera penalidade em ataques com Camisão comum
    const { sheetInput: lightProfInput } = makeSheetAndInput({
      feats: ["improved-initiative", FEAT_ARMOR_PROFICIENCY_LIGHT],
    });
    const profChain = computeCompanionEquipmentEffects(lightProfInput, chainShirt.entry, "instance");
    expect(profChain.proficiency.proficientWithCurrentBarding).toBe(true);
    expect(profChain.attackRollPenalty).toBe(0);
    expect(profChain.initiativePenalty).toBe(0);
    expect(profChain.effectiveArmorCheckPenalty).toBe(-2); // perícias de movimento continuam sofrendo ACP −2
    expect(profChain.attacks.find((a) => a.id === "claw-left")?.effectiveAttackBonus).toBe(8);

    // Peitoral de Mithral (efetivo leve, proficiência conservadora média):
    // com apenas Usar Armadura (leve), preserva deslocamento 50 e Evasão, mas mantém −1 nos ataques
    const lightWithMithralBp = computeCompanionEquipmentEffects(
      lightProfInput,
      mithralBp.entry,
      "instance",
    );
    expect(lightWithMithralBp.effectiveSpeed).toBe(50);
    expect(lightWithMithralBp.evasionActive).toBe(true);
    expect(lightWithMithralBp.proficiency.proficientWithCurrentBarding).toBe(false);
    expect(lightWithMithralBp.attackRollPenalty).toBe(-1);
    expect(lightWithMithralBp.ac.totalAc).toBe(28); // 10 + 5 arm + 5 DES + 8 AN

    // Com Usar Armadura (leve) + (média), zera também o −1 do Peitoral de Mithral
    const { sheetInput: medProfInput } = makeSheetAndInput({
      feats: ["improved-initiative", FEAT_ARMOR_PROFICIENCY_LIGHT, FEAT_ARMOR_PROFICIENCY_MEDIUM],
    });
    const medWithMithralBp = computeCompanionEquipmentEffects(
      medProfInput,
      mithralBp.entry,
      "instance",
    );
    expect(medWithMithralBp.proficiency.proficientWithCurrentBarding).toBe(true);
    expect(medWithMithralBp.attackRollPenalty).toBe(0);

    // Pré-requisito inválido: listar `armor-proficiency-medium` ou `heavy` SEM `light` não concede proficiência
    const invalidPrereq = evaluateCompanionArmorProficiency({
      totalHd: 6,
      feats: [FEAT_ARMOR_PROFICIENCY_MEDIUM, FEAT_ARMOR_PROFICIENCY_HEAVY],
      barding: mithralBp.entry,
    });
    expect(invalidPrereq.proficientWithCurrentBarding).toBe(false);
    expect(invalidPrereq.invalidPrerequisiteFeats).toContain(FEAT_ARMOR_PROFICIENCY_MEDIUM);
    expect(invalidPrereq.invalidPrerequisiteFeats).toContain(FEAT_ARMOR_PROFICIENCY_HEAVY);
    expect(invalidPrereq.attackRollPenalty).toBe(-1);

    // Nenhuma presunção de proficiência por ser animal (mesmo Cão de Montaria sem talento e sem flag warTrained)
    const dogNoProf = evaluateCompanionArmorProficiency({
      totalHd: 4,
      feats: ["alertness"],
      barding: chainShirt.entry,
    });
    expect(dogNoProf.proficientWithCurrentBarding).toBe(false);
    expect(dogNoProf.attackRollPenalty).toBe(-2);

    // Somente marcação explícita e auditada `warTrained: true` concede proficiência sem talento de DV
    const dogWarTrained = evaluateCompanionArmorProficiency({
      totalHd: 4,
      feats: ["alertness"],
      barding: chainShirt.entry,
      warTrained: true,
    });
    expect(dogWarTrained.proficientWithCurrentBarding).toBe(true);
    expect(dogWarTrained.attackRollPenalty).toBe(0);
  });

  test("10. Barda média e pesada no Fleshraker reduzem deslocamento (50→35 pés), desativam Evasão e ajustam corrida; Pele de Árvore acumula por tipo", () => {
    const breastplate = composeCompanionBarding({ baseArmorId: "breastplate", size: "medium" });
    const fullPlate = composeCompanionBarding({ baseArmorId: "full-plate", size: "medium" });
    expect(breastplate.ok && fullPlate.ok).toBe(true);
    if (!breastplate.ok || !fullPlate.ok) return;

    const { sheetInput } = makeSheetAndInput(undefined, {
      externalNaturalArmorEnhancement: 3, // ex.: Pele de Árvore compartilhada (+3 melhoria em armadura natural)
    });

    const withBp = computeCompanionEquipmentEffects(sheetInput, breastplate.entry, "instance");
    expect(withBp.ac.armorBonus).toBe(5);
    expect(withBp.ac.naturalArmor).toBe(8);
    expect(withBp.ac.naturalArmorEnhancement).toBe(3);
    expect(withBp.ac.dexApplied).toBe(3);
    expect(withBp.ac.totalAc).toBe(29); // 10 + 5 arm + 3 DES + 8 AN + 3 melhoria AN
    expect(withBp.ac.touchAc).toBe(13); // 10 + 3 DES
    expect(withBp.ac.flatFootedAc).toBe(26); // 10 + 5 arm + 8 AN + 3 melhoria AN
    expect(withBp.effectiveSpeed).toBe(35); // PHB p. 111: 50 pés -> 35 pés
    expect(withBp.runMultiplier).toBe(4);
    expect(withBp.evasionActive).toBe(false);
    expect(withBp.attackRollPenalty).toBe(-4);
    expect(withBp.sleepFatigueRisk).toBe(true);

    const withFp = computeCompanionEquipmentEffects(sheetInput, fullPlate.entry, "instance");
    expect(withFp.ac.dexApplied).toBe(1);
    expect(withFp.ac.totalAc).toBe(30); // 10 + 8 arm + 1 DES + 8 AN + 3 melhoria AN
    expect(withFp.ac.touchAc).toBe(11);
    expect(withFp.effectiveSpeed).toBe(35);
    expect(withFp.runMultiplier).toBe(3); // armadura pesada corre ×3
    expect(withFp.evasionActive).toBe(false);
    expect(withFp.attackRollPenalty).toBe(-6);
    expect(withFp.attacks.find((a) => a.id === "claw-left")?.effectiveAttackBonus).toBe(2); // +8 - 6
  });

  test("11. Capacidade de carga (bípede vs quadrúpede), conciliação carga vs armadura sem acumular, sobrecarga e bloqueio de voo em aves", () => {
    // Fleshraker (Médio bípede, FOR 18): 100 / 200 / 300 lb
    const fleshrakerCap = computeCompanionCarryingCapacity(18, "medium", "biped");
    expect(fleshrakerCap.lightMaxLb).toBe(100);
    expect(fleshrakerCap.mediumMaxLb).toBe(200);
    expect(fleshrakerCap.heavyMaxLb).toBe(300);

    // Cão de Montaria (Médio quadrúpede, FOR 15): 66×1,5=99 / 133×1,5=199,5 / 200×1,5=300 lb
    const dogCap = computeCompanionCarryingCapacity(15, "medium", "quadruped");
    expect(dogCap.lightMaxLb).toBe(99);
    expect(dogCap.mediumMaxLb).toBe(199.5);
    expect(dogCap.heavyMaxLb).toBe(300);

    // Elefante (Enorme quadrúpede, FOR 30): Força excepcional (20 × 4) × 6 = 133×24 / 266×24 / 400×24
    const elephantCap = computeCompanionCarryingCapacity(30, "huge", "quadruped");
    expect(elephantCap.heavyMaxLb).toBe(9_600);

    // Reconciliação Armadura + Carga (PHB p. 139–140): Fleshraker de Couro (15 lb, ACP 0, DES máx +6) + 105 lb extras = 120 lb (carga média)
    const leather = composeCompanionBarding({ baseArmorId: "leather", size: "medium" });
    expect(leather.ok).toBe(true);
    const { sheetInput: medLoadInput } = makeSheetAndInput(undefined, {
      additionalCarriedWeightLb: 105,
    });
    const medLoadEffects = computeCompanionEquipmentEffects(
      medLoadInput,
      leather.ok ? leather.entry : null,
      "instance",
    );
    expect(medLoadEffects.encumbrance.loadCategory).toBe("medium");
    expect(medLoadEffects.effectiveMaxDex).toBe(3); // pior entre +6 e +3
    expect(medLoadEffects.effectiveArmorCheckPenalty).toBe(-3); // pior entre 0 e −3
    expect(medLoadEffects.attackRollPenalty).toBe(0); // carga não penaliza jogadas de ataque; Couro tem ACP 0
    expect(medLoadEffects.effectiveSpeed).toBe(35);
    expect(medLoadEffects.ac.totalAc).toBe(23); // 10 + 2 arm + 3 DES + 8 AN

    // Sobrecarga (> 300 lb): perde DES na CA, velocidade 5 pés, corrida ×0
    const { sheetInput: overloadedInput } = makeSheetAndInput(undefined, {
      additionalCarriedWeightLb: 320,
    });
    const overloadedEffects = computeCompanionEquipmentEffects(overloadedInput, null, "none");
    expect(overloadedEffects.encumbrance.loadCategory).toBe("overloaded");
    expect(overloadedEffects.ac.dexApplied).toBe(0);
    expect(overloadedEffects.effectiveSpeed).toBe(5);
    expect(overloadedEffects.runMultiplier).toBe(0);

    // Tabela de deslocamento reduzido PHB (20→15, 30→20, 40→30, 50→35, 60→40)
    expect(computeReducedEncumberedSpeed(20)).toBe(15);
    expect(computeReducedEncumberedSpeed(30)).toBe(20);
    expect(computeReducedEncumberedSpeed(40)).toBe(30);
    expect(computeReducedEncumberedSpeed(50)).toBe(35);
    expect(computeReducedEncumberedSpeed(60)).toBe(40);

    // Criatura alada (Águia Pequena, voo 80 pés): barda leve leve mantém voo; barda média zera voo (PHB p. 111)
    const owner = makeSyntheticSummit({ druidLevel: 4, warshaperLevel: 0 });
    const eagleRecord = makeDinoRecord({
      id: "comp-eagle-1",
      name: "Águia",
      speciesId: "eagle",
      miniId: "eagle",
      feats: [],
    });
    const eagleSheet = computeAnimalCompanionSheet(owner, eagleRecord);
    const eagleInput = buildCompanionEquipmentSheetInput(eagleSheet, eagleRecord);
    const smallLeather = composeCompanionBarding({ baseArmorId: "leather", size: "small" });
    const smallBreastplate = composeCompanionBarding({ baseArmorId: "breastplate", size: "small" });
    expect(smallLeather.ok && smallBreastplate.ok).toBe(true);

    const eagleLight = computeCompanionEquipmentEffects(
      eagleInput,
      smallLeather.ok ? smallLeather.entry : null,
      "instance",
    );
    expect(eagleLight.effectiveFlySpeed).toBe(80);

    const eagleMed = computeCompanionEquipmentEffects(
      eagleInput,
      smallBreastplate.ok ? smallBreastplate.entry : null,
      "instance",
    );
    expect(eagleMed.effectiveFlySpeed).toBe(0);
    expect(eagleMed.flightBlockedReasonPt).toContain("voar");
  });
});

describe("Fatia A — Projeção de Comparação, Inventário Isolado, Compra/Venda com Saldo do Dono e Legado", () => {
  test("12. Projeção antes/depois (verde/vermelho) mostra ganhos/perdas exatos e saldo do dono", () => {
    const { sheetInput } = makeSheetAndInput();
    const chain = composeCompanionBarding({ baseArmorId: "chain-shirt", size: "medium" });
    const mithralChain = composeCompanionBarding({
      baseArmorId: "chain-shirt",
      size: "medium",
      materialId: "mithral",
    });
    expect(chain.ok && mithralChain.ok).toBe(true);
    if (!chain.ok || !mithralChain.ok) return;

    const cmpChain = projectCompanionBardingComparison({
      sheetInput,
      currentBarding: null,
      candidateBarding: chain.entry,
      ownerCopperBefore: 50_000, // 500 PO
    });
    expect(cmpChain.metrics.find((m) => m.id === "ac")).toMatchObject({
      from: 23,
      to: 26,
      delta: 3,
      sentiment: "gain",
    });
    expect(cmpChain.metrics.find((m) => m.id === "touch-ac")).toMatchObject({
      from: 15,
      to: 14,
      delta: -1,
      sentiment: "loss",
    });
    expect(cmpChain.metrics.find((m) => m.id === "attack-penalty")).toMatchObject({
      from: 0,
      to: -2,
      delta: -2,
      sentiment: "loss",
    });
    expect(cmpChain.ownerCopperBefore).toBe(50_000);
    expect(cmpChain.ownerCopperAfter).toBe(30_000); // 500 PO - 200 PO = 300 PO

    const cmpMithral = projectCompanionBardingComparison({
      sheetInput,
      currentBarding: null,
      candidateBarding: mithralChain.entry,
      ownerCopperBefore: 200_000, // 2.000 PO
    });
    expect(cmpMithral.metrics.find((m) => m.id === "ac")?.sentiment).toBe("gain");
    expect(cmpMithral.metrics.find((m) => m.id === "touch-ac")?.sentiment).toBe("neutral");
    expect(cmpMithral.metrics.find((m) => m.id === "attack-penalty")?.sentiment).toBe("neutral");
    expect(cmpMithral.ownerCopperAfter).toBe(80_000); // 2.000 PO - 1.200 PO = 800 PO
  });

  test("13. Compra com dinheiro do dono, idempotência, equip/swap/unequip, revenda 50% e isolamento de instâncias", () => {
    const { record, sheet, sheetInput } = makeSheetAndInput();
    const ownerInstanceIds = new Set(["owner_inst_staff_1", "owner_inst_armor_1"]);
    const now = "2026-12-27T20:10:00.000Z";
    let ownerCopper = 200_000; // 2.000 PO

    // Cotação recusa quando dono não tem saldo
    const poorQuote = quoteCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "chain-shirt", materialId: "mithral" },
      ownerCopper: 50_000,
    });
    expect(poorQuote.ok).toBe(false);
    if (!poorQuote.ok) expect(poorQuote.blocker.code).toBe("INSUFFICIENT_OWNER_FUNDS");

    // Compra de Mithral Chain Shirt (1.200 PO) — por padrão vai para a mochila sem equipar automaticamente
    const bought = applyCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "chain-shirt", materialId: "mithral" },
      ownerCopper,
      newInstanceId: "comp_item_mithral_1",
      ledgerEntryId: "led_buy_1",
      nowIso: now,
      idempotencyKey: "idem-buy-1",
      ownerInstanceIds,
    });
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    expect(bought.replayed).toBe(false);
    expect(bought.ownerCopperAfter).toBe(80_000);
    expect(bought.state.instances).toHaveLength(1);
    expect(bought.state.equippedSlots.armor).toBeUndefined();
    ownerCopper = bought.ownerCopperAfter;

    // Retry idempotente com a mesma chave não debita novamente nem duplica item
    const replayed = applyCompanionBardingPurchase({
      companion: { ...record, equipment: bought.state },
      sheetInput,
      bardingRequest: { baseArmorId: "chain-shirt", materialId: "mithral" },
      ownerCopper,
      newInstanceId: "comp_item_mithral_dup",
      ledgerEntryId: "led_buy_1_dup",
      nowIso: now,
      idempotencyKey: "idem-buy-1",
      ownerInstanceIds,
    });
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.replayed).toBe(true);
      expect(replayed.ownerCopperAfter).toBe(80_000);
      expect(replayed.state.instances).toHaveLength(1);
    }

    // Colisão de instanceId com o inventário do dono é bloqueada
    const collisionBuy = applyCompanionBardingPurchase({
      companion: { ...record, equipment: bought.state },
      sheetInput,
      bardingRequest: { baseArmorId: "leather" },
      ownerCopper,
      newInstanceId: "owner_inst_armor_1",
      ledgerEntryId: "led_buy_collision",
      nowIso: now,
      ownerInstanceIds,
    });
    expect(collisionBuy.ok).toBe(false);
    if (!collisionBuy.ok) {
      expect(collisionBuy.blocker.code).toBe("INSTANCE_ALREADY_OWNED_BY_OWNER");
    }

    // Equipar instância comprada reflete CA 27 na ficha do companheiro
    const equipped = equipCompanionInstance({
      companion: { ...record, equipment: bought.state },
      instanceId: "comp_item_mithral_1",
      nowIso: now,
      ledgerEntryId: "led_equip_1",
    });
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;
    expect(equipped.state.equippedSlots.armor).toBe("comp_item_mithral_1");

    const sheetEffects = computeCompanionEquipmentEffectsForSheet(sheet, {
      ...record,
      equipment: equipped.state,
    });
    expect(sheetEffects.bardingSource).toBe("instance");
    expect(sheetEffects.ac.totalAc).toBe(27);

    // Comprar segunda barda (Couro 20 PO) e trocar: desloca Mithral de volta à mochila sem duplicar
    const boughtLeather = applyCompanionBardingPurchase({
      companion: { ...record, equipment: equipped.state },
      sheetInput,
      bardingRequest: { baseArmorId: "leather" },
      ownerCopper,
      newInstanceId: "comp_item_leather_2",
      ledgerEntryId: "led_buy_2",
      nowIso: now,
      ownerInstanceIds,
    });
    expect(boughtLeather.ok).toBe(true);
    if (!boughtLeather.ok) return;
    ownerCopper = boughtLeather.ownerCopperAfter; // 80.000 - 2.000 = 78.000

    const swapped = equipCompanionInstance({
      companion: { ...record, equipment: boughtLeather.state },
      instanceId: "comp_item_leather_2",
      nowIso: now,
      ledgerEntryId: "led_equip_2",
    });
    expect(swapped.ok).toBe(true);
    if (!swapped.ok) return;
    expect(swapped.displacedInstanceId).toBe("comp_item_mithral_1");
    expect(swapped.state.instances).toHaveLength(2);
    expect(
      validateCompanionInventoryIsolation({
        companionId: record.id,
        state: swapped.state,
        ownerInstanceIds,
      }).ok,
    ).toBe(true);

    // Desequipar envia de volta à mochila
    const unequipped = unequipCompanionSlot({
      companion: { ...record, equipment: swapped.state },
      nowIso: now,
      ledgerEntryId: "led_unequip_1",
    });
    expect(unequipped.ok).toBe(true);
    if (!unequipped.ok) return;
    expect(unequipped.state.equippedSlots.armor).toBeUndefined();

    // Venda devolve exatamente 50% (600 PO = 60.000 PC) para o saldo do DONO e remove a instância
    const saleQuote = quoteCompanionItemSale({
      companion: { ...record, equipment: unequipped.state },
      instanceId: "comp_item_mithral_1",
      ownerCopper,
    });
    expect(saleQuote.ok).toBe(true);
    if (saleQuote.ok) {
      expect(saleQuote.refundCp).toBe(60_000);
      expect(saleQuote.ownerCopperAfter).toBe(138_000);
    }

    const sold = applyCompanionItemSale({
      companion: { ...record, equipment: unequipped.state },
      instanceId: "comp_item_mithral_1",
      ownerCopper,
      ledgerEntryId: "led_sell_1",
      nowIso: now,
      idempotencyKey: "idem-sell-1",
    });
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.ownerCopperAfter).toBe(138_000);
    expect(sold.state.instances.map((i) => i.instanceId)).toEqual(["comp_item_leather_2"]);

    // Replay idempotente da venda não reembolsa novamente (evita duplicação de PO)
    const sellReplay = applyCompanionItemSale({
      companion: { ...record, equipment: sold.state },
      instanceId: "comp_item_mithral_1",
      ownerCopper: sold.ownerCopperAfter,
      ledgerEntryId: "led_sell_1_dup",
      nowIso: now,
      idempotencyKey: "idem-sell-1",
    });
    expect(sellReplay.ok).toBe(true);
    if (sellReplay.ok) {
      expect(sellReplay.replayed).toBe(true);
      expect(sellReplay.refundCp).toBe(0);
      expect(sellReplay.ownerCopperAfter).toBe(138_000);
    }

    // Equipar e vender diretamente a segunda barda limpa o slot automaticamente e credita 50% (10 PO)
    const eqLeather = equipCompanionInstance({
      companion: { ...record, equipment: sold.state },
      instanceId: "comp_item_leather_2",
      nowIso: now,
      ledgerEntryId: "led_equip_3",
    });
    expect(eqLeather.ok).toBe(true);
    if (!eqLeather.ok) return;
    const soldEquipped = applyCompanionItemSale({
      companion: { ...record, equipment: eqLeather.state },
      instanceId: "comp_item_leather_2",
      ownerCopper: sold.ownerCopperAfter,
      ledgerEntryId: "led_sell_2",
      nowIso: now,
    });
    expect(soldEquipped.ok).toBe(true);
    if (soldEquipped.ok) {
      expect(soldEquipped.refundCp).toBe(1_000); // 50% de 20 PO
      expect(soldEquipped.ownerCopperAfter).toBe(139_000);
      expect(soldEquipped.state.instances).toHaveLength(0);
      expect(soldEquipped.state.equippedSlots.armor).toBeUndefined();
    }
  });

  test("14. Bloqueia combate ativo, companheiro morto/ritual/dispensado, tamanho incompatível, item legado não vendável e hosts não homologados", () => {
    const { record, sheet, sheetInput } = makeSheetAndInput();
    const now = "2026-12-27T20:20:00.000Z";

    // Combate ativo bloqueia compra
    const inCombat = quoteCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "leather" },
      ownerCopper: 100_000,
      inCombat: true,
    });
    expect(inCombat.ok).toBe(false);
    if (!inCombat.ok) expect(inCombat.blocker.code).toBe("IN_ACTIVE_COMBAT");

    // Morto / ritual / dispensado bloqueiam mutação
    for (const [status, expectedCode] of [
      ["dead", "COMPANION_DEAD"],
      ["bonding", "COMPANION_BONDING"],
      ["dismissed", "COMPANION_DISMISSED"],
    ] as const) {
      const res = quoteCompanionBardingPurchase({
        companion: { ...record, status },
        sheetInput,
        bardingRequest: { baseArmorId: "leather" },
        ownerCopper: 100_000,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.blocker.code).toBe(expectedCode);
    }

    // Tamanho errado (barda Grande para Fleshraker Médio) é recusado
    const wrongSize = quoteCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "leather", size: "large" },
      ownerCopper: 100_000,
    });
    expect(wrongSize.ok).toBe(false);
    if (!wrongSize.ok) expect(wrongSize.blocker.code).toBe("SIZE_MISMATCH");

    // Legado `bardingArmorId`: leitura conservadora sem quebrar, sem gerar item vendável nem PO grátis
    const legacyRecord = makeDinoRecord({ bardingArmorId: "leather" });
    const legacyResolved = resolveEffectiveCompanionBarding(legacyRecord);
    expect(legacyResolved.source).toBe("legacy-readonly");
    expect(legacyResolved.barding?.armorBonus).toBe(2);
    expect(legacyResolved.warningsPt.some((w) => w.includes("somente leitura"))).toBe(true);

    const legacyEffects = computeCompanionEquipmentEffectsForSheet(sheet, legacyRecord);
    expect(legacyEffects.ac.totalAc).toBe(25);
    expect(legacyEffects.bardingSource).toBe("legacy-readonly");

    // Legado corrompido/inválido (ex.: escudo ou ID inexistente ou tamanho errado) falha seguro sem lançar exceção
    for (const badLegacy of ["buckler", "nao-existe", "barding--large--leather"]) {
      const badRes = resolveEffectiveCompanionBarding(makeDinoRecord({ bardingArmorId: badLegacy }));
      expect(badRes.barding).toBeNull();
      expect(badRes.source).toBe("none");
      expect(badRes.warningsPt.length).toBeGreaterThan(0);
    }

    // Tentativa de vender instância marcada como legado não vendável é bloqueada
    const leather = composeCompanionBarding({ baseArmorId: "leather", size: "medium" });
    expect(leather.ok).toBe(true);
    if (leather.ok) {
      const legacyState = createEmptyCompanionEquipmentState();
      legacyState.instances.push({
        instanceId: "comp_item_legacy_ro",
        itemId: leather.entry.id,
        slot: "armor",
        companionId: record.id,
        ownerContext: "character",
        spec: leather.entry.spec,
        resolved: leather.entry,
        boundSlot: "armor",
        origin: "legacy-readonly",
        sellable: false,
        purchasePriceCp: 0,
        purchasedAt: now,
        rulesVersion: "srd-3.5-v1",
      });
      legacyState.equippedSlots.armor = "comp_item_legacy_ro";

      const sellLegacy = quoteCompanionItemSale({
        companion: { ...record, equipment: legacyState },
        instanceId: "comp_item_legacy_ro",
        ownerCopper: 10_000,
      });
      expect(sellLegacy.ok).toBe(false);
      if (!sellLegacy.ok) expect(sellLegacy.blocker.code).toBe("INSTANCE_NOT_SELLABLE");
    }

    // Reposição após morte começa vazia (nunca duplica nem restaura itens automaticamente)
    const replacementState = createReplacementCompanionEquipmentState();
    expect(replacementState.instances).toEqual([]);
    expect(replacementState.equippedSlots).toEqual({});

    // Matriz honesta de hosts (Fatias B–D):
    // - global-sheet e gm-mesa: partial (leitura + mutação ligadas ao motor; aguarda QA PG/browser/full)
    // - sandbox/story/arena-online: leitura ativa, mutação fail-closed
    // - mcp: fail-closed total
    expect(COMPANION_EQUIPMENT_HOST_SUPPORT["global-sheet"].status).toBe("partial");
    expect(COMPANION_EQUIPMENT_HOST_SUPPORT["gm-mesa"].status).toBe("partial");
    expect(evaluateCompanionEquipmentHostGate("global-sheet", "mutate").ok).toBe(true);
    expect(evaluateCompanionEquipmentHostGate("gm-mesa", "mutate").ok).toBe(true);
    for (const readOnlyHost of [
      "arena-local-sandbox",
      "story-solo",
      "story-coop",
      "arena-online",
    ] as const satisfies readonly CompanionEquipmentHostId[]) {
      expect(evaluateCompanionEquipmentHostGate(readOnlyHost, "read").ok).toBe(true);
      expect(evaluateCompanionEquipmentHostGate(readOnlyHost, "mutate").ok).toBe(false);
    }
    expect(evaluateCompanionEquipmentHostGate("mcp", "read").ok).toBe(false);
    expect(evaluateCompanionEquipmentHostGate("mcp", "mutate").ok).toBe(false);

    // Host explicitamente bloqueado em tabela injetada falha fechado na cotação
    const lockedTable: Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry> = {
      ...COMPANION_EQUIPMENT_HOST_SUPPORT,
      "global-sheet": {
        ...COMPANION_EQUIPMENT_HOST_SUPPORT["global-sheet"],
        readSupported: false,
        mutationSupported: false,
        status: "planned-not-integrated",
      },
    };
    const hostBlockedQuote = quoteCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "leather" },
      ownerCopper: 10_000,
      host: "global-sheet",
      hostSupportTable: lockedTable,
    });
    expect(hostBlockedQuote.ok).toBe(false);
    if (!hostBlockedQuote.ok) expect(hostBlockedQuote.blocker.code).toBe("UNSUPPORTED_HOST");
  });

  test("15. Clone de Arena Local / Sandbox remapeia instanceIds sem vazar nem alterar o estado global", () => {
    const { record, sheetInput } = makeSheetAndInput();
    const now = "2026-12-27T20:25:00.000Z";
    const bought = applyCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "chain-shirt", materialId: "mithral" },
      ownerCopper: 200_000,
      newInstanceId: "comp_item_global_1",
      ledgerEntryId: "led_global_1",
      nowIso: now,
      autoEquip: true,
    });
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    const sandboxClone = cloneCompanionEquipmentForSandbox({
      sourceState: bought.state,
      sandboxCompanionId: "sbx_comp_dino_1",
    });
    const remappedId = sandboxClone.instanceIdMap["comp_item_global_1"]!;
    expect(remappedId.startsWith(SANDBOX_COMPANION_ITEM_PREFIX)).toBe(true);
    expect(sandboxClone.state.equippedSlots.armor).toBe(remappedId);
    expect(sandboxClone.state.instances[0]?.companionId).toBe("sbx_comp_dino_1");
    expect(sandboxClone.state.instances[0]?.origin).toBe("sandbox-clone");

    // Isolamento sandbox passa com allowSandboxIds=true e falha fechado em modo persistente
    expect(
      validateCompanionInventoryIsolation({
        companionId: "sbx_comp_dino_1",
        state: sandboxClone.state,
        allowSandboxIds: true,
      }).ok,
    ).toBe(true);
    expect(
      validateCompanionInventoryIsolation({
        companionId: "sbx_comp_dino_1",
        state: sandboxClone.state,
        allowSandboxIds: false,
      }).ok,
    ).toBe(false);

    // Mutação no clone não toca o estado original
    sandboxClone.state.instances.length = 0;
    expect(bought.state.instances).toHaveLength(1);
    expect(bought.state.equippedSlots.armor).toBe("comp_item_global_1");
  });

  test("16. Precedência instância > legado (sem soma dupla), políticas de loja e auditoria negativa de isolamento", () => {
    const { record, sheet, sheetInput } = makeSheetAndInput({ bardingArmorId: "leather" });
    const now = "2026-12-27T20:30:00.000Z";

    // Políticas de loja: desativada, item bloqueado e teto de preço
    const shopOff = quoteCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "leather" },
      ownerCopper: 100_000,
      policy: { shopEnabled: false },
    });
    expect(shopOff.ok).toBe(false);
    if (!shopOff.ok) expect(shopOff.blocker.code).toBe("SHOP_DISABLED");

    const blockedItem = quoteCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "chain-shirt" },
      ownerCopper: 100_000,
      policy: { blockedItemIds: new Set(["chain-shirt"]) },
    });
    expect(blockedItem.ok).toBe(false);
    if (!blockedItem.ok) expect(blockedItem.blocker.code).toBe("ITEM_BLOCKED_BY_POLICY");

    const overCap = quoteCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "chain-shirt", materialId: "mithral" },
      ownerCopper: 200_000,
      policy: { maxItemPriceCp: 50_000 },
    });
    expect(overCap.ok).toBe(false);
    if (!overCap.ok) expect(overCap.blocker.code).toBe("EXCEEDS_MAX_PRICE_POLICY");

    // Com instância equipada + bardingArmorId legado presente, prevalece APENAS a instância (sem somar +2 com +4!)
    const bought = applyCompanionBardingPurchase({
      companion: record,
      sheetInput,
      bardingRequest: { baseArmorId: "chain-shirt", materialId: "mithral" },
      ownerCopper: 200_000,
      newInstanceId: "comp_item_override_1",
      ledgerEntryId: "led_override_1",
      nowIso: now,
      autoEquip: true,
    });
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    const combinedEffects = computeCompanionEquipmentEffectsForSheet(sheet, {
      ...record,
      bardingArmorId: "leather",
      equipment: bought.state,
    });
    expect(combinedEffects.bardingSource).toBe("instance");
    expect(combinedEffects.ac.armorBonus).toBe(4); // jamais 4 + 2 = 6!
    expect(combinedEffects.ac.totalAc).toBe(27);

    // Auditoria negativa de isolamento: sobreposição dono/companion, duplicata, dessincronia de slot e legado vendável
    const overlapCheck = validateCompanionInventoryIsolation({
      companionId: record.id,
      state: bought.state,
      ownerInstanceIds: new Set(["comp_item_override_1"]),
    });
    expect(overlapCheck.ok).toBe(false);

    const dupState = {
      ...bought.state,
      instances: [...bought.state.instances, { ...bought.state.instances[0]! }],
    };
    expect(
      validateCompanionInventoryIsolation({ companionId: record.id, state: dupState }).ok,
    ).toBe(false);

    const desyncedSlotState = {
      ...bought.state,
      equippedSlots: { armor: "comp_item_missing" },
    };
    expect(
      validateCompanionInventoryIsolation({ companionId: record.id, state: desyncedSlotState }).ok,
    ).toBe(false);

    const tamperedLegacyState = {
      ...bought.state,
      instances: [
        {
          ...bought.state.instances[0]!,
          origin: "legacy-readonly" as const,
          sellable: true,
        },
      ],
    };
    expect(
      validateCompanionInventoryIsolation({
        companionId: record.id,
        state: tamperedLegacyState,
      }).ok,
    ).toBe(false);
  });
});
