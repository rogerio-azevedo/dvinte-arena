import { getArmor, getClass, getRace, getShield, getWeapon } from "@/lib/data/srd";
import { defaultTokenForClass, isHeroTokenId } from "@/lib/minis/kaykit";
import {
  abilityModifier,
  applyRacialScores,
  armorClass,
  baseAttackBonus,
  baseSave,
  hitPoints,
  pointBuyTotal,
} from "@/lib/rules/character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { getSpell } from "@/lib/rules/spells/catalog";
import type { AttackProfile, CharacterBuild, Combatant, Position } from "@/lib/rules/types";

export const POINT_BUY_BUDGET = 25;

export function validateBuild(build: CharacterBuild): string[] {
  const errors: string[] = [];
  try {
    if (pointBuyTotal(build.baseScores) !== POINT_BUY_BUDGET) {
      errors.push(`A compra de pontos deve somar exatamente ${POINT_BUY_BUDGET}.`);
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Atributos inválidos");
  }
  if (!build.name.trim()) errors.push("Dê um nome ao personagem.");
  try {
    getRace(build.raceId);
    getClass(build.classId);
    getWeapon(build.weaponId);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Escolha inválida");
  }
  if (build.level < 1 || build.level > 3) errors.push("O MVP cobre níveis 1 a 3.");
  if (build.tokenId && !isHeroTokenId(build.tokenId)) {
    errors.push("Escolha um token válido.");
  }
  return errors;
}

export function summarizeBuild(build: CharacterBuild) {
  const race = getRace(build.raceId);
  const cls = getClass(build.classId);
  const scores = applyRacialScores(build.baseScores, race.abilityMods);
  const weapon = getWeapon(build.weaponId);
  const armor = getArmor(build.armorId);
  const shield = getShield(build.shieldId);
  const bab = baseAttackBonus(cls.bab, build.level);
  const hp = hitPoints({
    hitDie: cls.hitDie,
    level: build.level,
    conMod: abilityModifier(scores.con),
    toughness: build.feats.includes("toughness"),
  });
  const ac = armorClass({
    dexMod: abilityModifier(scores.dex),
    size: race.size,
    armorBonus: armor.armorBonus,
    shieldBonus: shield.armorBonus,
    naturalArmor: 0,
    deflection: 0,
    dodge: build.feats.includes("dodge") ? 1 : 0,
    maxDex: armor.maxDex,
  });
  return { race, cls, scores, weapon, armor, shield, bab, hp, ac };
}

export function combatantFromBuild(
  build: CharacterBuild,
  position: Position,
): Combatant {
  const summary = summarizeBuild(build);
  const { race, cls, scores, weapon, armor, shield, bab, hp } = summary;
  const damage =
    race.size === "small" ? weapon.damageSmall : weapon.damageMedium;
  const focus = build.feats.includes("weapon-focus") ? 1 : 0;
  const attack: AttackProfile = {
    id: weapon.id,
    name: weapon.name,
    kind: weapon.kind,
    damage,
    damageType: weapon.damageType,
    critRange: weapon.critRange,
    critMultiplier: weapon.critMultiplier,
    rangeIncrement: weapon.rangeIncrement,
    reachFeet: race.size === "large" ? 10 : 5,
    attackBonus: focus,
    damageBonus: 0,
  };
  const sneak = cls.sneakAttack[build.level - 1] ?? 0;
  const spellsPerDay = cls.spellsPerDay[build.level] ?? [];
  const spells = build.spells.map((id) => ({
    id,
    remaining: getSpell(id).level === 0 ? 99 : 1,
  }));
  const spellSlots = spellsPerDay.map((max, level) => ({
    level,
    remaining: max,
    max,
  }));
  const combatant = makeCombatant({
    id: build.id,
    name: build.name,
    team: "party",
    ownerId: build.ownerId,
    miniId: build.tokenId ?? defaultTokenForClass(build.classId),
    position,
    abilities: scores,
    hp,
    bab,
    attacks: [attack],
    size: race.size,
    armorBonus: armor.armorBonus,
    shieldBonus: shield.armorBonus,
    maxDex: armor.maxDex,
    speed: race.speed,
    feats: build.feats,
    sneakAttackDice: sneak,
    intelligence: scores.int,
    spells,
    spellSlots,
    casterLevel: cls.caster === "none" ? 0 : build.level,
  });
  combatant.saves = {
    fort:
      baseSave(cls.fort, build.level) +
      abilityModifier(scores.con) +
      (race.id === "halfling" ? 1 : 0),
    ref:
      baseSave(cls.ref, build.level) +
      abilityModifier(scores.dex) +
      (race.id === "halfling" ? 1 : 0),
    will:
      baseSave(cls.will, build.level) +
      abilityModifier(scores.wis) +
      (race.id === "halfling" ? 1 : 0),
  };
  combatant.dodge = build.feats.includes("dodge") ? 1 : 0;
  if (race.id === "dwarf") {
    combatant.speed = 20;
  }
  return combatant;
}

export function defaultSpellsForClass(classId: string, level: number): string[] {
  if (classId === "wizard") {
    const list = ["ray-of-frost", "magic-missile", "mage-armor", "sleep"];
    if (level >= 2) list.push("shield");
    if (level >= 3) list.push("burning-hands");
    return list;
  }
  if (classId === "cleric") {
    const list = ["disrupt-undead", "cure-light-wounds", "bless"];
    if (level >= 3) list.push("cure-light-wounds");
    return list;
  }
  return [];
}
