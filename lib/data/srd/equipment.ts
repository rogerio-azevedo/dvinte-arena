import type { AttackKind, DamageType } from "@/lib/rules/types";

export interface WeaponDef {
  id: string;
  name: string;
  proficiency: "simple" | "martial";
  kind: AttackKind;
  damageMedium: string;
  damageSmall: string;
  damageType: DamageType;
  critRange: number;
  critMultiplier: number;
  rangeIncrement: number;
  twoHanded: boolean;
  light?: boolean;
  finesse?: boolean;
  /** Besta: utilizável mesmo enquanto o personagem está caído (SRD 3.5). */
  crossbow?: boolean;
  /** Preço de mercado em peças de ouro. */
  price: number;
}

export interface ArmorDef {
  id: string;
  name: string;
  kind: "light" | "medium" | "heavy" | "shield";
  armorBonus: number;
  maxDex: number | null;
  checkPenalty: number;
  spellFailure: number;
  /** Preço de mercado em peças de ouro. */
  price: number;
}

export const WEAPONS: WeaponDef[] = [
  {
    id: "dagger",
    name: "Adaga",
    proficiency: "simple",
    kind: "melee",
    damageMedium: "1d4",
    damageSmall: "1d3",
    damageType: "piercing",
    critRange: 19,
    critMultiplier: 2,
    rangeIncrement: 10,
    twoHanded: false,
    light: true,
    finesse: true,
    price: 2,
  },
  {
    id: "mace",
    name: "Maça",
    proficiency: "simple",
    kind: "melee",
    damageMedium: "1d8",
    damageSmall: "1d6",
    damageType: "bludgeoning",
    critRange: 20,
    critMultiplier: 2,
    rangeIncrement: 0,
    twoHanded: false,
    price: 12,
  },
  {
    id: "quarterstaff",
    name: "Bordão",
    proficiency: "simple",
    kind: "melee",
    damageMedium: "1d6",
    damageSmall: "1d4",
    damageType: "bludgeoning",
    critRange: 20,
    critMultiplier: 2,
    rangeIncrement: 0,
    twoHanded: true,
    price: 0,
  },
  {
    id: "shortspear",
    name: "Lança curta",
    proficiency: "simple",
    kind: "melee",
    damageMedium: "1d6",
    damageSmall: "1d4",
    damageType: "piercing",
    critRange: 20,
    critMultiplier: 2,
    rangeIncrement: 20,
    twoHanded: false,
    price: 1,
  },
  {
    id: "longsword",
    name: "Espada longa",
    proficiency: "martial",
    kind: "melee",
    damageMedium: "1d8",
    damageSmall: "1d6",
    damageType: "slashing",
    critRange: 19,
    critMultiplier: 2,
    rangeIncrement: 0,
    twoHanded: false,
    price: 15,
  },
  {
    id: "greatsword",
    name: "Espada larga",
    proficiency: "martial",
    kind: "melee",
    damageMedium: "2d6",
    damageSmall: "1d10",
    damageType: "slashing",
    critRange: 19,
    critMultiplier: 2,
    rangeIncrement: 0,
    twoHanded: true,
    price: 50,
  },
  {
    id: "battleaxe",
    name: "Machado de batalha",
    proficiency: "martial",
    kind: "melee",
    damageMedium: "1d8",
    damageSmall: "1d6",
    damageType: "slashing",
    critRange: 20,
    critMultiplier: 3,
    rangeIncrement: 0,
    twoHanded: false,
    price: 10,
  },
  {
    id: "rapier",
    name: "Rapieira",
    proficiency: "martial",
    kind: "melee",
    damageMedium: "1d6",
    damageSmall: "1d4",
    damageType: "piercing",
    critRange: 18,
    critMultiplier: 2,
    rangeIncrement: 0,
    twoHanded: false,
    finesse: true,
    price: 20,
  },
  {
    id: "longbow",
    name: "Arco longo",
    proficiency: "martial",
    kind: "ranged",
    damageMedium: "1d8",
    damageSmall: "1d6",
    damageType: "piercing",
    critRange: 20,
    critMultiplier: 3,
    rangeIncrement: 100,
    twoHanded: true,
    price: 75,
  },
  {
    id: "shortbow",
    name: "Arco curto",
    proficiency: "martial",
    kind: "ranged",
    damageMedium: "1d6",
    damageSmall: "1d4",
    damageType: "piercing",
    critRange: 20,
    critMultiplier: 3,
    rangeIncrement: 60,
    twoHanded: true,
    price: 30,
  },
  {
    id: "light-crossbow",
    name: "Besta leve",
    proficiency: "simple",
    kind: "ranged",
    damageMedium: "1d8",
    damageSmall: "1d6",
    damageType: "piercing",
    critRange: 19,
    critMultiplier: 2,
    rangeIncrement: 80,
    twoHanded: true,
    crossbow: true,
    price: 35,
  },
];

export const ARMORS: ArmorDef[] = [
  { id: "none", name: "Sem armadura", kind: "light", armorBonus: 0, maxDex: null, checkPenalty: 0, spellFailure: 0, price: 0 },
  { id: "padded", name: "Acolchoada", kind: "light", armorBonus: 1, maxDex: 8, checkPenalty: 0, spellFailure: 5, price: 5 },
  { id: "leather", name: "Couro", kind: "light", armorBonus: 2, maxDex: 6, checkPenalty: 0, spellFailure: 10, price: 10 },
  { id: "studded-leather", name: "Couro batido", kind: "light", armorBonus: 3, maxDex: 5, checkPenalty: -1, spellFailure: 15, price: 25 },
  { id: "chain-shirt", name: "Camisão de malha", kind: "light", armorBonus: 4, maxDex: 4, checkPenalty: -2, spellFailure: 20, price: 100 },
  { id: "chainmail", name: "Cota de malha", kind: "medium", armorBonus: 5, maxDex: 2, checkPenalty: -5, spellFailure: 30, price: 150 },
  { id: "breastplate", name: "Peitoral de aço", kind: "medium", armorBonus: 5, maxDex: 3, checkPenalty: -4, spellFailure: 25, price: 200 },
  { id: "banded-mail", name: "Loriga segmentada", kind: "heavy", armorBonus: 6, maxDex: 1, checkPenalty: -6, spellFailure: 35, price: 250 },
  { id: "half-plate", name: "Meia-armadura", kind: "heavy", armorBonus: 7, maxDex: 0, checkPenalty: -7, spellFailure: 40, price: 600 },
  { id: "full-plate", name: "Armadura completa", kind: "heavy", armorBonus: 8, maxDex: 1, checkPenalty: -6, spellFailure: 35, price: 1500 },
];

export const SHIELDS: ArmorDef[] = [
  { id: "none", name: "Sem escudo", kind: "shield", armorBonus: 0, maxDex: null, checkPenalty: 0, spellFailure: 0, price: 0 },
  { id: "buckler", name: "Broquel", kind: "shield", armorBonus: 1, maxDex: null, checkPenalty: -1, spellFailure: 5, price: 15 },
  { id: "light-wooden", name: "Escudo leve de madeira", kind: "shield", armorBonus: 1, maxDex: null, checkPenalty: -1, spellFailure: 5, price: 3 },
  { id: "heavy-steel", name: "Escudo pesado de aço", kind: "shield", armorBonus: 2, maxDex: null, checkPenalty: -2, spellFailure: 15, price: 20 },
];

export function getWeapon(id: string): WeaponDef {
  const weapon = WEAPONS.find((item) => item.id === id);
  if (!weapon) throw new Error(`Arma desconhecida: ${id}`);
  return weapon;
}

export function getArmor(id: string | null): ArmorDef {
  if (!id || id === "none") return ARMORS[0];
  const armor = ARMORS.find((item) => item.id === id);
  if (!armor) throw new Error(`Armadura desconhecida: ${id}`);
  return armor;
}

export function getShield(id: string | null): ArmorDef {
  if (!id || id === "none") return SHIELDS[0];
  const shield = SHIELDS.find((item) => item.id === id);
  if (!shield) throw new Error(`Escudo desconhecido: ${id}`);
  return shield;
}
