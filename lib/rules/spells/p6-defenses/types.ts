import type { Alignment, Position3D } from "../../types";
import type { SpellRangeSpec } from "../runtime-contract";

export const P6_DEFENSE_CONTRACT_VERSION = "p6-defenses-pure-v1" as const;
export const P6_DEFENSE_SRD_COMMIT = "c7f30a0ce11a579f75456746f278a4c75f67b4c1" as const;

export const P6_DEFENSE_SPELL_IDS = [
  "protection-from-arrows",
  "entropic-shield",
  "protection-from-chaos",
  "protection-from-good",
  "protection-from-law",
  "magic-circle-against-chaos",
  "magic-circle-against-good",
  "magic-circle-against-law",
  "spell-immunity-greater",
  "mind-blank",
  "globe-of-invulnerability-lesser",
  "globe-of-invulnerability",
] as const;

export type P6DefenseSpellId = (typeof P6_DEFENSE_SPELL_IDS)[number];

/**
 * 10 IDs P6-DEFESA integrados ao runtime compartilhado (compatíveis com o motor atual).
 * `globe-of-invulnerability-lesser` e `globe-of-invulnerability` permanecem em `reference`
 * até existir `castSequence` monotônico global, controle de nível por Elevar Magia e correção do parser do shard.
 */
export const P6_DEFENSE_RUNTIME_SPELL_IDS = [
  "protection-from-arrows",
  "entropic-shield",
  "protection-from-chaos",
  "protection-from-good",
  "protection-from-law",
  "magic-circle-against-chaos",
  "magic-circle-against-good",
  "magic-circle-against-law",
  "spell-immunity-greater",
  "mind-blank",
] as const;

export type P6DefenseRuntimeSpellId = (typeof P6_DEFENSE_RUNTIME_SPELL_IDS)[number];

export type P6DefenseFamily =
  | "ranged-dr"
  | "ranged-miss-chance"
  | "alignment-protection"
  | "alignment-magic-circle"
  | "greater-spell-immunity"
  | "mind-and-divination-immunity"
  | "spell-exclusion-globe";

export type P6DefenseExcludedCandidateId =
  | "spell-immunity"
  | "protection-from-spells"
  | "endure-elements";

export type AlignmentPole = "chaos" | "evil" | "good" | "law";
export type AlignmentDescriptor = "chaotic" | "evil" | "good" | "lawful";
export type LawChaosAxis = "L" | "N" | "C";
export type GoodEvilAxis = "B" | "N" | "M";

export type TriState = true | false | "unknown";

export type P6DefenseSpellListId =
  | "cleric"
  | "paladin"
  | "sorcerer"
  | "wizard"
  | "assassin"
  | "domain:chaos"
  | "domain:evil"
  | "domain:law"
  | "domain:luck"
  | "domain:protection";

export interface P6DefenseComponentsSpec {
  readonly verbal: boolean;
  readonly somatic: boolean;
  readonly material: boolean;
  readonly focus: boolean;
  readonly divineFocus: boolean;
  readonly xpCost: boolean;
  readonly materialCostGp: 0;
  readonly focusCostGp: 0;
  readonly materialOrFocusNotePt?: string;
}

export type P6DefenseDurationKind =
  | "rounds-per-level"
  | "minutes-per-level"
  | "ten-minutes-per-level"
  | "hours-per-level-or-discharge"
  | "fixed-24-hours";

export interface P6DefenseSpellSpec {
  readonly id: P6DefenseSpellId;
  readonly family: P6DefenseFamily;
  readonly namePt: string;
  readonly nameEn: string;
  readonly school: "abjuration";
  readonly descriptors: readonly AlignmentDescriptor[];
  readonly levelsByList: Readonly<Partial<Record<P6DefenseSpellListId, number>>>;
  readonly minCircle: number;
  readonly castingTimePt: "1 ação padrão";
  readonly castingTimeRounds: 1;
  readonly rangeSpec: SpellRangeSpec;
  readonly targetingKind: "self" | "target" | "area";
  readonly areaShape?: "emanation";
  readonly areaRadiusFeet?: 10;
  readonly areaImmobile?: boolean;
  readonly durationKind: P6DefenseDurationKind;
  readonly dismissible: boolean;
  readonly dischargeable: boolean;
  readonly extendSpellEligible: boolean;
  readonly extendDoublesPool: false;
  readonly persistentSpellEligible: boolean;
  readonly components: P6DefenseComponentsSpec;
  readonly save: {
    readonly type: "will" | "none";
    readonly harmless: boolean;
    readonly textPt: string;
  };
  readonly spellResistanceOnCast: {
    readonly applies: boolean;
    readonly harmless: boolean;
    readonly textPt: string;
  };
  readonly grantsMechanism:
    | "dr-ranged-weapons-only"
    | "miss-chance-ranged-attack-rolls"
    | "alignment-ward-single"
    | "alignment-ward-emanation"
    | "unbeatable-sr-named-spells"
    | "real-immunity-mind-and-divination"
    | "spell-level-exclusion-sphere";
  readonly honestCatalogSupport: "reference";
  readonly srdSource: {
    readonly collection: "Revised System Reference Document v3.5";
    readonly file: string;
    readonly anchor: string;
    readonly commit: typeof P6_DEFENSE_SRD_COMMIT;
    readonly localShardDriftNotePt?: string;
  };
  readonly alignmentWard?: {
    readonly descriptor: AlignmentDescriptor;
    readonly opposedPole: AlignmentPole;
    readonly immuneSummonedPole: AlignmentPole;
    readonly blockedSummonedPole: AlignmentPole;
    readonly inwardTrapPredicatePt?: string;
    readonly deflectionBonus: 2;
    readonly resistanceBonus: 2;
  };
  readonly globe?: {
    readonly maxExcludedSpellLevel: 3 | 4;
    readonly radiusFeet: 10;
    readonly immobile: true;
    readonly targetedDispelVulnerable: true;
    readonly areaDispelVulnerable: false;
  };
  readonly greaterSpellImmunity?: {
    readonly maxSpellCircle: 8;
    readonly spellsPerFourCasterLevels: 1;
    readonly requiresTargetSpellAllowsSr: true;
    readonly mutuallyExclusiveWith: readonly ["spell-immunity", "spell-immunity-greater"];
  };
}

export interface P6DefenseExcludedCandidateAudit {
  readonly id: P6DefenseExcludedCandidateId;
  readonly namePt: string;
  readonly nameEn: string;
  readonly exclusionCategory:
    | "duplicate-p1a"
    | "mandatory-cost-blocked"
    | "deferred-exploration-non-combat";
  readonly mandatoryCost?: {
    readonly materialCostGp?: number;
    readonly focusCostGpPerTarget?: number;
    readonly notePt: string;
  };
  readonly reasonPt: string;
  readonly srdFile: string;
  readonly srdAnchor: string;
}

export interface P6MissingStateBlock {
  readonly status: "blocked-missing-state";
  readonly spellId: P6DefenseSpellId;
  readonly missingStateKeys: readonly string[];
  readonly reasonPt: string;
}

export interface P6AdjudicationRequiredOutcome {
  readonly status: "adjudication-required";
  readonly spellId: P6DefenseSpellId;
  readonly topic: string;
  readonly reasonPt: string;
}

export interface P6DefenseDurationResult {
  readonly rounds: number;
  readonly seconds: number;
  readonly extended: boolean;
  readonly persistent: boolean;
  readonly dismissible: boolean;
  readonly dischargeable: boolean;
  readonly warningPt?: string;
}

export interface P6DefenseCastEligibilityInput {
  readonly spellId: P6DefenseSpellId;
  readonly casterClassList: P6DefenseSpellListId;
  readonly preparedOrSlotCircle: number;
  readonly casterLevel: number;
  readonly casterActorId: string;
  readonly targetActorId?: string;
  readonly distanceToTargetFeet?: number;
  readonly casterAlignment?: Alignment | "unknown";
  readonly deityAlignment?: Alignment | "unknown" | null;
  readonly extendSpell?: boolean;
  readonly persistentSpell?: boolean;
}

export type P6DefenseCastEligibilityResult =
  | {
      readonly status: "eligible";
      readonly spellId: P6DefenseSpellId;
      readonly requiredCircle: number;
      readonly effectiveRangeFeet: number;
      readonly duration: P6DefenseDurationResult;
    }
  | {
      readonly status: "ineligible";
      readonly spellId: P6DefenseSpellId;
      readonly code:
        | "spell-not-on-list"
        | "slot-circle-too-low"
        | "invalid-caster-level"
        | "personal-target-only"
        | "out-of-range"
        | "cleric-alignment-opposed"
        | "deity-alignment-opposed"
        | "metamagic-ineligible";
      readonly reasonPt: string;
    }
  | P6MissingStateBlock;

// --- Protection from Arrows ---

export interface ProtectionFromArrowsState {
  readonly spellId: "protection-from-arrows";
  readonly casterLevel: number;
  readonly drAmount: 10;
  readonly bypass: "magic";
  readonly scope: "ranged-weapons-only";
  readonly grantsDrBypassOnOwnAttacks: false;
  readonly maxAbsorption: number;
  readonly remainingAbsorption: number;
  readonly active: boolean;
  readonly discharged: boolean;
}

export type IncomingAttackKind =
  | "ranged-weapon"
  | "melee-weapon"
  | "natural-melee"
  | "ranged-touch-spell"
  | "melee-touch-spell"
  | "spell-no-attack-roll"
  | "supernatural"
  | "extraordinary"
  | "environmental"
  | "unknown";

export interface ExistingDamageReductionCandidate {
  readonly sourceLabel: string;
  readonly amount: number;
  readonly bypassedByThisHit: TriState;
  readonly hasFinitePool?: boolean;
}

export interface ProtectionFromArrowsHitInput {
  readonly state: ProtectionFromArrowsState;
  readonly rawDamage: number;
  readonly attackKind: IncomingAttackKind;
  readonly isMagicalWeapon: TriState;
  readonly suppressedByAntimagic?: boolean;
  readonly otherActiveDrs?: readonly ExistingDamageReductionCandidate[];
}

export type ProtectionFromArrowsHitResult =
  | {
      readonly status: "resolved";
      readonly spellId: "protection-from-arrows";
      readonly applied: boolean;
      readonly damagePreventedBySpell: number;
      readonly damagePreventedByOtherDr: number;
      readonly effectiveDamageTaken: number;
      readonly winningDrLabel: string | null;
      readonly nextState: ProtectionFromArrowsState;
      readonly reasonPt: string;
    }
  | P6MissingStateBlock;

// --- Entropic Shield ---

export interface EntropicShieldState {
  readonly spellId: "entropic-shield";
  readonly casterId: string;
  readonly casterLevel: number;
  readonly missChancePercent: 20;
  readonly school: "abjuration";
  readonly negatedByTrueSeeing: false;
  readonly negatedBySeeInvisibility: false;
  readonly negatedByBlindsight: false;
  readonly active: boolean;
}

export interface ConcurrentConcealmentSource {
  readonly sourceLabel: string;
  readonly percent: 20 | 50;
  readonly isIllusion: boolean;
  readonly isInvisibility?: boolean;
  readonly negatedByTrueSeeing: boolean;
  readonly negatedBySeeInvisibility: boolean;
  readonly negatedByBlindsight: boolean;
}

export interface EntropicShieldAttackInput {
  readonly state: EntropicShieldState;
  readonly attackDistanceKind: "ranged" | "melee" | "unknown";
  readonly requiresAttackRoll: TriState;
  readonly suppressedByAntimagic?: boolean;
  readonly attackerHasTrueSeeing?: boolean;
  readonly attackerHasSeeInvisibility?: boolean;
  readonly attackerHasBlindsight?: boolean;
  readonly otherConcealmentSources?: readonly ConcurrentConcealmentSource[];
}

export type EntropicShieldAttackResult =
  | {
      readonly status: "resolved";
      readonly spellId: "entropic-shield";
      readonly entropicShieldApplies: boolean;
      readonly entropicShieldPercent: 0 | 20;
      readonly effectiveMissChancePercent: 0 | 20 | 50;
      readonly winningSourceLabel: string | null;
      readonly stacked: false;
      readonly reasonPt: string;
    }
  | P6MissingStateBlock;

// --- Alignment Protections & Magic Circles ---

export type AlignmentProtectionSpellId =
  | "protection-from-chaos"
  | "protection-from-good"
  | "protection-from-law";

export type AlignmentMagicCircleSpellId =
  | "magic-circle-against-chaos"
  | "magic-circle-against-good"
  | "magic-circle-against-law";

export type AlignmentWardSpellId =
  | AlignmentProtectionSpellId
  | AlignmentMagicCircleSpellId;

export interface AlignmentWardState {
  readonly spellId: AlignmentWardSpellId;
  readonly mode: "single-target" | "outward-emanation";
  readonly degradedFromLargeSubject: boolean;
  readonly subjectActorId: string;
  readonly casterLevel: number;
  readonly descriptor: AlignmentDescriptor;
  readonly opposedPole: AlignmentPole;
  readonly blockedSummonedPole: AlignmentPole;
  readonly immuneSummonedPole: AlignmentPole;
  readonly radiusFeet: 0 | 10;
  readonly castSequence: number;
  readonly brokenAgainstActorIds: readonly string[];
  readonly active: boolean;
}

export interface CreateAlignmentWardInput {
  readonly spellId: AlignmentWardSpellId;
  readonly subjectActorId: string;
  readonly casterLevel: number;
  readonly castSequence?: number;
  readonly circleMode?: "outward" | "inward";
  readonly subjectFootprintFeet?: number;
}

export type CreateAlignmentWardResult =
  | {
      readonly status: "created";
      readonly state: AlignmentWardState;
      readonly notePt?: string;
    }
  | P6MissingStateBlock;

export interface AlignmentWardBonusInput {
  readonly ward: AlignmentWardState;
  readonly beneficiaryActorId: string;
  readonly distanceToSubjectFeet?: number;
  readonly hasLineOfEffect?: TriState;
  readonly wardSuppressedByAntimagic?: boolean;
  readonly beneficiarySuppressedByAntimagic?: boolean;
  readonly attackerAlignment?: Alignment | "unknown";
  readonly attackerAlignmentSubtypes?: readonly AlignmentDescriptor[];
  readonly existingDeflectionBonus?: number;
  readonly existingResistanceBonus?: number;
}

export type AlignmentWardBonusResult =
  | {
      readonly status: "resolved";
      readonly spellId: AlignmentWardSpellId;
      readonly beneficiaryCovered: boolean;
      readonly attackerMatchesOpposedPole: boolean;
      readonly deflectionBonusGranted: 0 | 2;
      readonly deflectionNetDelta: number;
      readonly resistanceBonusGranted: 0 | 2;
      readonly resistanceNetDelta: number;
      readonly bypassesEnemySr: true;
      readonly reasonPt: string;
    }
  | P6MissingStateBlock;

export type MentalControlEffectKind =
  | "charm"
  | "ongoing-compulsion-control"
  | "possession"
  | "other-mind-affecting"
  | "non-mind-affecting"
  | "unknown";

export interface AlignmentWardMentalControlInput {
  readonly ward: AlignmentWardState;
  readonly beneficiaryActorId: string;
  readonly distanceToSubjectFeet?: number;
  readonly hasLineOfEffect?: TriState;
  readonly wardSuppressedByAntimagic?: boolean;
  readonly beneficiarySuppressedByAntimagic?: boolean;
  readonly effectKind: MentalControlEffectKind;
  readonly controllerAlignment?: Alignment | "unknown";
  readonly alreadyPossessingBeforeWardCast?: TriState;
}

export type AlignmentWardMentalControlResult =
  | {
      readonly status: "resolved";
      readonly spellId: AlignmentWardSpellId;
      readonly outcome:
        | "suppressed-ongoing-control"
        | "blocked-new-possession"
        | "not-expelled-preexisting-possession"
        | "unaffected-not-mental-control"
        | "unaffected-not-covered";
      readonly dispelled: false;
      readonly appliesRegardlessOfControllerAlignment: true;
      readonly bypassesEnemySr: true;
      readonly reasonPt: string;
    }
  | P6MissingStateBlock;

export interface AlignmentWardSummonedBarrierInput {
  readonly ward: AlignmentWardState;
  readonly beneficiaryActorId: string;
  readonly distanceToSubjectFeet?: number;
  readonly hasLineOfEffect?: TriState;
  readonly wardSuppressedByAntimagic?: boolean;
  readonly beneficiarySuppressedByAntimagic?: boolean;
  readonly attackerActorId: string;
  readonly attackerOriginKind: "summoned" | "called" | "native" | "unknown";
  readonly attackerAlignment?: Alignment | "unknown";
  readonly attackerAlignmentSubtypes?: readonly AlignmentDescriptor[];
  readonly requiresBodilyContactOrAreaEntry: TriState;
  readonly attackerSpellResistance: number | "unknown";
  readonly casterSrCheckTotal?: number;
}

export type AlignmentWardSummonedBarrierResult =
  | {
      readonly status: "resolved";
      readonly spellId: AlignmentWardSpellId;
      readonly blocked: boolean;
      readonly reasonCode:
        | "blocked-summoned-contact"
        | "blocked-summoned-area-entry"
        | "bypassed-by-sr"
        | "barrier-broken-by-warded"
        | "not-summoned-creature"
        | "summoned-alignment-immune"
        | "summoned-alignment-neutral-literal-srd"
        | "attack-does-not-require-contact"
        | "not-covered-or-suppressed";
      readonly srChecked: boolean;
      readonly reasonPt: string;
    }
  | P6MissingStateBlock;

// --- Spell Immunity, Greater ---

export interface SpellImmunityCatalogEntry {
  readonly id: string;
  readonly namePt: string;
  readonly minCircle: number;
  readonly allowsSpellResistance: boolean;
}

export interface GreaterSpellImmunityState {
  readonly spellId: "spell-immunity-greater";
  readonly targetActorId: string;
  readonly casterLevel: number;
  readonly maxAllowedSpells: number;
  readonly immuneSpellIds: readonly string[];
  readonly maxSpellCircle: 8;
  readonly supersedesActiveSpellIds: readonly ["spell-immunity", "spell-immunity-greater"];
  readonly active: boolean;
}

export type GreaterSpellImmunityValidationResult =
  | {
      readonly status: "valid";
      readonly spellId: "spell-immunity-greater";
      readonly maxAllowedSpells: number;
      readonly canonicalSpellIds: readonly string[];
      readonly namesPt: readonly string[];
    }
  | {
      readonly status: "invalid";
      readonly spellId: "spell-immunity-greater";
      readonly code:
        | "caster-level-too-low"
        | "empty-selection"
        | "exceeds-cl-limit"
        | "category-not-allowed"
        | "unknown-spell"
        | "exceeds-circle-8"
        | "spell-does-not-allow-sr";
      readonly reasonPt: string;
    };

export type IncomingMagicProvenance =
  | "spell"
  | "innate-sla"
  | "magic-item-sla"
  | "supernatural"
  | "extraordinary"
  | "mundane"
  | "unknown";

export interface GreaterSpellImmunityEvaluationInput {
  readonly state: GreaterSpellImmunityState;
  readonly incomingProvenance: IncomingMagicProvenance;
  readonly incomingSpellId?: string;
  readonly incomingAllowsSpellResistance: TriState;
  readonly suppressedByAntimagic?: boolean;
}

export type GreaterSpellImmunityEvaluationResult =
  | {
      readonly status: "resolved";
      readonly spellId: "spell-immunity-greater";
      readonly immune: boolean;
      readonly unbeatableSrTriggered: boolean;
      readonly reasonCode:
        | "immune-unbeatable-sr"
        | "not-in-named-list"
        | "sr-does-not-apply"
        | "non-spell-ability-not-blocked"
        | "suppressed-by-antimagic"
        | "inactive";
      readonly reasonPt: string;
    }
  | P6MissingStateBlock;

// --- Mind Blank ---

export interface MindBlankState {
  readonly spellId: "mind-blank";
  readonly targetActorId: string;
  readonly casterLevel: number;
  readonly durationSeconds: number;
  readonly dispellable: true;
  readonly active: boolean;
}

export type MindBlankIncomingDivinationKind =
  | "none"
  | "info-gathering"
  | "scrying-targeted"
  | "scrying-area"
  | "sensory-pierce-concealment"
  | "self-combat-insight"
  | "unknown";

export type WishMiracleIntent =
  | "none"
  | "affect-mind"
  | "gather-information"
  | "other-direct-effect"
  | "unknown";

export interface MindBlankEvaluationInput {
  readonly state: MindBlankState;
  readonly incomingSpellId?: string;
  readonly isMindAffecting: TriState;
  readonly divinationKind: MindBlankIncomingDivinationKind;
  readonly wishOrMiracleIntent?: WishMiracleIntent;
  readonly suppressedByAntimagic?: boolean;
}

export type MindBlankEvaluationResult =
  | {
      readonly status: "resolved";
      readonly spellId: "mind-blank";
      readonly protected: boolean;
      readonly outcome:
        | "immune-mind-affecting"
        | "immune-divination-info-gathering"
        | "foiled-scrying-targeted"
        | "area-scrying-works-subject-undetected"
        | "foiled-wish-or-miracle"
        | "not-protected"
        | "suppressed-by-antimagic"
        | "inactive";
      readonly ignoresSpellResistance: true;
      readonly reasonPt: string;
    }
  | P6AdjudicationRequiredOutcome
  | P6MissingStateBlock;

// --- Globe of Invulnerability / Lesser ---

export type GlobeSpellId =
  | "globe-of-invulnerability-lesser"
  | "globe-of-invulnerability";

export interface GlobeOfInvulnerabilityState {
  readonly spellId: GlobeSpellId;
  readonly casterId: string;
  readonly casterLevel: number;
  readonly origin: Position3D;
  readonly radiusFeet: 10;
  readonly immobile: true;
  readonly maxExcludedSpellLevel: 3 | 4;
  readonly castSequence: number;
  readonly active: boolean;
}

export interface GlobeEffectEvaluationInput {
  readonly globes: readonly GlobeOfInvulnerabilityState[];
  readonly incomingProvenance: IncomingMagicProvenance;
  readonly incomingSpellId?: string;
  /** Effective spell level for the caster's class (0..9), BEFORE non-Heighten metamagic slot adjustments. */
  readonly casterClassSpellLevel?: number;
  /** Only Heighten Spell changes the effective spell level for Globe of Invulnerability. */
  readonly heightenedSpellLevel?: number;
  /** Non-Heighten metamagic slot level (recorded for audit only; never bypasses the globe). */
  readonly metamagicSlotLevel?: number;
  readonly targetPosition?: Position3D;
  readonly targetInsideGlobeOverride?: TriState;
  readonly casterInsideSameGlobe?: TriState;
  readonly targetingOutsideGlobe?: boolean;
  readonly passingThroughToOutsideTarget?: boolean;
  readonly alreadyInEffectWhenGlobeCast: TriState;
  readonly incomingCastSequence?: number;
  readonly dispelAttempt?: {
    readonly spellId: "dispel-magic" | "dispel-magic-greater";
    readonly mode: "targeted" | "area" | "unknown";
  };
  readonly suppressedByAntimagic?: boolean;
}

export type GlobeEffectEvaluationResult =
  | {
      readonly status: "resolved";
      readonly spellId: GlobeSpellId;
      readonly outcome:
        | "excluded-suppressed"
        | "penetrates-level-above-cap"
        | "penetrates-preexisting-effect"
        | "allowed-cast-out-or-through"
        | "unaffected-target-outside-globe"
        | "unaffected-non-spell-effect"
        | "dispel-targeted-can-bring-down-globe"
        | "dispel-area-blocked-by-globe"
        | "suppressed-by-antimagic"
        | "no-active-globe";
      readonly effectiveEvaluatedSpellLevel: number | null;
      readonly highestActiveCap: 0 | 3 | 4;
      readonly dispelledIncomingEffect: false;
      readonly ignoresSpellResistance: true;
      readonly reasonPt: string;
    }
  | P6MissingStateBlock;
