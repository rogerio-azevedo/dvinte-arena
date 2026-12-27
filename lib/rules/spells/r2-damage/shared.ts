import { abilityModifier } from "../../character";
import {
  SAVE_LABEL,
  effectiveSaveBreakdownDetailed,
  immunityReasonForSave,
  type SaveContext,
} from "../../checks";
import { effectiveAbilityScore } from "../../combat/maneuvers";
import { preparedSpellCastMetrics } from "../../combat/spell-cast-metrics";
import { penetrationBonus, spellFocusBonus } from "../../combat/feats";
import { hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import { combatantElevationFeet, isCombatThreatenedBy } from "../../terrain";
import { canCastSpellInCurrentForm } from "../../transformation";
import type {
  Ability,
  CombatRuleVersion,
  CombatState,
  Combatant,
  DamageType,
  DieRoll,
  RollModifier,
  SaveType,
} from "../../types";
import {
  ENERGY_PROTECTION_LABEL_PT,
  effectiveEnergyResistanceForType,
  hasSpellImmunityAgainst,
} from "../p1a-rules";
import { activeNegativeLevels, effectiveSpellResistance } from "../p1b-rules";
import { canonicalizeR2SpellId, getR2SpellSpec, isR2InflictMassSpellId, isR2SpellId } from "./specs";
import type {
  R2ActionExecutionContext,
  R2AooAndAntimagicContract,
  R2AuthoritativeD20Roll,
  R2AuthoritativeDiceRoll,
  R2AuthoritativePerceptionContext,
  R2AuthoritativeSaveRoll,
  R2CastOriginRequest,
  R2EnergyAbsorptionDelta,
  R2ExecutionReceipt,
  R2FrozenRollPlan,
  R2HostPrivatePlannedEvent,
  R2HostVerifiedOriginContext,
  R2ProvidedRolls,
  R2SaveResolutionRecord,
  R2SpellSpec,
  R2SrResolutionRecord,
  R2ValidatedOrigin,
  R2ValidationErrorCode,
  R2ValidationFailure,
} from "./types";

/** Mensagem estritamente genérica para alvo não percebido/inexistente (zero vazamento de nome, ID ou existência). */
export const GENERIC_UNPERCEIVED_TARGET_ERROR =
  "Alvo selecionado indisponível ou fora da percepção atual." as const;

export const GENERIC_UNPERCEIVED_OBJECT_ERROR =
  "Objeto selecionado indisponível ou fora da percepção atual." as const;

export function r2Failure(
  code: R2ValidationErrorCode,
  error: string,
  aooContract?: R2AooAndAntimagicContract,
): R2ValidationFailure {
  return {
    ok: false,
    visibility: "host-private",
    status: code === "CASTER_IN_ANTIMAGIC" || code === "FORM_BLOCKS_CASTING" ? "blocked" : "invalid",
    code,
    error,
    shouldSpendSlot: false,
    shouldSpendAction: false,
    events: [],
    ...(aooContract ? { aooContract } : {}),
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

/**
 * Valida obrigatoriamente o contexto de execução/CAS (`actionId`, `stateRevision`, bloqueio de aplicação dupla).
 */
export function validateR2ExecutionContext(
  execution: R2ActionExecutionContext | undefined,
): { ok: true; execution: R2ActionExecutionContext } | R2ValidationFailure {
  if (!execution || typeof execution !== "object") {
    return r2Failure(
      "EXECUTION_CONTEXT_REQUIRED",
      "Contexto autoritativo de execução (actionId e stateRevision) é obrigatório.",
    );
  }
  if (typeof execution.actionId !== "string" || execution.actionId.trim().length === 0) {
    return r2Failure("EXECUTION_CONTEXT_REQUIRED", "actionId não vazio é obrigatório.");
  }
  if (typeof execution.stateRevision !== "string" || execution.stateRevision.trim().length === 0) {
    return r2Failure("EXECUTION_CONTEXT_REQUIRED", "stateRevision não vazio é obrigatório.");
  }
  if (hasIdInCollection(execution.appliedActionIds, execution.actionId)) {
    return r2Failure(
      "DUPLICATE_ACTION",
      "Ação já foi processada neste encontro; aplicação dupla bloqueada.",
    );
  }
  return { ok: true, execution };
}

/**
 * Valida obrigatoriamente o contexto autoritativo de percepção computado pelo host.
 * Falha fechado se ausente, não verificado pelo host ou pertencente a outro ator.
 */
export function validateAuthoritativePerception(
  perception: R2AuthoritativePerceptionContext | undefined,
  actor: Pick<Combatant, "id">,
): { ok: true; perception: R2AuthoritativePerceptionContext } | R2ValidationFailure {
  if (!perception || typeof perception !== "object" || perception.verifiedByHost !== true) {
    return r2Failure(
      "PERCEPTION_CONTEXT_REQUIRED",
      "Contexto autoritativo de percepção verificado pelo host é obrigatório.",
    );
  }
  if (perception.viewerActorId !== actor.id) {
    return r2Failure(
      "PERCEPTION_CONTEXT_REQUIRED",
      "Contexto de percepção não corresponde ao conjurador da ação.",
    );
  }
  if (typeof perception.visionRevision !== "string" || perception.visionRevision.trim().length === 0) {
    return r2Failure(
      "PERCEPTION_CONTEXT_REQUIRED",
      "Revisão de visão autoritativa ausente no contexto de percepção.",
    );
  }
  const validCollection =
    perception.perceivedCombatantIds instanceof Set || Array.isArray(perception.perceivedCombatantIds);
  if (!validCollection) {
    return r2Failure(
      "PERCEPTION_CONTEXT_REQUIRED",
      "Lista autoritativa de entidades percebidas inválida.",
    );
  }
  return { ok: true, perception };
}

/**
 * Gate fail-closed para seleção direta de combatente.
 * Avaliado ANTES de consultar propriedades do combatente no estado; em falha nunca revela nome, ID ou existência.
 */
export function assertDirectCombatantPerceived(
  perception: R2AuthoritativePerceptionContext,
  targetId: string,
): R2ValidationFailure | null {
  if (!hasIdInCollection(perception.perceivedCombatantIds, targetId)) {
    return r2Failure("TARGET_NOT_PERCEIVED", GENERIC_UNPERCEIVED_TARGET_ERROR);
  }
  return null;
}

/**
 * Gate fail-closed para seleção direta de objeto não atendido.
 * Exige `perceivedObjectIds` explícito do host; em falha nunca revela nome, ID ou existência.
 */
export function assertDirectObjectPerceived(
  perception: R2AuthoritativePerceptionContext,
  objectId: string,
): R2ValidationFailure | null {
  if (
    !perception.perceivedObjectIds ||
    !hasIdInCollection(perception.perceivedObjectIds, objectId)
  ) {
    return r2Failure("TARGET_NOT_PERCEIVED", GENERIC_UNPERCEIVED_OBJECT_ERROR);
  }
  return null;
}

/**
 * Hash determinístico FNV-1a 32-bit em hex (puro, sem crypto assíncrono nem RNG)
 * para assinatura de plano congelado por ação e revisão.
 */
function deterministicFingerprint(parts: readonly string[]): string {
  const payload = parts.join("|");
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `r2fp:${hash.toString(16).padStart(8, "0")}`;
}

export function buildR2FrozenRollPlan(input: {
  execution: R2ActionExecutionContext;
  origin: R2ValidatedOrigin;
  casterId: string;
  targetSnapshotIds: readonly string[];
  requiredRollKeys: readonly string[];
  contextTag: string;
  boundRollSourceIds?: Readonly<Record<string, string>>;
}): R2FrozenRollPlan {
  const sortedTargets = [...input.targetSnapshotIds];
  const sortedRollKeys = [...input.requiredRollKeys];
  // Assinatura imutável do plano congelado (estável entre fase RM -> fase dano/TR -> resolução final).
  const fingerprint = deterministicFingerprint([
    input.execution.actionId,
    input.execution.stateRevision,
    input.origin.spellId,
    input.casterId,
    input.origin.preparedEntryId ?? "spontaneous",
    String(input.origin.effectiveCasterLevel),
    String(input.origin.saveDc),
    input.contextTag,
    sortedTargets.join(","),
  ]);
  return {
    visibility: "host-private",
    planId: `r2plan:${input.execution.actionId}:${input.execution.stateRevision}:${input.origin.spellId}`,
    actionId: input.execution.actionId,
    stateRevision: input.execution.stateRevision,
    spellId: input.origin.spellId,
    casterId: input.casterId,
    ...(input.origin.preparedEntryId ? { preparedEntryId: input.origin.preparedEntryId } : {}),
    effectiveCasterLevel: input.origin.effectiveCasterLevel,
    saveDc: input.origin.saveDc,
    targetSnapshotIds: sortedTargets,
    requiredRollKeys: sortedRollKeys,
    ...(input.boundRollSourceIds ? { boundRollSourceIds: { ...input.boundRollSourceIds } } : {}),
    fingerprint,
  };
}

/**
 * Verifica integridade do plano congelado (`actionId`, `stateRevision`, `fingerprint` e bindings de `rollSourceId`)
 * e impede reuso/duplicação de fontes de rolagem tanto dentro da mesma ação quanto entre ações anteriores.
 */
export function verifyFrozenPlanAndRollSources(input: {
  execution: R2ActionExecutionContext;
  currentPlan: R2FrozenRollPlan;
  rolls: R2ProvidedRolls | undefined;
  /** Mapa `rollKey -> rollSourceId` efetivamente utilizados nesta resolução. */
  usedRollSourcesByKey: Readonly<Record<string, string>>;
}): { ok: true; receipt: R2ExecutionReceipt } | R2ValidationFailure {
  const { execution, currentPlan, usedRollSourcesByKey } = input;
  const frozen = execution.frozenPlan;

  if (frozen) {
    if (frozen.actionId !== execution.actionId) {
      return r2Failure(
        "FROZEN_PLAN_MISMATCH",
        "Plano congelado pertence a outro actionId; resolução rejeitada.",
      );
    }
    if (frozen.stateRevision !== execution.stateRevision) {
      return r2Failure(
        "PLAN_REVISION_MISMATCH",
        "Revisão do estado divergiu do plano congelado; revalide a ação antes de aplicar.",
      );
    }
    if (
      frozen.spellId !== currentPlan.spellId ||
      frozen.casterId !== currentPlan.casterId ||
      frozen.effectiveCasterLevel !== currentPlan.effectiveCasterLevel ||
      frozen.saveDc !== currentPlan.saveDc ||
      frozen.preparedEntryId !== currentPlan.preparedEntryId ||
      frozen.targetSnapshotIds.join(",") !== currentPlan.targetSnapshotIds.join(",") ||
      frozen.fingerprint !== currentPlan.fingerprint
    ) {
      return r2Failure(
        "FROZEN_PLAN_MISMATCH",
        "Parâmetros efetivos (origem, NC, CD, geometria ou alvos) divergiram do plano congelado.",
      );
    }
    if (frozen.boundRollSourceIds) {
      for (const [rollKey, providedSourceId] of Object.entries(usedRollSourcesByKey)) {
        const expectedSourceId = frozen.boundRollSourceIds[rollKey];
        if (!expectedSourceId || providedSourceId !== expectedSourceId) {
          return r2Failure(
            "FROZEN_PLAN_MISMATCH",
            "Fonte de rolagem não corresponde ao pedido congelado para esta ação.",
          );
        }
      }
    }
  }

  // Verifica unicidade e não-reuso de todos os `rollSourceId` efetivamente fornecidos na requisição.
  const allProvidedSourceIds: string[] = [];
  if (input.rolls?.damageRoll?.rollSourceId) {
    allProvidedSourceIds.push(input.rolls.damageRoll.rollSourceId);
  }
  for (const r of input.rolls?.srChecks ?? []) {
    if (r.rollSourceId) allProvidedSourceIds.push(r.rollSourceId);
  }
  for (const r of input.rolls?.saves ?? []) {
    if (r.rollSourceId) allProvidedSourceIds.push(r.rollSourceId);
  }

  const seenInAction = new Set<string>();
  for (const srcId of allProvidedSourceIds) {
    if (seenInAction.has(srcId)) {
      return r2Failure(
        "DUPLICATE_ROLL_SOURCE",
        "Fonte de rolagem duplicada na mesma ação; cada rolagem autoritativa exige rollSourceId único.",
      );
    }
    seenInAction.add(srcId);
    if (hasIdInCollection(execution.consumedRollSourceIds, srcId)) {
      return r2Failure(
        "ROLL_SOURCE_ALREADY_CONSUMED",
        "Fonte de rolagem já foi consumida por uma ação anterior; replay bloqueado.",
      );
    }
  }

  const consumedRollSourceIds = Object.values(usedRollSourcesByKey);
  return {
    ok: true,
    receipt: {
      actionId: execution.actionId,
      stateRevision: execution.stateRevision,
      planFingerprint: frozen?.fingerprint ?? currentPlan.fingerprint,
      consumedRollSourceIds,
      idempotencyKey: `${execution.actionId}@${execution.stateRevision}`,
    },
  };
}

export function isCasterAbleToCast(actor: Combatant): string | null {
  if (hasCondition(actor, "dead") || actor.hp <= -10) {
    return `${actor.name} está morto e não pode conjurar magias.`;
  }
  if (
    hasCondition(actor, "unconscious") ||
    hasCondition(actor, "paralyzed") ||
    hasCondition(actor, "petrified") ||
    hasCondition(actor, "stunned") ||
    hasCondition(actor, "dazed") ||
    hasCondition(actor, "sleeping") ||
    hasCondition(actor, "dying")
  ) {
    return `${actor.name} está incapacitado e não pode conjurar magias.`;
  }
  return null;
}

/**
 * Avalia o contrato de Campo Antimagia e Ataques de Oportunidade / Conjuração Defensiva
 * sem duplicar o loop de AoO do motor canônico.
 */
export function evaluateR2AooAndAntimagicContract(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Combatant,
  spellCircle: number,
  defensive = false,
): R2AooAndAntimagicContract {
  const casterInAntimagic = hasAntimagicSuppressionAt(state, actor);
  const threatenedByIds: string[] = [];
  for (const enemy of state.combatants) {
    if (enemy.team === actor.team) continue;
    if (hasCondition(enemy, "dead") || enemy.hp <= 0) continue;
    if (
      hasCondition(enemy, "unconscious") ||
      hasCondition(enemy, "paralyzed") ||
      hasCondition(enemy, "stunned") ||
      hasCondition(enemy, "dazed") ||
      hasCondition(enemy, "petrified") ||
      hasCondition(enemy, "sleeping")
    ) {
      continue;
    }
    const meleeReach = Math.max(
      enemy.reachFeet ?? 5,
      ...enemy.attacks
        .filter((a) => a.kind === "melee" || a.kind === "natural")
        .map((a) => a.reachFeet ?? 5),
    );
    if (
      meleeReach > 0 &&
      isCombatThreatenedBy(
        state,
        actor.position,
        actor.size,
        enemy.position,
        enemy.size,
        meleeReach,
        combatantElevationFeet(state.map, actor),
        combatantElevationFeet(state.map, enemy),
      )
    ) {
      threatenedByIds.push(enemy.id);
    }
  }
  const threatened = threatenedByIds.length > 0;
  return {
    casterInAntimagic,
    threatenedByIds,
    provokesAoo: threatened && !defensive,
    defensiveRequested: defensive,
    defensiveConcentrationDc: 15 + Math.max(0, Math.floor(spellCircle)),
    requiresDefensiveConcentrationCheck: threatened && defensive,
    handledByCanonicalEngineGate: true,
  };
}

function resolveCanonicalRawCasterLevel(
  baseCl: number,
  hostOrigin: R2HostVerifiedOriginContext | undefined,
): { ok: true; rawCl: number } | R2ValidationFailure {
  if (hostOrigin?.canonicalCasterLevelOverride !== undefined) {
    if (hostOrigin.verifiedByHost !== true) {
      return r2Failure(
        "HOST_ORIGIN_CONTEXT_REQUIRED",
        "Override de nível de conjurador exige contexto verificado pelo host.",
      );
    }
    const ov = hostOrigin.canonicalCasterLevelOverride;
    if (!Number.isInteger(ov) || ov < 1) {
      return r2Failure("INVALID_ORIGIN", "Override canônico de NC inválido.");
    }
    return { ok: true, rawCl: ov };
  }
  if (!Number.isFinite(baseCl) || baseCl < 1) {
    return r2Failure("INVALID_ORIGIN", "Nível de conjurador canônico ausente ou inválido.");
  }
  return { ok: true, rawCl: Math.floor(baseCl) };
}

/**
 * Valida origem canônica estrita da conjuração:
 * - Zero promoção de fallback legado (`actor.spells` nunca substitui `preparedEntries` em conjuração preparada).
 * - Exige `preparedEntryId` explícito, não gasto (`spent === false`), executável (`executable === true`) e progressão canônica.
 * - Domínios, autorização de conversão espontânea de Inflict e overrides de NC vêm EXCLUSIVAMENTE de `hostOrigin` (`verifiedByHost: true`).
 */
export function validateR2CastOrigin(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Combatant,
  rawSpellId: string,
  originReq: R2CastOriginRequest = {},
  defensive = false,
  hostOrigin?: R2HostVerifiedOriginContext,
): { ok: true; origin: R2ValidatedOrigin; aooContract: R2AooAndAntimagicContract } | R2ValidationFailure {
  const canonical = canonicalizeR2SpellId(rawSpellId);
  if (!isR2SpellId(canonical)) {
    return r2Failure("UNKNOWN_R2_SPELL", `Magia não pertence ao lote R2: ${rawSpellId}.`);
  }
  const spec = getR2SpellSpec(canonical);

  // Rejeita `hostOrigin` fornecido sem marca de verificação do servidor.
  if (hostOrigin !== undefined && hostOrigin.verifiedByHost !== true) {
    return r2Failure(
      "HOST_ORIGIN_CONTEXT_REQUIRED",
      "Contexto de origem do servidor inválido (verifiedByHost obrigatório).",
    );
  }

  const incapacitationErr = isCasterAbleToCast(actor);
  if (incapacitationErr) {
    return r2Failure("CASTER_INCAPACITATED", incapacitationErr);
  }

  const formCheck = canCastSpellInCurrentForm(actor);
  if (!formCheck.allowed) {
    return r2Failure(
      "FORM_BLOCKS_CASTING",
      formCheck.reason ?? `A forma atual de ${actor.name} impede conjurar ${spec.namePt}.`,
    );
  }

  const castMode =
    originReq.castMode ??
    (actor.spellcasting === "spontaneous" && !originReq.preparedEntryId
      ? "spontaneous-slot"
      : "prepared");

  // --- Caso 1: Conversão espontânea clerical para Inflict Wounds, Mass ---
  if (castMode === "spontaneous-inflict-conversion") {
    if (!isR2InflictMassSpellId(spec.id)) {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        `${spec.namePt} não é elegível para conversão espontânea de Infligir Ferimentos.`,
      );
    }
    if (!hostOrigin || hostOrigin.verifiedByHost !== true || hostOrigin.spontaneousInflictAuthorized !== true) {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        "Conversão espontânea de Infligir Ferimentos exige autorização canônica verificada pelo host.",
      );
    }
    if (actor.turnUndeadMode !== "rebuke") {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        `${actor.name} não canaliza energia negativa (repreensão de mortos-vivos).`,
      );
    }
    if (actor.alignment?.endsWith("B")) {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        `Clérigo de tendência Bondosa (${actor.alignment}) não pode converter magias espontaneamente em ${spec.namePt}.`,
      );
    }
    const clericProg = actor.casterProgressions?.find(
      (p) => p.listId === "cleric" && p.caster === "divine" && p.casting === "prepared",
    );
    if (!clericProg) {
      return r2Failure(
        "INVALID_ORIGIN",
        `${actor.name} não possui progressão divina preparada de Clérigo para conversão espontânea.`,
      );
    }
    if (!originReq.preparedEntryId) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `Conversão espontânea para ${spec.namePt} exige identificar exatamente o espaço preparado sacrificado.`,
      );
    }
    const sacrificed = actor.preparedEntries?.find((e) => e.entryId === originReq.preparedEntryId);
    if (!sacrificed || sacrificed.spent || !sacrificed.executable) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `Espaço preparado ${originReq.preparedEntryId} indisponível, não executável ou já gasto.`,
      );
    }
    if (sacrificed.progressionId !== "cleric") {
      return r2Failure(
        "INVALID_ORIGIN",
        `Conversão espontânea de Clérigo não pode sacrificar preparo da lista ${sacrificed.progressionId}.`,
      );
    }
    if (sacrificed.domainRestricted || sacrificed.viaAnyspell || sacrificed.preparedMetamagic) {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        "Conversão espontânea clerical não pode sacrificar espaço de domínio, Anyspell ou preparo metamágico.",
      );
    }
    const nativeCircle = spec.levelsByList.cleric;
    if (nativeCircle === undefined || sacrificed.circle < nativeCircle) {
      return r2Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} requer sacrificar espaço normal de Clérigo de ${nativeCircle}º círculo ou superior (recebido: ${sacrificed.circle}º).`,
      );
    }
    if (sacrificed.circle > clericProg.maxUnlockedCircle || nativeCircle > clericProg.maxUnlockedCircle) {
      return r2Failure(
        "CIRCLE_NOT_UNLOCKED",
        `Círculo ${nativeCircle}º não desbloqueado na progressão de Clérigo (máx. ${clericProg.maxUnlockedCircle}º).`,
      );
    }
    const abilityScore = effectiveAbilityScore(actor, clericProg.spellAbility);
    if (abilityScore < 10 + nativeCircle) {
      return r2Failure(
        "ABILITY_TOO_LOW",
        `Atributo de conjuração insuficiente (${clericProg.spellAbility.toUpperCase()} ${abilityScore} < ${10 + nativeCircle}).`,
      );
    }
    const clCheck = resolveCanonicalRawCasterLevel(clericProg.casterLevel, hostOrigin);
    if (!clCheck.ok) return clCheck;
    const neg = activeNegativeLevels(actor);
    const effectiveCl = Math.max(1, clCheck.rawCl - neg);
    const aooContract = evaluateR2AooAndAntimagicContract(state, actor, nativeCircle, defensive);
    if (aooContract.casterInAntimagic) {
      return r2Failure(
        "CASTER_IN_ANTIMAGIC",
        `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
        aooContract,
      );
    }
    const abMod = abilityModifier(abilityScore);
    const focus = spellFocusBonus(actor, spec.school);
    return {
      ok: true,
      origin: {
        spellId: spec.id,
        castMode: "spontaneous-inflict-conversion",
        listId: "cleric",
        effectiveCircle: nativeCircle,
        slotCircleSpent: sacrificed.circle,
        spellAbility: clericProg.spellAbility,
        rawCasterLevel: clCheck.rawCl,
        negativeLevelPenalty: neg,
        effectiveCasterLevel: effectiveCl,
        saveDc: 10 + nativeCircle + abMod + focus,
        dcBreakdown: {
          base: 10,
          spellCircle: nativeCircle,
          abilityModifier: abMod,
          spellFocusBonus: focus,
        },
        preparedEntryId: sacrificed.entryId,
        sacrificedSpellId: sacrificed.spellId,
        domainRestricted: false,
        viaAnyspell: false,
        dmmEligible: false,
        snapshotPolicy: "encounter-frozen-snapshot",
      },
      aooContract,
    };
  }

  // --- Caso 2: Conjurador Espontâneo (Feiticeiro / Bardo) — exige progressão canônica ---
  if (castMode === "spontaneous-slot") {
    const spontaneousProgs = (actor.casterProgressions ?? []).filter((p) => p.casting === "spontaneous");
    const prog = hostOrigin?.canonicalProgressionListId
      ? spontaneousProgs.find((p) => p.listId === hostOrigin.canonicalProgressionListId)
      : spontaneousProgs.length === 1
        ? spontaneousProgs[0]
        : undefined;
    if (!prog) {
      return r2Failure(
        "INVALID_ORIGIN",
        `Progressão espontânea canônica ausente ou ambígua para ${actor.name}.`,
      );
    }
    const nativeCircle = spec.levelsByList[prog.listId];
    if (nativeCircle === undefined) {
      return r2Failure("INVALID_ORIGIN", `${spec.namePt} não pertence à lista conjuradora ${prog.listId}.`);
    }
    const knowsSpell = actor.spells.some((s) => canonicalizeR2SpellId(s.id) === spec.id);
    if (!knowsSpell) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `${actor.name} não conhece ${spec.namePt} na lista espontânea.`,
      );
    }
    const slotCircle = originReq.spontaneousSlotCircle ?? nativeCircle;
    if (!Number.isInteger(slotCircle) || slotCircle < nativeCircle) {
      return r2Failure(
        "INVALID_ORIGIN",
        `Espaço de ${slotCircle}º círculo é inferior ao círculo mínimo (${nativeCircle}º) de ${spec.namePt} para ${prog.listId}.`,
      );
    }
    if (slotCircle > prog.maxUnlockedCircle) {
      return r2Failure(
        "CIRCLE_NOT_UNLOCKED",
        `Círculo ${slotCircle}º acima do máximo desbloqueado (${prog.maxUnlockedCircle}º) em ${prog.listId}.`,
      );
    }
    const slot = actor.spellSlots.find((s) => s.level === slotCircle && s.remaining > 0);
    if (!slot) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `${actor.name} não possui espaço livre de ${slotCircle}º círculo para ${spec.namePt}.`,
      );
    }
    const spellAbility: Ability = prog.spellAbility;
    const abilityScore = effectiveAbilityScore(actor, spellAbility);
    if (abilityScore < 10 + nativeCircle) {
      return r2Failure(
        "ABILITY_TOO_LOW",
        `Atributo de conjuração insuficiente (${spellAbility.toUpperCase()} ${abilityScore} < ${10 + nativeCircle}).`,
      );
    }
    const clCheck = resolveCanonicalRawCasterLevel(prog.casterLevel, hostOrigin);
    if (!clCheck.ok) return clCheck;
    const neg = activeNegativeLevels(actor);
    const effectiveCl = Math.max(1, clCheck.rawCl - neg);
    const aooContract = evaluateR2AooAndAntimagicContract(state, actor, nativeCircle, defensive);
    if (aooContract.casterInAntimagic) {
      return r2Failure(
        "CASTER_IN_ANTIMAGIC",
        `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
        aooContract,
      );
    }
    const abMod = abilityModifier(abilityScore);
    const focus = spellFocusBonus(actor, spec.school);
    return {
      ok: true,
      origin: {
        spellId: spec.id,
        castMode: "spontaneous-slot",
        listId: prog.listId,
        effectiveCircle: nativeCircle,
        slotCircleSpent: slotCircle,
        spellAbility,
        rawCasterLevel: clCheck.rawCl,
        negativeLevelPenalty: neg,
        effectiveCasterLevel: effectiveCl,
        saveDc: 10 + nativeCircle + abMod + focus,
        dcBreakdown: {
          base: 10,
          spellCircle: nativeCircle,
          abilityModifier: abMod,
          spellFocusBonus: focus,
        },
        domainRestricted: false,
        viaAnyspell: false,
        dmmEligible: false,
        snapshotPolicy: "encounter-frozen-snapshot",
      },
      aooContract,
    };
  }

  // --- Caso 3: Conjurador Preparado — SOMENTE ocorrência canônica exata (ZERO fallback legado) ---
  if (!Array.isArray(actor.preparedEntries) || actor.preparedEntries.length === 0) {
    return r2Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `${actor.name} não possui ocorrências preparadas canônicas (fallback legado desabilitado).`,
    );
  }
  if (!originReq.preparedEntryId || originReq.preparedEntryId.trim().length === 0) {
    return r2Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `Conjuração preparada de ${spec.namePt} exige preparedEntryId canônico exato.`,
    );
  }

  const entry = actor.preparedEntries.find((e) => e.entryId === originReq.preparedEntryId);
  if (!entry) {
    return r2Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `Preparação ${originReq.preparedEntryId} não encontrada no snapshot do encontro.`,
    );
  }
  if (entry.spent) {
    return r2Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `Preparação ${entry.entryId} de ${spec.namePt} já foi gasta.`,
    );
  }
  if (!entry.executable) {
    return r2Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `Preparação ${entry.entryId} não está marcada como executável na origem canônica.`,
    );
  }
  if (canonicalizeR2SpellId(entry.spellId) !== spec.id) {
    return r2Failure(
      "INVALID_ORIGIN",
      `Preparação ${entry.entryId} não corresponde à magia solicitada.`,
    );
  }

  const prog = actor.casterProgressions?.find((p) => p.listId === entry.progressionId);
  if (!prog) {
    return r2Failure(
      "INVALID_ORIGIN",
      `Progressão canônica ${entry.progressionId} ausente na ficha de ${actor.name}.`,
    );
  }

  // Subcaso 3A: Anyspell (espaço de domínio substituído por magia arcana)
  if (entry.viaAnyspell) {
    const anyMeta = entry.viaAnyspell;
    if (anyMeta.entryId !== entry.entryId || anyMeta.progressionId !== entry.progressionId) {
      return r2Failure("INVALID_ORIGIN", "Metadado Anyspell inconsistente com a entrada preparada.");
    }
    const arcaneCircle = spec.levelsByList[anyMeta.arcaneListId];
    if (arcaneCircle === undefined) {
      return r2Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} não pertence à lista arcana ${anyMeta.arcaneListId} (Anyspell).`,
      );
    }
    if (anyMeta.arcaneCircle !== arcaneCircle) {
      return r2Failure(
        "INVALID_ORIGIN",
        `Círculo arcano incompatível em Anyspell (${anyMeta.arcaneCircle}º vs ${arcaneCircle}º esperado).`,
      );
    }
    if (entry.circle > prog.maxUnlockedCircle) {
      return r2Failure(
        "CIRCLE_NOT_UNLOCKED",
        `Espaço de domínio ${entry.circle}º excede o máximo desbloqueado (${prog.maxUnlockedCircle}º).`,
      );
    }
    const spellAbility: Ability = anyMeta.spellAbility;
    const abilityScore = effectiveAbilityScore(actor, spellAbility);
    if (abilityScore < 10 + arcaneCircle) {
      return r2Failure(
        "ABILITY_TOO_LOW",
        `Atributo insuficiente (${spellAbility.toUpperCase()} ${abilityScore} < ${10 + arcaneCircle}) para Anyspell.`,
      );
    }
    const clCheck = resolveCanonicalRawCasterLevel(anyMeta.casterLevel, hostOrigin);
    if (!clCheck.ok) return clCheck;
    const neg = activeNegativeLevels(actor);
    const effectiveCl = Math.max(1, clCheck.rawCl - neg);
    const aooContract = evaluateR2AooAndAntimagicContract(state, actor, arcaneCircle, defensive);
    if (aooContract.casterInAntimagic) {
      return r2Failure(
        "CASTER_IN_ANTIMAGIC",
        `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
        aooContract,
      );
    }
    const abMod = abilityModifier(abilityScore);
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
        dmmEligible: false,
        snapshotPolicy: "encounter-frozen-snapshot",
      },
      aooContract,
    };
  }

  // Subcaso 3B: Espaço de domínio (exige domínios canônicos verificados pelo host!)
  let nativeCircle: number | undefined;
  let resolvedListId = entry.progressionId;
  if (entry.domainRestricted) {
    if (!hostOrigin || hostOrigin.verifiedByHost !== true || !hostOrigin.grantedDomainIds?.length) {
      return r2Failure(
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
      return r2Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} não pertence a nenhum domínio concedido à ficha para o espaço ${entry.circle}º.`,
      );
    }
    resolvedListId = matchingDomain;
    nativeCircle = spec.levelsByList[matchingDomain];
  } else {
    nativeCircle = spec.levelsByList[entry.progressionId];
    if (nativeCircle === undefined) {
      return r2Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} não pertence à lista canônica ${entry.progressionId}.`,
      );
    }
  }

  if (nativeCircle === undefined || entry.circle < nativeCircle) {
    return r2Failure(
      "INVALID_ORIGIN",
      `${spec.namePt} exige espaço de ${nativeCircle}º círculo ou superior em ${resolvedListId} (preparo em ${entry.circle}º).`,
    );
  }
  if (entry.circle > prog.maxUnlockedCircle) {
    return r2Failure(
      "CIRCLE_NOT_UNLOCKED",
      `Espaço de ${entry.circle}º círculo excede o máximo desbloqueado (${prog.maxUnlockedCircle}º) em ${prog.listId}.`,
    );
  }

  const spellAbility: Ability = prog.spellAbility;
  const abilityScore = effectiveAbilityScore(actor, spellAbility);
  if (abilityScore < 10 + nativeCircle) {
    return r2Failure(
      "ABILITY_TOO_LOW",
      `Atributo insuficiente (${spellAbility.toUpperCase()} ${abilityScore} < ${10 + nativeCircle}) para conjurar ${spec.namePt}.`,
    );
  }

  const clCheck = resolveCanonicalRawCasterLevel(prog.casterLevel, hostOrigin);
  if (!clCheck.ok) return clCheck;
  const metrics = preparedSpellCastMetrics(actor, spellAbility, nativeCircle, spec.school, clCheck.rawCl);
  const neg = metrics.negativeLevelPenalty;
  const effectiveCl = metrics.effectiveCasterLevel;
  const aooContract = evaluateR2AooAndAntimagicContract(state, actor, nativeCircle, defensive);
  if (aooContract.casterInAntimagic) {
    return r2Failure(
      "CASTER_IN_ANTIMAGIC",
      `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
      aooContract,
    );
  }
  const abMod = metrics.abilityMod;
  const focus = metrics.focus;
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
      negativeLevelPenalty: neg,
      effectiveCasterLevel: effectiveCl,
      saveDc: metrics.saveDc,
      dcBreakdown: {
        base: 10,
        spellCircle: nativeCircle,
        abilityModifier: abMod,
        spellFocusBonus: focus,
      },
      preparedEntryId: entry.entryId,
      domainRestricted: entry.domainRestricted,
      viaAnyspell: false,
      dmmEligible: false,
      snapshotPolicy: "encounter-frozen-snapshot",
    },
    aooContract,
  };
}

/**
 * Valida uma rolagem autoritativa de dados de dano/cura sem jamais usar `Math.random`.
 */
export function validateAuthoritativeDiceRoll(
  roll: R2AuthoritativeDiceRoll,
  expectedCount: number,
  expectedSides: number,
  label: string,
): { ok: true; dice: DieRoll[]; total: number } | R2ValidationFailure {
  if (!roll.rollSourceId || typeof roll.rollSourceId !== "string" || roll.rollSourceId.trim().length === 0) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Rolagem autoritativa de ${label} exige rollSourceId não vazio.`,
    );
  }
  if (roll.dieSides !== expectedSides) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Tipo de dado inválido em ${label}: esperado d${expectedSides}, recebido d${roll.dieSides}.`,
    );
  }
  if (!Array.isArray(roll.rolls) || roll.rolls.length !== expectedCount) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Quantidade de dados inválida em ${label}: esperado ${expectedCount}d${expectedSides}, recebido ${roll.rolls?.length ?? 0}.`,
    );
  }
  const dice: DieRoll[] = [];
  let total = 0;
  for (const val of roll.rolls) {
    if (!Number.isInteger(val) || val < 1 || val > expectedSides) {
      return r2Failure(
        "INVALID_ROLL_PAYLOAD",
        `Valor de dado fora da faixa [1..${expectedSides}] em ${label}: ${String(val)}.`,
      );
    }
    dice.push({ sides: expectedSides, value: val });
    total += val;
  }
  return { ok: true, dice, total };
}

export function validateAuthoritativeD20(
  roll: R2AuthoritativeD20Roll,
  label: string,
): { ok: true; naturalRoll: number } | R2ValidationFailure {
  if (!roll.rollSourceId || typeof roll.rollSourceId !== "string" || roll.rollSourceId.trim().length === 0) {
    return r2Failure("INVALID_ROLL_PAYLOAD", `${label} exige rollSourceId autoritativo.`);
  }
  if (!Number.isInteger(roll.naturalRoll) || roll.naturalRoll < 1 || roll.naturalRoll > 20) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Valor de d20 inválido em ${label}: ${String(roll.naturalRoll)} (esperado inteiro 1..20).`,
    );
  }
  return { ok: true, naturalRoll: roll.naturalRoll };
}

/**
 * Avalia RM autoritativamente para um alvo usando uma rolagem d20 injetada (nunca rola RNG).
 * SRD 3.5: teste de NC contra RM NÃO tem sucesso/falha automática em 20/1 natural.
 */
export function evaluateAuthoritativeSrCheck(input: {
  state: Pick<CombatState, "map" | "combatants" | "rulesVersion">;
  actor: Combatant;
  target: Combatant;
  spec: R2SpellSpec;
  effectiveCl: number;
  perceivedByCaster: boolean;
  subjectObjectId?: string;
  loweredVoluntarily?: boolean;
  injectedRoll?: R2AuthoritativeD20Roll;
}):
  | { status: "skipped"; record: R2SrResolutionRecord }
  | { status: "needs-roll"; effectiveSr: number; penetration: number }
  | { status: "resolved"; record: R2SrResolutionRecord; event: R2HostPrivatePlannedEvent }
  | R2ValidationFailure {
  const {
    state,
    actor,
    target,
    spec,
    effectiveCl,
    perceivedByCaster,
    subjectObjectId,
    loweredVoluntarily,
    injectedRoll,
  } = input;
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
    const record: R2SrResolutionRecord = {
      checked: true,
      immuneBySpellImmunity: true,
      effectiveSr: Number.POSITIVE_INFINITY,
      resisted: true,
    };
    const event: R2HostPrivatePlannedEvent = {
      visibility: "host-private",
      ...(subjectObjectId ? { subjectObjectId } : {}),
      hiddenFromPlayers: !perceivedByCaster,
      containsSecretDcOrSr: true,
      type: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      check: {
        kind: "special",
        subkind: "spell-resistance",
        actorId: actor.id,
        targetId: target.id,
        sourceLabel: "Imunidade à Magia",
        dice: [],
        bonus: 0,
        modifiers: [],
        total: 0,
        status: "fail",
        appliedSummary: `Imunidade à Magia (${spec.namePt})`,
        rulesVersion,
      },
      message: `${target.name} é imune a ${spec.namePt} (Imunidade à Magia — RM imbatível).`,
    };
    return { status: "resolved", record, event };
  }

  const inAntimagic = hasAntimagicSuppressionAt(state, target);
  const sr = effectiveSpellResistance(target, { inAntimagic });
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

  const valid = validateAuthoritativeD20(injectedRoll, "teste de RM");
  if (!valid.ok) return valid;

  const bonus = Math.max(1, effectiveCl) + pen;
  const total = valid.naturalRoll + bonus;
  const penetrated = total >= sr;
  const modifiers: RollModifier[] = [{ label: "nível de conjurador", value: Math.max(1, effectiveCl) }];
  if (pen !== 0) modifiers.push({ label: "penetração", value: pen });

  const record: R2SrResolutionRecord = {
    checked: true,
    immuneBySpellImmunity: false,
    effectiveSr: sr,
    rollSourceId: injectedRoll.rollSourceId,
    naturalRoll: valid.naturalRoll,
    bonus,
    total,
    resisted: !penetrated,
  };
  const event: R2HostPrivatePlannedEvent = {
    visibility: "host-private",
    ...(subjectObjectId ? { subjectObjectId } : {}),
    hiddenFromPlayers: !perceivedByCaster,
    containsSecretDcOrSr: true,
    type: "spell-resistance",
    actorId: actor.id,
    targetId: target.id,
    dice: [{ sides: 20, value: valid.naturalRoll }],
    bonus,
    dc: sr,
    total,
    modifiers,
    rollSourceId: injectedRoll.rollSourceId,
    ...(injectedRoll.resolutionSource && injectedRoll.resolutionSource !== "deterministic-fixture"
      ? { resolutionSource: injectedRoll.resolutionSource }
      : {}),
    check: {
      kind: "special",
      subkind: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      sourceLabel: "Resistência à Magia",
      dice: [{ sides: 20, value: valid.naturalRoll }],
      bonus,
      modifiers,
      total,
      dc: sr,
      status: penetrated ? "success" : "fail",
      appliedSummary: penetrated ? "Venceu RM" : "Magia resistida",
      rulesVersion,
    },
    message: penetrated
      ? `${actor.name} vence a Resistência à Magia de ${target.name} (${total} contra ${sr}).`
      : `${target.name} resiste à magia (${total} contra Resistência ${sr}).`,
  };
  return { status: "resolved", record, event };
}

/**
 * Avalia um Teste de Resistência autoritativo a partir de uma rolagem d20 injetada (zero RNG).
 */
export function evaluateAuthoritativeSave(input: {
  state: Pick<CombatState, "rulesVersion">;
  actor: Combatant;
  target: Combatant;
  saveType: SaveType;
  dc: number;
  saveCtx: SaveContext;
  perceivedByCaster: boolean;
  subjectObjectId?: string;
  injectedRoll?: R2AuthoritativeSaveRoll;
  affectsObjects?: boolean;
}):
  | { status: "needs-roll"; bonus: number; modifiers: readonly RollModifier[]; naturalAuto: boolean }
  | { status: "resolved"; record: R2SaveResolutionRecord; event: R2HostPrivatePlannedEvent }
  | R2ValidationFailure {
  const {
    state,
    actor,
    target,
    saveType,
    dc,
    saveCtx,
    perceivedByCaster,
    subjectObjectId,
    injectedRoll,
    affectsObjects,
  } = input;
  const rulesVersion: CombatRuleVersion = state.rulesVersion ?? "checks-v3";
  const naturalAuto = rulesVersion === "checks-v3";
  const label = SAVE_LABEL[saveType];

  const immuneReason = affectsObjects ? null : immunityReasonForSave(target, saveCtx);
  if (immuneReason) {
    const record: R2SaveResolutionRecord = {
      attempted: false,
      saveType,
      dc,
      passed: true,
      immuneReason,
    };
    const event: R2HostPrivatePlannedEvent = {
      visibility: "host-private",
      ...(subjectObjectId ? { subjectObjectId } : {}),
      hiddenFromPlayers: !perceivedByCaster,
      containsSecretDcOrSr: true,
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      saveType,
      dc,
      check: {
        kind: "save",
        saveType,
        actorId: actor.id,
        targetId: target.id,
        sourceLabel: saveCtx.sourceLabel ?? label,
        dice: [],
        bonus: 0,
        modifiers: [],
        total: 0,
        dc,
        status: "immune",
        appliedSummary: immuneReason,
        rulesVersion,
      },
      message: `${target.name} é imune (${immuneReason}).`,
    };
    return { status: "resolved", record, event };
  }

  const breakdown = effectiveSaveBreakdownDetailed(target, saveType, saveCtx);
  const bonus = injectedRoll?.bonusOverride ?? breakdown.total;
  const modifiers: readonly RollModifier[] = injectedRoll?.modifiersOverride ?? breakdown.modifiers;

  if (!injectedRoll) {
    return { status: "needs-roll", bonus, modifiers, naturalAuto };
  }
  if (injectedRoll.saveType !== saveType) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Tipo de TR inválido: esperado ${saveType}, recebido ${injectedRoll.saveType}.`,
    );
  }
  const valid = validateAuthoritativeD20(injectedRoll, `TR de ${label}`);
  if (!valid.ok) return valid;

  const roll = valid.naturalRoll;
  const total = roll + bonus;
  const natural: 1 | 20 | undefined = naturalAuto ? (roll === 1 ? 1 : roll === 20 ? 20 : undefined) : undefined;
  const passed = naturalAuto ? roll !== 1 && (roll === 20 || total >= dc) : total >= dc;
  const natNote = natural === 20 ? " (20 natural)" : natural === 1 ? " (1 natural)" : "";

  const record: R2SaveResolutionRecord = {
    attempted: true,
    saveType,
    dc,
    rollSourceId: injectedRoll.rollSourceId,
    naturalRoll: roll,
    bonus,
    total,
    ...(natural ? { natural } : {}),
    passed,
    modifiers,
  };
  const event: R2HostPrivatePlannedEvent = {
    visibility: "host-private",
    ...(subjectObjectId ? { subjectObjectId } : {}),
    hiddenFromPlayers: !perceivedByCaster,
    containsSecretDcOrSr: true,
    type: "save",
    actorId: actor.id,
    targetId: target.id,
    saveType,
    dice: [{ sides: 20, value: roll }],
    bonus,
    dc,
    total,
    modifiers: [...modifiers],
    ...(natural ? { natural } : {}),
    rollSourceId: injectedRoll.rollSourceId,
    ...(injectedRoll.resolutionSource && injectedRoll.resolutionSource !== "deterministic-fixture"
      ? { resolutionSource: injectedRoll.resolutionSource }
      : {}),
    check: {
      kind: "save",
      saveType,
      actorId: actor.id,
      targetId: target.id,
      sourceLabel: saveCtx.sourceLabel ?? label,
      dice: [{ sides: 20, value: roll }],
      bonus,
      modifiers: [...modifiers],
      total,
      dc,
      ...(natural ? { natural } : {}),
      status: passed ? "success" : "fail",
      rulesVersion,
    },
    message: passed
      ? `${target.name} resiste (${label} ${total} contra CD ${dc})${natNote}.`
      : `${target.name} falha em ${label} (${total} contra CD ${dc})${natNote}.`,
  };
  return { status: "resolved", record, event };
}

/**
 * Prévia PURA (zero mutação de `target.activeEffects`) da mitigação de dano elemental SRD 3.5.
 */
export function previewPureEnergyMitigation(
  target: Pick<Combatant, "id" | "damageImmunities" | "damageResistances" | "damageVulnerabilities" | "activeEffects">,
  rawAmount: number,
  energyType: "fire" | "sonic",
): {
  immune: boolean;
  absorbedByProtection: number;
  reducedByResistance: number;
  resistanceApplied: number;
  vulnerabilityAdded: number;
  finalAmount: number;
  notes: string[];
  absorptionDeltas: R2EnergyAbsorptionDelta[];
} {
  const amount = Math.max(0, Math.floor(rawAmount));
  if (amount <= 0) {
    return {
      immune: false,
      absorbedByProtection: 0,
      reducedByResistance: 0,
      resistanceApplied: 0,
      vulnerabilityAdded: 0,
      finalAmount: 0,
      notes: [],
      absorptionDeltas: [],
    };
  }
  const labelPt = ENERGY_PROTECTION_LABEL_PT[energyType].toLowerCase();

  if (target.damageImmunities?.includes(energyType as DamageType)) {
    return {
      immune: true,
      absorbedByProtection: 0,
      reducedByResistance: 0,
      resistanceApplied: 0,
      vulnerabilityAdded: 0,
      finalAmount: 0,
      notes: [`imune a ${labelPt}`],
      absorptionDeltas: [],
    };
  }

  let remaining = amount;
  let absorbedByProtection = 0;
  const absorptionDeltas: R2EnergyAbsorptionDelta[] = [];
  const notes: string[] = [];

  for (const eff of target.activeEffects ?? []) {
    if (
      remaining > 0 &&
      eff.energyAbsorption &&
      eff.energyAbsorption.type === energyType &&
      eff.energyAbsorption.remaining > 0
    ) {
      const absorbed = Math.min(remaining, eff.energyAbsorption.remaining);
      const remainingAfter = eff.energyAbsorption.remaining - absorbed;
      remaining -= absorbed;
      absorbedByProtection += absorbed;
      const label = eff.label ?? `Proteção contra Energia (${ENERGY_PROTECTION_LABEL_PT[energyType]})`;
      absorptionDeltas.push({
        targetId: target.id,
        effectId: eff.id,
        energyType,
        absorbed,
        remainingBefore: eff.energyAbsorption.remaining,
        remainingAfter,
        discharged: remainingAfter <= 0,
        label,
      });
    }
  }
  if (absorbedByProtection > 0) {
    notes.push(`Proteção contra Energia absorveu ${absorbedByProtection} de ${labelPt}`);
  }

  let resistanceApplied = 0;
  let reducedByResistance = 0;
  if (remaining > 0) {
    resistanceApplied = effectiveEnergyResistanceForType(target, energyType);
    if (resistanceApplied > 0) {
      reducedByResistance = Math.min(remaining, resistanceApplied);
      remaining = Math.max(0, remaining - resistanceApplied);
      notes.push(`resistência ${resistanceApplied} a ${labelPt} (−${reducedByResistance})`);
    }
  }

  let vulnerabilityAdded = 0;
  if (remaining > 0 && target.damageVulnerabilities?.includes(energyType)) {
    vulnerabilityAdded = Math.floor(remaining / 2);
    remaining += vulnerabilityAdded;
    notes.push(`vulnerável a ${labelPt} (+50%: +${vulnerabilityAdded})`);
  }

  return {
    immune: false,
    absorbedByProtection,
    reducedByResistance,
    resistanceApplied,
    vulnerabilityAdded,
    finalAmount: remaining,
    notes,
    absorptionDeltas,
  };
}
