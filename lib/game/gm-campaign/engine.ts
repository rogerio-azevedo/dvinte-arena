import {isInvisibleInCombat} from "@/lib/rules/spells/invisibility-purge/runtime";
import {restoreEnlargeCarryAtNewEncounter,enlargeCarryInitiativeStats} from "@/lib/rules/spells/enlarge-person/carry";
import { trapSearchInsight } from "@/lib/rules/spells/p8-utility";
import { hideWardBlocksObserver, hasPotentialHideWardTarget } from "@/lib/rules/spells/hide-from-undead/runtime";
import { sanitizeDragonshapeChargeLedger } from "@/lib/rules/armor-dragonshape";
import {detachConditionClocks} from "@/lib/rules/condition-clock";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import { glitterdustHidePenalty } from "@/lib/rules/spells/p2-rules";
import { clearLegacyTemporaryHp, clearTemporaryHp, reconcileTemporaryHpSources } from "@/lib/rules/temporary-hp";
import { getRace } from "@/lib/data/srd/races";
import { combatantVisionObserver } from "@/lib/rules/combat-vision";
export { combatantVisionObserver } from "@/lib/rules/combat-vision";
import { combatantFromBuild, findSkillLine, summarizeBuild } from "@/lib/game/build-character";
import { syncConHpFromAbilityShift } from "@/lib/rules/ability-damage";
import { hydrateWeaponPropertyVitals } from "@/lib/rules/equipment-property-runtime/weapon-lifecycle";
import { sanitizeWeaponAlignmentHpDelta,sanitizeWeaponAlignmentSources,sanitizeWeaponElementCommands } from "@/lib/rules/equipment-property-runtime/weapon-property-state";
import { syncNegativeLevelHpShift } from "@/lib/rules/spells/p1b-rules";
import { resolveSavingThrow } from "@/lib/rules/checks";
import { applyAction, currentActor, startCombat, type ApplyActionOptions } from "@/lib/rules/combat/engine";
import {
  hasBlockingPendingRolls,
  reconcilePendingRollsOnState,
  type InteractiveRollConfig,
} from "@/lib/rules/interactive-rolls";
import { cleanupInvalidHolds } from "@/lib/rules/combat/maneuvers";
import {
  buildCompanionCombatantsForParty,
  dedupeCombatantsByCompanion,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import {
  addCondition,
  canAct,
  isOutOfFight,
  recoverVitalsNonlethalHourly,
  removeCondition,
  syncVitalConditions,
} from "@/lib/rules/conditions";
import {
  hasSurvivingTempHpEffect,
  LONG_REST_SECONDS,
  p6ConHpReceipts,
  P6_MASS_CON_EFFECT_ID,
  sanitizePersistedActiveEffects,
  tickActiveEffectsGameTime,
} from "@/lib/rules/effect-duration";
import { syncLegacyCombatantBuffFields } from "@/lib/rules/stat-breakdowns";
import { createRng, parseDice, restoreRng, rollD20, rollDice } from "@/lib/rules/dice";
import { keyOf } from "@/lib/rules/grid";
import {
  canOccupySpace3D,
  getBestFlightCapability,
  normalizeHeading45,
} from "@/lib/rules/flight";
import {
  combatantElevationFeet,
  elevationAt,
  footprintCells,
  footprintSupported,
  occupiedTerrainKeys,
  validateTerrainLayout,
} from "@/lib/rules/terrain";
import {
  hydrateActiveTransformationOnCombatant,
  tickTransformationGameTime,
} from "@/lib/rules/transformation";
import { applyAnyspellPreparationsToEntries } from "@/lib/rules/anyspell";
import type {
  ActiveEffect,
  AnyspellPreparationMeta,
  ArenaMap,
  CharacterBuild,
  CheckOutcome,
  CombatAction,
  CombatState,
  Combatant,
  CombatantArtifactPowerSnapshot,
  Condition,
  HeroVitals,
  Position,
} from "@/lib/rules/types";
import {
  LIGHT_SOURCE_PRESETS,
  accumulateExplored,
  buildViewerVisionProjection,
  collectCombatSpellLightSources,
  computeLightField,
  computeObserverVision,
  computeTargetConcealmentPercent,
  createInitialSessionVisionState,
  decodeExploredBitset,
  encodeExploredBitset,
  extinguishFlamesInSleetStorm,
  getVisionOpaqueWalls,
  isTargetPreciselyDetected,
  specialSenseAllowedByOverride,
  mergeVisionGrids,
  resolveVisionProfile,
  type LightSource,
  type SessionVisionState,
  type VisionObserver,
} from "@/lib/rules/vision";
import {
  createCampSceneState,
  type TableSceneState,
} from "@/lib/tabletop/scene";
import { buildCombatantFromUnit, summarizeEncounterUnit } from "./creatures";
import type { GmMapVisualSpec } from "./map-draft";
import {
  DEFAULT_BLANK_GRID_MAP_REF,
  MapResolutionError,
  normalizeMapRef,
  resolveMapRef,
  type CustomMapResolver,
  type ResolvedGmMap,
} from "./map-ref";
import type {
  GmAdHocCheckInput,
  GmAdHocCheckResult,
  GmCampaignSettings,
  GmCreatureSpec,
  GmEncounterDraft,
  GmEncounterRevisionData,
  GmEncounterRunData,
  GmEncounterUnitSpec,
  GmHeroMemberView,
  GmIntervention,
  GmMapRef,
  GmSceneNpcToken,
  GmSessionCommand,
  GmSessionSceneState,
  GmUnitControl,
  GmUnitSource,
} from "./types";

const PERSISTENT_OUT_OF_COMBAT_CONDITIONS = new Set<Condition>([
  "prone",
  "dying",
  "stable",
  "dead",
  "disabled",
  "staggered",
  "helpless",
  "unconscious",
  "blinded",
  "deafened",
  "diseased",
  "confused",
  "fatigued",
  "exhausted",
  "paralyzed",
  "petrified",
  "shaken",
  "entangled",
]);

export function initialHeroVitals(build: CharacterBuild, nowIso: string): HeroVitals {
  const c = combatantFromBuild(build, { x: 0, y: 0 });
  return {
    currentHp: c.maxHp,
    maxHpSnapshot: c.maxHp,
    nonlethalDamage: 0,
    conditions: [],
    activeEffects: [],
    spentPreparedEntryIds: [],
    spellRestEpoch: 1,
    updatedAt: nowIso,
  };
}

export function extractHeroVitals(
  combatant: Combatant,
  nowIso: string,
  previousVitals?: HeroVitals | null,
): HeroVitals {
  const spentFromCombat = (combatant.preparedEntries ?? [])
    .filter((entry) => entry.spent)
    .map((entry) => entry.entryId);
  const mergedSpent = Array.from(
    new Set([...(previousVitals?.spentPreparedEntryIds ?? []), ...spentFromCombat]),
  );
  const anyspellPreparations: Record<string, AnyspellPreparationMeta> = {
    ...(previousVitals?.anyspellPreparations
      ? structuredClone(previousVitals.anyspellPreparations)
      : {}),
  };
  for (const entry of combatant.preparedEntries ?? []) {
    if (entry.viaAnyspell) {
      anyspellPreparations[entry.entryId] = structuredClone(entry.viaAnyspell);
    }
  }
  const hasAnyspellPreps = Object.keys(anyspellPreparations).length > 0;
  let spentSpontaneousSlots: Record<string, number> | undefined = previousVitals?.spentSpontaneousSlots
    ? { ...previousVitals.spentSpontaneousSlots }
    : undefined;
  if (combatant.spellcasting === "spontaneous" && combatant.spellSlots.length > 0) {
    const nextSlots: Record<string, number> = { ...(spentSpontaneousSlots ?? {}) };
    for (const slot of combatant.spellSlots) {
      if (slot.max <= 0) continue;
      const spentNow = Math.max(0, slot.max - slot.remaining);
      const prev = nextSlots[String(slot.level)] ?? 0;
      const merged = Math.max(prev, spentNow);
      if (merged > 0) nextSlots[String(slot.level)] = merged;
    }
    spentSpontaneousSlots = Object.keys(nextSlots).length > 0 ? nextSlots : undefined;
  }

  const dailyClassResources: NonNullable<HeroVitals["dailyClassResources"]> = {
    ...(previousVitals?.dailyClassResources ?? {}),
    ...(combatant.turnUndeadSpent !== undefined ? {turnUndeadSpent: Math.max(0, Math.floor(combatant.turnUndeadSpent))} : {}),
    ...(combatant.greaterTurningSpent !== undefined ? {greaterTurningSpent: Math.max(0, Math.floor(combatant.greaterTurningSpent))} : {}),
    rageRemaining: Math.max(0, Math.floor(combatant.rageRemaining ?? 0)),
    smiteRemaining: Math.max(0, Math.floor(combatant.smiteRemaining ?? 0)),
    layOnHands: Math.max(0, Math.floor(combatant.layOnHands ?? 0)),
    ...(combatant.divineWholenessRemaining !== undefined
      ? { divineWholenessRemaining: Math.max(0, Math.floor(combatant.divineWholenessRemaining)) }
      : {}),
    ...(combatant.fiendishResilienceRemaining !== undefined
      ? { fiendishResilienceRemaining: Math.max(0, Math.floor(combatant.fiendishResilienceRemaining)) }
      : {}),
    ...(combatant.hellfireInfusionRemaining !== undefined
      ? { hellfireInfusionRemaining: Math.max(0, Math.floor(combatant.hellfireInfusionRemaining)) }
      : {}),
  };

  const abilityDamage =
    combatant.abilityDamage && Object.keys(combatant.abilityDamage).length > 0
      ? { ...combatant.abilityDamage }
      : undefined;
  const abilityDrain =
    combatant.abilityDrain && Object.keys(combatant.abilityDrain).length > 0
      ? { ...combatant.abilityDrain }
      : undefined;

  const wildShapeUsesSpent =
    combatant.wildShapeUsesMax !== undefined
      ? Math.max(
          0,
          combatant.wildShapeUsesMax -
            (combatant.wildShapeUsesRemaining ?? combatant.wildShapeUsesMax),
        )
      : previousVitals?.wildShapeUsesSpent;
  const mergedDragonshapeCharges = sanitizeDragonshapeChargeLedger({
    ...(previousVitals?.armorDragonshapeCharges ?? {}),
    ...(combatant.armorDragonshapeCharges ?? {}),
  });
  const hasDragonshapeCharges = Object.keys(mergedDragonshapeCharges).length > 0;
  const cleanEffects = sanitizePersistedActiveEffects(detachConditionClocks(combatant.activeEffects));
  const anchoredCarriedConditions=new Set(cleanEffects.filter(e=>e.conditionClock).flatMap(e=>e.conditions));
  const activeTempHp = Math.max(0, Math.floor(combatant.tempHp ?? 0));
  return {
    currentHp: combatant.hp,
    maxHpSnapshot: combatant.maxHp,
    ...(activeTempHp > 0 ? { tempHp: activeTempHp } : {}),
    ...(combatant.tempHpSources ? {tempHpSources:structuredClone(combatant.tempHpSources)} : {}),
    nonlethalDamage: Math.max(0, Math.floor(combatant.nonlethalDamage ?? 0)),
    conditions: combatant.conditions.filter((c) => PERSISTENT_OUT_OF_COMBAT_CONDITIONS.has(c)||anchoredCarriedConditions.has(c) ||
      (c === "laughing" && cleanEffects.some(e => e.effectSpecId === "spell:hideous-laughter" && e.conditions.includes("laughing")))),
    activeEffects: cleanEffects,
    spentPreparedEntryIds: mergedSpent,
    ...(hasAnyspellPreps ? { anyspellPreparations } : {}),
    ...(spentSpontaneousSlots ? { spentSpontaneousSlots } : {}),
    dailyClassResources,
    ...(abilityDamage ? { abilityDamage } : {}),
    ...(abilityDrain ? { abilityDrain } : {}),
    ...((combatant.negativeLevels ?? 0) > 0 ? { negativeLevels: Math.floor(combatant.negativeLevels!) } : {}),
    ...(sanitizeWeaponAlignmentHpDelta(combatant.weaponAlignmentHpDeltaApplied)&&sanitizeWeaponAlignmentSources(combatant.weaponAlignmentSources).length ? {weaponAlignmentHpDelta:sanitizeWeaponAlignmentHpDelta(combatant.weaponAlignmentHpDeltaApplied),weaponAlignmentSources:sanitizeWeaponAlignmentSources(combatant.weaponAlignmentSources)} : {}),
    ...(combatant.weaponElementCommands?.length ? {weaponElementCommands:sanitizeWeaponElementCommands(combatant.weaponElementCommands)} : {}),
    ...((combatant.drainedLevels ?? 0) > 0 ? { drainedLevels: Math.floor(combatant.drainedLevels!) } : {}),
    ...(combatant.drainedLevelAgeDays !== undefined && (combatant.drainedLevels ?? 0) > 0
      ? { drainedLevelAgeDays: Math.max(0, Math.floor(combatant.drainedLevelAgeDays)) }
      : {}),
    ...((combatant.deathLostLevels ?? 0) > 0 ? { deathLostLevels: Math.floor(combatant.deathLostLevels!) } : {}),
    ...((combatant.deathLostCon ?? 0) > 0 ? { deathLostCon: Math.floor(combatant.deathLostCon!) } : {}),
    ...(previousVitals?.consumableSyncCursor
      ? { consumableSyncCursor: { ...previousVitals.consumableSyncCursor } }
      : {}),
    spellRestEpoch: previousVitals?.spellRestEpoch ?? 1,
    ...(wildShapeUsesSpent !== undefined && wildShapeUsesSpent > 0
      ? { wildShapeUsesSpent }
      : {}),
    ...(hasDragonshapeCharges ? { armorDragonshapeCharges: mergedDragonshapeCharges } : {}),
    ...(combatant.activeTransformation
      ? { activeTransformation: structuredClone(combatant.activeTransformation) }
      : {}),
    updatedAt: nowIso,
  };
}

function syncVitalsConditionsForHp(
  conditions: readonly Condition[],
  hp: number,
  nonlethalDamage = 0,
): Condition[] {
  const next = new Set<Condition>(conditions);
  if (hp <= -10) {
    next.delete("disabled");
    next.delete("dying");
    next.delete("stable");
    next.delete("unconscious");
    next.delete("sleeping");
    next.add("dead");
    return Array.from(next);
  }
  next.delete("dead");
  if (hp < 0) {
    next.delete("disabled");
    if (!next.has("stable")) {
      next.add("dying");
    }
    next.add("unconscious");
    return Array.from(next);
  }
  if (hp === 0) {
    next.delete("dying");
    next.delete("stable");
    if (!next.has("sleeping") && nonlethalDamage <= hp) {
      next.delete("unconscious");
    }
    next.add("disabled");
    return Array.from(next);
  }
  next.delete("disabled");
  next.delete("dying");
  next.delete("stable");
  if (nonlethalDamage > hp || next.has("sleeping")) {
    next.add("unconscious");
  } else {
    next.delete("unconscious");
  }
  return Array.from(next);
}

/**
 * Avança o tempo de jogo narrativo fora de combate (minutos/horas pelo Mestre ou descanso longo)
 * sobre vitais persistidos, expirando transformações e buffs temporários conforme regras 3.5,
 * sem jamais usar relógio real de parede.
 */
export function advanceHeroVitalsGameTime(
  vitals: HeroVitals,
  elapsedSeconds: number,
  nowIso: string,
  options?: {
    isLongRest?: boolean;
    clearTemporaryConditions?: boolean;
    heroLevel?: number;
    /** Mesa armazena teto efetivo; História armazena teto base. */
    effectiveMaxHpSnapshot?: boolean;
  },
): HeroVitals {
  const deltaSec = Math.max(0, Math.floor(elapsedSeconds));
  const isLongRest = Boolean(options?.isLongRest);
  const clearTemporary = Boolean(options?.clearTemporaryConditions);
  if (deltaSec <= 0 && !isLongRest && !clearTemporary) return vitals;

  let nextVitals: HeroVitals = { ...vitals };
  let expiredRealHpBonus = 0;

  if (nextVitals.activeTransformation && deltaSec > 0) {
    const prevTr = nextVitals.activeTransformation;
    const tickedTr = tickTransformationGameTime(prevTr, deltaSec);
    if (tickedTr.expired && prevTr.morphicBodyHpBonus && prevTr.morphicBodyHpBonus > 0) {
      expiredRealHpBonus += prevTr.morphicBodyHpBonus;
    }
    nextVitals.activeTransformation = tickedTr.next;
    if (!nextVitals.activeTransformation) delete nextVitals.activeTransformation;
  }

  const tickedEffects = tickActiveEffectsGameTime(nextVitals.activeEffects, deltaSec, {
    isLongRest,
    clearTemporaryConditions: clearTemporary,
  });
  for (const eff of tickedEffects.expired) {
    const growthBonus = eff.sizeGrowthSnapshot?.bonusHpGranted ?? 0;
    if (growthBonus > 0) {
      expiredRealHpBonus += growthBonus;
    }
  }
  const expiredP6ConHp = p6ConHpReceipts(tickedEffects.expired);
  expiredRealHpBonus += expiredP6ConHp;
  if (expiredP6ConHp && options?.effectiveMaxHpSnapshot && nextVitals.maxHpSnapshot !== undefined) {
    nextVitals.maxHpSnapshot = Math.max(1, nextVitals.maxHpSnapshot - expiredP6ConHp);
  }
  nextVitals.activeEffects = tickedEffects.next;
  if(nextVitals.tempHpSources) nextVitals.tempHpSources=structuredClone(nextVitals.tempHpSources);
  reconcileTemporaryHpSources(nextVitals);

  if (clearTemporary) {
    nextVitals.conditions = [];
  } else if (tickedEffects.removedConditions.length > 0) {
    const removedSet = new Set(tickedEffects.removedConditions);
    nextVitals.conditions = nextVitals.conditions.filter((c) => !removedSet.has(c));
  }

  // Expiração de bônus de PV reais (ex.: Força dos Justos +1 PV/nível, Corpo Mórfico de Metamorfo):
  // aplica a mesma regra letal usada em combate (sem truncar em -9 e sem confundir com PV temporários).
  const wasDead = nextVitals.currentHp <= -10 || nextVitals.conditions.includes("dead");
  if (expiredRealHpBonus > 0 && !wasDead) {
    nextVitals.currentHp = nextVitals.currentHp - expiredRealHpBonus;
    nextVitals.conditions = syncVitalsConditionsForHp(
      nextVitals.conditions,
      nextVitals.currentHp,
      nextVitals.nonlethalDamage ?? 0,
    );
    if (nextVitals.currentHp <= -10 || nextVitals.conditions.includes("dead")) {
      delete nextVitals.activeTransformation;
    }
  }

  // Uma noite completa recupera fadiga comum e reduz exaustão para fadiga (1h de descanso reduz exaustão → fadiga;
  // 8h de descanso limpa fadiga). Não remove cegueira, surdez, doença, paralisia, petrificação, dreno ou níveis negativos.
  if (isLongRest && deltaSec >= 3600 &&
      !tickedEffects.next.some((effect) => effect.conditions?.includes("exhausted"))) {
    const wasExhausted = nextVitals.conditions.includes("exhausted");
    if (wasExhausted) {
      nextVitals.conditions = nextVitals.conditions.filter((c) => c !== "exhausted");
      // Após 1h de descanso exaustão vira fadiga; se o descanso durou 8h inteiras (9h total seria normal),
      // mantém fadiga ao final de 8h (SRD 3.5: 1h → fatigued + 8h adicionais → normal).
      if (!nextVitals.conditions.includes("fatigued")) {
        nextVitals.conditions.push("fatigued");
      }
    } else if (deltaSec >= LONG_REST_SECONDS &&
        !tickedEffects.next.some((effect) => effect.conditions?.includes("fatigued"))) {
      nextVitals.conditions = nextVitals.conditions.filter(condition => condition !== "fatigued");
    }
  }

  if ((nextVitals.tempHp ?? 0) > 0) {
    const shouldClearTempHp =
      clearTemporary ||
      tickedEffects.tempHpEffectExpired ||
      (isLongRest && !hasSurvivingTempHpEffect(tickedEffects.next));
    if (clearTemporary) clearTemporaryHp(nextVitals);
    else if (shouldClearTempHp) clearLegacyTemporaryHp(nextVitals);
  }

  if ((nextVitals.tempHp ?? 0) <= 0) delete nextVitals.tempHp;

  if (options?.heroLevel && deltaSec >= 3600 && (nextVitals.nonlethalDamage ?? 0) > 0) {
    const hours = Math.floor(deltaSec / 3600);
    nextVitals = recoverVitalsNonlethalHourly(nextVitals, options.heroLevel, hours, nowIso);
  }

  return {
    ...nextVitals,
    updatedAt: nowIso,
  };
}

/**
 * Concilia de forma idempotente os consumíveis (`use-item`: poções, pergaminhos, cargas de varinha)
 * gastos em combate de volta para `gmHero.build` (isolado de `character`).
 */
export function reconcileCombatConsumablesOnBuild(
  build: CharacterBuild,
  combatant: Combatant,
  previousVitals: HeroVitals | null | undefined,
  runKey: string,
): {
  build: CharacterBuild;
  changed: boolean;
  nextCursor: { runKey: string; instances: number; legacy: number };
} {
  const prevCursor =
    previousVitals?.consumableSyncCursor?.runKey === runKey
      ? previousVitals.consumableSyncCursor
      : { runKey, instances: 0, legacy: 0 };

  const usedInstances = combatant.usedItemInstances ?? [];
  const usedLegacy = combatant.usedItems ?? [];

  const newInstanceUses = usedInstances.slice(prevCursor.instances);
  const newLegacyUses = usedLegacy.slice(prevCursor.legacy);

  const nextCursor = {
    runKey,
    instances: usedInstances.length,
    legacy: usedLegacy.length,
  };

  if (newInstanceUses.length === 0 && newLegacyUses.length === 0) {
    return { build, changed: false, nextCursor };
  }

  const nextBuild = structuredClone(build);
  const bag = [...(nextBuild.bag ?? [])];
  const instances = [...(nextBuild.inventoryInstances ?? [])];
  let changed = false;

  const removeOneFromBag = (itemId: string) => {
    const idx = bag.indexOf(itemId);
    if (idx >= 0) {
      bag.splice(idx, 1);
      changed = true;
    }
  };

  // Track which legacy itemIds were already removed via depleted instance uses in this delta
  const depletedInstanceItemIds: string[] = [];

  for (const spent of newInstanceUses) {
    const chargesSpent = Math.max(1, Math.floor(spent.chargesSpent ?? 1));
    const idx = spent.instanceId
      ? instances.findIndex((i) => i.instanceId === spent.instanceId)
      : instances.findIndex((i) => i.itemId === spent.itemId);
    if (idx >= 0) {
      const inst = instances[idx]!;
      const currentCharges = typeof inst.charges === "number" ? inst.charges : 1;
      const remaining = Math.max(0, currentCharges - chargesSpent);
      changed = true;
      if (remaining <= 0) {
        instances.splice(idx, 1);
        removeOneFromBag(inst.itemId);
        depletedInstanceItemIds.push(inst.itemId);
      } else {
        instances[idx] = { ...inst, charges: remaining };
      }
    } else {
      removeOneFromBag(spent.itemId);
      depletedInstanceItemIds.push(spent.itemId);
    }
  }

  for (const legacyItemId of newLegacyUses) {
    const dupIdx = depletedInstanceItemIds.indexOf(legacyItemId);
    if (dupIdx >= 0) {
      depletedInstanceItemIds.splice(dupIdx, 1);
      continue;
    }
    removeOneFromBag(legacyItemId);
  }

  if (changed) {
    nextBuild.bag = bag;
    nextBuild.inventoryInstances = instances;
  }

  return { build: changed ? nextBuild : build, changed, nextCursor };
}

export function applyHeroVitalsToCombatant(combatant: Combatant, vitals?: HeroVitals | null): void {
  if (!vitals) return;
  if (vitals.abilityDamage && Object.keys(vitals.abilityDamage).length > 0) {
    combatant.abilityDamage = { ...vitals.abilityDamage };
  }
  if (vitals.abilityDrain && Object.keys(vitals.abilityDrain).length > 0) {
    combatant.abilityDrain = { ...vitals.abilityDrain };
  }
  if (combatant.abilityDamage?.con || combatant.abilityDrain?.con) {
    syncConHpFromAbilityShift(combatant);
  }
  if ((vitals.negativeLevels ?? 0) > 0) {
    combatant.negativeLevels = Math.max(0, Math.floor(vitals.negativeLevels!));
    syncNegativeLevelHpShift(combatant);
  }
  if ((vitals.drainedLevels ?? 0) > 0) {
    combatant.drainedLevels = Math.max(0, Math.floor(vitals.drainedLevels!));
    if (vitals.drainedLevelAgeDays !== undefined) {
      combatant.drainedLevelAgeDays = Math.max(0, Math.floor(vitals.drainedLevelAgeDays));
    }
  }
  if ((vitals.deathLostLevels ?? 0) > 0) combatant.deathLostLevels = Math.floor(vitals.deathLostLevels!);
  if ((vitals.deathLostCon ?? 0) > 0) combatant.deathLostCon = Math.floor(vitals.deathLostCon!);
  if (combatant.wildShapeUsesMax !== undefined && vitals.wildShapeUsesSpent !== undefined) {
    combatant.wildShapeUsesRemaining = Math.max(
      0,
      combatant.wildShapeUsesMax - Math.max(0, vitals.wildShapeUsesSpent),
    );
  }
  const restoredDragonCharges = sanitizeDragonshapeChargeLedger(vitals.armorDragonshapeCharges);
  if (Object.keys(restoredDragonCharges).length > 0) {
    combatant.armorDragonshapeCharges = restoredDragonCharges;
  }
  if (vitals.activeTransformation) {
    hydrateActiveTransformationOnCombatant(combatant, vitals.activeTransformation);
  }
  const restoredEffects = sanitizePersistedActiveEffects(vitals.activeEffects);
  // Reidrata o teto ganho pelo recibo ANTES do clamp de PV atuais. Delta
  // evita duplicação se o mesmo snapshot for aplicado a um ator já hidratado.
  const p6ConDelta = p6ConHpReceipts(restoredEffects) - p6ConHpReceipts(combatant.activeEffects);
  if (p6ConDelta) combatant.maxHp = Math.max(1, combatant.maxHp + p6ConDelta);
  combatant.hp = Math.min(combatant.maxHp, vitals.currentHp);
  combatant.tempHp = Math.max(0, Math.floor(vitals.tempHp ?? 0));
  combatant.tempHpSources = vitals.tempHpSources ? structuredClone(vitals.tempHpSources) : undefined;
  combatant.nonlethalDamage = Math.max(0, Math.floor(vitals.nonlethalDamage ?? 0));
  for (const cond of vitals.conditions) {
    if (cond === "laughing" && !restoredEffects.some(e => e.effectSpecId === "spell:hideous-laughter" && e.conditions.includes("laughing"))) continue;
    addCondition(combatant, cond);
  }
  if (restoredEffects.length > 0) {
    combatant.activeEffects = restoredEffects;
  } else if (combatant.activeEffects?.some(e => e.effectSpecId === P6_MASS_CON_EFFECT_ID)) {
    // Snapshot sem a magia: remova também a ocorrência cujo recibo era zero
    // por melhoria de equipamento igual/superior. Preserva buffs legados alheios.
    combatant.activeEffects = combatant.activeEffects.filter(e => e.effectSpecId !== P6_MASS_CON_EFFECT_ID);
  }
  syncLegacyCombatantBuffFields(combatant);
  hydrateWeaponPropertyVitals(combatant,vitals);
  if (
    vitals.anyspellPreparations &&
    Object.keys(vitals.anyspellPreparations).length > 0 &&
    combatant.preparedEntries?.length
  ) {
    combatant.preparedEntries = applyAnyspellPreparationsToEntries(
      combatant.preparedEntries,
      vitals.anyspellPreparations,
      { restEpoch: vitals.spellRestEpoch },
    );
    const anyspellSpellIds = new Set<string>();
    for (const entry of combatant.preparedEntries) {
      if (entry.viaAnyspell && entry.executable) {
        anyspellSpellIds.add(entry.spellId);
      }
    }
    for (const spellId of anyspellSpellIds) {
      const totalExecutable = combatant.preparedEntries.filter(
        (e) => e.spellId === spellId && e.executable && !e.spent,
      ).length;
      const existing = combatant.spells.find((s) => s.id === spellId);
      if (existing) {
        existing.remaining = Math.max(existing.remaining, totalExecutable);
      } else if (totalExecutable > 0) {
        combatant.spells.push({ id: spellId, remaining: totalExecutable });
      }
    }
  }
  if (vitals.spentPreparedEntryIds?.length && combatant.preparedEntries?.length) {
    const spentSet = new Set(vitals.spentPreparedEntryIds);
    const touchedSpellIds = new Set<string>();
    for (const entry of combatant.preparedEntries) {
      if (!spentSet.has(entry.entryId) || entry.spent) continue;
      entry.spent = true;
      touchedSpellIds.add(entry.spellId);
      const legacy = combatant.spells.find(
        (s) => s.id === entry.spellId && s.remaining > 0,
      );
      if (legacy) legacy.remaining -= 1;
    }
    for (const spellId of touchedSpellIds) {
      const unspent = combatant.preparedEntries.filter(
        (e) => e.spellId === spellId && e.executable && !e.spent,
      ).length;
      const legacy = combatant.spells.find((s) => s.id === spellId);
      if (legacy) legacy.remaining = Math.min(legacy.remaining, unspent);
    }
  }
  if (
    combatant.spellcasting === "spontaneous" &&
    vitals.spentSpontaneousSlots &&
    combatant.spellSlots.length > 0
  ) {
    for (const slot of combatant.spellSlots) {
      const spent = vitals.spentSpontaneousSlots[String(slot.level)] ?? 0;
      if (spent > 0) {
        slot.remaining = Math.max(0, slot.max - spent);
      }
    }
  }
  if (vitals.dailyClassResources) {
    if (combatant.turnUndeadMax !== undefined) {
      combatant.turnUndeadSpent = Math.max(0, Math.floor(vitals.dailyClassResources.turnUndeadSpent ?? 0));
      combatant.turnUndeadRemaining = Math.max(0, combatant.turnUndeadMax - combatant.turnUndeadSpent);
    }
    if (combatant.greaterTurningMax !== undefined) {
      combatant.greaterTurningSpent = Math.max(0, Math.floor(vitals.dailyClassResources.greaterTurningSpent ?? 0));
      combatant.greaterTurningRemaining = Math.max(0, combatant.greaterTurningMax - combatant.greaterTurningSpent);
    }
    if (typeof vitals.dailyClassResources.rageRemaining === "number") {
      combatant.rageRemaining = Math.min(
        combatant.rageRemaining,
        Math.max(0, vitals.dailyClassResources.rageRemaining),
      );
    }
    if (typeof vitals.dailyClassResources.smiteRemaining === "number") {
      combatant.smiteRemaining = Math.min(
        combatant.smiteRemaining,
        Math.max(0, vitals.dailyClassResources.smiteRemaining),
      );
    }
    if (typeof vitals.dailyClassResources.layOnHands === "number") {
      combatant.layOnHands = Math.min(
        combatant.layOnHands,
        Math.max(0, vitals.dailyClassResources.layOnHands),
      );
    }
    if (
      typeof vitals.dailyClassResources.divineWholenessRemaining === "number" &&
      combatant.divineWholenessRemaining !== undefined
    ) {
      combatant.divineWholenessRemaining = Math.min(
        combatant.divineWholenessMax ?? combatant.divineWholenessRemaining,
        Math.max(0, vitals.dailyClassResources.divineWholenessRemaining),
      );
    }
    if (
      typeof vitals.dailyClassResources.fiendishResilienceRemaining === "number" &&
      combatant.fiendishResilienceRemaining !== undefined
    ) {
      combatant.fiendishResilienceRemaining = Math.min(
        combatant.fiendishResilienceRemaining,
        Math.max(0, vitals.dailyClassResources.fiendishResilienceRemaining),
      );
    }
    if (
      typeof vitals.dailyClassResources.hellfireInfusionRemaining === "number" &&
      combatant.hellfireInfusionRemaining !== undefined
    ) {
      combatant.hellfireInfusionRemaining = Math.min(
        combatant.hellfireInfusionRemaining,
        Math.max(0, vitals.dailyClassResources.hellfireInfusionRemaining),
      );
    }
  }
  syncHpConditions(combatant);
}

export function syncHpConditions(combatant: Combatant): void {
  if (combatant.hp > -10 && !(combatant.kind === "monster" && combatant.hp <= 0)) {
    removeCondition(combatant, "dead");
  }
  syncVitalConditions(combatant);
}

function cellKeysFor(map: ArenaMap, anchor: Position, size: Combatant["size"]): string[] {
  return (map.terrainLayout ? footprintCells(anchor, size) : [anchor]).map(keyOf);
}

function canPlaceOnMap(
  map: ArenaMap,
  anchor: Position,
  size: Combatant["size"],
  occupied: ReadonlySet<string>,
): boolean {
  if (!footprintSupported(map, anchor, size)) return false;
  return cellKeysFor(map, anchor, size).every((cell) => !occupied.has(cell));
}

export function validateEncounterDraft(
  draft: GmEncounterDraft,
  creatures: Record<string, GmCreatureSpec>,
  options?: {
    customResolver?: CustomMapResolver;
    requireUnits?: boolean;
  },
): string[] {
  const errors: string[] = [];
  if (options?.requireUnits && draft.units.length === 0) {
    errors.push("Adicione ao menos uma unidade antes de publicar ou ensaiar o encontro.");
  }

  const ref = normalizeMapRef(
    { mapRef: draft.mapRef, mapPresetId: draft.mapPresetId },
    DEFAULT_BLANK_GRID_MAP_REF,
  );
  let resolved: ResolvedGmMap;
  try {
    resolved = resolveMapRef(ref, {
      customResolver: options?.customResolver,
      requireTactical: true,
    });
  } catch (err) {
    errors.push(
      err instanceof MapResolutionError || err instanceof Error
        ? err.message
        : `Mapa inválido: ${draft.mapPresetId}`,
    );
    return errors;
  }

  const map = resolved.map;
  const terrainErrors = validateTerrainLayout(map);
  errors.push(...terrainErrors);

  const seenIds = new Set<string>();
  const occupiedVisible = new Set<string>();
  const placedVisible3D: Combatant[] = [];

  for (const unit of draft.units) {
    if (seenIds.has(unit.unitId)) {
      errors.push(`Unidade duplicada: ${unit.unitId}`);
    }
    seenIds.add(unit.unitId);

    if (unit.source.kind === "creature" && !creatures[unit.source.creatureId]) {
      errors.push(`Criatura da campanha não encontrada para "${unit.label}".`);
      continue;
    }

    let size: Combatant["size"] = "medium";
    try {
      size = summarizeEncounterUnit(unit, creatures).size;
    } catch {
      errors.push(`Monstro do catálogo inválido para "${unit.label}".`);
      continue;
    }

    const surfElev = elevationAt(map, unit.position);
    const wantsAirborne =
      typeof unit.initialElevationFeet === "number" && unit.initialElevationFeet > surfElev;

    if (wantsAirborne) {
      try {
        const probe = buildCombatantFromUnit(unit, creatures, unit.position);
        applyValidatedUnitInitialElevation(
          map,
          unit,
          probe,
          unit.hidden ? [] : placedVisible3D,
        );
        if (!unit.hidden) {
          placedVisible3D.push(probe);
        }
      } catch (err) {
        errors.push(
          err instanceof Error
            ? err.message
            : `Altitude inicial inválida para "${unit.label}".`,
        );
      }
      continue;
    }

    if (!canPlaceOnMap(map, unit.position, size, unit.hidden ? new Set() : occupiedVisible)) {
      errors.push(
        `Posição (${unit.position.x}, ${unit.position.y}) inválida ou ocupada para "${unit.label}" (${size}).`,
      );
      continue;
    }

    if (!unit.hidden) {
      for (const cell of cellKeysFor(map, unit.position, size)) {
        occupiedVisible.add(cell);
      }
      try {
        placedVisible3D.push(buildCombatantFromUnit(unit, creatures, unit.position));
      } catch {
        // já validado acima
      }
    }
  }

  return errors;
}

export function buildPublishedRevision(input: {
  encounterId: string;
  revisionNumber: number;
  draft: GmEncounterDraft;
  creatures: Record<string, GmCreatureSpec>;
  publishedAt: string;
  customResolver?: CustomMapResolver;
}): GmEncounterRevisionData {
  const errors = validateEncounterDraft(input.draft, input.creatures, {
    customResolver: input.customResolver,
    requireUnits: true,
  });
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const ref = normalizeMapRef(
    { mapRef: input.draft.mapRef, mapPresetId: input.draft.mapPresetId },
    DEFAULT_BLANK_GRID_MAP_REF,
  );
  const resolved = resolveMapRef(ref, {
    customResolver: input.customResolver,
    requireTactical: true,
  });
  const normalizedDraft: GmEncounterDraft = {
    ...structuredClone(input.draft),
    mapRef: resolved.ref,
    mapPresetId: resolved.legacyMapPresetId,
  };
  const referenced: Record<string, GmCreatureSpec> = {};
  for (const unit of normalizedDraft.units) {
    if (unit.source.kind === "creature") {
      const c = input.creatures[unit.source.creatureId];
      if (c) referenced[c.id] = structuredClone(c);
    }
  }
  return {
    schemaVersion: 1,
    encounterId: input.encounterId,
    revisionNumber: input.revisionNumber,
    publishedAt: input.publishedAt,
    draft: normalizedDraft,
    mapRef: resolved.ref,
    map: structuredClone(resolved.map),
    ...(resolved.scenePreset ? { scenePreset: resolved.scenePreset } : {}),
    ...(resolved.customVisual ? { customVisual: structuredClone(resolved.customVisual) } : {}),
    creatureSnapshots: referenced,
  };
}

export function buildSessionSceneState(
  mapRefOrPresetId: GmMapRef | string,
  heroes: readonly GmHeroMemberView[],
  seed: number,
  options?: { customResolver?: CustomMapResolver; settings?: GmCampaignSettings },
): GmSessionSceneState {
  const ref =
    typeof mapRefOrPresetId === "string"
      ? normalizeMapRef({ mapPresetId: mapRefOrPresetId })
      : normalizeMapRef({ mapRef: mapRefOrPresetId });
  const resolved = resolveMapRef(ref, { customResolver: options?.customResolver });
  const isCampNight = resolved.ref.kind === "preset" && resolved.ref.presetId === "camp-night";
  const builds = heroes.map((h) => ({ ...structuredClone(h.build), id: h.heroId, ownerId: h.userId }));

  let sceneState: TableSceneState;
  if (isCampNight) {
    const baseScene = createCampSceneState(builds, seed);
    sceneState = {
      ...baseScene,
      sceneId: `scene-${resolved.legacyMapPresetId}`,
      title: resolved.title,
      map: structuredClone(resolved.map),
      party: builds,
    };
  } else {
    const placements: TableSceneState["placements"] = {};
    builds.forEach((hero, index) => {
      const spawn = resolved.defaultPartySpawns[index] ?? {
        x: Math.min(resolved.map.width - 1, 1 + (index % 3)),
        y: Math.min(resolved.map.height - 1, 1 + index),
      };
      placements[hero.id] = {
        heroId: hero.id,
        position: { ...spawn },
        facing: 90,
        stance: "awake",
      };
    });
    sceneState = {
      sceneId: `scene-${resolved.legacyMapPresetId}`,
      title: resolved.title,
      seed,
      map: structuredClone(resolved.map),
      party: builds,
      placements,
      partyAlerted: false,
      cueSeq: 0,
      activeCue: null,
      cueHistory: [],
      declarations: [],
      checks: [],
    };
  }

  const vision = defaultVisionForResolvedMap(resolved, options?.settings);
  const envelope: GmSessionSceneState = {
    schemaVersion: 1,
    mapPresetId: resolved.legacyMapPresetId,
    mapRef: resolved.ref,
    sceneMode: resolved.sceneMode,
    ...(resolved.scenePreset ? { scenePreset: resolved.scenePreset } : {}),
    ...(resolved.customVisual ? { customVisual: structuredClone(resolved.customVisual) } : {}),
    sceneNpcs: [],
    sceneClues: [],
    sceneTraps: [],
    sceneCues: [],
    sceneState,
    activeAmbientLoops: isCampNight ? ["campfire-loop", "night-forest-loop"] : [],
    ambientVolume: 0.32,
    musicMutedForAll: false,
    musicPreset: "auto",
    vision,
  };
  return syncSceneVisionMemory(envelope);
}

/**
 * Reconcilia a formação efetiva da cena (`scene.sceneState.party` e `placements`)
 * com a lista efetiva de heróis da sessão: remove excluídos sem tocar `gm_hero` e
 * posiciona heróis reincluídos em quadrados livres, atualizando a memória de visão.
 */
export function reconcileSessionSceneParty(
  scene: GmSessionSceneState,
  effectiveHeroes: readonly GmHeroMemberView[],
): GmSessionSceneState {
  const next = structuredClone(scene);
  const map = next.sceneState.map;
  const effectiveIds = new Set(effectiveHeroes.map((h) => h.heroId));

  // Preserva placements existentes para quem permanece na formação
  const nextPlacements: TableSceneState["placements"] = {};
  const occupied = new Set<string>([
    ...map.walls,
    ...(next.sceneNpcs ?? []).map((n) => keyOf(n.position)),
  ]);

  for (const [heroId, placement] of Object.entries(next.sceneState.placements)) {
    if (!effectiveIds.has(heroId)) continue;
    nextPlacements[heroId] = { ...placement, position: { ...placement.position } };
    occupied.add(keyOf(placement.position));
  }

  let defaultSpawns: Position[] = [];
  try {
    const ref = normalizeMapRef({
      mapRef: next.mapRef,
      mapPresetId: next.mapPresetId,
    });
    if (ref.kind === "preset" || ref.kind === "blank") {
      defaultSpawns = resolveMapRef(ref).defaultPartySpawns;
    } else if (next.customVisual?.spawns.length) {
      defaultSpawns = next.customVisual.spawns
        .filter((sp) => sp.kind === "party")
        .map((sp) => {
          const match = /^(\d+),(\d+)$/.exec(sp.cell);
          return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
        })
        .filter((pos): pos is Position => pos !== null);
    }
  } catch {
    defaultSpawns = [];
  }

  const nextParty: CharacterBuild[] = effectiveHeroes.map((h, index) => {
    const buildCopy: CharacterBuild = {
      ...structuredClone(h.build),
      id: h.heroId,
      ownerId: h.userId,
    };
    if (!nextPlacements[h.heroId]) {
      const preferred = defaultSpawns[index] ?? {
        x: Math.min(map.width - 1, 1 + (index % 3)),
        y: Math.min(map.height - 1, 1 + index),
      };
      const pos = findNearestFreeSquare(map, preferred, "medium", occupied);
      occupied.add(keyOf(pos));
      nextPlacements[h.heroId] = {
        heroId: h.heroId,
        position: pos,
        facing: 90,
        stance: "awake",
      };
    }
    return buildCopy;
  });

  next.sceneState.party = nextParty;
  next.sceneState.placements = nextPlacements;
  return syncSceneVisionMemory(next);
}

/**
 * Insere explicitamente um herói (chegada tardia) como reforço em um combate ativo,
 * preservando iniciativa atual (`turnIndex` / ator ativo), histórico, alvos e efeitos existentes.
 */
export function reinforceHeroIntoCombat(input: {
  run: GmEncounterRunData;
  hero: GmHeroMemberView;
  verifiedEnlargeCarry?:string;
  companions?: readonly AnimalCompanionRecord[];
  position?: Position;
  artifactPowers?: CombatantArtifactPowerSnapshot[];
  reason: string;
  nowIso: string;
}): {
  run: GmEncounterRunData;
  combatant: Combatant;
  initiativeTotal: number;
  summary: string;
} {
  const next = structuredClone(input.run);
  const combat = next.combat;
  if (combat.status !== "active") {
    throw new Error("Não há combate ativo para reforço.");
  }
  if (combat.pendingAoo || combat.pendingHellfireShield) {
    throw new Error(
      "Resolva ou recuse a reação pendente (AoO / Escudo Infernal) antes de inserir reforço.",
    );
  }
  if (hasBlockingPendingRolls(combat)) {
    throw new Error(
      "Resolva as rolagens pendentes antes de inserir reforço no combate.",
    );
  }
  if (combat.combatants.some((c) => c.id === input.hero.heroId)) {
    throw new Error(`${input.hero.build.name} já está presente neste combate.`);
  }

  const occupied = occupiedTerrainKeys(combat);
  const buildCopy: CharacterBuild = {
    ...structuredClone(input.hero.build),
    id: input.hero.heroId,
    ownerId: input.hero.userId,
  };
  const preferred = input.position ?? { x: 1, y: 1 };
  const pos = input.position
    ? canPlaceOnMap(combat.map, input.position, "medium", occupied)
      ? { ...input.position }
      : (() => {
          throw new Error("Célula escolhida para o reforço está ocupada ou bloqueada.");
        })()
    : findNearestFreeSquare(combat.map, preferred, "medium", occupied);

  const heroCombatant = combatantFromBuild(buildCopy, pos);
  heroCombatant.ownerId = input.hero.userId;
  applyHeroVitalsToCombatant(heroCombatant, input.hero.vitals);
  const carry=restoreEnlargeCarryAtNewEncounter({map:combat.map,combatants:[...combat.combatants,heroCombatant]},heroCombatant,input.verifiedEnlargeCarry);
  if(carry==="suppressed"||carry==="unverified")combat.log.push({type:"info",actorId:heroCombatant.id,message:`${heroCombatant.name}: Aumentar Pessoa sem crescimento neste posicionamento; consulte o Mestre.`});

  if (input.artifactPowers && input.artifactPowers.length > 0) {
    heroCombatant.artifactPowers = structuredClone(input.artifactPowers);
  }
  heroCombatant.flatFooted = true;
  for (const cell of cellKeysFor(combat.map, heroCombatant.position, heroCombatant.size)) {
    occupied.add(cell);
  }

  const companionBuilt = buildCompanionCombatantsForParty({
    partyCombatants: [heroCombatant],
    ownerBuilds: [buildCopy],
    companions: input.companions ?? [],
    map: combat.map,
    extraOccupied: occupied,
  });

  const rng = restoreRng(combat.rngState);
  const heroRoll = rollD20(rng);
  const heroInitiative=enlargeCarryInitiativeStats(heroCombatant);
  const heroTotal = heroRoll + heroInitiative.bonus;

  const activeId = combat.initiative[combat.turnIndex]?.id;
  combat.combatants.push(heroCombatant);
  combat.initiative.push({
    id: heroCombatant.id,
    total: heroTotal,
    dex: heroInitiative.dex,
  });

  for (const comp of companionBuilt.companions) {
    if (combat.combatants.some((c) => c.id === comp.id)) continue;
    comp.flatFooted = true;
    const compRoll = rollD20(rng);
    const compTotal = compRoll + comp.initiativeBonus;
    combat.combatants.push(comp);
    combat.initiative.push({
      id: comp.id,
      total: compTotal,
      dex: comp.abilities.dex,
    });
  }

  combat.rngState = rng.state();
  combat.initiative.sort((a, b) => b.total - a.total || b.dex - a.dex);
  const nextTurnIndex = combat.initiative.findIndex((e) => e.id === activeId);
  if (nextTurnIndex >= 0) combat.turnIndex = nextTurnIndex;

  const summary = `[Reforço] ${heroCombatant.name} entrou no combate em (${pos.x}, ${pos.y}) com iniciativa ${heroTotal} (${input.reason}).`;
  combat.log.push({
    type: "reinforcement",
    actorId: heroCombatant.id,
    dice: [{ sides: 20, value: heroRoll }],
    bonus: heroInitiative.bonus,
    total: heroTotal,
    message: summary,
  });

  return {
    run: syncRunVisionMemory(next),
    combatant: heroCombatant,
    initiativeTotal: heroTotal,
    summary,
  };
}

function findNearestFreeSquare(
  map: ArenaMap,
  preferred: Position,
  size: Combatant["size"],
  occupied: Set<string>,
): Position {
  if (canPlaceOnMap(map, preferred, size, occupied)) return { ...preferred };
  for (let radius = 1; radius <= Math.max(map.width, map.height); radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const candidate = { x: preferred.x + dx, y: preferred.y + dy };
        if (canPlaceOnMap(map, candidate, size, occupied)) {
          return candidate;
        }
      }
    }
  }
  return { ...preferred };
}

function applyValidatedUnitInitialElevation(
  map: ArenaMap,
  unit: GmEncounterUnitSpec,
  combatant: Combatant,
  existingCombatants: readonly Combatant[],
): void {
  const requested = unit.initialElevationFeet;
  if (requested === undefined || requested <= 0) return;
  const surf = elevationAt(map, combatant.position);
  if (requested <= surf) return;
  if (!Number.isInteger(requested) || requested % 5 !== 0) {
    throw new Error(`Altitude inicial inválida para ${combatant.name}: ${requested} pés.`);
  }
  const profile = getBestFlightCapability(combatant);
  if (!profile && !unit.initialFlightManualOverride) {
    throw new Error(
      `${combatant.name} não possui capacidade de voo verificada para iniciar a ${requested} pés (use intervenção manual auditada do Mestre se desejado).`,
    );
  }
  const occ = canOccupySpace3D(
    { map, combatants: [...existingCombatants] },
    combatant,
    combatant.position,
    requested,
  );
  if (!occ.ok) {
    throw new Error(`Posição aérea inicial inválida para ${combatant.name}: ${occ.reason}`);
  }
  combatant.flight = {
    schemaVersion: 1,
    mode: "flying",
    elevationFeet: requested,
    headingDeg: normalizeHeading45(combatant.facing ?? 270),
    sourceKind: profile ? profile.capability.sourceKind : "gm-manual",
    sourceId: profile ? profile.capability.sourceId : "gm-manual-initial",
    forwardMovedThisTurnFeet: 0,
    levelFeetSinceDescent: 0,
    straightFeetSinceTurn: 10,
    ...(unit.initialFlightManualOverride ? { gmManualOverride: true } : {}),
  };
}

/**
 * Inicia um encontro a partir de uma revisão publicada imutável.
 * Se `currentScene` for fornecida (e compatível ou com `fromCurrentScene: true`),
 * preserva posições exatas, `facing`, condição `prone` de quem estava dormindo e `HeroVitals`.
 */
export function startEncounterFromRevision(input: {
  revisionId: string;
  revision: GmEncounterRevisionData;
  heroes: readonly GmHeroMemberView[];
  companions?: readonly AnimalCompanionRecord[];
  seed: number;
  currentScene?: GmSessionSceneState | null;
  fromCurrentScene?: boolean;
  settings?: GmCampaignSettings;
  artifactPowersByHeroId?: ReadonlyMap<string, CombatantArtifactPowerSnapshot[]>;
  interactiveRolls?: InteractiveRollConfig;
  /** Internal server verified effect ID per hero after historical run receipt validation. */
  verifiedEnlargeCarry?: ReadonlyMap<string,string>;
}): GmEncounterRunData {
  const { revision, heroes, seed, currentScene, fromCurrentScene } = input;
  const revisionRef = normalizeMapRef(
    {
      mapRef: revision.mapRef ?? revision.draft.mapRef,
      mapPresetId: revision.draft.mapPresetId,
    },
    DEFAULT_BLANK_GRID_MAP_REF,
  );
  const sceneIsTheater = currentScene?.sceneMode === "theater" ||
    (currentScene?.mapRef?.kind === "blank" && currentScene.mapRef.mode === "theater") ||
    currentScene?.mapPresetId === "blank:theater";
  const useSceneMap = Boolean(fromCurrentScene && currentScene && !sceneIsTheater);

  const map = useSceneMap
    ? structuredClone(currentScene!.sceneState.map)
    : structuredClone(revision.map);
  const scenePreset = useSceneMap ? currentScene!.scenePreset : revision.scenePreset;
  const customVisual = useSceneMap
    ? currentScene!.customVisual
      ? structuredClone(currentScene!.customVisual)
      : undefined
    : revision.customVisual
      ? structuredClone(revision.customVisual)
      : undefined;
  const mapRef = useSceneMap
    ? normalizeMapRef({
        mapRef: currentScene!.mapRef,
        mapPresetId: currentScene!.mapPresetId,
      })
    : revisionRef;
  const mapPresetId = useSceneMap ? currentScene!.mapPresetId : revision.draft.mapPresetId;

  let resolvedRevisionMap: ResolvedGmMap | null = null;
  let defaultPartySpawns: Position[] = [];
  if (revisionRef.kind === "preset" || revisionRef.kind === "blank") {
    try {
      resolvedRevisionMap = resolveMapRef(revisionRef);
      defaultPartySpawns = resolvedRevisionMap.defaultPartySpawns;
    } catch {
      defaultPartySpawns = [];
    }
  } else if (customVisual?.spawns.length) {
    defaultPartySpawns = customVisual.spawns
      .filter((sp) => sp.kind === "party")
      .map((sp) => {
        const match = /^(\d+),(\d+)$/.exec(sp.cell);
        return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
      })
      .filter((pos): pos is Position => pos !== null);
  }

  const occupied = new Set<string>();
  const partyCombatants: Combatant[] = [];
  const partyOwnerBuilds: CharacterBuild[] = [];
  const sleepingIds = new Set<string>();

  heroes.forEach((member, index) => {
    const buildCopy: CharacterBuild = {
      ...structuredClone(member.build),
      id: member.heroId,
      ownerId: member.userId,
    };
    const scenePlacement = useSceneMap ? currentScene?.sceneState.placements[member.heroId] : undefined;
    const preferred =
      scenePlacement?.position ??
      revision.draft.partySpawns?.[index] ??
      defaultPartySpawns[index] ??
      { x: 1 + (index % 3), y: 2 + index * 2 };
    const pos = findNearestFreeSquare(map, preferred, "medium", occupied);
    const combatant = combatantFromBuild(buildCopy, pos);
    combatant.ownerId = member.userId;
    if (scenePlacement) {
      combatant.facing = scenePlacement.facing;
      if (scenePlacement.stance === "sleeping") {
        sleepingIds.add(combatant.id);
      }
    }
    applyHeroVitalsToCombatant(combatant, member.vitals);
    const heroPowers = input.artifactPowersByHeroId?.get(member.heroId);
    if (heroPowers && heroPowers.length > 0) {
      combatant.artifactPowers = structuredClone(heroPowers);
    }
    for (const cell of cellKeysFor(map, combatant.position, combatant.size)) {
      occupied.add(cell);
    }
    partyCombatants.push(combatant);
    partyOwnerBuilds.push(buildCopy);
  });

  const companionBuilt = buildCompanionCombatantsForParty({
    partyCombatants,
    ownerBuilds: partyOwnerBuilds,
    companions: input.companions ?? [],
    map,
    extraOccupied: occupied,
  });
  for (const comp of companionBuilt.companions) {
    for (const cell of cellKeysFor(map, comp.position, comp.size)) {
      occupied.add(cell);
    }
  }

  const visibleMonsters: Combatant[] = [];
  const visibleAllies: Combatant[] = [];
  const hiddenUnits: GmEncounterRunData["hiddenUnits"] = [];
  const unitControl: Record<string, GmUnitControl> = {};

  const placedSoFar: Combatant[] = [
    ...partyCombatants,
    ...companionBuilt.companions,
  ];

  for (const unit of revision.draft.units) {
    if (unit.hidden) {
      hiddenUnits.push(structuredClone(unit));
      continue;
    }
    const base = buildCombatantFromUnit(unit, revision.creatureSnapshots, unit.position);
    const wantsAirborne =
      typeof unit.initialElevationFeet === "number" &&
      unit.initialElevationFeet > elevationAt(map, unit.position);
    if (wantsAirborne) {
      base.position = { ...unit.position };
      applyValidatedUnitInitialElevation(map, unit, base, placedSoFar);
    } else {
      const pos = findNearestFreeSquare(map, unit.position, base.size, occupied);
      base.position = pos;
      for (const cell of cellKeysFor(map, base.position, base.size)) {
        occupied.add(cell);
      }
    }
    placedSoFar.push(base);
    unitControl[base.id] = unit.control;
    if (base.team === "party") {
      visibleAllies.push(base);
    } else {
      visibleMonsters.push(base);
    }
  }

  const partyWithCompanions = dedupeCombatantsByCompanion([
    ...partyCombatants,
    ...companionBuilt.companions,
    ...visibleAllies,
  ]);

  const gmUnitControlMap: Record<string, "gm" | "ai"> = {};
  for (const [cid, ctrl] of Object.entries(unitControl)) {
    gmUnitControlMap[cid] = ctrl === "manual" ? "gm" : "ai";
  }
  const maxHeroRestEpoch = Math.max(
    1,
    ...heroes.map((h) => Math.max(1, Math.floor(h.vitals.spellRestEpoch ?? 1))),
  );
  const carryNotes:string[]=[];
  const carryGeometry={map,combatants:[...partyWithCompanions,...visibleMonsters]};
  for(const actor of partyWithCompanions){
    const result=restoreEnlargeCarryAtNewEncounter(carryGeometry,actor,input.verifiedEnlargeCarry?.get(actor.id));
    if(result==="suppressed"||result==="unverified")carryNotes.push(`${actor.name}: Aumentar Pessoa sem crescimento neste posicionamento; consulte o Mestre.`);
  }
  const combat = startCombat({
    sleepAllocationVersion: "srd-hd-wake-v2",
    transformationAbilityVersion: "srd-ex-trigger-v1",
    seed,
    party: partyWithCompanions,
    monsters: visibleMonsters,
    map,
    rulesVersion: "checks-v3",
    aiDifficulty: revision.draft.aiDifficulty,
    endPolicy: "manual-gm",
    fallImpactEnabled: input.settings?.fallImpactEnabled === true,
    dragonshapePersistence: {
      context: "gm-campaign",
      persistsInstanceDailyLedger: true,
      hasAuthoritativeGameClock: true,
      hasAuthoritativeRestEpoch: true,
      enforcesRevisionCas: true,
      writesGlobalEconomy: false,
      isIsolatedSandbox: false,
    },
    dragonshapeClock: {
      restEpoch: maxHeroRestEpoch,
      day: maxHeroRestEpoch,
      elapsedSeconds: 0,
    },
    ...(input.interactiveRolls?.enabled
      ? {
          interactiveRolls: {
            ...input.interactiveRolls,
            gmUnitControl: input.interactiveRolls.gmUnitControl ?? gmUnitControlMap,
          },
        }
      : {}),
  });

  for(const note of carryNotes)combat.log.push({type:"info",message:note});
  for (const warning of companionBuilt.warnings) {
    combat.log.push({
      type: "status",
      message: warning,
    });
  }

  // Preservar facing e estado `prone` de heróis pegos dormindo na cena
  for (const combatant of combat.combatants) {
    if (useSceneMap) {
      const placement = currentScene?.sceneState.placements[combatant.id];
      if (placement) combatant.facing = placement.facing;
    }
    if (sleepingIds.has(combatant.id)) {
      addCondition(combatant, "prone");
    }
  }

  const fallbackVisionSource = resolvedRevisionMap ?? {
    sceneMode: "tactical" as const,
    defaultAmbientLight: customVisual?.ambientLight ?? "bright",
    defaultLightSources: [],
  };
  const inheritedVision: SessionVisionState =
    useSceneMap && currentScene?.vision
      ? structuredClone(currentScene.vision)
      : defaultVisionForResolvedMap(fallbackVisionSource, input.settings);

  const runData: GmEncounterRunData = {
    schemaVersion: 1,
    encounterId: revision.encounterId,
    revisionId: input.revisionId,
    revisionNumber: revision.revisionNumber,
    title: revision.draft.title,
    mapPresetId,
    mapRef,
    ...(scenePreset ? { scenePreset } : {}),
    ...(customVisual ? { customVisual } : {}),
    combat,
    unitControl,
    hiddenUnits,
    creatureSnapshots: structuredClone(revision.creatureSnapshots),
    vision: inheritedVision,
  };
  return syncRunVisionMemory(runData);
}

/**
 * Intervenção explícita e auditada do Mestre (nunca forja ação normal para burlar invariantes).
 * Bloqueada enquanto houver reação (pendingAoo) em resolução.
 */
export function applyGmIntervention(
  run: GmEncounterRunData,
  intervention: GmIntervention,
  nowIso: string,
): { run: GmEncounterRunData; summary: string; before: Record<string, unknown>; after: Record<string, unknown> } {
  const next = structuredClone(run);
  const combat = next.combat;
  if (intervention.kind === "decline_pending_aoo") {
    if (!combat.pendingAoo) {
      throw new Error("Não há Ataque de Oportunidade pendente para recusar.");
    }
    const reactor = combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId);
    const resolved = applyAction(
      combat,
      { type: "decline-aoo", actorId: combat.pendingAoo.reactorId },
      { revealHpInLog: (t) => t.team === "party" },
    );
    const summary = `[Mestre] Recusou Ataque de Oportunidade pendente de ${reactor?.name ?? combat.pendingAoo.reactorId} (${intervention.reason}).`;
    resolved.log.push({
      type: "gm-intervention",
      actorId: combat.pendingAoo.reactorId,
      message: summary,
    });
    next.combat = resolved;
    return {
      run: next,
      summary,
      before: { pendingAooReactorId: combat.pendingAoo.reactorId },
      after: { pendingAooReactorId: null },
    };
  }
  if (combat.pendingAoo || combat.pendingHellfireShield) {
    throw new Error("Resolva ou recuse a reação pendente (AoO / Escudo Infernal) antes de intervir.");
  }

  switch (intervention.kind) {
    case "adjust_hp": {
      const target = combat.combatants.find((c) => c.id === intervention.combatantId);
      if (!target) throw new Error("Combatente não encontrado.");
      const beforeHp = target.hp;
      const beforeNl = target.nonlethalDamage ?? 0;
      const beforeConds = [...target.conditions];
      const hasHpChange = intervention.setHp !== undefined || intervention.delta !== undefined;
      const hasNlChange =
        intervention.setNonlethal !== undefined || intervention.nonlethalDelta !== undefined;
      if (!hasHpChange && !hasNlChange) {
        throw new Error("Informe delta, setHp, nonlethalDelta ou setNonlethal.");
      }
      if (intervention.setHp !== undefined) {
        target.hp = Math.max(-20, Math.min(target.maxHp, intervention.setHp));
      } else if (intervention.delta !== undefined) {
        target.hp = Math.max(-20, Math.min(target.maxHp, target.hp + intervention.delta));
      }
      if (intervention.setNonlethal !== undefined) {
        target.nonlethalDamage = Math.max(0, Math.floor(intervention.setNonlethal));
      } else if (intervention.nonlethalDelta !== undefined) {
        target.nonlethalDamage = Math.max(
          0,
          Math.floor((target.nonlethalDamage ?? 0) + intervention.nonlethalDelta),
        );
      }
      syncHpConditions(target);
      cleanupInvalidHolds(combat);
      reconcilePendingRollsOnState(combat);
      const nlPart = hasNlChange ? ` · Contusão: ${beforeNl} → ${target.nonlethalDamage ?? 0}` : "";
      const summary = `[Mestre] PV de ${target.name}: ${beforeHp} → ${target.hp}${nlPart} (${intervention.reason})`;
      combat.log.push({
        type: "gm-intervention",
        targetId: target.id,
        message:
          target.team === "party"
            ? summary
            : `[Mestre] Ajustou a condição física de ${target.name} (${intervention.reason}).`,
      });
      return {
        run: next,
        summary,
        before: { hp: beforeHp, nonlethalDamage: beforeNl, conditions: beforeConds },
        after: { hp: target.hp, nonlethalDamage: target.nonlethalDamage ?? 0, conditions: [...target.conditions] },
      };
    }

    case "add_condition": {
      const target = combat.combatants.find((c) => c.id === intervention.combatantId);
      if (!target) throw new Error("Combatente não encontrado.");
      const beforeConds = [...target.conditions];
      addCondition(target, intervention.condition);
      if (intervention.durationRounds) {
        const eff: ActiveEffect = {
          id: `gm-eff-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          effectSpecId: `gm:${intervention.condition}`,
          rulesVersion: combat.rulesVersion,
          appliedRound: combat.round,
          durationRounds: intervention.durationRounds,
          remainingRounds: intervention.durationRounds,
          conditions: [intervention.condition],
          label: intervention.label ?? intervention.condition,
        };
        target.activeEffects = [...(target.activeEffects ?? []), eff];
      }
      cleanupInvalidHolds(combat);
      const summary = `[Mestre] Aplicou "${intervention.condition}" em ${target.name} (${intervention.reason}).`;
      combat.log.push({ type: "gm-intervention", targetId: target.id, message: summary });
      return {
        run: next,
        summary,
        before: { conditions: beforeConds },
        after: { conditions: [...target.conditions] },
      };
    }

    case "remove_condition": {
      const target = combat.combatants.find((c) => c.id === intervention.combatantId);
      if (!target) throw new Error("Combatente não encontrado.");
      const beforeConds = [...target.conditions];
      removeCondition(target, intervention.condition);
      if (target.activeEffects?.length) {
        target.activeEffects = target.activeEffects.filter(
          (eff) => !eff.conditions.includes(intervention.condition),
        );
      }
      const summary = `[Mestre] Removeu "${intervention.condition}" de ${target.name} (${intervention.reason}).`;
      reconcilePendingRollsOnState(combat);
      combat.log.push({ type: "gm-intervention", targetId: target.id, message: summary });
      return {
        run: next,
        summary,
        before: { conditions: beforeConds },
        after: { conditions: [...target.conditions] },
      };
    }

    case "move_token": {
      const target = combat.combatants.find((c) => c.id === intervention.combatantId);
      if (!target) throw new Error("Combatente não encontrado.");
      const beforePos = { ...target.position };
      const beforeElev = combatantElevationFeet(combat.map, target);
      const surfAtDest = elevationAt(combat.map, intervention.position);
      const requestedElev =
        intervention.elevationFeet !== undefined ? intervention.elevationFeet : surfAtDest;
      const wantsAir = requestedElev > surfAtDest;

      if (wantsAir) {
        const profile = getBestFlightCapability(target);
        if (!profile && !intervention.gmManualOverride) {
          throw new Error(
            `${target.name} não possui voo ativo para ser suspenso a ${requestedElev} pés (ative intervenção manual do Mestre se intencional).`,
          );
        }
        const occ = canOccupySpace3D(combat, target, intervention.position, requestedElev);
        if (!occ.ok) {
          throw new Error(`Destino 3D inválido: ${occ.reason}`);
        }
        target.position = { ...intervention.position };
        target.flight = {
          schemaVersion: 1,
          mode: "flying",
          elevationFeet: requestedElev,
          headingDeg: normalizeHeading45(target.flight?.headingDeg ?? target.facing ?? 0),
          sourceKind: profile ? profile.capability.sourceKind : "gm-manual",
          sourceId: profile ? profile.capability.sourceId : "gm-manual-move",
          forwardMovedThisTurnFeet: target.flight?.forwardMovedThisTurnFeet ?? 0,
          levelFeetSinceDescent: target.flight?.levelFeetSinceDescent ?? 0,
          straightFeetSinceTurn: target.flight?.straightFeetSinceTurn ?? 10,
          ...(intervention.gmManualOverride ? { gmManualOverride: true } : {}),
        };
      } else {
        const occupied = occupiedTerrainKeys(combat, target.id);
        if (!canPlaceOnMap(combat.map, intervention.position, target.size, occupied)) {
          throw new Error("Célula de destino bloqueada, sem apoio ou ocupada.");
        }
        target.position = { ...intervention.position };
        target.flight = undefined;
      }
      cleanupInvalidHolds(combat);
      const elevTag = wantsAir
        ? `, alt. ${requestedElev} pés${intervention.gmManualOverride ? " [manual GM]" : ""}`
        : beforeElev > 0
          ? " (solo)"
          : "";
      const summary = `[Mestre] Reposicionou ${target.name} para (${target.position.x}, ${target.position.y}${elevTag}) (${intervention.reason}).`;
      combat.log.push({
        type: "gm-intervention",
        targetId: target.id,
        fromElevationFeet: beforeElev,
        elevationFeet: wantsAir ? requestedElev : surfAtDest,
        message: summary,
      });
      return {
        run: next,
        summary,
        before: { position: beforePos, elevationFeet: beforeElev },
        after: {
          position: { ...target.position },
          elevationFeet: wantsAir ? requestedElev : surfAtDest,
          ...(intervention.gmManualOverride ? { gmManualOverride: true } : {}),
        },
      };
    }

    case "set_initiative": {
      const entry = combat.initiative.find((item) => item.id === intervention.combatantId);
      if (!entry) throw new Error("Combatente não encontrado na iniciativa.");
      const prevTurnIndex = combat.turnIndex;
      const activeId = combat.initiative[prevTurnIndex]?.id;
      const beforeInit = entry.total;
      entry.total = intervention.total;
      combat.initiative.sort((a, b) => b.total - a.total || b.dex - a.dex);
      const nextIndex = combat.initiative.findIndex((item) => item.id === activeId);
      if (nextIndex >= 0) {
        combat.turnIndex = nextIndex;
        const activeUnit = combat.combatants.find((c) => c.id === activeId);
        if (activeUnit?.attackSequence?.turnIndex === prevTurnIndex) {
          activeUnit.attackSequence = { ...activeUnit.attackSequence, turnIndex: nextIndex };
        }
      }
      const target = combat.combatants.find((c) => c.id === entry.id);
      const summary = `[Mestre] Iniciativa de ${target?.name ?? entry.id}: ${beforeInit} → ${entry.total} (${intervention.reason}).`;
      combat.log.push({ type: "gm-intervention", targetId: entry.id, message: summary });
      return {
        run: next,
        summary,
        before: { initiative: beforeInit },
        after: { initiative: entry.total },
      };
    }

    case "reveal_unit": {
      const idx = next.hiddenUnits.findIndex((u) => u.unitId === intervention.unitId);
      if (idx < 0) throw new Error("Reforço oculto não encontrado.");
      const unit = next.hiddenUnits[idx]!;
      const occupied = occupiedTerrainKeys(combat);
      const targetPos = intervention.position ?? unit.position;
      const base = buildCombatantFromUnit(unit, next.creatureSnapshots, targetPos);
      const wantsAirborne =
        typeof unit.initialElevationFeet === "number" &&
        unit.initialElevationFeet > elevationAt(combat.map, targetPos);
      const pos = wantsAirborne
        ? { ...targetPos }
        : findNearestFreeSquare(combat.map, targetPos, base.size, occupied);
      base.position = pos;
      if (wantsAirborne) {
        applyValidatedUnitInitialElevation(combat.map, unit, base, combat.combatants);
      }
      base.flatFooted = true;
      const rng = restoreRng(combat.rngState);
      const roll = rollD20(rng);
      const total = roll + base.initiativeBonus;
      combat.rngState = rng.state();

      const prevTurnIndex = combat.turnIndex;
      const activeId = combat.initiative[prevTurnIndex]?.id;
      combat.combatants.push(base);
      combat.initiative.push({ id: base.id, total, dex: base.abilities.dex });
      combat.initiative.sort((a, b) => b.total - a.total || b.dex - a.dex);
      const nextIndex = combat.initiative.findIndex((item) => item.id === activeId);
      if (nextIndex >= 0) {
        combat.turnIndex = nextIndex;
        const activeUnit = combat.combatants.find((c) => c.id === activeId);
        if (activeUnit?.attackSequence?.turnIndex === prevTurnIndex) {
          activeUnit.attackSequence = { ...activeUnit.attackSequence, turnIndex: nextIndex };
        }
      }

      next.hiddenUnits.splice(idx, 1);
      next.unitControl[base.id] = unit.control;
      const summary = `[Reforço] ${base.name} surgiu no tabuleiro em (${pos.x}, ${pos.y}) com iniciativa ${total} (${intervention.reason}).`;
      combat.log.push({
        type: "reinforcement",
        actorId: base.id,
        dice: [{ sides: 20, value: roll }],
        bonus: base.initiativeBonus,
        total,
        message: summary,
      });
      return {
        run: next,
        summary,
        before: { hiddenUnitId: unit.unitId, revealed: false },
        after: { combatantId: base.id, position: pos, initiative: total, revealedAt: nowIso },
      };
    }

    case "skip_turn": {
      if (hasBlockingPendingRolls(combat)) {
        throw new Error("Resolva ou controle as rolagens pendentes antes de pular o turno.");
      }
      const actor = currentActor(combat);
      const advanced = applyAction(
        combat,
        { type: "end-turn", actorId: actor.id },
        { revealHpInLog: (t) => t.team === "party" },
      );
      const summary = `[Mestre] Encerrou o turno de ${actor.name} (${intervention.reason}).`;
      advanced.log.push({ type: "gm-intervention", actorId: actor.id, message: summary });
      next.combat = advanced;
      return {
        run: next,
        summary,
        before: { turnActorId: actor.id, round: combat.round },
        after: { turnActorId: currentActor(advanced).id, round: advanced.round },
      };
    }
  }
}

export function resolveAdHocCheck(input: {
  check: GmAdHocCheckInput;
  seed: number;
  combat?: CombatState | null;
  heroes: readonly GmHeroMemberView[];
  /** Only the authenticated GM request settlement supplies this, never a client check. */
  trapSearchVerified?: boolean;
}): GmAdHocCheckResult {
  const rng = createRng(input.seed);
  const { check } = input;

  if (check.mode === "dice") {
    const parsed = parseDice(check.expr);
    const rolled = rollDice(rng, check.expr);
    const dice = rolled.rolls.map((value) => ({ sides: parsed.sides, value }));
    const outcome: CheckOutcome = {
      kind: "special",
      subkind: "custom",
      actorId: "table",
      sourceLabel: check.label,
      dice,
      bonus: parsed.bonus,
      modifiers: parsed.bonus !== 0 ? [{ label: "bônus", value: parsed.bonus }] : [],
      total: rolled.total,
      status: "success",
      appliedSummary: `${check.expr} = ${rolled.total}`,
      rulesVersion: "checks-v3",
    };
    return {
      outcome,
      summary: `${check.label}: ${check.expr} → ${rolled.total} (${rolled.rolls.join(" + ")}${parsed.bonus ? ` ${parsed.bonus >= 0 ? "+" : ""}${parsed.bonus}` : ""})`,
    };
  }

  const combatTarget = input.combat?.combatants.find((c) => c.id === check.targetId);
  const heroTarget = input.heroes.find((h) => h.heroId === check.targetId);
  const combatant =
    combatTarget ??
    (heroTarget
      ? (() => {
          const c = combatantFromBuild({ ...heroTarget.build, id: heroTarget.heroId }, { x: 0, y: 0 });
          applyHeroVitalsToCombatant(c, heroTarget.vitals);
          return c;
        })()
      : null);

  if (!combatant) {
    throw new Error("Alvo do teste não encontrado na mesa.");
  }

  if (check.mode === "save") {
    const hasDc = typeof check.dc === "number" && Number.isFinite(check.dc) && check.dc > 0;
    const effectiveDc = hasDc ? check.dc! : 10;
    const resolved = resolveSavingThrow(
      rng,
      combatant,
      check.saveType,
      effectiveDc,
      { sourceLabel: check.sourceLabel },
      { rulesVersion: "checks-v3" },
    );
    if (!hasDc) {
      const openOutcome: CheckOutcome = {
        ...resolved.outcome,
        dc: undefined,
        status: "success",
        appliedSummary: `Total ${resolved.total}`,
      };
      const saveLabel =
        check.saveType === "fort"
          ? "Fortitude"
          : check.saveType === "ref"
            ? "Reflexos"
            : "Vontade";
      const saveBonus = openOutcome.bonus ?? 0;
      const d20 = openOutcome.dice[0]?.value ?? resolved.total - saveBonus;
      return {
        outcome: openOutcome,
        summary: `${combatant.name} — ${check.sourceLabel} (${saveLabel}): d20 ${d20} ${saveBonus >= 0 ? "+" : ""}${saveBonus} = ${resolved.total}`,
      };
    }
    const appliedDamage = !resolved.passed && check.failDamage ? check.failDamage : undefined;
    if (appliedDamage) {
      resolved.outcome.appliedSummary = `Sofre ${appliedDamage} de dano`;
    } else if (!resolved.immune) {
      resolved.outcome.appliedSummary = resolved.passed ? "Sucesso" : "Falha";
    }
    const statusText = resolved.immune
      ? `Imune (${resolved.immuneReason})`
      : resolved.passed
        ? `Passou (${resolved.total} vs CD ${effectiveDc})`
        : `Falhou (${resolved.total} vs CD ${effectiveDc})${appliedDamage ? ` · ${appliedDamage} de dano` : ""}`;
    return {
      outcome: resolved.outcome,
      summary: `${combatant.name} — ${check.sourceLabel}: ${statusText}`,
      appliedDamage,
    };
  }

  // Skill check
  const summary = heroTarget ? summarizeBuild(heroTarget.build) : null;
  const skill = summary ? findSkillLine(summary.skills, check.skillId) : undefined;
  // A generic Search, Disable Device or any combat check never receives this insight.
  // An active AMF elsewhere in exploration lacks a reliable spatial aura proof here;
  // fail closed rather than assuming the spell penetrates it.
  const finiteActive=(e:ActiveEffect)=> e.remainingSeconds!==undefined&&e.remainingSeconds!==null ? e.remainingSeconds>0 : (e.remainingRounds??0)>0;
  const amfUnverified=input.heroes.some(h=>h.vitals.activeEffects?.some(e=>finiteActive(e)&&(e.antimagicFieldRadiusFeet??0)>0));
  const insight=input.trapSearchVerified===true&&check.skillId==="search"&&!input.combat&&heroTarget&&canAct(combatant)&&!amfUnverified
    ? Math.max(0,...(combatant.activeEffects??[]).filter(e=>e.effectSpecId==="spell:find-traps"&&e.sourceActorId===combatant.id&&finiteActive(e)&&e.visibility!=="gm-only"&&!e.hiddenFromPlayers&&Number.isSafeInteger(e.casterLevel)&&e.casterLevel!>0).map(e=>trapSearchInsight(e.casterLevel!)??0)) : 0;
  const baseBonus=skill?.total??0;
  const bonus = baseBonus+insight;
  const skillName = skill?.name ?? check.skillId;
  const d20 = rollD20(rng);
  const total = d20 + bonus;
  const hasDc = typeof check.dc === "number" && Number.isFinite(check.dc) && check.dc > 0;
  const passed = hasDc ? total >= check.dc! : true;
  const outcome: CheckOutcome = {
    kind: "skill",
    subkind: check.skillId,
    actorId: combatant.id,
    targetId: combatant.id,
    sourceLabel: `${check.sourceLabel} (${skillName})`,
    dice: [{ sides: 20, value: d20 }],
    bonus,
    modifiers: [{ label: skillName, value: baseBonus },...(insight>0?[{label:"Encontrar Armadilhas (intuição)",value:insight}]:[])],
    total,
    ...(hasDc ? { dc: check.dc } : {}),
    status: passed ? "success" : "fail",
    appliedSummary: hasDc ? (passed ? "Sucesso" : "Falha") : `Total ${total}`,
    rulesVersion: "checks-v3",
  };
  return {
    outcome,
    summary: hasDc
      ? `${combatant.name} — ${check.sourceLabel} (${skillName}): d20 ${d20} ${bonus >= 0 ? "+" : ""}${bonus} = ${total} vs CD ${check.dc} (${passed ? "Sucesso" : "Falha"})`
      : `${combatant.name} — ${check.sourceLabel} (${skillName}): d20 ${d20} ${bonus >= 0 ? "+" : ""}${bonus} = ${total}`,
  };
}

/** A GM trap-search request never reveals a hidden DC or success/failure to the player.
 * The GM retains the full authoritative result in a separate secret event. */
export function publicTrapSearchCheck(result:GmAdHocCheckResult):GmAdHocCheckResult {
  const outcome:CheckOutcome={...result.outcome,sourceLabel:"Procurar armadilhas",dc:undefined,status:"no-check",appliedSummary:"Mestre avalia o resultado"};
  return {outcome,summary:`Procurar armadilhas: total ${outcome.total}. Mestre avalia o resultado.`};
}

// =========================================================================
// Cloud of War e Visão Dinâmica (F2 — Domínio puro + Memória + Bump-Reveal)
// =========================================================================

export function defaultVisionForResolvedMap(
  resolved: Pick<ResolvedGmMap, "sceneMode" | "defaultAmbientLight" | "defaultLightSources">,
  settings?: GmCampaignSettings,
): SessionVisionState {
  const defaultMode = settings?.fogOfWarDefaultMode ?? "off";
  const enabled = resolved.sceneMode !== "theater" && defaultMode !== "off";
  const base = createInitialSessionVisionState({
    enabled,
    mode: enabled ? defaultMode : "off",
    ambientLight: resolved.defaultAmbientLight ?? "bright",
    lightSources: resolved.defaultLightSources ?? [],
  });
  if (settings?.enforceIlluminationConcealment) {
    base.enforceConcealment = true;
  }
  return base;
}

export function buildSceneVisionObservers(sceneState: TableSceneState): VisionObserver[] {
  return sceneState.party.map((hero) => {
    const placement = sceneState.placements[hero.id];
    let size: Combatant["size"] = "medium";
    try {
      size = getRace(hero.raceId).size;
    } catch {
      size = "medium";
    }
    return {
      id: hero.id,
      name: hero.name,
      position: placement?.position ?? { x: 0, y: 0 },
      size,
      profile: resolveVisionProfile({
        raceId: hero.raceId,
        stance: placement?.stance ?? "awake",
      }),
    };
  });
}

export function buildCombatVisionObservers(combat: CombatState): VisionObserver[] {
  return combat.combatants
    .filter((c) => c.team === "party" && !c.temporarySummon)
    .map((c) => combatantVisionObserver(combat.map, c, undefined, combat));
}

function accumulateMemoryForObservers(
  vision: SessionVisionState,
  map: ArenaMap,
  observers: readonly VisionObserver[],
  actorPositions: ReadonlyMap<string, Position>,
  actorFacings?: ReadonlyMap<string, number>,
  extraLightSources?: readonly LightSource[],
  actorElevations?: ReadonlyMap<string, number>,
): SessionVisionState {
  if (!vision.enabled || vision.mode === "off") return vision;
  const cellCount = map.width * map.height;
  const opaqueWalls = getVisionOpaqueWalls(map);
  const maxMult = observers.reduce((best, o) => Math.max(best, o.profile.lowLightMultiplier), 1);
  const allSources = extraLightSources?.length
    ? [...vision.lightSources, ...extraLightSources]
    : vision.lightSources;
  const lightField = computeLightField(map, allSources, {
    actorPositions,
    actorElevations,
    actorFacings,
    opaqueWalls,
    maxMultiplier: Math.max(2, maxMult),
  });

  const nextExplored: Record<string, string> = { ...vision.exploredByKey };
  const allGrids: Uint8Array[] = [];

  for (const observer of observers) {
    const prev = decodeExploredBitset(nextExplored[observer.id], cellCount);
    const live = computeObserverVision(map, observer, {
      ambientLight: vision.ambientLight,
      lightField,
      explored: prev,
      gmOverride: vision.gmOverride,
      opaqueWalls,
    });
    allGrids.push(live);
    nextExplored[observer.id] = encodeExploredBitset(accumulateExplored(prev, live));
  }

  if (allGrids.length > 0) {
    const prevParty = decodeExploredBitset(nextExplored.party, cellCount);
    const mergedParty = mergeVisionGrids(allGrids, cellCount);
    nextExplored.party = encodeExploredBitset(accumulateExplored(prevParty, mergedParty));
  }

  return {
    ...vision,
    exploredByKey: nextExplored,
  };
}

export function syncSceneVisionMemory(scene: GmSessionSceneState): GmSessionSceneState {
  if (!scene.vision || !scene.vision.enabled || scene.sceneMode === "theater") return scene;
  const observers = buildSceneVisionObservers(scene.sceneState);
  const actorPositions = new Map<string, Position>();
  const actorFacings = new Map<string, number>();
  for (const [id, p] of Object.entries(scene.sceneState.placements)) {
    actorPositions.set(id, p.position);
    actorFacings.set(id, p.facing);
  }
  return {
    ...scene,
    vision: accumulateMemoryForObservers(
      scene.vision,
      scene.sceneState.map,
      observers,
      actorPositions,
      actorFacings,
    ),
  };
}

export function syncRunVisionMemory(run: GmEncounterRunData): GmEncounterRunData {
  if (!run.vision || !run.vision.enabled) return run;
  const effectiveVision = extinguishFlamesInSleetStorm(run.vision, run.combat);
  const observers = buildCombatVisionObservers(run.combat);
  const actorPositions = new Map<string, Position>();
  const actorElevations = new Map<string, number>();
  const actorFacings = new Map<string, number>();
  for (const c of run.combat.combatants) {
    actorPositions.set(c.id, c.position);
    actorElevations.set(c.id, combatantElevationFeet(run.combat.map, c));
    if (c.facing !== undefined) actorFacings.set(c.id, c.facing);
  }
  const spellLights = collectCombatSpellLightSources(run.combat);
  return {
    ...run,
    vision: accumulateMemoryForObservers(
      effectiveVision,
      run.combat.map,
      observers,
      actorPositions,
      actorFacings,
      spellLights,
      actorElevations,
    ),
  };
}

export function applyVisionCommandToState(
  current: SessionVisionState | undefined,
  map: ArenaMap,
  cmd: Extract<
    GmSessionCommand,
    {
      type:
        | "vision_configure"
        | "vision_upsert_light"
        | "vision_remove_light"
        | "vision_gm_brush"
        | "vision_set_stealth";
    }
  >,
): { vision: SessionVisionState; summary: string } {
  const vision: SessionVisionState = current
    ? structuredClone(current)
    : createInitialSessionVisionState({ enabled: false, mode: "off", ambientLight: "bright" });

  switch (cmd.type) {
    case "vision_configure": {
      if (cmd.mode !== undefined) {
        vision.mode = cmd.mode;
        vision.enabled = cmd.mode !== "off";
      }
      if (cmd.enabled !== undefined) {
        vision.enabled = cmd.enabled;
        if (cmd.enabled && vision.mode === "off") {
          vision.mode = "individual";
        } else if (!cmd.enabled) {
          vision.mode = "off";
        }
      }
      if (cmd.ambientLight !== undefined) {
        vision.ambientLight = cmd.ambientLight;
      }
      if (cmd.enforceConcealment !== undefined) {
        vision.enforceConcealment = cmd.enforceConcealment;
      }
      const modeLabel =
        !vision.enabled || vision.mode === "off"
          ? "desligado"
          : vision.mode === "individual"
            ? "individual"
            : "compartilhado";
      const lightLabel =
        vision.ambientLight === "darkness"
          ? "escuridão total"
          : vision.ambientLight === "dim"
            ? "penumbra/luar"
            : "dia pleno";
      const concealLabel = vision.enforceConcealment ? " · camuflagem 3.5 ativa" : "";
      return {
        vision,
        summary: `Cloud of War ${modeLabel} · iluminação: ${lightLabel}${concealLabel}.`,
      };
    }

    case "vision_upsert_light": {
      const idx = vision.lightSources.findIndex((s) => s.id === cmd.source.id);
      if (idx >= 0) {
        vision.lightSources[idx] = structuredClone(cmd.source);
      } else {
        vision.lightSources.push(structuredClone(cmd.source));
      }
      return {
        vision,
        summary: `Fonte de luz "${cmd.source.label}" ${cmd.source.active ? "ativa" : "apagada"}.`,
      };
    }

    case "vision_remove_light": {
      const removed = vision.lightSources.find((s) => s.id === cmd.sourceId);
      vision.lightSources = vision.lightSources.filter((s) => s.id !== cmd.sourceId);
      return {
        vision,
        summary: removed ? `Fonte de luz "${removed.label}" removida.` : "Fonte de luz removida.",
      };
    }

    case "vision_gm_brush": {
      if (cmd.action === "reset-explored") {
        vision.exploredByKey = {};
        return { vision, summary: "Memória de exploração do mapa resetada pelo mestre." };
      }
      if (cmd.action === "clear-override") {
        vision.gmOverride = { forcedVisible: [], forcedHidden: [] };
        return { vision, summary: "Áreas manuais de visão do mestre limpas." };
      }
      const keys = (cmd.cells ?? [])
        .filter((p) => p.x >= 0 && p.y >= 0 && p.x < map.width && p.y < map.height)
        .map(keyOf);
      const visibleSet = new Set(vision.gmOverride.forcedVisible);
      const hiddenSet = new Set(vision.gmOverride.forcedHidden);
      for (const k of keys) {
        if (cmd.action === "reveal") {
          hiddenSet.delete(k);
          visibleSet.add(k);
        } else {
          visibleSet.delete(k);
          hiddenSet.add(k);
        }
      }
      vision.gmOverride = {
        forcedVisible: [...visibleSet],
        forcedHidden: [...hiddenSet],
      };
      return {
        vision,
        summary:
          cmd.action === "reveal"
            ? `Mestre revelou manualmente ${keys.length} célula(s).`
            : `Mestre ocultou manualmente ${keys.length} célula(s).`,
      };
    }

    case "vision_set_stealth": {
      const nextStealth = { ...(vision.stealthedUnits ?? {}) };
      if (cmd.stealthed) {
        const hideTotal = cmd.hideTotal ?? 15;
        nextStealth[cmd.combatantId] = { hideTotal, spottedByHeroIds: [] };
        vision.stealthedUnits = nextStealth;
        return {
          vision,
          summary: `Unidade marcada como furtiva (Esconder-se ${hideTotal}).`,
        };
      }
      delete nextStealth[cmd.combatantId];
      vision.stealthedUnits = nextStealth;
      return {
        vision,
        summary: "Furtividade da unidade removida.",
      };
    }
  }
}

/**
 * Registra a adjudicação do Mestre após Observar (nenhuma rolagem, gasto ou
 * mudança da CD). A detecção pertence exclusivamente ao observador indicado.
 * A remoção é sempre permitida para limpar um encontro em andamento; a nova
 * marcação exige que a criatura seja perceptível sem Esconder-se naquele momento.
 */
export function adjudicateObservedStealth(run: GmEncounterRunData,
  cmd: Extract<GmSessionCommand,{type:"vision_set_spotted"}>): {vision: SessionVisionState; summary: string} {
  const vision = run.vision;
  const target = run.combat.combatants.find(c=>c.id===cmd.combatantId&&c.team!=="party");
  const viewer = run.combat.combatants.find(c=>c.id===cmd.observerId&&c.team==="party");
  const entry = vision?.stealthedUnits?.[cmd.combatantId];
  if (!vision?.enabled || vision.mode==="off" || !target || !viewer || !entry)
    throw new Error("Adjudicação de percepção indisponível neste encontro.");
  if (cmd.spotted) {
    if (isOutOfFight(viewer) || isOutOfFight(target) ||
        run.hiddenUnits?.some(u=>u.unitId===target.id))
      throw new Error("Adjudicação de percepção indisponível neste encontro.");
    const observer = combatantVisionObserver(run.combat.map,viewer,undefined,run.combat);
    const actorPositions = new Map(run.combat.combatants.map(c=>[c.id,c.position]));
    const actorElevations = new Map(run.combat.combatants.map(c=>[c.id,combatantElevationFeet(run.combat.map,c)]));
    const actorFacings = new Map(run.combat.combatants.flatMap(c=>c.facing===undefined?[]:[[c.id,c.facing] as const]));
    const visualProjection = buildViewerVisionProjection({
      map:run.combat.map,vision:{...vision,gmOverride:{...vision.gmOverride,forcedVisible:[]}},observers:[{...observer,profile:{...observer.profile,blindsightFeet:0}}],
      actorPositions,actorElevations,actorFacings,extraLightSources:collectCombatSpellLightSources(run.combat),
      exploredKey:viewer.id,
    });
    const perceivedTarget = { position:target.position,size:target.size,elevationFeet:actorElevations.get(target.id),
      invisible:isInvisibleInCombat(run.combat,target) };
    // Pincel de ocultação explícita tem precedência. Não transforma uma
    // adjudicação de Esconder-se numa cura de cegueira ou X-ray.
    if (!specialSenseAllowedByOverride(perceivedTarget,vision.gmOverride) ||
        !isTargetPreciselyDetected({map:run.combat.map,observer,visualProjection,target:perceivedTarget,
          gmOverride:{...vision.gmOverride,forcedVisible:[]}}))
      throw new Error("Adjudicação de percepção indisponível: observador sem visão precisa do alvo.");
  }
  const next = structuredClone(vision);
  const ids = new Set(entry.spottedByHeroIds??[]);
  if (cmd.spotted) ids.add(viewer.id); else ids.delete(viewer.id);
  next.stealthedUnits![target.id] = {...entry,spottedByHeroIds:[...ids]};
  return {vision:next,summary:cmd.spotted
    ? "Mestre adjudicou detecção individual de uma unidade furtiva."
    : "Mestre revogou a detecção individual de uma unidade furtiva."};
}

export function toggleHeroLightInVision(
  current: SessionVisionState | undefined,
  heroId: string,
  heroName: string,
  itemId: "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod",
  active: boolean,
): { vision: SessionVisionState; summary: string } {
  const vision: SessionVisionState = current
    ? structuredClone(current)
    : createInitialSessionVisionState({ enabled: false, mode: "off", ambientLight: "bright" });
  const sourceId = `hero-light:${heroId}:${itemId}`;
  const preset = LIGHT_SOURCE_PRESETS[itemId];
  const existingIdx = vision.lightSources.findIndex((s) => s.id === sourceId);

  if (active) {
    const source: LightSource = {
      id: sourceId,
      label: `${preset.label} (${heroName})`,
      kind: itemId,
      anchor: { kind: "actor", actorId: heroId },
      brightFeet: preset.brightFeet,
      dimFeet: preset.dimFeet,
      active: true,
      colorHex: preset.colorHex,
    };
    if (existingIdx >= 0) vision.lightSources[existingIdx] = source;
    else vision.lightSources.push(source);
    return { vision, summary: `${heroName} acendeu ${preset.label.toLowerCase()}.` };
  }

  if (existingIdx >= 0) {
    vision.lightSources.splice(existingIdx, 1);
  }
  return { vision, summary: `${heroName} apagou ${preset.label.toLowerCase()}.` };
}

/**
 * Executa ação de combate tratando esbarrão em inimigo oculto pelo Cloud of War (bump-reveal).
 * Evita que o jogador precise saber onde inimigos invisíveis estão antes de caminhar até lá.
 */
export function resolveCombatActionWithFogBump(input: {
  combat: CombatState;
  action: CombatAction;
  vision?: SessionVisionState;
  partyBuilds?: readonly CharacterBuild[];
  enforcePerceptionValidation?: boolean;
  applyOpts: ApplyActionOptions;
}): {
  combat: CombatState;
  bumped: boolean;
  bumpedEnemyId?: string;
  bumpedEnemyName?: string;
} {
  const { combat, action, vision, applyOpts } = input;
  const isMoveKind =
    action.type === "move" || action.type === "five-foot-step" || action.type === "charge";

  const actorForPerception = combat.combatants.find((c) => c.id === action.actorId);
  const fogEnabled = Boolean(vision?.enabled && vision.mode !== "off");
  const hasMagicalOcclusion =
    Boolean(actorForPerception && hasPotentialHideWardTarget(combat,actorForPerception.id)) || Boolean(
      combat.zones?.some((z) => z.expiresRound >= combat.round && z.obscuresVision),
    ) ||
    combat.combatants.some(
      (c) =>
        actorForPerception &&
        c.team !== actorForPerception.team &&
        isInvisibleInCombat(combat,c),
    );
  const shouldValidatePerception =
    Boolean(actorForPerception && actorForPerception.team === "party") &&
    (fogEnabled || (input.enforcePerceptionValidation !== false && hasMagicalOcclusion));

  let effectiveApplyOpts: ApplyActionOptions = applyOpts;
  if (shouldValidatePerception && actorForPerception) {
    const allObservers = buildCombatVisionObservers(combat);
    const observers =
      fogEnabled && vision!.mode === "party"
        ? allObservers
        : allObservers.filter((obs) => obs.id === actorForPerception.id);
    const actorPositions = new Map<string, Position>();
    const actorElevations = new Map<string, number>();
    const actorFacings = new Map<string, number>();
    for (const c of combat.combatants) {
      actorPositions.set(c.id, c.position);
      actorElevations.set(c.id, combatantElevationFeet(combat.map, c));
      if (c.facing !== undefined) actorFacings.set(c.id, c.facing);
    }
    const spellLights = collectCombatSpellLightSources(combat);
    const allOpen = {
      enabled: false,
      width: combat.map.width,
      height: combat.map.height,
      cells: new Uint8Array(combat.map.width * combat.map.height).fill(4),
    };
    const observerVision = fogEnabled
      ? new Map(
          observers.map((observer) => [
            observer.id,
            buildViewerVisionProjection({
              map: combat.map,
              vision: vision!,
              observers: [{ ...observer, profile: { ...observer.profile, blindsightFeet: 0 } }],
              actorPositions,
              actorElevations,
              actorFacings,
              extraLightSources: spellLights,
              exploredKey: observer.id,
            }),
          ]),
        )
      : null;
    const spotBonusByHero = new Map(
      (input.partyBuilds ?? []).map((build) => [
        build.id,
        summarizeBuild(build).skills.find((skill) => skill.id === "spot")?.total ?? 0,
      ]),
    );
    const gmOverride = vision?.gmOverride ?? { forcedVisible: [], forcedHidden: [] };
    const isTargetPerceived = (target: Combatant, state: CombatState = combat): boolean => {
      if (hideWardBlocksObserver(state, actorForPerception.id,target.id)) return false;
      if (target.team === actorForPerception.team) return true;
      const suppressed = visionMagicSuppressedAt(state, target);
      return observers.some((obs) =>
        isTargetPreciselyDetected({
          map: state.map,
          observer: obs,
          visualProjection: observerVision?.get(obs.id) ?? allOpen,
          target: {
            id: target.id, position: target.position,
            size: target.size,
            elevationFeet: combatantElevationFeet(state.map, target),
            invisible: isInvisibleInCombat(state,target),
          },
          gmOverride,
          stealth: fogEnabled ? vision?.stealthedUnits?.[target.id] : undefined,
          spotBonus: spotBonusByHero.get(obs.id),
          combat: state,
          hidePenalty: glitterdustHidePenalty(target, suppressed),
        }),
      );
    };

    const candidateTargetIds = new Set<string>();
    if (action.targetId) candidateTargetIds.add(action.targetId);
    for (const tid of action.targetIds ?? []) candidateTargetIds.add(tid);
    for (const step of action.sequence ?? []) candidateTargetIds.add(step.targetId);
    if (action.holdId) {
      const hold = combat.holds?.find((h) => h.id === action.holdId);
      if (hold) {
        candidateTargetIds.add(hold.grapplerId);
        candidateTargetIds.add(hold.targetId);
      }
    }
    if (action.type === "aoo" && combat.pendingAoo) {
      candidateTargetIds.add(combat.pendingAoo.moverId);
    }
    if (action.type === "hellfire-shield-react" && combat.pendingHellfireShield) {
      candidateTargetIds.add(combat.pendingHellfireShield.attackerId);
    }

    for (const targetId of candidateTargetIds) {
      const target = combat.combatants.find((c) => c.id === targetId);
      if (target && target.team === actorForPerception.team) continue;
      if (!target || !isTargetPerceived(target)) {
        throw new Error(
          "Ação ilegal para o estado atual ou bloqueada pelas regras de visão/terreno.",
        );
      }
    }

    const prevDetectable = applyOpts.isTargetDetectable;
    effectiveApplyOpts = {
      ...applyOpts,
      isTargetDetectable: (attacker, target, state) =>
        (!prevDetectable || prevDetectable(attacker, target, state)) &&
        isTargetPerceived(target, state),
    };
  }

  if (!vision?.enabled || vision.mode === "off" || !isMoveKind) {
    return { combat: applyAction(combat, action, effectiveApplyOpts), bumped: false };
  }

  const actor = combat.combatants.find((c) => c.id === action.actorId);
  if (!actor || actor.team !== "party") {
    return { combat: applyAction(combat, action, effectiveApplyOpts), bumped: false };
  }

  const path: Position[] | null =
    action.path && action.path.length >= 2
      ? action.path
      : action.destination
        ? [actor.position, action.destination]
        : null;

  if (!path) {
    return { combat: applyAction(combat, action, effectiveApplyOpts), bumped: false };
  }

  const enemyCellMap = new Map<string, Combatant>();
  for (const c of combat.combatants) {
    if (c.team === actor.team || isOutOfFight(c)) continue;
    for (const cell of footprintCells(c.position, c.size)) {
      enemyCellMap.set(keyOf(cell), c);
    }
  }

  let collisionIndex = -1;
  let collidedEnemy: Combatant | null = null;
  for (let i = 1; i < path.length; i += 1) {
    const stepPos = path[i]!;
    for (const cell of footprintCells(stepPos, actor.size)) {
      const hit = enemyCellMap.get(keyOf(cell));
      if (hit) {
        collisionIndex = i;
        collidedEnemy = hit;
        break;
      }
    }
    if (collidedEnemy) break;
  }

  if (!collidedEnemy || collisionIndex < 1) {
    return { combat: applyAction(combat, action, effectiveApplyOpts), bumped: false };
  }

  const truncated = path.slice(0, collisionIndex);
  let nextCombat: CombatState;

  if (truncated.length >= 2) {
    const truncatedAction: CombatAction = {
      type: action.type === "five-foot-step" ? "five-foot-step" : "move",
      actorId: actor.id,
      path: truncated,
      destination: truncated[truncated.length - 1],
    };
    nextCombat = applyAction(combat, truncatedAction, effectiveApplyOpts);
  } else {
    nextCombat = structuredClone(combat);
    const nextActor = nextCombat.combatants.find((c) => c.id === actor.id);
    if (nextActor) {
      if (action.type === "five-foot-step") nextActor.fiveFootStepUsed = true;
      else nextActor.usedMove = true;
    }
  }

  nextCombat.log.push({
    type: "move",
    actorId: actor.id,
    targetId: collidedEnemy.id,
    message: `${actor.name} avança na escuridão e esbarra subitamente em ${collidedEnemy.name}!`,
  });

  return {
    combat: nextCombat,
    bumped: true,
    bumpedEnemyId: collidedEnemy.id,
    bumpedEnemyName: collidedEnemy.name,
  };
}

/**
 * Calcula a camuflagem por iluminação (0 / 20 / 50%) para um ataque em combate com Cloud of War.
 */
export function combatConcealmentForAttack(
  run: Pick<GmEncounterRunData, "vision" | "combat">,
  attacker: Combatant,
  target: Combatant,
  settings?: GmCampaignSettings,
): 0 | 20 | 50 {
  if (!run.vision?.enabled || run.vision.mode === "off") return 0;
  if (!run.vision.enforceConcealment && !settings?.enforceIlluminationConcealment) return 0;

  const actorPositions = new Map<string, Position>();
  const actorFacings = new Map<string, number>();
  for (const c of run.combat.combatants) {
    actorPositions.set(c.id, c.position);
    if (c.facing !== undefined) actorFacings.set(c.id, c.facing);
  }
  const allSources = [
    ...run.vision.lightSources,
    ...collectCombatSpellLightSources(run.combat),
  ];
  const attackerObserver = combatantVisionObserver(run.combat.map, attacker, undefined, run.combat);

  return computeTargetConcealmentPercent({
    map: run.combat.map,
    attacker: attackerObserver,
    target: { position: target.position, size: target.size, elevationFeet: combatantElevationFeet(run.combat.map, target), invisible: isInvisibleInCombat(run.combat,target) },
    ambientLight: run.vision.ambientLight,
    lightSources: allSources,
    actorPositions,
    actorFacings,
    combat: run.combat,
  });
}

// =========================================================================
// Improviso ao Vivo (Onda D2) & Portas Interativas (Onda E)
// =========================================================================

export function spawnImprovisedUnitsInCombat(input: {
  run: GmEncounterRunData;
  label: string;
  source: GmUnitSource;
  team: "monsters" | "party";
  position: Position;
  control: GmUnitControl;
  hidden: boolean;
  quantity: number;
  notes?: string;
  creatures: Record<string, GmCreatureSpec>;
}): { run: GmEncounterRunData; summary: string; spawnedIds: string[] } {
  const next = structuredClone(input.run);
  const combat = next.combat;
  if (combat.pendingAoo || combat.pendingHellfireShield) {
    throw new Error("Resolva a reação pendente antes de inserir novas unidades.");
  }

  // Snapshot da criatura se vier da biblioteca da campanha
  if (input.source.kind === "creature") {
    const cr = input.creatures[input.source.creatureId];
    if (!cr) throw new Error("Criatura da campanha não encontrada.");
    next.creatureSnapshots[cr.id] = structuredClone(cr);
  }

  const qty = Math.max(1, Math.min(6, Math.round(input.quantity)));
  const occupied = occupiedTerrainKeys(combat);
  const spawnedIds: string[] = [];
  const prevTurnIndex = combat.turnIndex;
  const activeId = combat.initiative[prevTurnIndex]?.id;
  const rng = restoreRng(combat.rngState);

  for (let i = 0; i < qty; i += 1) {
    const unitId = `improv-${Date.now().toString(36)}-${i + 1}-${Math.floor(Math.random() * 999)}`;
    const unitLabel = qty > 1 ? `${input.label} ${i + 1}` : input.label;
    const spec: GmEncounterUnitSpec = {
      unitId,
      label: unitLabel,
      source: input.source,
      team: input.team,
      position: { ...input.position },
      control: input.control,
      ...(input.hidden ? { hidden: true } : {}),
      ...(input.notes ? { privateNotes: input.notes } : {}),
    };

    if (input.hidden) {
      next.hiddenUnits.push(spec);
      spawnedIds.push(unitId);
      continue;
    }

    const base = buildCombatantFromUnit(spec, next.creatureSnapshots, input.position);
    const pos = findNearestFreeSquare(combat.map, input.position, base.size, occupied);
    base.position = pos;
    base.flatFooted = true;
    for (const cell of cellKeysFor(combat.map, pos, base.size)) {
      occupied.add(cell);
    }

    const roll = rollD20(rng);
    const total = roll + base.initiativeBonus;
    combat.combatants.push(base);
    combat.initiative.push({ id: base.id, total, dex: base.abilities.dex });
    next.unitControl[base.id] = input.control;
    spawnedIds.push(base.id);
  }

  combat.rngState = rng.state();
  if (!input.hidden) {
    combat.initiative.sort((a, b) => b.total - a.total || b.dex - a.dex);
    const nextIdx = combat.initiative.findIndex((item) => item.id === activeId);
    if (nextIdx >= 0) {
      combat.turnIndex = nextIdx;
      const activeUnit = combat.combatants.find((c) => c.id === activeId);
      if (activeUnit?.attackSequence?.turnIndex === prevTurnIndex) {
        activeUnit.attackSequence = { ...activeUnit.attackSequence, turnIndex: nextIdx };
      }
    }
  }

  const summary = input.hidden
    ? `[Improviso GM] ${qty}× ${input.label} adicionado(s) como reforço oculto.`
    : `[Improviso] ${qty}× ${input.label} entrou em combate próximo a (${input.position.x}, ${input.position.y})!`;

  if (!input.hidden) {
    combat.log.push({ type: "reinforcement", message: summary });
  }

  return { run: syncRunVisionMemory(next), summary, spawnedIds };
}

export function spawnImprovisedNpcsInScene(input: {
  scene: GmSessionSceneState;
  label: string;
  source: GmUnitSource;
  team: "monsters" | "party";
  position: Position;
  hidden: boolean;
  quantity: number;
  notes?: string;
  creatures: Record<string, GmCreatureSpec>;
}): { scene: GmSessionSceneState; summary: string; spawnedIds: string[] } {
  const next = structuredClone(input.scene);
  const list = [...(next.sceneNpcs ?? [])];
  const map = next.sceneState.map;

  const occupied = new Set<string>([
    ...map.walls,
    ...Object.values(next.sceneState.placements).map((p) => keyOf(p.position)),
    ...list.map((n) => keyOf(n.position)),
  ]);

  const probeSpec: GmEncounterUnitSpec = {
    unitId: "probe",
    label: input.label,
    source: input.source,
    team: input.team,
    position: input.position,
    control: "manual",
  };
  const probe = buildCombatantFromUnit(probeSpec, input.creatures, input.position);

  const qty = Math.max(1, Math.min(6, Math.round(input.quantity)));
  const spawnedIds: string[] = [];

  for (let i = 0; i < qty; i += 1) {
    const id = `npc-tok-${Date.now().toString(36)}-${i + 1}-${Math.floor(Math.random() * 999)}`;
    const pos = findNearestFreeSquare(map, input.position, probe.size, occupied);
    occupied.add(keyOf(pos));
    const token: GmSceneNpcToken = {
      id,
      name: qty > 1 ? `${input.label} ${i + 1}` : input.label,
      team: input.team,
      position: pos,
      size: probe.size,
      ...(probe.miniId ? { miniId: probe.miniId } : {}),
      hidden: input.hidden,
      source: input.source,
      ...(input.notes ? { notes: input.notes } : {}),
    };
    list.push(token);
    spawnedIds.push(id);
  }

  next.sceneNpcs = list;
  const summary = input.hidden
    ? `[Cena GM] ${qty}× ${input.label} posicionado(s) oculto(s) na cena.`
    : `${qty}× ${input.label} apareceu na cena em (${input.position.x}, ${input.position.y}).`;
  return { scene: next, summary, spawnedIds };
}

/**
 * Alterna ou define o estado de uma porta baseada em célula (Onda E) atualizando
 * simultaneamente `customVisual.doors`, `map.walls` e `map.visionWalls` para que
 * o Cloud of War e o pathfinding respondam na hora!
 */
export function toggleDoorOnMapAndVisual(input: {
  map: ArenaMap;
  customVisual?: GmMapVisualSpec;
  cell: string;
  targetState?: "open" | "closed" | "locked";
}): {
  map: ArenaMap;
  customVisual: GmMapVisualSpec;
  summary: string;
  wasSecret: boolean;
} {
  if (!input.customVisual) {
    throw new Error("Este mapa não possui portas interativas editáveis.");
  }
  const nextVisual = structuredClone(input.customVisual);
  const door = nextVisual.doors.find((d) => d.cell === input.cell);
  if (!door) {
    throw new Error(`Nenhuma porta encontrada na célula ${input.cell}.`);
  }

  const wasSecret = door.state === "secret" || door.visibility === "gm-secret";
  const nextState: "open" | "closed" | "locked" =
    input.targetState ?? (door.state === "open" ? "closed" : "open");

  door.state = nextState;
  door.visibility = "public";

  const nextMap = structuredClone(input.map);
  const wallSet = new Set(nextMap.walls);
  const visionSet = new Set(nextMap.visionWalls ?? nextMap.walls);

  if (nextState === "open") {
    wallSet.delete(input.cell);
    visionSet.delete(input.cell);
  } else {
    wallSet.add(input.cell);
    visionSet.add(input.cell);
  }

  nextMap.walls = Array.from(wallSet).sort();
  nextMap.visionWalls = Array.from(visionSet).sort();

  const label = door.label ? ` "${door.label}"` : "";
  const statePt =
    nextState === "open" ? "aberta" : nextState === "locked" ? "trancada" : "fechada";
  const summary = wasSecret
    ? `Passagem secreta${label} em (${input.cell}) foi revelada e ${statePt}!`
    : `Porta${label} em (${input.cell}) agora está ${statePt}.`;

  return { map: nextMap, customVisual: nextVisual, summary, wasSecret };
}

/**
 * Gera chave determinística do `pendingAoo` atual para controle de timer opcional.
 */
export function pendingAooClockKey(combat: CombatState): string | null {
  const aoo = combat.pendingAoo;
  if (!aoo) return null;
  return `${combat.round}:${combat.log.length}:${aoo.reactorId}:${aoo.moverId}`;
}

/**
 * Sincroniza o relógio opcional de Ataque de Oportunidade no `GmEncounterRunData`.
 * Por padrão (`settings.aooTimerSeconds` ausente/null), NENHUM timer ou prazo é criado.
 */
export function syncRunAooClock(
  run: GmEncounterRunData,
  settings: Pick<GmCampaignSettings, "aooTimerSeconds"> | null | undefined,
  now: Date,
): GmEncounterRunData {
  const next = structuredClone(run);
  const key = pendingAooClockKey(next.combat);
  const timerSeconds = settings?.aooTimerSeconds ?? null;

  if (!key || !timerSeconds || timerSeconds <= 0) {
    if (next.clock) {
      delete next.clock.aooKey;
      delete next.clock.aooDeadlineAt;
      delete next.clock.aooRemainingMs;
    }
    return next;
  }

  const clock = { ...(next.clock ?? {}) };
  if (clock.aooKey !== key) {
    const durationMs = Math.round(timerSeconds * 1000);
    clock.aooKey = key;
    clock.aooRemainingMs = durationMs;
    clock.aooDeadlineAt = clock.pausedAt
      ? undefined
      : new Date(now.getTime() + durationMs).toISOString();
    if (!clock.aooDeadlineAt) delete clock.aooDeadlineAt;
  }
  next.clock = clock;
  return next;
}

/**
 * Congela o relógio da run (incluindo o timer opcional de AoO) ao pausar a sessão.
 */
export function pauseRunClock(run: GmEncounterRunData, now: Date): GmEncounterRunData {
  const next = structuredClone(run);
  const clock = { ...(next.clock ?? {}) };
  const nowMs = now.getTime();
  if (clock.aooDeadlineAt) {
    const deadlineMs = Date.parse(clock.aooDeadlineAt);
    clock.aooRemainingMs = Number.isFinite(deadlineMs)
      ? Math.max(0, deadlineMs - nowMs)
      : (clock.aooRemainingMs ?? 0);
    delete clock.aooDeadlineAt;
  }
  clock.pausedAt = now.toISOString();
  next.clock = clock;
  return next;
}

/**
 * Retoma o relógio da run a partir do saldo congelado (inclusive timer opcional de AoO).
 */
export function resumeRunClock(
  run: GmEncounterRunData,
  settings: Pick<GmCampaignSettings, "aooTimerSeconds"> | null | undefined,
  now: Date,
): GmEncounterRunData {
  const next = structuredClone(run);
  const clock = { ...(next.clock ?? {}) };
  delete clock.pausedAt;
  const key = pendingAooClockKey(next.combat);
  const timerSeconds = settings?.aooTimerSeconds ?? null;

  if (key && timerSeconds && timerSeconds > 0) {
    const remainingMs =
      clock.aooKey === key && typeof clock.aooRemainingMs === "number"
        ? Math.max(0, clock.aooRemainingMs)
        : Math.round(timerSeconds * 1000);
    clock.aooKey = key;
    clock.aooRemainingMs = remainingMs;
    clock.aooDeadlineAt = new Date(now.getTime() + remainingMs).toISOString();
  } else {
    delete clock.aooKey;
    delete clock.aooDeadlineAt;
    delete clock.aooRemainingMs;
  }

  next.clock = clock;
  return next;
}
