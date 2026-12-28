/**
 * R4-A — Contrato puro das Palavras Divinas (SRD 3.5):
 * `dictum`, `holy-word`, `blasphemy` e `word-of-chaos`.
 *
 * Fronteira estrita:
 * - Módulo 100% puro, imutável e determinístico (sem `Math.random`, sem relógio, sem I/O).
 * - Não importa nem muta `engine.ts`, `types.ts`, `catalog.ts`, `effects.ts`, `runtime-contract.ts`,
 *   UI, server, campanha ou banco de dados.
 * - Não promove selos do compêndio nem ativa conjuração no motor (R4-B exige coordenação serial futura).
 */

export const R4_DIVINE_WORDS_CONTRACT_VERSION = "r4-divine-words-pure-v1" as const;

export const DIVINE_WORD_SPELL_IDS = [
  "dictum",
  "holy-word",
  "blasphemy",
  "word-of-chaos",
] as const;

export type DivineWordSpellId = (typeof DIVINE_WORD_SPELL_IDS)[number];

/** Códigos de tendência estruturalmente compatíveis com `Alignment` de `lib/rules/types.ts`. */
export type DivineWordAlignment =
  | "LB"
  | "NB"
  | "CB"
  | "LN"
  | "N"
  | "CN"
  | "LM"
  | "NM"
  | "CM";

export type LawChaosAxis = "lawful" | "neutral" | "chaotic";
export type GoodEvilAxis = "good" | "neutral" | "evil";

export interface DecomposedAlignment {
  readonly code: DivineWordAlignment;
  readonly lawChaos: LawChaosAxis;
  readonly goodEvil: GoodEvilAxis;
}

export type AlignmentDescriptor = "lawful" | "good" | "evil" | "chaotic";

export type DivineWordDescriptor = AlignmentDescriptor | "sonic";

export type AlignmentSubtype = AlignmentDescriptor;

export type DivineWordDomainId =
  | "domain:law"
  | "domain:inquisition"
  | "domain:good"
  | "domain:evil"
  | "domain:chaos";

export type DivineWordSpellListId = "cleric" | DivineWordDomainId;

export type CreatureType =
  | "aberration"
  | "animal"
  | "construct"
  | "dragon"
  | "elemental"
  | "fey"
  | "giant"
  | "humanoid"
  | "magical-beast"
  | "monstrous-humanoid"
  | "ooze"
  | "outsider"
  | "plant"
  | "undead"
  | "vermin";

export type CreatureSubtype =
  | AlignmentSubtype
  | "extraplanar"
  | "native"
  | "incorporeal"
  | "swarm"
  | "mindless"
  | "living-construct"
  | string;

export type TriState = boolean | "unknown";

/** Faixas oficiais de DV em relação ao Nível de Conjurador (NC) efetivo. */
export type DivineWordHdBand =
  | "gt-cl"
  | "eq-cl-band"
  | "lte-cl-minus-1"
  | "lte-cl-minus-5"
  | "lte-cl-minus-10";

export type DivineWordEffectKind =
  | "deafened"
  | "slowed"
  | "blinded"
  | "dazed"
  | "weakened"
  | "stunned"
  | "paralyzed"
  | "confused"
  | "killed";

export type DurationUnit = "instantaneous" | "rounds" | "minutes" | "hours";

export type DiceExpression = "1d4" | "2d4" | "1d10" | "2d6";

export interface DurationSpec {
  readonly kind: "instantaneous" | "fixed" | "rolled";
  readonly unit: DurationUnit;
  readonly fixedValue?: number;
  readonly dice?: DiceExpression;
  readonly minValue?: number;
  readonly maxValue?: number;
}

export interface ExactResolvedDuration {
  readonly kind: "instantaneous" | "fixed" | "rolled";
  readonly unit: DurationUnit;
  readonly value: number | null;
  readonly roundsEquivalent: number | null;
  readonly secondsEquivalent: number | null;
  readonly sourceDice?: DiceExpression;
}

export interface PrimarySourceCitation {
  readonly srdCollection: string;
  readonly srdCommit: string;
  readonly srdFile: string;
  readonly srdAnchor: string;
  readonly srdLicense: "OGL-1.0a";
  readonly phbPtBrName: string;
  readonly phbPtBrPdfPages: string;
  readonly phbPtBrBookPages: string;
  readonly discrepanciesPt: readonly string[];
}

export interface DivineWordTierEffectSpec {
  readonly band: Exclude<DivineWordHdBand, "gt-cl">;
  readonly hdThresholdOffsetFromCl: 0 | -1 | -5 | -10;
  readonly addedEffect: DivineWordEffectKind;
  readonly cumulativeEffects: readonly DivineWordEffectKind[];
}

export interface DivineWordEffectDefinition {
  readonly kind: DivineWordEffectKind;
  readonly labelPt: string;
  readonly duration: DurationSpec;
  readonly magnitudeDice?: DiceExpression;
  readonly magnitudeMin?: number;
  readonly magnitudeMax?: number;
  readonly appliesHelpless?: boolean;
  readonly mindAffecting: boolean;
  readonly enchantmentSubEffect: boolean;
  readonly requiresPerRoundConfusionTable?: boolean;
  readonly countersAndDispelsHasteNote?: boolean;
  readonly srdTextSummaryEn: string;
}

export interface DivineWordSpellSpec {
  readonly id: DivineWordSpellId;
  readonly nameEn: string;
  readonly namePtPhb: string;
  readonly school: "evocation";
  readonly descriptors: readonly [AlignmentDescriptor, "sonic"];
  readonly alignmentDescriptor: AlignmentDescriptor;
  readonly opposedAlignmentPole: AlignmentDescriptor;
  readonly hasDeathDescriptor: false;
  readonly levelsByList: Readonly<Partial<Record<DivineWordSpellListId, 7>>>;
  readonly catalogOnlySupplementDomains: readonly DivineWordDomainId[];
  readonly components: {
    readonly verbal: true;
    readonly somatic: false;
    readonly material: false;
    readonly focus: false;
    readonly divineFocus: false;
    readonly xpCost: false;
  };
  readonly castingTime: "1-standard-action";
  readonly rangeFeet: 40;
  readonly areaShape: "spread";
  readonly areaRadiusFeet: 40;
  readonly areaCenteredOnCaster: true;
  readonly duration: "instantaneous";
  readonly mainEffectsSavingThrow: "none";
  readonly banishmentSavingThrow: {
    readonly save: "will";
    readonly penalty: -4;
    readonly negatesOnlyBanishment: true;
    readonly returnLockoutHours: 24;
    readonly returnLockoutMinutes: 1440;
    readonly returnLockoutRounds: 14400;
    readonly returnLockoutSeconds: 86400;
  };
  readonly spellResistanceApplies: true;
  readonly requiresHearingForMainEffects: boolean;
  readonly banishmentIndependentOfHearing: true;
  readonly hearingRuleNotePt: string;
  readonly tiers: readonly [
    DivineWordTierEffectSpec,
    DivineWordTierEffectSpec,
    DivineWordTierEffectSpec,
    DivineWordTierEffectSpec,
  ];
  readonly sources: PrimarySourceCitation;
}

/** Autoridade da entrada: somente o host autoritativo pode submeter uma proposta. */
export type RequestAuthority = "host-authoritative" | "client-untrusted";

export type CastingSourceKind =
  | "cleric-list"
  | "cleric-domain"
  | "other-authorized-source";

export interface CastingSourceInput {
  readonly kind: CastingSourceKind;
  readonly listOrDomainId?: string;
  /** Lista autorizada de domínios efetivos do conjurador (quando `kind === "cleric-domain"`). */
  readonly authorizedDomains?: readonly string[];
  /** Confirma se o host validou o vínculo de divindade/domínio (obrigatório p/ domínios suplementares). */
  readonly domainGrantVerifiedByHost?: boolean;
  /** Círculo máximo realmente acessível pela progressão do conjurador (ex.: Clérigo 13+ = 7). */
  readonly casterMaxSpellCircle?: number;
}

export type DeityAffiliationInput =
  | { readonly status: "unknown" }
  | { readonly status: "no-deity" }
  | {
      readonly status: "worships-deity";
      readonly deityId?: string;
      readonly deityLabelPt?: string;
      readonly alignment?: DivineWordAlignment;
      readonly grantedDomains?: readonly string[];
    };

export interface PlanarContextInput {
  readonly currentPlaneId?: string;
  /** Planos transitórios (Astral, Etéreo, Sombras): nenhuma criatura possui subtipo extraplanar (MM p. 316). */
  readonly currentPlaneIsTransitive?: TriState;
  readonly casterHomePlaneId?: string;
}

export type SpellResistanceInput =
  | { readonly kind: "unknown" }
  | { readonly kind: "none" }
  | {
      readonly kind: "value";
      readonly value: number;
      readonly loweredVoluntarily?: boolean;
    }
  | {
      readonly kind: "spell-immunity";
      readonly reasonPt: string;
    };

export interface TargetImmunitiesInput {
  readonly immuneToSonic?: TriState;
  readonly immuneToDeafness?: TriState;
  readonly immuneToSlow?: TriState;
  readonly immuneToBlindness?: TriState;
  readonly immuneToDaze?: TriState;
  readonly immuneToWeakened?: TriState;
  readonly immuneToStun?: TriState;
  readonly immuneToParalysis?: TriState;
  readonly immuneToMindAffecting?: TriState;
  readonly immuneToConfusion?: TriState;
  readonly immuneToBanishment?: TriState;
  readonly immuneToInstantKill?: TriState;
  /** `Movimentação Livre` ativa: bloqueia `paralyzed` e `slowed` (SRD 3.5). */
  readonly freedomOfMovement?: TriState;
  /** `Proteção contra a Morte` ativa: NÃO bloqueia `killed` por ausência de descritor `[Death]`. */
  readonly hasDeathWard?: TriState;
  /** `Âncora Dimensional` / `Tranca Dimensional` ativa: bloqueia banimento extraplanar. */
  readonly dimensionalAnchorActive?: TriState;
  /** `Velocidade` (`Haste`) ativa: anotada para interação com `slowed` de `dictum`. */
  readonly hasHaste?: TriState;
  /** Criatura sem valor de Força (ex.: incorpóreo) — imune/inaplicável a `weakened`. */
  readonly hasStrengthScore?: TriState;
  /** Criatura irracional (Int —) — imune a efeitos de ação mental (`confused`). */
  readonly mindless?: TriState;
  /** Criatura cega / sem visão natural (ex.: Limo) — imune a efeitos visuais/cegueira. */
  readonly sightless?: TriState;
}

export interface TargetPerceptionInput {
  /** Se falso, o alvo está oculto/não percebido pelo conjurador e NÃO pode vazar na projeção do jogador. */
  readonly knownToCaster: boolean;
  readonly publicLabelPt?: string;
  /** Campos explicitamente conhecidos pelos jogadores na cena; ausentes ficam redigidos na projeção. */
  readonly disclosedToPlayers?: {
    readonly alignment?: boolean;
    readonly hitDice?: boolean;
    readonly creatureType?: boolean;
    readonly spellResistance?: boolean;
    readonly planarOrigin?: boolean;
  };
}

export interface DivineWordCasterInput {
  readonly actorId: string;
  readonly labelPt: string;
  readonly team: string;
  readonly alignment?: DivineWordAlignment;
  readonly deity: DeityAffiliationInput;
  readonly effectiveCasterLevel?: number;
  readonly effectiveSpellLevel?: number;
  readonly spellSaveDc?: number;
  /** Bônus adicionais de penetração em RM além do NC (ex.: Magia Penetrante +2 / Maior +4). */
  readonly srPenetrationBonus?: number;
  /** Se o conjurador pode fornecer o componente verbal (V). */
  readonly canSpeak?: TriState;
  /** Se o conjurador está dentro de área de `Silêncio` (bloqueia componente V). */
  readonly inSilenceZone?: TriState;
  /** Dados próprios do conjurador para autoavaliação na área (0 pés, nunca autoexcluído). */
  readonly hitDice?: number;
  readonly creatureType?: CreatureType;
  readonly subtypes?: readonly CreatureSubtype[];
  readonly canHear?: TriState;
  readonly isDeafened?: TriState;
  /** Somente para prévia hipotética pós-gate verbal 20% pelo host, preservando audição real do conjurador como alvo. */
  readonly verbalDeafnessGateResolved?: boolean;
  readonly spellResistance?: SpellResistanceInput;
  readonly immunities?: TargetImmunitiesInput;
  readonly willSaveBonus?: number;
}

export interface DivineWordTargetInput {
  readonly actorId: string;
  readonly labelPt: string;
  readonly team: string;
  readonly isAllyOfCaster: boolean;
  readonly isCasterSelf?: boolean;
  /** Distância real de dispersão (contornando esquinas) em pés a partir do conjurador. */
  readonly distanceFeet?: number;
  /** Linha de Efeito válida da dispersão (não confundir com Linha de Visão). */
  readonly hasLineOfEffect?: TriState;
  readonly alignment?: DivineWordAlignment;
  /** Dados de Vida reais (inclui frações > 0 como 0.25 ou 0.5; 0 ou ausente exige adjudicação). */
  readonly hitDice?: number;
  readonly creatureType?: CreatureType;
  readonly subtypes?: readonly CreatureSubtype[];
  readonly homePlaneId?: string;
  /** Subtipo extraplanar explícito quando fornecido pelo host (cruzado com plano natal/atual). */
  readonly isExtraplanar?: TriState;
  readonly canHear?: TriState;
  readonly isDeafened?: TriState;
  readonly inSilenceZone?: TriState;
  readonly spellResistance?: SpellResistanceInput;
  readonly willSaveBonus?: number;
  readonly immunities?: TargetImmunitiesInput;
  readonly perception?: TargetPerceptionInput;
}

export interface DivineWordCastRequest {
  readonly contractVersion?: typeof R4_DIVINE_WORDS_CONTRACT_VERSION;
  readonly proposalId: string;
  readonly authority: RequestAuthority;
  readonly spellId: DivineWordSpellId;
  readonly castingSource: CastingSourceInput;
  readonly caster: DivineWordCasterInput;
  readonly planarContext: PlanarContextInput;
  readonly targets: readonly DivineWordTargetInput[];
}

export type IssueSeverity = "blocking" | "adjudication" | "info";

export interface RuleIssue {
  readonly code: string;
  readonly severity: IssueSeverity;
  readonly scope: "cast" | "target" | "effect" | "banishment";
  readonly targetActorId?: string;
  readonly effectKind?: DivineWordEffectKind;
  readonly messagePt: string;
  readonly srdReference: string;
  /** Indica apenas metadado informativo para R4-B; R4-A NUNCA relaxa regra global. */
  readonly allowsFutureScopedGmException?: boolean;
}

export interface CastEligibilityReport {
  readonly status: "legal" | "blocked" | "requires-adjudication";
  readonly rawSrdLegal: boolean;
  readonly issues: readonly RuleIssue[];
  readonly alignmentCheckSummaryPt: string;
}

export type EffectEvaluationStatus = "applicable" | "immune" | "requires-adjudication";

export type KilledDisposition =
  | "living-killed"
  | "undead-destroyed"
  | "requires-adjudication-nonliving-or-unknown";

export interface TargetEffectPlanItem {
  readonly kind: DivineWordEffectKind;
  readonly status: EffectEvaluationStatus;
  readonly duration: DurationSpec;
  readonly durationRollId?: string;
  readonly magnitudeDice?: DiceExpression;
  readonly magnitudeRollId?: string;
  readonly appliesHelpless?: boolean;
  readonly mindAffecting: boolean;
  readonly enchantmentSubEffect: boolean;
  readonly killedDisposition?: KilledDisposition;
  readonly reasonCode: string;
  readonly reasonPt: string;
  readonly srdReference: string;
  readonly notesPt: readonly string[];
}

export type BanishmentPlanStatus =
  | "applicable"
  | "not-applicable"
  | "immune"
  | "blocked-by-dimensional-anchor"
  | "requires-adjudication";

export interface TargetBanishmentPlan {
  readonly status: BanishmentPlanStatus;
  readonly independentOfHearing: true;
  readonly saveRollId?: string;
  readonly willPenalty: -4;
  readonly spellSaveDc?: number;
  readonly negatesOnlyBanishment: true;
  readonly returnLockoutHours: 24;
  readonly returnLockoutMinutes: 1440;
  readonly returnLockoutRounds: 14400;
  readonly returnLockoutSeconds: 86400;
  readonly countsAsDeath: false;
  readonly dropsLoot: false;
  readonly reasonCode: string;
  readonly reasonPt: string;
  readonly srdReference: string;
}

export type TargetOverallPlanStatus =
  | "unaffected"
  | "eligible-for-resolution"
  | "requires-adjudication";

export type TargetSrPlanStatus =
  | "not-needed"
  | "sr-check-required"
  | "auto-resisted-spell-immunity"
  | "requires-adjudication";

export interface TargetPlan {
  readonly actorId: string;
  readonly labelPt: string;
  readonly team: string;
  readonly isAllyOfCaster: boolean;
  readonly isCasterSelf: boolean;
  readonly autoIncludedCasterSelf: boolean;
  readonly perception: TargetPerceptionInput;
  readonly status: TargetOverallPlanStatus;
  readonly unaffectedReasonCode?: string;
  readonly unaffectedReasonPt?: string;
  readonly hdBand?: DivineWordHdBand;
  readonly effectiveTargetHd?: number;
  readonly effectiveTargetAlignment?: DivineWordAlignment;
  readonly alignmentQualified?: boolean;
  readonly mainPackageStatus: "applicable" | "blocked-by-hearing" | "blocked-by-silence" | "immune-sonic" | "unaffected" | "requires-adjudication";
  readonly mainPackageReasonPt: string;
  readonly mainEffects: readonly TargetEffectPlanItem[];
  readonly banishment: TargetBanishmentPlan;
  readonly spellResistance: {
    readonly status: TargetSrPlanStatus;
    readonly srRollId?: string;
    readonly targetSr?: number;
    readonly casterCheckBonus?: number;
    readonly reasonPt: string;
  };
  readonly issues: readonly RuleIssue[];
}

export interface SrCheckPlanItem {
  readonly rollId: string;
  readonly targetActorId: string;
  readonly targetSr: number;
  readonly effectiveCasterLevel: number;
  readonly srPenetrationBonus: number;
  readonly totalBonus: number;
  readonly sharedAcrossMainAndBanishment: true;
  readonly natural1AutoFail: false;
  readonly natural20AutoSuccess: false;
}

export interface BanishmentWillSavePlanItem {
  readonly rollId: string;
  readonly targetActorId: string;
  readonly contingentOnSrRollId?: string;
  readonly saveType: "will";
  readonly savePenalty: -4;
  readonly targetWillBonus?: number;
  readonly spellSaveDc: number;
  readonly negatesOnlyBanishment: true;
  readonly natural1AutoFail: true;
  readonly natural20AutoSuccess: true;
}

export interface VariableRollPlanItem {
  readonly rollId: string;
  readonly kind: "duration" | "magnitude";
  readonly targetActorId: string;
  readonly effectKind: DivineWordEffectKind;
  readonly contingentOnSrRollId?: string;
  readonly dice: DiceExpression;
  readonly minValue: number;
  readonly maxValue: number;
  readonly unit: DurationUnit | "strength-penalty-points";
}

export interface DivineWordPhasePlan {
  readonly phase1SpellResistance: readonly SrCheckPlanItem[];
  readonly phase2BanishmentWillSaves: readonly BanishmentWillSavePlanItem[];
  readonly phase3VariableRolls: readonly VariableRollPlanItem[];
  readonly phase4SettlementMode: "pure-proposal-only-no-engine-mutation";
}

export interface ResourceCommitmentProposal {
  readonly spendsResourcesNow: false;
  readonly mustNotSpendResources: boolean;
  readonly requiredSpellCircle: number | null;
  readonly sourceKind: CastingSourceKind;
  readonly listOrDomainId?: string;
  readonly requiresHostAtomicDeductionOnCommit: true;
}

export type ProposalStatus = "ready-for-resolution" | "blocked" | "requires-adjudication";

export interface DivineWordProposal {
  readonly contractVersion: typeof R4_DIVINE_WORDS_CONTRACT_VERSION;
  readonly proposalId: string;
  readonly spellId: DivineWordSpellId;
  readonly spellSpec: DivineWordSpellSpec;
  readonly status: ProposalStatus;
  readonly mutatesEngineState: false;
  readonly promotesCompendiumBadge: false;
  readonly activatesRuntimeCasting: false;
  readonly effectiveCasterLevel: number | null;
  readonly effectiveSpellLevel: number | null;
  readonly spellSaveDc: number | null;
  readonly eligibility: CastEligibilityReport;
  readonly resourceCommitment: ResourceCommitmentProposal;
  readonly targets: readonly TargetPlan[];
  readonly phasePlan: DivineWordPhasePlan;
  readonly issues: readonly RuleIssue[];
  readonly replayFingerprint: string;
}

/** Entradas determinísticas fornecidas pelo host/RNG autoritativo (sem Math.random). */
export interface SrRollOutcomeInput {
  readonly naturalD20: number;
}

export interface WillSaveRollOutcomeInput {
  readonly naturalD20: number;
}

export interface VariableRollOutcomeInput {
  readonly total: number;
  readonly diceBreakdown?: readonly number[];
}

export interface DivineWordResolutionInput {
  readonly srRolls?: Readonly<Record<string, SrRollOutcomeInput>>;
  readonly banishmentWillSaves?: Readonly<Record<string, WillSaveRollOutcomeInput>>;
  readonly variableRolls?: Readonly<Record<string, VariableRollOutcomeInput>>;
}

export interface ResolvedEffectOutcome {
  readonly kind: DivineWordEffectKind;
  readonly status:
    | "applied-in-proposal"
    | "resisted-by-sr"
    | "immune"
    | "awaiting-sr"
    | "awaiting-roll"
    | "requires-adjudication"
    | "invalid-roll";
  readonly duration?: ExactResolvedDuration;
  readonly strengthPenaltyPoints?: number;
  readonly appliesHelpless?: boolean;
  readonly mindAffecting: boolean;
  readonly enchantmentSubEffect: boolean;
  readonly killedDisposition?: KilledDisposition;
  readonly reasonPt: string;
}

export interface ResolvedBanishmentOutcome {
  readonly status:
    | "banished-in-proposal"
    | "negated-by-will-save"
    | "resisted-by-sr"
    | "not-applicable"
    | "immune"
    | "blocked-by-dimensional-anchor"
    | "awaiting-sr"
    | "awaiting-will-save"
    | "requires-adjudication"
    | "invalid-roll";
  readonly willSaveResult?: {
    readonly naturalD20: number;
    readonly willBonus: number;
    readonly penalty: -4;
    readonly total: number;
    readonly dc: number;
    readonly natural1AutoFail: boolean;
    readonly natural20AutoSuccess: boolean;
    readonly succeeded: boolean;
  };
  readonly returnLockoutHours: 24;
  readonly returnLockoutRounds: 14400;
  readonly returnLockoutSeconds: 86400;
  readonly countsAsDeath: false;
  readonly dropsLoot: false;
  readonly reasonPt: string;
}

export interface ResolvedTargetOutcome {
  readonly actorId: string;
  readonly labelPt: string;
  readonly team: string;
  readonly isAllyOfCaster: boolean;
  readonly isCasterSelf: boolean;
  readonly perception: TargetPerceptionInput;
  readonly status:
    | "unaffected"
    | "resisted-by-sr"
    | "resolved-in-proposal"
    | "partially-pending-rolls"
    | "requires-adjudication"
    | "invalid-roll-input";
  readonly srResult?: {
    readonly required: boolean;
    readonly status: "not-needed" | "overcome" | "resisted" | "auto-resisted-spell-immunity" | "awaiting-sr" | "requires-adjudication" | "invalid-roll";
    readonly naturalD20?: number;
    readonly bonus?: number;
    readonly total?: number;
    readonly targetSr?: number;
  };
  readonly mainEffects: readonly ResolvedEffectOutcome[];
  readonly banishment: ResolvedBanishmentOutcome;
  readonly notesPt: readonly string[];
}

export interface DivineWordCanonicalEvent {
  readonly sequence: number;
  readonly kind:
    | "cast-blocked"
    | "cast-requires-adjudication"
    | "target-unaffected"
    | "target-requires-adjudication"
    | "sr-resolved"
    | "sr-awaiting"
    | "main-effect-proposed"
    | "main-effect-immune"
    | "main-effect-awaiting-roll"
    | "banishment-save-resolved"
    | "banishment-proposed"
    | "banishment-negated"
    | "banishment-awaiting-save"
    | "invalid-roll-rejected";
  readonly targetActorId?: string;
  readonly effectKind?: DivineWordEffectKind;
  readonly summaryPt: string;
}

export type ResolutionStatus =
  | "resolved-proposal"
  | "awaiting-rolls"
  | "blocked"
  | "requires-adjudication"
  | "invalid-resolution-input";

export interface DivineWordResolution {
  readonly contractVersion: typeof R4_DIVINE_WORDS_CONTRACT_VERSION;
  readonly proposalId: string;
  readonly spellId: DivineWordSpellId;
  readonly proposalFingerprint: string;
  readonly status: ResolutionStatus;
  readonly mutatesEngineState: false;
  readonly spendsResourcesNow: false;
  readonly targets: readonly ResolvedTargetOutcome[];
  readonly events: readonly DivineWordCanonicalEvent[];
  readonly validationErrors: readonly string[];
  readonly replayFingerprint: string;
}

export type ProjectionAudience = "gm-host" | "caster-player" | "observer-player";
/** Host-provided viewer-local knowledge. Missing observer context is fail-closed. */
export type ViewerPerceptionByActorId = Readonly<Record<string, TargetPerceptionInput>>;


export interface ProjectedTargetPlan {
  readonly actorId: string;
  readonly publicLabelPt: string;
  readonly isCasterSelf: boolean;
  readonly knowledgeState: "full-host" | "known-partial" | "unknown-stats";
  readonly alignment?: DivineWordAlignment;
  readonly effectiveTargetHd?: number;
  readonly hdBand?: DivineWordHdBand;
  readonly targetSr?: number;
  readonly statusSummaryPt: string;
}

export interface ProjectedDivineWordProposal {
  readonly contractVersion: typeof R4_DIVINE_WORDS_CONTRACT_VERSION;
  readonly proposalId: string;
  readonly spellId: DivineWordSpellId;
  readonly audience: ProjectionAudience;
  readonly status: ProposalStatus | "host-managed";
  readonly targets: readonly ProjectedTargetPlan[];
  readonly publicSummaryPt: string;
}

export interface ProjectedResolvedTarget {
  readonly actorId: string;
  readonly publicLabelPt: string;
  readonly isCasterSelf: boolean;
  readonly knowledgeState: "full-host" | "known-partial" | "unknown-stats";
  readonly observedStatus:
    | "unaffected"
    | "resisted-by-sr"
    | "affected"
    | "pending"
    | "adjudication";
  readonly observableEffectKinds: readonly DivineWordEffectKind[];
  readonly observedBanishment: "banished" | "resisted-or-unaffected" | "pending" | "none";
}

export interface ProjectedDivineWordResolution {
  readonly contractVersion: typeof R4_DIVINE_WORDS_CONTRACT_VERSION;
  readonly proposalId: string;
  readonly spellId: DivineWordSpellId;
  readonly audience: ProjectionAudience;
  readonly status: ResolutionStatus | "host-managed";
  readonly targets: readonly ProjectedResolvedTarget[];
  readonly publicSummaryPt: string;
}
