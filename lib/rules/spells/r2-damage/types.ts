import type {
  Ability,
  CombatEvent,
  Combatant,
  DieRoll,
  Position,
  RollModifier,
  SaveType,
} from "../../types";
import type { SpellRangeSpec } from "../runtime-contract";
import type { SupportLevel } from "@/lib/data/compendium/schema";

export const R2_INFLICT_MASS_IDS = [
  "inflict-light-wounds-mass",
  "inflict-moderate-wounds-mass",
  "inflict-serious-wounds-mass",
  "inflict-critical-wounds-mass",
] as const;

export type R2InflictMassSpellId = (typeof R2_INFLICT_MASS_IDS)[number];

/** Verified on Arena Online, C5–C8, Chrome desktop and mobile; not a global automation claim. */
export const R2_MASS_ARENA_ONLINE_QA_LIMITATION_PT =
  "Arena Online validada (desktop e mobile): seleção de alvos e espaço preparado exato, RM e Vontade, dano/cura e persistência. Arena Local, História e Mesa/MCP têm integração de motor, mas ainda aguardam homologação completa nessas superfícies; fora de combate permanece sujeito à Mesa.";

export const R2_SPELL_IDS = [
  "shatter",
  ...R2_INFLICT_MASS_IDS,
  "flame-strike",
] as const;

export type R2SpellId = (typeof R2_SPELL_IDS)[number];

export type R2SpellFamily = "shatter" | "inflict-mass" | "flame-strike";

/**
 * Marca explícita de visibilidade para impedir vazamento acidental de estruturas privadas do host
 * (nomes/IDs de ocultos, CDs, RM, posições exatas) em payloads enviados a clientes de jogadores.
 */
export type R2PayloadVisibility = "host-private" | "viewer-redacted";

export interface R2ParserDiscrepancyNote {
  shardFieldsMalformed: readonly string[];
  srdInheritedFrom: string;
  explanationPt: string;
}

export interface R2SpellSpec {
  id: R2SpellId;
  family: R2SpellFamily;
  /** Deve coincidir exatamente com `namePt` do compêndio fixado (`spells.json`). */
  namePt: string;
  nameEn: string;
  school: "evocation" | "necromancy";
  descriptors: readonly string[];
  levelsByList: Readonly<Record<string, number>>;
  defaultCircle: number;
  castingTimePt: "1 ação padrão";
  castingTimeRounds: 1;
  rangeSpec: SpellRangeSpec;
  durationKind: "instantaneous";
  components: {
    verbal: boolean;
    somatic: boolean;
    material: boolean;
    divineFocus: boolean;
    expensiveMaterialCostGp?: number;
    xpCost?: number;
  };
  save: {
    type: SaveType;
    effect: "half" | "negates-or-half";
    evasionEligible: boolean;
    affectsObjects: boolean;
    textPt: string;
  };
  spellResistance: {
    applies: boolean;
    objectApplies?: boolean;
    textPt: string;
  };
  /** Nenhuma magia R2 faz jogada de ataque; logo crítico em dano nunca é permitido (SRD 3.5). */
  requiresAttackRoll: false;
  allowsCriticalDamage: false;
  /** Selo honesto — R2 NÃO promove magias antes da integração e homologação integral. */
  honestCatalogSupport: SupportLevel;
  srdSource: {
    collection: "Revised System Reference Document v3.5";
    file: string;
    anchor: string;
    commit: "c7f30a0ce11a579f75456746f278a4c75f67b4c1";
  };
  /** Divergência verificada no parser do shard local (`spells.json`) corrigida pela spec SRD. */
  parserDiscrepancy?: R2ParserDiscrepancyNote;
  inflictMass?: {
    diceCount: 1 | 2 | 3 | 4;
    dieSides: 8;
    maxClBonus: 25 | 30 | 35 | 40;
    maxTargetsPerCl: 1;
    maxSpreadFeet: 30;
    spontaneousInflictEligible: true;
  };
  shatter?: {
    areaRadiusFeet: 5;
    areaMaxWeightLbPerCl: 1;
    singleObjectMaxWeightLbPerCl: 10;
    crystallineDieSides: 6;
    crystallineMaxDice: 10;
    brittleMaterials: readonly ShatterBrittleMaterial[];
  };
  flameStrike?: {
    dieSides: 6;
    maxDice: 15;
    radiusFeet: 10;
    heightFeet: 40;
    fireFraction: 0.5;
    divineFraction: 0.5;
  };
}

// ============================================================================
// PERCEPÇÃO AUTORITATIVA, ORIGEM VERIFICADA PELO HOST E TRAVA DE PLANO/REVISÃO
// ============================================================================

/**
 * Snapshot autoritativo de percepção computado EXCLUSIVAMENTE pelo host/servidor
 * (projeção de visão, Fog of War, invisibilidade e furtividade).
 * Obrigatório para seleção direta de alvo e para marcar `perceivedByCaster` em área.
 */
export interface R2AuthoritativePerceptionContext {
  verifiedByHost: true;
  /** Deve coincidir exatamente com `actor.id`. */
  viewerActorId: string;
  /** Revisão/época de visão vinculada ao estado atual do encontro. */
  visionRevision: string;
  /** IDs de combatentes efetivamente percebidos pelo conjurador neste instante. */
  perceivedCombatantIds: ReadonlySet<string> | readonly string[];
  /** IDs de objetos explicitamente percebidos (obrigatório para seleção direta de objeto não atendido). */
  perceivedObjectIds?: ReadonlySet<string> | readonly string[];
}

/**
 * Autoridade verificada exclusivamente pelo servidor/host (nunca oriunda de payload do cliente).
 * Impede forjar domínio, NC arbitrário ou autorização de conversão espontânea.
 */
export interface R2HostVerifiedOriginContext {
  verifiedByHost: true;
  /** Domínios efetivamente concedidos à ficha canônica (ex.: `["domain:sun", "domain:strength"]`). */
  grantedDomainIds?: readonly string[];
  /** Autorização canônica verificada pelo servidor para conversão espontânea de Infligir Ferimentos. */
  spontaneousInflictAuthorized?: boolean;
  /** Lista espontânea canônica resolvida pelo servidor quando o ator possui múltiplas progressões espontâneas. */
  canonicalProgressionListId?: string;
  /** Override de NC verificado pelo servidor (ex.: poder de domínio/item mágico canônico). */
  canonicalCasterLevelOverride?: number;
}

/**
 * Contrato de trava de ação, revisão CAS e congelamento de plano/fontes de rolagem
 * compatível com P2 (saves interativos) e P3 (rolagens complementares).
 */
export interface R2FrozenRollPlan {
  readonly visibility: "host-private";
  readonly planId: string;
  readonly actionId: string;
  readonly stateRevision: string;
  readonly spellId: R2SpellId;
  readonly casterId: string;
  readonly preparedEntryId?: string;
  readonly effectiveCasterLevel: number;
  readonly saveDc: number;
  readonly targetSnapshotIds: readonly string[];
  readonly requiredRollKeys: readonly string[];
  /** Mapa opcional `rollKey -> rollSourceId` congelado pelo host ao enfileirar P2 `PendingRollRequest`. */
  readonly boundRollSourceIds?: Readonly<Record<string, string>>;
  /** Assinatura determinística canônica dos parâmetros congelados (detecta qualquer deriva entre `needs-rolls` e `resolved`). */
  readonly fingerprint: string;
}

export interface R2ExecutionReceipt {
  readonly actionId: string;
  readonly stateRevision: string;
  readonly planFingerprint: string;
  readonly consumedRollSourceIds: readonly string[];
  readonly idempotencyKey: string;
}

export interface R2ActionExecutionContext {
  /** ID único da tentativa/ação de conjuração (obrigatório para idempotência). */
  actionId: string;
  /** Revisão autoritativa do estado do encontro (CAS / P2 / P3). */
  stateRevision: string;
  /** Ações já aplicadas/confirmadas no encontro (bloqueia aplicação dupla). */
  appliedActionIds?: ReadonlySet<string> | readonly string[];
  /** `rollSourceId`s já consumidos por ações anteriores (bloqueia replay de rolagem). */
  consumedRollSourceIds?: ReadonlySet<string> | readonly string[];
  /** Plano congelado na fase `needs-rolls` e revalidado na retomada pós-P2. */
  frozenPlan?: R2FrozenRollPlan;
}

export type R2RollResolutionSource =
  | "manual"
  | "timeout"
  | "delegated"
  | "auto-ai"
  | "deterministic-fixture";

export interface R2AuthoritativeDiceRoll {
  /** ID obrigatório da fonte autoritativa de rolagem (ex.: `PendingRollRequest.id` ou trace RNG do servidor). */
  rollSourceId: string;
  dieSides: number;
  rolls: readonly number[];
  resolutionSource?: R2RollResolutionSource;
}

export interface R2AuthoritativeD20Roll {
  rollSourceId: string;
  targetId: string;
  naturalRoll: number;
  resolutionSource?: R2RollResolutionSource;
}

export interface R2AuthoritativeSaveRoll extends R2AuthoritativeD20Roll {
  saveType: SaveType;
  /** Sobrescrita opcional de bônus apenas pelo host; se omitida usa `effectiveSaveBreakdownDetailed`. */
  bonusOverride?: number;
  modifiersOverride?: readonly RollModifier[];
}

export interface R2ProvidedRolls {
  damageRoll?: R2AuthoritativeDiceRoll;
  srChecks?: readonly R2AuthoritativeD20Roll[];
  saves?: readonly R2AuthoritativeSaveRoll[];
}

/**
 * Requisito de rolagem PRIVADO DO HOST — contém nomes, alvos ocultos, CD, RM e modificadores.
 * Nunca enviar diretamente a jogadores; projetar sempre via `projectR2RollRequirementsForViewer`.
 */
export type R2HostPrivateRollRequirement =
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "damage";
      spellId: R2SpellId;
      diceCount: number;
      dieSides: number;
      flatBonus: number;
      formula: string;
      damageCategory: "sonic" | "negative-energy" | "fire-divine-split";
      allowsCritical: false;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "spell-resistance";
      spellId: R2SpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      casterLevel: number;
      penetrationBonus: number;
      effectiveSr: number;
      /** SRD 3.5: teste de NC contra RM não tem sucesso/falha automática em 20/1 natural. */
      naturalAutoApplies: false;
      /** ID do objeto protegido quando a RM se aplica a um objeto atendido (ex.: Despedaçar). */
      subjectObjectId?: string;
      reasonPt: string;
    }
  | {
      visibility: "host-private";
      rollKey: string;
      kind: "save";
      spellId: R2SpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      perceivedByCaster: boolean;
      saveType: SaveType;
      dc: number;
      bonus: number;
      modifiers: readonly RollModifier[];
      effect: "half" | "negates";
      evasionEligible: boolean;
      naturalAutoApplies: boolean;
      subjectObjectId?: string;
      reasonPt: string;
    };

/** Alias de compatibilidade interna explicitamente marcado como privado do host. */
export type R2RollRequirement = R2HostPrivateRollRequirement;

/**
 * Campos de seleção de origem oriundos da intenção de conjuração (sem overrides privilegiados).
 * Overrides canônicos (domínios concedidos, autorização espontânea de Inflict, NC especial)
 * DEVEM vir exclusivamente via `hostOrigin: R2HostVerifiedOriginContext`.
 */
export interface R2CastOriginRequest {
  /** ID exato da preparação canônica consumida (obrigatório em conjuração preparada e conversão espontânea). */
  preparedEntryId?: string;
  /** Modo de conjuração explícito. */
  castMode?: "prepared" | "spontaneous-slot" | "spontaneous-inflict-conversion";
  /** Círculo do espaço usado em conjuração espontânea (deve ser >= círculo nativo da magia). */
  spontaneousSlotCircle?: number;
}

export interface R2ValidatedOrigin {
  spellId: R2SpellId;
  castMode: "prepared" | "spontaneous-slot" | "spontaneous-inflict-conversion";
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
  sacrificedSpellId?: string;
  domainRestricted: boolean;
  viaAnyspell: boolean;
  anyspellArcaneSpellFailurePercent?: number;
  dmmEligible: boolean;
  /** Contrato de snapshot: em combate ativo, o integrador lê o snapshot congelado do encontro, nunca recarrega a ficha global. */
  snapshotPolicy: "encounter-frozen-snapshot";
}

export interface R2AooAndAntimagicContract {
  casterInAntimagic: boolean;
  threatenedByIds: readonly string[];
  provokesAoo: boolean;
  defensiveRequested: boolean;
  defensiveConcentrationDc: number;
  requiresDefensiveConcentrationCheck: boolean;
  /** Integrador único chama `provokeAoo`/Concentração do motor antes de invocar o resolver R2. */
  handledByCanonicalEngineGate: true;
}

export interface R2EnergyAbsorptionDelta {
  targetId: string;
  effectId: string;
  energyType: "fire" | "sonic";
  absorbed: number;
  remainingBefore: number;
  remainingAfter: number;
  discharged: boolean;
  label: string;
}

/**
 * Rascunho PRIVADO DO HOST de evento canônico (`CombatEvent` sem `seq`).
 * Pode conter CD, RM, nomes de alvos ocultos em área e metadados de auditoria;
 * deve ser projetado via `projectR2ResolutionForViewer` antes de chegar a jogadores.
 */
export interface R2HostPrivatePlannedEvent extends Omit<CombatEvent, "seq"> {
  visibility: "host-private";
  rollSourceId?: string;
  /** ID do objeto associado ao evento (ex.: Despedaçar em objeto atendido ou de cena) para projeção estrita por percepção de objeto. */
  subjectObjectId?: string;
  /** Quando true, o evento diz respeito a entidade ou objeto não percebido pelo conjurador e deve ser omitido para jogadores. */
  hiddenFromPlayers?: boolean;
  /** Rótulo de visibilidade do CD contido na mensagem/check para redação determinística. */
  containsSecretDcOrSr?: boolean;
  r2Meta?: Readonly<Record<string, unknown>>;
}

export type R2PlannedEvent = R2HostPrivatePlannedEvent;

export type R2ValidationErrorCode =
  | "EXECUTION_CONTEXT_REQUIRED"
  | "DUPLICATE_ACTION"
  | "PLAN_REVISION_MISMATCH"
  | "FROZEN_PLAN_MISMATCH"
  | "DUPLICATE_ROLL_SOURCE"
  | "ROLL_SOURCE_ALREADY_CONSUMED"
  | "PERCEPTION_CONTEXT_REQUIRED"
  | "HOST_ORIGIN_CONTEXT_REQUIRED"
  | "UNKNOWN_R2_SPELL"
  | "CASTER_INCAPACITATED"
  | "CASTER_IN_ANTIMAGIC"
  | "FORM_BLOCKS_CASTING"
  | "INVALID_ORIGIN"
  | "PREPARED_ENTRY_UNAVAILABLE"
  | "SPONTANEOUS_CONVERSION_FORBIDDEN"
  | "ABILITY_TOO_LOW"
  | "CIRCLE_NOT_UNLOCKED"
  | "OUT_OF_RANGE"
  | "NO_LINE_OF_SIGHT"
  | "NO_LINE_OF_EFFECT"
  | "TARGET_NOT_PERCEIVED"
  | "TARGET_NOT_FOUND"
  | "TARGET_DEAD"
  | "DUPLICATE_TARGET"
  | "TOO_MANY_TARGETS"
  | "EMPTY_TARGETS"
  | "SPREAD_EXCEEDED"
  | "TARGET_NOT_CRYSTALLINE"
  | "AMBIGUOUS_CREATURE_CLASSIFICATION"
  | "INVALID_ROLL_PAYLOAD"
  | "INVALID_SHATTER_MODE";

export interface R2ValidationFailure {
  ok: false;
  visibility: "host-private";
  status: "invalid" | "blocked";
  code: R2ValidationErrorCode;
  /** Mensagem segura (em falhas de percepção/seleção direta nunca inclui nome, ID ou existência de entidade oculta). */
  error: string;
  shouldSpendSlot: false;
  shouldSpendAction: false;
  /** Invariante: zero eventos emitidos quando inválido ou bloqueado. */
  events: readonly [];
  aooContract?: R2AooAndAntimagicContract;
}

export interface R2NeedsRollsResult {
  ok: true;
  visibility: "host-private";
  status: "needs-rolls";
  spellId: R2SpellId;
  origin: R2ValidatedOrigin;
  aooContract: R2AooAndAntimagicContract;
  /** Plano congelado por `actionId` + `stateRevision` para retomada segura pós-P2 sem deriva nem duplicação. */
  frozenPlan: R2FrozenRollPlan;
  requiredRolls: readonly R2HostPrivateRollRequirement[];
  /** Invariante crítica: nenhum evento de dano/cura/save é emitido antes da resolução autoritativa. */
  events: readonly [];
  shouldSpendSlot: false;
  shouldSpendAction: false;
  costCommitNotePt: string;
}

export interface R2SrResolutionRecord {
  checked: boolean;
  immuneBySpellImmunity: boolean;
  effectiveSr: number;
  rollSourceId?: string;
  naturalRoll?: number;
  bonus?: number;
  total?: number;
  resisted: boolean;
  loweredVoluntarily?: boolean;
}

export interface R2SaveResolutionRecord {
  attempted: boolean;
  saveType: SaveType;
  dc: number;
  rollSourceId?: string;
  naturalRoll?: number;
  bonus?: number;
  total?: number;
  natural?: 1 | 20;
  passed: boolean;
  immuneReason?: string;
  modifiers?: readonly RollModifier[];
}

// ============================================================================
// SHATTER (Despedaçar)
// ============================================================================

export type ShatterMode =
  | "area-brittle-objects"
  | "single-solid-object"
  | "crystalline-creature";

export type ShatterBrittleMaterial =
  | "crystal"
  | "glass"
  | "ceramic"
  | "porcelain";

export type ShatterMaterialKind =
  | ShatterBrittleMaterial
  | "metal"
  | "wood"
  | "stone"
  | "bone"
  | "leather"
  | "cloth"
  | "other";

export interface ShatterObjectDescriptor {
  objectId: string;
  /** Nome descritivo — NUNCA usado para inferir material ou propriedades mágicas. */
  name: string;
  position: Position;
  elevationFeet?: number;
  material?: ShatterMaterialKind;
  weightLb?: number;
  isSolid?: boolean;
  isMagical?: boolean;
  holderCombatantId?: string;
  durabilityModeled?: boolean;
}

export interface ShatterCrystallineMetadata {
  /** Propriedade estruturada explícita (NUNCA inferida por nome/tokenId). */
  isCrystalline: boolean;
  sourceNote?: string;
}

export interface ShatterRequest {
  state: Pick<import("../../types").CombatState, "map" | "combatants" | "round" | "rulesVersion">;
  actor: Combatant;
  mode: ShatterMode;
  /** Contexto obrigatório de ação, revisão e congelamento de plano/rolagens. */
  execution: R2ActionExecutionContext;
  /** Contexto autoritativo obrigatório de percepção (falha fechado se ausente). */
  perception: R2AuthoritativePerceptionContext;
  origin?: R2CastOriginRequest;
  /** Autoridade verificada pelo servidor (domínios concedidos / override canônico de NC). */
  hostOrigin?: R2HostVerifiedOriginContext;
  defensive?: boolean;
  originPosition?: Position;
  originElevationFeet?: number;
  objects?: readonly ShatterObjectDescriptor[];
  targetObjectId?: string;
  targetCreatureId?: string;
  crystallineByCombatantId?: Readonly<Record<string, ShatterCrystallineMetadata | undefined>>;
  silencedCombatantIds?: ReadonlySet<string> | readonly string[];
  loweredSrTargetIds?: ReadonlySet<string> | readonly string[];
  objectDurabilitySupported?: boolean;
  rolls?: R2ProvidedRolls;
}

export type ShatterObjectVerdict =
  | "shattered"
  | "partial-gm-adjudication"
  | "gm-adjudication-missing-metadata"
  | "unaffected-magical"
  | "unaffected-non-brittle"
  | "unaffected-non-solid"
  | "unaffected-overweight"
  | "unaffected-outside-area"
  | "suppressed-antimagic"
  | "resisted-sr"
  | "saved";

export interface ShatterObjectOutcome {
  objectId: string;
  name: string;
  attended: boolean;
  holderCombatantId?: string;
  perceivedByCaster: boolean;
  verdict: ShatterObjectVerdict;
  weightLimitLb: number;
  weightLb?: number;
  material?: ShatterMaterialKind;
  missingMetadataFields?: readonly string[];
  sr?: R2SrResolutionRecord;
  save?: R2SaveResolutionRecord;
  applyDestroyMutation: boolean;
  gmAdjudicationRequired: boolean;
  summaryPt: string;
}

export type ShatterCrystallineVerdict =
  | "damaged"
  | "resisted-sr"
  | "suppressed-antimagic"
  | "immune-sonic"
  | "immune-silence"
  | "gm-adjudication-missing-metadata";

export interface ShatterCrystallineOutcome {
  targetId: string;
  targetName: string;
  perceivedByCaster: boolean;
  verdict: ShatterCrystallineVerdict;
  diceCount: number;
  dieSides: 6;
  rolledDice: readonly DieRoll[];
  rawDamage: number;
  postSaveDamage: number;
  finalDamage: number;
  damageType: "sonic";
  ignoreDr: true;
  sr?: R2SrResolutionRecord;
  save?: R2SaveResolutionRecord;
  energyMitigationNote?: string;
  energyAbsorptionDeltas: readonly R2EnergyAbsorptionDelta[];
  gmAdjudicationRequired: boolean;
  summaryPt: string;
}

export interface ShatterResolvedResult {
  ok: true;
  visibility: "host-private";
  status: "resolved" | "partial" | "gm-adjudication";
  spellId: "shatter";
  mode: ShatterMode;
  origin: R2ValidatedOrigin;
  aooContract: R2AooAndAntimagicContract;
  executionReceipt: R2ExecutionReceipt;
  rangeFeet: number;
  shouldSpendSlot: boolean;
  shouldSpendAction: boolean;
  objectOutcomes?: readonly ShatterObjectOutcome[];
  crystallineOutcome?: ShatterCrystallineOutcome;
  gmAdjudicationRequired: boolean;
  gmAdjudicationReasonsPt: readonly string[];
  events: readonly R2HostPrivatePlannedEvent[];
}

export type ShatterResolutionResult =
  | R2ValidationFailure
  | R2NeedsRollsResult
  | ShatterResolvedResult;

// ============================================================================
// INFLICT WOUNDS, MASS (família 4 IDs)
// ============================================================================

export type InflictMassTargetClassification =
  | "living"
  | "undead"
  | "construct"
  | "dead"
  | "ambiguous";

export interface InflictMassRequest {
  state: Pick<import("../../types").CombatState, "map" | "combatants" | "round" | "rulesVersion">;
  actor: Combatant;
  spellId: string;
  targetIds: readonly string[];
  /** Contexto obrigatório de ação, revisão e congelamento de plano/rolagens. */
  execution: R2ActionExecutionContext;
  /** Contexto autoritativo obrigatório de percepção (falha fechado se ausente). */
  perception: R2AuthoritativePerceptionContext;
  origin?: R2CastOriginRequest;
  /** Autoridade verificada pelo servidor (domínios concedidos / conversão espontânea Inflict). */
  hostOrigin?: R2HostVerifiedOriginContext;
  defensive?: boolean;
  loweredSrTargetIds?: ReadonlySet<string> | readonly string[];
  unwillingUndeadTargetIds?: ReadonlySet<string> | readonly string[];
  rolls?: R2ProvidedRolls;
}

export type InflictMassTargetVerdict =
  | "damaged-living"
  | "healed-undead"
  | "immune-construct"
  | "immune-death-ward"
  | "suppressed-antimagic"
  | "resisted-sr"
  | "undead-refused-save";

export interface InflictMassTargetOutcome {
  targetId: string;
  targetName: string;
  perceivedByCaster: boolean;
  classification: "living" | "undead" | "construct";
  verdict: InflictMassTargetVerdict;
  baseAmount: number;
  postSaveAmount: number;
  finalDamage: number;
  finalHealing: number;
  effectiveHpRestored: number;
  engineDamageType: "magic";
  energyKind: "negative-energy";
  ignoreDr: true;
  sr?: R2SrResolutionRecord;
  save?: R2SaveResolutionRecord;
  immuneReason?: string;
  summaryPt: string;
}

export interface InflictMassResolvedResult {
  ok: true;
  visibility: "host-private";
  status: "resolved";
  spellId: R2InflictMassSpellId;
  origin: R2ValidatedOrigin;
  aooContract: R2AooAndAntimagicContract;
  executionReceipt: R2ExecutionReceipt;
  rangeFeet: number;
  maxTargets: number;
  maxSpreadFeet: 30;
  shouldSpendSlot: true;
  shouldSpendAction: true;
  sharedRoll: {
    rollSourceId: string;
    diceCount: 1 | 2 | 3 | 4;
    dieSides: 8;
    rolledDice: readonly DieRoll[];
    diceTotal: number;
    clBonus: number;
    clBonusCap: 25 | 30 | 35 | 40;
    baseAmount: number;
  };
  outcomes: readonly InflictMassTargetOutcome[];
  events: readonly R2HostPrivatePlannedEvent[];
}

export type InflictMassResolutionResult =
  | R2ValidationFailure
  | R2NeedsRollsResult
  | InflictMassResolvedResult;

// ============================================================================
// FLAME STRIKE (Coluna de Chamas)
// ============================================================================

export interface FlameStrikeDamageSplit {
  total: number;
  fireDamage: number;
  divineDamage: number;
  roundingRule: "divine-floor-fire-remainder";
}

export interface FlameStrikeEnergyBreakdown {
  fireRaw: number;
  fireImmune: boolean;
  fireAbsorbedByProtection: number;
  fireReducedByResistance: number;
  fireResistanceApplied: number;
  fireVulnerabilityAdded: number;
  fireFinal: number;
  divineRaw: number;
  divineFinal: number;
  totalFinal: number;
  suppressesFireRegeneration: boolean;
  notes: readonly string[];
  absorptionDeltas: readonly R2EnergyAbsorptionDelta[];
}

export interface FlameStrikeCylinderGeometry {
  originPosition: Position;
  baseElevationFeet: number;
  unclippedTopElevationFeet: number;
  effectiveTopElevationFeet: number;
  clippedByCeiling: boolean;
  radiusFeet: 10;
  heightFeet: 40;
}

/**
 * Requisição de Coluna de Chamas.
 * REGRA SRD 3.5 ESTRITA: NÃO existe flag para poupar aliados ou o próprio conjurador;
 * todas as criaturas dentro do cilindro 3 m × 12 m são afetadas.
 */
export interface FlameStrikeRequest {
  state: Pick<import("../../types").CombatState, "map" | "combatants" | "round" | "rulesVersion">;
  actor: Combatant;
  /** Contexto obrigatório de ação, revisão e congelamento de plano/rolagens. */
  execution: R2ActionExecutionContext;
  /** Contexto autoritativo obrigatório de percepção (falha fechado se ausente). */
  perception: R2AuthoritativePerceptionContext;
  /** Foco opcional por entidade (exige que a entidade esteja percebida no contexto autoritativo). */
  focusTargetId?: string;
  /** Ponto de origem opcional no grid (se omitido, usa a posição do `focusTargetId`). */
  originPosition?: Position;
  originElevationFeet?: number;
  origin?: R2CastOriginRequest;
  /** Autoridade verificada pelo servidor (domínios concedidos / override canônico de NC). */
  hostOrigin?: R2HostVerifiedOriginContext;
  defensive?: boolean;
  loweredSrTargetIds?: ReadonlySet<string> | readonly string[];
  rolls?: R2ProvidedRolls;
}

export type FlameStrikeTargetVerdict =
  | "damaged"
  | "evaded"
  | "resisted-sr"
  | "suppressed-antimagic";

export interface FlameStrikeTargetOutcome {
  targetId: string;
  targetName: string;
  isAlly: boolean;
  isSelf: boolean;
  perceivedByCaster: boolean;
  verdict: FlameStrikeTargetVerdict;
  rawDamage: number;
  postSaveDamage: number;
  evasionApplied?: "evasion" | "improved-evasion";
  split: FlameStrikeDamageSplit;
  energyBreakdown: FlameStrikeEnergyBreakdown;
  finalDamage: number;
  ignoreDr: true;
  sr?: R2SrResolutionRecord;
  save?: R2SaveResolutionRecord;
  summaryPt: string;
}

export interface FlameStrikeResolvedResult {
  ok: true;
  visibility: "host-private";
  status: "resolved";
  spellId: "flame-strike";
  origin: R2ValidatedOrigin;
  aooContract: R2AooAndAntimagicContract;
  executionReceipt: R2ExecutionReceipt;
  rangeFeet: number;
  cylinder: FlameStrikeCylinderGeometry;
  shouldSpendSlot: true;
  shouldSpendAction: true;
  sharedRoll: {
    rollSourceId: string;
    diceCount: number;
    dieSides: 6;
    maxDice: 15;
    rolledDice: readonly DieRoll[];
    rawTotal: number;
  };
  outcomes: readonly FlameStrikeTargetOutcome[];
  events: readonly R2HostPrivatePlannedEvent[];
}

export type FlameStrikeResolutionResult =
  | R2ValidationFailure
  | R2NeedsRollsResult
  | FlameStrikeResolvedResult;

export type R2HostPrivateResolutionResult =
  | ShatterResolutionResult
  | InflictMassResolutionResult
  | FlameStrikeResolutionResult;

// ============================================================================
// DTOs REDIGIDOS PARA CLIENTES / VIEWERS (PROJEÇÃO SEGURA)
// ============================================================================

export type R2ViewerRole = "gm" | "player";

export interface R2ProjectionPolicy {
  viewerRole: R2ViewerRole;
  viewerActorId?: string;
  /** Obrigatório para `viewerRole === "player"`: IDs efetivamente percebidos por este cliente. */
  viewerPerceivedCombatantIds?: ReadonlySet<string> | readonly string[];
  /** Opcional: IDs de objetos percebidos por este cliente. */
  viewerPerceivedObjectIds?: ReadonlySet<string> | readonly string[];
  /** Quando true (ex.: Mesa GM), omite CD de TRs e RM efetiva dos DTOs enviados a jogadores. */
  hideDcFromPlayers?: boolean;
}

export type R2PublicRollRequirementDto =
  | {
      visibility: "viewer-redacted";
      rollKey: string;
      kind: "damage";
      spellId: R2SpellId;
      diceCount: number;
      dieSides: number;
      flatBonus: number;
      formula: string;
      damageCategory: "sonic" | "negative-energy" | "fire-divine-split";
      allowsCritical: false;
    }
  | {
      visibility: "viewer-redacted";
      rollKey: string;
      kind: "spell-resistance";
      spellId: R2SpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      dcVisibility: "public" | "hidden";
      effectiveSr?: number;
      naturalAutoApplies: false;
      subjectObjectId?: string;
    }
  | {
      visibility: "viewer-redacted";
      rollKey: string;
      kind: "save";
      spellId: R2SpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      saveType: SaveType;
      dcVisibility: "public" | "hidden";
      dc?: number;
      /** Exposto apenas ao GM ou ao próprio ator dono do TR. */
      bonus?: number;
      effect: "half" | "negates";
      evasionEligible: boolean;
      naturalAutoApplies: boolean;
      subjectObjectId?: string;
    };

export interface R2RedactedEventDto {
  visibility: "viewer-redacted";
  type: string;
  actorId?: string;
  targetId?: string;
  saveType?: SaveType;
  dice?: DieRoll[];
  total?: number;
  dealt?: number;
  hpHealed?: number;
  natural?: 1 | 20;
  dc?: number;
  rollSourceId?: string;
  manualAdjudication?: boolean;
  message: string;
}

export interface R2RedactedTargetOutcomeDto {
  targetId: string;
  targetName: string;
  verdict: string;
  finalDamage?: number;
  finalHealing?: number;
  effectiveHpRestored?: number;
  evasionApplied?: "evasion" | "improved-evasion";
  fireFinal?: number;
  divineFinal?: number;
  isAlly?: boolean;
  isSelf?: boolean;
  savePassed?: boolean;
  saveTotal?: number;
  saveDc?: number;
  srResisted?: boolean;
  srTotal?: number;
  effectiveSr?: number;
  summaryPt: string;
}

export interface R2RedactedObjectOutcomeDto {
  objectId: string;
  name: string;
  attended: boolean;
  holderCombatantId?: string;
  verdict: ShatterObjectVerdict;
  applyDestroyMutation: boolean;
  gmAdjudicationRequired: boolean;
  summaryPt: string;
}

export interface R2RedactedResolutionDto {
  visibility: "viewer-redacted";
  viewerRole: R2ViewerRole;
  ok: boolean;
  /**
   * Nota de contrato interno: `"pending-host"` é sinal EXCLUSIVO para o orquestrador do host
   * resolver rolagens pertencentes unicamente a alvos/objetos ocultos antes de publicar qualquer
   * resposta ao cliente do jogador (jamais emitir espera/banner/spinner observável ao jogador).
   */
  status: "invalid" | "blocked" | "needs-rolls" | "pending-host" | "resolved" | "partial" | "gm-adjudication";
  spellId?: R2SpellId;
  code?: R2ValidationErrorCode;
  error?: string;
  actionId?: string;
  stateRevision?: string;
  planId?: string;
  dcVisibility: "public" | "hidden";
  saveDc?: number;
  shouldSpendSlot: boolean;
  shouldSpendAction: boolean;
  gmAdjudicationRequired?: boolean;
  requiredRolls?: readonly R2PublicRollRequirementDto[];
  outcomes?: readonly R2RedactedTargetOutcomeDto[];
  objectOutcomes?: readonly R2RedactedObjectOutcomeDto[];
  events: readonly R2RedactedEventDto[];
  /** Exposto EXCLUSIVAMENTE ao GM (nunca a jogadores, para não vazar presença de alvos ocultos). */
  gmHiddenOutcomeCount?: number;
}
