import {weaponAlignmentVitalsHpDelta,sanitizeWeaponAlignmentSources,sanitizeWeaponElementCommands} from "@/lib/rules/equipment-property-runtime/weapon-property-state";
import { sanitizeDragonshapeChargeLedger } from "@/lib/rules/armor-dragonshape";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import {
  advanceHeroVitalsGameTime,
  applyHeroVitalsToCombatant,
  extractHeroVitals,
  initialHeroVitals,
  reconcileCombatConsumablesOnBuild,
} from "@/lib/game/gm-campaign/engine";
import { hasCondition, syncVitalConditions } from "@/lib/rules/conditions";
import {
  EFFECT_ROUND_SECONDS,
  p6ConHpReceipts,
  sanitizePersistedActiveEffects,
} from "@/lib/rules/effect-duration";
import { absorbTemporaryHp } from "@/lib/rules/temporary-hp";
import type {
  Ability,
  AbilityScores,
  ActiveEffect,
  ActiveTransformation,
  AnyspellPreparationMeta,
  CharacterBuild,
  CombatState,
  Combatant,
  Condition,
  HeroVitals,
  TemporaryHpSource,
} from "@/lib/rules/types";
import type { CampaignSaveV1 } from "./types";
import { settleStoryJourneySacrifice } from "./sanctified-clock/story-host";

export const JOURNEY_RESOURCES_VERSION = 1 as const;
export type JourneyResourcesVersion = typeof JOURNEY_RESOURCES_VERSION;

export const DEFAULT_JOURNEY_START_MINUTE = 8 * 60; // 08:00 (Manhã)
export const DEFAULT_DIVINE_PRAYER_MINUTE = 6 * 60; // 06:00 (Alvorada)
export const SECONDS_PER_MINUTE = 60;
export const SECONDS_PER_HOUR = 3600;
export const SECONDS_PER_DAY = 24 * 3600;
export const MINUTES_PER_DAY = 24 * 60;
export const RECENT_CASTING_WINDOW_SECONDS = 8 * SECONDS_PER_HOUR;

export type JourneyDayPhase = "dawn" | "morning" | "afternoon" | "dusk" | "night";

export interface JourneyClockState {
  /** Segundos inteiros exatos acumulados desde o início da jornada (1 rodada = 6s). */
  elapsedSeconds: number;
  /** Minutos inteiros desde o início da jornada (`Math.floor(elapsedSeconds / 60)`). */
  totalMinutes: number;
  /** Minuto do Dia 1 em que a jornada começou (0..1439; padrão 480 = 08:00). */
  startMinuteOfDay: number;
  /** Dia de jogo atual (1-based). */
  day: number;
  /** Minuto do dia atual (0..1439). */
  minuteOfDay: number;
  /** Fase qualitativa do dia derivada do relógio de jogo. */
  phase: JourneyDayPhase;
  /** Época monotônica global de descanso do grupo. */
  restEpoch: number;
  /** Chave idempotente do último combate já liquidado no relógio. */
  lastSettledCombatKey?: string;
}

export interface RecentSpellCastRecord {
  heroId: string;
  castAtSeconds: number;
  circle: number;
  progressionId?: string;
  entryId?: string;
  spellId?: string;
}

export interface HeroPrepWindowState {
  /** Minuto diário de oração/meditação divina (0..1439; padrão 360 = 06:00). */
  divinePrayerMinuteOfDay?: number;
  /** Último dia de jogo em que o conjurador divino já recuperou magias. */
  lastDivinePrepDay?: number;
  /** Último `elapsedSeconds` em que o conjurador arcano completou 8h de descanso + preparo. */
  lastArcanePrepAtSeconds?: number;
  /** Último dia de jogo em que recursos diários de classe foram restaurados. */
  lastDailyRechargeDay?: number;
  /** `restEpoch` em que a progressão ARCANA recebeu janela autoritativa de preparo completo (8h sono + preparo). */
  arcaneFullPrepWindowEpoch?: number;
  /** Instante `elapsedSeconds` em que a janela arcana de preparo completo foi concedida. */
  arcaneFullPrepWindowAtSeconds?: number;
  /** `restEpoch` em que a progressão DIVINA recebeu janela autoritativa de oração/preparo completo. */
  divineFullPrepWindowEpoch?: number;
  /** Instante `elapsedSeconds` em que a janela divina de preparo completo foi concedida. */
  divineFullPrepWindowAtSeconds?: number;
}

/**
 * Limpa janelas autoritativas de preparo completo (`arcaneFullPrepWindowEpoch` / `divineFullPrepWindowEpoch`)
 * quando o grupo entra em combate, viaja, interrompe descanso ou o herói conjura/consome sua janela.
 */
export function clearAuthoritativePrepWindows(
  prepByHero: Record<string, HeroPrepWindowState> | undefined,
  options?: { heroId?: string; tradition?: "arcane" | "divine" | "both" },
): Record<string, HeroPrepWindowState> {
  if (!prepByHero) return {};
  const tradition = options?.tradition ?? "both";
  const next: Record<string, HeroPrepWindowState> = {};
  for (const [heroId, state] of Object.entries(prepByHero)) {
    if (options?.heroId && heroId !== options.heroId) {
      next[heroId] = { ...state };
      continue;
    }
    const cleaned: HeroPrepWindowState = { ...state };
    if (tradition === "arcane" || tradition === "both") {
      delete cleaned.arcaneFullPrepWindowEpoch;
      delete cleaned.arcaneFullPrepWindowAtSeconds;
    }
    if (tradition === "divine" || tradition === "both") {
      delete cleaned.divineFullPrepWindowEpoch;
      delete cleaned.divineFullPrepWindowAtSeconds;
    }
    next[heroId] = cleaned;
  }
  return next;
}

export interface JourneyLegacyBaseline {
  migratedAt: string;
  source: "active-combat" | "party-vitals" | "fresh-baseline";
  notePt: string;
  /** Heróis cujos gastos históricos anteriores à migração eram desconhecidos (nunca inventados). */
  unknownHistoryHeroIds: string[];
}

export interface JourneyResourceLedgerEntry {
  key: string;
  atSeconds: number;
  kind:
    | "combat-settle"
    | "out-of-combat"
    | "rest"
    | "camp-settle"
    | "travel"
    | "legacy-migration";
  summaryPt: string;
}

export interface JourneyResourcesState {
  actionSeq: number;
  /** Chaves de operações já liquidadas (idempotência contra replay/reload/duplo clique). */
  settledKeys: string[];
  /** Histórico recente de magias conjuradas (regra SRD 3.5 de 8h Recent Casting Limit). */
  recentCasts: RecentSpellCastRecord[];
  /** Controle diário de preparo/recarga por herói. */
  prepByHero: Record<string, HeroPrepWindowState>;
  /** Registro explícito quando o save foi migrado do formato legado sem histórico de gastos. */
  legacyBaseline?: JourneyLegacyBaseline;
  /** Linha do tempo enxuta de gasto/recuperação/tempo de jogo. */
  ledger: JourneyResourceLedgerEntry[];
}

const ABILITIES: readonly Ability[] = ["str", "dex", "con", "int", "wis", "cha"];

const MAX_SETTLED_KEYS = 200;
const MAX_LEDGER_ENTRIES = 80;
const MAX_RECENT_CASTS = 160;

/**
 * Condições persistentes legítimas fora de combate no Modo História.
 * Inclui `dead` para jamais ressuscitar heróis mortos entre cenas ou em reload.
 * Exclui condições estritamente táticas/posicionais (`flat-footed`, `prone`, `grappled`,
 * `pinned`, `charging`, `total-defense`, `withdrawing`, `raging`, `engulfed`).
 */
export const STORY_PERSISTENT_OUT_OF_COMBAT_CONDITIONS: ReadonlySet<Condition> = new Set([
  "dead",
  "dying",
  "stable",
  "disabled",
  "staggered",
  "helpless",
  "unconscious",
  "sleeping",
  "blinded",
  "deafened",
  "diseased",
  "confused",
  "fatigued",
  "exhausted",
  "shaken",
  "paralyzed",
  "laughing",
  "petrified",
  "entangled",
]);

const VALID_DAY_PHASES: ReadonlySet<JourneyDayPhase> = new Set([
  "dawn",
  "morning",
  "afternoon",
  "dusk",
  "night",
]);

const VALID_LEDGER_KINDS: ReadonlySet<JourneyResourceLedgerEntry["kind"]> = new Set([
  "combat-settle",
  "out-of-combat",
  "rest",
  "camp-settle",
  "travel",
  "legacy-migration",
]);

export function deriveDayPhase(minuteOfDay: number): JourneyDayPhase {
  const m = ((Math.floor(minuteOfDay) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  if (m >= 300 && m < 420) return "dawn"; // 05:00–06:59
  if (m >= 420 && m < 720) return "morning"; // 07:00–11:59
  if (m >= 720 && m < 1080) return "afternoon"; // 12:00–17:59
  if (m >= 1080 && m < 1200) return "dusk"; // 18:00–19:59
  return "night"; // 20:00–04:59
}

export function buildClockFromElapsed(
  elapsedSeconds: number,
  startMinuteOfDay = DEFAULT_JOURNEY_START_MINUTE,
  restEpoch = 1,
  lastSettledCombatKey?: string,
): JourneyClockState {
  const safeElapsed = Math.max(0, Math.floor(elapsedSeconds));
  const safeStart =
    ((Math.floor(startMinuteOfDay) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const totalMinutes = Math.floor(safeElapsed / SECONDS_PER_MINUTE);
  const absoluteMinutes = safeStart + totalMinutes;
  const day = Math.floor(absoluteMinutes / MINUTES_PER_DAY) + 1;
  const minuteOfDay = absoluteMinutes % MINUTES_PER_DAY;
  return {
    elapsedSeconds: safeElapsed,
    totalMinutes,
    startMinuteOfDay: safeStart,
    day,
    minuteOfDay,
    phase: deriveDayPhase(minuteOfDay),
    restEpoch: Math.max(1, Math.floor(restEpoch)),
    ...(lastSettledCombatKey ? { lastSettledCombatKey } : {}),
  };
}

export function createInitialJourneyClock(
  startMinuteOfDay = DEFAULT_JOURNEY_START_MINUTE,
): JourneyClockState {
  return buildClockFromElapsed(0, startMinuteOfDay, 1);
}

export function createInitialJourneyResources(): JourneyResourcesState {
  return {
    actionSeq: 0,
    settledKeys: [],
    recentCasts: [],
    prepByHero: {},
    ledger: [],
  };
}

export function advanceJourneyClock(
  clock: JourneyClockState | undefined,
  deltaSeconds: number,
  options?: {
    bumpRestEpoch?: boolean;
    settledCombatKey?: string;
  },
): JourneyClockState {
  const base = clock ?? createInitialJourneyClock();
  if (
    options?.settledCombatKey &&
    base.lastSettledCombatKey === options.settledCombatKey
  ) {
    return base;
  }
  const delta = Math.max(0, Math.floor(deltaSeconds));
  const nextEpoch = options?.bumpRestEpoch ? base.restEpoch + 1 : base.restEpoch;
  if (delta === 0 && !options?.bumpRestEpoch && !options?.settledCombatKey) {
    return base;
  }
  return buildClockFromElapsed(
    base.elapsedSeconds + delta,
    base.startMinuteOfDay,
    nextEpoch,
    options?.settledCombatKey ?? base.lastSettledCombatKey,
  );
}

export function formatJourneyClockTime(minuteOfDay: number): string {
  const m = ((Math.floor(minuteOfDay) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hh = String(Math.floor(m / 60)).padStart(2, "0");
  const mm = String(m % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatJourneyDayPhasePt(phase: JourneyDayPhase): string {
  switch (phase) {
    case "dawn":
      return "Alvorada";
    case "morning":
      return "Manhã";
    case "afternoon":
      return "Tarde";
    case "dusk":
      return "Entardecer";
    case "night":
      return "Noite";
  }
}

export function formatJourneyClockPt(clock: JourneyClockState): string {
  return `Dia ${clock.day} · ${formatJourneyClockTime(clock.minuteOfDay)} · ${formatJourneyDayPhasePt(clock.phase)}`;
}

/**
 * Calcula o PV máximo BASE sem buffs temporários de combate/magia a partir da ficha canônica.
 * Garante que `maxHpSnapshot` nunca persista PV temporariamente inflado (ex.: Fúria, Vigor do Urso,
 * Força dos Justos) como se fosse o teto permanente do personagem.
 */
export function computeUnbuffedBaseMaxHp(build: CharacterBuild): number {
  return Math.max(1, Math.floor(summarizeBuild(build).hp));
}

function bonusHpFromActiveEffects(effects: readonly ActiveEffect[] | undefined, includeP6 = true): number {
  if (!effects?.length) return 0;
  let bonus = 0;
  for (const eff of effects) {
    if (eff.sizeGrowthSnapshot?.bonusHpGranted && eff.sizeGrowthSnapshot.bonusHpGranted > 0) {
      bonus += Math.floor(eff.sizeGrowthSnapshot.bonusHpGranted);
    }
  }
  return bonus + (includeP6 ? p6ConHpReceipts(effects) : 0);
}

function bonusHpFromTransformation(tr: ActiveTransformation | undefined): number {
  if (!tr) return 0;
  return Math.max(0, Math.floor(tr.morphicBodyHpBonus ?? 0));
}

function sanitizeAbilityRecord(raw: unknown): Partial<AbilityScores> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: Partial<AbilityScores> = {};
  for (const ab of ABILITIES) {
    const value = src[ab];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      out[ab] = Math.min(40, Math.floor(value));
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeTempHpSources(raw: unknown): TemporaryHpSource[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: TemporaryHpSource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const src = item as Partial<TemporaryHpSource>;
    if (
      typeof src.sourceId === "string" &&
      src.sourceId.trim().length > 0 &&
      typeof src.remaining === "number" &&
      Number.isFinite(src.remaining) &&
      src.remaining > 0
    ) {
      out.push({
        sourceId: src.sourceId,
        remaining: Math.floor(src.remaining),
        ...(typeof src.effectId === "string" && src.effectId.length > 0
          ? { effectId: src.effectId }
          : {}),
      });
    }
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeDailyClassResources(
  raw: unknown,
): HeroVitals["dailyClassResources"] | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const keys = [
    "turnUndeadSpent",
    "greaterTurningSpent",
    "rageRemaining",
    "smiteRemaining",
    "layOnHands",
    "divineWholenessRemaining",
    "fiendishResilienceRemaining",
    "hellfireInfusionRemaining",
  ] as const;
  const out: NonNullable<HeroVitals["dailyClassResources"]> = {};
  for (const key of keys) {
    const v = src[key];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
      out[key] = Math.floor(v);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeAnyspellPreparations(
  raw: unknown,
): Record<string, AnyspellPreparationMeta> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, AnyspellPreparationMeta> = {};
  for (const [entryId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!entryId || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const meta = value as Partial<AnyspellPreparationMeta>;
    if (
      typeof meta.arcaneSpellId === "string" &&
      meta.arcaneSpellId.length > 0 &&
      (meta.anyspellSpellId === "anyspell" || meta.anyspellSpellId === "anyspell-greater") &&
      typeof meta.arcaneCircle === "number" &&
      Number.isFinite(meta.arcaneCircle)
    ) {
      out[entryId] = structuredClone(meta as AnyspellPreparationMeta);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeActiveTransformation(raw: unknown): ActiveTransformation | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const tr = raw as Partial<ActiveTransformation>;
  if (
    typeof tr.activationId !== "string" ||
    typeof tr.formId !== "string" ||
    typeof tr.remainingDurationSeconds !== "number" ||
    !Number.isFinite(tr.remainingDurationSeconds) ||
    tr.remainingDurationSeconds <= 0 ||
    !tr.baseSnapshot ||
    typeof tr.baseSnapshot !== "object"
  ) {
    return undefined;
  }
  return structuredClone(tr as ActiveTransformation);
}

/**
 * Valida e sanitiza `partyVitals` preservando INTEGRALMENTE todos os campos canônicos
 * de `HeroVitals` (PV, tempHp/sources, não letal, condições incl. `dead`, activeEffects,
 * slots preparados/espontâneos, Anyspell, recursos diários, dano/dreno de atributo,
 * níveis negativos/drenados, forma selvagem/transformação ativa, cursor de consumíveis e epoch).
 */
export function parseCanonicalPartyVitals(
  raw: unknown,
  party: readonly CharacterBuild[],
  options?: { strict?: boolean; fallbackTimestamp?: string },
): Record<string, HeroVitals> | null | undefined {
  const strict = Boolean(options?.strict);
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return strict ? null : undefined;
  }
  const buildByHero = new Map(party.map((hero) => [hero.id, hero]));
  const output: Record<string, HeroVitals> = {};
  const fallbackTs = options?.fallbackTimestamp ?? new Date().toISOString();

  for (const [heroId, entry] of Object.entries(raw as Record<string, unknown>)) {
    const build = buildByHero.get(heroId);
    if (!build) {
      if (strict) return null;
      continue;
    }
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      if (strict) return null;
      continue;
    }
    const candidate = entry as Partial<HeroVitals>;
    if (typeof candidate.currentHp !== "number" || !Number.isFinite(candidate.currentHp)) {
      if (strict) return null;
      continue;
    }
    const baseMaxHp = computeUnbuffedBaseMaxHp(build);
    const activeEffects = Array.isArray(candidate.activeEffects)
      ? sanitizePersistedActiveEffects(candidate.activeEffects)
      : undefined;
    const activeTransformation = sanitizeActiveTransformation(candidate.activeTransformation);
    const maxAllowedHp =
      baseMaxHp +
      bonusHpFromActiveEffects(activeEffects) +
      bonusHpFromTransformation(activeTransformation);
    const currentHp = Math.min(maxAllowedHp, Math.max(-99, Math.floor(candidate.currentHp)));

    const conditions = Array.isArray(candidate.conditions)
      ? [
          ...new Set(
            candidate.conditions.filter(
              (cond): cond is Condition =>
                typeof cond === "string" &&
                STORY_PERSISTENT_OUT_OF_COMBAT_CONDITIONS.has(cond as Condition) &&
                (cond !== "laughing" || Boolean(activeEffects?.some(e => e.effectSpecId === "spell:hideous-laughter" && e.conditions.includes("laughing")))),
            ),
          ),
        ]
      : [];
    if (currentHp <= -10 && !conditions.includes("dead")) {
      conditions.push("dead");
    }

    const tempHpSources = sanitizeTempHpSources(candidate.tempHpSources);
    const rawTempHp =
      typeof candidate.tempHp === "number" && Number.isFinite(candidate.tempHp)
        ? Math.max(0, Math.floor(candidate.tempHp))
        : 0;
    const tempHp =
      tempHpSources && tempHpSources.length > 0
        ? Math.max(
            rawTempHp,
            tempHpSources.reduce((sum, src) => sum + src.remaining, 0),
          )
        : rawTempHp;

    const nonlethalDamage =
      typeof candidate.nonlethalDamage === "number" && Number.isFinite(candidate.nonlethalDamage)
        ? Math.max(0, Math.floor(candidate.nonlethalDamage))
        : 0;
    const negativeLevels =
      typeof candidate.negativeLevels === "number" && Number.isFinite(candidate.negativeLevels)
        ? Math.max(0, Math.floor(candidate.negativeLevels))
        : 0;
    const drainedLevels =
      typeof candidate.drainedLevels === "number" && Number.isFinite(candidate.drainedLevels)
        ? Math.max(0, Math.floor(candidate.drainedLevels))
        : 0;
    const drainedLevelAgeDays =
      drainedLevels > 0 &&
      typeof candidate.drainedLevelAgeDays === "number" &&
      Number.isFinite(candidate.drainedLevelAgeDays)
        ? Math.max(0, Math.floor(candidate.drainedLevelAgeDays))
        : undefined;
    const deathLostLevels =
      typeof candidate.deathLostLevels === "number" && Number.isFinite(candidate.deathLostLevels)
        ? Math.max(0, Math.floor(candidate.deathLostLevels))
        : 0;
    const deathLostCon =
      typeof candidate.deathLostCon === "number" && Number.isFinite(candidate.deathLostCon)
        ? Math.max(0, Math.floor(candidate.deathLostCon))
        : 0;

    const spentPreparedEntryIds = Array.isArray(candidate.spentPreparedEntryIds)
      ? [
          ...new Set(
            candidate.spentPreparedEntryIds.filter(
              (id): id is string => typeof id === "string" && id.length > 0 && id.length <= 200,
            ),
          ),
        ]
      : undefined;

    let spentSpontaneousSlots: Record<string, number> | undefined;
    if (
      candidate.spentSpontaneousSlots &&
      typeof candidate.spentSpontaneousSlots === "object" &&
      !Array.isArray(candidate.spentSpontaneousSlots)
    ) {
      const slots: Record<string, number> = {};
      for (const [circle, count] of Object.entries(candidate.spentSpontaneousSlots)) {
        if (
          /^[0-9]$/.test(circle) &&
          typeof count === "number" &&
          Number.isFinite(count) &&
          count > 0
        ) {
          slots[circle] = Math.floor(count);
        }
      }
      if (Object.keys(slots).length > 0) spentSpontaneousSlots = slots;
    }

    const anyspellPreparations = sanitizeAnyspellPreparations(candidate.anyspellPreparations);
    const dailyClassResources = sanitizeDailyClassResources(candidate.dailyClassResources);
    const abilityDamage = sanitizeAbilityRecord(candidate.abilityDamage);
    const abilityDrain = sanitizeAbilityRecord(candidate.abilityDrain);

    const consumableSyncCursor =
      candidate.consumableSyncCursor &&
      typeof candidate.consumableSyncCursor === "object" &&
      typeof candidate.consumableSyncCursor.runKey === "string" &&
      typeof candidate.consumableSyncCursor.instances === "number" &&
      Number.isFinite(candidate.consumableSyncCursor.instances) &&
      typeof candidate.consumableSyncCursor.legacy === "number" &&
      Number.isFinite(candidate.consumableSyncCursor.legacy)
        ? {
            runKey: candidate.consumableSyncCursor.runKey,
            instances: Math.max(0, Math.floor(candidate.consumableSyncCursor.instances)),
            legacy: Math.max(0, Math.floor(candidate.consumableSyncCursor.legacy)),
          }
        : undefined;

    const spellRestEpoch =
      typeof candidate.spellRestEpoch === "number" &&
      Number.isFinite(candidate.spellRestEpoch) &&
      candidate.spellRestEpoch >= 1
        ? Math.floor(candidate.spellRestEpoch)
        : undefined;

    const wildShapeUsesSpent =
      typeof candidate.wildShapeUsesSpent === "number" &&
      Number.isFinite(candidate.wildShapeUsesSpent) &&
      candidate.wildShapeUsesSpent > 0
        ? Math.floor(candidate.wildShapeUsesSpent)
        : undefined;

    const armorDragonshapeCharges = sanitizeDragonshapeChargeLedger(
      candidate.armorDragonshapeCharges,
    );
    const hasArmorDragonshapeCharges = Object.keys(armorDragonshapeCharges).length > 0;

    output[heroId] = {
      currentHp,
      maxHpSnapshot: baseMaxHp,
      ...(tempHp > 0 ? { tempHp } : {}),
      ...(tempHpSources ? { tempHpSources } : {}),
      ...(nonlethalDamage > 0 ? { nonlethalDamage } : {}),
      conditions,
      ...(activeEffects && activeEffects.length > 0 ? { activeEffects } : {}),
      ...(spentPreparedEntryIds && spentPreparedEntryIds.length > 0
        ? { spentPreparedEntryIds }
        : {}),
      ...(anyspellPreparations ? { anyspellPreparations } : {}),
      ...(spentSpontaneousSlots ? { spentSpontaneousSlots } : {}),
      ...(dailyClassResources ? { dailyClassResources } : {}),
      ...(abilityDamage ? { abilityDamage } : {}),
      ...(abilityDrain ? { abilityDrain } : {}),
      ...(negativeLevels > 0 ? { negativeLevels } : {}),
      ...(weaponAlignmentVitalsHpDelta(candidate) ? {weaponAlignmentHpDelta:weaponAlignmentVitalsHpDelta(candidate),weaponAlignmentSources:sanitizeWeaponAlignmentSources(candidate.weaponAlignmentSources)} : {}),
      ...(sanitizeWeaponElementCommands(candidate.weaponElementCommands).length ? {weaponElementCommands:sanitizeWeaponElementCommands(candidate.weaponElementCommands)} : {}),
      ...(drainedLevels > 0 ? { drainedLevels } : {}),
      ...(drainedLevelAgeDays !== undefined ? { drainedLevelAgeDays } : {}),
      ...(deathLostLevels > 0 ? { deathLostLevels } : {}),
      ...(deathLostCon > 0 ? { deathLostCon } : {}),
      ...(consumableSyncCursor ? { consumableSyncCursor } : {}),
      ...(spellRestEpoch !== undefined ? { spellRestEpoch } : {}),
      ...(wildShapeUsesSpent !== undefined ? { wildShapeUsesSpent } : {}),
      ...(hasArmorDragonshapeCharges ? { armorDragonshapeCharges } : {}),
      ...(activeTransformation ? { activeTransformation } : {}),
      updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : fallbackTs,
    };
  }

  return Object.keys(output).length > 0 ? output : strict ? {} : undefined;
}

export function parseJourneyClock(
  raw: unknown,
  strict = false,
): JourneyClockState | null | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) return strict ? null : undefined;
  const c = raw as Partial<JourneyClockState>;
  if (
    typeof c.elapsedSeconds !== "number" ||
    !Number.isFinite(c.elapsedSeconds) ||
    c.elapsedSeconds < 0
  ) {
    return strict ? null : undefined;
  }
  const startMinuteOfDay =
    typeof c.startMinuteOfDay === "number" &&
    Number.isFinite(c.startMinuteOfDay) &&
    c.startMinuteOfDay >= 0 &&
    c.startMinuteOfDay < MINUTES_PER_DAY
      ? Math.floor(c.startMinuteOfDay)
      : DEFAULT_JOURNEY_START_MINUTE;
  const restEpoch =
    typeof c.restEpoch === "number" && Number.isFinite(c.restEpoch) && c.restEpoch >= 1
      ? Math.floor(c.restEpoch)
      : 1;
  const lastSettledCombatKey =
    typeof c.lastSettledCombatKey === "string" && c.lastSettledCombatKey.length > 0
      ? c.lastSettledCombatKey
      : undefined;
  const built = buildClockFromElapsed(
    c.elapsedSeconds,
    startMinuteOfDay,
    restEpoch,
    lastSettledCombatKey,
  );
  if (strict && c.phase !== undefined && !VALID_DAY_PHASES.has(c.phase)) {
    return null;
  }
  return built;
}

export function parseJourneyResources(
  raw: unknown,
  strict = false,
): JourneyResourcesState | null | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) return strict ? null : undefined;
  const r = raw as Partial<JourneyResourcesState>;
  if (
    strict &&
    (typeof r.actionSeq !== "number" || !Number.isFinite(r.actionSeq) || r.actionSeq < 0)
  ) {
    return null;
  }
  const actionSeq =
    typeof r.actionSeq === "number" && Number.isFinite(r.actionSeq) && r.actionSeq >= 0
      ? Math.floor(r.actionSeq)
      : 0;
  const settledKeys = Array.isArray(r.settledKeys)
    ? [
        ...new Set(
          r.settledKeys.filter(
            (k): k is string => typeof k === "string" && k.length > 0 && k.length <= 200,
          ),
        ),
      ].slice(-MAX_SETTLED_KEYS)
    : [];
  const recentCasts: RecentSpellCastRecord[] = [];
  if (Array.isArray(r.recentCasts)) {
    for (const item of r.recentCasts) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const cast = item as Partial<RecentSpellCastRecord>;
      if (
        typeof cast.heroId === "string" &&
        cast.heroId.length > 0 &&
        typeof cast.castAtSeconds === "number" &&
        Number.isFinite(cast.castAtSeconds) &&
        cast.castAtSeconds >= 0 &&
        typeof cast.circle === "number" &&
        Number.isFinite(cast.circle) &&
        cast.circle >= 0 &&
        cast.circle <= 9
      ) {
        recentCasts.push({
          heroId: cast.heroId,
          castAtSeconds: Math.floor(cast.castAtSeconds),
          circle: Math.floor(cast.circle),
          ...(typeof cast.progressionId === "string" ? { progressionId: cast.progressionId } : {}),
          ...(typeof cast.entryId === "string" ? { entryId: cast.entryId } : {}),
          ...(typeof cast.spellId === "string" ? { spellId: cast.spellId } : {}),
        });
      }
    }
  }
  const prepByHero: Record<string, HeroPrepWindowState> = {};
  if (r.prepByHero && typeof r.prepByHero === "object" && !Array.isArray(r.prepByHero)) {
    for (const [heroId, entry] of Object.entries(r.prepByHero)) {
      if (!heroId || !entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const w = entry as Partial<HeroPrepWindowState>;
      prepByHero[heroId] = {
        ...(typeof w.divinePrayerMinuteOfDay === "number" &&
        Number.isFinite(w.divinePrayerMinuteOfDay) &&
        w.divinePrayerMinuteOfDay >= 0 &&
        w.divinePrayerMinuteOfDay < MINUTES_PER_DAY
          ? { divinePrayerMinuteOfDay: Math.floor(w.divinePrayerMinuteOfDay) }
          : {}),
        ...(typeof w.lastDivinePrepDay === "number" &&
        Number.isFinite(w.lastDivinePrepDay) &&
        w.lastDivinePrepDay >= 1
          ? { lastDivinePrepDay: Math.floor(w.lastDivinePrepDay) }
          : {}),
        ...(typeof w.lastArcanePrepAtSeconds === "number" &&
        Number.isFinite(w.lastArcanePrepAtSeconds) &&
        w.lastArcanePrepAtSeconds >= 0
          ? { lastArcanePrepAtSeconds: Math.floor(w.lastArcanePrepAtSeconds) }
          : {}),
        ...(typeof w.lastDailyRechargeDay === "number" &&
        Number.isFinite(w.lastDailyRechargeDay) &&
        w.lastDailyRechargeDay >= 1
          ? { lastDailyRechargeDay: Math.floor(w.lastDailyRechargeDay) }
          : {}),
        ...(typeof w.arcaneFullPrepWindowEpoch === "number" &&
        Number.isFinite(w.arcaneFullPrepWindowEpoch) &&
        w.arcaneFullPrepWindowEpoch >= 1
          ? { arcaneFullPrepWindowEpoch: Math.floor(w.arcaneFullPrepWindowEpoch) }
          : {}),
        ...(typeof w.arcaneFullPrepWindowAtSeconds === "number" &&
        Number.isFinite(w.arcaneFullPrepWindowAtSeconds) &&
        w.arcaneFullPrepWindowAtSeconds >= 0
          ? { arcaneFullPrepWindowAtSeconds: Math.floor(w.arcaneFullPrepWindowAtSeconds) }
          : {}),
        ...(typeof w.divineFullPrepWindowEpoch === "number" &&
        Number.isFinite(w.divineFullPrepWindowEpoch) &&
        w.divineFullPrepWindowEpoch >= 1
          ? { divineFullPrepWindowEpoch: Math.floor(w.divineFullPrepWindowEpoch) }
          : {}),
        ...(typeof w.divineFullPrepWindowAtSeconds === "number" &&
        Number.isFinite(w.divineFullPrepWindowAtSeconds) &&
        w.divineFullPrepWindowAtSeconds >= 0
          ? { divineFullPrepWindowAtSeconds: Math.floor(w.divineFullPrepWindowAtSeconds) }
          : {}),
      };
    }
  }
  let legacyBaseline: JourneyLegacyBaseline | undefined;
  if (r.legacyBaseline && typeof r.legacyBaseline === "object" && !Array.isArray(r.legacyBaseline)) {
    const lb = r.legacyBaseline as Partial<JourneyLegacyBaseline>;
    if (
      typeof lb.migratedAt === "string" &&
      (lb.source === "active-combat" ||
        lb.source === "party-vitals" ||
        lb.source === "fresh-baseline") &&
      typeof lb.notePt === "string" &&
      Array.isArray(lb.unknownHistoryHeroIds)
    ) {
      legacyBaseline = {
        migratedAt: lb.migratedAt,
        source: lb.source,
        notePt: lb.notePt,
        unknownHistoryHeroIds: lb.unknownHistoryHeroIds.filter(
          (id): id is string => typeof id === "string",
        ),
      };
    }
  }
  const ledger: JourneyResourceLedgerEntry[] = [];
  if (Array.isArray(r.ledger)) {
    for (const item of r.ledger) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const entry = item as Partial<JourneyResourceLedgerEntry>;
      if (
        typeof entry.key === "string" &&
        typeof entry.atSeconds === "number" &&
        Number.isFinite(entry.atSeconds) &&
        VALID_LEDGER_KINDS.has(entry.kind as JourneyResourceLedgerEntry["kind"]) &&
        typeof entry.summaryPt === "string"
      ) {
        ledger.push({
          key: entry.key,
          atSeconds: Math.max(0, Math.floor(entry.atSeconds)),
          kind: entry.kind!,
          summaryPt: entry.summaryPt,
        });
      }
    }
  }
  return {
    actionSeq,
    settledKeys,
    recentCasts: recentCasts.slice(-MAX_RECENT_CASTS),
    prepByHero,
    ...(legacyBaseline ? { legacyBaseline } : {}),
    ledger: ledger.slice(-MAX_LEDGER_ENTRIES),
  };
}

/**
 * Extrai o snapshot canônico de `HeroVitals` de um combatente no encerramento do combate:
 * - Reaproveita `extractHeroVitals` do motor existente (sem duplicar lógica).
 * - Encerra Fúria bárbara pendente ao fim do combate (removendo `rageHpBonus` e aplicando `fatigued` SRD 3.5).
 * - Persiste `maxHpSnapshot` SEMPRE como teto BASE não-buffado (`summarizeBuild(heroBuild).hp`).
 * - Preserva mudanças legítimas de nível (novo `maxHpSnapshot`) SEM cura gratuita (`currentHp` permanece fiel).
 * - Diferencia condições persistentes (incluindo `dead`/`dying`/`stable`) de estados posicionais exclusivos do combate.
 */
export function extractCanonicalStoryHeroVitals(
  combatant: Combatant,
  heroBuild: CharacterBuild,
  nowIso: string,
  previousVitals?: HeroVitals | null,
): HeroVitals {
  const settledUnit = structuredClone(combatant);

  // Fúria (Barbarian Rage) encerra ao término do encontro: remove bônus temporário de PV/CON e aplica fadiga.
  if (hasCondition(settledUnit, "raging") || (settledUnit.rageHpBonus ?? 0) > 0) {
    const rageBonus = Math.max(0, Math.floor(settledUnit.rageHpBonus ?? 0));
    settledUnit.conditions = settledUnit.conditions.filter((c) => c !== "raging");
    settledUnit.rageRounds = 0;
    settledUnit.rageHpBonus = 0;
    if (rageBonus > 0) {
      settledUnit.maxHp = Math.max(1, settledUnit.maxHp - rageBonus);
      settledUnit.hp -= rageBonus;
    }
    if (settledUnit.hp > -10 && !settledUnit.conditions.includes("fatigued")) {
      settledUnit.conditions.push("fatigued");
    }
    syncVitalConditions(settledUnit);
  }

  const extracted = extractHeroVitals(settledUnit, nowIso, previousVitals);
  const baseMaxHp = computeUnbuffedBaseMaxHp(heroBuild);

  // Remove condições estritamente posicionais de combate (ex.: `prone` derrubado em luta),
  // mantendo todas as condições persistentes reais (incluindo `dead`, `dying`, `stable`, `fatigued`, etc.).
  const persistentConditions = extracted.conditions.filter((c) =>
    STORY_PERSISTENT_OUT_OF_COMBAT_CONDITIONS.has(c),
  );
  if (settledUnit.hp <= -10 || hasCondition(settledUnit, "dead")) {
    if (!persistentConditions.includes("dead")) {
      persistentConditions.push("dead");
    }
  } else if (settledUnit.hp < 0) {
    if (!persistentConditions.includes("stable") && !persistentConditions.includes("dying")) {
      persistentConditions.push("dying");
    }
    if (!persistentConditions.includes("unconscious")) {
      persistentConditions.push("unconscious");
    }
  } else if (settledUnit.hp === 0 && !persistentConditions.includes("disabled")) {
    persistentConditions.push("disabled");
  }

  const maxAllowedHp =
    baseMaxHp +
    bonusHpFromActiveEffects(extracted.activeEffects) +
    bonusHpFromTransformation(extracted.activeTransformation);

  return {
    ...extracted,
    currentHp: Math.min(maxAllowedHp, Math.max(-99, Math.floor(settledUnit.hp))),
    maxHpSnapshot: baseMaxHp,
    conditions: [...new Set(persistentConditions)],
    updatedAt: nowIso,
  };
}

/**
 * Aplica `HeroVitals` canônicos a um combatente recém-construído para o Modo História.
 * - Reaproveita `applyHeroVitalsToCombatant` do motor existente.
 * - Preserva PV bônus de efeitos ativos sobreviventes (ex.: `sizeGrowthSnapshot.bonusHpGranted`)
 *   sem jamais salvar `maxHp` buffado como base.
 * - DMM usa somente a seleção da ficha do contexto contínuo e o contador diário restaurado.
 *   Chamadas sem versão contínua preservam o bloqueio legado.
 */
export function applyStoryHeroVitalsToCombatant(
  combatant: Combatant,
  vitals: HeroVitals | null | undefined,
  options?: { journeyResourcesVersion?: JourneyResourcesVersion },
): void {
  const continuous = options?.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION;

  if (!continuous) {
    // Política legada para chamadas diretas sem journeyResourcesVersion:
    // mantém bloqueio de recursos diários e metamagia convencional para compatibilidade retroativa.
    combatant.turnUndeadRemaining = undefined;
    combatant.greaterTurningRemaining = undefined;
    combatant.clericCureConversionEnabled = false;
    combatant.divineMetamagicFeatId = undefined;
    for (const entry of combatant.preparedEntries ?? []) {
      if (!entry.preparedMetamagic) continue;
      if (entry.executable && combatant.spellcasting === "prepared") {
        const charge = combatant.spells.find((spell) => spell.id === entry.spellId);
        if (charge) charge.remaining = Math.max(0, charge.remaining - 1);
      }
      entry.executable = false;
    }
  }

  if (!vitals) return;

  // Se houver bônus de PV de efeito ativo sobrevivente (ex.: Força dos Justos ainda dentro da duração),
  // inclui no teto efetivo antes do clamp de `applyHeroVitalsToCombatant`.
  const activeBonusHp = bonusHpFromActiveEffects(vitals.activeEffects, false); // P6 é hidratada no motor compartilhado.
  if (activeBonusHp > 0) {
    combatant.maxHp += activeBonusHp;
  }

  applyHeroVitalsToCombatant(combatant, vitals);

  // Vitals legados não podem restaurar recursos bloqueados pela política.
  if (!continuous) {
    combatant.turnUndeadRemaining = undefined;
    combatant.greaterTurningRemaining = undefined;
    combatant.divineMetamagicFeatId = undefined;
  }
  // Não remove a condição dead em uma hidratação de vitais.
  if (vitals.currentHp <= -10 || vitals.conditions.includes("dead")) {
    combatant.hp = Math.min(-10, vitals.currentHp);
    combatant.conditions = ["dead"];
  }
}

/**
 * Saves contínuos anteriores a esta correção removiam apenas o identificador
 * de DMM. Reconstitui a seleção da ficha congelada deste combate, sem
 * reconstruir conjurador, slots, efeitos, RNG, turno ou tentativas.
 * Se o contador antigo não for demonstrável, permanece bloqueado.
 */
export function restoreStoryCombatDivineMetamagic(
  combat: CombatState | null | undefined,
  partySnapshot: readonly CharacterBuild[],
  version: JourneyResourcesVersion | undefined,
): CombatState | null | undefined {
  if (!combat || combat.status !== "active" || version !== JOURNEY_RESOURCES_VERSION) return combat;
  let changed = false;
  const combatants = combat.combatants.map(actor => {
    if (actor.team !== "party" || actor.companionMeta) return actor;
    const build = partySnapshot.find(hero => hero.id === actor.id);
    const feat = build?.divineMetamagicFeatId;
    if (!build || (feat !== "persistent-spell" && feat !== "extend-spell") ||
        !build.feats.includes("divine-metamagic") || !build.feats.includes(feat) ||
        !actor.feats.includes("divine-metamagic") || !actor.feats.includes(feat) ||
        (feat === "persistent-spell" && (!actor.feats.includes("extend-spell") || !build.feats.includes("extend-spell"))) ||
        (actor.ownerId !== undefined && actor.ownerId !== build.ownerId) ||
        !actor.casterProgressions?.some(p => p.caster === "divine" && p.casting === "prepared") ||
        !Number.isSafeInteger(actor.turnUndeadMax) || !Number.isSafeInteger(actor.turnUndeadSpent) ||
        !Number.isSafeInteger(actor.turnUndeadRemaining) ||
        actor.turnUndeadMax! < 0 || actor.turnUndeadSpent! < 0 ||
        actor.turnUndeadRemaining !== Math.max(0, actor.turnUndeadMax! - actor.turnUndeadSpent!)) return actor;
    if (actor.divineMetamagicFeatId !== undefined) return actor;
    changed = true;
    return {...actor, divineMetamagicFeatId: feat};
  });
  return changed ? {...combat, combatants} : combat;
}

const INCAPACITATING_OUT_OF_COMBAT_CONDITIONS: ReadonlySet<Condition> = new Set<Condition>([
  "dead",
  "dying",
  "stable",
  "unconscious",
  "paralyzed",
  "petrified",
  "stunned",
  "helpless",
  "sleeping",
]);

/**
 * Valida se um herói está vivo, consciente e capaz de executar ações ativas fora de combate
 * (vigília, teste de perícia em evento noturno, Cuidados Prolongados, escolha de acampamento).
 * Mortos (<= -10 / `dead`), moribundos/estáveis/inconscientes (`<= 0` ou incapacitados) retornam `false`.
 */
export function canHeroActConsciously(
  hero: CharacterBuild,
  vitals: HeroVitals | null | undefined,
): boolean {
  const hp = vitals ? vitals.currentHp : computeUnbuffedBaseMaxHp(hero);
  if (hp <= 0) return false;
  if (!vitals) return true;
  for (const cond of vitals.conditions) {
    if (INCAPACITATING_OUT_OF_COMBAT_CONDITIONS.has(cond)) return false;
  }
  return true;
}

/**
 * Aplica dano canônico fora de combate (ex.: perigo ambiental em acampamento) sem truncar em -9:
 * - Jamais ressuscita ou eleva PV de um herói já morto (`<= -10` / `dead`).
 * - Absorve PV temporários por fonte antes de atingir PV reais.
 * - Aplica morte real em `<= -10`, moribundo/inconsciente em `-1..-9` e desabilitado em `0` via `syncVitalConditions`.
 * - Mantém `maxHpSnapshot` como teto base não-buffado.
 */
export function applyCanonicalOutOfCombatDamageToHeroVitals(
  hero: CharacterBuild,
  previousVitals: HeroVitals | null | undefined,
  damage: number,
  nowIso: string,
  options?: { journeyResourcesVersion?: JourneyResourcesVersion },
): { vitals: HeroVitals; damageApplied: number } {
  const baseMax = computeUnbuffedBaseMaxHp(hero);
  const dmg = Math.max(0, Math.floor(damage));
  const alreadyDead = Boolean(
    previousVitals &&
      (previousVitals.currentHp <= -10 || previousVitals.conditions.includes("dead")),
  );
  if (alreadyDead) {
    const deadHp = Math.min(-10, previousVitals!.currentHp);
    const deadConds = previousVitals!.conditions.includes("dead")
      ? [...previousVitals!.conditions]
      : [...previousVitals!.conditions, "dead" as Condition];
    return {
      vitals: {
        ...previousVitals!,
        currentHp: deadHp,
        maxHpSnapshot: baseMax,
        conditions: deadConds,
        updatedAt: nowIso,
      },
      damageApplied: 0,
    };
  }

  const unit = combatantFromBuild(hero, { x: 0, y: 0 });
  applyStoryHeroVitalsToCombatant(unit, previousVitals, {
    journeyResourcesVersion: options?.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
  });

  const hpBefore = unit.hp;
  let remaining = dmg;
  if (remaining > 0) {
    remaining -= absorbTemporaryHp(unit, remaining);
  }
  if (remaining > 0) {
    unit.hp = unit.hp - remaining;
  }
  // Dano em personagem estável o torna novamente moribundo ou morto conforme D&D 3.5
  if (remaining > 0 && unit.hp < 0) {
    unit.conditions = unit.conditions.filter((c) => c !== "stable");
  }
  syncVitalConditions(unit);

  const extracted = extractCanonicalStoryHeroVitals(unit, hero, nowIso, previousVitals);
  return {
    vitals: extracted,
    damageApplied: Math.max(0, hpBefore - extracted.currentHp),
  };
}

/**
 * Consolida uma derrota real explicitamente aceita em combate noturno:
 * preserva mortes (`-10 / dead`), PV reais, slots, consumíveis gastos e relógio exato,
 * sem conceder XP/loot/descanso e sem ressurreição artificial a 1 PV.
 */
export function consolidateCombatDefeatResources(input: {
  save: CampaignSaveV1;
  combat: CombatState;
  combatKey: string;
  timestamp: string;
}): {
  party: CharacterBuild[];
  partyVitals: Record<string, HeroVitals>;
  journeyClock: JourneyClockState;
  journeyResources: JourneyResourcesState;
} {
  const { save, combat, combatKey, timestamp } = input;
  const combatSeconds = Math.max(1, Math.floor(combat.round || 1)) * EFFECT_ROUND_SECONDS;
  const baseClock = save.journeyClock ?? createInitialJourneyClock();
  const alreadySettled = baseClock.lastSettledCombatKey === combatKey;
  const nextClock = alreadySettled
    ? baseClock
    : advanceJourneyClock(baseClock, combatSeconds, {
        settledCombatKey: combatKey,
      });

  const baseResources = save.journeyResources ?? createInitialJourneyResources();
  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};
  const newRecentCasts: RecentSpellCastRecord[] = [];

  const nextParty = save.party.map((hero) => {
    const unit = combat.combatants.find(
      (c) => c.team === "party" && !c.companionMeta && !c.temporarySummon && c.id === hero.id,
    );
    if (!unit) return hero;
    const prevVitals = save.partyVitals?.[hero.id];
    const reconciled = reconcileCombatConsumablesOnBuild(
      hero,
      unit,
      prevVitals,
      combatKey,
    );
    const extracted = extractCanonicalStoryHeroVitals(
      unit,
      reconciled.build,
      timestamp,
      prevVitals,
    );
    extracted.consumableSyncCursor = reconciled.nextCursor;
    nextVitals[hero.id] = extracted;

    if (!alreadySettled) {
      newRecentCasts.push(
        ...collectNewlySpentCasts(unit, prevVitals, nextClock.elapsedSeconds),
      );
    }
    return reconciled.build;
  });

  const cutoff = Math.max(0, nextClock.elapsedSeconds - RECENT_CASTING_WINDOW_SECONDS * 2);
  let nextResources: JourneyResourcesState = {
    ...baseResources,
    prepByHero: clearAuthoritativePrepWindows(baseResources.prepByHero),
    recentCasts: [...baseResources.recentCasts, ...newRecentCasts]
      .filter((c) => c.castAtSeconds >= cutoff)
      .slice(-MAX_RECENT_CASTS),
  };

  if (!alreadySettled) {
    nextResources = appendLedgerEntry(nextResources, {
      key: `combat-defeat:${combatKey}`,
      atSeconds: nextClock.elapsedSeconds,
      kind: "combat-settle",
      summaryPt: `Derrota em combate noturno consolidada (${combat.round} ${combat.round === 1 ? "rodada" : "rodadas"}, +${combatSeconds}s): baixas e gastos preservados.`,
    });
  }

  return {
    party: nextParty,
    partyVitals: nextVitals,
    journeyClock: nextClock,
    journeyResources: nextResources,
  };
}

/**
 * Verifica se o grupo tem ao menos um herói consciente capaz de iniciar um combate.
 * No modo contínuo (`journeyResourcesVersion === 1`), um grupo totalmente caído ou morto
 * NÃO recebe ressurreição artificial a 1 PV.
 */
export function assertPartyCanEnterEncounter(
  party: readonly CharacterBuild[],
  partyVitals?: Record<string, HeroVitals>,
): { ok: true } | { ok: false; reason: string; allDead: boolean } {
  if (party.length === 0) {
    return {
      ok: false,
      reason: "Selecione ao menos um personagem para iniciar o encontro.",
      allDead: false,
    };
  }
  let anyConscious = false;
  let allDead = true;
  for (const hero of party) {
    const vitals = partyVitals?.[hero.id];
    const hp = vitals ? vitals.currentHp : computeUnbuffedBaseMaxHp(hero);
    const dead = Boolean(vitals && (vitals.currentHp <= -10 || vitals.conditions.includes("dead")));
    const incapacitated = Boolean(
      vitals &&
        (vitals.conditions.includes("unconscious") ||
          vitals.conditions.includes("dying") ||
          vitals.conditions.includes("stable") ||
          vitals.conditions.includes("paralyzed") ||
          vitals.conditions.includes("petrified")),
    );
    if (!dead) allDead = false;
    if (hp > 0 && !dead && !incapacitated) {
      anyConscious = true;
    }
  }
  if (anyConscious) return { ok: true };
  return {
    ok: false,
    allDead,
    reason: allDead
      ? "Todo o grupo está morto. Não é possível iniciar combate sem recuperação ou recarregar um ponto anterior."
      : "Nenhum herói está consciente para iniciar o combate. Cure, estabilize ou acampe em local seguro antes de avançar.",
  };
}

function collectNewlySpentCasts(
  combatant: Combatant,
  previousVitals: HeroVitals | undefined,
  castAtSeconds: number,
): RecentSpellCastRecord[] {
  const records: RecentSpellCastRecord[] = [];
  const prevSpent = new Set(previousVitals?.spentPreparedEntryIds ?? []);
  for (const entry of combatant.preparedEntries ?? []) {
    if (entry.spent && !prevSpent.has(entry.entryId)) {
      records.push({
        heroId: combatant.id,
        castAtSeconds,
        circle: entry.circle,
        progressionId: entry.progressionId,
        entryId: entry.entryId,
        spellId: entry.spellId,
      });
    }
  }
  if (combatant.spellcasting === "spontaneous" && combatant.spellSlots.length > 0) {
    for (const slot of combatant.spellSlots) {
      if (slot.max <= 0) continue;
      const spentNow = Math.max(0, slot.max - slot.remaining);
      const prev = previousVitals?.spentSpontaneousSlots?.[String(slot.level)] ?? 0;
      const delta = Math.max(0, spentNow - prev);
      for (let i = 0; i < delta; i += 1) {
        records.push({
          heroId: combatant.id,
          castAtSeconds,
          circle: slot.level,
        });
      }
    }
  }
  return records;
}

export function appendLedgerEntry(
  resources: JourneyResourcesState,
  entry: JourneyResourceLedgerEntry,
): JourneyResourcesState {
  if (resources.settledKeys.includes(entry.key)) {
    return resources;
  }
  return {
    ...resources,
    actionSeq: resources.actionSeq + 1,
    settledKeys: [...resources.settledKeys, entry.key].slice(-MAX_SETTLED_KEYS),
    ledger: [...resources.ledger, entry].slice(-MAX_LEDGER_ENTRIES),
  };
}

/**
 * Consolida atomicamente vitais, slots, recursos diários, efeitos ativos, consumíveis gastos
 * (inclusive `usedItemInstances` de varinhas/pergaminhos/poções) e o relógio de jogo ao
 * encerrar um encontro vitorioso (caminhos `journey.ts:updateJourneyCombat` e
 * `storage.ts:recordChapterVictory`).
 *
 * Estritamente idempotente via `combatKey` + `consumableSyncCursor`.
 */
export function consolidateCombatVictoryResources(input: {
  save: CampaignSaveV1;
  combat: CombatState;
  rewardedParty: CharacterBuild[];
  combatKey: string;
  timestamp: string;
}): {
  party: CharacterBuild[];
  partyVitals: Record<string, HeroVitals>;
  journeyClock: JourneyClockState;
  journeyResources: JourneyResourcesState;
} {
  const { save, combat, rewardedParty, combatKey, timestamp } = input;
  const combatSeconds = Math.max(1, Math.floor(combat.round || 1)) * EFFECT_ROUND_SECONDS;
  const baseClock = save.journeyClock ?? createInitialJourneyClock();
  const alreadySettled = baseClock.lastSettledCombatKey === combatKey;
  const nextClock = alreadySettled
    ? baseClock
    : advanceJourneyClock(baseClock, combatSeconds, {
        settledCombatKey: combatKey,
      });

  const baseResources = save.journeyResources ?? createInitialJourneyResources();
  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};
  const newRecentCasts: RecentSpellCastRecord[] = [];

  const nextParty = rewardedParty.map((hero) => {
    const unit = combat.combatants.find(
      (c) => c.team === "party" && !c.companionMeta && !c.temporarySummon && c.id === hero.id,
    );
    if (!unit) {
      // Herói fora do combate atual (ex.: reserva em Co-op): preserva seus vitais intactos.
      return hero;
    }
    const prevVitals = save.partyVitals?.[hero.id];
    const reconciled = reconcileCombatConsumablesOnBuild(
      hero,
      unit,
      prevVitals,
      combatKey,
    );
    const extracted = extractCanonicalStoryHeroVitals(
      unit,
      reconciled.build,
      timestamp,
      prevVitals,
    );
    extracted.consumableSyncCursor = reconciled.nextCursor;
    nextVitals[hero.id] = extracted;

    if (!alreadySettled) {
      newRecentCasts.push(
        ...collectNewlySpentCasts(unit, prevVitals, nextClock.elapsedSeconds),
      );
    }
    return reconciled.build;
  });

  const cutoff = Math.max(0, nextClock.elapsedSeconds - RECENT_CASTING_WINDOW_SECONDS * 2);
  let nextResources: JourneyResourcesState = {
    ...baseResources,
    prepByHero: clearAuthoritativePrepWindows(baseResources.prepByHero),
    recentCasts: [...baseResources.recentCasts, ...newRecentCasts]
      .filter((c) => c.castAtSeconds >= cutoff)
      .slice(-MAX_RECENT_CASTS),
  };

  if (!alreadySettled) {
    const woundedSummary = nextParty
      .map((hero) => {
        const v = nextVitals[hero.id];
        if (!v) return null;
        return `${hero.name} ${v.currentHp}/${v.maxHpSnapshot ?? computeUnbuffedBaseMaxHp(hero)} PV`;
      })
      .filter(Boolean)
      .join(", ");
    nextResources = appendLedgerEntry(nextResources, {
      key: `combat:${combatKey}`,
      atSeconds: nextClock.elapsedSeconds,
      kind: "combat-settle",
      summaryPt: `Combate concluído (${combat.round} ${combat.round === 1 ? "rodada" : "rodadas"}, +${combatSeconds}s): ${woundedSummary || "grupo consolidado"}.`,
    });
  }

  return {
    party: nextParty,
    partyVitals: nextVitals,
    journeyClock: nextClock,
    journeyResources: nextResources,
  };
}

/**
 * Avança o relógio narrativo fora de combate (deslocamento, busca, preparação ou descanso parcial)
 * e atualiza a duração de todos os `activeEffects` e `activeTransformation` em `partyVitals`,
 * jamais usando relógio real de parede.
 */
export function advanceJourneyGameTime(
  save: CampaignSaveV1,
  deltaSeconds: number,
  timestamp: string,
  options?: {
    ledgerKey?: string;
    ledgerKind?: JourneyResourceLedgerEntry["kind"];
    summaryPt?: string;
  },
): CampaignSaveV1 {
  const delta = Math.max(0, Math.floor(deltaSeconds));
  const baseResources = save.journeyResources ?? createInitialJourneyResources();
  if (options?.ledgerKey && baseResources.settledKeys.includes(options.ledgerKey)) {
    return save;
  }
  if (delta <= 0) return save;

  const nextClock = advanceJourneyClock(save.journeyClock, delta);
  const sacrificeCommandId = options?.ledgerKey ?? `journey-clock:${save.revision}:${save.journeyClock?.elapsedSeconds ?? 0}:${delta}`;
  const sacrifice = settleStoryJourneySacrifice(save, delta, timestamp, sacrificeCommandId);
  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};

  for (const hero of save.party) {
    const existing = nextVitals[hero.id];
    if (!existing) continue;
    nextVitals[hero.id] = sacrifice?.vitals[hero.id] ?? advanceHeroVitalsGameTime(existing, delta, timestamp, {
      heroLevel: hero.level,
    });
    nextVitals[hero.id]!.maxHpSnapshot = computeUnbuffedBaseMaxHp(hero);
  }

  const closesPrepWindows =
    (options?.ledgerKind ?? "travel") === "travel" || options?.ledgerKind === "rest";
  const adjustedResources = closesPrepWindows
    ? {
        ...baseResources,
        prepByHero: clearAuthoritativePrepWindows(baseResources.prepByHero),
      }
    : baseResources;
  const resourcesWithSacrifice = (sacrifice?.events ?? []).reduce(
    (state, event) => appendLedgerEntry(state, { ...event, kind: "out-of-combat" }),
    adjustedResources,
  );
  const nextResources = options?.ledgerKey || sacrifice
    ? appendLedgerEntry(resourcesWithSacrifice, {
        key: sacrificeCommandId,
        atSeconds: nextClock.elapsedSeconds,
        kind: options?.ledgerKind ?? "travel",
        summaryPt: options?.summaryPt ?? `Tempo avançado em ${Math.floor(delta / 60)} min.`,
      })
    : resourcesWithSacrifice;

  return {
    ...save,
    journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    journeyClock: nextClock,
    journeyResources: nextResources,
    ...(Object.keys(nextVitals).length > 0 ? { partyVitals: nextVitals } : {}),
    revision: save.revision + 1,
    updatedAt: timestamp,
  };
}

/**
 * Migra um save legado (sem `journeyResourcesVersion`) para o contrato de jornada contínua v1
 * usando exclusivamente a última evidência autoritativa disponível, sem inventar gastos
 * históricos ausentes e sem alterar combates ativos, RNG ou recompensas já liquidadas.
 *
 * Estritamente idempotente: chamar novamente retorna o mesmo save sem duplicar nada.
 */
export function migrateLegacySaveToJourneyResources(
  save: CampaignSaveV1,
  timestamp?: string,
): CampaignSaveV1 {
  if (save.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION) {
    return save;
  }
  const ts = timestamp ?? new Date().toISOString();
  const clock = save.journeyClock ?? createInitialJourneyClock();
  const baseResources = save.journeyResources ?? createInitialJourneyResources();
  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};
  const unknownHistoryHeroIds: string[] = [];
  let source: JourneyLegacyBaseline["source"] = "fresh-baseline";

  if (save.activeCombat && save.activeCombat.status !== "active") {
    source = "active-combat";
    for (const hero of save.party) {
      const unit = save.activeCombat.combatants.find(
        (c) => c.team === "party" && !c.companionMeta && !c.temporarySummon && c.id === hero.id,
      );
      if (unit && !nextVitals[hero.id]) {
        nextVitals[hero.id] = extractCanonicalStoryHeroVitals(unit, hero, ts, nextVitals[hero.id]);
      } else if (!nextVitals[hero.id]) {
        nextVitals[hero.id] = initialHeroVitals(hero, ts);
        unknownHistoryHeroIds.push(hero.id);
      }
    }
  } else if (save.activeCombat?.status === "active") {
    // Em combate ativo, preserva o estado exato em andamento sem tocar RNG/turnos/holds;
    // vitais serão consolidados normalmente quando a luta terminar.
    source = "active-combat";
    for (const hero of save.party) {
      if (!nextVitals[hero.id]) {
        unknownHistoryHeroIds.push(hero.id);
      }
    }
  } else {
    const hadAnyVitals = Object.keys(nextVitals).length > 0;
    source = hadAnyVitals ? "party-vitals" : "fresh-baseline";
    for (const hero of save.party) {
      if (!nextVitals[hero.id]) {
        nextVitals[hero.id] = initialHeroVitals(hero, ts);
        unknownHistoryHeroIds.push(hero.id);
      } else {
        nextVitals[hero.id]!.maxHpSnapshot = computeUnbuffedBaseMaxHp(hero);
      }
    }
  }

  const notePt =
    unknownHistoryHeroIds.length > 0
      ? "Save legado migrado pela última evidência autoritativa; gastos históricos ausentes não foram inventados."
      : "Save legado migrado preservando os vitais autoritativos existentes.";

  const nextResources: JourneyResourcesState = appendLedgerEntry(
    {
      ...baseResources,
      legacyBaseline: {
        migratedAt: ts,
        source,
        notePt,
        unknownHistoryHeroIds,
      },
    },
    {
      key: `legacy-migration:v${JOURNEY_RESOURCES_VERSION}`,
      atSeconds: clock.elapsedSeconds,
      kind: "legacy-migration",
      summaryPt: notePt,
    },
  );

  return {
    ...save,
    journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
    journeyClock: clock,
    journeyResources: nextResources,
    ...(Object.keys(nextVitals).length > 0 ? { partyVitals: nextVitals } : {}),
    revision: save.revision + 1,
    updatedAt: ts,
  };
}
