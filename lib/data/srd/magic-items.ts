import { getLegacyMagicItemFromCompendium } from "@/lib/data/compendium/adapters";
import { ARMORS, SHIELDS, WEAPONS } from "./equipment";
import type { CatalogItem, ItemBonus } from "./items";

const WEAPON_MAGIC = [0, 2000, 8000, 18000, 32000, 50000];
const ARMOR_MAGIC = [0, 1000, 4000, 9000, 16000, 25000];

function enhancement(amount: number): ItemBonus {
  return { kind: "enhancement", amount };
}

const LEGACY_WONDROUS_IDS = [
  "ring-protection-1",
  "ring-force-shield",
  "amulet-natural-armor-1",
  "amulet-health-2",
  "periapt-wisdom-2",
  "cloak-resistance-1",
  "bracers-armor-1",
  "gauntlets-ogre-power",
  "gloves-dexterity-2",
  "headband-intellect-2",
  "boots-striding",
] as const;

const WONDROUS: CatalogItem[] = LEGACY_WONDROUS_IDS.map((id) =>
  getLegacyMagicItemFromCompendium(id),
);

function enhancedGear(): CatalogItem[] {
  const items: CatalogItem[] = [];
  for (let plus = 1; plus <= 5; plus += 1) {
    for (const weapon of WEAPONS) {
      items.push({
        id: `plus${plus}-${weapon.id}`,
        name: `${weapon.name} +${plus}`,
        slot: "weapon",
        summary: `Aprimoramento +${plus} em ataque e dano. Dano ${weapon.damageMedium}.`,
        price: weapon.price + 300 + WEAPON_MAGIC[plus]!,
        magical: true,
        twoHanded: weapon.twoHanded,
        proficiency: weapon.proficiency,
        baseId: weapon.id,
        bonuses: [enhancement(plus)],
      });
    }
    for (const armor of ARMORS.filter((item) => item.id !== "none")) {
      items.push({
        id: `plus${plus}-${armor.id}`,
        name: `${armor.name} +${plus}`,
        slot: "armor",
        summary: `Bônus de armadura +${armor.armorBonus + plus}.`,
        price: armor.price + 150 + ARMOR_MAGIC[plus]!,
        magical: true,
        armorKind: armor.kind,
        baseId: armor.id,
        bonuses: [enhancement(plus)],
      });
    }
    for (const shield of SHIELDS.filter((item) => item.id !== "none")) {
      items.push({
        id: `plus${plus}-${shield.id}`,
        name: `${shield.name} +${plus}`,
        slot: "shield",
        summary: `Bônus de escudo +${shield.armorBonus + plus}.`,
        price: shield.price + 150 + ARMOR_MAGIC[plus]!,
        magical: true,
        armorKind: shield.kind,
        baseId: shield.id,
        bonuses: [enhancement(plus)],
      });
    }
  }
  return items;
}

function masterworkGear(): CatalogItem[] {
  const weapons = WEAPONS.map((weapon) => ({
    id: `mw-${weapon.id}`,
    name: `${weapon.name} obra-prima`,
    slot: "weapon" as const,
    summary: `Obra-prima: +1 de aprimoramento no ataque. Dano ${weapon.damageMedium}.`,
    price: weapon.price + 300,
    magical: false,
    twoHanded: weapon.twoHanded,
    proficiency: weapon.proficiency,
    baseId: weapon.id,
    bonuses: [{ kind: "masterwork" as const, amount: 1 }],
  }));
  const armors = ARMORS.filter((armor) => armor.id !== "none").map((armor) => ({
    id: `mw-${armor.id}`,
    name: `${armor.name} obra-prima`,
    slot: "armor" as const,
    summary: `Obra-prima: penalidade de armadura reduzida em 1. +${armor.armorBonus} de armadura.`,
    price: armor.price + 150,
    magical: false,
    armorKind: armor.kind,
    baseId: armor.id,
    bonuses: [{ kind: "masterwork" as const, amount: 1 }],
  }));
  const shields = SHIELDS.filter((shield) => shield.id !== "none").map((shield) => ({
    id: `mw-${shield.id}`,
    name: `${shield.name} obra-prima`,
    slot: "shield" as const,
    summary: `Obra-prima: penalidade reduzida em 1. +${shield.armorBonus} de escudo.`,
    price: shield.price + 150,
    magical: false,
    armorKind: shield.kind,
    baseId: shield.id,
    bonuses: [{ kind: "masterwork" as const, amount: 1 }],
  }));
  return [...weapons, ...armors, ...shields];
}

export const MASTERWORK_ITEMS: CatalogItem[] = masterworkGear();
export const MAGIC_ITEMS: CatalogItem[] = [...WONDROUS, ...enhancedGear()];

export function isMagicItemId(id: string | null | undefined): boolean {
  if (!id) return false;
  return MAGIC_ITEMS.some((item) => item.id === id);
}
