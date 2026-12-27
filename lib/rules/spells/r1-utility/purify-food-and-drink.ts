import type { Position, Position3D } from "@/lib/rules/types";
import {
  buildR1IdempotencyKey,
  computeDistanceFeet3D,
  computeR1SpellSaveDc,
  isServerSealedSlotDebitLedger,
  validateAuthoritativeRollOutcome,
  validateR1CastEligibility,
} from "./shared";
import {
  WATER_AND_VOLUME_CONSTANTS,
  computeR1SpellRangeFeet,
} from "./specs";
import {
  R1_UTILITY_CONTRACT_VERSION,
  type R1AuthoritativeClock,
  type R1AuthoritativeRollOutcome,
  type R1AuthoritativeSlotDebitLedger,
  type R1CasterContext,
  type R1GmAdjudicationRequest,
  type R1ResolutionEnvelope,
  type R1RollRequest,
} from "./types";

export type PurifyTargetCategory =
  | "contaminated-food"
  | "contaminated-water"
  | "unholy-water"
  | "significant-sacred-or-ritual-substance"
  | "creature"
  | "magic-potion"
  | "non-food-object";

export type PurifyContaminationKind =
  | "spoiled"
  | "rotten"
  | "poisoned"
  | "contaminated";

export type PurifyAttendanceKind =
  | "unattended-nonmagical"
  | "attended-willing"
  | "attended-unwilling"
  | "significant-or-magic-object";

export interface PurifyFoodTargetInput {
  targetId: string;
  labelPt: string;
  /** Falso quando a cena/inventário não possui modelo estruturado do item (dispara adjudicação GM explícita). */
  modelPresent: boolean;
  category: PurifyTargetCategory;
  contaminations?: readonly PurifyContaminationKind[];
  /** Volume explícito em pés cúbicos (prioritário) ou em galões (convertido via 8 gal = 1 cu. ft.). */
  volumeCubicFeet?: number;
  volumeGallons?: number;
  /** Permite purificação parcial até o limite de 1 pé cúbico/NC se `allowPartialVolume: true`. */
  divisible?: boolean;
  position?: Position | Position3D;
  distanceFeet?: number;
  hasLineOfEffect: boolean;
  attendance: PurifyAttendanceKind;
  bearerActorId?: string;
  bearerActorName?: string;
  /** Bônus de Vontade do portador (ou do objeto mágico: 2 + floor(NC/2)) quando aplicável. */
  objectWillSaveBonus?: number;
  spellResistance?: number;
}

export interface PurifyFoodInvariants {
  readonly healsCreature: false;
  readonly neutralizesCreaturePoison: false;
  readonly removesCreatureDisease: false;
  readonly affectsMagicPotions: false;
  readonly preventsFutureSpoilage: false;
  readonly durationKind: "instantaneous";
}

export const PURIFY_FOOD_INVARIANTS: PurifyFoodInvariants = {
  healsCreature: false,
  neutralizesCreaturePoison: false,
  removesCreatureDisease: false,
  affectsMagicPotions: false,
  preventsFutureSpoilage: false,
  durationKind: "instantaneous",
};

export interface PurifyFoodPlayerView {
  rangeFeet: 10;
  maxVolumeCubicFeet: number;
  maxVolumeGallonsApprox: number;
  outcomeKind:
    | "purified"
    | "spoiled-unholy-or-significant"
    | "negated-by-will-save"
    | "resisted-by-spell-resistance"
    | "awaiting-rolls"
    | "gm-adjudication-required"
    | "rejected"
    | "cancelled";
  targetId?: string;
  targetLabelPt?: string;
  purifiedForConsumption: boolean;
  spoiledSignificantSubstance: boolean;
  purifiedVolumeCubicFeet?: number;
  remainingUntreatedCubicFeet?: number;
  removedContaminations?: readonly PurifyContaminationKind[];
  invariants: PurifyFoodInvariants;
  summaryPt: string;
}

export interface PurifyFoodGmPrivateAudit {
  castId: string;
  targetId?: string;
  category?: PurifyTargetCategory;
  attendance?: PurifyAttendanceKind;
  casterLevel: number;
  maxVolumeCubicFeet: number;
  requestedVolumeCubicFeet?: number;
  willSaveDc?: number;
  spellResistance?: number;
  ledgerId?: string;
  spellResistancePassed?: boolean;
  willSaveAutomaticResult?: "natural-20-save-success" | "natural-1-save-failure";
  rejectedRollReasons: readonly string[];
  gmDetailPt: string;
}

export interface PurifyFoodInput {
  commandId: string;
  castId: string;
  contextVersion: number;
  hostRevision: number;
  caster: R1CasterContext;
  clock: R1AuthoritativeClock;
  target?: PurifyFoodTargetInput | null;
  allowPartialVolume?: boolean;
  /**
   * Flag legada — NUNCA aceita sozinha. Continuação com `slotCostDelta: 0` exige
   * `continuationLedger` selado pelo servidor confirmando que o slot já foi debitado para este `castId`.
   */
  isRollContinuation?: boolean;
  continuationLedger?: R1AuthoritativeSlotDebitLedger;
  spellPenetrationBonus?: number;
  authoritativeRollOutcomes?: readonly R1AuthoritativeRollOutcome[];
}

export interface PurifyFoodCancelInput {
  commandId: string;
  castId: string;
  contextVersion: number;
  hostRevision: number;
  caster: Pick<R1CasterContext, "casterId" | "casterLevel" | "preparedOccurrenceId">;
  clock: R1AuthoritativeClock;
}

export type PurifyFoodResult = R1ResolutionEnvelope<
  PurifyFoodPlayerView,
  PurifyFoodGmPrivateAudit
> & {
  resolvedSubsteps?: {
    spellResistancePassed?: boolean;
  };
};

export function computePurifyMaxVolumeCubicFeet(casterLevel: number): number {
  return Math.max(1, Math.floor(casterLevel)) * WATER_AND_VOLUME_CONSTANTS.purifyCubicFeetPerLevel;
}

export function gallonsToCubicFeet(gallons: number): number {
  return Math.round((gallons / WATER_AND_VOLUME_CONSTANTS.waterGallonsPerCubicFoot) * 1000) / 1000;
}

export function cubicFeetToGallons(cubicFeet: number): number {
  return Math.round(cubicFeet * WATER_AND_VOLUME_CONSTANTS.waterGallonsPerCubicFoot * 1000) / 1000;
}

export function gallonsToWaterWeightLbs(gallons: number): number {
  return Math.round(gallons * WATER_AND_VOLUME_CONSTANTS.waterWeightLbsPerGallon * 1000) / 1000;
}

function resolveRequestedVolumeCubicFeet(target: PurifyFoodTargetInput): number | null {
  if (
    target.volumeCubicFeet !== undefined &&
    Number.isFinite(target.volumeCubicFeet) &&
    target.volumeCubicFeet > 0
  ) {
    return Math.round(target.volumeCubicFeet * 1000) / 1000;
  }
  if (
    target.volumeGallons !== undefined &&
    Number.isFinite(target.volumeGallons) &&
    target.volumeGallons > 0
  ) {
    return gallonsToCubicFeet(target.volumeGallons);
  }
  return null;
}

function resolveTargetDistanceFeet(
  caster: R1CasterContext,
  target: PurifyFoodTargetInput,
): number | null {
  if (target.distanceFeet !== undefined && Number.isFinite(target.distanceFeet)) {
    return Math.max(0, target.distanceFeet);
  }
  if (caster.position && target.position) {
    return computeDistanceFeet3D(caster.position, target.position);
  }
  return null;
}

/**
 * Resolve Purificar Alimentos e Bebidas (Clérigo 0 / Druida 0, alcance fixo 10 pés,
 * 1 pé cúbico/NC, Instantânea, Vontade anula (objeto), RM: Sim (objeto)).
 *
 * Garantias de segurança e SRD 3.5:
 * - Jamais confia em `isRollContinuation: true` sem `continuationLedger` selado pelo servidor.
 * - Vincula todos os pedidos de RM/Vontade ao `castId`, `preparedOccurrenceId`, `contextVersion` e `hostRevision`.
 * - Consome cada `outcomeId` autoritativo uma única vez (impede reuso entre casts ou dupla resolução).
 * - Aplica 20 natural = sucesso automático e 1 natural = falha automática SOMENTE no TR de Vontade (nunca em RM).
 */
export function resolvePurifyFoodAndDrink(input: PurifyFoodInput): PurifyFoodResult {
  const rangeFeet = computeR1SpellRangeFeet("purify-food-and-drink", Math.max(1, input.caster.casterLevel)) as 10;
  const maxVolumeCubicFeet = computePurifyMaxVolumeCubicFeet(Math.max(1, input.caster.casterLevel));
  const maxVolumeGallonsApprox = cubicFeetToGallons(maxVolumeCubicFeet);

  const reject = (
    rejectionCode: string,
    rejectionReasonPt: string,
    rejectedRollReasons: readonly string[] = [],
  ): PurifyFoodResult => {
    const idempotencyKey = buildR1IdempotencyKey([
      "purify-food-and-drink",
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
      spellId: "purify-food-and-drink",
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
        maxVolumeCubicFeet,
        maxVolumeGallonsApprox,
        outcomeKind: "rejected",
        targetId: input.target?.targetId,
        targetLabelPt: input.target?.labelPt,
        purifiedForConsumption: false,
        spoiledSignificantSubstance: false,
        invariants: PURIFY_FOOD_INVARIANTS,
        summaryPt: rejectionReasonPt,
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: input.target?.targetId,
        category: input.target?.category,
        attendance: input.target?.attendance,
        casterLevel: input.caster.casterLevel,
        maxVolumeCubicFeet,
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

  if (!input.castId?.trim()) {
    return reject("invalid-cast-id", "castId obrigatório para vincular idempotência e rolagens.");
  }

  // Validação estrita de continuação: jamais aceitar `isRollContinuation: true` sem ledger selado já debitado.
  let verifiedLedger: R1AuthoritativeSlotDebitLedger | undefined;
  const hasContinuationIntent =
    Boolean(input.isRollContinuation) || input.continuationLedger !== undefined;

  if (hasContinuationIntent) {
    if (!input.continuationLedger) {
      return reject(
        "missing-authoritative-slot-ledger",
        "Continuação de rolagem recusada: exige ledger/reserva autoritativa selada confirmando que o slot já foi debitado.",
      );
    }
    if (!isServerSealedSlotDebitLedger(input.continuationLedger)) {
      return reject(
        "unverified-continuation-ledger",
        "Ledger de continuação não autenticado pelo servidor (objeto cliente recusado).",
      );
    }
    const ledger = input.continuationLedger;
    if (ledger.finalized) {
      return reject(
        "cast-already-finalized",
        "Este cast de Purificar Alimentos e Bebidas já foi finalizado (dupla resolução bloqueada).",
      );
    }
    if (
      !ledger.slotDebited ||
      ledger.spellId !== "purify-food-and-drink" ||
      ledger.castId !== input.castId ||
      ledger.casterId !== input.caster.casterId ||
      ledger.preparedOccurrenceId !== input.caster.preparedOccurrenceId ||
      ledger.casterClassList !== input.caster.casterClassList ||
      ledger.preparedCircle !== input.caster.preparedCircle ||
      ledger.contextVersion !== input.contextVersion ||
      ledger.hostRevision !== input.hostRevision ||
      !input.target ||
      ledger.targetRefId !== input.target.targetId
    ) {
      return reject(
        "continuation-ledger-mismatch",
        "Ledger autoritativo de slot diverge do cast, ocorrência, alvo, contexto ou revisão atual.",
      );
    }
    if (input.clock.gameSeconds < ledger.debitedAtGameSeconds) {
      return reject(
        "clock-regression",
        "Relógio narrativo anterior ao débito do espaço no ledger autoritativo.",
      );
    }
    verifiedLedger = ledger;
  } else if ((input.authoritativeRollOutcomes?.length ?? 0) > 0) {
    return reject(
      "unsolicited-roll-outcome-without-ledger",
      "Resultados de rolagem não podem ser aplicados antes da emissão dos pedidos e confirmação do débito no ledger do cast.",
    );
  }

  const slotCostOnValidAttempt: 0 | 1 = verifiedLedger ? 0 : 1;

  const eligibility = validateR1CastEligibility("purify-food-and-drink", input.caster, {
    allowZeroSlotContinuation: Boolean(verifiedLedger),
    expectedHostRevision: input.hostRevision,
  });
  if (!eligibility.allowed) {
    return reject(
      eligibility.rejectionCode ?? "ineligible-cast",
      eligibility.rejectionReasonPt ?? "Conjuração de Purificar Alimentos e Bebidas recusada.",
    );
  }

  // Falta modelo de item -> adjudicação GM explícita (zero slot, sem cast fictício).
  if (!input.target || !input.target.modelPresent) {
    const idempotencyKey = buildR1IdempotencyKey([
      "purify-food-and-drink",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "missing-target-model",
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code: "missing-target-model",
      spellId: "purify-food-and-drink",
      targetRefId: input.target?.targetId,
      reasonPt:
        "Cena/inventário sem modelo estruturado de alimento ou água; Purificar Alimentos e Bebidas não executa cast fictício.",
      missingFields: !input.target ? ["target"] : ["target.modelPresent"],
      recommendedGmGuidancePt:
        "Adjudicar narrativamente na mesa se há suprimentos contaminados dentro de 3 m (10 pés) e até 1 pé cúbico/NC.",
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "purify-food-and-drink",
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
        maxVolumeCubicFeet,
        maxVolumeGallonsApprox,
        outcomeKind: "gm-adjudication-required",
        targetId: input.target?.targetId,
        targetLabelPt: input.target?.labelPt,
        purifiedForConsumption: false,
        spoiledSignificantSubstance: false,
        invariants: PURIFY_FOOD_INVARIANTS,
        summaryPt:
          "Nenhum item de comida ou água modelado para purificação; encaminhado para adjudicação explícita do Mestre.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: input.target?.targetId,
        casterLevel: input.caster.casterLevel,
        maxVolumeCubicFeet,
        rejectedRollReasons: [],
        gmDetailPt: adjudication.reasonPt,
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [
        {
          eventId: `${idempotencyKey}:gm`,
          idempotencyKey,
          commandId: input.commandId,
          castId: input.castId,
          spellId: "purify-food-and-drink",
          audience: "gm-only",
          kind: "purify-food-gm-adjudication",
          summaryPt: adjudication.reasonPt,
          gameSeconds: input.clock.gameSeconds,
          contextVersion: input.contextVersion,
          hostRevision: input.hostRevision,
          slotCostDelta: 0,
          payload: { adjudication },
        },
      ],
    };
  }

  const target = input.target;

  // Exclusões absolutas do SRD 3.5 (jamais gasta espaço!).
  if (target.category === "creature") {
    return reject(
      "invalid-target-creature",
      "Purificar Alimentos e Bebidas não tem efeito sobre criaturas de nenhum tipo — não cura PV, não neutraliza veneno no corpo e não remove doença.",
    );
  }
  if (target.category === "magic-potion") {
    return reject(
      "invalid-target-magic-potion",
      "Purificar Alimentos e Bebidas não tem efeito sobre poções mágicas (SRD 3.5).",
    );
  }
  if (target.category === "non-food-object") {
    return reject(
      "invalid-target-non-food-object",
      "O alvo não é comida nem água não-mágica elegível (ex.: arma envenenada ou objeto mundano comum).",
    );
  }

  // Alcance fixo de 10 pés e linha de efeito obrigatória.
  if (!target.hasLineOfEffect) {
    return reject("no-line-of-effect", "Sem linha de efeito até o alimento ou bebida alvo.");
  }
  const dist = resolveTargetDistanceFeet(input.caster, target);
  if (dist === null) {
    const idempotencyKey = buildR1IdempotencyKey([
      "purify-food-and-drink",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "missing-distance",
      target.targetId,
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code: "missing-target-model",
      spellId: "purify-food-and-drink",
      targetRefId: target.targetId,
      reasonPt: "Distância ou coordenadas do alvo ausentes para validar o alcance fixo de 10 pés (3 m).",
      missingFields: ["target.distanceFeet", "target.position"],
      recommendedGmGuidancePt: "Confirmar se o suprimento está a até 3 m (10 pés) com linha de efeito.",
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "purify-food-and-drink",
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
        maxVolumeCubicFeet,
        maxVolumeGallonsApprox,
        outcomeKind: "gm-adjudication-required",
        targetId: target.targetId,
        targetLabelPt: target.labelPt,
        purifiedForConsumption: false,
        spoiledSignificantSubstance: false,
        invariants: PURIFY_FOOD_INVARIANTS,
        summaryPt: "Distância ao suprimento não informada; encaminhado para adjudicação do Mestre.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: target.targetId,
        category: target.category,
        attendance: target.attendance,
        casterLevel: input.caster.casterLevel,
        maxVolumeCubicFeet,
        rejectedRollReasons: [],
        gmDetailPt: adjudication.reasonPt,
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [],
    };
  }
  if (dist > rangeFeet) {
    return reject(
      "out-of-range",
      `Alvo fora do alcance fixo de Purificar Alimentos e Bebidas (${dist} pés > ${rangeFeet} pés).`,
    );
  }

  // Validação estrita de volume (sem adivinhar volume pelo nome do item!).
  const requestedVolumeCubicFeet = resolveRequestedVolumeCubicFeet(target);
  if (requestedVolumeCubicFeet === null) {
    const idempotencyKey = buildR1IdempotencyKey([
      "purify-food-and-drink",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "missing-volume",
      target.targetId,
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code: "missing-volume-model",
      spellId: "purify-food-and-drink",
      targetRefId: target.targetId,
      reasonPt: `Item "${target.labelPt}" sem volume explícito (pés cúbicos ou galões) para validar o limite de ${maxVolumeCubicFeet} pé(s) cúbico(s).`,
      missingFields: ["target.volumeCubicFeet", "target.volumeGallons"],
      recommendedGmGuidancePt: `Informar volume em pés cúbicos ou galões (1 pé cúbico ≈ 8 galões ≈ 60 lb de água; teto NC ${input.caster.casterLevel} = ${maxVolumeCubicFeet} pé(s) cúbico(s)).`,
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "purify-food-and-drink",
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
        maxVolumeCubicFeet,
        maxVolumeGallonsApprox,
        outcomeKind: "gm-adjudication-required",
        targetId: target.targetId,
        targetLabelPt: target.labelPt,
        purifiedForConsumption: false,
        spoiledSignificantSubstance: false,
        invariants: PURIFY_FOOD_INVARIANTS,
        summaryPt: `Volume do item "${target.labelPt}" não modelado; encaminhado para adjudicação do Mestre.`,
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: target.targetId,
        category: target.category,
        attendance: target.attendance,
        casterLevel: input.caster.casterLevel,
        maxVolumeCubicFeet,
        rejectedRollReasons: [],
        gmDetailPt: adjudication.reasonPt,
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [],
    };
  }

  let effectiveVolumeCubicFeet = requestedVolumeCubicFeet;
  let remainingUntreatedCubicFeet = 0;

  if (requestedVolumeCubicFeet > maxVolumeCubicFeet) {
    if (input.allowPartialVolume && target.divisible) {
      effectiveVolumeCubicFeet = maxVolumeCubicFeet;
      remainingUntreatedCubicFeet =
        Math.round((requestedVolumeCubicFeet - maxVolumeCubicFeet) * 1000) / 1000;
    } else {
      return reject(
        "volume-exceeds-caster-limit",
        `Volume solicitado (${requestedVolumeCubicFeet} pés cúbicos) excede o limite de NC ${input.caster.casterLevel} (${maxVolumeCubicFeet} pés cúbicos ≈ ${maxVolumeGallonsApprox} galões).`,
      );
    }
  }

  if (target.category === "significant-sacred-or-ritual-substance") {
    const idempotencyKey = buildR1IdempotencyKey([
      "purify-food-and-drink",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "significant-substance",
      target.targetId,
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code: "significant-sacred-or-unholy-substance",
      spellId: "purify-food-and-drink",
      targetRefId: target.targetId,
      reasonPt:
        "SRD 3.5: substâncias de significância ritual/sagrada análogas à água profana podem ser estragadas por Purificar Alimentos e Bebidas; requer decisão GM.",
      missingFields: [],
      recommendedGmGuidancePt:
        "Decidir se o item se estraga como água profana ou se possui proteção/resistência especial.",
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "purify-food-and-drink",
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
        maxVolumeCubicFeet,
        maxVolumeGallonsApprox,
        outcomeKind: "gm-adjudication-required",
        targetId: target.targetId,
        targetLabelPt: target.labelPt,
        purifiedForConsumption: false,
        spoiledSignificantSubstance: false,
        invariants: PURIFY_FOOD_INVARIANTS,
        summaryPt: `Efeito sobre substância ritual "${target.labelPt}" requer adjudicação do Mestre.`,
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: target.targetId,
        category: target.category,
        attendance: target.attendance,
        casterLevel: input.caster.casterLevel,
        maxVolumeCubicFeet,
        requestedVolumeCubicFeet,
        rejectedRollReasons: [],
        gmDetailPt: adjudication.reasonPt,
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [],
    };
  }

  // Semântica SRD 3.5 `(object)` para RM e Vontade anula (objeto)
  const requiresObjectDefense =
    target.attendance === "attended-unwilling" ||
    target.attendance === "significant-or-magic-object";

  const willSaveDc = computeR1SpellSaveDc(0, input.caster);
  const consumedSet = new Set<string>(verifiedLedger?.consumedOutcomeIds ?? []);
  const pendingLedgerSet = verifiedLedger
    ? new Set<string>(verifiedLedger.pendingRequestIds)
    : null;
  const newlyConsumedOutcomeIds: string[] = [];
  const rejectedRollReasons: string[] = [];
  const outcomesById = new Map<string, R1AuthoritativeRollOutcome>();
  for (const outcome of input.authoritativeRollOutcomes ?? []) {
    outcomesById.set(outcome.requestId, outcome);
  }

  let spellResistancePassed = Boolean(verifiedLedger?.spellResistanceAlreadyPassed);
  let willSaveAutomaticResult: "natural-20-save-success" | "natural-1-save-failure" | undefined;

  if (requiresObjectDefense) {
    // 1) Resistência à Magia (objeto), se houver RM > 0 e ainda não superada no ledger
    const sr = Math.max(0, Math.floor(target.spellResistance ?? 0));
    if (sr > 0 && !spellResistancePassed) {
      const srRequestId = buildR1IdempotencyKey([
        "roll",
        "purify-food-sr",
        input.castId,
        input.caster.casterId,
        input.caster.preparedOccurrenceId,
        target.targetId,
        input.contextVersion,
        input.hostRevision,
      ]);
      const srReq: R1RollRequest = {
        requestId: srRequestId,
        castId: input.castId,
        spellId: "purify-food-and-drink",
        preparedOccurrenceId: input.caster.preparedOccurrenceId,
        kind: "spell-resistance",
        actorId: input.caster.casterId,
        actorName: input.caster.casterName,
        dc: sr,
        dcVisibility: "gm-only",
        bonus: input.caster.casterLevel + (input.spellPenetrationBonus ?? 0),
        modifiers: [
          { label: "Nível de Conjurador", value: input.caster.casterLevel },
          ...(input.spellPenetrationBonus
            ? [{ label: "Penetração em Magia", value: input.spellPenetrationBonus }]
            : []),
        ],
        purposePt: `Superar Resistência à Magia (objeto) de "${target.labelPt}".`,
        targetRefId: target.targetId,
        expectedContextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        requiresAuthoritativeRng: true,
      };

      if (verifiedLedger && !pendingLedgerSet?.has(srRequestId)) {
        return reject(
          "request-not-pending-in-ledger",
          "Pedido de Resistência à Magia não consta como pendente no ledger autoritativo deste cast.",
        );
      }

      const srOutcome = verifiedLedger ? outcomesById.get(srRequestId) : undefined;
      const srCheck = srOutcome
        ? validateAuthoritativeRollOutcome(srReq, srOutcome, { consumedOutcomeIds: consumedSet })
        : null;

      if (!srOutcome || !srCheck?.valid) {
        if (srCheck && !srCheck.valid) {
          rejectedRollReasons.push(`${srRequestId}: ${srCheck.reason}`);
          return reject(
            "invalid-authoritative-roll-outcome",
            `Resultado de Resistência à Magia inválido: ${srCheck.reason}`,
            rejectedRollReasons,
          );
        }
        if (verifiedLedger) {
          return reject(
            "missing-authoritative-roll-outcome",
            "Continuação requer resultado autoritativo autêntico para o teste de Resistência à Magia pendente.",
          );
        }

        const idempotencyKey = buildR1IdempotencyKey([
          "purify-food-and-drink",
          input.castId,
          input.caster.casterId,
          input.caster.preparedOccurrenceId,
          input.commandId,
          input.contextVersion,
          input.hostRevision,
          "awaiting-sr",
          target.targetId,
        ]);
        return {
          contractVersion: R1_UTILITY_CONTRACT_VERSION,
          spellId: "purify-food-and-drink",
          castId: input.castId,
          status: "awaiting-rolls",
          commandId: input.commandId,
          idempotencyKey,
          replaySafe: true,
          contextVersion: input.contextVersion,
          hostRevision: input.hostRevision,
          slotCostDelta: slotCostOnValidAttempt,
          newlyConsumedOutcomeIds: [],
          castFinalized: false,
          playerView: {
            rangeFeet,
            maxVolumeCubicFeet,
            maxVolumeGallonsApprox,
            outcomeKind: "awaiting-rolls",
            targetId: target.targetId,
            targetLabelPt: target.labelPt,
            purifiedForConsumption: false,
            spoiledSignificantSubstance: false,
            invariants: PURIFY_FOOD_INVARIANTS,
            summaryPt: `Aguardando teste autoritativo de Resistência à Magia contra "${target.labelPt}".`,
          },
          gmPrivateAudit: {
            castId: input.castId,
            targetId: target.targetId,
            category: target.category,
            attendance: target.attendance,
            casterLevel: input.caster.casterLevel,
            maxVolumeCubicFeet,
            requestedVolumeCubicFeet,
            willSaveDc,
            spellResistance: sr,
            rejectedRollReasons,
            gmDetailPt: `Pendente teste de NC contra RM ${sr} do objeto/portador (cast ${input.castId}).`,
          },
          rollRequests: [srReq],
          adjudications: [],
          proposedEvents: [],
        };
      }

      consumedSet.add(srOutcome.outcomeId);
      newlyConsumedOutcomeIds.push(srOutcome.outcomeId);

      if (!srCheck.passed) {
        const idempotencyKey = buildR1IdempotencyKey([
          "purify-food-and-drink",
          input.castId,
          input.caster.casterId,
          input.caster.preparedOccurrenceId,
          input.commandId,
          input.contextVersion,
          input.hostRevision,
          "resisted-sr",
          srOutcome.outcomeId,
        ]);
        const summaryPt = `Purificar Alimentos e Bebidas não superou a Resistência à Magia de "${target.labelPt}".`;
        return {
          contractVersion: R1_UTILITY_CONTRACT_VERSION,
          spellId: "purify-food-and-drink",
          castId: input.castId,
          status: "resolved",
          commandId: input.commandId,
          idempotencyKey,
          replaySafe: true,
          contextVersion: input.contextVersion,
          hostRevision: input.hostRevision,
          slotCostDelta: slotCostOnValidAttempt,
          newlyConsumedOutcomeIds,
          castFinalized: true,
          resolvedSubsteps: { spellResistancePassed: false },
          playerView: {
            rangeFeet,
            maxVolumeCubicFeet,
            maxVolumeGallonsApprox,
            outcomeKind: "resisted-by-spell-resistance",
            targetId: target.targetId,
            targetLabelPt: target.labelPt,
            purifiedForConsumption: false,
            spoiledSignificantSubstance: false,
            invariants: PURIFY_FOOD_INVARIANTS,
            summaryPt,
          },
          gmPrivateAudit: {
            castId: input.castId,
            targetId: target.targetId,
            category: target.category,
            attendance: target.attendance,
            casterLevel: input.caster.casterLevel,
            maxVolumeCubicFeet,
            requestedVolumeCubicFeet,
            willSaveDc,
            spellResistance: sr,
            ledgerId: verifiedLedger?.ledgerId,
            spellResistancePassed: false,
            rejectedRollReasons,
            gmDetailPt: `Falhou em superar RM (${srOutcome.total} < ${sr}; sem sucesso automático em 20 natural).`,
          },
          rollRequests: [],
          adjudications: [],
          proposedEvents: [
            {
              eventId: `${idempotencyKey}:player`,
              idempotencyKey,
              commandId: input.commandId,
              castId: input.castId,
              spellId: "purify-food-and-drink",
              audience: "player",
              kind: "purify-food-resisted-sr",
              summaryPt,
              gameSeconds: input.clock.gameSeconds,
              contextVersion: input.contextVersion,
              hostRevision: input.hostRevision,
              slotCostDelta: slotCostOnValidAttempt,
              payload: {
                targetId: target.targetId,
                consumedOutcomeIds: newlyConsumedOutcomeIds,
                invariants: PURIFY_FOOD_INVARIANTS,
              },
            },
          ],
        };
      }

      spellResistancePassed = true;
    }

    // 2) Teste de Vontade anula (objeto) — SRD 3.5: 20 natural = sucesso automático, 1 natural = falha automática
    if (target.objectWillSaveBonus === undefined) {
      const idempotencyKey = buildR1IdempotencyKey([
        "purify-food-and-drink",
        input.castId,
        input.caster.casterId,
        input.caster.preparedOccurrenceId,
        input.commandId,
        input.contextVersion,
        input.hostRevision,
        "missing-object-will-bonus",
        target.targetId,
      ]);
      const adjudication: R1GmAdjudicationRequest = {
        code: "missing-target-model",
        spellId: "purify-food-and-drink",
        targetRefId: target.targetId,
        reasonPt:
          "Objeto portado por criatura não-voluntária (ou objeto mágico/significativo) sem bônus de Vontade informado.",
        missingFields: ["target.objectWillSaveBonus"],
        recommendedGmGuidancePt:
          "Fornecer o bônus de Vontade do portador (ou 2 + floor(NC/2) para objeto mágico) para emitir o TR Vontade anula (objeto).",
        blocksAutomaticResolution: true,
      };
      return {
        contractVersion: R1_UTILITY_CONTRACT_VERSION,
        spellId: "purify-food-and-drink",
        castId: input.castId,
        status: "gm-adjudication-required",
        commandId: input.commandId,
        idempotencyKey,
        replaySafe: true,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: 0,
        newlyConsumedOutcomeIds,
        castFinalized: false,
        playerView: {
          rangeFeet,
          maxVolumeCubicFeet,
          maxVolumeGallonsApprox,
          outcomeKind: "gm-adjudication-required",
          targetId: target.targetId,
          targetLabelPt: target.labelPt,
          purifiedForConsumption: false,
          spoiledSignificantSubstance: false,
          invariants: PURIFY_FOOD_INVARIANTS,
          summaryPt: "Bônus de resistência de Vontade do objeto/portador ausente; encaminhado ao Mestre.",
        },
        gmPrivateAudit: {
          castId: input.castId,
          targetId: target.targetId,
          category: target.category,
          attendance: target.attendance,
          casterLevel: input.caster.casterLevel,
          maxVolumeCubicFeet,
          requestedVolumeCubicFeet,
          willSaveDc,
          ledgerId: verifiedLedger?.ledgerId,
          spellResistancePassed,
          rejectedRollReasons,
          gmDetailPt: adjudication.reasonPt,
        },
        rollRequests: [],
        adjudications: [adjudication],
        proposedEvents: [],
      };
    }

    const saveRequestId = buildR1IdempotencyKey([
      "roll",
      "purify-food-will",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      target.targetId,
      input.contextVersion,
      input.hostRevision,
    ]);
    const saveReq: R1RollRequest = {
      requestId: saveRequestId,
      castId: input.castId,
      spellId: "purify-food-and-drink",
      preparedOccurrenceId: input.caster.preparedOccurrenceId,
      kind: "save",
      saveType: "will",
      actorId: target.bearerActorId ?? target.targetId,
      actorName: target.bearerActorName ?? target.labelPt,
      dc: willSaveDc,
      dcVisibility: "gm-only",
      bonus: target.objectWillSaveBonus,
      modifiers: [{ label: "Vontade (objeto/portador)", value: target.objectWillSaveBonus }],
      purposePt: `Vontade anula (objeto) contra Purificar Alimentos e Bebidas em "${target.labelPt}".`,
      targetRefId: target.targetId,
      expectedContextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      requiresAuthoritativeRng: true,
    };

    // Se acabamos de resolver RM nesta chamada, emitir agora o pedido de Vontade para a próxima continuação.
    const canConsumeSaveNow =
      Boolean(verifiedLedger) &&
      (pendingLedgerSet?.has(saveRequestId) ?? false);
    const saveOutcome = canConsumeSaveNow ? outcomesById.get(saveRequestId) : undefined;
    const saveCheck = saveOutcome
      ? validateAuthoritativeRollOutcome(saveReq, saveOutcome, { consumedOutcomeIds: consumedSet })
      : null;

    if (!saveOutcome || !saveCheck?.valid) {
      if (saveCheck && !saveCheck.valid) {
        rejectedRollReasons.push(`${saveRequestId}: ${saveCheck.reason}`);
        return reject(
          "invalid-authoritative-roll-outcome",
          `Resultado do TR de Vontade inválido: ${saveCheck.reason}`,
          rejectedRollReasons,
        );
      }
      // Se um outcome foi enviado mas saveRequestId não era pendente no ledger (ex.: tentativa de forjar ambos juntos)
      if (
        verifiedLedger &&
        outcomesById.has(saveRequestId) &&
        !canConsumeSaveNow
      ) {
        return reject(
          "request-not-pending-in-ledger",
          "Pedido de Vontade ainda não constava como pendente no ledger autoritativo deste cast.",
        );
      }
      if (verifiedLedger && newlyConsumedOutcomeIds.length === 0) {
        return reject(
          "missing-authoritative-roll-outcome",
          "Continuação requer resultado autoritativo autêntico para o teste de Vontade pendente.",
        );
      }

      const idempotencyKey = buildR1IdempotencyKey([
        "purify-food-and-drink",
        input.castId,
        input.caster.casterId,
        input.caster.preparedOccurrenceId,
        input.commandId,
        input.contextVersion,
        input.hostRevision,
        "awaiting-will",
        target.targetId,
        ...newlyConsumedOutcomeIds,
      ]);
      return {
        contractVersion: R1_UTILITY_CONTRACT_VERSION,
        spellId: "purify-food-and-drink",
        castId: input.castId,
        status: "awaiting-rolls",
        commandId: input.commandId,
        idempotencyKey,
        replaySafe: true,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: slotCostOnValidAttempt,
        newlyConsumedOutcomeIds,
        castFinalized: false,
        resolvedSubsteps: spellResistancePassed ? { spellResistancePassed: true } : undefined,
        playerView: {
          rangeFeet,
          maxVolumeCubicFeet,
          maxVolumeGallonsApprox,
          outcomeKind: "awaiting-rolls",
          targetId: target.targetId,
          targetLabelPt: target.labelPt,
          purifiedForConsumption: false,
          spoiledSignificantSubstance: false,
          invariants: PURIFY_FOOD_INVARIANTS,
          summaryPt: `Aguardando teste autoritativo de Vontade (objeto) para "${target.labelPt}".`,
        },
        gmPrivateAudit: {
          castId: input.castId,
          targetId: target.targetId,
          category: target.category,
          attendance: target.attendance,
          casterLevel: input.caster.casterLevel,
          maxVolumeCubicFeet,
          requestedVolumeCubicFeet,
          willSaveDc,
          spellResistance: target.spellResistance,
          ledgerId: verifiedLedger?.ledgerId,
          spellResistancePassed,
          rejectedRollReasons,
          gmDetailPt: `Pendente TR Vontade anula (objeto) CD ${willSaveDc} (cast ${input.castId}).`,
        },
        rollRequests: [saveReq],
        adjudications: [],
        proposedEvents: [],
      };
    }

    consumedSet.add(saveOutcome.outcomeId);
    newlyConsumedOutcomeIds.push(saveOutcome.outcomeId);
    willSaveAutomaticResult = saveCheck.automaticResult;

    if (saveCheck.passed) {
      const idempotencyKey = buildR1IdempotencyKey([
        "purify-food-and-drink",
        input.castId,
        input.caster.casterId,
        input.caster.preparedOccurrenceId,
        input.commandId,
        input.contextVersion,
        input.hostRevision,
        "negated-will",
        saveOutcome.outcomeId,
      ]);
      const summaryPt = `"${target.labelPt}" resistiu ao efeito de Purificar Alimentos e Bebidas (Vontade anula).`;
      return {
        contractVersion: R1_UTILITY_CONTRACT_VERSION,
        spellId: "purify-food-and-drink",
        castId: input.castId,
        status: "resolved",
        commandId: input.commandId,
        idempotencyKey,
        replaySafe: true,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: slotCostOnValidAttempt,
        newlyConsumedOutcomeIds,
        castFinalized: true,
        resolvedSubsteps: spellResistancePassed ? { spellResistancePassed: true } : undefined,
        playerView: {
          rangeFeet,
          maxVolumeCubicFeet,
          maxVolumeGallonsApprox,
          outcomeKind: "negated-by-will-save",
          targetId: target.targetId,
          targetLabelPt: target.labelPt,
          purifiedForConsumption: false,
          spoiledSignificantSubstance: false,
          invariants: PURIFY_FOOD_INVARIANTS,
          summaryPt,
        },
        gmPrivateAudit: {
          castId: input.castId,
          targetId: target.targetId,
          category: target.category,
          attendance: target.attendance,
          casterLevel: input.caster.casterLevel,
          maxVolumeCubicFeet,
          requestedVolumeCubicFeet,
          willSaveDc,
          ledgerId: verifiedLedger?.ledgerId,
          spellResistancePassed,
          willSaveAutomaticResult,
          rejectedRollReasons,
          gmDetailPt: `Vontade passou (${saveOutcome.total} vs CD ${willSaveDc}${willSaveAutomaticResult ? `, ${willSaveAutomaticResult}` : ""}); efeito anulado.`,
        },
        rollRequests: [],
        adjudications: [],
        proposedEvents: [
          {
            eventId: `${idempotencyKey}:player`,
            idempotencyKey,
            commandId: input.commandId,
            castId: input.castId,
            spellId: "purify-food-and-drink",
            audience: "player",
            kind: "purify-food-negated-save",
            summaryPt,
            gameSeconds: input.clock.gameSeconds,
            contextVersion: input.contextVersion,
            hostRevision: input.hostRevision,
            slotCostDelta: slotCostOnValidAttempt,
            payload: {
              targetId: target.targetId,
              consumedOutcomeIds: newlyConsumedOutcomeIds,
              invariants: PURIFY_FOOD_INVARIANTS,
            },
          },
        ],
      };
    }
  }

  // Água profana é estragada (SRD 3.5), não purificada em água benta.
  if (target.category === "unholy-water") {
    const idempotencyKey = buildR1IdempotencyKey([
      "purify-food-and-drink",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "spoiled-unholy",
      target.targetId,
      ...newlyConsumedOutcomeIds,
    ]);
    const summaryPt = `"${target.labelPt}" (${effectiveVolumeCubicFeet} pé(s) cúbico(s)) foi estragada por Purificar Alimentos e Bebidas (não se converte em água benta).`;
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "purify-food-and-drink",
      castId: input.castId,
      status: "resolved",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: slotCostOnValidAttempt,
      newlyConsumedOutcomeIds,
      castFinalized: true,
      resolvedSubsteps: spellResistancePassed ? { spellResistancePassed: true } : undefined,
      playerView: {
        rangeFeet,
        maxVolumeCubicFeet,
        maxVolumeGallonsApprox,
        outcomeKind: "spoiled-unholy-or-significant",
        targetId: target.targetId,
        targetLabelPt: target.labelPt,
        purifiedForConsumption: false,
        spoiledSignificantSubstance: true,
        purifiedVolumeCubicFeet: effectiveVolumeCubicFeet,
        remainingUntreatedCubicFeet,
        invariants: PURIFY_FOOD_INVARIANTS,
        summaryPt,
      },
      gmPrivateAudit: {
        castId: input.castId,
        targetId: target.targetId,
        category: target.category,
        attendance: target.attendance,
        casterLevel: input.caster.casterLevel,
        maxVolumeCubicFeet,
        requestedVolumeCubicFeet,
        willSaveDc: requiresObjectDefense ? willSaveDc : undefined,
        ledgerId: verifiedLedger?.ledgerId,
        spellResistancePassed,
        willSaveAutomaticResult,
        rejectedRollReasons,
        gmDetailPt: `Água profana estragada (${effectiveVolumeCubicFeet} pés cúbicos${willSaveAutomaticResult ? `, ${willSaveAutomaticResult}` : ""}).`,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [
        {
          eventId: `${idempotencyKey}:player`,
          idempotencyKey,
          commandId: input.commandId,
          castId: input.castId,
          spellId: "purify-food-and-drink",
          audience: "player",
          kind: "purify-food-spoiled-unholy-water",
          summaryPt,
          gameSeconds: input.clock.gameSeconds,
          contextVersion: input.contextVersion,
          hostRevision: input.hostRevision,
          slotCostDelta: slotCostOnValidAttempt,
          payload: {
            targetId: target.targetId,
            affectedVolumeCubicFeet: effectiveVolumeCubicFeet,
            remainingUntreatedCubicFeet,
            spoiledSignificantSubstance: true,
            consumedOutcomeIds: newlyConsumedOutcomeIds,
            invariants: PURIFY_FOOD_INVARIANTS,
          },
        },
      ],
    };
  }

  // Comida ou água contaminada elegível -> purificada instantaneamente.
  const removedContaminations: readonly PurifyContaminationKind[] =
    target.contaminations && target.contaminations.length > 0
      ? [...target.contaminations]
      : ["contaminated"];

  const idempotencyKey = buildR1IdempotencyKey([
    "purify-food-and-drink",
    input.castId,
    input.caster.casterId,
    input.caster.preparedOccurrenceId,
    input.commandId,
    input.contextVersion,
    input.hostRevision,
    "purified",
    target.targetId,
    effectiveVolumeCubicFeet,
    ...newlyConsumedOutcomeIds,
  ]);

  const partialSuffix =
    remainingUntreatedCubicFeet > 0
      ? ` (restam ${remainingUntreatedCubicFeet} pé(s) cúbico(s) não tratados)`
      : "";
  const summaryPt = `"${target.labelPt}" (${effectiveVolumeCubicFeet} pé(s) cúbico(s)) purificado para consumo${partialSuffix}. Não previne deterioração natural futura.`;

  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "purify-food-and-drink",
    castId: input.castId,
    status: "resolved",
    commandId: input.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    slotCostDelta: slotCostOnValidAttempt,
    newlyConsumedOutcomeIds,
    castFinalized: true,
    resolvedSubsteps: spellResistancePassed ? { spellResistancePassed: true } : undefined,
    playerView: {
      rangeFeet,
      maxVolumeCubicFeet,
      maxVolumeGallonsApprox,
      outcomeKind: "purified",
      targetId: target.targetId,
      targetLabelPt: target.labelPt,
      purifiedForConsumption: true,
      spoiledSignificantSubstance: false,
      purifiedVolumeCubicFeet: effectiveVolumeCubicFeet,
      remainingUntreatedCubicFeet,
      removedContaminations,
      invariants: PURIFY_FOOD_INVARIANTS,
      summaryPt,
    },
    gmPrivateAudit: {
      castId: input.castId,
      targetId: target.targetId,
      category: target.category,
      attendance: target.attendance,
      casterLevel: input.caster.casterLevel,
      maxVolumeCubicFeet,
      requestedVolumeCubicFeet,
      willSaveDc: requiresObjectDefense ? willSaveDc : undefined,
      ledgerId: verifiedLedger?.ledgerId,
      spellResistancePassed,
      willSaveAutomaticResult,
      rejectedRollReasons,
      gmDetailPt: `Purificação instantânea aplicada em ${effectiveVolumeCubicFeet} pé(s) cúbico(s) (relógio t=${input.clock.gameSeconds}s; não estende validade futura da Jornada).`,
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents: [
      {
        eventId: `${idempotencyKey}:player`,
        idempotencyKey,
        commandId: input.commandId,
        castId: input.castId,
        spellId: "purify-food-and-drink",
        audience: "player",
        kind: "purify-food-resolved",
        summaryPt,
        gameSeconds: input.clock.gameSeconds,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: slotCostOnValidAttempt,
        payload: {
          targetId: target.targetId,
          purifiedVolumeCubicFeet: effectiveVolumeCubicFeet,
          remainingUntreatedCubicFeet,
          removedContaminations,
          consumedOutcomeIds: newlyConsumedOutcomeIds,
          evaluatedAtGameSeconds: input.clock.gameSeconds,
          invariants: PURIFY_FOOD_INVARIANTS,
        },
      },
      {
        eventId: `${idempotencyKey}:gm`,
        idempotencyKey: buildR1IdempotencyKey([idempotencyKey, "gm-audit"]),
        commandId: input.commandId,
        castId: input.castId,
        spellId: "purify-food-and-drink",
        audience: "gm-only",
        kind: "purify-food-gm-audit",
        summaryPt: `Auditoria GM Purificar Alimentos: "${target.labelPt}" (${effectiveVolumeCubicFeet} cu. ft.) purificado.`,
        gameSeconds: input.clock.gameSeconds,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: 0,
        payload: {
          castId: input.castId,
          targetId: target.targetId,
          category: target.category,
          requestedVolumeCubicFeet,
          purifiedVolumeCubicFeet: effectiveVolumeCubicFeet,
          consumedOutcomeIds: newlyConsumedOutcomeIds,
          invariants: PURIFY_FOOD_INVARIANTS,
        },
      },
    ],
  };
}

/** Cancela Purificar Alimentos e Bebidas antes da resolução sem cobrar custo extra. */
export function cancelPurifyFoodAndDrink(input: PurifyFoodCancelInput): PurifyFoodResult {
  const maxVolumeCubicFeet = computePurifyMaxVolumeCubicFeet(Math.max(1, input.caster.casterLevel));
  const idempotencyKey = buildR1IdempotencyKey([
    "purify-food-and-drink",
    input.castId,
    input.caster.casterId,
    input.caster.preparedOccurrenceId,
    input.commandId,
    input.contextVersion,
    input.hostRevision,
    "cancelled",
  ]);
  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "purify-food-and-drink",
    castId: input.castId,
    status: "cancelled",
    commandId: input.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    slotCostDelta: 0,
    newlyConsumedOutcomeIds: [],
    castFinalized: true,
    playerView: {
      rangeFeet: 10,
      maxVolumeCubicFeet,
      maxVolumeGallonsApprox: cubicFeetToGallons(maxVolumeCubicFeet),
      outcomeKind: "cancelled",
      purifiedForConsumption: false,
      spoiledSignificantSubstance: false,
      invariants: PURIFY_FOOD_INVARIANTS,
      summaryPt: "Conjuração de Purificar Alimentos e Bebidas cancelada sem custo.",
    },
    gmPrivateAudit: {
      castId: input.castId,
      casterLevel: input.caster.casterLevel,
      maxVolumeCubicFeet,
      rejectedRollReasons: [],
      gmDetailPt: "Cancelamento sem débito de espaço.",
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents: [
      {
        eventId: `${idempotencyKey}:player`,
        idempotencyKey,
        commandId: input.commandId,
        castId: input.castId,
        spellId: "purify-food-and-drink",
        audience: "player",
        kind: "purify-food-cancelled",
        summaryPt: "Conjuração de Purificar Alimentos e Bebidas cancelada sem custo.",
        gameSeconds: input.clock.gameSeconds,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: 0,
        payload: { castId: input.castId },
      },
    ],
  };
}
