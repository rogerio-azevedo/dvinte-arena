import {
  ARMORS,
  CLASSES,
  FEATS,
  RACES,
  SHIELDS,
  SKILLS,
  WEAPONS,
  getClass,
  getRace,
} from "@/lib/data/srd";
import { defaultTokenForClass } from "@/lib/minis/kaykit";
import { createRng, type Rng } from "@/lib/rules/dice";
import { xpForLevel } from "@/lib/rules/character";
import type { Ability, Alignment, CharacterBuild } from "@/lib/rules/types";
import { defaultSpellsForClass } from "./build-character";
import { featBlockReason, featSlotsFor } from "./feats";

export interface GenerateCharacterInput {
  level: number;
  classId?: string;
  seed?: number;
}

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
};

const CLASS_FEATS: Record<string, string[]> = {
  fighter: [
    "weapon-focus",
    "power-attack",
    "toughness",
    "improved-initiative",
    "combat-reflexes",
    "dodge",
    "point-blank-shot",
    "combat-casting",
  ],
  cleric: [
    "combat-casting",
    "toughness",
    "improved-initiative",
    "dodge",
    "weapon-focus",
    "combat-reflexes",
    "power-attack",
    "point-blank-shot",
  ],
  rogue: [
    "dodge",
    "improved-initiative",
    "weapon-focus",
    "toughness",
    "point-blank-shot",
    "combat-reflexes",
    "power-attack",
    "combat-casting",
  ],
  wizard: [
    "combat-casting",
    "improved-initiative",
    "toughness",
    "dodge",
    "point-blank-shot",
    "weapon-focus",
    "combat-reflexes",
    "power-attack",
  ],
  ranger: ["point-blank-shot", "weapon-focus", "dodge", "improved-initiative", "toughness", "combat-reflexes", "power-attack", "combat-casting"],
  barbarian: ["power-attack", "toughness", "weapon-focus", "improved-initiative", "dodge", "combat-reflexes", "point-blank-shot", "combat-casting"],
  paladin: ["power-attack", "weapon-focus", "toughness", "improved-initiative", "dodge", "combat-reflexes", "point-blank-shot", "combat-casting"],
  sorcerer: ["combat-casting", "improved-initiative", "toughness", "dodge", "point-blank-shot", "weapon-focus", "combat-reflexes", "power-attack"],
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

function skillBudget(raceId: string, classId: string, level: number, intScore: number): number {
  const race = getRace(raceId);
  const cls = getClass(classId);
  const perLevel = Math.max(1, cls.skillPoints + Math.floor((intScore - 10) / 2));
  const first = perLevel * 4 + race.extraSkillPoints;
  if (level === 1) return first;
  const laterHuman = race.id === "human" ? level - 1 : 0;
  return first + perLevel * (level - 1) + laterHuman;
}

function assignScores(classId: string) {
  const priority = CLASS_PRIORITY[classId] ?? CLASS_PRIORITY.fighter;
  const scores = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
  priority.forEach((ability, index) => {
    scores[ability] = STANDARD_ARRAY[index]!;
  });
  return scores;
}

function assignSkills(
  rng: Rng,
  raceId: string,
  classId: string,
  level: number,
  intScore: number,
): Record<string, number> {
  const cls = getClass(classId);
  const ranks: Record<string, number> = {};
  let remaining = skillBudget(raceId, classId, level, intScore);
  const classMax = level + 3;
  const crossMax = Math.floor((level + 3) / 2);
  const classSkills = shuffle(rng, cls.classSkills);
  const otherSkills = shuffle(
    rng,
    SKILLS.map((skill) => skill.id).filter((id) => !cls.classSkills.includes(id)),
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
  build: Pick<CharacterBuild, "raceId" | "classId" | "level" | "baseScores" | "skillRanks">,
): string[] {
  const slots = featSlotsFor(build.raceId, build.classId, build.level);
  const preferred = CLASS_FEATS[build.classId] ?? FEATS.map((feat) => feat.id);
  const draft = { ...build, feats: [] as string[] } as CharacterBuild;
  const eligible = (id: string, chosen: string[]) =>
    FEATS.some((feat) => feat.id === id) && !chosen.includes(id) && !featBlockReason(draft, id, chosen);
  const activeFirst = (ids: string[]) => [
    ...ids.filter((id) => FEATS.find((feat) => feat.id === id)?.active),
    ...ids.filter((id) => !FEATS.find((feat) => feat.id === id)?.active),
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

function assignGear(rng: Rng, classId: string) {
  const cls = getClass(classId);
  const weapons = WEAPONS.filter(
    (weapon) => cls.weaponProficiency === "martial" || weapon.proficiency === "simple",
  );
  const armors = ARMORS.filter((armor) => {
    if (cls.armorProficiency === "none") return armor.id === "none";
    if (armor.id === "none") return false;
    if (cls.armorProficiency === "light") return armor.kind === "light";
    if (cls.armorProficiency === "medium") return armor.kind !== "heavy";
    return true;
  });
  const weapon = pick(rng, weapons);
  const armor = pick(rng, armors);
  const shields = SHIELDS.filter((shield) => shield.id !== "none");
  const shieldId = cls.shield && !weapon.twoHanded ? pick(rng, shields).id : null;
  return {
    weaponId: weapon.id,
    armorId: armor.id === "none" ? null : armor.id,
    shieldId,
  };
}

export function generateCharacter(input: GenerateCharacterInput): CharacterBuild {
  if (input.level < 1 || input.level > 3) {
    throw new Error("O MVP cobre níveis 1 a 3.");
  }
  const seed = input.seed ?? Date.now();
  const rng = createRng(seed);
  const classId = input.classId ?? pick(rng, CLASSES).id;
  const cls = getClass(classId);
  const race = pick(rng, RACES);
  const baseScores = assignScores(classId);
  const gear = assignGear(rng, classId);
  const alignments = ALIGNMENTS.filter((alignment) => {
    if (classId === "paladin") return alignment === "LB";
    if (classId === "barbarian") return !alignment.startsWith("L");
    return true;
  });
  const spellScore = cls.spellAbility
    ? baseScores[cls.spellAbility] + (race.abilityMods[cls.spellAbility] ?? 0)
    : 10;
  const weaponId = classId === "ranger" ? "longbow" : gear.weaponId;
  const shieldId = classId === "ranger" ? null : gear.shieldId;
  const skillRanks = assignSkills(rng, race.id, classId, input.level, baseScores.int);
  const feats = assignFeats(rng, {
    raceId: race.id,
    classId,
    level: input.level,
    baseScores,
    skillRanks,
  });

  return {
    id: `pc_${seed.toString(36)}_${Math.floor(rng.next() * 1e6).toString(36)}`,
    name: pick(rng, NAMES[race.id] ?? NAMES.human),
    raceId: race.id,
    classId,
    level: input.level,
    alignment: pick(rng, alignments),
    baseScores,
    skillRanks,
    feats,
    weaponFocusId: feats.includes("weapon-focus") ? weaponId : undefined,
    weaponId,
    armorId: gear.armorId,
    shieldId,
    spells: defaultSpellsForClass(classId, input.level, spellScore),
    favoredEnemy: classId === "ranger" ? "humanoid" : undefined,
    xp: xpForLevel(input.level),
    tokenId: defaultTokenForClass(classId),
  };
}
