import type {
  AbilityScores,
  AbilitySpec,
  AttackProfile,
  DamageType,
  NaturalSlot,
  Size,
  TacticalProfile,
} from "@/lib/rules/types";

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
  deflectionBonus?: number;
  miscAcBonus?: number;
  bab: number;
  speed: number;
  reachFeet: number;
  intelligence: number;
  saves: { fort: number; ref: number; will: number };
  attacks: AttackProfile[];
  damageReduction: number;
  damageReductionBypass?: string;
  spellResistance: number;
  undead: boolean;
  construct: boolean;
  swarm?: boolean;
  amorphous?: boolean;
  allAroundVision?: boolean;
  critImmune?: boolean;
  aquatic: boolean;
  archetype: "horde" | "brute" | "skirmisher" | "caster" | "soldier";
  hitDice?: string;
  speedText?: string;
  armorClassText?: string;
  reachText?: string;
  fullAttackText?: string;
  specialAttacksText?: string;
  specialQualitiesText?: string;
  /** Curated D&D 3.5 overlay fields (never regex-inferred). */
  naturalSlots?: NaturalSlot[];
  abilitiesSpec?: AbilitySpec[];
  tacticalProfile?: TacticalProfile;
  grappleBonus?: number;
  tripStabilityBonus?: number;
  incorporeal?: boolean;
  extraStandardPerRound?: number;
  damageImmunities?: DamageType[];
  damageVulnerabilities?: DamageType[];
  damageResistances?: Partial<Record<DamageType, number>>;
}
