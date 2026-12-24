import { SPELL_LIST_PT } from "@/lib/data/compendium/glossary";
import {
  CLASSES,
  FEATS,
  KNOWLEDGE_SKILL_IDS,
  PRESTIGE_CLASSES,
  getClass,
  getClericDomain,
  getDeity,
  getPrestigeClass,
  getSkillLabel,
  isKnowledgeSkillId,
  isPrestigeClassId,
  type ClassDef,
  type PrestigeClassDef,
} from "@/lib/data/srd";
import { abilityModifier, baseAttackBonus, baseSave } from "@/lib/rules/character";
import type {
  Ability,
  AbilityScores,
  CharacterBuild,
  ClassLevelEntry,
} from "@/lib/rules/types";

export interface ResolvedClassEntry {
  classId: string;
  level: number;
  name: string;
  isPrestige: boolean;
  advancesClassId?: string;
  baseDef?: ClassDef;
  prestigeDef?: PrestigeClassDef;
}

export interface ActiveCasterProgression {
  /** ID da lista de magias (ex.: "wizard", "cleric", "assassin", "blackguard"). */
  listId: string;
  /** Nome amigável da tradição/classe. */
  labelPt: string;
  /** Classe base ou própria que fornece as tabelas de espaços/conhecidas. */
  sourceClassId: string;
  /** Tradição arcana ou divina. */
  caster: "arcane" | "divine";
  /** Preparada ou espontânea. */
  casting: "prepared" | "spontaneous";
  /** Atributo-chave da conjuração. */
  spellAbility: Ability;
  /** Nível efetivo na tabela de espaços/conhecidas (base + avanços de prestígio). */
  effectiveTableLevel: number;
  /** Nível de Conjurador (inclui metade p/ Paladino/Ranger e +Hierofante). */
  casterLevel: number;
  /** Maior círculo desbloqueado na tabela (0..9, ou -1 se ainda nenhum). */
  maxUnlockedCircle: number;
  /** Tabela de espaços base (antes de bônus de atributo e domínios). */
  baseSlotsPerDay: number[];
  /** Tabela de conhecidas (somente conjuradores espontâneos). */
  spellsKnown?: number[];
  isPrestigeOwnList: boolean;
}

/**
 * Normaliza a pilha de classes do personagem, mantendo 100% de retrocompatibilidade
 * com fichas legadas que só possuem `classId` + `level`.
 */
export function normalizedClasses(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): ClassLevelEntry[] {
  if (build.classes && build.classes.length > 0) {
    return build.classes.filter((entry) => entry.level > 0);
  }
  return [{ classId: build.classId, level: Math.max(1, build.level) }];
}

export function resolveClassStack(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): ResolvedClassEntry[] {
  return normalizedClasses(build).map((entry) => {
    const prestige = getPrestigeClass(entry.classId);
    if (prestige) {
      return {
        classId: entry.classId,
        level: entry.level,
        name: prestige.name,
        isPrestige: true,
        advancesClassId: entry.advancesClassId,
        prestigeDef: prestige,
      };
    }
    const base = getClass(entry.classId);
    return {
      classId: entry.classId,
      level: entry.level,
      name: base.name,
      isPrestige: false,
      baseDef: base,
    };
  });
}

export function totalCharacterLevel(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): number {
  return normalizedClasses(build).reduce((sum, entry) => sum + entry.level, 0);
}

export function classLevelOf(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  classId: string,
): number {
  return normalizedClasses(build)
    .filter((entry) => entry.classId === classId)
    .reduce((sum, entry) => sum + entry.level, 0);
}

export function formatClassSummaryPt(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): string {
  const stack = resolveClassStack(build);
  return stack.map((entry) => `${entry.name} ${entry.level}`).join(" / ");
}

/** BBA oficial multiclasse SRD 3.5: soma do BBA de cada classe individualmente. */
export function multiclassBab(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): number {
  return resolveClassStack(build).reduce((sum, entry) => {
    const prog = entry.prestigeDef?.bab ?? entry.baseDef!.bab;
    return sum + baseAttackBonus(prog, entry.level);
  }, 0);
}

/** Testes de resistência base multiclasse SRD 3.5: soma dos saves base de cada classe. */
export function multiclassBaseSaves(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): { fort: number; ref: number; will: number } {
  let fort = 0;
  let ref = 0;
  let will = 0;
  for (const entry of resolveClassStack(build)) {
    const def = entry.prestigeDef ?? entry.baseDef!;
    fort += baseSave(def.fort, entry.level);
    ref += baseSave(def.ref, entry.level);
    will += baseSave(def.will, entry.level);
  }
  return { fort, ref, will };
}

/**
 * Pontos de Vida oficiais multiclasse SRD 3.5:
 * 1º nível da primeira classe maximizado + demais níveis com média arredondada para cima (floor(d/2)+1).
 * Produz resultado idêntico a `hitPoints()` para fichas monoclasse.
 */
export function multiclassHitPoints(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  conMod: number,
  toughnessCount: number,
): number {
  const stack = resolveClassStack(build);
  let total = 0;
  let isFirstLevel = true;
  for (const entry of stack) {
    const hd = entry.prestigeDef?.hitDie ?? entry.baseDef!.hitDie;
    for (let i = 0; i < entry.level; i += 1) {
      if (isFirstLevel) {
        total += hd + conMod;
        isFirstLevel = false;
      } else {
        total += Math.floor(hd / 2) + 1 + conMod;
      }
    }
  }
  return Math.max(1, total + toughnessCount * 3);
}

export function effectiveDomains(
  build: Pick<CharacterBuild, "classId" | "level" | "classes" | "domains">,
): string[] {
  const result = [...(build.domains ?? [])];
  if (classLevelOf(build, "church-inquisitor") >= 1 && !result.includes("domain:inquisition")) {
    result.push("domain:inquisition");
  }
  return result;
}

export function maxSelectableDomains(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): number {
  if (classLevelOf(build, "cleric") <= 0) return 0;
  return 2 + (classLevelOf(build, "radiant-servant-of-pelor") >= 5 ? 1 : 0);
}

export function multiclassClassSkills(
  build: Pick<CharacterBuild, "classId" | "level" | "classes" | "domains">,
): Set<string> {
  const set = new Set<string>();
  for (const entry of resolveClassStack(build)) {
    const list = entry.prestigeDef?.classSkills ?? entry.baseDef!.classSkills;
    for (const id of list) set.add(id);
  }
  for (const dom of effectiveDomains(build)) {
    const def = getClericDomain(dom);
    if (!def?.classSkills) continue;
    for (const id of def.classSkills) set.add(id);
  }
  return set;
}

const ARMOR_RANK: Record<"none" | "light" | "medium" | "heavy", number> = {
  none: 0,
  light: 1,
  medium: 2,
  heavy: 3,
};

export function multiclassProficiencies(
  build: Pick<CharacterBuild, "classId" | "level" | "classes" | "deityId" | "domains">,
): {
  weaponProficiency: "simple" | "martial";
  extraWeaponProficiencies: Set<string>;
  armorProficiency: "none" | "light" | "medium" | "heavy";
  shield: boolean;
} {
  let weaponProficiency: "simple" | "martial" = "simple";
  const extraWeaponProficiencies = new Set<string>();
  let armorProficiency: "none" | "light" | "medium" | "heavy" = "none";
  let shield = false;

  for (const entry of resolveClassStack(build)) {
    const def = entry.prestigeDef ?? entry.baseDef!;
    if (def.weaponProficiency === "martial") weaponProficiency = "martial";
    if (entry.baseDef?.extraWeaponProficiencies) {
      for (const w of entry.baseDef.extraWeaponProficiencies) extraWeaponProficiencies.add(w);
    }
    const armor = def.armorProficiency ?? "none";
    if (ARMOR_RANK[armor] > ARMOR_RANK[armorProficiency]) armorProficiency = armor;
    if (def.shield) shield = true;
  }

  if (classLevelOf(build, "cleric") > 0 && effectiveDomains(build).includes("domain:war")) {
    const deity = getDeity(build.deityId);
    if (deity?.favoredWeaponId) {
      extraWeaponProficiencies.add(deity.favoredWeaponId);
    }
  }

  return { weaponProficiency, extraWeaponProficiencies, armorProficiency, shield };
}

export function multiclassSneakDice(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): number {
  let dice = 0;
  for (const entry of resolveClassStack(build)) {
    const table = entry.prestigeDef?.sneakAttack ?? entry.baseDef!.sneakAttack;
    dice += table[Math.max(0, entry.level - 1)] ?? 0;
  }
  return dice;
}

export function multiclassBonusFeatCount(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): number {
  let bonus = 0;
  for (const entry of resolveClassStack(build)) {
    const levels = entry.prestigeDef?.bonusFeatLevels ?? entry.baseDef!.bonusFeatLevels;
    bonus += levels.filter((lvl) => lvl <= entry.level).length;
  }
  return bonus;
}

export function multiclassSkillBudget(
  build: Pick<CharacterBuild, "raceId" | "classId" | "level" | "classes">,
  intScore: number,
  extraRaceSkillPoints: number,
): number {
  const stack = resolveClassStack(build);
  const intMod = abilityModifier(intScore);
  let total = 0;
  let isFirstLevel = true;
  const racePerLevel = extraRaceSkillPoints > 0 ? 1 : 0;

  for (const entry of stack) {
    const baseSp = entry.prestigeDef?.skillPoints ?? entry.baseDef!.skillPoints;
    const perLevel = Math.max(1, baseSp + intMod);
    for (let i = 0; i < entry.level; i += 1) {
      if (isFirstLevel) {
        total += perLevel * 4 + extraRaceSkillPoints;
        isFirstLevel = false;
      } else {
        total += perLevel + racePerLevel;
      }
    }
  }
  return total;
}

/**
 * Calcula bônus passivos mecânicos oficiais de Classes de Prestígio (SRD 3.5 + Complete Divine):
 * - Discípulo do Dragão: For (+2/+4/+6/+8), Con (+2), Int (+2), Car (+2) e Armadura Natural (+1..+4)
 * - Defensor Anão: Bônus de CA (+1..+4)
 * - Duelista: Defesa Astuta (+mín(nível, mod Int) na CA sem armadura/escudo)
 * - Algoz: Bênção Sombria (nv 2+, +Car nas resistências)
 * - Servo Radiante de Pelor: Aura de Proteção (nv 3+, +2 moral em Vontade)
 */
export function prestigePassiveBonuses(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  baseAndGearScores: AbilityScores,
  unarmoredNoShield: boolean,
): {
  abilityMods: Partial<AbilityScores>;
  naturalArmor: number;
  acBonus: number;
  acBonusLabel?: string;
  saveBonus: number;
  saveBonusLabel?: string;
  willSaveBonus: number;
  willSaveBonusLabel?: string;
  evasion: boolean;
  improvedEvasion: boolean;
  uncannyDodge: boolean;
} {
  const dd = classLevelOf(build, "dragon-disciple");
  const abilityMods: Partial<AbilityScores> = {};
  let naturalArmor = 0;
  if (dd > 0) {
    const strBonus = (dd >= 2 ? 2 : 0) + (dd >= 4 ? 2 : 0) + (dd >= 10 ? 4 : 0);
    if (strBonus > 0) abilityMods.str = strBonus;
    if (dd >= 6) abilityMods.con = 2;
    if (dd >= 8) abilityMods.int = 2;
    if (dd >= 10) abilityMods.cha = 2;
    naturalArmor = (dd >= 1 ? 1 : 0) + (dd >= 4 ? 1 : 0) + (dd >= 7 ? 1 : 0) + (dd >= 10 ? 1 : 0);
  }

  const def = classLevelOf(build, "dwarven-defender");
  const defenderAc = def > 0 ? 1 + Math.floor((def - 1) / 3) : 0;

  const duelist = classLevelOf(build, "duelist");
  const effectiveInt = baseAndGearScores.int + (abilityMods.int ?? 0);
  const cannyDefense =
    duelist > 0 && unarmoredNoShield
      ? Math.min(duelist, Math.max(0, abilityModifier(effectiveInt)))
      : 0;

  const acBonus = defenderAc + cannyDefense;
  const acBonusLabel =
    defenderAc > 0 && cannyDefense > 0
      ? "Defensor/Duelista"
      : defenderAc > 0
        ? "Defensor Anão"
        : cannyDefense > 0
          ? "Defesa Astuta"
          : undefined;

  const bg = classLevelOf(build, "blackguard");
  const effectiveCha = baseAndGearScores.cha + (abilityMods.cha ?? 0);
  const darkBlessing = bg >= 2 ? Math.max(0, abilityModifier(effectiveCha)) : 0;

  const rsop = classLevelOf(build, "radiant-servant-of-pelor");
  const auraOfWarding = rsop >= 3 ? 2 : 0;

  const sd = classLevelOf(build, "shadowdancer");
  const ddUncanny = def >= 2;

  return {
    abilityMods,
    naturalArmor,
    acBonus,
    acBonusLabel,
    saveBonus: darkBlessing,
    saveBonusLabel: darkBlessing > 0 ? "Bênção Sombria" : undefined,
    willSaveBonus: auraOfWarding,
    willSaveBonusLabel: auraOfWarding > 0 ? "Aura de Proteção" : undefined,
    evasion: sd >= 2,
    improvedEvasion: sd >= 10,
    uncannyDodge: sd >= 2 || ddUncanny,
  };
}

/**
 * Calcula todas as progressões de conjuração ativas do personagem, aplicando os avanços
 * de "+1 nível de classe conjuradora existente" (arcana, divina, qualquer ou dual do Teurgo Místico),
 * mais listas próprias (Assassino, Algoz) e bônus de NC do Hierofante.
 */
export function effectiveCasterProgressions(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): ActiveCasterProgression[] {
  const stack = resolveClassStack(build);

  // 1. Progressões de classes base conjuradoras
  const baseCasters = new Map<
    string,
    {
      def: ClassDef;
      effectiveLevel: number;
      bonusCasterLevel: number;
    }
  >();

  for (const entry of stack) {
    if (!entry.baseDef) continue;
    const def = entry.baseDef;
    if (def.caster === "none" || !def.casting || !def.spellAbility) continue;
    const existing = baseCasters.get(def.id);
    if (existing) {
      existing.effectiveLevel += entry.level;
    } else {
      baseCasters.set(def.id, { def, effectiveLevel: entry.level, bonusCasterLevel: 0 });
    }
  }

  const pickBestBase = (
    filter: "arcane" | "divine" | "any",
    preferredId?: string,
  ): { def: ClassDef; effectiveLevel: number; bonusCasterLevel: number } | null => {
    if (preferredId) {
      const hit = baseCasters.get(preferredId);
      if (hit && (filter === "any" || hit.def.caster === filter)) return hit;
    }
    let best: { def: ClassDef; effectiveLevel: number; bonusCasterLevel: number } | null = null;
    for (const candidate of baseCasters.values()) {
      if (filter !== "any" && candidate.def.caster !== filter) continue;
      if (!best || candidate.effectiveLevel > best.effectiveLevel) best = candidate;
    }
    return best;
  };

  // 2. Aplica avanços de Classes de Prestígio
  const ownListProgressions: ActiveCasterProgression[] = [];
  for (const entry of stack) {
    const p = entry.prestigeDef;
    if (!p) continue;
    if (p.spellcastingAdvancement === "full-arcane") {
      const target = pickBestBase("arcane", entry.advancesClassId);
      if (target) target.effectiveLevel += entry.level;
    } else if (p.spellcastingAdvancement === "arcane-from-2nd") {
      const target = pickBestBase("arcane", entry.advancesClassId);
      if (target) target.effectiveLevel += Math.max(0, entry.level - 1);
    } else if (p.spellcastingAdvancement === "full-divine") {
      const target = pickBestBase("divine", entry.advancesClassId);
      if (target) target.effectiveLevel += entry.level;
    } else if (p.spellcastingAdvancement === "full-any") {
      const target = pickBestBase("any", entry.advancesClassId);
      if (target) target.effectiveLevel += entry.level;
    } else if (p.spellcastingAdvancement === "dual-arcane-divine") {
      const arc = pickBestBase("arcane");
      const div = pickBestBase("divine");
      if (arc) arc.effectiveLevel += entry.level;
      if (div) div.effectiveLevel += entry.level;
    } else if (p.id === "hierophant") {
      const div = pickBestBase("divine", entry.advancesClassId);
      if (div) div.bonusCasterLevel += entry.level;
    } else if (
      p.spellcastingAdvancement === "own-list" &&
      p.ownSpellCaster &&
      p.ownSpellCasting &&
      p.ownSpellAbility &&
      p.spellsPerDay
    ) {
      const capped = Math.min(p.maxLevels, entry.level);
      const baseSlots = [...(p.spellsPerDay[capped] ?? [])];
      const maxCircle = baseSlots.length - 1;
      ownListProgressions.push({
        listId: p.id,
        labelPt: p.name,
        sourceClassId: p.id,
        caster: p.ownSpellCaster,
        casting: p.ownSpellCasting,
        spellAbility: p.ownSpellAbility,
        effectiveTableLevel: capped,
        casterLevel: capped,
        maxUnlockedCircle: maxCircle,
        baseSlotsPerDay: baseSlots,
        ...(p.spellsKnown ? { spellsKnown: [...(p.spellsKnown[capped] ?? [])] } : {}),
        isPrestigeOwnList: true,
      });
    }
  }

  // 3. Converte classes base avançadas em progressões finais
  const results: ActiveCasterProgression[] = [];
  for (const item of baseCasters.values()) {
    const capped = Math.min(20, item.effectiveLevel);
    const baseSlots = [...(item.def.spellsPerDay[capped] ?? [])];
    const maxCircle = baseSlots.length - 1;
    const baseCl = item.def.halfCaster ? (capped >= 4 ? Math.floor(capped / 2) : 0) : capped;
    results.push({
      listId: item.def.id,
      labelPt: item.def.name,
      sourceClassId: item.def.id,
      caster: item.def.caster as "arcane" | "divine",
      casting: item.def.casting!,
      spellAbility: item.def.spellAbility!,
      effectiveTableLevel: capped,
      casterLevel: baseCl + item.bonusCasterLevel,
      maxUnlockedCircle: maxCircle,
      baseSlotsPerDay: baseSlots,
      ...(item.def.spellsKnown ? { spellsKnown: [...(item.def.spellsKnown[capped] ?? [])] } : {}),
      isPrestigeOwnList: false,
    });
  }

  return [...results, ...ownListProgressions];
}

export interface PrestigeRequirementCheck {
  labelPt: string;
  met: boolean;
}

export interface PrestigeEligibilityResult {
  eligible: boolean;
  checks: PrestigeRequirementCheck[];
  missing: string[];
}

function hasSpecificKnowledgeRanks(skillRanks: Record<string, number>): boolean {
  return KNOWLEDGE_SKILL_IDS.some((id) => (skillRanks[id] ?? 0) > 0);
}

function effectiveSkillRanks(build: CharacterBuild, skillId: string): number {
  const direct = build.skillRanks[skillId] ?? 0;
  if (direct > 0) return direct;
  if (isKnowledgeSkillId(skillId) && !hasSpecificKnowledgeRanks(build.skillRanks)) {
    return build.skillRanks.knowledge ?? 0;
  }
  return 0;
}

/**
 * Valida formalmente todos os pré-requisitos de qualquer Classe de Prestígio (SRD 3.5 + Complete Divine).
 */
export function checkPrestigeRequirements(
  build: CharacterBuild,
  prestigeId: string,
): PrestigeEligibilityResult {
  const def = getPrestigeClass(prestigeId);
  if (!def) {
    return {
      eligible: false,
      checks: [{ labelPt: `Classe de prestígio desconhecida: ${prestigeId}`, met: false }],
      missing: [`Classe de prestígio desconhecida: ${prestigeId}`],
    };
  }

  const checks: PrestigeRequirementCheck[] = [];
  const req = def.requirements;
  const totalLvl = totalCharacterLevel(build);
  const currentPrestigeLvl = classLevelOf(build, prestigeId);

  if (currentPrestigeLvl >= def.maxLevels) {
    checks.push({
      labelPt: `Limite máximo da classe (${def.maxLevels} níveis) já atingido`,
      met: false,
    });
  }
  if (totalLvl >= 20) {
    checks.push({ labelPt: "Nível total do personagem abaixo de 20", met: false });
  }

  if (req.raceIds && req.raceIds.length > 0) {
    const met = req.raceIds.includes(build.raceId);
    checks.push({ labelPt: `Raça: ${req.raceIds.join(" ou ")}`, met });
  }

  if (req.alignment === "lawful") {
    checks.push({ labelPt: "Tendência: qualquer Leal", met: build.alignment.startsWith("L") });
  } else if (req.alignment === "non-lawful") {
    checks.push({ labelPt: "Tendência: qualquer não-Leal", met: !build.alignment.startsWith("L") });
  } else if (req.alignment === "evil") {
    checks.push({ labelPt: "Tendência: qualquer Maligna", met: build.alignment.endsWith("M") });
  } else if (req.alignment === "lawful-good-or-neutral") {
    checks.push({
      labelPt: "Tendência: Leal e Bom ou Leal e Neutro",
      met: build.alignment === "LB" || build.alignment === "LN",
    });
  } else if (req.alignment === "neutral-good") {
    checks.push({
      labelPt: "Tendência: Neutro e Bom",
      met: build.alignment === "NB",
    });
  }

  if (req.minBab !== undefined) {
    const bab = multiclassBab(build);
    checks.push({
      labelPt: `BBA +${req.minBab} (atual: +${bab})`,
      met: bab >= req.minBab,
    });
  }

  if (req.minBaseWill !== undefined) {
    const baseWill = multiclassBaseSaves(build).will;
    checks.push({
      labelPt: `Vontade base +${req.minBaseWill} (atual: +${baseWill})`,
      met: baseWill >= req.minBaseWill,
    });
  }

  if (req.skills) {
    for (const sk of req.skills) {
      const ranks = effectiveSkillRanks(build, sk.skillId);
      checks.push({
        labelPt: `Perícia ${getSkillLabel(sk.skillId)}: ${sk.ranks} grad. (atual: ${ranks})`,
        met: ranks >= sk.ranks,
      });
    }
  }

  if (req.anyKnowledgeSkills) {
    const { count, ranks } = req.anyKnowledgeSkills;
    const qualified = KNOWLEDGE_SKILL_IDS.filter(
      (id) => (build.skillRanks[id] ?? 0) >= ranks,
    ).length;
    const legacySatisfied =
      !hasSpecificKnowledgeRanks(build.skillRanks) &&
      (build.skillRanks.knowledge ?? 0) >= ranks;
    const effectiveCount = legacySatisfied ? count : qualified;
    checks.push({
      labelPt: `${count} perícias de Conhecimento com ${ranks} grad. cada (atual: ${effectiveCount}/${count})`,
      met: effectiveCount >= count,
    });
  }

  if (req.feats) {
    for (const featId of req.feats) {
      const met = build.feats.includes(featId);
      const featName = FEATS.find((item) => item.id === featId)?.name ?? featId;
      checks.push({ labelPt: `Talento: ${featName}`, met });
    }
  }

  if (req.requiredDomains && req.requiredDomains.length > 0) {
    const activeDomains = effectiveDomains(build);
    for (const dom of req.requiredDomains) {
      const label = SPELL_LIST_PT[dom] ?? dom;
      checks.push({
        labelPt: `Acesso ao ${label}`,
        met: activeDomains.includes(dom),
      });
    }
  }

  if (req.requiresMartialWeaponProficiency) {
    const prof = multiclassProficiencies(build);
    checks.push({
      labelPt: "Proficiência em todas as armas marciais",
      met: prof.weaponProficiency === "martial",
    });
  }

  if (req.minSneakDice !== undefined) {
    const sneak = multiclassSneakDice(build);
    checks.push({
      labelPt: `Ataque Furtivo +${req.minSneakDice}d6 (atual: +${sneak}d6)`,
      met: sneak >= req.minSneakDice,
    });
  }

  const progressions = effectiveCasterProgressions(build);
  const maxArcane = progressions
    .filter((p) => p.caster === "arcane")
    .reduce((m, p) => Math.max(m, p.maxUnlockedCircle), -1);
  const maxDivine = progressions
    .filter((p) => p.caster === "divine")
    .reduce((m, p) => Math.max(m, p.maxUnlockedCircle), -1);
  const maxAny = Math.max(maxArcane, maxDivine);

  if (req.minArcaneCircle !== undefined) {
    checks.push({
      labelPt: `Conjurar magias arcanas de ${req.minArcaneCircle}º círculo`,
      met: maxArcane >= req.minArcaneCircle,
    });
  }

  if (req.minDivineCircle !== undefined) {
    checks.push({
      labelPt: `Conjurar magias divinas de ${req.minDivineCircle}º círculo`,
      met: maxDivine >= req.minDivineCircle,
    });
  }

  if (req.minAnyCircle !== undefined) {
    checks.push({
      labelPt: `Conjurar magias de ${req.minAnyCircle}º círculo`,
      met: maxAny >= req.minAnyCircle,
    });
  }

  if (req.requiresSpontaneousArcane) {
    const hasSpont = progressions.some(
      (p) => p.caster === "arcane" && p.casting === "spontaneous" && p.maxUnlockedCircle >= 0,
    );
    checks.push({
      labelPt: "Conjuração arcana espontânea (Feiticeiro ou Bardo)",
      met: hasSpont,
    });
  }

  const missing = checks.filter((c) => !c.met).map((c) => c.labelPt);
  return { eligible: missing.length === 0, checks, missing };
}

export function listAllClassesSummary(): {
  base: readonly ClassDef[];
  prestige: readonly PrestigeClassDef[];
} {
  return { base: CLASSES, prestige: PRESTIGE_CLASSES };
}

export { isPrestigeClassId };
