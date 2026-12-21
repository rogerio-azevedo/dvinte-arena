import type { Ability } from "@/lib/rules/types";
import { ARMORS, SHIELDS, WEAPONS } from "./equipment";
import type { CatalogItem, ItemBonus } from "./items";

const WEAPON_COST: Record<string, number> = {
  dagger: 2,
  mace: 5,
  quarterstaff: 0,
  shortspear: 1,
  longsword: 15,
  greatsword: 50,
  battleaxe: 10,
  rapier: 20,
  shortbow: 30,
  longbow: 75,
  "light-crossbow": 35,
};

const ARMOR_COST: Record<string, number> = {
  padded: 5,
  leather: 10,
  "studded-leather": 25,
  "chain-shirt": 100,
  chainmail: 150,
  breastplate: 200,
  "banded-mail": 250,
  "half-plate": 600,
  "full-plate": 1500,
};

const SHIELD_COST: Record<string, number> = {
  buckler: 15,
  "light-wooden": 3,
  "heavy-steel": 20,
};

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

function plusOneGear(): CatalogItem[] {
  const weapons = WEAPONS.map((weapon) => ({
    id: `plus1-${weapon.id}`,
    name: `${weapon.name} +1`,
    slot: "weapon" as const,
    summary: `Aprimoramento +1 em ataque e dano. Dano ${weapon.damageMedium}.`,
    price: 2000 + (WEAPON_COST[weapon.id] ?? 0),
    magical: true,
    twoHanded: weapon.twoHanded,
    proficiency: weapon.proficiency,
    baseId: weapon.id,
    bonuses: [enhancement(1)],
  }));
  const armors = ARMORS.filter((armor) => armor.id !== "none").map((armor) => ({
    id: `plus1-${armor.id}`,
    name: `${armor.name} +1`,
    slot: "armor" as const,
    summary: `Bônus de armadura +${armor.armorBonus + 1}.`,
    price: 1000 + (ARMOR_COST[armor.id] ?? 0),
    magical: true,
    armorKind: armor.kind,
    baseId: armor.id,
    bonuses: [enhancement(1)],
  }));
  const shields = SHIELDS.filter((shield) => shield.id !== "none").map((shield) => ({
    id: `plus1-${shield.id}`,
    name: `${shield.name} +1`,
    slot: "shield" as const,
    summary: `Bônus de escudo +${shield.armorBonus + 1}.`,
    price: 1000 + (SHIELD_COST[shield.id] ?? 0),
    magical: true,
    armorKind: shield.kind,
    baseId: shield.id,
    bonuses: [enhancement(1)],
  }));
  return [...weapons, ...armors, ...shields];
}

export const MAGIC_ITEMS: CatalogItem[] = [...WONDROUS, ...plusOneGear()];

export function isMagicItemId(id: string | null | undefined): boolean {
  if (!id) return false;
  return MAGIC_ITEMS.some((item) => item.id === id);
}
