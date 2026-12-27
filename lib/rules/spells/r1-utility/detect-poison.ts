import type { Position, Position3D } from "@/lib/rules/types";
import {
  buildR1IdempotencyKey,
  computeDistanceFeet3D,
  evaluateDivinationBarriers,
  isServerSealedProjection,
  isServerSealedSlotDebitLedger,
  sealServerProjectionObject,
  validateAuthoritativeRollOutcome,
  validateR1CastEligibility,
} from "./shared";
import {
  DETECT_POISON_CONSTANTS,
  computeR1SpellRangeFeet,
} from "./specs";
import {
  R1_UTILITY_CONTRACT_VERSION,
  type R1AuthoritativeClock,
  type R1AuthoritativeRollOutcome,
  type R1AuthoritativeSlotDebitLedger,
  type R1BarrierEvaluation,
  type R1BarrierSegment,
  type R1CasterContext,
  type R1GmAdjudicationRequest,
  type R1ProjectionOrigin,
  type R1ProposedEvent,
  type R1ResolutionEnvelope,
  type R1RollRequest,
} from "./types";

export type DetectPoisonTargetKind = "creature" | "object" | "five-foot-cube";

export interface CreateServerAuthorizedPoisonTargetInput {
  targetId: string;
  labelPt: string;
  targetKind: DetectPoisonTargetKind;
  accessScope: "authorized-target" | "fog-unexplored" | "inaccessible-secret";
  hasPoisonMetadata: boolean;
  isPoisonedOrPoisonous?: boolean;
  exactPoisonNamePt?: string;
  position?: Position | Position3D;
  distanceFeet?: number;
  hasLineOfEffect: boolean;
  barriers?: readonly R1BarrierSegment[];
}

export interface DetectPoisonAuthorizedTarget {
  readonly __r1PoisonTargetBrand: "server-sealed-poison-target";
  readonly projectionOrigin: R1ProjectionOrigin;
  readonly targetId: string;
  readonly labelPt: string;
  readonly targetKind: DetectPoisonTargetKind;
  readonly accessScope: "authorized-target" | "fog-unexplored" | "inaccessible-secret";
  readonly hasPoisonMetadata: boolean;
  readonly isPoisonedOrPoisonous?: boolean;
  readonly exactPoisonNamePt?: string;
  readonly position?: Readonly<Position | Position3D>;
  readonly distanceFeet?: number;
  readonly hasLineOfEffect: boolean;
  readonly barriers?: readonly R1BarrierSegment[];
}

export function createServerAuthorizedPoisonTarget(
  input: CreateServerAuthorizedPoisonTargetInput,
): DetectPoisonAuthorizedTarget {
  return sealServerProjectionObject({
    __r1PoisonTargetBrand: "server-sealed-poison-target" as const,
    projectionOrigin: "server-authorized-slice" as const,
    ...input,
    position: input.position ? Object.freeze({ ...input.position }) : undefined,
    barriers: input.barriers
      ? Object.freeze(input.barriers.map((b) => Object.freeze({ ...b })))
      : undefined,
  });
}

export function isVerifiedDetectPoisonTarget(
  value: unknown,
): value is DetectPoisonAuthorizedTarget {
  return (
    isServerSealedProjection(value) &&
    (value as DetectPoisonAuthorizedTarget).__r1PoisonTargetBrand ===
      "server-sealed-poison-target" &&
    (value as DetectPoisonAuthorizedTarget).projectionOrigin === "server-authorized-slice"
  );
}

export interface DetectPoisonInput {
  commandId: string;
  castId: string;
  contextVersion: number;
  hostRevision: number;
  caster: R1CasterContext;
  clock: R1AuthoritativeClock;
  target: DetectPoisonAuthorizedTarget;
  identifyPreference?: "none" | "wisdom-first" | "craft-alchemy-first";
  /** Flag legada — NUNCA aceita sem `continuationLedger` selado pelo servidor. */
  isRollContinuation?: boolean;
  continuationLedger?: R1AuthoritativeSlotDebitLedger;
  authoritativeRollOutcomes?: readonly R1AuthoritativeRollOutcome[];
}

export interface DetectPoisonPlayerView {
  rangeFeet: number;
  targetId: string;
  targetLabelPt: string;
  poisonDetected?: boolean;
  poisonIdentificationStatus:
    | "not-applicable"
    | "not-requested"
    | "awaiting-identify-roll"
    | "identified"
    | "failed-to-identify"
    | "gm-adjudication-required";
  identifiedPoisonNamePt?: string;
  summaryPt: string;
}

export interface DetectPoisonGmPrivateAudit {
  castId: string;
  targetId: string;
  targetKind: DetectPoisonTargetKind;
  accessScope: DetectPoisonAuthorizedTarget["accessScope"];
  rangeFeet: number;
  barrierEvaluation?: R1BarrierEvaluation;
  truePoisonPresent?: boolean;
  truePoisonNamePt?: string;
  ledgerId?: string;
  rejectedRollReasons: readonly string[];
  gmDetailPt: string;
}

export type DetectPoisonResult = R1ResolutionEnvelope<
  DetectPoisonPlayerView,
  DetectPoisonGmPrivateAudit
> & {
  resolvedSubsteps?: {
    wisdomCheckFailed?: boolean;
    craftAlchemyCheckFailed?: boolean;
  };
};

/**
 * Resolve Detectar Veneno (expansão secundária R1 — SRD 3.5):
 * Alcance Curto (25 + 5 × floor(NC/2) pés), Instantânea, 1 criatura/objeto/cubo 5 pés,
 * alvo selado pelo servidor, ledger selado obrigatório para continuação, testes CD 20
 * Sabedoria / Ofícios (alquimia) sem sucesso/falha automáticos em 20/1 natural.
 */
export function resolveDetectPoison(input: DetectPoisonInput): DetectPoisonResult {
  const rangeFeet = computeR1SpellRangeFeet("detect-poison", Math.max(1, input.caster.casterLevel));

  const reject = (
    rejectionCode: string,
    rejectionReasonPt: string,
    rejectedRollReasons: readonly string[] = [],
  ): DetectPoisonResult => {
    const idempotencyKey = buildR1IdempotencyKey([
      "detect-poison",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "rejected",
      rejectionCode,
    ]);
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "detect-poison",
      castId: input.castId,
      status: "rejected",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: 0,
      newlyConsumedOutcomeIds: [],
      castFinalized: false,
      playerView: {
        rangeFeet,
        targetId: input.target?.targetId ?? "",
        targetLabelPt: input.target?.labelPt ?? "",
        poisonIdentificationStatus: "not-applicable",
        summaryPt: rejectionReasonPt,
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: input.target?.targetId ?? "",
        targetKind: input.target?.targetKind ?? "object",
        accessScope: input.target?.accessScope ?? "inaccessible-secret",
        rangeFeet,
        ledgerId: input.continuationLedger?.ledgerId,
        rejectedRollReasons,
        gmDetailPt: rejectionReasonPt,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode,
      rejectionReasonPt,
    };
  };

  if (!isVerifiedDetectPoisonTarget(input.target)) {
    return reject(
      "unverified-server-projection",
      "Detectar Veneno exige alvo selado pelo servidor (proibido marcador plano do cliente).",
    );
  }

  let verifiedLedger: R1AuthoritativeSlotDebitLedger | undefined;
  const hasContinuationIntent =
    Boolean(input.isRollContinuation) || input.continuationLedger !== undefined;

  if (hasContinuationIntent) {
    if (!input.continuationLedger) {
      return reject(
        "missing-authoritative-slot-ledger",
        "Continuação de Detectar Veneno exige ledger autoritativo selado.",
      );
    }
    if (!isServerSealedSlotDebitLedger(input.continuationLedger)) {
      return reject(
        "unverified-continuation-ledger",
        "Ledger de continuação não autenticado pelo servidor.",
      );
    }
    const ledger = input.continuationLedger;
    if (ledger.finalized) {
      return reject(
        "cast-already-finalized",
        "Este cast de Detectar Veneno já foi finalizado.",
      );
    }
    if (
      !ledger.slotDebited ||
      ledger.spellId !== "detect-poison" ||
      ledger.castId !== input.castId ||
      ledger.casterId !== input.caster.casterId ||
      ledger.preparedOccurrenceId !== input.caster.preparedOccurrenceId ||
      ledger.casterClassList !== input.caster.casterClassList ||
      ledger.preparedCircle !== input.caster.preparedCircle ||
      ledger.contextVersion !== input.contextVersion ||
      ledger.hostRevision !== input.hostRevision ||
      ledger.targetRefId !== input.target.targetId
    ) {
      return reject(
        "continuation-ledger-mismatch",
        "Ledger autoritativo diverge do cast, ocorrência, alvo, contexto ou revisão.",
      );
    }
    verifiedLedger = ledger;
  } else if ((input.authoritativeRollOutcomes?.length ?? 0) > 0) {
    return reject(
      "unsolicited-roll-outcome-without-ledger",
      "Resultados de rolagem exigem ledger selado de um cast já debitado.",
    );
  }

  const slotCost: 0 | 1 = verifiedLedger ? 0 : 1;

  const eligibility = validateR1CastEligibility("detect-poison", input.caster, {
    allowZeroSlotContinuation: Boolean(verifiedLedger),
    expectedHostRevision: input.hostRevision,
  });
  if (!eligibility.allowed) {
    return reject(
      eligibility.rejectionCode ?? "ineligible-cast",
      eligibility.rejectionReasonPt ?? "Conjuração de Detectar Veneno recusada.",
    );
  }

  if (input.target.accessScope !== "authorized-target") {
    return reject(
      "target-outside-authorized-projection",
      "Alvo inacessível ou sob névoa não revelada; Detectar Veneno não pode consultar entidades fora da projeção autorizada.",
    );
  }

  if (!input.target.hasLineOfEffect) {
    return reject("no-line-of-effect", "Sem linha de efeito até o alvo.");
  }

  const dist =
    input.target.distanceFeet !== undefined
      ? input.target.distanceFeet
      : input.caster.position && input.target.position
        ? computeDistanceFeet3D(input.caster.position, input.target.position)
        : null;

  if (dist !== null && dist > rangeFeet) {
    return reject(
      "out-of-range",
      `Alvo fora do alcance Curto (${dist} pés > ${rangeFeet} pés no NC ${input.caster.casterLevel}).`,
    );
  }

  const barrierEval = evaluateDivinationBarriers(input.target.barriers);
  if (barrierEval.blocked) {
    const adjudications: R1GmAdjudicationRequest[] = barrierEval.requiresGmAdjudication
      ? [
          {
            code: "unknown-barrier-material",
            spellId: "detect-poison",
            targetRefId: input.target.targetId,
            reasonPt: barrierEval.gmDetailPt,
            missingFields: ["target.barriers[].material"],
            recommendedGmGuidancePt:
              "Classificar barreira contra os limiares SRD 3.5 (chumbo, 1\" metal, 1' pedra, 3' madeira/terra).",
            blocksAutomaticResolution: true,
          },
        ]
      : [];
    const idempotencyKey = buildR1IdempotencyKey([
      "detect-poison",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "blocked-barrier",
      input.target.targetId,
    ]);
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "detect-poison",
      castId: input.castId,
      status: adjudications.length > 0 ? "gm-adjudication-required" : "resolved",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: adjudications.length > 0 ? 0 : slotCost,
      newlyConsumedOutcomeIds: [],
      castFinalized: adjudications.length === 0,
      playerView: {
        rangeFeet,
        targetId: input.target.targetId,
        targetLabelPt: input.target.labelPt,
        poisonDetected: adjudications.length > 0 ? undefined : false,
        poisonIdentificationStatus:
          adjudications.length > 0 ? "gm-adjudication-required" : "not-applicable",
        summaryPt:
          adjudications.length > 0
            ? "Leitura aguarda adjudicação do Mestre."
            : "Nenhum veneno detectado no alvo.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: input.target.targetId,
        targetKind: input.target.targetKind,
        accessScope: input.target.accessScope,
        rangeFeet,
        barrierEvaluation: barrierEval,
        truePoisonPresent: input.target.isPoisonedOrPoisonous,
        truePoisonNamePt: input.target.exactPoisonNamePt,
        rejectedRollReasons: [],
        gmDetailPt: barrierEval.gmDetailPt,
      },
      rollRequests: [],
      adjudications,
      proposedEvents: [],
    };
  }

  if (!input.target.hasPoisonMetadata || input.target.isPoisonedOrPoisonous === undefined) {
    const idempotencyKey = buildR1IdempotencyKey([
      "detect-poison",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "missing-poison-metadata",
      input.target.targetId,
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code: "missing-poison-metadata",
      spellId: "detect-poison",
      targetRefId: input.target.targetId,
      reasonPt: `Alvo "${input.target.labelPt}" sem metadado de veneno; requer adjudicação do Mestre.`,
      missingFields: ["target.hasPoisonMetadata", "target.isPoisonedOrPoisonous"],
      recommendedGmGuidancePt: "Confirmar se o alvo está envenenado ou é venenoso e qual veneno específico.",
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "detect-poison",
      castId: input.castId,
      status: "gm-adjudication-required",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: 0,
      newlyConsumedOutcomeIds: [],
      castFinalized: false,
      playerView: {
        rangeFeet,
        targetId: input.target.targetId,
        targetLabelPt: input.target.labelPt,
        poisonIdentificationStatus: "gm-adjudication-required",
        summaryPt: "Verificação de veneno neste alvo requer adjudicação do Mestre.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: input.target.targetId,
        targetKind: input.target.targetKind,
        accessScope: input.target.accessScope,
        rangeFeet,
        barrierEvaluation: barrierEval,
        rejectedRollReasons: [],
        gmDetailPt: adjudication.reasonPt,
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [],
    };
  }

  if (!input.target.isPoisonedOrPoisonous) {
    const idempotencyKey = buildR1IdempotencyKey([
      "detect-poison",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "clean",
      input.target.targetId,
    ]);
    const summaryPt = `Nenhum veneno detectado em "${input.target.labelPt}".`;
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "detect-poison",
      castId: input.castId,
      status: "resolved",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: slotCost,
      newlyConsumedOutcomeIds: [],
      castFinalized: true,
      playerView: {
        rangeFeet,
        targetId: input.target.targetId,
        targetLabelPt: input.target.labelPt,
        poisonDetected: false,
        poisonIdentificationStatus: "not-applicable",
        summaryPt,
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: input.target.targetId,
        targetKind: input.target.targetKind,
        accessScope: input.target.accessScope,
        rangeFeet,
        barrierEvaluation: barrierEval,
        truePoisonPresent: false,
        rejectedRollReasons: [],
        gmDetailPt: "Alvo livre de veneno.",
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [
        {
          eventId: `${idempotencyKey}:player`,
          idempotencyKey,
          commandId: input.commandId,
          castId: input.castId,
          spellId: "detect-poison",
          audience: "player",
          kind: "detect-poison-resolved",
          summaryPt,
          gameSeconds: input.clock.gameSeconds,
          contextVersion: input.contextVersion,
          hostRevision: input.hostRevision,
          slotCostDelta: slotCost,
          payload: { targetId: input.target.targetId, poisonDetected: false },
        },
      ],
    };
  }

  // Veneno presente! Identificação do tipo exato via CD 20 Sabedoria e/ou CD 20 Ofícios (alquimia)
  const pref = input.identifyPreference ?? "wisdom-first";
  if (pref === "none") {
    const idempotencyKey = buildR1IdempotencyKey([
      "detect-poison",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "detected-no-identify",
      input.target.targetId,
    ]);
    const summaryPt = `Presença de veneno detectada em "${input.target.labelPt}".`;
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "detect-poison",
      castId: input.castId,
      status: "resolved",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: slotCost,
      newlyConsumedOutcomeIds: [],
      castFinalized: true,
      playerView: {
        rangeFeet,
        targetId: input.target.targetId,
        targetLabelPt: input.target.labelPt,
        poisonDetected: true,
        poisonIdentificationStatus: "not-requested",
        summaryPt,
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: input.target.targetId,
        targetKind: input.target.targetKind,
        accessScope: input.target.accessScope,
        rangeFeet,
        barrierEvaluation: barrierEval,
        truePoisonPresent: true,
        truePoisonNamePt: input.target.exactPoisonNamePt,
        rejectedRollReasons: [],
        gmDetailPt: "Veneno detectado; sem pedido de identificação do tipo exato.",
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
    };
  }

  const hasCraftAlchemy = (input.caster.skills.craftAlchemyRanks ?? 0) >= 1;
  const craftReqId = buildR1IdempotencyKey([
    "roll",
    "detect-poison-craft-alchemy",
    input.castId,
    input.caster.casterId,
    input.caster.preparedOccurrenceId,
    input.target.targetId,
    input.contextVersion,
    input.hostRevision,
  ]);
  const wisReqId = buildR1IdempotencyKey([
    "roll",
    "detect-poison-wisdom",
    input.castId,
    input.caster.casterId,
    input.caster.preparedOccurrenceId,
    input.target.targetId,
    input.contextVersion,
    input.hostRevision,
  ]);

  const craftReq: R1RollRequest = {
    requestId: craftReqId,
    castId: input.castId,
    spellId: "detect-poison",
    preparedOccurrenceId: input.caster.preparedOccurrenceId,
    kind: "skill",
    skillId: "craft-alchemy",
    actorId: input.caster.casterId,
    actorName: input.caster.casterName,
    dc: DETECT_POISON_CONSTANTS.identifyCraftAlchemyDc,
    dcVisibility: "public",
    bonus: input.caster.skills.craftAlchemyBonus ?? 0,
    modifiers: input.caster.skills.craftAlchemyModifiers ?? [],
    purposePt: `Identificar o tipo exato de veneno em "${input.target.labelPt}" via Ofícios (alquimia) CD 20.`,
    targetRefId: input.target.targetId,
    expectedContextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    requiresAuthoritativeRng: true,
  };

  const wisReq: R1RollRequest = {
    requestId: wisReqId,
    castId: input.castId,
    spellId: "detect-poison",
    preparedOccurrenceId: input.caster.preparedOccurrenceId,
    kind: "ability",
    ability: "wis",
    actorId: input.caster.casterId,
    actorName: input.caster.casterName,
    dc: DETECT_POISON_CONSTANTS.identifyWisdomDc,
    dcVisibility: "public",
    bonus: input.caster.skills.wisdomCheckBonus ?? input.caster.spellcastingAbilityMod,
    modifiers: input.caster.skills.wisdomCheckModifiers ?? [],
    purposePt: `Identificar o tipo exato de veneno em "${input.target.labelPt}" via teste de Sabedoria CD 20.`,
    targetRefId: input.target.targetId,
    expectedContextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    requiresAuthoritativeRng: true,
  };

  const consumedSet = new Set<string>(verifiedLedger?.consumedOutcomeIds ?? []);
  const pendingSet = verifiedLedger ? new Set<string>(verifiedLedger.pendingRequestIds) : null;
  const outcomes = new Map<string, R1AuthoritativeRollOutcome>();
  for (const out of input.authoritativeRollOutcomes ?? []) {
    outcomes.set(out.requestId, out);
  }
  const newlyConsumedOutcomeIds: string[] = [];
  const rejectedRollReasons: string[] = [];

  let wisFailed = Boolean(verifiedLedger?.wisdomCheckAlreadyFailed);
  let craftFailed = Boolean(verifiedLedger?.craftAlchemyCheckAlreadyFailed);

  const evaluateSingleCheck = (
    req: R1RollRequest,
    alreadyFailed: boolean,
  ): "already-failed" | "missing" | "invalid" | "passed" | "failed" => {
    if (alreadyFailed) return "already-failed";
    if (!verifiedLedger || !pendingSet?.has(req.requestId)) return "missing";
    const out = outcomes.get(req.requestId);
    if (!out) return "missing";
    const valid = validateAuthoritativeRollOutcome(req, out, { consumedOutcomeIds: consumedSet });
    if (!valid.valid) {
      rejectedRollReasons.push(`${req.requestId}: ${valid.reason}`);
      return "invalid";
    }
    consumedSet.add(out.outcomeId);
    newlyConsumedOutcomeIds.push(out.outcomeId);
    return valid.passed ? "passed" : "failed";
  };

  let identified = false;
  let pendingReq: R1RollRequest | null = null;

  if (pref === "craft-alchemy-first" && hasCraftAlchemy) {
    const craftState = evaluateSingleCheck(craftReq, craftFailed);
    if (craftState === "invalid") {
      return reject(
        "invalid-authoritative-roll-outcome",
        `Resultado de Ofícios (alquimia) inválido: ${rejectedRollReasons.join("; ")}`,
        rejectedRollReasons,
      );
    }
    if (craftState === "missing") {
      pendingReq = craftReq;
    } else if (craftState === "passed") {
      identified = true;
    } else {
      craftFailed = true;
      const wisState = evaluateSingleCheck(wisReq, wisFailed);
      if (wisState === "invalid") {
        return reject(
          "invalid-authoritative-roll-outcome",
          `Resultado de Sabedoria inválido: ${rejectedRollReasons.join("; ")}`,
          rejectedRollReasons,
        );
      }
      if (wisState === "missing") pendingReq = wisReq;
      else if (wisState === "passed") identified = true;
      else wisFailed = true;
    }
  } else {
    const wisState = evaluateSingleCheck(wisReq, wisFailed);
    if (wisState === "invalid") {
      return reject(
        "invalid-authoritative-roll-outcome",
        `Resultado de Sabedoria inválido: ${rejectedRollReasons.join("; ")}`,
        rejectedRollReasons,
      );
    }
    if (wisState === "missing") {
      pendingReq = wisReq;
    } else if (wisState === "passed") {
      identified = true;
    } else {
      wisFailed = true;
      if (hasCraftAlchemy) {
        const craftState = evaluateSingleCheck(craftReq, craftFailed);
        if (craftState === "invalid") {
          return reject(
            "invalid-authoritative-roll-outcome",
            `Resultado de Ofícios (alquimia) inválido: ${rejectedRollReasons.join("; ")}`,
            rejectedRollReasons,
          );
        }
        if (craftState === "missing") pendingReq = craftReq;
        else if (craftState === "passed") identified = true;
        else craftFailed = true;
      }
    }
  }

  if (pendingReq) {
    if (verifiedLedger && newlyConsumedOutcomeIds.length === 0) {
      return reject(
        "missing-authoritative-roll-outcome",
        "Continuação requer resultado autoritativo válido para o pedido pendente.",
      );
    }
    const idempotencyKey = buildR1IdempotencyKey([
      "detect-poison",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "awaiting-identify",
      pendingReq.requestId,
      ...newlyConsumedOutcomeIds,
    ]);
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "detect-poison",
      castId: input.castId,
      status: "awaiting-rolls",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: slotCost,
      newlyConsumedOutcomeIds,
      castFinalized: false,
      resolvedSubsteps: {
        wisdomCheckFailed: wisFailed,
        craftAlchemyCheckFailed: craftFailed,
      },
      playerView: {
        rangeFeet,
        targetId: input.target.targetId,
        targetLabelPt: input.target.labelPt,
        poisonDetected: true,
        poisonIdentificationStatus: "awaiting-identify-roll",
        summaryPt: `Veneno detectado em "${input.target.labelPt}". Aguardando teste autoritativo CD 20 para identificar o tipo.`,
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: input.target.targetId,
        targetKind: input.target.targetKind,
        accessScope: input.target.accessScope,
        rangeFeet,
        barrierEvaluation: barrierEval,
        truePoisonPresent: true,
        truePoisonNamePt: input.target.exactPoisonNamePt,
        ledgerId: verifiedLedger?.ledgerId,
        rejectedRollReasons,
        gmDetailPt: `Veneno presente; pendente teste autoritativo (${pendingReq.requestId}).`,
      },
      rollRequests: [pendingReq],
      adjudications: [],
      proposedEvents: [],
    };
  }

  const idempotencyKey = buildR1IdempotencyKey([
    "detect-poison",
    input.castId,
    input.caster.casterId,
    input.caster.preparedOccurrenceId,
    input.commandId,
    input.contextVersion,
    input.hostRevision,
    identified ? "identified" : "unidentified",
    input.target.targetId,
    ...newlyConsumedOutcomeIds,
  ]);
  const summaryPt = identified
    ? `Veneno detectado e identificado em "${input.target.labelPt}": ${input.target.exactPoisonNamePt ?? "tipo definido pelo Mestre"}.`
    : `Veneno detectado em "${input.target.labelPt}", mas o tipo exato não foi identificado.`;

  const proposedEvents: R1ProposedEvent[] = [
    {
      eventId: `${idempotencyKey}:player`,
      idempotencyKey,
      commandId: input.commandId,
      castId: input.castId,
      spellId: "detect-poison",
      audience: "player",
      kind: "detect-poison-resolved",
      summaryPt,
      gameSeconds: input.clock.gameSeconds,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: slotCost,
      payload: {
        targetId: input.target.targetId,
        poisonDetected: true,
        identified,
        consumedOutcomeIds: newlyConsumedOutcomeIds,
        identifiedPoisonNamePt: identified ? input.target.exactPoisonNamePt : undefined,
      },
    },
  ];

  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "detect-poison",
    castId: input.castId,
    status: "resolved",
    commandId: input.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    slotCostDelta: slotCost,
    newlyConsumedOutcomeIds,
    castFinalized: true,
    resolvedSubsteps: {
      wisdomCheckFailed: wisFailed,
      craftAlchemyCheckFailed: craftFailed,
    },
    playerView: {
      rangeFeet,
      targetId: input.target.targetId,
      targetLabelPt: input.target.labelPt,
      poisonDetected: true,
      poisonIdentificationStatus: identified ? "identified" : "failed-to-identify",
      identifiedPoisonNamePt: identified ? input.target.exactPoisonNamePt : undefined,
      summaryPt,
    },
    gmPrivateAudit: {
      castId: input.castId,
      targetId: input.target.targetId,
      targetKind: input.target.targetKind,
      accessScope: input.target.accessScope,
      rangeFeet,
      barrierEvaluation: barrierEval,
      truePoisonPresent: true,
      truePoisonNamePt: input.target.exactPoisonNamePt,
      ledgerId: verifiedLedger?.ledgerId,
      rejectedRollReasons,
      gmDetailPt: identified
        ? "Veneno identificado por teste CD 20 (sem auto 20/1)."
        : "Testes CD 20 falharam na identificação.",
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents,
  };
}
