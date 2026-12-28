import { abilityModifier, SIZE_AC_MOD, SIZE_ATTACK_MOD } from "@/lib/rules/character";
import type { ComputedAnimalCompanionSheet } from "@/lib/rules/companions";
import { getCompanionSpeciesAnatomy } from "./anatomy";
import {
  evaluateCompanionEncumbrance,
  resolveCompanionEffectiveMovement,
} from "./encumbrance";
import { evaluateCompanionArmorProficiency } from "./proficiency";
import type {
  CompanionAttackEquipmentProjection,
  CompanionBardingCatalogEntry,
  CompanionEquipmentComparison,
  CompanionEquipmentComparisonMetric,
  CompanionEquipmentEffects,
  CompanionEquipmentSheetInput,
  CompanionRecordEquipmentInput,
  CompanionTypedAcBreakdown,
} from "./types";

function minNullable(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

function formatMaxDex(value: number | null): string {
  return value === null ? "Sem limite" : `+${value}`;
}

/**
 * Calcula todos os efeitos canônicos D&D 3.5 da barda e da carga do companheiro animal:
 * - CA normal, CA de toque e CA surpresa com decomposição tipada (armadura acumula com armadura natural;
 *   DES máx. limita bônus positivo de DES na CA e na CA de toque; nunca empilha bônus duplicado).
 * - Proficiência animal (MM p. 308): sem proficiência aplica ACP da barda em todos os ataques naturais,
 *   Iniciativa e testes/perícias de FOR/DES.
 * - Reconciliação Armadura vs Carga (PHB p. 139–140): DES máx., ACP de movimento, deslocamento e corrida
 *   usam o pior valor entre barda e carga sem acumular.
 * - Evasão / Evasão Aprimorada (PHB p. 41): desativada em barda média/pesada efetiva.
 */
export function computeCompanionEquipmentEffects(
  input: CompanionEquipmentSheetInput,
  barding: CompanionBardingCatalogEntry | null,
  bardingSource: "none" | "instance" | "legacy-readonly" = barding ? "instance" : "none",
): CompanionEquipmentEffects {
  const anatomy = getCompanionSpeciesAnatomy(input.speciesId);
  const posture = anatomy?.posture ?? "quadruped";
  const warningsPt: string[] = [];

  if (!anatomy) {
    warningsPt.push(
      `Espécie "${input.speciesId}" fora do catálogo anatômico homologado; postura quadrúpede usada como fallback conservador.`,
    );
  }

  let effectiveBarding = barding;
  if (effectiveBarding && effectiveBarding.size !== input.size) {
    warningsPt.push(
      `Barda de tamanho "${effectiveBarding.size}" incompatível com o companheiro de tamanho "${input.size}"; bônus de armadura ignorado.`,
    );
    effectiveBarding = null;
  }

  const hasRunFeat = input.feats.some((f) => f.trim().toLowerCase() === "run");
  const additionalWeight = Math.max(0, input.additionalCarriedWeightLb ?? 0);
  const carriedWeightLb = (effectiveBarding?.weightLb ?? 0) + additionalWeight;

  const encumbrance = evaluateCompanionEncumbrance({
    strength: input.abilities.str,
    size: input.size,
    posture,
    carriedWeightLb,
    hasRunFeat,
  });

  const proficiency = evaluateCompanionArmorProficiency({
    totalHd: input.totalHd,
    feats: input.feats,
    barding: effectiveBarding,
    warTrained: input.warTrained,
  });

  // PHB p. 139–140: Armadura e Carga não acumulam — usa-se o pior valor em cada categoria
  const bardingMaxDex = effectiveBarding ? effectiveBarding.maxDex : null;
  const effectiveMaxDex = encumbrance.losesDexToAc
    ? 0
    : minNullable(bardingMaxDex, encumbrance.loadMaxDex);

  const bardingAcp = effectiveBarding ? effectiveBarding.checkPenalty : 0;
  const effectiveArmorCheckPenalty = Math.min(bardingAcp, encumbrance.loadCheckPenalty);
  const swimCheckPenalty = effectiveArmorCheckPenalty * 2;

  const dexRaw = abilityModifier(input.abilities.dex);
  let dexApplied: number;
  if (encumbrance.losesDexToAc) {
    dexApplied = Math.min(0, dexRaw);
  } else if (effectiveMaxDex === null) {
    dexApplied = dexRaw;
  } else {
    dexApplied = Math.min(dexRaw, effectiveMaxDex);
  }

  const sizeMod = SIZE_AC_MOD[input.size];
  const armorBonus = effectiveBarding ? effectiveBarding.armorBonus : 0;
  const naturalArmor = Math.max(0, input.naturalArmor);
  const naturalArmorEnhancement = Math.max(0, input.externalNaturalArmorEnhancement ?? 0);
  const deflection = Math.max(0, input.externalDeflectionBonus ?? 0);
  const dodge = encumbrance.losesDexToAc ? 0 : Math.max(0, input.externalDodgeBonus ?? 0);

  // Armadura (armor) e Armadura Natural (natural) possuem tipos distintos e acumulam.
  // Na CA de toque, nem armadura nem armadura natural contam; o limite de DES máx. continua vigente.
  // Na CA surpresa, bônus positivos de DES e esquiva são perdidos; armadura e armadura natural permanecem.
  const totalAc =
    10 +
    armorBonus +
    dexApplied +
    sizeMod +
    naturalArmor +
    naturalArmorEnhancement +
    deflection +
    dodge;

  const touchAc = 10 + dexApplied + sizeMod + deflection + dodge;

  const flatFootedAc =
    10 +
    armorBonus +
    Math.min(0, dexRaw) +
    sizeMod +
    naturalArmor +
    naturalArmorEnhancement +
    deflection;

  const ac: CompanionTypedAcBreakdown = {
    base: 10,
    dexRaw,
    dexApplied,
    maxDexLimit: effectiveMaxDex,
    sizeMod,
    armorBonus,
    naturalArmor,
    naturalArmorEnhancement,
    deflection,
    dodge,
    totalAc,
    touchAc,
    flatFootedAc,
  };

  const baseFlySpeed = Math.max(0, input.flySpeed ?? 0);
  const movement = resolveCompanionEffectiveMovement({
    baseSpeed: input.speed,
    baseFlySpeed,
    effectiveArmorCategory: effectiveBarding?.effectiveCategory ?? null,
    loadCategory: encumbrance.loadCategory,
    hasRunFeat,
  });

  // Evasão / Evasão Aprimorada (PHB p. 33, 41; checks.ts): exige sem armadura ou armadura leve efetiva
  const improvedEvasionBase = input.specialAbilities.includes("improved-evasion");
  const evasionBase = improvedEvasionBase || input.specialAbilities.includes("evasion");
  let evasionActive = evasionBase;
  let evasionDisabledReasonPt: string | undefined;
  if (
    evasionBase &&
    effectiveBarding &&
    (effectiveBarding.effectiveCategory === "medium" ||
      effectiveBarding.effectiveCategory === "heavy")
  ) {
    evasionActive = false;
    evasionDisabledReasonPt = `Evasão desativada com barda ${effectiveBarding.effectiveCategory === "medium" ? "média" : "pesada"} (exige sem armadura ou armadura leve efetiva).`;
  }

  // Ataques naturais: penalidade de falta de proficiência aplica-se integralmente a todos os ataques
  const strMod = abilityModifier(input.abilities.str);
  const hasWeaponFinesse = input.feats.some(
    (f) => f.trim().toLowerCase() === "weapon-finesse",
  );
  const attackAbilityMod = hasWeaponFinesse ? Math.max(strMod, dexRaw) : strMod;
  const sizeAttackMod = SIZE_ATTACK_MOD[input.size];

  const attacks: CompanionAttackEquipmentProjection[] = input.attacks.map((atk) => {
    const baseAttackBonus = input.bab + attackAbilityMod + sizeAttackMod + atk.attackBonus;
    const effectiveAttackBonus = baseAttackBonus + proficiency.attackRollPenalty;
    return {
      id: atk.id,
      name: atk.name,
      ...(atk.naturalRole ? { naturalRole: atk.naturalRole } : {}),
      baseAttackBonus,
      nonproficientBardingPenalty: proficiency.attackRollPenalty,
      effectiveAttackBonus,
      damage: atk.damage,
    };
  });

  const sleepFatigueRisk = Boolean(
    effectiveBarding &&
      (effectiveBarding.effectiveCategory === "medium" ||
        effectiveBarding.effectiveCategory === "heavy"),
  );

  warningsPt.push(...proficiency.notesPt, ...encumbrance.warningsPt);
  if (movement.flightBlockedReasonPt) warningsPt.push(movement.flightBlockedReasonPt);
  if (evasionDisabledReasonPt) warningsPt.push(evasionDisabledReasonPt);
  if (effectiveBarding && sleepFatigueRisk) {
    warningsPt.push(
      "Dormir com barda média ou pesada causa fadiga no dia seguinte (PHB p. 104); recomenda-se remover à noite (PHB p. 111).",
    );
  }

  return {
    speciesId: input.speciesId,
    size: input.size,
    posture,
    barding: effectiveBarding,
    bardingSource: effectiveBarding ? bardingSource : "none",
    proficiency,
    encumbrance,
    ac,
    effectiveArmorCheckPenalty,
    swimCheckPenalty,
    effectiveMaxDex,
    attackRollPenalty: proficiency.attackRollPenalty,
    initiativePenalty: proficiency.abilityAndInitiativePenalty,
    baseSpeed: input.speed,
    effectiveSpeed: movement.effectiveSpeed,
    baseFlySpeed,
    effectiveFlySpeed: movement.effectiveFlySpeed,
    ...(movement.flightBlockedReasonPt
      ? { flightBlockedReasonPt: movement.flightBlockedReasonPt }
      : {}),
    runMultiplier: movement.runMultiplier,
    evasionBase,
    improvedEvasionBase,
    evasionActive,
    ...(evasionDisabledReasonPt ? { evasionDisabledReasonPt } : {}),
    sleepFatigueRisk,
    attacks,
    warningsPt,
  };
}

/**
 * Converte a ficha computada existente (`ComputedAnimalCompanionSheet`) + registro do companheiro
 * no contrato de cálculo de equipamentos, mantendo fonte única de verdade para UI e motor (Fatia C–D).
 */
export function buildCompanionEquipmentSheetInput(
  sheet: ComputedAnimalCompanionSheet,
  record: CompanionRecordEquipmentInput,
  options?: {
    additionalCarriedWeightLb?: number;
    externalNaturalArmorEnhancement?: number;
    externalDeflectionBonus?: number;
    externalDodgeBonus?: number;
    warTrained?: boolean;
  },
): CompanionEquipmentSheetInput {
  return {
    speciesId: sheet.species.id,
    size: sheet.size,
    totalHd: sheet.totalHd,
    abilities: { ...sheet.abilities },
    naturalArmor: sheet.naturalArmor,
    bab: sheet.bab,
    speed: sheet.speed,
    ...(sheet.baseMonster.flySpeed !== undefined ? { flySpeed: sheet.baseMonster.flySpeed } : {}),
    feats: [...record.feats],
    specialAbilities: [...sheet.specialAbilities],
    attacks: sheet.attacks,
    ...(options?.additionalCarriedWeightLb !== undefined
      ? { additionalCarriedWeightLb: options.additionalCarriedWeightLb }
      : {}),
    ...(options?.externalNaturalArmorEnhancement !== undefined
      ? { externalNaturalArmorEnhancement: options.externalNaturalArmorEnhancement }
      : {}),
    ...(options?.externalDeflectionBonus !== undefined
      ? { externalDeflectionBonus: options.externalDeflectionBonus }
      : {}),
    ...(options?.externalDodgeBonus !== undefined
      ? { externalDodgeBonus: options.externalDodgeBonus }
      : {}),
    ...(options?.warTrained !== undefined ? { warTrained: options.warTrained } : {}),
  };
}

function numericSentiment(
  from: number,
  to: number,
  higherIsBetter: boolean,
): "gain" | "loss" | "neutral" {
  if (to === from) return "neutral";
  if (higherIsBetter) return to > from ? "gain" : "loss";
  return to < from ? "gain" : "loss";
}

function maxDexSentiment(from: number | null, to: number | null): "gain" | "loss" | "neutral" {
  if (from === to) return "neutral";
  if (from === null && to !== null) return "loss";
  if (from !== null && to === null) return "gain";
  return to! > from! ? "gain" : "loss";
}

/**
 * Projeta comparação antes/depois (verde/vermelho/neutro) para preview da Loja e Mochila do Companheiro.
 */
export function projectCompanionBardingComparison(input: {
  sheetInput: CompanionEquipmentSheetInput;
  currentBarding: CompanionBardingCatalogEntry | null;
  candidateBarding: CompanionBardingCatalogEntry | null;
  currentSource?: "none" | "instance" | "legacy-readonly";
  ownerCopperBefore?: number;
  priceCp?: number;
}): CompanionEquipmentComparison {
  const before = computeCompanionEquipmentEffects(
    input.sheetInput,
    input.currentBarding,
    input.currentSource ?? (input.currentBarding ? "instance" : "none"),
  );
  const after = computeCompanionEquipmentEffects(
    input.sheetInput,
    input.candidateBarding,
    input.candidateBarding ? "instance" : "none",
  );

  const metrics: CompanionEquipmentComparisonMetric[] = [
    {
      id: "ac",
      labelPt: "CA",
      from: before.ac.totalAc,
      to: after.ac.totalAc,
      delta: after.ac.totalAc - before.ac.totalAc,
      sentiment: numericSentiment(before.ac.totalAc, after.ac.totalAc, true),
      formattedFromPt: `${before.ac.totalAc}`,
      formattedToPt: `${after.ac.totalAc}`,
    },
    {
      id: "touch-ac",
      labelPt: "CA de toque",
      from: before.ac.touchAc,
      to: after.ac.touchAc,
      delta: after.ac.touchAc - before.ac.touchAc,
      sentiment: numericSentiment(before.ac.touchAc, after.ac.touchAc, true),
      formattedFromPt: `${before.ac.touchAc}`,
      formattedToPt: `${after.ac.touchAc}`,
    },
    {
      id: "flat-footed-ac",
      labelPt: "CA surpresa",
      from: before.ac.flatFootedAc,
      to: after.ac.flatFootedAc,
      delta: after.ac.flatFootedAc - before.ac.flatFootedAc,
      sentiment: numericSentiment(before.ac.flatFootedAc, after.ac.flatFootedAc, true),
      formattedFromPt: `${before.ac.flatFootedAc}`,
      formattedToPt: `${after.ac.flatFootedAc}`,
    },
    {
      id: "max-dex",
      labelPt: "DES máximo na CA",
      from: before.effectiveMaxDex,
      to: after.effectiveMaxDex,
      delta:
        before.effectiveMaxDex !== null && after.effectiveMaxDex !== null
          ? after.effectiveMaxDex - before.effectiveMaxDex
          : null,
      sentiment: maxDexSentiment(before.effectiveMaxDex, after.effectiveMaxDex),
      formattedFromPt: formatMaxDex(before.effectiveMaxDex),
      formattedToPt: formatMaxDex(after.effectiveMaxDex),
    },
    {
      id: "acp",
      labelPt: "Penalidade de armadura/carga",
      from: before.effectiveArmorCheckPenalty,
      to: after.effectiveArmorCheckPenalty,
      delta: after.effectiveArmorCheckPenalty - before.effectiveArmorCheckPenalty,
      sentiment: numericSentiment(
        before.effectiveArmorCheckPenalty,
        after.effectiveArmorCheckPenalty,
        true,
      ),
      formattedFromPt: `${before.effectiveArmorCheckPenalty}`,
      formattedToPt: `${after.effectiveArmorCheckPenalty}`,
    },
    {
      id: "attack-penalty",
      labelPt: "Penalidade em ataques naturais",
      from: before.attackRollPenalty,
      to: after.attackRollPenalty,
      delta: after.attackRollPenalty - before.attackRollPenalty,
      sentiment: numericSentiment(before.attackRollPenalty, after.attackRollPenalty, true),
      formattedFromPt: formatSigned(before.attackRollPenalty),
      formattedToPt: formatSigned(after.attackRollPenalty),
    },
    {
      id: "initiative-penalty",
      labelPt: "Penalidade em Iniciativa",
      from: before.initiativePenalty,
      to: after.initiativePenalty,
      delta: after.initiativePenalty - before.initiativePenalty,
      sentiment: numericSentiment(before.initiativePenalty, after.initiativePenalty, true),
      formattedFromPt: formatSigned(before.initiativePenalty),
      formattedToPt: formatSigned(after.initiativePenalty),
    },
    {
      id: "speed",
      labelPt: "Deslocamento",
      from: before.effectiveSpeed,
      to: after.effectiveSpeed,
      delta: after.effectiveSpeed - before.effectiveSpeed,
      sentiment: numericSentiment(before.effectiveSpeed, after.effectiveSpeed, true),
      formattedFromPt: `${before.effectiveSpeed} pés`,
      formattedToPt: `${after.effectiveSpeed} pés`,
    },
    {
      id: "weight",
      labelPt: "Peso total carregado",
      from: before.encumbrance.carriedWeightLb,
      to: after.encumbrance.carriedWeightLb,
      delta:
        Math.round(
          (after.encumbrance.carriedWeightLb - before.encumbrance.carriedWeightLb) * 100,
        ) / 100,
      sentiment: numericSentiment(
        before.encumbrance.carriedWeightLb,
        after.encumbrance.carriedWeightLb,
        false,
      ),
      formattedFromPt: `${before.encumbrance.carriedWeightLb} lb. (${before.encumbrance.loadCategory})`,
      formattedToPt: `${after.encumbrance.carriedWeightLb} lb. (${after.encumbrance.loadCategory})`,
    },
  ];

  if (before.baseFlySpeed > 0 || after.baseFlySpeed > 0) {
    metrics.push({
      id: "fly-speed",
      labelPt: "Deslocamento de voo",
      from: before.effectiveFlySpeed,
      to: after.effectiveFlySpeed,
      delta: after.effectiveFlySpeed - before.effectiveFlySpeed,
      sentiment: numericSentiment(before.effectiveFlySpeed, after.effectiveFlySpeed, true),
      formattedFromPt: `${before.effectiveFlySpeed} pés`,
      formattedToPt: `${after.effectiveFlySpeed} pés`,
    });
  }

  if (before.evasionBase) {
    metrics.push({
      id: "evasion",
      labelPt: before.improvedEvasionBase ? "Evasão Aprimorada" : "Evasão",
      from: before.evasionActive ? "Ativa" : "Desativada",
      to: after.evasionActive ? "Ativa" : "Desativada",
      delta: Number(after.evasionActive) - Number(before.evasionActive),
      sentiment:
        before.evasionActive === after.evasionActive
          ? "neutral"
          : after.evasionActive
            ? "gain"
            : "loss",
      formattedFromPt: before.evasionActive ? "Ativa" : "Desativada",
      formattedToPt: after.evasionActive ? "Ativa" : "Desativada",
    });
  }

  const priceCp = input.priceCp ?? input.candidateBarding?.priceCp;
  const ownerCopperBefore = input.ownerCopperBefore;
  const ownerCopperAfter =
    ownerCopperBefore !== undefined && priceCp !== undefined
      ? ownerCopperBefore - priceCp
      : undefined;

  return {
    before,
    after,
    metrics,
    ...(ownerCopperBefore !== undefined ? { ownerCopperBefore } : {}),
    ...(ownerCopperAfter !== undefined ? { ownerCopperAfter } : {}),
    ...(priceCp !== undefined ? { priceCp } : {}),
    warningsPt: [...after.warningsPt],
  };
}
