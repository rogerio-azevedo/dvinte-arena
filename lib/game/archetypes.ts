import { defaultPortraitFor } from "@/lib/data/portraits";
import { CLASSES, FEATS, SKILLS, getRace } from "@/lib/data/srd";
import type { ClassDef } from "@/lib/data/srd/classes";
import { defaultSpellsForClass, maxSkillRanks, skillBudgetFor } from "@/lib/game/build-character";
import { featBlockReason, featSlotsFor } from "@/lib/game/feats";
import { multiclassClassSkills } from "@/lib/game/multiclass";
import { purchaseFromKit } from "@/lib/game/shop";
import { defaultTokenForClass, suggestedTokenForWeapon } from "@/lib/minis/kaykit";
import {
  abilityIncreasesAt,
  applyLevelScores,
  applyRacialScores,
  pointBuyTotal,
} from "@/lib/rules/character";
import type {
  Ability,
  AbilityScores,
  Alignment,
  CharacterBuild,
  CharacterPhysicalProfile,
  CharacterPortrait,
  PointBuyBudget,
} from "@/lib/rules/types";

export interface ClassRoleMeta {
  roleTag: string;
  tagline: string;
  primaryAbilities: readonly Ability[];
  secondaryAbilities: readonly Ability[];
}

export const CLASS_ROLE_META: Record<string, ClassRoleMeta> = {
  fighter: {
    roleTag: "Linha de Frente",
    tagline: "Mestre das armas, armaduras pesadas e múltiplos talentos de combate.",
    primaryAbilities: ["str", "con"],
    secondaryAbilities: ["dex"],
  },
  cleric: {
    roleTag: "Suporte & Guerra",
    tagline: "Canaliza milagres divinos, cura aliados e expulsa mortos-vivos.",
    primaryAbilities: ["wis", "con"],
    secondaryAbilities: ["str", "cha"],
  },
  paladin: {
    roleTag: "Campeão Sagrado",
    tagline: "Defensor juramentado com cura pelas mãos, aura de coragem e golpe do mal.",
    primaryAbilities: ["str", "cha"],
    secondaryAbilities: ["con", "wis"],
  },
  barbarian: {
    roleTag: "Fúria & Impacto",
    tagline: "Maior vida do grupo, deslocamento veloz e golpes devastadores em fúria.",
    primaryAbilities: ["str", "con"],
    secondaryAbilities: ["dex"],
  },
  rogue: {
    roleTag: "Especialista & Furtivo",
    tagline: "Insuperável em perícias, armadilhas e ataques furtivos mortais.",
    primaryAbilities: ["dex", "con", "int"],
    secondaryAbilities: ["wis"],
  },
  ranger: {
    roleTag: "Batedor & Arqueiro",
    tagline: "Caçador preciso das fronteiras com inimigo predileto e ótimo acerto.",
    primaryAbilities: ["dex", "str"],
    secondaryAbilities: ["con", "wis"],
  },
  wizard: {
    roleTag: "Conjurador Arcano",
    tagline: "Grimório versátil capaz de controlar o campo de batalha e destruir inimigos.",
    primaryAbilities: ["int", "dex"],
    secondaryAbilities: ["con"],
  },
  sorcerer: {
    roleTag: "Magia Inata",
    tagline: "Conjuração espontânea de alto volume guiada pelo Carisma.",
    primaryAbilities: ["cha", "dex"],
    secondaryAbilities: ["con"],
  },
  bard: {
    roleTag: "Inspiração & Versatilidade",
    tagline: "Combina magia arcana, perícias sociais e conhecimento enciclopédico.",
    primaryAbilities: ["cha", "dex"],
    secondaryAbilities: ["int", "con"],
  },
  druid: {
    roleTag: "Guardião Primal",
    tagline: "Magias divinas da natureza, sobrevivência e controle elemental.",
    primaryAbilities: ["wis", "con"],
    secondaryAbilities: ["dex"],
  },
  monk: {
    roleTag: "Artista Marcial",
    tagline: "Velocidade extraordinária, defesas sem armadura e testes de resistência impecáveis.",
    primaryAbilities: ["dex", "wis"],
    secondaryAbilities: ["str", "con"],
  },
  warlock: {
    roleTag: "Invocador Arcano",
    tagline: "Rajada mística à vontade e invocações sobrenaturais guiadas pelo Carisma.",
    primaryAbilities: ["cha", "dex"],
    secondaryAbilities: ["con"],
  },
  binder: {
    roleTag: "Pactos & Vestígios",
    tagline: "Sela pactos diários com vestígios antigos, adaptando combate e poderes.",
    primaryAbilities: ["cha", "con"],
    secondaryAbilities: ["str", "dex"],
  },
};

export type AbilityDistributionProfile =
  | "focused"
  | "frontline"
  | "versatile"
  | "balanced-fallback";

export const CLASS_ABILITY_PRIORITY: Record<string, readonly Ability[]> = {
  fighter: ["str", "con", "dex", "wis", "int", "cha"],
  cleric: ["wis", "con", "str", "cha", "dex", "int"],
  rogue: ["dex", "con", "int", "wis", "str", "cha"],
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

export const CLASS_DISTRIBUTION_PROFILE: Record<string, Exclude<AbilityDistributionProfile, "balanced-fallback">> = {
  fighter: "frontline",
  barbarian: "frontline",
  rogue: "focused",
  wizard: "focused",
  sorcerer: "focused",
  druid: "focused",
  warlock: "focused",
  cleric: "versatile",
  paladin: "versatile",
  ranger: "versatile",
  bard: "versatile",
  monk: "versatile",
  binder: "versatile",
};

const BALANCED_FALLBACK_PRIORITY: readonly Ability[] = ["con", "dex", "wis", "int", "cha", "str"];

const ABILITY_SHORT_PT: Record<Ability, string> = {
  str: "FOR",
  dex: "DES",
  con: "CON",
  int: "INT",
  wis: "SAB",
  cha: "CAR",
};

const PROFILE_BUDGET_ARRAYS: Record<
  AbilityDistributionProfile,
  Record<PointBuyBudget, readonly [number, number, number, number, number, number]>
> = {
  // 1 atributo principal dominante + 2 atributos fortes de suporte (ex.: Ladino, Mago, Feiticeiro, Druida, Bruxo)
  focused: {
    15: [14, 12, 12, 9, 8, 8],
    22: [16, 14, 12, 10, 8, 8],
    25: [16, 14, 13, 10, 10, 8],
    28: [16, 14, 14, 12, 10, 8],
    32: [18, 14, 14, 10, 10, 8],
  },
  // 2 atributos-chave marciais altos + Destreza sólida (ex.: Guerreiro, Bárbaro)
  frontline: {
    15: [14, 14, 10, 9, 8, 8],
    22: [16, 14, 12, 10, 8, 8],
    25: [16, 14, 13, 10, 10, 8],
    28: [16, 14, 14, 12, 10, 8],
    32: [16, 16, 14, 12, 10, 8],
  },
  // 3 a 4 atributos relevantes equilibrados (ex.: Clérigo, Paladino, Ranger, Bardo, Monge, Pactuante)
  versatile: {
    15: [14, 12, 10, 10, 9, 8],
    22: [15, 14, 12, 10, 10, 8],
    25: [15, 14, 13, 12, 10, 8],
    28: [16, 14, 14, 12, 10, 8],
    32: [16, 14, 14, 14, 12, 8],
  },
  // Fallback explícito e equilibrado para classes sem perfil específico mapeado (sem viés de Guerreiro)
  "balanced-fallback": {
    15: [11, 11, 11, 10, 10, 10],
    22: [12, 12, 12, 12, 11, 11],
    25: [13, 13, 12, 12, 12, 11],
    28: [14, 14, 12, 12, 12, 12],
    32: [14, 14, 14, 14, 12, 12],
  },
};

export interface ClassAbilityProfileResolution {
  profile: AbilityDistributionProfile;
  priority: readonly Ability[];
  primaryAbilities: readonly Ability[];
  secondaryAbilities: readonly Ability[];
  source: "curated" | "derived-metadata" | "balanced-fallback";
  isFallback: boolean;
  focusLabelPt: string;
}

export interface AbilityAutoDistribution extends ClassAbilityProfileResolution {
  scores: AbilityScores;
  totalCost: number;
}

function formatAbilityListPt(abilities: readonly Ability[]): string {
  const names = abilities.map((ability) => ABILITY_SHORT_PT[ability]);
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

function uniquePriority(leading: readonly Ability[]): readonly Ability[] {
  const seen = new Set<Ability>();
  const ordered: Ability[] = [];
  for (const ability of [...leading, ...BALANCED_FALLBACK_PRIORITY]) {
    if (!seen.has(ability)) {
      seen.add(ability);
      ordered.push(ability);
    }
  }
  return ordered;
}

function focusLabelForProfile(
  profile: AbilityDistributionProfile,
  priority: readonly Ability[],
): string {
  if (profile === "balanced-fallback") {
    return "distribuição equilibrada padrão (sem perfil específico de classe)";
  }
  if (profile === "frontline") {
    return `linha de frente em ${formatAbilityListPt(priority.slice(0, 3))}`;
  }
  if (profile === "versatile") {
    return `equilibrada em ${formatAbilityListPt(priority.slice(0, 4))}`;
  }
  return `foco em ${formatAbilityListPt(priority.slice(0, 3))}`;
}

/**
 * Resolve prioridade e perfil de distribuição de atributos para qualquer classe:
 * 1) perfil curado, 2) derivação a partir de metadados reais da ClassDef,
 * 3) fallback equilibrado explícito (nunca assume Guerreiro silenciosamente).
 */
export function resolveClassAbilityProfile(
  classId: string,
  classDef?: ClassDef,
): ClassAbilityProfileResolution {
  const curatedPriority = CLASS_ABILITY_PRIORITY[classId];
  const curatedProfile = CLASS_DISTRIBUTION_PROFILE[classId];
  if (curatedPriority && curatedProfile) {
    const meta = CLASS_ROLE_META[classId];
    const primaryAbilities = meta?.primaryAbilities ?? curatedPriority.slice(0, 2);
    const secondaryAbilities = meta?.secondaryAbilities ?? curatedPriority.slice(2, 3);
    return {
      profile: curatedProfile,
      priority: curatedPriority,
      primaryAbilities,
      secondaryAbilities,
      source: "curated",
      isFallback: false,
      focusLabelPt: focusLabelForProfile(curatedProfile, curatedPriority),
    };
  }

  const resolvedClass = classDef ?? CLASSES.find((item) => item.id === classId);
  if (resolvedClass) {
    if (resolvedClass.spellAbility) {
      const heavyOrMartial =
        resolvedClass.armorProficiency === "heavy" ||
        (resolvedClass.hitDie >= 8 && resolvedClass.bab !== "half");
      const profile: Exclude<AbilityDistributionProfile, "balanced-fallback"> = heavyOrMartial
        ? "versatile"
        : "focused";
      const leading: Ability[] = heavyOrMartial
        ? [
            resolvedClass.spellAbility,
            "con",
            resolvedClass.armorProficiency === "none" || resolvedClass.armorProficiency === "light"
              ? "dex"
              : "str",
          ]
        : [resolvedClass.spellAbility, "dex", "con"];
      const priority = uniquePriority(leading);
      return {
        profile,
        priority,
        primaryAbilities: priority.slice(0, 2),
        secondaryAbilities: priority.slice(2, 3),
        source: "derived-metadata",
        isFallback: false,
        focusLabelPt: focusLabelForProfile(profile, priority),
      };
    }

    if (resolvedClass.sneakAttack.some((dice) => dice > 0) || resolvedClass.skillPoints >= 6) {
      const priority = uniquePriority(["dex", "con", "int", "wis", "str", "cha"]);
      return {
        profile: "focused",
        priority,
        primaryAbilities: ["dex", "con", "int"],
        secondaryAbilities: ["wis"],
        source: "derived-metadata",
        isFallback: false,
        focusLabelPt: focusLabelForProfile("focused", priority),
      };
    }

    if (resolvedClass.bab === "full" && resolvedClass.hitDie >= 10) {
      const priority = uniquePriority(["str", "con", "dex", "wis", "int", "cha"]);
      return {
        profile: "frontline",
        priority,
        primaryAbilities: ["str", "con"],
        secondaryAbilities: ["dex"],
        source: "derived-metadata",
        isFallback: false,
        focusLabelPt: focusLabelForProfile("frontline", priority),
      };
    }
  }

  return {
    profile: "balanced-fallback",
    priority: BALANCED_FALLBACK_PRIORITY,
    primaryAbilities: [],
    secondaryAbilities: [],
    source: "balanced-fallback",
    isFallback: true,
    focusLabelPt: focusLabelForProfile("balanced-fallback", BALANCED_FALLBACK_PRIORITY),
  };
}

/** Distribui exatamente o orçamento de Compra de Pontos usando o perfil da classe (ou fallback equilibrado). */
export function smartScoresForClass(
  classId: string,
  budget: PointBuyBudget,
  classDef?: ClassDef,
): AbilityScores {
  const resolved = resolveClassAbilityProfile(classId, classDef);
  const values =
    PROFILE_BUDGET_ARRAYS[resolved.profile][budget] ??
    PROFILE_BUDGET_ARRAYS[resolved.profile][25];
  const scores: AbilityScores = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
  resolved.priority.forEach((ability, index) => {
    scores[ability] = values[index]!;
  });
  return scores;
}

/** Retorna os valores sugeridos, custo verificado em pointBuyTotal e metadados explicativos para a Forja. */
export function autoDistributeForClass(
  classId: string,
  budget: PointBuyBudget,
  classDef?: ClassDef,
): AbilityAutoDistribution {
  const resolved = resolveClassAbilityProfile(classId, classDef);
  const scores = smartScoresForClass(classId, budget, classDef);
  return {
    ...resolved,
    scores,
    totalCost: pointBuyTotal(scores),
  };
}

/** Aloca um conjunto de 6 valores (ex.: rolagem 4d6) na ordem de prioridade da classe. */
export function assignPoolForClass(
  classId: string,
  totals: readonly number[],
  classDef?: ClassDef,
): { scores: AbilityScores; assignments: Record<Ability, number> } {
  const { priority } = resolveClassAbilityProfile(classId, classDef);
  const indexed = totals
    .map((value, index) => ({ value, index }))
    .sort((a, b) => b.value - a.value || a.index - b.index);
  const scores: AbilityScores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const assignments: Record<Ability, number> = { str: 0, dex: 1, con: 2, int: 3, wis: 4, cha: 5 };
  priority.forEach((ability, rank) => {
    const pick = indexed[rank]!;
    scores[ability] = pick.value;
    assignments[ability] = pick.index;
  });
  return { scores, assignments };
}

export const RECOMMENDED_FEATS_BY_CLASS: Record<string, readonly string[]> = {
  fighter: [
    "weapon-focus",
    "power-attack",
    "cleave",
    "improved-initiative",
    "toughness",
    "dodge",
    "weapon-specialization",
    "improved-critical",
  ],
  cleric: [
    "extra-turning",
    "extend-spell",
    "combat-casting",
    "improved-initiative",
    "toughness",
    "spell-focus",
    "power-attack",
    "divine-metamagic",
  ],
  paladin: [
    "power-attack",
    "weapon-focus",
    "cleave",
    "toughness",
    "improved-initiative",
    "extra-turning",
    "dodge",
  ],
  barbarian: [
    "power-attack",
    "cleave",
    "improved-initiative",
    "weapon-focus",
    "toughness",
    "great-cleave",
    "improved-critical",
  ],
  rogue: [
    "weapon-finesse",
    "improved-initiative",
    "dodge",
    "mobility",
    "combat-reflexes",
    "toughness",
    "nimble-fingers",
  ],
  ranger: [
    "point-blank-shot",
    "precise-shot",
    "rapid-shot",
    "weapon-focus",
    "improved-initiative",
    "manyshot",
    "toughness",
  ],
  wizard: [
    "improved-initiative",
    "spell-focus",
    "combat-casting",
    "spell-penetration",
    "toughness",
    "extend-spell",
    "greater-spell-focus",
  ],
  sorcerer: [
    "improved-initiative",
    "spell-focus",
    "combat-casting",
    "spell-penetration",
    "toughness",
    "extend-spell",
  ],
  bard: [
    "improved-initiative",
    "dodge",
    "weapon-finesse",
    "spell-focus",
    "combat-casting",
    "toughness",
  ],
  druid: [
    "spell-focus",
    "combat-casting",
    "improved-initiative",
    "toughness",
    "extend-spell",
    "iron-will",
  ],
  monk: [
    "dodge",
    "weapon-finesse",
    "improved-initiative",
    "mobility",
    "combat-reflexes",
    "toughness",
  ],
  warlock: [
    "point-blank-shot",
    "precise-shot",
    "improved-initiative",
    "dodge",
    "combat-casting",
    "spell-penetration",
    "toughness",
  ],
  binder: [
    "improved-initiative",
    "toughness",
    "dodge",
    "weapon-focus",
    "power-attack",
    "iron-will",
  ],
};

export const RECOMMENDED_SKILLS_BY_CLASS: Record<string, readonly string[]> = {
  fighter: ["intimidate", "climb", "jump", "ride", "swim"],
  cleric: ["concentration", "knowledge-religion", "heal", "spellcraft", "diplomacy"],
  paladin: ["diplomacy", "heal", "sense-motive", "ride", "knowledge-religion", "concentration"],
  barbarian: ["intimidate", "listen", "survival", "climb", "jump"],
  rogue: ["hide", "move-silently", "spot", "listen", "search", "disable-device", "open-lock", "tumble", "bluff"],
  ranger: ["spot", "listen", "survival", "hide", "move-silently", "search", "climb", "heal"],
  wizard: ["concentration", "spellcraft", "knowledge-arcana", "knowledge-planes", "knowledge-history"],
  sorcerer: ["concentration", "spellcraft", "bluff", "knowledge-arcana"],
  bard: ["perform", "diplomacy", "bluff", "use-magic-device", "tumble", "gather-information", "sense-motive"],
  druid: ["concentration", "spellcraft", "survival", "spot", "listen", "heal", "knowledge-nature"],
  monk: ["tumble", "spot", "listen", "hide", "move-silently", "balance", "concentration", "escape-artist"],
  warlock: ["use-magic-device", "bluff", "intimidate", "concentration", "spellcraft", "knowledge-arcana", "knowledge-planes", "sense-motive"],
  binder: ["bluff", "diplomacy", "intimidate", "sense-motive", "knowledge-arcana", "knowledge-planes", "knowledge-religion", "concentration"],
};

let cachedUnlocks: Map<string, string[]> | null = null;

/** Mapa: featId -> nomes de talentos que exigem este talento como pré-requisito. */
export function featUnlocksMap(): Map<string, string[]> {
  if (cachedUnlocks) return cachedUnlocks;
  const map = new Map<string, string[]>();
  for (const feat of FEATS) {
    for (const reqId of feat.prereq?.feats ?? []) {
      const list = map.get(reqId) ?? [];
      list.push(feat.name);
      map.set(reqId, list);
    }
  }
  cachedUnlocks = map;
  return map;
}

/** Preenche graduações recomendadas para a classe até zerar o orçamento (sem exceder máximos). */
export function suggestSkillRanksForClass(input: {
  raceId: string;
  classId: string;
  level: number;
  intScore: number;
  domains?: string[];
}): Record<string, number> {
  const { raceId, classId, level, intScore, domains = [] } = input;
  let remaining = skillBudgetFor(raceId, classId, level, intScore);
  const classSkillSet = multiclassClassSkills({
    classId,
    level,
    domains: classId === "cleric" && domains.length > 0 ? domains : undefined,
  });
  const preferred = RECOMMENDED_SKILLS_BY_CLASS[classId] ?? [];
  const orderedClassSkills = [
    ...preferred.filter((id) => classSkillSet.has(id)),
    ...SKILLS.map((s) => s.id).filter((id) => classSkillSet.has(id) && !preferred.includes(id)),
  ];
  const ranks: Record<string, number> = {};
  const classMax = maxSkillRanks(level, true);

  for (const skillId of orderedClassSkills) {
    if (remaining <= 0) break;
    const invest = Math.min(remaining, classMax);
    if (invest > 0) {
      ranks[skillId] = invest;
      remaining -= invest;
    }
  }
  if (remaining > 0) {
    const crossMax = maxSkillRanks(level, false);
    for (const skill of SKILLS) {
      if (remaining <= 0) break;
      if (ranks[skill.id]) continue;
      const invest = Math.min(remaining, crossMax);
      if (invest > 0) {
        ranks[skill.id] = invest;
        remaining -= invest;
      }
    }
  }
  return ranks;
}

export interface HeroArchetype {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  defaultName: string;
  raceId: string;
  classId: string;
  alignment: Alignment;
  deityId?: string;
  domains?: string[];
  favoredEnemy?: string;
  tokenId: string;
  portrait: CharacterPortrait;
  profile: CharacterPhysicalProfile;
  preferredFeats: readonly string[];
}

export const HERO_ARCHETYPES: readonly HeroArchetype[] = [
  {
    id: "solar-cleric",
    title: "Clérigo Solar",
    subtitle: "Escudo da luz, cura radiante e expulsão contra mortos-vivos.",
    badge: "Inspirado no Clássico",
    defaultName: "Gaspar Stronghorn",
    raceId: "human",
    classId: "cleric",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    tokenId: "solar-cleric-m",
    portrait: { kind: "gallery", id: "human-cleric-m-elder" },
    profile: {
      gender: "Masculino",
      age: 40,
      heightCm: 175,
      weightKg: 70,
      eyes: "Castanhos",
      hair: "Brancos",
      skin: "Branca",
      title: "Arauto de Pelor",
    },
    preferredFeats: ["extra-turning", "toughness", "combat-casting", "improved-initiative", "extend-spell"],
  },
  {
    id: "iron-vanguard",
    title: "Guardião da Montanha",
    subtitle: "Muralha anã de aço e machado feita para segurar a linha de frente.",
    badge: "Tanque",
    defaultName: "Bruenor Barba-de-Ferro",
    raceId: "dwarf",
    classId: "fighter",
    alignment: "LB",
    deityId: "moradin",
    tokenId: "solar-fighter-m",
    portrait: { kind: "gallery", id: "dwarf-fighter-m" },
    profile: {
      gender: "Masculino",
      age: 62,
      heightCm: 132,
      weightKg: 78,
      eyes: "Castanhos",
      hair: "Castanhos escuros",
      skin: "Bronzeada",
      title: "Martelo da Forja",
    },
    preferredFeats: ["weapon-focus", "power-attack", "cleave", "toughness", "improved-initiative"],
  },
  {
    id: "dawn-paladin",
    title: "Paladina da Alvorada",
    subtitle: "Campeã juramentada com alta defesa, liderança e golpes sagrados.",
    badge: "Defesa & Luz",
    defaultName: "Helena Alvorada",
    raceId: "human",
    classId: "paladin",
    alignment: "LB",
    deityId: "heironeous",
    tokenId: "solar-paladin-f",
    portrait: { kind: "gallery", id: "human-paladin-f" },
    profile: {
      gender: "Feminino",
      age: 26,
      heightCm: 172,
      weightKg: 64,
      eyes: "Castanhos",
      hair: "Castanhos escuros",
      skin: "Dourada",
      title: "Escudo da Alvorada",
    },
    preferredFeats: ["power-attack", "weapon-focus", "toughness", "improved-initiative", "cleave"],
  },
  {
    id: "astral-wizard",
    title: "Maga Astral",
    subtitle: "Conjuradora élfica de precisão arcana, controle e poder elemental.",
    badge: "Arcano",
    defaultName: "Lirael Estrelavento",
    raceId: "elf",
    classId: "wizard",
    alignment: "CB",
    deityId: "boccob",
    tokenId: "solar-wizard-f",
    portrait: { kind: "gallery", id: "elf-wizard-f" },
    profile: {
      gender: "Feminino",
      age: 134,
      heightCm: 164,
      weightKg: 49,
      eyes: "Verdes",
      hair: "Prateados",
      skin: "Pálida",
      title: "Guardiã das Runas",
    },
    preferredFeats: ["improved-initiative", "spell-focus", "combat-casting", "spell-penetration", "toughness"],
  },
  {
    id: "shadow-halfling",
    title: "Ladina Pé-Leve",
    subtitle: "Ágil, furtiva e letal nas costas dos inimigos desatentos.",
    badge: "Furtividade",
    defaultName: "Lidda Pé-Leve",
    raceId: "halfling",
    classId: "rogue",
    alignment: "CN",
    deityId: "olidammara",
    tokenId: "solar-rogue-f",
    portrait: { kind: "gallery", id: "halfling-rogue-f" },
    profile: {
      gender: "Feminino",
      age: 24,
      heightCm: 92,
      weightKg: 16,
      eyes: "Castanhos",
      hair: "Castanhos claros",
      skin: "Dourada",
      title: "Sombra Sorridente",
    },
    preferredFeats: ["weapon-finesse", "improved-initiative", "dodge", "mobility", "toughness"],
  },
  {
    id: "woodland-archer",
    title: "Arqueiro das Folhas",
    subtitle: "Disparos precisos à distância com olhos de águia na floresta.",
    badge: "Distância",
    defaultName: "Aelar Folha-Prata",
    raceId: "elf",
    classId: "ranger",
    alignment: "CB",
    deityId: "ehlonna",
    favoredEnemy: "humanoid",
    tokenId: "solar-ranger-m",
    portrait: { kind: "gallery", id: "elf-ranger-m" },
    profile: {
      gender: "Masculino",
      age: 128,
      heightCm: 168,
      weightKg: 56,
      eyes: "Verdes",
      hair: "Castanhos escuros",
      skin: "Clara",
      title: "Olho da Copa",
    },
    preferredFeats: ["point-blank-shot", "precise-shot", "rapid-shot", "weapon-focus", "improved-initiative"],
  },
  {
    id: "redtusk-barbarian",
    title: "Bárbaro Presa-Rubra",
    subtitle: "Força bruta imparável, fúria selvagem e resistência brutal.",
    badge: "Dano Bruto",
    defaultName: "Grom Presa-Rubra",
    raceId: "half-orc",
    classId: "barbarian",
    alignment: "CN",
    deityId: "kord",
    tokenId: "solar-barbarian-m",
    portrait: { kind: "gallery", id: "half-orc-barbarian-m" },
    profile: {
      gender: "Masculino",
      age: 22,
      heightCm: 196,
      weightKg: 112,
      eyes: "Âmbar",
      hair: "Pretos",
      skin: "Esverdeada",
      title: "Quebra-Escudos",
    },
    preferredFeats: ["power-attack", "cleave", "improved-initiative", "weapon-focus", "toughness"],
  },
  {
    id: "frontier-bard",
    title: "Menestrel Errante",
    subtitle: "Carisma, magia versátil e presença marcante em qualquer taverna.",
    badge: "Versátil",
    defaultName: "Kael Meia-Lua",
    raceId: "half-elf",
    classId: "bard",
    alignment: "CB",
    deityId: "fharlanghn",
    tokenId: "solar-bard-m",
    portrait: { kind: "gallery", id: "half-elf-bard-m" },
    profile: {
      gender: "Masculino",
      age: 29,
      heightCm: 174,
      weightKg: 66,
      eyes: "Azuis",
      hair: "Castanhos escuros",
      skin: "Dourada",
      title: "Voz das Estradas",
    },
    preferredFeats: ["improved-initiative", "dodge", "weapon-finesse", "combat-casting", "toughness"],
  },
];

export interface ArchetypeHydration {
  name: string;
  raceId: string;
  classId: string;
  alignment: Alignment;
  deityId: string;
  domains: string[];
  favoredEnemy: string;
  scores: AbilityScores;
  levelBonuses: AbilityScores;
  skillRanks: Record<string, number>;
  feats: string[];
  weaponFocusId: string;
  spellFocusSchool: string;
  skillFocusId: string;
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  bag: string[];
  spells: string[];
  tokenId: string;
  portrait: CharacterPortrait;
  profile: CharacterPhysicalProfile;
}

/** Constrói um estado de wizard 100% legal a partir de um arquétipo, escalado para qualquer nível e orçamento. */
export function hydrateArchetype(
  archetype: HeroArchetype,
  level: number,
  pointBuyBudget: PointBuyBudget,
): ArchetypeHydration {
  const scores = smartScoresForClass(archetype.classId, pointBuyBudget);
  const race = getRace(archetype.raceId);
  const levelPoints = abilityIncreasesAt(level);
  const primary = resolveClassAbilityProfile(archetype.classId).priority[0]!;
  const levelBonuses: AbilityScores = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  if (levelPoints > 0) levelBonuses[primary] = levelPoints;

  const finalScores = applyLevelScores(
    applyRacialScores(scores, race.abilityMods),
    levelPoints > 0 ? { [primary]: levelPoints } : undefined,
  );
  const gear = purchaseFromKit(archetype.classId, level);
  const domains = archetype.classId === "cleric" ? [...(archetype.domains ?? [])] : [];
  const skillRanks = suggestSkillRanksForClass({
    raceId: archetype.raceId,
    classId: archetype.classId,
    level,
    intScore: finalScores.int,
    domains,
  });

  const slots = featSlotsFor(archetype.raceId, archetype.classId, level);
  const draftBase: CharacterBuild = {
    id: "archetype-draft",
    name: archetype.defaultName,
    raceId: archetype.raceId,
    classId: archetype.classId,
    level,
    alignment: archetype.alignment,
    pointBuyBudget,
    baseScores: scores,
    levelScores: levelPoints > 0 ? { [primary]: levelPoints } : undefined,
    skillRanks,
    feats: [],
    weaponId: gear.weaponId,
    armorId: gear.armorId,
    shieldId: gear.shieldId,
    spells: [],
    deityId: archetype.deityId,
    domains: domains.length > 0 ? domains : undefined,
    xp: 0,
  };

  const featPool = [
    ...archetype.preferredFeats,
    ...(RECOMMENDED_FEATS_BY_CLASS[archetype.classId] ?? []),
    "toughness",
    "improved-initiative",
    "great-fortitude",
    "lightning-reflexes",
    "iron-will",
    "dodge",
  ];
  const feats: string[] = [];
  for (const id of featPool) {
    if (feats.length >= slots) break;
    if (feats.includes(id)) continue;
    const reason = featBlockReason({ ...draftBase, feats }, id, feats);
    if (!reason) feats.push(id);
  }
  while (feats.length < slots) {
    feats.push("toughness");
  }

  const spellAbility =
    archetype.classId === "wizard"
      ? finalScores.int
      : archetype.classId === "sorcerer" || archetype.classId === "bard"
        ? finalScores.cha
        : finalScores.wis;
  const spells = defaultSpellsForClass(archetype.classId, level, spellAbility);

  const tokenId =
    archetype.tokenId ||
    suggestedTokenForWeapon(gear.weaponId, archetype.classId) ||
    defaultTokenForClass(archetype.classId);

  return {
    name: archetype.defaultName,
    raceId: archetype.raceId,
    classId: archetype.classId,
    alignment: archetype.alignment,
    deityId: archetype.deityId ?? "",
    domains,
    favoredEnemy: archetype.favoredEnemy ?? "humanoid",
    scores,
    levelBonuses,
    skillRanks,
    feats,
    weaponFocusId: feats.includes("weapon-focus") ? gear.weaponId : "",
    spellFocusSchool: feats.includes("spell-focus") ? "evocation" : "",
    skillFocusId: feats.includes("skill-focus")
      ? Object.keys(skillRanks)[0] ?? "climb"
      : "",
    weaponId: gear.weaponId,
    armorId: gear.armorId,
    shieldId: gear.shieldId,
    bag: gear.bag,
    spells,
    tokenId,
    portrait:
      archetype.portrait ??
      defaultPortraitFor({
        raceId: archetype.raceId,
        classId: archetype.classId,
        gender: archetype.profile.gender,
      }),
    profile: { ...archetype.profile },
  };
}
