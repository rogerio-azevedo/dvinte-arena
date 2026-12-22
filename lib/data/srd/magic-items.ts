import type { Ability } from "@/lib/rules/types";
import { ARMORS, SHIELDS, WEAPONS } from "./equipment";
import type { CatalogItem, ItemBonus } from "./items";

const WEAPON_MAGIC = [0, 2000, 8000, 18000, 32000, 50000];
const ARMOR_MAGIC = [0, 1000, 4000, 9000, 16000, 25000];

function enhancement(amount: number): ItemBonus {
  return { kind: "enhancement", amount };
}

function ability(abilityId: Ability, amount: number): ItemBonus {
  return { kind: "ability", ability: abilityId, amount };
}

const WONDROUS: CatalogItem[] = [
  {
    id: "ring-protection-1",
    name: "Anel de Proteção +1",
    slot: "ring",
    summary: "+1 de deflexão na CA.",
    price: 2000,
    magical: true,
    bonuses: [{ kind: "deflection", amount: 1 }],
  },
  {
    id: "ring-force-shield",
    name: "Anel do Escudo de Energia",
    slot: "ring",
    summary: "+2 de escudo na CA, sem penalidade de armadura.",
    price: 8500,
    magical: true,
    bonuses: [{ kind: "shield", amount: 2 }],
  },
  {
    id: "amulet-natural-armor-1",
    name: "Amuleto de Armadura Natural +1",
    slot: "neck",
    summary: "+1 de armadura natural na CA.",
    price: 2000,
    magical: true,
    bonuses: [{ kind: "natural", amount: 1 }],
  },
  {
    id: "amulet-health-2",
    name: "Amuleto de Saúde +2",
    slot: "neck",
    summary: "+2 de aprimoramento em Constituição.",
    price: 4000,
    magical: true,
    bonuses: [ability("con", 2)],
  },
  {
    id: "periapt-wisdom-2",
    name: "Periapto da Sabedoria +2",
    slot: "neck",
    summary: "+2 de aprimoramento em Sabedoria.",
    price: 4000,
    magical: true,
    bonuses: [ability("wis", 2)],
  },
  {
    id: "cloak-resistance-1",
    name: "Manto da Resistência +1",
    slot: "shoulders",
    summary: "+1 de resistência em todos os testes.",
    price: 1000,
    magical: true,
    bonuses: [{ kind: "resistance", amount: 1 }],
  },
  {
    id: "bracers-armor-1",
    name: "Braçadeiras da Armadura +1",
    slot: "arms",
    summary: "+1 de armadura na CA. Não soma com armadura vestida.",
    price: 1000,
    magical: true,
    bonuses: [{ kind: "armor", amount: 1 }],
  },
  {
    id: "gauntlets-ogre-power",
    name: "Manoplas da Força do Ogro",
    slot: "hands",
    summary: "+2 de aprimoramento em Força.",
    price: 4000,
    magical: true,
    bonuses: [ability("str", 2)],
  },
  {
    id: "gloves-dexterity-2",
    name: "Luvas da Destreza +2",
    slot: "hands",
    summary: "+2 de aprimoramento em Destreza.",
    price: 4000,
    magical: true,
    bonuses: [ability("dex", 2)],
  },
  {
    id: "headband-intellect-2",
    name: "Faixa do Intelecto +2",
    slot: "head",
    summary: "+2 de aprimoramento em Inteligência.",
    price: 4000,
    magical: true,
    bonuses: [ability("int", 2)],
  },
  {
    id: "boots-striding",
    name: "Botas de Caminhar e Saltar",
    slot: "feet",
    summary: "Deslocamento +3 m e +10 em Saltar.",
    price: 5500,
    magical: true,
    bonuses: [
      { kind: "speed", amount: 10 },
      { kind: "skill", skillId: "jump", amount: 10 },
    ],
  },
];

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
