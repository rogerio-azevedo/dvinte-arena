import { getCatalogItem, getClass, getRace, resolveLoadout, SKILLS } from "@/lib/data/srd";
import { defaultTokenForClass, isHeroTokenId } from "@/lib/minis/kaykit";
import {
  SIZE_ATTACK_MOD,
  abilityModifier,
  applyRacialScores,
  armoredSpeed,
  baseAttackBonus,
  baseSave,
  hitPoints,
  pointBuyTotal,
} from "@/lib/rules/character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { RollModifier } from "@/lib/rules/types";
import { SPELLS, type SpellList } from "@/lib/rules/spells/catalog";
import type {
  Ability,
  AbilityScores,
  AttackProfile,
  CharacterBuild,
  Combatant,
  Position,
} from "@/lib/rules/types";
import { featBlockReason } from "./feats";
import { ABILITY_LABEL } from "./labels";

export const POINT_BUY_BUDGET = 25;

/** Tabela 1-1: magias adicionais por modificador, a partir do 1º nível. */
const BONUS_SPELLS = [
  [],
  [1],
  [1, 1],
  [1, 1, 1],
  [1, 2, 1, 1],
  [2, 2, 1, 1, 1],
  [2, 2, 2, 1, 1, 1],
];

export function spellSlotsFor(classId: string, level: number, abilityScore: number): number[] {
  const cls = getClass(classId);
  const base = [...(cls.spellsPerDay[level] ?? [])];
  const modifier = abilityModifier(abilityScore);
  for (let spellLevel = 1; spellLevel < base.length; spellLevel += 1) {
    if (abilityScore < 10 + spellLevel) {
      base[spellLevel] = 0;
      continue;
    }
    const bonus = BONUS_SPELLS[Math.min(Math.max(modifier, 0), BONUS_SPELLS.length - 1)]?.[spellLevel - 1] ?? 0;
    base[spellLevel] = (base[spellLevel] ?? 0) + bonus;
  }
  return base;
}

function spellCharges(ids: string[], spontaneous: boolean): Combatant["spells"] {
  const counts = new Map<string, number>();
  for (const id of ids) {
    if (spontaneous && counts.has(id)) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].map(([id, remaining]) => ({ id, remaining: spontaneous ? 1 : remaining }));
}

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
    const loadout = resolveLoadout(build);
    if (loadout.weapon.twoHanded && loadout.shield.id !== "none") {
      errors.push("Arma de duas mãos não usa escudo.");
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Escolha inválida");
  }
  if (build.level < 1 || build.level > 3) errors.push("O MVP cobre níveis 1 a 3.");
  if (build.tokenId && !isHeroTokenId(build.tokenId)) {
    errors.push("Escolha um token válido.");
  }
  try {
    const cls = getClass(build.classId);
    const race = getRace(build.raceId);
    if (cls.id === "paladin" && build.alignment !== "LB") {
      errors.push("Paladino precisa ser Leal e Bom.");
    }
    if (cls.id === "barbarian" && build.alignment.startsWith("L")) {
      errors.push("Bárbaro não pode ser Leal.");
    }
    if (cls.id === "ranger" && !build.favoredEnemy) {
      errors.push("Escolha o Inimigo Predileto.");
    }
    if (cls.casting && cls.spellAbility) {
      const score = applyRacialScores(build.baseScores, race.abilityMods)[cls.spellAbility];
      const expected =
        cls.casting === "spontaneous"
          ? spellsKnownFor(cls.id, build.level)
          : spellSlotsFor(cls.id, build.level, score);
      const counts = expected.map(() => 0);
      const seen = new Set<string>();
      for (const id of build.spells) {
        const spell = SPELLS.find((item) => item.id === id);
        if (!spell || !spell.classes.includes(cls.id as SpellList)) {
          errors.push("Há uma magia fora da lista da classe.");
          break;
        }
        if (cls.casting === "spontaneous" && seen.has(id)) {
          errors.push("O feiticeiro não repete magia conhecida.");
          break;
        }
        seen.add(id);
        if (spell.level < counts.length) counts[spell.level] += 1;
      }
      if (counts.some((count, level) => count !== (expected[level] ?? 0))) {
        errors.push("Preencha cada espaço de magia do dia.");
      }
    } else if (build.spells.length > 0 && cls.caster === "none") {
      errors.push("Essa classe ainda não lança magias.");
    }
  } catch {
    // A classe inválida já foi registrada acima.
  }
  for (const id of build.feats) {
    const reason = featBlockReason(build, id, build.feats);
    if (reason) {
      errors.push(reason);
      break;
    }
  }
  return errors;
}

export interface SkillLine {
  id: string;
  name: string;
  ability: Ability;
  ranks: number;
  classSkill: boolean;
  total: number;
  parts: RollModifier[];
}

export interface BuildSummary {
  race: ReturnType<typeof getRace>;
  cls: ReturnType<typeof getClass>;
  scores: AbilityScores;
  weapon: ReturnType<typeof resolveLoadout>["weapon"];
  armor: ReturnType<typeof resolveLoadout>["armor"];
  shield: ReturnType<typeof resolveLoadout>["shield"];
  weaponLabel: string;
  armorLabel: string;
  shieldLabel: string;
  bab: number;
  hp: number;
  ac: number;
  touchAc: number;
  flatFootedAc: number;
  acParts: RollModifier[];
  saves: { fort: number; ref: number; will: number };
  saveParts: Record<"fort" | "ref" | "will", RollModifier[]>;
  initiative: number;
  initiativeParts: RollModifier[];
  speed: number;
  attack: number;
  attackParts: RollModifier[];
  damage: number;
  damageParts: RollModifier[];
  skills: SkillLine[];
  dodge: number;
  armorBonus: number;
  shieldBonus: number;
  naturalArmor: number;
  deflection: number;
  weaponAttack: number;
  weaponDamage: number;
}

function addScores(base: AbilityScores, mods: Partial<AbilityScores>): AbilityScores {
  return {
    str: base.str + (mods.str ?? 0),
    dex: base.dex + (mods.dex ?? 0),
    con: base.con + (mods.con ?? 0),
    int: base.int + (mods.int ?? 0),
    wis: base.wis + (mods.wis ?? 0),
    cha: base.cha + (mods.cha ?? 0),
  };
}

function totalOf(parts: RollModifier[]): number {
  return parts.reduce((sum, part) => sum + part.value, 0);
}

export function focusedWeaponId(build: CharacterBuild): string | null {
  if (!build.feats.includes("weapon-focus")) return null;
  if (build.weaponFocusId) return build.weaponFocusId;
  return getCatalogItem(build.weaponId)?.baseId ?? build.weaponId;
}

export function summarizeBuild(build: CharacterBuild): BuildSummary {
  const race = getRace(build.raceId);
  const cls = getClass(build.classId);
  const loadout = resolveLoadout(build);
  const scores = addScores(applyRacialScores(build.baseScores, race.abilityMods), loadout.abilities);
  const bab = baseAttackBonus(cls.bab, build.level);
  const dodge = build.feats.includes("dodge") ? 1 : 0;
  const dexMod = abilityModifier(scores.dex);
  const acParts: RollModifier[] = [
    { label: "base", value: 10 },
    { label: "armadura", value: loadout.armorBonus },
    { label: "escudo", value: loadout.shieldBonus },
    { label: "Destreza", value: loadout.armor.maxDex === null ? dexMod : Math.min(dexMod, loadout.armor.maxDex) },
    { label: "tamanho", value: SIZE_ATTACK_MOD[race.size] },
    { label: "natural", value: loadout.natural },
    { label: "deflexão", value: loadout.deflection },
    { label: "esquiva", value: dodge },
  ];
  const touchAc = totalOf(acParts.filter((part) => !["armadura", "escudo", "natural"].includes(part.label)));
  const flatFootedAc = totalOf(acParts.map((part) => (part.label === "Destreza" ? { ...part, value: 0 } : part)));
  const hp = hitPoints({
    hitDie: cls.hitDie,
    level: build.level,
    conMod: abilityModifier(scores.con),
    toughness: build.feats.filter((id) => id === "toughness").length,
  });
  const racialSave = race.id === "halfling" ? 1 : 0;
  const saveParts = {
    fort: [
      { label: "base", value: baseSave(cls.fort, build.level) },
      { label: "Constituição", value: abilityModifier(scores.con) },
      { label: "raça", value: racialSave },
      { label: "resistência", value: loadout.resistance },
      { label: "talento", value: build.feats.includes("great-fortitude") ? 2 : 0 },
    ],
    ref: [
      { label: "base", value: baseSave(cls.ref, build.level) },
      { label: "Destreza", value: dexMod },
      { label: "raça", value: racialSave },
      { label: "resistência", value: loadout.resistance },
      { label: "talento", value: build.feats.includes("lightning-reflexes") ? 2 : 0 },
    ],
    will: [
      { label: "base", value: baseSave(cls.will, build.level) },
      { label: "Sabedoria", value: abilityModifier(scores.wis) },
      { label: "raça", value: racialSave },
      { label: "resistência", value: loadout.resistance },
      { label: "talento", value: build.feats.includes("iron-will") ? 2 : 0 },
    ],
  };
  const initiativeParts: RollModifier[] = [
    { label: "Destreza", value: dexMod },
    { label: "talento", value: build.feats.includes("improved-initiative") ? 4 : 0 },
  ];
  const ranged = loadout.weapon.kind === "ranged";
  const abilityMod = ranged ? dexMod : abilityModifier(scores.str);
  const focus = focusedWeaponId(build) === loadout.weapon.id ? 1 : 0;
  const attackParts: RollModifier[] = [
    { label: "BBA", value: bab },
    { label: ranged ? "Destreza" : "Força", value: abilityMod },
    { label: "tamanho", value: SIZE_ATTACK_MOD[race.size] },
    { label: "foco", value: focus },
    { label: "aprimoramento", value: loadout.weaponAttack },
  ];
  const damageParts: RollModifier[] = [
    { label: ranged ? "Destreza" : "Força", value: ranged ? 0 : abilityModifier(scores.str) },
    { label: "aprimoramento", value: loadout.weaponDamage },
  ];
  const skills: SkillLine[] = SKILLS.map((skill) => {
    const ranks = build.skillRanks[skill.id] ?? 0;
    const racial = race.skillMods[skill.id] ?? 0;
    const item = loadout.skills[skill.id] ?? 0;
    const penalty = loadout.armorCheck * skill.armorCheck;
    const parts = [
      { label: "graduação", value: ranks },
      { label: ABILITY_LABEL[skill.ability], value: abilityModifier(scores[skill.ability]) },
      { label: "raça", value: racial },
      { label: "item", value: item },
      { label: "armadura", value: penalty },
    ];
    return {
      id: skill.id,
      name: skill.name,
      ability: skill.ability,
      ranks,
      classSkill: cls.classSkills.includes(skill.id),
      total: totalOf(parts),
      parts,
    };
  });
  return {
    race,
    cls,
    scores,
    weapon: loadout.weapon,
    armor: loadout.armor,
    shield: loadout.shield,
    weaponLabel: loadout.weaponLabel,
    armorLabel: loadout.armorLabel,
    shieldLabel: loadout.shieldLabel,
    bab,
    hp,
    ac: totalOf(acParts),
    touchAc,
    flatFootedAc,
    acParts,
    saves: {
      fort: totalOf(saveParts.fort),
      ref: totalOf(saveParts.ref),
      will: totalOf(saveParts.will),
    },
    saveParts,
    initiative: totalOf(initiativeParts),
    initiativeParts,
    speed:
      armoredSpeed(
        race.speed + (cls.id === "barbarian" && loadout.armor.kind !== "heavy" ? 10 : 0),
        loadout.armor.kind,
        race.id,
      ) + loadout.speedBonus,
    attack: totalOf(attackParts),
    attackParts,
    damage: totalOf(damageParts),
    damageParts,
    skills,
    dodge,
    armorBonus: loadout.armorBonus,
    shieldBonus: loadout.shieldBonus,
    naturalArmor: loadout.natural,
    deflection: loadout.deflection,
    weaponAttack: loadout.weaponAttack,
    weaponDamage: loadout.weaponDamage,
  };
}

export function combatantFromBuild(
  build: CharacterBuild,
  position: Position,
): Combatant {
  const summary = summarizeBuild(build);
  const { race, cls, scores, weapon, armor, bab, hp } = summary;
  const damage =
    race.size === "small" ? weapon.damageSmall : weapon.damageMedium;
  const attack: AttackProfile = {
    id: weapon.id,
    name: summary.weaponLabel,
    kind: weapon.kind,
    damage,
    damageType: weapon.damageType,
    critRange: weapon.critRange,
    critMultiplier: weapon.critMultiplier,
    rangeIncrement: weapon.rangeIncrement,
    reachFeet: race.size === "large" ? 10 : 5,
    attackBonus: summary.weaponAttack + (focusedWeaponId(build) === weapon.id ? 1 : 0),
    damageBonus: summary.weaponDamage,
  };
  const sneak = cls.sneakAttack[build.level - 1] ?? 0;
  const feats = [...build.feats];
  if (cls.id === "ranger" && build.level >= 2 && !feats.includes("point-blank-shot")) {
    feats.push("point-blank-shot");
  }
  const spontaneous = cls.casting === "spontaneous";
  const abilityScore = scores[cls.spellAbility ?? "int"];
  const spellsPerDay = spellSlotsFor(cls.id, build.level, abilityScore);
  const spells = spellCharges(normalizeSpells(build), spontaneous);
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
    armorBonus: summary.armorBonus,
    shieldBonus: summary.shieldBonus,
    naturalArmor: summary.naturalArmor,
    maxDex: armor.maxDex,
    speed: summary.speed,
    feats,
    sneakAttackDice: sneak,
    intelligence: scores.int,
    spells,
    spellSlots,
    casterLevel: cls.caster === "none" ? 0 : build.level,
    spellcasting: cls.casting ?? "none",
    spellAbility: cls.spellAbility ?? "int",
  });
  combatant.saves = summary.saves;
  combatant.dodge = summary.dodge;
  combatant.deflection = summary.deflection;
  combatant.level = build.level;
  combatant.favoredEnemy = build.favoredEnemy;
  if (cls.id === "barbarian") combatant.rageRemaining = 1;
  if (cls.id === "barbarian" && build.level >= 2) combatant.uncannyDodge = true;
  if (cls.id === "paladin") {
    combatant.smiteRemaining = 1;
    if (build.level >= 2) {
      const grace = Math.max(0, abilityModifier(scores.cha));
      combatant.saves.fort += grace;
      combatant.saves.ref += grace;
      combatant.saves.will += grace;
      combatant.layOnHands = grace * build.level;
    }
  }
  return combatant;
}

const PREFERRED_SPELLS = [
  "ray-of-frost",
  "acid-splash",
  "daze",
  "resistance",
  "touch-of-fatigue",
  "magic-missile",
  "mage-armor",
  "sleep",
  "shield",
  "burning-hands",
  "shocking-grasp",
  "color-spray",
  "scorching-ray",
  "bulls-strength",
  "cure-minor-wounds",
  "cure-light-wounds",
  "bless",
  "shield-of-faith",
  "inflict-light-wounds",
  "cure-moderate-wounds",
  "disrupt-undead",
];

export function spellsKnownFor(classId: string, level: number): number[] {
  const cls = getClass(classId);
  if (cls.casting === "spontaneous") return [...(cls.spellsKnown?.[level] ?? [])];
  return [];
}

export function defaultSpellsForClass(classId: string, level: number, abilityScore = 12): string[] {
  const cls = getClass(classId);
  if (!cls.casting) return [];
  const counts =
    cls.casting === "spontaneous" ? spellsKnownFor(classId, level) : spellSlotsFor(classId, level, abilityScore);
  const available = SPELLS.filter((spell) => spell.classes.includes(classId as SpellList)).sort(
    (a, b) => PREFERRED_SPELLS.indexOf(a.id) - PREFERRED_SPELLS.indexOf(b.id),
  );
  const chosen: string[] = [];
  for (let spellLevel = 0; spellLevel < counts.length; spellLevel += 1) {
    const options = available.filter((spell) => spell.level === spellLevel);
    const count = counts[spellLevel] ?? 0;
    if (options.length === 0 || count <= 0) continue;
    if (cls.casting === "spontaneous") {
      for (let i = 0; i < count && i < options.length; i += 1) chosen.push(options[i]!.id);
    } else {
      for (let i = 0; i < count; i += 1) chosen.push(options[i % options.length]!.id);
    }
  }
  return chosen;
}

export function normalizeSpells(build: CharacterBuild): string[] {
  const cls = getClass(build.classId);
  if (!cls.casting || !cls.spellAbility) return [];
  const race = getRace(build.raceId);
  const score = applyRacialScores(build.baseScores, race.abilityMods)[cls.spellAbility];
  const expected =
    cls.casting === "spontaneous"
      ? spellsKnownFor(cls.id, build.level)
      : spellSlotsFor(cls.id, build.level, score);
  const chosen: string[][] = expected.map(() => []);
  const take = (id: string) => {
    const spell = SPELLS.find((item) => item.id === id);
    if (!spell || !spell.classes.includes(cls.id as SpellList) || spell.level >= chosen.length) return;
    const bucket = chosen[spell.level]!;
    if (bucket.length >= (expected[spell.level] ?? 0)) return;
    if (cls.casting === "spontaneous" && bucket.includes(id)) return;
    bucket.push(id);
  };
  for (const id of build.spells) take(id);
  for (const id of defaultSpellsForClass(cls.id, build.level, score)) take(id);
  return chosen.flat();
}
