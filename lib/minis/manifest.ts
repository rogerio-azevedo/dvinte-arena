import type { Size } from "@/lib/rules/types";

export interface MiniSpec {
  url: string;
  scale: number;
  height: number;
}

const MINI_IDS = [
  "fighter",
  "cleric",
  "rogue",
  "wizard",
  "kobold",
  "goblin",
  "dire-rat",
  "skeleton",
  "orc",
  "zombie",
  "hobgoblin",
  "wolf",
  "gnoll",
  "ghoul",
  "stirge",
  "bugbear",
  "worg",
  "ogre",
  "dire-wolf",
  "owlbear",
  "human-warrior",
  "goblin-adept",
] as const;

export const MINI_MANIFEST: Record<string, MiniSpec> = Object.fromEntries(
  MINI_IDS.map((id) => [id, { url: `/minis/${id}.glb`, scale: 1, height: 0.9 }]),
);

export function miniSpec(miniId: string | undefined): MiniSpec | null {
  if (!miniId) return null;
  return MINI_MANIFEST[miniId] ?? null;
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
