import {
  ARMORS,
  CLASSES,
  FEATS,
  KNOWLEDGE_SKILL_IDS,
  RACES,
  SHIELDS,
  SKILLS,
  WEAPONS,
  getClass,
  getRace,
} from "@/lib/data/srd";
import { EXPLICIT_WEAPONS } from "@/lib/data/srd/equipment";
import { defaultTokenForClass, isHeroTokenId } from "@/lib/minis/kaykit";
import { createRng, type Rng } from "@/lib/rules/dice";
import {
  abilityIncreasesAt,
  applyLevelScores,
  applyRacialScores,
  isValidPointBuyBudget,
  xpForLevel,
} from "@/lib/rules/character";
import type { Ability, Alignment, CharacterBuild, PointBuyBudget } from "@/lib/rules/types";
import { defaultSpellsForClass, skillBudgetFor } from "./build-character";
import { budgetCp, priceCp, purchaseFromKit } from "./shop";

import { featBlockReason, featSlotsFor, metamagicFeatsIn } from "./feats";

export interface GenerateCharacterInput {
  level: number;
  classId?: string;
  /** Raça fixada antes do cálculo de perícias, talentos e magias (opcional; sorteia se omitido). */
  raceId?: string;
  /** Tendência fixada (validada para a classe; sorteia se omitido). */
  alignment?: Alignment;
  /** Orçamento de compra de pontos (15, 22, 25, 28 ou 32). Padrão legado = 25. */
  pointBuyBudget?: PointBuyBudget;
  /** Nome opcional do personagem. */
  name?: string;
  /** Arma/armadura/escudo preferidos (aplicados respeitando orçamento). */
  weaponId?: string;
  armorId?: string | null;
  shieldId?: string | null;
  tokenId?: string;
  seed?: number;
  /** Permite incluir perícias sociais adicionadas posteriormente no sorteio do gerador.
   * Por padrão permanece desligado para preservar os presets e seeds já homologados. */
  includeExtendedSkills?: boolean;
}

/** Arrays oficiais por nível de campanha (soma exata em pointBuyTotal). */
export const POINT_BUY_ARRAYS: Record<PointBuyBudget, readonly [number, number, number, number, number, number]> = {
  15: [14, 12, 11, 10, 8, 8],
  22: [15, 14, 12, 10, 10, 8],
  25: [15, 14, 13, 12, 10, 8],
  28: [16, 14, 14, 12, 10, 8],
  32: [16, 15, 14, 12, 12, 8],
};

/** Conjunto original de perícias do gerador legado para preservar presets/seeds homologados. */
const LEGACY_GENERATOR_SKILLS = new Set<string>([
  "climb",
  "jump",
  "swim",
  "hide",
  "move-silently",
  "tumble",
  "escape-artist",
  "open-lock",
  "concentration",
  "search",
  ...KNOWLEDGE_SKILL_IDS,
  "spellcraft",
  "heal",
  "listen",
  "spot",
  "diplomacy",
  "intimidate",
  "disable-device",
  "ride",
]);

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

const ALIGNMENTS: Alignment[] = ["LB", "NB", "CB", "LN", "N", "CN", "LM", "NM", "CM"];

const CLASS_PRIORITY: Record<string, Ability[]> = {
  fighter: ["str", "con", "dex", "wis", "int", "cha"],
  cleric: ["wis", "con", "str", "cha", "dex", "int"],
  rogue: ["dex", "int", "con", "wis", "cha", "str"],
  wizard: ["int", "dex", "con", "wis", "cha", "str"],
  ranger: ["dex", "str", "con", "wis", "int", "cha"],
  barbarian: ["str", "con", "dex", "wis", "cha", "int"],
  paladin: ["str", "cha", "con", "wis", "dex", "int"],
  sorcerer: ["cha", "dex", "con", "wis", "int", "str"],
  bard: ["cha", "dex", "int", "con", "wis", "str"],
  druid: ["wis", "con", "dex", "int", "str", "cha"],
  monk: ["dex", "wis", "str", "con", "int", "cha"],
  warlock: ["cha", "dex", "con", "int", "wis", "str"],
  binder: ["cha", "con", "str", "dex", "int", "wis"],
};

const CLASS_FEATS: Record<string, string[]> = {
  fighter: [
    "weapon-focus",
    "power-attack",
    "cleave",
    "weapon-specialization",
    "greater-weapon-focus",
    "greater-weapon-specialization",
    "improved-critical",
    "toughness",
    "improved-initiative",
    "combat-reflexes",
    "dodge",
    "combat-expertise",
  ],
  cleric: [
    "combat-casting",
    "toughness",
    "improved-initiative",
    "dodge",
    "weapon-focus",
    "combat-reflexes",
    "power-attack",
    "spell-focus",
  ],
  rogue: [
    "weapon-finesse",
    "dodge",
    "improved-initiative",
    "weapon-focus",
    "toughness",
    "combat-reflexes",
    "mobility",
  ],
  wizard: [
    "combat-casting",
    "spell-focus",
    "spell-penetration",
    "improved-initiative",
    "toughness",
    "dodge",
    "greater-spell-focus",
  ],
  ranger: [
    "point-blank-shot",
    "precise-shot",
    "rapid-shot",
    "weapon-focus",
    "dodge",
    "improved-initiative",
    "toughness",
    "manyshot",
  ],
  barbarian: ["power-attack", "cleave", "toughness", "weapon-focus", "improved-initiative", "dodge", "combat-reflexes"],
  paladin: ["power-attack", "weapon-focus", "toughness", "improved-initiative", "dodge", "combat-reflexes", "cleave"],
  sorcerer: ["combat-casting", "spell-focus", "spell-penetration", "improved-initiative", "toughness", "dodge"],
  bard: ["combat-casting", "dodge", "improved-initiative", "spell-focus", "toughness", "weapon-finesse"],
  druid: ["combat-casting", "spell-focus", "toughness", "improved-initiative", "dodge", "iron-will"],
  monk: ["dodge", "weapon-finesse", "improved-initiative", "toughness", "combat-reflexes", "mobility"],
  warlock: [
    "point-blank-shot",
    "precise-shot",
    "combat-casting",
    "spell-penetration",
    "improved-initiative",
    "toughness",
    "dodge",
  ],
  binder: ["improved-initiative", "toughness", "dodge", "weapon-focus", "power-attack", "iron-will"],
};

const NAMES: Record<string, string[]> = {
  human: ["Aldric", "Mira", "Tomas", "Helena", "Rurik", "Sera"],
  dwarf: ["Bruenor", "Dagna", "Thorin", "Helga", "Kazrik", "Bruna"],
  elf: ["Aelar", "Lirael", "Faelar", "Naivara", "Theren", "Sylwen"],
  gnome: ["Fizzwick", "Bimp", "Elly", "Nissa", "Warryn", "Lini"],
  "half-elf": ["Kael", "Sariel", "Theron", "Lyra", "Corin", "Maeve"],
  "half-orc": ["Grom", "Shara", "Thokk", "Murok", "Karg", "Ulka"],
  halfling: ["Pip", "Rosie", "Milo", "Tilly", "Ned", "Bree"],
};

function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng.next() * items.length)]!;
}

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [next[i], next[j]] = [next[j]!, next[i]!];
  }
  return next;
}

function assignScores(classId: string, pointBuyBudget: PointBuyBudget = 25) {
  const priority = CLASS_PRIORITY[classId] ?? CLASS_PRIORITY.fighter;
  const array = POINT_BUY_ARRAYS[pointBuyBudget] ?? STANDARD_ARRAY;
  const scores = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
  priority.forEach((ability, index) => {
    scores[ability] = array[index]!;
  });
  return scores;
}

function assignSkills(
  rng: Rng,
  raceId: string,
  classId: string,
  level: number,
  intScore: number,
  includeExtendedSkills = false,
): Record<string, number> {
  const cls = getClass(classId);
  const ranks: Record<string, number> = {};
  let remaining = skillBudgetFor(raceId, classId, level, intScore);
  const classMax = level + 3;
  const crossMax = Math.floor((level + 3) / 2);
  const allowedClassSkills = includeExtendedSkills
    ? cls.classSkills
    : cls.classSkills.filter((id) => LEGACY_GENERATOR_SKILLS.has(id));
  const allowedAllSkills = includeExtendedSkills
    ? SKILLS.map((skill) => skill.id)
    : SKILLS.map((skill) => skill.id).filter((id) => LEGACY_GENERATOR_SKILLS.has(id));
  const classSkills = shuffle(rng, allowedClassSkills);
  const otherSkills = shuffle(
    rng,
    allowedAllSkills.filter((id) => !cls.classSkills.includes(id)),
  );

  const fill = (skillIds: string[], max: number) => {
    let progressed = true;
    while (remaining > 0 && progressed) {
      progressed = false;
      for (const skillId of skillIds) {
        if (remaining <= 0) break;
        const current = ranks[skillId] ?? 0;
        if (current >= max) continue;
        ranks[skillId] = current + 1;
        remaining -= 1;
        progressed = true;
      }
    }
  };

  fill(classSkills, classMax);
  fill(otherSkills, crossMax);
  return ranks;
}

function assignFeats(
  rng: Rng,
  build: Pick<CharacterBuild, "raceId" | "classId" | "level" | "baseScores" | "skillRanks" | "levelScores">,
): string[] {
  const slots = featSlotsFor(build.raceId, build.classId, build.level);
  const preferred = CLASS_FEATS[build.classId] ?? FEATS.map((feat) => feat.id);
  const draft = { ...build, feats: [] as string[] } as CharacterBuild;
  const eligible = (id: string, chosen: string[]) =>
    FEATS.some((feat) => feat.id === id && feat.effect !== "none") &&
    !chosen.includes(id) &&
    !featBlockReason(draft, id, chosen);
  const activeFirst = (ids: string[]) => [
    ...ids.filter((id) => FEATS.find((feat) => feat.id === id)?.effect !== "none"),
    ...ids.filter((id) => FEATS.find((feat) => feat.id === id)?.effect === "none"),
  ];
  const pool = [
    ...activeFirst(preferred.filter((id) => FEATS.some((feat) => feat.id === id))),
    ...activeFirst(
      shuffle(
        rng,
        FEATS.map((feat) => feat.id).filter((id) => !preferred.includes(id)),
      ),
    ),
  ];
  const chosen: string[] = [];
  for (const id of pool) {
    if (chosen.length >= slots) break;
    if (eligible(id, chosen)) chosen.push(id);
  }
  return chosen;
}

function assignGear(rng: Rng, classId: string, level: number) {
  const cls = getClass(classId);
  const budget = budgetCp(classId, level);
  const forcedWeapon = classId === "ranger" ? WEAPONS.find((weapon) => weapon.id === "longbow") : undefined;
  const weapons = forcedWeapon
    ? [forcedWeapon]
    : WEAPONS.filter(
        (weapon) =>
          (cls.weaponProficiency === "martial" || weapon.proficiency === "simple") && priceCp(weapon.id) <= budget,
      );
  const armors = ARMORS.filter((armor) => {
    if (cls.armorProficiency === "none") return armor.id === "none";
    if (armor.id === "none") return false;
    if (cls.armorProficiency === "light") return armor.kind === "light";
    if (cls.armorProficiency === "medium") return armor.kind !== "heavy";
    return priceCp(armor.id) <= budget;
  });
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const weapon = pick(rng, weapons.length ? weapons : WEAPONS.filter((item) => item.proficiency === "simple"));
    const affordableArmors = armors.filter((armor) => armor.id === "none" || priceCp(armor.id) + priceCp(weapon.id) <= budget);
    const armor = affordableArmors.length ? pick(rng, affordableArmors) : ARMORS[0]!;
    const shields = SHIELDS.filter((shield) => shield.id !== "none" && priceCp(shield.id) + priceCp(weapon.id) + (armor.id === "none" ? 0 : priceCp(armor.id)) <= budget);
    const shieldId = classId === "ranger" ? null : cls.shield && !weapon.twoHanded && shields.length ? pick(rng, shields).id : null;
    const armorId = armor.id === "none" ? null : armor.id;
    const spent = priceCp(weapon.id) + (armorId ? priceCp(armorId) : 0) + (shieldId ? priceCp(shieldId) : 0);
    if (spent <= budget) {
      return { weaponId: weapon.id, armorId, shieldId, bag: [] as string[], goldCp: budget - spent };
    }
  }
  return purchaseFromKit(classId, level);
}

export function generateCharacter(input: GenerateCharacterInput): CharacterBuild {
  if (input.level < 1 || input.level > 20) {
    throw new Error("O nível deve ficar entre 1 e 20.");
  }
  if (input.pointBuyBudget !== undefined && !isValidPointBuyBudget(input.pointBuyBudget)) {
    throw new Error(`Orçamento de compra de pontos inválido: ${String(input.pointBuyBudget)}`);
  }
  const seed = input.seed ?? Date.now();
  const rng = createRng(seed);
  const classId = input.classId ?? pick(rng, CLASSES).id;
  const cls = getClass(classId);
  // Explicit additions outside the historical random pool must keep class proficiency.
  const explicitWeapon = EXPLICIT_WEAPONS.find((weapon) => weapon.id === input.weaponId);
  if (explicitWeapon?.proficiency === "martial" && cls.weaponProficiency !== "martial" &&
      !cls.extraWeaponProficiencies?.includes(explicitWeapon.id)) {
    throw new Error(`A classe ${cls.name} não possui proficiência em ${explicitWeapon.name}.`);
  }
  const race = input.raceId ? getRace(input.raceId) : pick(rng, RACES);
  const baseScores = assignScores(classId, input.pointBuyBudget ?? 25);
  const primary = (CLASS_PRIORITY[classId] ?? CLASS_PRIORITY.fighter)[0]!;
  const increases = abilityIncreasesAt(input.level);
  const levelScores = increases > 0 ? { [primary]: increases } : undefined;
  const generatedGear = assignGear(rng, classId, input.level);
  const gear = {
    weaponId: input.weaponId ?? generatedGear.weaponId,
    armorId: input.armorId !== undefined ? input.armorId : generatedGear.armorId,
    shieldId: input.shieldId !== undefined ? input.shieldId : generatedGear.shieldId,
    bag: generatedGear.bag ?? [],
  };
  const alignments = ALIGNMENTS.filter((alignment) => {
    if (classId === "paladin") return alignment === "LB";
    if (classId === "barbarian" || classId === "bard") return !alignment.startsWith("L");
    if (classId === "monk") return alignment.startsWith("L");
    if (classId === "druid") return alignment.includes("N");
    if (classId === "warlock") return alignment.startsWith("C") || alignment.endsWith("M");
    return true;
  });
  if (input.alignment && !alignments.includes(input.alignment)) {
    throw new Error(`Tendência ${input.alignment} incompatível com a classe ${cls.name}.`);
  }
  const spellScore = cls.spellAbility
    ? applyLevelScores(applyRacialScores(baseScores, race.abilityMods), levelScores)[cls.spellAbility]
    : 10;
  const weaponId = gear.weaponId;
  const shieldId = gear.shieldId;
  const bag = gear.bag ?? [];
  const spent =
    priceCp(weaponId) +
    (gear.armorId ? priceCp(gear.armorId) : 0) +
    (shieldId ? priceCp(shieldId) : 0) +
    bag.reduce((sum, id) => sum + priceCp(id), 0);
  const goldCp = Math.max(0, budgetCp(classId, input.level) - spent);
  const intScore = applyLevelScores(applyRacialScores(baseScores, race.abilityMods), levelScores).int;
  const skillRanks = assignSkills(rng, race.id, classId, input.level, intScore, input.includeExtendedSkills);
  const feats = assignFeats(rng, {
    raceId: race.id,
    classId,
    level: input.level,
    baseScores,
    skillRanks,
    levelScores,
  });

  const generatedId = `pc_${seed.toString(36)}_${Math.floor(rng.next() * 1e6).toString(36)}`;
  const generatedName = input.name?.trim()
    ? input.name.trim()
    : pick(rng, NAMES[race.id] ?? NAMES.human);
  const alignment = input.alignment ?? pick(rng, alignments);
  const tokenId =
    input.tokenId && isHeroTokenId(input.tokenId)
      ? input.tokenId
      : defaultTokenForClass(classId);

  return {
    id: generatedId,
    name: generatedName,
    raceId: race.id,
    classId,
    level: input.level,
    alignment,
    ...(input.pointBuyBudget !== undefined ? { pointBuyBudget: input.pointBuyBudget } : {}),
    baseScores,
    levelScores,
    skillRanks,
    feats,
    weaponFocusId: feats.includes("weapon-focus") ? weaponId : undefined,
    spellFocusSchool: feats.includes("spell-focus") ? "evocation" : undefined,
    skillFocusId: feats.includes("skill-focus")
      ? (Object.entries(skillRanks).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "climb")
      : undefined,
    ...(feats.includes("divine-metamagic")
      ? { divineMetamagicFeatId: metamagicFeatsIn(feats)[0]?.id }
      : {}),
    weaponId,
    armorId: gear.armorId,
    shieldId,
    spells: defaultSpellsForClass(classId, input.level, spellScore),
    favoredEnemy: classId === "ranger" ? "humanoid" : undefined,
    xp: xpForLevel(input.level),
    tokenId,
    bag,
    goldCp,
  };
}
