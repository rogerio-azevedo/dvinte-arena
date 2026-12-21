import { miniSpec } from "@/lib/minis/manifest";
import { KAYKIT_GENERIC_ENEMY } from "@/lib/minis/kaykit";
import { MONSTERS } from "./monsters";

export type TokenStatus = "unique" | "generic" | "missing";

export interface MonsterCatalogEntry {
  id: string;
  name: string;
  cr: number;
  size: MonsterDefSize;
  typeLabel: string;
  hp: number;
  token: TokenStatus;
}

type MonsterDefSize = (typeof MONSTERS)[number]["size"];

export function tokenStatus(miniId: string): TokenStatus {
  const spec = miniSpec(miniId);
  if (!spec) return "missing";
  if (spec.url === KAYKIT_GENERIC_ENEMY) return "generic";
  return "unique";
}

export function listMonsterCatalog(): MonsterCatalogEntry[] {
  return MONSTERS.filter((monster) => !isLegacyAlias(monster.id)).map((monster) => ({
    id: monster.id,
    name: monster.name,
    cr: monster.cr,
    size: monster.size,
    typeLabel: monster.type,
    hp: monster.hp,
    token: tokenStatus(monster.id),
  }));
}

function isLegacyAlias(id: string): boolean {
  return [
    "kobold",
    "goblin",
    "skeleton",
    "orc",
    "zombie",
    "hobgoblin",
  ].includes(id);
}
