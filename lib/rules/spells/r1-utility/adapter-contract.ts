import {
  resolveCreateWater,
  type CreateWaterInput,
  type CreateWaterResult,
} from "./create-water";
import {
  advanceDetectMagicScan,
  cancelDetectMagicScan,
  startDetectMagicScan,
  type DetectMagicAdvanceInput,
  type DetectMagicCancelInput,
  type DetectMagicConcentrationState,
  type DetectMagicResult,
  type DetectMagicStartInput,
} from "./detect-magic";
import {
  resolveDetectPoison,
  type DetectPoisonInput,
  type DetectPoisonResult,
} from "./detect-poison";
import {
  cancelPurifyFoodAndDrink,
  resolvePurifyFoodAndDrink,
  type PurifyFoodCancelInput,
  type PurifyFoodInput,
  type PurifyFoodResult,
} from "./purify-food-and-drink";
import {
  cancelReadMagicAction,
  evaluateReadMagicInscription,
  startReadMagicEffect,
  type ReadMagicCancelInput,
  type ReadMagicEvaluateInput,
  type ReadMagicEvaluateResult,
  type ReadMagicStartInput,
  type ReadMagicStartResult,
} from "./read-magic";
import {
  R1_UTILITY_CONTRACT_VERSION,
  type R1AuthoritativeClock,
  type R1AuthoritativeRollOutcome,
  type R1AuthoritativeSlotDebitLedger,
  type R1GmAdjudicationRequest,
  type R1HostConfirmedCastOrigin,
  type R1ProposedEvent,
  type R1RollRequest,
  type R1ViewerRole,
} from "./types";

/**
 * Estado explícito de governança desta fatia R1:
 * os módulos puros existem e são testáveis isoladamente, mas NÃO estão registrados
 * no motor de runtime nem promovidos no compêndio até a conclusão dos gates P2/P3/Jornada.
 */
export const R1_INTEGRATION_STATUS = {
  contractVersion: R1_UTILITY_CONTRACT_VERSION,
  runtimeRegistered: false as const,
  catalogPromoted: false as const,
  requiresAuthoritativeRng: true as const,
  requiresServerSealedProjection: true as const,
  requiresServerSealedRollOutcomes: true as const,
  requiresServerSealedSlotLedgerForContinuation: true as const,
  persistsStateDirectly: false as const,
  blockedByGates: [
    "P2-interactive-saves-and-rolls-review",
    "P3-complementary-rolls-bridge",
    "Journey-authoritative-clock-and-prep-sync",
    "GM-tabletop-projection-and-exploration-wiring",
  ] as const,
} as const;

export type R1UtilityAdapterCommand =
  | { kind: "detect-magic:start"; input: DetectMagicStartInput }
  | {
      kind: "detect-magic:advance";
      state: DetectMagicConcentrationState;
      input: DetectMagicAdvanceInput;
    }
  | {
      kind: "detect-magic:cancel";
      state: DetectMagicConcentrationState;
      input: DetectMagicCancelInput;
    }
  | { kind: "read-magic:start"; input: ReadMagicStartInput }
  | { kind: "read-magic:evaluate"; input: ReadMagicEvaluateInput }
  | { kind: "read-magic:cancel"; input: ReadMagicCancelInput }
  | { kind: "purify-food-and-drink:resolve"; input: PurifyFoodInput }
  | { kind: "purify-food-and-drink:cancel"; input: PurifyFoodCancelInput }
  | { kind: "detect-poison:resolve"; input: DetectPoisonInput }
  | { kind: "create-water:resolve"; input: CreateWaterInput };

export type R1UtilityAdapterProposal =
  | DetectMagicResult
  | ReadMagicStartResult
  | ReadMagicEvaluateResult
  | PurifyFoodResult
  | DetectPoisonResult
  | CreateWaterResult;

/**
 * Portas futuras que o integrador real implementará APÓS os gates P2, P3 e Jornada.
 * Declaradas apenas como contratos de tipos (sem estado, sem I/O, sem acoplamento a stores/DB).
 */
export interface R1JourneyClockPort {
  readAuthoritativeClock(sessionOrSaveId: string): R1AuthoritativeClock;
}

export interface R1ProjectionSanitizerPort<TRawHostState> {
  /**
   * Constrói exclusivamente comandos com fatias seladas pelo servidor
   * (`createServerAuthorizedDetectMagicSlice`, `createServerAuthorizedInscription`,
   * `createServerAuthorizedPoisonTarget`) e confirmações seladas (`createHostConfirmedCastOrigin`),
   * respeitando Cloud of War (`lib/campaign/vision.ts`), projeção GM
   * (`lib/game/gm-campaign/projection.ts`) e exploração (`lib/campaign/exploration/`).
   */
  buildAuthorizedCommand(
    rawHostState: TRawHostState,
    viewerRole: R1ViewerRole,
    actorId: string,
  ): R1UtilityAdapterCommand;
}

export interface R1AuthoritativeRollBridgePort {
  /** Enfileira pedidos de rolagem no pipeline autoritativo (P3 / `interactive-rolls`). */
  enqueueRollRequests(requests: readonly R1RollRequest[]): Promise<void>;
  /** Recupera resultados selados pelo servidor via `createAuthoritativeRollOutcome`. */
  readValidatedOutcomes(requestIds: readonly string[]): Promise<readonly R1AuthoritativeRollOutcome[]>;
}

export interface R1HostSlotLedgerPort {
  /** Emite/atualiza o ledger selado (`createAuthoritativeSlotDebitLedger`) sob CAS no banco/sessão. */
  readCastLedger(castId: string): Promise<R1AuthoritativeSlotDebitLedger | null>;
  confirmCastOrigin(
    casterId: string,
    preparedOccurrenceId: string,
  ): Promise<R1HostConfirmedCastOrigin | null>;
}

export interface R1HostEventSinkPort {
  /**
   * Consumidor futuro legitima revisão/CAS, debita exatamente `slotCostDelta` (0 ou 1)
   * na ocorrência preparada, marca `newlyConsumedOutcomeIds` como consumidos (uso único),
   * finaliza o ledger quando `castFinalized === true`, aplica eventos por audiência
   * (`player` vs `gm-only`) e encaminha `adjudications` para fila auditada do Mestre.
   */
  applyValidatedProposal(params: {
    idempotencyKey: string;
    castId: string;
    expectedRevision: number;
    slotCostDelta: 0 | 1;
    newlyConsumedOutcomeIds: readonly string[];
    castFinalized: boolean;
    proposedEvents: readonly R1ProposedEvent[];
    adjudications: readonly R1GmAdjudicationRequest[];
  }): Promise<{ applied: boolean; duplicateReplay: boolean }>;
}

export interface R1PureUtilityAdapter {
  readonly status: typeof R1_INTEGRATION_STATUS;
  evaluate(command: R1UtilityAdapterCommand): R1UtilityAdapterProposal;
}

/**
 * Despachante puro de propostas R1: recebe contexto selado/autorizado
 * e devolve proposta tipada, idempotente e livre de efeitos colaterais.
 * Jamais persiste estado, jamais altera ficha/slot diretamente e jamais gera RNG.
 */
export function dispatchR1UtilityProposal(
  command: R1UtilityAdapterCommand,
): R1UtilityAdapterProposal {
  switch (command.kind) {
    case "detect-magic:start":
      return startDetectMagicScan(command.input);
    case "detect-magic:advance":
      return advanceDetectMagicScan(command.state, command.input);
    case "detect-magic:cancel":
      return cancelDetectMagicScan(command.state, command.input);
    case "read-magic:start":
      return startReadMagicEffect(command.input);
    case "read-magic:evaluate":
      return evaluateReadMagicInscription(command.input);
    case "read-magic:cancel":
      return cancelReadMagicAction(command.input);
    case "purify-food-and-drink:resolve":
      return resolvePurifyFoodAndDrink(command.input);
    case "purify-food-and-drink:cancel":
      return cancelPurifyFoodAndDrink(command.input);
    case "detect-poison:resolve":
      return resolveDetectPoison(command.input);
    case "create-water:resolve":
      return resolveCreateWater(command.input);
  }
}

export function createR1PureUtilityAdapter(): R1PureUtilityAdapter {
  return {
    status: R1_INTEGRATION_STATUS,
    evaluate: dispatchR1UtilityProposal,
  };
}
