import {
  getLegacyArmorFromCompendium,
  getLegacyShieldFromCompendium,
  getLegacyWeaponFromCompendium,
} from "@/lib/data/compendium/adapters";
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

const LEGACY_WEAPON_IDS = [
  "dagger",
  "mace",
  "quarterstaff",
  "shortspear",
  "longsword",
  "greatsword",
  "battleaxe",
  "rapier",
  "longbow",
  "shortbow",
  "light-crossbow",
] as const;

const LEGACY_ARMOR_IDS = [
  "padded",
  "leather",
  "studded-leather",
  "chain-shirt",
  "chainmail",
  "breastplate",
  "banded-mail",
  "half-plate",
  "full-plate",
] as const;

const LEGACY_SHIELD_IDS = ["buckler", "light-wooden", "heavy-steel"] as const;

export const WEAPONS: WeaponDef[] = LEGACY_WEAPON_IDS.map((id) =>
  getLegacyWeaponFromCompendium(id),
);

/** Canonical explicit base weapon support without changing the historical random gear pool. */
export const EXPLICIT_WEAPONS: WeaponDef[] = [getLegacyWeaponFromCompendium("scimitar")];

export function explicitWeaponsForClass(cls: {weaponProficiency:"simple"|"martial";extraWeaponProficiencies?:readonly string[]}): WeaponDef[] {
  return EXPLICIT_WEAPONS.filter(w=>w.proficiency==="simple"||cls.weaponProficiency==="martial"||cls.extraWeaponProficiencies?.includes(w.id));
}

export const ARMORS: ArmorDef[] = [
  { id: "none", name: "Sem armadura", kind: "light", armorBonus: 0, maxDex: null, checkPenalty: 0, spellFailure: 0, price: 0 },
  ...LEGACY_ARMOR_IDS.map((id) => getLegacyArmorFromCompendium(id)),
];

export const SHIELDS: ArmorDef[] = [
  { id: "none", name: "Sem escudo", kind: "shield", armorBonus: 0, maxDex: null, checkPenalty: 0, spellFailure: 0, price: 0 },
  ...LEGACY_SHIELD_IDS.map((id) => getLegacyShieldFromCompendium(id)),
];

export function getWeapon(id: string): WeaponDef {
  const weapon = WEAPONS.find((item) => item.id === id) ?? EXPLICIT_WEAPONS.find((item) => item.id === id);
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
