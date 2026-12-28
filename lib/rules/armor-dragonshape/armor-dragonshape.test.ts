import { describe, expect, test } from "vitest";
import {
  CompendiumIndexEntrySchema,
  InventoryItemInstanceSchema,
  MagicItemEntrySchema,
} from "@/lib/data/compendium/schema";
import { tokenStatus } from "@/lib/data/srd/catalog";
import { resolveLoadout } from "@/lib/data/srd/items";
import { MONSTERS, getMonster } from "@/lib/data/srd/monsters";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import {
  ALLOWED_DRAGONSHAPE_ANIMATION_CLIPS,
  ARMOR_DRAGONSHAPE_BASE_ARMOR_BONUS,
  ARMOR_DRAGONSHAPE_CASTER_LEVEL,
  ARMOR_DRAGONSHAPE_CHECK_PENALTY,
  ARMOR_DRAGONSHAPE_DEFAULT_SUPPORT,
  ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
  ARMOR_DRAGONSHAPE_ENHANCEMENT_BONUS,
  ARMOR_DRAGONSHAPE_MAX_DEX,
  ARMOR_DRAGONSHAPE_MAX_DURATION_HOURS,
  ARMOR_DRAGONSHAPE_MAX_DURATION_ROUNDS,
  ARMOR_DRAGONSHAPE_MAX_DURATION_SECONDS,
  ARMOR_DRAGONSHAPE_PRICE_CP,
  ARMOR_DRAGONSHAPE_PRICE_GP,
  ARMOR_DRAGONSHAPE_SOURCE_KIND,
  ARMOR_DRAGONSHAPE_SPELL_FAILURE,
  ARMOR_DRAGONSHAPE_TOTAL_ARMOR_BONUS,
  ARMOR_DRAGONSHAPE_USES_PER_DAY,
  ARMOR_DRAGONSHAPE_VARIANTS,
  ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR,
  ARMOR_DRAGONSHAPE_WEIGHT_LB,
  DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY,
  DRAGONSHAPE_CANDIDATES_BY_COLOR,
  DRAGONSHAPE_CANDIDATE_FORMS,
  DRAGONSHAPE_COLORS,
  FORBIDDEN_DRAGONSHAPE_ANIMATION_CLIPS,
  auditDragonshapeBestiaryAlignment,
  buildArmorOfDragonshapeCatalogItem,
  buildArmorOfDragonshapeCompendiumEntry,
  buildArmorOfDragonshapeIndexEntry,
  buildArmorOfDragonshapeInventoryInstance,
  buildArmorOfDragonshapeResolvedSnapshot,
  canPersistDragonshapeActivationInContext,
  canUnequipOrSwapArmorDuringDragonshape,
  computeEffectiveEnergyResistanceWithArmor,
  consumeArmorDailyCharge,
  createDragonshapeAdjudicationPolicy,
  createEmptyDragonshapeChargeLedger,
  evaluateArmorAcInAntimagicField,
  evaluateDragonshapeEquipmentMeldGate,
  evaluateDragonshapeFormEligibility,
  evaluateDragonshapeMultimorphGate,
  evaluateDragonshapeWarshaperPolicy,
  filterDragonshapeFormAbilities,
  formatDragonshapeDurationPt,
  getArmorDailyChargeState,
  getArmorOfDragonshapeVariant,
  isArmorOfDragonshapeItemId,
  isDragonshapeCandidateFormId,
  isDragonshapeColor,
  isDruidLegalDragoncraftArmor,
  listDragonshapeFormsForArmor,
  parseArmorOfDragonshapeItemId,
  planArmorDragonshapeActivation,
  planArmorDragonshapeRevert,
  resetArmorDailyChargesOnLegitimateRest,
  resolveArmorDragonshapeEnergyResistance,
  sanitizeDragonshapeChargeLedger,
  tickArmorDragonshapeDuration,
  transferArmorChargeRecord,
  validateArmorOfDragonshapeInstance,
  type DragonshapeColor,
  type DragonshapeEnergyType,
  type DragonshapePersistenceCapabilities,
} from "./index";

const MONSTERS_BY_ID = new Map(MONSTERS.map((m) => [m.id, m]));

const DURABLE_GM_PERSISTENCE: DragonshapePersistenceCapabilities = {
  context: "gm-campaign",
  persistsInstanceDailyLedger: true,
  hasAuthoritativeGameClock: true,
  hasAuthoritativeRestEpoch: true,
  enforcesRevisionCas: true,
  writesGlobalEconomy: false,
  isIsolatedSandbox: false,
};

function makeSummitSyntheticActor(overrides?: Partial<{
  druidLevel: number;
  characterLevel: number;
  warshaperLevel: number;
  wildShapeUsesRemaining: number;
  isCompanion: boolean;
  hp: number;
  isDead: boolean;
  isIncapacitated: boolean;
  familiarDragonFormIds: string[];
  familiarDragonColors: DragonshapeColor[];
}>) {
  return {
    actorId: "hero-summit-synthetic",
    actorName: "Summit (Sintético)",
    druidLevel: overrides?.druidLevel ?? 8,
    characterLevel: overrides?.characterLevel ?? 13,
    warshaperLevel: overrides?.warshaperLevel ?? 5,
    wildShapeUsesRemaining: overrides?.wildShapeUsesRemaining ?? 3,
    isCompanion: overrides?.isCompanion ?? false,
    hp: overrides?.hp ?? 111,
    isDead: overrides?.isDead ?? false,
    isIncapacitated: overrides?.isIncapacitated ?? false,
    familiarDragonFormIds: overrides?.familiarDragonFormIds,
    familiarDragonColors: overrides?.familiarDragonColors,
  };
}

describe("Armor of Dragonshape — Catálogo e 10 variantes reais (Draconomicon pp. 117–118)", () => {
  test("define exatamente 10 variantes por cor, energia correta, preço 23.165 PO / 2.316.500 PC, peso 25 lb e 7h", () => {
    expect(DRAGONSHAPE_COLORS).toHaveLength(10);
    expect(ARMOR_DRAGONSHAPE_VARIANTS).toHaveLength(10);
    expect(ARMOR_DRAGONSHAPE_PRICE_GP).toBe(23_165);
    expect(ARMOR_DRAGONSHAPE_PRICE_CP).toBe(2_316_500);
    expect(ARMOR_DRAGONSHAPE_WEIGHT_LB).toBe(25);
    expect(ARMOR_DRAGONSHAPE_BASE_ARMOR_BONUS).toBe(3);
    expect(ARMOR_DRAGONSHAPE_ENHANCEMENT_BONUS).toBe(3);
    expect(ARMOR_DRAGONSHAPE_TOTAL_ARMOR_BONUS).toBe(6);
    expect(ARMOR_DRAGONSHAPE_MAX_DEX).toBe(4);
    expect(ARMOR_DRAGONSHAPE_CHECK_PENALTY).toBe(-1);
    expect(ARMOR_DRAGONSHAPE_SPELL_FAILURE).toBe(20);
    expect(ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE).toBe(5);
    expect(ARMOR_DRAGONSHAPE_USES_PER_DAY).toBe(1);
    expect(ARMOR_DRAGONSHAPE_MAX_DURATION_HOURS).toBe(7);
    expect(ARMOR_DRAGONSHAPE_MAX_DURATION_SECONDS).toBe(25_200);
    expect(ARMOR_DRAGONSHAPE_MAX_DURATION_ROUNDS).toBe(4_200);
    expect(ARMOR_DRAGONSHAPE_CASTER_LEVEL).toBe(7);
    expect(ARMOR_DRAGONSHAPE_DEFAULT_SUPPORT).toBe("reference");
    expect(isDruidLegalDragoncraftArmor()).toBe(true);

    const expectedEnergyByColor: Record<DragonshapeColor, DragonshapeEnergyType> = {
      black: "acid",
      copper: "acid",
      green: "acid",
      silver: "cold",
      white: "cold",
      blue: "electricity",
      bronze: "electricity",
      brass: "fire",
      gold: "fire",
      red: "fire",
    };

    for (const color of DRAGONSHAPE_COLORS) {
      const variant = ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR[color];
      expect(variant.itemId).toBe(`armor-dragonshape-${color}`);
      expect(variant.energyType).toBe(expectedEnergyByColor[color]);
      expect(variant.mechanics.isMetal).toBe(false);
      expect(variant.mechanics.inheritsWildProperty).toBe(false);
      expect(variant.mechanics.effectiveArmorCategory).toBe("light");
      expect(variant.mechanics.baseArmorCategory).toBe("medium");
      expect(variant.mechanics.speed30Feet).toBe(30);
      expect(variant.mechanics.speed20Feet).toBe(20);
      expect(isDragonshapeColor(color)).toBe(true);
      expect(isArmorOfDragonshapeItemId(variant.itemId)).toBe(true);
      expect(parseArmorOfDragonshapeItemId(variant.itemId)).toBe(color);
      expect(getArmorOfDragonshapeVariant(color)?.itemId).toBe(variant.itemId);
      expect(getArmorOfDragonshapeVariant(variant.itemId)?.color).toBe(color);
    }

    // Rejeita matching livre / cor inexistente / ID sem variante
    expect(isDragonshapeColor("crimson")).toBe(false);
    expect(isArmorOfDragonshapeItemId("armor-dragonshape")).toBe(false);
    expect(isArmorOfDragonshapeItemId("armor-dragonshape-crimson")).toBe(false);
    expect(parseArmorOfDragonshapeItemId("armor-hide")).toBeNull();
    expect(getArmorOfDragonshapeVariant("Dragão vermelho")).toBeNull();
  });

  test("entradas de compêndio, índice e instância passam nos schemas Zod sem atribuição OGL indevida e com support=reference", () => {
    for (const color of DRAGONSHAPE_COLORS) {
      const compendiumEntry = MagicItemEntrySchema.parse(
        buildArmorOfDragonshapeCompendiumEntry(color),
      );
      expect(compendiumEntry.support).toBe("reference");
      expect(compendiumEntry.editionScope).toBe("dvinte-variant");
      expect(compendiumEntry.source.license).toBe("non-ogl-supplement-mechanics");
      expect(compendiumEntry.source.oglStatus).toBe("mechanics-only-non-ogl");
      expect(compendiumEntry.price).toEqual({ kind: "priced", amountCp: 2_316_500 });
      expect(compendiumEntry.weightLb).toBe(25);
      expect(compendiumEntry.usesPerDay).toBe(1);
      expect(compendiumEntry.casterLevel).toBe(7);

      const indexEntry = CompendiumIndexEntrySchema.parse(
        buildArmorOfDragonshapeIndexEntry(color),
      );
      expect(indexEntry.support).toBe("reference");
      expect(indexEntry.priceCp).toBe(2_316_500);

      const instance = InventoryItemInstanceSchema.parse(
        buildArmorOfDragonshapeInventoryInstance({
          instanceId: `inst-dragonshape-${color}`,
          color,
          origin: "shop",
          boundSlot: "armor",
          paidCp: 2_316_500,
        }),
      );
      expect(instance.charges).toBeUndefined();
      expect(instance.maxCharges).toBeUndefined();
      expect(validateArmorOfDragonshapeInstance(instance).valid).toBe(true);

      const catalogItem = buildArmorOfDragonshapeCatalogItem(color);
      expect(catalogItem.price).toBe(23_165);
      expect(catalogItem.bonuses).toEqual([{ kind: "enhancement", amount: 3 }]);
    }
  });

  test("snapshot resolvido separa base +3 e aprimoramento +3 (total +6 sem dobrar), ACP -1, DES máx +4, ASF 20% e categoria leve", () => {
    const inst = buildArmorOfDragonshapeInventoryInstance({
      instanceId: "inst-red-1",
      color: "red",
      origin: "shop",
      boundSlot: "armor",
      paidCp: ARMOR_DRAGONSHAPE_PRICE_CP,
    });

    // Contrato da instância para pós-Wild/Clasp (evita 6 + 3 = 9 quando adapters.ts encaminha ac/enhancement)
    expect(inst.resolved?.armorStats).toEqual({
      armorBonus: 3,
      maxDex: 4,
      checkPenalty: -1,
      spellFailure: 20,
    });
    expect(inst.resolved?.armorKind).toBe("light");
    expect(inst.resolved?.bonuses).toEqual([
      { target: "ac", bonusType: "enhancement", amount: 3 },
    ]);

    const enhancementBonus = (inst.resolved?.bonuses ?? [])
      .filter((b) => b.target === "ac" && b.bonusType === "enhancement")
      .reduce((sum, b) => sum + b.amount, 0);
    expect((inst.resolved?.armorStats?.armorBonus ?? 0) + enhancementBonus).toBe(6);

    const acNormal = evaluateArmorAcInAntimagicField(ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR.red, {
      inAntimagicField: false,
    });
    expect(acNormal.baseArmorBonus).toBe(3);
    expect(acNormal.magicEnhancementBonus).toBe(3);
    expect(acNormal.totalArmorBonus).toBe(6);

    // Conferência direta com resolveLoadout da main atual (pré-Clasp):
    // base armorStats (+3), ACP (-1), DES máx (+4), ASF (20%) e categoria leve já funcionam;
    // o encaminhamento de `{ target: "ac", bonusType: "enhancement" }` vem na integração de Wild/Clasp (f876adea).
    const loadout = resolveLoadout({
      weaponId: "quarterstaff",
      armorId: inst.itemId,
      shieldId: null,
      inventoryInstances: [inst],
    });

    expect(loadout.armor.armorBonus).toBe(3);
    expect(loadout.armorCheck).toBe(-1); // -3 base com redução -2 dragoncraft (JAMAIS 0 nem -3!)
    expect(loadout.effectiveMaxDex).toBe(4);
    expect(loadout.arcaneSpellFailure).toBe(20);
    expect(loadout.armor.kind).toBe("light");
    // Em main pré-Clasp, adapters.ts ainda omite enhancement com target:"ac" (0); pós-Clasp somará 3 -> 6.
    expect(loadout.armorBonus).toBe(3 + loadout.armorEnhancement);
  });

  test("validateArmorOfDragonshapeInstance bloqueia item forjado, sem cor, com charges destrutivo, Wild injetado ou bônus +3 dobrado", () => {
    const valid = buildArmorOfDragonshapeInventoryInstance({
      instanceId: "inst-gold-1",
      color: "gold",
      origin: "shop",
      boundSlot: "armor",
    });

    expect(validateArmorOfDragonshapeInstance(null).valid).toBe(false);
    expect(validateArmorOfDragonshapeInstance({ ...valid, instanceId: "  " }).valid).toBe(false);
    expect(validateArmorOfDragonshapeInstance({ ...valid, itemId: "armor-dragonshape" }).valid).toBe(false);
    expect(validateArmorOfDragonshapeInstance({ ...valid, identified: false }).valid).toBe(false);
    expect(validateArmorOfDragonshapeInstance({ ...valid, quantity: 2 }).valid).toBe(false);
    expect(validateArmorOfDragonshapeInstance({ ...valid, charges: 1, maxCharges: 1 }).valid).toBe(false);
    expect(
      validateArmorOfDragonshapeInstance({
        ...valid,
        composition: {
          baseId: "armor-hide",
          masterwork: true,
          materialId: "dragonhide",
          enhancement: 3,
          specialAbilityIds: ["ability-prot-wild"],
        },
      }).valid,
    ).toBe(false);

    // Tentativa de dobrar o +3 em armorStats.armorBonus = 6
    expect(
      validateArmorOfDragonshapeInstance({
        ...valid,
        resolved: {
          ...buildArmorOfDragonshapeResolvedSnapshot("gold"),
          armorStats: { armorBonus: 6, maxDex: 4, checkPenalty: -1, spellFailure: 20 },
        },
      }).valid,
    ).toBe(false);

    // Tentativa de adicionar masterwork extra sobre ACP -1
    expect(
      validateArmorOfDragonshapeInstance({
        ...valid,
        resolved: {
          ...buildArmorOfDragonshapeResolvedSnapshot("gold"),
          bonuses: [
            { target: "ac", bonusType: "enhancement", amount: 3 },
            { target: "ac", bonusType: "masterwork", amount: 1 },
          ],
        },
      }).valid,
    ).toBe(false);
  });
});

describe("Allowlist dos 26 dragões Pequenos/Médios e alinhamento com o bestiário/tokens reais", () => {
  test("todos os 26 candidatos existem em MONSTERS com porte/DV/tipo corretos e token único existente", () => {
    expect(DRAGONSHAPE_CANDIDATE_FORMS).toHaveLength(26);

    const audit = auditDragonshapeBestiaryAlignment(MONSTERS, tokenStatus);
    expect(audit.checkedCount).toBe(26);
    expect(audit.errors).toEqual([]);

    // Confirma que a auditoria detectou honestamente a pendência dos 5 overlays phase5 sem asas (sem mutar nada)
    expect(audit.warnings.map((w) => w.formId).sort()).toEqual([
      "black-dragon-young",
      "blue-dragon-young",
      "green-dragon-young",
      "red-dragon-wyrmling",
      "white-dragon-young",
    ]);

    for (const candidate of DRAGONSHAPE_CANDIDATE_FORMS) {
      const monster = getMonster(candidate.formId);
      expect(monster.size).toBe(candidate.size);
      expect(tokenStatus(candidate.formId)).toBe("unique");

      const resolvedToken = resolveMonsterToken(candidate.formId);
      expect(resolvedToken).not.toBeNull();
      expect(resolvedToken?.id).toBe(candidate.tokenId);
      expect(resolvedToken?.url).toBe(candidate.tokenUrl);

      // Clipes proibidos jamais liberados
      expect(candidate.allowedAnimationClips).toEqual(ALLOWED_DRAGONSHAPE_ANIMATION_CLIPS);
      expect(candidate.forbiddenAnimationClips).toEqual(FORBIDDEN_DRAGONSHAPE_ANIMATION_CLIPS);
      expect(candidate.allowedAnimationClips).not.toContain("Dragon_Breath");
      expect(candidate.allowedAnimationClips).not.toContain("Dragon_Tail_Slap");
    }

    // Cada uma das 10 cores tem ao menos 1 candidato <= 8 DV (teto Druida 8)
    for (const color of DRAGONSHAPE_COLORS) {
      const list = DRAGONSHAPE_CANDIDATES_BY_COLOR[color];
      expect(list.length).toBeGreaterThanOrEqual(1);
      expect(list.some((c) => c.hd <= 8)).toBe(true);
    }

    // Rejeita dragões fora de P/M, animais e nomes livres
    expect(isDragonshapeCandidateFormId("red-dragon-young")).toBe(false); // Large
    expect(isDragonshapeCandidateFormId("black-dragon-wyrmling")).toBe(false); // Tiny
    expect(isDragonshapeCandidateFormId("fleshraker")).toBe(false);
    expect(isDragonshapeCandidateFormId("pseudodragon")).toBe(false);
    expect(isDragonshapeCandidateFormId("wyvern")).toBe(false);
    expect(isDragonshapeCandidateFormId("Red Dragon, Wyrmling")).toBe(false);
  });

  test("gates de elegibilidade: FS obrigatória, cor exata, teto DV por nível de Druida (não nível total 13 nem NC 7) e familiaridade", () => {
    const redArmor = buildArmorOfDragonshapeInventoryInstance({
      instanceId: "inst-red-1",
      color: "red",
      origin: "shop",
      boundSlot: "armor",
    });
    const blueArmor = buildArmorOfDragonshapeInventoryInstance({
      instanceId: "inst-blue-1",
      color: "blue",
      origin: "shop",
      boundSlot: "armor",
    });

    // 1) Sem habilidade de classe Forma Selvagem (Druida 0 ou Druida 4) -> bloqueado
    const noWs = evaluateDragonshapeFormEligibility({
      actor: makeSummitSyntheticActor({
        druidLevel: 4,
        characterLevel: 13,
        familiarDragonFormIds: ["red-dragon-wyrmling"],
      }),
      equippedArmorInstance: redArmor,
      formId: "red-dragon-wyrmling",
      monster: getMonster("red-dragon-wyrmling"),
    });
    expect(noWs.eligible).toBe(false);
    expect(noWs.primaryBlocker?.code).toBe("missing-wild-shape-feature");

    // 2) Companheiro animal -> bloqueado
    const companionRes = evaluateDragonshapeFormEligibility({
      actor: makeSummitSyntheticActor({
        isCompanion: true,
        familiarDragonFormIds: ["red-dragon-wyrmling"],
      }),
      equippedArmorInstance: redArmor,
      formId: "red-dragon-wyrmling",
      monster: getMonster("red-dragon-wyrmling"),
    });
    expect(companionRes.eligible).toBe(false);
    expect(companionRes.primaryBlocker?.code).toBe("companion-forbidden");

    // 3) Cor errada (armadura azul tentando dragão vermelho) -> bloqueado
    const wrongColor = evaluateDragonshapeFormEligibility({
      actor: makeSummitSyntheticActor({ familiarDragonFormIds: ["red-dragon-wyrmling"] }),
      equippedArmorInstance: blueArmor,
      formId: "red-dragon-wyrmling",
      monster: getMonster("red-dragon-wyrmling"),
    });
    expect(wrongColor.eligible).toBe(false);
    expect(wrongColor.primaryBlocker?.code).toBe("color-mismatch");

    // 4) Teto DV conservador: Druida 8 / Metamorfo 5 (nível total 13)
    //    blue-dragon-wyrmling (6 DV) -> permitido se familiar
    //    blue-dragon-very-young (9 DV) -> BLOQUEADO (9 > 8 DV do Druida, não usa 13!)
    const blue6Ok = evaluateDragonshapeFormEligibility({
      actor: makeSummitSyntheticActor({
        druidLevel: 8,
        characterLevel: 13,
        familiarDragonColors: ["blue"],
      }),
      equippedArmorInstance: blueArmor,
      formId: "blue-dragon-wyrmling",
      monster: getMonster("blue-dragon-wyrmling"),
    });
    expect(blue6Ok.eligible).toBe(true);
    expect(blue6Ok.maxAllowedHd).toBe(8);

    const blue9Blocked = evaluateDragonshapeFormEligibility({
      actor: makeSummitSyntheticActor({
        druidLevel: 8,
        characterLevel: 13,
        familiarDragonColors: ["blue"],
      }),
      equippedArmorInstance: blueArmor,
      formId: "blue-dragon-very-young",
      monster: getMonster("blue-dragon-very-young"),
    });
    expect(blue9Blocked.eligible).toBe(false);
    expect(blue9Blocked.primaryBlocker?.code).toBe("hit-dice-exceeded");
    expect(blue9Blocked.maxAllowedHd).toBe(8);

    // Prova que NÃO usa NC 7 da armadura: gold-dragon-wyrmling (8 DV) passa em Druida 8!
    const goldArmor = buildArmorOfDragonshapeInventoryInstance({
      instanceId: "inst-gold-1",
      color: "gold",
      origin: "shop",
      boundSlot: "armor",
    });
    const gold8Ok = evaluateDragonshapeFormEligibility({
      actor: makeSummitSyntheticActor({
        druidLevel: 8,
        characterLevel: 13,
        familiarDragonFormIds: ["gold-dragon-wyrmling"],
      }),
      equippedArmorInstance: goldArmor,
      formId: "gold-dragon-wyrmling",
      monster: getMonster("gold-dragon-wyrmling"),
    });
    expect(gold8Ok.eligible).toBe(true);

    // 5) Familiaridade obrigatória no padrão conservador
    const unfamiliar = evaluateDragonshapeFormEligibility({
      actor: makeSummitSyntheticActor({ druidLevel: 8, characterLevel: 13 }),
      equippedArmorInstance: redArmor,
      formId: "red-dragon-wyrmling",
      monster: getMonster("red-dragon-wyrmling"),
    });
    expect(unfamiliar.eligible).toBe(false);
    expect(unfamiliar.primaryBlocker?.code).toBe("unfamiliar-dragon-form");

    // 6) Adjudicação explícita do Mestre libera familiaridade / teto DV com trilha auditável
    const gmPolicy = createDragonshapeAdjudicationPolicy({
      hitDiceCapMode: "character-hd",
      familiarityMode: "exempt-same-color",
      adjudicationRecordId: "adj-mesa-01",
    });
    const listedBlue = listDragonshapeFormsForArmor({
      actor: makeSummitSyntheticActor({ druidLevel: 8, characterLevel: 13 }),
      equippedArmorInstance: blueArmor,
      monstersById: MONSTERS_BY_ID,
      policy: gmPolicy,
    });
    expect(listedBlue.armorColor).toBe("blue");
    expect(listedBlue.eligibleForms.map((f) => f.formId)).toEqual([
      "blue-dragon-wyrmling",
      "blue-dragon-very-young",
      "blue-dragon-young",
    ]);
    expect(listedBlue.blockedForms).toHaveLength(0);
    expect(listedBlue.eligibleForms[0]?.adjudicationNotesPt.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Ex/Su/Sp, Meld, Metamorfo de Guerra e Multiforme", () => {
  test("NENHUM dos 26 dragões recebe sopro, talento Dragon Wild Shape, magias, Su, Sp ou Ex SQ", () => {
    for (const candidate of DRAGONSHAPE_CANDIDATE_FORMS) {
      const monster = getMonster(candidate.formId);
      const filtered = filterDragonshapeFormAbilities(monster);

      expect(filtered.grantedSpecs).toEqual([]);
      expect(filtered.grantsBreathWeapon).toBe(false);
      expect(filtered.grantsDragonWildShapeFeat).toBe(false);
      expect(filtered.grantsDragonSpellcasting).toBe(false);
      expect(filtered.grantsRacialImmunities).toBe(false);
      expect(filtered.grantsRacialVulnerabilities).toBe(false);
      expect(filtered.excludedEntries.some((e) => e.id === "dragon-wild-shape-feat")).toBe(true);
      expect(filtered.excludedEntries.some((e) => e.id === "breath-weapon" || e.category === "supernatural")).toBe(true);
    }

    // Conferência específica em forma com overlay phase5 (red-dragon-wyrmling tem breath-weapon + imunidade fogo + vulnerabilidade frio)
    const redFilter = filterDragonshapeFormAbilities(getMonster("red-dragon-wyrmling"));
    expect(redFilter.grantedSpecs).toEqual([]);
    expect(redFilter.excludedEntries.some((e) => e.id === "red-wyrmling-breath")).toBe(true);
    expect(redFilter.excludedEntries.some((e) => e.id === "monster-damage-immunities")).toBe(true);
    expect(redFilter.excludedEntries.some((e) => e.id === "monster-damage-vulnerabilities")).toBe(true);
  });

  test("Multiforme bloqueado por padrão; sob adjudicação estrita jamais troca cor, renova 7h ou cura", () => {
    const warshaperDefault = evaluateDragonshapeWarshaperPolicy(5);
    expect(warshaperDefault.morphicBodyStrBonus).toBe(4);
    expect(warshaperDefault.morphicBodyConBonus).toBe(4);
    expect(warshaperDefault.morphicBodyHpBonusPerHd).toBe(2);
    expect(warshaperDefault.morphicReachBonusFeet).toBe(5);
    expect(warshaperDefault.morphicFastHealing).toBe(2);
    expect(warshaperDefault.allowsMultimorphSwap).toBe(false);

    // Companheiro nunca herda Metamorfo de Guerra
    const companionWs = evaluateDragonshapeWarshaperPolicy(5, { isCompanion: true });
    expect(companionWs.morphicBodyStrBonus).toBe(0);
    expect(companionWs.allowsMorphicWeapons).toBe(false);

    const greenArmor = buildArmorOfDragonshapeInventoryInstance({
      instanceId: "inst-green-1",
      color: "green",
      origin: "shop",
      boundSlot: "armor",
    });

    const activation = planArmorDragonshapeActivation({
      actor: makeSummitSyntheticActor({
        wildShapeUsesRemaining: 0,
        familiarDragonColors: ["green"],
      }),
      equippedArmorInstance: greenArmor,
      formId: "green-dragon-wyrmling",
      monster: getMonster("green-dragon-wyrmling"),
      ledger: createEmptyDragonshapeChargeLedger(),
      clock: { restEpoch: 1, day: 1, elapsedSeconds: 100 },
      persistence: DURABLE_GM_PERSISTENCE,
      hasValidSpace: true,
      activationId: "act-green-1",
      idempotencyKey: "cmd-green-1",
    });
    expect(activation.ok).toBe(true);
    if (!activation.ok) return;

    // Avança 3 horas (10.800 s -> restam 14.400 s = 4h)
    const ticked = tickArmorDragonshapeDuration(activation.activeState, 3 * 3600);
    expect(ticked.next?.remainingDurationSeconds).toBe(14_400);

    // 1) Padrão conservador bloqueia Multiforme
    const blockedSwap = planArmorDragonshapeActivation({
      actor: {
        ...makeSummitSyntheticActor({ wildShapeUsesRemaining: 0, familiarDragonColors: ["green"] }),
        activeDragonshape: ticked.next,
      },
      equippedArmorInstance: greenArmor,
      formId: "green-dragon-very-young",
      monster: getMonster("green-dragon-very-young"),
      ledger: activation.nextLedger,
      clock: { restEpoch: 1, day: 1, elapsedSeconds: 10_900 },
      persistence: DURABLE_GM_PERSISTENCE,
      hasValidSpace: true,
      activationId: "act-green-swap",
      idempotencyKey: "cmd-green-swap",
      isMultimorphSwap: true,
    });
    expect(blockedSwap.ok).toBe(false);
    if (!blockedSwap.ok) {
      expect(blockedSwap.primaryBlocker.code).toBe("multimorph-blocked");
    }

    // 2) Sob adjudicação explícita: mesma cor permitida preservando 14.400 s, sem cura e sem nova carga
    const allowMultimorphPolicy = createDragonshapeAdjudicationPolicy({
      multimorphPolicy: "same-color-small-medium-only",
      initialHealPolicy: "wild-shape-rest-heal",
    });
    const allowedSwap = planArmorDragonshapeActivation({
      actor: {
        ...makeSummitSyntheticActor({ wildShapeUsesRemaining: 0, familiarDragonColors: ["green"] }),
        activeDragonshape: ticked.next,
      },
      equippedArmorInstance: greenArmor,
      formId: "green-dragon-very-young",
      monster: getMonster("green-dragon-very-young"),
      ledger: activation.nextLedger,
      clock: { restEpoch: 1, day: 1, elapsedSeconds: 10_900 },
      persistence: DURABLE_GM_PERSISTENCE,
      hasValidSpace: true,
      activationId: "act-green-swap-2",
      idempotencyKey: "cmd-green-swap-2",
      isMultimorphSwap: true,
      policy: allowMultimorphPolicy,
    });
    expect(allowedSwap.ok).toBe(true);
    if (allowedSwap.ok) {
      expect(allowedSwap.activeState.formId).toBe("green-dragon-very-young");
      expect(allowedSwap.activeState.remainingDurationSeconds).toBe(14_400); // NÃO renova para 25.200!
      expect(allowedSwap.activeState.activationId).toBe("act-green-1");
      expect(allowedSwap.activeState.formRevision).toBe(2);
      expect(allowedSwap.applyInitialHeal).toBe(false); // JAMAIS cura de novo!
      expect(allowedSwap.consumesArmorDailyCharge).toBe(false);
      expect(allowedSwap.consumesWildShapeUse).toBe(false);
    }

    // 3) Mesmo com adjudicação, Multiforme JAMAIS troca de cor
    const crossColorGate = evaluateDragonshapeMultimorphGate({
      active: ticked.next,
      targetCandidate: DRAGONSHAPE_CANDIDATES_BY_COLOR.red[0]!,
      warshaperLevel: 5,
      policy: allowMultimorphPolicy,
    });
    expect(crossColorGate.allowed).toBe(false);
  });

  test("meld gate preserva separação de Wild/Clasp e bloqueia troca/remoção de armadura transformado", () => {
    const meldDefault = evaluateDragonshapeEquipmentMeldGate(DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY);
    expect(meldDefault.armorItselfMelds).toBe(true);
    expect(meldDefault.armorItselfInheritsWild).toBe(false);
    expect(meldDefault.canAttachWildingClaspToArmorSlot).toBe(false);
    expect(meldDefault.canRemoveOrSwapArmorWhileTransformed).toBe(false);
    expect(meldDefault.preservesCompatibleClaspItems).toBe(true);
    expect(meldDefault.armorResistanceActiveWhileMelded).toBe(false);
  });
});

describe("Resistência extraordinária 5 (Ex), Campo Antimagia e não-empilhamento", () => {
  test("ativa vestida (inclusive em AMF), inativa na mochila, suprimida se fundida por padrão e sem empilhar", () => {
    const silverArmor = buildArmorOfDragonshapeInventoryInstance({
      instanceId: "inst-silver-1",
      color: "silver",
      origin: "shop",
      boundSlot: "armor",
    });

    // 1) Vestida normal
    const worn = resolveArmorDragonshapeEnergyResistance({
      equippedArmorInstance: silverArmor,
      isArmorEquippedInArmorSlot: true,
      isArmorMelded: false,
    });
    expect(worn.status).toBe("active");
    expect(worn.energyType).toBe("cold");
    expect(worn.effectiveAmount).toBe(5);
    expect(worn.origin).toBe("extraordinary");
    expect(worn.affectedByAntimagic).toBe(false);
    expect(worn.dispellable).toBe(false);
    expect(worn.appliesToSavingThrows).toBe(false);
    expect(worn.appliesToPhysicalDamage).toBe(false);

    // 2) Dentro de Campo Antimagia (vestida e não fundida): Ex 5 permanece ativa, +3 mágico CA cai para 0 (sobra +3 base)
    const inAmf = resolveArmorDragonshapeEnergyResistance({
      equippedArmorInstance: silverArmor,
      isArmorEquippedInArmorSlot: true,
      isArmorMelded: false,
      inAntimagicField: true,
    });
    expect(inAmf.status).toBe("active");
    expect(inAmf.effectiveAmount).toBe(5);

    const acInAmf = evaluateArmorAcInAntimagicField(ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR.silver, {
      inAntimagicField: true,
    });
    expect(acInAmf.baseArmorBonus).toBe(3);
    expect(acInAmf.magicEnhancementBonus).toBe(0);
    expect(acInAmf.totalArmorBonus).toBe(3);
    expect(acInAmf.magicEnhancementSuppressed).toBe(true);
    expect(acInAmf.extraordinaryResistanceActive).toBe(true);

    // 3) Na mochila (não equipada) -> inativa
    const inBag = resolveArmorDragonshapeEnergyResistance({
      equippedArmorInstance: { ...silverArmor, boundSlot: undefined },
      isArmorEquippedInArmorSlot: false,
    });
    expect(inBag.status).toBe("inactive");
    expect(inBag.effectiveAmount).toBe(0);

    // 4) Fundida em forma dracônica: suprimida por padrão; ativa apenas se Mestre adjudicar explicitamente
    const meldedDefault = resolveArmorDragonshapeEnergyResistance({
      equippedArmorInstance: silverArmor,
      isArmorEquippedInArmorSlot: true,
      isArmorMelded: true,
      activeTransformationSourceKind: ARMOR_DRAGONSHAPE_SOURCE_KIND,
    });
    expect(meldedDefault.status).toBe("suppressed");
    expect(meldedDefault.effectiveAmount).toBe(0);

    const meldedAdjudicated = resolveArmorDragonshapeEnergyResistance({
      equippedArmorInstance: silverArmor,
      isArmorEquippedInArmorSlot: true,
      isArmorMelded: true,
      activeTransformationSourceKind: ARMOR_DRAGONSHAPE_SOURCE_KIND,
      policy: createDragonshapeAdjudicationPolicy({
        meldedArmorResistancePolicy: "remains-active-while-dragonshaped",
      }),
    });
    expect(meldedAdjudicated.status).toBe("active");
    expect(meldedAdjudicated.effectiveAmount).toBe(5);

    // 5) Não empilha com Resist Energy 20 nem com inata 10; não aplica a fogo/físico/hellfire
    const vsColdSpell = computeEffectiveEnergyResistanceWithArmor({
      damageType: "cold",
      spellResistances: [
        { sourceId: "spell:resist-energy", sourceLabelPt: "Resistir a Energia (20)", energyType: "cold", amount: 20 },
      ],
      armorResistance: worn,
    });
    expect(vsColdSpell.effectiveAmount).toBe(20);
    expect(vsColdSpell.stacked).toBe(false);
    expect(vsColdSpell.winningSourceId).toBe("spell:resist-energy");

    const vsColdOnlyArmor = computeEffectiveEnergyResistanceWithArmor({
      damageType: "cold",
      armorResistance: worn,
    });
    expect(vsColdOnlyArmor.effectiveAmount).toBe(5);

    const vsFire = computeEffectiveEnergyResistanceWithArmor({
      damageType: "fire",
      armorResistance: worn,
    });
    expect(vsFire.effectiveAmount).toBe(0);

    const vsSlashing = computeEffectiveEnergyResistanceWithArmor({
      damageType: "slashing",
      armorResistance: worn,
    });
    expect(vsSlashing.effectiveAmount).toBe(0);

    const vsHellfire = computeEffectiveEnergyResistanceWithArmor({
      damageType: "hellfire",
      armorResistance: worn,
    });
    expect(vsHellfire.effectiveAmount).toBe(0);
  });
});

describe("Contrato de carga diária por instância, persistência fail-closed, transferências e retorno", () => {
  test("guard de persistência falha fechado em rotas sem garantias e isola sandbox sem economia global", () => {
    expect(
      canPersistDragonshapeActivationInContext({
        context: "global-sheet",
        persistsInstanceDailyLedger: true,
        hasAuthoritativeGameClock: true,
        hasAuthoritativeRestEpoch: true,
        enforcesRevisionCas: true,
        writesGlobalEconomy: false,
        isIsolatedSandbox: false,
      }).allowed,
    ).toBe(false);

    expect(
      canPersistDragonshapeActivationInContext({
        context: "local-unpersisted",
        persistsInstanceDailyLedger: false,
        hasAuthoritativeGameClock: false,
        hasAuthoritativeRestEpoch: false,
        enforcesRevisionCas: false,
        writesGlobalEconomy: false,
        isIsolatedSandbox: false,
      }).allowed,
    ).toBe(false);

    expect(
      canPersistDragonshapeActivationInContext({
        context: "story-solo",
        persistsInstanceDailyLedger: true,
        hasAuthoritativeGameClock: true,
        hasAuthoritativeRestEpoch: true,
        enforcesRevisionCas: false, // sem CAS!
        writesGlobalEconomy: false,
        isIsolatedSandbox: false,
      }).allowed,
    ).toBe(false);

    expect(
      canPersistDragonshapeActivationInContext({
        context: "arena-sandbox",
        persistsInstanceDailyLedger: true,
        hasAuthoritativeGameClock: true,
        hasAuthoritativeRestEpoch: true,
        enforcesRevisionCas: false,
        writesGlobalEconomy: true, // proibido em sandbox!
        isIsolatedSandbox: true,
      }).allowed,
    ).toBe(false);

    expect(
      canPersistDragonshapeActivationInContext({
        context: "arena-sandbox",
        persistsInstanceDailyLedger: true,
        hasAuthoritativeGameClock: true,
        hasAuthoritativeRestEpoch: true,
        enforcesRevisionCas: false,
        writesGlobalEconomy: false,
        isIsolatedSandbox: true,
      }).allowed,
    ).toBe(true);
  });

  test("ativa com 0 usos normais de FS, não gasta FS, protege contra replay/transferência/reload e só recarrega em descanso legítimo", () => {
    const redArmor = buildArmorOfDragonshapeInventoryInstance({
      instanceId: "inst-red-summit",
      color: "red",
      origin: "shop",
      boundSlot: "armor",
    });

    // 1) Falha espacial ANTES de consumir carga -> carga permanece 1/1
    const noSpace = planArmorDragonshapeActivation({
      actor: makeSummitSyntheticActor({
        wildShapeUsesRemaining: 0,
        familiarDragonFormIds: ["red-dragon-wyrmling"],
      }),
      equippedArmorInstance: redArmor,
      formId: "red-dragon-wyrmling",
      monster: getMonster("red-dragon-wyrmling"),
      ledger: createEmptyDragonshapeChargeLedger(),
      clock: { restEpoch: 2, day: 4, elapsedSeconds: 3600 },
      persistence: DURABLE_GM_PERSISTENCE,
      hasValidSpace: false,
      activationId: "act-no-space",
      idempotencyKey: "cmd-no-space",
    });
    expect(noSpace.ok).toBe(false);
    if (!noSpace.ok) {
      expect(noSpace.primaryBlocker.code).toBe("no-space-for-size");
      expect(noSpace.consumesArmorDailyCharge).toBe(false);
      expect(getArmorDailyChargeState(noSpace.nextLedger, redArmor).available).toBe(true);
    }

    // 2) Ativação válida com 0 usos normais de FS!
    const okAct = planArmorDragonshapeActivation({
      actor: makeSummitSyntheticActor({
        wildShapeUsesRemaining: 0,
        familiarDragonFormIds: ["red-dragon-wyrmling"],
      }),
      equippedArmorInstance: redArmor,
      formId: "red-dragon-wyrmling",
      monster: getMonster("red-dragon-wyrmling"),
      ledger: createEmptyDragonshapeChargeLedger(),
      clock: { restEpoch: 2, day: 4, elapsedSeconds: 3600 },
      persistence: DURABLE_GM_PERSISTENCE,
      hasValidSpace: true,
      activationId: "act-red-1",
      idempotencyKey: "cmd-red-1",
    });
    expect(okAct.ok).toBe(true);
    if (!okAct.ok) return;

    expect(okAct.activeState.sourceKind).toBe(ARMOR_DRAGONSHAPE_SOURCE_KIND);
    expect(okAct.consumesWildShapeUse).toBe(false);
    expect(okAct.consumesArmorDailyCharge).toBe(true);
    expect(okAct.applyInitialHeal).toBe(false);
    expect(okAct.activationAction).toBe("standard");
    expect(okAct.activeState.totalDurationSeconds).toBe(25_200);
    expect(okAct.activeState.remainingDurationSeconds).toBe(25_200);
    expect(okAct.activeState.morphicBodyHpBonusApplied).toBe(26); // 2 * nível 13
    expect(okAct.activeState.reachFeet).toBe(10); // 5 base + 5 Alcance Mórfico
    expect(okAct.activeState.grantedAbilities).toEqual([]);
    expect(okAct.resistanceDuringForm.status).toBe("suppressed");
    expect(redArmor.charges).toBeUndefined(); // item não destruído nem tratado como consumível

    // Bloqueia troca/remoção de armadura enquanto transformado
    expect(canUnequipOrSwapArmorDuringDragonshape(okAct.activeState, redArmor.instanceId).allowed).toBe(false);

    // 3) Replay com mesma idempotencyKey -> bloqueado
    const replay = consumeArmorDailyCharge(okAct.nextLedger, {
      instance: redArmor,
      clock: { restEpoch: 2, day: 4, elapsedSeconds: 3606 },
      context: "gm-campaign",
      activationId: "act-red-1",
      idempotencyKey: "cmd-red-1",
    });
    expect(replay.ok).toBe(false);
    if (!replay.ok) expect(replay.code).toBe("duplicate-idempotency-key");

    // 4) Segunda ativação no mesmo dia com outra chave -> bloqueado (0/1)
    const secondTry = consumeArmorDailyCharge(okAct.nextLedger, {
      instance: redArmor,
      clock: { restEpoch: 2, day: 4, elapsedSeconds: 4000 },
      context: "gm-campaign",
      activationId: "act-red-2",
      idempotencyKey: "cmd-red-2",
    });
    expect(secondTry.ok).toBe(false);
    if (!secondTry.ok) expect(secondTry.code).toBe("daily-charge-exhausted");

    // 5) Eventos ilegítimos NUNCA recarregam a armadura
    const illegalTriggers = [
      "reload",
      "reconnect",
      "combat-start",
      "combat-end",
      "arena-entry",
      "interrupted-rest",
      "short-rest",
      "transfer",
      "equip-toggle",
      "sell-rebuy",
    ] as const;
    for (const trigger of illegalTriggers) {
      const attempt = resetArmorDailyChargesOnLegitimateRest(okAct.nextLedger, {
        trigger,
        nextClock: { restEpoch: 99, day: 99, elapsedSeconds: 999_999 },
      });
      expect(attempt.rechargedInstanceIds).toEqual([]);
      expect(attempt.rejectedReasonPt).toBeTruthy();
      expect(getArmorDailyChargeState(attempt.ledger, redArmor).available).toBe(false);
    }

    // 6) Transferência preserva o estado GASTO (0/1) no destinatário!
    const transferred = transferArmorChargeRecord({
      sourceLedger: okAct.nextLedger,
      targetLedger: createEmptyDragonshapeChargeLedger(),
      instanceId: redArmor.instanceId,
    });
    expect(transferred.transferredRecord?.usesSpentInCurrentDay).toBe(1);
    expect(transferred.transferredRecord?.transferredWhileSpent).toBe(true);
    expect(getArmorDailyChargeState(transferred.targetLedger, redArmor).available).toBe(false);
    expect(getArmorDailyChargeState(transferred.targetLedger, redArmor).remaining).toBe(0);

    // 7) Descanso longo no MESMO restEpoch não recarrega; só recarrega com restEpoch > lastUsedRestEpoch
    const sameEpoch = resetArmorDailyChargesOnLegitimateRest(transferred.targetLedger, {
      trigger: "long-rest-legitimate",
      nextClock: { restEpoch: 2, day: 5, elapsedSeconds: 90_000 },
    });
    expect(sameEpoch.rechargedInstanceIds).toEqual([]);

    const nextEpoch = resetArmorDailyChargesOnLegitimateRest(transferred.targetLedger, {
      trigger: "long-rest-legitimate",
      nextClock: { restEpoch: 3, day: 5, elapsedSeconds: 90_000 },
      eligibleInstanceIds: [redArmor.instanceId],
    });
    expect(nextEpoch.rechargedInstanceIds).toEqual([redArmor.instanceId]);
    expect(getArmorDailyChargeState(nextEpoch.ledger, redArmor).available).toBe(true);
    expect(getArmorDailyChargeState(nextEpoch.ledger, redArmor).remaining).toBe(1);

    // 8) Duração 7h (25.200s), pause/reload (0s), expiração, retorno voluntário, morte e AMF
    const noAdvance = tickArmorDragonshapeDuration(okAct.activeState, 0);
    expect(noAdvance.next?.remainingDurationSeconds).toBe(25_200);
    expect(formatDragonshapeDurationPt(25_200)).toBe("7h");

    const after1Round = tickArmorDragonshapeDuration(okAct.activeState, 6);
    expect(after1Round.next?.remainingDurationSeconds).toBe(25_194);
    expect(after1Round.expired).toBe(false);

    const expired = tickArmorDragonshapeDuration(after1Round.next, 25_194);
    expect(expired.expired).toBe(true);
    expect(expired.next).toBeNull();
    expect(expired.revertPlan?.trigger).toBe("duration-expired");
    expect(expired.revertPlan?.refundsArmorDailyCharge).toBe(false);
    expect(expired.revertPlan?.modifiesWildShapeUses).toBe(false);
    expect(expired.revertPlan?.grantsHealOnRevert).toBe(false);
    expect(expired.revertPlan?.removeMorphicBodyHpBonus).toBe(26);

    const voluntary = planArmorDragonshapeRevert(okAct.activeState, "voluntary");
    expect(voluntary.reverted).toBe(true);
    expect(voluntary.actionCost).toBe("standard");
    expect(voluntary.refundsArmorDailyCharge).toBe(false);
    expect(voluntary.removeMorphicBodyHpBonus).toBe(26);

    const onDeath = planArmorDragonshapeRevert(okAct.activeState, "death");
    expect(onDeath.reverted).toBe(true);
    expect(onDeath.actionCost).toBe("none");
    expect(onDeath.refundsArmorDailyCharge).toBe(false);

    const onAmf = planArmorDragonshapeRevert(okAct.activeState, "antimagic-suppression");
    expect(onAmf.reverted).toBe(false);
    expect(onAmf.nextActiveState?.isSuppressedByAntimagic).toBe(true);
    expect(onAmf.refundsArmorDailyCharge).toBe(false);
  });

  test("sanitizeDragonshapeChargeLedger degrada honestamente em saves legados e rejeita entradas corrompidas", () => {
    expect(sanitizeDragonshapeChargeLedger(undefined)).toEqual({});
    expect(sanitizeDragonshapeChargeLedger(null)).toEqual({});
    expect(sanitizeDragonshapeChargeLedger("legacy")).toEqual({});

    const sanitized = sanitizeDragonshapeChargeLedger({
      "inst-ok": {
        version: 1,
        instanceId: "inst-ok",
        armorItemId: "armor-dragonshape-black",
        color: "black",
        usesPerDay: 1,
        usesSpentInCurrentDay: 1,
        lastUsedRestEpoch: 4,
        lastUsedDay: 2,
        lastUsedAtGameSeconds: 7200,
        lastUsedContext: "story-solo",
        lastActivationId: "act-1",
        lastIdempotencyKey: "key-1",
        transferredWhileSpent: false,
      },
      "inst-mismatch": {
        version: 1,
        instanceId: "inst-mismatch",
        armorItemId: "armor-dragonshape-red",
        color: "blue", // cor divergente -> descartado!
        usesPerDay: 1,
        usesSpentInCurrentDay: 1,
      },
      "inst-forged": {
        version: 1,
        instanceId: "other-key", // chave divergente -> descartado!
        armorItemId: "armor-dragonshape-red",
        color: "red",
        usesPerDay: 1,
        usesSpentInCurrentDay: 1,
      },
    });

    expect(Object.keys(sanitized)).toEqual(["inst-ok"]);
    expect(sanitized["inst-ok"]?.usesSpentInCurrentDay).toBe(1);
    expect(sanitized["inst-ok"]?.lastUsedContext).toBe("story-solo");
  });
});
