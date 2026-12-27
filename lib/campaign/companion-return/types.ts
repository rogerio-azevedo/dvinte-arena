import type { AnimalCompanionRecord, AnimalCompanionTrickId } from "@/lib/rules/companions";
import type {
  ClericResurrectionEvaluationResult,
  CompanionDeathPenaltyResult,
  DeathMetadataRecord,
  LegacyDeathAssessment,
  MaterialConsumptionStep,
  P5ResurrectionSpellId,
} from "@/lib/rules/spells/p5-resurrection";
import type { CampaignSaveV1 } from "../types";

export const STORY_COMPANION_RETURN_SCHEMA_VERSION = 1 as const;
export const DRUID_REPLACEMENT_RITUAL_SECONDS = 24 * 60 * 60; // 86.400s (24h ininterruptas SRD 3.5)
export const GENTLE_REPOSE_TEMPLE_CL = 3 as const;
export const GENTLE_REPOSE_TEMPLE_COST_CP = 6_000 as const; // 3 × 20 PO = 60 PO

export interface CoopResurrectionConsentRecord {
  companionId: string;
  spellId: P5ResurrectionSpellId;
  grantedByUserId: string;
  grantedAtIso: string;
  saveRevision: number;
}

export interface CoopClockAdvanceReadinessRecord {
  actionKind: "druid-ritual-24h" | "temple-travel";
  companionId: string;
  readyUserIds: string[];
  proposedAtIso: string;
  saveRevision: number;
}

/**
 * Estado isolado de retorno de companheiros mortos (sidecar puro para esta fatia).
 * Na etapa de integração futura, `deathMetadataByCompanionId` acopla diretamente a
 * `CompanionVitals` / `CampaignSaveV1` sem quebrar saves legados.
 */
export interface StoryCompanionReturnState {
  schemaVersion: typeof STORY_COMPANION_RETURN_SCHEMA_VERSION;
  deathMetadataByCompanionId: Record<string, DeathMetadataRecord>;
  coopResurrectionConsents: Record<string, CoopResurrectionConsentRecord>;
  coopClockReadiness?: CoopClockAdvanceReadinessRecord;
}

export function createInitialStoryCompanionReturnState(): StoryCompanionReturnState {
  return {
    schemaVersion: STORY_COMPANION_RETURN_SCHEMA_VERSION,
    deathMetadataByCompanionId: {},
    coopResurrectionConsents: {},
  };
}

export interface StoryTempleSanctuarySpec {
  chapterId: string;
  accessible: boolean;
  sanctuaryId?: string;
  sanctuaryNamePt?: string;
  npcClericNamePt?: string;
  npcCasterLevel: number;
  maxServiceSpellCircle: 0 | 2 | 5 | 7;
  /** Tempo total de ida e volta em segundos no `journeyClock` (somado ANTES do teste de prazo 1 dia/NC). */
  roundTripTravelSeconds: number;
  roundTripTravelLabelPt: string;
  canSupplyDiamondsForGold: boolean;
  canSellPhysicalDiamonds: boolean;
  /** Serviços auxiliares locais (ex.: Irmã Celina no Cap. 4 com Repouso Tranquilo). */
  localLowCircleService?: {
    npcNamePt: string;
    casterLevel: number;
    maxCircle: 2;
    travelSeconds: number;
    travelLabelPt: string;
  };
  narrativeNotePt: string;
  blockedReasonPt?: string;
}

export interface StoryTempleServiceOption {
  serviceKind: "raise-dead" | "gentle-repose";
  labelPt: string;
  npcNamePt: string;
  sanctuaryNamePt: string;
  npcCasterLevel: number;
  travelSeconds: number;
  castingTimeSeconds: number;
  totalClockDeltaSeconds: number;
  serviceFeeCp: number;
  materialCostCp: number;
  totalGoldOnlyCostCp: number;
  /** Se o grupo já possui diamantes físicos suficientes, paga apenas o honorário + entrega diamantes. */
  canPayWithOwnDiamonds: boolean;
  ownDiamondConsumptions: MaterialConsumptionStep[];
  canPayAllInGold: boolean;
  availablePartyGoldCp: number;
  shortfallGoldOnlyCp: number;
  eligible: boolean;
  blocks: Array<{ code: string; messagePt: string }>;
  penaltyPreview: CompanionDeathPenaltyResult | null;
}

export interface StoryTempleEvaluationResult {
  chapterId: string;
  sanctuary: StoryTempleSanctuarySpec;
  eligible: boolean;
  services: StoryTempleServiceOption[];
  canBuyPhysicalDiamonds: boolean;
  diamondPurchaseBlockedReasonPt?: string;
  blocks: Array<{ code: string; messagePt: string }>;
}

export interface DruidReplacementSpeciesOption {
  speciesId: string;
  labelPt: string;
  sourcePt: string;
  effectiveDruidLevel: number;
  totalHd: number;
  maxHp: number;
  ac: number;
  bab: number;
  maxBaseTricks: number;
  maxBonusTricks: number;
  miniId: string;
}

export interface DruidReplacementRitualEvaluationResult {
  eligible: boolean;
  ownerHeroId: string;
  ownerHeroName: string;
  druidLevel: number;
  rangerCompanionContribution: number;
  ritualDurationSeconds: number;
  ritualDurationLabelPt: string;
  grantsFreeRest: false;
  resetsSlotsOrHp: false;
  eligibleSpecies: DruidReplacementSpeciesOption[];
  expiringEffectsPreviewPt: string[];
  blocks: Array<{ code: string; messagePt: string }>;
  /** Aviso explícito caso o morto ainda tenha metadados legados não validados (D4). */
  legacyNoticePt?: string;
}

export interface DruidReplacementRitualInput {
  companionId: string;
  ownerHeroId: string;
  newSpeciesId: string;
  newName: string;
  knownTricks: AnimalCompanionTrickId[];
  bonusTricks: AnimalCompanionTrickId[];
  /** Confirmação obrigatória de que se trata de um NOVO animal, sem ressuscitar o morto. */
  confirmedSeparateNewAnimal: boolean;
  /** Obrigatória caso o jogador digite o mesmo nome do companheiro falecido. */
  confirmedDuplicateNameIsNewAnimal?: boolean;
  /** Se preenchido, simula interrupção da cerimônia após N segundos (sem criar animal). */
  interruptedAfterSeconds?: number;
  ledgerKey: string;
}

export interface StoryDeadCompanionClericCandidate {
  casterHeroId: string;
  casterHeroName: string;
  clericCasterLevel: number;
  raiseDead: ClericResurrectionEvaluationResult;
  resurrection: ClericResurrectionEvaluationResult;
  trueResurrection?: ClericResurrectionEvaluationResult;
}

export interface StoryDeadCompanionEvaluation {
  companion: AnimalCompanionRecord;
  ownerHeroId: string;
  ownerHeroName: string;
  deathMetadata: DeathMetadataRecord | null;
  legacyAssessment: LegacyDeathAssessment;
  elapsedSinceDeathSeconds: number | null;
  elapsedSinceDeathLabelPt: string;
  bodyStateLabelPt: string;
  deathCauseLabelPt: string;
  alreadyReplacedByCompanionId?: string;
  alreadyReplacedByName?: string;
  restDoesNotResurrectNoticePt: string;
  clericCandidates: StoryDeadCompanionClericCandidate[];
  temple: StoryTempleEvaluationResult;
  druidRitual: DruidReplacementRitualEvaluationResult;
  anyRouteCurrentlyEligible: boolean;
  primaryCtaLabelPt: string;
  cardStatusSummaryPt: string;
}

export interface StoryCompanionReturnCoopOptions {
  actingUserId: string;
  /** IDs de usuários atualmente online (além do ator) que precisam confirmar avanços longos no relógio. */
  onlineOtherUserIds?: readonly string[];
  /** IDs de jogadores que autorizaram explicitamente o débito do seu `goldCp`/diamantes. */
  authorizedPayerUserIds?: readonly string[];
}

export interface StoryCompanionReturnExecutionResult {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  summaryPt: string;
  ledgerKey: string;
  replayed: boolean;
  createdCompanion?: AnimalCompanionRecord;
  revivedCompanion?: AnimalCompanionRecord;
}

export interface StoryCompanionReturnIntegrationManifest {
  readonly status: "isolated-pure-and-ui-slice";
  readonly sharedFilesUntouched: readonly string[];
  readonly integrationPoints: readonly {
    targetFile: string;
    role: string;
    dependsOn: string;
  }[];
}
