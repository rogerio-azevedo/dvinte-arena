import {
  buildR1IdempotencyKey,
  isServerSealedProjection,
  sealServerProjectionObject,
  validateAuthoritativeRollOutcome,
  validateR1CastEligibility,
} from "./shared";
import {
  READ_MAGIC_CONSTANTS,
  computeR1SpellMaxDurationSeconds,
} from "./specs";
import {
  R1_UTILITY_CONTRACT_VERSION,
  type R1AuthoritativeClock,
  type R1AuthoritativeRollOutcome,
  type R1CasterContext,
  type R1GmAdjudicationRequest,
  type R1ProposedEvent,
  type R1ResolutionEnvelope,
  type R1RollRequest,
} from "./types";

export type ReadMagicInscriptionKind =
  | "scroll"
  | "spellbook-page"
  | "book-or-weapon-inscription"
  | "glyph-of-warding"
  | "greater-glyph-of-warding"
  | "symbol-spell"
  | "unknown-rune";

export type ReadMagicHazardKind = "none" | "cursed-scroll" | "reading-triggered-trap";

export interface CreateServerAuthorizedInscriptionInput {
  inscriptionId: string;
  objectLabelPt: string;
  kind: ReadMagicInscriptionKind;
  hasMagicalWritingMetadata: boolean;
  accessAuthorized: boolean;
  inLineOfSight: boolean;
  wordCount?: number;
  pages?: number;
  symbolSpellLevel?: number;
  decipheredSummaryPt?: string;
  identifiedInscriptionLabelPt?: string;
  hazardKind?: ReadMagicHazardKind;
  requiresExplicitInteraction?: boolean;
  gmNotesPt?: string;
}

/**
 * Inscrição mágica autorizada e selada pelo servidor via `createServerAuthorizedInscription`.
 * Impede que o cliente falsifique `accessAuthorized: true` ou texto decifrado.
 */
export interface ReadMagicAuthorizedInscription {
  readonly __r1InscriptionBrand: "server-sealed-inscription";
  readonly inscriptionId: string;
  readonly objectLabelPt: string;
  readonly kind: ReadMagicInscriptionKind;
  readonly hasMagicalWritingMetadata: boolean;
  readonly accessAuthorized: boolean;
  readonly inLineOfSight: boolean;
  readonly wordCount?: number;
  readonly pages?: number;
  readonly symbolSpellLevel?: number;
  readonly decipheredSummaryPt?: string;
  readonly identifiedInscriptionLabelPt?: string;
  readonly hazardKind?: ReadMagicHazardKind;
  readonly requiresExplicitInteraction?: boolean;
  readonly gmNotesPt?: string;
}

export function createServerAuthorizedInscription(
  input: CreateServerAuthorizedInscriptionInput,
): ReadMagicAuthorizedInscription {
  return sealServerProjectionObject({
    __r1InscriptionBrand: "server-sealed-inscription" as const,
    ...input,
  });
}

export function isVerifiedReadMagicInscription(
  value: unknown,
): value is ReadMagicAuthorizedInscription {
  return (
    isServerSealedProjection(value) &&
    (value as ReadMagicAuthorizedInscription).__r1InscriptionBrand === "server-sealed-inscription"
  );
}

export interface ReadMagicActiveState {
  readonly castId: string;
  readonly effectId: string;
  readonly casterId: string;
  readonly preparedOccurrenceId: string;
  readonly casterLevel: number;
  readonly active: boolean;
  readonly stateVersion: number;
  readonly hostRevision: number;
  readonly startedAtGameSeconds: number;
  readonly expiresAtGameSeconds: number;
  readonly consumedOutcomeIds: readonly string[];
  readonly resolvedGlyphInscriptionIds: readonly string[];
}

/**
 * Invariantes imutáveis do SRD 3.5 para Ler Magias — garantem no tipo e em runtime
 * que a magia nunca concede repertório, cópia de grimório, Anyspell grátis ou ativação de pergaminho.
 */
export interface ReadMagicNonEscalationInvariants {
  readonly grantsLearnedSpell: false;
  readonly grantsSpellbookCopy: false;
  readonly grantsAnyspellEligibility: false;
  readonly substitutesSpellcraft: false;
  readonly grantsScrollUseAuthorization: false;
}

export const READ_MAGIC_INVARIANTS: ReadMagicNonEscalationInvariants = {
  grantsLearnedSpell: false,
  grantsSpellbookCopy: false,
  grantsAnyspellEligibility: false,
  substitutesSpellcraft: false,
  grantsScrollUseAuthorization: false,
};

export interface ReadMagicPlayerView {
  active: boolean;
  remainingSeconds: number;
  usedPriorFamiliarity: boolean;
  deciphered: boolean;
  inscriptionId?: string;
  objectLabelPt?: string;
  requiredReadingMinutes?: number;
  readablePagesWithinDuration?: number;
  decipheredSummaryPt?: string;
  identifiedGlyphOrSymbolPt?: string;
  disarmedOrBypassed?: false;
  pendingRollRequestId?: string;
  invariants: ReadMagicNonEscalationInvariants;
  summaryPt: string;
}

export interface ReadMagicGmPrivateAudit {
  castId: string;
  effectId: string;
  inscriptionId?: string;
  inscriptionKind?: ReadMagicInscriptionKind;
  hazardKind?: ReadMagicHazardKind;
  mayTriggerOnRead: boolean;
  spellcraftDc?: number;
  accessAuthorized?: boolean;
  rejectedRollReason?: string;
  gmDetailPt: string;
}

export interface ReadMagicStartInput {
  commandId: string;
  castId: string;
  effectId: string;
  contextVersion: number;
  hostRevision: number;
  caster: R1CasterContext;
  clock: R1AuthoritativeClock;
}

export interface ReadMagicEvaluateInput {
  commandId: string;
  castId: string;
  contextVersion: number;
  hostRevision: number;
  expectedStateVersion?: number;
  caster: R1CasterContext;
  clock: R1AuthoritativeClock;
  activeState: ReadMagicActiveState | null;
  inscription?: ReadMagicAuthorizedInscription | null;
  /** Obrigatório true para ler runas desconhecidas ou inscrições marcadas com interação explícita. */
  explicitInteractionConfirmed?: boolean;
  consumedOutcomeIds?: readonly string[];
  authoritativeRollOutcome?: R1AuthoritativeRollOutcome;
}

export interface ReadMagicCancelInput {
  commandId: string;
  castId: string;
  contextVersion: number;
  hostRevision: number;
  casterId: string;
  clock: R1AuthoritativeClock;
  activeState: ReadMagicActiveState | null;
}

export type ReadMagicStartResult = R1ResolutionEnvelope<
  ReadMagicPlayerView,
  ReadMagicGmPrivateAudit
> & {
  nextState: ReadMagicActiveState | null;
};

export type ReadMagicEvaluateResult = R1ResolutionEnvelope<
  ReadMagicPlayerView,
  ReadMagicGmPrivateAudit
> & {
  nextState: ReadMagicActiveState | null;
};

/** SRD 3.5: taxa de leitura de 1 página (250 palavras) por minuto. */
export function computeReadMagicRequiredMinutes(inscription: {
  wordCount?: number;
  pages?: number;
}): number {
  if (inscription.wordCount !== undefined && Number.isFinite(inscription.wordCount) && inscription.wordCount > 0) {
    return Math.max(1, Math.ceil(inscription.wordCount / READ_MAGIC_CONSTANTS.wordsPerMinute));
  }
  if (inscription.pages !== undefined && Number.isFinite(inscription.pages) && inscription.pages > 0) {
    return Math.max(1, Math.ceil(inscription.pages));
  }
  return 1;
}

/** SRD 3.5: CD de Identificar Magia para glifos e símbolos sob Ler Magias. */
export function computeReadMagicGlyphOrSymbolDc(
  kind: "glyph-of-warding" | "greater-glyph-of-warding" | "symbol-spell",
  symbolSpellLevel?: number,
): number | null {
  if (kind === "glyph-of-warding") return READ_MAGIC_CONSTANTS.glyphOfWardingSpellcraftDc;
  if (kind === "greater-glyph-of-warding") return READ_MAGIC_CONSTANTS.greaterGlyphOfWardingSpellcraftDc;
  if (symbolSpellLevel === undefined || !Number.isInteger(symbolSpellLevel) || symbolSpellLevel < 0) {
    return null;
  }
  return READ_MAGIC_CONSTANTS.symbolBaseSpellcraftDc + symbolSpellLevel;
}

/**
 * Conjura Ler Magias (alcance Pessoal, duração 10 min./NC, foco obrigatório: prisma de cristal ou mineral).
 */
export function startReadMagicEffect(input: ReadMagicStartInput): ReadMagicStartResult {
  const eligibility = validateR1CastEligibility("read-magic", input.caster, {
    expectedHostRevision: input.hostRevision,
  });
  if (!eligibility.allowed) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      input.effectId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "rejected",
      eligibility.rejectionCode ?? "ineligible",
    ]);
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: false,
        remainingSeconds: 0,
        usedPriorFamiliarity: false,
        deciphered: false,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: eligibility.rejectionReasonPt ?? "Conjuração de Ler Magias recusada.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId: input.effectId,
        mayTriggerOnRead: false,
        gmDetailPt: eligibility.rejectionReasonPt ?? "Conjuração de Ler Magias recusada.",
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode: eligibility.rejectionCode,
      rejectionReasonPt: eligibility.rejectionReasonPt,
      nextState: null,
    };
  }

  const durationSeconds = computeR1SpellMaxDurationSeconds("read-magic", input.caster.casterLevel);
  const nextState: ReadMagicActiveState = Object.freeze({
    castId: input.castId,
    effectId: input.effectId,
    casterId: input.caster.casterId,
    preparedOccurrenceId: input.caster.preparedOccurrenceId,
    casterLevel: input.caster.casterLevel,
    active: true,
    stateVersion: 1,
    hostRevision: input.hostRevision,
    startedAtGameSeconds: input.clock.gameSeconds,
    expiresAtGameSeconds: input.clock.gameSeconds + durationSeconds,
    consumedOutcomeIds: Object.freeze([]),
    resolvedGlyphInscriptionIds: Object.freeze([]),
  });

  const idempotencyKey = buildR1IdempotencyKey([
    "read-magic",
    input.castId,
    input.effectId,
    input.caster.casterId,
    input.caster.preparedOccurrenceId,
    input.commandId,
    input.contextVersion,
    input.hostRevision,
    "start",
  ]);
  const minutes = durationSeconds / 60;
  const summaryPt = `Ler Magias ativa por ${minutes} minutos (${input.caster.casterLevel} × 10 min.).`;

  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "read-magic",
    castId: input.castId,
    status: "resolved",
    commandId: input.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    slotCostDelta: 1,
    newlyConsumedOutcomeIds: [],
    castFinalized: false,
    playerView: {
      active: true,
      remainingSeconds: durationSeconds,
      usedPriorFamiliarity: false,
      deciphered: false,
      invariants: READ_MAGIC_INVARIANTS,
      summaryPt,
    },
    gmPrivateAudit: {
      castId: input.castId,
      effectId: input.effectId,
      mayTriggerOnRead: false,
      gmDetailPt: `Ler Magias iniciada (NC ${input.caster.casterLevel}, expira em t=${nextState.expiresAtGameSeconds}s). Foco prisma verificado.`,
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents: [
      {
        eventId: `${idempotencyKey}:player`,
        idempotencyKey,
        commandId: input.commandId,
        castId: input.castId,
        spellId: "read-magic",
        audience: "player",
        kind: "read-magic-started",
        summaryPt,
        gameSeconds: input.clock.gameSeconds,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: 1,
        payload: {
          castId: input.castId,
          effectId: input.effectId,
          durationSeconds,
          invariants: READ_MAGIC_INVARIANTS,
        },
      },
    ],
    nextState,
  };
}

/**
 * Avalia decifração de uma inscrição mágica específica sob Ler Magias ativa ou familiaridade prévia.
 * Exige inscrição selada pelo servidor, nunca gasta espaço adicional e nunca concede magia aprendida ou Anyspell.
 */
export function evaluateReadMagicInscription(
  input: ReadMagicEvaluateInput,
): ReadMagicEvaluateResult {
  const effectId = input.activeState?.effectId ?? "prior-familiarity";
  const inscription = input.inscription;

  if (input.caster.isIncapacitated) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "incapacitated",
    ]);
    const reason = "Conjurador incapacitado não pode ler nem decifrar inscrições.";
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: false,
        remainingSeconds: 0,
        usedPriorFamiliarity: false,
        deciphered: false,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: reason,
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription?.inscriptionId,
        mayTriggerOnRead: false,
        gmDetailPt: reason,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode: "caster-incapacitated",
      rejectionReasonPt: reason,
      nextState: input.activeState,
    };
  }

  // Inscrição fornecida mas NÃO selada pelo servidor -> falha fechado (impede spoof de accessAuthorized).
  if (inscription !== null && inscription !== undefined && !isVerifiedReadMagicInscription(inscription)) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "unverified-inscription",
    ]);
    const reason =
      "Inscrição não autenticada pelo servidor (objeto cliente não pode declarar accessAuthorized).";
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: Boolean(input.activeState?.active),
        remainingSeconds: input.activeState
          ? Math.max(0, input.activeState.expiresAtGameSeconds - input.clock.gameSeconds)
          : 0,
        usedPriorFamiliarity: false,
        deciphered: false,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: reason,
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        mayTriggerOnRead: false,
        gmDetailPt: reason,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode: "unverified-server-projection",
      rejectionReasonPt: reason,
      nextState: input.activeState,
    };
  }

  // Sem objeto ou sem metadado de escrita mágica -> recusa previsão / solicita adjudicação GM.
  if (!inscription || !inscription.hasMagicalWritingMetadata) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "missing-inscription",
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code: "missing-inscription-model",
      spellId: "read-magic",
      targetRefId: inscription?.inscriptionId,
      reasonPt:
        "Não há objeto ou inscrição mágica modelada nesta cena; Ler Magias não fabrica conteúdo nem executa previsão fictícia.",
      missingFields: !inscription
        ? ["inscription"]
        : ["inscription.hasMagicalWritingMetadata", "inscription.decipheredSummaryPt"],
      recommendedGmGuidancePt:
        "Informar o objeto inscrito autorizado ou adjudicar narrativamente a leitura na mesa.",
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: Boolean(input.activeState?.active),
        remainingSeconds: input.activeState
          ? Math.max(0, input.activeState.expiresAtGameSeconds - input.clock.gameSeconds)
          : 0,
        usedPriorFamiliarity: false,
        deciphered: false,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: "Nenhuma inscrição mágica estruturada disponível; encaminhado para adjudicação do Mestre.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription?.inscriptionId,
        mayTriggerOnRead: false,
        gmDetailPt: "Objeto/inscrição ausente ou sem metadado de escrita mágica.",
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [
        {
          eventId: `${idempotencyKey}:gm`,
          idempotencyKey,
          commandId: input.commandId,
          castId: input.castId,
          spellId: "read-magic",
          audience: "gm-only",
          kind: "read-magic-gm-adjudication",
          summaryPt: adjudication.reasonPt,
          gameSeconds: input.clock.gameSeconds,
          contextVersion: input.contextVersion,
          hostRevision: input.hostRevision,
          slotCostDelta: 0,
          payload: { adjudication },
        },
      ],
      nextState: input.activeState,
    };
  }

  if (
    input.activeState &&
    input.expectedStateVersion !== undefined &&
    input.expectedStateVersion !== input.activeState.stateVersion
  ) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "stale-state-version",
    ]);
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: input.activeState.active,
        remainingSeconds: Math.max(0, input.activeState.expiresAtGameSeconds - input.clock.gameSeconds),
        usedPriorFamiliarity: false,
        deciphered: false,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: "Versão de estado desatualizada (CAS) ao avaliar Ler Magias.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription.inscriptionId,
        mayTriggerOnRead: false,
        gmDetailPt: `expectedStateVersion ${input.expectedStateVersion} !== ${input.activeState.stateVersion}.`,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode: "stale-state-version",
      rejectionReasonPt: "Versão de estado desatualizada (CAS).",
      nextState: input.activeState,
    };
  }

  const hasPriorFamiliarity = Boolean(
    input.caster.knownInscriptionIds?.includes(inscription.inscriptionId),
  );
  const remainingSeconds = input.activeState
    ? Math.max(0, input.activeState.expiresAtGameSeconds - input.clock.gameSeconds)
    : 0;
  const spellIsCurrentlyActive = Boolean(
    input.activeState &&
      input.activeState.active &&
      input.activeState.casterId === input.caster.casterId &&
      input.clock.gameSeconds >= input.activeState.startedAtGameSeconds &&
      input.clock.gameSeconds < input.activeState.expiresAtGameSeconds &&
      !input.caster.inAntimagicField,
  );

  if (!hasPriorFamiliarity && !spellIsCurrentlyActive) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "inactive",
    ]);
    const reason = input.caster.inAntimagicField
      ? "Campo Antimagia suprime Ler Magias neste local."
      : "Ler Magias não está ativa (ou expirou) e esta inscrição ainda não foi decifrada antes por este conjurador.";
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: false,
        remainingSeconds: 0,
        usedPriorFamiliarity: false,
        deciphered: false,
        inscriptionId: inscription.inscriptionId,
        objectLabelPt: inscription.objectLabelPt,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: reason,
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription.inscriptionId,
        inscriptionKind: inscription.kind,
        mayTriggerOnRead: false,
        gmDetailPt: reason,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode: input.caster.inAntimagicField
        ? "suppressed-by-antimagic-field"
        : "read-magic-not-active-or-expired",
      rejectionReasonPt: reason,
      nextState: input.activeState,
    };
  }

  // Autorização de acesso e linha de visão obrigatórias.
  if (!inscription.accessAuthorized || !inscription.inLineOfSight) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "access-denied",
      inscription.inscriptionId,
    ]);
    const reason = !inscription.accessAuthorized
      ? "Sem acesso autorizado ao objeto/pergaminho; Ler Magias não concede posse nem permissão de leitura."
      : "A inscrição não está em linha de visão legível.";
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: spellIsCurrentlyActive,
        remainingSeconds,
        usedPriorFamiliarity: hasPriorFamiliarity,
        deciphered: false,
        inscriptionId: inscription.inscriptionId,
        objectLabelPt: inscription.objectLabelPt,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: reason,
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription.inscriptionId,
        inscriptionKind: inscription.kind,
        accessAuthorized: inscription.accessAuthorized,
        mayTriggerOnRead: false,
        gmDetailPt: reason,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode: !inscription.accessAuthorized
        ? "inscription-access-denied"
        : "inscription-not-in-line-of-sight",
      rejectionReasonPt: reason,
      nextState: input.activeState,
    };
  }

  // Runa desconhecida ou inscrição com interação explícita obrigatória jamais é lida automaticamente.
  if (
    (inscription.kind === "unknown-rune" || inscription.requiresExplicitInteraction) &&
    !input.explicitInteractionConfirmed
  ) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "interaction-required",
      inscription.inscriptionId,
    ]);
    const summaryPt =
      "Inscrição/runa desconhecida requer confirmação explícita de interação antes de tentar ler.";
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
      castId: input.castId,
      status: "interaction-required",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: 0,
      newlyConsumedOutcomeIds: [],
      castFinalized: false,
      playerView: {
        active: spellIsCurrentlyActive,
        remainingSeconds,
        usedPriorFamiliarity: hasPriorFamiliarity,
        deciphered: false,
        inscriptionId: inscription.inscriptionId,
        objectLabelPt: inscription.objectLabelPt,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt,
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription.inscriptionId,
        inscriptionKind: inscription.kind,
        hazardKind: inscription.hazardKind,
        mayTriggerOnRead:
          inscription.hazardKind === "cursed-scroll" ||
          inscription.hazardKind === "reading-triggered-trap",
        accessAuthorized: true,
        gmDetailPt:
          "Leitura bloqueada até interação explícita confirmada pelo jogador (proteção contra leitura automática de runa/armadilha).",
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      nextState: input.activeState,
    };
  }

  // Pergaminho amaldiçoado ou armadilha disparada por leitura: não vaza maldição nem dispara silenciosamente.
  if (
    inscription.hazardKind === "cursed-scroll" ||
    inscription.hazardKind === "reading-triggered-trap"
  ) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "hazard-adjudication",
      inscription.inscriptionId,
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code:
        inscription.hazardKind === "cursed-scroll"
          ? "cursed-scroll-trigger-risk"
          : "glyph-or-symbol-trap-handling",
      spellId: "read-magic",
      targetRefId: inscription.inscriptionId,
      reasonPt:
        inscription.hazardKind === "cursed-scroll"
          ? "SRD 3.5: decifrar um pergaminho amaldiçoado pode disparar sua maldição; resolução requer adjudicação do Mestre."
          : "Inscrição protegida por armadilha sensível à leitura; requer adjudicação do Mestre.",
      missingFields: [],
      recommendedGmGuidancePt:
        "Aplicar disparo da maldição/armadilha ou teste de resistência apropriado antes de revelar o texto.",
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: spellIsCurrentlyActive,
        remainingSeconds,
        usedPriorFamiliarity: hasPriorFamiliarity,
        deciphered: false,
        inscriptionId: inscription.inscriptionId,
        objectLabelPt: inscription.objectLabelPt,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: "A leitura desta inscrição requer resolução direta do Mestre.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription.inscriptionId,
        inscriptionKind: inscription.kind,
        hazardKind: inscription.hazardKind,
        mayTriggerOnRead: true,
        accessAuthorized: true,
        gmDetailPt: `${adjudication.reasonPt}${inscription.gmNotesPt ? ` (${inscription.gmNotesPt})` : ""}`,
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [
        {
          eventId: `${idempotencyKey}:gm`,
          idempotencyKey,
          commandId: input.commandId,
          castId: input.castId,
          spellId: "read-magic",
          audience: "gm-only",
          kind: "read-magic-hazard-adjudication",
          summaryPt: adjudication.reasonPt,
          gameSeconds: input.clock.gameSeconds,
          contextVersion: input.contextVersion,
          hostRevision: input.hostRevision,
          slotCostDelta: 0,
          payload: { inscriptionId: inscription.inscriptionId, hazardKind: inscription.hazardKind },
        },
      ],
      nextState: input.activeState,
    };
  }

  // Taxa de leitura: 1 página (250 palavras) por minuto.
  const requiredMinutes = computeReadMagicRequiredMinutes(inscription);
  if (!hasPriorFamiliarity && remainingSeconds < requiredMinutes * 60) {
    const readablePages = Math.floor(remainingSeconds / 60);
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "insufficient-duration",
      inscription.inscriptionId,
    ]);
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: spellIsCurrentlyActive,
        remainingSeconds,
        usedPriorFamiliarity: false,
        deciphered: false,
        inscriptionId: inscription.inscriptionId,
        objectLabelPt: inscription.objectLabelPt,
        requiredReadingMinutes: requiredMinutes,
        readablePagesWithinDuration: readablePages,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: `Tempo insuficiente em Ler Magias: a inscrição exige ${requiredMinutes} min. (1 pág./min.), mas restam apenas ${Math.floor(remainingSeconds / 60)} min.`,
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription.inscriptionId,
        inscriptionKind: inscription.kind,
        mayTriggerOnRead: false,
        accessAuthorized: true,
        gmDetailPt: `Duração insuficiente (${remainingSeconds}s < ${requiredMinutes * 60}s).`,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [],
      rejectionCode: "insufficient-reading-duration",
      rejectionReasonPt: `Tempo restante insuficiente para concluir a leitura (${requiredMinutes} min. necessários).`,
      nextState: input.activeState,
    };
  }

  // Glifo de Proteção (CD 13), Glifo Maior (CD 16) e Símbolo (CD 10 + nível): Spellcraft treinado + rolagem autoritativa
  if (
    inscription.kind === "glyph-of-warding" ||
    inscription.kind === "greater-glyph-of-warding" ||
    inscription.kind === "symbol-spell"
  ) {
    if (input.activeState?.resolvedGlyphInscriptionIds.includes(inscription.inscriptionId)) {
      const idempotencyKey = buildR1IdempotencyKey([
        "read-magic",
        input.castId,
        effectId,
        input.commandId,
        input.contextVersion,
        input.hostRevision,
        "glyph-already-resolved",
        inscription.inscriptionId,
      ]);
      return {
        contractVersion: R1_UTILITY_CONTRACT_VERSION,
        spellId: "read-magic",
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
          active: spellIsCurrentlyActive,
          remainingSeconds,
          usedPriorFamiliarity: hasPriorFamiliarity,
          deciphered: false,
          inscriptionId: inscription.inscriptionId,
          objectLabelPt: inscription.objectLabelPt,
          invariants: READ_MAGIC_INVARIANTS,
          summaryPt: "O teste de identificação deste glifo/símbolo já foi resolvido neste cast.",
        },
        gmPrivateAudit: {
          castId: input.castId,
          effectId,
          inscriptionId: inscription.inscriptionId,
          inscriptionKind: inscription.kind,
          mayTriggerOnRead: false,
          accessAuthorized: true,
          gmDetailPt: "Tentativa de dupla resolução de glifo/símbolo bloqueada.",
        },
        rollRequests: [],
        adjudications: [],
        proposedEvents: [],
        rejectionCode: "glyph-already-resolved",
        rejectionReasonPt: "Dupla resolução de glifo/símbolo bloqueada neste cast.",
        nextState: input.activeState,
      };
    }

    const dc = computeReadMagicGlyphOrSymbolDc(inscription.kind, inscription.symbolSpellLevel);
    if (dc === null) {
      const idempotencyKey = buildR1IdempotencyKey([
        "read-magic",
        input.castId,
        effectId,
        input.commandId,
        input.contextVersion,
        input.hostRevision,
        "missing-symbol-level",
        inscription.inscriptionId,
      ]);
      const adjudication: R1GmAdjudicationRequest = {
        code: "missing-symbol-spell-level",
        spellId: "read-magic",
        targetRefId: inscription.inscriptionId,
        reasonPt: "Magia de Símbolo sem círculo informado para calcular CD 10 + nível da magia.",
        missingFields: ["inscription.symbolSpellLevel"],
        recommendedGmGuidancePt: "Informar o círculo da magia de símbolo para emitir o teste de Identificar Magia.",
        blocksAutomaticResolution: true,
      };
      return {
        contractVersion: R1_UTILITY_CONTRACT_VERSION,
        spellId: "read-magic",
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
          active: spellIsCurrentlyActive,
          remainingSeconds,
          usedPriorFamiliarity: hasPriorFamiliarity,
          deciphered: false,
          inscriptionId: inscription.inscriptionId,
          objectLabelPt: inscription.objectLabelPt,
          invariants: READ_MAGIC_INVARIANTS,
          summaryPt: "Identificação do símbolo aguarda definição do Mestre.",
        },
        gmPrivateAudit: {
          castId: input.castId,
          effectId,
          inscriptionId: inscription.inscriptionId,
          inscriptionKind: inscription.kind,
          mayTriggerOnRead: false,
          accessAuthorized: true,
          gmDetailPt: adjudication.reasonPt,
        },
        rollRequests: [],
        adjudications: [adjudication],
        proposedEvents: [],
        nextState: input.activeState,
      };
    }

    if (input.caster.skills.spellcraftRanks < 1) {
      const idempotencyKey = buildR1IdempotencyKey([
        "read-magic",
        input.castId,
        effectId,
        input.commandId,
        input.contextVersion,
        input.hostRevision,
        "spellcraft-untrained",
        inscription.inscriptionId,
      ]);
      return {
        contractVersion: R1_UTILITY_CONTRACT_VERSION,
        spellId: "read-magic",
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
          active: spellIsCurrentlyActive,
          remainingSeconds,
          usedPriorFamiliarity: hasPriorFamiliarity,
          deciphered: false,
          inscriptionId: inscription.inscriptionId,
          objectLabelPt: inscription.objectLabelPt,
          invariants: READ_MAGIC_INVARIANTS,
          summaryPt:
            "Identificar glifos ou símbolos sob Ler Magias exige treinamento em Identificar Magia (Spellcraft).",
        },
        gmPrivateAudit: {
          castId: input.castId,
          effectId,
          inscriptionId: inscription.inscriptionId,
          inscriptionKind: inscription.kind,
          spellcraftDc: dc,
          mayTriggerOnRead: false,
          accessAuthorized: true,
          gmDetailPt: `Conjurador sem graduações em Spellcraft para CD ${dc}.`,
        },
        rollRequests: [],
        adjudications: [],
        proposedEvents: [],
        rejectionCode: "spellcraft-untrained",
        rejectionReasonPt: "Identificar Magia é perícia somente treinada no SRD 3.5.",
        nextState: input.activeState,
      };
    }

    const requestId = buildR1IdempotencyKey([
      "roll",
      "read-magic-spellcraft",
      input.castId,
      effectId,
      input.caster.casterId,
      input.caster.preparedOccurrenceId,
      inscription.inscriptionId,
      input.contextVersion,
      input.hostRevision,
    ]);
    const rollReq: R1RollRequest = {
      requestId,
      castId: input.castId,
      spellId: "read-magic",
      preparedOccurrenceId: input.caster.preparedOccurrenceId,
      kind: "skill",
      actorId: input.caster.casterId,
      actorName: input.caster.casterName,
      skillId: "spellcraft",
      dc,
      dcVisibility: "gm-only",
      bonus: input.caster.skills.spellcraftBonus,
      modifiers: input.caster.skills.spellcraftModifiers ?? [],
      purposePt: `Identificar glifo ou símbolo em "${inscription.objectLabelPt}" sob Ler Magias.`,
      targetRefId: inscription.inscriptionId,
      expectedContextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      requiresAuthoritativeRng: true,
    };

    const consumedSet = new Set<string>([
      ...(input.activeState?.consumedOutcomeIds ?? []),
      ...(input.consumedOutcomeIds ?? []),
    ]);
    const outcome = input.authoritativeRollOutcome;
    const validation = outcome
      ? validateAuthoritativeRollOutcome(rollReq, outcome, { consumedOutcomeIds: consumedSet })
      : null;

    if (!outcome || !validation?.valid) {
      if (validation && !validation.valid) {
        const idempotencyKey = buildR1IdempotencyKey([
          "read-magic",
          input.castId,
          effectId,
          input.commandId,
          input.contextVersion,
          input.hostRevision,
          "invalid-roll-outcome",
          inscription.inscriptionId,
        ]);
        return {
          contractVersion: R1_UTILITY_CONTRACT_VERSION,
          spellId: "read-magic",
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
            active: spellIsCurrentlyActive,
            remainingSeconds,
            usedPriorFamiliarity: hasPriorFamiliarity,
            deciphered: false,
            inscriptionId: inscription.inscriptionId,
            objectLabelPt: inscription.objectLabelPt,
            invariants: READ_MAGIC_INVARIANTS,
            summaryPt: `Resultado de Identificar Magia recusado: ${validation.reason}`,
          },
          gmPrivateAudit: {
            castId: input.castId,
            effectId,
            inscriptionId: inscription.inscriptionId,
            inscriptionKind: inscription.kind,
            spellcraftDc: dc,
            mayTriggerOnRead: false,
            accessAuthorized: true,
            rejectedRollReason: validation.reason,
            gmDetailPt: `Outcome inválido: ${validation.reason}`,
          },
          rollRequests: [rollReq],
          adjudications: [],
          proposedEvents: [],
          rejectionCode: "invalid-authoritative-roll-outcome",
          rejectionReasonPt: validation.reason,
          nextState: input.activeState,
        };
      }

      const idempotencyKey = buildR1IdempotencyKey([
        "read-magic",
        input.castId,
        effectId,
        input.commandId,
        input.contextVersion,
        input.hostRevision,
        "awaiting-spellcraft",
        inscription.inscriptionId,
      ]);
      return {
        contractVersion: R1_UTILITY_CONTRACT_VERSION,
        spellId: "read-magic",
        castId: input.castId,
        status: "awaiting-rolls",
        commandId: input.commandId,
        idempotencyKey,
        replaySafe: true,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: 0,
        newlyConsumedOutcomeIds: [],
        castFinalized: false,
        playerView: {
          active: spellIsCurrentlyActive,
          remainingSeconds,
          usedPriorFamiliarity: hasPriorFamiliarity,
          deciphered: false,
          inscriptionId: inscription.inscriptionId,
          objectLabelPt: inscription.objectLabelPt,
          pendingRollRequestId: requestId,
          invariants: READ_MAGIC_INVARIANTS,
          summaryPt: "Aguardando teste autoritativo de Identificar Magia para reconhecer o glifo/símbolo.",
        },
        gmPrivateAudit: {
          castId: input.castId,
          effectId,
          inscriptionId: inscription.inscriptionId,
          inscriptionKind: inscription.kind,
          spellcraftDc: dc,
          mayTriggerOnRead: false,
          accessAuthorized: true,
          gmDetailPt: `Aguardando teste autoritativo de Spellcraft (CD ${dc}).`,
        },
        rollRequests: [rollReq],
        adjudications: [],
        proposedEvents: [],
        nextState: input.activeState,
      };
    }

    const updatedState: ReadMagicActiveState | null = input.activeState
      ? Object.freeze({
          ...input.activeState,
          stateVersion: input.activeState.stateVersion + 1,
          consumedOutcomeIds: Object.freeze([...consumedSet, outcome.outcomeId]),
          resolvedGlyphInscriptionIds: Object.freeze([
            ...input.activeState.resolvedGlyphInscriptionIds,
            inscription.inscriptionId,
          ]),
        })
      : null;

    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      validation.passed ? "glyph-identified" : "glyph-failed",
      inscription.inscriptionId,
      outcome.outcomeId,
    ]);
    const summaryPt = validation.passed
      ? `Glifo/símbolo identificado: ${inscription.identifiedInscriptionLabelPt ?? inscription.objectLabelPt} (não desarmado nem contornado).`
      : "O teste de Identificar Magia falhou em reconhecer o glifo ou símbolo.";

    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
      castId: input.castId,
      status: "resolved",
      commandId: input.commandId,
      idempotencyKey,
      replaySafe: true,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: 0,
      newlyConsumedOutcomeIds: [outcome.outcomeId],
      castFinalized: false,
      playerView: {
        active: spellIsCurrentlyActive,
        remainingSeconds,
        usedPriorFamiliarity: hasPriorFamiliarity,
        deciphered: Boolean(validation.passed),
        inscriptionId: inscription.inscriptionId,
        objectLabelPt: inscription.objectLabelPt,
        identifiedGlyphOrSymbolPt: validation.passed
          ? inscription.identifiedInscriptionLabelPt ?? inscription.objectLabelPt
          : undefined,
        disarmedOrBypassed: false,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt,
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription.inscriptionId,
        inscriptionKind: inscription.kind,
        spellcraftDc: dc,
        mayTriggerOnRead: false,
        accessAuthorized: true,
        gmDetailPt: `Spellcraft ${outcome.total} vs CD ${dc} (${validation.passed ? "sucesso" : "falha"}; sem auto 20/1).`,
      },
      rollRequests: [],
      adjudications: [],
      proposedEvents: [
        {
          eventId: `${idempotencyKey}:player`,
          idempotencyKey,
          commandId: input.commandId,
          castId: input.castId,
          spellId: "read-magic",
          audience: "player",
          kind: validation.passed ? "read-magic-glyph-identified" : "read-magic-glyph-failed",
          summaryPt,
          gameSeconds: input.clock.gameSeconds,
          contextVersion: input.contextVersion,
          hostRevision: input.hostRevision,
          slotCostDelta: 0,
          payload: {
            inscriptionId: inscription.inscriptionId,
            identified: Boolean(validation.passed),
            consumedOutcomeIds: [outcome.outcomeId],
            disarmedOrBypassed: false,
            invariants: READ_MAGIC_INVARIANTS,
          },
        },
      ],
      nextState: updatedState,
    };
  }

  // Decifração regular (pergaminho, página de grimório, inscrição de livro/arma).
  if (!inscription.decipheredSummaryPt) {
    const idempotencyKey = buildR1IdempotencyKey([
      "read-magic",
      input.castId,
      effectId,
      input.commandId,
      input.contextVersion,
      input.hostRevision,
      "missing-summary",
      inscription.inscriptionId,
    ]);
    const adjudication: R1GmAdjudicationRequest = {
      code: "missing-inscription-model",
      spellId: "read-magic",
      targetRefId: inscription.inscriptionId,
      reasonPt: "A inscrição não possui conteúdo decifrado registrado; encaminhado ao Mestre.",
      missingFields: ["inscription.decipheredSummaryPt"],
      recommendedGmGuidancePt: "Fornecer o texto ou resumo autorizado da inscrição mágica.",
      blocksAutomaticResolution: true,
    };
    return {
      contractVersion: R1_UTILITY_CONTRACT_VERSION,
      spellId: "read-magic",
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
        active: spellIsCurrentlyActive,
        remainingSeconds,
        usedPriorFamiliarity: hasPriorFamiliarity,
        deciphered: false,
        inscriptionId: inscription.inscriptionId,
        objectLabelPt: inscription.objectLabelPt,
        invariants: READ_MAGIC_INVARIANTS,
        summaryPt: "Conteúdo da inscrição aguarda descrição do Mestre.",
      },
      gmPrivateAudit: {
        castId: input.castId,
        effectId,
        inscriptionId: inscription.inscriptionId,
        inscriptionKind: inscription.kind,
        mayTriggerOnRead: false,
        accessAuthorized: true,
        gmDetailPt: adjudication.reasonPt,
      },
      rollRequests: [],
      adjudications: [adjudication],
      proposedEvents: [],
      nextState: input.activeState,
    };
  }

  const idempotencyKey = buildR1IdempotencyKey([
    "read-magic",
    input.castId,
    effectId,
    input.caster.casterId,
    input.caster.preparedOccurrenceId,
    input.commandId,
    input.contextVersion,
    input.hostRevision,
    "deciphered",
    inscription.inscriptionId,
  ]);
  const summaryPt = hasPriorFamiliarity
    ? `Inscrição "${inscription.objectLabelPt}" relida por familiaridade prévia (sem novo custo de magia).`
    : `Inscrição "${inscription.objectLabelPt}" decifrada (${requiredMinutes} min.). Não concede magia aprendida, cópia nem Anyspell.`;

  const proposedEvents: R1ProposedEvent[] = [
    {
      eventId: `${idempotencyKey}:player`,
      idempotencyKey,
      commandId: input.commandId,
      castId: input.castId,
      spellId: "read-magic",
      audience: "player",
      kind: "read-magic-inscription-deciphered",
      summaryPt,
      gameSeconds: input.clock.gameSeconds,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: 0,
      payload: {
        casterId: input.caster.casterId,
        inscriptionId: inscription.inscriptionId,
        usedPriorFamiliarity: hasPriorFamiliarity,
        recordPermanentFamiliarityForCasterOnly: !hasPriorFamiliarity,
        requiredReadingMinutes: requiredMinutes,
        invariants: READ_MAGIC_INVARIANTS,
      },
    },
    {
      eventId: `${idempotencyKey}:gm`,
      idempotencyKey: buildR1IdempotencyKey([idempotencyKey, "gm-audit"]),
      commandId: input.commandId,
      castId: input.castId,
      spellId: "read-magic",
      audience: "gm-only",
      kind: "read-magic-gm-audit",
      summaryPt: `Auditoria GM Ler Magias: "${inscription.objectLabelPt}" decifrada por ${input.caster.casterName}.`,
      gameSeconds: input.clock.gameSeconds,
      contextVersion: input.contextVersion,
      hostRevision: input.hostRevision,
      slotCostDelta: 0,
      payload: {
        inscriptionId: inscription.inscriptionId,
        kind: inscription.kind,
        usedPriorFamiliarity: hasPriorFamiliarity,
        invariants: READ_MAGIC_INVARIANTS,
      },
    },
  ];

  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "read-magic",
    castId: input.castId,
    status: "resolved",
    commandId: input.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    slotCostDelta: 0,
    newlyConsumedOutcomeIds: [],
    castFinalized: false,
    playerView: {
      active: spellIsCurrentlyActive,
      remainingSeconds,
      usedPriorFamiliarity: hasPriorFamiliarity,
      deciphered: true,
      inscriptionId: inscription.inscriptionId,
      objectLabelPt: inscription.objectLabelPt,
      requiredReadingMinutes: requiredMinutes,
      decipheredSummaryPt: inscription.decipheredSummaryPt,
      invariants: READ_MAGIC_INVARIANTS,
      summaryPt,
    },
    gmPrivateAudit: {
      castId: input.castId,
      effectId,
      inscriptionId: inscription.inscriptionId,
      inscriptionKind: inscription.kind,
      hazardKind: inscription.hazardKind ?? "none",
      mayTriggerOnRead: false,
      accessAuthorized: true,
      gmDetailPt: `Inscrição decifrada com segurança (${requiredMinutes} min.). Nenhuma magia aprendida ou privilégio Anyspell concedido.`,
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents,
    nextState: input.activeState,
  };
}

/** Cancela uma intenção/ação de Ler Magias sem custo extra de espaço de magia. */
export function cancelReadMagicAction(input: ReadMagicCancelInput): ReadMagicEvaluateResult {
  const effectId = input.activeState?.effectId ?? "none";
  const idempotencyKey = buildR1IdempotencyKey([
    "read-magic",
    input.castId,
    effectId,
    input.commandId,
    input.contextVersion,
    input.hostRevision,
    "cancelled",
  ]);
  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "read-magic",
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
      active: Boolean(
        input.activeState?.active &&
          input.clock.gameSeconds < input.activeState.expiresAtGameSeconds,
      ),
      remainingSeconds: input.activeState
        ? Math.max(0, input.activeState.expiresAtGameSeconds - input.clock.gameSeconds)
        : 0,
      usedPriorFamiliarity: false,
      deciphered: false,
      invariants: READ_MAGIC_INVARIANTS,
      summaryPt: "Ação de Ler Magias cancelada sem custo adicional.",
    },
    gmPrivateAudit: {
      castId: input.castId,
      effectId,
      mayTriggerOnRead: false,
      gmDetailPt: "Cancelamento explícito sem débito de espaço.",
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents: [
      {
        eventId: `${idempotencyKey}:player`,
        idempotencyKey,
        commandId: input.commandId,
        castId: input.castId,
        spellId: "read-magic",
        audience: "player",
        kind: "read-magic-cancelled",
        summaryPt: "Ação de Ler Magias cancelada sem custo adicional.",
        gameSeconds: input.clock.gameSeconds,
        contextVersion: input.contextVersion,
        hostRevision: input.hostRevision,
        slotCostDelta: 0,
        payload: { effectId },
      },
    ],
    nextState: input.activeState,
  };
}
