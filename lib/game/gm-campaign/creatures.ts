import { abilityModifier, armorClass } from "@/lib/rules/character";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import { describeMonsterSupport } from "@/lib/data/srd/monster-abilities";
import type { MonsterDef } from "@/lib/data/srd/monster-def";
import { combatantFromBuild } from "@/lib/game/build-character";
import { tokenStatus } from "@/lib/data/srd/catalog";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { Combatant, Position } from "@/lib/rules/types";
import type {
  GmCreatureSpec,
  GmEncounterUnitSpec,
  GmMonsterOverride,
  GmUnitSummary,
} from "./types";

function applyMonsterOverride(base: MonsterDef, ov: GmMonsterOverride, name: string): MonsterDef {
  const atkDelta = ov.attackBonusDelta ?? 0;
  const dmgDelta = ov.damageBonusDelta ?? 0;
  return {
    ...base,
    name,
    cr: ov.cr ?? base.cr,
    hp: ov.hp ?? base.hp,
    armorBonus: ov.armorBonus ?? base.armorBonus,
    shieldBonus: ov.shieldBonus ?? base.shieldBonus,
    naturalArmor: ov.naturalArmor ?? base.naturalArmor,
    speed: ov.speed ?? base.speed,
    bab: ov.bab ?? base.bab,
    tacticalProfile: ov.tacticalProfile ?? base.tacticalProfile,
    intelligence: ov.intelligence ?? base.intelligence,
    size: ov.size ?? base.size,
    attacks: base.attacks.map((attack) => ({
      ...attack,
      attackBonus: attack.attackBonus + atkDelta,
      damageBonus: attack.damageBonus + dmgDelta,
    })),
  };
}

function combatantFromMonsterDef(
  def: MonsterDef,
  input: {
    id: string;
    name: string;
    team: "monsters" | "party";
    miniId?: string;
    position: Position;
  },
): Combatant {
  const combatant = makeCombatant({
    id: input.id,
    name: input.name,
    team: input.team,
    kind: "monster",
    miniId: input.miniId ?? def.id,
    templateId: def.id,
    hitDiceText: def.hitDice,
    specialQualitiesText: def.specialQualitiesText,
    position: { ...input.position },
    abilities: def.abilities,
    hp: def.hp,
    bab: def.bab,
    attacks: def.attacks,
    size: def.size,
    armorBonus: def.armorBonus,
    shieldBonus: def.shieldBonus,
    naturalArmor: def.naturalArmor,
    speed: def.speed,
    flySpeed: def.flySpeed,
    flyManeuverability: def.flyManeuverability,
    reachFeet: def.reachFeet || 5,
    intelligence: def.intelligence,
    cr: def.cr,
    damageReduction: def.damageReduction,
    damageReductionBypass: def.damageReductionBypass,
    spellResistance: def.spellResistance,
    undead: def.undead,
    construct: def.construct,
    swarm: def.swarm,
    amorphous: def.amorphous,
    allAroundVision: def.allAroundVision,
    critImmune: def.critImmune,
    creatureType: def.type,
    naturalSlots: def.naturalSlots,
    abilitiesSpec: def.abilitiesSpec,
    tacticalProfile: def.tacticalProfile,
    grappleBonus: def.grappleBonus,
    tripStabilityBonus: def.tripStabilityBonus,
    incorporeal: def.incorporeal,
    extraStandardPerRound: def.extraStandardPerRound,
    damageImmunities: def.damageImmunities,
    damageVulnerabilities: def.damageVulnerabilities,
    damageResistances: def.damageResistances,
  });
  combatant.saves = { ...def.saves };
  if (def.archetype === "caster" && combatant.spells.length === 0) {
    combatant.spells = [
      { id: "magic-missile", remaining: 2 },
      { id: "sleep", remaining: 1 },
    ];
    combatant.casterLevel = Math.max(1, Math.round(def.cr));
    combatant.spellSlots = [{ level: 1, remaining: 2, max: 2 }];
  }
  return combatant;
}

/**
 * Converte uma unidade planejada de encontro (SRD cru, monstro customizado ou vilão com ficha de classe)
 * em um Combatant pronto para o motor SRD 3.5 (`checks-v3`).
 */
export function buildCombatantFromUnit(
  unit: GmEncounterUnitSpec,
  creatures: Record<string, GmCreatureSpec>,
  positionOverride?: Position,
): Combatant {
  const position = positionOverride ? { ...positionOverride } : { ...unit.position };

  if (unit.source.kind === "srd") {
    const def = getMonster(unit.source.templateId);
    return combatantFromMonsterDef(def, {
      id: unit.unitId,
      name: unit.label.trim() || def.name,
      team: unit.team,
      position,
    });
  }

  const creature = creatures[unit.source.creatureId];
  if (!creature) {
    throw new Error(`Criatura da campanha não encontrada: ${unit.source.creatureId}`);
  }

  if (creature.kind === "npc-class" && creature.build) {
    const buildCopy = {
      ...structuredClone(creature.build),
      id: unit.unitId,
      name: unit.label.trim() || creature.name,
      ownerId: undefined,
    };
    const combatant = combatantFromBuild(buildCopy, position);
    combatant.team = unit.team;
    combatant.kind = unit.team === "monsters" ? "monster" : "pc";
    // Keep allied class NPC's existing PC-style vitality semantics, but
    // distinguish its trusted encounter-unit origin from a player character.
    combatant.gmNpcClass = true;
    combatant.cr = Math.max(0.5, creature.build.level);
    combatant.ownerId = undefined;
    return combatant;
  }

  if (creature.kind === "monster-override" && creature.monsterOverride) {
    const base = getMonster(creature.monsterOverride.baseTemplateId);
    const customized = applyMonsterOverride(
      base,
      creature.monsterOverride,
      unit.label.trim() || creature.name,
    );
    return combatantFromMonsterDef(customized, {
      id: unit.unitId,
      name: unit.label.trim() || creature.name,
      team: unit.team,
      miniId: creature.monsterOverride.miniId ?? base.id,
      position,
    });
  }

  throw new Error(`Definição inválida para criatura ${creature.id}`);
}

export function summarizeEncounterUnit(
  unit: GmEncounterUnitSpec,
  creatures: Record<string, GmCreatureSpec>,
): GmUnitSummary {
  if (unit.source.kind === "srd") {
    const def = getMonster(unit.source.templateId);
    const support = describeMonsterSupport(def);
    const ac = armorClass({
      dexMod: abilityModifier(def.abilities.dex),
      size: def.size,
      armorBonus: def.armorBonus,
      shieldBonus: def.shieldBonus,
      naturalArmor: def.naturalArmor,
      deflection: 0,
      dodge: 0,
      maxDex: null,
    });
    return {
      name: unit.label || def.name,
      cr: Number.isFinite(def.cr) && def.cr > 0 ? def.cr : null,
      size: def.size,
      hp: def.hp,
      ac,
      supportStatus: support.status,
      supportLabel: support.label,
      tokenStatus: tokenStatus(def.id),
      tacticalProfile: def.tacticalProfile,
      isCaster: def.archetype === "caster",
      hasSaveEffect: Boolean(def.abilitiesSpec?.some((a) => a.effect.kind === "save-effect")),
      hasGrapple: Boolean(
        def.abilitiesSpec?.some(
          (a) => a.effect.kind === "improved-grab" || a.effect.kind === "adhesive",
        ),
      ),
    };
  }

  const creature = creatures[unit.source.creatureId];
  if (!creature) {
    return {
      name: unit.label || "Criatura removida",
      cr: null,
      size: "medium",
      hp: 1,
      ac: 10,
      supportStatus: "pending",
      supportLabel: "Criatura ausente na biblioteca",
      tokenStatus: "missing",
      isCaster: false,
      hasSaveEffect: false,
      hasGrapple: false,
    };
  }

  if (creature.kind === "npc-class" && creature.build) {
    const c = combatantFromBuild(creature.build, { x: 0, y: 0 });
    const ac = armorClass({
      dexMod: abilityModifier(c.abilities.dex),
      size: c.size,
      armorBonus: c.armorBonus,
      shieldBonus: c.shieldBonus,
      naturalArmor: c.naturalArmor,
      deflection: c.deflection,
      dodge: c.dodge,
      maxDex: c.maxDex,
    });
    return {
      name: unit.label || creature.name,
      cr: Math.max(0.5, creature.build.level),
      size: c.size,
      hp: c.maxHp,
      ac,
      supportStatus: "executable",
      supportLabel: `Vilão de classe · Nv ${creature.build.level}`,
      tokenStatus: "unique",
      tacticalProfile: c.casterLevel > 0 ? "caster" : "soldier",
      isCaster: c.casterLevel > 0,
      hasSaveEffect: false,
      hasGrapple: false,
    };
  }

  const ov = creature.monsterOverride!;
  const base = getMonster(ov.baseTemplateId);
  const custom = applyMonsterOverride(base, ov, unit.label || creature.name);
  const support = describeMonsterSupport(custom);
  const ac = armorClass({
    dexMod: abilityModifier(custom.abilities.dex),
    size: custom.size,
    armorBonus: custom.armorBonus,
    shieldBonus: custom.shieldBonus,
    naturalArmor: custom.naturalArmor,
    deflection: 0,
    dodge: 0,
    maxDex: null,
  });
  return {
    name: unit.label || creature.name,
    cr: Number.isFinite(custom.cr) && custom.cr > 0 ? custom.cr : null,
    size: custom.size,
    hp: custom.hp,
    ac,
    supportStatus: support.status,
    supportLabel: `${support.label} (customizado)`,
    tokenStatus: tokenStatus(ov.miniId ?? base.id),
    tacticalProfile: custom.tacticalProfile,
    isCaster: custom.archetype === "caster",
    hasSaveEffect: Boolean(custom.abilitiesSpec?.some((a) => a.effect.kind === "save-effect")),
    hasGrapple: Boolean(
      custom.abilitiesSpec?.some(
        (a) => a.effect.kind === "improved-grab" || a.effect.kind === "adhesive",
      ),
    ),
  };
}

export { listMonsterCatalog };
