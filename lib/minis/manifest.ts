import { isPersonal, personalUrl } from "./personal";
import type { Size } from "@/lib/rules/types";
import { MONSTERS } from "@/lib/data/srd/monsters";
import {
  ALL_HERO_TOKENS,
  CLASS_DEFAULT_TOKEN,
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
  alphaLayers?: Readonly<Record<string, number>>;
}

export interface SizeSpec {
  size: Size;
  labelPt: string;
  spaceFeet: number;
  gridSquares: number;
  spaceLabel: string;
  height: number;
  baseRadius: number;
}

/**
 * Métricas oficiais de tamanho do D&D 3.5 SRD aplicadas às miniaturas 3D:
 * 1 casa do tabuleiro = 1,5 m (5 pés) = 1,0 unidade do mundo.
 */
export const SIZE_SPECS: Record<Size, SizeSpec> = {
  fine: {
    size: "fine",
    labelPt: "Ínfimo",
    spaceFeet: 0.5,
    gridSquares: 1,
    spaceLabel: "0,15 m (< 1×1)",
    height: 0.35,
    baseRadius: 0.22,
  },
  diminutive: {
    size: "diminutive",
    labelPt: "Diminuto",
    spaceFeet: 1,
    gridSquares: 1,
    spaceLabel: "0,3 m (< 1×1)",
    height: 0.42,
    baseRadius: 0.26,
  },
  tiny: {
    size: "tiny",
    labelPt: "Miúdo",
    spaceFeet: 2.5,
    gridSquares: 1,
    spaceLabel: "0,75 m (½ casa)",
    height: 0.52,
    baseRadius: 0.3,
  },
  small: {
    size: "small",
    labelPt: "Pequeno",
    spaceFeet: 5,
    gridSquares: 1,
    spaceLabel: "1,5 m (1×1)",
    height: 0.72,
    baseRadius: 0.36,
  },
  medium: {
    size: "medium",
    labelPt: "Médio",
    spaceFeet: 5,
    gridSquares: 1,
    spaceLabel: "1,5 m (1×1)",
    height: 0.9,
    baseRadius: 0.42,
  },
  large: {
    size: "large",
    labelPt: "Grande",
    spaceFeet: 10,
    gridSquares: 2,
    spaceLabel: "3 m (2×2)",
    height: 1.5,
    baseRadius: 0.88,
  },
  huge: {
    size: "huge",
    labelPt: "Enorme",
    spaceFeet: 15,
    gridSquares: 3,
    spaceLabel: "4,5 m (3×3)",
    height: 2.15,
    baseRadius: 1.34,
  },
  gargantuan: {
    size: "gargantuan",
    labelPt: "Imenso",
    spaceFeet: 20,
    gridSquares: 4,
    spaceLabel: "6 m (4×4)",
    height: 2.85,
    baseRadius: 1.8,
  },
  colossal: {
    size: "colossal",
    labelPt: "Colossal",
    spaceFeet: 30,
    gridSquares: 6,
    spaceLabel: "9 m (6×6)",
    height: 3.95,
    baseRadius: 2.7,
  },
};

export function sizeSpec(size: Size): SizeSpec {
  return SIZE_SPECS[size];
}

export function sizeScale(size: Size): number {
  return SIZE_SPECS[size].height;
}

export function baseRadius(size: Size): number {
  return SIZE_SPECS[size].baseRadius;
}

export function sizeGridSquares(size: Size): number {
  return SIZE_SPECS[size].gridSquares;
}

export function sizeLabelPt(size: Size): string {
  return SIZE_SPECS[size].labelPt;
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
      alphaLayers: custom.alphaLayers,
    };
  }
  return { url: KAYKIT_GENERIC_ENEMY, scale: 1, height: sizeScale(size) };
}

export const MINI_MANIFEST: Record<string, MiniSpec> = {
  ...Object.fromEntries(ALL_HERO_TOKENS.map((token) => [token.id, tokenSpec(token.id)])),
  ...Object.fromEntries(
    Object.entries(CLASS_DEFAULT_TOKEN)
      .filter(([classId]) => !ALL_HERO_TOKENS.some((token) => token.id === classId))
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
        alphaLayers: token.alphaLayers,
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
  if (isPersonal(miniId)) return { url: personalUrl(miniId), scale: 1, height: sizeScale("medium") };
  return MINI_MANIFEST[miniId] ?? (miniId === "dragao-codex" || miniId === "dragao-opus" ? MINI_MANIFEST["dragao-vermelho"] : null);
}
