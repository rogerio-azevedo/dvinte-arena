import type { AbilityScores, AttackProfile, Size } from "@/lib/rules/types";

export interface MonsterDef {
  id: string;
  name: string;
  cr: number;
  size: Size;
  type: string;
  abilities: AbilityScores;
  hp: number;
  armorBonus: number;
  shieldBonus: number;
  naturalArmor: number;
  bab: number;
  speed: number;
  reachFeet: number;
  intelligence: number;
  saves: { fort: number; ref: number; will: number };
  attacks: AttackProfile[];
  damageReduction: number;
  spellResistance: number;
  undead: boolean;
  construct: boolean;
  aquatic: boolean;
  archetype: "horde" | "brute" | "skirmisher" | "caster" | "soldier";
  hitDice?: string;
  speedText?: string;
  armorClassText?: string;
  reachText?: string;
  fullAttackText?: string;
  specialAttacksText?: string;
  specialQualitiesText?: string;
}
