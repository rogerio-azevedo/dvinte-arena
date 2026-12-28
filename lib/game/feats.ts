import { FEATS, SKILLS, WEAPONS, getClass, getFeat, getRace } from "@/lib/data/srd";
import type { FeatDef } from "@/lib/data/srd/feats";
import { applyLevelScores, applyRacialScores } from "@/lib/rules/character";
import { SPELLS } from "@/lib/rules/spells/catalog";
import type { Ability, CharacterBuild } from "@/lib/rules/types";
import {
  classLevelOf,
  effectiveArcaneCasterLevel,
  effectiveCasterProgressions,
  multiclassBab,
  multiclassBonusFeatCount,
  multiclassProficiencies,
  totalCharacterLevel,
} from "./multiclass";

export interface FeatSelection {
  feats: string[];
  weaponFocusId?: string;
  spellFocusSchool?: string;
  skillFocusId?: string;
  divineMetamagicFeatId?: string;
}

const STACKABLE_FEATS = new Set(["toughness", "extra-turning"]);

export function isStackableFeat(id: string): boolean {
  return STACKABLE_FEATS.has(id);
}

export function hasTurnUndead(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): boolean {
  return (
    classLevelOf(build, "cleric") >= 1 ||
    classLevelOf(build, "paladin") >= 4 ||
    classLevelOf(build, "blackguard") >= 3 ||
    classLevelOf(build, "radiant-servant-of-pelor") >= 1
  );
}

/** Habilidade de classe Companheiro Animal (PHB 3.5: Druida 1+ ou Ranger 4+). */
export function hasAnimalCompanion(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): boolean {
  return classLevelOf(build, "druid") >= 1 || classLevelOf(build, "ranger") >= 4;
}

export function metamagicFeatsIn(feats: string[]): FeatDef[] {
  const seen = new Set<string>();
  const result: FeatDef[] = [];
  for (const id of feats) {
    if (seen.has(id)) continue;
    const feat = FEATS.find((item) => item.id === id);
    if (feat?.metamagic) {
      seen.add(id);
      result.push(feat);
    }
  }
  return result;
}

function foldQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function matchesFeatQuery(
  feat: Pick<FeatDef, "id" | "name" | "aliases">,
  query: string,
): boolean {
  const folded = foldQuery(query);
  if (!folded) return true;
  const candidates = [feat.name, feat.id, ...(feat.aliases ?? [])];
  return candidates.some((candidate) => foldQuery(candidate).includes(folded));
}

export const SPELL_SCHOOLS: { id: string; name: string }[] = [
  { id: "abjuration", name: "Abjuração" },
  { id: "conjuration", name: "Conjuração" },
  { id: "enchantment", name: "Encantamento" },
  { id: "evocation", name: "Evocação" },
  { id: "illusion", name: "Ilusão" },
  { id: "necromancy", name: "Necromancia" },
  { id: "transmutation", name: "Transmutação" },
];

export function spellSchoolsInGame(): { id: string; name: string }[] {
  const used = new Set(SPELLS.map((spell) => spell.school));
  return SPELL_SCHOOLS.filter((school) => used.has(school.id));
}

/** Talentos que o herói pode marcar agora. Os sem efeito só aparecem se ele já os tiver. */
export function selectableFeats(build: Pick<CharacterBuild, "feats">) {
  return FEATS.filter((feat) => feat.effect !== "none" || build.feats.includes(feat.id));
}

const GENERAL_FEAT_LEVELS = [1, 3, 6, 9, 12, 15, 18];

export function featSlotsFor(raceId: string, classId: string, level: number): number {
  const race = getRace(raceId);
  const cls = getClass(classId);
  return (
    GENERAL_FEAT_LEVELS.filter((slot) => slot <= level).length +
    (race.bonusFeat ? 1 : 0) +
    cls.bonusFeatLevels.filter((slot) => slot <= level).length
  );
}

/** Calcula o total de espaços de talento considerando multiclasse e classes de prestígio. */
export function featSlotsForBuild(
  build: Pick<CharacterBuild, "raceId" | "classId" | "level" | "classes">,
): number {
  const race = getRace(build.raceId);
  const totalLevel = totalCharacterLevel(build);
  return (
    GENERAL_FEAT_LEVELS.filter((slot) => slot <= totalLevel).length +
    (race.bonusFeat ? 1 : 0) +
    multiclassBonusFeatCount(build)
  );
}

export function focusWeaponsFor(classId: string) {
  const cls = getClass(classId);
  return WEAPONS.filter(
    (weapon) =>
      cls.weaponProficiency === "martial" ||
      weapon.proficiency === "simple" ||
      Boolean(cls.extraWeaponProficiencies?.includes(weapon.id)),
  );
}

export function focusWeaponsForBuild(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
) {
  const prof = multiclassProficiencies(build);
  return WEAPONS.filter(
    (weapon) =>
      prof.weaponProficiency === "martial" ||
      weapon.proficiency === "simple" ||
      prof.extraWeaponProficiencies.has(weapon.id),
  );
}

export function featBlockReason(
  build: CharacterBuild,
  featId: string,
  chosen: string[] = build.feats,
): string | null {
  const feat = FEATS.find((item) => item.id === featId);
  if (!feat) return "Talento desconhecido.";
  const prereq = feat.prereq;
  if (!prereq) return null;
  const race = getRace(build.raceId);
  const totalLevel = totalCharacterLevel(build);
  const scores = applyLevelScores(applyRacialScores(build.baseScores, race.abilityMods), build.levelScores);
  if (prereq.abilities) {
    for (const [ability, minimum] of Object.entries(prereq.abilities) as [Ability, number][]) {
      if (scores[ability] < minimum) return `Requer ${abilityLabel(ability)} ${minimum}.`;
    }
  }
  if (prereq.bab && multiclassBab(build) < prereq.bab) {
    return `Requer bônus base de ataque +${prereq.bab}.`;
  }
  if (prereq.characterLevel && totalLevel < prereq.characterLevel) {
    return `Requer nível ${prereq.characterLevel}.`;
  }
  if (prereq.classLevel) {
    if (classLevelOf(build, prereq.classLevel.classId) < prereq.classLevel.level) {
      return `Requer ${getClass(prereq.classLevel.classId).name} de ${prereq.classLevel.level}º nível.`;
    }
  }
  if (prereq.casterLevel) {
    const progressions = effectiveCasterProgressions(build);
    const maxCl = Math.max(
      progressions.reduce((max, p) => Math.max(max, p.casterLevel), 0),
      effectiveArcaneCasterLevel(build),
    );
    if (maxCl < prereq.casterLevel) return `Requer nível de conjurador ${prereq.casterLevel}.`;
  }
  if (prereq.skillRanks) {
    const ranks = build.skillRanks[prereq.skillRanks.id] ?? 0;
    if (ranks < prereq.skillRanks.ranks) return "Requer graduações de perícia.";
  }
  if (prereq.turnUndead && !hasTurnUndead(build)) {
    return "Requer a habilidade de expulsar mortos-vivos.";
  }
  if (prereq.wildShape && classLevelOf(build, "druid") < 5) {
    return "Requer Forma Selvagem (Druida 5º nível).";
  }
  if (prereq.animalCompanion && !hasAnimalCompanion(build)) {
    return "Requer a habilidade de classe Companheiro Animal (Druida 1º nível ou Ranger 4º nível).";
  }
  if (prereq.anyMetamagicFeat && metamagicFeatsIn(chosen).length === 0) {
    return "Requer ao menos um talento metamágico.";
  }
  if (prereq.feats?.some((id) => !chosen.includes(id))) {
    const missing = prereq.feats
      .filter((id) => !chosen.includes(id))
      .map((id) => getFeat(id).name)
      .join(", ");
    return `Requer ${missing}.`;
  }
  return null;
}

function abilityLabel(ability: Ability): string {
  return { str: "For", dex: "Des", con: "Con", int: "Int", wis: "Sab", cha: "Car" }[ability];
}

function duplicateAllowed(feats: string[]): boolean {
  const counts = new Map<string, number>();
  for (const id of feats) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const [id, count] of counts) {
    if (count === 1) continue;
    const feat = FEATS.find((item) => item.id === id);
    if (!feat?.repeatable || !isStackableFeat(id)) return false;
  }
  return true;
}

export function replaceFeats(
  build: CharacterBuild,
  selection: FeatSelection,
): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  const { feats, weaponFocusId, spellFocusSchool, skillFocusId, divineMetamagicFeatId } = selection;
  if (feats.some((id) => !FEATS.some((feat) => feat.id === id))) {
    return { ok: false, error: "Talento desconhecido." };
  }
  if (!duplicateAllowed(feats)) return { ok: false, error: "Não repita talentos." };
  const slots = featSlotsForBuild(build);
  if (feats.length !== slots) {
    return { ok: false, error: `Escolha ${slots} talento${slots > 1 ? "s" : ""}.` };
  }
  for (const id of feats) {
    const feat = getFeat(id);
    if (feat.effect === "none" && !build.feats.includes(id)) {
      return { ok: false, error: `${feat.name} ainda não tem efeito.` };
    }
    const reason = featBlockReason(build, id, feats);
    if (reason) return { ok: false, error: reason };
  }
  const focused = feats.includes("weapon-focus");
  if (focused && !focusWeaponsForBuild(build).some((weapon) => weapon.id === weaponFocusId)) {
    return { ok: false, error: "Escolha uma arma que a classe usa para o Foco em Arma." };
  }
  const spellFocused = feats.includes("spell-focus");
  if (spellFocused && !spellSchoolsInGame().some((school) => school.id === spellFocusSchool)) {
    return { ok: false, error: "Escolha a escola do Foco em Magia." };
  }
  const skillFocused = feats.includes("skill-focus");
  const validSkillFocus =
    SKILLS.some((skill) => skill.id === skillFocusId) ||
    (skillFocusId === "knowledge" && build.skillFocusId === "knowledge");
  if (skillFocused && !validSkillFocus) {
    return { ok: false, error: "Escolha a perícia do Foco em Perícia." };
  }
  const divineMetamagic = feats.includes("divine-metamagic");
  if (divineMetamagic && !metamagicFeatsIn(feats).some((feat) => feat.id === divineMetamagicFeatId)) {
    return { ok: false, error: "Escolha o talento metamágico da Metamagia Divina." };
  }
  return {
    ok: true,
    build: {
      ...build,
      feats,
      weaponFocusId: focused ? weaponFocusId : undefined,
      spellFocusSchool: spellFocused ? spellFocusSchool : undefined,
      skillFocusId: skillFocused ? skillFocusId : undefined,
      ...(divineMetamagic
        ? { divineMetamagicFeatId }
        : build.divineMetamagicFeatId !== undefined
          ? { divineMetamagicFeatId: undefined }
          : {}),
    },
  };
}
