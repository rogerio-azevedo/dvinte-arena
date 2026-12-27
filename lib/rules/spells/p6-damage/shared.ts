import { effectiveBab } from "../../base-attack";
import { abilityModifier, SIZE_ATTACK_MOD } from "../../character";
import {
  SAVE_LABEL,
  applyReflexDamageWithEvasion,
  effectiveSaveBreakdownDetailed,
  immunityReasonForSave,
  type SaveContext,
} from "../../checks";
import { penetrationBonus, spellFocusBonus } from "../../combat/feats";
import { effectiveAbilityScore } from "../../combat/maneuvers";
import { collectBurstCells, inConeArea } from "../../combat/monster-specials";
import { preparedSpellCastMetrics } from "../../combat/spell-cast-metrics";
import { hasCondition, isImmuneToCriticalHits } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import { distanceFeet, keyOf } from "../../grid";
import { combatantAcFast } from "../../stat-breakdowns";
import {
  combatCoverBonus,
  combatantElevationFeet,
  dnd3dGridFeet,
  footprintCells,
  hasCombatLineOfEffect,
  isCombatThreatenedBy,
  verticalSpaceFeet,
} from "../../terrain";
import { canCastSpellInCurrentForm } from "../../transformation";
import type {
  Ability,
  CheckOutcome,
  CombatRuleVersion,
  CombatState,
  Combatant,
  DamageType,
  DieRoll,
  EnergyProtectionType,
  Position,
  SaveType,
} from "../../types";
import { collectCombatSpellLightSources } from "../../vision";
import {
  ENERGY_PROTECTION_LABEL_PT,
  effectiveEnergyResistanceForType,
  hasSpellImmunityAgainst,
} from "../p1a-rules";
import { activeNegativeLevels, effectiveSpellResistance } from "../p1b-rules";
import {
  computeBlinkTargetedSpellFailPercent,
  getEffectiveZoneCells,
  isCombatantSilenced,
  isSonicDamageBlockedBySilence,
  traceDiscreteLine,
} from "../p2-rules";
import { canonicalizeP6DamageSpellId, getP6DamageSpec } from "./specs";
import type {
  P6ActionExecutionContext,
  P6AooAndAntimagicContract,
  P6AuthoritativeD20Roll,
  P6AuthoritativeDiceRoll,
  P6AuthoritativePercentileRoll,
  P6AuthoritativePerceptionContext,
  P6AuthoritativeSaveRoll,
  P6CastOriginRequest,
  P6DispelledDarknessEffect,
  P6EnergyAbsorptionDelta,
  P6EnergyMitigationBreakdown,
  P6ExecutableDamageSpellId,
  P6ExecutionReceipt,
  P6FrozenRollPlan,
  P6HostPrivatePlannedEvent,
  P6HostVerifiedOriginContext,
  P6ProvidedRolls,
  P6SaveResolutionRecord,
  P6SpellSpec,
  P6SrResolutionRecord,
  P6TargetHostTraits,
  P6TouchAttackResolutionRecord,
  P6ValidatedOrigin,
  P6ValidationErrorCode,
  P6ValidationFailure,
} from "./types";

export const P6_GENERIC_UNPERCEIVED_TARGET_ERROR =
  "Alvo selecionado indisponível ou fora da percepção atual." as const;

const ENERGY_TYPES = new Set<DamageType>(["fire", "cold", "electricity", "acid", "sonic"]);

export function isP6Failure(value: unknown): value is P6ValidationFailure {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    (value as { ok?: unknown }).ok === false
  );
}

export function p6Failure(
  code: P6ValidationErrorCode,
  error: string,
  opts: {
    aooContract?: P6AooAndAntimagicContract;
    missingPrimitives?: readonly string[];
  } = {},
): P6ValidationFailure {
  const isBlocked =
    code === "CASTER_IN_ANTIMAGIC" ||
    code === "CASTER_SILENCED" ||
    code === "FORM_BLOCKS_CASTING" ||
    code === "DELAYED_BEAD_RUNTIME_PENDING" ||
    code === "FREEZING_SPHERE_MODE_UNSUPPORTED" ||
    code === "SPELL_BLOCKED_MISSING_PRIMITIVES";
  return {
    ok: false,
    visibility: "host-private",
    status: isBlocked ? "blocked" : "invalid",
    code,
    error,
    shouldSpendSlot: false,
    shouldSpendAction: false,
    events: [],
    ...(opts.aooContract ? { aooContract: opts.aooContract } : {}),
    ...(opts.missingPrimitives ? { missingPrimitives: opts.missingPrimitives } : {}),
  };
}

export function hasIdInCollection(
  collection: ReadonlySet<string> | readonly string[] | undefined,
  id: string,
): boolean {
  if (!collection) return false;
  if (collection instanceof Set) return collection.has(id);
  return (collection as readonly string[]).includes(id);
}

export function isCombatantDeadOrDestroyed(unit: Pick<Combatant, "hp" | "conditions" | "undead" | "construct">): boolean {
  if (hasCondition(unit as Combatant, "dead") || unit.hp <= -10) return true;
  if ((unit.undead || unit.construct) && unit.hp <= 0) return true;
  return false;
}

export function isUndeadUnit(unit: Pick<Combatant, "undead" | "creatureType">): boolean {
  return Boolean(unit.undead || /\bundead\b/i.test(unit.creatureType ?? ""));
}

export function isConstructUnit(unit: Pick<Combatant, "construct" | "creatureType">): boolean {
  return Boolean(unit.construct || /\bconstruct\b/i.test(unit.creatureType ?? ""));
}

export function isPlantUnit(
  unit: Pick<Combatant, "creatureType">,
  traits?: P6TargetHostTraits,
): boolean {
  return Boolean(traits?.plantCreature || /\bplant\b/i.test(unit.creatureType ?? ""));
}

export function isOozeOrUltravioletUnit(
  unit: Pick<Combatant, "creatureType">,
  traits?: P6TargetHostTraits,
): boolean {
  return Boolean(traits?.ultravioletVulnerable || /\booze\b/i.test(unit.creatureType ?? ""));
}

export function isWaterElementalUnit(
  unit: Pick<Combatant, "creatureType">,
  traits?: P6TargetHostTraits,
): boolean {
  if (traits?.waterElemental) return true;
  const ct = (unit.creatureType ?? "").toLowerCase();
  return ct.includes("elemental") && ct.includes("water");
}

export function isLivingUnit(unit: Pick<Combatant, "undead" | "construct" | "creatureType">): boolean {
  return !isUndeadUnit(unit) && !isConstructUnit(unit);
}

// ============================================================================
// EXECUÇÃO, PERCEPÇÃO E CONGELAMENTO DE PLANO (CAS / IDEMPOTÊNCIA)
// ============================================================================

export function validateP6ExecutionContext(
  execution: P6ActionExecutionContext | undefined,
): { ok: true; execution: P6ActionExecutionContext } | P6ValidationFailure {
  if (!execution || typeof execution !== "object") {
    return p6Failure(
      "EXECUTION_CONTEXT_REQUIRED",
      "Contexto autoritativo de execução (actionId e stateRevision) é obrigatório.",
    );
  }
  if (typeof execution.actionId !== "string" || execution.actionId.trim().length === 0) {
    return p6Failure("EXECUTION_CONTEXT_REQUIRED", "actionId não vazio é obrigatório.");
  }
  if (typeof execution.stateRevision !== "string" || execution.stateRevision.trim().length === 0) {
    return p6Failure("EXECUTION_CONTEXT_REQUIRED", "stateRevision não vazio é obrigatório.");
  }
  if (hasIdInCollection(execution.appliedActionIds, execution.actionId)) {
    return p6Failure(
      "DUPLICATE_ACTION",
      "Ação já foi processada neste encontro; aplicação dupla bloqueada.",
    );
  }
  return { ok: true, execution };
}

export function validateP6AuthoritativePerception(
  perception: P6AuthoritativePerceptionContext | undefined,
  actor: Pick<Combatant, "id">,
): { ok: true; perception: P6AuthoritativePerceptionContext } | P6ValidationFailure {
  if (!perception || typeof perception !== "object" || perception.verifiedByHost !== true) {
    return p6Failure(
      "PERCEPTION_CONTEXT_REQUIRED",
      "Contexto autoritativo de percepção verificado pelo host é obrigatório.",
    );
  }
  if (perception.viewerActorId !== actor.id) {
    return p6Failure(
      "PERCEPTION_CONTEXT_REQUIRED",
      "Contexto de percepção não corresponde ao conjurador da ação.",
    );
  }
  if (typeof perception.visionRevision !== "string" || perception.visionRevision.trim().length === 0) {
    return p6Failure(
      "PERCEPTION_CONTEXT_REQUIRED",
      "Revisão de visão autoritativa ausente no contexto de percepção.",
    );
  }
  const validCollection =
    perception.perceivedCombatantIds instanceof Set || Array.isArray(perception.perceivedCombatantIds);
  if (!validCollection) {
    return p6Failure("PERCEPTION_CONTEXT_REQUIRED", "Lista autoritativa de entidades percebidas inválida.");
  }
  return { ok: true, perception };
}

export function assertDirectCombatantPerceived(
  perception: P6AuthoritativePerceptionContext,
  targetId: string,
  casterId: string,
): P6ValidationFailure | null {
  if (targetId === casterId) return null;
  if (!hasIdInCollection(perception.perceivedCombatantIds, targetId)) {
    return p6Failure("TARGET_NOT_PERCEIVED", P6_GENERIC_UNPERCEIVED_TARGET_ERROR);
  }
  return null;
}

function deterministicFingerprint(parts: readonly string[]): string {
  const payload = parts.join("|");
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `p6fp:${hash.toString(16).padStart(8, "0")}`;
}

export function buildP6FrozenRollPlan(input: {
  execution: P6ActionExecutionContext;
  origin: P6ValidatedOrigin;
  casterId: string;
  targetSnapshotIds: readonly string[];
  requiredRollKeys: readonly string[];
  contextTag: string;
  boundRollSourceIds?: Readonly<Record<string, string>>;
}): P6FrozenRollPlan {
  const fingerprint = deterministicFingerprint([
    input.execution.actionId,
    input.execution.stateRevision,
    input.origin.spellId,
    input.casterId,
    input.origin.preparedEntryId ?? `spontaneous:${input.origin.listId}:${input.origin.slotCircleSpent}`,
    String(input.origin.effectiveCasterLevel),
    String(input.origin.saveDc),
    input.contextTag,
    input.targetSnapshotIds.join(","),
  ]);
  return {
    visibility: "host-private",
    planId: `p6plan:${input.execution.actionId}:${input.execution.stateRevision}:${input.origin.spellId}`,
    actionId: input.execution.actionId,
    stateRevision: input.execution.stateRevision,
    spellId: input.origin.spellId,
    casterId: input.casterId,
    ...(input.origin.preparedEntryId ? { preparedEntryId: input.origin.preparedEntryId } : {}),
    effectiveCasterLevel: input.origin.effectiveCasterLevel,
    saveDc: input.origin.saveDc,
    targetSnapshotIds: [...input.targetSnapshotIds],
    requiredRollKeys: [...input.requiredRollKeys],
    ...(input.boundRollSourceIds ? { boundRollSourceIds: { ...input.boundRollSourceIds } } : {}),
    fingerprint,
  };
}

export function verifyP6FrozenPlanAndRollSources(input: {
  execution: P6ActionExecutionContext;
  currentPlan: P6FrozenRollPlan;
  usedRollSourcesByKey: Readonly<Record<string, string>>;
}): { ok: true; receipt: P6ExecutionReceipt } | P6ValidationFailure {
  const { execution, currentPlan, usedRollSourcesByKey } = input;
  const frozen = execution.frozenPlan;

  if (frozen) {
    if (frozen.actionId !== execution.actionId) {
      return p6Failure("FROZEN_PLAN_MISMATCH", "Plano congelado pertence a outro actionId.");
    }
    if (frozen.stateRevision !== execution.stateRevision) {
      return p6Failure(
        "PLAN_REVISION_MISMATCH",
        `Revisão do estado divergiu do plano congelado (${execution.stateRevision} ≠ ${frozen.stateRevision}).`,
      );
    }
    if (frozen.fingerprint !== currentPlan.fingerprint) {
      return p6Failure(
        "FROZEN_PLAN_MISMATCH",
        "Parâmetros congelados da conjuração (alvos/NC/CD/geometria) divergiram na retomada.",
      );
    }
    if (frozen.boundRollSourceIds) {
      for (const [rollKey, expectedSourceId] of Object.entries(frozen.boundRollSourceIds)) {
        const providedSourceId = usedRollSourcesByKey[rollKey];
        if (providedSourceId && providedSourceId !== expectedSourceId) {
          return p6Failure(
            "FROZEN_PLAN_MISMATCH",
            `Fonte de rolagem divergente para ${rollKey} (${providedSourceId} ≠ ${expectedSourceId}).`,
          );
        }
      }
    }
  }

  const seenInAction = new Set<string>();
  const consumedSources: string[] = [];
  for (const [rollKey, sourceId] of Object.entries(usedRollSourcesByKey)) {
    if (!sourceId || sourceId.trim().length === 0) {
      return p6Failure("INVALID_ROLL_PAYLOAD", `rollSourceId ausente para ${rollKey}.`);
    }
    if (seenInAction.has(sourceId)) {
      return p6Failure(
        "DUPLICATE_ROLL_SOURCE",
        `rollSourceId "${sourceId}" reutilizado na mesma ação de conjuração.`,
      );
    }
    if (hasIdInCollection(execution.consumedRollSourceIds, sourceId)) {
      return p6Failure(
        "ROLL_SOURCE_ALREADY_CONSUMED",
        `rollSourceId "${sourceId}" já foi consumido em ação anterior.`,
      );
    }
    seenInAction.add(sourceId);
    consumedSources.push(sourceId);
  }

  return {
    ok: true,
    receipt: {
      actionId: execution.actionId,
      stateRevision: execution.stateRevision,
      planFingerprint: currentPlan.fingerprint,
      consumedRollSourceIds: consumedSources,
      idempotencyKey: `${execution.actionId}:${currentPlan.fingerprint}`,
    },
  };
}

// ============================================================================
// VALIDAÇÃO DE ORIGEM CANÔNICA, AOO, SILÊNCIO E ANTIMAGIA
// ============================================================================

export function evaluateP6AooAndAntimagicContract(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  actor: Combatant,
  spec: P6SpellSpec,
  effectiveCircle: number,
  defensive: boolean,
): P6AooAndAntimagicContract {
  const casterInAntimagic = hasAntimagicSuppressionAt(state as CombatState, actor);
  const casterSilenced = spec.components.verbal && isCombatantSilenced(state, actor);
  const threatenedByIds = state.combatants
    .filter(
      (other) =>
        other.id !== actor.id &&
        other.team !== actor.team &&
        !isCombatantDeadOrDestroyed(other) &&
        isCombatThreatenedBy(
          state,
          actor.position,
          actor.size,
          other.position,
          other.size,
          other.reachFeet,
          combatantElevationFeet(state.map, actor),
          combatantElevationFeet(state.map, other),
        ),
    )
    .map((o) => o.id);

  const provokesAoo = threatenedByIds.length > 0 && !defensive;
  return {
    provokesAoo,
    threatenedByIds,
    defensiveRequested: defensive,
    ...(defensive ? { defensiveConcentrationDc: 15 + effectiveCircle } : {}),
    casterInAntimagic,
    casterSilenced,
  };
}

function resolveCanonicalRawCasterLevel(
  baseCl: number,
  hostOrigin: P6HostVerifiedOriginContext | undefined,
): { ok: true; rawCl: number } | P6ValidationFailure {
  if (hostOrigin?.canonicalCasterLevelOverride !== undefined) {
    if (hostOrigin.verifiedByHost !== true) {
      return p6Failure("HOST_ORIGIN_CONTEXT_REQUIRED", "Override de NC exige contexto verificado pelo host.");
    }
    const override = Math.floor(hostOrigin.canonicalCasterLevelOverride);
    if (!Number.isFinite(override) || override < 1) {
      return p6Failure("INVALID_ORIGIN", "Override de NC inválido.");
    }
    return { ok: true, rawCl: override };
  }
  return { ok: true, rawCl: Math.max(1, Math.floor(baseCl)) };
}

export function validateP6CastOrigin(
  state: CombatState,
  actor: Combatant,
  spellId: P6ExecutableDamageSpellId,
  originReq: P6CastOriginRequest,
  defensive: boolean,
  hostOrigin?: P6HostVerifiedOriginContext,
): { ok: true; origin: P6ValidatedOrigin; aooContract: P6AooAndAntimagicContract } | P6ValidationFailure {
  const spec = getP6DamageSpec(spellId);

  const formCheck = canCastSpellInCurrentForm(actor);
  if (!formCheck.allowed) {
    return p6Failure(
      "FORM_BLOCKS_CASTING",
      formCheck.reason ?? `${actor.name} não pode conjurar ${spec.namePt} na forma atual.`,
    );
  }

  // Modo espontâneo (Feiticeiro / Bardo)
  if (originReq.castMode === "spontaneous") {
    const requestedListId = hostOrigin?.canonicalProgressionListId ?? originReq.listId;
    const prog = actor.casterProgressions?.find(
      (p) =>
        p.casting === "spontaneous" &&
        (requestedListId ? p.listId === requestedListId : spec.levelsByList[p.listId] !== undefined),
    );
    if (!prog) {
      return p6Failure(
        "INVALID_ORIGIN",
        `${actor.name} não possui progressão espontânea compatível com ${spec.namePt}.`,
      );
    }
    const nativeCircle = spec.levelsByList[prog.listId];
    if (nativeCircle === undefined) {
      return p6Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} não pertence à lista espontânea ${prog.listId}.`,
      );
    }
    const slotCircle = originReq.slotCircle ?? nativeCircle;
    if (slotCircle < nativeCircle) {
      return p6Failure(
        "INVALID_ORIGIN",
        `Espaço de ${slotCircle}º círculo é inferior ao círculo nativo (${nativeCircle}º) de ${spec.namePt}.`,
      );
    }
    if (slotCircle > prog.maxUnlockedCircle) {
      return p6Failure(
        "CIRCLE_NOT_UNLOCKED",
        `Espaço de ${slotCircle}º círculo excede o máximo desbloqueado (${prog.maxUnlockedCircle}º).`,
      );
    }
    const spellAbility: Ability = prog.spellAbility;
    const score = effectiveAbilityScore(actor, spellAbility);
    if (score < 10 + nativeCircle) {
      return p6Failure(
        "ABILITY_TOO_LOW",
        `Atributo insuficiente (${spellAbility.toUpperCase()} ${score} < ${10 + nativeCircle}) para conjurar ${spec.namePt}.`,
      );
    }
    const clCheck = resolveCanonicalRawCasterLevel(prog.casterLevel, hostOrigin);
    if (!clCheck.ok) return clCheck;
    const metrics = preparedSpellCastMetrics(actor, spellAbility, nativeCircle, spec.school, clCheck.rawCl);
    const aooContract = evaluateP6AooAndAntimagicContract(state, actor, spec, nativeCircle, defensive);
    if (aooContract.casterInAntimagic) {
      return p6Failure(
        "CASTER_IN_ANTIMAGIC",
        `${actor.name} está em Campo Antimagia e não pode conjurar ${spec.namePt}.`,
        { aooContract },
      );
    }
    if (aooContract.casterSilenced) {
      return p6Failure(
        "CASTER_SILENCED",
        `${actor.name} está sob Silêncio mágico e não pode conjurar ${spec.namePt} (componente Verbal).`,
        { aooContract },
      );
    }
    return {
      ok: true,
      origin: {
        spellId: spec.id,
        castMode: "spontaneous",
        listId: prog.listId,
        effectiveCircle: nativeCircle,
        slotCircleSpent: slotCircle,
        spellAbility,
        rawCasterLevel: clCheck.rawCl,
        negativeLevelPenalty: metrics.negativeLevelPenalty,
        effectiveCasterLevel: metrics.effectiveCasterLevel,
        saveDc: metrics.saveDc,
        dcBreakdown: {
          base: 10,
          spellCircle: nativeCircle,
          abilityModifier: metrics.abilityMod,
          spellFocusBonus: metrics.focus,
        },
        domainRestricted: false,
        viaAnyspell: false,
        snapshotPolicy: "encounter-frozen-snapshot",
      },
      aooContract,
    };
  }

  // Modo preparado estrito (zero fallback para `actor.spells` legado)
  if (!actor.preparedEntries || actor.preparedEntries.length === 0) {
    return p6Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `${actor.name} não possui entradas preparadas canônicas (fallback legado desabilitado).`,
    );
  }
  if (!originReq.preparedEntryId) {
    return p6Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `preparedEntryId explícito é obrigatório para conjurar ${spec.namePt}.`,
    );
  }
  const entry = actor.preparedEntries.find((e) => e.entryId === originReq.preparedEntryId);
  if (!entry) {
    return p6Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `Preparação ${originReq.preparedEntryId} não encontrada em ${actor.name}.`,
    );
  }
  if (entry.spent) {
    return p6Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `Preparação ${entry.entryId} de ${spec.namePt} já foi gasta.`,
    );
  }
  if (canonicalizeP6DamageSpellId(entry.spellId) !== spec.id) {
    return p6Failure("INVALID_ORIGIN", `Preparação ${entry.entryId} não corresponde a ${spec.namePt}.`);
  }
  const prog = actor.casterProgressions?.find((p) => p.listId === entry.progressionId);
  if (!prog) {
    return p6Failure(
      "INVALID_ORIGIN",
      `Progressão canônica ${entry.progressionId} ausente em ${actor.name}.`,
    );
  }

  // Subcaso Anyspell
  if (entry.viaAnyspell) {
    const anyMeta = entry.viaAnyspell;
    if (anyMeta.entryId !== entry.entryId || anyMeta.progressionId !== entry.progressionId) {
      return p6Failure("INVALID_ORIGIN", "Metadado Anyspell inconsistente com a preparação.");
    }
    const arcaneCircle = spec.levelsByList[anyMeta.arcaneListId];
    if (arcaneCircle === undefined || anyMeta.arcaneCircle !== arcaneCircle) {
      return p6Failure("INVALID_ORIGIN", `Círculo arcano incompatível em Anyspell para ${spec.namePt}.`);
    }
    if (entry.circle > prog.maxUnlockedCircle) {
      return p6Failure(
        "CIRCLE_NOT_UNLOCKED",
        `Espaço de domínio ${entry.circle}º excede o máximo desbloqueado (${prog.maxUnlockedCircle}º).`,
      );
    }
    const spellAbility: Ability = anyMeta.spellAbility;
    const score = effectiveAbilityScore(actor, spellAbility);
    if (score < 10 + arcaneCircle) {
      return p6Failure(
        "ABILITY_TOO_LOW",
        `Atributo insuficiente (${spellAbility.toUpperCase()} ${score} < ${10 + arcaneCircle}) para Anyspell.`,
      );
    }
    const clCheck = resolveCanonicalRawCasterLevel(anyMeta.casterLevel, hostOrigin);
    if (!clCheck.ok) return clCheck;
    const neg = activeNegativeLevels(actor);
    const effectiveCl = Math.max(1, clCheck.rawCl - neg);
    const aooContract = evaluateP6AooAndAntimagicContract(state, actor, spec, arcaneCircle, defensive);
    if (aooContract.casterInAntimagic) {
      return p6Failure(
        "CASTER_IN_ANTIMAGIC",
        `${actor.name} está em Campo Antimagia e não pode conjurar ${spec.namePt}.`,
        { aooContract },
      );
    }
    if (aooContract.casterSilenced) {
      return p6Failure(
        "CASTER_SILENCED",
        `${actor.name} está sob Silêncio mágico e não pode conjurar ${spec.namePt}.`,
        { aooContract },
      );
    }
    const abMod = abilityModifier(score);
    const focus = spellFocusBonus(actor, spec.school);
    return {
      ok: true,
      origin: {
        spellId: spec.id,
        castMode: "prepared",
        listId: anyMeta.arcaneListId,
        effectiveCircle: arcaneCircle,
        slotCircleSpent: entry.circle,
        spellAbility,
        rawCasterLevel: clCheck.rawCl,
        negativeLevelPenalty: neg,
        effectiveCasterLevel: effectiveCl,
        saveDc: 10 + arcaneCircle + abMod + focus,
        dcBreakdown: {
          base: 10,
          spellCircle: arcaneCircle,
          abilityModifier: abMod,
          spellFocusBonus: focus,
        },
        preparedEntryId: entry.entryId,
        domainRestricted: true,
        viaAnyspell: true,
        anyspellArcaneSpellFailurePercent: anyMeta.hasSomaticComponent
          ? (actor.arcaneSpellFailurePercent ?? 0)
          : 0,
        snapshotPolicy: "encounter-frozen-snapshot",
      },
      aooContract,
    };
  }

  let nativeCircle: number | undefined;
  let resolvedListId = entry.progressionId;
  if (entry.domainRestricted) {
    if (!hostOrigin || hostOrigin.verifiedByHost !== true || !hostOrigin.grantedDomainIds?.length) {
      return p6Failure(
        "HOST_ORIGIN_CONTEXT_REQUIRED",
        "Espaço de domínio exige lista canônica de domínios concedidos verificada pelo host.",
      );
    }
    const matchingDomain = hostOrigin.grantedDomainIds.find((domId) => {
      if (!domId.startsWith("domain:")) return false;
      const domCircle = spec.levelsByList[domId];
      if (domCircle === undefined) return false;
      if (entry.nativeDomainCircle !== undefined) return domCircle === entry.nativeDomainCircle;
      return domCircle <= entry.circle;
    });
    if (!matchingDomain) {
      return p6Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} não pertence a nenhum domínio concedido à ficha para o espaço ${entry.circle}º.`,
      );
    }
    resolvedListId = matchingDomain;
    nativeCircle = spec.levelsByList[matchingDomain];
  } else {
    nativeCircle = spec.levelsByList[entry.progressionId];
    if (nativeCircle === undefined) {
      return p6Failure("INVALID_ORIGIN", `${spec.namePt} não pertence à lista ${entry.progressionId}.`);
    }
  }

  if (nativeCircle === undefined || entry.circle < nativeCircle) {
    return p6Failure(
      "INVALID_ORIGIN",
      `${spec.namePt} exige espaço de ${nativeCircle}º círculo ou superior em ${resolvedListId}.`,
    );
  }
  if (entry.circle > prog.maxUnlockedCircle) {
    return p6Failure(
      "CIRCLE_NOT_UNLOCKED",
      `Espaço de ${entry.circle}º círculo excede o máximo desbloqueado (${prog.maxUnlockedCircle}º).`,
    );
  }
  const spellAbility: Ability = prog.spellAbility;
  const score = effectiveAbilityScore(actor, spellAbility);
  if (score < 10 + nativeCircle) {
    return p6Failure(
      "ABILITY_TOO_LOW",
      `Atributo insuficiente (${spellAbility.toUpperCase()} ${score} < ${10 + nativeCircle}) para conjurar ${spec.namePt}.`,
    );
  }
  const clCheck = resolveCanonicalRawCasterLevel(prog.casterLevel, hostOrigin);
  if (!clCheck.ok) return clCheck;
  const metrics = preparedSpellCastMetrics(actor, spellAbility, nativeCircle, spec.school, clCheck.rawCl);
  const aooContract = evaluateP6AooAndAntimagicContract(state, actor, spec, nativeCircle, defensive);
  if (aooContract.casterInAntimagic) {
    return p6Failure(
      "CASTER_IN_ANTIMAGIC",
      `${actor.name} está em Campo Antimagia e não pode conjurar ${spec.namePt}.`,
      { aooContract },
    );
  }
  if (aooContract.casterSilenced) {
    return p6Failure(
      "CASTER_SILENCED",
      `${actor.name} está sob Silêncio mágico e não pode conjurar ${spec.namePt} (componente Verbal).`,
      { aooContract },
    );
  }

  return {
    ok: true,
    origin: {
      spellId: spec.id,
      castMode: "prepared",
      listId: resolvedListId,
      effectiveCircle: nativeCircle,
      slotCircleSpent: entry.circle,
      spellAbility,
      rawCasterLevel: clCheck.rawCl,
      negativeLevelPenalty: metrics.negativeLevelPenalty,
      effectiveCasterLevel: metrics.effectiveCasterLevel,
      saveDc: metrics.saveDc,
      dcBreakdown: {
        base: 10,
        spellCircle: nativeCircle,
        abilityModifier: metrics.abilityMod,
        spellFocusBonus: metrics.focus,
      },
      preparedEntryId: entry.entryId,
      domainRestricted: entry.domainRestricted,
      viaAnyspell: false,
      snapshotPolicy: "encounter-frozen-snapshot",
    },
    aooContract,
  };
}

// ============================================================================
// VALIDAÇÃO DE ROLAGENS AUTORITATIVAS (DADOS, D20, D100)
// ============================================================================

export function findDiceRollByKey(
  rolls: P6ProvidedRolls | undefined,
  rollKey: string,
  allowSingleFallback = false,
): P6AuthoritativeDiceRoll | undefined {
  const list = rolls?.damageRolls;
  if (!list || list.length === 0) return undefined;
  const exact = list.find((r) => r.rollKey === rollKey);
  if (exact) return exact;
  if (allowSingleFallback && list.length === 1 && !list[0]?.rollKey) return list[0];
  return undefined;
}

export function findDurationRollByKey(
  rolls: P6ProvidedRolls | undefined,
  rollKey: string,
): P6AuthoritativeDiceRoll | undefined {
  return rolls?.durationRolls?.find((r) => r.rollKey === rollKey);
}

export function findD20Roll(
  list: readonly P6AuthoritativeD20Roll[] | undefined,
  rollKey: string,
  targetId: string,
): P6AuthoritativeD20Roll | undefined {
  if (!list || list.length === 0) return undefined;
  return (
    list.find((r) => r.rollKey === rollKey) ??
    list.find((r) => !r.rollKey && r.targetId === targetId)
  );
}

export function findSaveRoll(
  list: readonly P6AuthoritativeSaveRoll[] | undefined,
  rollKey: string,
  targetId: string,
  saveType: SaveType,
): P6AuthoritativeSaveRoll | undefined {
  if (!list || list.length === 0) return undefined;
  return (
    list.find((r) => r.rollKey === rollKey) ??
    list.find((r) => !r.rollKey && r.targetId === targetId && r.saveType === saveType)
  );
}

export function findPercentileRoll(
  list: readonly P6AuthoritativePercentileRoll[] | undefined,
  rollKey: string,
  targetId: string,
): P6AuthoritativePercentileRoll | undefined {
  if (!list || list.length === 0) return undefined;
  return (
    list.find((r) => r.rollKey === rollKey) ??
    list.find((r) => !r.rollKey && r.targetId === targetId)
  );
}

export function validateAuthoritativeDiceRoll(
  roll: P6AuthoritativeDiceRoll,
  expectedCount: number,
  expectedSides: number,
  label: string,
): { ok: true; dice: DieRoll[]; total: number } | P6ValidationFailure {
  if (!roll.rollSourceId || typeof roll.rollSourceId !== "string" || roll.rollSourceId.trim().length === 0) {
    return p6Failure("INVALID_ROLL_PAYLOAD", `Rolagem autoritativa de ${label} exige rollSourceId.`);
  }
  if (roll.dieSides !== expectedSides) {
    return p6Failure(
      "INVALID_ROLL_PAYLOAD",
      `Tipo de dado inválido em ${label}: esperado d${expectedSides}, recebido d${roll.dieSides}.`,
    );
  }
  if (!Array.isArray(roll.rolls) || roll.rolls.length !== expectedCount) {
    return p6Failure(
      "INVALID_ROLL_PAYLOAD",
      `Quantidade de dados inválida em ${label}: esperado ${expectedCount}d${expectedSides}, recebido ${roll.rolls?.length ?? 0}.`,
    );
  }
  const dice: DieRoll[] = [];
  let total = 0;
  for (const val of roll.rolls) {
    if (!Number.isInteger(val) || val < 1 || val > expectedSides) {
      return p6Failure(
        "INVALID_ROLL_PAYLOAD",
        `Valor fora da faixa [1..${expectedSides}] em ${label}: ${String(val)}.`,
      );
    }
    dice.push({ sides: expectedSides, value: val });
    total += val;
  }
  return { ok: true, dice, total };
}

export function validateAuthoritativeD20(
  roll: P6AuthoritativeD20Roll,
  label: string,
): { ok: true; naturalRoll: number } | P6ValidationFailure {
  if (!roll.rollSourceId || typeof roll.rollSourceId !== "string" || roll.rollSourceId.trim().length === 0) {
    return p6Failure("INVALID_ROLL_PAYLOAD", `${label} exige rollSourceId autoritativo.`);
  }
  if (!Number.isInteger(roll.naturalRoll) || roll.naturalRoll < 1 || roll.naturalRoll > 20) {
    return p6Failure(
      "INVALID_ROLL_PAYLOAD",
      `Valor d20 inválido em ${label}: ${String(roll.naturalRoll)} (esperado inteiro 1..20).`,
    );
  }
  return { ok: true, naturalRoll: roll.naturalRoll };
}

export function validateAuthoritativePercentile(
  roll: P6AuthoritativePercentileRoll,
  label: string,
): { ok: true; percentile: number } | P6ValidationFailure {
  if (!roll.rollSourceId || typeof roll.rollSourceId !== "string" || roll.rollSourceId.trim().length === 0) {
    return p6Failure("INVALID_ROLL_PAYLOAD", `${label} exige rollSourceId autoritativo.`);
  }
  if (!Number.isInteger(roll.percentile) || roll.percentile < 1 || roll.percentile > 100) {
    return p6Failure(
      "INVALID_ROLL_PAYLOAD",
      `Valor d100 inválido em ${label}: ${String(roll.percentile)} (esperado inteiro 1..100).`,
    );
  }
  return { ok: true, percentile: roll.percentile };
}

// ============================================================================
// RM, ATAQUE DE TOQUE + CRÍTICO E TESTES DE RESISTÊNCIA
// ============================================================================

export function evaluateP6SrCheck(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spec: P6SpellSpec;
  effectiveCl: number;
  perceivedByCaster: boolean;
  loweredVoluntarily?: boolean;
  injectedRoll?: P6AuthoritativeD20Roll;
}):
  | { status: "skipped"; record: P6SrResolutionRecord }
  | { status: "needs-roll"; effectiveSr: number; penetration: number }
  | { status: "resolved"; record: P6SrResolutionRecord; event: P6HostPrivatePlannedEvent }
  | P6ValidationFailure {
  const { state, actor, target, spec, effectiveCl, perceivedByCaster, loweredVoluntarily, injectedRoll } = input;
  const rulesVersion: CombatRuleVersion = state.rulesVersion ?? "checks-v3";

  if (!spec.spellResistance.applies || target.id === actor.id || loweredVoluntarily) {
    return {
      status: "skipped",
      record: {
        checked: false,
        immuneBySpellImmunity: false,
        effectiveSr: 0,
        resisted: false,
        ...(loweredVoluntarily ? { loweredVoluntarily: true } : {}),
      },
    };
  }

  if (hasSpellImmunityAgainst(target, spec.id)) {
    const record: P6SrResolutionRecord = {
      checked: true,
      immuneBySpellImmunity: true,
      effectiveSr: Number.POSITIVE_INFINITY,
      resisted: true,
    };
    const event: P6HostPrivatePlannedEvent = {
      visibility: "host-private",
      hiddenFromPlayers: !perceivedByCaster,
      containsSecretDcOrSr: true,
      type: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      tag: "spell-immunity",
      messagePt: `${target.name} é imune a ${spec.namePt} (Imunidade à Magia).`,
    };
    return { status: "resolved", record, event };
  }

  const sr = effectiveSpellResistance(target);
  if (sr <= 0) {
    return {
      status: "skipped",
      record: {
        checked: false,
        immuneBySpellImmunity: false,
        effectiveSr: 0,
        resisted: false,
      },
    };
  }

  const pen = penetrationBonus(actor);
  if (!injectedRoll) {
    return { status: "needs-roll", effectiveSr: sr, penetration: pen };
  }
  const d20Check = validateAuthoritativeD20(injectedRoll, `RM contra ${target.name}`);
  if (!d20Check.ok) return d20Check;

  const total = d20Check.naturalRoll + effectiveCl + pen;
  // SRD 3.5: teste de NC contra RM NÃO possui sucesso automático em 20 nem falha automática em 1.
  const passed = total >= sr;
  const record: P6SrResolutionRecord = {
    checked: true,
    immuneBySpellImmunity: false,
    effectiveSr: sr,
    resisted: !passed,
    naturalRoll: d20Check.naturalRoll,
    casterLevel: effectiveCl,
    penetrationBonus: pen,
    total,
    rollSourceId: injectedRoll.rollSourceId,
  };
  const check: CheckOutcome = {
    kind: "special",
    subkind: "spell-resistance",
    actorId: actor.id,
    targetId: target.id,
    sourceLabel: `RM (${spec.namePt})`,
    dice: [{ sides: 20, value: d20Check.naturalRoll }],
    bonus: effectiveCl + pen,
    total,
    dc: sr,
    ...(d20Check.naturalRoll === 1 || d20Check.naturalRoll === 20
      ? { natural: d20Check.naturalRoll }
      : {}),
    status: passed ? "success" : "fail",
    rulesVersion,
  };
  const event: P6HostPrivatePlannedEvent = {
    visibility: "host-private",
    hiddenFromPlayers: !perceivedByCaster,
    containsSecretDcOrSr: true,
    type: "spell-resistance",
    actorId: actor.id,
    targetId: target.id,
    dice: [{ sides: 20, value: d20Check.naturalRoll }],
    bonus: effectiveCl + pen,
    dc: sr,
    total,
    check,
    messagePt: passed
      ? `${actor.name} supera a RM ${sr} de ${target.name} (${total} contra ${sr}).`
      : `${target.name} resiste a ${spec.namePt} por RM ${sr} (${total} contra ${sr}).`,
  };
  return { status: "resolved", record, event };
}

/**
 * Calcula bônus canônico de ataque de toque (corpo a corpo = BBA + FOR + tamanho + buffs;
 * distância = BBA + DES + tamanho + buffs).
 */
export function computeTouchAttackBonus(
  actor: Combatant,
  attackKind: "ranged-touch" | "melee-touch",
): number {
  const bab = effectiveBab(actor);
  const abMod =
    attackKind === "ranged-touch"
      ? abilityModifier(effectiveAbilityScore(actor, "dex"))
      : abilityModifier(effectiveAbilityScore(actor, "str"));
  const sizeMod = SIZE_ATTACK_MOD[actor.size];
  let effectAttackBonus = 0;
  for (const eff of actor.activeEffects ?? []) {
    if (typeof eff.remainingRounds === "number" && eff.remainingRounds <= 0) continue;
    if (typeof eff.attackBonus === "number") effectAttackBonus += eff.attackBonus;
    if (attackKind === "melee-touch" && typeof eff.meleeAttackBonus === "number") {
      effectAttackBonus += eff.meleeAttackBonus;
    }
  }
  return bab + abMod + sizeMod + effectAttackBonus;
}

/**
 * Avalia ataque de toque (corpo a corpo ou distância), Blink defensivo, confirmação de crítico 20/×2,
 * `isImmuneToCriticalHits` e `fortificationPercent` sem jamais usar `Math.random`.
 */
export function evaluateP6TouchAttack(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spec: P6SpellSpec;
  attackKind: "ranged-touch" | "melee-touch";
  allowsCritical: boolean;
  damageType: DamageType;
  perceivedByCaster: boolean;
  rollKeys: {
    blinkKey: string;
    attackKey: string;
    confirmKey: string;
    fortificationKey: string;
  };
  rolls?: P6ProvidedRolls;
  sphereIndex?: number;
}):
  | {
      status: "needs-roll";
      need:
        | { kind: "blink-miss"; rollKey: string; missChancePercent: number }
        | { kind: "touch-attack"; rollKey: string; attackBonus: number; touchAc: number; coverBonus: number }
        | { kind: "crit-confirm"; rollKey: string; attackBonus: number; touchAc: number }
        | { kind: "fortification"; rollKey: string; fortificationPercent: number };
    }
  | {
      status: "resolved";
      record: P6TouchAttackResolutionRecord;
      events: P6HostPrivatePlannedEvent[];
      usedRollSources: Record<string, string>;
    }
  | P6ValidationFailure {
  const {
    state,
    actor,
    target,
    spec,
    attackKind,
    allowsCritical,
    damageType,
    perceivedByCaster,
    rollKeys,
    rolls,
    sphereIndex,
  } = input;

  const attackBonus = computeTouchAttackBonus(actor, attackKind);
  const rawCover = combatCoverBonus(state, actor, target, {
    melee: attackKind === "melee-touch",
  });
  const coverBonus = rawCover >= 99 ? 0 : rawCover;
  const touchAc = combatantAcFast(target, actor, "touch", coverBonus, {
    state,
    attackRange: attackKind === "melee-touch" ? "melee" : "ranged",
  });

  const usedRollSources: Record<string, string> = {};
  const events: P6HostPrivatePlannedEvent[] = [];

  // 1. Checagem de Blink (alvo etéreo parcial): 50% de erro para ataques não-força.
  const blinkFailPct = computeBlinkTargetedSpellFailPercent(
    state,
    actor,
    target,
    { id: spec.id, school: spec.school, target: "enemy" },
    damageType,
  );
  if (blinkFailPct > 0) {
    const blinkRoll = findPercentileRoll(rolls?.blinkMissChecks, rollKeys.blinkKey, target.id);
    if (!blinkRoll) {
      return {
        status: "needs-roll",
        need: { kind: "blink-miss", rollKey: rollKeys.blinkKey, missChancePercent: blinkFailPct },
      };
    }
    const pctCheck = validateAuthoritativePercentile(blinkRoll, `falha de Piscar contra ${target.name}`);
    if (!pctCheck.ok) return pctCheck;
    usedRollSources[rollKeys.blinkKey] = blinkRoll.rollSourceId;
    if (pctCheck.percentile <= blinkFailPct) {
      const record: P6TouchAttackResolutionRecord = {
        attackKind,
        naturalRoll: 0,
        attackBonus,
        total: 0,
        touchAc,
        coverBonus,
        hit: false,
        blinkMissed: true,
        critThreat: false,
        critConfirmed: false,
        rollSourceId: blinkRoll.rollSourceId,
      };
      events.push({
        visibility: "host-private",
        hiddenFromPlayers: !perceivedByCaster,
        containsSecretDcOrSr: false,
        type: "touch-attack",
        actorId: actor.id,
        targetId: target.id,
        tag: "blink-miss",
        messagePt: `${spec.namePt} atravessa ${target.name} no Plano Etéreo (Piscar ${pctCheck.percentile}% ≤ ${blinkFailPct}%).`,
      });
      return { status: "resolved", record, events, usedRollSources };
    }
  }

  // 2. Jogada de ataque de toque (1d20 + attackBonus vs CA de toque)
  const atkRoll = findD20Roll(rolls?.touchAttacks, rollKeys.attackKey, target.id);
  if (!atkRoll) {
    return {
      status: "needs-roll",
      need: {
        kind: "touch-attack",
        rollKey: rollKeys.attackKey,
        attackBonus,
        touchAc,
        coverBonus,
      },
    };
  }
  const atkCheck = validateAuthoritativeD20(atkRoll, `ataque de toque contra ${target.name}`);
  if (!atkCheck.ok) return atkCheck;
  usedRollSources[rollKeys.attackKey] = atkRoll.rollSourceId;

  const nat = atkCheck.naturalRoll;
  const total = nat + attackBonus;
  const autoMiss = nat === 1;
  const autoHit = nat === 20;
  const hit = !autoMiss && (autoHit || total >= touchAc);
  const critThreat = hit && allowsCritical && nat === 20;

  let critConfirmed = false;
  let critConfirmNatural: number | undefined;
  let critConfirmTotal: number | undefined;
  let critConfirmRollSourceId: string | undefined;
  let critImmuneReasonPt: string | undefined;
  let critNegatedByFortification = false;

  if (critThreat) {
    const critImm = isImmuneToCriticalHits(target);
    if (critImm.immune) {
      critImmuneReasonPt = critImm.reasonPt ?? "imune a críticos";
    } else {
      const confirmRoll = findD20Roll(rolls?.critConfirms, rollKeys.confirmKey, target.id);
      if (!confirmRoll) {
        return {
          status: "needs-roll",
          need: {
            kind: "crit-confirm",
            rollKey: rollKeys.confirmKey,
            attackBonus,
            touchAc,
          },
        };
      }
      const confirmCheck = validateAuthoritativeD20(confirmRoll, `confirmação de crítico contra ${target.name}`);
      if (!confirmCheck.ok) return confirmCheck;
      usedRollSources[rollKeys.confirmKey] = confirmRoll.rollSourceId;
      critConfirmNatural = confirmCheck.naturalRoll;
      critConfirmTotal = confirmCheck.naturalRoll + attackBonus;
      critConfirmRollSourceId = confirmRoll.rollSourceId;
      const confirmedByRoll =
        confirmCheck.naturalRoll !== 1 &&
        (confirmCheck.naturalRoll === 20 || critConfirmTotal >= touchAc);

      if (confirmedByRoll) {
        const fortPct = target.fortificationPercent ?? 0;
        if (fortPct > 0) {
          const fortRoll = findPercentileRoll(
            rolls?.fortificationChecks,
            rollKeys.fortificationKey,
            target.id,
          );
          if (!fortRoll) {
            return {
              status: "needs-roll",
              need: {
                kind: "fortification",
                rollKey: rollKeys.fortificationKey,
                fortificationPercent: fortPct,
              },
            };
          }
          const fortCheck = validateAuthoritativePercentile(fortRoll, `fortificação de ${target.name}`);
          if (!fortCheck.ok) return fortCheck;
          usedRollSources[rollKeys.fortificationKey] = fortRoll.rollSourceId;
          if (fortCheck.percentile <= fortPct) {
            critNegatedByFortification = true;
          } else {
            critConfirmed = true;
          }
        } else {
          critConfirmed = true;
        }
      }
    }
  }

  const sphereLabel = sphereIndex !== undefined ? ` (esfera ${sphereIndex + 1})` : "";
  const critNote = critConfirmed
    ? " — CRÍTICO CONFIRMADO (×2)"
    : critThreat && critImmuneReasonPt
      ? ` (crítico negado: ${critImmuneReasonPt})`
      : critNegatedByFortification
        ? ` (crítico anulado por Fortificação ${target.fortificationPercent}%)`
        : "";
  events.push({
    visibility: "host-private",
    hiddenFromPlayers: !perceivedByCaster,
    containsSecretDcOrSr: false,
    type: "touch-attack",
    actorId: actor.id,
    targetId: target.id,
    tag: critConfirmed ? "critical-hit" : hit ? "touch-hit" : "touch-miss",
    dice: [{ sides: 20, value: nat }],
    bonus: attackBonus,
    dc: touchAc,
    total,
    messagePt: `${actor.name} realiza ataque de ${attackKind === "melee-touch" ? "toque" : "toque à distância"} com ${spec.namePt}${sphereLabel} contra ${target.name}: d20 ${nat} ${attackBonus >= 0 ? `+ ${attackBonus}` : `− ${Math.abs(attackBonus)}`} = ${total} vs CA toque ${touchAc} → ${hit ? "acerto" : "erro"}${critNote}.`,
  });

  const record: P6TouchAttackResolutionRecord = {
    attackKind,
    naturalRoll: nat,
    attackBonus,
    total,
    touchAc,
    coverBonus,
    hit,
    ...(autoHit ? { autoHit: true } : {}),
    ...(autoMiss ? { autoMiss: true } : {}),
    critThreat,
    ...(critImmuneReasonPt ? { critImmuneReasonPt } : {}),
    ...(critConfirmNatural !== undefined ? { critConfirmNatural } : {}),
    ...(critConfirmTotal !== undefined ? { critConfirmTotal } : {}),
    critConfirmed,
    ...(critNegatedByFortification ? { critNegatedByFortification: true } : {}),
    rollSourceId: atkRoll.rollSourceId,
    ...(critConfirmRollSourceId ? { critConfirmRollSourceId } : {}),
  };

  return { status: "resolved", record, events, usedRollSources };
}

/**
 * Avalia um Teste de Resistência autoritativo para P6-DANO.
 *
 * REGRA SRD 3.5 CRÍTICA:
 * - Quando `affectsObjects === false` e `saveType === "fort"`, mortos-vivos e constructos são imunes
 *   por ausência de Constituição (ex.: `horrid-wilting`).
 * - Quando `affectsObjects === true` (ex.: `shout`, `shout-greater`), mortos-vivos e constructos
 *   NÃO recebem imunidade automática ao TR de Fortitude e rolam normalmente!
 */
export function evaluateP6AuthoritativeSave(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spec: P6SpellSpec;
  saveType: SaveType;
  dc: number;
  evasionEligible: boolean;
  affectsObjects: boolean;
  perceivedByCaster: boolean;
  injectedRoll?: P6AuthoritativeSaveRoll;
  saveContextExtra?: Partial<SaveContext>;
}):
  | { status: "needs-roll" }
  | { status: "resolved"; record: P6SaveResolutionRecord; event: P6HostPrivatePlannedEvent }
  | P6ValidationFailure {
  const {
    state,
    actor,
    target,
    spec,
    saveType,
    dc,
    evasionEligible,
    affectsObjects,
    perceivedByCaster,
    injectedRoll,
    saveContextExtra,
  } = input;
  const rulesVersion: CombatRuleVersion = state.rulesVersion ?? "checks-v3";

  // Imunidade SRD 3.5 a Fortitude para não-vivos somente se o efeito NÃO funciona em objetos.
  if (saveType === "fort" && !affectsObjects) {
    if (isUndeadUnit(target)) {
      const record: P6SaveResolutionRecord = {
        saveType,
        dc,
        status: "immune",
        immuneReason: "morto-vivo imune a efeitos com Fortitude que não afetam objetos",
      };
      return {
        status: "resolved",
        record,
        event: {
          visibility: "host-private",
          hiddenFromPlayers: !perceivedByCaster,
          containsSecretDcOrSr: true,
          type: "save",
          actorId: actor.id,
          targetId: target.id,
          dc,
          messagePt: `${target.name} é imune a ${spec.namePt} (${record.immuneReason}).`,
        },
      };
    }
    if (isConstructUnit(target)) {
      const record: P6SaveResolutionRecord = {
        saveType,
        dc,
        status: "immune",
        immuneReason: "constructo imune a efeitos com Fortitude que não afetam objetos",
      };
      return {
        status: "resolved",
        record,
        event: {
          visibility: "host-private",
          hiddenFromPlayers: !perceivedByCaster,
          containsSecretDcOrSr: true,
          type: "save",
          actorId: actor.id,
          targetId: target.id,
          dc,
          messagePt: `${target.name} é imune a ${spec.namePt} (${record.immuneReason}).`,
        },
      };
    }
  }

  const saveCtx: SaveContext = {
    source: "spell",
    school: spec.school,
    sourceLabel: spec.namePt,
    halfOnSave: spec.save.effect === "half" || spec.save.effect === "partial",
    evasionEligible,
    ...saveContextExtra,
  };
  const imm = immunityReasonForSave(target, saveCtx);
  if (imm) {
    const record: P6SaveResolutionRecord = {
      saveType,
      dc,
      status: "immune",
      immuneReason: imm,
    };
    return {
      status: "resolved",
      record,
      event: {
        visibility: "host-private",
        hiddenFromPlayers: !perceivedByCaster,
        containsSecretDcOrSr: true,
        type: "save",
        actorId: actor.id,
        targetId: target.id,
        dc,
        messagePt: `${target.name} é imune a ${spec.namePt} (${imm}).`,
      },
    };
  }

  if (!injectedRoll) {
    return { status: "needs-roll" };
  }
  const d20Check = validateAuthoritativeD20(injectedRoll, `TR ${SAVE_LABEL[saveType]} de ${target.name}`);
  if (!d20Check.ok) return d20Check;

  const bd = effectiveSaveBreakdownDetailed(target, saveType, saveCtx);
  const bonus = injectedRoll.bonusOverride ?? bd.total;
  const modifiers = injectedRoll.modifiersOverride ?? bd.modifiers;
  const total = d20Check.naturalRoll + bonus;
  const passed =
    d20Check.naturalRoll === 20
      ? true
      : d20Check.naturalRoll === 1
        ? false
        : total >= dc;

  const record: P6SaveResolutionRecord = {
    saveType,
    dc,
    status: passed ? "passed" : "failed",
    naturalRoll: d20Check.naturalRoll,
    bonus,
    total,
    modifiers,
    rollSourceId: injectedRoll.rollSourceId,
  };
  const check: CheckOutcome = {
    kind: "save",
    subkind: saveType,
    saveType,
    actorId: actor.id,
    targetId: target.id,
    sourceLabel: spec.namePt,
    dice: [{ sides: 20, value: d20Check.naturalRoll }],
    bonus,
    modifiers: [...modifiers],
    total,
    dc,
    ...(d20Check.naturalRoll === 1 || d20Check.naturalRoll === 20
      ? { natural: d20Check.naturalRoll }
      : {}),
    status: passed ? "success" : "fail",
    rulesVersion,
  };
  const natNote =
    d20Check.naturalRoll === 20
      ? " (20 natural)"
      : d20Check.naturalRoll === 1
        ? " (1 natural)"
        : "";
  return {
    status: "resolved",
    record,
    event: {
      visibility: "host-private",
      hiddenFromPlayers: !perceivedByCaster,
      containsSecretDcOrSr: true,
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      dice: [{ sides: 20, value: d20Check.naturalRoll }],
      bonus,
      dc,
      total,
      check,
      messagePt: passed
        ? `${target.name} resiste a ${spec.namePt} (${SAVE_LABEL[saveType]} ${total} contra CD ${dc})${natNote}.`
        : `${target.name} falha contra ${spec.namePt} (${SAVE_LABEL[saveType]} ${total} contra CD ${dc})${natNote}.`,
    },
  };
}

export function applyP6PostSaveDamage(
  rawDamage: number,
  save: P6SaveResolutionRecord | undefined,
  target: Combatant,
  saveEffect: "none" | "half" | "negates" | "partial",
  evasionEligible: boolean,
): { damage: number; evasionApplied?: "evasion" | "improved-evasion" } {
  const base = Math.max(0, Math.floor(rawDamage));
  if (!save || save.status === "skipped") return { damage: base };
  if (save.status === "immune") return { damage: 0 };

  const passed = save.status === "passed";
  if (save.saveType === "ref" && evasionEligible && (saveEffect === "half" || saveEffect === "partial")) {
    const res = applyReflexDamageWithEvasion(base, passed, target, true);
    return {
      damage: res.damage,
      ...(res.evasionApplied ? { evasionApplied: res.evasionApplied } : {}),
    };
  }
  if (!passed) return { damage: base };
  if (saveEffect === "negates") return { damage: 0 };
  if (saveEffect === "half" || saveEffect === "partial") return { damage: Math.floor(base / 2) };
  return { damage: base };
}

// ============================================================================
// MITIGAÇÃO ELEMENTAL PURA (IMUNIDADE, PROTEÇÃO CUMULATIVA, RESISTÊNCIA, VULNERABILIDADE)
// ============================================================================

/**
 * Avalia mitigação de energia de forma pura (sem mutar `target.activeEffects`).
 * Aceita `remainingProtectionPools` opcional para drenar cumulativamente `Protection from Energy`
 * em múltiplos impactos na mesma conjuração (ex.: 4 esferas sobrepostas de `meteor-swarm`),
 * enquanto `damageResistances` aplica-se integralmente a cada instância/esfera conforme SRD 3.5.
 */
export function previewP6EnergyMitigation(
  target: Pick<
    Combatant,
    "id" | "damageImmunities" | "damageResistances" | "damageVulnerabilities" | "activeEffects"
  >,
  rawAmount: number,
  damageType: DamageType,
  remainingProtectionPools?: Map<string, number>,
): P6EnergyMitigationBreakdown {
  const amount = Math.max(0, Math.floor(rawAmount));
  if (amount <= 0) {
    return {
      damageType,
      rawAmount: 0,
      immune: false,
      absorbedByProtection: 0,
      reducedByResistance: 0,
      resistanceApplied: 0,
      vulnerabilityAdded: 0,
      finalAmount: 0,
      suppressesRegeneration: false,
      notes: [],
      absorptionDeltas: [],
    };
  }

  // Dano não elemental (`magic`, `bludgeoning`, `force`, etc.) não sofre resistência/vulnerabilidade elemental.
  if (!ENERGY_TYPES.has(damageType)) {
    const isImmune = Boolean(target.damageImmunities?.includes(damageType));
    return {
      damageType,
      rawAmount: amount,
      immune: isImmune,
      absorbedByProtection: 0,
      reducedByResistance: 0,
      resistanceApplied: 0,
      vulnerabilityAdded: 0,
      finalAmount: isImmune ? 0 : amount,
      suppressesRegeneration: false,
      notes: isImmune ? [`imune a ${damageType}`] : [],
      absorptionDeltas: [],
    };
  }

  const notes: string[] = [];
  if (target.damageImmunities?.includes(damageType)) {
    notes.push(`imune a ${damageType}`);
    return {
      damageType,
      rawAmount: amount,
      immune: true,
      absorbedByProtection: 0,
      reducedByResistance: 0,
      resistanceApplied: 0,
      vulnerabilityAdded: 0,
      finalAmount: 0,
      suppressesRegeneration: false,
      notes,
      absorptionDeltas: [],
    };
  }

  let current = amount;
  let vulnerabilityAdded = 0;
  if (target.damageVulnerabilities?.includes(damageType)) {
    vulnerabilityAdded = Math.floor(current / 2);
    current += vulnerabilityAdded;
    notes.push(`vulnerabilidade a ${damageType} (+${vulnerabilityAdded})`);
  }

  // SRD 3.5: Proteção contra Energia absorve ANTES de Resistir a Energia.
  const energyKey = damageType as EnergyProtectionType;
  let absorbedByProtection = 0;
  const absorptionDeltas: P6EnergyAbsorptionDelta[] = [];
  for (const eff of target.activeEffects ?? []) {
    if (current <= 0) break;
    const pool = eff.energyAbsorption;
    if (!pool || pool.type !== energyKey) continue;
    if (typeof eff.remainingRounds === "number" && eff.remainingRounds <= 0) continue;
    const avail = remainingProtectionPools?.has(eff.id)
      ? (remainingProtectionPools.get(eff.id) ?? 0)
      : Math.max(0, Math.floor(pool.remaining));
    if (avail <= 0) continue;
    const consumed = Math.min(current, avail);
    const remainingAfter = avail - consumed;
    if (remainingProtectionPools) {
      remainingProtectionPools.set(eff.id, remainingAfter);
    }
    absorbedByProtection += consumed;
    current -= consumed;
    absorptionDeltas.push({
      effectId: eff.id,
      damageType,
      consumed,
      remainingAfter,
    });
    notes.push(`${ENERGY_PROTECTION_LABEL_PT[energyKey]} absorve ${consumed} (restam ${remainingAfter})`);
  }

  const res = effectiveEnergyResistanceForType(target as Combatant, damageType);
  const reducedByResistance = current > 0 && res > 0 ? Math.min(current, res) : 0;
  if (reducedByResistance > 0) {
    current -= reducedByResistance;
    notes.push(`resistência a ${damageType} ${res} reduz ${reducedByResistance}`);
  }

  return {
    damageType,
    rawAmount: amount,
    immune: false,
    absorbedByProtection,
    reducedByResistance,
    resistanceApplied: res,
    vulnerabilityAdded,
    finalAmount: Math.max(0, current),
    suppressesRegeneration: (damageType === "fire" || damageType === "acid") && current > 0,
    notes,
    absorptionDeltas,
  };
}

// ============================================================================
// GEOMETRIA 3D (CONE, EXPLOSÃO/DISPERSÃO, SILÊNCIO NO TRAJETO, NÉVOA E ESCURIDÃO)
// ============================================================================

/**
 * Verifica se um cone/efeito sônico que sai de `from` até `to` atravessa qualquer célula
 * de uma zona ativa de `Silêncio` (SRD 3.5 Shout / Greater Shout: *"cannot penetrate a silence spell"*).
 */
export function doesLinePenetrateSilenceZone(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  from: Position,
  to: Position,
): boolean {
  if (!state.zones?.length) return false;
  const silenceCells = new Set<string>();
  for (const zone of state.zones) {
    if (zone.kind !== "silence" || zone.expiresRound < state.round) continue;
    for (const c of getEffectiveZoneCells(state, zone)) {
      silenceCells.add(c);
    }
  }
  if (silenceCells.size === 0) return false;
  const path = traceDiscreteLine(from, to);
  return path.some((pt) => silenceCells.has(keyOf(pt)));
}

/**
 * Coleta TODAS as criaturas dentro de um cone 3D SRD 3.5 (inclui aliados; exclui o próprio conjurador).
 */
export function collectConeTargetsIncludingAllies(input: {
  state: CombatState;
  actor: Combatant;
  towardPosition: Position;
  towardElevationFeet: number;
  lengthFeet: number;
  perception: P6AuthoritativePerceptionContext;
}): Array<{
  combatant: Combatant;
  isAlly: boolean;
  isSelf: boolean;
  perceivedByCaster: boolean;
  blockedBySilence: boolean;
}> {
  const { state, actor, towardPosition, towardElevationFeet, lengthFeet, perception } = input;
  const actorElev = combatantElevationFeet(state.map, actor);
  const horizFocus = Math.max(
    5,
    Math.hypot((towardPosition.x - actor.position.x) * 5, (towardPosition.y - actor.position.y) * 5),
  );
  const out: Array<{
    combatant: Combatant;
    isAlly: boolean;
    isSelf: boolean;
    perceivedByCaster: boolean;
    blockedBySilence: boolean;
  }> = [];

  for (const unit of state.combatants) {
    if (unit.id === actor.id) continue;
    if (isCombatantDeadOrDestroyed(unit)) continue;

    const unitElev = combatantElevationFeet(state.map, unit);
    const cells = footprintCells(unit.position, unit.size);
    const inside2d = cells.some((cell) => inConeArea(actor.position, towardPosition, cell, lengthFeet));
    if (!inside2d) continue;

    const horizUnit = Math.hypot(
      (unit.position.x - actor.position.x) * 5,
      (unit.position.y - actor.position.y) * 5,
    );
    const expectedZ = actorElev + ((towardElevationFeet - actorElev) * horizUnit) / horizFocus;
    const unitTopZ = unitElev + verticalSpaceFeet(unit.size);
    const verticalSlack = Math.max(5, horizUnit);
    const inside3d = unitElev <= expectedZ + verticalSlack && unitTopZ >= expectedZ - verticalSlack;
    if (!inside3d) continue;

    if (
      !hasCombatLineOfEffect(
        state,
        actor.position,
        unit.position,
        actor.size,
        unit.size,
        actorElev,
        unitElev,
      )
    ) {
      continue;
    }

    const blockedBySilence =
      isSonicDamageBlockedBySilence(state, unit) ||
      doesLinePenetrateSilenceZone(state, actor.position, unit.position);

    out.push({
      combatant: unit,
      isAlly: unit.team === actor.team,
      isSelf: false,
      perceivedByCaster: hasIdInCollection(perception.perceivedCombatantIds, unit.id),
      blockedBySilence,
    });
  }
  return out;
}

/**
 * Coleta TODAS as criaturas dentro de uma explosão/dispersão 3D esférica (inclui aliados e o próprio conjurador!).
 */
export function collectBurstOrSpreadTargetsIncludingAlliesAndSelf(input: {
  state: CombatState;
  actor: Combatant;
  centerPosition: Position;
  centerElevationFeet: number;
  radiusFeet: number;
  perception: P6AuthoritativePerceptionContext;
}): Array<{
  combatant: Combatant;
  isAlly: boolean;
  isSelf: boolean;
  perceivedByCaster: boolean;
}> {
  const { state, actor, centerPosition, centerElevationFeet, radiusFeet, perception } = input;
  const out: Array<{
    combatant: Combatant;
    isAlly: boolean;
    isSelf: boolean;
    perceivedByCaster: boolean;
  }> = [];

  for (const unit of state.combatants) {
    if (isCombatantDeadOrDestroyed(unit)) continue;
    const unitElev = combatantElevationFeet(state.map, unit);
    const cells = footprintCells(unit.position, unit.size);
    const inRadius = cells.some((cell) => {
      const dx = Math.abs(cell.x - centerPosition.x);
      const dy = Math.abs(cell.y - centerPosition.y);
      const dzSquares = Math.max(0, Math.round(Math.abs(unitElev - centerElevationFeet) / 5));
      return dnd3dGridFeet(dx, dy, dzSquares) <= radiusFeet;
    });
    if (!inRadius) continue;

    if (
      !hasCombatLineOfEffect(
        state,
        centerPosition,
        unit.position,
        "medium",
        unit.size,
        centerElevationFeet,
        unitElev,
      )
    ) {
      continue;
    }

    const isSelf = unit.id === actor.id;
    out.push({
      combatant: unit,
      isAlly: unit.team === actor.team,
      isSelf,
      perceivedByCaster: isSelf || hasIdInCollection(perception.perceivedCombatantIds, unit.id),
    });
  }
  return out;
}

/**
 * Identifica células de zonas de `obscuring-mist` que seriam queimadas por uma explosão de fogo.
 */
export function previewBurnedObscuringMistCells(
  state: CombatState,
  center: Position,
  radiusFeet: number,
): string[] {
  if (!state.zones?.length) return [];
  const blastCells = new Set(collectBurstCells(state, center, radiusFeet));
  const burned = new Set<string>();
  for (const zone of state.zones) {
    if (zone.kind !== "obscuring-mist" || zone.expiresRound < state.round) continue;
    for (const c of getEffectiveZoneCells(state, zone)) {
      if (blastCells.has(c)) burned.add(c);
    }
  }
  return [...burned].sort();
}

/**
 * Identifica magias/efeitos de escuridão de círculo `< maxSpellLevel` dentro da área de `sunburst`.
 */
export function previewDispelledDarknessInBurst(
  state: CombatState,
  center: Position,
  radiusFeet: number,
  maxSpellLevelExclusive = 9,
): P6DispelledDarknessEffect[] {
  const out: P6DispelledDarknessEffect[] = [];
  const seen = new Set<string>();

  // 1. Fontes canônicas derivadas via `collectCombatSpellLightSources`
  for (const src of collectCombatSpellLightSources(state)) {
    if (src.polarity !== "darkness") continue;
    const anchor = src.anchor;
    const carrier =
      anchor.kind === "actor"
        ? state.combatants.find((c) => c.id === anchor.actorId)
        : undefined;
    const pos =
      carrier?.position ?? (anchor.kind === "cell" ? anchor.position : undefined);
    if (!pos) continue;
    if (distanceFeet(center, pos) > radiusFeet) continue;

    const matchingEff = carrier?.activeEffects?.find(
      (e) =>
        (e.effectSpecId === "spell:darkness" || e.effectSpecId === "spell:deeper-darkness") &&
        (e.spellLevel ?? 2) < maxSpellLevelExclusive,
    );
    const spellLevel = matchingEff?.spellLevel ?? (src.id.includes("deeper-darkness") ? 3 : 2);
    if (spellLevel >= maxSpellLevelExclusive) continue;

    const key = matchingEff?.id ?? src.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      sourceId: key,
      ...(carrier ? { carrierCombatantId: carrier.id } : {}),
      spellId: matchingEff?.effectSpecId?.replace(/^spell:/, "") ?? "darkness",
      spellLevel,
      labelPt: matchingEff?.label ?? src.label ?? "Escuridão",
    });
  }

  return out;
}
