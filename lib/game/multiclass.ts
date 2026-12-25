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
import {
  maxBoundVestigesForBinderLevel,
  maxVestigeLevelForBinderLevel,
} from "@/lib/rules/binder";
import {
  contemplativeBonusDomainSlots,
  contemplativeDivineWholenessMax,
  contemplativeHasDivineBody,
  contemplativeHasDivineHealth,
  contemplativeHasEternalBody,
  contemplativeHasMysticUnion,
  contemplativeHasSlipperyMind,
  contemplativeMysticUnionDr,
  contemplativeSpellResistance,
} from "@/lib/rules/contemplative";
import {
  greenStarAdeptAdamantineDr,
  greenStarAdeptEvenAdvancementLevels,
  greenStarAdeptExtraCasterLevelBeyondEven,
  greenStarAdeptFortificationPercent,
  greenStarAdeptIsConstruct,
  greenStarAdeptStarmetalRigor,
  greenStarAdeptUnnaturalMetabolismBonus,
} from "@/lib/rules/green-star-adept";
import {
  getWarlockInvocation,
  hasWarlockLanguage,
  hellfireBlastExtraDice,
  hellfireFireResistance,
  warlockColdIronDr,
  warlockEldritchBlastDice,
  warlockInvocationsKnownCount,
  warlockMaxInvocationGrade,
  type InvocationGrade,
} from "@/lib/rules/warlock";
import type { AlignmentValidationOptions } from "./alignment";
import type {
  Ability,
  AbilityScores,
  CharacterBuild,
  ClassLevelEntry,
  DamageReductionEntry,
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

export interface ActiveInvokingProgression {
  /** Nível real exclusivo na classe base Bruxo (governa passivos de classe: RD/ferro frio, Resiliência Infernal, Detectar Magia, Enganar Item). */
  realWarlockLevel: number;
  /** Nível efetivo de invocação (Bruxo + Hellfire Warlock + níveis pares aplicáveis): governa dados da Rajada Mística, total e grau de invocações. */
  effectiveInvokingLevel: number;
  /** Nível de Conjurador para invocações (inclui NC Aprimorado de Adepto da Estrela Verde sem duplicar níveis pares, conforme política ativa). */
  invocationCasterLevel: number;
  /** Dados base da Rajada Mística (d6). */
  blastDice: number;
  /** Dados extras de Fogo Infernal (+2d6/nível Hellfire Warlock). */
  hellfireExtraDice: number;
  /** Total de dados em modo Fogo Infernal. */
  totalHellfireBlastDice: number;
  /** Total de invocações conhecidas permitidas. */
  invocationsKnownCount: number;
  /** Grau máximo de invocação acessível. */
  maxGrade: InvocationGrade;
  hellfireWarlockLevel: number;
  greenStarAdeptLevel: number;
  /** Bônus extra de NC oriundo de Adepto da Estrela Verde (além de eventuais níveis pares). */
  gsaCasterLevelBonusApplied: number;
}

export interface ActiveBinderProgression {
  binderClassLevel: number;
  effectiveBinderLevel: number;
  maxBoundVestiges: number;
  maxVestigeLevel: number;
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
  const clericBase = classLevelOf(build, "cleric") > 0 ? 2 : 0;
  const radiantBonus = classLevelOf(build, "radiant-servant-of-pelor") >= 5 ? 1 : 0;
  const contemplativeBonus = contemplativeBonusDomainSlots(
    classLevelOf(build, "contemplative"),
  );
  return clericBase + radiantBonus + contemplativeBonus;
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

  if (maxSelectableDomains(build) > 0 && effectiveDomains(build).includes("domain:war")) {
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

export interface PrestigeFeatureStatus {
  level: number;
  id: string;
  name: string;
  status: "executable" | "sheet-only" | "manual";
  summaryPt: string;
}

export type JusticiarFeatureStatus = PrestigeFeatureStatus;

export type PrestigeSupportTier = "catalog-only" | "sheet-only" | "executable";

export interface PrestigeClassSupportReport {
  tier: PrestigeSupportTier;
  engineTier: "executable" | "sheet-only" | "unsupported";
  blockers: string[];
  summaryPt: string;
}

export interface ShapeshiftSource {
  kind: "wild-shape" | "polymorph-spell" | "bear-form" | "shapechanger-trait";
  labelPt: string;
  unlimited: boolean;
}

export interface ShapeshiftResolution {
  qualified: boolean;
  sources: ShapeshiftSource[];
}

/** Usos diários oficiais de Forma Selvagem do Druida (PHB 3.5, Tabela 3–8). */
export function druidWildShapeUsesPerDay(druidLevel: number): number {
  if (druidLevel < 5) return 0;
  if (druidLevel === 5) return 1;
  if (druidLevel <= 7) return 2;
  if (druidLevel <= 9) return 3;
  if (druidLevel <= 13) return 4;
  if (druidLevel <= 17) return 5;
  return 6;
}

/** Limites de tamanho, DV e duração da Forma Selvagem do Druida (PHB 3.5, pp. 30–32). */
export function druidWildShapeLimits(druidLevel: number): {
  usesPerDay: number;
  maxHoursPerUse: number;
  maxHitDice: number;
  allowedSizes: readonly ("tiny" | "small" | "medium" | "large" | "huge")[];
} | null {
  const usesPerDay = druidWildShapeUsesPerDay(druidLevel);
  if (usesPerDay <= 0) return null;
  const allowedSizes: ("tiny" | "small" | "medium" | "large" | "huge")[] =
    druidLevel >= 15
      ? ["tiny", "small", "medium", "large", "huge"]
      : druidLevel >= 11
        ? ["tiny", "small", "medium", "large"]
        : druidLevel >= 8
          ? ["small", "medium", "large"]
          : ["small", "medium"];
  return {
    usesPerDay,
    maxHoursPerUse: druidLevel,
    maxHitDice: druidLevel,
    allowedSizes,
  };
}

/**
 * Resolve fontes legítimas de alteração de forma para pré-requisitos (ex.: Metamorfo de Guerra).
 * Rejeita efeitos puramente cosméticos (Disfarçar-se / Alterar-se) e avalia estritamente a ficha fornecida.
 */
export function resolveShapeshiftSources(
  build: Pick<CharacterBuild, "classId" | "level" | "classes" | "grimoire" | "spells">,
): ShapeshiftResolution {
  const sources: ShapeshiftSource[] = [];

  const druidLvl = classLevelOf(build, "druid");
  if (druidLvl >= 5) {
    const uses = druidWildShapeUsesPerDay(druidLvl);
    sources.push({
      kind: "wild-shape",
      labelPt: `Forma Selvagem (Druida ${druidLvl}, ${uses}/dia)`,
      unlimited: false,
    });
  }

  // Acesso real à magia Metamorfose (4º círculo arcano: Mago/Feiticeiro)
  const progressions = effectiveCasterProgressions(build);
  const canCastArcane4 = progressions.some(
    (p) =>
      (p.listId === "wizard" || p.listId === "sorcerer") &&
      p.maxUnlockedCircle >= 4,
  );
  if (canCastArcane4) {
    const knownOrPrepared = new Set<string>([
      ...(build.spells ?? []),
      ...(build.grimoire?.spellbook ?? []),
      ...(build.grimoire?.knownSpells ?? []),
      ...Object.values(build.grimoire?.preparedSpells ?? {}).flat(),
    ]);
    if (knownOrPrepared.has("polymorph")) {
      sources.push({
        kind: "polymorph-spell",
        labelPt: "Magia Metamorfose (4º círculo)",
        unlimited: false,
      });
    }
  }

  // Gancho extensível para classes futuras (ex.: Guerreiro Urso)
  if (classLevelOf(build, "bear-warrior") >= 1) {
    sources.push({
      kind: "bear-form",
      labelPt: "Forma de Urso (Guerreiro Urso)",
      unlimited: false,
    });
  }

  return {
    qualified: sources.length > 0,
    sources,
  };
}

/** Capacidades oficiais do Metamorfo de Guerra (Complete Warrior, pp. 79–81) com status honesto de execução. */
export function warshaperUnlockedFeatures(
  warshaperLevel: number,
  build?: Pick<CharacterBuild, "classId" | "level" | "classes" | "grimoire" | "spells">,
): PrestigeFeatureStatus[] {
  if (warshaperLevel <= 0) return [];
  const hasUnlimitedSource = build
    ? resolveShapeshiftSources(build).sources.some((s) => s.unlimited)
    : false;
  const features: PrestigeFeatureStatus[] = [
    {
      level: 1,
      id: "morphic-immunities",
      name: "Imunidade Mórfica (Ext)",
      status: "executable",
      summaryPt:
        "Imune a atordoamento e acertos críticos somente fora da forma natural.",
    },
    {
      level: 1,
      id: "morphic-weapons",
      name: "Armas Mórficas (Sob)",
      status: "executable",
      summaryPt:
        "Ação de movimento para desenvolver arma natural pelo tamanho ou elevar em +1 categoria de dano uma arma natural já existente (limite MVP DVinte: 1 slot mórfico ativo por vez).",
    },
  ];
  if (warshaperLevel >= 2) {
    features.push({
      level: 2,
      id: "morphic-body",
      name: "Corpo Mórfico +4 For / +4 Con (Sob)",
      status: "executable",
      summaryPt:
        "Recebe +4 em Força e +4 em Constituição (+2 PV atuais e máximos por DV, removidos ao reverter) somente enquanto transformado.",
    });
  }
  if (warshaperLevel >= 3) {
    features.push({
      level: 3,
      id: "morphic-reach",
      name: "Alcance Mórfico +1,5 m (Sob)",
      status: "executable",
      summaryPt:
        "Estende em +1,5 m (5 pés) o alcance de ataques naturais e área de ameaça sem alterar tamanho ou espaço ocupado.",
    });
  }
  if (warshaperLevel >= 4) {
    features.push({
      level: 4,
      id: "morphic-healing",
      name: "Cura Mórfica (Sob)",
      status: "executable",
      summaryPt:
        "Cura Acelerada 2 no início do turno enquanto transformado; ação de rodada completa + Concentração (CD = dano total sofrido) recupera 10 PV.",
    });
  }
  if (warshaperLevel >= 5) {
    features.push({
      level: 5,
      id: hasUnlimitedSource ? "flashmorph" : "multimorph",
      name: hasUnlimitedSource ? "Forma Instantânea (Sob)" : "Multiforme (Sob)",
      status: "executable",
      summaryPt: hasUnlimitedSource
        ? "Muda de forma como ação de movimento (fontes sem limite diário)."
        : "Muda de forma repetidamente como ação padrão dentro da mesma ativação de transformação, sem gastar novo uso nem curar novamente.",
    });
  }
  return features;
}

const PRESTIGE_COMBAT_BLOCKERS: Readonly<Record<string, readonly string[]>> = {
  "arcane-archer": ["Flechas imbuídas/mágicas ainda não automatizadas no motor de combate."],
  "arcane-trickster": ["Ladinagem à Distância e Furtivo Improvisado ainda não automatizados em combate."],
  archmage: ["Escolhas de Alta Arcana com sacrifício permanente de espaço ainda não automatizadas."],
  assassin: ["Ataque Mortal e uso de venenos ainda não automatizados no motor de combate."],
  "church-inquisitor": ["Perfurar Ilusão/Disfarce, Forçar Metamorfose e imunidades em combate ainda em mesa."],
  "dragon-disciple": ["Garras/mordida dracônica, arma de sopro e voo ainda não automatizados em combate."],
  duelist: ["Golpe Preciso, Mobilidade Aprimorada e Aparar ainda não automatizados em combate."],
  hierophant: ["Habilidades especiais de canalização de Hierofante ainda não automatizadas em combate."],
  loremaster: ["Seleção mecânica de Segredos do Mestre do Conhecimento ainda em ficha/mesa."],
  "radiant-servant-of-pelor": ["Cura Potencializada/Maximizada/Suprema e Explosão Positiva ainda em mesa."],
  shadowdancer: ["Esconder-se à Plena Vista, Salto nas Sombras e Sombra invocada ainda não automatizados."],
  thaumaturgist: ["Convocação Aprimorada/Estendida e Aliado Planar ainda em ficha/mesa."],
};

/**
 * Classifica honestamente o nível real de suporte de cada Classe de Prestígio:
 * - `catalog-only`: bloqueada por pré-requisito não implementado no motor (ex.: talento effect='none').
 * - `sheet-only`: progressão, BBA, saves, PV, perícias e passivos válidos na ficha, mas recursos principais de combate ainda não automatizados.
 * - `executable`: recursos principais funcionam de ponta a ponta no motor de combate.
 */
export function describePrestigeClassSupport(def: PrestigeClassDef): PrestigeClassSupportReport {
  const unsupportedRequiredFeats = (def.requirements.feats ?? []).filter((fId) => {
    const feat = FEATS.find((f) => f.id === fId);
    return !feat || feat.effect === "none";
  });

  if (unsupportedRequiredFeats.length > 0) {
    const featNames = unsupportedRequiredFeats.map(
      (id) => FEATS.find((f) => f.id === id)?.name ?? id,
    );
    return {
      tier: "catalog-only",
      engineTier: "unsupported",
      blockers: [
        `Talento(s) pré-requisito ainda não suportado(s) no motor: ${featNames.join(", ")} (${unsupportedRequiredFeats.join(", ")}).`,
      ],
      summaryPt: `Apenas catálogo — bloqueada até implementação do(s) talento(s): ${featNames.join(", ")}.`,
    };
  }

  const combatBlockers = PRESTIGE_COMBAT_BLOCKERS[def.id];
  if (combatBlockers && combatBlockers.length > 0) {
    return {
      tier: "sheet-only",
      engineTier: "sheet-only",
      blockers: [...combatBlockers],
      summaryPt: `Ficha e progressão validadas; combate automático pendente (${combatBlockers.join(" ")}).`,
    };
  }

  return {
    tier: "executable",
    engineTier: "executable",
    blockers: [],
    summaryPt:
      def.id === "justiciar"
        ? "Executável no motor de combate (Sob Custódia, Exaurir, Agarrar Aprimorado, Ataque Incapacitante, Algemar e Algemar Aprimorado)."
        : def.id === "warshaper"
          ? "Executável no motor de combate (Imunidade Mórfica, Armas Mórficas, Corpo Mórfico, Alcance Mórfico, Cura Mórfica e Multiforme/Forma Instantânea)."
          : def.id === "contemplative"
            ? "Executável no motor (Domínios Adicionais nv 1/6, conjuração divina 10/10, Saúde Divina, Mente Escorregadia, Plenitude Divina, Corpo Divino, Alma Divina RM 15+nv e União Mística Extraplanar Nativo/RD 10/mágico; Corpo Eterno em ficha/mesa)."
            : "Executável no motor (progressão, pré-requisitos e recursos principais ativos).",
  };
}

/** Dados extras de Exaurir (Nonlethal Strike) do Justiciar: +1d6 (1º), +2d6 (4º), +3d6 (7º), +4d6 (10º). */
export function justiciarNonlethalStrikeDice(justiciarLevel: number): number {
  if (justiciarLevel <= 0) return 0;
  return Math.min(4, 1 + Math.floor((justiciarLevel - 1) / 3));
}

/** Bônus de circunstância de Manha Urbana (Street Savvy) em Obter Informação para localizar criminosos: +2 (3º), +4 (6º), +6 (9º). */
export function justiciarStreetSavvyBonus(justiciarLevel: number): number {
  if (justiciarLevel < 3) return 0;
  return Math.min(6, Math.floor(justiciarLevel / 3) * 2);
}

/** Capacidades oficiais do Justiciar (Complete Warrior, pp. 59–61) desbloqueadas até `justiciarLevel`, com status explícito. */
export function justiciarUnlockedFeatures(justiciarLevel: number): JusticiarFeatureStatus[] {
  if (justiciarLevel <= 0) return [];
  const exaurirDice = justiciarNonlethalStrikeDice(justiciarLevel);
  const streetSavvy = justiciarStreetSavvyBonus(justiciarLevel);
  const features: JusticiarFeatureStatus[] = [
    {
      level: 1,
      id: "bring-em-back-alive",
      name: "Sob Custódia (Ext)",
      status: "executable",
      summaryPt: "Causa dano não letal com arma branca sem a penalidade padrão de −4 no ataque.",
    },
    {
      level: 1,
      id: "nonlethal-strike",
      name: `Exaurir +${exaurirDice}d6 (Ext)`,
      status: "executable",
      summaryPt: `+${exaurirDice}d6 de dano não letal extra usando Sob Custódia contra alvo vivo flanqueado ou sem Destreza na CA (sem camuflagem; não multiplica em crítico; não impõe fadiga).`,
    },
  ];
  if (justiciarLevel >= 2) {
    features.push(
      {
        level: 2,
        id: "improved-grapple",
        name: "Agarrar Aprimorado (Ext)",
        status: "executable",
        summaryPt: "Recebe os benefícios de Agarrar Aprimorado (+4 em Agarrar, sem AoO) mesmo sem atender aos pré-requisitos.",
      },
      {
        level: 2,
        id: "crippling-strike",
        name: "Ataque Incapacitante (Ext)",
        status: "executable",
        summaryPt: "Cada acerto de Exaurir também causa 1 ponto de dano real de Força.",
      },
    );
  }
  if (justiciarLevel >= 3) {
    features.push(
      {
        level: 3,
        id: "exotic-weapon-proficiency-manacles",
        name: "Usar Arma Exótica (algemas)",
        status: "manual",
        summaryPt: "Brande algemas na mão inábil como bastão sem penalidade de arma improvisada; algemas obra-prima contam como mangual leve obra-prima (uso ofensivo em mão inábil arbitrado em mesa).",
      },
      {
        level: 3,
        id: "street-savvy",
        name: `Manha Urbana +${streetSavvy} (Ext)`,
        status: "sheet-only",
        summaryPt: `+${streetSavvy} de circunstância em Obter Informação especificamente para localizar um criminoso.`,
      },
    );
  }
  if (justiciarLevel >= 5) {
    features.push({
      level: 5,
      id: "hog-tie",
      name: "Algemar (Ext)",
      status: "executable",
      summaryPt: "Ao imobilizar um alvo humanoide (até 1 categoria maior) no Agarrar portando corda, corrente ou algemas, pode algemá-lo (Agarrar/Usar Cordas × Agarrar/Arte da Fuga), deixando-o preso e indefeso.",
    });
  }
  if (justiciarLevel >= 8) {
    features.push({
      level: 8,
      id: "improved-hog-tie",
      name: "Algemar Aprimorado (Ext)",
      status: "executable",
      summaryPt: "Pode algemar no Agarrar sem precisar imobilizar antes (e sem empunhar previamente a amarra se possuir Saque Rápido).",
    });
  }
  if (justiciarLevel >= 10) {
    features.push({
      level: 10,
      id: "intuition",
      name: "Intuição (Sob)",
      status: "manual",
      summaryPt: "Teste secreto de Sobrevivência (CD 15 + DV, 1×/dia/alvo) para estimar direção de criminoso perseguido ou já enfrentado em combate num raio de 1,5 km (arbitrado pelo Mestre).",
    });
  }
  return features;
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
/**
 * Resolve Esquiva Sobrenatural e Esquiva Sobrenatural Aprimorada conforme SRD 3.5:
 * - Bárbaro 2/5, Ladino 4/8, Assassino 2/5, Defensor Anão 2/6, Dançarino das Sombras 2/5.
 * - Receber Esquiva Sobrenatural de 2+ classes promove automaticamente para Aprimorada,
 *   empilhando os níveis dessas classes para o limiar de flanqueamento (+4 níveis de Ladino).
 */
export function resolveUncannyDodgeProgression(build: CharacterBuild): {
  uncannyDodge: boolean;
  improvedUncannyDodge: boolean;
  improvedUncannyDodgeLevel: number;
} {
  const sources: Array<{ level: number; udAt: number; impAt: number }> = [
    { level: classLevelOf(build, "barbarian"), udAt: 2, impAt: 5 },
    { level: classLevelOf(build, "rogue"), udAt: 4, impAt: 8 },
    { level: classLevelOf(build, "assassin"), udAt: 2, impAt: 5 },
    { level: classLevelOf(build, "dwarven-defender"), udAt: 2, impAt: 6 },
    { level: classLevelOf(build, "shadowdancer"), udAt: 2, impAt: 5 },
  ];
  let uncannySources = 0;
  let hasDirectImproved = false;
  let stackedLevel = 0;
  for (const src of sources) {
    if (src.level >= src.udAt) {
      uncannySources += 1;
      stackedLevel += src.level;
    }
    if (src.level >= src.impAt) {
      hasDirectImproved = true;
    }
  }
  const uncannyDodge = uncannySources >= 1;
  const improvedUncannyDodge = hasDirectImproved || uncannySources >= 2;
  return {
    uncannyDodge,
    improvedUncannyDodge,
    improvedUncannyDodgeLevel: improvedUncannyDodge ? stackedLevel : 0,
  };
}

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
  damageReductions: DamageReductionEntry[];
  fireResistanceBonus: number;
  fortificationPercent: number;
  unnaturalMetabolismBonus: number;
  isConstruct: boolean;
  constructBonusHp: number;
  spellResistance: number;
  creatureTypeOverride?: string;
  diseaseImmune: boolean;
  poisonImmune: boolean;
  slipperyMind: boolean;
  divineWholenessMax: number;
  eternalBody: boolean;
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

  // Adepto da Estrela Verde (Complete Arcane, pp. 41–43): Rigor de Metal Estelar e RD/adamantina
  const gsa = classLevelOf(build, "green-star-adept");
  const rigor = greenStarAdeptStarmetalRigor(gsa);
  if (rigor.str !== 0) {
    abilityMods.str = (abilityMods.str ?? 0) + rigor.str;
  }
  if (rigor.dex !== 0) {
    const currentDex = baseAndGearScores.dex + (abilityMods.dex ?? 0);
    const clampedDelta = Math.max(3 - currentDex, rigor.dex);
    if (clampedDelta !== 0) {
      abilityMods.dex = (abilityMods.dex ?? 0) + clampedDelta;
    }
  }
  naturalArmor += rigor.naturalArmor;

  const damageReductions: DamageReductionEntry[] = [];
  const realWarlockLevel = classLevelOf(build, "warlock");
  const warlockDr = warlockColdIronDr(realWarlockLevel);
  if (warlockDr > 0) {
    damageReductions.push({
      amount: warlockDr,
      bypass: "cold iron",
      sourceLabel: `Bruxo ${realWarlockLevel}`,
    });
  }
  const gsaDr = greenStarAdeptAdamantineDr(gsa);
  if (gsaDr > 0) {
    damageReductions.push({
      amount: gsaDr,
      bypass: "adamantine",
      sourceLabel: `Adepto da Estrela Verde ${gsa}`,
    });
  }
  const contemplative = classLevelOf(build, "contemplative");
  const contemplativeDr = contemplativeMysticUnionDr(contemplative);
  if (contemplativeDr > 0) {
    damageReductions.push({
      amount: contemplativeDr,
      bypass: "magic",
      sourceLabel: `Contemplativo ${contemplative} (União Mística)`,
    });
  }

  const hfw = classLevelOf(build, "hellfire-warlock");
  const fireResistanceBonus = hellfireFireResistance(hfw);
  const fortificationPercent = greenStarAdeptFortificationPercent(gsa);
  const unnaturalMetabolismBonus = greenStarAdeptUnnaturalMetabolismBonus(gsa);
  const isConstruct = greenStarAdeptIsConstruct(gsa);
  const constructBonusHp = isConstruct ? 20 : 0;
  const spellResistance = contemplativeSpellResistance(contemplative);
  const creatureTypeOverride = isConstruct
    ? "Construct"
    : contemplativeHasMysticUnion(contemplative)
      ? "Outsider (Native)"
      : undefined;
  const diseaseImmune = contemplativeHasDivineHealth(contemplative);
  const poisonImmune = contemplativeHasDivineBody(contemplative);
  const slipperyMind = contemplativeHasSlipperyMind(contemplative);
  const divineWholenessMax = contemplativeDivineWholenessMax(contemplative);
  const eternalBody = contemplativeHasEternalBody(contemplative);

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
  const assassin = classLevelOf(build, "assassin");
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
    uncannyDodge: sd >= 2 || ddUncanny || assassin >= 2,
    damageReductions,
    fireResistanceBonus,
    fortificationPercent,
    unnaturalMetabolismBonus,
    isConstruct,
    constructBonusHp,
    spellResistance,
    ...(creatureTypeOverride ? { creatureTypeOverride } : {}),
    diseaseImmune,
    poisonImmune,
    slipperyMind,
    divineWholenessMax,
    eternalBody,
  };
}

/**
 * Calcula a progressão de Invocações de Bruxo separando rigorosamente:
 * 1) `realWarlockLevel`: nível real da classe Bruxo (passivos exclusivos: RD/ferro frio, Resiliência Infernal, etc.);
 * 2) `effectiveInvokingLevel`: Bruxo + Hellfire Warlock (3/3) + avanços arcanos elegíveis (ex.: Adepto níveis pares);
 * 3) `invocationCasterLevel`: NC de invocações, somando NC Aprimorado de Adepto sem duplicar níveis pares.
 */
export function effectiveInvokingProgression(
  build: Pick<CharacterBuild, "classId" | "level" | "classes" | "supplementRulings">,
): ActiveInvokingProgression | null {
  const stack = resolveClassStack(build);
  const realWarlockLevel = classLevelOf(build, "warlock");
  if (realWarlockLevel <= 0) return null;

  const hasTraditionalArcaneCaster = stack.some(
    (entry) => !entry.isPrestige && entry.baseDef?.caster === "arcane",
  );
  const gsaAdvancesCl = build.supplementRulings?.gsaAdvancesWarlockCasterLevel !== false;

  let effectiveInvokingLevel = realWarlockLevel;
  let extraClBonus = 0;
  let hellfireWarlockLevel = 0;
  let greenStarAdeptLevel = 0;

  for (const entry of stack) {
    const p = entry.prestigeDef;
    if (!p) continue;
    if (p.id === "hellfire-warlock") {
      hellfireWarlockLevel += entry.level;
    }
    if (p.id === "green-star-adept") {
      greenStarAdeptLevel += entry.level;
    }

    const targetsWarlock =
      p.spellcastingAdvancement === "invoking-full" ||
      entry.advancesClassId === "warlock" ||
      (!entry.advancesClassId && !hasTraditionalArcaneCaster);

    if (!targetsWarlock) continue;

    if (p.spellcastingAdvancement === "invoking-full" || p.spellcastingAdvancement === "full-arcane" || p.spellcastingAdvancement === "full-any" || p.spellcastingAdvancement === "dual-arcane-divine") {
      effectiveInvokingLevel += entry.level;
    } else if (p.spellcastingAdvancement === "arcane-from-2nd") {
      effectiveInvokingLevel += Math.max(0, entry.level - 1);
    } else if (p.spellcastingAdvancement === "even-arcane") {
      const evenAdvances = greenStarAdeptEvenAdvancementLevels(entry.level);
      effectiveInvokingLevel += evenAdvances;
      if (p.improvedArcaneCasterLevel && gsaAdvancesCl) {
        extraClBonus += greenStarAdeptExtraCasterLevelBeyondEven(entry.level);
      }
    }
  }

  const cappedInvoking = Math.min(20, effectiveInvokingLevel);
  const blastDice = warlockEldritchBlastDice(cappedInvoking);
  const hellfireExtraDice = hellfireBlastExtraDice(hellfireWarlockLevel);
  const maxGrade = warlockMaxInvocationGrade(cappedInvoking) ?? "least";

  return {
    realWarlockLevel,
    effectiveInvokingLevel: cappedInvoking,
    invocationCasterLevel: cappedInvoking + extraClBonus,
    blastDice,
    hellfireExtraDice,
    totalHellfireBlastDice: blastDice + hellfireExtraDice,
    invocationsKnownCount: warlockInvocationsKnownCount(cappedInvoking),
    maxGrade,
    hellfireWarlockLevel,
    greenStarAdeptLevel,
    gsaCasterLevelBonusApplied: extraClBonus,
  };
}

/** Calcula a progressão de Pactuante (nível efetivo de Pacto de Alma separado das demais classes). */
export function effectiveBinderProgression(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): ActiveBinderProgression | null {
  const binderClassLevel = classLevelOf(build, "binder");
  if (binderClassLevel <= 0) return null;
  const effectiveBinderLevel = Math.min(20, binderClassLevel);
  return {
    binderClassLevel,
    effectiveBinderLevel,
    maxBoundVestiges: maxBoundVestigesForBinderLevel(effectiveBinderLevel),
    maxVestigeLevel: maxVestigeLevelForBinderLevel(effectiveBinderLevel),
  };
}

/**
 * Maior Nível de Conjurador Arcano efetivo do personagem (conjuradores arcanos tradicionais OU invocações de Bruxo).
 * Permite qualificar para pré-requisitos de "Nível de Conjurador arcano X" (ex.: Adepto da Estrela Verde)
 * sem falsificar acesso a círculos de magia arcana.
 */
export function effectiveArcaneCasterLevel(
  build: Pick<CharacterBuild, "classId" | "level" | "classes" | "supplementRulings">,
): number {
  const spellArcaneCl = effectiveCasterProgressions(build)
    .filter((p) => p.caster === "arcane")
    .reduce((max, p) => Math.max(max, p.casterLevel), 0);
  const warlockCl = effectiveInvokingProgression(build)?.invocationCasterLevel ?? 0;
  return Math.max(spellArcaneCl, warlockCl);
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
    } else if (p.spellcastingAdvancement === "even-arcane") {
      const target = pickBestBase("arcane", entry.advancesClassId);
      if (target) {
        target.effectiveLevel += greenStarAdeptEvenAdvancementLevels(entry.level);
        if (p.improvedArcaneCasterLevel) {
          target.bonusCasterLevel += greenStarAdeptExtraCasterLevelBeyondEven(entry.level);
        }
      }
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

function preEntryBuildForPrestige(
  build: CharacterBuild,
  prestigeId: string,
): { entryBuild: CharacterBuild; hasEntryClasses: boolean } {
  const stack = normalizedClasses(build);
  const firstIdx = stack.findIndex((entry) => entry.classId === prestigeId);
  if (firstIdx < 0) {
    return { entryBuild: build, hasEntryClasses: stack.length > 0 };
  }
  const prior = stack.slice(0, firstIdx);
  if (prior.length === 0) {
    return {
      entryBuild: { ...build, level: 0, classes: [] },
      hasEntryClasses: false,
    };
  }
  const priorLevel = prior.reduce((sum, entry) => sum + entry.level, 0);
  return {
    entryBuild: {
      ...build,
      classId: prior[0]!.classId,
      level: priorLevel,
      classes: prior,
    },
    hasEntryClasses: true,
  };
}

/**
 * Valida formalmente todos os pré-requisitos de qualquer Classe de Prestígio (SRD 3.5 + Complete Divine / Complete Warrior),
 * avaliando BBA, resistências base, conjuração e limites de graduações no nível de entrada da classe.
 */
export function checkPrestigeRequirements(
  build: CharacterBuild,
  prestigeId: string,
  options?: AlignmentValidationOptions,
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
  const { entryBuild, hasEntryClasses } = preEntryBuildForPrestige(build, prestigeId);
  const entryLevel = hasEntryClasses ? totalCharacterLevel(entryBuild) : 0;
  const entryClassSkills = hasEntryClasses ? multiclassClassSkills(entryBuild) : new Set<string>();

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

  const hasAlignmentException = Boolean(
    options?.approvedPrestigeAlignmentExceptions?.some(
      (item) =>
        item.prestigeClassId === prestigeId && item.allowedAlignment === build.alignment,
    ),
  );
  const pushAlignmentCheck = (labelPt: string, metByRule: boolean) => {
    const waived = !metByRule && hasAlignmentException;
    checks.push({
      labelPt: waived ? `${labelPt} (exceção individual do Mestre: ${build.alignment})` : labelPt,
      met: metByRule || waived,
    });
  };

  if (req.alignment === "lawful") {
    pushAlignmentCheck("Tendência: qualquer Leal", build.alignment.startsWith("L"));
  } else if (req.alignment === "non-lawful") {
    pushAlignmentCheck("Tendência: qualquer não-Leal", !build.alignment.startsWith("L"));
  } else if (req.alignment === "evil") {
    pushAlignmentCheck("Tendência: qualquer Maligna", build.alignment.endsWith("M"));
  } else if (req.alignment === "lawful-good-or-neutral") {
    pushAlignmentCheck(
      "Tendência: Leal e Bom ou Leal e Neutro",
      build.alignment === "LB" || build.alignment === "LN",
    );
  } else if (req.alignment === "neutral-good") {
    pushAlignmentCheck("Tendência: Neutro e Bom", build.alignment === "NB");
  } else if (req.alignment === "chaotic-or-evil") {
    pushAlignmentCheck(
      "Tendência: Caótica ou Maligna",
      build.alignment.startsWith("C") || build.alignment.endsWith("M"),
    );
  }

  if (req.minBab !== undefined) {
    const bab = hasEntryClasses ? multiclassBab(entryBuild) : 0;
    checks.push({
      labelPt: `BBA +${req.minBab} (na entrada: +${bab})`,
      met: bab >= req.minBab,
    });
  }

  if (req.minBaseWill !== undefined) {
    const baseWill = hasEntryClasses ? multiclassBaseSaves(entryBuild).will : 0;
    checks.push({
      labelPt: `Vontade base +${req.minBaseWill} (na entrada: +${baseWill})`,
      met: baseWill >= req.minBaseWill,
    });
  }

  if (req.skills) {
    for (const sk of req.skills) {
      const ranks = effectiveSkillRanks(build, sk.skillId);
      const isEntryClassSkill = entryClassSkills.has(sk.skillId);
      const maxAtEntry =
        entryLevel > 0
          ? isEntryClassSkill
            ? entryLevel + 3
            : Math.floor((entryLevel + 3) / 2)
          : 0;
      const blockedByEntryCap = sk.ranks > maxAtEntry;
      const met = !blockedByEntryCap && ranks >= sk.ranks;
      checks.push({
        labelPt: blockedByEntryCap
          ? isEntryClassSkill
            ? `Perícia ${getSkillLabel(sk.skillId)}: ${sk.ranks} grad. antes da entrada (máx. no nv ${entryLevel} prévio: ${maxAtEntry})`
            : `Perícia ${getSkillLabel(sk.skillId)}: ${sk.ranks} grad. na entrada (máx. cruzada no nv ${entryLevel}: ${maxAtEntry}; perícia não é de classe antes de ${def.name})`
          : `Perícia ${getSkillLabel(sk.skillId)}: ${sk.ranks} grad. (atual: ${ranks})`,
        met,
      });
    }
  }

  if (req.anyKnowledgeSkills) {
    const { count, ranks } = req.anyKnowledgeSkills;
    const qualified = KNOWLEDGE_SKILL_IDS.filter((id) => {
      const maxAtEntry =
        entryLevel > 0
          ? entryClassSkills.has(id)
            ? entryLevel + 3
            : Math.floor((entryLevel + 3) / 2)
          : 0;
      return (build.skillRanks[id] ?? 0) >= ranks && ranks <= maxAtEntry;
    }).length;
    const anyKnowledgeClassSkill = KNOWLEDGE_SKILL_IDS.some((id) => entryClassSkills.has(id));
    const legacyMaxAtEntry =
      entryLevel > 0
        ? anyKnowledgeClassSkill
          ? entryLevel + 3
          : Math.floor((entryLevel + 3) / 2)
        : 0;
    const legacySatisfied =
      !hasSpecificKnowledgeRanks(build.skillRanks) &&
      (build.skillRanks.knowledge ?? 0) >= ranks &&
      ranks <= legacyMaxAtEntry;
    const effectiveCount = legacySatisfied ? count : qualified;
    checks.push({
      labelPt: `${count} perícias de Conhecimento com ${ranks} grad. cada (atual: ${effectiveCount}/${count})`,
      met: effectiveCount >= count,
    });
  }

  const requiredSkillFocusSet = new Set(req.requiredSkillFocusIds ?? []);
  if (req.feats) {
    for (const featId of req.feats) {
      if (featId === "skill-focus" && requiredSkillFocusSet.size > 0) continue;
      const met = build.feats.includes(featId);
      const featName = FEATS.find((item) => item.id === featId)?.name ?? featId;
      checks.push({ labelPt: `Talento: ${featName}`, met });
    }
  }

  if (req.requiredSkillFocusIds && req.requiredSkillFocusIds.length > 0) {
    const hasSkillFocus = build.feats.includes("skill-focus");
    for (const focusSkillId of req.requiredSkillFocusIds) {
      const met = hasSkillFocus && build.skillFocusId === focusSkillId;
      const currentFocusNote =
        hasSkillFocus && build.skillFocusId && build.skillFocusId !== focusSkillId
          ? ` (atual: ${getSkillLabel(build.skillFocusId)})`
          : "";
      checks.push({
        labelPt: `Talento: Foco em Perícia (${getSkillLabel(focusSkillId)})${currentFocusNote}`,
        met,
      });
    }
  }

  if (req.requiredDomains && req.requiredDomains.length > 0) {
    const activeDomains = effectiveDomains(entryBuild);
    for (const dom of req.requiredDomains) {
      const label = SPELL_LIST_PT[dom] ?? dom;
      checks.push({
        labelPt: `Acesso ao ${label}`,
        met: activeDomains.includes(dom),
      });
    }
  }

  if (req.requiresMartialWeaponProficiency) {
    const prof = hasEntryClasses
      ? multiclassProficiencies(entryBuild)
      : { weaponProficiency: "simple" as const };
    checks.push({
      labelPt: "Proficiência em todas as armas marciais",
      met: prof.weaponProficiency === "martial",
    });
  }

  if (req.minSneakDice !== undefined) {
    const sneak = hasEntryClasses ? multiclassSneakDice(entryBuild) : 0;
    checks.push({
      labelPt: `Ataque Furtivo +${req.minSneakDice}d6 (na entrada: +${sneak}d6)`,
      met: sneak >= req.minSneakDice,
    });
  }

  const progressions = hasEntryClasses ? effectiveCasterProgressions(entryBuild) : [];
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

  if (req.minArcaneCasterLevel !== undefined) {
    const arcaneCl = hasEntryClasses ? effectiveArcaneCasterLevel(entryBuild) : 0;
    checks.push({
      labelPt: `Nível de Conjurador arcano ${req.minArcaneCasterLevel} (na entrada: NC ${arcaneCl})`,
      met: arcaneCl >= req.minArcaneCasterLevel,
    });
  }

  if (req.requiredLanguages && req.requiredLanguages.length > 0) {
    for (const lang of req.requiredLanguages) {
      const met = hasWarlockLanguage(build, lang);
      checks.push({
        labelPt: `Idioma: ${lang.charAt(0).toUpperCase()}${lang.slice(1)}`,
        met,
      });
    }
  }

  if (req.requiredAnyInvocations && req.requiredAnyInvocations.length > 0) {
    const entryInvoking = hasEntryClasses ? effectiveInvokingProgression(entryBuild) : null;
    const known = new Set(build.warlockInvocations ?? []);
    const met = Boolean(
      entryInvoking && req.requiredAnyInvocations.some((id) => known.has(id)),
    );
    const names = req.requiredAnyInvocations
      .map((id) => getWarlockInvocation(id)?.namePt ?? id)
      .join(" ou ");
    checks.push({
      labelPt: `Invocação conhecida: ${names}`,
      met,
    });
  }

  if (req.requiresGmRitualApproval) {
    const met = Boolean(build.gmApprovedRituals?.includes(req.requiresGmRitualApproval.id));
    checks.push({
      labelPt: req.requiresGmRitualApproval.labelPt,
      met,
    });
  }

  if (req.requiresShapeshiftSource) {
    const shapeshift = hasEntryClasses
      ? resolveShapeshiftSources(entryBuild)
      : { qualified: false, sources: [] };
    checks.push({
      labelPt: shapeshift.qualified
        ? `Alterar forma: ${shapeshift.sources.map((s) => s.labelPt).join(", ")}`
        : "Alterar forma: Forma Selvagem (Druida 5+), magia Metamorfose ou equivalente",
      met: shapeshift.qualified,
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
