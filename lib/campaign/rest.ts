import {sanitizeWeaponAlignmentHpDelta} from "@/lib/rules/equipment-property-runtime/weapon-property-state";
import { resetArmorDailyChargesOnLegitimateRest } from "@/lib/rules/armor-dragonshape";
import { combatantFromBuild, findSkillLine, summarizeBuild } from "@/lib/game/build-character";
import { advanceHeroVitalsGameTime, initialHeroVitals } from "@/lib/game/gm-campaign/engine";
import { createRng, rollD20 } from "@/lib/rules/dice";
import type { Ability, CharacterBuild, HeroVitals } from "@/lib/rules/types";
import { restStoryCompanions } from "./companions";
import {
  advanceJourneyClock,
  appendLedgerEntry,
  applyStoryHeroVitalsToCombatant,
  buildClockFromElapsed,
  canHeroActConsciously,
  clearAuthoritativePrepWindows,
  computeUnbuffedBaseMaxHp,
  createInitialJourneyClock,
  createInitialJourneyResources,
  DEFAULT_DIVINE_PRAYER_MINUTE,
  formatJourneyClockPt,
  formatJourneyClockTime,
  JOURNEY_RESOURCES_VERSION,
  MINUTES_PER_DAY,
  RECENT_CASTING_WINDOW_SECONDS,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE,
  type HeroPrepWindowState,
  type JourneyClockState,
  type JourneyResourcesState,
} from "./journey-resources";
import type { CampaignSaveV1 } from "./types";
import {settleStoryJourneySacrifice,planStorySanctifiedExpiry,SANCTIFIED_CHRONOLOGY_ERROR} from "./sanctified-clock/story-host";

export type JourneyRestMode = "night-8h" | "bed-rest-24h";

export interface JourneyRestPlan {
  mode: JourneyRestMode;
  /** Número de turnos de vigília na noite (0 = todos dormem 8h; >=2 estende o acampamento para garantir 8h de sono efetivo a cada herói). */
  watchShiftCount?: number;
  /** Duração de cada turno de vigília em horas (padrão 2h). */
  watchShiftHours?: number;
  /** IDs explícitos dos heróis escalados em vigília (permite validar redução de sono se o acampamento não se estender). */
  watchHeroIds?: string[];
  /** ID do herói designado para Cuidados Prolongados (perícia Cura CD 15, dobra recuperação natural dos pacientes). */
  longTermCareHealerId?: string | null;
  /** Incluir 1 hora de preparo de magias / oração ao final do repouso (padrão true). */
  includeSpellPreparation?: boolean;
  /** Chave idempotente opcional (ex.: `camp:<id>:rest`) para impedir recarga duplicada em reload/retry. */
  ledgerKey?: string;
  /** Override determinístico opcional do d20 da perícia Cura (adapter preparado para ramo de rolagens interativas). */
  healRollD20Override?: number;
  /** Minutos já contabilizados no relógio antes de uma interrupção noturna (impede contar o tempo duas vezes ao retomar). */
  alreadyElapsedRestMinutes?: number;
  /** Relógio original do início do descanso antes da interrupção (para avaliar janelas diárias sem duplicidade). */
  restStartClock?: JourneyClockState;
}

export interface HeroRestPreview {
  heroId: string;
  name: string;
  level: number;
  hpBefore: number;
  hpAfter: number;
  maxHp: number;
  hpHealed: number;
  dead: boolean;
  blockedHealingReason?: string;
  abilityDamageRecovered: number;
  arcaneStatus?: string;
  divineStatus?: string;
  dailyResourcesRecharge: boolean;
  recentCastsRetainedCount: number;
}

export interface CompanionRestPreview {
  companionId: string;
  name: string;
  hpBefore: number;
  hpAfter: number;
  maxHp: number;
  dead: boolean;
}

export interface JourneyRestPreview {
  mode: JourneyRestMode;
  totalMinutes: number;
  sleepMinutesPerHero: number;
  prepMinutes: number;
  clockBefore: JourneyClockState;
  clockAfter: JourneyClockState;
  clockBeforeLabel: string;
  clockAfterLabel: string;
  longTermCareHealerName?: string;
  longTermCareDc: number;
  heroes: HeroRestPreview[];
  companions: CompanionRestPreview[];
  warnings: string[];
}

export interface JourneyRestOutcome {
  save: CampaignSaveV1;
  preview: JourneyRestPreview;
  longTermCareCheck?: {
    healerId: string;
    healerName: string;
    d20: number;
    bonus: number;
    total: number;
    dc: number;
    success: boolean;
  };
  summaryPt: string;
}

const ABILITIES: readonly Ability[] = ["str", "dex", "con", "int", "wis", "cha"];
const LONG_TERM_CARE_DC = 15;

/**
 * Calcula a duração total do acampamento em minutos para garantir 8h efetivas de sono
 * por herói considerando rodízio de vigília (SRD 3.5) + 1h opcional de preparo/oração.
 */
export function computeRestDurationMinutes(plan: JourneyRestPlan): {
  totalMinutes: number;
  sleepMinutesPerHero: number;
  prepMinutes: number;
} {
  const prepMinutes = plan.includeSpellPreparation === false ? 0 : 60;
  let plannedTotalMinutes: number;
  let sleepMinutes: number;
  if (plan.mode === "bed-rest-24h") {
    plannedTotalMinutes = 24 * 60;
    sleepMinutes = 24 * 60;
  } else {
    const shifts = Math.max(0, Math.floor(plan.watchShiftCount ?? 0));
    const shiftHours = Math.max(1, Math.min(4, Math.floor(plan.watchShiftHours ?? 2)));
    // Se há vigias em rodízio (ex.: 4 turnos de 2h), cada sentinela fica 2h acordada → 10h totais para 8h de sono efetivo.
    // Com 2 sentinelas em rodízio de 4h ou padrão 2h, acampamento se estende para acomodar 8h de sono efetivo.
    const extraWatchHours = shifts > 0 ? shiftHours : 0;
    sleepMinutes = 8 * 60;
    plannedTotalMinutes = (8 + extraWatchHours) * 60 + prepMinutes;
  }

  const alreadyElapsed = Math.max(0, Math.floor(plan.alreadyElapsedRestMinutes ?? 0));
  if (alreadyElapsed > 0) {
    // Retomada após interrupção: avança apenas o tempo restante + 1h de reagrupamento (SRD 3.5),
    // nunca somando novamente as horas já contabilizadas antes da interrupção.
    const remainingWithPenalty = Math.max(prepMinutes, plannedTotalMinutes - alreadyElapsed) + 60;
    const totalMinutes = Math.min(plannedTotalMinutes, remainingWithPenalty);
    return {
      totalMinutes,
      sleepMinutesPerHero: sleepMinutes,
      prepMinutes: plan.mode === "bed-rest-24h" ? 0 : prepMinutes,
    };
  }

  return {
    totalMinutes: plannedTotalMinutes,
    sleepMinutesPerHero: sleepMinutes,
    prepMinutes: plan.mode === "bed-rest-24h" ? 0 : prepMinutes,
  };
}

function classifyHeroCasting(hero: CharacterBuild): {
  hasArcane: boolean;
  hasDivine: boolean;
  hasPrepared: boolean;
  hasSpontaneous: boolean;
} {
  const unit = combatantFromBuild(hero, { x: 0, y: 0 });
  const progs = unit.casterProgressions ?? [];
  if (progs.length > 0) {
    return {
      hasArcane: progs.some((p) => p.caster === "arcane"),
      hasDivine: progs.some((p) => p.caster === "divine"),
      hasPrepared: progs.some((p) => p.casting === "prepared"),
      hasSpontaneous: progs.some((p) => p.casting === "spontaneous"),
    };
  }
  const isArcane = unit.spellcasting !== "none" && ["wizard", "sorcerer", "bard"].includes(hero.classId);
  const isDivine = unit.spellcasting !== "none" && ["cleric", "druid", "paladin", "ranger"].includes(hero.classId);
  return {
    hasArcane: isArcane,
    hasDivine: isDivine,
    hasPrepared: unit.spellcasting === "prepared",
    hasSpontaneous: unit.spellcasting === "spontaneous",
  };
}

/**
 * Verifica se o intervalo `[before, after]` atravessou a hora diária de oração/meditação
 * do conjurador divino (padrão 06:00 Alvorada) em um dia ainda não utilizado para recarga.
 */
export function crossedDivinePrayerWindow(
  before: JourneyClockState,
  after: JourneyClockState,
  prayerMinuteOfDay: number,
  lastDivinePrepDay: number | undefined,
): { crossed: boolean; prepDay: number; prayerTimeLabel: string } {
  const targetMin =
    ((Math.floor(prayerMinuteOfDay) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const beforeAbsMin = (before.day - 1) * MINUTES_PER_DAY + before.minuteOfDay;
  const afterAbsMin = (after.day - 1) * MINUTES_PER_DAY + after.minuteOfDay;
  const prayerTimeLabel = formatJourneyClockTime(targetMin);

  if (afterAbsMin <= beforeAbsMin) {
    return { crossed: false, prepDay: after.day, prayerTimeLabel };
  }

  for (let day = before.day; day <= after.day; day += 1) {
    const windowAbsMin = (day - 1) * MINUTES_PER_DAY + targetMin;
    if (windowAbsMin >= beforeAbsMin && windowAbsMin <= afterAbsMin) {
      if (lastDivinePrepDay === undefined || day > lastDivinePrepDay) {
        return { crossed: true, prepDay: day, prayerTimeLabel };
      }
    }
  }
  return { crossed: false, prepDay: after.day, prayerTimeLabel };
}

function heroNaturalHealAmount(
  hero: CharacterBuild,
  vitals: HeroVitals,
  mode: JourneyRestMode,
  longTermCareApplied: boolean,
  isLongTermCareProvider = false,
): { hpHealed: number; blockedReason?: string; abilityHealPerStat: number } {
  const dead = vitals.currentHp <= -10 || vitals.conditions.includes("dead");
  if (dead) {
    return {
      hpHealed: 0,
      blockedReason: "Herói morto não recupera PV com descanso.",
      abilityHealPerStat: 0,
    };
  }
  if (vitals.currentHp < 0 && vitals.conditions.includes("dying")) {
    return {
      hpHealed: 0,
      blockedReason: "Herói moribundo precisa ser estabilizado antes de recuperar PV.",
      abilityHealPerStat: 0,
    };
  }
  if (vitals.currentHp < 0 && !longTermCareApplied) {
    return {
      hpHealed: 0,
      blockedReason: "Herói estável com PV negativos requer cura mágica ou Cuidados Prolongados (Cura CD 15).",
      abilityHealPerStat: 0,
    };
  }
  if (isLongTermCareProvider) {
    // SRD 3.5: prestar Cuidados Prolongados é atividade leve — o curandeiro não pode
    // cuidar de si mesmo nem dormir 8h simultaneamente na mesma noite de 8h;
    // em repouso de 24h, consegue dormir 8h normais (1 PV/nv), nunca repouso completo (2 PV/nv).
    if (mode === "night-8h") {
      return {
        hpHealed: 0,
        blockedReason: "Prestando Cuidados Prolongados durante a noite (atividade leve, sem sono simultâneo de 8h).",
        abilityHealPerStat: 0,
      };
    }
    const level = Math.max(1, Math.floor(hero.level));
    return {
      hpHealed: level,
      abilityHealPerStat: 1,
    };
  }
  const basePerLevel = mode === "bed-rest-24h" ? 2 : 1;
  const mult = longTermCareApplied ? 2 : 1;
  const level = Math.max(1, Math.floor(hero.level));
  return {
    hpHealed: level * basePerLevel * mult,
    abilityHealPerStat: basePerLevel * mult,
  };
}

function evaluateHeroSpellRecharge(input: {
  hero: CharacterBuild;
  vitals: HeroVitals;
  clockBefore: JourneyClockState;
  clockAfter: JourneyClockState;
  sleepMinutesPerHero: number;
  prepMinutes: number;
  mode: JourneyRestMode;
  resources: JourneyResourcesState;
}): {
  arcaneRecharges: boolean;
  divineRecharges: boolean;
  divinePrepDay?: number;
  dailyResourcesRecharge: boolean;
  retainedSpentEntryIds: string[];
  retainedSpontaneousByCircle: Record<string, number>;
  arcaneStatus?: string;
  divineStatus?: string;
} {
  const { hero, vitals, clockBefore, clockAfter, sleepMinutesPerHero, prepMinutes, mode, resources } =
    input;
  const dead = vitals.currentHp <= -10 || vitals.conditions.includes("dead");
  const casting = classifyHeroCasting(hero);
  const prepState: HeroPrepWindowState = resources.prepByHero[hero.id] ?? {};
  const recentWindowStart = clockAfter.elapsedSeconds - RECENT_CASTING_WINDOW_SECONDS;
  const recentForHero = resources.recentCasts.filter(
    (c) => c.heroId === hero.id && c.castAtSeconds > recentWindowStart && c.castAtSeconds <= clockAfter.elapsedSeconds,
  );

  if (dead) {
    return {
      arcaneRecharges: false,
      divineRecharges: false,
      dailyResourcesRecharge: false,
      retainedSpentEntryIds: [...(vitals.spentPreparedEntryIds ?? [])],
      retainedSpontaneousByCircle: { ...(vitals.spentSpontaneousSlots ?? {}) },
      ...(casting.hasArcane ? { arcaneStatus: "Morto (sem preparo)" } : {}),
      ...(casting.hasDivine ? { divineStatus: "Morto (sem oração)" } : {}),
    };
  }

  let arcaneRecharges = false;
  let arcaneStatus: string | undefined;
  if (casting.hasArcane) {
    const enoughSleep = sleepMinutesPerHero >= 8 * 60;
    const enoughPrep = mode === "bed-rest-24h" || prepMinutes >= 15;
    const sinceLastArcane =
      prepState.lastArcanePrepAtSeconds !== undefined
        ? clockAfter.elapsedSeconds - prepState.lastArcanePrepAtSeconds
        : Infinity;
    if (!enoughSleep) {
      arcaneStatus = "Requer 8h ininterruptas de sono";
    } else if (!enoughPrep) {
      arcaneStatus = "Requer preparo/concentração após o sono";
    } else if (sinceLastArcane < 8 * SECONDS_PER_HOUR) {
      arcaneStatus = "Já recarregou recentemente neste ciclo";
    } else {
      arcaneRecharges = true;
      arcaneStatus =
        recentForHero.length > 0
          ? `Recarrega (${recentForHero.length} ${recentForHero.length === 1 ? "magia recente retida" : "magias recentes retidas"} pela regra de 8h)`
          : "Recarrega após 8h de sono e preparo";
    }
  }

  let divineRecharges = false;
  let divinePrepDay: number | undefined;
  let divineStatus: string | undefined;
  if (casting.hasDivine) {
    const prayerMinute = prepState.divinePrayerMinuteOfDay ?? DEFAULT_DIVINE_PRAYER_MINUTE;
    const win = crossedDivinePrayerWindow(
      clockBefore,
      clockAfter,
      prayerMinute,
      prepState.lastDivinePrepDay,
    );
    const hasPrepTime = mode === "bed-rest-24h" || prepMinutes >= 60;
    if (!win.crossed) {
      divineStatus =
        prepState.lastDivinePrepDay !== undefined && prepState.lastDivinePrepDay >= clockAfter.day
          ? `Oração diária (${win.prayerTimeLabel}) já concluída no Dia ${clockAfter.day}`
          : `Aguarda janela diária de oração (${win.prayerTimeLabel})`;
    } else if (!hasPrepTime) {
      divineStatus = `Janela ${win.prayerTimeLabel} exige 1h de oração/meditação`;
    } else {
      divineRecharges = true;
      divinePrepDay = win.prepDay;
      divineStatus =
        recentForHero.length > 0
          ? `Oração ${win.prayerTimeLabel} recarrega (${recentForHero.length} retida(s) pela regra de 8h)`
          : `Oração diária (${win.prayerTimeLabel}) recarrega espaços divinos`;
    }
  }

  // Recursos diários de classe (Fúria, Expulsar, Forma Selvagem, Imposição de Mãos):
  // recarregam 1x por dia/época válida (8h de repouso efetivo + novo dia OU >= 16h desde última recarga diária).
  const dayAdvanced =
    prepState.lastDailyRechargeDay === undefined || clockAfter.day > prepState.lastDailyRechargeDay;
  const dailyResourcesRecharge =
    sleepMinutesPerHero >= 8 * 60 &&
    (dayAdvanced || mode === "bed-rest-24h") &&
    (prepState.lastDailyRechargeDay === undefined || clockAfter.day > prepState.lastDailyRechargeDay);

  // Calcula espaços retidos por Recent Casting Limit (8h) ou por progressão que não recarregou
  const unit = combatantFromBuild(hero, { x: 0, y: 0 });
  applyStoryHeroVitalsToCombatant(unit, vitals, {
    journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
  });

  const retainedSpentEntryIds: string[] = [];
  const recentEntryIds = new Set(recentForHero.map((r) => r.entryId).filter(Boolean));
  for (const entryId of vitals.spentPreparedEntryIds ?? []) {
    const entry = unit.preparedEntries?.find((e) => e.entryId === entryId);
    const prog = entry
      ? unit.casterProgressions?.find((p) => p.listId === entry.progressionId)
      : undefined;
    const isDivineEntry = prog ? prog.caster === "divine" : casting.hasDivine && !casting.hasArcane;
    const entryRecharged = isDivineEntry ? divineRecharges : arcaneRecharges;
    if (!entryRecharged || recentEntryIds.has(entryId)) {
      retainedSpentEntryIds.push(entryId);
    }
  }

  const retainedSpontaneousByCircle: Record<string, number> = {};
  if (vitals.spentSpontaneousSlots) {
    const spontRecharged = casting.hasArcane ? arcaneRecharges : divineRecharges;
    for (const [circleKey, spentCount] of Object.entries(vitals.spentSpontaneousSlots)) {
      if (spentCount <= 0) continue;
      if (!spontRecharged) {
        retainedSpontaneousByCircle[circleKey] = spentCount;
      } else {
        const recentAtCircle = recentForHero.filter(
          (r) => !r.entryId && String(r.circle) === circleKey,
        ).length;
        const retained = Math.min(spentCount, recentAtCircle);
        if (retained > 0) retainedSpontaneousByCircle[circleKey] = retained;
      }
    }
  }

  return {
    arcaneRecharges,
    divineRecharges,
    divinePrepDay,
    dailyResourcesRecharge,
    retainedSpentEntryIds,
    retainedSpontaneousByCircle,
    arcaneStatus,
    divineStatus,
  };
}

/**
 * Gera a prévia transparente e honesta do que acontecerá ao descansar segundo D&D 3.5:
 * duração total, horário final, cura natural por herói (ex.: Gunther 2 → 15/121),
 * recarga por classe/janela diária e alertas para feridos/mortos.
 */
export function previewJourneyRest(
  save: CampaignSaveV1,
  plan: JourneyRestPlan,
): JourneyRestPreview {
  const { totalMinutes, sleepMinutesPerHero, prepMinutes } = computeRestDurationMinutes(plan);
  const clockBefore = save.journeyClock ?? createInitialJourneyClock();
  const clockAfter = buildClockFromElapsed(
    clockBefore.elapsedSeconds + totalMinutes * SECONDS_PER_MINUTE,
    clockBefore.startMinuteOfDay,
    clockBefore.restEpoch + 1,
    clockBefore.lastSettledCombatKey,
  );
  const resources = save.journeyResources ?? createInitialJourneyResources();
  const rawHealer = plan.longTermCareHealerId
    ? save.party.find((h) => h.id === plan.longTermCareHealerId)
    : undefined;
  const healer =
    rawHealer && canHeroActConsciously(rawHealer, save.partyVitals?.[rawHealer.id])
      ? rawHealer
      : undefined;
  const windowClockBefore = plan.restStartClock ?? clockBefore;

  const warnings: string[] = [];
  const sacrificePlan=planStorySanctifiedExpiry(save,totalMinutes*SECONDS_PER_MINUTE);
  if(!sacrificePlan.ok||sacrificePlan.due.length)warnings.push("Armadura Luminosa Maior pode terminar durante este descanso. O sacrifício de FOR será aplicado sem recuperação retroativa; cronologias especiais requerem revisão.");

  const heroes: HeroRestPreview[] = save.party.map((hero) => {
    const baseMax = computeUnbuffedBaseMaxHp(hero);
    const vitals = save.partyVitals?.[hero.id] ?? initialHeroVitals(hero, save.updatedAt);
    const dead = vitals.currentHp <= -10 || vitals.conditions.includes("dead");
    const isCareProvider = Boolean(healer && healer.id === hero.id);
    const isUnextendedWatcher = Boolean(
      plan.mode === "night-8h" &&
        plan.watchHeroIds?.includes(hero.id) &&
        (plan.watchShiftCount ?? 0) === 0,
    );
    const effectiveSleepMinutes =
      isCareProvider && plan.mode === "night-8h"
        ? 0
        : isCareProvider && plan.mode === "bed-rest-24h"
          ? 8 * 60
          : isUnextendedWatcher
            ? Math.max(0, sleepMinutesPerHero - Math.max(1, Math.floor(plan.watchShiftHours ?? 2)) * 60)
            : sleepMinutesPerHero;
    const nat = heroNaturalHealAmount(hero, vitals, plan.mode, false, isCareProvider);
    const hpAfter = dead
      ? vitals.currentHp
      : Math.min(Math.max(1,baseMax+sanitizeWeaponAlignmentHpDelta(vitals.weaponAlignmentHpDelta)), vitals.currentHp + nat.hpHealed);
    const actualHeal = Math.max(0, hpAfter - vitals.currentHp);
    const recharge = evaluateHeroSpellRecharge({
      hero,
      vitals,
      clockBefore: windowClockBefore,
      clockAfter,
      sleepMinutesPerHero: effectiveSleepMinutes,
      prepMinutes,
      mode: plan.mode,
      resources,
    });

    if (dead) {
      warnings.push(`${hero.name} está morto e não será curado ou ressuscitado pelo descanso.`);
    } else if (vitals.currentHp < 0 && vitals.conditions.includes("dying")) {
      warnings.push(`${hero.name} está moribundo (${vitals.currentHp} PV): estabilize ou cure antes de descansar.`);
    }

    const damagedStats = Object.values(vitals.abilityDamage ?? {}).filter((v) => (v ?? 0) > 0).length;
    return {
      heroId: hero.id,
      name: hero.name,
      level: hero.level,
      hpBefore: vitals.currentHp,
      hpAfter,
      maxHp: Math.max(1,baseMax+sanitizeWeaponAlignmentHpDelta(vitals.weaponAlignmentHpDelta)),
      hpHealed: actualHeal,
      dead,
      ...(nat.blockedReason ? { blockedHealingReason: nat.blockedReason } : {}),
      abilityDamageRecovered: damagedStats > 0 ? nat.abilityHealPerStat : 0,
      ...(recharge.arcaneStatus ? { arcaneStatus: recharge.arcaneStatus } : {}),
      ...(recharge.divineStatus ? { divineStatus: recharge.divineStatus } : {}),
      dailyResourcesRecharge: recharge.dailyResourcesRecharge,
      recentCastsRetainedCount:
        recharge.retainedSpentEntryIds.length +
        Object.values(recharge.retainedSpontaneousByCircle).reduce((a, b) => a + b, 0),
    };
  });

  const restedComps =
    restStoryCompanions(
      save.companions,
      save.party,
      { mode: "natural-8h" },
      save.updatedAt,
    ) ?? [];
  const companions: CompanionRestPreview[] = (save.companions ?? [])
    .filter((c) => save.party.some((h) => h.id === c.ownerEntityId))
    .map((beforeComp) => {
      const afterComp = restedComps.find((c) => c.id === beforeComp.id) ?? beforeComp;
      const dead = beforeComp.status === "dead" || beforeComp.vitals.currentHp <= -10;
      const delta = afterComp.vitals.currentHp - beforeComp.vitals.currentHp;
      const hpAfter = dead
        ? beforeComp.vitals.currentHp
        : Math.min(
            afterComp.vitals.maxHp,
            beforeComp.vitals.currentHp + (plan.mode === "bed-rest-24h" ? delta * 2 : delta),
          );
      return {
        companionId: beforeComp.id,
        name: beforeComp.name,
        hpBefore: beforeComp.vitals.currentHp,
        hpAfter,
        maxHp: afterComp.vitals.maxHp,
        dead,
      };
    });

  return {
    mode: plan.mode,
    totalMinutes,
    sleepMinutesPerHero,
    prepMinutes,
    clockBefore,
    clockAfter,
    clockBeforeLabel: formatJourneyClockPt(clockBefore),
    clockAfterLabel: formatJourneyClockPt(clockAfter),
    ...(healer ? { longTermCareHealerName: healer.name } : {}),
    longTermCareDc: LONG_TERM_CARE_DC,
    heroes,
    companions,
    warnings,
  };
}

function deterministicRestSeed(save: CampaignSaveV1, key: string): number {
  let h = 0x811c9dc5;
  const token = `${save.campaignId}:${save.journeyClock?.elapsedSeconds ?? 0}:${key}`;
  for (let i = 0; i < token.length; i += 1) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ((h % 899999) + 100000) >>> 0;
}

/**
 * Avança apenas o tempo decorrido até uma interrupção noturna (ex.: emboscada à 3ª hora),
 * expirando efeitos conforme o tempo transcorrido SEM conceder cura natural de 8h nem
 * recarga de magias/recursos diários prematuramente.
 */
export function applyInterruptedRestElapsedTime(
  save: CampaignSaveV1,
  elapsedMinutesBeforeInterrupt: number,
  ledgerKey: string,
  timestamp?: string,
): CampaignSaveV1 {
  const ts = timestamp ?? new Date().toISOString();
  const baseResources = save.journeyResources ?? createInitialJourneyResources();
  if (baseResources.settledKeys.includes(ledgerKey)) {
    return save;
  }
  const deltaSec = Math.max(0, Math.floor(elapsedMinutesBeforeInterrupt) * SECONDS_PER_MINUTE);
  if (deltaSec <= 0) return save;

  const nextClock = advanceJourneyClock(save.journeyClock, deltaSec);
  const sacrifice = settleStoryJourneySacrifice(save,deltaSec,ts,ledgerKey);
  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};

  for (const hero of save.party) {
    const existing = nextVitals[hero.id];
    if (!existing) continue;
    // Interrupção antes das 8h: `isLongRest: false` -> não limpa fadiga de 8h, não cura PV naturais,
    // mas decrementa buffs finitos e cura dano não letal proporcional às horas inteiras transcorridas.
    const ticked = sacrifice?.vitals[hero.id] ?? advanceHeroVitalsGameTime(existing, deltaSec, ts, {
      isLongRest: false,
      clearTemporaryConditions: false,
      heroLevel: hero.level,
    });
    // Sono interrompido encerra concentração (SRD 3.5)
    if (ticked.activeEffects) {
      ticked.activeEffects = ticked.activeEffects.filter(
        (eff) => eff.durationKind !== "concentration",
      );
    }
    ticked.maxHpSnapshot = computeUnbuffedBaseMaxHp(hero);
    nextVitals[hero.id] = ticked;
  }

  const withSacrifice=(sacrifice?.events??[]).reduce(
    (state,event)=>appendLedgerEntry(state,{...event,kind:"out-of-combat"}),baseResources);
  const nextResources = appendLedgerEntry(
    {
      ...withSacrifice,
      prepByHero: clearAuthoritativePrepWindows(baseResources.prepByHero),
    },
    {
      key: ledgerKey,
      atSeconds: nextClock.elapsedSeconds,
      kind: "rest",
      summaryPt: `Descanso interrompido após ${Math.floor(deltaSec / 60)} min (sem recuperação prematura de PV ou magias).`,
    },
  );

  return {
    ...save,
    journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    journeyClock: nextClock,
    journeyResources: nextResources,
    ...(Object.keys(nextVitals).length > 0 ? { partyVitals: nextVitals } : {}),
    revision: save.revision + 1,
    updatedAt: ts,
  };
}

/**
 * Efetiva um descanso D&D 3.5 completo e legal de forma estritamente idempotente:
 * - Aplica cura natural exata (1 PV/nível por 8h; 2 PV/nível por 24h; ×2 com Cura CD 15).
 * - Preserva morte, dreno permanente de atributo, níveis negativos, maldições e condições não curáveis por sono.
 * - Tica durações de efeitos ativos e transformações em tempo exato de jogo (24h -> 16h após 8h).
 * - Recarrega arcanos (8h sono + preparo + Recent Casting Limit 8h), divinos (janela diária de oração
 *   1x/dia + Recent Casting Limit 8h) e recursos diários de classe 1x por época diária.
 * - Aplica cura natural D&D 3.5 aos companheiros vivos (sem ressuscitar mortos).
 */
export function applyCompletedJourneyRest(
  save: CampaignSaveV1,
  plan: JourneyRestPlan,
  timestamp?: string,
): JourneyRestOutcome {
  if (save.phase === "combat" && save.activeCombat?.status === "active") {
    throw new Error("Não é possível descansar durante um combate ativo.");
  }
  if (
    save.dynamicCamp?.phase === "event_combat" ||
    save.dynamicCamp?.nightCombat?.status === "active" ||
    save.dynamicCamp?.nightCombat?.status === "party_lost"
  ) {
    throw new Error("Não é possível concluir descanso durante um combate noturno.");
  }
  const ts = timestamp ?? new Date().toISOString();
  const baseResources = save.journeyResources ?? createInitialJourneyResources();
  const preview = previewJourneyRest(save, plan);

  if (plan.ledgerKey && baseResources.settledKeys.includes(plan.ledgerKey)) {
    return {
      save,
      preview,
      summaryPt: "Descanso já registrado anteriormente (idempotente).",
    };
  }

  const { totalMinutes, sleepMinutesPerHero, prepMinutes } = computeRestDurationMinutes(plan);
  const deltaSeconds = totalMinutes * SECONDS_PER_MINUTE;
  const clockBefore = save.journeyClock ?? createInitialJourneyClock();
  const sacrificePlan=planStorySanctifiedExpiry(save,deltaSeconds);
  if(!sacrificePlan.ok)throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
  // Simple uninterrupted 8h sleep only. A new injury sustained *during* sleep
  // has not had a whole night of recovery; only old ability damage can heal.
  // Watch schedules, care, 24h bed rest, resumed sleep and expiry during prayer
  // still require an explicit timeline; do not approximate them.
  const hasSacrifice=sacrificePlan.due.length>0;
  if(hasSacrifice&&(plan.mode!=="night-8h"||plan.longTermCareHealerId||
    (plan.watchShiftCount??0)>0||plan.watchHeroIds?.length||
    (plan.alreadyElapsedRestMinutes??0)>0||plan.restStartClock||
    sacrificePlan.due.some(d=>d.dueAfterSeconds<=0||d.dueAfterSeconds>8*3600)))throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
  const sacrificeCommandId=plan.ledgerKey??`rest:${clockBefore.elapsedSeconds}:${totalMinutes}:${clockBefore.restEpoch+1}`;
  const sacrifice=hasSacrifice?settleStoryJourneySacrifice(save,deltaSeconds,ts,sacrificeCommandId):null;
  if(hasSacrifice&&!sacrifice)throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
  // Concentration / sustained state is ended by sleep on a separate clock.
  // Until it has precise provenance, don't settle overlapping sacrifice timelines.
  if(hasSacrifice&&save.party.some(h=>save.partyVitals?.[h.id]?.activeEffects?.some(e=>
    e.durationKind==="concentration"||e.durationKind==="sustained")))throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
  const windowClockBefore = plan.restStartClock ?? clockBefore;
  const clockAfter = advanceJourneyClock(clockBefore, deltaSeconds, {
    bumpRestEpoch: true,
  });

  // Cuidados Prolongados (Heal DC 15 SRD 3.5) quando designado (somente curandeiro vivo e consciente)
  let longTermCareCheck: JourneyRestOutcome["longTermCareCheck"];
  const healer = plan.longTermCareHealerId
    ? save.party.find((h) => h.id === plan.longTermCareHealerId)
    : undefined;
  if (healer && canHeroActConsciously(healer, save.partyVitals?.[healer.id])) {
    const bonus = findSkillLine(summarizeBuild(healer).skills, "heal")?.total ?? 0;
    const d20 =
      typeof plan.healRollD20Override === "number"
        ? Math.max(1, Math.min(20, Math.floor(plan.healRollD20Override)))
        : rollD20(createRng(deterministicRestSeed(save, plan.ledgerKey ?? `heal:${healer.id}`)));
    const total = d20 + bonus;
    longTermCareCheck = {
      healerId: healer.id,
      healerName: healer.name,
      d20,
      bonus,
      total,
      dc: LONG_TERM_CARE_DC,
      success: total >= LONG_TERM_CARE_DC,
    };
  }

  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};
  const nextPrepByHero: Record<string, HeroPrepWindowState> = structuredClone(
    baseResources.prepByHero,
  );
  const nextParty: CharacterBuild[] = save.party.map((hero) => {
    const baseMax = computeUnbuffedBaseMaxHp(hero);
    const current = nextVitals[hero.id] ?? initialHeroVitals(hero, ts);
    const deadBefore = current.currentHp <= -10 || current.conditions.includes("dead");
    const isCareProvider = Boolean(longTermCareCheck && longTermCareCheck.healerId === hero.id);
    const heroGetsLongRestSleep = !deadBefore && !(isCareProvider && plan.mode === "night-8h");

    const afterTime = advanceHeroVitalsGameTime(current, deltaSeconds, ts, {
      isLongRest: heroGetsLongRestSleep,
      clearTemporaryConditions: false,
      heroLevel: hero.level,
    });
    const settled=sacrifice?.vitals[hero.id];
    const newSacrificeDamage=settled?Math.max(0,(settled.abilityDamage?.str??0)-(current.abilityDamage?.str??0)):0;
    // The current normal rest tick owns fatigue/recharge/healing. Verify the
    // elapsed-only timeline agreed on HP/death; zero-strength condition recovery
    // with competing origins must be adjudicated rather than guessed.
    if(settled&&(settled.currentHp!==afterTime.currentHp||
       (settled.conditions.includes("dead")!==afterTime.conditions.includes("dead"))||
       (newSacrificeDamage>0&&settled.conditions.includes("paralyzed"))))throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
    // Recheca morte após expiração de efeitos (ex.: Força dos Justos +13 expirando fatalmente durante o descanso)
    const dead = deadBefore || afterTime.currentHp <= -10 || afterTime.conditions.includes("dead");

    const careApplies = Boolean(
      longTermCareCheck?.success && longTermCareCheck.healerId !== hero.id,
    );
    const nat = heroNaturalHealAmount(hero, afterTime, plan.mode, careApplies, isCareProvider);
    const healedHp = dead
      ? afterTime.currentHp
      : Math.min(Math.max(1,baseMax+sanitizeWeaponAlignmentHpDelta(afterTime.weaponAlignmentHpDelta)), afterTime.currentHp + nat.hpHealed);

    // Cura dano temporário de atributo (nunca toca dreno permanente `abilityDrain`)
    let nextAbilityDamage: HeroVitals["abilityDamage"];
    if (!dead && afterTime.abilityDamage && nat.abilityHealPerStat > 0) {
      const rem: Partial<Record<Ability, number>> = {};
      for (const ab of ABILITIES) {
        const val = afterTime.abilityDamage[ab] ?? 0;
        const left = Math.max(0, val - nat.abilityHealPerStat);
        if (left > 0) rem[ab] = left;
      }
      if (Object.keys(rem).length > 0) nextAbilityDamage = rem;
    } else {
      nextAbilityDamage = afterTime.abilityDamage;
    }

    if(newSacrificeDamage>0){
      nextAbilityDamage={...nextAbilityDamage,str:(nextAbilityDamage?.str??0)+newSacrificeDamage};
    }

    // Condições vitais atualizadas se voltou acima de 0 PV (nunca limpa cegueira/doença/maldição/morte)
    let nextConditions = [...afterTime.conditions];
    if (!dead && healedHp > 0) {
      nextConditions = nextConditions.filter(
        (c) => c !== "disabled" && c !== "stable" && c !== "dying" && c !== "unconscious" && c !== "sleeping",
      );
    } else if (!dead && healedHp === 0) {
      nextConditions = nextConditions.filter(
        (c) => c !== "stable" && c !== "dying" && c !== "unconscious" && c !== "sleeping",
      );
      if (!nextConditions.includes("disabled")) nextConditions.push("disabled");
    }

    const isUnextendedWatcher = Boolean(
      plan.mode === "night-8h" &&
        plan.watchHeroIds?.includes(hero.id) &&
        (plan.watchShiftCount ?? 0) === 0,
    );
    const effectiveSleepMinutes =
      isCareProvider && plan.mode === "night-8h"
        ? 0
        : isCareProvider && plan.mode === "bed-rest-24h"
          ? 8 * 60
          : isUnextendedWatcher
            ? Math.max(0, sleepMinutesPerHero - Math.max(1, Math.floor(plan.watchShiftHours ?? 2)) * 60)
            : sleepMinutesPerHero;

    const recharge = evaluateHeroSpellRecharge({
      hero,
      vitals: afterTime,
      clockBefore: windowClockBefore,
      clockAfter,
      sleepMinutesPerHero: effectiveSleepMinutes,
      prepMinutes,
      mode: plan.mode,
      resources: baseResources,
    });

    const prevPrep = nextPrepByHero[hero.id] ?? {};
    const updatedHeroPrep: HeroPrepWindowState = {
      ...prevPrep,
      ...(recharge.arcaneRecharges
        ? {
            lastArcanePrepAtSeconds: clockAfter.elapsedSeconds,
            arcaneFullPrepWindowEpoch: clockAfter.restEpoch,
            arcaneFullPrepWindowAtSeconds: clockAfter.elapsedSeconds,
          }
        : {}),
      ...(recharge.divineRecharges && recharge.divinePrepDay !== undefined
        ? {
            lastDivinePrepDay: recharge.divinePrepDay,
            divineFullPrepWindowEpoch: clockAfter.restEpoch,
            divineFullPrepWindowAtSeconds: clockAfter.elapsedSeconds,
          }
        : {}),
      ...(recharge.dailyResourcesRecharge ? { lastDailyRechargeDay: clockAfter.day } : {}),
    };
    if (!recharge.arcaneRecharges) {
      delete updatedHeroPrep.arcaneFullPrepWindowEpoch;
      delete updatedHeroPrep.arcaneFullPrepWindowAtSeconds;
    }
    if (!recharge.divineRecharges) {
      delete updatedHeroPrep.divineFullPrepWindowEpoch;
      delete updatedHeroPrep.divineFullPrepWindowAtSeconds;
    }
    nextPrepByHero[hero.id] = updatedHeroPrep;

    const nextEpoch =
      recharge.arcaneRecharges || recharge.divineRecharges || recharge.dailyResourcesRecharge
        ? (afterTime.spellRestEpoch ?? 1) + 1
        : (afterTime.spellRestEpoch ?? 1);

    const clearAnyspell = recharge.divineRecharges;
    // Se a progressão divina NÃO recarregou (ex.: descanso diurno apenas arcano em multiclasse),
    // mantém o ritual local de Anyspell alinhado com `nextEpoch` para não invalidá-lo indevidamente.
    const preservedAnyspellVitals =
      !clearAnyspell && afterTime.anyspellPreparations
        ? Object.fromEntries(
            Object.entries(afterTime.anyspellPreparations).map(([k, meta]) => [
              k,
              { ...structuredClone(meta), restEpoch: nextEpoch },
            ]),
          )
        : undefined;
    const rechargedDragon = recharge.dailyResourcesRecharge
      ? resetArmorDailyChargesOnLegitimateRest(afterTime.armorDragonshapeCharges, {
          trigger: "long-rest-legitimate",
          nextClock: {
            restEpoch: nextEpoch,
            day: clockAfter.day,
            elapsedSeconds: clockAfter.elapsedSeconds,
          },
          ...((hero.inventoryInstances?.length ?? 0) > 0
            ? { eligibleInstanceIds: hero.inventoryInstances!.map((inst) => inst.instanceId) }
            : {}),
        })
      : null;

    nextVitals[hero.id] = {
      ...afterTime,
      currentHp: healedHp,
      maxHpSnapshot: baseMax,
      conditions: [...new Set(nextConditions)],
      ...(nextAbilityDamage ? { abilityDamage: nextAbilityDamage } : { abilityDamage: undefined }),
      spentPreparedEntryIds: recharge.retainedSpentEntryIds,
      ...(Object.keys(recharge.retainedSpontaneousByCircle).length > 0
        ? { spentSpontaneousSlots: recharge.retainedSpontaneousByCircle }
        : { spentSpontaneousSlots: undefined }),
      ...(clearAnyspell
        ? { anyspellPreparations: undefined }
        : preservedAnyspellVitals
          ? { anyspellPreparations: preservedAnyspellVitals }
          : {}),
      ...(recharge.dailyResourcesRecharge
        ? {
            dailyClassResources: undefined,
            wildShapeUsesSpent: 0,
            ...(rechargedDragon && Object.keys(rechargedDragon.ledger).length > 0
              ? { armorDragonshapeCharges: rechargedDragon.ledger }
              : {}),
          }
        : {}),
      spellRestEpoch: nextEpoch,
      updatedAt: ts,
    };

    // Limpa chaves undefined para manter serialização limpa
    const cleaned = nextVitals[hero.id]!;
    if (cleaned.abilityDamage === undefined) delete cleaned.abilityDamage;
    if (cleaned.spentSpontaneousSlots === undefined) delete cleaned.spentSpontaneousSlots;
    if (cleaned.anyspellPreparations === undefined) delete cleaned.anyspellPreparations;
    if (cleaned.dailyClassResources === undefined) delete cleaned.dailyClassResources;

    if (clearAnyspell && hero.grimoire?.anyspellPreparations) {
      const nextGrimoire = structuredClone(hero.grimoire);
      delete nextGrimoire.anyspellPreparations;
      nextGrimoire.revision = (nextGrimoire.revision ?? 0) + 1;
      return { ...hero, grimoire: nextGrimoire };
    }
    if (!clearAnyspell && hero.grimoire?.anyspellPreparations && preservedAnyspellVitals) {
      const nextGrimoire = structuredClone(hero.grimoire);
      nextGrimoire.anyspellPreparations = Object.fromEntries(
        Object.entries(nextGrimoire.anyspellPreparations ?? {}).map(([k, meta]) => [
          k,
          { ...meta, restEpoch: nextEpoch },
        ]),
      );
      return { ...hero, grimoire: nextGrimoire };
    }
    return hero;
  });

  // Companheiros animais: cura natural D&D 3.5 (1 PV/DV por 8h, ×2 em 24h, jamais ressuscita mortos)
  let nextCompanions = restStoryCompanions(
    save.companions,
    nextParty,
    { mode: "natural-8h" },
    ts,
  );
  if (plan.mode === "bed-rest-24h" && nextCompanions) {
    nextCompanions = restStoryCompanions(nextCompanions, nextParty, { mode: "natural-8h" }, ts);
  }

  const cutoff = Math.max(0, clockAfter.elapsedSeconds - RECENT_CASTING_WINDOW_SECONDS * 2);
  const heroSummaries = nextParty.map((hero) => {
    const v = nextVitals[hero.id]!;
    return `${hero.name} ${v.currentHp}/${v.maxHpSnapshot} PV`;
  });
  const careText = longTermCareCheck
    ? ` Cuidados prolongados (${longTermCareCheck.healerName}: d20 ${longTermCareCheck.d20} + ${longTermCareCheck.bonus} = ${longTermCareCheck.total} vs CD 15 — ${longTermCareCheck.success ? "dobrado" : "normal"}).`
    : "";
  const summaryPt = `Descanso ${plan.mode === "bed-rest-24h" ? "completo de 24h" : `de ${Math.round(totalMinutes / 60)}h`} concluído (${formatJourneyClockPt(clockAfter)}): ${heroSummaries.join(", ")}.${careText}`;

  const ledgerKey = sacrificeCommandId;
  const resourcesWithSacrifice=(sacrifice?.events??[]).reduce(
    (state,event)=>appendLedgerEntry(state,{...event,kind:"out-of-combat"}),baseResources);
  const nextResources = appendLedgerEntry(
    {
      ...resourcesWithSacrifice,
      recentCasts: baseResources.recentCasts.filter((c) => c.castAtSeconds >= cutoff),
      prepByHero: nextPrepByHero,
    },
    {
      key: ledgerKey,
      atSeconds: clockAfter.elapsedSeconds,
      kind: "rest",
      summaryPt,
    },
  );

  const nextSave: CampaignSaveV1 = {
    ...save,
    journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    journeyClock: clockAfter,
    journeyResources: nextResources,
    party: nextParty,
    partyVitals: nextVitals,
    ...(nextCompanions !== undefined ? { companions: nextCompanions } : {}),
    revision: save.revision + 1,
    updatedAt: ts,
  };

  return {
    save: nextSave,
    preview,
    ...(longTermCareCheck ? { longTermCareCheck } : {}),
    summaryPt,
  };
}
