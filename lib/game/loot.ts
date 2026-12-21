import { MAGIC_ITEMS, type CatalogItem } from "@/lib/data/srd";
import { createRng } from "@/lib/rules/dice";
import type { CharacterBuild } from "@/lib/rules/types";
import { canUseItem, ownedItemIds } from "./inventory";

export const LOOT_RULES = {
  oddChance: 0.35,
  priceCap(stage: number): number {
    if (stage <= 3) return 1500;
    if (stage <= 6) return 2500;
    return 8500;
  },
};

export function lootPool(build: CharacterBuild, stage: number): CatalogItem[] {
  const cap = LOOT_RULES.priceCap(stage);
  const owned = ownedItemIds(build);
  return MAGIC_ITEMS.filter((item) => item.price <= cap && item.price > 0 && !owned.has(item.id) && canUseItem(build, item));
}

export function rollLoot(input: {
  build: CharacterBuild;
  stage: number;
  seed: number;
  index: number;
}): string[] {
  const pool = lootPool(input.build, input.stage);
  const rng = createRng((input.seed + input.stage * 997 + input.index * 131) >>> 0);
  const guaranteed = input.stage % 2 === 0;
  if (!guaranteed && rng.next() >= LOOT_RULES.oddChance) return [];
  if (pool.length === 0) return [];
  const pick = pool[Math.floor(rng.next() * pool.length)]!;
  return [pick.id];
}
