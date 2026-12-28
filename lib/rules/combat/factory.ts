import { abilityModifier } from "../character";
import { parseTurnResistance } from "../turn-undead";
import { parseSrdHitDiceCount } from "../sleep-allocation";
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
  hitDiceText?: string;
  hitDiceCount?: number;
  turnResistance?: number;
  specialQualitiesText?: string;
  nonlethalDamage?: number;
  nonlethalImmune?: boolean;
  justiciarLevel?: number;
  druidLevel?: number;
  warshaperLevel?: number;
  unlimitedShapeshiftSource?: boolean;
  wildShapeUsesMax?: number;
  wildShapeUsesRemaining?: number;
  familiarWildShapeFormIds?: string[];
  familiarDragonFormIds?: Combatant["familiarDragonFormIds"];
  familiarDragonColors?: Combatant["familiarDragonColors"];
  armorDragonshapeInstance?: Combatant["armorDragonshapeInstance"];
  armorDragonshapeCharges?: Combatant["armorDragonshapeCharges"];
  dragonshapePolicy?: Combatant["dragonshapePolicy"];
  equipmentAbilityBonuses?: Partial<AbilityScores>;
  useRope?: number;
  restraints?: Combatant["restraints"];
  restraint?: Combatant["restraint"];
  bab: number;
  attacks: AttackProfile[];
  kind?: "pc" | "monster";
  miniId?: string;
  portrait?: Combatant["portrait"];
  ownerId?: string;
  companionMeta?: Combatant["companionMeta"];
  size?: Size;
  armorBonus?: number;
  shieldBonus?: number;
  naturalArmor?: number;
  naturalArmorEnhancement?: number;
  deflection?: number;
  dodge?: number;
  maxDex?: number | null;
  speed?: number;
  reachFeet?: number;
  feats?: string[];
  sneakAttackDice?: number;
  intelligence?: number;
  cr?: number;
  damageReduction?: number;
  damageReductionBypass?: string;
  undead?: boolean;
  construct?: boolean;
  swarm?: boolean;
  amorphous?: boolean;
  allAroundVision?: boolean;
  critImmune?: boolean;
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
  improvedUncannyDodge?: boolean;
  improvedUncannyDodgeLevel?: number;
  rogueLevel?: number;
  conditions?: Condition[];
  spellResistance?: number;
  spellFocusSchool?: string;
  spellPenetration?: number;
  concentration?: number;
  templateId?: string;
  naturalSlots?: Combatant["naturalSlots"];
  abilitiesSpec?: Combatant["abilitiesSpec"];
  tacticalProfile?: Combatant["tacticalProfile"];
  grappleBonus?: number;
  tripStabilityBonus?: number;
  escapeArtist?: number;
  climb?: number;
  jump?: number;
  jumpRanks?: number;
  climbSpeed?: number;
  canClimb?: boolean;
  flySpeed?: number;
  flyManeuverability?: Combatant["flyManeuverability"];
  flightCapabilities?: Combatant["flightCapabilities"];
  flight?: Combatant["flight"];
  armorCheckPenalty?: number;
  nonproficientArmorAttackPenalty?: number;
  incorporeal?: boolean;
  extraStandardPerRound?: number;
  raceId?: string;
  classId?: string;
  armorCategory?: Combatant["armorCategory"];
  saveParts?: Combatant["saveParts"];
  heal?: number;
  evasion?: boolean;
  improvedEvasion?: boolean;
  activeEffects?: Combatant["activeEffects"];
  damageImmunities?: Combatant["damageImmunities"];
  damageVulnerabilities?: Combatant["damageVulnerabilities"];
  damageResistances?: Combatant["damageResistances"];
  damageReductions?: Combatant["damageReductions"];
  warlockClassLevel?: number;
  effectiveInvokingLevel?: number;
  invocationCasterLevel?: number;
  hellfireWarlockLevel?: number;
  warlockInvocations?: string[];
  boundVestiges?: Combatant["boundVestiges"];
  hasNoConScore?: boolean;
  immuneToAbilityDamage?: boolean;
  contemplativeLevel?: number;
  diseaseImmune?: boolean;
  poisonImmune?: boolean;
  slipperyMind?: boolean;
  divineWholenessRemaining?: number;
  divineWholenessMax?: number;
  eternalBody?: boolean;
}): Combatant {
  const size = input.size ?? "medium";
  const dexMod = abilityModifier(input.abilities.dex);
  const turnResistance = input.turnResistance ?? parseTurnResistance(input.specialQualitiesText);
  const hitDiceCount = input.hitDiceCount ?? parseSrdHitDiceCount(input.hitDiceText) ??
    ((input.kind ?? (input.team === "party" ? "pc" : "monster")) === "pc" ? (input.level ?? 1) : undefined);
  return {
    id: input.id,
    name: input.name,
    team: input.team,
    ownerId: input.ownerId,
    ...(input.companionMeta ? { companionMeta: { ...input.companionMeta } } : {}),
    kind: input.kind ?? (input.team === "party" ? "pc" : "monster"),
    miniId: input.miniId,
    ...(input.portrait ? { portrait: input.portrait } : {}),
    size,
    reachFeet: input.reachFeet ?? (size === "large" ? 10 : 5),
    abilities: input.abilities,
    hp: input.hp,
    ...(hitDiceCount !== undefined ? { hitDiceCount } : {}),
    ...(turnResistance !== undefined ? { turnResistance } : {}),
    maxHp: input.hp,
    nonlethalDamage: Math.max(0, input.nonlethalDamage ?? 0),
    ...(input.nonlethalImmune ? { nonlethalImmune: true } : {}),
    ...(input.justiciarLevel ? { justiciarLevel: input.justiciarLevel } : {}),
    ...(input.druidLevel ? { druidLevel: input.druidLevel } : {}),
    ...(input.warshaperLevel ? { warshaperLevel: input.warshaperLevel } : {}),
    ...(input.unlimitedShapeshiftSource ? { unlimitedShapeshiftSource: true } : {}),
    ...(input.wildShapeUsesMax !== undefined
      ? {
          wildShapeUsesMax: input.wildShapeUsesMax,
          wildShapeUsesRemaining: input.wildShapeUsesRemaining ?? input.wildShapeUsesMax,
        }
      : {}),
    ...(input.familiarWildShapeFormIds?.length
      ? { familiarWildShapeFormIds: [...input.familiarWildShapeFormIds] }
      : {}),
    ...(input.familiarDragonFormIds?.length
      ? { familiarDragonFormIds: [...input.familiarDragonFormIds] }
      : {}),
    ...(input.familiarDragonColors?.length
      ? { familiarDragonColors: [...input.familiarDragonColors] }
      : {}),
    ...(input.armorDragonshapeInstance
      ? { armorDragonshapeInstance: structuredClone(input.armorDragonshapeInstance) }
      : {}),
    ...(input.armorDragonshapeCharges && Object.keys(input.armorDragonshapeCharges).length > 0
      ? { armorDragonshapeCharges: structuredClone(input.armorDragonshapeCharges) }
      : {}),
    ...(input.dragonshapePolicy ? { dragonshapePolicy: { ...input.dragonshapePolicy } } : {}),
    ...(input.equipmentAbilityBonuses && Object.keys(input.equipmentAbilityBonuses).length > 0
      ? { equipmentAbilityBonuses: { ...input.equipmentAbilityBonuses } }
      : {}),
    ...(input.useRope !== undefined ? { useRope: input.useRope } : {}),
    ...(input.restraints?.length ? { restraints: input.restraints.map((r) => ({ ...r })) } : {}),
    ...(input.restraint ? { restraint: { ...input.restraint } } : {}),
    armorBonus: input.armorBonus ?? 0,
    shieldBonus: input.shieldBonus ?? 0,
    naturalArmor: input.naturalArmor ?? 0,
    ...(input.naturalArmorEnhancement ? { naturalArmorEnhancement: input.naturalArmorEnhancement } : {}),
    deflection: input.deflection ?? 0,
    dodge: input.dodge ?? 0,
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
    ...(input.improvedUncannyDodge ? { improvedUncannyDodge: true } : {}),
    ...(input.improvedUncannyDodgeLevel !== undefined
      ? { improvedUncannyDodgeLevel: input.improvedUncannyDodgeLevel }
      : {}),
    ...(input.rogueLevel !== undefined ? { rogueLevel: input.rogueLevel } : {}),
    intelligence: input.intelligence ?? input.abilities.int,
    cr: input.cr ?? 1,
    damageReduction: input.damageReduction ?? 0,
    damageReductionBypass: input.damageReductionBypass,
    undead: input.undead ?? false,
    construct: input.construct ?? false,
    ...(input.swarm ? { swarm: true } : {}),
    ...(input.amorphous ? { amorphous: true } : {}),
    ...(input.allAroundVision ? { allAroundVision: true } : {}),
    ...(input.critImmune ? { critImmune: true } : {}),
    spellResistance: input.spellResistance ?? 0,
    spellFocusSchool: input.spellFocusSchool,
    spellPenetration: input.spellPenetration ?? 0,
    concentration: input.concentration,
    templateId: input.templateId,
    naturalSlots: input.naturalSlots ? input.naturalSlots.map((slot) => ({ ...slot })) : undefined,
    abilitiesSpec: input.abilitiesSpec ? structuredClone(input.abilitiesSpec) : undefined,
    tacticalProfile: input.tacticalProfile,
    grappleBonus: input.grappleBonus ?? 0,
    tripStabilityBonus: input.tripStabilityBonus ?? 0,
    escapeArtist: input.escapeArtist,
    climb: input.climb,
    ...(input.jump !== undefined ? { jump: input.jump } : {}),
    ...(input.jumpRanks !== undefined ? { jumpRanks: input.jumpRanks } : {}),
    climbSpeed: input.climbSpeed,
    canClimb: input.canClimb,
    ...(input.flySpeed !== undefined && input.flySpeed > 0
      ? {
          flySpeed: input.flySpeed,
          flyManeuverability: input.flyManeuverability,
        }
      : {}),
    ...(input.flightCapabilities?.length
      ? { flightCapabilities: input.flightCapabilities.map((cap) => ({ ...cap })) }
      : {}),
    ...(input.flight ? { flight: { ...input.flight } } : {}),
    armorCheckPenalty: input.armorCheckPenalty ?? 0,
    ...(input.nonproficientArmorAttackPenalty && input.nonproficientArmorAttackPenalty < 0
      ? { nonproficientArmorAttackPenalty: input.nonproficientArmorAttackPenalty }
      : {}),
    incorporeal: input.incorporeal ?? false,
    extraStandardPerRound: input.extraStandardPerRound ?? 0,
    extraStandardRemaining: input.extraStandardPerRound ?? 0,
    raceId: input.raceId,
    classId: input.classId,
    armorCategory: input.armorCategory,
    saveParts: input.saveParts ? structuredClone(input.saveParts) : undefined,
    heal: input.heal,
    evasion: input.evasion ?? false,
    improvedEvasion: input.improvedEvasion ?? false,
    activeEffects: input.activeEffects ? structuredClone(input.activeEffects) : [],
    ...(input.damageImmunities?.length ? { damageImmunities: [...input.damageImmunities] } : {}),
    ...(input.damageVulnerabilities?.length ? { damageVulnerabilities: [...input.damageVulnerabilities] } : {}),
    ...(input.damageResistances ? { damageResistances: { ...input.damageResistances } } : {}),
    ...(input.damageReductions?.length ? { damageReductions: input.damageReductions.map((d) => ({ ...d })) } : {}),
    ...(input.warlockClassLevel !== undefined ? { warlockClassLevel: input.warlockClassLevel } : {}),
    ...(input.effectiveInvokingLevel !== undefined ? { effectiveInvokingLevel: input.effectiveInvokingLevel } : {}),
    ...(input.invocationCasterLevel !== undefined ? { invocationCasterLevel: input.invocationCasterLevel } : {}),
    ...(input.hellfireWarlockLevel !== undefined ? { hellfireWarlockLevel: input.hellfireWarlockLevel } : {}),
    ...(input.warlockInvocations?.length ? { warlockInvocations: [...input.warlockInvocations] } : {}),
    ...(input.boundVestiges?.length ? { boundVestiges: input.boundVestiges.map((p) => ({ ...p })) } : {}),
    ...(input.hasNoConScore ? { hasNoConScore: true } : {}),
    ...(input.immuneToAbilityDamage ? { immuneToAbilityDamage: true } : {}),
    ...(input.contemplativeLevel !== undefined ? { contemplativeLevel: input.contemplativeLevel } : {}),
    ...(input.diseaseImmune ? { diseaseImmune: true } : {}),
    ...(input.poisonImmune ? { poisonImmune: true } : {}),
    ...(input.slipperyMind ? { slipperyMind: true } : {}),
    ...(input.divineWholenessMax !== undefined
      ? {
          divineWholenessMax: input.divineWholenessMax,
          divineWholenessRemaining: input.divineWholenessRemaining ?? input.divineWholenessMax,
        }
      : input.divineWholenessRemaining !== undefined
        ? { divineWholenessRemaining: input.divineWholenessRemaining }
        : {}),
    ...(input.eternalBody ? { eternalBody: true } : {}),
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
    diagonalsMoved: 0,
    moveLockedAfterStandard: false,
    standardSpentByMove: false,
    flatFooted: true,
  };
}

/**
 * Numera monstros com o mesmo nome-base (1, 2, ...) apenas quando há repetição
 * no encontro; exemplares únicos mantêm o nome sem sufixo numérico.
 */
export function numberedMonsterNames(baseNames: readonly string[]): string[] {
  const totals = new Map<string, number>();
  for (const name of baseNames) {
    totals.set(name, (totals.get(name) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return baseNames.map((name) => {
    if ((totals.get(name) ?? 0) <= 1) return name;
    const index = (seen.get(name) ?? 0) + 1;
    seen.set(name, index);
    return `${name} ${index}`;
  });
}
