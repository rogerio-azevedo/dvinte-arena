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

export const R2_SPELL_IDS = [
  "shatter",
  ...R2_INFLICT_MASS_IDS,
  "flame-strike",
] as const;

export type R2SpellId = (typeof R2_SPELL_IDS)[number];

export type R2SpellFamily = "shatter" | "inflict-mass" | "flame-strike";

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
  /** Metadados específicos da família Inflict Mass. */
  inflictMass?: {
    diceCount: 1 | 2 | 3 | 4;
    dieSides: 8;
    maxClBonus: 25 | 30 | 35 | 40;
    maxTargetsPerCl: 1;
    maxSpreadFeet: 30;
    spontaneousInflictEligible: true;
  };
  /** Metadados específicos de Shatter. */
  shatter?: {
    areaRadiusFeet: 5;
    areaMaxWeightLbPerCl: 1;
    singleObjectMaxWeightLbPerCl: 10;
    crystallineDieSides: 6;
    crystallineMaxDice: 10;
    brittleMaterials: readonly ShatterBrittleMaterial[];
  };
  /** Metadados específicos de Flame Strike. */
  flameStrike?: {
    dieSides: 6;
    maxDice: 15;
    radiusFeet: 10;
    heightFeet: 40;
    fireFraction: 0.5;
    divineFraction: 0.5;
  };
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
  /** Sobrescrita opcional de bônus (ex.: objeto atendido ou teste determinístico); se omitida usa `effectiveSaveBreakdownDetailed`. */
  bonusOverride?: number;
  modifiersOverride?: readonly RollModifier[];
}

export interface R2ProvidedRolls {
  damageRoll?: R2AuthoritativeDiceRoll;
  /** Mapa ou lista por `targetId` (ou `holderCombatantId` em Shatter objeto atendido). */
  srChecks?: readonly R2AuthoritativeD20Roll[];
  saves?: readonly R2AuthoritativeSaveRoll[];
}

export type R2RollRequirement =
  | {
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
      kind: "spell-resistance";
      spellId: R2SpellId;
      casterId: string;
      targetId: string;
      targetName: string;
      casterLevel: number;
      penetrationBonus: number;
      effectiveSr: number;
      /** SRD 3.5: teste de NC contra RM não tem sucesso/falha automática em 20/1 natural. */
      naturalAutoApplies: false;
      reasonPt: string;
    }
  | {
      kind: "save";
      spellId: R2SpellId;
      casterId: string;
      targetId: string;
      targetName: string;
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

export interface R2CastOriginRequest {
  /** ID exato da preparação consumida (ou sacrificada na conversão espontânea de Inflict). */
  preparedEntryId?: string;
  /** Modo de conjuração explícito. */
  castMode?: "prepared" | "spontaneous-slot" | "spontaneous-inflict-conversion";
  /** Lista conjuradora quando não inferível de `preparedEntryId` (ex.: conjurador espontâneo). */
  progressionListId?: string;
  /** Círculo do espaço usado em conjuração espontânea (deve ser >= círculo nativo da magia). */
  spontaneousSlotCircle?: number;
  /** ID do domínio quando `domainRestricted` em `preparedEntry` exige verificação explícita. */
  domainId?: string;
  /** Sobrescrita explícita apenas para fixtures de teste sem progressão na ficha (nunca bypass de lista inválida). */
  casterLevelOverride?: number;
  /** Flag explícita para habilitar conversão espontânea de Inflict em Clérigo que repreende mortos-vivos. */
  allowSpontaneousInflictConversion?: boolean;
  /** Evita usar slot legado quando o ator já possui `preparedEntries` autoritativas. */
  requireExactPreparedEntry?: boolean;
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

/** Rascunho puro de evento canônico (`CombatEvent` sem `seq`) pronto para emissão pelo integrador pós-resolução. */
export interface R2PlannedEvent extends Omit<CombatEvent, "seq"> {
  /** Referência auditável à fonte de rolagem autoritativa usada neste evento. */
  rollSourceId?: string;
  /** Rastreamento estruturado para replay e auditoria (não muta `CombatEvent` comum). */
  r2Meta?: Readonly<Record<string, unknown>>;
}

export type R2ValidationErrorCode =
  | "DUPLICATE_ACTION"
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
  status: "invalid" | "blocked";
  code: R2ValidationErrorCode;
  error: string;
  shouldSpendSlot: false;
  shouldSpendAction: false;
  /** Invariante: zero eventos emitidos quando inválido ou bloqueado. */
  events: readonly [];
  aooContract?: R2AooAndAntimagicContract;
}

export interface R2NeedsRollsResult {
  ok: true;
  status: "needs-rolls";
  spellId: R2SpellId;
  origin: R2ValidatedOrigin;
  aooContract: R2AooAndAntimagicContract;
  requiredRolls: readonly R2RollRequirement[];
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
  /** Material explícito modelado; `undefined` exige adjudicação GM (zero inferência por nome). */
  material?: ShatterMaterialKind;
  /** Peso real em libras (SRD 3.5: 1 lb/NC área, 10 lb/NC objeto único); `undefined` exige adjudicação GM. */
  weightLb?: number;
  /** Indica se é sólido (`false` para líquidos/gases/estruturas não sólidas); `undefined` exige adjudicação GM no caso objeto único. */
  isSolid?: boolean;
  /** Objetos mágicos são imunes a Despedaçar; `undefined` exige adjudicação GM. */
  isMagical?: boolean;
  /** ID do combatente que porta/empunha/veste o objeto (objeto atendido recebe RM e Vontade anula do portador). */
  holderCombatantId?: string;
  /** Se o motor atual suporta mutação de durabilidade/quebra neste objeto (false = resolução parcial + adjudicação GM). */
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
  origin?: R2CastOriginRequest;
  actionId?: string;
  processedActionIds?: ReadonlySet<string> | readonly string[];
  defensive?: boolean;
  /** Ponto de origem para modo área (explosão 5 pés). */
  originPosition?: Position;
  originElevationFeet?: number;
  /** Objetos explicitamente modelados na cena/inventário (para modos área e objeto único). */
  objects?: readonly ShatterObjectDescriptor[];
  /** ID do objeto alvo no modo `single-solid-object`. */
  targetObjectId?: string;
  /** ID da criatura alvo no modo `crystalline-creature`. */
  targetCreatureId?: string;
  /** Metadados cristalinos explícitos por `combatantId` (ausente => adjudicação GM, nunca dano cego). */
  crystallineByCombatantId?: Readonly<Record<string, ShatterCrystallineMetadata | undefined>>;
  /** IDs de combatentes atualmente dentro de zona mágica de Silêncio (imunidade a efeitos sônicos). */
  silencedCombatantIds?: ReadonlySet<string> | readonly string[];
  /** IDs percebidos pelo conjurador (quando aplicável à seleção direta de alvo). */
  perceivedTargetIds?: ReadonlySet<string> | readonly string[];
  /** IDs de alvos que baixaram voluntariamente sua RM. */
  loweredSrTargetIds?: ReadonlySet<string> | readonly string[];
  /** Indica se a cena/motor suporta quebra de objetos (default false -> preserva itens e aciona GM). */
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
  verdict: ShatterObjectVerdict;
  weightLimitLb: number;
  weightLb?: number;
  material?: ShatterMaterialKind;
  missingMetadataFields?: readonly string[];
  sr?: R2SrResolutionRecord;
  save?: R2SaveResolutionRecord;
  /** True somente quando o objeto está modelado para quebra automática E falhou/não tinha save. */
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
  status: "resolved" | "partial" | "gm-adjudication";
  spellId: "shatter";
  mode: ShatterMode;
  origin: R2ValidatedOrigin;
  aooContract: R2AooAndAntimagicContract;
  rangeFeet: number;
  shouldSpendSlot: boolean;
  shouldSpendAction: boolean;
  objectOutcomes?: readonly ShatterObjectOutcome[];
  crystallineOutcome?: ShatterCrystallineOutcome;
  gmAdjudicationRequired: boolean;
  gmAdjudicationReasonsPt: readonly string[];
  events: readonly R2PlannedEvent[];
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
  origin?: R2CastOriginRequest;
  actionId?: string;
  processedActionIds?: ReadonlySet<string> | readonly string[];
  defensive?: boolean;
  perceivedTargetIds?: ReadonlySet<string> | readonly string[];
  loweredSrTargetIds?: ReadonlySet<string> | readonly string[];
  /** Mortos-vivos involuntários que recusam cura por energia negativa (Vontade anula inofensivo). */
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
  classification: "living" | "undead" | "construct";
  verdict: InflictMassTargetVerdict;
  baseAmount: number;
  postSaveAmount: number;
  finalDamage: number;
  finalHealing: number;
  /** PV efetivamente recuperados considerando teto `maxHp` (zero sobrecura). */
  effectiveHpRestored: number;
  /** Dano no motor usa `magic` + `ignoreDr: true` (energia negativa ignora RD e resistências elementais). */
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
  status: "resolved";
  spellId: R2InflictMassSpellId;
  origin: R2ValidatedOrigin;
  aooContract: R2AooAndAntimagicContract;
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
  events: readonly R2PlannedEvent[];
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
  /** Parte divina nunca é reduzida por imunidade/proteção/resistência a fogo nem aumentada por vulnerabilidade a fogo. */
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

export interface FlameStrikeRequest {
  state: Pick<import("../../types").CombatState, "map" | "combatants" | "round" | "rulesVersion">;
  actor: Combatant;
  /** Foco opcional por entidade (exige que a entidade esteja percebida). */
  focusTargetId?: string;
  /** Ponto de origem opcional no grid (se omitido, usa a posição do `focusTargetId`). */
  originPosition?: Position;
  originElevationFeet?: number;
  /** SRD 3.5 padrão: true (área afeta aliados e o próprio conjurador se dentro do cilindro). */
  includeAllies?: boolean;
  origin?: R2CastOriginRequest;
  actionId?: string;
  processedActionIds?: ReadonlySet<string> | readonly string[];
  defensive?: boolean;
  perceivedTargetIds?: ReadonlySet<string> | readonly string[];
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
  status: "resolved";
  spellId: "flame-strike";
  origin: R2ValidatedOrigin;
  aooContract: R2AooAndAntimagicContract;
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
  events: readonly R2PlannedEvent[];
}

export type FlameStrikeResolutionResult =
  | R2ValidationFailure
  | R2NeedsRollsResult
  | FlameStrikeResolvedResult;
