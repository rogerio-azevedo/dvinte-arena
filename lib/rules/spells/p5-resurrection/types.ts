import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { AnimalCompanionRecord, ComputedAnimalCompanionSheet } from "@/lib/rules/companions";
import type { CharacterBuild, Combatant, HeroVitals } from "@/lib/rules/types";

export const P5_RESURRECTION_SRD_COMMIT = "c7f30a0ce11a579f75456746f278a4c75f67b4c1" as const;
export const P5_RESURRECTION_CONTRACT_VERSION = "p5-resurrection-pure-v1" as const;

export const P5_RESURRECTION_INTEGRATION_STATUS = {
  contractVersion: P5_RESURRECTION_CONTRACT_VERSION,
  srdCommit: P5_RESURRECTION_SRD_COMMIT,
  runtimeRegistered: false,
  catalogPromoted: false,
  sharedEngineTouched: false,
} as const;

export type P5ResurrectionSpellId = "raise-dead" | "resurrection" | "true-resurrection";
export type P5BoundarySpellId = "gentle-repose" | "reincarnate";

export type DeathCause =
  | "hp-damage"
  | "death-effect"
  | "disintegrate"
  | "turned-undead"
  | "old-age"
  | "unknown";

export type CorpseBodyState = "whole" | "partial" | "destroyed" | "left-behind";

export type LegacyDeathField = "deathAtElapsedSeconds" | "deathCause" | "bodyState";

export type LegacyDeathValidationStatus =
  | "tracked"
  | "unverified-legacy"
  | "validated-legacy";

export interface LegacyDeathValidationStamp {
  validatedAtIso: string;
  validatedBy: "owner" | "gm";
  validatedByUserId?: string;
  notePt?: string;
}

/**
 * Metadados autoritativos de morte e retorno de um companheiro (ou herói)
 * ancorados exclusivamente no relógio de jogo (`elapsedSeconds`), jamais em tempo de parede.
 * Mantido como extensão pura compatível com `CompanionVitals` / `HeroVitals` sem editar `lib/rules/types.ts` nesta fatia.
 */
export interface DeathMetadataRecord {
  /** Instante exato da morte em segundos no relógio de jogo (`journeyClock.elapsedSeconds`). */
  deathAtElapsedSeconds?: number;
  /** Causa mecânica da morte (obrigatória para distinguir elegibilidade entre Reviver os Mortos e Ressurreição). */
  deathCause?: DeathCause;
  /** Condição física do corpo/restos mortais (obrigatória para corpo inteiro vs porção vs destruído). */
  bodyState?: CorpseBodyState;
  /** Instante até o qual *Gentle Repose* pausou a decomposição (gancho futuro P6/P5-B). */
  gentleReposeUntilElapsedSeconds?: number;
  /** Segundos efetivos já descontados por *Gentle Repose* antes da consulta. */
  gentleReposePausedSeconds?: number;
  /** Selo explícito quando metadados de uma morte legada foram confirmados manualmente (Decisão D4). */
  legacyValidation?: LegacyDeathValidationStamp;
  /** Penalidade permanente de DVs perdidos por morte em Companheiro Animal (irreparável por Restauração). */
  deathLostHd?: number;
  /** Penalidade permanente de CON perdida por morte em Companheiro Animal (irreparável por Restauração). */
  deathLostCon?: number;
  /** Preenchido no companheiro falecido quando substituído pelo ritual de 24h do Druida (Pilar 2). */
  replacedByCompanionId?: string;
  /** Preenchido no novo companheiro vinculado pelo ritual de 24h, apontando ao antecessor arquivado. */
  replacesCompanionId?: string;
}

export interface LegacyDeathAssessment {
  status: LegacyDeathValidationStatus;
  missingFields: LegacyDeathField[];
  requiresExplicitValidation: boolean;
  summaryPt: string;
}

export interface LegacyDeathValidationInput {
  deathAtElapsedSeconds: number;
  deathCause: Exclude<DeathCause, "unknown">;
  bodyState: CorpseBodyState;
  currentElapsedSeconds: number;
  validatedBy: "owner" | "gm";
  validatedByUserId?: string;
  /** Obrigatório `true`: impede validação implícita ou silenciosa de saves reais (Decisão D4). */
  explicitUserConfirmed: boolean;
  notePt?: string;
  nowIso?: string;
}

export interface P5ResurrectionSpellSpec {
  id: P5ResurrectionSpellId;
  namePt: string;
  nameEn: string;
  srdFile: string;
  srdAnchor: string;
  clericCircle: 5 | 7 | 9;
  minCasterLevel: 9 | 13 | 17;
  minWisdom: 15 | 17 | 19;
  castingTimeSeconds: 60 | 600;
  castingTimeLabelPt: string;
  diamondCostGp: 5_000 | 10_000 | 25_000;
  diamondCostCp: 500_000 | 1_000_000 | 2_500_000;
  requiresHolyWater: boolean;
  /** Tempo máximo desde a morte por nível de conjurador, em segundos de jogo. */
  maxDeadSecondsPerCl: number;
  maxDeadLabelPt: string;
  bodyRequirement: "whole" | "partial" | "none";
  allowsDeathEffect: boolean;
  allowsDestroyedUndead: boolean;
  allowsElementalAndOutsider: boolean;
  allowsConstructOrActiveUndead: false;
  allowsOldAge: false;
  allowsSpontaneousCureConversion: false;
  imposesPermanentPenalty: boolean;
  hpOnReturnMode: "equal-to-hd" | "full";
  losesHalfPreparedSpellsForCasters: boolean;
  curesNormalPoisonAndDisease: boolean;
  /** Preço mínimo SRD do pergaminho divino (base + diamantes), em peças de cobre. */
  canonicalScrollMinPriceCp: number;
  /** Honorário de serviço de templo SRD no NC mínimo (CL × círculo × 10 PO), em peças de cobre. */
  templeServiceFeeMinClCp: number;
}

export interface P5BoundarySpellSpec {
  id: P5BoundarySpellId;
  namePt: string;
  nameEn: string;
  lists: Record<string, number>;
  castingTimeLabelPt: string;
  materialCostGp: number;
  handling: "adjudication-only" | "preservation-hook";
  reasonPt: string;
}

export interface CanonicalDiamondCatalogItem {
  itemId: string;
  namePt: string;
  nameEn: string;
  category: "diamond" | "diamond-dust";
  /** Somente `"diamond"` é aceito para *Reviver os Mortos* / *Ressurreição* (SRD distingue pó de diamante de diamantes). */
  eligibleForResurrection: boolean;
  priceCp: number;
  valueGp: number;
  tradeGood: true;
  consumable: true;
  summaryPt: string;
}

export type ResurrectionBlockCode =
  | "out-of-combat-blocked"
  | "target-not-dead"
  | "legacy-death-metadata-unverified"
  | "caster-incapacitated"
  | "caster-lacks-class-access"
  | "caster-insufficient-level"
  | "caster-insufficient-wisdom"
  | "spell-not-prepared-or-scroll"
  | "spontaneous-cure-conversion-forbidden"
  | "missing-physical-diamonds"
  | "missing-holy-water"
  | "scroll-missing-material-integrity"
  | "time-limit-exceeded"
  | "body-not-whole"
  | "body-destroyed"
  | "body-left-behind"
  | "cause-death-effect"
  | "cause-turned-undead"
  | "cause-old-age"
  | "cause-unknown"
  | "creature-type-ineligible"
  | "soul-unwilling"
  | "con-too-low-for-penalty"
  | "owner-already-has-active-companion"
  | "ownership-denied"
  | "owner-consent-required";

export interface ResurrectionBlockReason {
  code: ResurrectionBlockCode;
  messagePt: string;
}

export interface MaterialDiamondUnit {
  ownerHeroId: string;
  instanceId: string;
  itemId: string;
  labelPt: string;
  availableUnits: number;
  unitValueCp: number;
  totalValueCp: number;
}

export interface MaterialConsumptionStep {
  ownerHeroId: string;
  instanceId?: string;
  itemId: string;
  labelPt: string;
  kind: "diamond" | "holy-water" | "scroll";
  unitsConsumed: number;
  valueCpConsumed: number;
}

export interface DivineScrollOption {
  ownerHeroId: string;
  instanceId: string;
  itemId: string;
  labelPt: string;
  spellId: P5ResurrectionSpellId;
  scrollCasterLevel: number;
  charges: number;
  /** `true` quando o preço registrado cobre o componente material SRD (guarda contra pergaminho subprecificado). */
  materialPriceVerified: boolean;
  casterLevelCheckDc: number | null;
}

export interface MaterialComponentCheckResult {
  spellId: P5ResurrectionSpellId;
  requiredDiamondCp: number;
  availableDiamondCp: number;
  shortfallDiamondCp: number;
  hasSufficientDiamonds: boolean;
  diamondUnits: MaterialDiamondUnit[];
  plannedDiamondConsumptions: MaterialConsumptionStep[];
  requiresHolyWater: boolean;
  hasHolyWater: boolean;
  plannedHolyWaterConsumption: MaterialConsumptionStep | null;
}

export interface PreparedResurrectionOption {
  entryId: string;
  spellId: P5ResurrectionSpellId;
  progressionId: string;
  circle: number;
  domainRestricted: boolean;
  labelPt: string;
}

export interface CompanionDeathPenaltyResult {
  survivable: boolean;
  blockReason?: ResurrectionBlockReason;
  baseTotalHd: number;
  previousDeathLostHd: number;
  previousDeathLostCon: number;
  deltaLostHd: number;
  deltaLostCon: number;
  nextDeathLostHd: number;
  nextDeathLostCon: number;
  effectiveTotalHdBefore: number;
  effectiveTotalHdAfter: number;
  effectiveConBefore: number;
  effectiveConAfter: number;
  previousMaxHp: number;
  nextMaxHp: number;
  hpOnReturn: number;
  nextBab: number;
  nextSaves: { fort: number; ref: number; will: number };
  nextPoisonSaveDc: number | null;
  nextMaxFeats: number;
  nextSkillPointsBudget: number;
  restorationImmutable: true;
  summaryPt: string;
}

export interface HeroDeathPenaltyResult {
  survivable: boolean;
  blockReason?: ResurrectionBlockReason;
  previousLevel: number;
  previousDeathLostLevels: number;
  previousDeathLostCon: number;
  deltaLostLevels: number;
  deltaLostCon: number;
  nextDeathLostLevels: number;
  nextDeathLostCon: number;
  effectiveLevelBefore: number;
  effectiveLevelAfter: number;
  effectiveConBefore: number;
  effectiveConAfter: number;
  estimatedMaxHpLoss: number;
  nextMaxHp: number;
  hpOnReturn: number;
  attackAndSavePenaltyFromLostLevels: number;
  lostPreparedEntryIds: string[];
  lostSpontaneousSlotsByCircle: Record<string, number>;
  restorationImmutable: true;
  summaryPt: string;
}

export interface ResurrectionDeadlineSummary {
  evaluated: boolean;
  elapsedSinceDeathSeconds: number | null;
  effectiveAgeSeconds: number | null;
  maxAllowedSeconds: number | null;
  withinLimit: boolean;
  remainingSeconds: number | null;
  summaryPt: string;
}

export interface ClericResurrectionEvaluationInput {
  spellId: P5ResurrectionSpellId;
  casterBuild: CharacterBuild;
  casterVitals?: HeroVitals | null;
  /** Outros heróis cujos diamantes/água benta podem ser entregues voluntariamente na cena (default: apenas o conjurador). */
  componentDonorBuilds?: readonly CharacterBuild[];
  targetKind: "animal-companion";
  targetCompanion: AnimalCompanionRecord;
  targetOwnerBuild: CharacterBuild;
  targetDeathMetadata?: DeathMetadataRecord | null;
  /** Se o dono do companheiro já vinculou outro companheiro ativo. */
  ownerHasOtherActiveCompanion: boolean;
  currentElapsedSeconds: number;
  outOfCombatAllowed: boolean;
  outOfCombatBlockReasonPt?: string;
  /** Alma disposta (padrão `true` para companheiro leal; pode ser `false` em adjudicação). */
  soulWilling?: boolean;
  /** Em Co-op, controla ownership do conjurador e exigência de consentimento do dono do companheiro. */
  coopContext?: {
    actingUserId: string;
    ownerConsentGranted: boolean;
  };
  /** Se o chamador tentou acionar conversão espontânea de cura (sempre rejeitado por SRD). */
  attemptedSpontaneousCureConversion?: boolean;
  /** Se `true`, aceita apenas pergaminhos cujo preço/origem valide o componente material embutido. */
  strictScrollMaterialIntegrity?: boolean;
  /** Escolha explícita de fonte para o planejamento final. */
  selectedSource?:
    | { kind: "prepared"; preparedEntryId: string }
    | { kind: "scroll"; instanceId: string; ownerHeroId: string };
}

export interface ClericResurrectionEvaluationResult {
  spellId: P5ResurrectionSpellId;
  spec: P5ResurrectionSpellSpec;
  eligible: boolean;
  blocks: ResurrectionBlockReason[];
  legacyAssessment: LegacyDeathAssessment;
  casterSummary: {
    heroId: string;
    heroName: string;
    clericCasterLevel: number;
    effectiveWisdom: number;
    hasClericClassAccess: boolean;
    preparedOptions: PreparedResurrectionOption[];
    scrollOptions: DivineScrollOption[];
  };
  componentCheck: MaterialComponentCheckResult;
  deadline: ResurrectionDeadlineSummary;
  penaltyPreview: CompanionDeathPenaltyResult | null;
  castingTimeSeconds: number;
  requiresCoopOwnerConsent: boolean;
  availableSources: Array<
    | { kind: "prepared"; option: PreparedResurrectionOption; ready: boolean }
    | { kind: "scroll"; option: DivineScrollOption; ready: boolean }
  >;
}

export interface ClericResurrectionExecutionPlan {
  spellId: P5ResurrectionSpellId;
  spec: P5ResurrectionSpellSpec;
  casterHeroId: string;
  casterHeroName: string;
  casterLevelUsed: number;
  source:
    | { kind: "prepared"; preparedEntryId: string; circle: number; progressionId: string }
    | { kind: "scroll"; instanceId: string; ownerHeroId: string; scrollCasterLevel: number };
  targetCompanionId: string;
  targetCompanionName: string;
  castingTimeSeconds: number;
  materialConsumptions: MaterialConsumptionStep[];
  penalty: CompanionDeathPenaltyResult;
  /** Novo estado de vitais e metadados após concluir a conjuração. */
  nextCompanionHp: number;
  nextCompanionMaxHp: number;
  nextDeathLostHd: number;
  nextDeathLostCon: number;
  cleansedNormalPoisonAndDisease: boolean;
  summaryPt: string;
}

export interface ResurrectionAdapterContract {
  readonly contractVersion: typeof P5_RESURRECTION_CONTRACT_VERSION;
  readonly supportedSpells: readonly P5ResurrectionSpellId[];
  readonly requiresPhysicalDiamonds: true;
  readonly requiresExplicitLegacyValidation: true;
  readonly forbidsSpontaneousCureConversion: true;
  readonly forbidsFreeRestResurrection: true;
  readonly targetSurfaces: readonly ("story-solo" | "story-coop" | "mesa-gm-future")[];
  readonly forbiddenSurfaces: readonly ("arena-combat")[];
  readonly applyCompanionPenaltiesToSheet: (
    sheet: ComputedAnimalCompanionSheet,
    deathLostHd: number,
    deathLostCon: number,
  ) => CompanionDeathPenaltyResult;
  readonly applyCompanionPenaltiesToCombatant: (
    combatant: Combatant,
    penalty: CompanionDeathPenaltyResult,
  ) => Combatant;
  readonly consumeMaterialsFromBuild: (
    build: CharacterBuild,
    consumptions: readonly MaterialConsumptionStep[],
  ) => CharacterBuild;
  readonly listDiamondItemsInInventory: (
    instances: readonly InventoryItemInstance[] | undefined,
    ownerHeroId: string,
  ) => MaterialDiamondUnit[];
}
