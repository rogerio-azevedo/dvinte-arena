import type { GlaiveContinuation, SavingEssenceId } from "../combat/warlock-essence-save";
import type {R4RuntimeLedger,R4RuntimeReceipt} from "@/lib/rules/spells/r4-host-runtime";
import type {
  Ability,
  AooMode,
  PendingAoo,
  AnyspellPreparationMeta,
  CharacterPortrait,
  CombatAction,
  CombatRuleVersion,
  Condition,
  DamageType,
  DieRoll,
  HoldMode,
  RollModifier,
  SaveType,
} from "@/lib/rules/types";

export const INTERACTIVE_ROLL_SCHEMA_VERSION = 1 as const;
export const DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS = 10_000;
export const MAX_RECENT_RESOLVED_ROLLS = 48;

export type InteractiveRollKind =
  | "initiative"
  | "dying-stabilize"
  | "save"
  | "opposed"
  | "skill"
  | "concentration"
  | "spell-resistance";

export type PendingRollStatus = "pending" | "resolved" | "expired" | "cancelled";

export type RollResolutionSource = "manual" | "timeout" | "delegated" | "auto-ai";

export type RollVisibility = "public" | "owner-and-gm" | "gm-only";

export type DcVisibility = "public" | "gm-only" | "hidden";

export type InteractiveRollTimerMode = "timed-10s" | "narrative-no-deadline";

export interface InteractiveRollConfig {
  enabled: boolean;
  defaultTimeoutMs?: number;
  timerMode?: InteractiveRollTimerMode;
  nowMs?: number;
  /** Momento em que o banner fica legitimamente disponível (ex.: após countdown de lobby). */
  availableAtMs?: number;
  encounterId?: string;
  sessionId?: string;
  /** Em Mesa GM, controle por unidade ("gm" | "ai"); unidades sem dono humano seguem esta política. */
  gmUnitControl?: Record<string, "gm" | "ai">;
  /** Combatentes de jogadores ausentes já delegados para resolução automática pela IA. */
  autoDelegatedActorIds?: string[];
  /** Combatentes de jogadores ausentes sob controle manual temporário do Mestre. */
  gmDelegatedActorIds?: string[];
  /** Se verdadeiro (ex.: Mesa GM), permite ocultar CD de saves/perícias aos jogadores conforme configuração. */
  hideSaveDcFromPlayers?: boolean;
}

export interface CanonicalRollResult {
  naturalRolls: number[];
  natural: number;
  bonus: number;
  total: number;
  dc?: number;
  natural20?: boolean;
  natural1?: boolean;
  passed?: boolean;
  summaryPt: string;
  opponentRoll?: number;
  opponentBonus?: number;
  opponentTotal?: number;
  rerolls?: number;
  tieBreakerRoll?: number;
  fallbackLabelPt?: string;
}

export interface InitiativeRollEntry {
  combatantId: string;
  name: string;
  team: "party" | "monsters";
  ownerId?: string;
  isCompanion?: boolean;
  bonus: number;
  dexScore: number;
  status: "pending" | "rolled";
  rollRequestId?: string;
  natural?: number;
  total?: number;
  tieBreakerRoll?: number;
  resolutionSource?: RollResolutionSource;
  resolvedAtMs?: number;
}

export type DualHumanOpposedManeuverKind =
  | "grapple-start"
  | "grapple-escape"
  | "grapple-damage"
  | "grapple-pin"
  | "grapple-hog-tie"
  | "trip"
  | "improved-grab";

export type SpellSrOriginKind =
  | "prepared-normal"
  | "prepared-domain"
  | "anyspell"
  | "prepared-metamagic"
  | "cleric-cure-conversion"
  | "cleric-inflict-conversion"
  | "spontaneous"
  | "legacy";

/**
 * Metadados canônicos server-only da conjuração congelados antes da RM interativa (P3),
 * garantindo retomada fiel do círculo nativo efetivo, origem, atributo, escola e metamagia
 * (ex.: Druida C4 vs Clérigo normal/domínio C5, Anyspell, conversão de Clérigo, toque pós-acerto).
 */
export interface SpellSrCastMetadata {
  effectiveSpellLevel?: number;
  spellSchool?: string;
  spellAbilityOverride?: Ability;
  preparedEntryId?: string;
  originProgressionId?: string;
  originListId?: string;
  originKind?: SpellSrOriginKind;
  domainRestricted?: boolean;
  slotCircle?: number;
  viaAnyspell?: AnyspellPreparationMeta;
  effectiveMetamagic?: CombatAction["metamagic"];
}

export interface PendingSpellSrBatch extends SpellSrCastMetadata {
  groupId: string;
  casterId: string;
  spellId: string;
  spellName: string;
  effectiveCl: number;
  action: CombatAction;
  hostileCast: boolean;
  /** Quando true (ex.: Cure vs morto-vivo), o toque já foi resolvido e acertou antes da RM. */
  touchAlreadyHit?: boolean;
  /** Posição do foco no instante da conjuração (preserva área/encadeamento se o foco morrer durante a espera). */
  focusPosition?: { x: number; y: number };
  /** Elevação (em pés) do foco no instante da conjuração. */
  focusElevationFeet?: number;
  /** Snapshot ordenado de todos os alvos legais selecionados no instante da conjuração (com ou sem RM). */
  snapshotTargetIds?: string[];
  /** Alvos ocultos (não percebidos pelo conjurador) congelados no host para resolução privada sem espera observável. */
  hiddenTargetIds?: string[];
  /** Identificador de ação congelado no host para idempotência/auditoria. */
  actionId?: string;
  /** Revisão do estado interativo congelada no instante da conjuração. */
  stateRevision?: number;
  /** Resultados canônicos de RM já resolvidos por targetId. */
  srOutcomes: Record<string, "passed" | "resisted">;
  /** Alvos que ainda aguardam rolagem de RM neste lote. */
  pendingTargetIds: string[];
}

export type RollContinuation =
  | import("../spells/remove-paralysis-retry").RemoveParalysisRetryContinuation
  | import("../equipment-property-runtime/weapon-v8-riders").DisruptionContinuation
  | import("../spells/instant-death").InstantDeathSaveContinuation
  | import("../spells/p7-control/ray-exhaustion-host").RayHostContinuation
  | import("../spells/p7-control/touch-idiocy-host").IdiocyHostContinuation
  | import("../spells/p7-control/enervation-host").EnervationHostContinuation
  | {kind:"r4-host-phase";actionId:string;phaseId:string}
  | {kind:"hide-ward-will";castId:string;observerId:string}
  | {kind:"enlarge-self-concentration";castId:string}
  | {
      kind: "initiative-entry";
      combatantId: string;
      initiativeBonus: number;
      dexScore: number;
    }
  | {
      kind: "dying-stabilize";
      actorId: string;
      round: number;
      turnIndex: number;
      usesChecksV3: boolean;
    }
  | {
      kind: "spell-area-save";
      casterId: string;
      targetId: string;
      spellId: string;
      spellName: string;
      spellLevel: number;
      school?: string;
      saveType: SaveType;
      dc: number;
      onSave: "half" | "negates" | "partial";
      evasionEligible: boolean;
      damageType: DamageType;
      rolledDice: DieRoll[];
      primaryDamage: number;
      secondaryDamage: number;
      secondaryDamageType?: DamageType;
      sourceLabelPt: string;
      cl: number;
      rulesVersion: CombatRuleVersion;
      /** Coluna de Chamas: aplica split 50% fogo / 50% divino em passe único de dano após Reflexos/Evasão. */
      splitFireDivine?: boolean;
      /** Lote P6-DANO: resolução parcial específica para Grito / Grito Maior / Explosão Solar. */
      p6AreaMechanic?: "shout" | "shout-greater" | "sunburst";
      p6DeafenedRounds?: number;
      p6DestroySunlightUndead?: boolean;
      secondarySaveCondition?: {
        save: SaveType;
        condition: Condition;
        rounds: number;
      };
    }
  | {
      kind: "spell-area-secondary-save";
      casterId: string;
      targetId: string;
      spellId: string;
      spellName: string;
      spellLevel: number;
      school?: string;
      saveType: SaveType;
      dc: number;
      condition: Condition;
      rounds: number;
      cl: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "spell-damage-save";
      casterId: string;
      targetId: string;
      spellId: string;
      spellName: string;
      spellLevel: number;
      school?: string;
      saveType: SaveType;
      dc: number;
      onSave: "half" | "negates";
      evasionEligible: boolean;
      damageType: DamageType;
      rolledDice: DieRoll[];
      baseDamage: number;
      sourceLabelPt: string;
      cl: number;
      applyCondition?: Condition;
      conditionRounds?: number;
      rulesVersion: CombatRuleVersion;
      /** Energia negativa sobre morto-vivo involuntário: falha no Vontade aplica cura limitada a maxHp. */
      negativeEnergyHealUndead?: boolean;
      /** Doença Plena (`harm`) em morto-vivo involuntário: além de curar, limpa condições e dano de atributo. */
      harmUndeadCleanse?: boolean;
      /** Piso mínimo de PV preservado após dano (ex.: Doença Plena `harm` jamais reduz vivo abaixo de 1 PV). */
      minHpFloor?: number;
      /** Magia direcionada à distância sem ataque de toque (ex.: Infligir Ferimentos em Massa). */
      targetedNoTouch?: boolean;
    }
  | {
      kind: "spell-control-save";
      casterId: string;
      targetId: string;
      spellId: string;
      spellName: string;
      spellLevel: number;
      school?: string;
      saveType: SaveType;
      dc: number;
      descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis" | "poison" | "disease";
      effectId: string;
      label: string;
      cl: number;
      rulesVersion: CombatRuleVersion;
      sleepControl?: boolean;
      colorSpray?: boolean;
      targetHd?: number;
      onSaveCondition?: Condition;
      onSaveRounds?: number;
      onFailCondition?: Condition;
      onFailRoundsDice?: string;
      onFailRoundsPerCl?: number;
      onFailFixedRounds?: number;
      onFailAttackPenalty?: number;
      onFailFearSavePenalty?: number;
      onFailSlowed?: boolean;
      /** Lote P6-BUFFS: Desespero Esmagador (penalidade −2 e cancelamento mútuo com Esperança Renovada). */
      p6CrushingDespairRounds?: number;
      p6Metamagic?: CombatAction["metamagic"];
    }
  | {
      kind: "monster-breath-save";
      casterId: string;
      targetId: string;
      abilityId: string;
      abilityName: string;
      saveType: SaveType;
      dc: number;
      onSave: "half" | "negates" | "partial";
      damageType?: DamageType;
      baseDice: DieRoll[];
      baseDamage: number;
      onFailCondition?: Condition;
      onFailDurationDice?: string;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "monster-gaze-save";
      casterId: string;
      targetId: string;
      abilityId: string;
      abilityName: string;
      saveType: SaveType;
      dc: number;
      condition: Condition;
      immuneCreatureTypes?: string[];
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "monster-frightful-save";
      casterId: string;
      targetId: string;
      abilityId: string;
      abilityName: string;
      dc: number;
      fearCondition: "shaken" | "frightened" | "panicked";
      durationDice?: string;
      durationRounds?: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "monster-trample-save";
      casterId: string;
      targetId: string;
      abilityId: string;
      abilityName: string;
      dc: number;
      rolledDice: DieRoll[];
      baseDamage: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "monster-engulf-save";
      casterId: string;
      targetId: string;
      abilityId: string;
      abilityName: string;
      dc: number;
      dest: { x: number; y: number };
      engulfAcidDice?: string;
      engulfParalysisDc?: number;
      engulfParalysisDurationDice?: string;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "monster-engulf-paralysis-save";
      casterId: string;
      targetId: string;
      abilityId: string;
      abilityName: string;
      dc: number;
      durationDice?: string;
      rulesVersion: CombatRuleVersion;
    }
  | {kind:"private-spell-storage-sr";casterId:string;targetId:string;hitId:string;instanceId:string;cl:12;sr:number}
  | {kind:"equipment-v7-thundering-save";casterId:string;targetId:string;rulesVersion:CombatRuleVersion}
  | {
      kind: "monster-on-hit-save";
      casterId: string;
      targetId: string;
      abilityId: string;
      abilityName: string;
      saveType: SaveType;
      dc: number;
      descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis" | "poison" | "disease";
      immuneCreatureTypes?: string[];
      immuneRaces?: string[];
      onFailCondition?: Condition;
      onFailDurationDice?: string;
      onFailDamage?: string;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "monster-poison-save";
      /** Canonical second-stage dose; no new poison marker on resolution. */
      fleshrakerSecondary?: true;
      casterId: string;
      targetId: string;
      abilityId: string;
      abilityName: string;
      dc: number;
      ability: Ability;
      abilityDamageDice: string;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "slippery-mind-save";
      actorId: string;
      sourceActorId: string;
      effectId: string;
      effectLabel: string;
      dc: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "flight-stall-save";
      actorId: string;
      dc: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "fall-impact-save";
      fallingActorId: string;
      victimId: string;
      dc: number;
      impactDiceCount: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "warlock-essence-save";
      actorId: string;
      targetId: string;
      essenceId: SavingEssenceId;
      dc: number;
      dotRounds: number;
      rulesVersion: CombatRuleVersion;
      glaive?: GlaiveContinuation;
      aooResume?: { pending: PendingAoo; mode: AooMode };
    }
  | {
      kind: "hellfire-shield-save";
      defenderId: string;
      attackerId: string;
      dc: number;
      baseDice: DieRoll[];
      baseDamage: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "opposed-trip-defend";
      attackerId: string;
      targetId: string;
      attackerBonus: number;
      targetBonus: number;
      sourceLabel: string;
    }
  | {
      kind: "opposed-improved-grab-defend";
      attackerId: string;
      targetId: string;
      grabSpecId: string;
      attackId: string;
      attackName: string;
      slotKey: string;
      mode: HoldMode;
      memberPenalty: number;
      attackerBonus: number;
      targetBonus: number;
    }
  | {
      kind: "combat-action-check";
      checkType:
        | "grapple-start"
        | "grapple-escape"
        | "grapple-damage"
        | "grapple-pin"
        | "grapple-hog-tie"
        | "climb"
        | "hop-up"
        | "jump-down"
        | "long-jump"
        | "stabilize-heal"
        | "defensive-cast"
        | "post-aoo-warlock-concentration"
        | "post-aoo-prepared-concentration";
      action: CombatAction;
      /** Quando `grapple-start`, o toque já foi resolvido e acertou antes do teste oposto. */
      touchAlreadyHit?: boolean;
      /** Metadados opcionais congelados para a continuação. */
      opponentId?: string;
      opponentBonus?: number;
      useRopeChosen?: boolean;
      targetUsesEa?: boolean;
      restraintKind?: string;
      preparedEntryId?: string;
      spellId?: string;
      effectiveSpellLevel?: number;
      /** Actual HP lost by the interrupted action before the concentration check. */
      opportunityDamage?: number;
    }
  | {
      kind: "opposed-dual-human-initiator";
      /** Versioned natural maneuver: player initiator clicks first; AI defender resolves in same host transaction. */
      autoResolveDefender?: true;
      maneuverKind: DualHumanOpposedManeuverKind;
      opposedCheckKind: "grapple" | "escape-artist" | "trip" | "pin" | "hog-tie";
      attackerId: string;
      defenderId: string;
      attackerBonus: number;
      defenderBonus: number;
      attackerSkillLabel: string;
      defenderSkillLabel: string;
      defenderModifiers: RollModifier[];
      action?: CombatAction;
      grabSpecId?: string;
      attackId?: string;
      attackName?: string;
      slotKey?: string;
      mode?: HoldMode;
      memberPenalty?: number;
      sourceLabel?: string;
      useRopeChosen?: boolean;
      targetUsesEa?: boolean;
      restraintKind?: string;
    }
  | {
      kind: "opposed-dual-human-responder";
      maneuverKind: DualHumanOpposedManeuverKind;
      opposedCheckKind: "grapple" | "escape-artist" | "trip" | "pin" | "hog-tie";
      attackerId: string;
      defenderId: string;
      attackerRoll: number;
      attackerBonus: number;
      attackerTotal: number;
      defenderBonus: number;
      attackerSkillLabel: string;
      defenderSkillLabel: string;
      action?: CombatAction;
      grabSpecId?: string;
      attackId?: string;
      attackName?: string;
      slotKey?: string;
      mode?: HoldMode;
      memberPenalty?: number;
      sourceLabel?: string;
      useRopeChosen?: boolean;
      targetUsesEa?: boolean;
      restraintKind?: string;
    }
  | {
      kind: "spell-resistance-check";
      groupId: string;
      casterId: string;
      targetId: string;
      targetName: string;
      spellId: string;
      spellName: string;
      sr: number;
      effectiveCl: number;
      effectiveSpellLevel?: number;
      spellSchool?: string;
      spellAbilityOverride?: Ability;
      preparedEntryId?: string;
      originProgressionId?: string;
      originListId?: string;
      originKind?: SpellSrOriginKind;
      domainRestricted?: boolean;
      slotCircle?: number;
      viaAnyspell?: AnyspellPreparationMeta;
      effectiveMetamagic?: CombatAction["metamagic"];
      action: CombatAction;
    }
  | {
      kind: "exploration-skill-check";
      targetId: string;
      actionId: string;
      characterId: string;
      actorKey: string;
      skillId: string;
      checkKind: "dc" | "opposed";
      /** Bônus congelado no momento da solicitação (impede variação entre pedido e resolução). */
      bonus?: number;
      dc?: number;
      opponentBonus?: number;
      opponentLabel?: string;
      interactiveTraps: boolean;
      seed: number;
    }
  | {
      kind: "exploration-trap-save";
      targetId: string;
      actorKey: string;
      trapId: string;
      trapName: string;
      characterId: string;
      saveType: SaveType;
      dc: number;
      halfOnSave: boolean;
      evasionEligible: boolean;
      damageDice: string;
      /** Dano base compartilhado em armadilhas de grupo (rolado uma única vez no primeiro save resolvido). */
      groupKey: string;
      seed: number;
    }
  | {
      kind: "gm-ad-hoc-check";
      checkId: string;
      mode: "save" | "skill";
      targetId: string;
      saveType?: SaveType;
      skillId?: string;
      skillName?: string;
      dc?: number;
      sourceLabel: string;
      failDamage?: number;
      secretDc?: boolean;
    }
  | {
      kind: "p7-laughter-save";
      casterId: string;
      targetId: string;
      dc: number;
      cl: number;
      spellLevel: number;
      differentType: boolean;
      metamagic?: CombatAction["metamagic"];
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "p2-hold-monster-save";
      spellId?: "hold-animal" | "hold-monster";
      metamagic?: CombatAction["metamagic"];
      casterId: string;
      targetId: string;
      spellLevel: number;
      dc: number;
      cl: number;
      durationRounds: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "p2-hold-repeated-save";
      actorId: string;
      effectId: string;
      effectLabel: string;
      sourceActorId?: string;
      saveType: SaveType;
      dc: number;
      descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis" | "poison" | "disease";
      school?: string;
      turnKey: string;
      round: number;
      turnIndex: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "p2-glitterdust-save";
      casterId: string;
      targetId: string;
      effectId: string;
      spellLevel: number;
      dc: number;
      cl: number;
      durationRounds: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "p2-silence-save";
      casterId: string;
      targetId: string;
      spellLevel: number;
      dc: number;
      cl: number;
      radiusFeet: number;
      durationRounds: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "p2-blindness-deafness-save";
      casterId: string;
      targetId: string;
      chosenCondition: "blinded" | "deafened";
      spellLevel: number;
      dc: number;
      cl: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "p2-charm-person-save";
      /** Optional compatible discriminant for the Animal-only NPC route. */
      spellId?: "charm-animal";
      casterId: string;
      targetId: string;
      spellLevel: number;
      dc: number;
      cl: number;
      durationRounds: number;
      threatenedBonus: boolean;
      gmAuthorizedPcControl: boolean;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "p2-dominate-person-save";
      casterId: string;
      targetId: string;
      spellLevel: number;
      dc: number;
      cl: number;
      durationRounds: number;
      gmAuthorizedPcControl: boolean;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "p2-dominate-against-nature-save";
      casterId: string;
      targetId: string;
      effectId: string;
      dc: number;
      rulesVersion: CombatRuleVersion;
    }
  | {
      kind: "dynamic-camp-check";
      checkKind: "watch" | "choice" | "long-term-care";
      campInstanceId: string;
      heroId: string;
      skillId: string;
      dc: number;
      choiceId?: string;
      alertBonus?: number;
      forResumeRest?: boolean;
    };

export interface PendingRollRequest {
  id: string;
  groupId?: string;
  encounterId?: string;
  sessionId?: string;
  version: number;
  schemaVersion: typeof INTERACTIVE_ROLL_SCHEMA_VERSION;
  kind: InteractiveRollKind;
  subkind?: string;
  actorId: string;
  actorName: string;
  actorTokenId?: string;
  actorPortrait?: CharacterPortrait;
  isCompanion?: boolean;
  authorizedOwnerUserId?: string;
  authorizedController: "player" | "gm" | "ai";
  dieSides: 20 | 100;
  dieCount: number;
  bonus: number;
  modifiers: RollModifier[];
  dc?: number;
  dcVisibility: DcVisibility;
  saveType?: SaveType;
  chancePercent?: number;
  sourceActorId?: string;
  sourceActorName?: string;
  sourceHiddenFromPlayers?: boolean;
  sourceRef?: string;
  title: string;
  narrative: string;
  tooltip?: string;
  createdAtMs: number;
  availableAtMs: number;
  deadlineAtMs: number | null;
  remainingMsWhenPaused?: number | null;
  timeoutMs: number;
  visibility: RollVisibility;
  blocksTurnProgression: boolean;
  status: PendingRollStatus;
  resolutionSource?: RollResolutionSource;
  resolvedAtMs?: number;
  resolvedByUserId?: string;
  cancelReason?: string;
  continuation: RollContinuation;
  result?: CanonicalRollResult;
}

export interface InteractiveRollsResumeHint {
  kind: "start-combat" | "skip-inactive" | "advance-turn" | "check-end";
  actorId?: string;
  endTurnAfter?: boolean;
}

export interface InteractiveRollsState {
  schemaVersion: typeof INTERACTIVE_ROLL_SCHEMA_VERSION;
  enabled: true;
  phase: "initiative" | "combat";
  timerMode: InteractiveRollTimerMode;
  timerPaused: boolean;
  defaultTimeoutMs: number;
  encounterId?: string;
  sessionId?: string;
  hideSaveDcFromPlayers?: boolean;
  gmUnitControl?: Record<string, "gm" | "ai">;
  autoDelegatedActorIds?: string[];
  gmDelegatedActorIds?: string[];
  nextSeq: number;
  revision: number;
  pending: PendingRollRequest[];
  recentResolved: PendingRollRequest[];
  /** Sealed Hide from Undead saves never consume public history/sequence counters. */
  hideWardPrivateResolved?: PendingRollRequest[];
  initiativeRolls?: Record<string, InitiativeRollEntry>;
  resumeAfterPending?: InteractiveRollsResumeHint;
  /**
   * Lotes pendentes de Resistência à Magia (server-only, omitidos na projeção de jogadores).
   * Permite encadear RM multi-alvo / AoE -> resolveSpellEffect -> saves de alvos sem gasto nem dano duplicado.
   */
  pendingSpellSrBatches?: Record<string, PendingSpellSrBatch>;
  /** Ledger server-only de lotes de RM já concluídos (impede execução dupla em replay/corrida). */
  settledSpellSrBatchIds?: string[];
  /** Host-only R4 pilot ledger, never projected to a viewer. */
  pendingR4Cast?:R4RuntimeLedger;
  settledR4Casts?:R4RuntimeReceipt[];
}

/**
 * Payload estrito permitido para resolução de rolagem vinda de cliente.
 * NUNCA inclui valor de dado, bônus, CD, fórmula, alvo ou resultado.
 */
export interface ClientRollResolveInput {
  rollRequestId: string;
  actorId: string;
  expectedRollVersion?: number;
}
