/**
 * P3B isolated engine adapter for Summon Nature's Ally I-IX & Summon Monster I-IX.
 *
 * Isolation note (parallel worktree boundary):
 * Shared combat runtime (`lib/rules/combat/engine.ts`) is owned by another
 * parallel track and intentionally untouched here. This module mirrors the exact
 * canonical preflight/debit/pendingSpellCast/enginePilot contract so that once a
 * cast starts, ALL turn execution, concentration checks on damage, subturn
 * boundaries, automatic perception-limited AI, death/expiry/encounter-close
 * cleanup, and R4 mutual-exclusion run directly through the real `engine.ts`
 * (`applyVerifiedSnaEngineHostAction`, `prepareVerifiedSnaEngineBoundary`,
 * `prepareVerifiedSnaEngineSystemTransition`, `prepareVerifiedSnaEngineAbandonCast`,
 * `prepareVerifiedSnaEngineEncounterClose`).
 *
 * Future post-merge connection point in `lib/rules/combat/engine.ts`:
 * Replace the local threat/debit mirrors with shared internal exports
 * (`threatenedByEnemy`, `resolveExactPreparedEntry`, `debitExactPreparedEntry`,
 * `spendFullRoundCastAction`) and route `prepareVerifiedP3bEngine*` through
 * `engine.ts` directly.
 */
import { canAct, hasCondition, isHelpless, isOutOfFight, isSwarmCreature } from "@/lib/rules/conditions";
import { effectiveAbilityScore, isGloballyGrappled } from "@/lib/rules/combat/maneuvers";
import { isSlowed } from "@/lib/rules/combat/monster-specials";
import { effectiveSpellCasterLevel } from "@/lib/rules/combat/spell-cast-metrics";
import { restoreRng, rollDie } from "@/lib/rules/dice";
import { distanceFeet } from "@/lib/rules/grid";
import { hasBlockingPendingRolls, hasPendingCombatResolution } from "@/lib/rules/interactive-rolls/core";
import { hasActiveBlink, isCellSuppressedByAntimagic, isCombatantSilenced } from "@/lib/rules/spells/p2-rules";
import { computeSpellRangeFeet } from "@/lib/rules/spells/runtime-contract";
import { hasCombatLineOfEffect, isCombatantThreatenedBy } from "@/lib/rules/terrain";
import { canCastSpellInCurrentForm } from "@/lib/rules/transformation";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import type { CombatState, Combatant, Position } from "@/lib/rules/types";
import { SUMMON_OPTIONS, spellTier, type Alignment, type SummonSpellId, type Tier } from "./catalog";
import {
  prepareSummonHostCompletion,
  prepareSummonHostStart,
  prepareSummonHostTransition,
  replayAuthoritativeSummonLifecycle,
  summonHostStateFingerprint,
  type SummonHostDependencies,
  type SummonHostLocator,
  type SummonHostRecord,
} from "./host-lifecycle";
import {
  prepareTemporarySummonStateCommit,
  summonOccurrenceId,
  validateTemporarySummonLedgerForHost,
} from "./state-reducer";
import {
  currentSummonSubturnActorId,
  isConfirmedSummonSchedulerDecision,
  prepareSummonSubturn,
} from "./subturn-scheduler";
import {
  canonicalSummonPlacementCells,
  validateSummonPlacementGroup,
  verifiedSummonCompendiumDef,
  type LockedSummonCastRecord,
  type SummonCastCanonicalBridge,
  type SummonCastHost,
} from "./cast-transaction";
import {
  isSpellSourceLegalForSummon,
  isSummonOptionDryFlatEligible,
  summonCountForTiers,
  summonOptionLabelPt,
  type SummonSpellSource,
} from "./templates";

export interface P3bCanonicalEngineHost extends Pick<SummonCastHost, "readLocked"> {
  verifySummonSourceAndFocus(
    record: Readonly<SummonHostRecord>,
    actor: Readonly<Combatant>,
    intent: {
      spellId: SummonSpellId;
      spellSource: SummonSpellSource;
      preparedEntryId?: string;
      spontaneousCircle?: Tier;
      spontaneousConversion?: "druid-sna";
    },
  ): {
    focusOrComponentsVerified: true;
    deityAlignment?: Alignment;
    divineNoDeity?: boolean;
    spontaneousSpellKnown?: true;
  } | null;
  inspectGeometry(
    record: Readonly<SummonHostRecord>,
  ): (NonNullable<ReturnType<SummonCastCanonicalBridge["inspectGeometry"]>> & { brightLightingVerified: true }) | null;
}

export type P3bEngineProposal = {
  readonly kind: "p3b-engine-proposal";
  readonly executable: false;
  readonly expectedRevision: number;
  readonly nextRevision: number;
  readonly state: CombatState;
  readonly noOpReplay: boolean;
};

const confirmedP3bProposals = new WeakSet<object>();

export function isConfirmedP3bEngineProposal(v: object): boolean {
  return confirmedP3bProposals.has(v);
}

function freezeDeep<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freezeDeep(child);
  }
  return value;
}

function confirmProposal(state: CombatState, revision: number, noOp = false): P3bEngineProposal {
  const proposal: P3bEngineProposal = freezeDeep({
    kind: "p3b-engine-proposal" as const,
    executable: false as const,
    expectedRevision: revision,
    nextRevision: noOp ? revision : revision + 1,
    state: structuredClone(state),
    noOpReplay: noOp,
  });
  confirmedP3bProposals.add(proposal);
  return proposal;
}

function progressionListForSource(source: SummonSpellSource): string {
  return source.startsWith("domain:") ? "cleric" : source;
}

function canStartFullRoundCastMirror(actor: Combatant): boolean {
  return (
    !actor.usedStandard &&
    !actor.usedMove &&
    !actor.usedFullRound &&
    !actor.movedThisTurn &&
    !isSlowed(actor) &&
    !hasCondition(actor, "staggered") &&
    !hasCondition(actor, "disabled")
  );
}

function canThreatenMirror(c: Combatant, state: CombatState): boolean {
  if (isSwarmCreature(c) || isGloballyGrappled(state, c.id)) return false;
  if (c.restraint || hasCondition(c, "pinned") || hasCondition(c, "rebuked") || isHelpless(c)) {
    return false;
  }
  const hasMelee = c.attacks.some((a) => a.kind === "melee") || Boolean(c.eldritchGlaiveActive);
  return hasMelee && !isOutOfFight(c);
}

function isThreatenedByEnemyMirror(state: CombatState, actor: Combatant): boolean {
  return state.combatants.some((enemy) => {
    if (enemy.team === actor.team || !canThreatenMirror(enemy, state)) return false;
    const reach = enemy.eldritchGlaiveActive
      ? Math.max(enemy.reachFeet, enemy.eldritchGlaiveActive.reachFeet)
      : enemy.reachFeet;
    return isCombatantThreatenedBy(state, actor, enemy, reach);
  });
}

function hasPendingBoundaryAtCurrent(state: CombatState): boolean {
  const b = state.temporarySummonsHost?.enginePilot?.pendingBoundary;
  return Boolean(b && b.round === state.round && b.turnIndex === state.turnIndex);
}

function verifyLocked(
  state: CombatState,
  loc: SummonHostLocator,
  host: P3bCanonicalEngineHost,
  system = false,
): LockedSummonCastRecord | null {
  const lock = host.readLocked(loc);
  const r = lock?.record;
  if (
    !lock?.authorityValid ||
    !r ||
    r.sessionId !== loc.sessionId ||
    r.encounterId !== loc.encounterId ||
    r.casterTurn !== state.round ||
    !Number.isSafeInteger(r.revision) ||
    r.revision < 0 ||
    r.revision >= Number.MAX_SAFE_INTEGER ||
    r.revision !== loc.expectedRevision ||
    (!system && lock.visibilityPolicy !== "host-full-disclosure") ||
    (system ? !r.systemTransitionAuthorized : !r.actorAuthorized || !r.lease.active || r.lease.actorId !== loc.actorId) ||
    summonHostStateFingerprint(r.state) !== summonHostStateFingerprint(state) ||
    !validateTemporarySummonLedgerForHost(state)
  ) {
    return null;
  }
  const pilot = state.temporarySummonsHost?.enginePilot;
  if (
    pilot &&
    (!r.row ||
      r.row.actionId !== loc.actionId ||
      r.row.casterActorId !== loc.actorId ||
      pilot.occurrenceId !== summonOccurrenceId(r.row) ||
      (pilot.pendingBoundary && !hasPendingBoundaryAtCurrent(state)))
  ) {
    return null;
  }
  return lock;
}

function validFlatScene(state: CombatState): boolean {
  return (
    !state.map.terrainLayout &&
    state.map.ceilingFeet === undefined &&
    !state.map.transparentWalls?.length &&
    !state.map.visionWalls?.length &&
    !state.combatants.some((c) => Boolean(c.flight?.elevationFeet)) &&
    state.map.width > 0 &&
    state.map.height > 0
  );
}

export interface P3bEngineStartInput extends SummonHostLocator {
  spellId: SummonSpellId;
  spellSource: SummonSpellSource;
  optionKey: string;
  optionTier: Tier;
  preparedEntryId?: string;
  spontaneousCircle?: Tier;
  spontaneousConversion?: "druid-sna";
  allowVerifiedTemplates?: boolean;
}

/**
 * Starts a verified 1-round Summon Nature's Ally or Summon Monster cast.
 * Atomically debits the exact prepared/domain/spontaneous slot + full-round
 * action, stamps `pendingSpellCast.summonHostPilot` and `enginePilot`, and
 * never rolls quantity or creates creatures until next caster anchor.
 */
export function prepareVerifiedP3bEngineStart(
  state: CombatState,
  input: P3bEngineStartInput,
  host: P3bCanonicalEngineHost,
): P3bEngineProposal | null {
  const lock = verifyLocked(state, input, host, false);
  if (!lock) return null;
  const r = lock.record;
  if (r.row) {
    // Idempotent replay only if the exact same start intent already committed.
    const sameStart =
      r.row.start.expectedRevision === input.expectedRevision &&
      r.row.start.spellId === input.spellId &&
      r.row.start.spellSource === input.spellSource &&
      r.row.start.optionKey === input.optionKey &&
      r.row.start.optionTier === input.optionTier &&
      (input.spontaneousCircle !== undefined
        ? r.row.preparedEntryId === `spontaneous:${input.spellSource}:${input.spontaneousCircle}`
        : r.row.preparedEntryId === input.preparedEntryId);
    return sameStart && state.temporarySummonsHost?.enginePilot
      ? confirmProposal(state, input.expectedRevision, true)
      : null;
  }

  if (
    lock.boundary !== "normal-turn" ||
    state.status !== "active" ||
    state.initiative[state.turnIndex]?.id !== input.actorId ||
    currentSummonSubturnActorId(state) ||
    hasBlockingPendingRolls(state) ||
    hasPendingCombatResolution(state) ||
    state.temporarySummonsHost?.enginePilot ||
    state.interactiveRolls?.pendingR4Cast ||
    !validFlatScene(state) ||
    !lock.reservedActorNamespace
  ) {
    return null;
  }

  const activeOccurrences = Object.values(state.temporarySummonsHost?.occurrences ?? {}).map((o) =>
    replayAuthoritativeSummonLifecycle(o.row),
  );
  if (activeOccurrences.some((p) => !p || p.kind === "casting" || (p.kind === "completed" && p.actors.length > 0))) {
    return null;
  }

  const spell = spellTier(input.spellId);
  const def = verifiedSummonCompendiumDef(input.spellId);
  if (!spell || !def || !isSpellSourceLegalForSummon(input.spellId, input.spellSource)) return null;
  if (def.levelsByList[input.spellSource] !== spell.tier) return null;

  const count = summonCountForTiers(spell.tier, input.optionTier);
  if (!count) return null;

  const option = SUMMON_OPTIONS.find(
    (o) => o.family === spell.family && o.tier === input.optionTier && o.key === input.optionKey,
  );
  if (!option || !isSummonOptionDryFlatEligible(option, { allowTemplates: Boolean(input.allowVerifiedTemplates) })) {
    return null;
  }

  const actor = state.combatants.find((c) => c.id === input.actorId);
  const progId = progressionListForSource(input.spellSource);
  const progressions = actor?.casterProgressions?.filter((p) => p.listId === progId) ?? [];
  const progression = progressions[0];
  if (
    !actor ||
    actor.kind !== "pc" ||
    actor.ownerId !== r.lease.controllerId ||
    progressions.length !== 1 ||
    !progression ||
    progression.maxUnlockedCircle < spell.tier ||
    actor.pendingSpellCast ||
    !canAct(actor) ||
    !canStartFullRoundCastMirror(actor) ||
    !canCastSpellInCurrentForm(actor).allowed ||
    effectiveAbilityScore(actor, progression.spellAbility) < 10 + spell.tier ||
    actor.restraint ||
    isGloballyGrappled(state, actor.id) ||
    isCombatantSilenced(state, actor) ||
    isCellSuppressedByAntimagic(state, actor.position) ||
    hasCondition(actor, "deafened") ||
    hasActiveBlink(actor, visionMagicSuppressedAt(state, actor)) ||
    isThreatenedByEnemyMirror(state, actor)
  ) {
    return null;
  }

  // Arcane summons carry somatic components; fail closed when ASF > 0.
  if (progression.caster === "arcane" && (actor.arcaneSpellFailurePercent ?? 0) > 0) {
    return null;
  }

  const isSpontaneousClass = input.spellSource === "sorcerer" || input.spellSource === "bard";
  if (isSpontaneousClass) {
    if (progression.casting !== "spontaneous" || input.spontaneousCircle !== spell.tier || input.spontaneousConversion) {
      return null;
    }
  } else {
    if (progression.casting !== "prepared" || !input.preparedEntryId) return null;
    const matching = actor.preparedEntries?.filter((e) => e.entryId === input.preparedEntryId) ?? [];
    if (matching.length !== 1) return null;
  }

  const sourceFacts = host.verifySummonSourceAndFocus(r, actor, {
    spellId: input.spellId,
    spellSource: input.spellSource,
    preparedEntryId: input.preparedEntryId,
    spontaneousCircle: input.spontaneousCircle,
    spontaneousConversion: input.spontaneousConversion,
  });
  if (!sourceFacts?.focusOrComponentsVerified) return null;
  if (isSpontaneousClass && !sourceFacts.spontaneousSpellKnown) return null;

  const geometry = host.inspectGeometry(r);
  if (!geometry?.brightLightingVerified) return null;

  const effectiveCl = effectiveSpellCasterLevel(actor, progression.casterLevel);
  if (!canonicalSummonPlacementCells(r, actor, geometry, input.spellId, effectiveCl).length) {
    return null;
  }

  const startIntent = {
    sessionId: input.sessionId,
    encounterId: input.encounterId,
    actionId: input.actionId,
    actorId: input.actorId,
    expectedRevision: input.expectedRevision,
    preparedEntryId: isSpontaneousClass ? `spontaneous:${input.spellSource}:${spell.tier}` : input.preparedEntryId!,
    spellId: input.spellId,
    optionKey: input.optionKey,
    optionTier: input.optionTier,
    count,
    spellSource: input.spellSource,
    ...(isSpontaneousClass ? { spontaneousCircle: spell.tier } : {}),
    ...(input.spontaneousConversion ? { spontaneousConversion: input.spontaneousConversion } : {}),
    ...(input.allowVerifiedTemplates && option.template ? { allowVerifiedTemplates: true } : {}),
    allowExpandedHostScope: true,
  };

  const deps: SummonHostDependencies = {
    readCurrent: () => r,
    deriveStartFacts: () => ({
      actionAndSlotAuthorized: true,
      componentsAvailable: true,
      canConcentrate: true,
      startEnvironmentVerified: true,
      actorIdNamespace: lock.reservedActorNamespace!,
      casterLevelBeforeNegativeLevels: progression.casterLevel,
      effectiveCasterLevel: effectiveCl,
      deityAlignment: sourceFacts.deityAlignment,
      divineNoDeity: sourceFacts.divineNoDeity,
      spontaneousSpellKnown: sourceFacts.spontaneousSpellKnown,
    }),
    deriveCompletionFacts: () => null,
    deriveTransitionFacts: () => null,
  };

  const delta = prepareSummonHostStart(startIntent, deps);
  if (delta.kind !== "prepared-host-delta") return null;

  const fresh = verifyLocked(state, input, host, false);
  if (!fresh || fresh.record.revision !== r.revision) return null;

  const committed = prepareTemporarySummonStateCommit(input, delta, {
    readCurrent: () => fresh.record,
    prepareCanonicalDebit: (before, spend) => {
      if (!("entryId" in spend)) return null;
      const copy = structuredClone(before) as Combatant;
      if (spend.mode === "spontaneous-slot") {
        const slot = copy.spellSlots?.find((s) => s.level === spend.circle);
        if (!slot || slot.remaining < 1) return null;
        slot.remaining -= 1;
      } else {
        const entry = copy.preparedEntries?.find((e) => e.entryId === spend.entryId);
        if (!entry || entry.spent) return null;
        entry.spent = true;
        const proj = copy.spells.find((s) => s.id === entry.spellId && s.remaining > 0);
        if (proj) proj.remaining -= 1;
      }
      copy.usedFullRound = true;
      copy.usedStandard = true;
      copy.usedMove = true;
      return copy;
    },
  });
  if (committed.kind !== "prepared-state") return null;

  const next = structuredClone(committed.state);
  const row = Object.values(next.temporarySummonsHost!.occurrences).find(
    (o) => o.row.actionId === input.actionId && o.row.casterActorId === input.actorId,
  )?.row;
  const nextActor = next.combatants.find((c) => c.id === input.actorId);
  if (!row || !nextActor || nextActor.pendingSpellCast) return null;

  next.temporarySummonsHost = {
    ...next.temporarySummonsHost!,
    enginePilot: {
      schemaVersion: 1,
      occurrenceId: summonOccurrenceId(row),
      startRevision: committed.nextRevision,
      ...(count !== "one" ? { multiCreatureEnabled: true as const } : {}),
    },
  };
  nextActor.pendingSpellCast = {
    summonHostPilot: true,
    spellId: input.spellId,
    preparedEntryId: row.preparedEntryId,
    casterLevel: row.start.casterLevel,
    spellAbility: progression.spellAbility,
    spellLevel: spell.tier,
    startedRound: next.round,
    lastChanneledRound: next.round,
    roundsTotal: 1,
    roundsCompleted: 1,
  };
  next.log.push({
    type: "cast",
    actorId: nextActor.id,
    tag: "p3b-summon-host",
    message: `${nextActor.name} inicia ${def.namePt} (1 rodada completa · ${summonOptionLabelPt(option)}).`,
  });
  return confirmProposal(next, input.expectedRevision);
}

function inspectContinuousConcentration(
  state: CombatState,
  r: SummonHostRecord,
  host: P3bCanonicalEngineHost,
): { status: "maintained" | "interrupted" | "manual"; spellTierNum?: Tier } {
  const row = r.row;
  const pilot = state.temporarySummonsHost?.enginePilot;
  if (!row || !pilot || pilot.occurrenceId !== summonOccurrenceId(row) || pilot.startRevision !== row.start.expectedRevision + 1) {
    return { status: "manual" };
  }
  const spell = spellTier(row.start.spellId);
  if (!spell) return { status: "manual" };
  const actor = state.combatants.find((c) => c.id === row.casterActorId);
  const pending = actor?.pendingSpellCast;
  if (!actor || !pending) return { status: "interrupted", spellTierNum: spell.tier };
  if (
    !pending.summonHostPilot ||
    pending.spellId !== row.start.spellId ||
    pending.preparedEntryId !== row.preparedEntryId ||
    pending.startedRound !== row.start.casterTurn ||
    pending.spellLevel !== spell.tier ||
    pending.casterLevel !== row.start.casterLevel ||
    pending.pendingDamageChecks?.length
  ) {
    return { status: "manual" };
  }
  if (
    hasCondition(actor, "deafened") ||
    hasActiveBlink(actor, visionMagicSuppressedAt(state, actor)) ||
    isCellSuppressedByAntimagic(state, actor.position) ||
    !canCastSpellInCurrentForm(actor).allowed ||
    isGloballyGrappled(state, actor.id)
  ) {
    return { status: "manual" };
  }
  const isSpontaneous = row.preparedEntryId.startsWith("spontaneous:");
  const verified = host.verifySummonSourceAndFocus(r, actor, {
    spellId: row.start.spellId,
    spellSource: row.start.spellSource,
    preparedEntryId: isSpontaneous ? undefined : row.preparedEntryId,
    spontaneousCircle: isSpontaneous ? spell.tier : undefined,
  });
  if (!verified?.focusOrComponentsVerified) return { status: "manual" };
  const maintained = canAct(actor) && !isCombatantSilenced(state, actor);
  return { status: maintained ? "maintained" : "interrupted", spellTierNum: spell.tier };
}

/**
 * Authoritative host count roll for `1d3` / `1d4+1` summons at the exact
 * completion boundary (`before-anchor`). Never accepts a client-chosen die,
 * never rolls before casting finishes or after concentration fails, and is
 * strictly idempotent once persisted in `enginePilot.countRoll`.
 */
export function prepareVerifiedP3bCountRoll(
  state: CombatState,
  input: SummonHostLocator,
  host: P3bCanonicalEngineHost,
): P3bEngineProposal | null {
  const lock = verifyLocked(state, input, host, false);
  if (!lock) return null;
  const r = lock.record;
  const row = r.row;
  const pilot = state.temporarySummonsHost?.enginePilot;
  if (!row || !pilot || !hasPendingBoundaryAtCurrent(state) || lock.boundary !== "before-anchor") return null;
  if (row.start.count === "one") return null;

  const plan = replayAuthoritativeSummonLifecycle(row);
  if (!plan || plan.kind !== "casting") return null;

  if (pilot.countRoll) {
    return confirmProposal(state, input.expectedRevision, true);
  }

  const decision = prepareSummonSubturn(input.expectedRevision, {
    readCurrent: () => ({ state, revision: input.expectedRevision, boundary: "before-anchor" }),
  });
  if (!isConfirmedSummonSchedulerDecision(decision) || decision.kind !== "lifecycle" || decision.operation !== "complete") {
    return null;
  }

  const concentration = inspectContinuousConcentration(state, r, host);
  if (concentration.status !== "maintained") return null;

  const geometry = host.inspectGeometry(r);
  if (!geometry?.brightLightingVerified) return null;

  const next = structuredClone(state);
  const rng = restoreRng(next.rngState);
  const sides = row.start.count === "d3" ? 3 : 4;
  const die = rollDie(rng, sides);
  const count = row.start.count === "d3" ? die : die + 1;
  next.rngState = rng.state();
  next.temporarySummonsHost = {
    ...next.temporarySummonsHost!,
    enginePilot: {
      ...next.temporarySummonsHost!.enginePilot!,
      countRoll: {
        die,
        count,
        rolledAtRound: next.round,
        rolledAtRevision: input.expectedRevision + 1,
      },
    },
  };
  const def = verifiedSummonCompendiumDef(row.start.spellId);
  const spell = spellTier(row.start.spellId);
  const opt = spell
    ? SUMMON_OPTIONS.find((o) => o.family === spell.family && o.tier === row.start.optionTier && o.key === row.start.optionKey)
    : undefined;
  const actor = next.combatants.find((c) => c.id === row.casterActorId);
  next.log.push({
    type: "cast",
    actorId: row.casterActorId,
    tag: "p3b-summon-count",
    dice: [{ sides, value: die }],
    bonus: row.start.count === "d4+1" ? 1 : 0,
    total: count,
    message: `${actor?.name ?? "Conjurador"} conclui ${def?.namePt ?? row.start.spellId}: ${row.start.count === "d3" ? "1d3" : "1d4+1"} = ${count} × ${opt ? summonOptionLabelPt(opt) : row.start.optionKey}.`,
  });
  return confirmProposal(next, input.expectedRevision);
}

/**
 * Completes a verified P3B summon cast at the next caster anchor boundary,
 * spawning 1..5 temporary creatures (with mandatory SRD Celestial/Fiendish
 * templates when applicable) or settling verified concentration interruption.
 */
export function prepareVerifiedP3bEngineCompletion(
  state: CombatState,
  input: SummonHostLocator & { positions: readonly Position[] },
  host: P3bCanonicalEngineHost,
): P3bEngineProposal | null {
  const lock = verifyLocked(state, input, host, false);
  if (!lock) return null;
  const r = lock.record;
  const row = r.row;
  const pilot = state.temporarySummonsHost?.enginePilot;
  if (!row || !pilot) return null;

  const previousComplete = row.history.find((e) => e.kind === "complete");
  if (previousComplete?.kind === "complete") {
    const samePositions =
      previousComplete.snapshot.expectedRevision === input.expectedRevision &&
      previousComplete.snapshot.positions.length === input.positions.length &&
      previousComplete.snapshot.positions.every(
        (p, idx) => p.x === input.positions[idx]!.x && p.y === input.positions[idx]!.y,
      );
    return samePositions ? confirmProposal(state, input.expectedRevision, true) : null;
  }

  if (!hasPendingBoundaryAtCurrent(state) || lock.boundary !== "before-anchor") return null;

  const decision = prepareSummonSubturn(input.expectedRevision, {
    readCurrent: () => ({ state, revision: input.expectedRevision, boundary: "before-anchor" }),
  });
  if (
    !isConfirmedSummonSchedulerDecision(decision) ||
    decision.kind !== "lifecycle" ||
    decision.operation !== "complete" ||
    decision.occurrenceId !== summonOccurrenceId(row)
  ) {
    return null;
  }

  const concentration = inspectContinuousConcentration(state, r, host);
  if (concentration.status === "manual") return null;

  const geometry = host.inspectGeometry(r);
  const actor = state.combatants.find((c) => c.id === row.casterActorId);
  if (!actor) return null;

  let canonicalCountDie: number | undefined;
  if (concentration.status === "maintained") {
    if (!geometry?.brightLightingVerified) return null;
    const validCells = canonicalSummonPlacementCells(r, actor, geometry, row.start.spellId, row.start.casterLevel);
    if (row.start.count === "one") {
      if (!validateSummonPlacementGroup(input.positions, validCells, 1)) return null;
    } else {
      const roll = pilot.countRoll;
      if (!roll) return null;
      const expected = row.start.count === "d3" ? roll.die : roll.die + 1;
      if (roll.count !== expected) return null;
      if (!validateSummonPlacementGroup(input.positions, validCells, roll.count)) return null;
      canonicalCountDie = roll.die;
    }
  } else {
    // Concentration failed: do not pass a count die.
    canonicalCountDie = undefined;
  }

  const deps: SummonHostDependencies = {
    readCurrent: () => r,
    deriveStartFacts: () => null,
    deriveCompletionFacts: () => ({
      uninterrupted: concentration.status === "maintained",
      concentrationSucceeded: concentration.status === "maintained",
      canonicalCountDie,
      countLedgerVerified: true,
      knownCells: geometry?.knownCells ?? [],
      aquaticCells: [],
      environmentVerified: geometry?.environmentVerified === true,
      placementSupported: geometry?.placementSupported === true,
    }),
    deriveTransitionFacts: () => null,
  };

  const delta = prepareSummonHostCompletion(input, input.positions, deps);
  if (delta.kind !== "prepared-host-delta") return null;

  const fresh = verifyLocked(state, input, host, false);
  if (!fresh || fresh.record.revision !== r.revision) return null;

  const committed = prepareTemporarySummonStateCommit(input, delta, {
    readCurrent: () => fresh.record,
    prepareCanonicalDebit: () => null,
  });
  if (committed.kind !== "prepared-state") return null;

  const next = structuredClone(committed.state);
  const nextActor = next.combatants.find((c) => c.id === row.casterActorId);
  if (nextActor?.pendingSpellCast?.summonHostPilot) {
    delete nextActor.pendingSpellCast;
  }
  if (next.temporarySummonsHost?.enginePilot?.countRoll) {
    const { countRoll, ...pilotRest } = next.temporarySummonsHost.enginePilot;
    void countRoll;
    next.temporarySummonsHost = { ...next.temporarySummonsHost, enginePilot: pilotRest };
  }
  if (delta.actorsToCreate.length > 0) {
    const def = verifiedSummonCompendiumDef(row.start.spellId);
    const names = delta.actorsToCreate.map((a) => a.combatant.name);
    next.log.push({
      type: "cast",
      actorId: row.casterActorId,
      tag: "p3b-summon-complete",
      message: `${nextActor?.name ?? "Conjurador"} invoca ${names.length > 1 ? `${names.length} × ${names[0]}` : names[0]} (${def?.namePt ?? row.start.spellId}; duração ${row.start.casterLevel} rodada(s)).`,
    });
  }
  return confirmProposal(next, input.expectedRevision);
}

/**
 * Checks whether the authorized caster can legally dismiss `(D)` the active
 * temporary summon occurrence on their normal turn (standard action, verbal
 * access, not silenced/AMF, at least one active summoned actor in close range
 * and Line of Effect).
 */
export function canCasterDismissActiveSummon(
  state: CombatState,
  actorId: string,
  controllerId: string,
): boolean {
  const ledger = state.temporarySummonsHost;
  const pilot = ledger?.enginePilot;
  if (!ledger || !pilot || state.status !== "active") return false;
  if (hasPendingBoundaryAtCurrent(state) || currentSummonSubturnActorId(state)) return false;
  if (hasBlockingPendingRolls(state) || hasPendingCombatResolution(state)) return false;
  if (state.initiative[state.turnIndex]?.id !== actorId) return false;
  const occ = ledger.occurrences[pilot.occurrenceId];
  if (!occ || occ.row.casterActorId !== actorId || occ.row.controllerId !== controllerId || !occ.activeActorIds.length) {
    return false;
  }
  const plan = replayAuthoritativeSummonLifecycle(occ.row);
  if (!plan || plan.kind !== "completed" || !plan.actors.length) return false;
  const caster = state.combatants.find((c) => c.id === actorId);
  if (
    !caster ||
    !canAct(caster) ||
    caster.usedStandard ||
    caster.usedFullRound ||
    isSlowed(caster) ||
    hasCondition(caster, "disabled") ||
    hasCondition(caster, "staggered") ||
    isCombatantSilenced(state, caster) ||
    isCellSuppressedByAntimagic(state, caster.position)
  ) {
    return false;
  }
  const def = verifiedSummonCompendiumDef(occ.row.start.spellId);
  if (!def) return false;
  const rangeFeet = computeSpellRangeFeet(def.range, 0, occ.row.start.casterLevel);
  return occ.activeActorIds.some((id) => {
    const unit = state.combatants.find((c) => c.id === id);
    return Boolean(
      unit &&
        distanceFeet(caster.position, unit.position) <= rangeFeet &&
        hasCombatLineOfEffect(state, caster.position, unit.position),
    );
  });
}

/**
 * Voluntary SRD `(D)` dismissal by the authorized caster on their normal turn:
 * spends a standard action, despawns the entire active group without refunding
 * the spell slot or awarding XP/loot, and releases `enginePilot` while keeping
 * immutable tombstones.
 */
export function prepareVerifiedP3bEngineDismiss(
  state: CombatState,
  input: SummonHostLocator,
  host: P3bCanonicalEngineHost,
): P3bEngineProposal | null {
  const lock = verifyLocked(state, input, host, false);
  if (!lock) return null;
  const r = lock.record;
  const row = r.row;
  if (!row || !canCasterDismissActiveSummon(state, input.actorId, r.lease.controllerId)) {
    return null;
  }

  const deps: SummonHostDependencies = {
    readCurrent: () => r,
    deriveStartFacts: () => null,
    deriveCompletionFacts: () => null,
    deriveTransitionFacts: () => ({
      kind: "despawn",
      despawnReason: "dismissed",
      dismissalAccessVerified: true,
      verified: true,
    }),
  };

  const delta = prepareSummonHostTransition(input, deps);
  if (delta.kind !== "prepared-host-delta" || delta.noOpReplay) return null;

  const fresh = verifyLocked(state, input, host, false);
  if (!fresh || fresh.record.revision !== r.revision) return null;

  const committed = prepareTemporarySummonStateCommit(input, delta, {
    readCurrent: () => fresh.record,
    prepareCanonicalDebit: (before, intent) => {
      if (!("actionKind" in intent) || intent.actionKind !== "standard" || "entryId" in intent) return null;
      const copy = structuredClone(before) as Combatant;
      if (copy.usedStandard || copy.usedFullRound) return null;
      copy.usedStandard = true;
      return copy;
    },
  });
  if (committed.kind !== "prepared-state") return null;

  const next = structuredClone(committed.state);
  const { enginePilot, scheduler, ...tombstones } = next.temporarySummonsHost!;
  void enginePilot;
  void scheduler;
  next.temporarySummonsHost = tombstones;

  const def = verifiedSummonCompendiumDef(row.start.spellId);
  const caster = next.combatants.find((c) => c.id === row.casterActorId);
  next.log.push({
    type: "cast",
    actorId: row.casterActorId,
    tag: "p3b-summon-dismiss",
    message: `${caster?.name ?? "Conjurador"} dispensa ${def?.namePt ?? row.start.spellId} (ação padrão).`,
  });
  return confirmProposal(next, input.expectedRevision);
}
