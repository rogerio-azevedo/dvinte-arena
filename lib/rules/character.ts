import type {
  AbilityScores,
  BabProgression,
  PointBuyBudget,
  SaveProgression,
  Size,
} from "./types";

export interface PointBuyTier {
  id: "weak" | "challenging" | "standard" | "tough" | "high";
  label: string;
  points: PointBuyBudget;
}

/** Tabela SRD/DMG 3.5 de pontos disponíveis por nível de campanha. */
export const POINT_BUY_TIERS: readonly PointBuyTier[] = [
  { id: "weak", label: "Fraca", points: 15 },
  { id: "challenging", label: "Desafiadora", points: 22 },
  { id: "standard", label: "Média (padrão)", points: 25 },
  { id: "tough", label: "Difícil", points: 28 },
  { id: "high", label: "Forte", points: 32 },
] as const;

export const DEFAULT_POINT_BUY_BUDGET: PointBuyBudget = 25;

export function isValidPointBuyBudget(value: unknown): value is PointBuyBudget {
  return typeof value === "number" && POINT_BUY_TIERS.some((tier) => tier.points === value);
}

export const POINT_BUY_COST: Record<number, number> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 6,
  15: 8,
  16: 10,
  17: 13,
  18: 16,
};

export const SIZE_ORDER: readonly Size[] = [
  "fine",
  "diminutive",
  "tiny",
  "small",
  "medium",
  "large",
  "huge",
  "gargantuan",
  "colossal",
] as const;

export const SIZE_AC_MOD: Record<Size, number> = {
  fine: 8,
  diminutive: 4,
  tiny: 2,
  small: 1,
  medium: 0,
  large: -1,
  huge: -2,
  gargantuan: -4,
  colossal: -8,
};

export const SIZE_ATTACK_MOD = SIZE_AC_MOD;

/** Modificador de tamanho para manobras de combate 3.5 (Agarrar, Derrubar, Encontrão). */
export const SIZE_MANEUVER_MOD: Record<Size, number> = {
  fine: -16,
  diminutive: -12,
  tiny: -8,
  small: -4,
  medium: 0,
  large: 4,
  huge: 8,
  gargantuan: 12,
  colossal: 16,
};

export const SIZE_FOOTPRINT_SQUARES: Record<Size, number> = {
  fine: 1,
  diminutive: 1,
  tiny: 1,
  small: 1,
  medium: 1,
  large: 2,
  huge: 3,
  gargantuan: 4,
  colossal: 6,
};

export function sizeRank(size: Size): number {
  return SIZE_ORDER.indexOf(size);
}

export function sizeDifference(a: Size, b: Size): number {
  return sizeRank(a) - sizeRank(b);
}

export function sizeFootprintSquares(size: Size): number {
  return SIZE_FOOTPRINT_SQUARES[size];
}

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function pointBuyTotal(scores: AbilityScores): number {
  let total = 0;
  for (const score of Object.values(scores)) {
    const cost = POINT_BUY_COST[score];
    if (cost === undefined) {
      throw new Error(`Atributo fora da compra de pontos (8-18): ${score}`);
    }
    total += cost;
  }
  return total;
}

export function baseAttackBonus(
  progression: BabProgression,
  level: number,
): number {
  if (progression === "full") return level;
  if (progression === "three-quarter") return Math.floor((level * 3) / 4);
  return Math.floor(level / 2);
}

export function baseSave(progression: SaveProgression, level: number): number {
  if (progression === "good") return 2 + Math.floor(level / 2);
  return Math.floor(level / 3);
}

export function armorClass(input: {
  dexMod: number;
  size: Size;
  armorBonus: number;
  shieldBonus: number;
  naturalArmor: number;
  deflection: number;
  dodge: number;
  maxDex: number | null;
}): number {
  const dex =
    input.maxDex === null ? input.dexMod : Math.min(input.dexMod, input.maxDex);
  return (
    10 +
    input.armorBonus +
    input.shieldBonus +
    dex +
    SIZE_AC_MOD[input.size] +
    input.naturalArmor +
    input.deflection +
    input.dodge
  );
}

export function hitPoints(input: {
  hitDie: number;
  level: number;
  conMod: number;
  toughness?: boolean | number;
}): number {
  const first = input.hitDie + input.conMod;
  const later =
    input.level > 1
      ? (input.level - 1) * (Math.floor(input.hitDie / 2) + 1 + input.conMod)
      : 0;
  const times = typeof input.toughness === "number" ? input.toughness : input.toughness ? 1 : 0;
  return Math.max(1, first + later + times * 3);
}

export function armoredSpeed(
  baseSpeed: number,
  armorKind: "light" | "medium" | "heavy" | "shield",
  raceId?: string,
): number {
  if (raceId === "dwarf") return baseSpeed;
  if (armorKind !== "medium" && armorKind !== "heavy") return baseSpeed;
  if (baseSpeed <= 20) return Math.max(5, baseSpeed - 5);
  return baseSpeed - 10;
}

export function applyRacialScores(
  base: AbilityScores,
  mods: Partial<AbilityScores>,
): AbilityScores {
  return {
    str: base.str + (mods.str ?? 0),
    dex: base.dex + (mods.dex ?? 0),
    con: base.con + (mods.con ?? 0),
    int: base.int + (mods.int ?? 0),
    wis: base.wis + (mods.wis ?? 0),
    cha: base.cha + (mods.cha ?? 0),
  };
}

export function applyLevelScores(
  scores: AbilityScores,
  levelScores?: Partial<AbilityScores>,
): AbilityScores {
  if (!levelScores) return scores;
  return applyRacialScores(scores, levelScores);
}

export function abilityIncreasesAt(level: number): number {
  return Math.floor(Math.max(0, level) / 4);
}

/** Penalidades do ataque total: 0, −5, −10 e −15 conforme o BBA. */
export function iterativePenalties(bab: number): number[] {
  const penalties = [0];
  if (bab >= 6) penalties.push(-5);
  if (bab >= 11) penalties.push(-10);
  if (bab >= 16) penalties.push(-15);
  return penalties;
}

export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return (level * (level - 1) * 1000) / 2;
}

export function levelFromXp(xp: number): number {
  let level = 1;
  for (let next = 2; next <= 20; next += 1) {
    if (xp >= xpForLevel(next)) level = next;
    else break;
  }
  return level;
}
