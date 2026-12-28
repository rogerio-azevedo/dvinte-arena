import type {
  DetectMagicConcentrationState,
  DetectMagicGmPrivateAudit,
  DetectMagicPlayerView,
  PurifyContaminationKind,
  PurifyFoodGmPrivateAudit,
  PurifyFoodPlayerView,
  PurifyTargetCategory,
  ReadMagicActiveState,
  ReadMagicGmPrivateAudit,
  ReadMagicHazardKind,
  ReadMagicInscriptionKind,
  ReadMagicPlayerView,
  R1BarrierSegment,
  R1GmAdjudicationRequest,
  R1RollRequestKind,
  R1ViewerRole,
} from "@/lib/rules/spells/r1-utility";
import type { DetectMagicAuraSource } from "@/lib/rules/spells/r1-utility";
import type {
  CanonicalRollResult,
  DcVisibility,
  PendingRollStatus,
  RollResolutionSource,
  RollVisibility,
} from "@/lib/rules/interactive-rolls/types";
import type { Position, Position3D, RollModifier, SaveType } from "@/lib/rules/types";

export const EXPLORATION_UTILITY_VERSION = 1 as const;

export type ExplorationUtilitySpellId =
  | "detect-magic"
  | "read-magic"
  | "purify-food-and-drink"
  | "detect-poison";

/**
 * Pedido de rolagem canônico compatível com P3 (`PendingRollRequest`), mantido localmente
 * na camada de exploração para não alterar `lib/rules/interactive-rolls/types.ts` durante R2.
 * O campo `binding` é estritamente server-only e removido da projeção do jogador.
 */
export interface ExplorationUtilityRollBinding {
  castId: string;
  spellId: ExplorationUtilitySpellId;
  r1RequestId: string;
  targetRefId: string;
  contextVersion: number;
  hostRevision: number;
  seed: number;
  locationKey: string;
  /** Em `detect-magic`, vincula ao snapshot congelado da 3ª rodada. */
  frozenRound3SnapshotId?: string;
}

export interface ExplorationUtilityPendingRoll {
  id: string;
  version: number;
  kind: R1RollRequestKind;
  subkind?: "spellcraft" | "will-object" | "spell-resistance-object";
  actorId: string;
  actorName: string;
  authorizedOwnerUserId?: string;
  authorizedController: "player" | "gm";
  dieSides: 20;
  dieCount: 1;
  bonus: number;
  modifiers: RollModifier[];
  dc?: number;
  dcVisibility: DcVisibility;
  saveType?: SaveType;
  skillId?: "spellcraft";
  title: string;
  narrative: string;
  createdAtMs: number;
  availableAtMs: number;
  deadlineAtMs: number | null;
  timeoutMs: number;
  visibility: RollVisibility;
  status: PendingRollStatus;
  resolutionSource?: RollResolutionSource;
  resolvedAtMs?: number;
  resolvedByUserId?: string;
  cancelReason?: string;
  result?: CanonicalRollResult;
  /** Server-only: removido obrigatoriamente na projeção para clientes. */
  binding?: ExplorationUtilityRollBinding;
}

export interface PersistedDetectMagicSession {
  castId: string;
  scanId: string;
  heroId: string;
  ownerUserId?: string;
  locationKey: string;
  contextVersion: number;
  hostRevision: number;
  state: DetectMagicConcentrationState;
  lastPlayerView: DetectMagicPlayerView;
  /** Server/GM-only: jamais serializado na projeção de jogador. */
  lastGmAudit?: DetectMagicGmPrivateAudit;
  invalidatedReasonPt?: string;
  updatedAt: string;
}

export interface PersistedPurifyLedger {
  ledgerId: string;
  castId: string;
  heroId: string;
  ownerUserId?: string;
  locationKey: string;
  preparedOccurrenceId: string;
  casterClassList: string;
  preparedCircle: number;
  targetId: string;
  debitedAtGameSeconds: number;
  contextVersion: number;
  hostRevision: number;
  pendingRequestIds: string[];
  consumedOutcomeIds: string[];
  spellResistanceAlreadyPassed: boolean;
  finalized: boolean;
  lastPlayerView: PurifyFoodPlayerView;
  /** Server/GM-only: jamais serializado na projeção de jogador. */
  lastGmAudit?: PurifyFoodGmPrivateAudit;
  updatedAt: string;
}

export type PurifiedSupplyScope = "scene-authorized" | "private-own-inventory";

export interface PurifiedSupplyRecord {
  targetId: string;
  locationKey: string;
  /** Escopo autoritativo para projeção por viewer: apenas recursos de cena autorizados são públicos. */
  scope: PurifiedSupplyScope;
  ownerUserId?: string;
  purifiedAtGameSeconds: number;
  outcomeKind: "purified" | "spoiled-unholy-or-significant";
  purifiedVolumeCubicFeet: number;
  remainingUntreatedCubicFeet: number;
  actorHeroId: string;
  updatedAt: string;
}

/**
 * Estado autoritativo server-side de contaminação real em suprimento próprio de um herói.
 * Jamais inferido de `bag` ou `inventoryInstances`; criado apenas por evento/efeito real do host/GM.
 */
export interface ContaminatedOwnSupplyRecord {
  targetId: string;
  ownerHeroId: string;
  ownerUserId?: string;
  contaminations: readonly PurifyContaminationKind[];
  /** Volume explícito em pés cúbicos quando distinto/sobrescrito; se ausente, usa volume reconciliado do item real. */
  volumeCubicFeet?: number;
  sourceReasonPt?: string;
  markedAtGameSeconds: number;
  updatedAt: string;
}

export interface ExplorationUtilityManualAdjudicationRecord {
  id: string;
  castId: string;
  spellId: ExplorationUtilitySpellId;
  actorHeroId: string;
  ownerUserId?: string;
  locationKey: string;
  atGameSeconds: number;
  createdAt: string;
  adjudications: R1GmAdjudicationRequest[];
  playerNoticePt: string;
}

export interface ExplorationUtilityJournalEntry {
  id: string;
  castId: string;
  spellId: ExplorationUtilitySpellId;
  actorHeroId: string;
  actorName: string;
  ownerUserId?: string;
  audience: "player" | "gm-only" | "table-public";
  kind: string;
  summaryPt: string;
  atGameSeconds: number;
  createdAt: string;
}

export interface ExplorationUtilityState {
  version: typeof EXPLORATION_UTILITY_VERSION;
  actionSeq: number;
  settledCommandKeys: string[];
  activeDetectMagicByHero: Record<string, PersistedDetectMagicSession>;
  activeReadMagicByHero: Record<string, ReadMagicActiveState>;
  /** Familiaridade pessoal permanente de Ler Magias: `(heroId -> inscriptionId[])`. */
  knownInscriptionsByHero: Record<string, string[]>;
  /** Server-only: ledgers de continuação de Purificar Alimentos (removido do DTO de jogador). */
  purifyLedgersByCastId?: Record<string, PersistedPurifyLedger>;
  /** Contaminações reais registradas autoritativamente em suprimentos próprios (isoladas por dono na projeção). */
  contaminatedOwnSuppliesByKey?: Record<string, ContaminatedOwnSupplyRecord>;
  purifiedTargetsByKey: Record<string, PurifiedSupplyRecord>;
  pendingRolls: ExplorationUtilityPendingRoll[];
  resolvedRolls: ExplorationUtilityPendingRoll[];
  manualAdjudications: ExplorationUtilityManualAdjudicationRecord[];
  journal: ExplorationUtilityJournalEntry[];
  /** Server/GM-only: último audit de Read Magic por herói. */
  lastReadMagicAuditByHero?: Record<string, ReadMagicGmPrivateAudit>;
  lastReadMagicViewByHero?: Record<string, ReadMagicPlayerView>;
}

/** Especificação autoritativa server-side de uma aura de cena em exploração. */
export interface ExplorationSceneAuraSpec {
  candidateId: string;
  accessScope:
    | "authorized-cone-visible"
    | "authorized-behind-thin-barrier"
    | "fog-unexplored"
    | "inaccessible-inventory"
    | "gm-secret-concealed";
  /** Se definido, exige que este evento narrativo tenha ocorrido para sair do escopo oculto. */
  unlockEventId?: string;
  position: Position3D;
  hasLineOfEffect: boolean;
  inLineOfSight: boolean;
  suppressedByAntimagic?: boolean;
  barriers?: readonly R1BarrierSegment[];
  authorizedLocationLabelPt: string;
  source: DetectMagicAuraSource;
}

/** Especificação autoritativa server-side de uma inscrição mágica de cena. */
export interface ExplorationSceneInscriptionSpec {
  inscriptionId: string;
  objectLabelPt: string;
  kind: ReadMagicInscriptionKind;
  hasMagicalWritingMetadata: boolean;
  /** Falso ou bloqueado por evento significa que a inscrição ainda não está acessível ao grupo. */
  accessAuthorized: boolean;
  unlockEventId?: string;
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

/** Especificação autoritativa server-side de alimento/água real presente na cena ou inventário próprio. */
export interface ExplorationSceneSupplySpec {
  targetId: string;
  labelPt: string;
  modelPresent: boolean;
  /** Origem autoritativa para projeção e audiência. */
  sourceKind?: PurifiedSupplyScope;
  ownerHeroId?: string;
  /** Quantidade real reconciliada (quando proveniente do inventário próprio). */
  quantity?: number;
  /** Estado real de contaminação: itens limpos/desconhecidos jamais são marcados como contaminados. */
  contaminationState?: "contaminated" | "clean-or-unknown";
  category: PurifyTargetCategory;
  contaminations?: readonly PurifyContaminationKind[];
  volumeCubicFeet?: number;
  volumeGallons?: number;
  divisible?: boolean;
  position?: Position | Position3D;
  distanceFeet: number;
  hasLineOfEffect: boolean;
  attendance:
    | "unattended-nonmagical"
    | "attended-willing"
    | "attended-unwilling"
    | "significant-or-magic-object";
  bearerActorId?: string;
  bearerActorName?: string;
  objectWillSaveBonus?: number;
  spellResistance?: number;
}

export interface ExplorationUtilitySceneProfile {
  chapterId: string;
  stageId: string;
  defaultCasterPosition: Position3D;
  areaHasMagicDistortion?: boolean;
  distortionNotePt?: string;
  auras: readonly ExplorationSceneAuraSpec[];
  inscriptions: readonly ExplorationSceneInscriptionSpec[];
  supplies: readonly ExplorationSceneSupplySpec[];
}

export interface ExplorationUtilityPreparedOption {
  spellId: ExplorationUtilitySpellId;
  namePt: string;
  casterClassList: string;
  castingOrigin: "prepared" | "spontaneous";
  circle: number;
  preparedEntryId: string;
  costLabelPt: string;
  eligible: boolean;
  blockedReasonPt?: string;
}

export interface ProjectedExplorationUtilityView {
  viewerRole: R1ViewerRole;
  locationKey: string | null;
  activeDetectMagic: {
    castId: string;
    scanId: string;
    stateVersion: number;
    hostRevision: number;
    active: boolean;
    studyRound: 0 | 1 | 2 | 3;
    coneFacingDeg: number;
    remainingSeconds: number;
    playerView: DetectMagicPlayerView;
    invalidatedReasonPt?: string;
  } | null;
  activeReadMagic: {
    castId: string;
    effectId: string;
    stateVersion: number;
    active: boolean;
    remainingSeconds: number;
    lastPlayerView?: ReadMagicPlayerView;
  } | null;
  knownInscriptionIds: string[];
  readableInscriptions: Array<{
    inscriptionId: string;
    objectLabelPt: string;
    source: "scene" | "own-inventory";
    requiresExplicitInteraction: boolean;
    alreadyFamiliar: boolean;
  }>;
  purifyTargets: Array<{
    targetId: string;
    labelPt: string;
    source: "scene" | "own-inventory";
    category: PurifyTargetCategory;
    contaminationState: "contaminated" | "clean-or-unknown";
    modelPresent: boolean;
    quantity?: number;
    volumeCubicFeet?: number;
    purified: boolean;
    partiallyPurified: boolean;
    remainingUntreatedCubicFeet?: number;
    spoiled: boolean;
  }>;
  pendingRolls: ExplorationUtilityPendingRoll[];
  resolvedRolls: ExplorationUtilityPendingRoll[];
  manualAdjudications: Array<{
    id: string;
    spellId: ExplorationUtilitySpellId;
    atGameSeconds: number;
    playerNoticePt: string;
    codes: string[];
  }>;
  journal: ExplorationUtilityJournalEntry[];
  /** Presente APENAS quando `viewerRole === "gm"`. Nunca populado para jogadores. */
  gmPrivate?: {
    detectMagicAudit?: DetectMagicGmPrivateAudit;
    readMagicAudit?: ReadMagicGmPrivateAudit;
    purifyAudits: Record<string, PurifyFoodGmPrivateAudit>;
  };
}
