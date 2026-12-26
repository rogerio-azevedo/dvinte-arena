import type { SupportLevel } from "@/lib/data/compendium/schema";
import { SPELLS, getClass } from "@/lib/data/srd";
import { getHonestCatalogSupportForSpell } from "@/lib/rules/spells/runtime-contract";
import { summarizeBuild } from "@/lib/game/build-character";
import {
  classLevelOf,
  effectiveCasterProgressions,
  effectiveDomains,
  effectiveInvokingProgression,
  maxSelectableDomains,
  type ActiveCasterProgression,
} from "@/lib/game/multiclass";
import { maxBoundVestigesForBinderLevel } from "@/lib/rules/binder";
import { abilityModifier } from "@/lib/rules/character";
import type {
  Ability,
  ActiveEffect,
  CharacterBuild,
  CombatPreparedSpellEntry,
  SpellSlotState,
} from "@/lib/rules/types";

/**
 * Tabela oficial SRD 3.5 de espaços bônus por modificador do atributo de conjuração
 * (índice = modificador >= 0; subíndice = círculo - 1, para 1º–9º).
 * Fonte única da verdade compartilhada entre servidor e cliente.
 */
export const GRIMOIRE_BONUS_SPELLS: readonly (readonly number[])[] = [
  [],
  [1],
  [1, 1],
  [1, 1, 1],
  [1, 1, 1, 1],
  [2, 1, 1, 1, 1],
  [2, 2, 1, 1, 1, 1],
  [2, 2, 2, 1, 1, 1, 1],
  [2, 2, 2, 2, 1, 1, 1, 1],
  [3, 2, 2, 2, 2, 1, 1, 1, 1],
  [3, 3, 2, 2, 2, 2, 1, 1, 1],
  [3, 3, 3, 2, 2, 2, 2, 1, 1],
  [3, 3, 3, 3, 2, 2, 2, 2, 1],
  [4, 3, 3, 3, 3, 2, 2, 2, 2],
  [4, 4, 3, 3, 3, 3, 2, 2, 2],
];

export type GrimoireSlotKind = "normal" | "domain";

export interface GrimoireCircleCapacity {
  circle: number;
  /** Espaços da tabela base da classe (sem bônus de atributo e sem domínio). */
  baseSlots: number;
  /** Espaços bônus por atributo alto (0 no 0º círculo ou se atributo < 10 + círculo). */
  abilityBonusSlots: number;
  /** Capacidade normal (base + bônus de atributo, estritamente sem o slot reservado de domínio). */
  normalCap: number;
  /** Capacidade reservada de domínio (1 apenas para Clérigo com domínios em 1º–9º; nunca multiplicada pela qtd de domínios). */
  domainCap: number;
  /** Capacidade total (normalCap + domainCap). */
  totalCap: number;
  /** Limite de magias conhecidas no círculo (somente conjuradores espontâneos). */
  knownCap: number;
  /** Se o atributo de conjuração atinge >= 10 + círculo. */
  abilityEligible: boolean;
  /** Valor mínimo do atributo exigido (10 + círculo). */
  abilityRequired: number;
  /** Se a tabela de nível efetivo da progressão já desbloqueia este círculo. */
  tableUnlocked: boolean;
  /** Motivo legível quando o círculo está bloqueado por nível ou atributo. */
  blockedReasonPt: string | null;
}

export interface GrimoireMetamagicTag {
  kind: "extend-spell" | "persistent-spell";
  labelPt: string;
  slotAdjustment: number;
  turnUndeadCost?: number;
  projectedDurationPt?: string;
}

export interface GrimoirePreparedOccurrence {
  occurrenceKey: string;
  storageKey: string;
  occurrenceIndex: number;
  spellId: string;
  namePt: string;
  nameEn?: string;
  school?: string;
  nativeCircle: number;
  slotCircle: number;
  upcastSlot: boolean;
  slotKind: GrimoireSlotKind;
  support: SupportLevel;
  summaryPt?: string;
  castingTimePt?: string;
  rangeTextPt?: string;
  saveTextPt?: string;
  srTextPt?: string;
  /** Estado de gasto em combate (`null` quando fora de combate/sem snapshot vivo). */
  spent: boolean | null;
  /** Entrada de combate correspondente quando em runtime. */
  combatEntryId?: string;
  /** Gancho extensível para Metamagia (preenchido somente quando o contrato suportar). */
  metamagic?: GrimoireMetamagicTag;
}

export interface GrimoirePreparedGroup {
  spellId: string;
  namePt: string;
  nameEn?: string;
  school?: string;
  nativeCircle: number;
  slotCircle: number;
  upcastSlot: boolean;
  slotKind: GrimoireSlotKind;
  support: SupportLevel;
  summaryPt?: string;
  castingTimePt?: string;
  rangeTextPt?: string;
  count: number;
  availableCount: number | null;
  spentCount: number | null;
  occurrences: GrimoirePreparedOccurrence[];
}

export interface GrimoireKnownSpellItem {
  spellId: string;
  namePt: string;
  nameEn?: string;
  school?: string;
  circle: number;
  support: SupportLevel;
  summaryPt?: string;
  castingTimePt?: string;
  rangeTextPt?: string;
}

export type GrimoireOccupancyState = "locked" | "empty" | "partial" | "full" | "overbooked";

export interface GrimoireCircleView {
  listId: string;
  circle: number;
  dc: number;
  /** Delta de CD exibido somente pela projeção autorizada da Ficha atual. */
  dcDelta?: number;
  capacity: GrimoireCircleCapacity;
  normalOccurrences: GrimoirePreparedOccurrence[];
  normalGroups: GrimoirePreparedGroup[];
  normalPrepared: number;
  normalFree: number;
  normalOverbookedBy: number;
  normalSpent: number | null;
  normalRemaining: number | null;
  domainOccurrence: GrimoirePreparedOccurrence | null;
  domainPrepared: number;
  domainFree: number;
  domainOverbookedBy: number;
  domainSpent: number | null;
  domainRemaining: number | null;
  totalPrepared: number;
  totalFree: number;
  totalCap: number;
  totalSpent: number | null;
  totalRemaining: number | null;
  overbooked: boolean;
  occupancyState: GrimoireOccupancyState;
  knownSpells: GrimoireKnownSpellItem[];
  knownCount: number;
  knownCap: number;
  knownFree: number;
  spellbookSpells: GrimoireKnownSpellItem[];
  spontaneousRuntimeRemaining: number | null;
  spontaneousRuntimeMax: number | null;
  spontaneousRuntimeSpent: number | null;
}

export interface GrimoireProgressionView {
  listId: string;
  labelPt: string;
  sourceClassId: string;
  caster: "arcane" | "divine";
  casting: "prepared" | "spontaneous";
  spellAbility: Ability;
  spellAbilityScore: number;
  spellAbilityMod: number;
  casterLevel: number;
  effectiveTableLevel: number;
  maxUnlockedCircle: number;
  hasDomainSlots: boolean;
  canAccessDomainSpells: boolean;
  activeDomains: string[];
  usesSpellbook: boolean;
  circles: GrimoireCircleView[];
  totalNormalCap: number;
  totalNormalPrepared: number;
  totalDomainCap: number;
  totalDomainPrepared: number;
  totalCap: number;
  totalPrepared: number;
  totalFree: number;
  totalOverbookedCircles: number;
  totalKnownCount: number;
  totalKnownCap: number;
  totalSpellbookCount: number;
  totalRuntimeRemaining: number | null;
  totalRuntimeSpent: number | null;
  hasRuntimeSnapshot: boolean;
}

export interface GrimoireMetamagicCapability {
  hasExtendSpell: boolean;
  hasPersistentSpell: boolean;
  hasDivineMetamagic: boolean;
  divineMetamagicFeatId: string | null;
  turnUndeadPerDay: number;
  turnUndeadRemaining: number | null;
  greaterTurningPerDay: number;
  greaterTurningRemaining: number | null;
  /** True apenas quando o backend suportar execução/preparo metamágico dedicado. */
  backendMetamagicSupported: boolean;
}

export interface GrimoireSeparateResources {
  warlockInvocations: string[];
  warlockLevel: number;
  binderLevel: number;
  boundVestigesMax: number;
}

export interface GrimoireRuntimeSnapshot {
  source: "combat" | "session";
  round?: number;
  preparedEntries?: readonly CombatPreparedSpellEntry[];
  spellSlots?: readonly SpellSlotState[];
  legacyRemaining?: readonly { id: string; remaining: number }[];
  activeEffects?: readonly ActiveEffect[];
  turnUndeadRemaining?: number;
  turnUndeadMax?: number;
  greaterTurningRemaining?: number;
  greaterTurningMax?: number;
}

export interface GrimoireView {
  revision: number;
  isCaster: boolean;
  progressions: GrimoireProgressionView[];
  activeDomains: string[];
  selectableDomainLimit: number;
  separateResources: GrimoireSeparateResources | null;
  metamagic: GrimoireMetamagicCapability;
  hasRuntimeSnapshot: boolean;
  runtimeSource: "combat" | "session" | null;
  activeEffects: readonly ActiveEffect[];
}

/**
 * Apenas Clérigos com ao menos um domínio ativo ganham o +1 espaço reservado de domínio por círculo (1º–9º).
 * Contemplativo em outra classe divina adiciona magias de domínio à lista, sem criar espaço reservado extra (Complete Divine p. 30).
 */
export function hasDomainSlotForProgression(
  build: CharacterBuild,
  prog: ActiveCasterProgression,
): boolean {
  return prog.listId === "cleric" && effectiveDomains(build).length > 0;
}

/**
 * Conjurador pode preparar magias vindas dos domínios ativos (Clérigo ou conjurador divino com Contemplativo >= 1).
 */
export function canAccessDomainSpellsForProgression(
  build: CharacterBuild,
  prog: ActiveCasterProgression,
): boolean {
  if (effectiveDomains(build).length === 0) return false;
  return (
    prog.listId === "cleric" ||
    (prog.caster === "divine" && classLevelOf(build, "contemplative") >= 1)
  );
}

/**
 * Calcula a capacidade canônica de um único círculo para uma progressão conjuradora.
 * Mantém `normalCap` e `domainCap` estritamente separados.
 */
export function computeCircleSlotCapacity(
  prog: ActiveCasterProgression,
  abilityScore: number,
  hasDomainSlot: boolean,
  circle: number,
): GrimoireCircleCapacity {
  const abilityRequired = 10 + circle;
  const abilityEligible = abilityScore >= abilityRequired;
  const knownCap =
    prog.casting === "spontaneous" && abilityEligible ? (prog.spellsKnown?.[circle] ?? 0) : 0;

  if (circle < 0 || circle > 9) {
    return {
      circle,
      baseSlots: 0,
      abilityBonusSlots: 0,
      normalCap: 0,
      domainCap: 0,
      totalCap: 0,
      knownCap: 0,
      abilityEligible: false,
      abilityRequired,
      tableUnlocked: false,
      blockedReasonPt: "Círculo inválido.",
    };
  }

  if (circle === 0) {
    const baseSlots = prog.baseSlotsPerDay[0] ?? 0;
    const tableUnlocked = baseSlots > 0 && prog.casterLevel > 0;
    const normalCap = tableUnlocked && abilityEligible ? baseSlots : 0;
    let blockedReasonPt: string | null = null;
    if (!tableUnlocked) {
      blockedReasonPt =
        prog.casterLevel <= 0
          ? `${prog.labelPt} ainda não desbloqueou conjuração.`
          : `${prog.labelPt} não possui magias de 0º círculo.`;
    } else if (!abilityEligible) {
      blockedReasonPt = `Requer atributo de conjuração ${abilityRequired}+ (atual: ${abilityScore}).`;
    }
    return {
      circle: 0,
      baseSlots: tableUnlocked ? baseSlots : 0,
      abilityBonusSlots: 0,
      normalCap,
      domainCap: 0,
      totalCap: normalCap,
      knownCap,
      abilityEligible,
      abilityRequired,
      tableUnlocked,
      blockedReasonPt,
    };
  }

  const tableUnlocked = prog.casterLevel > 0 && circle < prog.baseSlotsPerDay.length;
  const baseSlots = tableUnlocked ? (prog.baseSlotsPerDay[circle] ?? 0) : 0;
  const mod = abilityModifier(abilityScore);
  const rawBonus =
    GRIMOIRE_BONUS_SPELLS[Math.min(Math.max(mod, 0), GRIMOIRE_BONUS_SPELLS.length - 1)]?.[
      circle - 1
    ] ?? 0;

  const abilityBonusSlots = tableUnlocked && abilityEligible ? rawBonus : 0;
  const normalCap = tableUnlocked && abilityEligible ? baseSlots + abilityBonusSlots : 0;
  const domainCap = tableUnlocked && abilityEligible && hasDomainSlot ? 1 : 0;
  const totalCap = normalCap + domainCap;

  let blockedReasonPt: string | null = null;
  if (!tableUnlocked) {
    blockedReasonPt =
      prog.casterLevel <= 0
        ? `${prog.labelPt} desbloqueia conjuração apenas a partir do 4º nível.`
        : `${prog.labelPt} (nível efetivo ${prog.effectiveTableLevel}º) ainda não acessa o ${circle}º círculo.`;
  } else if (!abilityEligible) {
    blockedReasonPt = `Atributo de conjuração insuficiente: requer ${abilityRequired} (atual: ${abilityScore}).`;
  } else if (totalCap === 0) {
    blockedReasonPt = `Sem espaços diários no ${circle}º círculo (aumente o atributo de conjuração para ganhar bônus).`;
  }

  return {
    circle,
    baseSlots,
    abilityBonusSlots,
    normalCap,
    domainCap,
    totalCap,
    knownCap,
    abilityEligible,
    abilityRequired,
    tableUnlocked,
    blockedReasonPt,
  };
}

/** Calcula as capacidades de 0º a 9º círculo para uma progressão. */
export function computeProgressionSlotCapacities(
  build: CharacterBuild,
  prog: ActiveCasterProgression,
  abilityScore: number,
): GrimoireCircleCapacity[] {
  const hasDomain = hasDomainSlotForProgression(build, prog);
  const out: GrimoireCircleCapacity[] = [];
  for (let circle = 0; circle <= 9; circle += 1) {
    out.push(computeCircleSlotCapacity(prog, abilityScore, hasDomain, circle));
  }
  return out;
}

/**
 * Total diário de espaços por círculo (normal + domínio) para a tabela ativa da progressão.
 * Usado por `lib/server/grimoire.ts:dailyGrimoireSlots` como fonte única da verdade.
 */
export function dailySlotsForProgression(
  build: CharacterBuild,
  prog: ActiveCasterProgression,
  abilityScore: number,
): number[] {
  const hasDomain = hasDomainSlotForProgression(build, prog);
  return prog.baseSlotsPerDay.map((_, circle) =>
    computeCircleSlotCapacity(prog, abilityScore, hasDomain, circle).totalCap,
  );
}

/** Interpreta chaves legadas ("3") e multiclasse ("cleric:3") de `preparedSpells`/`domainPreparedSpells`. */
export function parseGrimoireCircleKey(
  rawKey: string,
  defaultListId: string,
): { listId: string; circle: number } | null {
  const trimmed = rawKey.trim();
  if (!trimmed) return null;
  if (trimmed.includes(":")) {
    const lastColon = trimmed.lastIndexOf(":");
    const listId = trimmed.slice(0, lastColon).trim();
    const circle = Number(trimmed.slice(lastColon + 1));
    if (!listId || !Number.isInteger(circle) || circle < 0 || circle > 9) return null;
    return { listId, circle };
  }
  const circle = Number(trimmed);
  if (!Number.isInteger(circle) || circle < 0 || circle > 9) return null;
  return { listId: defaultListId, circle };
}

/** Chave canônica para escrita em `preparedSpells`/`domainPreparedSpells`. */
export function canonicalGrimoireCircleKey(
  progressionsCount: number,
  listId: string,
  circle: number,
): string {
  return progressionsCount > 1 ? `${listId}:${circle}` : String(circle);
}

/** Resolve o listId padrão para chaves legadas sem prefixo ("3"). */
export function defaultGrimoireListId(
  build: CharacterBuild,
  progressions: readonly ActiveCasterProgression[],
): string {
  const primary =
    progressions.find((p) => p.listId === build.classId) ??
    progressions.find((p) => p.casting === "prepared") ??
    progressions[0];
  return primary?.listId ?? build.classId;
}

export interface RawPreparedEntryRef {
  storageKey: string;
  occurrenceIndex: number;
  spellId: string;
}

/**
 * Coleta todas as ocorrências normais preparadas para uma `(listId, circle)`,
 * respeitando tanto chaves canônicas (`cleric:3`) quanto legadas (`3`) sem misturar classes.
 */
export function collectPreparedForProgressionCircle(
  preparedMap: Readonly<Record<string, readonly string[]>> | undefined,
  listId: string,
  circle: number,
  defaultListId: string,
): RawPreparedEntryRef[] {
  if (!preparedMap) return [];
  const results: RawPreparedEntryRef[] = [];
  for (const [storageKey, list] of Object.entries(preparedMap)) {
    const parsed = parseGrimoireCircleKey(storageKey, defaultListId);
    if (!parsed || parsed.listId !== listId || parsed.circle !== circle) continue;
    list.forEach((spellId, occurrenceIndex) => {
      if (spellId) results.push({ storageKey, occurrenceIndex, spellId });
    });
  }
  return results;
}

/**
 * Encontra a magia preparada no espaço de domínio de uma `(listId, circle)`.
 */
export function findDomainPreparedForProgressionCircle(
  domainPreparedMap: Readonly<Record<string, string>> | undefined,
  listId: string,
  circle: number,
  defaultListId: string,
): { storageKey: string; spellId: string } | null {
  if (!domainPreparedMap) return null;
  for (const [storageKey, spellId] of Object.entries(domainPreparedMap)) {
    if (!spellId) continue;
    const parsed = parseGrimoireCircleKey(storageKey, defaultListId);
    if (!parsed || parsed.listId !== listId || parsed.circle !== circle) continue;
    return { storageKey, spellId };
  }
  return null;
}

function resolveSpellDisplayMeta(
  build: CharacterBuild,
  spellId: string,
  fallbackCircle: number,
  listId: string,
): {
  namePt: string;
  nameEn?: string;
  school?: string;
  nativeCircle: number;
  support: SupportLevel;
  summaryPt?: string;
  castingTimePt?: string;
  rangeTextPt?: string;
  saveTextPt?: string;
  srTextPt?: string;
} {
  const snap = build.grimoire?.spellSnapshots?.[spellId];
  if (snap) {
    return {
      namePt: snap.namePt,
      nameEn: snap.nameEn,
      school: snap.school,
      nativeCircle: snap.circle,
      support: snap.support,
      summaryPt: snap.summaryPt,
      castingTimePt: snap.castingTimePt,
      rangeTextPt: snap.rangeTextPt,
      saveTextPt: snap.saveTextPt,
      srTextPt: snap.srTextPt,
    };
  }
  const engineSpell = SPELLS.find((s) => s.id === spellId);
  if (engineSpell) {
    const nativeCircle =
      engineSpell.levelsByList?.[listId] ?? engineSpell.level ?? fallbackCircle;
    return {
      namePt: engineSpell.name,
      school: engineSpell.school,
      nativeCircle,
      support: engineSpell.support ?? getHonestCatalogSupportForSpell(engineSpell.id),
      summaryPt: engineSpell.description,
    };
  }
  return {
    namePt: spellId,
    nativeCircle: fallbackCircle,
    support: "reference",
  };
}

function groupPreparedOccurrences(
  occurrences: readonly GrimoirePreparedOccurrence[],
): GrimoirePreparedGroup[] {
  const map = new Map<string, GrimoirePreparedGroup>();
  for (const occ of occurrences) {
    const groupKey = `${occ.spellId}::${occ.nativeCircle}::${occ.slotCircle}::${occ.slotKind}`;
    const existing = map.get(groupKey);
    if (!existing) {
      map.set(groupKey, {
        spellId: occ.spellId,
        namePt: occ.namePt,
        nameEn: occ.nameEn,
        school: occ.school,
        nativeCircle: occ.nativeCircle,
        slotCircle: occ.slotCircle,
        upcastSlot: occ.upcastSlot,
        slotKind: occ.slotKind,
        support: occ.support,
        summaryPt: occ.summaryPt,
        castingTimePt: occ.castingTimePt,
        rangeTextPt: occ.rangeTextPt,
        count: 1,
        availableCount: occ.spent === null ? null : occ.spent ? 0 : 1,
        spentCount: occ.spent === null ? null : occ.spent ? 1 : 0,
        occurrences: [occ],
      });
    } else {
      existing.count += 1;
      existing.occurrences.push(occ);
      if (occ.spent !== null) {
        existing.availableCount = (existing.availableCount ?? 0) + (occ.spent ? 0 : 1);
        existing.spentCount = (existing.spentCount ?? 0) + (occ.spent ? 1 : 0);
      }
    }
  }
  return [...map.values()].sort((a, b) => a.namePt.localeCompare(b.namePt, "pt-BR"));
}

/**
 * Constrói o modelo canônico completo do Grimório V2 para um personagem,
 * combinando a ficha base com a projeção de combate/sessão (quando presente).
 * Nunca grava na ficha e nunca inventa saldos gastos quando não há snapshot de runtime.
 */
export function buildGrimoireView(
  build: CharacterBuild,
  runtime?: GrimoireRuntimeSnapshot | null,
): GrimoireView {
  const summary = summarizeBuild(build);
  const progressions = effectiveCasterProgressions(build);
  const activeDomains = effectiveDomains(build);
  const selectableDomainLimit = maxSelectableDomains(build);
  const defaultListId = defaultGrimoireListId(build, progressions);
  const preparedMap = build.grimoire?.preparedSpells ?? {};
  const domainPreparedMap = build.grimoire?.domainPreparedSpells ?? {};
  const knownIds = build.grimoire?.knownSpells ?? [];
  const spellbookIds = build.grimoire?.spellbook ?? [];
  const hasRuntimeSnapshot = Boolean(runtime);

  const warlockProg = effectiveInvokingProgression(build);
  const binderLevel = classLevelOf(build, "binder");
  const separateResources: GrimoireSeparateResources | null =
    warlockProg || binderLevel > 0
      ? {
          warlockInvocations: [...(build.warlockInvocations ?? [])],
          warlockLevel: warlockProg?.effectiveInvokingLevel ?? 0,
          binderLevel,
          boundVestigesMax: maxBoundVestigesForBinderLevel(binderLevel),
        }
      : null;

  const featsSet = new Set(build.feats);
  const metamagic: GrimoireMetamagicCapability = {
    hasExtendSpell: featsSet.has("extend-spell"),
    hasPersistentSpell: featsSet.has("persistent-spell"),
    hasDivineMetamagic: featsSet.has("divine-metamagic"),
    divineMetamagicFeatId: build.divineMetamagicFeatId ?? null,
    turnUndeadPerDay: summary.turnUndeadPerDay ?? 0,
    turnUndeadRemaining: runtime?.turnUndeadRemaining ?? null,
    greaterTurningPerDay: runtime?.greaterTurningMax ?? summary.greaterTurningPerDay ?? 0,
    greaterTurningRemaining: runtime?.greaterTurningRemaining ?? null,
    backendMetamagicSupported: false,
  };

  // Prepara pool consumível de entradas de combate para parear 1:1 com ocorrências preparadas
  const runtimePreparedEntries = runtime?.preparedEntries
    ? [...runtime.preparedEntries]
    : null;
  const usedRuntimeEntryIds = new Set<string>();

  const legacyRemainingPool = new Map<string, number>();
  if (runtime && !runtimePreparedEntries && runtime.legacyRemaining) {
    for (const item of runtime.legacyRemaining) {
      legacyRemainingPool.set(item.id, item.remaining);
    }
  }

  function matchCombatEntry(
    listId: string,
    circle: number,
    spellId: string,
    domainRestricted: boolean,
  ): { spent: boolean | null; combatEntryId?: string } {
    if (!runtime) return { spent: null };
    if (runtimePreparedEntries) {
      const exact = runtimePreparedEntries.find(
        (entry) =>
          !usedRuntimeEntryIds.has(entry.entryId) &&
          entry.progressionId === listId &&
          entry.circle === circle &&
          (entry.spellId === spellId || (domainRestricted && entry.viaAnyspell?.anyspellSpellId === spellId)) &&
          entry.domainRestricted === domainRestricted,
      );
      if (exact) {
        usedRuntimeEntryIds.add(exact.entryId);
        return { spent: exact.spent, combatEntryId: exact.entryId };
      }
      // Fallback para entrada na mesma progressão/círculo/magia sem distinção de domínio legada
      const relaxed = runtimePreparedEntries.find(
        (entry) =>
          !usedRuntimeEntryIds.has(entry.entryId) &&
          entry.progressionId === listId &&
          entry.circle === circle &&
          entry.spellId === spellId && !entry.viaAnyspell,
      );
      if (relaxed) {
        usedRuntimeEntryIds.add(relaxed.entryId);
        return { spent: relaxed.spent, combatEntryId: relaxed.entryId };
      }
      return { spent: null };
    }
    if (runtime.legacyRemaining) {
      const rem = legacyRemainingPool.get(spellId);
      if (rem !== undefined) {
        if (rem > 0) {
          legacyRemainingPool.set(spellId, rem - 1);
          return { spent: false };
        }
        return { spent: true };
      }
    }
    return { spent: null };
  }

  const progressionViews: GrimoireProgressionView[] = progressions.map((prog) => {
    const abilityScore = summary.scores[prog.spellAbility];
    const abilityMod = abilityModifier(abilityScore);
    const hasDomainSlots = hasDomainSlotForProgression(build, prog);
    const canAccessDomainSpells = canAccessDomainSpellsForProgression(build, prog);
    const usesSpellbook = prog.listId === "wizard";
    const spellFocusBonus = 0; // CD base do círculo (Spell Focus varia por escola individual)

    // Agrupa conhecidas (espontâneos) e grimório inscrito (Mago) por círculo
    const knownByCircle = new Map<number, GrimoireKnownSpellItem[]>();
    if (prog.casting === "spontaneous") {
      for (const id of knownIds) {
        const meta = resolveSpellDisplayMeta(build, id, 0, prog.listId);
        const bucket = knownByCircle.get(meta.nativeCircle) ?? [];
        bucket.push({
          spellId: id,
          namePt: meta.namePt,
          nameEn: meta.nameEn,
          school: meta.school,
          circle: meta.nativeCircle,
          support: meta.support,
          summaryPt: meta.summaryPt,
          castingTimePt: meta.castingTimePt,
          rangeTextPt: meta.rangeTextPt,
        });
        knownByCircle.set(meta.nativeCircle, bucket);
      }
    }

    const spellbookByCircle = new Map<number, GrimoireKnownSpellItem[]>();
    if (usesSpellbook) {
      for (const id of spellbookIds) {
        const meta = resolveSpellDisplayMeta(build, id, 1, prog.listId);
        const bucket = spellbookByCircle.get(meta.nativeCircle) ?? [];
        bucket.push({
          spellId: id,
          namePt: meta.namePt,
          nameEn: meta.nameEn,
          school: meta.school,
          circle: meta.nativeCircle,
          support: meta.support,
          summaryPt: meta.summaryPt,
          castingTimePt: meta.castingTimePt,
          rangeTextPt: meta.rangeTextPt,
        });
        spellbookByCircle.set(meta.nativeCircle, bucket);
      }
    }

    const circles: GrimoireCircleView[] = [];
    let totalNormalCap = 0;
    let totalNormalPrepared = 0;
    let totalDomainCap = 0;
    let totalDomainPrepared = 0;
    let totalFree = 0;
    let totalOverbookedCircles = 0;
    let totalKnownCount = 0;
    let totalKnownCap = 0;
    let totalSpellbookCount = 0;
    let totalRuntimeRemainingSum = 0;
    let totalRuntimeSpentSum = 0;
    let hasAnyRuntimeCount = false;

    for (let circle = 0; circle <= 9; circle += 1) {
      const capacity = computeCircleSlotCapacity(prog, abilityScore, hasDomainSlots, circle);
      const dc = 10 + circle + abilityMod + spellFocusBonus;

      const rawNormals =
        prog.casting === "prepared"
          ? collectPreparedForProgressionCircle(preparedMap, prog.listId, circle, defaultListId)
          : [];
      const rawDomain =
        prog.casting === "prepared"
          ? findDomainPreparedForProgressionCircle(
              domainPreparedMap,
              prog.listId,
              circle,
              defaultListId,
            )
          : null;

      const normalOccurrences: GrimoirePreparedOccurrence[] = rawNormals.map((ref) => {
        const meta = resolveSpellDisplayMeta(build, ref.spellId, circle, prog.listId);
        const combatMatch = matchCombatEntry(prog.listId, circle, ref.spellId, false);
        const tag=build.grimoire?.preparedMetamagic?.[ref.storageKey]?.[ref.occurrenceIndex];
        const nativeCircle=tag?.spellId===ref.spellId ? tag.nativeCircle : meta.nativeCircle;
        return {
          occurrenceKey: `${ref.storageKey}:${ref.occurrenceIndex}:${ref.spellId}`,
          storageKey: ref.storageKey,
          occurrenceIndex: ref.occurrenceIndex,
          spellId: ref.spellId,
          namePt: meta.namePt,
          nameEn: meta.nameEn,
          school: meta.school,
          nativeCircle,
          slotCircle: circle,
          upcastSlot: circle > nativeCircle,
          slotKind: "normal",
          support: meta.support,
          summaryPt: meta.summaryPt,
          castingTimePt: meta.castingTimePt,
          rangeTextPt: meta.rangeTextPt,
          saveTextPt: meta.saveTextPt,
          srTextPt: meta.srTextPt,
          spent: combatMatch.spent,
          combatEntryId: combatMatch.combatEntryId,
          ...(() => {
            const tag = build.grimoire?.preparedMetamagic?.[ref.storageKey]?.[ref.occurrenceIndex];
            if (!tag || tag.spellId !== ref.spellId) return {};
            return {metamagic: {kind: tag.featId, labelPt: tag.featId === "persistent-spell" ? "Persistente" : "Estendida", slotAdjustment: tag.featId === "persistent-spell" ? 6 : 1, projectedDurationPt: tag.featId === "persistent-spell" ? "24h" : "×2"}};
          })(),
        };
      });

      const domainOccurrence: GrimoirePreparedOccurrence | null = rawDomain
        ? (() => {
            const meta = resolveSpellDisplayMeta(build, rawDomain.spellId, circle, prog.listId);
            const combatMatch = matchCombatEntry(prog.listId, circle, rawDomain.spellId, true);
            const tag=build.grimoire?.domainPreparedMetamagic?.[rawDomain.storageKey];
            const domainTag=tag?.spellId===rawDomain.spellId?tag:undefined;
            const nativeCircle=domainTag?.nativeCircle??meta.nativeCircle;
            return {
              occurrenceKey: `dom:${rawDomain.storageKey}:${rawDomain.spellId}`,
              storageKey: rawDomain.storageKey,
              occurrenceIndex: 0,
              spellId: rawDomain.spellId,
              namePt: meta.namePt,
              nameEn: meta.nameEn,
              school: meta.school,
              nativeCircle,
              slotCircle: circle,
              upcastSlot: circle > nativeCircle,
              slotKind: "domain",
              support: meta.support,
              summaryPt: meta.summaryPt,
              castingTimePt: meta.castingTimePt,
              rangeTextPt: meta.rangeTextPt,
              saveTextPt: meta.saveTextPt,
              srTextPt: meta.srTextPt,
              spent: combatMatch.spent,
              combatEntryId: combatMatch.combatEntryId,
              ...(domainTag ? {metamagic:{kind:domainTag.featId,labelPt:domainTag.featId==="persistent-spell"?"Persistente":"Estendida",slotAdjustment:domainTag.featId==="persistent-spell"?6:1,projectedDurationPt:domainTag.featId==="persistent-spell"?"24h":"×2"}} : {}),
            };
          })()
        : null;

      const normalGroups = groupPreparedOccurrences(normalOccurrences);
      const normalPrepared = normalOccurrences.length;
      const normalFree = Math.max(0, capacity.normalCap - normalPrepared);
      const normalOverbookedBy = Math.max(0, normalPrepared - capacity.normalCap);

      const domainPrepared = domainOccurrence ? 1 : 0;
      const domainFree = Math.max(0, capacity.domainCap - domainPrepared);
      const domainOverbookedBy = Math.max(0, domainPrepared - capacity.domainCap);

      const totalPrepared = normalPrepared + domainPrepared;
      const circleFree = normalFree + domainFree;
      const overbooked = normalOverbookedBy > 0 || domainOverbookedBy > 0;

      // Projeção de gastos em combate
      let normalSpent: number | null = null;
      let normalRemaining: number | null = null;
      let domainSpent: number | null = null;
      let domainRemaining: number | null = null;
      let totalSpent: number | null = null;
      let totalRemaining: number | null = null;

      if (runtime && prog.casting === "prepared") {
        const trackedNormals = normalOccurrences.filter((o) => o.spent !== null);
        if (trackedNormals.length > 0 || normalOccurrences.length === 0) {
          normalSpent = trackedNormals.filter((o) => o.spent === true).length;
          normalRemaining = normalPrepared - normalSpent;
        }
        if (domainOccurrence) {
          if (domainOccurrence.spent !== null) {
            domainSpent = domainOccurrence.spent ? 1 : 0;
            domainRemaining = domainOccurrence.spent ? 0 : 1;
          }
        } else {
          domainSpent = 0;
          domainRemaining = 0;
        }
        if (normalSpent !== null || domainSpent !== null) {
          totalSpent = (normalSpent ?? 0) + (domainSpent ?? 0);
          totalRemaining = (normalRemaining ?? 0) + (domainRemaining ?? 0);
          totalRuntimeSpentSum += totalSpent;
          totalRuntimeRemainingSum += totalRemaining;
          hasAnyRuntimeCount = true;
        }
      }

      const knownSpells = (knownByCircle.get(circle) ?? []).sort((a, b) =>
        a.namePt.localeCompare(b.namePt, "pt-BR"),
      );
      const knownCount = knownSpells.length;
      const knownCap = capacity.knownCap;
      const knownFree = Math.max(0, knownCap - knownCount);

      const spellbookSpells = (spellbookByCircle.get(circle) ?? []).sort((a, b) =>
        a.namePt.localeCompare(b.namePt, "pt-BR"),
      );

      let spontaneousRuntimeRemaining: number | null = null;
      let spontaneousRuntimeMax: number | null = null;
      let spontaneousRuntimeSpent: number | null = null;

      if (runtime && prog.casting === "spontaneous" && runtime.spellSlots) {
        // Somente vincula spellSlots à progressão primária quando multiclasse tiver pools distintos
        const isPrimarySpontaneous =
          prog.listId === defaultListId || progressions.length === 1;
        if (isPrimarySpontaneous) {
          const slotState = runtime.spellSlots.find((s) => s.level === circle);
          if (slotState) {
            spontaneousRuntimeMax = slotState.max;
            spontaneousRuntimeRemaining = slotState.remaining;
            spontaneousRuntimeSpent = Math.max(0, slotState.max - slotState.remaining);
            totalRuntimeRemainingSum += slotState.remaining;
            totalRuntimeSpentSum += spontaneousRuntimeSpent;
            hasAnyRuntimeCount = true;
          }
        }
      }

      let occupancyState: GrimoireOccupancyState;
      if (overbooked) {
        occupancyState = "overbooked";
      } else if (prog.casting === "spontaneous") {
        if (capacity.totalCap === 0 && knownCap === 0) {
          occupancyState = "locked";
        } else if (knownCap > 0 && knownCount > knownCap) {
          occupancyState = "overbooked";
        } else if (knownCap > 0 && knownCount >= knownCap) {
          occupancyState = "full";
        } else if (knownCount > 0) {
          occupancyState = "partial";
        } else {
          occupancyState = "empty";
        }
      } else {
        if (capacity.totalCap === 0 && totalPrepared === 0) {
          occupancyState = "locked";
        } else if (totalPrepared === 0) {
          occupancyState = "empty";
        } else if (circleFree === 0 && totalPrepared >= capacity.totalCap) {
          occupancyState = "full";
        } else {
          occupancyState = "partial";
        }
      }

      if (capacity.totalCap > 0 || totalPrepared > 0) {
        totalNormalCap += capacity.normalCap;
        totalNormalPrepared += normalPrepared;
        totalDomainCap += capacity.domainCap;
        totalDomainPrepared += domainPrepared;
        totalFree += circleFree;
        if (overbooked) totalOverbookedCircles += 1;
      }
      totalKnownCount += knownCount;
      totalKnownCap += knownCap;
      totalSpellbookCount += spellbookSpells.length;

      circles.push({
        listId: prog.listId,
        circle,
        dc,
        capacity,
        normalOccurrences,
        normalGroups,
        normalPrepared,
        normalFree,
        normalOverbookedBy,
        normalSpent,
        normalRemaining,
        domainOccurrence,
        domainPrepared,
        domainFree,
        domainOverbookedBy,
        domainSpent,
        domainRemaining,
        totalPrepared,
        totalFree: circleFree,
        totalCap: capacity.totalCap,
        totalSpent,
        totalRemaining,
        overbooked,
        occupancyState,
        knownSpells,
        knownCount,
        knownCap,
        knownFree,
        spellbookSpells,
        spontaneousRuntimeRemaining,
        spontaneousRuntimeMax,
        spontaneousRuntimeSpent,
      });
    }

    return {
      listId: prog.listId,
      labelPt: prog.labelPt,
      sourceClassId: prog.sourceClassId,
      caster: prog.caster,
      casting: prog.casting,
      spellAbility: prog.spellAbility,
      spellAbilityScore: abilityScore,
      spellAbilityMod: abilityMod,
      casterLevel: prog.casterLevel,
      effectiveTableLevel: prog.effectiveTableLevel,
      maxUnlockedCircle: prog.maxUnlockedCircle,
      hasDomainSlots,
      canAccessDomainSpells,
      activeDomains: canAccessDomainSpells ? [...activeDomains] : [],
      usesSpellbook,
      circles,
      totalNormalCap,
      totalNormalPrepared,
      totalDomainCap,
      totalDomainPrepared,
      totalCap: totalNormalCap + totalDomainCap,
      totalPrepared: totalNormalPrepared + totalDomainPrepared,
      totalFree,
      totalOverbookedCircles,
      totalKnownCount,
      totalKnownCap,
      totalSpellbookCount,
      totalRuntimeRemaining: hasAnyRuntimeCount ? totalRuntimeRemainingSum : null,
      totalRuntimeSpent: hasAnyRuntimeCount ? totalRuntimeSpentSum : null,
      hasRuntimeSnapshot: hasAnyRuntimeCount,
    };
  });

  const cls = getClass(build.classId);
  const isCaster = Boolean(
    progressionViews.length > 0 || (cls && cls.caster !== "none" && cls.casting && cls.spellAbility),
  );

  return {
    revision: build.grimoire?.revision ?? 0,
    isCaster,
    progressions: progressionViews,
    activeDomains,
    selectableDomainLimit,
    separateResources,
    metamagic,
    hasRuntimeSnapshot,
    runtimeSource: runtime?.source ?? null,
    activeEffects: runtime?.activeEffects ?? [],
  };
}
