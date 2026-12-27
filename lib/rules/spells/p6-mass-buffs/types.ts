import type { SupportLevel } from "@/lib/data/compendium/schema";
import type {
  Ability,
  ActiveEffect,
  ActiveEffectBonusType,
  ActiveEffectDurationKind,
  CombatEvent,
  CombatRuleVersion,
  Combatant,
  Condition,
  Position,
  SaveType,
} from "../../types";
import type { DurationMetamagic, DurationMetamagicFeat } from "../metamagic";
import type { SpellRangeSpec } from "../runtime-contract";

export const P6_MASS_BUFFS_CONTRACT_VERSION = "p6-mass-buffs-v1" as const;

export const P6_SRD_PINNED_COMMIT = "c7f30a0ce11a579f75456746f278a4c75f67b4c1" as const;

/** Família A: 6 magias em massa de atributo (+4 melhoria, 6º círculo, Curto, 1/NC, <= 30 pés). */
export const P6_MASS_ABILITY_BUFF_IDS = [
  "bears-endurance-mass",
  "bulls-strength-mass",
  "cats-grace-mass",
  "eagles-splendor-mass",
  "foxs-cunning-mass",
  "owls-wisdom-mass",
] as const;

/** Família B: par simétrico moral/penalidade com contra-mágica e dissipação mútua. */
export const P6_MORALE_PAIR_IDS = [
  "good-hope",
  "crushing-despair",
] as const;

/** Família C: buffs de moral/PV temporários de toque (Heroísmo Maior e Virtude). */
export const P6_TOUCH_TEMP_HP_BUFF_IDS = [
  "heroism-greater",
  "virtue",
] as const;

/** Família D: Fúria (magia de grupo com concentração + 1 rod/NC, moral em FOR/CON/Vont e −2 CA). */
export const P6_RAGE_SPELL_IDS = ["rage"] as const;

/** Todos os 11 IDs realmente inéditos do lote P6-BUFFS (auditados contra main cc23cc42). */
export const P6_MASS_BUFF_SPELL_IDS = [
  ...P6_MASS_ABILITY_BUFF_IDS,
  ...P6_MORALE_PAIR_IDS,
  ...P6_TOUCH_TEMP_HP_BUFF_IDS,
  ...P6_RAGE_SPELL_IDS,
] as const;

/**
 * 10 IDs P6-BUFFS integrados ao runtime compartilhado (compatíveis com o motor atual).
 * `rage` (Concentração + 1 rod/NC, D) permanece estritamente em `reference` até existir ação
 * dedicada de manutenção de concentração e dispensa `(D)` no motor/ActionBar.
 */
export const P6_BUFFS_RUNTIME_SPELL_IDS = [
  ...P6_MASS_ABILITY_BUFF_IDS,
  ...P6_MORALE_PAIR_IDS,
  ...P6_TOUCH_TEMP_HP_BUFF_IDS,
] as const;

export type P6BuffsRuntimeSpellId = (typeof P6_BUFFS_RUNTIME_SPELL_IDS)[number];

/** IDs da lista priorizada excluídos por já estarem funcionais no motor em cc23cc42. */
export const P6_EXCLUDED_ALREADY_FUNCTIONAL_IDS = ["aid"] as const;

export type P6MassAbilityBuffId = (typeof P6_MASS_ABILITY_BUFF_IDS)[number];
export type P6MoralePairId = (typeof P6_MORALE_PAIR_IDS)[number];
export type P6TouchTempHpBuffId = (typeof P6_TOUCH_TEMP_HP_BUFF_IDS)[number];
export type P6RageSpellId = (typeof P6_RAGE_SPELL_IDS)[number];
export type P6MassBuffSpellId = (typeof P6_MASS_BUFF_SPELL_IDS)[number];

export type P6SpellFamilyKind =
  | "mass-ability-enhancement"
  | "morale-group-buff"
  | "despair-cone-debuff"
  | "greater-heroism"
  | "rage-spell"
  | "virtue-temp-hp";

export type P6SpellListId =
  | "bard"
  | "cleric"
  | "druid"
  | "paladin"
  | "sorcerer"
  | "wizard";

export interface P6SrdSourceCitation {
  collection: "Revised System Reference Document v3.5";
  file: string;
  anchor: string;
  commit: typeof P6_SRD_PINNED_COMMIT;
}

export interface P6ParserDiscrepancyNote {
  shardFieldsMalformed: readonly string[];
  srdInheritedFrom: string;
  explanationPt: string;
}

export interface P6TargetingSpec {
  mode: "single-creature" | "multi-creature" | "cone-burst";
  /** Para `multi-creature`: 1 alvo a cada N níveis (`1` = 1/NC; `3` = 1/3 NC). */
  targetsPerClDivisor?: number;
  /** Exige NC mínimo para ao menos 1 alvo (ex.: Fúria 1/3 NC). */
  minCasterLevelForOneTarget?: number;
  /** Distância máxima 3D par-a-par entre quaisquer dois alvos em pés (SRD 3.5: 30 pés). */
  maxPairwiseSpreadFeet?: number;
  /** Para `cone-burst`: comprimento do cone em pés (SRD 3.5: 30 pés). */
  coneLengthFeet?: number;
  /** Para `cone-burst`: jamais poupa aliados dentro do cone (SRD 3.5). */
  affectsAlliesInArea?: boolean;
  /** Restringe a criaturas vivas (exclui mortos-vivos e construtos). */
  livingOnly: boolean;
  /** Exige criatura voluntária (ex.: Fúria). */
  willingOnly: boolean;
  /** Se verdadeiro, criaturas sem valor de CON não recebem benefício (ex.: Vigor do Urso em Massa). */
  requiresConScoreForBenefit?: boolean;
}

export interface P6DurationSpec {
  kind: "minutes-per-cl" | "fixed-minutes" | "concentration-plus-rounds-per-cl";
  roundsPerCl?: number;
  fixedRounds?: number;
  /** Para `concentration-plus-rounds-per-cl`: rodadas remanescentes por NC ao encerrar concentração. */
  lingeringRoundsPerCl?: number;
  dismissible: boolean;
  activeEffectDurationKind: ActiveEffectDurationKind;
  textPt: string;
}

export interface P6SaveSpec {
  type: SaveType | "none";
  effect: "harmless" | "negates" | "none";
  textPt: string;
}

export interface P6SpellResistanceSpec {
  applies: boolean;
  harmless: boolean;
  textPt: string;
}

export interface P6MetamagicPolicy {
  extendEligible: boolean;
  extendBlockReasonPt?: string;
  persistentEligible: false;
  persistentBlockReasonPt: string;
  /** Apenas listas divinas preparadas desta magia podem usar DMM (nunca listas arcanas). */
  dmmExtendEligibleLists: readonly P6SpellListId[];
}

export interface P6NumericEffectSpec {
  effectSpecId: string;
  polarity: "buff" | "debuff";
  bonusType: ActiveEffectBonusType;
  /** Bônus de atributo com tipo explícito (enhancement vs morale). */
  abilityBonus?: {
    bonusType: "enhancement" | "morale";
    bonuses: Partial<Record<Ability, number>>;
    /** SRD 3.5: atributos mentais temporários jamais concedem magias bônus ou pontos de perícia extras. */
    neverGrantsBonusSpellSlots?: boolean;
    neverGrantsExtraSkillPoints?: boolean;
    /** SRD 3.5: CON temporária concede PV reais proporcionais aos DV (não PV temporários), perdidos ao encerrar. */
    grantsReversibleConHp?: boolean;
  };
  attackBonus?: number;
  /** Dano exclusivamente de armas/naturais, nunca dano de magia. */
  weaponDamageBonus?: number;
  /** Bônus ou penalidade em todos os 3 TRs. */
  allSavesBonus?: number;
  /** Bônus exclusivo em TR de Vontade (ex.: Fúria +1 moral em Vontade, sem alterar Fort/Ref). */
  willSaveOnlyBonus?: number;
  /** Bônus ou penalidade em testes de perícia. */
  skillCheckBonus?: number;
  /** Bônus ou penalidade em testes de atributo. */
  abilityCheckBonus?: number;
  /** Penalidade na CA (normal, toque e surpreso — ex.: Fúria −2 CA). */
  acPenalty?: number;
  /** Imunidade a efeitos de medo (ex.: Heroísmo Maior). */
  grantsFearImmunity?: boolean;
  /** PV temporários determinísticos (sem rolagem aleatória neste lote). */
  tempHp?:
    | { kind: "per-cl-capped"; perCl: number; maxAmount: number }
    | { kind: "flat"; amount: number };
  /** Restrições idênticas à fúria bárbara (sem fadiga ao terminar). */
  rageRestrictions?: {
    blocksSpellcasting: boolean;
    blocksConcentrationSkill: boolean;
    blocksCombatExpertise: boolean;
    blocksCommandTriggerCompletionItems: boolean;
    restrictedAbilities: readonly ("cha" | "dex" | "int")[];
    allowedExceptionSkills: readonly ("balance" | "escape-artist" | "intimidate" | "ride")[];
    fatiguedOnEnd: false;
  };
  /** Contramágica e dissipação mútua SRD 3.5 (`good-hope` <-> `crushing-despair`). */
  countersAndDispelsSpellId?: P6MassBuffSpellId;
  /** Penalidades da mesma magia nunca acumulam entre si (mesmo de conjuradores diferentes). */
  nonStackingSameSpellPenalty?: boolean;
}

export interface P6EngineCompatibilityReport {
  /** Campos já suportados nativamente pelo `ActiveEffect`/`effective-sheet` atual sem editar shared files. */
  nativeSharedFields: readonly string[];
  /** Lacunas exatas no motor compartilhado que o integrador serial precisará conectar. */
  sharedIntegrationGaps: readonly string[];
  /** Elegibilidade futura conservadora para `scene_cast_buff` (pré-buff em exploração). */
  explorationPreBuffCandidate: boolean;
  explorationPreBuffReasonPt: string;
}

export interface P6SpellSpec {
  id: P6MassBuffSpellId;
  family: P6SpellFamilyKind;
  namePt: string;
  nameEn: string;
  school: "transmutation" | "enchantment";
  subschool?: "compulsion";
  descriptors: readonly string[];
  levelsByList: Readonly<Partial<Record<P6SpellListId, number>>>;
  defaultCircle: number;
  castingTimePt: string;
  castingTimeRounds: number;
  components: {
    verbal: boolean;
    somatic: boolean;
    material: boolean;
    focus: boolean;
    divineFocus: boolean;
    expensiveMaterialGp: 0;
    xpCost: 0;
  };
  rangeSpec: SpellRangeSpec;
  targeting: P6TargetingSpec;
  duration: P6DurationSpec;
  save: P6SaveSpec;
  spellResistance: P6SpellResistanceSpec;
  metamagic: P6MetamagicPolicy;
  numericEffect: P6NumericEffectSpec;
  /** Selo honesto preservado intacto nesta fatia isolada (`reference`). */
  honestCatalogSupport: SupportLevel;
  srdSource: P6SrdSourceCitation;
  parserDiscrepancy?: P6ParserDiscrepancyNote;
  engineCompatibility: P6EngineCompatibilityReport;
}

// === Origem exata de slot e metamagia ===

export interface P6HostVerifiedDomainGrant {
  verifiedByHost: true;
  domainId: string;
  nativeDomainCircle: number;
}

export interface P6CastOriginRequest {
  /** Obrigatório para conjuradores preparados (`cleric`, `druid`, `wizard`, `paladin`). */
  preparedEntryId?: string;
  /** Obrigatório para conjuradores espontâneos (`bard`, `sorcerer`). */
  spontaneousListId?: P6SpellListId;
  /** Círculo de espaço gasto por conjurador espontâneo (padrão = círculo nativo + ajuste metamágico). */
  spontaneousSlotCircle?: number;
  /** Metamagia de duração solicitada em tempo de conjuração (DMM ou espontânea). */
  metamagic?: DurationMetamagic;
  /** Concessão de domínio verificada pelo host (nenhuma das 11 é domínio core SRD). */
  hostVerifiedDomainGrant?: P6HostVerifiedDomainGrant;
  /** Override canônico de NC fornecido exclusivamente pelo host (opcional). */
  hostCasterLevelOverride?: number;
}

export interface P6ValidatedSlotOrigin {
  castingMode: "prepared" | "spontaneous";
  progressionId: string;
  listId: P6SpellListId;
  casterKind: "arcane" | "divine";
  spellAbility: Ability;
  nativeCircle: number;
  slotCircle: number;
  effectiveSpellLevelForDc: number;
  casterLevel: number;
  spellSaveDc: number;
  preparedEntryId?: string;
  viaAnyspell: boolean;
  effectiveMetamagic?: DurationMetamagic;
  turnUndeadCost: number;
  castingTimeKind: "standard" | "full-round";
}

export type P6SlotOriginValidationResult =
  | { ok: true; origin: P6ValidatedSlotOrigin }
  | { ok: false; code: P6RejectionCode; errorPt: string };

export interface P6MetamagicValidationResult {
  ok: boolean;
  featId: DurationMetamagicFeat;
  slotAdjustment: number;
  turnUndeadCost: number;
  reasonPt?: string;
}

// === Percepção, alvos e geometria ===

export interface P6PerceptionContext {
  verifiedByHost: true;
  viewerActorId: string;
  perceivedCombatantIds: ReadonlySet<string> | readonly string[];
  visionRevision?: number;
}

export interface P6TargetingRequest {
  /** Alvo único (`heroism-greater`, `virtue`) ou alvo focal do cone (`crushing-despair`). */
  targetId?: string;
  /** Seleção explícita multi-alvo (`*-mass`, `good-hope`, `rage`). */
  targetIds?: readonly string[];
  /** Ponto de direção para o cone de 30 pés de `crushing-despair`. */
  focusPosition?: Position;
  /** Mapa opcional de consentimento explícito por alvo (padrão: mesmo time = voluntário, outro time = involuntário). */
  willingByTargetId?: Readonly<Record<string, boolean>>;
  /** Percepção autoritativa para impedir vazamento de alvos ocultos. */
  perception?: P6PerceptionContext;
}

export type P6TargetEligibilityStatus =
  | "eligible"
  | "suppressed-antimagic"
  | "immune-mind-affecting"
  | "immune-spell-immunity"
  | "no-con-score"
  | "ineligible-non-living"
  | "ineligible-unwilling";

export interface P6PlannedTarget {
  targetId: string;
  targetName: string;
  team: Combatant["team"];
  perceivedByCaster: boolean;
  willing: boolean;
  distanceFeet: number;
  status: P6TargetEligibilityStatus;
  reasonPt?: string;
  requiresSrCheck: boolean;
  spellResistanceValue: number;
  requiresSave: boolean;
  saveType?: SaveType;
  saveDc?: number;
  existingOpposingEffectIds: readonly string[];
  /** Verdadeiro quando a aplicação desta magia cancelará/dissipará a magia oposta ativa neste alvo. */
  willCounterDispelOpposing: boolean;
}

export type P6TargetingValidationResult =
  | {
      ok: true;
      rangeFeet: number;
      maxTargets: number | null;
      targets: readonly P6PlannedTarget[];
    }
  | { ok: false; code: P6RejectionCode; errorPt: string };

// === Duração, relógio e Concentração (Fúria) ===

export interface P6DurationSchedule {
  durationKind: ActiveEffectDurationKind;
  durationRounds: number | null;
  remainingRounds: number | null;
  durationSeconds: number | null;
  remainingSeconds: number | null;
  isConcentration: boolean;
  lingeringRoundsOnConcentrationEnd?: number;
  dismissible: boolean;
  extended: boolean;
  persistent: false;
  labelPt: string;
}

export interface P6RageConcentrationState {
  castActionId: string;
  casterId: string;
  casterLevel: number;
  phase: "concentrating" | "lingering" | "ended";
  startedRound: number;
  lastSustainedRound: number;
  lingeringRoundsTotal: number;
  affectedTargetIds: readonly string[];
  effectIdsByTargetId: Readonly<Record<string, string>>;
  endedReason?: "dismissed" | "concentration-broken" | "long-rest" | "expired" | "dispelled";
}

export interface P6ConHpAdjustment {
  targetId: string;
  effectId: string;
  spellId: P6MassBuffSpellId;
  hitDice: number;
  previousConScore: number | null;
  newConScore: number | null;
  conModDelta: number;
  hpDelta: number;
  /** SRD 3.5: PV derivados de CON NÃO são PV temporários — perdidos ao encerrar o efeito. */
  isTemporaryHp: false;
}

export interface P6TempHpGrant {
  targetId: string;
  effectId: string;
  sourceId: string;
  amount: number;
  cappedAt?: number;
}

// === Empilhamento numérico e suplemento da Ficha Viva ===

export interface P6ModifierContributionSummary {
  sourceEffectId: string;
  spellId: string;
  label: string;
  bonusType: ActiveEffectBonusType | "penalty";
  rawValue: number;
  appliedValue: number;
  status: "applied" | "suppressed";
  reasonPt?: string;
}

export interface P6AxisEvaluation {
  total: number;
  contributions: readonly P6ModifierContributionSummary[];
}

export interface P6RageRestrictionView {
  active: boolean;
  sourceEffectIds: readonly string[];
  blocksSpellcasting: boolean;
  blocksConcentrationSkill: boolean;
  blocksCombatExpertise: boolean;
  blocksCommandTriggerCompletionItems: boolean;
  allowedExceptionSkills: readonly ("balance" | "escape-artist" | "intimidate" | "ride")[];
  fatiguedOnEnd: false;
}

export interface P6EffectiveSheetSupplement {
  actorId: string;
  suppressedByAntimagic: boolean;
  abilities: Readonly<
    Record<
      Ability,
      {
        baseScore: number | null;
        nativeEffectiveScore: number | null;
        p6CompleteScore: number | null;
        p6MoraleBonus: number;
        p6EnhancementBonus: number;
        netAdditionalDelta: number;
      }
    >
  >;
  attackBonus: P6AxisEvaluation;
  weaponDamageBonus: P6AxisEvaluation;
  saves: Readonly<Record<SaveType, P6AxisEvaluation>>;
  skillChecks: P6AxisEvaluation;
  abilityChecks: P6AxisEvaluation;
  acPenaltyFromP6: number;
  fearImmunity: {
    active: boolean;
    sourceEffectIds: readonly string[];
    suppressedFearConditions: readonly Condition[];
  };
  rageRestrictions: P6RageRestrictionView;
  conDerivedHpBonus: number;
  tempHpFromP6: number;
  sharedEngineDeltasNeeded: readonly string[];
}

// === Planejamento, Rolagens Autoritativas e Resolução Pura ===

export type P6RejectionCode =
  | "UNKNOWN_SPELL"
  | "EXCLUDED_ALREADY_FUNCTIONAL"
  | "ACTOR_NOT_FOUND"
  | "ILLEGAL_ACTION_STATE"
  | "BLOCKED_BY_SILENCE"
  | "BLOCKED_BY_ANTIMAGIC"
  | "BLOCKED_BY_FORM"
  | "BLOCKED_BY_RAGE"
  | "INVALID_SLOT_ORIGIN"
  | "SLOT_ALREADY_SPENT"
  | "CLASS_LIST_INELIGIBLE"
  | "ABILITY_SCORE_TOO_LOW"
  | "METAMAGIC_INELIGIBLE"
  | "INSUFFICIENT_TURN_UNDEAD"
  | "INVALID_TARGETS"
  | "DUPLICATE_TARGET"
  | "TOO_MANY_TARGETS"
  | "OUT_OF_RANGE"
  | "SPREAD_EXCEEDED"
  | "NO_LINE_OF_SIGHT_OR_EFFECT"
  | "UNPERCEIVED_TARGET"
  | "INELIGIBLE_TARGET"
  | "INVALID_CONE_DIRECTION"
  | "DUPLICATE_ACTION"
  | "PLAN_FINGERPRINT_MISMATCH"
  | "MISSING_ROLL_OUTCOME"
  | "DUPLICATE_ROLL_SOURCE";

export interface P6RollRequirement {
  rollId: string;
  kind: "verbal-deafness" | "spell-resistance" | "saving-throw";
  actorId: string;
  targetId?: string;
  dieSides: 20 | 100;
  dc?: number;
  saveType?: SaveType;
  spellResistance?: number;
  casterLevel?: number;
  /** Nunca expõe alvo oculto ao cliente de jogador. */
  visibility: "public" | "host-private";
  descriptionPt: string;
}

export interface P6AuthoritativeRollOutcome {
  rollId: string;
  rollSourceId: string;
  naturalRoll: number;
  total: number;
  passed: boolean;
}

export interface P6CastRequest {
  actionId: string;
  stateRevision: number;
  actorId: string;
  spellId: string;
  origin: P6CastOriginRequest;
  targeting: P6TargetingRequest;
  rulesVersion?: CombatRuleVersion;
  appliedActionIds?: ReadonlySet<string> | readonly string[];
  /** Pular verificação de turno ativo em simulações fora de combate / pré-buff puro. */
  allowOutOfTurnPreview?: boolean;
}

export type P6PreflightResult =
  | {
      ok: true;
      spell: P6SpellSpec;
      origin: P6ValidatedSlotOrigin;
      rangeFeet: number;
      maxTargets: number | null;
      targets: readonly P6PlannedTarget[];
      duration: P6DurationSchedule;
      requiresDeafnessCheck: boolean;
      gmAdjudicationNotes: readonly string[];
    }
  | {
      ok: false;
      code: P6RejectionCode;
      errorPt: string;
    };

export interface P6CastPlan {
  contractVersion: typeof P6_MASS_BUFFS_CONTRACT_VERSION;
  actionId: string;
  stateRevision: number;
  replayFingerprint: string;
  casterId: string;
  spell: P6SpellSpec;
  origin: P6ValidatedSlotOrigin;
  rangeFeet: number;
  maxTargets: number | null;
  targets: readonly P6PlannedTarget[];
  duration: P6DurationSchedule;
  requiredRolls: readonly P6RollRequirement[];
  gmAdjudicationNotes: readonly string[];
  visibility: "host-private";
}

export interface P6TargetResolutionOutcome {
  targetId: string;
  targetName: string;
  perceivedByCaster: boolean;
  outcome:
    | "applied"
    | "counter-dispelled"
    | "resisted-sr"
    | "saved"
    | "immune"
    | "suppressed-antimagic"
    | "no-effect";
  reasonPt: string;
  appliedEffect?: ActiveEffect;
  dispelledEffectIds: readonly string[];
  tempHpGrant?: P6TempHpGrant;
  conHpAdjustment?: P6ConHpAdjustment;
}

export interface P6SlotDebitProposal {
  casterId: string;
  castingMode: "prepared" | "spontaneous";
  progressionId: string;
  slotCircle: number;
  preparedEntryId?: string;
  turnUndeadSpent: number;
  castingTimeKind: "standard" | "full-round";
}

export interface P6CastResolution {
  contractVersion: typeof P6_MASS_BUFFS_CONTRACT_VERSION;
  status: "resolved" | "spell-failed-deafness" | "rejected";
  actionId: string;
  stateRevision: number;
  replayFingerprint: string;
  spellId: P6MassBuffSpellId;
  casterId: string;
  shouldSpendSlot: boolean;
  slotDebit: P6SlotDebitProposal | null;
  targetOutcomes: readonly P6TargetResolutionOutcome[];
  activeEffectsToApply: readonly { targetId: string; effect: ActiveEffect }[];
  effectsToDispel: readonly { targetId: string; effectIds: readonly string[] }[];
  tempHpGrants: readonly P6TempHpGrant[];
  conHpAdjustments: readonly P6ConHpAdjustment[];
  rageConcentrationState?: P6RageConcentrationState;
  events: readonly (Omit<CombatEvent, "seq"> & { hiddenFromPlayers?: boolean })[];
  consumedRollSourceIds: readonly string[];
  gmAdjudicationNotes: readonly string[];
  errorCode?: P6RejectionCode;
  errorPt?: string;
  visibility: "host-private";
}

export type P6ViewerRole = "gm" | "player";

export interface P6ProjectedPlan {
  contractVersion: typeof P6_MASS_BUFFS_CONTRACT_VERSION;
  actionId: string;
  spellId: P6MassBuffSpellId;
  casterId: string;
  viewerRole: P6ViewerRole;
  visibleTargets: readonly P6PlannedTarget[];
  requiredRolls: readonly P6RollRequirement[];
  hasOnlyHiddenPendingRolls: boolean;
  hiddenTargetCount?: number;
}

export interface P6ProjectedResolution {
  contractVersion: typeof P6_MASS_BUFFS_CONTRACT_VERSION;
  status: P6CastResolution["status"];
  actionId: string;
  spellId: P6MassBuffSpellId;
  casterId: string;
  viewerRole: P6ViewerRole;
  shouldSpendSlot: boolean;
  visibleTargetOutcomes: readonly P6TargetResolutionOutcome[];
  events: readonly Omit<CombatEvent, "seq">[];
  hiddenOutcomeCount?: number;
  gmAdjudicationNotes?: readonly string[];
}
