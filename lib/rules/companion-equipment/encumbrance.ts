import type { Size } from "@/lib/rules/types";
import type {
  CompanionArmorCategory,
  CompanionCarryingCapacity,
  CompanionEncumbranceEvaluation,
  CompanionLoadCategory,
  CompanionLocomotionPosture,
} from "./types";

/**
 * Tabela 9-1 (PHB 3.5 / SRD 3.5, em libras lb.) para criatura Média bípede (Força 1–29).
 * Cada tupla é `[cargaLeveMaxLb, cargaMediaMaxLb, cargaPesadaMaxLb]`.
 */
const MEDIUM_BIPED_LOAD_TABLE_LB: Readonly<Record<number, readonly [number, number, number]>> = {
  1: [3, 6, 10],
  2: [6, 13, 20],
  3: [10, 20, 30],
  4: [13, 26, 40],
  5: [16, 33, 50],
  6: [20, 40, 60],
  7: [23, 46, 70],
  8: [26, 53, 80],
  9: [30, 60, 90],
  10: [33, 66, 100],
  11: [38, 76, 115],
  12: [43, 86, 130],
  13: [50, 100, 150],
  14: [58, 116, 175],
  15: [66, 133, 200],
  16: [76, 153, 230],
  17: [86, 173, 260],
  18: [100, 200, 300],
  19: [116, 233, 350],
  20: [133, 266, 400],
  21: [153, 306, 460],
  22: [173, 346, 520],
  23: [200, 400, 600],
  24: [233, 466, 700],
  25: [266, 533, 800],
  26: [306, 613, 920],
  27: [346, 693, 1040],
  28: [400, 800, 1200],
  29: [466, 933, 1400],
};

/** PHB 3.5 p. 140 (Tabela Criaturas Maiores e Menores): multiplicadores de carga para bípedes. */
export const BIPED_CARRY_MULTIPLIER: Readonly<Record<Size, number>> = {
  fine: 0.125,
  diminutive: 0.25,
  tiny: 0.5,
  small: 0.75,
  medium: 1,
  large: 2,
  huge: 4,
  gargantuan: 8,
  colossal: 16,
};

/** PHB 3.5 p. 140: multiplicadores de carga para quadrúpedes. */
export const QUADRUPED_CARRY_MULTIPLIER: Readonly<Record<Size, number>> = {
  fine: 0.25,
  diminutive: 0.5,
  tiny: 0.75,
  small: 1,
  medium: 1.5,
  large: 3,
  huge: 6,
  gargantuan: 12,
  colossal: 24,
};

/**
 * Tabela oficial PHB 3.5 de redução de deslocamento por armadura média/pesada ou carga média/pesada
 * (Tabela 7-6 p. 103, Tabela de Barda p. 111 e Tabela 9-2 p. 140).
 */
const REDUCED_SPEED_BY_BASE_FEET: Readonly<Record<number, number>> = {
  0: 0,
  5: 5,
  10: 5,
  15: 10,
  20: 15,
  25: 20,
  30: 20,
  35: 25,
  40: 30,
  45: 30,
  50: 35,
  55: 40,
  60: 40,
  65: 45,
  70: 50,
  75: 50,
  80: 55,
  85: 60,
  90: 60,
  95: 65,
  100: 70,
  110: 75,
  120: 80,
};

function roundLb(value: number): number {
  return Math.round(value * 100) / 100;
}

export function carryingCapacityMultiplier(
  size: Size,
  posture: CompanionLocomotionPosture,
): number {
  return posture === "quadruped"
    ? QUADRUPED_CARRY_MULTIPLIER[size]
    : BIPED_CARRY_MULTIPLIER[size];
}

/**
 * Calcula limites de carga leve/média/pesada (em lb.) segundo PHB 3.5 Tabela 9-1 e Criaturas Maiores/Menores.
 * Para Força >= 30 aplica a regra oficial de Força Excepcional (linha 20–29 com mesmo último dígito × 4^k).
 */
export function computeCompanionCarryingCapacity(
  strength: number,
  size: Size,
  posture: CompanionLocomotionPosture,
): CompanionCarryingCapacity {
  const strInt = Math.floor(strength);
  const multiplier = carryingCapacityMultiplier(size, posture);
  if (strInt <= 0) {
    return {
      strength: strInt,
      size,
      posture,
      sizePostureMultiplier: multiplier,
      lightMaxLb: 0,
      mediumMaxLb: 0,
      heavyMaxLb: 0,
      liftOverHeadMaxLb: 0,
      liftOffGroundMaxLb: 0,
      dragMaxLb: 0,
    };
  }

  let baseRow: readonly [number, number, number];
  let exceptionalFactor = 1;

  if (strInt <= 29) {
    baseRow = MEDIUM_BIPED_LOAD_TABLE_LB[strInt]!;
  } else {
    const tensAboveTwenty = Math.floor((strInt - 20) / 10);
    const lookupStr = 20 + (strInt % 10);
    baseRow = MEDIUM_BIPED_LOAD_TABLE_LB[lookupStr]!;
    exceptionalFactor = 4 ** tensAboveTwenty;
  }

  const lightMaxLb = roundLb(baseRow[0] * exceptionalFactor * multiplier);
  const mediumMaxLb = roundLb(baseRow[1] * exceptionalFactor * multiplier);
  const heavyMaxLb = roundLb(baseRow[2] * exceptionalFactor * multiplier);

  return {
    strength: strInt,
    size,
    posture,
    sizePostureMultiplier: multiplier,
    lightMaxLb,
    mediumMaxLb,
    heavyMaxLb,
    liftOverHeadMaxLb: heavyMaxLb,
    liftOffGroundMaxLb: roundLb(heavyMaxLb * 2),
    dragMaxLb: roundLb(heavyMaxLb * 5),
  };
}

/**
 * Avalia categoria de carga e penalidades de sobrecarga do companheiro (PHB 3.5 Tabela 9-2).
 */
export function evaluateCompanionEncumbrance(input: {
  strength: number;
  size: Size;
  posture: CompanionLocomotionPosture;
  carriedWeightLb: number;
  hasRunFeat?: boolean;
}): CompanionEncumbranceEvaluation {
  const capacity = computeCompanionCarryingCapacity(
    input.strength,
    input.size,
    input.posture,
  );
  const carriedWeightLb = roundLb(Math.max(0, input.carriedWeightLb));
  const warningsPt: string[] = [];

  let loadCategory: CompanionLoadCategory;
  let loadMaxDex: number | null;
  let loadCheckPenalty: number;
  let runMultiplier: 0 | 3 | 4 | 5;
  let blocksFlight = false;
  let losesDexToAc = false;

  if (carriedWeightLb <= capacity.lightMaxLb) {
    loadCategory = "light";
    loadMaxDex = null;
    loadCheckPenalty = 0;
    runMultiplier = input.hasRunFeat ? 5 : 4;
  } else if (carriedWeightLb <= capacity.mediumMaxLb) {
    loadCategory = "medium";
    loadMaxDex = 3;
    loadCheckPenalty = -3;
    runMultiplier = input.hasRunFeat ? 5 : 4;
    blocksFlight = true;
    warningsPt.push(
      `Carga média (${carriedWeightLb} lb. / limite leve ${capacity.lightMaxLb} lb.): DES máx. +3, penalidade −3 em testes de movimento e deslocamento reduzido.`,
    );
  } else if (carriedWeightLb <= capacity.heavyMaxLb) {
    loadCategory = "heavy";
    loadMaxDex = 1;
    loadCheckPenalty = -6;
    runMultiplier = input.hasRunFeat ? 4 : 3;
    blocksFlight = true;
    warningsPt.push(
      `Carga pesada (${carriedWeightLb} lb. / limite médio ${capacity.mediumMaxLb} lb.): DES máx. +1, penalidade −6, deslocamento reduzido e corrida ×${runMultiplier}.`,
    );
  } else {
    loadCategory = "overloaded";
    loadMaxDex = 0;
    loadCheckPenalty = -6;
    runMultiplier = 0;
    blocksFlight = true;
    losesDexToAc = true;
    warningsPt.push(
      `Sobrecarga acima da carga máxima (${carriedWeightLb} lb. > ${capacity.heavyMaxLb} lb.): perde bônus de DES na CA, não pode correr e move no máximo 5 pés por rodada completa.`,
    );
  }

  return {
    capacity,
    carriedWeightLb,
    loadCategory,
    loadMaxDex,
    loadCheckPenalty,
    runMultiplier,
    blocksFlight,
    losesDexToAc,
    warningsPt,
  };
}

/**
 * Reduz deslocamento terrestre em barda média/pesada ou carga média/pesada segundo PHB 3.5 pp. 103, 111 e 140.
 */
export function computeReducedEncumberedSpeed(baseSpeedFeet: number): number {
  if (baseSpeedFeet <= 0) return 0;
  const known = REDUCED_SPEED_BY_BASE_FEET[baseSpeedFeet];
  if (known !== undefined) return known;
  // Fórmula geral D&D 3.5 para múltiplos de 5 pés acima de 120 pés (~2/3 arredondado ao múltiplo de 5 superior)
  return Math.max(5, Math.ceil((baseSpeedFeet * 2) / 15) * 5);
}

/**
 * Determina deslocamento terrestre e de voo efetivos conciliando categoria efetiva da barda e carga.
 * Penalidades de armadura e carga não acumulam em velocidade (aplica-se a restrição mais severa).
 */
export function resolveCompanionEffectiveMovement(input: {
  baseSpeed: number;
  baseFlySpeed?: number;
  effectiveArmorCategory: CompanionArmorCategory | null;
  loadCategory: CompanionLoadCategory;
  hasRunFeat?: boolean;
}): {
  effectiveSpeed: number;
  effectiveFlySpeed: number;
  flightBlockedReasonPt?: string;
  runMultiplier: 0 | 3 | 4 | 5;
} {
  const baseFlySpeed = Math.max(0, input.baseFlySpeed ?? 0);

  if (input.loadCategory === "overloaded") {
    return {
      effectiveSpeed: input.baseSpeed > 0 ? 5 : 0,
      effectiveFlySpeed: 0,
      ...(baseFlySpeed > 0
        ? {
            flightBlockedReasonPt:
              "Sobrecarga acima da carga máxima impede qualquer deslocamento de voo.",
          }
        : {}),
      runMultiplier: 0,
    };
  }

  const armorSlows =
    input.effectiveArmorCategory === "medium" || input.effectiveArmorCategory === "heavy";
  const loadSlows =
    input.loadCategory === "medium" || input.loadCategory === "heavy";
  const effectiveSpeed =
    armorSlows || loadSlows
      ? computeReducedEncumberedSpeed(input.baseSpeed)
      : input.baseSpeed;

  const isHeavyRestriction =
    input.effectiveArmorCategory === "heavy" || input.loadCategory === "heavy";
  const runMultiplier: 3 | 4 | 5 = isHeavyRestriction
    ? input.hasRunFeat
      ? 4
      : 3
    : input.hasRunFeat
      ? 5
      : 4;

  let effectiveFlySpeed = baseFlySpeed;
  let flightBlockedReasonPt: string | undefined;
  if (baseFlySpeed > 0) {
    if (armorSlows) {
      effectiveFlySpeed = 0;
      flightBlockedReasonPt =
        "Criaturas aladas não conseguem voar usando barda média ou pesada (PHB 3.5 p. 111).";
    } else if (loadSlows) {
      effectiveFlySpeed = 0;
      flightBlockedReasonPt =
        "Criaturas aladas não conseguem voar transportando carga média ou pesada (MM 3.5 p. 309).";
    }
  }

  return {
    effectiveSpeed,
    effectiveFlySpeed,
    ...(flightBlockedReasonPt ? { flightBlockedReasonPt } : {}),
    runMultiplier,
  };
}
