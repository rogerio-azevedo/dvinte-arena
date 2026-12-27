import type { SupportLevel } from "@/lib/data/compendium/schema";
import type {
  Ability,
  ActiveEffect,
  ActiveEffectDurationKind,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  Condition,
  DamageType,
  Position,
  SaveType,
} from "../../types";
import type { DurationMetamagic } from "../metamagic";
import type { SpellRangeSpec } from "../runtime-contract";

export const P7_CONTROL_CONTRACT_VERSION = "p7-control-debuffs-v1" as const;

export const P7_SRD_PINNED_COMMIT = "c7f30a0ce11a579f75456746f278a4c75f67b4c1" as const;

/** Família A: Compulsão, sono em massa, paralisia e controle de ação (4 IDs). */
export const P7_COMPULSION_AND_HOLD_IDS = [
  "deep-slumber",
  "hold-animal",
  "hideous-laughter",
  "halt-undead",
] as const;

/** Família B: Medo em grupo e maldição permanente (2 IDs). */
export const P7_FEAR_AND_CURSE_IDS = ["scare", "bestow-curse"] as const;

/** Família C: Fadiga e exaustão — raio temporário e cones instantâneos (3 IDs). */
export const P7_FATIGUE_EXHAUSTION_IDS = [
  "ray-of-exhaustion",
  "waves-of-fatigue",
  "waves-of-exhaustion",
] as const;

/** Família D: Penalidade mental vs dano de atributo real e níveis negativos (3 IDs). */
export const P7_ABILITY_AND_DRAIN_IDS = [
  "touch-of-idiocy",
  "chill-touch",
  "enervation",
] as const;

/** Todos os 12 IDs realmente inéditos entregues como módulos puros em P7-CONTROLE/DEBUFFS. */
export const P7_CONTROL_SPELL_IDS = [
  ...P7_COMPULSION_AND_HOLD_IDS,
  ...P7_FEAR_AND_CURSE_IDS,
  ...P7_FATIGUE_EXHAUSTION_IDS,
  ...P7_ABILITY_AND_DRAIN_IDS,
] as const;

/** 3 candidatas da triagem mantidas bloqueadas/adiadas explicitamente por primitivas ausentes. */
export const P7_BLOCKED_SPECIAL_IDS = [
  "ghoul-touch",
  "eyebite",
  "symbol-of-pain",
] as const;

export type P7CompulsionAndHoldId = (typeof P7_COMPULSION_AND_HOLD_IDS)[number];
export type P7FearAndCurseId = (typeof P7_FEAR_AND_CURSE_IDS)[number];
export type P7FatigueExhaustionId = (typeof P7_FATIGUE_EXHAUSTION_IDS)[number];
export type P7AbilityAndDrainId = (typeof P7_ABILITY_AND_DRAIN_IDS)[number];
export type P7ControlSpellId = (typeof P7_CONTROL_SPELL_IDS)[number];
export type P7BlockedSpecialSpellId = (typeof P7_BLOCKED_SPECIAL_IDS)[number];

export type P7SpellFamilyKind =
  | "sleep-hd-burst"
  | "hold-animal"
  | "hideous-laughter"
  | "halt-undead"
  | "fear-multi-target"
  | "bestow-curse"
  | "ray-of-exhaustion"
  | "waves-of-fatigue"
  | "waves-of-exhaustion"
  | "mental-ability-penalty"
  | "chill-touch-charges"
  | "enervation-drain";

export type P7SpellListId =
  | "assassin"
  | "bard"
  | "cleric"
  | "domain:animal"
  | "druid"
  | "ranger"
  | "sorcerer"
  | "wizard";

export type P7SpellDescriptor = "mind-affecting" | "fear" | "evil";

export interface P7SrdSourceCitation {
  collection: "Revised System Reference Document v3.5";
  file: string;
  anchor: string;
  commit: typeof P7_SRD_PINNED_COMMIT;
}

export interface P7ParserDiscrepancyNote {
  shardFieldsMalformed: readonly string[];
  explanationPt: string;
}

export interface P7TargetingSpec {
  mode: "single-creature" | "multi-creature" | "hd-burst" | "cone-burst";
  /** Para `multi-creature` com limite fixo (ex.: `halt-undead` = 3). */
  fixedMaxTargets?: number;
  /** Para `multi-creature` escalonado por NC (ex.: `scare` = 1 / 3 NC). */
  targetsPerClDivisor?: number;
  minCasterLevelForOneTarget?: number;
  /** Distância máxima 3D par-a-par entre quaisquer dois alvos (SRD 3.5: 30 pés). */
  maxPairwiseSpreadFeet?: number;
  /** Para `hd-burst`: raio 3D da explosão (SRD 3.5: 10 pés) e orçamento total de DV (10 DV). */
  burstRadiusFeet?: number;
  hdBudget?: number;
  /** Para `cone-burst`: comprimento do cone em pés (30 pés / 60 pés). */
  coneLengthFeet?: number;
  /** Em áreas (`cone-burst` / `hd-burst`), aliados na área também são afetados (aviso de fogo amigo). */
  affectsAlliesInArea?: boolean;
  /** Exige criatura viva (rejeita ou ignora mortos-vivos e construtos). */
  livingOnly?: boolean;
  /** Restringe estritamente a um tipo de criatura na validação de alvo (ex.: `animal`, `undead`). */
  requiredCreatureType?: "animal" | "undead";
  /** Aceita tanto vivos quanto mortos-vivos com efeitos distintos (`chill-touch`, `enervation`). */
  livingOrUndeadSplit?: boolean;
  /** Teto estrito de DV afetáveis (ex.: `scare`: `< 6` DV). */
  maxAffectedHdExclusive?: number;
  /** Limiar mínimo de INT para ser afetado (ex.: `hideous-laughter`: INT >= 3). */
  minIntelligenceScore?: number;
}

export interface P7AttackRollSpec {
  kind: "none" | "melee-touch" | "ranged-touch";
  /** Se verdadeiro, 20 natural + confirmação aplica ×2 em dano/níveis negativos (SRD 3.5). */
  canCrit: boolean;
  critRange?: number;
  critMultiplier?: number;
  /** Alvo voluntário pode dispensar jogada de ataque de toque (ex.: `bestow-curse` em aliado? Raramente, mas explícito). */
  autoHitsWilling?: boolean;
}

export interface P7SaveSpec {
  kind: "none" | "will-negates" | "will-partial" | "fort-negates" | "fort-partial" | "split-by-target";
  saveType?: SaveType;
  effect?: "negates" | "partial";
  /** Para `hideous-laughter`: +4 no TR quando o tipo de criatura difere do conjurador. */
  differentTypeBonus?: number;
  /** Para `halt-undead`: mortos-vivos sem mente não fazem TR. */
  mindlessUndeadNoSave?: boolean;
  /** Para `hold-animal`: TR de Vontade repetido por turno como ação de rodada completa puramente mental. */
  repeatedSaveEachTurn?: boolean;
  textPt: string;
}

export interface P7DurationSpec {
  kind:
    | "instantaneous"
    | "rounds-per-cl"
    | "minutes-per-cl"
    | "ten-minutes-per-cl"
    | "permanent"
    | "instantaneous-with-timed-negative-levels";
  roundsPerCl?: number;
  /** Para `enervation`: duração dos níveis negativos em horas (1 h/NC, máx. 15 h) e 1 h de PV temp em morto-vivo. */
  negativeLevelMaxHours?: number;
  undeadTempHpHours?: number;
  dismissible: boolean;
  dispellable: boolean;
  activeEffectDurationKind: ActiveEffectDurationKind | "instantaneous";
  textPt: string;
}

export interface P7MetamagicEligibilitySpec {
  extendEligible: boolean;
  extendBlockReasonPt?: string;
  persistentEligible: false;
  persistentBlockReasonPt: string;
  dmmEligibleLists: readonly P7SpellListId[];
}

export interface P7ControlSpellSpec {
  id: P7ControlSpellId;
  namePt: string;
  nameEn: string;
  aliases: readonly string[];
  family: P7SpellFamilyKind;
  school: "enchantment" | "necromancy";
  subschool?: "compulsion";
  descriptors: readonly P7SpellDescriptor[];
  /** Verdadeiro quando o texto SRD indica explicitamente energia negativa (bloqueado por Proteção contra a Morte). */
  isNegativeEnergy: boolean;
  /** Verdadeiro quando a magia impõe controle/compulsão mental ou medo relevante para política PvP/consentimento. */
  requiresPcConsentForPvpControl: boolean;
  levelsByList: Readonly<Partial<Record<P7SpellListId, number>>>;
  castingTimePt: string;
  castingTimeRounds: number;
  /** Verdadeiro para magias "1 rodada" que concluem no início do próximo turno (`deep-slumber`). */
  completesNextTurn: boolean;
  components: {
    verbal: boolean;
    somatic: boolean;
    material: boolean;
    costlyMaterialGp?: number;
  };
  rangeSpec: SpellRangeSpec;
  rangeTextPt: string;
  targeting: P7TargetingSpec;
  attack: P7AttackRollSpec;
  save: P7SaveSpec;
  spellResistance: boolean;
  duration: P7DurationSpec;
  metamagic: P7MetamagicEligibilitySpec;
  /** Limitações honestas documentadas no módulo puro (sem inventar automação). */
  honestLimitationsPt: readonly string[];
  parserDiscrepancy?: P7ParserDiscrepancyNote;
  srdSource: P7SrdSourceCitation;
  /** Selo honesto preservado (`reference` até integração serial e QA real). */
  honestSupport: SupportLevel;
}

export interface P7BlockedSpellSpec {
  id: P7BlockedSpecialSpellId;
  namePt: string;
  nameEn: string;
  aliases: readonly string[];
  school: "necromancy";
  descriptors: readonly P7SpellDescriptor[];
  levelsByList: Readonly<Record<string, number>>;
  blockedReasonPt: string;
  missingPrimitives: readonly string[];
  srdSource: P7SrdSourceCitation;
  honestSupport: "reference";
}

export type P7BestowCurseChoice =
  | { mode: "ability-decrease"; ability: Ability }
  | { mode: "rolls-penalty" }
  | { mode: "inaction-chance" }
  | { mode: "custom"; customDescriptionPt?: string };

export interface P7PerceptionContext {
  /** IDs de combatentes efetivamente percebidos pelo conjurador no momento da conjuração. */
  perceivedCombatantIds: ReadonlySet<string> | readonly string[];
}

export interface P7PcControlConsentContext {
  /** Consentimento explícito do jogador dono do PC alvo para PvP de controle mental/debuff comportamental. */
  consentedTargetPcIds?: ReadonlySet<string> | readonly string[];
  /** Autorização explícita do Mestre para resolução sob arbitragem de mesa sobre PCs. */
  gmAuthorizedPvpControl?: boolean;
  /** Identifica quando a ação está sendo disparada pelo Mestre (ex.: NPC/monstro ou ruling explícito). */
  initiatedByGm?: boolean;
}

export type P7CastOriginRequest =
  | {
      kind: "prepared";
      preparedEntryId: string;
      listId?: string;
      metamagic?: DurationMetamagic;
    }
  | {
      kind: "spontaneous";
      listId: P7SpellListId;
      slotLevel: number;
      metamagic?: DurationMetamagic;
    }
  | {
      kind: "anyspell";
      preparedEntryId: string;
      metamagic?: DurationMetamagic;
    }
  | {
      kind: "consumable";
      consumableKind: "scroll" | "wand";
      casterLevel: number;
      saveDcOverride?: number;
      listId?: P7SpellListId;
    };

export interface P7CastRequest {
  state: CombatState;
  actorId: string;
  spellId: string;
  origin: P7CastOriginRequest;
  /** Alvo único (`hold-animal`, `hideous-laughter`, `bestow-curse`, `ray-of-exhaustion`, `touch-of-idiocy`, `chill-touch`, `enervation`). */
  targetId?: string;
  /** Seleção explícita multi-alvo (`halt-undead` até 3, `scare` até `floor(CL/3)`). */
  targetIds?: readonly string[];
  /** Ponto de origem/direção para áreas (`deep-slumber` explosão 3 m, `waves-of-fatigue` cone 9 m, `waves-of-exhaustion` cone 18 m). */
  destination?: Position;
  destinationElevationFeet?: number;
  /** Escolha obrigatória de modo para `bestow-curse`. */
  curseChoice?: P7BestowCurseChoice;
  /** Contexto autoritativo de percepção do conjurador (evita oráculo de alvo oculto). */
  perception?: P7PerceptionContext;
  /** Política de consentimento/arbitragem GM para controle mental sobre outros jogadores. */
  pcControlConsent?: P7PcControlConsentContext;
  /** Disparo defensivo (anotado no plano para contrato de AoO/Concentração). */
  castDefensively?: boolean;
  /** ID de ação determinístico para `replayFingerprint` e âncoras de efeito. */
  actionId?: string;
  /** Versão de regras do encontro (padrão `state.rulesVersion ?? "checks-v3"`). */
  rulesVersion?: CombatRuleVersion;
}

export type P7RejectionCode =
  | "UNKNOWN_SPELL_ID"
  | "SPELL_BLOCKED_MISSING_PRIMITIVES"
  | "ACTOR_NOT_FOUND"
  | "ACTOR_CANNOT_ACT"
  | "INSUFFICIENT_ACTION_ECONOMY"
  | "CASTING_IMPEDED_SILENCE"
  | "CASTING_IMPEDED_ANTIMAGIC"
  | "CASTING_IMPEDED_WILD_SHAPE"
  | "CASTING_IMPEDED_RAGE"
  | "INVALID_SLOT_ORIGIN"
  | "PREPARED_ENTRY_NOT_FOUND"
  | "PREPARED_ENTRY_ALREADY_SPENT"
  | "PREPARED_ENTRY_SPELL_MISMATCH"
  | "SPONTANEOUS_SLOT_UNAVAILABLE"
  | "SPELL_NOT_ON_LIST"
  | "ANYSPELL_INELIGIBLE"
  | "METAMAGIC_INELIGIBLE"
  | "CASTING_ABILITY_TOO_LOW"
  | "MISSING_TARGET"
  | "UNPERCEIVED_OR_INVALID_TARGET"
  | "TARGET_OUT_OF_RANGE"
  | "NO_LINE_OF_EFFECT"
  | "INVALID_CREATURE_TYPE"
  | "TOO_MANY_TARGETS"
  | "PAIRWISE_SPREAD_EXCEEDED"
  | "MISSING_DESTINATION"
  | "INVALID_DESTINATION"
  | "MISSING_CURSE_CHOICE"
  | "INVALID_CURSE_CHOICE"
  | "CUSTOM_CURSE_REQUIRES_GM"
  | "PC_MENTAL_CONTROL_CONSENT_REQUIRED"
  | "FROZEN_PLAN_MISMATCH"
  | "MISSING_AUTHORITATIVE_ROLL"
  | "INVALID_AUTHORITATIVE_ROLL";

export interface P7ValidationFailure {
  ok: false;
  code: P7RejectionCode;
  reasonPt: string;
  /** Bloqueia qualquer consumo de espaço de magia ou ação. */
  consumesSlot: false;
  consumesAction: false;
  requiresGmArbitration?: boolean;
  missingPrimitives?: readonly string[];
}

export interface P7SlotDebitProposal {
  originKind: P7CastOriginRequest["kind"];
  listId: P7SpellListId;
  nativeSpellLevel: number;
  effectiveSlotLevel: number;
  casterLevel: number;
  saveDc: number;
  preparedEntryId?: string;
  spontaneousSlotLevel?: number;
  metamagic?: DurationMetamagic;
  turnUndeadCost: number;
  requiresFullRoundAction: boolean;
  completesNextTurn: boolean;
}

export type P7ImmunityReasonCode =
  | "dead-or-destroyed"
  | "already-unconscious-or-sleeping"
  | "unknown-hit-dice"
  | "non-living-undead"
  | "non-living-construct"
  | "wrong-creature-type"
  | "mind-affecting-immune"
  | "mind-blank"
  | "sleep-immune-elf"
  | "sleep-immune-dragon"
  | "sleep-immune-type"
  | "fear-immune"
  | "paralysis-immune-freedom-of-movement"
  | "fatigue-exhaustion-immune"
  | "already-fatigued"
  | "already-exhausted"
  | "death-ward-negative-energy"
  | "ability-damage-immune"
  | "intelligence-too-low"
  | "hd-too-high"
  | "spell-immunity"
  | "antimagic-field";

export interface P7ImmunityEvaluation {
  immune: boolean;
  code?: P7ImmunityReasonCode;
  reasonPt?: string;
  /** Em `deep-slumber`, criaturas imunes selecionadas no orçamento de 10 DV consomem DV sem realocar. */
  consumesHdBudget?: boolean;
  /** Para `chill-touch`, imunidade apenas ao dano de FOR preserva 1d6 de energia negativa (salvo Death Ward). */
  partialImmunityKind?: "str-damage-only";
}

export interface P7PcControlPolicyResult {
  allowed: boolean;
  requiresGmArbitration: boolean;
  requiresHumanPlayerSave: boolean;
  preservesOriginalOwnerId: true;
  behavioralNoticePt?: string;
  rejectionReasonPt?: string;
}

export type P7RollRequirement =
  | {
      rollKey: string;
      kind: "deafness-miscast";
      spellId: P7ControlSpellId;
      actorId: string;
      failThresholdPercent: 20;
      perceivedByCaster: true;
    }
  | {
      rollKey: string;
      kind: "touch-attack";
      spellId: P7ControlSpellId;
      actorId: string;
      targetId: string;
      targetName: string;
      attackKind: "melee-touch" | "ranged-touch";
      attackBonus: number;
      touchAc: number;
      canCrit: boolean;
      perceivedByCaster: boolean;
    }
  | {
      rollKey: string;
      kind: "crit-confirm";
      spellId: P7ControlSpellId;
      actorId: string;
      targetId: string;
      targetName: string;
      attackKind: "melee-touch" | "ranged-touch";
      attackBonus: number;
      touchAc: number;
      perceivedByCaster: boolean;
    }
  | {
      rollKey: string;
      kind: "spell-resistance";
      spellId: P7ControlSpellId;
      actorId: string;
      targetId: string;
      targetName: string;
      casterLevelCheckBonus: number;
      effectiveSr: number;
      perceivedByCaster: boolean;
    }
  | {
      rollKey: string;
      kind: "save";
      spellId: P7ControlSpellId;
      targetId: string;
      targetName: string;
      saveType: SaveType;
      dc: number;
      contextualBonus?: { label: string; value: number };
      /** Verdadeiro quando o alvo é PC humano real (nunca rolar silenciosamente no motor). */
      requiresHumanPlayerRoll: boolean;
      perceivedByCaster: boolean;
    }
  | {
      rollKey: string;
      kind: "effect-dice";
      spellId: P7ControlSpellId;
      targetId: string;
      targetName: string;
      purpose:
        | "touch-of-idiocy-penalty"
        | "chill-touch-damage"
        | "chill-touch-undead-panic-rounds"
        | "enervation-negative-levels"
        | "enervation-undead-temp-hp";
      formula: string;
      minValue: number;
      maxValue: number;
      perceivedByCaster: boolean;
    };

export interface P7AuthoritativeRollInput {
  rollKey: string;
  /** Para d20 (ataque, confirmação, RM, TR) = face 1..20; para d100 = 1..100; para dados = total rolado. */
  value: number;
  /** Em rolagens de TR/ataque/RM com bônus pré-computado opcional; quando ausente, o módulo soma o bônus canônico. */
  totalOverride?: number;
  /** Face natural explícita para TR/ataque (1 ou 20). */
  natural?: number;
}

export interface P7PlannedTarget {
  targetId: string;
  targetName: string;
  isAlly: boolean;
  isRealPc: boolean;
  perceivedByCaster: boolean;
  distanceFeet: number;
  targetBranch: "living" | "undead" | "construct" | "animal" | "other";
  hitDiceCount?: number;
  hdAllocated?: boolean;
  immunity: P7ImmunityEvaluation;
  pcControlPolicy: P7PcControlPolicyResult;
  effectiveSr: number;
  requiresTouchAttack: boolean;
  touchAttackKind?: "melee-touch" | "ranged-touch";
  touchAttackBonus?: number;
  touchAc?: number;
  requiresSrCheck: boolean;
  requiresSave: boolean;
  saveType?: SaveType;
  saveDc?: number;
  contextualSaveBonus?: { label: string; value: number };
  requiresHumanPlayerSave: boolean;
}

export interface P7DurationSchedule {
  durationKind: ActiveEffectDurationKind | "instantaneous";
  durationRounds: number | null;
  durationSeconds: number | null;
  extended: boolean;
  dispellable: boolean;
  dismissible: boolean;
  recoverySummaryPt: string;
}

export interface P7CastPlan {
  ok: true;
  contractVersion: typeof P7_CONTROL_CONTRACT_VERSION;
  replayFingerprint: string;
  spellId: P7ControlSpellId;
  actorId: string;
  actorName: string;
  rulesVersion: CombatRuleVersion;
  slotDebit: P7SlotDebitProposal;
  durationSchedule: P7DurationSchedule;
  curseChoice?: Exclude<P7BestowCurseChoice, { mode: "custom" }>;
  friendlyFireWarning: boolean;
  friendlyFireAllyIds: readonly string[];
  areaOrigin?: Position;
  areaOriginElevationFeet?: number;
  /** Para `deep-slumber`: orçamento de DV (10) — NUNCA expor diretamente se houve alvo oculto. */
  hdAllocationSummary?: {
    totalBudget: number;
    spentHd: number;
    remainingHd: number;
    includesHiddenTarget: boolean;
  };
  deafnessMiscastCheckRequired: boolean;
  targets: readonly P7PlannedTarget[];
  rollRequirements: readonly P7RollRequirement[];
  warningsPt: readonly string[];
}

export type P7PreflightResult = P7CastPlan | P7ValidationFailure;

export interface P7AbilityPenaltyProposal {
  kind: "ability-penalty";
  spellId: "touch-of-idiocy" | "bestow-curse";
  penalties: Partial<Record<Ability, number>>;
  minimumScoreFloor: 1;
  /** Verdadeiro sempre: penalidade NUNCA é dano/dreno de atributo e NUNCA reduz abaixo de 1. */
  isAbilityDamage: false;
  blockedSpellCircles?: readonly number[];
  maxCastableSpellLevelAfter?: number | null;
}

export interface P7AbilityDamageProposal {
  kind: "ability-damage";
  spellId: "chill-touch";
  ability: "str";
  amount: number;
  /** Verdadeiro sempre: dano de atributo PODE reduzir a 0 (paralisado + indefeso) e persiste após combate. */
  canReduceToZero: true;
  isAbilityDamage: true;
}

export interface P7NegativeLevelProposal {
  count: number;
  durationHours: number;
  durationRounds: number;
  durationSeconds: number;
  risksPermanentDrain: false;
  causesInstantDeath: boolean;
  totalNegativeLevelsAfter: number;
  requiresPlayerSlotChoice: boolean;
  highestSpellCircleAffected?: number;
}

export interface P7TempHpGrantProposal {
  sourceId: string;
  amount: number;
  durationHours: number;
  durationRounds: number;
  durationSeconds: number;
}

export interface P7ChillTouchChargePool {
  casterId: string;
  castActionId: string;
  casterLevel: number;
  saveDc: number;
  totalTouches: number;
  remainingTouches: number;
  active: boolean;
}

export interface P7TargetResolutionOutcome {
  targetId: string;
  targetName: string;
  perceivedByCaster: boolean;
  status:
    | "affected"
    | "partial"
    | "resisted-save"
    | "resisted-sr"
    | "missed-touch"
    | "immune"
    | "no-effect"
    | "miscast";
  touchHit?: boolean;
  touchCritical?: boolean;
  srPassed?: boolean;
  saveSucceeded?: boolean;
  saveTotal?: number;
  saveDc?: number;
  hpDamageDealt?: number;
  hpDamageType?: DamageType;
  conditionsApplied: readonly Condition[];
  conditionsRemoved: readonly Condition[];
  effectToApply?: ActiveEffect;
  effectsToRemoveIds?: readonly string[];
  abilityPenalty?: P7AbilityPenaltyProposal;
  abilityDamage?: P7AbilityDamageProposal;
  negativeLevels?: P7NegativeLevelProposal;
  tempHpGrant?: P7TempHpGrantProposal;
  /** Para `hideous-laughter`: bloqueia ações sem marcar `helpless` nem `dazed`. */
  incapacitatedWithoutHelpless?: boolean;
  /** Para `bestow-curse` 50% inação: indica checagem por turno via rolagem autoritativa. */
  inactionChancePercent?: 50;
  /** Para `halt-undead`: sinaliza quebra imediata ao sofrer ataque ou dano. */
  breaksOnAttackOrDamage?: boolean;
  /** Preserva `ownerId` e informa requisitos de arbitragem/escolha sem inventar automação. */
  requiresGmArbitration?: boolean;
  behavioralNoticePt?: string;
  summaryPt: string;
}

export interface P7HostPrivateResolution {
  ok: true;
  contractVersion: typeof P7_CONTROL_CONTRACT_VERSION;
  replayFingerprint: string;
  spellId: P7ControlSpellId;
  actorId: string;
  actorName: string;
  slotDebit: P7SlotDebitProposal;
  miscastByDeafness: boolean;
  chillTouchChargePool?: P7ChillTouchChargePool;
  outcomes: readonly P7TargetResolutionOutcome[];
  events: readonly CombatEvent[];
}

export type P7ResolveResult = P7HostPrivateResolution | P7ValidationFailure;

export type P7ViewerRole = "gm" | "player";

export interface P7ProjectionPolicy {
  viewerRole: P7ViewerRole;
  viewerActorId?: string;
  viewerPerceivedCombatantIds?: ReadonlySet<string> | readonly string[];
  hideDcFromPlayers?: boolean;
}

export interface P7ProjectedRollRequirement {
  visibility: "gm-full" | "viewer-redacted";
  rollKey: string;
  kind: P7RollRequirement["kind"];
  spellId: P7ControlSpellId;
  targetId?: string;
  targetName?: string;
  saveType?: SaveType;
  attackKind?: "melee-touch" | "ranged-touch";
  requiresHumanPlayerRoll?: boolean;
  dcVisibility: "public" | "hidden";
  dc?: number;
  effectiveSr?: number;
  touchAc?: number;
  formula?: string;
}

export interface P7ProjectedPlan {
  visibility: "gm-full" | "viewer-redacted";
  spellId: P7ControlSpellId;
  actorId: string;
  actorName: string;
  friendlyFireWarning: boolean;
  friendlyFireAllyIds: readonly string[];
  visibleTargetIds: readonly string[];
  rollRequirements: readonly P7ProjectedRollRequirement[];
  hasOnlyHiddenPendingRolls: boolean;
  /** Omitido para jogador se qualquer alvo oculto participou da alocação de `deep-slumber`. */
  hdAllocationSummary?: {
    totalBudget: number;
    spentHd: number;
    remainingHd: number;
  };
  warningsPt: readonly string[];
}

export interface P7ProjectedOutcome {
  targetId: string;
  targetName: string;
  status: P7TargetResolutionOutcome["status"];
  conditionsApplied: readonly Condition[];
  summaryPt: string;
  behavioralNoticePt?: string;
}

export interface P7ProjectedResolution {
  visibility: "gm-full" | "viewer-redacted";
  spellId: P7ControlSpellId;
  actorId: string;
  actorName: string;
  miscastByDeafness: boolean;
  outcomes: readonly P7ProjectedOutcome[];
  events: readonly CombatEvent[];
}
