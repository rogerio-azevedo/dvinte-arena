import type { SupportLevel } from "@/lib/data/compendium/schema";
import type { SpellRangeSpec } from "@/lib/rules/spells/runtime-contract";
import type { Position, Position3D, RollModifier, SaveType } from "@/lib/rules/types";

export const R1_UTILITY_CONTRACT_VERSION = "r1-utility-pure-v2" as const;

export const R1_PRIMARY_SPELL_IDS = [
  "detect-magic",
  "read-magic",
  "purify-food-and-drink",
] as const;

export const R1_EXPANSION_SPELL_IDS = [
  "detect-poison",
  "create-water",
] as const;

export const R1_ALL_SPELL_IDS = [
  ...R1_PRIMARY_SPELL_IDS,
  ...R1_EXPANSION_SPELL_IDS,
] as const;

export type R1PrimarySpellId = (typeof R1_PRIMARY_SPELL_IDS)[number];
export type R1ExpansionSpellId = (typeof R1_EXPANSION_SPELL_IDS)[number];
export type R1AnySpellId = (typeof R1_ALL_SPELL_IDS)[number];

export type R1SpellTier = "primary-ramza-summit" | "secondary-expansion";

export type R1ViewerRole = "player" | "gm";

export type R1CastingOrigin = "prepared" | "spontaneous";

export type R1SpellSchool =
  | "abjuration"
  | "conjuration"
  | "divination"
  | "enchantment"
  | "evocation"
  | "illusion"
  | "necromancy"
  | "transmutation"
  | "universal";

export type R1AuraStrength =
  | "none"
  | "dim"
  | "faint"
  | "moderate"
  | "strong"
  | "overwhelming";

export type R1BarrierMaterial =
  | "lead"
  | "common-metal"
  | "stone"
  | "wood"
  | "dirt"
  | "antimagic-field"
  | "magical-force"
  | "unknown-material";

export interface R1BarrierSegment {
  id: string;
  material: R1BarrierMaterial;
  /** Espessura em polegadas (in). Para `lead`, qualquer valor > 0 bloqueia. */
  thicknessInches: number;
  labelPt?: string;
}

export interface R1BarrierEvaluation {
  blocked: boolean;
  reason?:
    | "lead-sheet"
    | "common-metal-threshold"
    | "stone-threshold"
    | "wood-threshold"
    | "dirt-threshold"
    | "cumulative-barrier-threshold"
    | "antimagic-field"
    | "unknown-material-fail-closed";
  /** Soma normalizada das frações de espessura contra os limiares SRD 3.5 (>= 1 bloqueia). */
  cumulativeRatio: number;
  requiresGmAdjudication: boolean;
  gmDetailPt: string;
}

export interface R1SrdSourceRef {
  collection: "Revised System Reference Document v3.5";
  rulesVersion: "srd-3.5-v1";
  snapshotFile: "lib/data/compendium/generated/spells.json";
  upstreamFile: string;
  anchor: string;
  pinnedCommit: string;
  license: "OGL-1.0a";
}

export interface R1SpellComponentsSpec {
  verbal: boolean;
  somatic: boolean;
  material: boolean;
  focus: boolean;
  divineFocus: boolean;
  xpCost: boolean;
  focusItemPt?: string;
}

export interface R1SpellDurationSpec {
  kind: "instantaneous" | "concentration-minutes-per-level" | "minutes-per-level";
  minutesPerLevel?: number;
  dismissible: boolean;
  textPt: string;
}

export interface R1SpellSpec {
  id: R1AnySpellId;
  tier: R1SpellTier;
  namePt: string;
  nameEn: string;
  aliases: readonly string[];
  school: R1SpellSchool;
  subschool?: string;
  descriptors: readonly string[];
  /** Selo honesto permanente nesta fatia — jamais promovido antes de integração + QA. */
  support: Extract<SupportLevel, "reference">;
  catalogPromoted: false;
  levelsByList: Readonly<Record<string, number>>;
  castingTimePt: string;
  rangeSpec: SpellRangeSpec;
  targetingSummaryPt: string;
  duration: R1SpellDurationSpec;
  savingThrow: {
    save: SaveType | "none";
    effect: "none" | "negates";
    objectOnly: boolean;
    textPt: string;
  };
  spellResistance: {
    applies: boolean;
    objectOnly: boolean;
    textPt: string;
  };
  components: R1SpellComponentsSpec;
  source: R1SrdSourceRef;
  unmodeledCasesPt: readonly string[];
}

/** Relógio autoritativo da Jornada/Sessão (sempre segundos narrativos, jamais Date.now()). */
export interface R1AuthoritativeClock {
  /** Tempo de jogo em segundos (>= 0), fornecido exclusivamente pelo servidor/Jornada. */
  gameSeconds: number;
  /** Fonte do relógio (ex.: "journey-clock", "gm-scene-clock", "exploration-clock"). */
  clockSource: "journey-clock" | "gm-scene-clock" | "exploration-clock" | "combat-round-clock";
  /** Revisão de controle do relógio para auditoria e CAS. */
  clockRevision: number;
}

export interface R1CasterComponentsState {
  canSpeak: boolean;
  canGesture: boolean;
  /** Foco obrigatório de Ler Magias: prisma de cristal límpido ou mineral. */
  hasCrystalOrMineralPrismFocus: boolean;
  inWildShape?: boolean;
  hasNaturalSpell?: boolean;
}

export interface R1CasterSkillProfile {
  spellcraftRanks: number;
  spellcraftBonus: number;
  spellcraftModifiers?: readonly RollModifier[];
  craftAlchemyRanks?: number;
  craftAlchemyBonus?: number;
  craftAlchemyModifiers?: readonly RollModifier[];
  wisdomCheckBonus?: number;
  wisdomCheckModifiers?: readonly RollModifier[];
}

export type R1HostConfirmedMetamagicFeat =
  | "silent-spell"
  | "still-spell"
  | "extend-spell"
  | "heighten-spell"
  | "widen-spell";

/**
 * Confirmação autoritativa emitida EXCLUSIVAMENTE pelo host/servidor (selada via Symbol privado
 * não serializável em JSON) para casos de slot de círculo superior, metamagia ou slot de domínio.
 * Objetos planos enviados pelo cliente são rejeitados em runtime.
 */
export interface R1HostConfirmedCastOrigin {
  readonly __r1HostOriginBrand: "host-confirmed-cast-origin";
  readonly casterId: string;
  readonly preparedOccurrenceId: string;
  readonly spellId: R1AnySpellId;
  readonly casterClassList: string;
  readonly castingOrigin: R1CastingOrigin;
  readonly slotKind: "normal" | "domain";
  readonly domainListId?: string;
  readonly effectiveCircle: number;
  readonly higherSlotConfirmed?: boolean;
  readonly metamagicFeats?: readonly R1HostConfirmedMetamagicFeat[];
  readonly metamagicLevelAdjustment?: number;
  readonly hostRevision: number;
}

export interface R1CasterContext {
  casterId: string;
  casterName: string;
  /** Lista conjuradora efetiva da ocorrência (ex.: "cleric", "druid", "paladin", "sorcerer"). */
  casterClassList: string;
  /** Origem da conjuração na lista ("prepared" para Clérigo/Druida/Mago/Paladino/Ranger; "spontaneous" para Feiticeiro/Bardo/Assassino). */
  castingOrigin?: R1CastingOrigin;
  /** Nível de conjurador real validado (ex.: 13 Clérigo, 8 Druida). */
  casterLevel: number;
  /** Modificador do atributo de conjuração (ex.: SAB para Clérigo/Druida). */
  spellcastingAbilityMod: number;
  /** Bônus adicionais válidos na CD da magia (ex.: Foco em Magia). */
  spellDcMiscBonus?: number;
  /** Identificador canônico da ocorrência preparada ou slot autorizado. */
  preparedOccurrenceId: string;
  preparedSpellId: string;
  preparedCircle: number;
  /** Flag declarativa — NUNCA aceita sem `hostConfirmedOrigin` selado pelo servidor. */
  isDomainSlot?: boolean;
  /** Flag declarativa de metamagia — NUNCA aceita sem `hostConfirmedOrigin` selado pelo servidor. */
  metamagicFeats?: readonly R1HostConfirmedMetamagicFeat[];
  /** Confirmação selada pelo host para círculo superior, metamagia ou domínio. */
  hostConfirmedOrigin?: R1HostConfirmedCastOrigin;
  hasSpellSlotAvailable: boolean;
  isIncapacitated?: boolean;
  inAntimagicField?: boolean;
  components: R1CasterComponentsState;
  skills: R1CasterSkillProfile;
  /** Inscrições já decifradas anteriormente por este conjurador via Ler Magias. */
  knownInscriptionIds?: readonly string[];
  position?: Position | Position3D;
}

export type R1RollRequestKind = "skill" | "save" | "spell-resistance" | "ability";

export interface R1RollRequest {
  requestId: string;
  castId: string;
  spellId: R1AnySpellId;
  preparedOccurrenceId: string;
  kind: R1RollRequestKind;
  actorId: string;
  actorName: string;
  skillId?: "spellcraft" | "craft-alchemy";
  ability?: "wis";
  saveType?: SaveType;
  dc: number;
  dcVisibility: "gm-only" | "hidden" | "public";
  bonus: number;
  modifiers: readonly RollModifier[];
  purposePt: string;
  targetRefId: string;
  expectedContextVersion: number;
  hostRevision: number;
  /** Política estrita: o módulo puro nunca gera números aleatórios. */
  requiresAuthoritativeRng: true;
}

/**
 * Resultado de rolagem autoritativo emitido EXCLUSIVAMENTE pelo servidor (P3 / Interactive Rolls),
 * selado com Symbol privado em runtime. Qualquer objeto plano vindo do cliente é rejeitado.
 */
export interface R1AuthoritativeRollOutcome {
  readonly __r1RollOutcomeBrand: "server-authoritative-roll-outcome";
  readonly outcomeId: string;
  readonly castId: string;
  readonly requestId: string;
  readonly actorId: string;
  readonly naturalD20: number;
  readonly bonus: number;
  readonly total: number;
  readonly expectedContextVersion: number;
  readonly expectedHostRevision: number;
  readonly resolutionSource: "manual" | "timeout" | "delegated" | "gm-authoritative";
  readonly resolvedAtGameSeconds: number;
}

export interface R1RollValidationResult {
  valid: boolean;
  passed?: boolean;
  automaticResult?: "natural-20-save-success" | "natural-1-save-failure";
  reason?: string;
}

/**
 * Comprovante/ledger autoritativo de débito de slot emitido pelo servidor/host (selado via Symbol).
 * Exigido para qualquer continuação de rolagem com `slotCostDelta: 0`, impedindo que o cliente
 * forje `isRollContinuation: true` ou reaproveite resultados entre casts diferentes.
 */
export interface R1AuthoritativeSlotDebitLedger {
  readonly __r1SlotLedgerBrand: "server-authoritative-slot-ledger";
  readonly ledgerId: string;
  readonly castId: string;
  readonly spellId: R1AnySpellId;
  readonly casterId: string;
  readonly preparedOccurrenceId: string;
  readonly casterClassList: string;
  readonly preparedCircle: number;
  readonly targetRefId: string;
  readonly slotDebited: true;
  readonly debitedAtGameSeconds: number;
  readonly contextVersion: number;
  readonly hostRevision: number;
  readonly pendingRequestIds: readonly string[];
  readonly consumedOutcomeIds: readonly string[];
  readonly spellResistanceAlreadyPassed?: boolean;
  readonly wisdomCheckAlreadyFailed?: boolean;
  readonly craftAlchemyCheckAlreadyFailed?: boolean;
  readonly finalized: boolean;
}

export type R1AdjudicationCode =
  | "missing-target-model"
  | "missing-volume-model"
  | "missing-inscription-model"
  | "missing-aura-metadata"
  | "lingering-duration-uncertain"
  | "aura-distortion-overlap"
  | "unknown-barrier-material"
  | "cursed-scroll-trigger-risk"
  | "missing-symbol-spell-level"
  | "glyph-or-symbol-trap-handling"
  | "significant-sacred-or-unholy-substance"
  | "missing-poison-metadata"
  | "missing-receptacle-model";

export interface R1GmAdjudicationRequest {
  code: R1AdjudicationCode;
  spellId: R1AnySpellId;
  targetRefId?: string;
  reasonPt: string;
  missingFields: readonly string[];
  recommendedGmGuidancePt: string;
  blocksAutomaticResolution: boolean;
}

export type R1EventAudience = "player" | "gm-only" | "table-public";

export interface R1ProposedEvent {
  eventId: string;
  idempotencyKey: string;
  commandId: string;
  castId: string;
  spellId: R1AnySpellId;
  audience: R1EventAudience;
  kind: string;
  summaryPt: string;
  gameSeconds: number;
  contextVersion: number;
  hostRevision: number;
  slotCostDelta: 0 | 1;
  payload: Readonly<Record<string, unknown>>;
}

export type R1ResolutionStatus =
  | "resolved"
  | "awaiting-rolls"
  | "gm-adjudication-required"
  | "interaction-required"
  | "rejected"
  | "cancelled";

export interface R1ResolutionEnvelope<TPlayerView, TGmAudit> {
  contractVersion: typeof R1_UTILITY_CONTRACT_VERSION;
  spellId: R1AnySpellId;
  castId: string;
  status: R1ResolutionStatus;
  commandId: string;
  idempotencyKey: string;
  replaySafe: true;
  contextVersion: number;
  hostRevision: number;
  /** 1 somente quando uma conjuração legítima é iniciada/consumida; 0 em recusa, cancelamento ou continuação selada. */
  slotCostDelta: 0 | 1;
  /** IDs de outcomes autoritativos consumidos nesta transição (para o host marcar uso único no ledger). */
  newlyConsumedOutcomeIds: readonly string[];
  /** True quando este cast atingiu estado terminal e não aceita novas continuações/resoluções. */
  castFinalized: boolean;
  playerView: TPlayerView;
  gmPrivateAudit: TGmAudit;
  rollRequests: readonly R1RollRequest[];
  adjudications: readonly R1GmAdjudicationRequest[];
  proposedEvents: readonly R1ProposedEvent[];
  rejectionCode?: string;
  rejectionReasonPt?: string;
}

/** Marca declarativa (complementada por selo Symbol em runtime — nunca suficiente sozinha). */
export type R1ProjectionOrigin = "server-authorized-slice";
