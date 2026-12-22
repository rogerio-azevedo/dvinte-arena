import { abilityModifier } from "../character";
import type {
  AbilityScores,
  AttackProfile,
  Combatant,
  Condition,
  Position,
  Size,
  Team,
} from "../types";

export function makeCombatant(input: {
  id: string;
  name: string;
  team: Team;
  position: Position;
  abilities: AbilityScores;
  hp: number;
  bab: number;
  attacks: AttackProfile[];
  kind?: "pc" | "monster";
  miniId?: string;
  ownerId?: string;
  size?: Size;
  armorBonus?: number;
  shieldBonus?: number;
  naturalArmor?: number;
  maxDex?: number | null;
  speed?: number;
  reachFeet?: number;
  feats?: string[];
  sneakAttackDice?: number;
  intelligence?: number;
  cr?: number;
  damageReduction?: number;
  undead?: boolean;
  construct?: boolean;
  spells?: Combatant["spells"];
  spellSlots?: Combatant["spellSlots"];
  casterLevel?: number;
  spellcasting?: Combatant["spellcasting"];
  spellAbility?: Combatant["spellAbility"];
  level?: number;
  favoredEnemy?: string;
  creatureType?: string;
  rageRemaining?: number;
  smiteRemaining?: number;
  layOnHands?: number;
  uncannyDodge?: boolean;
  conditions?: Condition[];
  spellResistance?: number;
  spellFocusSchool?: string;
  spellPenetration?: number;
  concentration?: number;
}): Combatant {
  const size = input.size ?? "medium";
  const dexMod = abilityModifier(input.abilities.dex);
  return {
    id: input.id,
    name: input.name,
    team: input.team,
    ownerId: input.ownerId,
    kind: input.kind ?? (input.team === "party" ? "pc" : "monster"),
    miniId: input.miniId,
    size,
    reachFeet: input.reachFeet ?? (size === "large" ? 10 : 5),
    abilities: input.abilities,
    hp: input.hp,
    maxHp: input.hp,
    armorBonus: input.armorBonus ?? 0,
    shieldBonus: input.shieldBonus ?? 0,
    naturalArmor: input.naturalArmor ?? 0,
    deflection: 0,
    dodge: 0,
    maxDex: input.maxDex ?? null,
    bab: input.bab,
    initiativeBonus: dexMod + (input.feats?.includes("improved-initiative") ? 4 : 0),
    saves: {
      fort: abilityModifier(input.abilities.con),
      ref: dexMod,
      will: abilityModifier(input.abilities.wis),
    },
    speed: input.speed ?? (size === "small" ? 20 : 30),
    attacks: input.attacks,
    spareWeapons: [],
    consumables: [],
    usedItems: [],
    wornShieldBonus: input.shieldBonus ?? 0,
    spellShieldBonus: 0,
    burning: 0,
    position: input.position,
    conditions: input.conditions ?? [],
    feats: input.feats ?? [],
    sneakAttackDice: input.sneakAttackDice ?? 0,
    spells: input.spells ?? [],
    spellSlots: input.spellSlots ?? [],
    casterLevel: input.casterLevel ?? 0,
    spellcasting: input.spellcasting ?? "none",
    spellAbility: input.spellAbility ?? "int",
    level: input.level ?? 1,
    favoredEnemy: input.favoredEnemy,
    creatureType: input.creatureType,
    rageRemaining: input.rageRemaining ?? 0,
    rageRounds: 0,
    rageHpBonus: 0,
    smiteRemaining: input.smiteRemaining ?? 0,
    smiteArmed: false,
    layOnHands: input.layOnHands ?? 0,
    uncannyDodge: input.uncannyDodge ?? false,
    intelligence: input.intelligence ?? input.abilities.int,
    cr: input.cr ?? 1,
    damageReduction: input.damageReduction ?? 0,
    undead: input.undead ?? false,
    construct: input.construct ?? false,
    spellResistance: input.spellResistance ?? 0,
    spellFocusSchool: input.spellFocusSchool,
    spellPenetration: input.spellPenetration ?? 0,
    concentration: input.concentration,
    powerAttack: 0,
    combatExpertise: 0,
    cleavesUsed: 0,
    aooRemaining: 1 + (input.feats?.includes("combat-reflexes") ? Math.max(0, dexMod) : 0),
    usedStandard: false,
    usedMove: false,
    usedFullRound: false,
    fiveFootStepUsed: false,
    movedThisTurn: false,
    movedFeet: 0,
    flatFooted: true,
  };
}
