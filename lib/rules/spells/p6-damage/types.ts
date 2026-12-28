import type { SupportLevel } from "@/lib/data/compendium/schema";
import type {
  Ability,
  CheckOutcome,
  Combatant,
  CombatState,
  Condition,
  DamageType,
  DieRoll,
  Position,
  RollModifier,
  SaveType,
} from "../../types";
import type { SpellRangeSpec } from "../runtime-contract";

/**
 * 12 magias inéditas de dano direto e de área em P6-DANO executáveis com primitivas existentes
 * (sem duplicar P0–P2, R1, R2, R4, P3, P3B, P4 ou P5).
 *
 * - 7 da lista candidata inicial (`polar-ray`, `searing-light`, `shout`, `shout-greater`,
 *   `sunburst`, `delayed-blast-fireball` [detonação imediata], `meteor-swarm`)
 * - 5 de dano imediato P6 não reservadas (`horrid-wilting`, `harm`, `inflict-minor-wounds`,
 *   `freezing-sphere` [explosão imediata], `blight`)
 */
export const P6_EXECUTABLE_DAMAGE_SPELL_IDS = [
  "polar-ray",
  "searing-light",
  "shout",
  "shout-greater",
  "sunburst",
  "delayed-blast-fireball",
  "meteor-swarm",
  "horrid-wilting",
  "harm",
  "inflict-minor-wounds",
  "freezing-sphere",
  "blight",
] as const;

export type P6ExecutableDamageSpellId = (typeof P6_EXECUTABLE_DAMAGE_SPELL_IDS)[number];

/**
 * 11 IDs P6-DANO integrados ao runtime compartilhado (compatíveis com o motor atual sem
 * novo payload de ação; `meteor-swarm` aguarda seletor de 4 esferas e `CombatAction.meteorSpheres`).
 */
export const P6_DAMAGE_RUNTIME_SPELL_IDS = [
  "polar-ray",
  "searing-light",
  "shout",
  "shout-greater",
  "sunburst",
  "delayed-blast-fireball",
  "horrid-wilting",
  "harm",
  "inflict-minor-wounds",
  "freezing-sphere",
  "blight",
] as const;

export type P6DamageRuntimeSpellId = (typeof P6_DAMAGE_RUNTIME_SPELL_IDS)[number];

/**
 * 5 candidatas da triagem P6-DANO mantidas explicitamente como ESPECIAIS / BLOQUEADAS
 * por dependerem de primitivas de runtime ainda ausentes (arma conjurada persistente,
 * cargas que consomem duração, cubos moldáveis 1 rodada, raios recorrentes em turnos
 * futuros ou tabela prismática com Insanidade/banimento planar).
 */
export const P6_BLOCKED_SPECIAL_SPELL_IDS = [
  "flame-blade",
  "produce-flame",
  "fire-storm",
  "sunbeam",
  "prismatic-spray",
] as const;

export type P6BlockedSpecialSpellId = (typeof P6_BLOCKED_SPECIAL_SPELL_IDS)[number];

export const P6_ALL_AUDITED_SPELL_IDS = [
  ...P6_EXECUTABLE_DAMAGE_SPELL_IDS,
  ...P6_BLOCKED_SPECIAL_SPELL_IDS,
] as const;

export type P6AuditedSpellId = (typeof P6_ALL_AUDITED_SPELL_IDS)[number];

export type P6DamageFamily =
  | "direct-ray"
  | "sonic-cone"
  | "radiant-burst"
  | "fire-spread"
  | "meteor-swarm"
  | "cold-burst"
  | "multi-target-desiccation"
  | "touch-negative-energy"
  | "touch-plant-desiccation";

export type P6PayloadVisibility = "host-private" | "viewer-redacted";

export interface P6ParserDiscrepancyNote {
  shardFieldsMalformed: readonly string[];
  srdAuthoritativeRulePt: string;
}

export interface P6SrdSourceRef {
  collection: "Revised System Reference Document v3.5";
  file: string;
  anchor: string;
  commit: "c7f30a0ce11a579f75456746f278a4c75f67b4c1";
}

export interface P6SpellSpec {
  id: P6ExecutableDamageSpellId;
  family: P6DamageFamily;
  /** Coincide exatamente com `namePt` do shard local fixado (`spells.json`). */
  namePt: string;
  nameEn: string;
  school: "evocation" | "necromancy";
  descriptors: readonly string[];
  levelsByList: Readonly<Record<string, number>>;
  defaultCircle: number;
  castingTimePt: "1 ação padrão";
  castingTimeRounds: 1;
  rangeSpec: SpellRangeSpec;
  targetingKind: "ray" | "touch" | "cone" | "burst" | "spread" | "multi-target-spread";
  areaGeometry?: {
    shape: "cone" | "burst" | "spread" | "multi-sphere-spread";
    radiusFeet?: number;
    lengthFeet?: number;
    sphereCount?: number;
    maxSpreadBetweenTargetsFeet?: number;
  };
  durationKind: "instantaneous" | "rounds-immediate-subset";
  components: {
    verbal: boolean;
    somatic: boolean;
    material: boolean;
    focus: boolean;
    divineFocus: boolean;
    expensiveMaterialCostGp?: number;
    xpCost?: number;
  };
  attackRoll: {
    required: boolean;
    kind: "none" | "ranged-touch" | "melee-touch" | "optional-ranged-touch-per-sphere";
    allowsCritical: boolean;
    critRange?: 20;
    critMultiplier?: 2;
    critScopePt: string;
  };
  save: {
    type: SaveType | "none";
    effect: "none" | "half" | "negates" | "partial";
    evasionEligible: boolean;
    /** SRD 3.5: efeitos que também afetam objetos não são anulados pela imunidade a Fortitude de mortos-vivos/constructos. */
    affectsObjects: boolean;
    textPt: string;
  };
  spellResistance: {
    applies: boolean;
    /** SRD 3.5: 1 teste de RM por alvo/conjuração, mesmo em múltiplos meteoros. */
    singleCheckPerTarget: true;
    textPt: string;
  };
  damageProfile: {
    primaryType: DamageType;
    secondaryType?: DamageType;
    ignoresDamageReduction: true;
    formulaSummaryPt: string;
    capSummaryPt: string;
  };
  allyPolicy: {
    hitsAlliesInArea: boolean;
    hitsSelfInArea: boolean;
    canTargetWillingAlly: boolean;
    notePt: string;
  };
  /** Selo honesto preservado: P6-DANO não promove badges sem integração e homologação E2E. */
  honestCatalogSupport: SupportLevel;
  srdSource: P6SrdSourceRef;
  parserDiscrepancy?: P6ParserDiscrepancyNote;
  deferredModesPt?: readonly string[];
}

export interface P6BlockedSpellSpec {
  id: P6BlockedSpecialSpellId;
  namePt: string;
  nameEn: string;
  school: "evocation";
  descriptors: readonly string[];
  levelsByList: Readonly<Record<string, number>>;
  castingTimePt: string;
  rangeSpec: SpellRangeSpec;
  durationTextPt: string;
  honestCatalogSupport: "reference";
  srdSource: P6SrdSourceRef;
  parserDiscrepancy?: P6ParserDiscrepancyNote;
  missingPrimitives: readonly string[];
  blockedReasonPt: string;
  srdSummaryPt: string;
}

// ============================================================================
// CONTEXTOS AUTORITATIVOS DE EXECUÇÃO, PERCEPÇÃO, ORIGEM E TRAÇOS DE ALVO
// ============================================================================

export interface P6AuthoritativePerceptionContext {
  verifiedByHost: true;
  viewerActorId: string;
  visionRevision: string;
  perceivedCombatantIds: ReadonlySet<string> | readonly string[];
}

export interface P6HostVerifiedOriginContext {
  verifiedByHost: true;
  grantedDomainIds?: readonly string[];
  canonicalProgressionListId?: string;
  canonicalCasterLevelOverride?: number;
}

export interface P6FrozenRollPlan {
  readonly visibility: "host-private";
  readonly planId: string;
  readonly actionId: string;
  readonly stateRevision: string;
  readonly spellId: P6ExecutableDamageSpellId;
  readonly casterId: string;
  readonly preparedEntryId?: string;
  readonly effectiveCasterLevel: number;
  readonly saveDc: number;
  readonly targetSnapshotIds: readonly string[];
  readonly requiredRollKeys: readonly string[];
  readonly boundRollSourceIds?: Readonly<Record<string, string>>;
  readonly fingerprint: string;
}

export interface P6ExecutionReceipt {
  readonly actionId: string;
  readonly stateRevision: string;
  readonly planFingerprint: string;
  readonly consumedRollSourceIds: readonly string[];
  readonly idempotencyKey: string;
}

export interface P6ActionExecutionContext {
  actionId: string;
  stateRevision: string;
  appliedActionIds?: ReadonlySet<string> | readonly string[];
  consumedRollSourceIds?: ReadonlySet<string> | readonly string[];
  frozenPlan?: P6FrozenRollPlan;
}

export interface P6CastOriginRequest {
  castMode: "prepared" | "spontaneous";
  preparedEntryId?: string;
  listId?: string;
  slotCircle?: number;
}

export interface P6ValidatedOrigin {
  spellId: P6ExecutableDamageSpellId;
  castMode: "prepared" | "spontaneous";
  listId: string;
  effectiveCircle: number;
  slotCircleSpent: number;
  spellAbility: Ability;
  rawCasterLevel: number;
  negativeLevelPenalty: number;
  effectiveCasterLevel: number;
  saveDc: number;
  dcBreakdown: {
    base: 10;
    spellCircle: number;
    abilityModifier: number;
    spellFocusBonus: number;
  };
  preparedEntryId?: string;
  domainRestricted: boolean;
  viaAnyspell: boolean;
  anyspellArcaneSpellFailurePercent?: number;
  snapshotPolicy: "encounter-frozen-snapshot";
}

export interface P6AooAndAntimagicContract {
  provokesAoo: boolean;
  threatenedByIds: readonly string[];
  defensiveRequested: boolean;
  defensiveConcentrationDc?: number;
  casterInAntimagic: boolean;
  casterSilenced: boolean;
}

/**
 * Metadados estruturados fornecidos exclusivamente pelo host/bestiário (JAMAIS inferidos por nome).
 */
export interface P6TargetHostTraits {
  /** Criatura cristalina (ex.: crysmal) — sofre 1d6/NC em Shout / Greater Shout. */
  crystalline?: boolean;
  /** Morto-vivo particularmente vulnerável à luz intensa (ex.: vampiro, sombra, espectro) — 1d8/NC em Searing Light. */
  brightLightVulnerable?: boolean;
  /** Criatura para a qual luz solar é prejudicial ou antinatural — dano dobrado em Sunburst. */
  sunlightHarmfulOrUnnatural?: boolean;
  /** Morto-vivo destruído por luz intensa ao falhar em Reflexos (ex.: vampiro, bodak) em Sunburst. */
  destroyedByBrightLight?: boolean;
  /** Fungo, bolor, limo ou gosma tratado como morto-vivo pela luz UV de Sunburst. */
  ultravioletVulnerable?: boolean;
  /** Elemental da água (subtipo Water) — sofre 1d8/NC em Horrid Wilting e Freezing Sphere. */
  waterElemental?: boolean;
  /** Criatura do tipo Planta explícita (complementa `creatureType` contendo "plant"). */
  plantCreature?: boolean;
  /** Criatura voluntária que abaixa RM conscientemente (ex.: morto-vivo aliado em Harm / Inflict Minor Wounds). */
  loweredSrVoluntarily?: boolean;
  /** Criatura voluntária que dispensa ataque de toque e TR (ex.: morto-vivo aliado em Harm / Inflict Minor Wounds). */
  willingTarget?: boolean;
}

// ============================================================================
// ROLAGENS AUTORITATIVAS INJETADAS (ZERO Math.random)
// ============================================================================

export type P6RollResolutionSource =
  | "manual"
  | "timeout"
  | "delegated"
  | "auto-ai"
  | "deterministic-fixture";

export interface P6AuthoritativeDiceRoll {
  rollSourceId: string;
  /** Chave lógica do pedido (`rollKey`), obrigatória quando uma ação exige mais de um roll de dados. */
  rollKey?: string;
  dieSides: number;
  rolls: readonly number[];
  resolutionSource?: P6RollResolutionSource;
}

export interface P6AuthoritativeD20Roll {
  rollSourceId: string;
  rollKey?: string;
  targetId: string;
  naturalRoll: number;
  resolutionSource?: P6RollResolutionSource;
}

export interface P6AuthoritativeSaveRoll extends P6AuthoritativeD20Roll {
  saveType: SaveType;
  bonusOverride?: number;
  modifiersOverride?: readonly RollModifier[];
}

export interface P6AuthoritativePercentileRoll {
  rollSourceId: string;
  rollKey?: string;
  targetId: string;
  percentile: number;
  resolutionSource?: P6RollResolutionSource;
}

export interface P6ProvidedRolls {
  srChecks?: readonly P6AuthoritativeD20Roll[];
  touchAttacks?: readonly P6AuthoritativeD20Roll[];
  critConfirms?: readonly P6AuthoritativeD20Roll[];
  fortificationChecks?: readonly P6AuthoritativePercentileRoll[];
  blinkMissChecks?: readonly P6AuthoritativePercentileRoll[];
  damageRolls?: readonly P6AuthoritativeDiceRoll[];
  saves?: readonly P6AuthoritativeSaveRoll[];
  durationRolls?: readonly P6AuthoritativeDiceRoll[];
}

// ============================================================================
// REQUISITOS DE ROLAGEM (HOST-PRIVATE)
// ============================================================================

export type P6HostPrivateRollRequirement =
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "spell-resistance";
      spellId: P6ExecutableDamageSpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      casterLevel: number;
      penetrationBonus: number;
      effectiveSr: number;
      naturalAutoApplies: false;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "touch-attack";
      spellId: P6ExecutableDamageSpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      attackKind: "ranged-touch" | "melee-touch";
      attackBonus: number;
      touchAc: number;
      coverBonus: number;
      allowsCritical: boolean;
      sphereIndex?: number;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "crit-confirm";
      spellId: P6ExecutableDamageSpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      attackKind: "ranged-touch" | "melee-touch";
      attackBonus: number;
      touchAc: number;
      sphereIndex?: number;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "fortification";
      spellId: P6ExecutableDamageSpellId;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      fortificationPercent: number;
      sphereIndex?: number;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "blink-miss";
      spellId: P6ExecutableDamageSpellId;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      missChancePercent: number;
      sphereIndex?: number;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "damage";
      spellId: P6ExecutableDamageSpellId;
      diceCount: number;
      dieSides: number;
      flatBonus: number;
      formula: string;
      damageType: DamageType;
      isCriticalExtra?: boolean;
      targetId?: string;
      perceivedByCaster?: boolean;
      sphereIndex?: number;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "save";
      spellId: P6ExecutableDamageSpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      saveType: SaveType;
      dc: number;
      evasionEligible: boolean;
      affectsObjects: boolean;
      sphereIndex?: number;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "duration";
      spellId: P6ExecutableDamageSpellId;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      condition: Condition;
      diceCount: number;
      dieSides: number;
      formula: string;
      reasonPt: string;
    };

// ============================================================================
// REGISTROS DE RESOLUÇÃO, EVENTOS E MITIGAÇÃO
// ============================================================================

export interface P6SrResolutionRecord {
  checked: boolean;
  immuneBySpellImmunity: boolean;
  effectiveSr: number;
  resisted: boolean;
  naturalRoll?: number;
  casterLevel?: number;
  penetrationBonus?: number;
  total?: number;
  rollSourceId?: string;
  loweredVoluntarily?: boolean;
}

export interface P6TouchAttackResolutionRecord {
  attackKind: "ranged-touch" | "melee-touch";
  naturalRoll: number;
  attackBonus: number;
  total: number;
  touchAc: number;
  coverBonus: number;
  hit: boolean;
  autoHit?: boolean;
  autoMiss?: boolean;
  blinkMissed?: boolean;
  critThreat: boolean;
  critImmuneReasonPt?: string;
  critConfirmNatural?: number;
  critConfirmTotal?: number;
  critConfirmed: boolean;
  critNegatedByFortification?: boolean;
  rollSourceId: string;
  critConfirmRollSourceId?: string;
}

export interface P6SaveResolutionRecord {
  saveType: SaveType;
  dc: number;
  status: "passed" | "failed" | "immune" | "skipped";
  immuneReason?: string;
  naturalRoll?: number;
  bonus?: number;
  total?: number;
  modifiers?: readonly RollModifier[];
  evasionApplied?: "evasion" | "improved-evasion";
  rollSourceId?: string;
}

export interface P6EnergyAbsorptionDelta {
  effectId: string;
  damageType: DamageType;
  consumed: number;
  remainingAfter: number;
}

export interface P6EnergyMitigationBreakdown {
  damageType: DamageType;
  rawAmount: number;
  immune: boolean;
  absorbedByProtection: number;
  reducedByResistance: number;
  resistanceApplied: number;
  vulnerabilityAdded: number;
  finalAmount: number;
  suppressesRegeneration: boolean;
  notes: readonly string[];
  absorptionDeltas: readonly P6EnergyAbsorptionDelta[];
}

export interface P6PlannedConditionEffect {
  condition: Condition;
  durationKind: "rounds" | "permanent";
  durationRounds: number | null;
  dispellable: boolean;
  sourceLabelPt: string;
  immuneReasonPt?: string;
  applied: boolean;
}

export interface P6DispelledDarknessEffect {
  sourceId: string;
  carrierCombatantId?: string;
  spellId: string;
  spellLevel: number;
  labelPt: string;
}

export interface P6HostPrivatePlannedEvent {
  visibility: "host-private";
  hiddenFromPlayers: boolean;
  containsSecretDcOrSr: boolean;
  type:
    | "spell-resistance"
    | "touch-attack"
    | "save"
    | "damage"
    | "heal"
    | "condition"
    | "destroy"
    | "dispel-darkness"
    | "info";
  actorId: string;
  targetId?: string;
  tag?: string;
  dice?: readonly DieRoll[];
  bonus?: number;
  dc?: number;
  total?: number;
  dealt?: number;
  healed?: number;
  check?: CheckOutcome;
  messagePt: string;
}

// ============================================================================
// RESULTADOS DE FALHA / VALIDAÇÃO
// ============================================================================

export type P6ValidationErrorCode =
  | "EXECUTION_CONTEXT_REQUIRED"
  | "PERCEPTION_CONTEXT_REQUIRED"
  | "HOST_ORIGIN_CONTEXT_REQUIRED"
  | "DUPLICATE_ACTION"
  | "PLAN_REVISION_MISMATCH"
  | "FROZEN_PLAN_MISMATCH"
  | "DUPLICATE_ROLL_SOURCE"
  | "ROLL_SOURCE_ALREADY_CONSUMED"
  | "INVALID_ORIGIN"
  | "PREPARED_ENTRY_UNAVAILABLE"
  | "CIRCLE_NOT_UNLOCKED"
  | "ABILITY_TOO_LOW"
  | "FORM_BLOCKS_CASTING"
  | "CASTER_IN_ANTIMAGIC"
  | "CASTER_SILENCED"
  | "TARGET_NOT_PERCEIVED"
  | "TARGET_NOT_FOUND"
  | "TARGET_DEAD"
  | "TARGET_INVALID_TYPE"
  | "DUPLICATE_TARGET"
  | "OUT_OF_RANGE"
  | "SPREAD_EXCEEDED"
  | "NO_LINE_OF_SIGHT"
  | "NO_LINE_OF_EFFECT"
  | "INVALID_AREA_GEOMETRY"
  | "INVALID_ROLL_PAYLOAD"
  | "DELAYED_BEAD_RUNTIME_PENDING"
  | "FREEZING_SPHERE_MODE_UNSUPPORTED"
  | "SPELL_BLOCKED_MISSING_PRIMITIVES";

export interface P6ValidationFailure {
  ok: false;
  visibility: "host-private";
  status: "invalid" | "blocked";
  code: P6ValidationErrorCode;
  error: string;
  shouldSpendSlot: false;
  shouldSpendAction: false;
  events: readonly [];
  aooContract?: P6AooAndAntimagicContract;
  missingPrimitives?: readonly string[];
}

// ============================================================================
// OUTCOMES POR ALVO E RESULTADO UNIFICADO (HOST-PRIVATE)
// ============================================================================

export interface P6TargetOutcome {
  targetId: string;
  targetName: string;
  isAlly: boolean;
  isSelf: boolean;
  perceivedByCaster: boolean;
  status:
    | "damaged"
    | "healed"
    | "destroyed"
    | "missed"
    | "resisted"
    | "immune"
    | "suppressed-antimagic"
    | "blocked-silence"
    | "evaded";
  sr?: P6SrResolutionRecord;
  touchAttack?: P6TouchAttackResolutionRecord;
  save?: P6SaveResolutionRecord;
  damageType?: DamageType;
  rawDamage: number;
  finalDamage: number;
  /** Em `harm`, dano efetivamente aplicável respeitando piso mínimo de 1 PV do alvo. */
  clampedToMinOneHp?: boolean;
  hpFloorApplied?: number;
  energyMitigation?: P6EnergyMitigationBreakdown;
  healedAmount?: number;
  clearsConditions?: readonly Condition[];
  clearsAbilityDamage?: boolean;
  destroyedByBrightLight?: boolean;
  conditionsApplied: readonly P6PlannedConditionEffect[];
  sphereBreakdowns?: readonly P6MeteorSphereTargetBreakdown[];
  notes: readonly string[];
}

export interface P6MeteorSphereSpecInput {
  sphereIndex: 0 | 1 | 2 | 3;
  /** Se informado, tenta ataque de toque à distância contra esta criatura (2d6 contusão + sem Reflexos nesta esfera). */
  directTargetId?: string;
  /** Ponto alvo da explosão (obrigatório quando `directTargetId` é omitido). */
  destination?: Position;
  destinationElevationFeet?: number;
}

export interface P6MeteorSphereTargetBreakdown {
  sphereIndex: 0 | 1 | 2 | 3;
  impactPosition: Position;
  directTargetAttempted: boolean;
  directHit: boolean;
  bludgeoningRaw: number;
  bludgeoningFinal: number;
  touchAttack?: P6TouchAttackResolutionRecord;
  fireSave?: P6SaveResolutionRecord;
  fireMitigation?: P6EnergyMitigationBreakdown;
  fireRaw: number;
  fireFinal: number;
}

export interface P6BaseResolutionRequest {
  state: CombatState;
  actor: Combatant;
  origin: P6CastOriginRequest;
  execution: P6ActionExecutionContext;
  perception: P6AuthoritativePerceptionContext;
  hostOrigin?: P6HostVerifiedOriginContext;
  targetTraitsById?: Readonly<Record<string, P6TargetHostTraits>>;
  defensive?: boolean;
  rolls?: P6ProvidedRolls;
}

export interface P6DirectRayRequest extends P6BaseResolutionRequest {
  spellId: "polar-ray" | "searing-light";
  targetId: string;
}

export interface P6TouchNecromancyRequest extends P6BaseResolutionRequest {
  spellId: "harm" | "inflict-minor-wounds" | "blight";
  targetId: string;
}

export interface P6HorridWiltingRequest extends P6BaseResolutionRequest {
  spellId: "horrid-wilting";
  targetIds: readonly string[];
}

export interface P6ConeShoutRequest extends P6BaseResolutionRequest {
  spellId: "shout" | "shout-greater";
  towardPosition?: Position;
  focusTargetId?: string;
  towardElevationFeet?: number;
}

export interface P6BurstAreaRequest extends P6BaseResolutionRequest {
  spellId: "sunburst" | "delayed-blast-fireball" | "freezing-sphere";
  originPosition?: Position;
  focusTargetId?: string;
  originElevationFeet?: number;
  /** Exclusivo de `delayed-blast-fireball`: `0` executa imediatamente; `1..5` falha fechado até primitiva de conta atrasada. */
  delayRounds?: number;
  /** Exclusivo de `freezing-sphere`: apenas `"immediate-burst"` executa com primitivas existentes. */
  freezingSphereMode?: "immediate-burst" | "freeze-water" | "hold-charge";
}

export interface P6MeteorSwarmRequest extends P6BaseResolutionRequest {
  spellId: "meteor-swarm";
  spheres: readonly P6MeteorSphereSpecInput[];
}

export type P6DamageResolutionRequest =
  | P6DirectRayRequest
  | P6TouchNecromancyRequest
  | P6HorridWiltingRequest
  | P6ConeShoutRequest
  | P6BurstAreaRequest
  | P6MeteorSwarmRequest;

export type P6HostPrivateResolutionResult =
  | P6ValidationFailure
  | {
      ok: true;
      visibility: "host-private";
      status: "needs-rolls";
      spellId: P6ExecutableDamageSpellId;
      origin: P6ValidatedOrigin;
      aooContract: P6AooAndAntimagicContract;
      shouldSpendSlot: false;
      shouldSpendAction: false;
      frozenPlan: P6FrozenRollPlan;
      requiredRolls: readonly P6HostPrivateRollRequirement[];
      events: readonly [];
      /** Metadado estritamente privado do host sobre alvos ocultos afetados pela área. */
      gmHiddenTargetCount: number;
    }
  | {
      ok: true;
      visibility: "host-private";
      status: "resolved";
      spellId: P6ExecutableDamageSpellId;
      origin: P6ValidatedOrigin;
      aooContract: P6AooAndAntimagicContract;
      shouldSpendSlot: true;
      shouldSpendAction: true;
      executionReceipt: P6ExecutionReceipt;
      targetOutcomes: readonly P6TargetOutcome[];
      burnedObscuringMistCells?: readonly string[];
      dispelledDarknessEffects?: readonly P6DispelledDarknessEffect[];
      events: readonly P6HostPrivatePlannedEvent[];
      gmHiddenOutcomeCount: number;
    };

// ============================================================================
// PROJEÇÃO REDIGIDA PARA CLIENTE (VIEWER-REDACTED)
// ============================================================================

export interface P6ProjectionPolicy {
  viewerRole: "gm" | "player";
  viewerActorId?: string;
  viewerPerceivedCombatantIds?: ReadonlySet<string> | readonly string[];
  hideDcFromPlayers?: boolean;
}

export interface P6PublicRollRequirementDto {
  visibility: "viewer-redacted";
  rollKey: string;
  kind: P6HostPrivateRollRequirement["kind"];
  spellId: P6ExecutableDamageSpellId;
  targetId?: string;
  targetName?: string;
  formula?: string;
  damageType?: DamageType;
  saveType?: SaveType;
  attackKind?: "ranged-touch" | "melee-touch";
  dcVisibility?: "public" | "hidden";
  dc?: number;
  effectiveSr?: number;
  touchAc?: number;
  sphereIndex?: number;
}

export interface P6RedactedTargetOutcomeDto {
  targetId: string;
  targetName: string;
  isAlly: boolean;
  isSelf: boolean;
  status: P6TargetOutcome["status"];
  damageType?: DamageType;
  finalDamage: number;
  healedAmount?: number;
  clampedToMinOneHp?: boolean;
  destroyedByBrightLight?: boolean;
  conditionsApplied: readonly P6PlannedConditionEffect[];
}

export interface P6RedactedEventDto {
  visibility: "viewer-redacted";
  type: P6HostPrivatePlannedEvent["type"];
  actorId: string;
  targetId?: string;
  tag?: string;
  dealt?: number;
  healed?: number;
  messagePt: string;
}

export type P6RedactedResolutionDto =
  | {
      ok: false;
      visibility: "viewer-redacted";
      status: "invalid" | "blocked";
      code: P6ValidationErrorCode;
      error: string;
      shouldSpendSlot: false;
      shouldSpendAction: false;
      missingPrimitives?: readonly string[];
    }
  | {
      ok: true;
      visibility: "viewer-redacted";
      status: "needs-rolls" | "pending-host";
      spellId: P6ExecutableDamageSpellId;
      shouldSpendSlot: false;
      shouldSpendAction: false;
      requiredRolls: readonly P6PublicRollRequirementDto[];
      gmHiddenTargetCount?: number;
    }
  | {
      ok: true;
      visibility: "viewer-redacted";
      status: "resolved";
      spellId: P6ExecutableDamageSpellId;
      shouldSpendSlot: true;
      shouldSpendAction: true;
      targetOutcomes: readonly P6RedactedTargetOutcomeDto[];
      burnedObscuringMistCells?: readonly string[];
      dispelledDarknessEffects?: readonly P6DispelledDarknessEffect[];
      events: readonly P6RedactedEventDto[];
      gmHiddenOutcomeCount?: number;
    };
