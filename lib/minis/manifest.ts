import type { Size } from "@/lib/rules/types";
import { MONSTERS } from "@/lib/data/srd/monsters";
import {
  CLASS_DEFAULT_TOKEN,
  HERO_TOKENS,
  KAYKIT_GENERIC_ENEMY,
  MONSTER_TOKENS,
  heroToken,
  resolveMonsterToken,
} from "./kaykit";

export interface MiniSpec {
  url: string;
  scale: number;
  height: number;
  elevation?: number;
  facingOffsetRad?: number;
}

const SIZE_SCALE: Record<Size, number> = {
  fine: 0.35,
  diminutive: 0.4,
  tiny: 0.5,
  small: 0.75,
  medium: 0.9,
  large: 1.35,
  huge: 1.8,
  gargantuan: 2.3,
  colossal: 2.8,
};

export function sizeScale(size: Size): number {
  return SIZE_SCALE[size];
}

export function baseRadius(size: Size): number {
  if (size === "large") return 0.62;
  if (size === "huge" || size === "gargantuan" || size === "colossal") return 0.8;
  if (size === "tiny" || size === "diminutive" || size === "fine") return 0.3;
  return 0.4;
}

function tokenSpec(tokenId: string): MiniSpec {
  const token = heroToken(tokenId);
  if (!token) throw new Error(`Token desconhecido: ${tokenId}`);
  return { url: token.url, scale: token.scale, height: token.height };
}

function monsterMiniSpec(monsterId: string, size: Size): MiniSpec {
  const custom = resolveMonsterToken(monsterId);
  if (custom) {
    return {
      url: custom.url,
      scale: custom.scale,
      height: sizeScale(size),
      elevation: custom.elevation,
      facingOffsetRad: custom.facingOffsetRad,
    };
  }
  return { url: KAYKIT_GENERIC_ENEMY, scale: 1, height: sizeScale(size) };
}

export const MINI_MANIFEST: Record<string, MiniSpec> = {
  ...Object.fromEntries(HERO_TOKENS.map((token) => [token.id, tokenSpec(token.id)])),
  ...Object.fromEntries(
    Object.entries(CLASS_DEFAULT_TOKEN)
      .filter(([classId]) => !HERO_TOKENS.some((token) => token.id === classId))
      .map(([classId, tokenId]) => [classId, tokenSpec(tokenId)]),
  ),
  ...Object.fromEntries(
    MONSTER_TOKENS.flatMap((token) => {
      const spec: MiniSpec = {
        url: token.url,
        scale: token.scale,
        height: sizeScale(token.size),
        elevation: token.elevation,
        facingOffsetRad: token.facingOffsetRad,
      };
      return [
        [token.id, spec] as const,
        ...token.monsterIds.map((id) => [id, spec] as const),
      ];
    }),
  ),
  ...Object.fromEntries(
    MONSTERS.map((monster) => [monster.id, monsterMiniSpec(monster.id, monster.size)]),
  ),
};

export function miniSpec(miniId: string | undefined): MiniSpec | null {
  if (!miniId) return null;
  return MINI_MANIFEST[miniId] ?? null;
}
