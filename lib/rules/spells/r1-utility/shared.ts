import type { Position, Position3D } from "@/lib/rules/types";
import {
  DIVINATION_BARRIER_THRESHOLDS_INCHES,
  R1_UTILITY_SPELLS,
  resolveR1SpellId,
} from "./specs";
import type {
  R1AnySpellId,
  R1AuthoritativeRollOutcome,
  R1AuthoritativeSlotDebitLedger,
  R1BarrierEvaluation,
  R1BarrierSegment,
  R1CasterContext,
  R1CastingOrigin,
  R1HostConfirmedCastOrigin,
  R1HostConfirmedMetamagicFeat,
  R1RollRequest,
  R1RollValidationResult,
} from "./types";

/**
 * Selos privados (Symbol não global / não serializável em JSON) que impedem payloads planos
 * vindos do cliente de falsificarem projeção do servidor, confirmação de metamagia/domínio,
 * resultado de rolagem autoritativa ou ledger de slot já debitado.
 */
const SERVER_PROJECTION_SEAL = Symbol("r1.server.projection.seal");
const SERVER_ROLL_OUTCOME_SEAL = Symbol("r1.server.roll.outcome.seal");
const SERVER_HOST_ORIGIN_SEAL = Symbol("r1.server.host.origin.seal");
const SERVER_SLOT_LEDGER_SEAL = Symbol("r1.server.slot.ledger.seal");

function attachPrivateSeal<T extends object>(obj: T, seal: symbol): Readonly<T> {
  Object.defineProperty(obj, seal, {
    value: true,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return Object.freeze(obj);
}

function hasPrivateSeal(value: unknown, seal: symbol): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as Record<symbol, unknown>)[seal] === true
  );
}

/** Selagem interna compartilhada apenas entre os construtores autoritativos da camada R1. */
export function sealServerProjectionObject<T extends object>(obj: T): Readonly<T> {
  return attachPrivateSeal(obj, SERVER_PROJECTION_SEAL);
}

export function isServerSealedProjection(value: unknown): boolean {
  return hasPrivateSeal(value, SERVER_PROJECTION_SEAL);
}

/** Listas SRD 3.5 que conjuram por preparo vs conjuração espontânea. */
export const SRD_CASTING_ORIGIN_BY_LIST: Readonly<Record<string, R1CastingOrigin>> = {
  cleric: "prepared",
  druid: "prepared",
  wizard: "prepared",
  paladin: "prepared",
  ranger: "prepared",
  sorcerer: "spontaneous",
  bard: "spontaneous",
  assassin: "spontaneous",
};

/** Ajuste mínimo SRD 3.5 de círculo para talentos de metamagia confirmados pelo host. */
export const SRD_METAMAGIC_LEVEL_ADJUSTMENT: Readonly<
  Record<R1HostConfirmedMetamagicFeat, number>
> = {
  "silent-spell": 1,
  "still-spell": 1,
  "extend-spell": 1,
  "heighten-spell": 1,
  "widen-spell": 3,
};

export interface CreateHostConfirmedCastOriginInput {
  casterId: string;
  preparedOccurrenceId: string;
  spellId: R1AnySpellId;
  casterClassList: string;
  castingOrigin: R1CastingOrigin;
  slotKind: "normal" | "domain";
  domainListId?: string;
  effectiveCircle: number;
  higherSlotConfirmed?: boolean;
  metamagicFeats?: readonly R1HostConfirmedMetamagicFeat[];
  metamagicLevelAdjustment?: number;
  hostRevision: number;
}

/**
 * Emite confirmação selada pelo servidor/host para slot de círculo superior, metamagia ou domínio.
 * Jamais pode ser forjada por payload JSON do cliente.
 */
export function createHostConfirmedCastOrigin(
  input: CreateHostConfirmedCastOriginInput,
): R1HostConfirmedCastOrigin {
  const obj: R1HostConfirmedCastOrigin = {
    __r1HostOriginBrand: "host-confirmed-cast-origin",
    casterId: input.casterId,
    preparedOccurrenceId: input.preparedOccurrenceId,
    spellId: input.spellId,
    casterClassList: input.casterClassList,
    castingOrigin: input.castingOrigin,
    slotKind: input.slotKind,
    domainListId: input.domainListId,
    effectiveCircle: input.effectiveCircle,
    higherSlotConfirmed: input.higherSlotConfirmed,
    metamagicFeats: input.metamagicFeats ? Object.freeze([...input.metamagicFeats]) : undefined,
    metamagicLevelAdjustment: input.metamagicLevelAdjustment,
    hostRevision: input.hostRevision,
  };
  return attachPrivateSeal(obj, SERVER_HOST_ORIGIN_SEAL);
}

export function isHostConfirmedCastOrigin(value: unknown): value is R1HostConfirmedCastOrigin {
  return (
    hasPrivateSeal(value, SERVER_HOST_ORIGIN_SEAL) &&
    (value as R1HostConfirmedCastOrigin).__r1HostOriginBrand === "host-confirmed-cast-origin"
  );
}

export interface CreateAuthoritativeRollOutcomeInput {
  outcomeId: string;
  castId: string;
  requestId: string;
  actorId: string;
  naturalD20: number;
  bonus: number;
  total: number;
  expectedContextVersion: number;
  expectedHostRevision: number;
  resolutionSource: "manual" | "timeout" | "delegated" | "gm-authoritative";
  resolvedAtGameSeconds: number;
}

/**
 * Constrói um resultado de rolagem autoritativo selado pelo servidor (ponte P3 / Interactive Rolls).
 * Objetos planos enviados pelo cliente não possuem o selo privado e falham fechado na validação.
 */
export function createAuthoritativeRollOutcome(
  input: CreateAuthoritativeRollOutcomeInput,
): R1AuthoritativeRollOutcome {
  const obj: R1AuthoritativeRollOutcome = {
    __r1RollOutcomeBrand: "server-authoritative-roll-outcome",
    outcomeId: input.outcomeId,
    castId: input.castId,
    requestId: input.requestId,
    actorId: input.actorId,
    naturalD20: input.naturalD20,
    bonus: input.bonus,
    total: input.total,
    expectedContextVersion: input.expectedContextVersion,
    expectedHostRevision: input.expectedHostRevision,
    resolutionSource: input.resolutionSource,
    resolvedAtGameSeconds: input.resolvedAtGameSeconds,
  };
  return attachPrivateSeal(obj, SERVER_ROLL_OUTCOME_SEAL);
}

export function isServerSealedRollOutcome(value: unknown): value is R1AuthoritativeRollOutcome {
  return (
    hasPrivateSeal(value, SERVER_ROLL_OUTCOME_SEAL) &&
    (value as R1AuthoritativeRollOutcome).__r1RollOutcomeBrand === "server-authoritative-roll-outcome"
  );
}

export interface CreateAuthoritativeSlotDebitLedgerInput {
  ledgerId: string;
  castId: string;
  spellId: R1AnySpellId;
  casterId: string;
  preparedOccurrenceId: string;
  casterClassList: string;
  preparedCircle: number;
  targetRefId: string;
  debitedAtGameSeconds: number;
  contextVersion: number;
  hostRevision: number;
  pendingRequestIds: readonly string[];
  consumedOutcomeIds?: readonly string[];
  spellResistanceAlreadyPassed?: boolean;
  wisdomCheckAlreadyFailed?: boolean;
  craftAlchemyCheckAlreadyFailed?: boolean;
  finalized?: boolean;
}

/**
 * Emite comprovante/ledger selado pelo servidor confirmando que o espaço de magia foi debitado
 * para aquele `castId` e listando os `pendingRequestIds` / `consumedOutcomeIds` autoritativos.
 */
export function createAuthoritativeSlotDebitLedger(
  input: CreateAuthoritativeSlotDebitLedgerInput,
): R1AuthoritativeSlotDebitLedger {
  const obj: R1AuthoritativeSlotDebitLedger = {
    __r1SlotLedgerBrand: "server-authoritative-slot-ledger",
    ledgerId: input.ledgerId,
    castId: input.castId,
    spellId: input.spellId,
    casterId: input.casterId,
    preparedOccurrenceId: input.preparedOccurrenceId,
    casterClassList: input.casterClassList,
    preparedCircle: input.preparedCircle,
    targetRefId: input.targetRefId,
    slotDebited: true,
    debitedAtGameSeconds: input.debitedAtGameSeconds,
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    pendingRequestIds: Object.freeze([...input.pendingRequestIds]),
    consumedOutcomeIds: Object.freeze([...(input.consumedOutcomeIds ?? [])]),
    spellResistanceAlreadyPassed: input.spellResistanceAlreadyPassed,
    wisdomCheckAlreadyFailed: input.wisdomCheckAlreadyFailed,
    craftAlchemyCheckAlreadyFailed: input.craftAlchemyCheckAlreadyFailed,
    finalized: Boolean(input.finalized),
  };
  return attachPrivateSeal(obj, SERVER_SLOT_LEDGER_SEAL);
}

export function isServerSealedSlotDebitLedger(
  value: unknown,
): value is R1AuthoritativeSlotDebitLedger {
  return (
    hasPrivateSeal(value, SERVER_SLOT_LEDGER_SEAL) &&
    (value as R1AuthoritativeSlotDebitLedger).__r1SlotLedgerBrand ===
      "server-authoritative-slot-ledger"
  );
}

export interface R1CastEligibilityResult {
  allowed: boolean;
  rejectionCode?:
    | "invalid-caster-identity"
    | "invalid-caster-level"
    | "spell-not-on-class-list"
    | "invalid-casting-origin-for-list"
    | "prepared-occurrence-mismatch"
    | "invalid-prepared-circle"
    | "prepared-circle-below-required"
    | "unconfirmed-slot-circle-mismatch"
    | "unverified-host-origin"
    | "host-origin-mismatch"
    | "domain-slot-unconfirmed-or-ineligible"
    | "unconfirmed-metamagic-flags"
    | "no-spell-slot-available"
    | "caster-incapacitated"
    | "suppressed-by-antimagic-field"
    | "wild-shape-requires-natural-spell"
    | "missing-verbal-component"
    | "missing-somatic-component"
    | "missing-required-focus";
  rejectionReasonPt?: string;
  requiredCircle?: number;
  effectiveCircle?: number;
  confirmedMetamagicFeats?: readonly R1HostConfirmedMetamagicFeat[];
}

/**
 * Valida elegibilidade estrita de conjuração SRD 3.5 para qualquer magia R1, sempre fail-closed:
 * - Verifica lista conjuradora própria (sem prototype pollution) e origem (`prepared` vs `spontaneous`).
 * - Exige `preparedCircle` inteiro 0..9 e `preparedCircle >= requiredCircle`.
 * - Recusa círculo superior, metamagia ou slot de domínio sem `hostConfirmedOrigin` selado pelo host.
 * - Recusa flags declarativas arbitrárias (`isDomainSlot`, `metamagicFeats`) não confirmadas pelo host.
 */
export function validateR1CastEligibility(
  spellId: R1AnySpellId,
  caster: R1CasterContext,
  opts?: { allowZeroSlotContinuation?: boolean; expectedHostRevision?: number },
): R1CastEligibilityResult {
  const spec = R1_UTILITY_SPELLS[spellId];

  if (!caster.casterId?.trim() || !caster.preparedOccurrenceId?.trim()) {
    return {
      allowed: false,
      rejectionCode: "invalid-caster-identity",
      rejectionReasonPt: "Identidade do conjurador e ID da ocorrência preparada são obrigatórios.",
    };
  }

  if (!Number.isInteger(caster.casterLevel) || caster.casterLevel < 1) {
    return {
      allowed: false,
      rejectionCode: "invalid-caster-level",
      rejectionReasonPt: "Nível de conjurador inválido (deve ser inteiro >= 1).",
    };
  }

  if (!Object.prototype.hasOwnProperty.call(spec.levelsByList, caster.casterClassList)) {
    return {
      allowed: false,
      rejectionCode: "spell-not-on-class-list",
      rejectionReasonPt: `${spec.namePt} não pertence à lista de classe "${caster.casterClassList}" no SRD 3.5.`,
    };
  }

  const requiredCircle = spec.levelsByList[caster.casterClassList]!;
  const expectedOrigin = SRD_CASTING_ORIGIN_BY_LIST[caster.casterClassList];
  if (caster.castingOrigin !== undefined && expectedOrigin && caster.castingOrigin !== expectedOrigin) {
    return {
      allowed: false,
      rejectionCode: "invalid-casting-origin-for-list",
      rejectionReasonPt: `Origem de conjuração "${caster.castingOrigin}" incompatível com a lista "${caster.casterClassList}" (esperado "${expectedOrigin}").`,
    };
  }

  if (resolveR1SpellId(caster.preparedSpellId) !== spellId) {
    return {
      allowed: false,
      rejectionCode: "prepared-occurrence-mismatch",
      rejectionReasonPt: `A ocorrência "${caster.preparedOccurrenceId}" não corresponde a ${spec.namePt}.`,
    };
  }

  if (
    !Number.isInteger(caster.preparedCircle) ||
    caster.preparedCircle < 0 ||
    caster.preparedCircle > 9
  ) {
    return {
      allowed: false,
      rejectionCode: "invalid-prepared-circle",
      rejectionReasonPt: `Círculo preparado inválido (${String(caster.preparedCircle)}); esperado inteiro entre 0 e 9.`,
    };
  }

  if (caster.preparedCircle < requiredCircle) {
    return {
      allowed: false,
      rejectionCode: "prepared-circle-below-required",
      rejectionReasonPt: `${spec.namePt} exige no mínimo o ${requiredCircle}º círculo na lista "${caster.casterClassList}" (recebido ${caster.preparedCircle}º).`,
    };
  }

  // Se `hostConfirmedOrigin` estiver presente, validar selo privado e correspondência exata.
  let verifiedOrigin: R1HostConfirmedCastOrigin | undefined;
  if (caster.hostConfirmedOrigin !== undefined) {
    if (!isHostConfirmedCastOrigin(caster.hostConfirmedOrigin)) {
      return {
        allowed: false,
        rejectionCode: "unverified-host-origin",
        rejectionReasonPt:
          "Confirmação de origem/metamagia/domínio não autenticada pelo servidor (objeto cliente recusado).",
      };
    }
    const ho = caster.hostConfirmedOrigin;
    if (
      ho.casterId !== caster.casterId ||
      ho.preparedOccurrenceId !== caster.preparedOccurrenceId ||
      ho.spellId !== spellId ||
      ho.casterClassList !== caster.casterClassList ||
      ho.effectiveCircle !== caster.preparedCircle ||
      (expectedOrigin !== undefined && ho.castingOrigin !== expectedOrigin) ||
      (opts?.expectedHostRevision !== undefined && ho.hostRevision !== opts.expectedHostRevision)
    ) {
      return {
        allowed: false,
        rejectionCode: "host-origin-mismatch",
        rejectionReasonPt:
          "Confirmação de origem do host diverge do conjurador, ocorrência, magia, círculo ou revisão.",
      };
    }
    verifiedOrigin = ho;
  }

  // Slot de domínio: jamais aceitar flag arbitrária sem confirmação selada + presença na lista de domínio.
  const claimsDomainSlot =
    Boolean(caster.isDomainSlot) || verifiedOrigin?.slotKind === "domain";
  if (claimsDomainSlot) {
    const domainListId = verifiedOrigin?.domainListId;
    const domainMatchesSpec =
      Boolean(verifiedOrigin) &&
      verifiedOrigin!.slotKind === "domain" &&
      typeof domainListId === "string" &&
      domainListId.startsWith("domain:") &&
      Object.prototype.hasOwnProperty.call(spec.levelsByList, domainListId);
    if (!domainMatchesSpec) {
      return {
        allowed: false,
        rejectionCode: "domain-slot-unconfirmed-or-ineligible",
        rejectionReasonPt:
          `Slot de domínio recusado: ${spec.namePt} não pertence a uma lista de domínio confirmada pelo host.`,
      };
    }
  }

  // Metamagia declarativa: jamais aceitar sem confirmação selada pelo host.
  const declaredMetamagic = caster.metamagicFeats ?? [];
  if (declaredMetamagic.length > 0) {
    const confirmedList = verifiedOrigin?.metamagicFeats ?? [];
    const exactSameMetamagic =
      Boolean(verifiedOrigin) &&
      declaredMetamagic.length === confirmedList.length &&
      declaredMetamagic.every((feat) => confirmedList.includes(feat));
    if (!exactSameMetamagic) {
      return {
        allowed: false,
        rejectionCode: "unconfirmed-metamagic-flags",
        rejectionReasonPt:
          "Flags de metamagia não confirmadas pelo host são recusadas.",
      };
    }
  }

  const confirmedMetamagic: readonly R1HostConfirmedMetamagicFeat[] =
    verifiedOrigin?.metamagicFeats ?? [];

  // Círculo preparado superior ao nativo exige confirmação explícita do host (metamagia ou slot superior).
  if (caster.preparedCircle > requiredCircle) {
    if (!verifiedOrigin) {
      return {
        allowed: false,
        rejectionCode: "unconfirmed-slot-circle-mismatch",
        rejectionReasonPt: `Círculo preparado (${caster.preparedCircle}º) excede o círculo nativo (${requiredCircle}º) sem confirmação de metamagia/slot superior do host.`,
      };
    }
    const delta = caster.preparedCircle - requiredCircle;
    if (confirmedMetamagic.length > 0) {
      const minExpectedAdj = confirmedMetamagic.reduce(
        (acc, feat) => acc + SRD_METAMAGIC_LEVEL_ADJUSTMENT[feat],
        0,
      );
      const declaredAdj = verifiedOrigin.metamagicLevelAdjustment ?? minExpectedAdj;
      if (!Number.isInteger(declaredAdj) || declaredAdj < minExpectedAdj || declaredAdj !== delta) {
        return {
          allowed: false,
          rejectionCode: "unconfirmed-slot-circle-mismatch",
          rejectionReasonPt: `Ajuste de metamagia inconsistente para o ${caster.preparedCircle}º círculo (delta ${delta}, ajuste confirmado ${declaredAdj}).`,
        };
      }
    } else if (!verifiedOrigin.higherSlotConfirmed) {
      return {
        allowed: false,
        rejectionCode: "unconfirmed-slot-circle-mismatch",
        rejectionReasonPt:
          "Preparo em espaço de círculo superior exige confirmação explícita do host (`higherSlotConfirmed: true`).",
      };
    }
  } else if (confirmedMetamagic.length > 0) {
    // Metamagia com custo > 0 não pode ocupar círculo igual ao nativo sem ajuste confirmado (ex.: redução explícita).
    const adj = verifiedOrigin?.metamagicLevelAdjustment;
    if (adj !== 0) {
      return {
        allowed: false,
        rejectionCode: "unconfirmed-slot-circle-mismatch",
        rejectionReasonPt:
          "Metamagia aplicada sem aumento de círculo exige ajuste explícito confirmado pelo host.",
      };
    }
  }

  if (!opts?.allowZeroSlotContinuation && !caster.hasSpellSlotAvailable) {
    return {
      allowed: false,
      rejectionCode: "no-spell-slot-available",
      rejectionReasonPt: `Nenhum espaço de magia disponível para a ocorrência "${caster.preparedOccurrenceId}".`,
    };
  }

  if (caster.isIncapacitated) {
    return {
      allowed: false,
      rejectionCode: "caster-incapacitated",
      rejectionReasonPt: "Conjurador incapacitado não pode conjurar nem manter concentração.",
    };
  }

  if (caster.inAntimagicField) {
    return {
      allowed: false,
      rejectionCode: "suppressed-by-antimagic-field",
      rejectionReasonPt: "Campo Antimagia impede a conjuração e suprime efeitos mágicos no local.",
    };
  }

  const silentConfirmed = confirmedMetamagic.includes("silent-spell");
  const stillConfirmed = confirmedMetamagic.includes("still-spell");
  const needsVerbal = spec.components.verbal && !silentConfirmed;
  const needsSomatic = spec.components.somatic && !stillConfirmed;

  if (
    caster.components.inWildShape &&
    !caster.components.hasNaturalSpell &&
    (needsVerbal || needsSomatic || spec.components.focus)
  ) {
    return {
      allowed: false,
      rejectionCode: "wild-shape-requires-natural-spell",
      rejectionReasonPt:
        "Em Forma Selvagem, conjurar magias com componentes verbais, gestuais ou foco exige o talento Magia Natural (Natural Spell).",
    };
  }

  if (needsVerbal && !caster.components.canSpeak) {
    return {
      allowed: false,
      rejectionCode: "missing-verbal-component",
      rejectionReasonPt: `${spec.namePt} exige componente verbal (V), indisponível no estado atual.`,
    };
  }

  if (needsSomatic && !caster.components.canGesture) {
    return {
      allowed: false,
      rejectionCode: "missing-somatic-component",
      rejectionReasonPt: `${spec.namePt} exige componente gestual (S), indisponível no estado atual.`,
    };
  }

  if (spec.components.focus && !caster.components.hasCrystalOrMineralPrismFocus) {
    return {
      allowed: false,
      rejectionCode: "missing-required-focus",
      rejectionReasonPt: `${spec.namePt} exige foco obrigatório (F): ${spec.components.focusItemPt ?? "foco arcano/divino"}.`,
    };
  }

  return {
    allowed: true,
    requiredCircle,
    effectiveCircle: caster.preparedCircle,
    confirmedMetamagicFeats: confirmedMetamagic,
  };
}

/**
 * Avalia barreiras físicas/mágicas de adivinhação conforme SRD 3.5:
 * - Folha fina de chumbo (qualquer espessura > 0) bloqueia.
 * - 1 polegada de metal comum bloqueia.
 * - 1 pé (12 polegadas) de pedra bloqueia.
 * - 3 pés (36 polegadas) de madeira ou terra bloqueiam.
 * - Campo Antimagia bloqueia.
 * - Material desconhecido falha fechado (bloqueia revelação e solicita adjudicação GM).
 * - Múltiplas barreiras somam frações proporcionais (soma >= 1 bloqueia).
 */
export function evaluateDivinationBarriers(
  segments: readonly R1BarrierSegment[] | undefined,
): R1BarrierEvaluation {
  if (!segments || segments.length === 0) {
    return {
      blocked: false,
      cumulativeRatio: 0,
      requiresGmAdjudication: false,
      gmDetailPt: "Nenhuma barreira física interposta.",
    };
  }

  let cumulativeRatio = 0;
  const details: string[] = [];

  for (const seg of segments) {
    const thickness = Number.isFinite(seg.thicknessInches) ? Math.max(0, seg.thicknessInches) : 0;

    if (seg.material === "antimagic-field") {
      return {
        blocked: true,
        reason: "antimagic-field",
        cumulativeRatio: 1,
        requiresGmAdjudication: false,
        gmDetailPt: `Bloqueado por Campo Antimagia (${seg.labelPt ?? seg.id}).`,
      };
    }

    if (seg.material === "unknown-material") {
      return {
        blocked: true,
        reason: "unknown-material-fail-closed",
        cumulativeRatio: 1,
        requiresGmAdjudication: true,
        gmDetailPt: `Barreira "${seg.labelPt ?? seg.id}" sem material definido; bloqueio preventivo até adjudicação GM.`,
      };
    }

    if (seg.material === "lead") {
      if (thickness > 0) {
        return {
          blocked: true,
          reason: "lead-sheet",
          cumulativeRatio: 1,
          requiresGmAdjudication: false,
          gmDetailPt: `Bloqueado por folha fina de chumbo (${thickness}" em ${seg.labelPt ?? seg.id}).`,
        };
      }
      continue;
    }

    if (seg.material === "magical-force") {
      details.push(`${seg.labelPt ?? seg.id}: força mágica (penetrável por padrão)`);
      continue;
    }

    const threshold = DIVINATION_BARRIER_THRESHOLDS_INCHES[seg.material];
    const ratio = thickness / threshold;
    cumulativeRatio += ratio;
    details.push(`${seg.labelPt ?? seg.id}: ${seg.material} ${thickness}"/${threshold}"`);

    if (thickness >= threshold) {
      const reason =
        seg.material === "common-metal"
          ? "common-metal-threshold"
          : seg.material === "stone"
            ? "stone-threshold"
            : seg.material === "wood"
              ? "wood-threshold"
              : "dirt-threshold";
      return {
        blocked: true,
        reason,
        cumulativeRatio: Math.round(cumulativeRatio * 1000) / 1000,
        requiresGmAdjudication: false,
        gmDetailPt: `Bloqueado por ${seg.material} (${thickness}" >= ${threshold}") — ${details.join("; ")}.`,
      };
    }
  }

  const roundedRatio = Math.round(cumulativeRatio * 1000) / 1000;
  if (roundedRatio >= 1) {
    return {
      blocked: true,
      reason: "cumulative-barrier-threshold",
      cumulativeRatio: roundedRatio,
      requiresGmAdjudication: false,
      gmDetailPt: `Bloqueado por barreiras cumulativas (razão ${roundedRatio} >= 1) — ${details.join("; ")}.`,
    };
  }

  return {
    blocked: false,
    cumulativeRatio: roundedRatio,
    requiresGmAdjudication: false,
    gmDetailPt: `Penetrado (${details.join("; ")}, razão acumulada ${roundedRatio}).`,
  };
}

/**
 * Valida estritamente um resultado de rolagem autoritativo antes de liberar informação/efeito:
 * - Exige selo privado de servidor (recusa objetos planos vindos do cliente).
 * - Exige correspondência exata de `castId`, `requestId`, `actorId`, `contextVersion`, `hostRevision`.
 * - Impede reuso de `outcomeId` já consumido (single-use).
 * - Aplica regra SRD 3.5 de 20 natural = sucesso automático e 1 natural = falha automática
 *   EXCLUSIVAMENTE em testes de resistência (`kind === "save"`), jamais em perícias, testes de
 *   habilidade (Sabedoria) ou testes de Resistência à Magia (nível de conjurador).
 */
export function validateAuthoritativeRollOutcome(
  request: R1RollRequest,
  outcome: R1AuthoritativeRollOutcome,
  opts?: { consumedOutcomeIds?: ReadonlySet<string> },
): R1RollValidationResult {
  if (!isServerSealedRollOutcome(outcome)) {
    return {
      valid: false,
      reason: "Resultado de rolagem não autenticado pelo servidor (objeto cliente recusado).",
    };
  }
  if (!outcome.outcomeId || !outcome.outcomeId.trim()) {
    return { valid: false, reason: "outcomeId ausente no resultado autoritativo." };
  }
  if (opts?.consumedOutcomeIds?.has(outcome.outcomeId)) {
    return { valid: false, reason: `outcomeId "${outcome.outcomeId}" já foi consumido (uso único).` };
  }
  if (outcome.castId !== request.castId) {
    return { valid: false, reason: "castId divergente (proibido reaproveitar rolagem de outro cast)." };
  }
  if (outcome.requestId !== request.requestId) {
    return { valid: false, reason: "requestId divergente do pedido emitido." };
  }
  if (outcome.actorId !== request.actorId) {
    return { valid: false, reason: "actorId divergente do ator autorizado para a rolagem." };
  }
  if (outcome.expectedContextVersion !== request.expectedContextVersion) {
    return { valid: false, reason: "contextVersion obsoleta na rolagem recebida." };
  }
  if (outcome.expectedHostRevision !== request.hostRevision) {
    return { valid: false, reason: "hostRevision obsoleta na rolagem recebida." };
  }
  if (!Number.isInteger(outcome.naturalD20) || outcome.naturalD20 < 1 || outcome.naturalD20 > 20) {
    return { valid: false, reason: "naturalD20 inválido (esperado inteiro entre 1 e 20)." };
  }
  if (outcome.bonus !== request.bonus) {
    return { valid: false, reason: "bônus divergente do modificador autoritativo do pedido." };
  }
  if (outcome.total !== outcome.naturalD20 + outcome.bonus) {
    return { valid: false, reason: "total inconsistente com naturalD20 + bonus." };
  }
  if (!Number.isFinite(outcome.resolvedAtGameSeconds) || outcome.resolvedAtGameSeconds < 0) {
    return { valid: false, reason: "resolvedAtGameSeconds inválido." };
  }

  // SRD 3.5: 20 natural = sucesso automático e 1 natural = falha automática SOMENTE em saving throws.
  if (request.kind === "save") {
    if (outcome.naturalD20 === 20) {
      return { valid: true, passed: true, automaticResult: "natural-20-save-success" };
    }
    if (outcome.naturalD20 === 1) {
      return { valid: true, passed: false, automaticResult: "natural-1-save-failure" };
    }
  }

  return {
    valid: true,
    passed: outcome.total >= request.dc,
  };
}

/**
 * Codificação 100% injetiva (prefixo de tipo + comprimento) para chaves de idempotência e requestIds.
 * Matematicamente livre de colisões: `["a:b"] !== ["a_b"]`, `["a", "b"] !== ["a|b"]`, `[1] !== ["1"]`.
 */
export function buildR1IdempotencyKey(parts: readonly (string | number)[]): string {
  const encoded = parts
    .map((part) => {
      if (typeof part === "number") {
        const normalized = Object.is(part, -0) ? "0" : String(part);
        return `n${normalized.length}:${normalized}`;
      }
      return `s${part.length}:${part}`;
    })
    .join("|");
  return `r1v2[${parts.length}](${encoded})`;
}

/** Calcula distância 3D em pés assumindo grade padrão de 5 pés por quadrado. */
export function computeDistanceFeet3D(
  a: Position | Position3D,
  b: Position | Position3D,
): number {
  const dx = (b.x - a.x) * 5;
  const dy = (b.y - a.y) * 5;
  const az = "elevationFeet" in a ? a.elevationFeet : 0;
  const bz = "elevationFeet" in b ? b.elevationFeet : 0;
  const dz = bz - az;
  return Math.round(Math.hypot(dx, dy, dz) * 100) / 100;
}

/**
 * Verifica se um ponto está dentro de um cone de 90 graus (padrão SRD 3.5 quarter-circle cone)
 * orientado por `facingDeg` (0 = +X leste, 90 = +Y sul, 180 = -X oeste, 270 = -Y norte) e raio `rangeFeet`.
 */
export function isWithinQuarterCone(
  origin: Position | Position3D,
  facingDeg: number,
  target: Position | Position3D,
  rangeFeet: number,
): boolean {
  const dist = computeDistanceFeet3D(origin, target);
  if (dist > rangeFeet + 1e-6) return false;
  if (dist === 0) return true;

  const dx = (target.x - origin.x) * 5;
  const dy = (target.y - origin.y) * 5;
  if (dx === 0 && dy === 0) return true;

  const rad = (facingDeg * Math.PI) / 180;
  const fx = Math.cos(rad);
  const fy = Math.sin(rad);
  const horizDist = Math.hypot(dx, dy);
  const dot = (dx * fx + dy * fy) / horizDist;
  return dot >= Math.SQRT1_2 - 1e-6;
}

/** Calcula CD padrão SRD 3.5 de magia: 10 + círculo efetivo + mod atributo + misc. */
export function computeR1SpellSaveDc(
  spellCircle: number,
  caster: Pick<R1CasterContext, "spellcastingAbilityMod" | "spellDcMiscBonus">,
): number {
  return (
    10 +
    Math.max(0, Math.floor(spellCircle)) +
    caster.spellcastingAbilityMod +
    (caster.spellDcMiscBonus ?? 0)
  );
}
