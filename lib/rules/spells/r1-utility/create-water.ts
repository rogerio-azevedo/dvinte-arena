import type { Position, Position3D } from "@/lib/rules/types";
import { gallonsToCubicFeet, gallonsToWaterWeightLbs } from "./purify-food-and-drink";
import {
  buildR1IdempotencyKey,
  computeDistanceFeet3D,
  validateR1CastEligibility,
} from "./shared";
import {
  WATER_AND_VOLUME_CONSTANTS,
  computeR1SpellRangeFeet,
} from "./specs";
import {
  R1_UTILITY_CONTRACT_VERSION,
  type R1AuthoritativeClock,
  type R1CasterContext,
  type R1GmAdjudicationRequest,
  type R1ProposedEvent,
  type R1ResolutionEnvelope,
} from "./types";

export interface CreateWaterDestinationInput {
  destinationId: string;
  labelPt: string;
  /** Falso quando não há recipiente nem área espacial modelada na cena. */
  modelPresent: boolean;
  /** Proibição absoluta de Conjuração (Criação) SRD 3.5: jamais criar água dentro de criatura. */
  insideCreature: boolean;
  hasLineOfEffect: boolean;
  position?: Position | Position3D;
  distanceFeet?: number;
  receptacleCapacityGallons?: number;
  /** Multiplicador de dispersão espacial SRD 3.5 (1× a 3× o volume contido). */
  dispersionMultiplier?: number;
}

export interface CreateWaterInput {
  commandId: string;
  castId: string;
  contextVersion: number;
  hostRevision: number;
  caster: R1CasterContext;
  clock: R1AuthoritativeClock;
  destination?: CreateWaterDestinationInput | null;
  requestedGallons?: number;
}

export interface CreateWaterPlayerView {
  rangeFeet: number;
  maxGallons: number;
  createdGallons: number;
  createdCubicFeet: number;
  estimatedWeightLbs: number;
  dispersionMultiplier: number;
  wholesomeDrinkable: true;
  summaryPt: string;
}

export interface CreateWaterGmPrivateAudit {
  castId: string;
  destinationId?: string;
  casterLevel: number;
  rangeFeet: number;
  maxGallons: number;
  createdGallons: number;
  gmDetailPt: string;
}

export type CreateWaterResult = R1ResolutionEnvelope<
  CreateWaterPlayerView,
  CreateWaterGmPrivateAudit
>;

export function computeCreateWaterMaxGallons(casterLevel: number): number {
  return Math.max(1, Math.floor(casterLevel)) * WATER_AND_VOLUME_CONSTANTS.createWaterGallonsPerLevel;
}

/**
 * Resolve Criar Água (expansão secundária R1 — SRD 3.5):
 * Clr 0 / Drd 0 / Pal 1, Conjuração (Criação) [Água], Alcance Curto, Instantânea,
 * até 2 galões/NC, área entre 1× e 3× o volume, proibido criar dentro de criaturas.
 */
export function resolveCreateWater(input: CreateWaterInput): CreateWaterResult {
  const cl = Math.max(1, input.caster.casterLevel);
  const rangeFeet = computeR1SpellRangeFeet("create-water", cl);
  const maxGallons = computeCreateWaterMaxGallons(cl);

  const reject = (rejectionCode: string, rejectionReasonPt: string): CreateWaterResult => {
    const idempotencyKey = buildR1IdempotencyKey([
      "create-water",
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
      spellId: "create-water",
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
        maxGallons,
        createdGallons: 0,
        createdCubicFeet: 0,
        estimatedWeightLbs: 0,
        dispersionMultiplier: 1,
        wholesomeDrinkable: true,
        summaryPt: rejectionReasonPt,
      },
      gmPrivateAudit: {
        castId: input.castId,
        destinationId: input.destination?.destinationId,
        casterLevel: cl,
        rangeFeet,
        maxGallons,
        createdGallons: 0,
        gmDetailPt: rejectionReasonPt,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode,
      rejectionReasonPt,
    };
  };

  const eligibility = validateR1CastEligibility("create-water", input.caster, {
    expectedHostRevision: input.hostRevision,
  });
  if (!eligibility.allowed) {
    return reject(
      eligibility.rejectionCode ?? "ineligible-cast",
      eligibility.rejectionReasonPt ?? "Conjuração de Criar Água recusada.",
    );
  }

  if (!input.destination || !input.destination.modelPresent) {
    const idempotencyKey = buildR1IdempotencyKey([
      "create-water",
      input.castId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "missing-receptacle",
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code: "missing-receptacle-model",
      spellId: "create-water",
      targetRefId: input.destination?.destinationId,
      reasonPt:
        "Cena sem recipiente ou área espacial modelada para receber a água criada; requer adjudicação do Mestre.",
      missingFields: !input.destination ? ["destination"] : ["destination.modelPresent"],
      recommendedGmGuidancePt: `Definir recipiente/espaço válido em alcance Curto (${rangeFeet} pés) para até ${maxGallons} galões.`,
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "create-water",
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
        maxGallons,
        createdGallons: 0,
        createdCubicFeet: 0,
        estimatedWeightLbs: 0,
        dispersionMultiplier: 1,
        wholesomeDrinkable: true,
        summaryPt: "Nenhum recipiente ou espaço modelado; encaminhado para adjudicação do Mestre.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        destinationId: input.destination?.destinationId,
        casterLevel: cl,
        rangeFeet,
        maxGallons,
        createdGallons: 0,
        gmDetailPt: adjudication.reasonPt,
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [],
    };
  }

  const dest = input.destination;
  if (dest.insideCreature) {
    return reject(
      "conjuration-inside-creature-forbidden",
      "SRD 3.5: magias de Conjuração (Criação) não podem criar substâncias ou objetos dentro de uma criatura.",
    );
  }

  if (!dest.hasLineOfEffect) {
    return reject("no-line-of-effect", "Sem linha de efeito até o ponto/recipiente de destino.");
  }

  const dist =
    dest.distanceFeet !== undefined
      ? dest.distanceFeet
      : input.caster.position && dest.position
        ? computeDistanceFeet3D(input.caster.position, dest.position)
        : null;
  if (dist !== null && dist > rangeFeet) {
    return reject(
      "out-of-range",
      `Destino fora do alcance Curto de Criar Água (${dist} pés > ${rangeFeet} pés).`,
    );
  }

  const dispersion = dest.dispersionMultiplier ?? 1;
  if (
    !Number.isFinite(dispersion) ||
    dispersion < 1 ||
    dispersion > WATER_AND_VOLUME_CONSTANTS.createWaterMaxDispersionMultiplier
  ) {
    return reject(
      "invalid-dispersion-multiplier",
      "Fator de dispersão inválido: SRD 3.5 permite de 1× até 3× o volume necessário para conter o líquido.",
    );
  }

  const requested =
    input.requestedGallons !== undefined
      ? input.requestedGallons
      : dest.receptacleCapacityGallons !== undefined
        ? Math.min(maxGallons, dest.receptacleCapacityGallons)
        : maxGallons;

  if (!Number.isFinite(requested) || requested <= 0) {
    return reject("invalid-volume", "Volume solicitado em galões deve ser maior que zero.");
  }
  if (requested > maxGallons) {
    return reject(
      "volume-exceeds-caster-limit",
      `Volume solicitado (${requested} galões) excede o limite de Criar Água no NC ${cl} (${maxGallons} galões).`,
    );
  }

  const createdGallons = Math.round(requested * 1000) / 1000;
  const createdCubicFeet = gallonsToCubicFeet(createdGallons);
  const estimatedWeightLbs = gallonsToWaterWeightLbs(createdGallons);
  const idempotencyKey = buildR1IdempotencyKey([
    "create-water",
    input.castId,
    input.caster.casterId,
    input.caster.preparedOccurrenceId,
    input.commandId,
    input.contextVersion,
    input.hostRevision,
    dest.destinationId,
    createdGallons,
  ]);
  const summaryPt = `Criados ${createdGallons} galão(ões) (~${estimatedWeightLbs} lb) de água potável em "${dest.labelPt}".`;

  const proposedEvents: R1ProposedEvent[] = [
    {
      eventId: `${idempotencyKey}:player`,
      idempotencyKey,
      commandId: input.commandId,
      castId: input.castId,
      spellId: "create-water",
      audience: "player",
      kind: "create-water-resolved",
      summaryPt,
      gameSeconds: input.clock.gameSeconds,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: 1,
      payload: {
        castId: input.castId,
        destinationId: dest.destinationId,
        createdGallons,
        createdCubicFeet,
        estimatedWeightLbs,
        dispersionMultiplier: dispersion,
        wholesomeDrinkable: true,
      },
    },
  ];

  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "create-water",
    castId: input.castId,
    status: "resolved",
    commandId: input.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    slotCostDelta: 1,
    newlyConsumedOutcomeIds: [],
    castFinalized: true,
    playerView: {
      rangeFeet,
      maxGallons,
      createdGallons,
      createdCubicFeet,
      estimatedWeightLbs,
      dispersionMultiplier: dispersion,
      wholesomeDrinkable: true,
      summaryPt,
    },
    gmPrivateAudit: {
      castId: input.castId,
      destinationId: dest.destinationId,
      casterLevel: cl,
      rangeFeet,
      maxGallons,
      createdGallons,
      gmDetailPt: `Criar Água instantânea (${createdGallons} gal / ${createdCubicFeet} cu. ft., dispersão ${dispersion}×).`,
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents,
  };
}
