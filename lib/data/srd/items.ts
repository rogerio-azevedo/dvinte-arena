import type { Ability, GearKey } from "@/lib/rules/types";
import { ARMORS, SHIELDS, WEAPONS, getArmor, getShield, getWeapon, type ArmorDef, type WeaponDef } from "./equipment";
import { MAGIC_ITEMS } from "./magic-items";

export type ItemSlot =
  | "weapon"
  | "armor"
  | "shield"
  | "head"
  | "neck"
  | "shoulders"
  | "arms"
  | "hands"
  | "ring"
  | "feet";

export type ItemBonus =
  | { kind: "armor" | "shield" | "natural" | "deflection" | "resistance" | "speed" | "enhancement"; amount: number }
  | { kind: "ability"; ability: Ability; amount: number }
  | { kind: "skill"; skillId: string; amount: number };

export interface CatalogItem {
  id: string;
  name: string;
  slot: ItemSlot;
  summary: string;
  price: number;
  magical: boolean;
  twoHanded?: boolean;
  proficiency?: "simple" | "martial";
  armorKind?: ArmorDef["kind"];
  baseId?: string;
  bonuses: ItemBonus[];
}

const MUNDANE_ITEMS: CatalogItem[] = [
  ...WEAPONS.map((weapon) => ({
    id: weapon.id,
    name: weapon.name,
    slot: "weapon" as const,
    summary: `${weapon.damageMedium}, ${weapon.kind === "ranged" ? "distância" : "corpo a corpo"}${weapon.twoHanded ? ", duas mãos" : ""}.`,
    price: 0,
    magical: false,
    twoHanded: weapon.twoHanded,
    proficiency: weapon.proficiency,
    baseId: weapon.id,
    bonuses: [],
  })),
  ...ARMORS.filter((armor) => armor.id !== "none").map((armor) => ({
    id: armor.id,
    name: armor.name,
    slot: "armor" as const,
    summary: `+${armor.armorBonus} de armadura na CA.`,
    price: 0,
    magical: false,
    armorKind: armor.kind,
    baseId: armor.id,
    bonuses: [],
  })),
  ...SHIELDS.filter((shield) => shield.id !== "none").map((shield) => ({
    id: shield.id,
    name: shield.name,
    slot: "shield" as const,
    summary: `+${shield.armorBonus} de escudo na CA.`,
    price: 0,
    magical: false,
    armorKind: shield.kind,
    baseId: shield.id,
    bonuses: [],
  })),
];

const CATALOG = [...MAGIC_ITEMS, ...MUNDANE_ITEMS];

export function getCatalogItem(id: string | null | undefined): CatalogItem | null {
  if (!id || id === "none") return null;
  return CATALOG.find((item) => item.id === id) ?? null;
}

export function listCatalogItems(): CatalogItem[] {
  return CATALOG;
}

function bonusAmount(item: CatalogItem | null, kind: "enhancement"): number {
  if (!item) return 0;
  return item.bonuses.reduce((total, bonus) => (bonus.kind === kind ? total + bonus.amount : total), 0);
}

export interface Loadout {
  weapon: WeaponDef;
  armor: ArmorDef;
  shield: ArmorDef;
  weaponLabel: string;
  armorLabel: string;
  shieldLabel: string;
  abilities: Partial<Record<Ability, number>>;
  armorBonus: number;
  shieldBonus: number;
  natural: number;
  deflection: number;
  resistance: number;
  speedBonus: number;
  skills: Record<string, number>;
  weaponAttack: number;
  weaponDamage: number;
  armorCheck: number;
}

export function resolveLoadout(build: {
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  gear?: Partial<Record<GearKey, string>>;
}): Loadout {
  const weaponItem = getCatalogItem(build.weaponId);
  const armorItem = getCatalogItem(build.armorId);
  const shieldItem = getCatalogItem(build.shieldId);
  const weapon = getWeapon(weaponItem?.baseId ?? build.weaponId);
  const armor = getArmor(armorItem?.baseId ?? build.armorId);
  const shield = getShield(shieldItem?.baseId ?? build.shieldId);
  const abilities: Partial<Record<Ability, number>> = {};
  const skills: Record<string, number> = {};
  let natural = 0;
  let deflection = 0;
  let resistance = 0;
  let speedBonus = 0;
  let extraArmor = 0;
  let extraShield = 0;

  for (const id of Object.values(build.gear ?? {})) {
    const item = getCatalogItem(id);
    if (!item) continue;
    for (const bonus of item.bonuses) {
      if (bonus.kind === "ability") {
        abilities[bonus.ability] = Math.max(abilities[bonus.ability] ?? 0, bonus.amount);
      } else if (bonus.kind === "skill") {
        skills[bonus.skillId] = Math.max(skills[bonus.skillId] ?? 0, bonus.amount);
      } else if (bonus.kind === "natural") natural = Math.max(natural, bonus.amount);
      else if (bonus.kind === "deflection") deflection = Math.max(deflection, bonus.amount);
      else if (bonus.kind === "resistance") resistance = Math.max(resistance, bonus.amount);
      else if (bonus.kind === "speed") speedBonus = Math.max(speedBonus, bonus.amount);
      else if (bonus.kind === "armor") extraArmor = Math.max(extraArmor, bonus.amount);
      else if (bonus.kind === "shield") extraShield = Math.max(extraShield, bonus.amount);
    }
  }

  return {
    weapon,
    armor,
    shield,
    weaponLabel: weaponItem?.name ?? weapon.name,
    armorLabel: armor.id === "none" ? armor.name : (armorItem?.name ?? armor.name),
    shieldLabel: shield.id === "none" ? shield.name : (shieldItem?.name ?? shield.name),
    abilities,
    armorBonus: Math.max(armor.armorBonus + bonusAmount(armorItem, "enhancement"), extraArmor),
    shieldBonus: Math.max(shield.armorBonus + bonusAmount(shieldItem, "enhancement"), extraShield),
    natural,
    deflection,
    resistance,
    speedBonus,
    skills,
    weaponAttack: bonusAmount(weaponItem, "enhancement"),
    weaponDamage: bonusAmount(weaponItem, "enhancement"),
    armorCheck: armor.checkPenalty + shield.checkPenalty,
  };
}
