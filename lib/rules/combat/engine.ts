import {eligibleSpikesWeapon} from "../spells/spikes-runtime";
import {SPELL_STORING_ID,projectSpellStoragePreviewForOwner,offerSpellStorageDischarge,declineSpellStorageDischarge,planSpellStorageDischarge,settleSpellStorageDischarge,type SpellStoragePreview,type SpellStorageAuthority,type InstanceEvidence,type SettledItemCast} from "../equipment-property-runtime/spell-storing-contract";
import {exactCombatConsumable,preflightSpellTrigger,adjudicateSpellTrigger,preflightHellfireEnlarge,type SpellTriggerRequest,type SpellTriggerHostWitness} from "../spells/spell-trigger-authorization";
import {kiStrikeDrQualifiers} from "../equipment-property-runtime/ki-strike-runtime";
import {beginDancing,planDancingRound,settleDancingRound,retrieveDancing,cancelDancingPractice,dancingHandDoesNotHold,type DancingLedger} from "../equipment-property-runtime/dancing-contract";
import {makeCombatant} from "./factory";
import {GHOST_TOUCH_ID,SEEKING_ID,incorporealTarget,incorporealWeaponGate,isVersionedManufacturedPhysical,validWeaponV11Certificate} from "../equipment-property-runtime/weapon-v11-riders";
import { availableThrow,dropOrLaunch,markThrownMovement,settleReturningAtTurnStart } from "../equipment-property-runtime/weapon-v12-throwing";
import { BRILLIANT_ENERGY_ID, MIGHTY_CLEAVING_ID, brilliantEnergyTarget, validWeaponV10Certificate } from "../equipment-property-runtime/weapon-v10-riders";
import { DISRUPTION_DC, DISRUPTION_ID, VICIOUS_ID, disruptionTarget, disruptionSaveContext, resolveDisruption, validWeaponV8Certificate, type DisruptionContinuation } from "../equipment-property-runtime/weapon-v8-riders";
import {combatantVisionObserver} from "../combat-vision";
import {isTargetPreciselyDetected} from "../vision";
import {prepareSummonSubturn,currentSummonSubturnActorId,isConfirmedSummonSchedulerDecision} from "../spells/p3b-summoning/subturn-scheduler";
import {C3A_SPELL_ID,prepareSnaOneWolfStart,prepareSnaOneWolfCompletion,prepareSnaOneWolfSystemTransition,type SummonCastHost,type SummonCastCanonicalBridge,type LockedSummonCastRecord} from "../spells/p3b-summoning/cast-transaction";
import {summonHostStateFingerprint,replayAuthoritativeSummonLifecycle,type SummonHostLocator,type SummonHostRecord} from "../spells/p3b-summoning/host-lifecycle";
import {resolveTemplateSmiteAttempt} from "../spells/p3b-summoning/template-smite";
import {summonOccurrenceId} from "../spells/p3b-summoning/state-reducer";
import {isCellSuppressedByAntimagic} from "../spells/p2-rules";
import {makeInvisibilityPurgeEffect,isInvisibleInCombat} from "../spells/invisibility-purge/runtime";
import { isSelfUtilitySpellId } from "../spells/self-utility-catalog";
import { jumpEnhancementAtCasterLevel, isVerifiedCreatureCurseRemovable, hasVerifiedJumpItemBreakdown } from "../spells/self-utility";
import { applySingleConditionSpell, singleConditionSpellCanAffect, powerWordDuration, isSingleConditionSpellId } from "../spells/single-condition-spells";
import {isInstantDeathSpellId} from "../spells/instant-death-catalog";
import {canTargetInstantDeath,instantDeathImmunity,instantDeathSaveContext,resolveInstantDeathSave,type InstantDeathSaveContinuation} from "../spells/instant-death";
import { actionTargetsHiddenWard, breakHideWardForActor, enqueueHideWardObserverSaves, HIDE_WARD_EFFECT, hideWardBlocksObserver } from "../spells/hide-from-undead/runtime";
import { prepareHideWard, settleHideWard } from "../spells/hide-from-undead/contract";
import { isCombatantSilenced } from "../spells/p2-rules";
import {verifyArcaneEnlargeSelfSource,enqueueNextEnlargeSelfConcentration,completeArcaneEnlargeSelf,type ArcaneEnlargeSelfHostIntent,type ArcaneEnlargeSelfHostContext} from "../spells/enlarge-person/arcane-self";
import { reconcileEnlargePersonSuppression,currentFootprintShrinkAnchor } from "../spells/enlarge-person/lifecycle";
import { ENLARGE_SELF_D1,validCarryStructure,enlargeCarryInitiativeStats,requiresEnlargeCompoundArbitration } from "../spells/enlarge-person/carry";
import { archiveResolvedRoll } from "../interactive-rolls/core";
import { ALIGN_WEAPON_LABELS, ALIGN_WEAPON_POLES, alignWeaponInstance, alignWeaponError, alignedWeaponDrTags, alignedWeaponEffect } from "../spells/align-weapon-runtime";
import {clearFleshrakerTrainingDosesAtFreshEncounter,recordFleshrakerSecondaryPoisonDose,takeDueFleshrakerSecondaryPoisonDose,FLESHRAKER_SECONDARY_POISON_ID,FLESHRAKER_SECONDARY_POISON_LABEL} from "./fleshraker-secondary-poison";
import {pounceOverlapPairs} from "./fleshraker-overlap-view";
import {FLESHRAKER_POUNCE_GRAPPLE_SOURCE,advanceLocalPounceGrapple,localPounceOverlapActionBlocked,reconcileLocalPounceLeases,settleLocalPounceGrappleP3} from "./fleshraker-pounce-grapple-runtime";
import {FLESHRAKER_POUNCE_TRIP_SOURCE,isFleshrakerTripEnabled,tryTrainingPounceTrip,logPounceGrappleAdjudication} from "./fleshraker-pounce-trip";
import {isFleshrakerMm3Actor,canUseFleshrakerSecondary,recordFleshrakerSecondaryAttempt,selectFleshrakerSteps,hasFleshrakerLeapingPounce,fleshrakerChargeRake,hasFleshrakerPostChargeTripWitness,FLESHRAKER_POUNCE_ID} from "./fleshraker";
import {startR4RuntimeAfterDebit,type R4RuntimeHostContext} from "../spells/r4-host-runtime";
import {isApprovedR4PreflightForState,type R4Preflight} from "../spells/r4-host-preflight";
import {activateCarriedConditionClocks,advanceConditionClocks,hasAnchoredCondition,makeCasterAnchoredConditionEffect} from "../condition-clock";
import { effectiveSpellCasterLevel } from "./spell-cast-metrics";
import { getWildShapeEquipmentState } from "../wild-shape-equipment";
import { weaponAlignmentNegativeLevels } from "../negative-levels";
import { executeWeaponElementCommand,reconcileWeaponAlignmentInCombat,weaponElementCommandOptions } from "../equipment-property-runtime/weapon-lifecycle";
import { allocateDefending,defendingInstance,defendingOptions,defendingValue,mercifulActive } from "../equipment-property-runtime/weapon-v9-runtime";
import { activeWeaponV7,applyWounding,applyThunderingDeafness,canThunderingDeafen,sonicBlocked,weaponMaximumRangeFeet,distanceAttackPenalty,isDistanceScoped } from "../equipment-property-runtime/weapon-v7-riders";
import { hasCertifiedWeaponSpeed, hasConfirmedWeaponRider, resolveCertifiedWeaponBane, resolveWeaponV2Hit, validWeaponV2Certificate, vorpalOutcome } from "../equipment-property-runtime/weapon-v2-runtime";
import { majorCloakCommandOptions,executeMajorCloakCommand,tickMajorCloakAtOwnerTurn,suspendMajorCloakIfIncompatible } from "../equipment-property-runtime/major-cloak-runtime";
import {
  CLERIC_SPONTANEOUS_CURES,
  CLERIC_SPONTANEOUS_INFLICTS,
  isLivingCureTarget,
  resolveClericCureConversion,
  resolveClericInflictConversion,
} from "../spells/cleric-cure-conversion";
import { effectiveTurningHitDice, maxTurningHitDice, resolveUndeadTurning, spendTurningAttempts, spendGreaterTurningAttempt, type TurningCandidate } from "../turn-undead";
import { clearTemporaryHp, grantTemporaryHp } from "../temporary-hp";
import { effectiveBab } from "../base-attack";
import {
  resolveHighestApplicableDr,
} from "../ability-damage";
import {
  abilityModifier,
  iterativePenalties,
  SIZE_ATTACK_MOD,
} from "../character";
import {
  addCondition,
  applyActiveEffect,
  applyDamage,
  applyNonlethalDamage,
  canAct,
  formatDrLabel,
  hasCondition,
  heal,
  isHelpless,
  isImmuneToCriticalHits,
  isImmuneToFlanking,
  isImmuneToNonlethal,
  isImmuneToStun,
  isOutOfFight,
  isSwarmCreature,
  removeCondition,
  syncVitalConditions,
  tickActiveEffects,
  type DamageOptions,
} from "../conditions";
import {
  SAVE_LABEL,
  applyReflexDamageWithEvasion,
  effectiveSaveBreakdown,
  immunityReasonForSave,
  resolveDyingStabilizeCheck,
  resolveHealStabilizeCheck,
  resolveSavingThrow,
  type SaveContext,
} from "../checks";
import {
  detectTamperedCombatActionPayload,
  detectTamperedRollPayload,
  enqueueDyingStabilizeRoll,
  enqueuePendingRoll,
  hasBlockingPendingRolls,
  hasPendingCombatResolution,
  hasReadyPendingSpellSrBatches,
  initializeInteractiveInitiative,
  listExpiredRollActions,
  reconcilePendingRollsOnState,
  registerDefaultInteractiveCombatHooks,
  resolveInteractiveRollAction,
  resolveRollControllerForCombatant,
  saveBannerText,
  shouldPromptInteractiveRollForCombatant,
  tryEnqueueInteractiveSpellSr,
  type InteractiveCombatHooks,
  type InteractiveRollConfig,
  type PendingSpellSrBatch,
  type RollResolutionSource,
  type SpellSrCastMetadata,
} from "../interactive-rolls";
import { createRng, parseDice, restoreRng, rollD20, rollDice, rollDie, type Rng } from "../dice";
import {
  countPathDiagonals,
  distanceFeet,
  inBounds,
  keyOf,
  linePath,
  pathCostFeet,
} from "../grid";
import {
  buildMoveRouteOption,
  computeReachableMoveRoutes,
  type CellRoutePair,
  type FlightSquarePreview,
  type MoveAooTrigger,
  type MoveRouteOption,
  type MoveSquarePreview,
  type MovementThreatSpec,
} from "./movement-preview";
import {
  canCombatantMeleeReach,
  canMeleeReach,
  canOccupyAnchor,
  canUseClimbEdge,
  supportedHandholdLane,
  canUseHopEdge,
  canUseJumpDownEdge,
  longJumpLane,
  jumpDownDamageDice,
  JUMP_DOWN_DC,
  HOP_UP_COST_FEET,
  HOP_UP_DC,
  jumpModifier,
  climbModifier,
  climbMovementCostFeet,
  combatCoverBonus,
  combatDistanceFeet,
  combatantElevationFeet,
  combatantHigherGroundBonus,
  edgesFrom,
  elevationAt,
  findEdge,
  footprintCells,
  footprintSupported,
  hasCombatLineOfEffect,
  hasCombatLineOfSight,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
  hasTerrain,
  isCombatFlanking,
  isCombatThreatenedBy,
  isPounceOverlapThreat,
  isCombatantAirborne,
  isCombatantThreatenedBy,
  isValidWalkPath,
  occupiedTerrainKeys,
  parseCellKey,
  resolveClimbFall,
  surfaceAt,
  terrainDistanceFeet,
  terrainPathCostFeet,
  roughTerrainAt,
  validateTerrainLayout,
} from "../terrain";
import { longJumpDc } from "./long-jump";
import { jumpDownFeatherFall } from "./jump-down";
import {
  canAirborneFiveFootStep,
  getBestFlightCapability,
  hasAntimagicSuppressionAt,
  normalizeHeading45,
  validateCombatantFlightState,
  type ValidatedFlightPath,
} from "../flight";
import {
  applyFlightStateAfterPath,
  buildFlightSquarePreview,
  checkEndOfTurnFlightStall,
  flightMoveActionRemainingFeet,
  formatFlightIntentLogMessage,
  getFlightReachableLayer,
  handleFlightEffectsRemoved,
  listLegalFlightActions,
  reconcileAirborneAfterStateChange,
  reconcileAntimagicFlightSuppression,
  remainingFlyFeet,
  spendFlightBudget,
  tickStartOfTurnFlight,
  validateFlightActionRequest,
  type FlightRuntimeHooks,
} from "./flight-runtime";
import { effectiveSpellRangeFeet, getSpell } from "../spells/catalog";
import { resolveCombatConsumableFromLegacyId } from "../spells/consumables";
import { getSpellEffect, inferBuffDurationKind } from "../spells/effects";
import {
  canonicalizeSpellId,
  isSpellCastActionExecutable,
  spellMandatoryResourceBlockReason,
  isSpellRuntimeExecutable,
} from "../spells/runtime-contract";
import { isP7WavesSpellId } from "../spells/p7-control/runtime-ids";
import {prepareIdiocyContinuation,advanceIdiocyContinuation} from "../spells/p7-control/touch-idiocy-contract";
import {advanceEnervation} from "../spells/p7-control/enervation-contract";
import {canPilotEnervationActor,canPilotEnervationEntry,canPilotEnervationTarget,prepareEnervationHost,enqueueOrResolveEnervationHost,settleExpiredEnervation} from "../spells/p7-control/enervation-host";
import {createIdiocyHost,enqueueOrResolveIdiocyHost,syncIdiocySuppression,idiocyCastAbilityAllowed} from "../spells/p7-control/touch-idiocy-host";
import { prepareRayExhaustionContinuation,advanceRayExhaustionContinuation } from "../spells/p7-control/ray-exhaustion-continuation";
import { enqueueOrResolveRayHost ,syncRayExhaustionSuppression } from "../spells/p7-control/ray-exhaustion-host";
import { applyP7WavesCondition, collectP7WavesVictims, p7WavesDirection, p7WavesImmunity } from "../spells/p7-control/waves-host";
import { allocateSleepTargets, awakenMagicalSleep, hasMagicalSleep, srdSleepImmunity, usesSrdSleepAllocation, usesSrdSleepWake } from "../sleep-allocation";
import { metamagicCost, metamagicDuration, metamagicSlotAdjustment, validateDivineMetamagic, validateDurationMetamagic, validateSceneBuffEntry } from "../spells/metamagic";
import {
  p1aSpellTargetEligibilityError,
  reconcileShieldOtherLinks,
  resolveP1aBuffEffect,
  revertSizeGrowthEffectsOnCombatant,
} from "../spells/p1a-combat";
import {
  consumeActiveEffectDrAbsorption,
  effectiveAttackDamageDice,
  effectiveAttackReachFeet,
  hasDeathWardProtection,
  hasFreedomOfMovement,
  hasSpellImmunityAgainst,
  isAttackMagicalFromEffects,
  resolveEnergyDamageWithEffects,
  splitShieldOtherDamage,
} from "../spells/p1a-rules";
import {
  p1bSingleTargetEligibilityError,
  resolveAndValidateP1bTargets,
  resolveP1bBreakEnchantmentEffect,
  resolveP1bGreaterDispelEffect,
  resolveP1bMassCureEffect,
  resolveP1bRemoveBlindnessDeafnessEffect,
  resolveP1bRemoveDiseaseEffect,
  resolveP1bRemoveParalysisEffect,
  resolveP1bRestorationEffect,
  resolveP1bSpellResistanceBuff,
  type P1bResolutionHooks,
} from "../spells/p1b-combat";
import {
  activeNegativeLevels,
  effectiveSpellResistance,
  isP1bMultiTargetSpell,
  isP1bSpellId,
} from "../spells/p1b-rules";
import {
  breakCharmOnHostileAct,
  burnObscuringMistCells,
  checkSleetStormBalanceForPath,
  dispelP2ZonesInArea,
  p2SingleTargetEligibilityError,
  resolveP2BuffEffect,
  resolveP2ControlEffect,
  resolveP2DominateCommand,
  resolveP2MirrorImageInterception,
  resolveP2RepeatedSavesAtTurnStart,
  tryEnqueueP2RepeatedSaveAtTurnStart,
  rollSolidFogFallReduction,
  type P2ResolutionHooks,
} from "../spells/p2-combat";
import {
  P2_POINT_CAST_SPELL_IDS,
  blinkAreaDamageMultiplier,
  canAttemptHoldRepeatedSave,
  computeBlinkTargetedSpellFailPercent,
  computeP2SpellConcealment,
  doesRangedLineCrossSolidFog,
  getActiveMentalInfluenceEffect,
  getActiveMirrorImageEffect,
  getEffectiveZoneCells,
  hasActiveBlink,
  hasActiveSeeInvisibility,
  hasActiveTrueSeeing,
  hasEffectiveInvisibility,
  isCombatantInSolidFog,
  isSonicDamageBlockedBySilence,
  isSpellBlockedBySilence,
  isValidSpellDestination,
  solidFogFallDamageReductionDice,
} from "../spells/p2-rules";
import { splitFlameStrikeDamage } from "../spells/r2-damage/flame-strike";
import {
  collectFlameStrikeRuntimeCylinderVictims,
  inflictMassSingleTargetEligibilityError,
  resolveAndValidateInflictMassTargets,
  resolveR2MassInflictEffect,
} from "../spells/r2-damage/runtime-adapter";
import { isR2InflictMassSpellId } from "../spells/r2-damage/specs";
import {
  P6_DAMAGE_POINT_CAST_SPELL_IDS,
  collectP6AreaDamageVictims,
  isP6DamageRuntimeSpellId,
  p6DamageSingleTargetEligibilityError,
  resolveAndValidateHorridWiltingTargets,
  resolveP6DamageEffect,
} from "../spells/p6-damage/runtime-adapter";
import {
  isP6BuffMultiTargetSpellId,
  isP6BuffsRuntimeSpellId,
  p6BuffSingleTargetEligibilityError,
  resolveAndValidateP6BuffMultiTargets,
  resolveP6CrushingDespairEffect,
  resolveP6MassBuffEffect,
} from "../spells/p6-mass-buffs/engine-adapter";
import {
  isP6DefenseRuntimeSpellId,
  p6DefenseTargetEligibilityError,
  resolveP6DefenseBuffEffect,
} from "../spells/p6-defenses/engine-adapter";
import { hasBlindsightOnTarget } from "../combat-vision";
import { healCombatantAbilityDamage, effectiveAbilityScoreDetailed } from "../ability-damage";
import { combatantAcFast, syncLegacyCombatantBuffFields } from "../stat-breakdowns";
import { visionMagicSuppressedAt } from "../vision-magic";
import {
  spellInfoFromEngineCatalog,
  validateSpellSubstitution,
  type SubstitutionSpellInfo,
} from "./artifact-substitution";
import {
  dedupeCombatantsByCompanion,
  evaluateCompanionCommand,
  syncSharedSpellsDistance,
  type AnimalCompanionTrickId,
} from "../companions";
import {
  ARMOR_DRAGONSHAPE_SOURCE_KIND,
  canPersistDragonshapeActivationInContext,
  getArmorDailyChargeState,
} from "../armor-dragonshape";
import {
  COMBAT_ROUND_SECONDS,
  applyTransformationToCombatant,
  canCastSpellInCurrentForm,
  findValidTransformationAnchor,
  formatTransformationDurationPt,
  listEligibleTransformationForms,
  revertTransformationOnCombatant,
  resolveTransformedAbilitySpecAtTrigger,
  tickTransformationGameTime,
  validateTransformationRequest,
} from "../transformation";
import {
  canUseFlashmorph,
  canUseMorphicHealingFullRound,
  canUseMultimorph,
  isWarshaperTransformed,
  listMorphicWeaponOptions,
  morphicFastHealingAmount,
  morphicHealingConcentrationDc,
  selectMorphicWeaponOnCombatant,
} from "../warshaper";
import {
  activeEffectAttackBonus,
  activeEffectCritRange,
  activeEffectFastHealing,
  activeEffectMeleeAttackerPenalty,
  activeEffectMeleeDamageBonus,
  applyAbilityDamage,
  collectBurstCells,
  effectiveSpeedFeet,
  estimateBreathVictims,
  findFastHealingAbility,
  findFreeAdjacentSquare,
  findPoisonAbilities,
  findPounceAbility,
  findPowerfulChargeAbility,
  findRegenerationAbility,
  findRendAbility,
  hasHasteExtraAttack,
  hasMagicMissileShield,
  inConeArea,
  inLineArea,
  isAbilityReady,
  isDifficultTerrainCell,
  isSlowed,
  listActiveMonsterAbilities,
  magicCircleEvilBonus,
  markAbilityUsed,
  noteRegenSuppression,
  releaseEngulfedBy,
} from "./monster-specials";
import {
  canSpringAttack,
  concentrationBonus,
  expertiseValue,
  finesseAbility,
  hasFeat,
  manyshotCount,
  manyshotPenalty,
  penetrationBonus,
  powerAttackDamageBonus,
  powerAttackValue,
  spellFocusBonus,
  springMoveLeft,
  stanceCap,
} from "./feats";
import {
  aooDeniedText,
  aooText,
  attackModifiers,
  bleedText,
  critConfirmText,
  formatAttackRoll,
  formatOpposedCheck,
  chargeText,
  damageText,
  downText,
  healText,
  sneakDeniedText,
  formatMeters,
  moveText,
  stepText,
  totalDefenseText,
  withdrawText,
} from "./log-text";
import { MONSTER_CATALOG_REVISION } from "@/lib/data/srd/monster-abilities";
import {
  adhesiveEscapeDc,
  availableNaturalSlots,
  availableRestraints,
  canCastInGrappleState,
  canHogTieInGrapple,
  canPinInGrapple,
  canStartBasicGrapple,
  canTripTarget,
  canUseAttackInGrappleState,
  cleanupInvalidHolds,
  DEFAULT_NEW_COMBAT_RULES,
  effectiveAbilityScore,
  effectiveRulesVersion,
  escapeArtistModifier,
  engulfEscapeDc,
  findAdhesiveAbility,
  findConstrictAbility,
  findImprovedGrabAbility,
  grappleModifier,
  hasLegalExitForPair,
  hasNaturalMultiAttack,
  holdsByGrappler,
  holdsForCombatant,
  holdsOnTarget,
  isChecksV3,
  isGloballyGrappled,
  isGrapplingWith,
  isMemberOccupied,
  isTacticsV2,
  occupiedMemberIds,
  releaseHold,
  strictGrowthExit,
  resolveOpposedCheck,
  resolveTripCheck,
  RESTRAINT_SPECS,
  ropeSkillModifier,
  syncGrappledConditions,
  unarmedGrappleDamageDice,
} from "./maneuvers";
import {
  buildPendingHellfireShield,
  listWarlockBinderLegalActions,
  resolveBindVestigeCombatAction,
  resolveEldritchBlastAction,
  resolveEldritchGlaiveAction,
  continueEldritchGlaiveStrikes,
  resolveWarlockUtilityAction,
  resolveFiendishResilienceAction,
  resolveHellfireInfusionAction,
  resolveHellfireShieldBlast,
  resolveSingleEldritchGlaiveStrike,
  tickTurnStartWarlockBinder,
  type WarlockCombatHooks,
} from "./warlock-binder";
import { BRIMSTONE_BURN_SPEC, brimstoneTickEffect, extinguishBrimstoneFlames, hasBrimstoneFlames } from "./warlock-essence-save";
import { getWarlockInvocation, resolveEldritchBlastMetrics } from "../warlock";
import type {
  Ability,
  AbilitySpec,
  ActiveEffect,
  AiDifficulty,
  AooMode,
  ArenaMap,
  AttackSequenceSlot,
  AttackSequenceSlotPreview,
  AttackSequenceSource,
  AttackSequenceSummary,
  CombatAction,
  CombatAttackSequence,
  CombatConsumable,
  CombatPreparedSpellEntry,
  CombatPresentationGroup,
  CombatRuleVersion,
  Combatant,
  AttackProfile,
  CombatEvent,
  CombatState,
  DamageType,
  DieRoll,
  FullAttackSequenceStep,
  GrappleIntent,
  Hold,
  OpposedCheckSummary,
  Position,
  Position3D,
  RollModifier,
} from "../types";

interface SnaEnginePilotToken {revision:number;smite?:{actorId:string;targetId:string;attackId:string;occurrenceId:string}}
const snaEnginePilotTokens=new WeakSet<object>();
const privateSpellStorageSrAuthority=Symbol("private spell storage SR");
export interface ApplyActionOptions {
  privateSpellStorageSrHost?:symbol;
  /** Host-pilot token only from the sealed engine wrapper, never a DTO. */
  snaEnginePilotToken?:SnaEnginePilotToken;
  /** Trusted server authorization for a direct owner Mesa pilot cloak command. */
  majorCloakMesaOwner?: { actorId: string; encounterId: string };
  alignWeaponMesaOwner?: {actorId:string;runId:string};
  /** Internal GM transaction proof for R4 continuation, never a client action field. */
  r4HostContext?:R4RuntimeHostContext;
  aooMode?: AooMode;
  /** Predicado explícito de quais combatentes pausam para escolha de AoO quando aooMode === "prompt". */
  shouldPromptAoo?: (reactor: Combatant) => boolean;
  /** Controla se o PV numérico de um combatente aparece nas mensagens de log do motor. */
  revealHpInLog?: (target: Combatant) => boolean;
  /** Regra opcional D&D 3.5 (F3): retorna 0, 20 ou 50 (% de falha por camuflagem de iluminação). */
  getConcealmentPercent?: (attacker: Combatant, target: Combatant, state: CombatState) => number;
  /** Ativa regras de invisibilidade adjudicada somente em superfícies com visão e camuflagem. */
  enforceAdjudicatedInvisibility?: boolean;
  /** Predicado opcional de detectabilidade (Fog of War/furtividade) para ataques de varredura como Ataque Giratório. */
  isTargetDetectable?: (attacker: Combatant, target: Combatant, state: CombatState) => boolean;
  /** Resolver opcional de magias do compêndio SRD 3.5 para substituição por artefato (injetado pelo servidor). */
  resolveSubstitutionSpell?: (spellId: string) => SubstitutionSpellInfo | null;
  /** Autoriza explicitamente transformações adjudicadas pelo Mestre (bloqueado para jogadores). */
  allowGmTransformation?: boolean;
  /** Autoriza explicitamente efeitos mentais sob arbitragem do Mestre em PCs (jamais sequestra controle ou altera ownerId). */
  allowGmArbitrationOnPc?: boolean;
  /** Verdadeiro quando disparado pela IA automática (preserva resolução em lote sem pausar sequência). */
  aiAuto?: boolean;
  /** Origem confiável da resolução de uma rolagem interativa (definida apenas pelo servidor/orquestrador). */
  rollResolutionSource?: RollResolutionSource;
  /** Usuário autenticado que resolveu a rolagem (auditoria). */
  rollResolvedByUserId?: string;
  /** Timestamp confiável em ms para prazos e auditoria de rolagens interativas. */
  nowMs?: number;
  /** Uso interno na continuação de um teste interativo já clicado/expirado. */
  bypassInteractivePrompt?: boolean;
  /** Resultados canônicos de RM já resolvidos interativamente para a conjuração atual. */
  srPreResolvedOutcomes?: Record<string, "passed" | "resisted">;
  /** Quando true, o ataque de toque (ex.: Cure vs morto-vivo) já acertou antes da RM. */
  srTouchAlreadyHit?: boolean;
  /** Posição congelada do foco no momento da conjuração (sobrevive se o foco morrer durante a espera de RM). */
  srBatchFocusPosition?: { x: number; y: number };
  /** Elevação congelada do foco no momento da conjuração. */
  srBatchFocusElevationFeet?: number;
  /** Snapshot ordenado de alvos legais escolhidos na conjuração (impede divergência pós-RM). */
  srBatchSnapshotTargetIds?: string[];
  /** Alvos ocultos congelados no host ao enfileirar lote de RM (resolução privada sem sinal observável). */
  srBatchHiddenTargetIds?: string[];
}

let activeActionOptions: ApplyActionOptions | undefined;

function isDualHumanOpposed(
  state: CombatState,
  actor: Combatant,
  opponent: Combatant,
): boolean {
  if (!state.interactiveRolls?.enabled) return false;
  if (!shouldPromptInteractiveRollForCombatant(state, actor)) return false;
  if (!shouldPromptInteractiveRollForCombatant(state, opponent)) return false;
  return (
    Boolean(actor.ownerId && opponent.ownerId && actor.ownerId !== opponent.ownerId) ||
    actor.team !== opponent.team
  );
}

type MoveOpts = {
  withdraw?: boolean;
  step?: boolean;
  fly?: boolean;
  charge?: boolean;
  chargeTargetName?: string;
};
type ProvokeResult = "ok" | "paused" | "stopped" | "prone";

function cloneState(state: CombatState): CombatState {
  return structuredClone(state);
}

function wallsOf(map: ArenaMap): Set<string> {
  return new Set(map.walls);
}

function living(state: CombatState, team?: Combatant["team"]): Combatant[] {
  return state.combatants.filter(
    (c) => (!team || c.team === team) && !hasCondition(c, "dead") && c.hp > -10,
  );
}

function isTargetableEnemy(c: Combatant): boolean {
  if (hasCondition(c, "dead") || hasCondition(c, "dying") || hasCondition(c, "stable")) {
    return false;
  }
  if (c.hp < 0) return false;
  if (c.kind === "monster" && c.hp <= 0) return false;
  return true;
}

function occupiedKeys(state: CombatState, exceptId?: string): Set<string> {
  return occupiedTerrainKeys(state, exceptId);
}

function log(state: CombatState, event: CombatEvent): void {
  state.log.push(event);
}

function diceFromRolls(sides: number, rolls: number[]): DieRoll[] {
  return rolls.map((value) => ({ sides, value }));
}

function sumDice(dice: DieRoll[]): number {
  return dice.reduce((sum, die) => sum + die.value, 0);
}

export function currentActor(state: CombatState): Combatant {
  const summonId=state.temporarySummonsHost?.enginePilot?currentSummonSubturnActorId(state):undefined;
  if(summonId){
    const summon=state.combatants.find(c=>c.id===summonId);
    if(summon)return summon;
  }
  const entry = state.initiative[state.turnIndex];
  if (!entry) {
    if (state.interactiveRolls?.phase === "initiative" && state.combatants.length > 0) {
      return state.combatants[0]!;
    }
    throw new Error("Ator atual não encontrado");
  }
  const actor = state.combatants.find((c) => c.id === entry.id);
  if (!actor) throw new Error("Ator atual não encontrado");
  return actor;
}

function abilityScore(combatant: Combatant, ability: Ability): number {
  return effectiveAbilityScore(combatant, ability);
}

function nonlethalStrikeDiceForLevel(justiciarLevel: number): number {
  if (justiciarLevel <= 0) return 0;
  return Math.min(4, 1 + Math.floor((justiciarLevel - 1) / 3));
}

/** A regra SRD 3.5 de atacante não visto (Invisibilidade / Piscar) opera independentemente
 * do Fog de mapa estar ligado ou desligado, preservando apenas o opt-out legado explícito
 * `enforceAdjudicatedInvisibility: false` e usando Visão às Cegas real (alcance + LoE). */
function attackingWhileUnseen(state: CombatState, attacker: Combatant, target: Combatant): boolean {
  if (activeActionOptions?.enforceAdjudicatedInvisibility === false) return false;
  const attackerSuppressed = visionMagicSuppressedAt(state, attacker);
  if (hasActiveBlink(attacker, attackerSuppressed)) {
    return (
      !hasActiveSeeInvisibility(state, target, attacker) &&
      !hasActiveTrueSeeing(state, target, attacker)
    );
  }
  if (hideWardBlocksObserver(state, target.id, attacker.id)) return true;
  if (!hasEffectiveInvisibility(state, attacker)) return false;
  return (
    !hasActiveSeeInvisibility(state, target, attacker) &&
    !hasActiveTrueSeeing(state, target, attacker) &&
    !hasBlindsightOnTarget(state, target, attacker)
  );
}

/** No target-count/HP/DV inference. Host perception takes precedence over a copied action. */
function canTargetSingleConditionSpell(state:CombatState,actor:Combatant,target:Combatant|undefined):boolean {
  return Boolean(target && target.team!==actor.team && isTargetableEnemy(target) &&
    !(hasEffectiveInvisibility(state,target) && !hasActiveSeeInvisibility(state,actor,target) &&
      !hasActiveTrueSeeing(state,actor,target) && !hasBlindsightOnTarget(state,actor,target)) &&
    (activeActionOptions?.isTargetDetectable?.(actor,target,state) ?? true));
}

/** Shared precise targeting for instant death, including explicitly selected
 * allies and moribund living actors; no hidden HP/DV/ward eligibility. */
function canTargetInstantDeathSpell(state:CombatState,actor:Combatant,target:Combatant|undefined):boolean{
 return Boolean(target&&canTargetInstantDeath(target)&&(target.id===actor.id||(
  !(hasEffectiveInvisibility(state,target)&&!hasActiveSeeInvisibility(state,actor,target)&&
    !hasActiveTrueSeeing(state,actor,target)&&!hasBlindsightOnTarget(state,actor,target))&&
  (activeActionOptions?.isTargetDetectable?.(actor,target,state)??true))));
}

/** Invisibility comum termina após qualquer tentativa ofensiva válida.
 * Maior não é removida; outros efeitos de origem não são reescritos. */
function endOrdinaryInvisibility(state: CombatState, actor: Combatant, breakWard = true): void {
  if (breakWard) breakHideWardForActor(state, actor);
  if (activeActionOptions?.enforceAdjudicatedInvisibility === false || visionMagicSuppressedAt(state, actor)) return;
  const ordinary = (actor.activeEffects ?? []).filter(e => e.effectSpecId === "spell:invisibility" &&
    e.remainingRounds !== 0 && e.remainingSeconds !== 0);
  if (!ordinary.length) return;
  // Mesmo se o alvo enxergar o invisível, a magia normal termina.
  const removed = new Set(ordinary.map(e => e.id));
  actor.activeEffects = (actor.activeEffects ?? []).filter(e => !removed.has(e.id));
  const retainedConditions = new Set(actor.activeEffects.flatMap(e => e.conditions));
  for (const effect of ordinary) for (const condition of effect.conditions) {
    if (!retainedConditions.has(condition)) removeCondition(actor, condition);
  }
  syncLegacyCombatantBuffFields(actor);
  log(state, { type: "info", actorId: actor.id, tag: "invisibility-ended",
    message: `${actor.name} encerra Invisibilidade ao realizar uma ação ofensiva.` });
}

function isTargetDeniedDex(
  target: Combatant,
  attacker: Combatant | null,
  state?: CombatState,
  kind: "normal" | "touch" | "flat" = "normal",
): boolean {
  const helpless = isHelpless(target);
  const flat = kind === "flat" || target.flatFooted || hasCondition(target, "flat-footed");
  const blinded = hasCondition(target, "blinded");
  const stunned = hasCondition(target, "stunned") || hasCondition(target, "rebuked");
  const pinned = hasCondition(target, "pinned");
  const grappledVsThirdParty = Boolean(
    state &&
      isGloballyGrappled(state, target.id) &&
      (!attacker || !isGrapplingWith(state, target.id, attacker.id)),
  );
  return helpless || blinded || stunned || pinned || (flat && !target.uncannyDodge) || grappledVsThirdParty;
}

function exaurirImmunityReason(target: Combatant): string | null {
  const critImmunity = isImmuneToCriticalHits(target);
  if (critImmunity.code === "undead") {
    return "morto-vivo (imune a dano não letal e sem áreas vitais)";
  }
  if (critImmunity.code === "construct") {
    return "constructo (imune a dano não letal e sem áreas vitais)";
  }
  if (isImmuneToNonlethal(target)) {
    return "imune a dano não letal";
  }
  if (critImmunity.immune) {
    return `${critImmunity.reasonPt} (sem anatomia compreensível)`;
  }
  return null;
}

function combatantAc(
  target: Combatant,
  attacker: Combatant | null,
  kind: "normal" | "touch" | "flat",
  cover: number,
  opts: { movementAoo?: boolean; state?: CombatState; attackRange?: "melee" | "ranged"; invisibleAttacker?: boolean; ignoreArmorShield?: boolean } = {},
): number {
  return combatantAcFast(target, attacker, kind, cover, opts);
}

function normalizeFacing(value: number): number {
  return ((value % 360) + 360) % 360;
}

function facingToward(from: Position, to: Position): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return 0;
  return normalizeFacing((Math.atan2(dx, dy) * 180) / Math.PI);
}

function faceToward(actor: Combatant, target: Position): void {
  if (actor.position.x === target.x && actor.position.y === target.y) return;
  actor.facing = facingToward(actor.position, target);
}

function teamCenter(combatants: Combatant[], team: Combatant["team"]): Position | null {
  const members = combatants.filter((c) => c.team === team);
  if (members.length === 0) return null;
  return {
    x: members.reduce((sum, c) => sum + c.position.x, 0) / members.length,
    y: members.reduce((sum, c) => sum + c.position.y, 0) / members.length,
  };
}

function assignInitialFacing(combatants: Combatant[]): void {
  const party = teamCenter(combatants, "party");
  const monsters = teamCenter(combatants, "monsters");
  for (const combatant of combatants) {
    const lookAt = combatant.team === "party" ? monsters : party;
    combatant.facing = lookAt ? facingToward(combatant.position, lookAt) : 0;
  }
}

function canSpendMoveAction(actor: Combatant): boolean {
  if (hasCondition(actor, "staggered") && actor.usedStandard) return false;
  return (
    !actor.usedMove &&
    !actor.usedFullRound &&
    !actor.fiveFootStepUsed &&
    (actor.movedFeet ?? 0) === 0 &&
    !actor.movedThisTurn
  );
}

function hasStandardAction(actor: Combatant): boolean {
  if (hasCondition(actor, "staggered") && (actor.usedMove || actor.movedThisTurn || (actor.movedFeet ?? 0) > 0)) {
    return false;
  }
  if (!actor.usedStandard && !actor.usedFullRound) return true;
  return (actor.extraStandardRemaining ?? 0) > 0;
}

function spendStandardAction(actor: Combatant): void {
  if (isSlowed(actor) || hasCondition(actor, "staggered")) {
    actor.moveLockedAfterStandard = true;
    actor.usedMove = true;
  }
  if (!actor.springTargetId && ((actor.movedFeet ?? 0) > 0 || actor.movedThisTurn)) {
    actor.moveLockedAfterStandard = true;
  }
  if (!actor.usedStandard && !actor.usedFullRound) {
    actor.usedStandard = true;
    return;
  }
  if ((actor.extraStandardRemaining ?? 0) > 0) {
    actor.extraStandardRemaining = (actor.extraStandardRemaining ?? 0) - 1;
    return;
  }
  actor.usedStandard = true;
}

function resetTurnFlags(c: Combatant): void {
  c.usedStandard = false;
  c.usedMove = false;
  c.usedFullRound = false;
  c.fiveFootStepUsed = false;
  c.movedThisTurn = false;
  c.movedFeet = 0;
  c.diagonalsMoved = 0;
  c.moveLockedAfterStandard = false;
  c.standardSpentByMove = false;
  c.extraStandardRemaining = c.extraStandardPerRound ?? 0;
  c.aooRemaining =
    1 +
    (c.feats.includes("combat-reflexes")
      ? Math.max(0, abilityModifier(c.abilities.dex))
      : 0);
  c.aooMovementFrom = [];
  delete c.weaponDefendingAllocation;
  c.powerAttack = 0;
  c.combatExpertise = 0;
  c.cleavesUsed = 0;
  c.springTargetId = undefined;
  c.drewWeapon = false;
  c.swapSpentMove = false;
  c.attackSequence = undefined;
  removeCondition(c, "total-defense");
  removeCondition(c, "charging");
  removeCondition(c, "withdrawing");
}

function clearAttackSequence(actor: Combatant): void {
  actor.attackSequence = undefined;
}

export function canStartFullAttack(actor: Combatant): { allowed: boolean; reason?: string } {
  if (!canAct(actor)) {
    return { allowed: false, reason: "Incapacitado ou atordoado neste turno" };
  }
  if (hasCondition(actor, "disabled")) {
    return { allowed: false, reason: "Debilitado (0 PV): apenas 1 ação padrão ou de movimento" };
  }
  if (isSlowed(actor)) {
    return { allowed: false, reason: "Sob Lentidão: apenas 1 ação padrão ou de movimento por rodada" };
  }
  if (hasCondition(actor, "staggered")) {
    return { allowed: false, reason: "Cambaleante: apenas 1 ação padrão ou de movimento por rodada" };
  }
  if (actor.usedFullRound) {
    return { allowed: false, reason: "Ação de rodada completa já gasta neste turno" };
  }
  if (actor.usedStandard) {
    return { allowed: false, reason: "Ação padrão já gasta neste turno" };
  }
  if ((actor.movedFeet ?? 0) > 0 || actor.movedThisTurn) {
    return { allowed: false, reason: "Já se deslocou neste turno (movimento normal impede ataque total)" };
  }
  if (actor.swapSpentMove) {
    return { allowed: false, reason: "Ação de movimento já gasta ao trocar/sacar arma" };
  }
  if (actor.usedMove && !actor.fiveFootStepUsed) {
    return { allowed: false, reason: "Ação de movimento já gasta neste turno" };
  }
  if (actor.drewWeapon && !hasFeat(actor, "quick-draw")) {
    return { allowed: false, reason: "Sacou arma no turno sem Saque Rápido" };
  }
  return { allowed: true };
}

function weaponSpeedAvailable(state:CombatState,actor:Combatant,attack:AttackProfile):boolean{
  if(!attack.equipmentWeaponV2||hasAntimagicSuppressionAt(state,actor))return false;
  return hasCertifiedWeaponSpeed(actor,attack,hasHasteExtraAttack(actor,attack.kind),
    `r${state.round}:t${state.turnIndex}:${actor.id}:${attack.id}`);
}

/** Filter only unspent Speed slots. Never re-create an extra from a fresh
 * preview during a partially consumed/reloaded sequence. */
function remainingWeaponSlotsForSequence(state:CombatState,actor:Combatant,seq:CombatAttackSequence):AttackSequenceSlot[]{
  return seq.slots.slice(seq.cursor).filter(slot=>{
    if(slot.origin!=="weapon-speed")return true;
    const attack=actor.attacks.find(a=>a.id===slot.attackId);
    return !!attack&&weaponSpeedAvailable(state,actor,attack);
  });
}

function logWeaponSpeedSlot(state:CombatState,actor:Combatant,slot:AttackSequenceSlot):void{
  if(slot.origin!=="weapon-speed")return;
  log(state,{type:"info",tag:"equipment-v3-weapon-speed",actorId:actor.id,
    message:`${actor.name} usa o golpe adicional da arma de Velocidade (BBA cheio).`});
}

export function buildCanonicalAttackSequenceSlots(
  state: CombatState,
  actor: Combatant,
  attack: AttackProfile,
  opts: { style?: "rapid-shot" } = {},
): { source: AttackSequenceSource; stylePenalty: number; slots: AttackSequenceSlot[] } {
  const tacticsV2 = isTacticsV2(state);
  if (tacticsV2 && !opts.style && attack.kind === "natural" && hasNaturalMultiAttack(actor)) {
    const freeSlots = availableNaturalSlots(state, actor).filter((slot) =>
      actor.attacks.some((a) => a.id === slot.attackId),
    );
    const ordered: typeof freeSlots = [];
    const primaryIndex = freeSlots.findIndex(
      (slot) => (attack.slotId ? slot.id === attack.slotId : slot.attackId === attack.id),
    );
    if (primaryIndex >= 0) {
      ordered.push(freeSlots[primaryIndex]!);
      for (let i = 0; i < freeSlots.length; i++) {
        if (i !== primaryIndex) ordered.push(freeSlots[i]!);
      }
    } else {
      ordered.push(...freeSlots);
    }
    return {
      source: "natural-multiattack",
      stylePenalty: 0,
      slots: ordered.map((slot, index) => ({
        index,
        penalty: 0,
        origin: "natural",
        attackId: slot.attackId,
        slotId: slot.id,
      })),
    };
  }

  const rapid = opts.style === "rapid-shot" && hasFeat(actor, "rapid-shot") && isRangedAttack(attack);
  const hasteBonus = hasHasteExtraAttack(actor, attack.kind);
  const allowIterative = !(tacticsV2 && attack.kind === "natural");
  const basePenalties = allowIterative ? iterativePenalties(effectiveBab(actor)) : [0];

  const slots: AttackSequenceSlot[] = [];
  if (basePenalties.length > 0) {
    slots.push({
      index: 0,
      penalty: basePenalties[0]!,
      origin: "bab",
      attackId: attack.id,
    });
  }
  if (hasteBonus) {
    slots.push({
      index: slots.length,
      penalty: 0,
      origin: "haste",
      attackId: attack.id,
    });
  } else if(weaponSpeedAvailable(state,actor,attack)){
    slots.push({
      index:slots.length,
      penalty:0,
      origin:"weapon-speed",
      attackId:attack.id,
    });
  }
  for (let i = 1; i < basePenalties.length; i++) {
    slots.push({
      index: slots.length,
      penalty: basePenalties[i]!,
      origin: "bab",
      attackId: attack.id,
    });
  }
  if (rapid) {
    slots.push({
      index: slots.length,
      penalty: 0,
      origin: "rapid-shot",
      attackId: attack.id,
    });
  }

  return {
    source: "weapon-iterative",
    stylePenalty: rapid ? -2 : 0,
    slots,
  };
}

function remainingNaturalSlotsForSequence(
  state: CombatState,
  actor: Combatant,
  seq: CombatAttackSequence,
): AttackSequenceSlot[] {
  const used = new Set(seq.usedNaturalSlotIds ?? []);
  const occupied = occupiedMemberIds(state, actor.id);
  const remaining: AttackSequenceSlot[] = [];
  for (let i = 0; i < seq.slots.length; i++) {
    const slot = seq.slots[i]!;
    if (slot.slotId) {
      if (used.has(slot.slotId) || occupied.has(slot.slotId)) continue;
    } else if (i < seq.cursor) {
      continue;
    }
    if (!actor.attacks.some((a) => a.id === slot.attackId)) continue;
    remaining.push(slot);
  }
  return remaining;
}

export function getActiveAttackSequence(
  state: CombatState,
  actor: Combatant,
): CombatAttackSequence | null {
  if (state.status !== "active") return null;
  const seq = actor.attackSequence;
  if (!seq) return null;
  if (state.turnIndex < 0 || seq.round !== state.round || seq.turnIndex !== state.turnIndex) return null;
  if (seq.cursor < 0 || seq.cursor >= seq.slots.length) return null;
  if (
    !canAct(actor) ||
    hasCondition(actor, "disabled") ||
    hasCondition(actor, "staggered") ||
    isSlowed(actor) ||
    Boolean(actor.restraint) ||
    hasCondition(actor, "pinned")
  ) {
    return null;
  }
  if ((actor.movedFeet ?? 0) > 0 || actor.movedThisTurn) return null;
  if (!seq.committed) {
    if (actor.usedFullRound || actor.swapSpentMove) return null;
    if (actor.usedMove && !actor.fiveFootStepUsed) return null;
  } else {
    if (!actor.usedFullRound) return null;
  }
  if (seq.source === "natural-multiattack") {
    if (remainingNaturalSlotsForSequence(state, actor, seq).length === 0) return null;
    return seq;
  }
  const nextSlot = remainingWeaponSlotsForSequence(state,actor,seq)[0];
  if (!nextSlot) return null;
  const attack = actor.attacks.find((a) => a.id === nextSlot.attackId);
  if (!attack) return null;
  if (seq.style === "rapid-shot" && (!hasFeat(actor, "rapid-shot") || !isRangedAttack(attack))) {
    return null;
  }
  return seq;
}

function previewSlotAttackBonus(
  actor: Combatant,
  attack: AttackProfile,
  slot: AttackSequenceSlot,
  stylePenalty: number,
  state:CombatState,
): number {
  const ranged = isRangedAttack(attack);
  const strMod = abilityModifier(abilityScore(actor, "str"));
  const dexMod = abilityModifier(abilityScore(actor, "dex"));
  const sizeMod = SIZE_ATTACK_MOD[actor.size];
  const chosen = finesseAbility(actor, attack, strMod, dexMod);
  const bless = activeEffectAttackBonus(actor, attack,state);
  const power = !ranged && attack.kind !== "touch" ? powerAttackValue(actor) : 0;
  const expertise = !ranged && attack.kind !== "touch" ? expertiseValue(actor) : 0;
  const pronePenalty = !ranged && hasCondition(actor, "prone") ? -4 : 0;
  const nonproficientArmorPenalty = Math.min(0, actor.nonproficientArmorAttackPenalty ?? 0);
  return (
    effectiveBab(actor) - activeNegativeLevels(actor) +
    chosen.value +
    sizeMod +
    attack.attackBonus +
    bless -
    power -
    expertise +
    pronePenalty +
    nonproficientArmorPenalty +
    stylePenalty +
    slot.penalty
  );
}

export function getAttackSequenceSummary(
  state: CombatState,
  actor: Combatant | null,
): AttackSequenceSummary | null {
  if (!actor) return null;
  const seq = getActiveAttackSequence(state, actor);
  if (!seq) return null;
  const rawRemaining =
    seq.source === "natural-multiattack"
      ? remainingNaturalSlotsForSequence(state, actor, seq)
      : remainingWeaponSlotsForSequence(state,actor,seq);
  if (rawRemaining.length === 0) return null;

  const remainingSlots: AttackSequenceSlotPreview[] = [];
  for (const slot of rawRemaining) {
    const attack = actor.attacks.find((a) => a.id === slot.attackId);
    if (!attack) continue;
    remainingSlots.push({
      index: slot.index,
      penalty: slot.penalty,
      origin: slot.origin,
      attackId: attack.id,
      attackName: attack.name,
      totalBonus: previewSlotAttackBonus(actor, attack, slot, seq.stylePenalty,state),
      ...(slot.slotId ? { slotId: slot.slotId } : {}),
    });
  }
  if (remainingSlots.length === 0) return null;

  const canSwitchToMove = !seq.committed && remainingMoveFeet(actor) >= 5;
  const canFiveFootStep =
    !actor.fiveFootStepUsed &&
    (actor.movedFeet ?? 0) === 0 &&
    !actor.movedThisTurn &&
    !hasCondition(actor, "prone") &&
    !(isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0);

  return {
    active: true,
    committed: seq.committed,
    source: seq.source,
    ...(seq.style ? { style: seq.style } : {}),
    revision: seq.revision,
    completedCount: seq.source==="weapon-iterative"?seq.revision:seq.cursor,
    totalCount: seq.source==="weapon-iterative"?seq.revision+remainingSlots.length:seq.slots.length,
    remainingCount: remainingSlots.length,
    nextSlot: remainingSlots[0] ?? null,
    remainingSlots,
    canSwitchToMove,
    canFiveFootStep,
    pausedAfterTargetDown: Boolean(seq.pausedAfterTargetDown),
  };
}

export function getFullAttackBlockedReason(
  state: CombatState,
  actor: Combatant | null,
): string | null {
  if (!actor || state.status !== "active") return null;
  if (getActiveAttackSequence(state, actor)) return null;
  const primary = actor.attacks[0];
  if (!primary) return null;
  const potentialSlots = buildCanonicalAttackSequenceSlots(state, actor, primary).slots;
  const hasMultipleAttacks =
    potentialSlots.length > 1 ||
    (isRangedAttack(primary) && hasFeat(actor, "rapid-shot"));
  if (!hasMultipleAttacks) return null;
  const check = canStartFullAttack(actor);
  if (check.allowed) return null;
  return check.reason ?? null;
}

function cleanupAndLogHolds(state: CombatState): void {
  const removed = cleanupInvalidHolds(state);
  for (const hold of removed) {
    const target = state.combatants.find((c) => c.id === hold.targetId);
    const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
    log(state, {
      type: "grapple-release",
      actorId: hold.grapplerId,
      targetId: hold.targetId,
      holdId: hold.id,
      message: `Vínculo encerrado: ${target?.name ?? hold.targetId} não está mais preso por ${grappler?.name ?? hold.grapplerId}.`,
    });
  }
}

function isCombatantActiveInFight(c: Combatant): boolean {
  if (hasCondition(c, "dead") || c.hp <= 0) return false;
  if (hasCondition(c, "unconscious") && !hasCondition(c, "sleeping")) return false;
  if (c.restraint) return false;
  return true;
}

/** Su: AMF suppresses the condition, but not the elapsed duration.
 * Other/manual conditions are untouched. */
function syncRebukeSuppression(state: CombatState): void {
  reconcileWeaponAlignmentInCombat(state);
  syncRayExhaustionSuppression(state);
  syncIdiocySuppression(state);
  for (const unit of state.combatants) {
    const active = (unit.activeEffects ?? []).some(e => e.effectSpecId === "divine:rebuke-undead" && (e.remainingRounds ?? 0) > 0);
    if (active) {
      if (hasAntimagicSuppressionAt(state, unit)) removeCondition(unit, "rebuked");
      else addCondition(unit, "rebuked");
    }
    if ((unit.activeEffects ?? []).some(e => e.effectSpecId === "spell:hideous-laughter" && (e.remainingRounds ?? 0) > 0)) {
      if (hasAntimagicSuppressionAt(state, unit)) removeCondition(unit, "laughing");
      else if (!hasCondition(unit, "laughing")) addCondition(unit, "laughing", true);
    }
  }
}

function checkEnd(state: CombatState): void {
  if (state.status !== "active") return;
  syncRebukeSuppression(state);
  const expiredShared = syncSharedSpellsDistance(state);
  for (const item of expiredShared) {
    const unit = state.combatants.find((c) => c.id === item.companionId);
    log(state, {
      type: "info",
      actorId: item.companionId,
      tag: "share-spells-expired",
      message: `Compartilhar Magias encerrado em ${unit?.name ?? item.companionId}: ${item.effectLabel} expirou por afastamento além de 5 pés do dono.`,
    });
  }
  // Preserva o combate em resolução enquanto continuações obrigatórias (P2/P3/área/RM/opostos/reações)
  // não forem resolvidas ou canceladas pela regra, evitando vitória/derrota prematura ou pulo de fogo amigo.
  if (hasPendingCombatResolution(state)) {
    cleanupAndLogHolds(state);
    return;
  }
  const partyConscious = state.combatants.some(
    (c) => c.team === "party" && isCombatantActiveInFight(c),
  );
  const monstersConscious = state.combatants.some(
    (c) => c.team === "monsters" && isCombatantActiveInFight(c),
  );
  const subduedMonsters = state.combatants.filter(
    (c) =>
      c.team === "monsters" &&
      !hasCondition(c, "dead") &&
      c.hp > 0 &&
      (Boolean(c.restraint) || (hasCondition(c, "unconscious") && !hasCondition(c, "sleeping"))),
  );
  if (state.endPolicy === "manual-gm") {
    cleanupAndLogHolds(state);
    const lastType = state.log[state.log.length - 1]?.type;
    if (!partyConscious && !monstersConscious && lastType !== "end-advisory") {
      log(state, {
        type: "end-advisory",
        message:
          "Nenhum herói nem adversário ativo no tabuleiro (queda simultânea). O mestre pode encerrar o encontro ou intervir.",
      });
    } else if (!monstersConscious && lastType !== "end-advisory") {
      log(state, {
        type: "end-advisory",
        message:
          subduedMonsters.length > 0
            ? `Nenhum adversário ativo no tabuleiro (${subduedMonsters.length} rendido(s)/inconsciente(s) vivo(s) por captura ou dano não letal). O mestre decide o desfecho, custódia, saque e XP.`
            : "Nenhum adversário ativo no tabuleiro. O mestre pode encerrar o encontro ou revelar reforços.",
      });
    } else if (!partyConscious && lastType !== "end-advisory") {
      log(state, {
        type: "end-advisory",
        message: "Nenhum herói consciente no tabuleiro. O mestre pode encerrar o encontro ou intervir.",
      });
    }
    return;
  }
  if (!partyConscious) {
    state.status = "party_lost";
    for (const c of state.combatants) c.attackSequence = undefined;
    cleanupAndLogHolds(state);
    log(state, {
      type: "end",
      message: !monstersConscious
        ? "O grupo foi derrotado (todos os combatentes caíram simultaneamente)."
        : "O grupo foi derrotado.",
    });
  } else if (!monstersConscious) {
    state.status = "party_won";
    for (const c of state.combatants) c.attackSequence = undefined;
    cleanupAndLogHolds(state);
    log(state, {
      type: "end",
      message:
        subduedMonsters.length > 0
          ? `O grupo venceu o encontro (${subduedMonsters.length} adversário(s) vivo(s) e neutralizado(s)).`
          : "O grupo venceu o encontro.",
    });
  } else {
    cleanupAndLogHolds(state);
  }
}

function rollInitiative(state: CombatState, rng: Rng): void {
  state.initiative = state.combatants
    .map((c) => {
      const roll = rollD20(rng);
      const stats=enlargeCarryInitiativeStats(c);
      const total = roll + stats.bonus;
      log(state, {
        type: "initiative",
        actorId: c.id,
        dice: [{ sides: 20, value: roll }],
        bonus: stats.bonus,
        total,
        message: `${c.name} iniciativa ${total} (d20 ${roll} + ${stats.bonus})`,
      });
      return { id: c.id, total, dex: stats.dex };
    })
    .sort((a, b) => b.total - a.total || b.dex - a.dex);
}

export function startCombat(input: {
  seed: number;
  party: Combatant[];
  monsters: Combatant[];
  map: ArenaMap;
  rulesVersion?: CombatRuleVersion;
  sleepAllocationVersion?: CombatState["sleepAllocationVersion"];
  transformationAbilityVersion?: CombatState["transformationAbilityVersion"];
  catalogRevision?: string;
  fleshrakerPoisonPractice?: true;
  fleshrakerPounceTripPractice?: true;
  fleshrakerPounceGrapplePractice?: true;
  fleshrakerPinnedRakePractice?: true;
  aiDifficulty?: AiDifficulty;
  endPolicy?: "auto" | "manual-gm";
  fallImpactEnabled?: boolean;
  interactiveRolls?: InteractiveRollConfig;
  dragonshapePersistence?: CombatState["dragonshapePersistence"];
  dragonshapeClock?: CombatState["dragonshapeClock"];
  roundItemContext?: CombatState["roundItemContext"];
}): CombatState {
  const terrainErrors = validateTerrainLayout(input.map);
  if (terrainErrors.length > 0) {
    throw new Error(`TerrainLayout inválido: ${terrainErrors[0]}`);
  }
  const initialCombatants = structuredClone([
    ...dedupeCombatantsByCompanion(input.party),
    ...dedupeCombatantsByCompanion(input.monsters),
  ]);
  clearFleshrakerTrainingDosesAtFreshEncounter(initialCombatants);
  activateCarriedConditionClocks(initialCombatants);
  const flightErrors = validateCombatantFlightState({
    map: input.map,
    combatants: initialCombatants,
  });
  if (flightErrors.length > 0) {
    throw new Error(`Estado de voo inválido: ${flightErrors[0]}`);
  }
  const rng = createRng(input.seed);
  const rulesVersion = input.rulesVersion ?? DEFAULT_NEW_COMBAT_RULES;
  const state: CombatState = {
    seed: input.seed,
    rngState: rng.state(),
    round: 1,
    turnIndex: 0,
    initiative: [],
    combatants: initialCombatants,
    map: structuredClone(input.map),
    log: [],
    status: "active",
    actionLog: [],
    pendingAoo: undefined,
    lastMove: undefined,
    rulesVersion,
    ...(input.sleepAllocationVersion ? { sleepAllocationVersion: input.sleepAllocationVersion } : {}),
    ...(input.transformationAbilityVersion ? { transformationAbilityVersion: input.transformationAbilityVersion } : {}),
    catalogRevision: input.catalogRevision ?? MONSTER_CATALOG_REVISION,
    ...(input.fleshrakerPoisonPractice === true ? { fleshrakerPoisonPractice: true as const } : {}),
    ...(input.fleshrakerPounceTripPractice === true ? { fleshrakerPounceTripPractice: true as const } : {}),
    ...(input.fleshrakerPounceTripPractice === true&&input.fleshrakerPounceGrapplePractice===true ? { fleshrakerPounceGrapplePractice:true as const } : {}),
    ...(input.fleshrakerPounceTripPractice && input.fleshrakerPounceGrapplePractice && input.fleshrakerPoisonPractice && input.fleshrakerPinnedRakePractice ? {fleshrakerPinnedRakePractice:true as const}:{}),
    ...(input.aiDifficulty ? { aiDifficulty: input.aiDifficulty } : {}),
    ...(input.endPolicy ? { endPolicy: input.endPolicy } : {}),
    ...(input.fallImpactEnabled === true ? { fallImpactEnabled: true as const } : {}),
    ...(input.dragonshapePersistence ? { dragonshapePersistence: { ...input.dragonshapePersistence } } : {}),
    ...(input.dragonshapeClock ? { dragonshapeClock: { ...input.dragonshapeClock } } : {}),
    ...(input.roundItemContext ? {roundItemContext:structuredClone(input.roundItemContext)} : {}),
    holds: [],
    nextHoldSeq: 1,
  };
  reconcileWeaponAlignmentInCombat(state);
  for (const c of state.combatants) {
    c.flatFooted = true;
    resetTurnFlags(c);
    if ((c.nonlethalDamage ?? 0) > 0) {
      syncVitalConditions(c);
    }
  }
  assignInitialFacing(state.combatants);
  if (input.interactiveRolls?.enabled) {
    initializeInteractiveInitiative(state, rng, input.interactiveRolls, interactiveHooks());
    state.rngState = rng.state();
    return state;
  }
  rollInitiative(state, rng);
  state.rngState = rng.state();
  skipInactive(state, rng);
  state.rngState = rng.state();
  return state;
}

const SMITE_TYPES = ["undead", "humanoid", "giant", "aberration", "dragon", "outsider"];

function creatureTypesMatch(favored: string, creatureType: string | undefined): boolean {
  if (!creatureType) return false;
  return creatureType.toLowerCase() === favored.toLowerCase();
}

function smiteTarget(target: Combatant): boolean {
  const type = (target.creatureType ?? "").toLowerCase();
  return SMITE_TYPES.some((name) => type.includes(name));
}

function beginRage(state: CombatState, actor: Combatant): void {
  if (actor.rageRemaining <= 0 || hasCondition(actor, "raging") || hasCondition(actor, "fatigued") || hasCondition(actor, "exhausted")) return;
  actor.rageRemaining -= 1;
  addCondition(actor, "raging");
  const bonus = 2 * Math.max(1, actor.level);
  actor.rageHpBonus = bonus;
  actor.hp += bonus;
  actor.maxHp += bonus;
  actor.rageRounds = 3 + abilityModifier(abilityScore(actor, "con"));
  log(state, {
    type: "buff",
    actorId: actor.id,
    message: `${actor.name} entra em fúria (${actor.rageRounds} rodadas).`,
  });
}

function endRage(state: CombatState, actor: Combatant): void {
  if (!hasCondition(actor, "raging")) return;
  removeCondition(actor, "raging");
  actor.rageRounds = 0;
  const bonus = actor.rageHpBonus;
  actor.rageHpBonus = 0;
  actor.maxHp = Math.max(1, actor.maxHp - bonus);
  actor.hp -= bonus;
  addCondition(actor, "fatigued");
  if (actor.hp <= -10) {
    actor.conditions = ["dead"];
    log(state, { type: "dead", actorId: actor.id, message: `${actor.name} morreu ao fim da fúria.` });
  } else if (actor.hp < 0) {
    addCondition(actor, "dying");
    addCondition(actor, "unconscious");
    log(state, { type: "down", actorId: actor.id, message: `${actor.name} desaba ao fim da fúria.` });
  }
  log(state, { type: "buff", actorId: actor.id, message: `${actor.name} fica fatigado.` });
}

function markSnaPilotBoundary(state:CombatState,kind:"pre-turn"|"mid-turn"):void{
  const ledger=state.temporarySummonsHost,pilot=ledger?.enginePilot;
  if(ledger&&pilot)state.temporarySummonsHost={...ledger,enginePilot:{...pilot,pendingBoundary:{round:state.round,turnIndex:state.turnIndex,kind}}};
}
function clearSnaPilotBoundary(state:CombatState):void{
  const ledger=state.temporarySummonsHost,pilot=ledger?.enginePilot;
  if(!ledger||!pilot)return;
  const {pendingBoundary,...base}=pilot;void pendingBoundary;
  state.temporarySummonsHost={...ledger,enginePilot:base};
}
function hasSnaPilotBoundary(state:CombatState):boolean{
  const b=state.temporarySummonsHost?.enginePilot?.pendingBoundary;
  return !!b&&b.round===state.round&&b.turnIndex===state.turnIndex;
}
function stepTurnIndex(state: CombatState): void {
  if (state.status !== "active"||hasSnaPilotBoundary(state)) return;
  const pilot=state.temporarySummonsHost?.enginePilot,token=activeActionOptions?.snaEnginePilotToken;
  if(pilot&&state.temporarySummonsHost?.scheduler?.phase==="acting"){
    if(!token||!snaEnginePilotTokens.has(token))throw Error("Subturno reservado ao host.");
    const d=prepareSummonSubturn(token.revision,{readCurrent:()=>({state,revision:token.revision,boundary:"after-subturn-finalized"})});
    if(d.kind==="cursor"&&d.operation==="finish"&&isConfirmedSummonSchedulerDecision(d)){
      state.temporarySummonsHost=structuredClone(d.state.temporarySummonsHost);
      return; // same initiative slot; skipInactive initializes caster once.
    }
    // Slain/expired or pending resolutions require verified host transition
    // before the canonical scheduler may advance; never skip the anchor.
    if(d.kind==="lifecycle"||d.kind==="blocked"){markSnaPilotBoundary(state,"pre-turn");return;}
    throw Error("Subturno inválido.");
  }
  state.turnIndex += 1;
  if (state.turnIndex >= state.initiative.length) {
    state.turnIndex = 0;
    state.round += 1;
    log(state, { type: "round", message: `Rodada ${state.round}.` });
  }
  for(const {targetId,effect} of advanceConditionClocks(state)){
    const target=state.combatants.find(c=>c.id===targetId);
    if(target)settleExpiredEnervation(target,effect);
    log(state,{type:"condition-end",actorId:targetId,targetId,message:`Efeito encerrado em ${target?.name??targetId}: ${effect.label??effect.effectSpecId}.`});
  }
}

function revertTransformationIfDead(state: CombatState, target: Combatant): void {
  if (!target.activeTransformation) return;
  if (!hasCondition(target, "dead") && target.hp > -10) return;
  const reverted = revertTransformationOnCombatant(state, target);
  if (reverted.reverted && reverted.previous) {
    cleanupInvalidHolds(state);
    log(state, {
      type: "revert-form",
      tag: "revert-form",
      actorId: target.id,
      targetId: target.id,
      transformationFormId: reverted.previous.formId,
      transformationActivationId: reverted.previous.activationId,
      transformationRevision: reverted.previous.formRevision + 1,
      message: `${target.name} retorna à forma natural ao morrer (era ${reverted.previousFormNamePt}).`,
    });
  }
}

function tickCombatantTransformation(state: CombatState, actor: Combatant, rng?: Rng): void {
  const active = actor.activeTransformation;
  if (!active) return;
  if (state.round <= active.startedRound) return;
  if (active.lastTickedRound === state.round) return;
  const ticked = tickTransformationGameTime(active, COMBAT_ROUND_SECONDS);
  if (ticked.expired) {
    const reverted = revertTransformationOnCombatant(state, actor);
    cleanupInvalidHolds(state);
    syncVitalConditions(actor);
    if (reverted.reverted && reverted.previous) {
      log(state, {
        type: "revert-form",
        tag: "revert-form",
        actorId: actor.id,
        targetId: actor.id,
        transformationFormId: reverted.previous.formId,
        transformationActivationId: reverted.previous.activationId,
        transformationRevision: reverted.previous.formRevision + 1,
        message: `${actor.name} retorna à forma natural: duração de ${reverted.previous.sourceLabelPt} (${reverted.previousFormNamePt}) expirou.`,
      });
    }
    if (rng) {
      reconcileAirborneAfterStateChange(state, actor, rng, flightHooks(), "expiração de forma voadora");
    }
    if (actor.hp <= -10) {
      actor.conditions = ["dead"];
      actor.activeEffects = [];
      clearTemporaryHp(actor);
      log(state, {
        type: "dead",
        actorId: actor.id,
        message: `${actor.name} morreu ao encerrar a transformação.`,
      });
    }
    return;
  }
  actor.activeTransformation = ticked.next
    ? { ...ticked.next, lastTickedRound: state.round }
    : undefined;
}

function skipInactive(state: CombatState, rng: Rng): void {
  if (state.initiative.length === 0) return;
  syncRebukeSuppression(state);
  const anyonePending = state.combatants.some(
    (c) =>
      (!hasCondition(c, "dead") && c.hp > -10 && !(c.kind === "monster" && c.hp <= 0)) &&
      (canAct(c) || hasCondition(c, "dying") || hasCondition(c, "disabled") || hasCondition(c, "dazed") || hasCondition(c, "stunned") || hasCondition(c, "rebuked") || hasCondition(c, "laughing") || hasCondition(c, "paralyzed")),
  );
  if (!anyonePending) return;
  let guard = 0;
  while (state.status === "active" && guard < 50) {
    const pilot=state.temporarySummonsHost?.enginePilot,token=activeActionOptions?.snaEnginePilotToken;
    if(pilot){
      if(!token||!snaEnginePilotTokens.has(token))throw Error("Relógio da invocação reservado ao host.");
      const d=prepareSummonSubturn(token.revision,{readCurrent:()=>({state,revision:token.revision,boundary:"before-anchor"})});
      // The actual host must settle lifecycle/cursor with its own CAS before
      // reset/ticks; this runs BEFORE skipping an absent/dead caster anchor.
      if(d.kind==="lifecycle"||d.kind==="cursor"||d.kind==="blocked"){markSnaPilotBoundary(state,"pre-turn");return;}
      if(hasSnaPilotBoundary(state))clearSnaPilotBoundary(state);
    }
    if (resolveDueFleshrakerSecondaryPoison(state,rng)) return;
    if (state.status !== "active") return;
    const actor=state.combatants.find(c=>c.id===((pilot?currentSummonSubturnActorId(state):undefined)??state.initiative[state.turnIndex]?.id));
    if(!actor){stepTurnIndex(state);guard+=1;continue;}
    const returning=settleReturningAtTurnStart(state,actor);
    if(returning)log(state,{type:"swap",actorId:actor.id,tag:"equipment-v12-return-"+returning,message:returning==="caught"?`${actor.name} apanha a arma de Retorno.`:`A arma de ${actor.name} cai no chão; recolha-a.`});
    if (hasCondition(actor, "dead") || actor.hp <= -10 || (actor.kind === "monster" && actor.hp <= 0)) {
      revertTransformationIfDead(state, actor);
      suspendMajorCloakIfIncompatible(state,actor);
      reconcileAirborneAfterStateChange(state, actor, rng, flightHooks(), "abatido no ar");
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    tickCombatantTransformation(state, actor, rng);
    reconcileWeaponAlignmentInCombat(state);
    tickMajorCloakAtOwnerTurn(state,actor);
    if (hasCondition(actor, "dead") || actor.hp <= -10) {
      checkEnd(state);
      if (state.status !== "active") return;
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "dying")) {
      const dyingSpellFh =
        !actor.construct && !actor.undead && actor.hp > -10 ? activeEffectFastHealing(actor, hasAntimagicSuppressionAt(state, actor)) : 0;
      if (dyingSpellFh > 0) {
        const before = actor.hp;
        const beforeNl = actor.nonlethalDamage ?? 0;
        heal(actor, dyingSpellFh);
        if (before < 0 && actor.hp < 0) {
          removeCondition(actor, "dying");
          addCondition(actor, "stable");
        } else {
          removeCondition(actor, "dying");
          removeCondition(actor, "stable");
        }
        const gained = actor.hp - before;
        const nlHealed = beforeNl - (actor.nonlethalDamage ?? 0);
        if (gained > 0 || nlHealed > 0) {
          log(state, {
            type: "heal",
            tag: "spell-fast-healing",
            actorId: actor.id,
            targetId: actor.id,
            total: Math.max(gained, nlHealed),
            message: `${actor.name} estabiliza e recupera ${gained} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} por Cura Acelerada mágica (${dyingSpellFh}; ${listedHp(actor)}).`,
          });
        }
        if (!canAct(actor)) {
          const expired = tickActiveEffects(actor);
          if (expired.length > 0) {
            revertSizeGrowthEffectsOnCombatant(state, actor, expired, (ev) => log(state, ev));
            syncLegacyCombatantBuffFields(actor);
          }
          resolveEndOfEffectSacrifices(state, actor, expired, rng);
          stepTurnIndex(state);
          guard += 1;
          continue;
        }
      } else if (
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, actor)
      ) {
        const req = enqueueDyingStabilizeRoll(state, actor, activeActionOptions?.nowMs);
        if (req) return;
      } else if (isChecksV3(state)) {
        const res = resolveDyingStabilizeCheck(rng, actor, effectiveRulesVersion(state));
        if (res.stabilized) {
          removeCondition(actor, "dying");
          addCondition(actor, "stable");
          log(state, {
            type: "stabilize",
            actorId: actor.id,
            targetId: actor.id,
            dice: res.outcome.dice,
            bonus: 0,
            dc: 10,
            total: res.roll,
            check: res.outcome,
            message: `${actor.name} estabilizou (d% ${res.roll} ≤ 10%).`,
          });
        } else {
          actor.hp -= 1;
          log(state, {
            type: "dying",
            actorId: actor.id,
            targetId: actor.id,
            dice: res.outcome.dice,
            bonus: 0,
            dc: 10,
            total: res.roll,
            check: res.outcome,
            message: `${actor.name} não estabilizou (d% ${res.roll} > 10%): ${bleedText({ name: actor.name, hp: listedHp(actor) })}`,
          });
          if (actor.hp <= -10) {
            actor.conditions = ["dead"];
            actor.activeEffects = [];
            clearTemporaryHp(actor);
            revertTransformationIfDead(state, actor);
            log(state, {
              type: "dead",
              actorId: actor.id,
              message: `${actor.name} morreu.`,
            });
          }
        }
      } else {
        const roll = rollD20(rng);
        const fort = roll + actor.saves.fort;
        if (fort >= 10) {
          removeCondition(actor, "dying");
          addCondition(actor, "stable");
          log(state, {
            type: "stabilize",
            actorId: actor.id,
            dice: [{ sides: 20, value: roll }],
            bonus: actor.saves.fort,
            dc: 10,
            total: fort,
            message: `${actor.name} estabilizou (Fort ${fort}).`,
          });
        } else {
          actor.hp -= 1;
          log(state, {
            type: "dying",
            actorId: actor.id,
            dice: [{ sides: 20, value: roll }],
            bonus: actor.saves.fort,
            dc: 10,
            total: fort,
            message: bleedText({ name: actor.name, hp: listedHp(actor) }),
          });
          if (actor.hp <= -10) {
            actor.conditions = ["dead"];
            actor.activeEffects = [];
            clearTemporaryHp(actor);
            revertTransformationIfDead(state, actor);
            log(state, {
              type: "dead",
              actorId: actor.id,
              message: `${actor.name} morreu.`,
            });
          }
        }
      }
      checkEnd(state);
      if (state.status !== "active") return;
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "stable") || hasCondition(actor, "sleeping") || hasCondition(actor, "unconscious") || hasCondition(actor, "petrified")) {
      const inactiveSpellFh =
        !hasCondition(actor, "petrified") &&
        !actor.construct &&
        !actor.undead &&
        actor.hp > -10 &&
        (actor.hp < actor.maxHp || (actor.nonlethalDamage ?? 0) > 0)
          ? activeEffectFastHealing(actor, hasAntimagicSuppressionAt(state, actor))
          : 0;
      if (inactiveSpellFh > 0) {
        const before = actor.hp;
        const beforeNl = actor.nonlethalDamage ?? 0;
        heal(actor, inactiveSpellFh);
        const gained = actor.hp - before;
        const nlHealed = beforeNl - (actor.nonlethalDamage ?? 0);
        if (gained > 0 || nlHealed > 0) {
          log(state, {
            type: "heal",
            tag: "spell-fast-healing",
            actorId: actor.id,
            targetId: actor.id,
            total: Math.max(gained, nlHealed),
            message: `${actor.name} recupera ${gained} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} por Cura Acelerada mágica (${inactiveSpellFh}; ${listedHp(actor)}).`,
          });
        }
      }
      if (!canAct(actor)) {
        const expired = tickActiveEffects(actor);
        if (expired.length > 0) {
          revertSizeGrowthEffectsOnCombatant(state, actor, expired, (ev) => log(state, ev));
          syncLegacyCombatantBuffFields(actor);
        }
        resolveEndOfEffectSacrifices(state, actor, expired, rng);
        stepTurnIndex(state);
        guard += 1;
        continue;
      }
    }
    if (state.zones?.length) {
      state.zones = state.zones.filter(
        (z) =>
          z.expiresRound > state.round ||
          (z.expiresRound === state.round && z.sourceActorId !== actor.id),
      );
    }
    // Regeneração e Cura Acelerada no início do turno (monstro, Cura Mórfica ou magia como Vigor Menor em Massa).
    if (
      !hasCondition(actor, "dead") &&
      actor.hp > -10 &&
      (actor.hp < actor.maxHp || (actor.nonlethalDamage ?? 0) > 0)
    ) {
      const fastHeal = actor.hp > 0 ? findFastHealingAbility(actor) : null;
      const regen = actor.hp > 0 ? findRegenerationAbility(actor) : null;
      const morphicFh = actor.hp > 0 ? morphicFastHealingAmount(actor) : 0;
      const spellFh = !actor.construct && !actor.undead ? activeEffectFastHealing(actor, hasAntimagicSuppressionAt(state, actor)) : 0;
      const monsterFh = fastHeal?.effect.healAmount ?? 0;

      if (monsterFh > 0 && monsterFh >= morphicFh && monsterFh >= spellFh && fastHeal) {
        const before = actor.hp;
        const beforeNl = actor.nonlethalDamage ?? 0;
        heal(actor, monsterFh);
        const gained = actor.hp - before;
        const nlHealed = beforeNl - (actor.nonlethalDamage ?? 0);
        if (gained > 0 || nlHealed > 0) {
          log(state, {
            type: "heal",
            actorId: actor.id,
            targetId: actor.id,
            sourceAbilityId: fastHeal.id,
            total: Math.max(gained, nlHealed),
            message: `${actor.name} recupera ${gained} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} por Cura Acelerada (${listedHp(actor)}).`,
          });
        }
      } else if (regen?.effect.healAmount && regen.effect.healAmount >= spellFh) {
        if ((actor.regenSuppressedUntilRound ?? 0) >= state.round) {
          actor.regenSuppressedUntilRound = undefined;
          log(state, {
            type: "info",
            actorId: actor.id,
            targetId: actor.id,
            sourceAbilityId: regen.id,
            message: `Regeneração de ${actor.name} foi interrompida por fogo ou ácido nesta rodada.`,
          });
        } else {
          const before = actor.hp;
          const beforeNl = actor.nonlethalDamage ?? 0;
          heal(actor, regen.effect.healAmount);
          const gained = actor.hp - before;
          const nlHealed = beforeNl - (actor.nonlethalDamage ?? 0);
          if (gained > 0 || nlHealed > 0) {
            log(state, {
              type: "heal",
              actorId: actor.id,
              targetId: actor.id,
              sourceAbilityId: regen.id,
              total: Math.max(gained, nlHealed),
              message: `${actor.name} regenera ${gained} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} (${listedHp(actor)}).`,
            });
          }
        }
      } else if (morphicFh > 0 && morphicFh >= spellFh) {
        const before = actor.hp;
        const beforeNl = actor.nonlethalDamage ?? 0;
        heal(actor, morphicFh);
        const gained = actor.hp - before;
        const nlHealed = beforeNl - (actor.nonlethalDamage ?? 0);
        if (gained > 0 || nlHealed > 0) {
          log(state, {
            type: "heal",
            tag: "morphic-heal",
            actorId: actor.id,
            targetId: actor.id,
            total: Math.max(gained, nlHealed),
            message: `${actor.name} recupera ${gained} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} por Cura Mórfica (Cura Acelerada ${morphicFh}; ${listedHp(actor)}).`,
          });
        }
      } else if (spellFh > 0) {
        const before = actor.hp;
        const beforeNl = actor.nonlethalDamage ?? 0;
        heal(actor, spellFh);
        if (before < 0 && actor.hp >= 0) {
          removeCondition(actor, "dying");
          removeCondition(actor, "stable");
        } else if (before < 0 && actor.hp < 0) {
          removeCondition(actor, "dying");
          addCondition(actor, "stable");
        }
        const gained = actor.hp - before;
        const nlHealed = beforeNl - (actor.nonlethalDamage ?? 0);
        if (gained > 0 || nlHealed > 0) {
          log(state, {
            type: "heal",
            tag: "spell-fast-healing",
            actorId: actor.id,
            targetId: actor.id,
            total: Math.max(gained, nlHealed),
            message: `${actor.name} recupera ${gained} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} por Cura Acelerada mágica (${spellFh}; ${listedHp(actor)}).`,
          });
        }
      }
    }
    // Dano contínuo (DoT) de efeitos ativos (ex.: Flecha Ácida) antes do tick de expiração.
    const brimstoneTick = brimstoneTickEffect(actor);
    for (const eff of [...(actor.activeEffects ?? [])]) {
      if (eff.effectSpecId === BRIMSTONE_BURN_SPEC && eff !== brimstoneTick) continue;
      if (!eff.dotDamageDice || hasCondition(actor, "dead") || actor.hp <= -10) continue;
      const rolled = rollDice(rng, eff.dotDamageDice);
      const sides = parseDice(eff.dotDamageDice).sides;
      const dice = diceFromRolls(sides, rolled.rolls);
      const dealt = hurt(state, actor, rolled.total, eff.dotDamageType);
      log(state, {
        type: "damage",
        actorId: eff.sourceActorId ?? actor.id,
        targetId: actor.id,
        dice,
        bonus: rolled.total - sumDice(dice),
        total: rolled.total,
        dealt,
        message: damageText({
          name: actor.name,
          amount: dealt,
          source: (eff.label ?? "efeito contínuo").toLowerCase(),
          hp: listedHp(actor),
        }),
      });
      checkEnd(state);
      if (state.status !== "active") return;
    }
    // Mente Escorregadia (Contemplativo nv 2+): 1 rodada após falhar contra Encantamento, concede uma única nova tentativa de Vontade contra a mesma CD.
    if (
      actor.slipperyMind &&
      actor.activeEffects &&
      actor.activeEffects.length > 0 &&
      !hasCondition(actor, "dead") &&
      actor.hp > -10 &&
      !(actor.kind === "monster" && actor.hp <= 0)
    ) {
      const slipperyEligible = actor.activeEffects.filter(
        (eff) =>
          eff.school === "enchantment" &&
          !eff.slipperyMindUsed &&
          typeof eff.dc === "number" &&
          state.round >= eff.appliedRound + 1,
      );
      if (slipperyEligible.length > 0) {
        if (state.interactiveRolls?.enabled && shouldPromptInteractiveRollForCombatant(state, actor)) {
          for (const eff of slipperyEligible) {
            eff.slipperyMindUsed = true;
            const effLabel = eff.label ?? eff.effectSpecId;
            const bd = effectiveSaveBreakdown(actor, "will", {
              source: "spell",
              school: "enchantment",
              sourceLabel: `${effLabel} (Mente Escorregadia)`,
            });
            enqueuePendingRoll(state.interactiveRolls, {
              kind: "save",
              subkind: "slippery-mind",
              actor,
              dieSides: 20,
              bonus: bd.total,
              modifiers: bd.modifiers,
              dc: eff.dc!,
              saveType: "will",
              sourceActorId: eff.sourceActorId,
              title: "Vontade — Mente Escorregadia!",
              narrative: `${actor.name} tem uma nova chance de se libertar de ${effLabel}. Role Vontade!`,
              tooltip: "Mente Escorregadia (D&D 3.5): nova tentativa de Vontade 1 rodada após falhar contra encantamento.",
              nowMs: activeActionOptions?.nowMs,
              continuation: {
                kind: "slippery-mind-save",
                actorId: actor.id,
                sourceActorId: eff.sourceActorId ?? actor.id,
                effectId: eff.id,
                effectLabel: effLabel,
                dc: eff.dc!,
                rulesVersion: effectiveRulesVersion(state),
              },
            });
          }
          state.interactiveRolls.resumeAfterPending = { kind: "skip-inactive" };
          return;
        }
        const brokenIds = new Set<string>();
        for (const eff of slipperyEligible) {
          eff.slipperyMindUsed = true;
          const res = resolveSavingThrow(
            rng,
            actor,
            "will",
            eff.dc!,
            {
              source: "spell",
              school: "enchantment",
              sourceLabel: `${eff.label ?? eff.effectSpecId} (Mente Escorregadia)`,
            },
            {
              actorId: eff.sourceActorId ?? actor.id,
              naturalAuto: isChecksV3(state),
              dynamic: isChecksV3(state),
              rulesVersion: effectiveRulesVersion(state),
            },
          );
          log(state, {
            type: "save",
            actorId: eff.sourceActorId ?? actor.id,
            targetId: actor.id,
            saveType: "will",
            dice: res.outcome.dice,
            bonus: res.bonus,
            dc: eff.dc!,
            total: res.total,
            modifiers: res.modifiers,
            natural: res.natural,
            check: res.outcome,
            message: res.passed
              ? `${actor.name} ativa Mente Escorregadia e se liberta de ${eff.label ?? eff.effectSpecId} (Vontade ${res.total} contra CD ${eff.dc}).`
              : `${actor.name} falha na tentativa extra de Mente Escorregadia contra ${eff.label ?? eff.effectSpecId} (Vontade ${res.total} contra CD ${eff.dc}).`,
          });
          if (res.passed) {
            brokenIds.add(eff.id);
          }
        }
        if (brokenIds.size > 0) {
          const removed = actor.activeEffects.filter((e) => brokenIds.has(e.id));
          actor.activeEffects = actor.activeEffects.filter((e) => !brokenIds.has(e.id));
          const stillHeld = new Set<string>();
          for (const e of actor.activeEffects) {
            for (const c of e.conditions) stillHeld.add(c);
          }
          for (const e of removed) {
            for (const c of e.conditions) {
              if (!stillHeld.has(c)) removeCondition(actor, c);
            }
            log(state, {
              type: "condition-end",
              actorId: actor.id,
              targetId: actor.id,
              message: `${actor.name} encerra ${e.label ?? e.effectSpecId} via Mente Escorregadia.`,
            });
          }
          syncLegacyCombatantBuffFields(actor);
          syncVitalConditions(actor);
        }
      }
    }
    if (hasCondition(actor, "dead")) {
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    if (!canAct(actor)) {
      if (!(hasCondition(actor, "paralyzed") && !hasFreedomOfMovement(actor)) && !hasCondition(actor, "dazed") && !hasCondition(actor, "stunned") && !hasCondition(actor, "rebuked") && !hasCondition(actor, "laughing")) {
        stepTurnIndex(state);
        guard += 1;
        continue;
      }
    }
    // Dano recorrente enquanto engolfado (ex.: Cubo Gelatinoso).
    if (hasCondition(actor, "engulfed") && actor.engulfedById) {
      const engulfer = state.combatants.find((c) => c.id === actor.engulfedById);
      if (!engulfer || hasCondition(engulfer, "dead") || engulfer.hp <= 0) {
        actor.engulfedById = undefined;
        removeCondition(actor, "engulfed");
      } else {
        const engulfSpec = engulfer.abilitiesSpec?.find((s) => s.effect.kind === "engulf");
        if (engulfSpec?.effect.engulfAcidDice) {
          const rolled = rollDice(rng, engulfSpec.effect.engulfAcidDice);
          const sides = parseDice(engulfSpec.effect.engulfAcidDice).sides;
          const dealt = hurt(state, actor, rolled.total, "acid");
          log(state, {
            type: "damage",
            actorId: engulfer.id,
            targetId: actor.id,
            sourceAbilityId: engulfSpec.id,
            dice: diceFromRolls(sides, rolled.rolls),
            total: rolled.total,
            dealt,
            message: damageText({
              name: actor.name,
              amount: dealt,
              source: "ácido do engolfamento",
              hp: listedHp(actor),
            }),
          });
          checkEnd(state);
          if (state.status !== "active") return;
          if (!canAct(actor)) {
            stepTurnIndex(state);
            guard += 1;
            continue;
          }
        }
      }
    }
    if (hasCondition(actor, "paralyzed") && !hasFreedomOfMovement(actor)) {
      resetTurnFlags(actor);
      if (
        tryEnqueueP2RepeatedSaveAtTurnStart({
          state,
          actor,
          nowMs: activeActionOptions?.nowMs,
          magicCircleEvilBonusFn: magicCircleEvilBonus,
        }).queued
      ) {
        return;
      }
      const repeated = canAttemptHoldRepeatedSave(actor)
        ? resolveP2RepeatedSavesAtTurnStart({
            state,
            actor,
            rng,
            hooks: {
              logFn: (ev) => log(state, ev),
              onEffectsRemovedFn: (st, tgt, removed, r) => {
                revertSizeGrowthEffectsOnCombatant(st, tgt, removed, (ev) => log(st, ev));
                syncLegacyCombatantBuffFields(tgt);
                resolveEndOfEffectSacrifices(st, tgt, removed, r);
                handleFlightEffectsRemoved(st, tgt, removed, r, flightHooks(), "expired");
              },
            },
          })
        : { attempted: false, broken: false, consumedTurn: false };
      finishParalyzedTurn(state, actor, repeated.broken, rng);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "rebuked")) {
      const expired = tickActiveEffects(actor);
      if (expired.length) {
        revertSizeGrowthEffectsOnCombatant(state, actor, expired, (ev) => log(state, ev));
        syncLegacyCombatantBuffFields(actor);
      }
      if(!hasAnchoredCondition(actor,"dazed"))removeCondition(actor,"dazed"); // legado de um turno, preserve clock ancorado
      resolveEndOfEffectSacrifices(state, actor, expired, rng);
      handleFlightEffectsRemoved(state, actor, expired, rng, flightHooks(), "expired");
      log(state, { type: "condition", tag: "rebuked", actorId: actor.id, targetId: actor.id,
        message: `${actor.name} está repreendido e perde o turno, sem agir.` });
      for (const eff of expired) {
        log(state, { type: "condition-end", actorId: actor.id, targetId: actor.id,
          message: `Efeito encerrado em ${actor.name}: ${eff.label ?? eff.effectSpecId}.` });
      }
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "dazed")) {
      const anchoredDaze = hasAnchoredCondition(actor,"dazed");
      if(!anchoredDaze)removeCondition(actor,"dazed");
      if (anchoredDaze || hasCondition(actor, "laughing")) {
        // Target-turn clock still ticks independent ordinary effects.
        const expired=tickActiveEffects(actor);
        if(expired.length){
          revertSizeGrowthEffectsOnCombatant(state,actor,expired,ev=>log(state,ev));
          syncLegacyCombatantBuffFields(actor);
          resolveEndOfEffectSacrifices(state,actor,expired,rng);
          handleFlightEffectsRemoved(state,actor,expired,rng,flightHooks(),"expired");
          for(const eff of expired)log(state,{type:"condition-end",actorId:actor.id,targetId:actor.id,message:`Efeito encerrado em ${actor.name}: ${eff.label??eff.effectSpecId}.`});
        }
      }
      log(state, {
        type: "daze",
        actorId: actor.id,
        message: `${actor.name} está atordoado e perde o turno.`,
      });
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "stunned")) {
      const expired = tickActiveEffects(actor);
      if (expired.length > 0) {
        revertSizeGrowthEffectsOnCombatant(state, actor, expired, (ev) => log(state, ev));
        syncLegacyCombatantBuffFields(actor);
      }
      if (!expired.some((eff) => eff.conditions.includes("stunned")) && !(actor.activeEffects ?? []).some((eff) => eff.conditions.includes("stunned"))) {
        removeCondition(actor, "stunned");
      }
      resolveEndOfEffectSacrifices(state, actor, expired, rng);
      handleFlightEffectsRemoved(state, actor, expired, rng, flightHooks(), "expired");
      reconcileAirborneAfterStateChange(state, actor, rng, flightHooks(), "atordoado no ar");
      log(state, {
        type: "condition",
        tag: "stunned",
        actorId: actor.id,
        targetId: actor.id,
        message: `${actor.name} está atordoado (stunned) e perde o turno.`,
      });
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "laughing")) {
      const expired = tickActiveEffects(actor);
      if (expired.length) {
        revertSizeGrowthEffectsOnCombatant(state, actor, expired, (ev) => log(state, ev));
        syncLegacyCombatantBuffFields(actor);
      }
      resolveEndOfEffectSacrifices(state, actor, expired, rng);
      handleFlightEffectsRemoved(state, actor, expired, rng, flightHooks(), "expired");
      log(state, { type: "condition", actorId: actor.id, targetId: actor.id, tag: "laughing",
        message: `${actor.name} perde o turno por Gargalhada Histérica.` });
      for (const eff of expired) log(state, { type: "condition-end", actorId: actor.id, targetId: actor.id,
        message: `Efeito encerrado em ${actor.name}: ${eff.label ?? eff.effectSpecId}.` });
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    const expiredEffects = tickActiveEffects(actor);
    if (expiredEffects.length > 0) {
      revertSizeGrowthEffectsOnCombatant(state, actor, expiredEffects, (ev) => log(state, ev));
      syncLegacyCombatantBuffFields(actor);
    }
    for (const eff of expiredEffects) {
      log(state, {
        type: "condition-end",
        actorId: actor.id,
        targetId: actor.id,
        message: `Efeito encerrado em ${actor.name}: ${eff.label ?? eff.effectSpecId}.`,
      });
    }
    resolveEndOfEffectSacrifices(state, actor, expiredEffects, rng);
    handleFlightEffectsRemoved(state, actor, expiredEffects, rng, flightHooks(), "expired");
    reconcileAntimagicFlightSuppression(state, rng, flightHooks());
    syncRebukeSuppression(state);
    if (hasCondition(actor, "raging")) {
      actor.rageRounds -= 1;
      if (actor.rageRounds <= 0) endRage(state, actor);
      if (!canAct(actor)) {
        stepTurnIndex(state);
        guard += 1;
        continue;
      }
    }
    if ((actor.burning ?? 0) > 0) {
      const burned = hurt(state, actor, 1, { ignoreDr: true });
      actor.burning = 0;
      log(state, {
        type: "damage",
        actorId: actor.id,
        dealt: burned,
        message: `${actor.name} sofre 1 de dano de fogo.`,
      });
      checkEnd(state);
      if (state.status !== "active" || !canAct(actor)) {
        stepTurnIndex(state);
        guard += 1;
        continue;
      }
    }
    resetTurnFlags(actor);
    const flightTurnTick = tickStartOfTurnFlight(state, actor, rng, flightHooks());
    if (state.status !== "active") return;
    if (flightTurnTick.consumedTurn) {
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    tickTurnStartWarlockBinder(state, actor, warlockHooks());
    if (hasCondition(actor, "dead") || !canAct(actor)) {
      stepTurnIndex(state);
      guard += 1;
      continue;
    }
    resolvePendingSpellDamageChecks(state, rng);
    if(hasBlockingPendingRolls(state)&&actor.pendingSpellCast?.arcaneEnlargeSelf?.pendingRollId){
      actor.flatFooted=false;
      log(state,{type:"turn",actorId:actor.id,message:`Vez de ${actor.name}; aguarda Concentração.`});
      return;
    }
    if (actor.pendingSpellCast && !actor.pendingSpellCast.summonHostPilot && actor.pendingSpellCast.roundsCompleted >= actor.pendingSpellCast.roundsTotal) {
      completePendingMultiRoundSpell(state, actor, rng);
      checkEnd(state);
      if (state.status !== "active") return;
    }
    actor.flatFooted = false;
    log(state, {
      type: "turn",
      actorId: actor.id,
      message: `Vez de ${actor.name}.`,
    });
    break;
  }
}

function finishParalyzedTurn(
  state: CombatState,
  actor: Combatant,
  broken: boolean,
  rng: Rng,
): void {
  if (hasCondition(actor, "dazed")&&!hasAnchoredCondition(actor,"dazed")) {
    removeCondition(actor, "dazed");
  }
  const expired = tickActiveEffects(actor);
  if (expired.length > 0) {
    revertSizeGrowthEffectsOnCombatant(state, actor, expired, (ev) => log(state, ev));
    syncLegacyCombatantBuffFields(actor);
  }
  if (!broken) {
    log(state, {
      type: "condition",
      actorId: actor.id,
      targetId: actor.id,
      tag: "paralyzed",
      message: `${actor.name} está paralisado e perde o turno.`,
    });
  }
  for (const eff of expired) {
    log(state, {
      type: "condition-end",
      actorId: actor.id,
      targetId: actor.id,
      message: `${actor.name} recuperou os movimentos (${eff.label ?? eff.effectSpecId} encerrou).`,
    });
  }
  resolveEndOfEffectSacrifices(state, actor, expired, rng);
  handleFlightEffectsRemoved(state, actor, expired, rng, flightHooks(), "expired");
  if (!broken) {
    reconcileAirborneAfterStateChange(state, actor, rng, flightHooks(), "paralisado no ar");
  }
  stepTurnIndex(state);
}

function resolveEndOfEffectSacrifices(
  state: CombatState,
  target: Combatant,
  removed: readonly ActiveEffect[],
  rng: Rng,
): void {
  for (const eff of removed) {
    if (!eff.sacrificeOnEnd) continue;
    const caster =
      (eff.sourceActorId
        ? state.combatants.find((c) => c.id === eff.sourceActorId)
        : undefined) ?? target;
    if (!caster || hasCondition(caster, "dead") || caster.hp <= -10) continue;
    const rolled = rollDice(rng, eff.sacrificeOnEnd.dice);
    const amount = Math.max(1, rolled.total);
    const dmgRes = applyAbilityDamage(caster, eff.sacrificeOnEnd.ability, amount);
    const abilityLabel = eff.sacrificeOnEnd.ability.toUpperCase();
    log(state, {
      type: "damage",
      tag: "sanctified-sacrifice",
      actorId: caster.id,
      targetId: caster.id,
      total: dmgRes.applied,
      message: `Sacrifício de ${eff.label ?? eff.effectSpecId}: ${caster.name} sofre ${dmgRes.applied} de dano de ${abilityLabel} ao término da magia (${abilityLabel} efetivo ${dmgRes.remainingScore}).`,
    });
    if (dmgRes.died || dmgRes.paralyzed) {
      checkEnd(state);
    }
  }
}

function warlockHooks(): WarlockCombatHooks {
  return {
    log,
    hurt,
    combatantAc,
    faceToward,
    flankingBonus,
    engagedInMelee,
    listedHp,
    checkEnd,
    nowMs: () => activeActionOptions?.nowMs,
    getConcealmentPercent: (attacker, target, s) =>
      activeActionOptions?.getConcealmentPercent?.(attacker, target, s) ?? 0,
  };
}

function flightHooks(): FlightRuntimeHooks {
  return {
    log,
    hurt,
    checkEnd,
    effectiveRulesVersion,
    isChecksV3,
    isSlowed,
    effectiveSpeedFeet,
    hasActiveHold: (s, id) => isTacticsV2(s) && holdsForCombatant(s, id).length > 0,
    formatMeters,
  };
}

function advanceTurn(state: CombatState, rng: Rng, fromAction: boolean): void {
  if (state.status !== "active"||hasPendingCombatResolution(state)||hasSnaPilotBoundary(state)) return;
  const actor = currentActor(state);
  if (
    actor.pendingSpellCast &&
    actor.pendingSpellCast.roundsCompleted < actor.pendingSpellCast.roundsTotal &&
    actor.pendingSpellCast.lastChanneledRound < state.round
  ) {
    const interruptedName = (() => {
      try {
        return getSpell(actor.pendingSpellCast!.spellId).name;
      } catch {
        return actor.pendingSpellCast!.spellId;
      }
    })();
    actor.pendingSpellCast = undefined;
    log(state, {
      type: "concentration",
      actorId: actor.id,
      message: `${actor.name} não manteve a conjuração contínua de ${interruptedName}; a magia falha (espaço gasto).`,
    });
  }
  actor.attackSequence = undefined;
  checkEndOfTurnFlightStall(state, actor, rng, flightHooks());
  if (state.status !== "active") return;
  if (fromAction) actor.flatFooted = false;
  stepTurnIndex(state);
  skipInactive(state, rng);
}

function aooMax(c: Combatant): number {
  return (
    1 +
    (c.feats.includes("combat-reflexes")
      ? Math.max(0, abilityModifier(c.abilities.dex))
      : 0)
  );
}

function meleeAttack(c: Combatant, state?: CombatState): AttackProfile | undefined {
  const occupied = state ? occupiedMemberIds(state, c.id) : null;
  return c.attacks.find((attack) => {
    if(c.weaponThrownEmptyHand&&attack.unarmed&&!hasFeat(c,"improved-unarmed-strike"))return false;
    if (isRangedAttack(attack)) return false;
    if (occupied && occupied.has(attack.slotId ?? attack.id)) return false;
    return true;
  });
}

function effectiveThreatReachFeet(c: Combatant): number {
  return c.eldritchGlaiveActive
    ? Math.max(c.reachFeet, c.eldritchGlaiveActive.reachFeet)
    : c.reachFeet;
}

function canThreaten(c: Combatant, state?: CombatState): boolean {
  if (c.sizeGrowthRepairRequired || isSwarmCreature(c)) return false;
  if (state && isGloballyGrappled(state, c.id)) return false;
  if (c.restraint || hasCondition(c, "pinned") || hasCondition(c, "rebuked") || isHelpless(c)) return false;
  return Boolean(meleeAttack(c, state) || c.eldritchGlaiveActive) && !isOutOfFight(c);
}

function canMakeAoo(c: Combatant, state?: CombatState): boolean {
  if (c.sizeGrowthRepairRequired || isSwarmCreature(c)) return false;
  if (state && isGloballyGrappled(state, c.id)) return false;
  if (c.restraint || hasCondition(c, "pinned") || isHelpless(c)) return false;
  if (!canAct(c) || c.aooRemaining <= 0 || (!meleeAttack(c, state) && !c.eldritchGlaiveActive)) {
    return false;
  }
  const flat = c.flatFooted || hasCondition(c, "flat-footed");
  if (flat && !c.feats.includes("combat-reflexes")) return false;
  return true;
}

function listedHp(target: Combatant): number | undefined {
  if (activeActionOptions?.revealHpInLog) {
    return activeActionOptions.revealHpInLog(target) ? target.hp : undefined;
  }
  return (target.team === "party" || target.ownerId) ? target.hp : undefined;
}

function listedNonlethal(target: Combatant): number | undefined {
  if (activeActionOptions?.revealHpInLog) {
    return activeActionOptions.revealHpInLog(target) ? (target.nonlethalDamage ?? 0) : undefined;
  }
  return (target.team === "party" || target.ownerId) ? (target.nonlethalDamage ?? 0) : undefined;
}

function noteNonlethalTransitions(
  state: CombatState,
  target: Combatant,
  wasStaggered: boolean,
  wasUnconscious: boolean,
): void {
  if (hasCondition(target, "dead") || target.hp <= 0) return;
  if (!wasUnconscious && hasCondition(target, "unconscious") && !hasCondition(target, "sleeping")) {
    log(state, {
      type: "unconscious",
      targetId: target.id,
      nonlethal: true,
      nonlethalTotal: target.nonlethalDamage ?? 0,
      message: `${target.name} cai inconsciente e indefeso por dano não letal (vivo, não morto).`,
    });
    return;
  }
  if (!wasStaggered && hasCondition(target, "staggered")) {
    log(state, {
      type: "staggered",
      targetId: target.id,
      nonlethal: true,
      nonlethalTotal: target.nonlethalDamage ?? 0,
      message: `${target.name} fica cambaleante (dano não letal igual aos PV atuais — apenas 1 ação padrão ou de movimento por rodada).`,
    });
  }
}

function noteDown(state: CombatState, target: Combatant, hpBefore: number): void {
  const dead = hasCondition(target, "dead") || target.hp <= -10;
  if (dead && hpBefore > -10) {
    log(state, {
      type: "down",
      targetId: target.id,
      message: downText({ name: target.name, hp: listedHp(target), dead: true }),
    });
    return;
  }
  if (target.hp < 0 && hpBefore >= 0) {
    log(state, {
      type: "down",
      targetId: target.id,
      message: downText({ name: target.name, hp: listedHp(target), dead: false }),
    });
  }
}

function hasMagicNaturalAttacks(attacker: Combatant): boolean {
  return (
    attacker.damageReduction > 0 &&
    Boolean(attacker.damageReductionBypass?.toLowerCase().includes("magic"))
  );
}

function appliedDrLabel(
  target: Combatant,
  amount: number,
  dealt: number,
  options?: DamageOptions,
): string | undefined {
  if (dealt >= amount) return undefined;
  const bestDr = resolveHighestApplicableDr(target, options);
  if (!bestDr) return undefined;
  return formatDrLabel(bestDr.amount, bestDr.bypass);
}

const ENERGY_DAMAGE_TYPES = new Set<DamageType>([
  "fire",
  "cold",
  "electricity",
  "acid",
  "sonic",
  "force",
  "magic",
  "hellfire",
]);

type HurtOptions = DamageOptions & {
  /** Evita recursão infinita ao transferir dano de Escudo no Outro para o conjurador. */
  skipShieldOther?: boolean;
};

/** Instant death is not HP damage: no DR, regeneration, temporary HP or Shield Other transfer. */
function killInstantDeath(state:CombatState,target:Combatant,casterId:string,spellName:string):void{
 if(hasCondition(target,"dead"))return;
 const before=[...(target.activeEffects??[])],hpBefore=target.hp;
 target.hp=Math.min(-10,target.hp);
 syncVitalConditions(target);
 revertTransformationIfDead(state,target);
 revertSizeGrowthEffectsOnCombatant(state,target,before);
 target.hp=Math.min(-10,target.hp);
 syncVitalConditions(target);
 reconcileShieldOtherLinks(state,ev=>log(state,ev));
 for(const unit of releaseEngulfedBy(state,target.id))log(state,{type:"condition-end",targetId:unit.id,message:`${unit.name} se liberta após a queda de ${target.name}.`});
 cleanupInvalidHolds(state);
 if(target.pendingSpellCast)cancelPendingSpellCast(state,target,"incapacitado por efeito de morte");
 log(state,{type:"dead",actorId:casterId,targetId:target.id,message:`${target.name} morre instantaneamente por ${spellName}.`});
 noteDown(state,target,hpBefore);
}

function hurt(
  state: CombatState,
  target: Combatant,
  amount: number,
  optionsOrType?: HurtOptions | DamageType,
): number {
  const hpBefore = target.hp;
  const wasStaggered = hasCondition(target, "staggered");
  const wasUnconscious = hasCondition(target, "unconscious");
  const options: HurtOptions | undefined =
    typeof optionsOrType === "string"
      ? { damageType: optionsOrType, ignoreDr: ENERGY_DAMAGE_TYPES.has(optionsOrType) }
      : optionsOrType;
  const damageType = options?.damageType;
  const energyRes = resolveEnergyDamageWithEffects(target, amount, damageType);
  const { adjusted, note, absorbedByProtection, dischargedProtectionLabels } = energyRes;
  for (const label of dischargedProtectionLabels) {
    log(state, {
      type: "condition-end",
      targetId: target.id,
      message: `${label} em ${target.name} foi descarregada após absorver o limite máximo.`,
    });
  }
  if (note && adjusted === 0 && amount > 0) {
    log(state, {
      type: "info",
      targetId: target.id,
      message: absorbedByProtection > 0
        ? `${target.name}: ${note} (0 de dano).`
        : `${target.name} é ${note} (0 de dano).`,
    });
    return 0;
  }
  const effectiveOpts: DamageOptions | undefined =
    damageType && ENERGY_DAMAGE_TYPES.has(damageType)
      ? { ...options, ignoreDr: true }
      : options;

  const activeEffectsBefore = [...(target.activeEffects ?? [])];
  const bestDrBefore = resolveHighestApplicableDr(target, effectiveOpts);

  // Escudo no Outro (SRD 3.5): divide dano de PV após proteção/resistência/RD do protegido,
  // apenas enquanto conjurador estiver vivo e dentro do alcance Curto.
  let shieldOtherCaster: Combatant | undefined;
  let shieldOtherEff: ActiveEffect | undefined;
  if (!options?.skipShieldOther && adjusted > 0) {
    shieldOtherEff = (target.activeEffects ?? []).find((e) => Boolean(e.shieldOtherLink));
    if (shieldOtherEff?.shieldOtherLink) {
      const link = shieldOtherEff.shieldOtherLink;
      const caster = state.combatants.find((c) => c.id === link.casterId);
      const valid =
        caster &&
        !hasCondition(caster, "dead") &&
        caster.hp > -10 &&
        combatDistanceFeet(state, caster, target) <= link.maxRangeFeet;
      if (valid) {
        shieldOtherCaster = caster;
      } else {
        target.activeEffects = (target.activeEffects ?? []).filter((e) => e.id !== shieldOtherEff!.id);
        syncLegacyCombatantBuffFields(target);
        log(state, {
          type: "condition-end",
          targetId: target.id,
          message: `${shieldOtherEff.label ?? "Escudo no Outro"} em ${target.name} encerrou (conjurador morto ou fora do alcance Curto).`,
        });
        shieldOtherEff = undefined;
      }
    }
  }

  let dealt: number;
  if (shieldOtherCaster && shieldOtherEff) {
    const drAmt = bestDrBefore?.amount ?? 0;
    const prevented = Math.min(Math.max(0, adjusted), drAmt);
    if (bestDrBefore?.effectId && prevented > 0) {
      const drOutcome = consumeActiveEffectDrAbsorption(target, bestDrBefore.effectId, prevented);
      if (drOutcome.dischargedLabel) {
        log(state, {
          type: "condition-end",
          targetId: target.id,
          message: `${drOutcome.dischargedLabel} em ${target.name} foi descarregada após absorver o limite máximo.`,
        });
      }
    }
    const afterDr = Math.max(0, adjusted - drAmt);
    const { wardedTakes, casterTakes } = splitShieldOtherDamage(afterDr);
    dealt = applyDamage(target, wardedTakes, { ignoreDr: true });
    if (casterTakes > 0) {
      const casterDealt = hurt(state, shieldOtherCaster, casterTakes, {
        ignoreDr: true,
        skipShieldOther: true,
      });
      log(state, {
        type: "damage",
        actorId: target.id,
        targetId: shieldOtherCaster.id,
        dealt: casterDealt,
        total: casterTakes,
        message: `Escudo no Outro transfere ${casterDealt} de dano de ${target.name} para ${shieldOtherCaster.name} (${listedHp(shieldOtherCaster)}).`,
      });
      if (hasCondition(shieldOtherCaster, "dead") || shieldOtherCaster.hp <= -10) {
        reconcileShieldOtherLinks(state, (ev) => log(state, ev));
      }
    }
  } else {
    dealt = applyDamage(target, adjusted, effectiveOpts);
    if (
      bestDrBefore?.effectId &&
      !(target.activeEffects ?? []).some((e) => e.id === bestDrBefore.effectId)
    ) {
      const discharged = activeEffectsBefore.find((e) => e.id === bestDrBefore.effectId);
      log(state, {
        type: "condition-end",
        targetId: target.id,
        message: `${discharged?.label ?? "Pele Rochosa"} em ${target.name} foi descarregada após absorver o limite máximo.`,
      });
    }
  }

  noteRegenSuppression(state, target, damageType, dealt);
  if (usesSrdSleepWake(state) && dealt > 0 && awakenMagicalSleep(target)) {
    log(state, { type: "condition-end", targetId: target.id, message: `${target.name} desperta ao sofrer dano.` });
  }
  if (hasCondition(target, "dead")) {
    revertTransformationIfDead(state, target);
    revertSizeGrowthEffectsOnCombatant(state, target, activeEffectsBefore);
    reconcileShieldOtherLinks(state, (ev) => log(state, ev));
    const freed = releaseEngulfedBy(state, target.id);
    for (const unit of freed) {
      log(state, {
        type: "condition-end",
        targetId: unit.id,
        message: `${unit.name} se liberta após a queda de ${target.name}.`,
      });
    }
  }
  if (target.pendingSpellCast) {
    if (hasCondition(target, "dead") || !canAct(target)) {
      cancelPendingSpellCast(state, target, "incapacitado ao sofrer dano");
    } else if (dealt > 0) {
      target.pendingSpellCast.pendingDamageChecks = [
        ...(target.pendingSpellCast.pendingDamageChecks ?? []),
        dealt,
      ];
    }
  }
  noteDown(state, target, hpBefore);
  noteNonlethalTransitions(state, target, wasStaggered, wasUnconscious);
  return dealt;
}

/**
 * Passe único de aplicação de dano para **Coluna de Chamas (`flame-strike`)** (SRD 3.5):
 * - Divide o total pós-Reflexos/Evasão em `fireDamage` + `divineDamage` (sem re-rolagem).
 * - Aplica imunidade / Proteção contra Energia / Resistir a Energia / vulnerabilidade a fogo
 *   EXCLUSIVAMENTE sobre a parcela de fogo; a parcela divina permanece 100% intacta.
 * - Aplica o total combinado (`fireAdjusted + divineDamage`) em UM ÚNICO passe de `Escudo no Outro`
 *   e `applyDamage` (evitando duplo arredondamento e logs duplicados).
 * - Suprime regeneração vulnerável a fogo SOMENTE quando `fireAdjusted > 0` e dano real foi sofrido.
 */
function hurtFlameStrikeSplit(
  state: CombatState,
  target: Combatant,
  postSaveAmount: number,
): { dealt: number; fireFinal: number; divineFinal: number } {
  const hpBefore = target.hp;
  const wasStaggered = hasCondition(target, "staggered");
  const wasUnconscious = hasCondition(target, "unconscious");
  const split = splitFlameStrikeDamage(postSaveAmount);
  const fireRes = resolveEnergyDamageWithEffects(target, split.fireDamage, "fire");
  const {
    adjusted: fireAdjusted,
    note: fireNote,
    absorbedByProtection,
    dischargedProtectionLabels,
  } = fireRes;
  for (const label of dischargedProtectionLabels) {
    log(state, {
      type: "condition-end",
      targetId: target.id,
      message: `${label} em ${target.name} foi descarregada após absorver o limite máximo.`,
    });
  }
  if (fireNote && fireAdjusted === 0 && split.fireDamage > 0) {
    log(state, {
      type: "info",
      targetId: target.id,
      message:
        absorbedByProtection > 0
          ? `${target.name}: ${fireNote} na parcela de fogo (parcela divina intacta).`
          : `${target.name} é ${fireNote} na parcela de fogo (parcela divina intacta).`,
    });
  }

  const combined = fireAdjusted + split.divineDamage;
  if (combined <= 0) {
    return { dealt: 0, fireFinal: 0, divineFinal: 0 };
  }

  const activeEffectsBefore = [...(target.activeEffects ?? [])];
  let shieldOtherCaster: Combatant | undefined;
  let shieldOtherEff: ActiveEffect | undefined;
  shieldOtherEff = (target.activeEffects ?? []).find((e) => Boolean(e.shieldOtherLink));
  if (shieldOtherEff?.shieldOtherLink) {
    const link = shieldOtherEff.shieldOtherLink;
    const caster = state.combatants.find((c) => c.id === link.casterId);
    const valid =
      caster &&
      !hasCondition(caster, "dead") &&
      caster.hp > -10 &&
      combatDistanceFeet(state, caster, target) <= link.maxRangeFeet;
    if (valid) {
      shieldOtherCaster = caster;
    } else {
      target.activeEffects = (target.activeEffects ?? []).filter((e) => e.id !== shieldOtherEff!.id);
      syncLegacyCombatantBuffFields(target);
      log(state, {
        type: "condition-end",
        targetId: target.id,
        message: `${shieldOtherEff.label ?? "Escudo no Outro"} em ${target.name} encerrou (conjurador morto ou fora do alcance Curto).`,
      });
      shieldOtherEff = undefined;
    }
  }

  let dealt: number;
  if (shieldOtherCaster && shieldOtherEff) {
    const { wardedTakes, casterTakes } = splitShieldOtherDamage(combined);
    dealt = applyDamage(target, wardedTakes, { ignoreDr: true });
    if (casterTakes > 0) {
      const casterDealt = hurt(state, shieldOtherCaster, casterTakes, {
        ignoreDr: true,
        skipShieldOther: true,
      });
      log(state, {
        type: "damage",
        actorId: target.id,
        targetId: shieldOtherCaster.id,
        dealt: casterDealt,
        total: casterTakes,
        message: `Escudo no Outro transfere ${casterDealt} de dano de ${target.name} para ${shieldOtherCaster.name} (${listedHp(shieldOtherCaster)}).`,
      });
      if (hasCondition(shieldOtherCaster, "dead") || shieldOtherCaster.hp <= -10) {
        reconcileShieldOtherLinks(state, (ev) => log(state, ev));
      }
    }
  } else {
    dealt = applyDamage(target, combined, { ignoreDr: true });
  }

  if (fireAdjusted > 0 && dealt > 0) {
    noteRegenSuppression(state, target, "fire", Math.min(dealt, fireAdjusted));
  }
  if (usesSrdSleepWake(state) && dealt > 0 && awakenMagicalSleep(target)) {
    log(state, { type: "condition-end", targetId: target.id, message: `${target.name} desperta ao sofrer dano.` });
  }
  if (hasCondition(target, "dead")) {
    revertTransformationIfDead(state, target);
    revertSizeGrowthEffectsOnCombatant(state, target, activeEffectsBefore);
    reconcileShieldOtherLinks(state, (ev) => log(state, ev));
    const freed = releaseEngulfedBy(state, target.id);
    for (const unit of freed) {
      log(state, {
        type: "condition-end",
        targetId: unit.id,
        message: `${unit.name} se liberta após a queda de ${target.name}.`,
      });
    }
  }
  if (target.pendingSpellCast) {
    if (hasCondition(target, "dead") || !canAct(target)) {
      cancelPendingSpellCast(state, target, "incapacitado ao sofrer dano");
    } else if (dealt > 0) {
      target.pendingSpellCast.pendingDamageChecks = [
        ...(target.pendingSpellCast.pendingDamageChecks ?? []),
        dealt,
      ];
    }
  }
  noteDown(state, target, hpBefore);
  noteNonlethalTransitions(state, target, wasStaggered, wasUnconscious);
  return { dealt, fireFinal: fireAdjusted, divineFinal: split.divineDamage };
}

function hurtNonlethal(
  state: CombatState,
  target: Combatant,
  amount: number,
  options?: DamageOptions,
): { dealt: number; immune: boolean } {
  const wasStaggered = hasCondition(target, "staggered");
  const wasUnconscious = hasCondition(target, "unconscious");
  const res = applyNonlethalDamage(target, amount, options);
  if (res.immune) {
    return res;
  }
  if (usesSrdSleepWake(state) && res.dealt > 0 && awakenMagicalSleep(target)) {
    log(state, { type: "condition-end", targetId: target.id, message: `${target.name} desperta ao sofrer dano não letal.` });
  }
  noteNonlethalTransitions(state, target, wasStaggered, wasUnconscious);
  return res;
}

function alreadyTookMovementAoo(reactor: Combatant, moverId: string): boolean {
  return reactor.aooMovementFrom?.includes(moverId) ?? false;
}

function markMovementAoo(reactor: Combatant, moverId: string): void {
  if (!reactor.aooMovementFrom) reactor.aooMovementFrom = [];
  if (!reactor.aooMovementFrom.includes(moverId)) reactor.aooMovementFrom.push(moverId);
}

function listAooReactors(
  state: CombatState,
  mover: Combatant,
  from: Position,
  movement: boolean,
  fromElevationFeet?: number,
): Combatant[] {
  const moverElev = fromElevationFeet ?? combatantElevationFeet(state.map, mover);
  const hasFogZone = Boolean(
    state.zones?.some((z) => z.expiresRound >= state.round && z.obscuresVision),
  );
  const moverHasEffects = Boolean(mover.activeEffects?.length);
  return state.combatants.filter(
    (enemy) =>
      enemy.team !== mover.team &&
      canMakeAoo(enemy, state) &&
      !attackingWhileUnseen(state, mover, enemy) &&
      ((!hasFogZone && !moverHasEffects && !hasCondition(enemy, "blinded")) ||
        computeP2SpellConcealment(state, enemy, mover, {
          attackerHasBlindsight: hasBlindsightOnTarget(state, enemy, mover),
          enforceInvisibility: activeActionOptions?.enforceAdjudicatedInvisibility !== false,
        }).percent < 50) &&
      (!movement || !alreadyTookMovementAoo(enemy, mover.id)) &&
      isCombatThreatenedBy(
        state,
        from,
        mover.size,
        enemy.position,
        enemy.size,
        effectiveThreatReachFeet(enemy),
        moverElev,
        combatantElevationFeet(state.map, enemy),
        {targetId:mover.id,attackerId:enemy.id},
      ),
  );
}

function resolveOneAoo(
  state: CombatState,
  reactor: Combatant,
  mover: Combatant,
  rng: Rng,
  reason: string,
  essenceResume?: { pending: import("../types").PendingAoo; mode: AooMode },
): boolean {
  const glaive = reactor.eldritchGlaiveActive;
  const useGlaiveAoo =
    Boolean(glaive) && combatDistanceFeet(state, reactor, mover) <= (glaive?.reachFeet ?? 0);
  const attack = useGlaiveAoo ? undefined : meleeAttack(reactor, state);
  if (!useGlaiveAoo && !attack) return false;
  const max = aooMax(reactor);
  const used = max - reactor.aooRemaining + 1;
  reactor.aooRemaining -= 1;
  log(state, {
    type: "aoo",
    actorId: reactor.id,
    targetId: mover.id,
    message: aooText({
      reactor: reactor.name,
      mover: mover.name,
      reason,
      used,
      max,
      combatReflexes: reactor.feats.includes("combat-reflexes"),
    }),
  });
  if (useGlaiveAoo && glaive) {
    return resolveSingleEldritchGlaiveStrike(state, reactor, mover, rng, warlockHooks(), {
      aoo: true,
      essenceId: glaive.essenceId,
      hellfire: glaive.hellfireOnAoo,
      payConCostNow: glaive.hellfireOnAoo,
      aooResume: essenceResume,
    });
  }
  resolveAttack(state, reactor, mover, attack!, rng, {
    aoo: true,
    movementAoo: reason === "saiu de quadrado ameaçado",
  });
  return false;
}

function logDeniedAoo(
  state: CombatState,
  mover: Combatant,
  from: Position,
  movement: boolean,
  fromElevationFeet?: number,
): void {
  const moverElev = fromElevationFeet ?? combatantElevationFeet(state.map, mover);
  for (const enemy of state.combatants) {
    if (isSwarmCreature(enemy)) continue;
    if (enemy.team === mover.team || (!meleeAttack(enemy, state) && !enemy.eldritchGlaiveActive)) continue;
    if (isGloballyGrappled(state, enemy.id)) continue;
    const mayConceal =
      hasCondition(enemy, "blinded") ||
      Boolean(mover.activeEffects?.length) ||
      Boolean(state.zones?.some((z) => z.expiresRound >= state.round && z.obscuresVision));
    if (
      mayConceal &&
      (attackingWhileUnseen(state, mover, enemy) ||
        computeP2SpellConcealment(state, enemy, mover, {
          attackerHasBlindsight: hasBlindsightOnTarget(state, enemy, mover),
          enforceInvisibility: activeActionOptions?.enforceAdjudicatedInvisibility !== false,
        }).percent >= 50)
    ) {
      continue;
    }
    if (
      !isCombatThreatenedBy(
        state,
        from,
        mover.size,
        enemy.position,
        enemy.size,
        effectiveThreatReachFeet(enemy),
        moverElev,
        combatantElevationFeet(state.map, enemy),
        {targetId:mover.id,attackerId:enemy.id},
      )
    ) {
      continue;
    }
    const max = aooMax(enemy);
    const used = Math.max(0, max - enemy.aooRemaining);
    const flat = enemy.flatFooted || hasCondition(enemy, "flat-footed");
    let reason: "spent" | "flat-footed" | "same-move" | null = null;
    if (enemy.aooRemaining <= 0) reason = "spent";
    else if (flat && !enemy.feats.includes("combat-reflexes")) reason = "flat-footed";
    else if (movement && alreadyTookMovementAoo(enemy, mover.id)) reason = "same-move";
    if (!reason) continue;
    if (!canAct(enemy) && reason !== "spent") continue;
    log(state, {
      type: "aoo-denied",
      actorId: enemy.id,
      targetId: mover.id,
      message: aooDeniedText({ reactor: enemy.name, reason, used: used || max, max }),
    });
  }
}

function provokeAoo(
  state: CombatState,
  mover: Combatant,
  from: Position,
  rng: Rng,
  reason: string,
  opts: {
    aooMode: AooMode;
    interrupted: CombatAction;
    remainingPath: Position[];
    remainingFlightPath?: Position3D[];
    fromElevationFeet?: number;
    remainingReactorIds?: string[];
    moveOpts: MoveOpts;
    movement?: boolean;
    onlyReactorId?: string;
    onlyLeaseReactorId?:string;
    initiatorHpBefore?: number;
    initiatorDamageBaseline?: {tempHp:number;nonlethal:number};
    /** Only the top-level caller may certify that its action suspends/resumes. */
    warlockEssencePauseAllowed?: true;
  },
): ProvokeResult {
  const movement = Boolean(opts.movement);
  const moverElev = opts.fromElevationFeet ?? combatantElevationFeet(state.map, mover);
  const wasProne = hasCondition(mover, "prone");
  if (!opts.remainingReactorIds && !opts.onlyReactorId && !opts.onlyLeaseReactorId) {
    logDeniedAoo(state, mover, from, movement, moverElev);
  }
  const reactors =
    opts.remainingReactorIds
      ?.map((id) => state.combatants.find((c) => c.id === id))
      .filter((c): c is Combatant => Boolean(c)) ??
    (opts.onlyReactorId
      ? state.combatants.filter(
          (c) =>
            c.id === opts.onlyReactorId &&
            c.team !== mover.team &&
            canMakeAoo(c, state) &&
            isCombatThreatenedBy(
              state,
              from,
              mover.size,
              c.position,
              c.size,
              effectiveThreatReachFeet(c),
              moverElev,
              combatantElevationFeet(state.map, c),
              {targetId:mover.id,attackerId:c.id},
            ),
        )
      : listAooReactors(state, mover, from, movement, moverElev).filter(c=>!opts.onlyLeaseReactorId||c.id===opts.onlyLeaseReactorId));

  for (let i = 0; i < reactors.length; i++) {
    const reactor = reactors[i];
    if (!canMakeAoo(reactor, state) || hideWardBlocksObserver(state, reactor.id, mover.id)) continue;
    if (movement && alreadyTookMovementAoo(reactor, mover.id)) continue;
    const promptParty =
      opts.aooMode === "prompt" &&
      (activeActionOptions?.shouldPromptAoo
        ? activeActionOptions.shouldPromptAoo(reactor)
        : reactor.team === "party" || Boolean(reactor.ownerId));
    if (promptParty) {
      if (movement) markMovementAoo(reactor, mover.id);
      state.pendingAoo = {
        reactorId: reactor.id,
        moverId: mover.id,
        from: { ...from },
        ...(opts.fromElevationFeet !== undefined ? { fromElevationFeet: opts.fromElevationFeet } : {}),
        reason,
        remainingPath: opts.remainingPath.map((p) => ({ ...p })),
        ...(opts.remainingFlightPath
          ? { remainingFlightPath: opts.remainingFlightPath.map((p) => ({ ...p })) }
          : {}),
        remainingReactorIds: reactors.slice(i + 1).map((c) => c.id),
        interrupted: structuredClone(opts.interrupted),
        moveOpts: { ...opts.moveOpts },
        ...(opts.warlockEssencePauseAllowed?{warlockEssencePauseAllowed:true as const}:{}),
        ...(opts.initiatorHpBefore !== undefined ? { initiatorHpBefore: opts.initiatorHpBefore } : {}),
        ...(opts.initiatorDamageBaseline?{initiatorDamageBaseline:{...opts.initiatorDamageBaseline}}:{}),
      };
      log(state, {
        type: "aoo-window",
        actorId: reactor.id,
        targetId: mover.id,
        message: `${reactor.name} pode fazer ataque de oportunidade contra ${mover.name} (${reason}).`,
      });
      return "paused";
    }
    if (movement) markMovementAoo(reactor, mover.id);
    const resumableEssence = opts.warlockEssencePauseAllowed === true || (movement && ["move","withdraw","charge","fly"].includes(opts.interrupted.type))
      ? {
        mode: opts.aooMode,
        pending: {
          reactorId: reactor.id, moverId: mover.id, from: { ...from },
          ...(opts.fromElevationFeet !== undefined ? {fromElevationFeet: opts.fromElevationFeet} : {}),
          reason, remainingPath: opts.remainingPath.map(p => ({...p})),
          ...(opts.remainingFlightPath ? {remainingFlightPath: opts.remainingFlightPath.map(p=>({...p}))} : {}),
          remainingReactorIds: reactors.slice(i+1).map(c=>c.id),
          interrupted: structuredClone(opts.interrupted), moveOpts:{ ...opts.moveOpts },
          ...(opts.warlockEssencePauseAllowed?{warlockEssencePauseAllowed:true as const}:{}),
          ...(opts.initiatorHpBefore !== undefined ? {initiatorHpBefore:opts.initiatorHpBefore} : {}),
          ...(opts.initiatorDamageBaseline?{initiatorDamageBaseline:{...opts.initiatorDamageBaseline}}:{}),
        }
      } : undefined;
    if (resolveOneAoo(state, reactor, mover, rng, reason, resumableEssence)) {
      // The pending roll owns the private continuation. No second reaction window while waiting.
      state.pendingAoo = undefined;
      return "paused";
    }
    if (!canAct(mover) && mover.hp <= 0) return "stopped";
    if (state.status !== "active") return "stopped";
    if (!wasProne && hasCondition(mover, "prone")) return "prone";
  }
  return "ok";
}

/** Canonical ally check shared by the attack bonus and the visual preview. */
function qualifyingFlankingAlly(
  state: CombatState,
  actor: Combatant,
  from: Position,
  target: Combatant,
  ally: Combatant,
  fromElevationFeet?: number,
): boolean {
  if (isGloballyGrappled(state, actor.id)) return false;
  if (isSwarmCreature(actor)) return false;
  if (isImmuneToFlanking(target, actor).immune) return false;
  return ally.team === actor.team &&
    ally.id !== actor.id &&
    canAct(ally) &&
    canThreaten(ally, state) &&
    isCombatFlanking(
      state, from, actor.size, effectiveThreatReachFeet(actor),
      ally.position, ally.size, effectiveThreatReachFeet(ally),
      target.position, target.size,
      {
        attackerElevationFeet: fromElevationFeet ?? combatantElevationFeet(state.map, actor),
        allyElevationFeet: combatantElevationFeet(state.map, ally),
        targetElevationFeet: combatantElevationFeet(state.map, target),
      },
    );
}

export function wouldFlank(
  state: CombatState,
  actor: Combatant,
  from: Position,
  target: Combatant,
  fromElevationFeet?: number,
): boolean {
  return state.combatants.some(ally =>
    qualifyingFlankingAlly(state, actor, from, target, ally, fromElevationFeet));
}

/** Preview at rest: demonstrate an actually eligible melee attacker and its
 * visible threatening ally. Do not use action economy (whose turn it is).
 * Every witness must be in the viewer's allowlist before evaluating geometry. */
export function getVisibleFlankingHints(
  state: CombatState,
  visibleIds?: ReadonlySet<string>,
): import("../types").FlankingHint[] {
  if (state.status !== "active" || !state.map || !Array.isArray(state.combatants)) return [];
  // A visual preview must fail closed for legacy/dry-run partial DTOs. Do not
  // interpret missing attacks/conditions/footprints as an eligible combatant.
  const visible = state.combatants.filter(c =>
    (!visibleIds || visibleIds.has(c.id)) && Array.isArray(c.conditions) &&
    Number.isFinite(c.hp) && c.position && Number.isFinite(c.position.x) &&
    Number.isFinite(c.position.y) && typeof c.size === "string" &&
    !hasCondition(c, "dead") && c.hp > -10);
  const threats = visible.filter(c => Array.isArray(c.attacks) &&
    Number.isFinite(c.reachFeet) && canAct(c) && canThreaten(c, state));
  const hints: import("../types").FlankingHint[] = [];
  for (const target of visible) {
    if (target.kind === "monster" && target.hp <= 0) continue;
    for (const attacker of threats) {
      if (attacker.team === target.team || attacker.id === target.id) continue;
      for (const ally of threats) {
        if (qualifyingFlankingAlly(state, attacker, attacker.position, target, ally)) {
          // Either attacker could qualify differently (e.g. improved uncanny dodge).
          hints.push({ targetId: target.id, attackerId: attacker.id, allyId: ally.id });
        }
      }
    }
  }
  return hints;
}

function flankingBonus(state: CombatState, attacker: Combatant, target: Combatant): number {
  return wouldFlank(state, attacker, attacker.position, target) ? 2 : 0;
}

function nextHoldId(state: CombatState): string {
  const seq = state.nextHoldSeq ?? (state.holds?.length ?? 0) + 1;
  state.nextHoldSeq = seq + 1;
  return `hold-${seq}`;
}

function usesVersionedTransformedAbilities(state: CombatState, actor: Combatant): boolean {
  return (
    state.transformationAbilityVersion === "srd-ex-trigger-v1" ||
    actor.activeTransformation?.formId === "war-troll" ||
    actor.activeTransformation?.sourceKind === "draconic-polymorph"
  ) &&
    actor.activeTransformation?.extraordinaryAbilityVersion === "srd-ex-trigger-v1" &&
    !actor.companionMeta;
}

function shouldPromptVersionedNaturalOpposedInitiator(state: CombatState, attacker: Combatant, defender: Combatant): boolean {
  return usesVersionedTransformedAbilities(state, attacker) &&
    Boolean(state.interactiveRolls?.enabled) &&
    !activeActionOptions?.aiAuto &&
    shouldPromptInteractiveRollForCombatant(state, attacker) &&
    resolveRollControllerForCombatant(defender, state.interactiveRolls!) === "ai";
}

function effectiveTransformedTriggerSpec(state: CombatState, actor: Combatant, spec: AbilitySpec): AbilitySpec {
  if (!usesVersionedTransformedAbilities(state, actor)) return spec;
  return resolveTransformedAbilitySpecAtTrigger(spec, actor).resolvedSpec;
}

function applyConstrictDamage(
  state: CombatState,
  grappler: Combatant,
  target: Combatant,
  constrict: AbilitySpec,
  rng: Rng,
): void {
  constrict = effectiveTransformedTriggerSpec(state, grappler, constrict);
  const expr = constrict.effect.damage;
  if (!expr || target.hp <= 0 || hasCondition(target, "dead")) return;
  const parsed = parseDice(expr);
  const rolled = rollDice(rng, expr);
  const dice = diceFromRolls(parsed.sides, rolled.rolls);
  const total = Math.max(1, rolled.total);
  const bonus = total - sumDice(dice);
  const constrictDamageOpts: DamageOptions = {
    damageType: "bludgeoning",
    magical: hasMagicNaturalAttacks(grappler),
  };
  const dealt = hurt(state, target, total, constrictDamageOpts);
  const drLabel = appliedDrLabel(target, total, dealt, constrictDamageOpts);
  log(state, {
    type: "constrict",
    actorId: grappler.id,
    targetId: target.id,
    sourceAbilityId: constrict.id,
    dice,
    bonus,
    total,
    dealt,
    ...(drLabel ? { drLabel } : {}),
    message: `${grappler.name} aplica ${constrict.name} em ${target.name}: ${damageText({
      name: target.name,
      amount: total,
      dealt,
      drLabel,
      source: constrict.name.toLowerCase(),
      hp: listedHp(target),
    })}`,
  });

  if (constrict.effect.extraDamage && target.hp > -10 && !hasCondition(target, "dead")) {
    const extra = constrict.effect.extraDamage;
    const extraParsed = parseDice(extra.dice);
    const extraRolled = rollDice(rng, extra.dice);
    const extraDice = diceFromRolls(extraParsed.sides, extraRolled.rolls);
    const extraAmount = Math.max(1, extraRolled.total);
    const extraDealt = hurt(state, target, extraAmount, { ignoreDr: true });
    log(state, {
      type: "damage",
      actorId: grappler.id,
      targetId: target.id,
      sourceAbilityId: constrict.id,
      dice: extraDice,
      bonus: extraAmount - sumDice(extraDice),
      total: extraAmount,
      dealt: extraDealt,
      message: damageText({
        name: target.name,
        amount: extraAmount,
        source: extra.label ?? extra.type,
        hp: listedHp(target),
      }),
    });
  }
}

function tryPostHitGrabOrAdhesive(
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rng: Rng,
  grabIntent?: GrappleIntent,
): void {
  if (!isTacticsV2(state) || grabIntent === "off") return;
  if (target.hp <= 0 || isOutOfFight(target) || isOutOfFight(attacker)) return;
  if (isGrapplingWith(state, attacker.id, target.id)) return;
  // MVP: não empilhar múltiplos agarradores na mesma vítima antes de testes de grupo.
  if (holdsOnTarget(state, target.id).length > 0) return;

  if (!hasCombatantLineOfSight(state, attacker, target)) return;
  if (isCombatantAirborne(state.map, attacker) || isCombatantAirborne(state.map, target)) {
    return;
  }
  if (
    hasTerrain(state.map) &&
    (combatantElevationFeet(state.map, attacker) !== combatantElevationFeet(state.map, target) ||
      !footprintSupported(state.map, attacker.position, target.size))
  ) {
    return;
  }

  // 1. Adesivo (ex.: Mímico) — prende automaticamente ao acertar pancada.
  const adhesive = findAdhesiveAbility(attacker, attack.id, target);
  if (adhesive) {
    if (isGloballyGrappled(state, attacker.id) || holdsByGrappler(state, attacker.id).length > 0) {
      return;
    }
    if (!hasLegalExitForPair(state, target.id, attacker.position, target.position)) return;
    const hold: Hold = {
      id: nextHoldId(state),
      grapplerId: attacker.id,
      targetId: target.id,
      mode: "adhesive",
      sourceAbilityId: adhesive.id,
      memberId: attack.slotId ?? attack.id,
      initiatingAttackId: attack.id,
      anchor: { ...attacker.position },
      escapeSquare: { ...target.position },
      roundStarted: state.round,
    };
    state.holds = [...(state.holds ?? []), hold];
    target.position = { ...attacker.position };
    syncGrappledConditions(state);
    const dc = adhesive.effect.escapeDc ?? 16;
    log(state, {
      type: "grapple-hold",
      actorId: attacker.id,
      targetId: target.id,
      holdId: hold.id,
      sourceAbilityId: adhesive.id,
      dc,
      message: `${target.name} fica preso ao adesivo de ${attacker.name} (Força CD ${dc} para se desprender).`,
    });
    return;
  }

  // 2. Improved Grab (Agarrar Melhorado) — teste oposto grátis sem toque e sem AoO.
  const grabSpec = findImprovedGrabAbility(attacker, attack.id, target);
  if (!grabSpec) return;

  const slotKey = attack.slotId ?? attack.id;
  if (isMemberOccupied(state, attacker.id, slotKey)) return;

  const wantsMember =
    grabIntent === "member" &&
    Boolean(grabSpec.effect.memberHoldAllowed) &&
    Boolean(attack.slotId) &&
    !isGloballyGrappled(state, attacker.id);
  const mode: Hold["mode"] = wantsMember ? "member" : "normal";

  // New natural-maneuver continuations reserve target/member while unresolved.
  // A full attack may hit multiple times before P3 settles; never queue two holds
  // for the same victim or a second whole-body grapple for the same initiator.
  if (usesVersionedTransformedAbilities(state, attacker) && state.interactiveRolls?.enabled &&
      state.interactiveRolls.pending.some(req => {
        if (req.status !== "pending") return false;
        const cont = req.continuation;
        if (cont.kind === "opposed-improved-grab-defend") {
          return cont.targetId === target.id ||
            (cont.attackerId === attacker.id && (cont.mode === "normal" || mode === "normal" || cont.slotKey === slotKey));
        }
        if ((cont.kind === "opposed-dual-human-initiator" || cont.kind === "opposed-dual-human-responder") &&
            cont.maneuverKind === "improved-grab") {
          return cont.defenderId === target.id ||
            (cont.attackerId === attacker.id && (cont.mode === "normal" || mode === "normal" || cont.slotKey === slotKey));
        }
        return false;
      })) return;

  if (mode === "normal" && (isGloballyGrappled(state, attacker.id) || holdsByGrappler(state, attacker.id).length > 0)) {
    return;
  }
  if (!hasLegalExitForPair(state, target.id, attacker.position, target.position)) return;

  const memberPenalty = mode === "member" ? (grabSpec.effect.memberHoldPenalty ?? -20) : 0;
  const actorBonus = grappleModifier(attacker, { memberPenalty });
  const targetBonus = grappleModifier(target);
  if (
    state.interactiveRolls?.enabled &&
    !hasFreedomOfMovement(target) &&
    !activeActionOptions?.bypassInteractivePrompt &&
    (isDualHumanOpposed(state, attacker, target) || shouldPromptVersionedNaturalOpposedInitiator(state, attacker, target))
  ) {
    enqueuePendingRoll(state.interactiveRolls, {
      kind: "opposed",
      subkind: "grapple",
      actor: attacker,
      dieSides: 20,
      bonus: actorBonus,
      modifiers: [{ label: "Agarrar", value: actorBonus }],
      dcVisibility: "hidden",
      sourceActorId: target.id,
      sourceActorName: target.name,
      sourceRef: grabSpec.id,
      title: `Agarrar Melhorado — Prender ${target.name}!`,
      narrative: `${attacker.name} acertou ${attack.name}! Role seu teste oposto de Agarrar contra ${target.name}.`,
      tooltip: shouldPromptVersionedNaturalOpposedInitiator(state, attacker, target)
        ? "Agarrar: você rola; o defensor automático rola depois, na mesma resolução."
        : "Teste oposto de Agarrar (SRD 3.5): ambos os jogadores rolam seus dados separadamente.",
      nowMs: activeActionOptions?.nowMs,
      continuation: {
        kind: "opposed-dual-human-initiator",
        maneuverKind: "improved-grab",
        ...(shouldPromptVersionedNaturalOpposedInitiator(state, attacker, target) ? {autoResolveDefender:true as const} : {}),
        opposedCheckKind: "grapple",
        attackerId: attacker.id,
        defenderId: target.id,
        attackerBonus: actorBonus,
        defenderBonus: targetBonus,
        attackerSkillLabel: "Agarrar",
        defenderSkillLabel: "Agarrar",
        defenderModifiers: [{ label: "Agarrar", value: targetBonus }],
        grabSpecId: grabSpec.id,
        attackId: attack.id,
        attackName: attack.name,
        slotKey,
        mode,
        memberPenalty,
      },
    });
    return;
  }
  if (
    state.interactiveRolls?.enabled &&
    shouldPromptInteractiveRollForCombatant(state, target) &&
    !hasFreedomOfMovement(target) &&
    !activeActionOptions?.bypassInteractivePrompt
  ) {
    enqueuePendingRoll(state.interactiveRolls, {
      kind: "opposed",
      subkind: "grapple",
      actor: target,
      dieSides: 20,
      bonus: targetBonus,
      modifiers: [{ label: "Agarrar", value: targetBonus }],
      dcVisibility: "hidden",
      sourceActorId: attacker.id,
      sourceActorName: attacker.name,
      sourceRef: grabSpec.id,
      title: "Agarrar — Resistir ao agarrão!",
      narrative: `${attacker.name} tenta prender ${target.name} com ${attack.name}! Role seu teste oposto de Agarrar.`,
      tooltip: "Teste oposto de Agarrar (SRD 3.5): 1d20 + bônus de Agarrar contra o agarrador. Empate favorece maior modificador.",
      nowMs: activeActionOptions?.nowMs,
      continuation: {
        kind: "opposed-improved-grab-defend",
        attackerId: attacker.id,
        targetId: target.id,
        grabSpecId: grabSpec.id,
        attackId: attack.id,
        attackName: attack.name,
        slotKey,
        mode,
        memberPenalty,
        attackerBonus: actorBonus,
        targetBonus,
      },
    });
    return;
  }
  const check = resolveOpposedCheck(rng, "grapple", actorBonus, targetBonus);
  const summary = formatOpposedCheck({
    actorName: attacker.name,
    targetName: target.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });

  if (check.winner === "actor") {
    const hold: Hold = {
      id: nextHoldId(state),
      grapplerId: attacker.id,
      targetId: target.id,
      mode,
      sourceAbilityId: grabSpec.id,
      memberId: slotKey,
      initiatingAttackId: attack.id,
      anchor: { ...attacker.position },
      escapeSquare: { ...target.position },
      roundStarted: state.round,
    };
    state.holds = [...(state.holds ?? []), hold];
    target.position = { ...attacker.position };
    syncGrappledConditions(state);
    const modeNote = mode === "member" ? " (mantido com o membro, −20)" : "";
    log(state, {
      type: "grapple-hold",
      actorId: attacker.id,
      targetId: target.id,
      holdId: hold.id,
      sourceAbilityId: grabSpec.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${attack.name} prendeu ${target.name} (${check.actorTotal} × ${check.targetTotal})${modeNote}. ${summary}.`,
    });
    const constrict = findConstrictAbility(attacker);
    if (constrict) {
      applyConstrictDamage(state, attacker, target, constrict, rng);
    }
  } else {
    log(state, {
      type: "grapple-fail",
      actorId: attacker.id,
      targetId: target.id,
      sourceAbilityId: grabSpec.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${attacker.name} tenta prender ${target.name}, mas falha (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
    });
  }
}

function tryPostHitSaveEffect(
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rng: Rng,
): void {
  if (!isChecksV3(state)) return;
  if (target.hp <= 0 || isOutOfFight(target) || isOutOfFight(attacker)) return;
  const specs = (attacker.abilitiesSpec ?? []).filter(
    (spec) =>
      spec.trigger === "on-hit" &&
      spec.effect.kind === "save-effect" &&
      (!spec.attackIds || spec.attackIds.includes(attack.id)),
  );
  for (const rawSpec of specs) {
    if (target.hp <= 0 || isOutOfFight(target)) break;
    const spec = effectiveTransformedTriggerSpec(state, attacker, rawSpec);
    const save = spec.effect.save;
    const dc = spec.effect.saveDc;
    if (!save || typeof dc !== "number") continue;
    const onFail = spec.effect.onFail;
    const descriptor =
      onFail?.condition === "paralyzed"
        ? ("paralysis" as const)
        : onFail?.condition === "shaken" ||
            onFail?.condition === "frightened" ||
            onFail?.condition === "panicked"
          ? ("fear" as const)
          : undefined;
    const saveCtx: SaveContext = {
      source: "ability",
      descriptor,
      sourceLabel: `${attacker.name} · ${spec.name}`,
      immuneCreatureTypes: onFail?.immuneCreatureTypes,
      immuneRaces: onFail?.immuneRaces,
      magicCircleEvilBonus: magicCircleEvilBonus(state, target, attacker),
    };
    const immCheck = immunityReasonForSave(target, saveCtx);
    if (
      !immCheck &&
      state.interactiveRolls?.enabled &&
      shouldPromptInteractiveRollForCombatant(state, target)
    ) {
      const bd = effectiveSaveBreakdown(target, save, saveCtx);
      const banner = saveBannerText(save, spec.name, "ability");
      enqueuePendingRoll(state.interactiveRolls, {
        kind: "save",
        subkind: save,
        actor: target,
        dieSides: 20,
        bonus: bd.total,
        modifiers: bd.modifiers,
        dc,
        saveType: save,
        sourceActorId: attacker.id,
        sourceActorName: attacker.name,
        sourceRef: spec.id,
        title: banner.title,
        narrative: `${attacker.name} acertou ${spec.name}! ${banner.narrative}`,
        tooltip: banner.tooltip,
        nowMs: activeActionOptions?.nowMs,
        continuation: {
          kind: "monster-on-hit-save",
          casterId: attacker.id,
          targetId: target.id,
          abilityId: spec.id,
          abilityName: spec.name,
          saveType: save,
          dc,
          descriptor,
          immuneCreatureTypes: onFail?.immuneCreatureTypes,
          immuneRaces: onFail?.immuneRaces,
          onFailCondition: onFail?.condition,
          onFailDurationDice: onFail?.durationDice,
          onFailDamage: onFail?.damage,
          rulesVersion: effectiveRulesVersion(state),
        },
      });
      continue;
    }
    const res = resolveSavingThrow(
      rng,
      target,
      save,
      dc,
      saveCtx,
      {
        actorId: attacker.id,
        naturalAuto: true,
        rulesVersion: effectiveRulesVersion(state),
        dynamic: true,
      },
    );
    const label = SAVE_LABEL[save];
    if (res.immune) {
      log(state, {
        type: "save",
        actorId: attacker.id,
        targetId: target.id,
        sourceAbilityId: spec.id,
        saveType: save,
        dc,
        check: res.outcome,
        message: `${target.name} é imune a ${spec.name} de ${attacker.name} (${res.immuneReason}).`,
      });
      continue;
    }
    const natNote =
      res.natural === 20
        ? " (20 natural)"
        : res.natural === 1
          ? " (1 natural)"
          : "";
    log(state, {
      type: "save",
      actorId: attacker.id,
      targetId: target.id,
      sourceAbilityId: spec.id,
      saveType: save,
      dice: res.outcome.dice,
      bonus: res.bonus,
      dc,
      total: res.total,
      modifiers: res.modifiers,
      natural: res.natural,
      check: res.outcome,
      message: res.passed
        ? `${target.name} resiste a ${spec.name} (${label} ${res.total} contra CD ${dc})${natNote}.`
        : `${target.name} falha contra ${spec.name} (${label} ${res.total} contra CD ${dc})${natNote}.`,
    });
    if (!res.passed && onFail) {
      if (onFail.condition) {
        let durationRounds: number | null = null;
        if (onFail.durationDice) {
          durationRounds = Math.max(1, rollDice(rng, onFail.durationDice).total);
        }
        if (onFail.condition === "dazed" && durationRounds === 1) {
          const baseDazeEffect: ActiveEffect = {
            id: `eff-${spec.id}-${state.round}-${state.log.length}`,
            effectSpecId: spec.id,
            rulesVersion: effectiveRulesVersion(state),
            sourceActorId: attacker.id,
            appliedRound: state.round,
            durationKind: "rounds",
            durationRounds: 1,
            remainingRounds: 1,
            durationSeconds: 6,
            remainingSeconds: 6,
            conditions: ["dazed"],
            dc,
            label: spec.name,
          };
          const anchored = makeCasterAnchoredConditionEffect(
            state,
            target.id,
            baseDazeEffect,
            `onhit:${spec.id}:${state.round}:${state.log.length}`,
          );
          if (anchored) {
            applyActiveEffect(target, anchored);
          } else {
            addCondition(target, "dazed");
          }
        } else {
          applyActiveEffect(target, {
            id: `eff-${spec.id}-${state.round}-${state.log.length}`,
            effectSpecId: spec.id,
            rulesVersion: effectiveRulesVersion(state),
            sourceActorId: attacker.id,
            appliedRound: state.round,
            durationRounds,
            remainingRounds: durationRounds,
            conditions: [onFail.condition],
            dc,
            label: spec.name,
          });
        }
        const condName =
          onFail.condition === "dazed"
            ? "pasmo"
            : onFail.condition === "paralyzed"
              ? "paralisado"
              : onFail.condition;
        const durText =
          durationRounds !== null
            ? ` por ${durationRounds} rodada${durationRounds > 1 ? "s" : ""}`
            : "";
        log(state, {
          type: "condition",
          actorId: attacker.id,
          targetId: target.id,
          sourceAbilityId: spec.id,
          tag: onFail.condition,
          message: `${target.name} fica ${condName}${durText} (${spec.name}).`,
        });
      }
      if (onFail.damage && target.hp > -10 && !hasCondition(target, "dead")) {
        const parsed = parseDice(onFail.damage);
        const rolled = rollDice(rng, onFail.damage);
        const dice = diceFromRolls(parsed.sides, rolled.rolls);
        const amt = Math.max(1, rolled.total);
        const dealt = hurt(state, target, amt, { ignoreDr: true });
        log(state, {
          type: "damage",
          actorId: attacker.id,
          targetId: target.id,
          sourceAbilityId: spec.id,
          dice,
          bonus: amt - sumDice(dice),
          total: amt,
          dealt,
          message: damageText({
            name: target.name,
            amount: amt,
            source: spec.name.toLowerCase(),
            hp: listedHp(target),
          }),
        });
      }
    }
  }
}

/** Before any initiative-slot side effects, resolve due independent doses once. */
function resolveDueFleshrakerSecondaryPoison(state: CombatState, rng: Rng): boolean {
  for (let due; (due = takeDueFleshrakerSecondaryPoisonDose(state));) {
    const {target,sourceActorId,dc}=due;
    const attacker=state.combatants.find(c=>c.id===sourceActorId);
    const ctx: SaveContext={source:"poison",descriptor:"poison",poisonWardSuppressed:hasAntimagicSuppressionAt(state,target),
      sourceLabel:FLESHRAKER_SECONDARY_POISON_LABEL,immuneCreatureTypes:["undead","construct"],
      ...(attacker?{magicCircleEvilBonus:magicCircleEvilBonus(state,target,attacker)}:{})};
    if (!immunityReasonForSave(target,ctx)&&state.interactiveRolls?.enabled&&shouldPromptInteractiveRollForCombatant(state,target)) {
      const bd=effectiveSaveBreakdown(target,"fort",ctx);
      enqueuePendingRoll(state.interactiveRolls,{kind:"save",subkind:"poison",actor:target,dieSides:20,bonus:bd.total,modifiers:bd.modifiers,dc,saveType:"fort",
        sourceActorId,sourceRef:FLESHRAKER_SECONDARY_POISON_ID,title:"Fortitude — Veneno secundário!",
        narrative:`${target.name}: passou um minuto da exposição. Role Fortitude contra o veneno secundário.`,
        tooltip:"Dano secundário de 1d6 DES após 10 rodadas, mesmo após resistir ao teste inicial.",nowMs:activeActionOptions?.nowMs,
        continuation:{kind:"monster-poison-save",fleshrakerSecondary:true,casterId:sourceActorId,targetId:target.id,abilityId:FLESHRAKER_SECONDARY_POISON_ID,
          abilityName:FLESHRAKER_SECONDARY_POISON_LABEL,dc,ability:"dex",abilityDamageDice:"1d6",rulesVersion:effectiveRulesVersion(state)}});
      state.interactiveRolls.resumeAfterPending={kind:"skip-inactive"};
      return true;
    }
    const res=resolveSavingThrow(rng,target,"fort",dc,ctx,{actorId:sourceActorId,naturalAuto:true,rulesVersion:effectiveRulesVersion(state),dynamic:true});
    log(state,{type:"save",actorId:sourceActorId,targetId:target.id,sourceAbilityId:FLESHRAKER_SECONDARY_POISON_ID,saveType:"fort",dc,
      dice:res.outcome.dice,bonus:res.bonus,total:res.total,modifiers:res.modifiers,natural:res.natural,check:res.outcome,
      message:res.immune?`${target.name} é imune ao veneno secundário (${res.immuneReason}).`:
        `${target.name} ${res.passed?"resiste":"falha"} ao veneno secundário (Fortitude ${res.total} contra CD ${dc})${res.natural===1?" (1 natural)":res.natural===20?" (20 natural)":""}.`});
    if(!res.passed&&!res.immune){
      const rolled=rollDice(rng,"1d6"),amt=rolled.total,outcome=applyAbilityDamage(target,"dex",amt);
      log(state,{type:"condition",actorId:sourceActorId,targetId:target.id,sourceAbilityId:FLESHRAKER_SECONDARY_POISON_ID,tag:"poison",dice:diceFromRolls(6,rolled.rolls),bonus:0,total:amt,
        message:`${target.name} sofre ${amt} de dano de Destreza pelo veneno secundário (restante: ${outcome.remainingScore})${outcome.paralyzed?" e fica paralisado":""}.`});
      checkEnd(state);
      if(state.status!=="active")break;
    }
  }
  return false;
}

function tryPostHitPoison(
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rng: Rng,
  woundDamage: number,
): void {
  if (target.hp <= 0 || isOutOfFight(target) || isOutOfFight(attacker)) return;
  const specs = findPoisonAbilities(attacker, attack.id);
  for (const storedSpec of specs) {
    if (target.hp <= 0 || isOutOfFight(target)) break;
    const spec = effectiveTransformedTriggerSpec(state, attacker, storedSpec);
    const dc = spec.effect.saveDc;
    const ability = spec.effect.ability;
    const dmgDice = spec.effect.abilityDamageDice;
    if (typeof dc !== "number" || !ability || !dmgDice) continue;
    if (state.fleshrakerPoisonPractice === true && spec.id === "fleshraker-poison" && woundDamage <= 0) continue;
    const poisonCtx: SaveContext = {
      source: "poison",
      descriptor: "poison",
      poisonWardSuppressed: hasAntimagicSuppressionAt(state,target),
      sourceLabel: `${attacker.name} · ${spec.name}`,
      immuneCreatureTypes: ["undead", "construct"],
      magicCircleEvilBonus: magicCircleEvilBonus(state, target, attacker),
    };
    const poisonImm = immunityReasonForSave(target, poisonCtx);
    if (!poisonImm && spec.id === "fleshraker-poison") recordFleshrakerSecondaryPoisonDose(state,attacker,target,attack.id,dc);
    if (
      !poisonImm &&
      state.interactiveRolls?.enabled &&
      shouldPromptInteractiveRollForCombatant(state, target)
    ) {
      const bd = effectiveSaveBreakdown(target, "fort", poisonCtx);
      const banner = saveBannerText("fort", spec.name, "poison");
      enqueuePendingRoll(state.interactiveRolls, {
        kind: "save",
        subkind: "poison",
        actor: target,
        dieSides: 20,
        bonus: bd.total,
        modifiers: bd.modifiers,
        dc,
        saveType: "fort",
        sourceActorId: attacker.id,
        sourceActorName: attacker.name,
        sourceRef: spec.id,
        title: banner.title,
        narrative: `${target.name} foi atingido por ${spec.name}! Role Fortitude contra o veneno.`,
        tooltip: banner.tooltip,
        nowMs: activeActionOptions?.nowMs,
        continuation: {
          kind: "monster-poison-save",
          casterId: attacker.id,
          targetId: target.id,
          abilityId: spec.id,
          abilityName: spec.name,
          dc,
          ability,
          abilityDamageDice: dmgDice,
          rulesVersion: effectiveRulesVersion(state),
        },
      });
      continue;
    }
    const res = resolveSavingThrow(
      rng,
      target,
      "fort",
      dc,
      poisonCtx,
      {
        actorId: attacker.id,
        naturalAuto: true,
        rulesVersion: effectiveRulesVersion(state),
        dynamic: true,
      },
    );
    if (res.immune) {
      log(state, {
        type: "save",
        actorId: attacker.id,
        targetId: target.id,
        sourceAbilityId: spec.id,
        saveType: "fort",
        dc,
        check: res.outcome,
        message: `${target.name} é imune ao veneno de ${attacker.name} (${res.immuneReason}).`,
      });
      continue;
    }
    const natNote =
      res.natural === 20
        ? " (20 natural)"
        : res.natural === 1
          ? " (1 natural)"
          : "";
    log(state, {
      type: "save",
      actorId: attacker.id,
      targetId: target.id,
      sourceAbilityId: spec.id,
      saveType: "fort",
      dice: res.outcome.dice,
      bonus: res.bonus,
      dc,
      total: res.total,
      modifiers: res.modifiers,
      natural: res.natural,
      check: res.outcome,
      message: res.passed
        ? `${target.name} resiste ao ${spec.name} (Fortitude ${res.total} contra CD ${dc})${natNote}.`
        : `${target.name} falha contra ${spec.name} (Fortitude ${res.total} contra CD ${dc})${natNote}.`,
    });
    if (!res.passed) {
      const parsedDmg = parseDice(dmgDice);
      const rolled = rollDice(rng, dmgDice);
      const amt = Math.max(1, rolled.total);
      const dmgDiceRolls = diceFromRolls(parsedDmg.sides, rolled.rolls);
      const outcome = applyAbilityDamage(target, ability, amt);
      applyActiveEffect(target, {
        id: `poison-${spec.id}-${state.round}-${state.log.length}`,
        effectSpecId: `poison:${spec.id}`,
        rulesVersion: effectiveRulesVersion(state),
        sourceActorId: attacker.id,
        appliedRound: state.round,
        durationRounds: 10,
        remainingRounds: 10,
        conditions: [],
        dc,
        label: spec.name,
      });
      log(state, {
        type: "condition",
        actorId: attacker.id,
        targetId: target.id,
        sourceAbilityId: spec.id,
        tag: "poison",
        dice: dmgDiceRolls,
        bonus: amt - sumDice(dmgDiceRolls),
        total: amt,
        message: `${target.name} sofre ${amt} de dano de ${ability.toUpperCase()} por ${spec.name} (restante: ${outcome.remainingScore})${outcome.died ? " e sucumbe ao veneno" : outcome.paralyzed ? " e fica paralisado" : ""}.`,
      });
    }
  }
}

/** Consume only the host-declared single normal melee roll, after canonical
 * attack legality is resolved. Never copy this declaration to a wire action. */
function settleSummonSmiteForAttack(state:CombatState,attacker:Combatant,target:Combatant,attack:AttackProfile,hits:boolean):number{
  const token=activeActionOptions?.snaEnginePilotToken,decl=token?.smite;
  const ledger=state.temporarySummonsHost;
  if(!token||!snaEnginePilotTokens.has(token)||!decl||!ledger||!ledger.enginePilot||
    ledger.scheduler?.actorId!==attacker.id||ledger.scheduler.phase!=="acting"||
    decl.actorId!==attacker.id||decl.targetId!==target.id||decl.attackId!==attack.id||
    attacker.temporarySummon?.occurrenceId!==decl.occurrenceId||
    !["melee","natural"].includes(attack.kind)||hasAntimagicSuppressionAt(state,attacker))return 0;
  const occurrence=ledger.occurrences[decl.occurrenceId],use=occurrence?.templateSmites?.[attacker.id];
  if(!occurrence||!use||!occurrence.activeActorIds.includes(attacker.id))return 0;
  const result=resolveTemplateSmiteAttempt(use,{occurrenceId:decl.occurrenceId,actorId:attacker.id,
    attemptId:`${decl.occurrenceId}:${attacker.id}:${token.revision}`,declaration:"template-smite",
    actionKind:"normal-melee",resolution:hits?"hit":"miss",targetAlignment:target.alignment,authorized:true});
  if(result.kind!=="spent")return 0;
  state.temporarySummonsHost={...ledger,occurrences:{...ledger.occurrences,[decl.occurrenceId]:{...occurrence,
    templateSmites:{...occurrence.templateSmites,[attacker.id]:result.next}}}};
  const effectId=use.template==="celestial"?"template:celestial-smite":"template:fiendish-smite";
  const label=use.template==="celestial"?"Destruir o Mal":"Destruir o Bem";
  attacker.activeEffects=attacker.activeEffects?.map(e=>e.effectSpecId===effectId?{...e,label:`${label} (uso gasto)`}:e);
  log(state,{type:"info",actorId:attacker.id,tag:"summon-template-smite",message:`${attacker.name} usa ${label}.`});
  return result.extraDamage;
}

/** Seeking does not authorize an unknown square or turn a hidden identity into an attack.
 * A host detector is authoritative; fallback to personal sight in existing unlit-policy-free modes. */
function seekingTargetPerceived(state:CombatState,actor:Combatant,target:Combatant|undefined):boolean{
  if(!target||!canTargetSingleConditionSpell(state,actor,target)||hideWardBlocksObserver(state,actor.id,target.id)||!hasCombatantLineOfSight(state,actor,target)||!hasCombatantLineOfEffect(state,actor,target))return false;
  if(activeActionOptions?.isTargetDetectable)return true;
  const observer=combatantVisionObserver(state.map,actor,undefined,state);
  const visual={enabled:false,width:state.map.width,height:state.map.height,cells:[]};
  return isTargetPreciselyDetected({map:state.map,observer,visualProjection:visual,combat:state,gmOverride:{forcedVisible:[],forcedHidden:[]},target:{id:target.id,position:target.position,size:target.size,elevationFeet:combatantElevationFeet(state.map,target),invisible:isInvisibleInCombat(state,target)}})&&(activeActionOptions?.getConcealmentPercent?.(actor,target,state)??0)<50;
}
function seekingActionAllowed(state:CombatState,actor:Combatant,action:CombatAction):boolean{
  if(action.type!=="attack"&&action.type!=="full-attack")return true;
  const steps=action.sequence?.length?action.sequence:[{attackId:action.attackId,targetId:action.targetId}];
  return steps.every(step=>{
    const attack=actor.attacks.find(a=>a.id===step.attackId)??actor.attacks[0];
    if(!attack||!validWeaponV11Certificate(actor,attack)?.propertyIds.includes(SEEKING_ID))return true;
    return seekingTargetPerceived(state,actor,state.combatants.find(c=>c.id===step.targetId));
  });
}

/** Unexposed one-strike observer, installed only by the private storage bridge.
 * Never use combat log or HP reconstruction as proof of a landed hit. */
let storageStrikeWitness: ((actorId:string,targetId:string,attackId:string,dealt:number)=>void)|undefined;
function resolveAttack(
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  attack: Combatant["attacks"][number],
  rng: Rng,
  opts: {
    aoo?: boolean;
    charge?: boolean;
    skipProvoke?: boolean;
    movementAoo?: boolean;
    attackPenalty?: number;
    iterativePenalty?: number;
    cleave?: boolean;
    /** Suprime ataques extras concedidos por talentos/habilidades (ex.: Trespassar em Ataque Giratório, SRD 3.5). */
    forbidExtraAttacks?: boolean;
    grabIntent?: GrappleIntent;
    damageMode?: "lethal" | "nonlethal";
    physicalThrowIncrement?: number;
    /** Internal spell host only. Ranged touch ends before weapon/damage/critical triggers. */
    onNonDamagingRayHit?: (criticalConfirmed: boolean) => void;
    confirmNonDamagingRayCrit?: boolean;
  } = {},
): void {
  reconcileWeaponAlignmentInCombat(state);
  if((weaponAlignmentNegativeLevels(attacker)>0 || attacker.weaponAlignmentHpDeltaApplied) && !canAct(attacker))return;
  const spellHitOnly = Boolean(opts.onNonDamagingRayHit);
  if (spellHitOnly && attack.kind !== "ranged-touch" && attack.kind !== "touch") throw new Error("Ataque mágico sem dano deve ser toque");
  if (!isTargetableEnemy(target)||(!spellHitOnly && !canUseFleshrakerSecondary(state,attacker,attack.id,target.id))) return;
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  const v11=!spellHitOnly?validWeaponV11Certificate(attacker,attack):undefined;
  const v11Active=!!v11&&!hasAntimagicSuppressionAt(state,attacker)&&!hasAntimagicSuppressionAt(state,target);
  const seeking=v11Active&&v11?.propertyIds.includes(SEEKING_ID);
  const ghostTouch=v11Active&&v11?.propertyIds.includes(GHOST_TOUCH_ID);
  // Recheck each autonomous sequence strike after effects/reload.
  if(v11?.propertyIds.includes(SEEKING_ID)&&!seekingTargetPerceived(state,attacker,target))return;
  const merciful=!spellHitOnly&&mercifulActive(attacker,attack,state,target);
  const defending=defendingValue(attacker,state,attack);
  const effectiveDamageMode: "lethal" | "nonlethal" =
    merciful?"nonlethal":opts.damageMode ?? (attack.defaultNonlethal ? "nonlethal" : "lethal");
  const nonlethal =
    merciful || (effectiveDamageMode === "nonlethal" && !ranged && attack.kind !== "touch");
  const sobCustodia =
    nonlethal && attack.kind === "melee" && (attacker.justiciarLevel ?? 0) >= 1;
  const nonlethalPenalty =
    nonlethal && !merciful && !attack.defaultNonlethal && !sobCustodia
      ? -4
      : !nonlethal && Boolean(attack.defaultNonlethal)
        ? -4
        : 0;
  const attackReachFeet = effectiveAttackReachFeet(attacker, attack);
  const cover = combatCoverBonus(state, attacker, target, { melee: !ranged, ...(!ranged?{reachFeet:attackReachFeet}:{}) });
  if (cover >= 99) {
    log(state, {
      type: "miss",
      actorId: attacker.id,
      targetId: target.id,
      message: `${attacker.name} não tem linha de efeito até ${target.name}.`,
    });
    return;
  }
  if (attack.kind === "ranged" && doesRangedLineCrossSolidFog(state, attacker.position, target.position)) {
    log(state, {
      type: "miss",
      actorId: attacker.id,
      targetId: target.id,
      attackId: attack.id,
      tag: "solid-fog-ranged-blocked",
      message: `Névoa Sólida impede o ataque à distância de ${attacker.name} (${attack.name}) contra ${target.name}.`,
    });
    endOrdinaryInvisibility(state, attacker);
    return;
  }
  faceToward(attacker, target.position);
  const dist = combatDistanceFeet(state, attacker, target);
  if (ranged && ((opts.physicalThrowIncrement&&dist>5*opts.physicalThrowIncrement)||(isDistanceScoped(attack) && dist > weaponMaximumRangeFeet(attacker,attack,state)))) {
    log(state,{type:"miss",actorId:attacker.id,targetId:target.id,message:`${attacker.name} está fora do alcance máximo da arma.`});return;
  }
  if (!ranged && !canCombatantMeleeReach(state,attacker,target,attackReachFeet)) {
    log(state, {
      type: "miss",
      message: `${attacker.name} está fora de alcance.`,
    });
    return;
  }
  if (!canUseAttackWhileProne(attacker, attack)) {
    log(state, {
      type: "miss",
      actorId: attacker.id,
      targetId: target.id,
      message: `${attacker.name} não pode usar ${attack.name} enquanto está caído.`,
    });
    return;
  }
  const grappleCheck = isTacticsV2(state)
    ? canUseAttackInGrappleState(state, attacker, attack, target.id)
    : { allowed: true, penalty: 0 };
  if (!grappleCheck.allowed) {
    log(state, {
      type: "miss",
      actorId: attacker.id,
      targetId: target.id,
      message: `${attacker.name} não pode usar ${attack.name}: ${grappleCheck.reason ?? "bloqueado por agarrar"}.`,
    });
    return;
  }
  if (ranged) {
    const threatened = state.combatants.some(
      (e) =>
        e.team !== attacker.team &&
        canThreaten(e, state) &&
        isCombatantThreatenedBy(state, attacker, e, effectiveThreatReachFeet(e)),
    );
    if (threatened && !opts.aoo && !opts.skipProvoke) {
      provokeAoo(state, attacker, attacker.position, rng, "ataque à distância em combate corpo a corpo", {
        aooMode: "auto",
        interrupted: { type: "attack", actorId: attacker.id, targetId: target.id, attackId: attack.id },
        remainingPath: [],
        moveOpts: {},
      });
    }
  }

  const strMod = abilityModifier(abilityScore(attacker, "str"));
  const dexMod = abilityModifier(abilityScore(attacker, "dex"));
  const sizeMod = SIZE_ATTACK_MOD[attacker.size];
  const chosen = finesseAbility(attacker, attack, strMod, dexMod);
  const ability = chosen.value;
  const flank = !ranged ? flankingBonus(state, attacker, target) : 0;
  const higherGround = combatantHigherGroundBonus(state.map, attacker, target, attack.kind);
  const charge = opts.charge ? 2 : 0;
  const suppressWeaponRiders = Boolean(attack.equipmentWeaponV2)&&(hasAntimagicSuppressionAt(state,attacker)||hasAntimagicSuppressionAt(state,target));
  const v10=!spellHitOnly&&!hasAntimagicSuppressionAt(state,attacker)&&!hasAntimagicSuppressionAt(state,target)?validWeaponV10Certificate(attacker,attack):undefined;
  const brilliant=v10?.propertyIds.includes(BRILLIANT_ENERGY_ID)?brilliantEnergyTarget(target):undefined;
  const mightyTargetWasDown=v10?.propertyIds.includes(MIGHTY_CLEAVING_ID)&&foeDown(target);
  const weaponV7 = !spellHitOnly ? activeWeaponV7(attacker,attack,target,state) : undefined;
  const distancePenalty = opts.physicalThrowIncrement?-2*Math.floor(dist/opts.physicalThrowIncrement):distanceAttackPenalty(attacker,attack,state,dist);
  const baneDelta = !spellHitOnly&&!suppressWeaponRiders&&attack.equipmentWeaponV2?.baneDesignation ? resolveCertifiedWeaponBane(attacker,attack,target) : 0;
  const baneAttack = baneDelta ? {...attack,enhancementBonus:(attack.enhancementBonus??0)+baneDelta} : attack;
  const bless = activeEffectAttackBonus(attacker, baneAttack,state);
  const targetGlarePenalty = !ranged ? activeEffectMeleeAttackerPenalty(target,state) : 0;
  const pointBlank = (attack.kind === "ranged" || (spellHitOnly && ranged)) && dist <= 30 && attacker.feats.includes("point-blank-shot") ? 1 : 0;
  const favored =
    !spellHitOnly && attacker.favoredEnemy && creatureTypesMatch(attacker.favoredEnemy, target.creatureType) ? 2 : 0;
  const smite =
    !spellHitOnly && attacker.smiteArmed && !ranged && smiteTarget(target) ? Math.max(0, abilityModifier(attacker.abilities.cha)) : 0;
  const power = !ranged && attack.kind !== "touch" ? powerAttackValue(attacker) : 0;
  const expertise = !ranged && attack.kind !== "touch" ? expertiseValue(attacker) : 0;
  const intoMelee =
    ranged && engagedInMelee(state, attacker, target) && !hasFeat(attacker, "precise-shot") ? -4 : 0;
  const pronePenalty = !ranged && hasCondition(attacker, "prone") ? -4 : 0;
  const stylePenalty = opts.attackPenalty ?? 0;
  const iterativePenalty = opts.iterativePenalty ?? 0;
  const grapplePenalty = grappleCheck.penalty;
  const solidFogMeleePenalty = !ranged && isCombatantInSolidFog(state, attacker) ? -2 : 0;
  const nonproficientArmorPenalty = Math.min(0, attacker.nonproficientArmorAttackPenalty ?? 0);
  const invisibleAttacker = attackingWhileUnseen(state, attacker, target);
  const invisibleAttackBonus = invisibleAttacker ? 2 : 0;
  const negativeLevelPenalty = -activeNegativeLevels(attacker);
  const attackBonus =
    effectiveBab(attacker) + negativeLevelPenalty +
    ability +
    sizeMod +
    attack.attackBonus + baneDelta + distancePenalty - defending +
    flank +
    higherGround +
    charge +
    bless +
    targetGlarePenalty +
    pointBlank +
    favored +
    smite -
    power -
    expertise +
    intoMelee +
    pronePenalty +
    nonproficientArmorPenalty +
    stylePenalty +
    iterativePenalty +
    grapplePenalty +
    nonlethalPenalty +
    solidFogMeleePenalty +
    invisibleAttackBonus;
  const modifiers = attackModifiers({
    bab: effectiveBab(attacker),
    abilityName: chosen.name,
    ability,
    size: sizeMod,
    weapon: attack.attackBonus,
    flank,
    charge,
    bless,
  });
  if(distancePenalty)modifiers.push({label:"incremento de distância",value:distancePenalty});
  if(defending)modifiers.push({label:"Defensora (transferido para CA)",value:-defending});
  if (baneDelta) modifiers.push({label:"Inimigo Predileto (arma)",value:baneDelta});
  if (negativeLevelPenalty) modifiers.push({label:"níveis negativos",value:negativeLevelPenalty});
  if (targetGlarePenalty) modifiers.push({ label: "brilho (Armadura Luminosa)", value: targetGlarePenalty });
  if (higherGround) modifiers.push({ label: "terreno elevado", value: higherGround });
  if (pointBlank) modifiers.push({ label: "Tiro certeiro", value: 1 });
  if (favored) modifiers.push({ label: "Inimigo predileto", value: 2 });
  if (smite) modifiers.push({ label: "Destruir o Mal", value: smite });
  if (power) modifiers.push({ label: "Ataque Poderoso", value: -power });
  if (expertise) modifiers.push({ label: "Especialização em Combate", value: -expertise });
  if (intoMelee) modifiers.push({ label: "corpo a corpo", value: intoMelee });
  if (pronePenalty) modifiers.push({ label: "caído", value: pronePenalty });
  if (nonproficientArmorPenalty) modifiers.push({ label: "barda sem proficiência", value: nonproficientArmorPenalty });
  if (stylePenalty) modifiers.push({ label: "estilo", value: stylePenalty });
  if (iterativePenalty) modifiers.push({ label: "iterativo", value: iterativePenalty });
  if (grapplePenalty) modifiers.push({ label: "agarrado", value: grapplePenalty });
  if (nonlethalPenalty) modifiers.push({ label: "não letal", value: nonlethalPenalty });
  if (solidFogMeleePenalty) modifiers.push({ label: "Névoa Sólida", value: solidFogMeleePenalty });
  if (invisibleAttackBonus) modifiers.push({ label: "atacante invisível", value: invisibleAttackBonus });
  if (!spellHitOnly) recordFleshrakerSecondaryAttempt(state,attacker,attack,target);
  const d20 = rollD20(rng);
  const total = d20 + attackBonus;
  const touch = attack.kind === "touch" || attack.kind === "ranged-touch";
  const ignoreCover = ranged && hasFeat(attacker, "improved-precise-shot") && cover < 99;
  const appliedCover = cover >= 99 || ignoreCover ? 0 : cover;
  const ac = combatantAc(target, attacker, touch ? "touch" : "normal", appliedCover, {
    movementAoo: opts.movementAoo,
    invisibleAttacker,
    state,
    attackRange: ranged ? "ranged" : "melee",
    ...(brilliant==="living"?{ignoreArmorShield:true}:{}),
  });
  const effectiveCritRange = activeEffectCritRange(attacker, attack,state);
  const threat = d20 >= effectiveCritRange;
  const autoHit = d20 === 20;
  const autoMiss = d20 === 1;
  const hits = !autoMiss && (autoHit || total >= ac);
  const templateSmiteDamage = !spellHitOnly && !opts.aoo && !opts.charge && !opts.cleave && !nonlethal
    ? settleSummonSmiteForAttack(state,attacker,target,attack,hits) : 0;

  breakCharmOnHostileAct(state, attacker, target, (ev) => log(state, ev));

  const needsP2ConcealOrMirror =
    hasCondition(attacker, "blinded") ||
    Boolean(target.activeEffects?.length) ||
    Boolean(state.zones?.some((z) => z.expiresRound >= state.round && z.obscuresVision));
  const attackerHasBlindsight = needsP2ConcealOrMirror
    ? hasBlindsightOnTarget(state, attacker, target)
    : false;

  // SRD 3.5 Mirror Image: antes de resolver acerto real, sorteia entre o conjurador e as imagens ilusórias
  if (getActiveMirrorImageEffect(target, visionMagicSuppressedAt(state, target))) {
    const mirrorResult = resolveP2MirrorImageInterception({
      state,
      attacker,
      defender: target,
      attackTotal: autoMiss ? -999 : total,
      autoHit,
      attackerHasBlindsight,
      rng,
      logFn: (ev) => log(state, ev),
    });
    if (mirrorResult.intercepted) {
      endOrdinaryInvisibility(state, attacker);
      if (!spellHitOnly && attacker.smiteArmed && !ranged) attacker.smiteArmed = false;
      return;
    }
  }

  const modeNote = sobCustodia
    ? " [Sob Custódia · não letal]"
    : nonlethal
      ? " [não letal]"
      : "";
  log(state, {
    type: hits ? "hit" : "miss",
    actorId: attacker.id,
    targetId: target.id,
    attackId: attack.id,
    attackKind: attack.kind,
    ...(nonlethal ? { nonlethal: true } : {}),
    dice: [{ sides: 20, value: d20 }],
    bonus: attackBonus,
    dc: ac,
    total,
    modifiers: modifiers.filter((mod) => mod.value !== 0),
    cover: appliedCover,
    message: `${attacker.name} ataca ${target.name} com ${attack.name}${modeNote}: ${formatAttackRoll({
      d20,
      total,
      ac,
      cover: appliedCover,
      modifiers,
    })} → ${hits ? "acerto" : "erro"}.`,
  });

  endOrdinaryInvisibility(state, attacker);

  if (!spellHitOnly && attacker.smiteArmed && !ranged) attacker.smiteArmed = false;
  if (!hits) {
    // Escudo Infernal (FC II, p. 90): reage a qualquer ataque corpo a corpo direcionado ao Bruxo (mesmo erro)
    if (!ranged && !hasCondition(target, "dead") && target.hp > 0 && !state.pendingHellfireShield) {
      const pendingShield = buildPendingHellfireShield(target, attacker);
      if (pendingShield) {
        const requiresConsent =
          activeActionOptions?.aooMode === "prompt" ||
          target.team === "party" ||
          Boolean(target.ownerId);
        if (requiresConsent) {
          state.pendingHellfireShield = pendingShield;
          log(state, {
            type: "info",
            actorId: target.id,
            targetId: attacker.id,
            tag: "hellfire-shield-window",
            message: `${target.name} pode ativar Escudo Infernal contra ${attacker.name} (ação imediata, custo: 1 dano CON, ${pendingShield.damageDice}, Ref CD ${pendingShield.saveDc} metade).`,
          });
        } else {
          resolveHellfireShieldBlast(state, target, attacker, rng, warlockHooks());
        }
      }
    }
    return;
  }

  // SRD 3.5 Blink (atacante piscando): 20% de chance de errar o próprio golpe por ficar etéreo no instante do impacto
  if (hasActiveBlink(attacker, visionMagicSuppressedAt(state, attacker)) && attack.damageType !== "force") {
    const blinkRoll = rollDie(rng, 100);
    const missedBySelfBlink = blinkRoll <= 20;
    log(state, {
      type: missedBySelfBlink ? "miss" : "check",
      actorId: attacker.id,
      targetId: target.id,
      attackKind: attack.kind,
      tag: "blink-self-miss",
      dice: [{ sides: 100, value: blinkRoll }],
      dc: 20,
      total: blinkRoll,
      message: missedBySelfBlink
        ? `Piscar (ataque próprio 20%): d% ${blinkRoll} ≤ 20% — ${attacker.name} fica etéreo no instante do golpe e erra ${target.name}.`
        : `Piscar (ataque próprio 20%): d% ${blinkRoll} > 20% — ${attacker.name} atinge no Plano Material.`,
    });
    if (missedBySelfBlink) return;
  }

  const externalConcealment = activeActionOptions?.getConcealmentPercent?.(attacker, target, state) ?? 0;
  const p2Concealment = computeP2SpellConcealment(state, attacker, target, {
    attackerHasBlindsight,
    strikesEthereal: attack.damageType === "force",
    enforceInvisibility: activeActionOptions?.enforceAdjudicatedInvisibility !== false,
    isRangedAttackRoll: attack.kind === "ranged" || attack.kind === "ranged-touch",
  });
  // Keep actual concealment for sneak/exaurir eligibility; Seeking changes the roll only.
  const concealment = Math.max(externalConcealment, p2Concealment.percent);
  const rollConcealment=seeking?computeP2SpellConcealment(state,attacker,target,{attackerHasBlindsight,strikesEthereal:attack.damageType==="force",enforceInvisibility:activeActionOptions?.enforceAdjudicatedInvisibility!==false,isRangedAttackRoll:true,seekingWeapon:true}):p2Concealment;
  const missChance=seeking?rollConcealment.percent:concealment;
  if(seeking&&missChance<concealment)log(state,{type:"info",tag:"equipment-v11-seeking",actorId:attacker.id,targetId:target.id,message:"Seeking: a arma supera a chance de falha compatível; não revela criaturas nem atravessa planos."});
  if (missChance > 0) {
    const pctRoll = rollDie(rng, 100);
    const missedByConcealment = pctRoll <= missChance;
    const label =
      (seeking||rollConcealment.percent >= externalConcealment) && rollConcealment.sourceLabelPt
        ? rollConcealment.sourceLabelPt
        : missChance >= 50
          ? "Camuflagem total (escuridão 50%)"
          : `Camuflagem (penumbra ${missChance}%)`;
    const check = {
      kind: "special" as const,
      subkind: "custom" as const,
      actorId: attacker.id,
      targetId: target.id,
      sourceLabel: label,
      dice: [{ sides: 100, value: pctRoll }],
      total: pctRoll,
      dc: missChance,
      status: missedByConcealment ? ("fail" as const) : ("success" as const),
      appliedSummary: missedByConcealment ? "Erro por camuflagem" : "Supera a camuflagem",
      rulesVersion: state.rulesVersion,
    };
    log(state, {
      type: missedByConcealment ? "miss" : "check",
      actorId: attacker.id,
      targetId: target.id,
      attackKind: attack.kind,
      dice: [{ sides: 100, value: pctRoll }],
      dc: missChance,
      total: pctRoll,
      check,
      message: missedByConcealment
        ? `${label}: d% ${pctRoll} ≤ ${missChance}% — o golpe de ${attacker.name} erra ${target.name}!`
        : `${label}: d% ${pctRoll} > ${missChance}% — ${attacker.name} supera a camuflagem.`,
    });
    if (missedByConcealment) return;
  }

  if(brilliant==="immune"||brilliant==="unknown"){
    log(state,{type:"info",tag:"equipment-v10-brilliant-no-harm",actorId:attacker.id,targetId:target.id,message:"Energia Brilhante: nenhum dano aplicado (alvo não vivo ou tipo não comprovado)."});
    return;
  }

  if(!spellHitOnly&&isVersionedManufacturedPhysical(attacker,attack)&&incorporealTarget(target)){
    const magical=!hasAntimagicSuppressionAt(state,attacker)&&!hasAntimagicSuppressionAt(state,target)&&(Boolean(attack.magical)||(attack.enhancementBonus??0)>0||isAttackMagicalFromEffects(attacker,attack));
    const gate=incorporealWeaponGate(attacker,attack,target,{magical,ghostTouch:!!ghostTouch});
    if(gate==="immune"){log(state,{type:"info",tag:"equipment-v11-incorporeal-immune",actorId:attacker.id,targetId:target.id,message:"Incorporeidade: arma não mágica não causa dano."});return;}
    if(gate==="avoid-half"){
      const pct=rollDie(rng,100),avoided=pct<=50;
      log(state,{type:avoided?"miss":"check",tag:"equipment-v11-incorporeal-avoidance",actorId:attacker.id,targetId:target.id,dice:[{sides:100,value:pct}],dc:50,total:pct,message:`Incorporeidade: d% ${pct} ${avoided?"≤ 50 — dano ignorado":"> 50 — dano normal"}.`});
      if(avoided)return;
    }
  }

  // No damage, damage-dependent riders, critical confirmations or extra attacks.
  // A "hit" event emitted before concealment alone is NOT proof of delivery.
  if (opts.onNonDamagingRayHit && !opts.confirmNonDamagingRayCrit) {
    opts.onNonDamagingRayHit(false);
    return;
  }

  let multiplier = 1;
  let weaponConfirmation: "confirmed"|"failed"|"not-confirmed" = "not-confirmed";
  const independentWeaponConfirmation = !!weaponV7?.propertyIds.includes("ability-weap-thundering") || (!suppressWeaponRiders&&hasConfirmedWeaponRider(attacker,attack,d20));
  if (threat) {
    const critImmunity = isImmuneToCriticalHits(target);
    if (critImmunity.immune) {
      // A certified burst/Vorpal rider may depend on confirmation even when
      // multiplied weapon damage is prohibited. Do not roll on legacy attacks.
      const riderRoll=independentWeaponConfirmation?rollD20(rng):undefined;
      if(riderRoll!==undefined)weaponConfirmation=riderRoll!==1&&(riderRoll===20||riderRoll+attackBonus>=ac)?"confirmed":"failed";
      log(state, {
        type: "crit-fail",
        actorId: attacker.id,
        targetId: target.id,
        tag: "crit-immune",
        ...(riderRoll!==undefined?{dice:[{sides:20,value:riderRoll}],bonus:attackBonus,total:riderRoll+attackBonus,dc:ac}:{}),
        message: `${target.name} é imune a acertos críticos (${critImmunity.reasonPt}) — acerto normal.${riderRoll!==undefined?` Confirmação de propriedade: ${weaponConfirmation==="confirmed"?"sim":"não"}.`:""}`,
      });
    } else {
      const confirmRoll = rollD20(rng);
      const confirm = confirmRoll + attackBonus;
      const confirmNatural: 1 | 20 | undefined =
        confirmRoll === 20 ? 20 : confirmRoll === 1 ? 1 : undefined;
      const confirmed = confirmRoll !== 1 && (confirmRoll === 20 || confirm >= ac);
      weaponConfirmation = confirmed?"confirmed":"failed";
      let negatedByFort = false;
      if (confirmed) {
        const fortPct = target.fortificationPercent ?? 0;
        if (fortPct > 0) {
          const fortRoll = rollDie(rng, 100);
          if (fortRoll <= fortPct) {
            negatedByFort = true;
            log(state, {
              type: "info",
              actorId: target.id,
              targetId: target.id,
              dice: [{ sides: 100, value: fortRoll }],
              dc: fortPct,
              total: fortRoll,
              tag: "fortification",
              message: `Fortificação (${fortPct}%): d% ${fortRoll} ≤ ${fortPct}% — ${target.name} anula o dano crítico!`,
            });
          } else {
            multiplier = attack.critMultiplier;
          }
        } else {
          multiplier = attack.critMultiplier;
        }
      }
      const critApplied = confirmed && !negatedByFort;
      const bonusPart =
        attackBonus === 0 ? "" : attackBonus > 0 ? ` + ${attackBonus}` : ` − ${Math.abs(attackBonus)}`;
      const coverPart = appliedCover > 0 ? ` (cobertura +${appliedCover})` : "";
      log(state, {
        type: critApplied ? "crit" : "crit-fail",
        actorId: attacker.id,
        targetId: target.id,
        dice: [{ sides: 20, value: confirmRoll }],
        bonus: attackBonus,
        dc: ac,
        total: confirm,
        cover: appliedCover,
        ...(confirmNatural ? { natural: confirmNatural } : {}),
        message: negatedByFort
          ? `Ameaça confirmada na rolagem (d20 ${confirmRoll}${bonusPart} = ${confirm} vs CA ${ac}${coverPart}), mas dano crítico negado por Fortificação — acerto normal.`
          : critConfirmText({
              confirmed,
              d20: confirmRoll,
              bonus: attackBonus,
              total: confirm,
              ac,
              cover: appliedCover,
              multiplier: attack.critMultiplier,
            }),
      });
    }
  }

  // Spells with an explicitly supported critical rider use the canonical
  // threat/confirmation path, then return before any weapon damage.
  if (opts.onNonDamagingRayHit) {
    opts.onNonDamagingRayHit(multiplier > 1);
    return;
  }

  const effectiveDamageDiceExpr = effectiveAttackDamageDice(attacker, attack);
  const damageSides = parseDice(effectiveDamageDiceExpr).sides;
  const damageDice: DieRoll[] = [];
  let damage = 0;
  const effectiveStrDamage =
    ranged&&!opts.physicalThrowIncrement
      ? 0
      : isTacticsV2(state) && attack.strMultiplier !== undefined && strMod >= 0
        ? Math.floor(strMod * attack.strMultiplier)
        : strMod;
  const spellMeleeDamage = activeEffectMeleeDamageBonus(attacker, baneAttack,state);
  for (let i = 0; i < multiplier; i++) {
    const rolled = rollDice(rng, effectiveDamageDiceExpr);
    const favoredDamage = favored ? 2 : 0;
    const smiteDamage = smite ? attacker.level : 0;
    const powerDamage = powerAttackDamageBonus(attacker, attack);
    damageDice.push(...diceFromRolls(damageSides, rolled.rolls));
    damage += Math.max(
      1,
      rolled.total +
        attack.damageBonus + baneDelta - defending +
        effectiveStrDamage +
        pointBlank +
        favoredDamage +
        smiteDamage +
        templateSmiteDamage +
        powerDamage +
        spellMeleeDamage +
        solidFogMeleePenalty,
    );
  }

  if(baneDelta){
    // Bane adds normal weapon damage dice once, not a separately mitigated
    // energy packet or multiplied dice on a critical.
    const baneDamage=rollDice(rng,"2d6");
    damage+=baneDamage.total;
    damageDice.push(...diceFromRolls(6,baneDamage.rolls));
    log(state,{type:"info",tag:"equipment-v5-bane",actorId:attacker.id,targetId:target.id,dice:diceFromRolls(6,baneDamage.rolls),total:baneDamage.total,message:"Inimigo Predileto: dano adicional 2d6 (na mesma aplicação de RD)."});
  }
  if(merciful){const mercy=rollDice(rng,"1d6");damage+=mercy.total;damageDice.push(...diceFromRolls(6,mercy.rolls));log(state,{type:"info",tag:"equipment-v9-merciful",actorId:attacker.id,targetId:target.id,total:mercy.total,dice:diceFromRolls(6,mercy.rolls),message:"Misericordiosa: +1d6 e todo o dano do golpe é não letal."});}
  const deniedDex = isTargetDeniedDex(target, attacker, state) || (invisibleAttacker && !target.uncannyDodge);
  const exposed = flank > 0 || deniedDex;
  const sneakAllowedInMode = !nonlethal || merciful || Boolean(attack.defaultNonlethal) || Boolean(attack.unarmed);
  const sneakImmunity = isImmuneToCriticalHits(target);
  const sneakBlock:
    | { reason: "undead" | "construct" | "immune" | "concealment" | "range" | "position"; reasonPt?: string; tag?: string }
    | null = sneakImmunity.immune
    ? {
        reason:
          sneakImmunity.code === "undead"
            ? "undead"
            : sneakImmunity.code === "construct"
              ? "construct"
              : "immune",
        reasonPt: sneakImmunity.reasonPt,
        tag: "crit-immune",
      }
    : concealment > 0
      ? { reason: "concealment", tag: "concealment" }
      : ranged && dist > 30
        ? { reason: "range", tag: "range" }
        : exposed
          ? null
          : { reason: "position" };
  if (attacker.sneakAttackDice > 0 && sneakAllowedInMode && !sneakBlock) {
    const fortPct = target.fortificationPercent ?? 0;
    const sneakNegatedByFort = fortPct > 0 && rollDie(rng, 100) <= fortPct;
    if (sneakNegatedByFort) {
      log(state, {
        type: "sneak-denied",
        actorId: attacker.id,
        targetId: target.id,
        tag: "fortification",
        message: `Fortificação (${fortPct}%) de ${target.name} anula o ataque furtivo!`,
      });
    } else {
      const sneak = rollDice(rng, `${attacker.sneakAttackDice}d6`);
      damage += sneak.total;
      log(state, {
        type: "sneak",
        actorId: attacker.id,
        targetId: target.id,
        ...(nonlethal ? { nonlethal: true } : {}),
        dice: diceFromRolls(6, sneak.rolls),
        bonus: 0,
        total: sneak.total,
        message: `Ataque furtivo +${sneak.total}${nonlethal ? " (não letal)" : ""}.`,
      });
    }
  } else if (attacker.sneakAttackDice > 0 && sneakAllowedInMode && sneakBlock) {
    log(state, {
      type: "sneak-denied",
      actorId: attacker.id,
      targetId: target.id,
      ...(sneakBlock.tag ? { tag: sneakBlock.tag } : {}),
      message: sneakDeniedText({
        target: target.name,
        reason: sneakBlock.reason,
        reasonPt: sneakBlock.reasonPt,
      }),
    });
  }

  // Exaurir (Nonlethal Strike — Complete Warrior, p. 60):
  // Apenas usando Sob Custódia (arma branca em modo não letal), alvo vivo de anatomia compreensível,
  // sem camuflagem, flanqueado ou sem bônus de Destreza na CA; dados extras NUNCA multiplicam em crítico
  // e NUNCA impõem fadiga/exaustão.
  const exaurirDice = sobCustodia ? nonlethalStrikeDiceForLevel(attacker.justiciarLevel ?? 0) : 0;
  let exaurirTriggered = false;
  if (exaurirDice > 0) {
    const immuneReason = exaurirImmunityReason(target);
    if (concealment > 0) {
      log(state, {
        type: "exaurir-denied",
        tag: "exaurir",
        actorId: attacker.id,
        targetId: target.id,
        message: `Sem Exaurir: ${target.name} possui camuflagem.`,
      });
    } else if (immuneReason) {
      log(state, {
        type: "exaurir-denied",
        tag: "exaurir",
        actorId: attacker.id,
        targetId: target.id,
        message: `Sem Exaurir: ${target.name} é imune (${immuneReason}).`,
      });
    } else if (!exposed) {
      log(state, {
        type: "exaurir-denied",
        tag: "exaurir",
        actorId: attacker.id,
        targetId: target.id,
        message: `Sem Exaurir: ${target.name} não está flanqueado nem sem bônus de Destreza na CA.`,
      });
    } else {
      const fortPct = target.fortificationPercent ?? 0;
      const exaurirNegatedByFort = fortPct > 0 && rollDie(rng, 100) <= fortPct;
      if (exaurirNegatedByFort) {
        log(state, {
          type: "exaurir-denied",
          tag: "fortification",
          actorId: attacker.id,
          targetId: target.id,
          message: `Fortificação (${fortPct}%) de ${target.name} anula Exaurir!`,
        });
      } else {
        const exaurirRoll = rollDice(rng, `${exaurirDice}d6`);
        damage += exaurirRoll.total;
        exaurirTriggered = true;
        log(state, {
          type: "nonlethal-strike",
          tag: "exaurir",
          actorId: attacker.id,
          targetId: target.id,
          nonlethal: true,
          dice: diceFromRolls(6, exaurirRoll.rolls),
          bonus: 0,
          total: exaurirRoll.total,
          message: `Exaurir (+${exaurirDice}d6): +${exaurirRoll.total} de dano não letal.`,
        });
      }
    }
  }

  const v8 = !spellHitOnly && !hasAntimagicSuppressionAt(state,attacker)&&!hasAntimagicSuppressionAt(state,target) ? validWeaponV8Certificate(attacker,attack) : undefined;
  const equipmentV2Hit = suppressWeaponRiders ? null : resolveWeaponV2Hit(attacker, attack, target, weaponConfirmation);
  const vorpal = !suppressWeaponRiders&&!nonlethal ? vorpalOutcome(attacker,attack,target,d20,weaponConfirmation) : "none";
  const alignAuthorization=state.alignWeaponMesaRunId ? attacker.activeEffects?.some(e=>e.alignedWeapon?.instanceId===attack.equipmentPhysicalInstanceId&&e.mesaAlignWeaponCarry&&state.alignWeaponMesaVerifiedEffects?.[attacker.id]?.includes(e.id)) : state.alignWeaponPilot;
  const alignedTags = alignAuthorization ? alignedWeaponDrTags(attacker,attack,hasAntimagicSuppressionAt(state,attacker)) : [];
  const ki=kiStrikeDrQualifiers(attacker,attack,hasAntimagicSuppressionAt(state,attacker)||hasAntimagicSuppressionAt(state,target));
  const weaponAlignmentTags = [...new Set([...(equipmentV2Hit?.alignmentBypass ?? []),...alignedTags,...(ki.lawful?["lawful" as const]:[])])];
  const attackDamageOpts: DamageOptions = {
    ...(weaponAlignmentTags.length ? {weaponAlignmentTags} : {}),
    damageType: attack.damageType,
    attackKind: attack.kind,
    magical:
      Boolean(attack.magical) || ki.magic ||
      isAttackMagicalFromEffects(attacker, attack) ||
      (attack.kind === "natural" && hasMagicNaturalAttacks(attacker)),
    ...(ki.adamantine?{adamantineDrBypass:true}:{}),
    ...(attack.material ? { material: attack.material } : {}),
  };
  let dealt = 0;
  if (nonlethal) {
    const nlRes = hurtNonlethal(state, target, damage, attackDamageOpts);
    dealt = nlRes.dealt;
    if (nlRes.immune) {
      log(state, {
        type: "info",
        tag: "nonlethal",
        actorId: attacker.id,
        targetId: target.id,
        nonlethal: true,
        message: `${target.name} é imune a dano não letal (0 de dano não letal).`,
      });
    } else {
      const drLabel = appliedDrLabel(target, damage, dealt, attackDamageOpts);
      log(state, {
        type: "damage",
        tag: "nonlethal",
        actorId: attacker.id,
        targetId: target.id,
        nonlethal: true,
        nonlethalTotal: target.nonlethalDamage ?? 0,
        dice: damageDice,
        bonus: damage - sumDice(damageDice),
        total: damage,
        dealt,
        ...(drLabel ? { drLabel } : {}),
        message: damageText({
          name: target.name,
          amount: damage,
          dealt,
          drLabel,
          nonlethal: true,
          nonlethalTotal: listedNonlethal(target),
          hp: listedHp(target),
        }),
      });
    }

    // Ataque Incapacitante (Justiciar 2º+ — Complete Warrior, p. 60):
    // 1 ponto de dano real de Força (applyAbilityDamage) quando Exaurir acerta e causa dano.
    if (exaurirTriggered && (attacker.justiciarLevel ?? 0) >= 2 && dealt > 0) {
      const strRes = applyAbilityDamage(target, "str", 1);
      log(state, {
        type: "ability-damage",
        tag: "crippling-strike",
        actorId: attacker.id,
        targetId: target.id,
        total: 1,
        message: `Ataque Incapacitante: ${target.name} sofre 1 ponto de dano de Força (Força efetiva ${strRes.remainingScore}).`,
      });
      if (strRes.paralyzed) {
        log(state, {
          type: "condition",
          actorId: attacker.id,
          targetId: target.id,
          tag: "paralyzed",
          message: `${target.name} chegou a Força 0 e fica paralisado!`,
        });
      }
    }
  } else {
    dealt = hurt(state, target, damage, attackDamageOpts);
    const drLabel = appliedDrLabel(target, damage, dealt, attackDamageOpts);
    log(state, {
      type: "damage",
      actorId: attacker.id,
      targetId: target.id,
      dice: damageDice,
      bonus: damage - sumDice(damageDice),
      total: damage,
      dealt,
      ...(drLabel ? { drLabel } : {}),
      message: damageText({ name: target.name, amount: damage, dealt, drLabel, hp: listedHp(target) }),
    });
  }

  if(!spellHitOnly&&!nonlethal&&!opts.aoo&&!opts.charge&&dealt>0){
    storageStrikeWitness?.(attacker.id,target.id,attack.id,dealt);
  }

  if(weaponV7?.propertyIds.includes("ability-weap-wounding")&&!nonlethal){
    const before=[...(target.activeEffects??[])],hpBefore=target.hp;
    const outcome=applyWounding(target,dealt);
    if(outcome?.applied){
      log(state,{type:"ability-damage",tag:"equipment-v7-wounding",actorId:attacker.id,targetId:target.id,total:1,message:`Sanguinária: ${target.name} sofre 1 dano CON (CON ${outcome.remainingScore}, PV máximos ${target.maxHp}).`});
      if(hasCondition(target,"dead")){
        revertTransformationIfDead(state,target);
        revertSizeGrowthEffectsOnCombatant(state,target,before);
        target.hp=Math.min(-10,target.hp);syncVitalConditions(target);
        reconcileShieldOtherLinks(state,ev=>log(state,ev));
        for(const unit of releaseEngulfedBy(state,target.id))log(state,{type:"condition-end",targetId:unit.id,message:`${unit.name} se liberta após a queda de ${target.name}.`});
        cleanupInvalidHolds(state);
      }
      if(target.pendingSpellCast&&!canAct(target))cancelPendingSpellCast(state,target,"incapacitado por Sanguinária");
      noteDown(state,target,hpBefore);
    }
  }
  if(weaponV7?.propertyIds.includes("ability-weap-thundering")&&weaponConfirmation==="confirmed"&&!hasCondition(target,"dead")&&!sonicBlocked(state,target)){
    const rolled=rollDice(rng,`${weaponV7.critMultiplier-1}d8`);
    const sonicDealt=hurt(state,target,rolled.total,{damageType:"sonic",ignoreDr:true});
    log(state,{type:"damage",tag:"equipment-v7-thundering",actorId:attacker.id,targetId:target.id,dice:diceFromRolls(8,rolled.rolls),total:rolled.total,dealt:sonicDealt,message:damageText({name:target.name,amount:sonicDealt,source:"Trovejante (sônico)",hp:listedHp(target)})});
    if(canThunderingDeafen(state,target)){
      const ctx:SaveContext={source:"ability",sourceLabel:"Trovejante"};
      if(state.interactiveRolls?.enabled&&shouldPromptInteractiveRollForCombatant(state,target)){
        const bd=effectiveSaveBreakdown(target,"fort",ctx),banner=saveBannerText("fort","Trovejante","ability");
        enqueuePendingRoll(state.interactiveRolls,{kind:"save",subkind:"fort",actor:target,dieSides:20,bonus:bd.total,modifiers:bd.modifiers,dc:14,saveType:"fort",visibility:"owner-and-gm",sourceActorId:attacker.id,sourceActorName:attacker.name,sourceRef:"equipment-v7-thundering",title:banner.title,narrative:banner.narrative,tooltip:banner.tooltip,nowMs:activeActionOptions?.nowMs,continuation:{kind:"equipment-v7-thundering-save",casterId:attacker.id,targetId:target.id,rulesVersion:effectiveRulesVersion(state)}});
      }else{
        const res=resolveSavingThrow(rng,target,"fort",14,ctx,{actorId:attacker.id,naturalAuto:true,rulesVersion:effectiveRulesVersion(state),dynamic:true});
        log(state,{type:"save",tag:"equipment-v7-thundering-save",actorId:attacker.id,targetId:target.id,saveType:"fort",dice:res.outcome.dice,dc:14,total:res.total,check:res.outcome,message:`Trovejante: Fortitude ${res.total} contra CD 14 — ${res.passed?"resiste":"falhou"}.`});
        if(!res.passed&&!res.immune&&applyThunderingDeafness(state,target,attacker.id))log(state,{type:"condition",tag:"deafened",targetId:target.id,message:`${target.name} sofre surdez permanente (Trovejante).`});
      }
    }
  }

  // Dano elemental adicional da ficha/encantamento (ex.: Flamejante +1d6 fogo, ácido da Gelatina Ocre):
  // não multiplica em crítico e NUNCA é convertido automaticamente em dano não letal.
  // Certified V2 replaces the legacy single packet rather than adding to it.
  // Separate energy packets use the canonical hurt/energy mitigation path.
  // Holy's extra damage is untyped and ignores RD, never multiplied on critical.
  if (equipmentV2Hit) {
    const labels = {flaming:"fogo (Flamejante)", frost:"frio (Congelante)", shock:"eletricidade (Elétrica)", holy:"Sagrada", unholy:"Profana", axiomatic:"Axiomática", anarchic:"Anárquica", "flaming-burst":"Explosão Flamejante", "icy-burst":"Explosão Gélida", "shocking-burst":"Explosão Elétrica"} as const;
    for (const packet of equipmentV2Hit.extraDamage) {
      if (target.hp <= -10 || hasCondition(target, "dead")) break;
      if (!Object.prototype.hasOwnProperty.call(labels, packet.property)) continue;
      const label = labels[packet.property as keyof typeof labels];
      const roll = rollDice(rng, `${packet.dice.count}d${packet.dice.sides}`);
      const amount = roll.total;
      const dealt = hurt(state,target,amount,{ignoreDr:true,...(packet.type === "untyped" ? {} : {damageType:packet.type})});
      log(state,{type:"damage",tag:"equipment-v2-"+packet.property,actorId:attacker.id,targetId:target.id,
        dice:diceFromRolls(packet.dice.sides,roll.rolls),bonus:0,total:amount,dealt,
        message:damageText({name:target.name,amount:dealt,source:label,hp:listedHp(target)})});
    }
  }
  if (
    (!attack.equipmentWeaponV2 || (attack.kind==="ranged"&&!suppressWeaponRiders&&!!validWeaponV2Certificate(attacker,attack))) && // preserve pre-existing legacy ranged elemental packet for verified manufactured weapon;
    (isTacticsV2(state) || Boolean(attack.elementalCommandWord)) &&
    attack.extraDamage &&
    target.hp > -10 &&
    !hasCondition(target, "dead")
  ) {
    const extra = attack.extraDamage;
    const extraSides = parseDice(extra.dice).sides;
    const extraRolled = rollDice(rng, extra.dice);
    const extraDice = diceFromRolls(extraSides, extraRolled.rolls);
    const extraAmount = Math.max(1, extraRolled.total);
    const extraDealt = hurt(state, target, extraAmount, { damageType: extra.type, ignoreDr: true });
    log(state, {
      type: "damage",
      actorId: attacker.id,
      targetId: target.id,
      dice: extraDice,
      bonus: extraAmount - sumDice(extraDice),
      total: extraAmount,
      dealt: extraDealt,
      message: damageText({
        name: target.name,
        amount: extraDealt,
        source: extra.label ?? extra.type,
        hp: listedHp(target),
      }),
    });
  }

  // Vicious triggers exactly once for the landed physical strike, independently
  // of confirmation, nonlethal weapon mode or physical RD. Source and opponent
  // are both damaged even if the normal strike already finished the opponent.
  if(v8?.propertyIds.includes(VICIOUS_ID)){
    const other=rollDice(rng,"2d6"),self=rollDice(rng,"1d6");
    const otherDealt=hasCondition(target,"dead")?0:hurt(state,target,other.total,{ignoreDr:true});
    log(state,{type:"damage",tag:"equipment-v8-vicious",actorId:attacker.id,targetId:target.id,
      dice:diceFromRolls(6,other.rolls),total:other.total,dealt:otherDealt,message:damageText({name:target.name,amount:otherDealt,source:"Vicious",hp:listedHp(target)})});
    const ownDealt=hasCondition(attacker,"dead")?0:hurt(state,attacker,self.total,{ignoreDr:true});
    log(state,{type:"damage",tag:"equipment-v8-vicious-self",actorId:attacker.id,targetId:attacker.id,
      dice:diceFromRolls(6,self.rolls),total:self.total,dealt:ownDealt,message:damageText({name:attacker.name,amount:ownDealt,source:"Vicious (retorno)",hp:listedHp(attacker)})});
  }
  if(v8?.propertyIds.includes(DISRUPTION_ID)&&disruptionTarget(target)){
    const hitLogIndex=state.log.length;
    log(state,{type:"info",tag:"equipment-v8-disruption-trigger",actorId:attacker.id,targetId:target.id,message:"Disruption: morto-vivo atingido."});
    const continuation:DisruptionContinuation={kind:"weapon-disruption-save",attackerId:attacker.id,targetId:target.id,instanceId:v8.instanceId,attackId:attack.id,hitLogIndex};
    if(state.interactiveRolls?.enabled&&shouldPromptInteractiveRollForCombatant(state,target)){
      const bd=effectiveSaveBreakdown(target,"will",disruptionSaveContext),banner=saveBannerText("will","Disruption","ability");
      enqueuePendingRoll(state.interactiveRolls,{kind:"save",subkind:"will",actor:target,dieSides:20,bonus:bd.total,modifiers:bd.modifiers,
        dc:DISRUPTION_DC,saveType:"will",visibility:"owner-and-gm",sourceActorId:attacker.id,sourceActorName:attacker.name,sourceRef:DISRUPTION_ID,
        title:banner.title,narrative:banner.narrative,tooltip:banner.tooltip,nowMs:activeActionOptions?.nowMs,continuation});
    }else resolveDisruption(state,continuation,rng,{log:ev=>log(state,ev),kill:t=>killInstantDeath(state,t,attacker.id,"Disruption")});
  }

  if(vorpal==="sever"&&!hasCondition(target,"dead")){
    killInstantDeath(state,target,attacker.id,"Vorpal (20 natural confirmado)");
  }else if(vorpal==="unverified"&&!hasCondition(target,"dead")){
    log(state,{type:"info",tag:"equipment-v3-vorpal-adjudication",actorId:attacker.id,targetId:target.id,
      message:"Vorpal: 20 natural confirmado; anatomia da criatura requer adjudicação."});
  }

  // Escudo Infernal (Hellfire Warlock 3, ação imediata reativa a ataque corpo a corpo — somente com consentimento explícito)
  if (!ranged && !hasCondition(target, "dead") && target.hp > 0 && !state.pendingHellfireShield) {
    const pendingShield = buildPendingHellfireShield(target, attacker);
    if (pendingShield) {
      const requiresConsent =
        activeActionOptions?.aooMode === "prompt" ||
        target.team === "party" ||
        Boolean(target.ownerId);
      if (requiresConsent) {
        state.pendingHellfireShield = pendingShield;
        log(state, {
          type: "info",
          actorId: target.id,
          targetId: attacker.id,
          tag: "hellfire-shield-window",
          message: `${target.name} pode ativar Escudo Infernal contra ${attacker.name} (ação imediata, custo: 1 dano CON, ${pendingShield.damageDice}, Ref CD ${pendingShield.saveDc} metade).`,
        });
      } else {
        resolveHellfireShieldBlast(state, target, attacker, rng, warlockHooks());
      }
    }
  }

  const hasTripAbility =
    Boolean(attack.trip) ||
    Boolean(
      isTacticsV2(state) &&
        attacker.abilitiesSpec?.some(
          (spec) =>
            spec.effect.kind === "trip" &&
            (!spec.attackIds || spec.attackIds.includes(attack.id)),
        ),
    );

  // On new transformed forms, the explicit "off" choice declines optional
  // extraordinary maneuvers, including trip; poison/damage are unaffected.
  if (hasTripAbility && !(usesVersionedTransformedAbilities(state, attacker) && opts.grabIntent === "off")) {
    if (isTacticsV2(state)) {
      if (canTripTarget(attacker, target)) {
        if (
          state.interactiveRolls?.enabled &&
          !activeActionOptions?.bypassInteractivePrompt &&
          (isDualHumanOpposed(state, attacker, target) || shouldPromptVersionedNaturalOpposedInitiator(state, attacker, target))
        ) {
          const tripAtkSize =
            attacker.size === "fine" ? -16 : attacker.size === "diminutive" ? -12 : attacker.size === "tiny" ? -8 : attacker.size === "small" ? -4 : attacker.size === "large" ? 4 : attacker.size === "huge" ? 8 : attacker.size === "gargantuan" ? 12 : attacker.size === "colossal" ? 16 : 0;
          const tripDefSize =
            target.size === "fine" ? -16 : target.size === "diminutive" ? -12 : target.size === "tiny" ? -8 : target.size === "small" ? -4 : target.size === "large" ? 4 : target.size === "huge" ? 8 : target.size === "gargantuan" ? 12 : target.size === "colossal" ? 16 : 0;
          const atkStr = abilityModifier(abilityScore(attacker, "str"));
          const atkFeat = hasFeat(attacker, "improved-trip") ? 4 : 0;
          const atkBonus = atkStr + tripAtkSize + atkFeat;
          const atkMods: RollModifier[] = [{ label: "Força", value: atkStr }];
          if (tripAtkSize !== 0) atkMods.push({ label: "tamanho", value: tripAtkSize });
          if (atkFeat !== 0) atkMods.push({ label: "Derrubar Aprimorado", value: atkFeat });
          const defStr = abilityModifier(abilityScore(target, "str"));
          const defDex = abilityModifier(abilityScore(target, "dex"));
          const defBest = Math.max(defStr, defDex);
          const defStatLabel = defDex > defStr ? "Destreza" : "Força";
          const stab = target.tripStabilityBonus ?? 0;
          const defBonus = defBest + tripDefSize + stab;
          const defMods: RollModifier[] = [{ label: defStatLabel, value: defBest }];
          if (tripDefSize !== 0) defMods.push({ label: "tamanho", value: tripDefSize });
          if (stab !== 0) defMods.push({ label: "estabilidade", value: stab });
          enqueuePendingRoll(state.interactiveRolls, {
            kind: "opposed",
            subkind: "trip",
            actor: attacker,
            dieSides: 20,
            bonus: atkBonus,
            modifiers: atkMods,
            dcVisibility: "hidden",
            sourceActorId: target.id,
            sourceActorName: target.name,
            title: `Derrubar — ${target.name}!`,
            narrative: `${attacker.name} tenta derrubar ${target.name}! Role Força (sem BBA).`,
            tooltip: shouldPromptVersionedNaturalOpposedInitiator(state, attacker, target)
              ? "Derrubar: você rola Força; o defensor automático rola depois, na mesma resolução."
              : "Derrubar (SRD 3.5): ambos os jogadores rolam seus dados separadamente.",
            nowMs: activeActionOptions?.nowMs,
            continuation: {
              kind: "opposed-dual-human-initiator",
              maneuverKind: "trip",
              ...(shouldPromptVersionedNaturalOpposedInitiator(state, attacker, target) ? {autoResolveDefender:true as const} : {}),
              opposedCheckKind: "trip",
              attackerId: attacker.id,
              defenderId: target.id,
              attackerBonus: atkBonus,
              defenderBonus: defBonus,
              attackerSkillLabel: "Força",
              defenderSkillLabel: defStatLabel,
              defenderModifiers: defMods,
              sourceLabel: `${attacker.name} · Derrubar`,
            },
          });
        } else if (
          state.interactiveRolls?.enabled &&
          shouldPromptInteractiveRollForCombatant(state, target) &&
          !activeActionOptions?.bypassInteractivePrompt
        ) {
          const tripAtkSize =
            attacker.size === "fine" ? -16 : attacker.size === "diminutive" ? -12 : attacker.size === "tiny" ? -8 : attacker.size === "small" ? -4 : attacker.size === "large" ? 4 : attacker.size === "huge" ? 8 : attacker.size === "gargantuan" ? 12 : attacker.size === "colossal" ? 16 : 0;
          const tripDefSize =
            target.size === "fine" ? -16 : target.size === "diminutive" ? -12 : target.size === "tiny" ? -8 : target.size === "small" ? -4 : target.size === "large" ? 4 : target.size === "huge" ? 8 : target.size === "gargantuan" ? 12 : target.size === "colossal" ? 16 : 0;
          const atkBonus =
            abilityModifier(abilityScore(attacker, "str")) +
            tripAtkSize +
            (hasFeat(attacker, "improved-trip") ? 4 : 0);
          const defStr = abilityModifier(abilityScore(target, "str"));
          const defDex = abilityModifier(abilityScore(target, "dex"));
          const defBest = Math.max(defStr, defDex);
          const defStatLabel = defDex > defStr ? "Destreza" : "Força";
          const stab = target.tripStabilityBonus ?? 0;
          const defBonus = defBest + tripDefSize + stab;
          const mods: RollModifier[] = [{ label: defStatLabel, value: defBest }];
          if (tripDefSize !== 0) mods.push({ label: "tamanho", value: tripDefSize });
          if (stab !== 0) mods.push({ label: "estabilidade", value: stab });
          enqueuePendingRoll(state.interactiveRolls, {
            kind: "opposed",
            subkind: "trip",
            actor: target,
            dieSides: 20,
            bonus: defBonus,
            modifiers: mods,
            dcVisibility: "hidden",
            sourceActorId: attacker.id,
            sourceActorName: attacker.name,
            title: "Derrubar — Manter o equilíbrio!",
            narrative: `${attacker.name} tenta derrubar ${target.name}! Role ${defStatLabel} para permanecer de pé.`,
            tooltip: "Derrubar (SRD 3.5): teste oposto de Força/Destreza sem BBA. Empate favorece maior modificador.",
            nowMs: activeActionOptions?.nowMs,
            continuation: {
              kind: "opposed-trip-defend",
              attackerId: attacker.id,
              targetId: target.id,
              attackerBonus: atkBonus,
              targetBonus: defBonus,
              sourceLabel: `${attacker.name} · Derrubar`,
            },
          });
        } else {
        const check = resolveTripCheck(rng, attacker, target);
        const summary = formatOpposedCheck({
          actorName: attacker.name,
          targetName: target.name,
          actorRoll: check.actorRoll,
          actorBonus: check.actorBonus,
          actorTotal: check.actorTotal,
          targetRoll: check.targetRoll!,
          targetBonus: check.targetBonus!,
          targetTotal: check.targetTotal!,
          rerolls: check.rerolls,
        });
        if (check.winner === "actor") {
          addCondition(target, "prone");
          log(state, {
            type: "trip",
            actorId: attacker.id,
            targetId: target.id,
            dice: [{ sides: 20, value: check.actorRoll }],
            bonus: check.actorBonus,
            total: check.actorTotal,
            opposed: check,
            message: `${target.name} foi derrubado (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
          });
        } else {
          log(state, {
            type: "trip-fail",
            actorId: attacker.id,
            targetId: target.id,
            dice: [{ sides: 20, value: check.actorRoll }],
            bonus: check.actorBonus,
            total: check.actorTotal,
            opposed: check,
            message: `${target.name} resiste à tentativa de derrubar (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
          });
        }
        }
      }
    } else if (target.hp > 0 && !hasCondition(target, "prone")) {
      const trip = rollD20(rng) + effectiveBab(attacker) + strMod + SIZE_ATTACK_MOD[attacker.size];
      const defend =
        rollD20(rng) +
        effectiveBab(target) +
        Math.max(abilityModifier(target.abilities.str), abilityModifier(target.abilities.dex)) +
        SIZE_ATTACK_MOD[target.size];
      if (trip >= defend) {
        addCondition(target, "prone");
        log(state, {
          type: "trip",
          actorId: attacker.id,
          targetId: target.id,
          message: `${target.name} foi derrubado.`,
        });
      }
    }
  }

  if (!usesSrdSleepWake(state) && hasCondition(target, "sleeping") && dealt > 0) {
    removeCondition(target, "sleeping");
    syncVitalConditions(target);
  }

  // Improved Grab / Adesivo pós-acerto (tactics-v2+). Não dispara em AoO durante deslocamento.
  if (isTacticsV2(state) && !opts.aoo) {
    tryPostHitGrabOrAdhesive(state, attacker, target, attack, rng, opts.grabIntent);
  }
  // Habilidades de monstro com teste de resistência pós-acerto (checks-v3, ex.: Paralisia do Carniçal) e Venenos (Onda M3).
  if (isChecksV3(state) && !opts.aoo) {
    tryPostHitSaveEffect(state, attacker, target, attack, rng);
  }
  if (isTacticsV2(state) && !opts.aoo) {
    tryPostHitPoison(state, attacker, target, attack, rng, nonlethal ? 0 : dealt);
  }

  if (!opts.aoo && !opts.forbidExtraAttacks && !ranged && !mightyTargetWasDown && foeDown(target) && (!v8 || (canAct(attacker)&&!hasCondition(attacker,"disabled")))) {
    tryCleave(state, attacker, target, attack, rng, opts.damageMode,{iterativePenalty,attackPenalty:stylePenalty+charge});
  }
  if (!opts.aoo && !opts.forbidExtraAttacks && canSpringAttack(attacker, ranged)) {
    attacker.springTargetId = target.id;
  }

  checkEnd(state);
}

/** Trusted host primitive for a non-damaging ranged-touch spell. Never an
 * action ingress: no slot/turn mutation here; its caller owns cast authorization,
 * exact occurrence, perception and the P3 continuation lifecycle. */
export function resolveNonDamagingSpellRay(
  state: CombatState, casterId: string, targetId: string,
  spell: {id:string;name:string}, rangeFeet: number, rng: Rng,
): boolean {
  const caster = state.combatants.find(c => c.id === casterId);
  const target = state.combatants.find(c => c.id === targetId);
  if (!caster || !target || caster.id === target.id || !canAct(caster) || !isTargetableEnemy(target) ||
      !Number.isFinite(rangeFeet) || rangeFeet <= 0 || combatDistanceFeet(state, caster, target) > rangeFeet ||
      !hasCombatantLineOfEffect(state, caster, target) || combatCoverBonus(state, caster, target, {melee:false}) >= 99) return false;
  let struck = false;
  resolveAttack(state, caster, target, {
    id: spell.id, name: spell.name, kind: "ranged-touch", damage: "1d1-1", damageType: "magic",
    critRange: 20, critMultiplier: 1, rangeIncrement: rangeFeet, reachFeet: rangeFeet, attackBonus: 0, damageBonus: 0,
  }, rng, {skipProvoke:true, onNonDamagingRayHit: () => { struck = true; }});
  return struck;
}

/** Host-only ray that may confirm a critical for a non-HP spell effect. */
export function resolveCriticalNonDamagingSpellRay(state:CombatState,casterId:string,targetId:string,spell:{id:string;name:string},rangeFeet:number,rng:Rng):{hit:boolean;criticalConfirmed:boolean}{
 const caster=state.combatants.find(c=>c.id===casterId),target=state.combatants.find(c=>c.id===targetId);
 let result={hit:false,criticalConfirmed:false};
 if(!caster||!target||caster.id===target.id||!canAct(caster)||!isTargetableEnemy(target)||
  !Number.isFinite(rangeFeet)||rangeFeet<=0||combatDistanceFeet(state,caster,target)>rangeFeet||
  !hasCombatantLineOfEffect(state,caster,target)||combatCoverBonus(state,caster,target,{melee:false})>=99)return result;
 resolveAttack(state,caster,target,{id:spell.id,name:spell.name,kind:"ranged-touch",damage:"1d1-1",damageType:"magic",
  critRange:20,critMultiplier:2,rangeIncrement:rangeFeet,reachFeet:rangeFeet,attackBonus:0,damageBonus:0},rng,
  {skipProvoke:true,confirmNonDamagingRayCrit:true,onNonDamagingRayHit:criticalConfirmed=>{result={hit:true,criticalConfirmed};}});
 return result;
}

/** Same hit-only canonical primitive, melee touch; no damage/crit/riders. */
export function resolveNonDamagingSpellTouch(state:CombatState,casterId:string,targetId:string,spell:{id:string;name:string},rng:Rng):boolean{
 const caster=state.combatants.find(c=>c.id===casterId),target=state.combatants.find(c=>c.id===targetId);
 if(!caster||!target||!canAct(caster)||caster.id===target.id||!isTargetableEnemy(target)||
  combatDistanceFeet(state,caster,target)>caster.reachFeet||!hasCombatantLineOfEffect(state,caster,target)||
  combatCoverBonus(state,caster,target,{melee:true})>=99)return false;
 let hit=false;
 resolveAttack(state,caster,target,{id:spell.id,name:spell.name,kind:"touch",damage:"1d1-1",damageType:"magic",
   critRange:20,critMultiplier:1,reachFeet:caster.reachFeet,rangeIncrement:0,attackBonus:0,damageBonus:0},rng,
   {skipProvoke:true,onNonDamagingRayHit:()=>{hit=true;}});
 return hit;
}

function foeDown(target: Combatant): boolean {
  return (
    hasCondition(target, "dead") ||
    target.hp <= 0 ||
    (hasCondition(target, "unconscious") && !hasCondition(target, "sleeping")) ||
    Boolean(target.restraint)
  );
}

function engagedInMelee(state: CombatState, attacker: Combatant, target: Combatant): boolean {
  return state.combatants.some(
    (other) =>
      other.id !== attacker.id &&
      other.id !== target.id &&
      other.team !== target.team &&
      !hasCondition(other, "dead") &&
      other.hp > -10 &&
      combatDistanceFeet(state, other, target) <= 5,
  );
}

function tryCleave(
  state: CombatState,
  attacker: Combatant,
  fallen: Combatant,
  attack: AttackProfile,
  rng: Rng,
  damageMode?: "lethal" | "nonlethal",
  inherited?: {iterativePenalty:number;attackPenalty:number},
): void {
  if (!hasFeat(attacker, "cleave") && !hasFeat(attacker, "great-cleave")) return;
  const used = attacker.cleavesUsed ?? 0;
  const mighty=!hasAntimagicSuppressionAt(state,attacker)&&validWeaponV10Certificate(attacker,attack)?.propertyIds.includes(MIGHTY_CLEAVING_ID);
  if (!hasFeat(attacker, "great-cleave") && used >= (mighty?2:1)) return;
  if(mighty&&(!canAct(attacker)||hasCondition(attacker,"disabled")||state.pendingAoo||state.pendingHellfireShield||state.interactiveRolls?.pending.some(r=>r.status==="pending")))return;
  const next = state.combatants
    .filter(
      (enemy) =>
        enemy.team !== attacker.team &&
        enemy.id !== fallen.id &&
        !hasCondition(enemy, "dead") &&
        enemy.hp > 0 &&
        !foeDown(enemy) &&
        canCombatantMeleeReach(state, attacker, enemy, attack.reachFeet) &&
        (!mighty||(canTargetSingleConditionSpell(state,attacker,enemy)&&!hideWardBlocksObserver(state,attacker.id,enemy.id)&&hasCombatantLineOfSight(state,attacker,enemy)&&hasCombatantLineOfEffect(state,attacker,enemy)&&
          (used===0||!hasAntimagicSuppressionAt(state,enemy)))),
    )
    .sort((a, b) => mighty?a.id.localeCompare(b.id):a.hp - b.hp)[0];
  if (!next) return;
  attacker.cleavesUsed = used + 1;
  log(state, {
    type: "cleave",
    ...(mighty&&used===1&&!hasFeat(attacker,"great-cleave")?{tag:"equipment-v10-mighty-cleaving"}:{}),
    actorId: attacker.id,
    targetId: next.id,
    message: `${attacker.name} trespassa e ataca ${next.name}.`,
  });
  resolveAttack(state, attacker, next, attack, rng, {
    skipProvoke: true,
    cleave: true,
    damageMode,
    ...(mighty?inherited:{}),
  });
}

function resolveNaturalFullAttack(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  opts: { charge?: boolean } = {},
): void {
  const flesh=isFleshrakerMm3Actor(state,actor);
  const rawSteps: FullAttackSequenceStep[] =
    action.sequence && action.sequence.length > 0
      ? action.sequence
      : availableNaturalSlots(state, actor).map((slot) => ({
          slotId: slot.id,
          attackId: slot.attackId,
          targetId: action.targetId ?? "",
          grabIntent: action.grabIntent,
        }));

  const steps=action.sequence?.length?rawSteps:selectFleshrakerSteps(state,actor,rawSteps,action.attackId==="bite"?"bite":"tail");
  const rendSpec = findRendAbility(actor);
  const rendHitsByTarget = new Map<string, number>();
  const distinctRendHitsByTarget = new Map<string, Set<string>>();
  const distinctRend = usesVersionedTransformedAbilities(state, actor);

  const usedSlots = new Set<string>();
  for (const step of steps) {
    if (state.status !== "active" || !canAct(actor)||flesh&&(state.pendingAoo||state.pendingHellfireShield)) break;
    if (usedSlots.has(step.slotId)) continue;
    if (isMemberOccupied(state, actor.id, step.slotId)) continue;
    const attack = actor.attacks.find((a) => a.id === step.attackId);
    if (!attack) continue;
    usedSlots.add(step.slotId);

    let target = state.combatants.find((c) => c.id === step.targetId);
    if (
      !target ||
      !isTargetableEnemy(target) ||
      !canCombatantMeleeReach(state, actor, target, attack.reachFeet)
    ) {
      if(flesh&&opts.charge)continue; // Bote never retargets a charge.
      // Se o primeiro alvo caiu, escolhe determinísticamente outro alvo legal alcançável para os slots remanescentes.
      target = state.combatants
        .filter(
          (enemy) =>
            enemy.team !== actor.team &&
            isTargetableEnemy(enemy) &&
            canCombatantMeleeReach(state, actor, enemy, attack.reachFeet) &&
            canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed&&
            (!flesh||canUseFleshrakerSecondary(state,actor,attack.id,enemy.id)&&(activeActionOptions?.isTargetDetectable?.(actor,enemy,state)??true)),
        )
        .sort(
          (a, b) =>
            combatDistanceFeet(state, actor, a) - combatDistanceFeet(state, actor, b) ||
            a.hp - b.hp ||
            a.id.localeCompare(b.id),
        )[0];
    }
    if (!target) continue;
    if (!canUseAttackInGrappleState(state, actor, attack, target.id).allowed||!canUseFleshrakerSecondary(state,actor,attack.id,target.id)) continue;

    const mark = state.log.length;
    resolveAttack(state, actor, target, attack, rng, {
      charge: opts.charge,
      skipProvoke: true,
      grabIntent: step.grabIntent ?? action.grabIntent,
      ...(flesh?{damageMode:action.damageMode}:{}),
    });

    if (
      rendSpec &&
      (!rendSpec.attackIds || rendSpec.attackIds.includes(attack.id)) &&
      state.log.slice(mark).some((e) => e.type === "hit" && e.actorId === actor.id && e.targetId === target!.id)
    ) {
      if (distinctRend) {
        // An extra slot/haste/duplicate profile never counts as a second claw.
        if (!rendSpec.attackIds?.includes(attack.id) || attack.id.startsWith("morphic-")) continue;
        const ids = distinctRendHitsByTarget.get(target.id) ?? new Set<string>();
        ids.add(attack.id);
        distinctRendHitsByTarget.set(target.id, ids);
        rendHitsByTarget.set(target.id, ids.size);
      } else {
        rendHitsByTarget.set(target.id, (rendHitsByTarget.get(target.id) ?? 0) + 1);
      }
    }
  }

  // Onda M2: Dilacerar (Rend) — se 2+ garras acertam o mesmo alvo, causa dano extra automático!
  if (rendSpec && rendSpec.effect.damage && state.status === "active") {
    const minHits = rendSpec.effect.minHits ?? 2;
    for (const [targetId, hitCount] of rendHitsByTarget) {
      if (hitCount < minHits) continue;
      const victim = state.combatants.find((c) => c.id === targetId);
      if (!victim || hasCondition(victim, "dead") || victim.hp <= -10) continue;
      const triggerDamage = effectiveTransformedTriggerSpec(state, actor, rendSpec).effect.damage ?? rendSpec.effect.damage;
      const parsed = parseDice(triggerDamage);
      const rolled = rollDice(rng, triggerDamage);
      const dice = diceFromRolls(parsed.sides, rolled.rolls);
      const amt = Math.max(1, rolled.total);
      const dealt = hurt(state, victim, amt, rendSpec.effect.damageType ?? "slashing");
      log(state, {
        type: "damage",
        actorId: actor.id,
        targetId: victim.id,
        sourceAbilityId: rendSpec.id,
        dice,
        bonus: amt - sumDice(dice),
        total: amt,
        dealt,
        message: `${actor.name} dilacera ${victim.name} (${rendSpec.name}): ${dealt} de dano (${listedHp(victim)}).`,
      });
      checkEnd(state);
    }
  }
}

function validateCustomMoveAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
): CombatAction | undefined {
  if (action.type !== "move" || !action.path || action.path.length < 2) return undefined;
  const tacticsV2 = isTacticsV2(state);
  if (tacticsV2 && holdsForCombatant(state, actor.id).length > 0) return undefined;
  if (hasCondition(actor, "prone") || hasCondition(actor, "disabled") || actor.usedFullRound) {
    return undefined;
  }
  const remaining = remainingMoveFeet(actor);
  if (remaining < 5) return undefined;
  const first = action.path[0]!;
  const last = action.path[action.path.length - 1]!;
  if (first.x !== actor.position.x || first.y !== actor.position.y) return undefined;
  if (action.destination && (action.destination.x !== last.x || action.destination.y !== last.y)) {
    return undefined;
  }
  if (last.x === actor.position.x && last.y === actor.position.y) return undefined;
  if (!isValidWalkPath(state, actor, action.path)) return undefined;
  const maxStep = Math.min(remaining, actor.speed);
  const cost = walkPathCost(state, actor, action.path);
  if (cost <= 0 || cost > maxStep) return undefined;
  return {
    type: "move",
    actorId: actor.id,
    path: action.path.map((p) => ({ x: p.x, y: p.y })),
    destination: { x: last.x, y: last.y },
  };
}

function validateCustomNaturalSequence(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
): boolean {
  if (!isTacticsV2(state) || action.type !== "full-attack" || !action.sequence || action.sequence.length === 0) {
    return false;
  }
  if (!canStartFullAttack(actor).allowed) return false;
  const slots = actor.naturalSlots ?? [];
  if (slots.length === 0) return false;
  const slotById = new Map(slots.map((s) => [s.id, s]));
  const occupied = occupiedMemberIds(state, actor.id);
  const seen = new Set<string>();
  const planned:FullAttackSequenceStep[]=[];
  for (const step of action.sequence) {
    const slot = slotById.get(step.slotId);
    if (!slot || slot.attackId !== step.attackId) return false;
    if (seen.has(step.slotId) || occupied.has(step.slotId)) return false;
    seen.add(step.slotId);
    const attack = actor.attacks.find((a) => a.id === step.attackId);
    const target = state.combatants.find((c) => c.id === step.targetId);
    if (!attack || !target || target.team === actor.team || !isTargetableEnemy(target)) return false;
    if (!canCombatantMeleeReach(state, actor, target, attack.reachFeet)) return false;
    if (!canUseAttackInGrappleState(state, actor, attack, target.id).allowed||!canUseFleshrakerSecondary(state,actor,attack.id,target.id,planned)) return false;
    planned.push(step);
  }
  return seen.size > 0;
}

function recordNaturalRendProgress(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  attack: AttackProfile,
  seq: CombatAttackSequence,
  logMark: number,
  rng: Rng,
): void {
  const rendSpec = findRendAbility(actor);
  if (!rendSpec || !rendSpec.effect.damage) return;
  if (rendSpec.attackIds && !rendSpec.attackIds.includes(attack.id)) return;
  const hitTarget = state.log
    .slice(logMark)
    .some((e) => e.type === "hit" && e.actorId === actor.id && e.targetId === target.id);
  if (!hitTarget) return;
  const hits = { ...(seq.rendHitsByTarget ?? {}) };
  let nextCount = (hits[target.id] ?? 0) + 1;
  if (usesVersionedTransformedAbilities(state, actor)) {
    if (!rendSpec.attackIds?.includes(attack.id) || attack.id.startsWith("morphic-")) return;
    const byTarget = { ...(seq.rendHitAttackIdsByTarget ?? {}) };
    const ids = new Set(byTarget[target.id] ?? []);
    ids.add(attack.id);
    byTarget[target.id] = [...ids];
    seq.rendHitAttackIdsByTarget = byTarget;
    nextCount = ids.size;
  }
  hits[target.id] = nextCount;
  seq.rendHitsByTarget = hits;
  const triggered = seq.rendTriggeredTargets ?? [];
  const minHits = rendSpec.effect.minHits ?? 2;
  if (
    nextCount >= minHits &&
    !triggered.includes(target.id) &&
    state.status === "active" &&
    !hasCondition(target, "dead") &&
    target.hp > -10
  ) {
    seq.rendTriggeredTargets = [...triggered, target.id];
    const triggerDamage = effectiveTransformedTriggerSpec(state, actor, rendSpec).effect.damage ?? rendSpec.effect.damage;
    const parsed = parseDice(triggerDamage);
    const rolled = rollDice(rng, triggerDamage);
    const dice = diceFromRolls(parsed.sides, rolled.rolls);
    const amt = Math.max(1, rolled.total);
    const dealt = hurt(state, target, amt, rendSpec.effect.damageType ?? "slashing");
    log(state, {
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      sourceAbilityId: rendSpec.id,
      dice,
      bonus: amt - sumDice(dice),
      total: amt,
      dealt,
      message: `${actor.name} dilacera ${target.name} (${rendSpec.name}): ${dealt} de dano (${listedHp(target)}).`,
    });
    checkEnd(state);
  }
}

function resolveManualOrInitialAttack(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  attack: AttackProfile,
  action: CombatAction,
  rng: Rng,
): void {
  const activeSeq = getActiveAttackSequence(state, actor);
  if (activeSeq) {
    if (action.style === "manyshot") {
      throw new Error("Tiro Múltiplo não pode ser usado durante uma sequência de ataque total.");
    }
    const nextSlot =
      activeSeq.source === "natural-multiattack"
        ? remainingNaturalSlotsForSequence(state, actor, activeSeq).find(
            (slot) => slot.attackId === attack.id,
          ) ?? remainingNaturalSlotsForSequence(state, actor, activeSeq)[0]
        : remainingWeaponSlotsForSequence(state,actor,activeSeq)[0];
    if (!nextSlot) {
      clearAttackSequence(actor);
      throw new Error("Não há mais ataques restantes nesta sequência.");
    }
    const resolvedAttack = actor.attacks.find((a) => a.id === nextSlot.attackId) ?? attack;
    // A partir do 2º ataque, compromete oficialmente a ação de rodada completa (SRD 3.5)
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    activeSeq.committed = true;
    activeSeq.pausedAfterTargetDown = false;

    logWeaponSpeedSlot(state,actor,nextSlot);
    const mark = state.log.length;
    resolveAttack(state, actor, target, resolvedAttack, rng, {
      skipProvoke: true,
      attackPenalty: activeSeq.stylePenalty,
      iterativePenalty: nextSlot.penalty,
      grabIntent: action.grabIntent,
      damageMode: action.damageMode,
    });
    if (activeSeq.source === "natural-multiattack") {
      if (nextSlot.slotId) {
        activeSeq.usedNaturalSlotIds = Array.from(
          new Set([...(activeSeq.usedNaturalSlotIds ?? []), nextSlot.slotId]),
        );
      }
      recordNaturalRendProgress(state, actor, target, resolvedAttack, activeSeq, mark, rng);
    }

    activeSeq.cursor = activeSeq.source==="weapon-iterative"?nextSlot.index+1:activeSeq.cursor+1;
    activeSeq.revision += 1;
    const moreNatural =
      activeSeq.source === "natural-multiattack"
        ? remainingNaturalSlotsForSequence(state, actor, activeSeq).length > 0
        : remainingWeaponSlotsForSequence(state,actor,activeSeq).length>0;
    if (
      !moreNatural ||
      activeSeq.cursor >= activeSeq.slots.length ||
      state.status !== "active" ||
      !canAct(actor) ||
      hasCondition(actor, "disabled") ||
      hasCondition(actor, "staggered") ||
      isSlowed(actor)
    ) {
      clearAttackSequence(actor);
    } else {
      actor.attackSequence = activeSeq;
    }
    return;
  }

  // Primeiro ataque padrão (pode abrir sequência manual se elegível para ataque total pela regra 3.5)
  const eligibleForSequence = !action.style && canStartFullAttack(actor).allowed;
  const planned = eligibleForSequence
    ? buildCanonicalAttackSequenceSlots(state, actor, attack)
    : null;
  const mark = state.log.length;

  if (action.style === "manyshot") {
    resolveManyshot(state, actor, target, attack, rng);
  } else {
    resolveAttack(state, actor, target, attack, rng, {
      skipProvoke: true,
      grabIntent: action.grabIntent,
      damageMode: action.damageMode,
    });
  }
  spendStandardAction(actor);

  if (
    planned &&
    planned.slots.length > 1 &&
    state.status === "active" &&
    canAct(actor) &&
    !hasCondition(actor, "disabled") &&
    !hasCondition(actor, "staggered") &&
    !isSlowed(actor) &&
    !actor.restraint &&
    !hasCondition(actor, "pinned")
  ) {
    const opened: CombatAttackSequence = {
      round: state.round,
      turnIndex: state.turnIndex,
      revision: 1,
      source: planned.source,
      attackId: attack.id,
      stylePenalty: planned.stylePenalty,
      slots: planned.slots,
      cursor: 1,
      committed: false,
      ...(planned.source === "natural-multiattack" && planned.slots[0]?.slotId
        ? { usedNaturalSlotIds: [planned.slots[0].slotId] }
        : {}),
    };
    if (opened.source === "natural-multiattack") {
      recordNaturalRendProgress(state, actor, target, attack, opened, mark, rng);
      const stillHasNatural = remainingNaturalSlotsForSequence(state, actor, opened).length > 0;
      actor.attackSequence = stillHasNatural && state.status === "active" ? opened : undefined;
    } else {
      actor.attackSequence = opened;
    }
  } else {
    clearAttackSequence(actor);
  }
}

function sortWhirlwindTargets(
  actor: Combatant,
  primaryTarget: Combatant | undefined,
  foes: Combatant[],
): Combatant[] {
  if (foes.length <= 1) return [...foes];
  const primaryInList = primaryTarget && foes.some((f) => f.id === primaryTarget.id) ? primaryTarget : undefined;
  const startYaw = primaryInList
    ? Math.atan2(primaryInList.position.x - actor.position.x, primaryInList.position.y - actor.position.y)
    : (((actor.facing ?? 0) * Math.PI) / 180);
  const fullCircle = Math.PI * 2;
  const angleDelta = (foe: Combatant): number => {
    if (primaryInList && foe.id === primaryInList.id) return 0;
    const dx = foe.position.x - actor.position.x;
    const dz = foe.position.y - actor.position.y;
    if (dx === 0 && dz === 0) return 0;
    const targetYaw = Math.atan2(dx, dz);
    return (((startYaw - targetYaw) % fullCircle) + fullCircle) % fullCircle;
  };
  return [...foes].sort((a, b) => {
    const diff = angleDelta(a) - angleDelta(b);
    if (Math.abs(diff) > 1e-6) return diff;
    return a.id.localeCompare(b.id);
  });
}

function resolveBatchOrRemainingFullAttack(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  attack: AttackProfile,
  action: CombatAction,
  rng: Rng,
  opts: { aiAuto?: boolean } = {},
): void {
  const activeSeq = getActiveAttackSequence(state, actor);
  if (activeSeq) {
    if (action.style && action.style !== activeSeq.style) {
      throw new Error("Estilo incompatível com a sequência de ataque em andamento.");
    }
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    activeSeq.committed = true;
    activeSeq.pausedAfterTargetDown = false;

    const remaining =
      activeSeq.source === "natural-multiattack"
        ? remainingNaturalSlotsForSequence(state, actor, activeSeq)
        : remainingWeaponSlotsForSequence(state,actor,activeSeq);

    for (const slot of remaining) {
      if (state.status !== "active" || !canAct(actor)) break;
      if (foeDown(target) || target.hp <= -10) {
        activeSeq.pausedAfterTargetDown = true;
        break;
      }
      const resolvedAttack = actor.attacks.find((a) => a.id === slot.attackId);
      if (!resolvedAttack) break;
      if(slot.origin==="weapon-speed"&&!weaponSpeedAvailable(state,actor,resolvedAttack)){
        activeSeq.cursor=slot.index+1;
        continue;
      }
      if(!canUseFleshrakerSecondary(state,actor,resolvedAttack.id,target.id))continue;
      logWeaponSpeedSlot(state,actor,slot);
      const mark = state.log.length;
      resolveAttack(state, actor, target, resolvedAttack, rng, {
        skipProvoke: true,
        attackPenalty: activeSeq.stylePenalty,
        iterativePenalty: slot.penalty,
        grabIntent: action.grabIntent,
        damageMode: action.damageMode,
      });
      if (activeSeq.source === "natural-multiattack") {
        if (slot.slotId) {
          activeSeq.usedNaturalSlotIds = Array.from(
            new Set([...(activeSeq.usedNaturalSlotIds ?? []), slot.slotId]),
          );
        }
        recordNaturalRendProgress(state, actor, target, resolvedAttack, activeSeq, mark, rng);
      }
      activeSeq.cursor = activeSeq.source==="weapon-iterative"?slot.index+1:activeSeq.cursor+1;
      activeSeq.revision += 1;
      if(resolvedAttack.equipmentWeaponV8&&hasCondition(actor,"disabled"))break;
      if(state.interactiveRolls?.pending.some(r=>r.status==="pending"&&(r.continuation.kind==="weapon-disruption-save"||r.continuation.kind==="equipment-v7-thundering-save")))break;
    }

    const stillRemaining =
      activeSeq.source === "natural-multiattack"
        ? remainingNaturalSlotsForSequence(state, actor, activeSeq).length > 0
        : remainingWeaponSlotsForSequence(state,actor,activeSeq).length>0;
    if (
      opts.aiAuto ||
      !stillRemaining ||
      state.status !== "active" ||
      !canAct(actor) ||
      hasCondition(actor, "disabled")
    ) {
      clearAttackSequence(actor);
    } else {
      actor.attackSequence = activeSeq;
    }
    return;
  }

  // Lote completo novo (Total)
  if (action.style === "whirlwind") {
    const startFacing = actor.facing;
    const eligibleFoes = state.combatants.filter(
      (enemy) =>
        enemy.team !== actor.team &&
        isTargetableEnemy(enemy) &&
        !hideWardBlocksObserver(state, actor.id, enemy.id) &&
        canCombatantMeleeReach(state, actor, enemy, attack.reachFeet) &&
        combatCoverBonus(state, actor, enemy, { melee: true }) < 99 &&
        (!isTacticsV2(state) || canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed) &&
        (activeActionOptions?.isTargetDetectable?.(actor, enemy, state) ?? true),
    );
    const foes = sortWhirlwindTargets(actor, target, eligibleFoes);
    const presentationGroup: CombatPresentationGroup = {
      id: `whirlwind:r${state.round}:t${state.turnIndex}:a${state.actionLog.length}:l${state.log.length}`,
      kind: "whirlwind",
      actorId: actor.id,
      attackId: attack.id,
      reachFeet: attack.reachFeet,
    };
    for (const foe of foes) {
      if (state.status !== "active" || !canAct(actor)) break;
      const foeLogStart = state.log.length;
      resolveAttack(state, actor, foe, attack, rng, {
        skipProvoke: true,
        damageMode: action.damageMode,
        forbidExtraAttacks: true,
      });
      for (let i = foeLogStart; i < state.log.length; i++) {
        const ev = state.log[i]!;
        if (ev.targetId === foe.id && (ev.actorId === actor.id || ev.type === "down")) {
          ev.presentationGroup = presentationGroup;
        }
      }
      if(attack.equipmentWeaponV8&&hasCondition(actor,"disabled"))break;
    }
    actor.facing = startFacing;
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    clearAttackSequence(actor);
    return;
  }

  // Ataque total natural com sequência explícita ou IA automática preserva comportamento natural curado
  if (
    isTacticsV2(state) &&
    !action.style &&
    (action.sequence?.length || (opts.aiAuto && hasNaturalMultiAttack(actor)))
  ) {
    resolveNaturalFullAttack(state, actor, action, rng);
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    clearAttackSequence(actor);
    return;
  }

  const rapidStyle = action.style === "rapid-shot" ? "rapid-shot" : undefined;
  const planned = buildCanonicalAttackSequenceSlots(state, actor, attack, { style: rapidStyle });
  const seq: CombatAttackSequence = {
    round: state.round,
    turnIndex: state.turnIndex,
    revision: 0,
    source: planned.source,
    attackId: attack.id,
    ...(rapidStyle ? { style: rapidStyle } : {}),
    stylePenalty: planned.stylePenalty,
    slots: planned.slots,
    cursor: 0,
    committed: Boolean(rapidStyle),
  };

  for (const slot of seq.slots) {
    if (state.status !== "active" || !canAct(actor)) break;
    if (foeDown(target) || target.hp <= -10) {
      seq.pausedAfterTargetDown = true;
      break;
    }
    const resolvedAttack = actor.attacks.find((a) => a.id === slot.attackId) ?? attack;
    if(slot.origin==="weapon-speed"&&!weaponSpeedAvailable(state,actor,resolvedAttack)){
      seq.cursor=slot.index+1;
      continue;
    }
    if(!canUseFleshrakerSecondary(state,actor,resolvedAttack.id,target.id))continue;
    logWeaponSpeedSlot(state,actor,slot);
    const mark = state.log.length;
    resolveAttack(state, actor, target, resolvedAttack, rng, {
      skipProvoke: true,
      attackPenalty: seq.stylePenalty,
      iterativePenalty: slot.penalty,
      grabIntent: action.grabIntent,
      damageMode: action.damageMode,
    });
    if (seq.source === "natural-multiattack") {
      if (slot.slotId) {
        seq.usedNaturalSlotIds = Array.from(
          new Set([...(seq.usedNaturalSlotIds ?? []), slot.slotId]),
        );
      }
      recordNaturalRendProgress(state, actor, target, resolvedAttack, seq, mark, rng);
    }
    seq.cursor = seq.source==="weapon-iterative"?slot.index+1:seq.cursor+1;
    seq.revision += 1;
    if(resolvedAttack.equipmentWeaponV8&&hasCondition(actor,"disabled"))break;
    if(state.interactiveRolls?.pending.some(r=>r.status==="pending"&&(r.continuation.kind==="weapon-disruption-save"||r.continuation.kind==="equipment-v7-thundering-save")))break;
  }

  const stillRemaining =
    seq.source === "natural-multiattack"
      ? remainingNaturalSlotsForSequence(state, actor, seq).length > 0
      : remainingWeaponSlotsForSequence(state,actor,seq).length>0;

  if (
    opts.aiAuto ||
    !stillRemaining ||
    state.status !== "active" ||
    !canAct(actor) ||
    hasCondition(actor, "disabled") ||
    hasCondition(actor, "staggered") ||
    isSlowed(actor)
  ) {
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    clearAttackSequence(actor);
  } else {
    // Alvo caiu antes do fim do lote: mantém golpes remanescentes sem redirecionar automaticamente!
    const committed = seq.revision >= 2 || Boolean(seq.style) || Boolean(state.interactiveRolls?.pending.some(r=>r.status==="pending"&&(r.continuation.kind==="weapon-disruption-save"||r.continuation.kind==="equipment-v7-thundering-save")));
    seq.committed = committed;
    seq.pausedAfterTargetDown = true;
    if (committed) {
      actor.usedFullRound = true;
      actor.usedStandard = true;
      actor.usedMove = true;
    } else {
      spendStandardAction(actor);
    }
    actor.attackSequence = seq;
  }
}

function resolveGrappleStart(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  rng: Rng,
  opts: { initiatorHpBefore?: number; skipTouch?: boolean; preResolvedOpposed?: OpposedCheckSummary } = {},
): boolean {
  if (!opts.skipTouch) {
    if (!isTargetableEnemy(target) || !canAct(actor)) return false;
    if (opts.initiatorHpBefore !== undefined && actor.hp < opts.initiatorHpBefore) {
      log(state, {
        type: "grapple-fail",
        actorId: actor.id,
        targetId: target.id,
        message: `${actor.name} sofreu dano no ataque de oportunidade e perdeu a tentativa de agarrar ${target.name}.`,
      });
      return false;
    }
    const checkLegal = canStartBasicGrapple(state, actor, target);
    if (!checkLegal.allowed) {
      log(state, {
        type: "grapple-fail",
        actorId: actor.id,
        targetId: target.id,
        message: `${actor.name} não consegue agarrar ${target.name}: ${checkLegal.reason}.`,
      });
      return false;
    }
    faceToward(actor, target.position);

    // Passo 2 do SRD: ataque de toque corpo a corpo (com cobertura aplicável).
    const grappleCover = combatCoverBonus(state, actor, target, { melee: true });
    if (grappleCover >= 99) {
      log(state, {
        type: "grapple-fail",
        actorId: actor.id,
        targetId: target.id,
        message: `${actor.name} não consegue tocar ${target.name} para agarrar: cobertura total bloqueia a linha de efeito.`,
      });
      return false;
    }
    const strModTouch = abilityModifier(abilityScore(actor, "str"));
    const sizeMod = SIZE_ATTACK_MOD[actor.size];
    const touchBonus = effectiveBab(actor) + strModTouch + sizeMod;
    const touchD20 = rollD20(rng);
    const touchTotal = touchD20 + touchBonus;
    const touchAc = combatantAc(target, actor, "touch", grappleCover, { state, attackRange: "melee" });
    const touchHits = touchD20 !== 1 && (touchD20 === 20 || touchTotal >= touchAc);
    log(state, {
      type: touchHits ? "hit" : "miss",
      actorId: actor.id,
      targetId: target.id,
      attackKind: "touch",
      dice: [{ sides: 20, value: touchD20 }],
      bonus: touchBonus,
      dc: touchAc,
      total: touchTotal,
      cover: grappleCover,
      message: `${actor.name} tenta tocar ${target.name} para agarrar: d20 ${touchD20} ${touchBonus >= 0 ? `+ ${touchBonus}` : `− ${Math.abs(touchBonus)}`} = ${touchTotal} vs CA toque ${touchAc}${grappleCover > 0 ? ` (cobertura +${grappleCover})` : ""} → ${touchHits ? "acerto" : "erro"}.`,
    });
    if (!touchHits) return false;

    if (
      state.interactiveRolls?.enabled &&
      !activeActionOptions?.bypassInteractivePrompt &&
      !activeActionOptions?.aiAuto &&
      shouldPromptInteractiveRollForCombatant(state, actor)
    ) {
      const actorBonusPrompt = grappleModifier(actor);
      const targetBonusPrompt = grappleModifier(target);
      const dualHuman = isDualHumanOpposed(state, actor, target);
      enqueuePendingRoll(state.interactiveRolls, {
        kind: "opposed",
        subkind: "grapple",
        actor,
        dieSides: 20,
        bonus: actorBonusPrompt,
        modifiers: [{ label: "Agarrar", value: actorBonusPrompt }],
        dcVisibility: "hidden",
        sourceActorId: target.id,
        sourceActorName: target.name,
        title: `Agarrar — Prender ${target.name}!`,
        narrative: `Toque acertou ${target.name}! Role seu teste oposto de Agarrar (1d20 ${actorBonusPrompt >= 0 ? `+ ${actorBonusPrompt}` : `− ${Math.abs(actorBonusPrompt)}`}).`,
        tooltip: dualHuman
          ? "Teste oposto de Agarrar (SRD 3.5): ambos os jogadores rolam seus dados separadamente."
          : "Teste oposto de Agarrar (SRD 3.5): 1d20 + bônus de Agarrar contra o alvo.",
        nowMs: activeActionOptions?.nowMs,
        continuation: dualHuman
          ? {
              kind: "opposed-dual-human-initiator",
              maneuverKind: "grapple-start",
              opposedCheckKind: "grapple",
              attackerId: actor.id,
              defenderId: target.id,
              attackerBonus: actorBonusPrompt,
              defenderBonus: targetBonusPrompt,
              attackerSkillLabel: "Agarrar",
              defenderSkillLabel: "Agarrar",
              defenderModifiers: [{ label: "Agarrar", value: targetBonusPrompt }],
              action: { type: "grapple-start", actorId: actor.id, targetId: target.id },
            }
          : {
              kind: "combat-action-check",
              checkType: "grapple-start",
              action: { type: "grapple-start", actorId: actor.id, targetId: target.id },
              touchAlreadyHit: true,
              opponentId: target.id,
              opponentBonus: targetBonusPrompt,
            },
      });
      return true;
    }
  }

  const strMod = abilityModifier(abilityScore(actor, "str"));

  // Passo 3 do SRD: teste oposto de Agarrar.
  const actorBonus = grappleModifier(actor);
  const targetBonus = grappleModifier(target);
  const check = opts.preResolvedOpposed ?? resolveOpposedCheck(rng, "grapple", actorBonus, targetBonus);
  const summary = formatOpposedCheck({
    actorName: actor.name,
    targetName: target.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });

  if (check.winner !== "actor") {
    log(state, {
      type: "grapple-fail",
      actorId: actor.id,
      targetId: target.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} falha ao agarrar ${target.name} (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
    });
    return false;
  }

  // Passo 4 do SRD: estabelece vínculo, entra no espaço do alvo e causa dano desarmado.
  const hold: Hold = {
    id: nextHoldId(state),
    grapplerId: actor.id,
    targetId: target.id,
    mode: "normal",
    sourceAbilityId: "basic-grapple",
    initiatingAttackId: "unarmed",
    anchor: { ...target.position },
    escapeSquare: { ...actor.position },
    roundStarted: state.round,
  };
  state.holds = [...(state.holds ?? []), hold];
  actor.position = { ...target.position };
  syncGrappledConditions(state);

  log(state, {
    type: "grapple-hold",
    actorId: actor.id,
    targetId: target.id,
    holdId: hold.id,
    sourceAbilityId: "basic-grapple",
    dice: [{ sides: 20, value: check.actorRoll }],
    bonus: check.actorBonus,
    total: check.actorTotal,
    opposed: check,
    message: `${actor.name} agarra ${target.name} (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
  });

  const unarmedExpr = unarmedGrappleDamageDice(actor.size);
  const rolled = rollDice(rng, unarmedExpr);
  const sides = parseDice(unarmedExpr).sides;
  const dice = diceFromRolls(sides, rolled.rolls);
  const dmg = Math.max(1, rolled.total + strMod);
  const grappleOpts: DamageOptions = {
    damageType: "bludgeoning",
    magical: hasMagicNaturalAttacks(actor),
  };
  const dealt = hurt(state, target, dmg, grappleOpts);
  const drLabel = appliedDrLabel(target, dmg, dealt, grappleOpts);
  log(state, {
    type: "damage",
    actorId: actor.id,
    targetId: target.id,
    holdId: hold.id,
    dice,
    bonus: dmg - sumDice(dice),
    total: dmg,
    dealt,
    ...(drLabel ? { drLabel } : {}),
    message: damageText({ name: target.name, amount: dmg, dealt, drLabel, source: "agarrar", hp: listedHp(target) }),
  });

  const constrict = findConstrictAbility(actor);
  if (constrict && target.hp > 0 && !hasCondition(target, "dead")) {
    applyConstrictDamage(state, actor, target, constrict, rng);
  }
  checkEnd(state);
  return false;
}

function resolveGrappleEscape(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  preResolvedOpposed?: OpposedCheckSummary,
): void {
  // Escape de amarras/algemas (Algemar do Justiciar — Complete Warrior, p. 60).
  if (actor.restraint && (!action.holdId || action.holdId === "restraint")) {
    const restraint = actor.restraint;
    const useEa = action.escapeMethod === "escape-artist";
    const ea = useEa ? escapeArtistModifier(actor) : null;
    if (useEa && ea === null) {
      throw new Error("Arte da Fuga indisponível para esta ficha");
    }
    const dc = useEa ? restraint.useRopeDc : restraint.strengthDc;
    const bonus = useEa ? ea! : abilityModifier(abilityScore(actor, "str"))-weaponAlignmentNegativeLevels(actor);
    const roll = rollD20(rng);
    const total = roll + bonus;
    const ok = total >= dc;
    if (ok) {
      actor.restraint = undefined;
      removeCondition(actor, "helpless");
      syncVitalConditions(actor);
    }
    const label = useEa ? "Arte da Fuga" : "Força";
    log(state, {
      type: "grapple-escape",
      tag: "restraint-escape",
      actorId: actor.id,
      targetId: restraint.binderId,
      holdId: "restraint",
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      opposed: {
        kind: "restraint-break",
        actorRoll: roll,
        actorBonus: bonus,
        actorTotal: total,
        dc,
        winner: ok ? "actor" : "target",
      },
      message: ok
        ? `${actor.name} liberta-se de ${restraint.label} (${label} d20 ${roll} ${bonus >= 0 ? `+ ${bonus}` : `− ${Math.abs(bonus)}`} = ${total} vs CD ${dc}). Livre!`
        : `${actor.name} tenta se soltar de ${restraint.label} (${label} ${total} vs CD ${dc}), mas continua algemado/amarrado.`,
    });
    return;
  }

  // Escape de Engolfamento (ex.: Cubo Gelatinoso).
  if (hasCondition(actor, "engulfed") && actor.engulfedById && (!action.holdId || action.holdId === `engulf:${actor.engulfedById}`)) {
    const engulfer = state.combatants.find((c) => c.id === actor.engulfedById);
    const dc = engulfEscapeDc(engulfer);
    const useEa = action.escapeMethod === "escape-artist";
    const ea = useEa ? escapeArtistModifier(actor) : null;
    const bonus = ea !== null ? ea : abilityModifier(abilityScore(actor, "str"))-weaponAlignmentNegativeLevels(actor);
    const roll = rollD20(rng);
    const total = roll + bonus;
    const ok = total >= dc;
    if (ok) {
      actor.engulfedById = undefined;
      removeCondition(actor, "engulfed");
      if (engulfer) {
        const exit = findFreeAdjacentSquare(state, engulfer.position, actor);
        if (exit) actor.position = exit;
        else if(strictGrowthExit(state,actor.id,engulfer.position))actor.sizeGrowthRepairRequired??={previousSize:actor.size,previousReachFeet:actor.reachFeet};
      }
    }
    log(state, {
      type: "grapple-escape",
      actorId: actor.id,
      targetId: engulfer?.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      message: ok
        ? `${actor.name} escapa do engolfamento (${total} vs CD ${dc}).`
        : `${actor.name} tenta escapar do engolfamento (${total} vs CD ${dc}), mas continua preso.`,
    });
    return;
  }

  const hold = (state.holds ?? []).find(
    (h) => h.id === action.holdId && h.targetId === actor.id,
  );
  if (!hold) throw new Error("Vínculo de agarrar inválido");
  const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
  if (!grappler) throw new Error("Agarrador não encontrado");

  if (hold.mode === "adhesive" || action.escapeMethod === "strength") {
    const dc = adhesiveEscapeDc(grappler, hold);
    const strMod = abilityModifier(abilityScore(actor, "str"));
    const roll = rollD20(rng);
    const total = roll + strMod;
    const ok = total >= dc;
    if (ok) {
      releaseHold(state, hold.id);
    }
    log(state, {
      type: "grapple-escape",
      actorId: actor.id,
      targetId: grappler.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: roll }],
      bonus: strMod,
      dc,
      total,
      opposed: {
        kind: "adhesive-break",
        actorRoll: roll,
        actorBonus: strMod,
        actorTotal: total,
        dc,
        winner: ok ? "actor" : "target",
      },
      message: ok
        ? `${actor.name} rompe o adesivo de ${grappler.name} (Força d20 ${roll} ${strMod >= 0 ? `+ ${strMod}` : `− ${Math.abs(strMod)}`} = ${total} vs CD ${dc}). Livre.`
        : `${actor.name} tenta se soltar do adesivo de ${grappler.name} (Força ${total} vs CD ${dc}) e continua preso.`,
    });
    return;
  }

  const useEscapeArtist = action.escapeMethod === "escape-artist";
  if (hasFreedomOfMovement(actor)) {
    releaseHold(state, hold.id);
    log(state, {
      type: "grapple-escape",
      actorId: actor.id,
      targetId: grappler.id,
      holdId: hold.id,
      message: `${actor.name} escapa automaticamente do agarrar de ${grappler.name} (Movimentação Livre).`,
    });
    return;
  }
  const eaBonus = useEscapeArtist ? escapeArtistModifier(actor) : null;
  if (useEscapeArtist && eaBonus === null) {
    throw new Error("Arte da Fuga indisponível para esta ficha");
  }
  const actorBonus = useEscapeArtist ? eaBonus! : grappleModifier(actor);
  const memberPenalty = hold.mode === "member" ? -20 : 0;
  const grapplerBonus = grappleModifier(grappler, { memberPenalty });
  const check =
    preResolvedOpposed ??
    resolveOpposedCheck(
      rng,
      useEscapeArtist ? "escape-artist" : "grapple",
      actorBonus,
      grapplerBonus,
    );
  const summary = formatOpposedCheck({
    actorName: actor.name,
    targetName: grappler.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });
  const methodLabel = useEscapeArtist ? "Arte da Fuga" : "Agarrar";

  if (check.winner === "actor") {
    if (hold.pinned) {
      hold.pinned = false;
      syncGrappledConditions(state);
      log(state, {
        type: "grapple-escape",
        actorId: actor.id,
        targetId: grappler.id,
        holdId: hold.id,
        dice: [{ sides: 20, value: check.actorRoll }],
        bonus: check.actorBonus,
        total: check.actorTotal,
        opposed: check,
        message: `${actor.name} livra-se da imobilização com ${methodLabel} (${check.actorTotal} × ${check.targetTotal}), mas ainda está agarrado. ${summary}.`,
      });
    } else {
      releaseHold(state, hold.id);
      log(state, {
        type: "grapple-escape",
        actorId: actor.id,
        targetId: grappler.id,
        holdId: hold.id,
        dice: [{ sides: 20, value: check.actorRoll }],
        bonus: check.actorBonus,
        total: check.actorTotal,
        opposed: check,
        message: `${actor.name} tenta libertar-se com ${methodLabel} (${check.actorTotal} × ${check.targetTotal}). Livre. ${summary}.`,
      });
    }
  } else {
    log(state, {
      type: "grapple-escape",
      actorId: actor.id,
      targetId: grappler.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} tenta libertar-se com ${methodLabel} (${check.actorTotal} × ${check.targetTotal}), mas continua preso. ${summary}.`,
    });
  }
}

// P1C — only the exact successful Bote Hold in a NEW isolated practice.
function pinnedFleshrakerProfiles(state:CombatState,actor:Combatant,action:CombatAction):{claw:AttackProfile;rake:AttackProfile;target:Combatant}|null {
  if(!state.interactiveRolls?.enabled || !state.fleshrakerPinnedRakePractice || !state.fleshrakerPounceGrapplePractice || !state.fleshrakerPoisonPractice || !hasFleshrakerLeapingPounce(state,actor))return null;
  const hold=state.holds?.find(h=>h.id===action.holdId&&h.grapplerId===actor.id&&h.targetId===action.targetId&&h.mode==="normal"&&h.pinned&&h.sourceAbilityId===FLESHRAKER_POUNCE_ID&&h.roundStarted<state.round);
  if(!hold||!state.fleshrakerPounceGrappleLedger?.receipts.some(r=>r.outcome==="pinned"&&r.holdId===hold.id))return null;
  const idx=state.log.findIndex(e=>e.tag==="fleshraker-pounce-private-grapple"&&e.type==="grapple-pin"&&e.holdId===hold.id&&e.actorId===actor.id&&e.targetId===hold.targetId);
  if(idx<0||state.log.slice(idx+1).some(e=>e.holdId===hold.id&&e.type==="grapple-escape"&&e.opposed?.winner==="actor"))return null;
  const target=state.combatants.find(c=>c.id===hold.targetId);
  if(!target||target.hp<=0||actor.hp<=0||!canAct(actor)||actor.activeTransformation||target.activeTransformation||actor.incorporeal||target.incorporeal||hasFreedomOfMovement(target)||!hasCondition(target,"pinned")||
    footprintCells(actor.position,actor.size).length!==1||footprintCells(target.position,target.size).length!==1||actor.position.x!==target.position.x||actor.position.y!==target.position.y||
    isCombatantAirborne(state.map,actor)||isCombatantAirborne(state.map,target)||actor.activeEffects?.some(e=>e.sizeGrowthSnapshot)||target.activeEffects?.some(e=>e.sizeGrowthSnapshot)||
    resolveRollControllerForCombatant(actor,state.interactiveRolls)==="gm"||resolveRollControllerForCombatant(target,state.interactiveRolls)==="gm")return null;
  const claw=actor.attacks.find(a=>a.id==="claw-left"&&a.kind==="natural"),rake=fleshrakerChargeRake(state,actor);
  return claw&&rake?{claw,rake,target}:null;
}

const FLESHRAKER_PINNED_RAKE_SOURCE="fleshraker-leaping-pounce:pinned-rake";
function enqueuePinnedFleshrakerCheck(state:CombatState,actor:Combatant,action:CombatAction,rng:Rng,nowMs?:number):boolean{
  const profiles=pinnedFleshrakerProfiles(state,actor,action),ir=state.interactiveRolls;
  if(!profiles||!ir?.enabled)return false;
  const target=profiles.target,ac=resolveRollControllerForCombatant(actor,ir),tc=resolveRollControllerForCombatant(target,ir);
  const ab=grappleModifier(actor),tb=grappleModifier(target);
  const common={maneuverKind:"grapple-damage" as const,opposedCheckKind:"grapple" as const,attackerId:actor.id,defenderId:target.id,attackerBonus:ab,defenderBonus:tb,attackerSkillLabel:"Agarrar",defenderSkillLabel:"Agarrar",sourceLabel:FLESHRAKER_PINNED_RAKE_SOURCE,action};
  if(ac==="player"){
    enqueuePendingRoll(ir,{kind:"opposed",subkind:"grapple",actor,dieSides:20,bonus:ab,modifiers:[{label:"Agarrar",value:ab}],dcVisibility:"hidden",sourceActorId:target.id,sourceActorName:target.name,
      title:"Bote Saltador — Garra e Rasgar!",narrative:"Vença o teste oposto de Agarrar para aplicar os dois danos naturais.",nowMs,
      continuation:{kind:"opposed-dual-human-initiator",...common,defenderModifiers:[{label:"Agarrar",value:tb}],...(tc==="ai"?{autoResolveDefender:true as const}:{})}});
    return true;
  }
  if(ac==="ai"&&tc==="player"){
    const attackerRoll=rollD20(rng);
    enqueuePendingRoll(ir,{kind:"opposed",subkind:"grapple",actor:target,dieSides:20,bonus:tb,modifiers:[{label:"Agarrar",value:tb}],dcVisibility:"hidden",sourceActorId:actor.id,sourceActorName:actor.name,
      title:"Bote Saltador — Resistir à Garra e Rasgar!",narrative:"Role Agarrar contra os danos naturais do Bote.",nowMs,
      continuation:{kind:"opposed-dual-human-responder",...common,attackerRoll,attackerTotal:attackerRoll+ab}});
    return true;
  }
  return false;
}

function resolveGrappleDamage(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  preResolvedOpposed?: OpposedCheckSummary,
  pinnedRakeRequested = false,
): void {
  const hold = (state.holds ?? []).find(
    (h) =>
      h.id === action.holdId &&
      (h.grapplerId === actor.id || (h.targetId === actor.id && h.mode === "normal")),
  );
  if (!hold) throw new Error("Vínculo de agarrar inválido");
  const opponentId = hold.grapplerId === actor.id ? hold.targetId : hold.grapplerId;
  const opponent = state.combatants.find((c) => c.id === opponentId);
  if (!opponent || !isTargetableEnemy(opponent)) throw new Error("Alvo inválido");

  const actorPenalty = hold.grapplerId === actor.id && hold.mode === "member" ? -20 : 0;
  const oppPenalty = hold.grapplerId === opponent.id && hold.mode === "member" ? -20 : 0;
  const actorBonus = grappleModifier(actor, { memberPenalty: actorPenalty });
  const oppBonus = grappleModifier(opponent, { memberPenalty: oppPenalty });
  const profiles=pinnedFleshrakerProfiles(state,actor,action);
  if(pinnedRakeRequested&&(!profiles||preResolvedOpposed?.actorBonus!==actorBonus||preResolvedOpposed?.targetBonus!==oppBonus)){
    log(state,{type:"monster-ability",actorId:actor.id,targetId:opponent.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,tag:"fleshraker-pinned-rake-manual",manualAdjudication:true,message:"Garra e Rasgar: vínculo ou atributos alterados durante o teste; adjudicação necessária."});
    return;
  }
  const check = preResolvedOpposed ?? resolveOpposedCheck(rng, "grapple", actorBonus, oppBonus);
  const summary = formatOpposedCheck({
    actorName: actor.name,
    targetName: opponent.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });

  if (check.winner !== "actor") {
    log(state, {
      type: "grapple-damage",
      actorId: actor.id,
      targetId: opponent.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} tenta causar dano no agarrar contra ${opponent.name} (${check.actorTotal} × ${check.targetTotal}) e falha. ${summary}.`,
    });
    return;
  }

  log(state, {
    type: "grapple-damage",
    actorId: actor.id,
    targetId: opponent.id,
    holdId: hold.id,
    dice: [{ sides: 20, value: check.actorRoll }],
    bonus: check.actorBonus,
    total: check.actorTotal,
    opposed: check,
    message: `${actor.name} vence o teste de agarrar contra ${opponent.name} (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
  });

  if(profiles){
    // One opposed win, two separate physical natural damage packets. No
    // attack roll, confirmation, Power Attack, fabricated hit or extra action.
    let clawWound=0;
    for(const attack of [profiles.claw,profiles.rake]){
      if(opponent.hp<=0||isOutOfFight(opponent)||isOutOfFight(actor))break;
      const expr=effectiveAttackDamageDice(actor,attack),rolled=rollDice(rng,expr),dice=diceFromRolls(parseDice(expr).sides,rolled.rolls);
      const str=abilityModifier(abilityScore(actor,"str")),effectiveStr=attack.strMultiplier!==undefined&&str>=0?Math.floor(str*attack.strMultiplier):str;
      const amount=Math.max(1,rolled.total+attack.damageBonus+effectiveStr+activeEffectMeleeDamageBonus(actor,attack));
      const opts:DamageOptions={damageType:attack.damageType,attackKind:attack.kind,magical:Boolean(attack.magical)||isAttackMagicalFromEffects(actor,attack)||hasMagicNaturalAttacks(actor),...(attack.material?{material:attack.material}:{})};
      const dealt=hurt(state,opponent,amount,opts),drLabel=appliedDrLabel(opponent,amount,dealt,opts);
      log(state,{type:"damage",actorId:actor.id,targetId:opponent.id,holdId:hold.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,tag:attack.id==="claw-left"?"fleshraker-pinned-claw":"fleshraker-pinned-rake",dice,bonus:amount-sumDice(dice),total:amount,dealt,...(drLabel?{drLabel}:{}),
        message:damageText({name:opponent.name,amount,dealt,drLabel,source:attack.name,hp:listedHp(opponent)})});
      if(attack.id==="claw-left")clawWound=dealt;
    }
    // Complete the automatic physical packets before queuing poison: a
    // victim killed by the Rake must not leave an orphan human Fortitude.
    if(clawWound>0)tryPostHitPoison(state,actor,opponent,profiles.claw,rng,clawWound);
    checkEnd(state);
    return;
  }

  const constrict = findConstrictAbility(actor);
  if (constrict) {
    applyConstrictDamage(state, actor, opponent, constrict, rng);
    checkEnd(state);
    return;
  }

  // Sem Constrict: dano da arma natural que iniciou o vínculo ou dano desarmado por tamanho.
  const strMod = abilityModifier(abilityScore(actor, "str"));
  const initAttack =
    hold.grapplerId === actor.id
      ? actor.attacks.find((a) => a.id === hold.initiatingAttackId && a.kind === "natural")
      : undefined;
  const expr = initAttack?.damage ?? unarmedGrappleDamageDice(actor.size);
  const rolled = rollDice(rng, expr);
  const sides = parseDice(expr).sides;
  const dice = diceFromRolls(sides, rolled.rolls);
  const effectiveStr =
    initAttack?.strMultiplier !== undefined && strMod >= 0
      ? Math.floor(strMod * initAttack.strMultiplier)
      : strMod;
  const dmg = Math.max(1, rolled.total + (initAttack?.damageBonus ?? 0) + effectiveStr);
  const grappleOpts: DamageOptions = {
    damageType: initAttack?.damageType ?? "bludgeoning",
    magical: Boolean(initAttack?.magical) || hasMagicNaturalAttacks(actor),
  };
  const dealt = hurt(state, opponent, dmg, grappleOpts);
  const drLabel = appliedDrLabel(opponent, dmg, dealt, grappleOpts);
  log(state, {
    type: "damage",
    actorId: actor.id,
    targetId: opponent.id,
    holdId: hold.id,
    dice,
    bonus: dmg - sumDice(dice),
    total: dmg,
    dealt,
    ...(drLabel ? { drLabel } : {}),
    message: damageText({ name: opponent.name, amount: dmg, dealt, drLabel, source: "agarrar", hp: listedHp(opponent) }),
  });
  checkEnd(state);
}

function resolveGrappleRelease(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
): void {
  const hold = (state.holds ?? []).find(
    (h) => h.id === action.holdId && h.grapplerId === actor.id,
  );
  if (!hold) throw new Error("Vínculo de agarrar inválido");
  const target = state.combatants.find((c) => c.id === hold.targetId);
  releaseHold(state, hold.id);
  log(state, {
    type: "grapple-release",
    actorId: actor.id,
    targetId: hold.targetId,
    holdId: hold.id,
    message: `${actor.name} larga ${target?.name ?? hold.targetId}.`,
  });
}

function resolveGrapplePin(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  preResolvedOpposed?: OpposedCheckSummary,
): void {
  const hold = (state.holds ?? []).find(
    (h) => h.id === action.holdId && canPinInGrapple(actor, h),
  );
  if (!hold) throw new Error("Vínculo inválido para imobilizar no Agarrar");
  const opponentId = hold.grapplerId === actor.id ? hold.targetId : hold.grapplerId;
  const opponent = state.combatants.find((c) => c.id === opponentId);
  if (!opponent || !isTargetableEnemy(opponent)) throw new Error("Alvo inválido");

  const actorPenalty = hold.grapplerId === actor.id && hold.mode === "member" ? -20 : 0;
  const oppPenalty = hold.grapplerId === opponent.id && hold.mode === "member" ? -20 : 0;
  const actorBonus = grappleModifier(actor, { memberPenalty: actorPenalty });
  const oppBonus = grappleModifier(opponent, { memberPenalty: oppPenalty });
  const check = preResolvedOpposed ?? resolveOpposedCheck(rng, "pin", actorBonus, oppBonus);
  const summary = formatOpposedCheck({
    actorName: actor.name,
    targetName: opponent.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });

  if (check.winner === "actor") {
    if (hold.targetId === actor.id) {
      hold.grapplerId = actor.id;
      hold.targetId = opponent.id;
    }
    hold.pinned = true;
    syncGrappledConditions(state);
    log(state, {
      type: "grapple-pin",
      tag: "pinned",
      actorId: actor.id,
      targetId: opponent.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} imobiliza ${opponent.name} no Agarrar (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
    });
  } else {
    log(state, {
      type: "grapple-fail",
      tag: "pinned",
      actorId: actor.id,
      targetId: opponent.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} tenta imobilizar ${opponent.name} (${check.actorTotal} × ${check.targetTotal}) e falha. ${summary}.`,
    });
  }
}

function resolveGrappleHogTie(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  preResolvedOpposed?: OpposedCheckSummary,
): void {
  const hold = (state.holds ?? []).find(
    (h) => h.id === action.holdId && h.grapplerId === actor.id,
  );
  if (!hold) throw new Error("Vínculo de agarrar inválido para Algemar");
  const target = state.combatants.find((c) => c.id === hold.targetId);
  if (!target) throw new Error("Alvo inválido");

  const eligibility = canHogTieInGrapple(actor, target, hold, {
    canSpendMoveToDraw: canSpendMoveAction(actor),
  });
  if (!eligibility.allowed) {
    throw new Error(eligibility.reason ?? "Algemar indisponível");
  }

  const avail = availableRestraints(actor);
  const restraint =
    (action.restraintKind ? avail.find((r) => r.kind === action.restraintKind) : undefined) ??
    avail[0];
  if (!restraint) throw new Error("Sem corda, corrente ou algemas disponíveis");

  const freeDraw = eligibility.improved && hasFeat(actor, "quick-draw");
  if (!freeDraw && !actor.drawnRestraint) {
    actor.drawnRestraint = restraint.kind;
    actor.usedMove = true;
    actor.movedFeet = Math.max(actor.movedFeet ?? 0, effectiveSpeedFeet(actor));
    actor.movedThisTurn = true;
  }

  const grappleMod = grappleModifier(actor);
  const ropeMod = ropeSkillModifier(actor, restraint.kind);
  const useRopeChosen =
    action.useRope !== undefined ? action.useRope : ropeMod > grappleMod;
  const actorBonus = useRopeChosen ? ropeMod : grappleMod;

  const targetGrapple = grappleModifier(target);
  const targetEa = escapeArtistModifier(target);
  const targetUsesEa = targetEa !== null && targetEa > targetGrapple;
  const targetBonus = targetUsesEa ? targetEa! : targetGrapple;

  const check = preResolvedOpposed ?? resolveOpposedCheck(rng, "hog-tie", actorBonus, targetBonus);
  const summary = formatOpposedCheck({
    actorName: actor.name,
    targetName: target.name,
    actorRoll: check.actorRoll,
    actorBonus: check.actorBonus,
    actorTotal: check.actorTotal,
    targetRoll: check.targetRoll!,
    targetBonus: check.targetBonus!,
    targetTotal: check.targetTotal!,
    rerolls: check.rerolls,
  });
  const actorSkillLabel = useRopeChosen ? "Usar Cordas" : "Agarrar";
  const targetSkillLabel = targetUsesEa ? "Arte da Fuga" : "Agarrar";

  if (check.winner !== "actor") {
    log(state, {
      type: "grapple-fail",
      tag: "hog-tie",
      actorId: actor.id,
      targetId: target.id,
      holdId: hold.id,
      dice: [{ sides: 20, value: check.actorRoll }],
      bonus: check.actorBonus,
      total: check.actorTotal,
      opposed: check,
      message: `${actor.name} tenta algemar ${target.name} com ${restraint.label} (${actorSkillLabel} ${check.actorTotal} × ${targetSkillLabel} ${check.targetTotal}) e falha. ${summary}.`,
    });
    return;
  }

  const spec = RESTRAINT_SPECS[restraint.itemId];
  const strengthDc = restraint.strengthDc || spec?.strengthDc || 23;
  const knotUseRopeTotal = useRopeChosen ? check.actorTotal : rollD20(rng) + ropeMod;
  const minManacleDc =
    restraint.kind === "manacles-masterwork"
      ? 35
      : restraint.kind === "manacles"
        ? 30
        : 0;
  const useRopeDc = Math.max(minManacleDc, knotUseRopeTotal + 10);

  restraint.count = Math.max(0, restraint.count - 1);
  actor.drawnRestraint = undefined;
  target.restraint = {
    kind: restraint.kind,
    itemId: restraint.itemId,
    label: restraint.label,
    binderId: actor.id,
    useRopeDc,
    strengthDc,
    roundApplied: state.round,
  };
  releaseHold(state, hold.id);
  syncGrappledConditions(state);

  log(state, {
    type: "grapple-hog-tie",
    tag: "hog-tie",
    actorId: actor.id,
    targetId: target.id,
    holdId: hold.id,
    dice: [{ sides: 20, value: check.actorRoll }],
    bonus: check.actorBonus,
    total: check.actorTotal,
    dc: strengthDc,
    opposed: check,
    message: `${actor.name} algema ${target.name} com ${restraint.label} (${actorSkillLabel} ${check.actorTotal} × ${targetSkillLabel} ${check.targetTotal}) — ${target.name} fica indefeso (Arte da Fuga CD ${useRopeDc} ou Força CD ${strengthDc}). ${summary}.`,
  });
  checkEnd(state);
}

function resolveManyshot(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rng: Rng,
): void {
  const arrows = manyshotCount(effectiveBab(actor));
  const penalty = manyshotPenalty(arrows);
  const before = state.log.length;
  resolveAttack(state, actor, target, attack, rng, { skipProvoke: true, attackPenalty: penalty });
  const hit = state.log.slice(before).some((entry) => entry.type === "hit" && entry.targetId === target.id);
  if (!hit) return;
  for (let i = 1; i < arrows; i++) {
    if (foeDown(target)) break;
    const rolled = rollDice(rng, attack.damage);
    const pointBlank =
      combatDistanceFeet(state, actor, target) <= 30 && hasFeat(actor, "point-blank-shot") ? 1 : 0;
    const damage = Math.max(1, rolled.total + attack.damageBonus + pointBlank);
    const manyshotOpts: DamageOptions = {
      damageType: attack.damageType,
      magical: Boolean(attack.magical),
    };
    const dealt = hurt(state, target, damage, manyshotOpts);
    const drLabel = appliedDrLabel(target, damage, dealt, manyshotOpts);
    log(state, {
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      dice: diceFromRolls(parseDice(attack.damage).sides, rolled.rolls),
      bonus: damage - rolled.total,
      total: damage,
      dealt,
      ...(drLabel ? { drLabel } : {}),
      message: damageText({ name: target.name, amount: damage, dealt, drLabel, hp: listedHp(target) }),
    });
  }
}


function hasAuthoritativePreparedEntries(actor: Combatant): boolean {
  return (
    actor.spellcasting !== "spontaneous" &&
    Array.isArray(actor.preparedEntries)
  );
}

function effectiveCasterLevelForSpell(
  actor: Combatant,
  entry?: CombatPreparedSpellEntry,
): number {
  if (entry?.viaAnyspell?.casterLevel) return effectiveSpellCasterLevel(actor, entry.viaAnyspell.casterLevel);
  if (entry) {
    const prog = actor.casterProgressions?.find((p) => p.listId === entry.progressionId);
    if (prog?.casterLevel) return effectiveSpellCasterLevel(actor, prog.casterLevel);
  }
  return effectiveSpellCasterLevel(actor, actor.casterLevel);
}

function canStartFullRoundCast(actor: Combatant): boolean {
  return (
    !actor.usedStandard &&
    !actor.usedMove &&
    !actor.usedFullRound &&
    !actor.movedThisTurn &&
    !isSlowed(actor) &&
    !hasCondition(actor, "staggered") &&
    !hasCondition(actor, "disabled")
  );
}

/** Shared full-round spend used by usual multi-round casts and sealed host pilots. */
function spendFullRoundCastAction(actor: Combatant): void {
  actor.usedFullRound = true;
  actor.usedStandard = true;
  actor.usedMove = true;
}
function spendCastActionForSpell(actor: Combatant, spellId: string | undefined): void {
  let multiRound = false;
  if (spellId) {
    try {
      const def = getSpell(spellId);
      multiRound = (def.castingTimeRounds ?? 1) >= 2 || Boolean(def.completesNextTurn);
    } catch {
      multiRound = false;
    }
  }
  if (multiRound) {
    spendFullRoundCastAction(actor);
  } else {
    spendStandardAction(actor);
  }
}

function cancelPendingSpellCast(state: CombatState, actor: Combatant, reasonPt: string): void {
  if (!actor.pendingSpellCast) return;
  let spellName = actor.pendingSpellCast.spellId;
  try {
    spellName = getSpell(actor.pendingSpellCast.spellId).name;
  } catch {
    // mantém ID
  }
  actor.pendingSpellCast = undefined;
  log(state, {
    type: "concentration",
    actorId: actor.id,
    message: `${actor.name} perde a conjuração de ${spellName} (${reasonPt}).`,
  });
}

function resolvePendingSpellDamageChecks(state: CombatState, rng: Rng): void {
  for (const unit of state.combatants) {
    const pending = unit.pendingSpellCast;
    if (!pending) continue;
    if (hasCondition(unit, "dead") || !canAct(unit)) {
      cancelPendingSpellCast(state, unit, "incapacitado durante a conjuração");
      continue;
    }
    try {
      if (pending.summonHostPilot ? isCombatantSilenced(state,unit) : isSpellBlockedBySilence(state, unit, getSpell(pending.spellId))) {
        cancelPendingSpellCast(state, unit, "silenciado durante conjuração verbal");
        continue;
      }
    } catch {
      // ignora ID desconhecido
    }
    if(pending.arcaneEnlargeSelf){
      if(hasAntimagicSuppressionAt(state,unit)){cancelPendingSpellCast(state,unit,"Campo Antimagia durante conjuração");continue;}
      enqueueNextEnlargeSelfConcentration(state,unit,activeActionOptions?.nowMs??Date.now(),ev=>log(state,ev));
      continue; // Never auto-roll this pilot's concentration.
    }
    const checks = pending.pendingDamageChecks;
    if (!checks || checks.length === 0) continue;
    pending.pendingDamageChecks = undefined;
    let spellName = pending.spellId;
    try {
      spellName = getSpell(pending.spellId).name;
    } catch {
      // mantém ID
    }
    for (const dmg of checks) {
      const dc = 10 + dmg + pending.spellLevel;
      const roll = rollD20(rng);
      const bonus = concentrationBonus(unit);
      const total = roll + bonus;
      const ok = total >= dc;
      log(state, {
        type: "concentration",
        actorId: unit.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message: ok
          ? `${unit.name} mantém Concentração em ${spellName} após sofrer ${dmg} de dano (${total} vs CD ${dc}).`
          : `${unit.name} falha na Concentração em ${spellName} após sofrer ${dmg} de dano (${total} vs CD ${dc}) e perde a magia.`,
      });
      if (!ok) {
        unit.pendingSpellCast = undefined;
        break;
      }
    }
  }
}

function completePendingMultiRoundSpell(state: CombatState, actor: Combatant, rng: Rng): void {
  const pending = actor.pendingSpellCast;
  if (!pending) return;
  if(pending.arcaneEnlargeSelf){
    if(pending.arcaneEnlargeSelf.pendingRollId||pending.pendingDamageChecks?.length)return;
    actor.pendingSpellCast=undefined;
    completeArcaneEnlargeSelf(state,actor,pending,ev=>log(state,ev));
    return;
  }
  actor.pendingSpellCast = undefined;
  let baseSpell;
  try {
    baseSpell = getSpell(pending.spellId);
  } catch {
    return;
  }
  const spell = { ...baseSpell, level: pending.spellLevel };
  if (isSpellBlockedBySilence(state, actor, spell)) {
    log(state, {
      type: "concentration",
      actorId: actor.id,
      message: `${actor.name} perde a conjuração de ${spell.name} (silenciado antes da conclusão).`,
    });
    return;
  }
  const completionAction: CombatAction = {
    type: "cast",
    actorId: actor.id,
    spellId: pending.spellId,
    ...(pending.preparedEntryId ? { preparedEntryId: pending.preparedEntryId } : {}),
    ...(pending.targetId ? { targetId: pending.targetId } : {}),
    ...(pending.targetIds ? { targetIds: [...pending.targetIds] } : {}),
    ...(pending.destination ? { destination: { ...pending.destination } } : {}),
    ...(pending.restorationAbility ? { restorationAbility: pending.restorationAbility } : {}),
    ...(pending.restorationMode ? { restorationMode: pending.restorationMode } : {}),
    ...(pending.cleanseChoice ? { cleanseChoice: pending.cleanseChoice } : {}),
    ...(pending.blindnessDeafnessChoice ? { blindnessDeafnessChoice: pending.blindnessDeafnessChoice } : {}),
    ...(pending.dispelMode ? { dispelMode: pending.dispelMode } : {}),
    ...(pending.dispelEffectId ? { dispelEffectId: pending.dispelEffectId } : {}),
  };
  if (isP1bSpellId(spell.id)) {
    const check = resolveAndValidateP1bTargets(state, actor, spell, completionAction, pending.casterLevel);
    if (!check.ok) {
      log(state, {
        type: "info",
        actorId: actor.id,
        message: `${actor.name} conclui o tempo de conjuração de ${spell.name}, mas a magia dissipa sem efeito (${check.error}).`,
      });
      return;
    }
  } else if (completionAction.targetId) {
    const tgt = state.combatants.find((c) => c.id === completionAction.targetId);
    const maxRange = effectiveSpellRangeFeet(spell, pending.casterLevel);
    if (
      !tgt ||
      hasCondition(tgt, "dead") ||
      tgt.hp <= -10 ||
      combatDistanceFeet(state, actor, tgt) > maxRange ||
      !hasCombatantLineOfEffect(state, actor, tgt)
    ) {
      log(state, {
        type: "info",
        actorId: actor.id,
        message: `${actor.name} conclui o tempo de conjuração de ${spell.name}, mas o alvo está fora de alcance ou indisponível.`,
      });
      return;
    }
  }
  log(state, {
    type: "cast",
    actorId: actor.id,
    ...(completionAction.targetId ? { targetId: completionAction.targetId } : {}),
    message: `${actor.name} conclui a conjuração de ${spell.name} (${pending.roundsTotal}/${pending.roundsTotal} rodadas).`,
  });
  const prevOptions = activeActionOptions;
  if (pending.allowGmArbitrationOnPc) {
    activeActionOptions = { ...activeActionOptions, allowGmArbitrationOnPc: true };
  }
  const pendingCastMeta: SpellSrCastMetadata = {
    effectiveSpellLevel: spell.level,
    ...(spell.school ? { spellSchool: spell.school } : {}),
    ...(pending.spellAbility ? { spellAbilityOverride: pending.spellAbility } : {}),
    ...(pending.preparedEntryId ? { preparedEntryId: pending.preparedEntryId } : {}),
    ...(pending.viaAnyspell ? { viaAnyspell: structuredClone(pending.viaAnyspell), originKind: "anyspell", originListId: pending.viaAnyspell.arcaneListId } : {}),
  };
  try {
    resolveSpellEffect(
      state,
      actor,
      spell,
      completionAction,
      rng,
      pending.casterLevel,
      pending.spellAbility,
      pendingCastMeta,
    );
  } finally {
    activeActionOptions = prevOptions;
  }
  if (spell.target === "enemy") {
    endOrdinaryInvisibility(state, actor);
  }
}

function spontaneousSpellCircle(actor: Combatant, spell: ReturnType<typeof getSpell>): number {
  const prog = actor.casterProgressions?.find(
    (p) => p.casting === "spontaneous" && spell.levelsByList?.[p.listId] !== undefined,
  );
  return prog ? spell.levelsByList![prog.listId]! : spell.level;
}

function isUndeadCombatant(target: Combatant): boolean {
  return Boolean(target.undead || /\bundead\b/i.test(target.creatureType ?? ""));
}

function isConstructCombatant(target: Combatant): boolean {
  return Boolean(target.construct || /\bconstruct\b/i.test(target.creatureType ?? ""));
}

function spellTargetEligibilityError(
  actor: Combatant,
  target: Combatant,
  spell: ReturnType<typeof getSpell>,
  casterLevel: number,
  opts: { cureConversion?: boolean; inflictConversion?: boolean; action?: CombatAction; menuOnly?: boolean } = {},
): string | null {
  if(spell.id==="align-weapon")return target.id===actor.id&&opts.action ? alignWeaponError(actor,opts.action) : "Alinhar Arma exige escolha explícita de arma e tendência.";
  const effect = getSpellEffect(spell.id);
  if (!effect) return null;
  if(isSelfUtilitySpellId(spell.id)){
    if(actor.id!==target.id)return "Este piloto aceita apenas autoaplicação.";
    if(spell.id==="spell-jump"&&(!hasVerifiedJumpItemBreakdown(actor)||actor.activeTransformation||actor.meldedEquipment))
      return "Salto requer a ficha de equipamento atualizada e a forma natural neste piloto.";
  }
  if (isR2InflictMassSpellId(spell.id)) {
    return inflictMassSingleTargetEligibilityError(actor, target, spell, {
      inflictConversion: opts.inflictConversion,
      menuOnly: opts.menuOnly,
    });
  }
  if (isP6DamageRuntimeSpellId(spell.id)) {
    return p6DamageSingleTargetEligibilityError(actor, target, spell, {
      menuOnly: opts.menuOnly,
    });
  }
  if (isP6BuffsRuntimeSpellId(spell.id)) {
    return p6BuffSingleTargetEligibilityError(actor, target, spell);
  }
  if (isP6DefenseRuntimeSpellId(spell.id)) {
    return p6DefenseTargetEligibilityError(actor, target, spell, casterLevel, opts.action);
  }
  if (
    (effect.kind === "buff" && effect.p2Mechanic) ||
    (effect.kind === "control" && effect.p2Mechanic)
  ) {
    const p2Err = p2SingleTargetEligibilityError(actor, target, spell, {
      allowGmArbitrationOnPc: activeActionOptions?.allowGmArbitrationOnPc,
    });
    if (p2Err) return p2Err;
    return null;
  }
  if (isP1bSpellId(spell.id)) {
    const p1bErr = p1bSingleTargetEligibilityError(actor, target, spell, {
      cureConversion: opts.cureConversion,
    });
    if (p1bErr) return p1bErr;
    if (opts.action?.dispelMode && spell.id !== "dispel-magic-greater") {
      return "Modo de dissipação inválido para esta magia.";
    }
    if (opts.action?.cleanseChoice && spell.id !== "remove-blindness-deafness") {
      return "Escolha de limpeza inválida para esta magia.";
    }
    if (
      (opts.action?.restorationAbility || opts.action?.restorationMode) &&
      spell.id !== "restoration-lesser" &&
      spell.id !== "restoration" &&
      spell.id !== "restoration-greater"
    ) {
      return "Parâmetros de restauração inválidos para esta magia.";
    }
    return null;
  }
  if (spell.id === "vigorous-circle" || spell.id === "vigor-mass-lesser" || spell.id === "vigor-lesser") return p1bSingleTargetEligibilityError(actor,target,spell);
  if (effect.kind === "p8-regenerate") {
    return target.team === actor.team && !target.hasNoConScore && isLivingCureTarget(target)
      ? null : "Regeneração exige um aliado vivo no toque.";
  }
  if (effect.kind === "cure") {
    if (opts.cureConversion) {
      if (target.team !== actor.team || !isLivingCureTarget(target)) {
        return "Conversão espontânea de cura exige um aliado vivo no toque.";
      }
      return null;
    }
    if (target.team === actor.team) {
      if (!isLivingCureTarget(target)) {
        return isUndeadCombatant(target)
          ? `${spell.name} canaliza energia positiva e não cura mortos-vivos.`
          : isConstructCombatant(target)
            ? `${spell.name} não cura construtos.`
            : `${spell.name} exige uma criatura viva elegível.`;
      }
      return null;
    }
    if (!isUndeadCombatant(target) || hasCondition(target, "dead") || target.hp <= 0) {
      return `${spell.name} só pode ser usada ofensivamente contra mortos-vivos.`;
    }
    return null;
  }
  if (effect.kind === "buff") {
    if (effect.p1aMechanic) {
      return p1aSpellTargetEligibilityError(actor, target, spell, effect, casterLevel, opts.action);
    }
    if (effect.requiresGoodCasterAndTarget && actor.alignment && !actor.alignment.endsWith("B")) {
      return `${spell.name} é uma magia Santificada e exige conjurador de tendência Bondosa.`;
    }
    if (effect.requiresGoodCasterAndTarget && target.alignment && !target.alignment.endsWith("B")) {
      return `${spell.name} só pode ser conjurada sobre um alvo de tendência Bondosa.`;
    }
    if (effect.requiresWoodenMeleeWeapon && !eligibleSpikesWeapon(target)) {
      return `${spell.name} exige uma arma corpo a corpo de madeira equipada com instância física certificada (ex.: bordão, clava, clava grande).`;
    }
    if (effect.magicVestment) {
      const bonus = Math.min(
        effect.magicVestment.maxBonus,
        Math.floor(Math.max(1, casterLevel) / effect.magicVestment.stepCl),
      );
      if (bonus <= 0) {
        return `${spell.name} requer nível de conjurador ${effect.magicVestment.stepCl} ou superior.`;
      }
    }
  }
  return null;
}

type PolymorphTransformSpellId = "polymorph" | "draconic-polymorph";

function isValidDraconicPolymorphPreparedEntry(entry: CombatPreparedSpellEntry): boolean {
  if (
    entry.spent ||
    entry.preparedMetamagic ||
    canonicalizeSpellId(entry.spellId) !== "draconic-polymorph" ||
    !entry.executable
  ) {
    return false;
  }
  if (entry.viaAnyspell) {
    const meta = entry.viaAnyspell;
    return (
      entry.circle === 6 &&
      entry.progressionId === "cleric" &&
      Boolean(entry.domainRestricted) &&
      entry.entryId === "prep:cleric:6:dom:anyspell-greater" &&
      meta.entryId === entry.entryId &&
      meta.progressionId === entry.progressionId &&
      meta.anyspellSpellId === "anyspell-greater" &&
      meta.domainSlotCircle === 6 &&
      meta.arcaneSpellId === "draconic-polymorph" &&
      meta.arcaneCircle === 5 &&
      (meta.arcaneListId === "wizard" || meta.arcaneListId === "sorcerer") &&
      meta.isArcane === true &&
      meta.dmmEligible === false &&
      meta.hasSomaticComponent === false
    );
  }
  return entry.circle >= 5 && (entry.progressionId === "wizard" || entry.progressionId === "sorcerer");
}

function resolveTransformPreparedEntry(
  actor: Combatant,
  spellId: PolymorphTransformSpellId,
  preparedEntryId?: string,
): CombatPreparedSpellEntry | undefined {
  const entry = resolvePreparedEntryForCast(actor, spellId, preparedEntryId);
  if (!entry) return undefined;
  if (spellId === "draconic-polymorph" && !isValidDraconicPolymorphPreparedEntry(entry)) {
    return undefined;
  }
  return entry;
}

function hasPolymorphSpellAvailable(
  actor: Combatant,
  preparedEntryId?: string,
  spellId: PolymorphTransformSpellId = "polymorph",
): boolean {
  const minCircle = spellId === "draconic-polymorph" ? 5 : 4;
  if (preparedEntryId) return Boolean(resolveTransformPreparedEntry(actor, spellId, preparedEntryId));
  if (hasAuthoritativePreparedEntries(actor)) {
    return Boolean(
      actor.preparedEntries!.some(
        (entry) =>
          canonicalizeSpellId(entry.spellId) === spellId &&
          !entry.viaAnyspell &&
          !entry.preparedMetamagic &&
          entry.executable &&
          !entry.spent &&
          (spellId !== "draconic-polymorph" || isValidDraconicPolymorphPreparedEntry(entry)),
      ),
    );
  }
  if (actor.spellcasting === "spontaneous") {
    return (
      actor.spells.some((entry) => canonicalizeSpellId(entry.id) === spellId) &&
      actor.spellSlots.some((slot) => slot.level >= minCircle && slot.remaining > 0)
    );
  }
  return actor.spells.some((entry) => canonicalizeSpellId(entry.id) === spellId && entry.remaining > 0);
}

function spendPolymorphSpell(
  actor: Combatant,
  preparedEntryId?: string,
  spellId: PolymorphTransformSpellId = "polymorph",
): boolean {
  const minCircle = spellId === "draconic-polymorph" ? 5 : 4;
  if (preparedEntryId) {
    if (!resolveTransformPreparedEntry(actor, spellId, preparedEntryId)) return false;
    return spendSpell(actor, spellId, preparedEntryId);
  }
  if (actor.spellcasting === "spontaneous") {
    if (!actor.spells.some((entry) => canonicalizeSpellId(entry.id) === spellId)) return false;
    const slot = actor.spellSlots
      .filter((entry) => entry.level >= minCircle && entry.remaining > 0)
      .sort((a, b) => a.level - b.level)[0];
    if (!slot) return false;
    slot.remaining -= 1;
    return true;
  }
  if (hasAuthoritativePreparedEntries(actor)) {
    const prep = actor.preparedEntries!.find(
      (p) =>
        canonicalizeSpellId(p.spellId) === spellId &&
        !p.viaAnyspell &&
        !p.preparedMetamagic &&
        p.executable &&
        !p.spent &&
        (spellId !== "draconic-polymorph" || isValidDraconicPolymorphPreparedEntry(p)),
    );
    if (!prep) return false;
    prep.spent = true;
    const legacy = actor.spells.find((e) => canonicalizeSpellId(e.id) === spellId && e.remaining > 0);
    if (legacy) legacy.remaining -= 1;
    return true;
  }
  const entry = actor.spells.find((e) => canonicalizeSpellId(e.id) === spellId && e.remaining > 0);
  if (!entry) return false;
  entry.remaining -= 1;
  return true;
}

/** Exact prepared occurrence lookup. Reference entries are accepted ONLY by
 * dedicated host pilots with separate sealed authorization. Ordinary cast
 * resolution still requires runtime registration + executable preparation. */
function resolveExactPreparedEntry(
  actor: Combatant, canonicalId: string, entryId: string, requireExecutable: boolean,
): CombatPreparedSpellEntry | undefined {
  const matches=actor.preparedEntries?.filter(e=>e.entryId===entryId)??[];
  const entry=matches[0];
  return matches.length===1&&entry&&canonicalizeSpellId(entry.spellId)===canonicalId&&!entry.spent&&
    (!requireExecutable||entry.executable)?entry:undefined;
}
function debitExactPreparedEntry(actor:Combatant,entry:CombatPreparedSpellEntry):void{
  entry.spent=true;
  const prepared=actor.spells.find(e=>canonicalizeSpellId(e.id)===canonicalizeSpellId(entry.spellId)&&e.remaining>0);
  if(prepared)prepared.remaining-=1;
}
function resolvePreparedEntryForCast(
  actor: Combatant,
  spellId: string,
  preparedEntryId?: string,
): CombatPreparedSpellEntry | undefined {
  const canonicalId = canonicalizeSpellId(spellId);
  if (!isSpellRuntimeExecutable(canonicalId)) return undefined;
  if (!actor.preparedEntries || actor.preparedEntries.length === 0) return undefined;
  if (preparedEntryId) {
    return resolveExactPreparedEntry(actor,canonicalId,preparedEntryId,true);
  }
  return (
    actor.preparedEntries.find(
      (e) =>
        canonicalizeSpellId(e.spellId) === canonicalId &&
        e.executable &&
        !e.spent &&
        !e.viaAnyspell &&
        !e.preparedMetamagic &&
        !e.domainRestricted,
    ) ??
    actor.preparedEntries.find(
      (e) =>
        canonicalizeSpellId(e.spellId) === canonicalId &&
        e.executable &&
        !e.spent &&
        !e.viaAnyspell &&
        !e.preparedMetamagic,
    ) ??
    actor.preparedEntries.find(
      (e) =>
        canonicalizeSpellId(e.spellId) === canonicalId &&
        e.executable &&
        !e.spent &&
        !e.preparedMetamagic,
    )
  );
}

function spellAvailable(actor: Combatant, spellId: string, preparedEntryId?: string): boolean {
  const canonicalId = canonicalizeSpellId(spellId);
  if (!isSpellCastActionExecutable(canonicalId)) return false;
  let spell;
  try {
    spell = getSpell(canonicalId);
  } catch {
    return false;
  }
  if (preparedEntryId) {
    return Boolean(resolvePreparedEntryForCast(actor, canonicalId, preparedEntryId));
  }
  if (actor.spellcasting === "spontaneous") {
    const circle = spontaneousSpellCircle(actor, spell);
    return (
      actor.spells.some((entry) => canonicalizeSpellId(entry.id) === canonicalId) &&
      actor.spellSlots.some((slot) => slot.level >= circle && slot.remaining > 0)
    );
  }
  if (hasAuthoritativePreparedEntries(actor)) {
    return Boolean(resolvePreparedEntryForCast(actor, canonicalId));
  }
  return actor.spells.some((entry) => canonicalizeSpellId(entry.id) === canonicalId && entry.remaining > 0);
}

function spendSpell(actor: Combatant, spellId: string, preparedEntryId?: string): boolean {
  const canonicalId = canonicalizeSpellId(spellId);
  const spell = getSpell(canonicalId);
  if (!isSpellRuntimeExecutable(canonicalId)) return false;
  if (actor.spellcasting === "spontaneous" && !preparedEntryId) {
    if (!actor.spells.some((entry) => canonicalizeSpellId(entry.id) === canonicalId)) return false;
    const circle = spontaneousSpellCircle(actor, spell);
    const slot = actor.spellSlots
      .filter((entry) => entry.level >= circle && entry.remaining > 0)
      .sort((a, b) => a.level - b.level)[0];
    if (!slot) return false;
    slot.remaining -= 1;
    return true;
  }
  if (preparedEntryId) {
    const exactEntry = resolvePreparedEntryForCast(actor, canonicalId, preparedEntryId);
    if (!exactEntry) return false;
    debitExactPreparedEntry(actor,exactEntry);
    return true;
  }
  if (hasAuthoritativePreparedEntries(actor)) {
    const resolvedEntry = resolvePreparedEntryForCast(actor, canonicalId);
    if (!resolvedEntry) return false;
    debitExactPreparedEntry(actor,resolvedEntry);
    return true;
  }
  const prepared = actor.spells.find((entry) => canonicalizeSpellId(entry.id) === canonicalId && entry.remaining > 0);
  if (!prepared) return false;
  prepared.remaining -= 1;
  return true;
}

/**
 * Falha Arcana por Armadura/Escudo (SRD 3.5 / Spell Compendium p. 14):
 * Magias preparadas via Anyspell são conjuradas como magias arcanas de Mago e sofrem
 * falha arcana quando possuem componente gestual e o conjurador usa armadura ou escudo com ASF > 0%.
 */
export function rollArcaneSpellFailureForAnyspell(
  state: CombatState,
  actor: Combatant,
  viaAnyspell: NonNullable<CombatPreparedSpellEntry["viaAnyspell"]>,
  spellName: string,
  rng: Rng,
): { passed: boolean; roll: number | null; asfPercent: number } {
  const asf = Math.max(0, Math.min(100, actor.arcaneSpellFailurePercent ?? 0));
  if (!viaAnyspell.hasSomaticComponent || asf <= 0) {
    return { passed: true, roll: null, asfPercent: asf };
  }
  const pct = rollDie(rng, 100);
  const failed = pct <= asf;
  log(state, {
    type: failed ? "miss" : "check",
    actorId: actor.id,
    dice: [{ sides: 100, value: pct }],
    dc: asf,
    total: pct,
    tag: "asf",
    check: {
      kind: "special",
      subkind: "custom",
      actorId: actor.id,
      targetId: actor.id,
      sourceLabel: `Falha Arcana — Anyspell (${asf}%)`,
      dice: [{ sides: 100, value: pct }],
      total: pct,
      dc: asf,
      status: failed ? "fail" : "success",
      appliedSummary: failed
        ? `${spellName} perdida por falha arcana (${pct}% ≤ ${asf}%)`
        : `Supera falha arcana (${pct}% > ${asf}%)`,
      rulesVersion: effectiveRulesVersion(state),
    },
    message: failed
      ? `Falha arcana (${asf}%): d% ${pct} ≤ ${asf}% — ${actor.name} falha ao conjurar ${spellName} (Anyspell, espaço de domínio ${viaAnyspell.domainSlotCircle}º gasto).`
      : `Falha arcana (${asf}%): d% ${pct} > ${asf}% — ${actor.name} supera a interferência de armadura para ${spellName} (Anyspell).`,
  });
  return { passed: !failed, roll: pct, asfPercent: asf };
}

function validateExecutableSubstitutionTarget(
  state: CombatState,
  actor: Combatant,
  spell: ReturnType<typeof getSpell>,
  targetId?: string,
  casterLevel?: number,
): Combatant {
  const cl = Math.max(1, casterLevel ?? actor.casterLevel);
  if (spell.target === "self") {
    const selfErr = spellTargetEligibilityError(actor, actor, spell, cl);
    if (selfErr) throw new Error(selfErr);
    return actor;
  }
  const target = state.combatants.find((c) => c.id === targetId);
  if (!target) {
    throw new Error("Escolha um alvo válido para a magia.");
  }
  const effect = getSpellEffect(spell.id);
  const allowOffensiveUndeadCure =
    effect?.kind === "cure" && target.team !== actor.team && isUndeadCombatant(target);
  const allowFriendlyUndeadInflict =
    effect?.kind === "ray-or-touch" &&
    Boolean(effect.negativeEnergy) &&
    target.team === actor.team &&
    isUndeadCombatant(target);
  const allowAnyLivingDispel =
    (spell.id === "dispel-magic" || spell.id === "dispel-magic-greater") && !hasCondition(target, "dead") && target.hp > -10;
  if (allowAnyLivingDispel) {
    // Dissipar Magia (normal e Maior) pode mirar aliados ou inimigos
  } else if (spell.target === "ally" && !allowOffensiveUndeadCure) {
    if (target.team !== actor.team || hasCondition(target, "dead") || target.hp <= -10) {
      throw new Error("O alvo precisa ser um aliado válido.");
    }
  } else if (allowFriendlyUndeadInflict) {
    if (hasCondition(target, "dead") || target.hp <= -10) {
      throw new Error("O alvo precisa ser um aliado morto-vivo ativo.");
    }
  } else {
    if (target.team === actor.team || hasCondition(target, "dead") || target.hp <= 0) {
      throw new Error("O alvo precisa ser um inimigo ativo.");
    }
  }
  const eligErr = spellTargetEligibilityError(actor, target, spell, cl);
  if (eligErr) throw new Error(eligErr);
  const rangeFeet = effectiveSpellRangeFeet(spell, cl);
  if (combatDistanceFeet(state, actor, target) > rangeFeet) {
    throw new Error("Alvo fora do alcance da magia.");
  }
  if (!hasCombatantLineOfSight(state, actor, target) || !hasCombatantLineOfEffect(state, actor, target)) {
    throw new Error("Sem linha de efeito/visão até o alvo.");
  }
  return target;
}

function resolveArtifactCastAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  options: ApplyActionOptions,
): void {
  if (!action.artifactInstanceId || !action.artifactPowerId || !action.sacrificedEntryId || !action.spellId) {
    throw new Error("Dados incompletos para ativar substituição de magia por artefato.");
  }
  const targetSpellInfo =
    options.resolveSubstitutionSpell?.(action.spellId) ?? spellInfoFromEngineCatalog(action.spellId);
  const val = validateSpellSubstitution({
    actor,
    artifactInstanceId: action.artifactInstanceId,
    artifactPowerId: action.artifactPowerId,
    sacrificedEntryId: action.sacrificedEntryId,
    targetSpell: targetSpellInfo,
    inCombat: true,
  });
  if (!val.ok) {
    throw new Error(val.error);
  }

  let execSpellDef: ReturnType<typeof getSpell> | null = null;
  let resolvedTarget: Combatant | undefined;
  if (val.executable) {
    execSpellDef = { ...getSpell(val.targetSpell.id), level: val.targetCircle };
    resolvedTarget = validateExecutableSubstitutionTarget(state, actor, execSpellDef, action.targetId, val.casterLevel);
  } else if (action.targetId) {
    resolvedTarget = state.combatants.find((c) => c.id === action.targetId);
  }

  const grappleCheckShape: ReturnType<typeof getSpell> = execSpellDef ?? {
    id: val.targetSpell.id,
    name: val.targetSpell.namePt,
    level: val.targetCircle,
    school: val.targetSpell.school,
    target: "enemy",
    rangeFeet: 30,
    description: val.targetSpell.summaryPt,
    classes: ["cleric"],
    components: {
      verbal: val.targetSpell.components.verbal,
      somatic: val.targetSpell.components.somatic,
      material: val.targetSpell.components.material,
    },
  };

  if (isTacticsV2(state) && isGloballyGrappled(state, actor.id)) {
    const grappleCheck = canCastInGrappleState(state, actor, grappleCheckShape);
    if (!grappleCheck.allowed) {
      throw new Error(grappleCheck.reason ?? "Conjuração bloqueada enquanto agarrado.");
    }
  }

  let spent = false;
  const spendAtomic = () => {
    if (spent) return;
    spent = true;
    val.sacrificedEntry.spent = true;
    const legacy = actor.spells.find(
      (s) => s.id === val.sacrificedEntry.spellId && s.remaining > 0,
    );
    if (legacy) legacy.remaining -= 1;
    if (val.power.remainingUses !== null) {
      val.power.remainingUses = Math.max(0, val.power.remainingUses - 1);
    }
    spendStandardAction(actor);
  };

  if (resolvedTarget && resolvedTarget.id !== actor.id) {
    faceToward(actor, resolvedTarget.position);
  }

  // Regras normais de Concentração agarrado
  if (isTacticsV2(state) && isGloballyGrappled(state, actor.id)) {
    const grappleCheck = canCastInGrappleState(state, actor, grappleCheckShape);
    if (grappleCheck.concentrationDc !== null) {
      const dc = grappleCheck.concentrationDc;
      const roll = rollD20(rng);
      const bonus = concentrationBonus(actor);
      const total = roll + bonus;
      log(state, {
        type: "concentration",
        actorId: actor.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message:
          total >= dc
            ? `${actor.name} mantém Concentração agarrado (${total} contra CD ${dc}).`
            : `${actor.name} perde a magia substituída agarrado (Concentração ${total} contra CD ${dc}).`,
      });
      if (total < dc) {
        spendAtomic();
        checkEnd(state);
        return;
      }
    }
  } else if (action.defensive && threatenedByEnemy(state, actor)) {
    // Regras normais de conjuração na defensiva (CD 15 + círculo REAL da magia lançada)
    const dc = 15 + val.targetCircle;
    const roll = rollD20(rng);
    const bonus = concentrationBonus(actor);
    const total = roll + bonus;
    log(state, {
      type: "concentration",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      message:
        total >= dc
          ? `${actor.name} conjura na defensiva via ${val.power.powerName} (${total} contra CD ${dc}).`
          : `${actor.name} falha na Concentração (${total} contra CD ${dc}) e perde a magia substituída.`,
    });
    if (total < dc) {
      spendAtomic();
      checkEnd(state);
      return;
    }
  } else if (threatenedByEnemy(state, actor)) {
    const hpBefore = actor.hp;
    provokeAoo(state, actor, actor.position, rng, "conjuração", {
      aooMode: "auto",
      interrupted: action,
      remainingPath: [],
      moveOpts: {},
    });
    const damageTaken = Math.max(0, hpBefore - actor.hp);
    if (!canAct(actor)) {
      spendAtomic();
      checkEnd(state);
      return;
    }
    if (damageTaken > 0) {
      const dc = 10 + damageTaken + val.targetCircle;
      const roll = rollD20(rng);
      const bonus = concentrationBonus(actor);
      const total = roll + bonus;
      log(state, {
        type: "concentration",
        actorId: actor.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message:
          total >= dc
            ? `${actor.name} mantém Concentração após sofrer dano (${total} contra CD ${dc}).`
            : `${actor.name} perde a magia substituída ao sofrer dano (Concentração ${total} contra CD ${dc}).`,
      });
      if (total < dc) {
        spendAtomic();
        checkEnd(state);
        return;
      }
    }
  }

  spendAtomic();

  const chargesText =
    val.power.remainingUses === null
      ? "ilimitado"
      : `${val.power.remainingUses}/${val.power.maxUses ?? "?"} usos restantes`;
  log(state, {
    type: "cast",
    actorId: actor.id,
    ...(resolvedTarget ? { targetId: resolvedTarget.id } : {}),
    message: `${actor.name} ativa ${val.power.powerName} (${val.power.artifactName}, ${chargesText}): sacrifica preparação de ${val.sacrificedCircle}º círculo e conjura ${val.targetSpell.namePt} (${val.targetCircle}º círculo · CD ${val.spellDc} · NC ${val.casterLevel} · Comp.: ${val.componentsLabelPt}).`,
  });

  if (val.executable && execSpellDef) {
    // Usa o atributo e NC da progressão (ex.: SAB do Clérigo em multiclasse Clérigo/Mago), preservando a referência real do combatente
    const prevCl = actor.casterLevel;
    const prevAbility = actor.spellAbility;
    actor.casterLevel = val.casterLevel;
    actor.spellAbility = val.progression.spellAbility;
    const effectiveAction: CombatAction = {
      ...action,
      ...(resolvedTarget ? { targetId: resolvedTarget.id } : {}),
    };
    try {
      resolveSpellEffect(state, actor, execSpellDef, effectiveAction, rng, val.casterLevel);
    } finally {
      actor.casterLevel = prevCl;
      actor.spellAbility = prevAbility;
    }
  } else {
    log(state, {
      type: "cast",
      actorId: actor.id,
      ...(resolvedTarget ? { targetId: resolvedTarget.id } : {}),
      dc: val.spellDc,
      manualAdjudication: true,
      message: `[Adjudicação manual do Mestre] ${val.targetSpell.namePt}: Tempo ${val.targetSpell.castingTimePt} · Alcance ${val.targetSpell.rangeTextPt} · Duração ${val.targetSpell.durationTextPt} · Resistência ${val.targetSpell.saveTextPt} (CD ${val.spellDc}) · RM ${val.targetSpell.srTextPt}.${val.targetSpell.components.materialTextPt ? ` Material: ${val.targetSpell.components.materialTextPt}.` : ""}${val.targetSpell.components.xpCost ? " Possui custo de XP." : ""}`,
    });
  }

  checkEnd(state);
}

function spellDc(actor: Combatant, level: number, school?: string): number {
  const ability = actor.spellAbility ?? "int";
  return 10 + level + abilityModifier(actor.abilities[ability]) + (school ? spellFocusBonus(actor, school) : 0);
}

function spellResisted(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  rng: Rng,
  includeAlly = false,
  spellId?: string,
): boolean {
  if (target.id === actor.id || (!includeAlly && target.team === actor.team)) return false;
  // Se a Resistência à Magia deste alvo já foi resolvida interativamente pelo conjurador humano, reutiliza o desfecho canônico sem re-rolar!
  const preResolved = activeActionOptions?.srPreResolvedOutcomes?.[target.id];
  if (preResolved !== undefined) {
    return preResolved === "resisted";
  }
  if (spellId && hasSpellImmunityAgainst(target, spellId)) {
    let spellLabel = spellId;
    try {
      spellLabel = getSpell(spellId).name;
    } catch {
      // mantém ID canônico
    }
    log(state, {
      type: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      check: {
        kind: "special",
        subkind: "spell-resistance",
        actorId: actor.id,
        targetId: target.id,
        sourceLabel: "Imunidade à Magia",
        dice: [],
        bonus: 0,
        modifiers: [],
        total: 0,
        status: "fail",
        appliedSummary: `Imunidade à Magia (${spellLabel})`,
        rulesVersion: effectiveRulesVersion(state),
      },
      message: `${target.name} é imune a ${spellLabel} (Imunidade à Magia — RM imbatível).`,
    });
    return true;
  }
  const sr = effectiveSpellResistance(target, { inAntimagic: hasAntimagicSuppressionAt(state, target) });
  if (sr <= 0) return false;
  const roll = rollD20(rng);
  const bonus = Math.max(1, actor.casterLevel) + penetrationBonus(actor);
  const total = roll + bonus;
  const ok = total >= sr;
  const modifiers: RollModifier[] = [
    { label: "nível de conjurador", value: Math.max(1, actor.casterLevel) },
  ];
  const pen = penetrationBonus(actor);
  if (pen) modifiers.push({ label: "penetração", value: pen });
  log(state, {
    type: "spell-resistance",
    actorId: actor.id,
    targetId: target.id,
    dice: [{ sides: 20, value: roll }],
    bonus,
    dc: sr,
    total,
    modifiers,
    check: {
      kind: "special",
      subkind: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      sourceLabel: "Resistência à Magia",
      dice: [{ sides: 20, value: roll }],
      bonus,
      modifiers,
      total,
      dc: sr,
      status: ok ? "success" : "fail",
      appliedSummary: ok ? "Venceu RM" : "Magia resistida",
      rulesVersion: effectiveRulesVersion(state),
    },
    message: ok
      ? `${actor.name} vence a Resistência à Magia de ${target.name} (${total} contra ${sr}).`
      : `${target.name} resiste à magia (${total} contra Resistência ${sr}).`,
  });
  return !ok;
}

function spellSave(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
  level: number,
  save: "will" | "ref" | "fort",
  rng: Rng,
  school?: string,
  ctx?: Partial<SaveContext>,
): boolean {
  const dc = spellDc(actor, level, school);
  const label = SAVE_LABEL[save];
  const v3 = isChecksV3(state) || (usesSrdSleepAllocation(state) && ctx?.descriptor === "sleep");
  const res = resolveSavingThrow(
    rng,
    target,
    save,
    dc,
    {
      source: "spell",
      school,
      sourceLabel: ctx?.sourceLabel ?? label,
      magicCircleEvilBonus: magicCircleEvilBonus(state, target, actor),
      ...ctx,
    },
    {
      actorId: actor.id,
      naturalAuto: v3,
      dynamic: v3,
      rulesVersion: effectiveRulesVersion(state),
    },
  );
  if (res.immune) {
    log(state, {
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      saveType: save,
      dc,
      check: res.outcome,
      message: `${target.name} é imune (${res.immuneReason}).`,
    });
    return true;
  }
  const natNote =
    res.natural === 20
      ? " (20 natural)"
      : res.natural === 1
        ? " (1 natural)"
        : "";
  log(state, {
    type: "save",
    actorId: actor.id,
    targetId: target.id,
    saveType: save,
    dice: res.outcome.dice,
    bonus: res.bonus,
    dc,
    total: res.total,
    modifiers: res.modifiers,
    natural: res.natural,
    check: res.outcome,
    message: res.passed
      ? `${target.name} resiste (${label} ${res.total} contra CD ${dc})${natNote}.`
      : `${target.name} falha em ${label} (${res.total} contra CD ${dc})${natNote}.`,
  });
  return res.passed;
}

export function areaVictims(state: CombatState, actor: Combatant, focus: Combatant, spell: ReturnType<typeof getSpell>): Combatant[] {
  const actorElev = combatantElevationFeet(state.map, actor);
  const focusElev = combatantElevationFeet(state.map, focus);
  const focusAnyAirborne =
    isCombatantAirborne(state.map, actor) || isCombatantAirborne(state.map, focus);
  return state.combatants.filter((enemy) => {
    if (enemy.team === actor.team || enemy.hp <= 0 || hasCondition(enemy, "dead")) return false;
    const enemyElev = combatantElevationFeet(state.map, enemy);
    const use3d = hasTerrain(state.map) || focusAnyAirborne || isCombatantAirborne(state.map, enemy);
    if (spell.shape === "burst") {
      if (combatDistanceFeet(state, focus, enemy) > (spell.radiusFeet ?? 10)) return false;
      if (use3d && !hasCombatantLineOfEffect(state, focus, enemy)) {
        return false;
      }
      return true;
    }
    if (spell.shape === "line") {
      if (use3d) {
        if (combatDistanceFeet(state, actor, enemy) > spell.rangeFeet) return false;
        if (!hasCombatantLineOfEffect(state, actor, enemy)) return false;
        // Verifica alinhamento vertical ao segmento 3D ator -> foco (tolerância de 1 cubo vertical / 5 pés).
        const horizFocus = Math.max(1, Math.hypot((focus.position.x - actor.position.x) * 5, (focus.position.y - actor.position.y) * 5));
        const horizEnemy = Math.hypot((enemy.position.x - actor.position.x) * 5, (enemy.position.y - actor.position.y) * 5);
        const t = Math.min(1, horizEnemy / horizFocus);
        const expectedZ = actorElev + (focusElev - actorElev) * t;
        if (Math.abs(enemyElev - expectedZ) > 5) return false;
      }
      if (!inLineArea(actor.position, focus.position, enemy.position, spell.rangeFeet)) return false;
      return true;
    }
    if (use3d) {
      if (combatDistanceFeet(state, actor, enemy) > spell.rangeFeet) return false;
      if (!hasCombatantLineOfEffect(state, actor, enemy)) return false;
      // Cone 3D: abertura vertical de ±45° em torno da inclinação ator -> foco.
      const horizEnemy = Math.hypot((enemy.position.x - actor.position.x) * 5, (enemy.position.y - actor.position.y) * 5);
      const horizFocus = Math.max(5, Math.hypot((focus.position.x - actor.position.x) * 5, (focus.position.y - actor.position.y) * 5));
      const expectedZ = actorElev + ((focusElev - actorElev) * horizEnemy) / horizFocus;
      if (Math.abs(enemyElev - expectedZ) > Math.max(5, horizEnemy)) return false;
      return inConeArea(actor.position, focus.position, enemy.position, spell.rangeFeet);
    }
    return inConeArea(actor.position, focus.position, enemy.position, spell.rangeFeet);
  });
}

/**
 * Seleção canônica única de vítimas para magias `effect.kind === "area-damage"` (incluindo
 * `chainSecondaryRadiusFeet` como Corrente de Relâmpagos com ordem determinística, limite `cl`
 * e linha de efeito, além de explosões/linhas/cones via `areaVictims`).
 * Compartilhada entre `tryEnqueueInteractiveSpellSr` e `resolveSpellEffect` para garantir
 * paridade exata (zero dados para não-alvo e exatamente 1 RM por alvo legal).
 */
export function collectAreaDamageSpellVictims(
  state: CombatState,
  actor: Combatant,
  focus: Combatant | null,
  spell: ReturnType<typeof getSpell>,
  cl: number,
  opts?: {
    focusPosition?: { x: number; y: number };
    focusElevationFeet?: number;
    snapshotTargetIds?: readonly string[];
  },
): Combatant[] {
  const effect = getSpellEffect(spell.id);
  if (!effect || effect.kind !== "area-damage") return [];

  if (opts?.snapshotTargetIds && opts.snapshotTargetIds.length > 0) {
    const out: Combatant[] = [];
    for (const id of opts.snapshotTargetIds) {
      const unit = state.combatants.find((c) => c.id === id);
      if (!unit) continue;
      if (effect.affectsAlliesAndSelf) {
        if (hasCondition(unit, "dead") || unit.hp <= -10) continue;
        if ((unit.undead || unit.construct) && unit.hp <= 0) continue;
        out.push(unit);
        continue;
      }
      if (unit.team === actor.team || !isTargetableEnemy(unit)) continue;
      out.push(unit);
    }
    return out;
  }

  const anchorPos = opts?.focusPosition ?? focus?.position;
  if (!anchorPos) return [];

  if (effect.p6DamageMechanic || spell.id === "delayed-blast-fireball") {
    return collectP6AreaDamageVictims(state, actor, focus, spell, opts);
  }
  if (effect.cylinderHeightFeet && effect.affectsAlliesAndSelf) {
    const baseElev =
      opts?.focusElevationFeet ??
      (focus ? combatantElevationFeet(state.map, focus) : elevationAt(state.map, anchorPos));
    return collectFlameStrikeRuntimeCylinderVictims(
      state,
      anchorPos,
      baseElev,
      spell.radiusFeet ?? 10,
      effect.cylinderHeightFeet,
    );
  }
  const anchorFlight: Combatant["flight"] =
    opts?.focusElevationFeet !== undefined
      ? focus?.flight
        ? { ...focus.flight, elevationFeet: opts.focusElevationFeet }
        : opts.focusElevationFeet > elevationAt(state.map, anchorPos)
          ? {
              schemaVersion: 1,
              mode: "flying",
              elevationFeet: opts.focusElevationFeet,
              headingDeg: 0,
              forwardMovedThisTurnFeet: 0,
              levelFeetSinceDescent: 0,
              straightFeetSinceTurn: 0,
            }
          : undefined
      : focus?.flight;
  const focusAnchor: Combatant = focus
    ? {
        ...focus,
        position: { ...anchorPos },
        ...(anchorFlight ? { flight: anchorFlight } : {}),
      }
    : {
        ...actor,
        id: "__sr_focus_anchor__",
        position: { ...anchorPos },
        ...(anchorFlight ? { flight: anchorFlight } : {}),
      };

  if (effect.chainSecondaryRadiusFeet) {
    const out: Combatant[] = [];
    if (focus && focus.team !== actor.team && isTargetableEnemy(focus)) {
      out.push(focus);
    }
    const secondaries = state.combatants
      .filter(
        (enemy) =>
          enemy.id !== focus?.id &&
          enemy.team !== actor.team &&
          isTargetableEnemy(enemy) &&
          combatDistanceFeet(state, focusAnchor, enemy) <= effect.chainSecondaryRadiusFeet! &&
          hasCombatantLineOfEffect(state, focusAnchor, enemy),
      )
      .sort((a, b) => {
        const distDiff =
          combatDistanceFeet(state, focusAnchor, a) -
          combatDistanceFeet(state, focusAnchor, b);
        if (distDiff !== 0) return distDiff;
        return a.id.localeCompare(b.id);
      })
      .slice(0, Math.max(1, cl));
    out.push(...secondaries);
    return out;
  }

  return areaVictims(state, actor, focusAnchor, spell);
}

/** Fatia estrita: destruição positiva e repreensão negativa; fuga, comando
 * e repreensão de unidade aérea exigem contrato adicional. */
function supportedTurningCandidates(state: CombatState, actor: Combatant, greater = false): TurningCandidate[] | null {
  const level = actor.turnUndeadLevel;
  if (!actor.turnUndeadMode || !actor.turnUndeadHasHolySymbol ||
      actor.meldedEquipment || !level || (actor.turnUndeadRemaining ?? 0) < 1 ||
      hasAntimagicSuppressionAt(state, actor)) return null;
  if (greater && (actor.turnUndeadMode !== "turn" || (actor.greaterTurningRemaining ?? 0) < 1 ||
      actor.greaterTurningMax === undefined)) return null;
  const candidates: TurningCandidate[] = [];
  for (const target of state.combatants) {
    if (target.id === actor.id || hasCondition(target, "dead") || target.hp <= 0 ||
        (!target.undead && !/\bundead\b/i.test(target.creatureType ?? ""))) continue;
    const distance = combatDistanceFeet(state, actor, target);
    if (distance > 60 || !hasCombatantLineOfEffect(state, actor, target)) continue;
    if (hasAntimagicSuppressionAt(state, target)) continue;
    if (target.hitDiceCount === undefined || target.turnResistance === undefined ||
        !Number.isFinite(target.hitDiceCount) || target.hitDiceCount <= 0 ||
        !Number.isFinite(target.turnResistance) || target.turnResistance < 0) return null;
    const candidate = { id: target.id, distanceFeet: distance, hitDice: target.hitDiceCount, resistance: target.turnResistance };
    const effectiveHd = effectiveTurningHitDice(candidate);
    const maxCheck = 20 + abilityModifier(abilityScore(actor, "cha")) + (actor.turnUndeadReligionBonus ?? 0) + (actor.turnUndeadGlory ? 2 : 0);
    if (effectiveHd > maxTurningHitDice(level, maxCheck)) continue;
    if (target.team === actor.team) return null;
    if (actor.turnUndeadMode === "turn" && !greater && level < 2 * effectiveHd) return null; // fuga
    if (actor.turnUndeadMode === "rebuke" && (level >= 2 * effectiveHd || isCombatantAirborne(state.map, target))) return null; // comando / voo

    candidates.push(candidate);
  }
  return candidates.length ? candidates : null;
}

function executeSupportedTurning(state: CombatState, actor: Combatant, rng: Rng, greater = false): void {
  const candidates = supportedTurningCandidates(state, actor, greater);
  const level = actor.turnUndeadLevel;
  if (!level || !candidates || !hasStandardAction(actor)) {
    throw new Error("Expulsão automática indisponível neste contexto; não foi gasta nenhuma tentativa.");
  }
  if (!(greater ? spendGreaterTurningAttempt(actor) : spendTurningAttempts(actor, 1))) throw new Error("Tentativas de expulsão insuficientes.");
  endOrdinaryInvisibility(state, actor); // expulsion is an offensive attempt, even when the check fails.
  spendStandardAction(actor);
  const cha = abilityModifier(abilityScore(actor, "cha"));
  const checkBonus = cha + (actor.turnUndeadReligionBonus ?? 0) + (actor.turnUndeadGlory ? 2 : 0);
  const checkRoll = rollD20(rng);
  const checkTotal = checkRoll + checkBonus;
  log(state, { type: "dice", tag: "turn-undead", actorId: actor.id, dice: [{ sides: 20, value: checkRoll }], bonus: checkBonus,
    total: checkTotal, message: `${actor.name}: teste de ${greater ? "Expulsão Maior" : "expulsão"} (máx. ${maxTurningHitDice(level, checkTotal)} DV), ${greater ? "1 tentativa normal e 1 uso maior gastos" : "1 tentativa gasta"}.` });
  if (!candidates.some(c => effectiveTurningHitDice(c) <= maxTurningHitDice(level, checkTotal))) return;
  const damageDice = actor.turnUndeadGlory ? 3 : 2;
  const damageRolls = Array.from({ length: damageDice }, () => rollDie(rng, 6));
  const damageBonus = level + cha;
  const damageTotal = damageRolls.reduce((sum, n) => sum + n, 0) + damageBonus;
  log(state, { type: "dice", tag: "turn-undead-budget", actorId: actor.id, dice: damageRolls.map(value => ({ sides: 6, value })),
    bonus: damageBonus, total: damageTotal, message: `${actor.name}: capacidade de expulsão ${Math.max(0, damageTotal)} DV (não é dano em PV).` });
  const outcomes = resolveUndeadTurning({ level, checkTotal, damageTotal, candidates, mode: actor.turnUndeadMode!, greater });
  for (const outcome of outcomes) {
    const target = state.combatants.find(c => c.id === outcome.id)!;
    if (outcome.effect === "rebuke") {
      applyActiveEffect(target, {
        id: `rebuke:${actor.id}:${target.id}:${state.round}`, effectSpecId: "divine:rebuke-undead",
        sourceActorId: actor.id, appliedRound: state.round, label: "Repreendido (acovardado)",
        sourceLabel: "Condição", description: "Não pode agir nem ameaçar; -2 CA e perde bônus de DES.",
        durationKind: "rounds", durationRounds: 10, remainingRounds: 10,
        durationSeconds: 60, remainingSeconds: 60, conditions: ["rebuked"], dispellable: false,
      });
      target.attackSequence = undefined;
      log(state, { type: "condition", tag: "rebuked", actorId: actor.id, targetId: target.id,
        message: `${target.name} é repreendido por 10 rodadas e fica acovardado.` });
      continue;
    }
    if (outcome.effect !== "destroy") throw new Error("Efeito de expulsão não automatizado.");
    const hpBefore = target.hp;
    target.hp = 0;
    addCondition(target, "dead");
    syncVitalConditions(target);
    log(state, { type: "turn-undead-destroy", actorId: actor.id, targetId: target.id,
      message: `${target.name} é destruído pela ${greater ? "Expulsão Maior" : "expulsão de mortos-vivos"}.` });
    noteDown(state, target, hpBefore);
  }
  cleanupAndLogHolds(state);
}

function debitDivineMetamagic(state: CombatState, actor: Combatant, meta: NonNullable<CombatAction["metamagic"]>): void {
  const cost = metamagicCost(meta.featId);
  if (!spendTurningAttempts(actor, cost)) throw new Error("Tentativas de expulsão insuficientes.");
  log(state, {type: "cast", actorId: actor.id, message:
    `${actor.name} usa Metamagia Divina (${meta.featId === "persistent-spell" ? "Persistente" : "Estender"}): ${cost} expulsões gastas, ${actor.turnUndeadRemaining} restantes.`});
}

function resolveSpell(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  opts: { skipProvoke?: boolean; skipGrappleCheck?: boolean; skipSpend?: boolean; casterLevelOverride?: number } = {},
): void {
  if (!action.spellId) throw new Error("Magia não informada");
  const baseSpell = getSpell(action.spellId);
  if(isSelfUtilitySpellId(baseSpell.id)){
    if((action.targetId&&action.targetId!==actor.id)||action.targetIds?.length||hasAntimagicSuppressionAt(state,actor))throw Error("Conjuração pessoal indisponível.");
    if(baseSpell.id==="spell-jump"&&(!hasVerifiedJumpItemBreakdown(actor)||actor.activeTransformation||actor.meldedEquipment))throw Error("Salto exige forma natural e ficha atualizada.");
    if(action.preparedEntryId){
      const source=actor.preparedEntries?.find(e=>e.entryId===action.preparedEntryId);
      if(!source||source.viaAnyspell||source.preparedMetamagic)throw Error("Fonte especial de magia não homologada neste piloto.");
    }
    if(!opts.skipSpend&&hasAuthoritativePreparedEntries(actor)&&!action.preparedEntryId&&
       (actor.preparedEntries??[]).filter(e=>e.executable&&!e.spent&&canonicalizeSpellId(e.spellId)===baseSpell.id).length!==1)
      throw Error("Selecione a preparação exata da magia.");
  }
  if(baseSpell.id==="enlarge-person")throw new Error("Conjuração exclusiva do piloto de host autorizado.");
  if(baseSpell.id==="align-weapon"){
    if(!state.alignWeaponPilot || (state.alignWeaponLocalEligibleEntries && !state.alignWeaponLocalEligibleEntries[actor.id]?.includes(action.preparedEntryId??"")) || opts.skipSpend || action.continueCast || threatenedByEnemy(state,actor) || hasAntimagicSuppressionAt(state,actor)) throw new Error("Piloto Alinhar Arma indisponível.");
    if(state.alignWeaponMesaRunId&&(activeActionOptions?.alignWeaponMesaOwner?.actorId!==actor.id||activeActionOptions.alignWeaponMesaOwner.runId!==state.alignWeaponMesaRunId))throw Error("Alinhar Arma exige dono autenticado na Mesa.");
    const blocked=alignWeaponError(actor,action);if(blocked)throw new Error(blocked);
  } else if(action.weaponAlignment || action.targetWeaponInstanceId) throw new Error("Parâmetros de Alinhar Arma inválidos.");
  if (action.continueCast) {
    const pending = actor.pendingSpellCast;
    if (
      !pending ||
      pending.spellId !== baseSpell.id ||
      pending.roundsCompleted >= pending.roundsTotal ||
      pending.lastChanneledRound >= state.round
    ) {
      throw new Error("Nenhuma conjuração multi-rodada pendente elegível para continuar.");
    }
    if (!canStartFullRoundCast(actor)) {
      throw new Error("Continuar a conjuração exige ação de rodada completa.");
    }
    if (!opts.skipGrappleCheck && isTacticsV2(state) && isGloballyGrappled(state, actor.id)) {
      const check = canCastInGrappleState(state, actor, { ...baseSpell, level: pending.spellLevel });
      if (!check.allowed) {
        cancelPendingSpellCast(state, actor, check.reason ?? "agarrado");
        return;
      }
      if (check.concentrationDc !== null) {
        const dc = check.concentrationDc;
        const roll = rollD20(rng);
        const bonus = concentrationBonus(actor);
        const total = roll + bonus;
        log(state, {
          type: "concentration",
          actorId: actor.id,
          dice: [{ sides: 20, value: roll }],
          bonus,
          dc,
          total,
          message:
            total >= dc
              ? `${actor.name} mantém Concentração agarrado em ${baseSpell.name} (${total} contra CD ${dc}).`
              : `${actor.name} perde a conjuração de ${baseSpell.name} agarrado (Concentração ${total} contra CD ${dc}).`,
        });
        if (total < dc) {
          actor.pendingSpellCast = undefined;
          return;
        }
      }
    }
    pending.roundsCompleted += 1;
    pending.lastChanneledRound = state.round;
    log(state, {
      type: "cast",
      actorId: actor.id,
      ...(pending.targetId ? { targetId: pending.targetId } : {}),
      message: `${actor.name} continua conjurando ${baseSpell.name} (rodada ${pending.roundsCompleted}/${pending.roundsTotal}).`,
    });
    return;
  }
  if (baseSpell.id === "polymorph" || baseSpell.id === "draconic-polymorph") throw new Error(`Escolha uma forma de ${baseSpell.name} na ação Transformar.`);
  const cureConversion = action.type === "convert-cleric-cure";
  const inflictConversion = action.type === "convert-cleric-inflict";
  const chosenEntry = baseSpell.id==="align-weapon" && state.alignWeaponPilot
    ? actor.preparedEntries?.find(e=>e.entryId===action.preparedEntryId&&!e.spent)
    : !opts.skipSpend
    ? cureConversion
      ? resolveClericCureConversion(actor, baseSpell.id, action.preparedEntryId)
      : inflictConversion
        ? resolveClericInflictConversion(actor, baseSpell.id, action.preparedEntryId)
        : resolvePreparedEntryForCast(actor, baseSpell.id, action.preparedEntryId)
    : undefined;
  if(baseSpell.id==="ray-of-exhaustion" && (state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||!chosenEntry||opts.skipSpend||!action.preparedEntryId||chosenEntry.viaAnyspell||chosenEntry.domainRestricted||action.metamagic||
    (actor.arcaneSpellFailurePercent??0)>0||chosenEntry.progressionId!=="wizard"||chosenEntry.circle!==(chosenEntry.preparedMetamagic?.featId==="extend-spell"?4:3)))throw new Error("Raio da Exaustão: piloto Mesa GM com P3, preparo exato de Mago C3/Estender C4 sem falha arcana por armadura.");
  if(baseSpell.id==="enervation"&&(!canPilotEnervationActor(state,actor)||!canPilotEnervationEntry(actor,chosenEntry)||!chosenEntry||opts.skipSpend||!action.preparedEntryId||chosenEntry.viaAnyspell||chosenEntry.domainRestricted||chosenEntry.preparedMetamagic||action.metamagic||
    (actor.arcaneSpellFailurePercent??0)>0||chosenEntry.progressionId!=="wizard"||chosenEntry.circle!==4))throw new Error("Magia indisponível neste contexto.");
  if(baseSpell.id==="touch-of-idiocy"&&(state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||!chosenEntry||opts.skipSpend||!action.preparedEntryId||
    chosenEntry.viaAnyspell||chosenEntry.domainRestricted||action.metamagic||(actor.arcaneSpellFailurePercent??0)>0||chosenEntry.progressionId!=="wizard"||
    chosenEntry.circle!==(chosenEntry.preparedMetamagic?.featId==="extend-spell"?3:2)))throw new Error("Toque da Idiotice indisponível neste contexto.");
  if (cureConversion && (!chosenEntry || opts.skipSpend || action.metamagic ||
      !action.targetId || !state.combatants.some(c=>c.id===action.targetId && c.team===actor.team && isLivingCureTarget(c)))) {
    throw new Error("Conversão de cura inválida ou indisponível.");
  }
  if (inflictConversion && (!chosenEntry || opts.skipSpend || action.metamagic ||
      (!action.targetId && !action.targetIds?.length))) {
    throw new Error("Conversão espontânea de infligir inválida ou indisponível.");
  }
  if (!opts.skipSpend && action.preparedEntryId && !chosenEntry) {
    throw new Error("Espaço de magia preparada indisponível ou já gasto.");
  }
  if (action.metamagic) {
    const reason = validateDivineMetamagic(actor, chosenEntry, action.metamagic);
    if (opts.skipSpend || !action.preparedEntryId || reason) throw new Error(reason ?? "Metamagia exige preparo explícito");
  }
  const spend = () => {
    if(baseSpell.id==="align-weapon"&&state.alignWeaponPilot){
      if(!chosenEntry||chosenEntry.spent)return false;
      chosenEntry.spent=true;
      const legacy=actor.spells.find(s=>s.id==="align-weapon"&&s.remaining>0);if(legacy)legacy.remaining--;
      return true;
    }
    const spent = spendSpell(actor, (cureConversion || inflictConversion) ? chosenEntry!.spellId : baseSpell.id, chosenEntry?.entryId ?? action.preparedEntryId);
    if (spent && action.metamagic) debitDivineMetamagic(state, actor, action.metamagic);
    return spent;
  };
  const viaAnyspell = chosenEntry?.viaAnyspell;
  const preparedMeta = chosenEntry?.preparedMetamagic;
  if (preparedMeta) {
    const reason = validateDurationMetamagic(actor.feats, chosenEntry.spellId, preparedMeta.featId);
    if (reason || action.metamagic || chosenEntry.viaAnyspell || !action.preparedEntryId ||
        chosenEntry.circle !== preparedMeta.nativeCircle + metamagicSlotAdjustment(preparedMeta.featId) ||
        preparedMeta.spellId !== chosenEntry.spellId) throw new Error(reason ?? "Preparo metamágico exige seleção exata, sem acumular DMM");
  }
  const effectiveMeta = action.metamagic ?? (preparedMeta ? {featId: preparedMeta.featId, paidWithDmm: false} : undefined);
  const divineProgression = chosenEntry
    ? actor.casterProgressions?.find(p => p.listId === chosenEntry.progressionId)
    : undefined;
  const spell = viaAnyspell ? { ...baseSpell, level: viaAnyspell.arcaneCircle } :
    divineProgression ? { ...baseSpell, level: preparedMeta?.nativeCircle ?? chosenEntry!.nativeDomainCircle ?? baseSpell.levelsByList?.[divineProgression.listId] ?? chosenEntry!.circle } :
    baseSpell;
  if(!opts.skipSpend&&!idiocyCastAbilityAllowed(actor,chosenEntry,spell.level,cureConversion||inflictConversion))throw new Error("Atributo efetivo insuficiente para conjurar esta magia.");
  const formCastCheck = canCastSpellInCurrentForm(actor);
  if (!formCastCheck.allowed) {
    throw new Error(formCastCheck.reason ?? "Conjuração bloqueada na forma atual");
  }
  if (isSpellBlockedBySilence(state, actor, spell)) {
    throw new Error("Silêncio mágico impede conjuração com componente verbal.");
  }
  if (!opts.skipSpend && isTacticsV2(state) && isGloballyGrappled(state, actor.id)) {
    const check = canCastInGrappleState(state, actor, spell);
    if (!check.allowed) {
      throw new Error(check.reason ?? "Conjuração bloqueada enquanto agarrado");
    }
    if (!opts.skipGrappleCheck && check.concentrationDc !== null) {
      const dc = check.concentrationDc;
      const roll = rollD20(rng);
      const bonus = concentrationBonus(actor);
      const total = roll + bonus;
      log(state, {
        type: "concentration",
        actorId: actor.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message:
          total >= dc
            ? `${actor.name} mantém Concentração agarrado (${total} contra CD ${dc}).`
            : `${actor.name} perde a magia agarrado (Concentração ${total} contra CD ${dc}).`,
      });
      if (total < dc) {
        spend();
        return;
      }
    }
  }
  const spellTarget = state.combatants.find((c) => c.id === action.targetId);
  if(isInstantDeathSpellId(spell.id)&&(!spellTarget||!canTargetInstantDeathSpell(state,actor,spellTarget)||
    !hasCombatantLineOfEffect(state,actor,spellTarget)||!hasCombatantLineOfSight(state,actor,spellTarget)))throw new Error("Alvo indisponível para a magia.");
  if(spell.id==="ray-of-exhaustion"&&(!spellTarget||spellTarget.team===actor.team||!isTargetableEnemy(spellTarget)||!canTargetInstantDeathSpell(state,actor,spellTarget)||
    !hasCombatantLineOfEffect(state,actor,spellTarget)||!hasCombatantLineOfSight(state,actor,spellTarget)))throw new Error("Alvo indisponível para a magia.");
  if(spell.id==="enervation"&&(!spellTarget||!canPilotEnervationTarget(spellTarget)||spellTarget.team===actor.team||!isTargetableEnemy(spellTarget)||!hasCombatantLineOfEffect(state,actor,spellTarget)||
    !canTargetInstantDeathSpell(state,actor,spellTarget)||!hasCombatantLineOfSight(state,actor,spellTarget)))throw new Error("Alvo indisponível para a magia.");
  if(spell.id==="touch-of-idiocy"&&(!spellTarget||spellTarget.ownerId||spellTarget.kind!=="monster"||spellTarget.companionMeta||spellTarget.team===actor.team||!isTargetableEnemy(spellTarget)||
    combatDistanceFeet(state,actor,spellTarget)>actor.reachFeet||!hasCombatantLineOfEffect(state,actor,spellTarget)||
    !canTargetInstantDeathSpell(state,actor,spellTarget)||!hasCombatantLineOfSight(state,actor,spellTarget)))throw new Error("Alvo indisponível para a magia.");
  if (isP7WavesSpellId(spell.id) && !p7WavesDirection(state, actor, action)) throw new Error("Escolha uma direção válida para o cone.");
  const rawEffectiveCl = viaAnyspell?.casterLevel ?? divineProgression?.casterLevel ?? opts.casterLevelOverride ?? actor.casterLevel;
  const effectiveCl = Math.max(1, rawEffectiveCl - activeNegativeLevels(actor));
  if(isInstantDeathSpellId(spell.id)&&spellTarget&&combatDistanceFeet(state,actor,spellTarget)>effectiveSpellRangeFeet(spell,effectiveCl))throw new Error("Alvo indisponível para a magia.");
  if (((spell.castingTimeRounds ?? 1) >= 2 || spell.completesNextTurn) && !opts.skipSpend && !canStartFullRoundCast(actor)) {
    throw new Error(
      spell.completesNextTurn
        ? `${spell.name} exige tempo de conjuração de 1 rodada completa.`
        : `${spell.name} exige ação de rodada completa (${spell.castingTimeRounds} rodadas).`,
    );
  }
  if (action.targetIds !== undefined) {
    if (!isP1bMultiTargetSpell(spell.id)) {
      throw new Error(`${spell.name} aceita apenas um alvo por conjuração.`);
    }
    const multiCheck = isR2InflictMassSpellId(spell.id)
      ? resolveAndValidateInflictMassTargets(state, actor, spell, action, effectiveCl, {
          inflictConversion,
        })
      : spell.id === "horrid-wilting"
        ? resolveAndValidateHorridWiltingTargets(state, actor, spell, action, effectiveCl)
        : isP6BuffMultiTargetSpellId(spell.id)
          ? resolveAndValidateP6BuffMultiTargets(state, actor, spell, action, effectiveCl)
          : resolveAndValidateP1bTargets(state, actor, spell, action, effectiveCl, {
              cureConversion,
            });
    if (!multiCheck.ok) throw new Error(multiCheck.error);
  }
  const targetForCheck = spell.target === "self" ? actor : spellTarget;
  if (targetForCheck) {
    const eligErr = spellTargetEligibilityError(actor, targetForCheck, spell, effectiveCl, {
      cureConversion,
      inflictConversion,
      action,
    });
    if (eligErr) throw new Error(eligErr);
    if(spell.id==="spikes"&&(visionMagicSuppressedAt(state,actor)||visionMagicSuppressedAt(state,targetForCheck)))throw new Error("Espinhos indisponível sob Campo Antimagia.");
  }
  if (spellTarget) faceToward(actor, spellTarget.position);
  const threatened = state.combatants.some(
    (e) =>
      e.team !== actor.team &&
      canThreaten(e, state) &&
      isCombatantThreatenedBy(state, actor, e, effectiveThreatReachFeet(e)),
  );
  if (!opts.skipSpend && threatened && action.defensive && !opts.skipProvoke) {
    const dc = 15 + spell.level;
    const roll = rollD20(rng);
    const bonus = concentrationBonus(actor);
    const total = roll + bonus;
    log(state, {
      type: "concentration",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      message:
        total >= dc
          ? `${actor.name} conjura na defensiva (${total} contra CD ${dc}).`
          : `${actor.name} falha na Concentração (${total} contra CD ${dc}) e perde a magia.`,
    });
    if (total < dc) {
      spend();
      return;
    }
  } else if (!opts.skipSpend && threatened && !opts.skipProvoke) {
    provokeAoo(state, actor, actor.position, rng, "conjuração", {
      aooMode: "auto",
      interrupted: action,
      remainingPath: [],
      moveOpts: {},
    });
    if (!canAct(actor)) return;
  }
  if (!opts.skipSpend && !spend()) {
    throw new Error("Sem espaços ou magias preparadas");
  }

  if (viaAnyspell) {
    const asfCheck = rollArcaneSpellFailureForAnyspell(state, actor, viaAnyspell, spell.name, rng);
    if (!asfCheck.passed) {
      checkEnd(state);
      return;
    }
  }

  if (hasCondition(actor, "deafened") && spell.components?.verbal !== false) {
    const pct = rollDie(rng, 100);
    if (pct <= 20) {
      log(state, {
        type: "miss",
        actorId: actor.id,
        dice: [{ sides: 100, value: pct }],
        dc: 20,
        total: pct,
        tag: "deafened-spell-failure",
        message: `Surdez (20%): d% ${pct} ≤ 20% — ${actor.name} falha ao conjurar ${spell.name} (componente verbal; espaço gasto).`,
      });
      checkEnd(state);
      return;
    }
  }

  // SRD 3.5 Blink: 20% de chance de magias próprias ativarem no Plano Etéreo (sem efeito no Material; espaço gasto)
  if (hasActiveBlink(actor, visionMagicSuppressedAt(state, actor)) && spell.id !== "blink" && spell.id!=="ray-of-exhaustion" && spell.id!=="touch-of-idiocy" && spell.id!=="enervation") {
    const blinkSpellPct = rollDie(rng, 100);
    if (blinkSpellPct <= 20) {
      log(state, {
        type: "miss",
        actorId: actor.id,
        dice: [{ sides: 100, value: blinkSpellPct }],
        dc: 20,
        total: blinkSpellPct,
        tag: "blink-spell-failure",
        message: `Piscar (20%): d% ${blinkSpellPct} ≤ 20% — ${actor.name} conjura ${spell.name} no Plano Etéreo sem efeito no Material (espaço gasto).`,
      });
      checkEnd(state);
      return;
    }
  }

  if (((spell.castingTimeRounds ?? 1) >= 2 || spell.completesNextTurn) && !opts.skipSpend) {
    const roundsTotal = spell.castingTimeRounds ?? 1;
    actor.pendingSpellCast = {
      spellId: spell.id,
      ...(chosenEntry?.entryId ?? action.preparedEntryId
        ? { preparedEntryId: chosenEntry?.entryId ?? action.preparedEntryId }
        : {}),
      ...(action.targetId ? { targetId: action.targetId } : {}),
      ...(action.targetIds ? { targetIds: [...action.targetIds] } : {}),
      ...(action.destination ? { destination: { ...action.destination } } : {}),
      ...(action.restorationAbility ? { restorationAbility: action.restorationAbility } : {}),
      ...(action.restorationMode ? { restorationMode: action.restorationMode } : {}),
      ...(action.cleanseChoice ? { cleanseChoice: action.cleanseChoice } : {}),
      ...(action.blindnessDeafnessChoice ? { blindnessDeafnessChoice: action.blindnessDeafnessChoice } : {}),
      ...(action.dispelMode ? { dispelMode: action.dispelMode } : {}),
      ...(action.dispelEffectId ? { dispelEffectId: action.dispelEffectId } : {}),
      casterLevel: effectiveCl,
      spellAbility: viaAnyspell?.spellAbility ?? divineProgression?.spellAbility ?? actor.spellAbility,
      spellLevel: spell.level,
      startedRound: state.round,
      lastChanneledRound: state.round,
      roundsTotal,
      roundsCompleted: 1,
      ...(action.defensive ? { defensive: true } : {}),
      ...(viaAnyspell ? { viaAnyspell: structuredClone(viaAnyspell) } : {}),
      ...(activeActionOptions?.allowGmArbitrationOnPc ? { allowGmArbitrationOnPc: true } : {}),
    };
    log(state, {
      type: "cast",
      actorId: actor.id,
      ...(action.targetId ? { targetId: action.targetId } : {}),
      message: spell.completesNextTurn
        ? `${actor.name} inicia a conjuração de ${spell.name} (1 rodada completa · conclui no início do próximo turno).`
        : `${actor.name} inicia a conjuração de ${spell.name} (rodada 1/${roundsTotal} · ação de rodada completa).`,
    });
    checkEnd(state);
    return;
  }

  log(state, {
    type: "cast",
    actorId: actor.id,
    message: viaAnyspell
      ? `${actor.name} conjura ${spell.name} (Anyspell · Domínio ${viaAnyspell.domainSlotCircle}º · Arcana ${viaAnyspell.arcaneCircle}º · NC ${viaAnyspell.casterLevel}).`
      : (cureConversion || inflictConversion) ? `${actor.name} converte uma preparação normal do ${chosenEntry!.circle}º círculo em ${spell.name}.`
      : `${actor.name} conjura ${spell.name}${preparedMeta ? " (preparo metamágico)" : ""}.`,
  });

  const nonHostileZoneIds = new Set(["obscuring-mist", "fog-cloud", "solid-fog", "sleet-storm"]);
  const hostileCast = isP7WavesSpellId(spell.id) ||
    !nonHostileZoneIds.has(spell.id) &&
    (Boolean(
      spellTarget &&
        ((spell.target === "enemy" && spellTarget.team !== actor.team) ||
          (spell.target === "ally" && spellTarget.team !== actor.team && getSpellEffect(spell.id)?.kind === "cure") ||
          (spell.target === "area" &&
            (spell.id === "silence"
              ? spellTarget.team !== actor.team
              : getSpellEffect(spell.id)?.kind === "area-damage"
              ? collectAreaDamageSpellVictims(state, actor, spellTarget, spell, effectiveCl).some(
                  (v) => v.team !== actor.team,
                )
              : areaVictims(state, actor, spellTarget, spell).length > 0))),
    ) ||
      Boolean(
        (spell.id === "flame-strike" || P6_DAMAGE_POINT_CAST_SPELL_IDS.has(spell.id)) &&
          action.destination &&
          collectAreaDamageSpellVictims(state, actor, null, spell, effectiveCl, {
            focusPosition: action.destination,
            focusElevationFeet: action.destinationElevationFeet ?? elevationAt(state.map, action.destination),
          }).some((v) => v.team !== actor.team),
      ) ||
      Boolean(
        spell.id === "glitterdust" &&
          action.destination &&
          state.combatants.some(
            (e) =>
              e.team !== actor.team &&
              !hasCondition(e, "dead") &&
              e.hp > -10 &&
              distanceFeet(action.destination!, e.position) <= (spell.radiusFeet ?? 10),
          ),
      ) ||
      Boolean(
        action.targetIds?.some((tid) => {
          const t = state.combatants.find((c) => c.id === tid);
          return Boolean(t && t.team !== actor.team);
        }),
      ));
  // A ward ends on an offensive attempt, before RM/Will continuations. For point/area
  // damage and control the attempt itself suffices, even in an empty area: otherwise
  // the ward's disappearance could disclose an unseen enemy. Do not change invisibility.
  const wardEffect = getSpellEffect(spell.id);
  const inherentlyOffensive = spell.target === "enemy" || isP7WavesSpellId(spell.id) ||
    wardEffect?.kind === "area-damage" || (wardEffect?.kind === "control" && !nonHostileZoneIds.has(spell.id) && spell.id !== "silence") ||
    wardEffect?.kind === "p6-multi-damage" || wardEffect?.kind === "mass-negative-energy" ||
    (wardEffect?.kind === "buff" && Boolean(wardEffect.enemyPenalty)) ||
    P6_DAMAGE_POINT_CAST_SPELL_IDS.has(spell.id) || spell.id === "glitterdust";
  const directlyHostile = !nonHostileZoneIds.has(spell.id) && (spell.target !== "area" || spell.id === "silence") &&
    [action.targetId, ...(action.targetIds ?? [])].some(id => state.combatants.some(c => c.id === id && c.team !== actor.team));
  if (inherentlyOffensive || directlyHostile) breakHideWardForActor(state, actor);
  const spellActionToResolve = effectiveMeta ? { ...action, metamagic: effectiveMeta } : action;
  const spellAbilityOverride = viaAnyspell?.spellAbility ?? divineProgression?.spellAbility;
  const srCastMetadata: SpellSrCastMetadata = {
    effectiveSpellLevel: spell.level,
    ...(spell.school ? { spellSchool: spell.school } : {}),
    ...(spellAbilityOverride ? { spellAbilityOverride } : {}),
    ...(chosenEntry?.entryId ?? action.preparedEntryId
      ? { preparedEntryId: chosenEntry?.entryId ?? action.preparedEntryId }
      : {}),
    ...(chosenEntry?.progressionId ? { originProgressionId: chosenEntry.progressionId } : {}),
    ...(viaAnyspell
      ? { originListId: viaAnyspell.arcaneListId }
      : divineProgression?.listId
        ? { originListId: divineProgression.listId }
        : chosenEntry?.progressionId
          ? { originListId: chosenEntry.progressionId }
          : {}),
    originKind: viaAnyspell
      ? "anyspell"
      : cureConversion
        ? "cleric-cure-conversion"
        : inflictConversion
          ? "cleric-inflict-conversion"
          : preparedMeta
            ? "prepared-metamagic"
            : chosenEntry?.domainRestricted
              ? "prepared-domain"
              : chosenEntry
                ? "prepared-normal"
                : "spontaneous",
    ...(chosenEntry?.domainRestricted ? { domainRestricted: true } : {}),
    ...(chosenEntry?.circle !== undefined ? { slotCircle: chosenEntry.circle } : {}),
    ...(viaAnyspell ? { viaAnyspell: structuredClone(viaAnyspell) } : {}),
    ...(effectiveMeta ? { effectiveMetamagic: { ...effectiveMeta } } : {}),
  };
  if (
    state.interactiveRolls?.enabled &&
    !activeActionOptions?.bypassInteractivePrompt &&
    !activeActionOptions?.aiAuto &&
    !activeActionOptions?.srPreResolvedOutcomes && spell.id!=="ray-of-exhaustion" && spell.id!=="touch-of-idiocy" && spell.id!=="enervation"
  ) {
    const enqueuedSr = tryEnqueueInteractiveSpellSr({
      state,
      actor,
      spell,
      action: spellActionToResolve,
      effectiveCl,
      spellAbilityOverride,
      castMetadata: srCastMetadata,
      hostileCast,
      nowMs: activeActionOptions?.nowMs,
      ...(activeActionOptions?.isTargetDetectable
        ? {
            isTargetPerceivedByCaster: (target) =>
              activeActionOptions!.isTargetDetectable!(actor, target, state),
          }
        : {}),
      hasSpellImmunityAgainst,
      hasAntimagicSuppressionAt,
      hasMagicMissileShield,
      hasDeathWardProtection: (t) => hasDeathWardProtection(t).active,
      isUndeadCombatant,
      isConstructCombatant,
      isLivingCureTarget,
      isTargetableEnemy,
      collectAreaDamageVictims: (st, act, foc, sp, clVal, opts) =>
        collectAreaDamageSpellVictims(st, act, foc, sp, clVal, opts),
      collectAreaVictims: areaVictims,
      collectSleepVictims: (st, act, focus, sp, hdBudget, maxTargetHd) => {
        const strict = usesSrdSleepAllocation(st);
        if (strict) return allocateSleepTargets(st, focus, hdBudget, sp.radiusFeet ?? 10);
        let hd = hdBudget;
        const chosen: Combatant[] = [];
        for (const v of areaVictims(st, act, focus, sp)
          .filter((c) => !c.undead && !c.construct)
          .sort((a, b) => a.maxHp - b.maxHp)) {
          const vHd = Math.max(1, Math.round(v.maxHp / 4));
          if (vHd > (maxTargetHd ?? 4) || vHd > hd) continue;
          chosen.push(v);
          hd -= vHd;
          if (hd <= 0) break;
        }
        return chosen;
      },
      collectEnemyPenaltyFoes: (st, act, radiusFeet) =>
        st.combatants.filter(
          (c) =>
            c.team !== act.team &&
            isTargetableEnemy(c) &&
            combatDistanceFeet(st, act, c) <= radiusFeet &&
            hasCombatantLineOfEffect(st, act, c),
        ),
    });
    if (enqueuedSr && enqueuedSr.length > 0) {
      checkEnd(state);
      return;
    }
  }
  resolveSpellEffect(
    state,
    actor,
    spell,
    spellActionToResolve,
    rng,
    effectiveCl,
    spellAbilityOverride,
    srCastMetadata,
  );
  if (hostileCast) endOrdinaryInvisibility(state, actor, false);
  checkEnd(state);
}

/**
 * Resolver a single standard-action exploration buff in the canonical spell engine.
 * The caller supplies actual scene positions/vitals, after advancing six seconds in
 * the narrative clock. No initiative, turn, encounter, attack or enemy is created.
 */
export function resolvePreparedSceneBuff(input: {
  map: ArenaMap;
  party: Combatant[];
  actorId: string;
  targetId: string;
  preparedEntryId: string;
  metamagic?: CombatAction["metamagic"];
  magicVestmentTarget?: CombatAction["magicVestmentTarget"];
  energyType?: CombatAction["energyType"];
  targetWeaponId?: CombatAction["targetWeaponId"];
  magicFangMode?: CombatAction["magicFangMode"];
  spellImmunityIds?: CombatAction["spellImmunityIds"];
  seed: number;
  elapsedRounds: number;
}): { party: Combatant[]; events: CombatEvent[] } {
  const rng = createRng(input.seed);
  const state: CombatState = {
    seed: input.seed, rngState: rng.state(), round: input.elapsedRounds + 1,
    turnIndex: 0, initiative: [{id: input.actorId, total: 0, dex: 0}],
    combatants: structuredClone(input.party), map: structuredClone(input.map),
    log: [], actionLog: [], status: "active", rulesVersion: DEFAULT_NEW_COMBAT_RULES,
    endPolicy: "manual-gm", holds: [], nextHoldSeq: 1,
  };
  const actor = state.combatants.find(c => c.id === input.actorId);
  const target = state.combatants.find(c => c.id === input.targetId);
  if (!actor || !target || actor.team !== "party" || target.team !== "party" ||
      !canAct(actor) || actor.restraint || hasCondition(actor,"sleeping") ||
      hasCondition(actor,"grappled") || hasCondition(actor,"pinned") ||
      hasCondition(target,"dead") || target.hp <= -10) throw new Error("Conjurador ou alvo indisponível");
  const entry = actor.preparedEntries?.find(e => e.entryId === input.preparedEntryId);
  const reason = validateSceneBuffEntry(actor, entry);
  if (!entry || reason) throw new Error(reason ?? "Preparo de magia indispensável");
  if (input.metamagic) {
    const blocked = validateDivineMetamagic(actor, entry, input.metamagic);
    if (blocked) throw new Error(blocked);
  }
  const spell = getSpell(entry.spellId);
  if (spell.target === "self" && target.id !== actor.id) throw new Error("Magia de alcance pessoal");
  if (input.magicVestmentTarget && spell.id !== "magic-vestment") throw new Error("Vestimenta inválida para esta magia");
  if (input.energyType && spell.id !== "resist-energy" && spell.id !== "protection-from-energy") {
    throw new Error("Tipo de energia inválido para esta magia");
  }
  if (
    input.targetWeaponId &&
    spell.id !== "magic-weapon" &&
    spell.id !== "magic-weapon-greater" &&
    spell.id !== "magic-fang" &&
    spell.id !== "magic-fang-greater"
  ) {
    throw new Error("Alvo de arma inválido para esta magia");
  }
  if (input.magicFangMode && spell.id !== "magic-fang-greater") {
    throw new Error("Modo de Presa Mágica Maior inválido para esta magia");
  }
  if (input.spellImmunityIds && spell.id !== "spell-immunity" && spell.id !== "spell-immunity-greater") {
    throw new Error("Lista de Imunidade à Magia inválida para esta magia");
  }
  const progression = actor.casterProgressions?.find(p => p.listId === entry.progressionId);
  validateExecutableSubstitutionTarget(state, actor, spell, target.id, progression?.casterLevel ?? actor.casterLevel);
  const action: CombatAction = {
    type: "cast", actorId: actor.id, targetId: target.id, spellId: spell.id,
    preparedEntryId: entry.entryId,
    ...(input.metamagic ? {metamagic: input.metamagic} : {}),
    ...(input.magicVestmentTarget ? {magicVestmentTarget: input.magicVestmentTarget} : {}),
    ...(input.energyType ? {energyType: input.energyType} : {}),
    ...(input.targetWeaponId ? {targetWeaponId: input.targetWeaponId} : {}),
    ...(input.magicFangMode ? {magicFangMode: input.magicFangMode} : {}),
    ...(input.spellImmunityIds ? {spellImmunityIds: input.spellImmunityIds} : {}),
  };
  // Reuse action eligibility (forms/prone/etc.) without invoking actual turn processing.
  const legal = getLegalActions(state, actor.id).some(candidate =>
    candidate.type === "cast" && candidate.spellId === action.spellId &&
    candidate.targetId === action.targetId && !candidate.defensive &&
    (!candidate.preparedEntryId || candidate.preparedEntryId === action.preparedEntryId));
  if (!legal) throw new Error("Conjuração ou alvo indisponível nesta cena");
  resolveSpell(state, actor, action, rng, {skipProvoke:true, casterLevelOverride:progression?.casterLevel});
  return {party: state.combatants, events: state.log};
}

function resolveSpellEffect(
  state: CombatState,
  actor: Combatant,
  spell: ReturnType<typeof getSpell>,
  action: CombatAction,
  rng: Rng,
  casterLevelOverride?: number,
  spellAbilityOverride?: Ability,
  castMetadata?: SpellSrCastMetadata,
): void {
  const cl = Math.max(1, casterLevelOverride ?? actor.casterLevel);
  const rulesVersion = effectiveRulesVersion(state);
  if(spell.id==="align-weapon"){
    if(!state.alignWeaponPilot || action.type!=="cast" || action.targetId!==actor.id ||
        (state.alignWeaponLocalEligibleEntries&&!state.alignWeaponLocalEligibleEntries[actor.id]?.includes(action.preparedEntryId??""))||alignWeaponError(actor,action,true))
      throw new Error("Piloto Alinhar Arma indisponível.");
    const aligned=alignedWeaponEffect(actor,action,cl,state.round,rulesVersion);
    if(state.alignWeaponMesaRunId){
      aligned.mesaAlignWeaponCarry={sourceRunId:state.alignWeaponMesaRunId,entryId:action.preparedEntryId!};
      state.alignWeaponMesaVerifiedEffects??={};
      state.alignWeaponMesaVerifiedEffects[actor.id]=[...(state.alignWeaponMesaVerifiedEffects[actor.id]??[]),aligned.id];
    }
    applyActiveEffect(actor,aligned);
    log(state,{type:"buff",actorId:actor.id,targetId:actor.id,message:`${actor.name}: Arma alinhada ao ${ALIGN_WEAPON_LABELS[action.weaponAlignment!]} (${cl} min).`});
    return;
  }
  const castActor =
    casterLevelOverride !== undefined || spellAbilityOverride !== undefined
      ? {
          ...actor,
          casterLevel: cl,
          ...(spellAbilityOverride ? { spellAbility: spellAbilityOverride } : {}),
        }
      : actor;

  if (
    spell.id === "light" ||
    spell.id === "daylight" ||
    spell.id === "darkness" ||
    spell.id === "darkvision" ||
    spell.id === "see-invisibility"
  ) {
    const target =
      spell.id === "see-invisibility"
        ? actor
        : (state.combatants.find((c) => c.id === action.targetId) ?? actor);
    const durationRounds = spell.id === "darkvision" ? cl * 600 : cl * 100;
    const labels: Record<string, string> = {
      light: "Luz (6 m / 12 m)",
      daylight: "Luz do Dia (18 m / 36 m)",
      darkness: "Escuridão (6 m)",
      darkvision: "Visão no Escuro (18 m)",
      "see-invisibility": "Ver o Invisível",
    };
    applyActiveEffect(target, {
      id: `spell-${spell.id}-${actor.id}-${state.round}`,
      effectSpecId: `spell:${spell.id}`,
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      durationRounds,
      remainingRounds: durationRounds,
      durationKind: spell.id === "darkvision" ? "hours" : "minutes",
      sourceLabel: "Magia",
      casterLevel: cl,
      dispellable: true,
      school: spell.school,
      conditions: [],
      label: labels[spell.id],
    });
    log(state, {
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      message: `${target.name} recebe ${labels[spell.id]}.`,
    });
    return;
  }

  const effect = getSpellEffect(spell.id);
  if (!effect) return;

  // Defesas P2 contra magias individuais direcionadas (Piscar 50% exceto Energia/Abjuração; Imagem Espelhada; quebra de Enfeitiçar)
  const singleDirectTarget =
    spell.target === "enemy" && action.targetId
      ? state.combatants.find((c) => c.id === action.targetId)
      : undefined;
  if (singleDirectTarget && (singleDirectTarget.team !== actor.team || (effect.kind==="instant-death"&&singleDirectTarget.id!==actor.id))) {
    breakCharmOnHostileAct(state, actor, singleDirectTarget, (ev) => log(state, ev));
    const dmgType =
      effect.kind === "magic-missile"
        ? "force"
        : effect.kind === "ray-or-touch"
          ? effect.damageType
          : undefined;
    const blinkFailPct = computeBlinkTargetedSpellFailPercent(state, actor, singleDirectTarget, spell, dmgType);
    if (blinkFailPct > 0) {
      const blinkPctRoll = rollDie(rng, 100);
      if (blinkPctRoll <= blinkFailPct) {
        log(state, {
          type: "miss",
          actorId: actor.id,
          targetId: singleDirectTarget.id,
          tag: "blink-spell-miss",
          dice: [{ sides: 100, value: blinkPctRoll }],
          dc: blinkFailPct,
          total: blinkPctRoll,
          message: `Piscar (50%): d% ${blinkPctRoll} ≤ 50% — ${spell.name} falha contra ${singleDirectTarget.name} no Plano Etéreo.`,
        });
        return;
      }
    }
    // Imagem Espelhada contra magias direcionadas individuais (sem jogada de ataque: Mísseis Mágicos destrói imagem; controle/debuff erra o real)
    if (
      (effect.kind === "magic-missile" || effect.kind === "control" || effect.kind === "power-word" || effect.kind==="instant-death") &&
      getActiveMirrorImageEffect(singleDirectTarget, visionMagicSuppressedAt(state, singleDirectTarget))
    ) {
      const mirrorRes = resolveP2MirrorImageInterception({
        state,
        attacker: actor,
        defender: singleDirectTarget,
        autoHit: effect.kind === "magic-missile",
        attackerHasBlindsight: hasBlindsightOnTarget(state, actor, singleDirectTarget),
        rng,
        logFn: (ev) => log(state, ev),
      });
      if (mirrorRes.intercepted) return;
    }
  }

  if (effect.kind === "power-word" && (spell.id === "power-word-blind" || spell.id === "power-word-stun")) {
    const target = singleDirectTarget;
    if (!target) throw Error("Alvo inválido");
    if (spellResisted(state, castActor, target, rng, false, spell.id)) return;
    if (!singleConditionSpellCanAffect(state, target, spell.id)) {
      log(state,{type:"miss",actorId:actor.id,targetId:target.id,message:`${spell.name} não produz efeito.`}); return;
    }
    const rounds=powerWordDuration(spell.id,target.hp,rng);
    const settlingRequestId=state.interactiveRolls?.pending.find(r=>r.continuation.kind==="spell-resistance-check"&&
      r.continuation.spellId===spell.id&&r.continuation.casterId===actor.id&&r.continuation.targetId===target.id&&
      state.interactiveRolls?.settledSpellSrBatchIds?.includes(r.continuation.groupId))?.id;
    if(rounds!==undefined&&applySingleConditionSpell({state,casterId:actor.id,target,id:spell.id,label:spell.name,rounds,cl,rulesVersion,settlingRequestId,actionId:action.actionId})) {
      log(state,{type:"condition",actorId:actor.id,targetId:target.id,tag:spell.id==="power-word-blind"?"blinded":"stunned",message:`${target.name} é afetado por ${spell.name}.`});
    } else log(state,{type:"miss",actorId:actor.id,targetId:target.id,message:`${spell.name} não produz efeito.`});
    return;
  }

  if(effect.kind==="instant-death"){
    const target=state.combatants.find(c=>c.id===action.targetId);
    if(!target||!canTargetInstantDeath(target))return;
    if(instantDeathImmunity(state,target,effect.mechanic)){
      log(state,{type:"info",actorId:actor.id,targetId:target.id,message:`${spell.name} não surte efeito.`});return;
    }
    if(spellResisted(state,castActor,target,rng,true,spell.id))return;
    if(effect.mechanic==="power-word-kill"){
      if(target.hp<=100)killInstantDeath(state,target,actor.id,spell.name);
      else log(state,{type:"info",actorId:actor.id,targetId:target.id,message:`${spell.name} não surte efeito.`});
      return;
    }
    const dc=spellDc(castActor,spell.level,spell.school),cont:InstantDeathSaveContinuation={kind:"spell-instant-death-save",casterId:actor.id,targetId:target.id,spellId:"finger-of-death",spellName:spell.name,spellLevel:spell.level,cl,dc};
    if(state.interactiveRolls?.enabled&&shouldPromptInteractiveRollForCombatant(state,target)){
      const bd=effectiveSaveBreakdown(target,"fort",instantDeathSaveContext(state,actor,target,spell.name)),banner=saveBannerText("fort",spell.name,"spell");
      enqueuePendingRoll(state.interactiveRolls,{kind:"save",subkind:"fort",actor:target,dieSides:20,bonus:bd.total,modifiers:bd.modifiers,dc,saveType:"fort",sourceActorId:actor.id,sourceActorName:actor.name,sourceRef:spell.id,
       title:banner.title,narrative:banner.narrative,tooltip:banner.tooltip,nowMs:activeActionOptions?.nowMs,continuation:cont,blocksTurnProgression:true});
    }else resolveInstantDeathSave(state,cont,rng,{log:ev=>log(state,ev),hurt:(t,dmg)=>hurt(state,t,dmg,{damageType:"magic",ignoreDr:true}),kill:t=>killInstantDeath(state,t,actor.id,spell.name)});
    return;
  }
  if (effect.kind === "magic-missile") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    if (hasMagicMissileShield(target)) {
      log(state, {
        type: "miss",
        actorId: actor.id,
        targetId: target.id,
        message: `Escudo Arcano de ${target.name} bloqueia completamente os Mísseis Mágicos.`,
      });
      return;
    }
    if (spellResisted(state, castActor, target, rng, false, spell.id)) return;
    const missiles = Math.min(5, 1 + Math.floor((cl - 1) / 2));
    const missileDice: DieRoll[] = [];
    let damage = 0;
    for (let i = 0; i < missiles; i++) {
      const rolled = rollDice(rng, "1d4+1");
      missileDice.push(...diceFromRolls(4, rolled.rolls));
      damage += rolled.total;
    }
    const dealt = hurt(state, target, damage, { damageType: "force", ignoreDr: true });
    log(state, {
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      attackKind: "ranged-touch",
      dice: missileDice,
      bonus: damage - sumDice(missileDice),
      total: damage,
      dealt,
      message: damageText({
        name: target.name,
        amount: dealt,
        source: "mísseis mágicos",
        hp: listedHp(target),
      }),
    });
    return;
  }

  const buildP1bHooks = (): P1bResolutionHooks => ({
    nowMs: activeActionOptions?.nowMs,
    logFn: (ev) => log(state, ev),
    spellResistedFn: (st, cActor, tgt, r, incl, sid) => spellResisted(st, cActor, tgt, r, incl, sid),
    spellSaveFn: (st, cActor, tgt, lvl, save, r, school, ctx) => spellSave(st, cActor, tgt, lvl, save, r, school, ctx),
    hurtFn: (st, tgt, dmg, opts) => hurt(st, tgt, dmg, opts),
    onEffectsRemovedFn: (st, tgt, removed, r) => {
      const stillHeld = new Set<string>();
      for (const e of tgt.activeEffects ?? []) {
        for (const c of e.conditions) stillHeld.add(c);
      }
      const rawClaims=new Set(removed.flatMap(e=>e.untrackedConditionClaims??[]));
      for (const e of removed) {
        if (e.effectSpecId === "spell:shield") {
          tgt.spellShieldBonus = 0;
          refreshShield(tgt);
        }
        if (e.effectSpecId === "spell:bless") {
          tgt.feats = tgt.feats.filter((f) => f !== "blessed");
        }
        for (const c of e.conditions) {
          if (!stillHeld.has(c)&&!rawClaims.has(c)) removeCondition(tgt, c);
        }
      }
      revertSizeGrowthEffectsOnCombatant(st, tgt, removed, (ev) => log(st, ev));
      syncLegacyCombatantBuffFields(tgt);
      reconcileShieldOtherLinks(st, (ev) => log(st, ev));
      resolveEndOfEffectSacrifices(st, tgt, removed, r);
      handleFlightEffectsRemoved(st, tgt, removed, r, flightHooks(), "dispelled");
    },
    onTransformationDispelledFn: (st, tgt, r, reasonPt) => {
      cleanupInvalidHolds(st);
      syncVitalConditions(tgt);
      reconcileAirborneAfterStateChange(st, tgt, r, flightHooks(), reasonPt);
    },
    listedHpFn: (tgt) => listedHp(tgt),
    listedNonlethalFn: (tgt) => listedNonlethal(tgt),
  });

  const buildP2Hooks = (): P2ResolutionHooks => ({
    logFn: (ev) => log(state, ev),
    applyActiveEffectFn: (tgt, eff) => applyActiveEffect(tgt, eff),
    spellDcFn: (cActor, lvl, school) => spellDc(cActor, lvl, school),
    spellResistedFn: (st, cActor, tgt, r, incl, sid) => spellResisted(st, cActor, tgt, r, incl, sid),
    spellSaveFn: (st, cActor, tgt, lvl, save, r, school, ctx) => spellSave(st, cActor, tgt, lvl, save, r, school, ctx),
    collectBurstCellsFn: (st, center, radius) => collectBurstCells(st, center, radius),
    onEffectsRemovedFn: buildP1bHooks().onEffectsRemovedFn,
    allowGmArbitrationOnPc: activeActionOptions?.allowGmArbitrationOnPc,
    nowMs: activeActionOptions?.nowMs,
    magicCircleEvilBonusFn: magicCircleEvilBonus,
  });

  if (effect.kind === "p8-regenerate") {
    const target = state.combatants.find(c => c.id === action.targetId) ?? actor;
    if (spellTargetEligibilityError(actor, target, spell, cl) ||
        hasAntimagicSuppressionAt(state, actor) || hasAntimagicSuppressionAt(state, target)) {
      log(state, {type:"info", actorId:actor.id, message:`${spell.name} conclui sem efeito (alvo indisponível ou antimagia).`});
      return;
    }
    if (state.interactiveRolls?.enabled && !activeActionOptions?.bypassInteractivePrompt &&
        !activeActionOptions?.aiAuto && !activeActionOptions?.srPreResolvedOutcomes) {
      const requests = tryEnqueueInteractiveSpellSr({
        state, actor, spell, action, effectiveCl:cl, spellAbilityOverride, castMetadata,
        hostileCast:false, nowMs:activeActionOptions?.nowMs,
        hasSpellImmunityAgainst, hasAntimagicSuppressionAt, hasMagicMissileShield,
        hasDeathWardProtection:t=>hasDeathWardProtection(t).active,
        isUndeadCombatant, isConstructCombatant, isLivingCureTarget, isTargetableEnemy,
        collectAreaDamageVictims:()=>[], collectAreaVictims:()=>[],
        collectSleepVictims:()=>[], collectEnemyPenaltyFoes:()=>[],
      });
      if (requests?.length) return;
    }
    if (spellResisted(state, castActor, target, rng, true, spell.id)) return;
    const rolled=rollDice(rng,"4d8");
    const bonus=Math.min(35,cl);
    const amount=rolled.total+bonus;
    const beforeHp=target.hp, beforeNl=target.nonlethalDamage??0;
    heal(target,amount);
    target.nonlethalDamage=0;
    syncVitalConditions(target);
    for(const cond of ["fatigued","exhausted"] as const) removeCondition(target,cond);
    for(const e of target.activeEffects??[]) e.conditions=e.conditions.filter(c=>c!=="fatigued"&&c!=="exhausted");
    log(state,{type:"heal",actorId:actor.id,targetId:target.id,dice:diceFromRolls(8,rolled.rolls),
      bonus,total:amount,hpHealed:target.hp-beforeHp,
      message:healText({name:target.name,amount,hp:listedHp(target),nonlethalHealed:beforeNl,nonlethalRemaining:listedNonlethal(target)})});
    log(state,{type:"info",actorId:actor.id,targetId:target.id,message:"Regeneração anatômica exige arbitragem do Mestre; lesões de membros não são representadas pelo motor."});
    return;
  }
  if (effect.kind === "cure") {
    if (effect.massMultiTarget) {
      resolveP1bMassCureEffect({
        state,
        actor,
        castActor,
        spell,
        effect,
        action,
        cl,
        rng,
        hooks: buildP1bHooks(),
        cureConversion: action.type === "convert-cleric-cure",
      });
      return;
    }
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    let amount = effect.flatAmount ?? 1;
    let healDice: DieRoll[] = [{ sides: 1, value: 1 }];
    if (effect.perCasterLevel) {
      amount = Math.min(effect.maxFlatHeal ?? 150, effect.perCasterLevel * cl);
      healDice = [{ sides: 1, value: amount }];
    } else if (effect.flatAmount === undefined) {
      const parsed = parseDice(effect.dice);
      const rolled = rollDice(rng, effect.dice);
      healDice = diceFromRolls(parsed.sides, rolled.rolls);
      amount = rolled.total + Math.min(effect.maxCasterBonus, cl);
    }

    // SRD 3.5: energia positiva causa dano em mortos-vivos (toque corpo a corpo, RM e Vontade metade;
    // Cura Completa nunca reduz PV de morto-vivo abaixo de 1).
    if (isUndeadCombatant(target)) {
      if (target.team === actor.team) {
        throw new Error(`${spell.name} canaliza energia positiva e não cura mortos-vivos.`);
      }
      if (!activeActionOptions?.srTouchAlreadyHit) {
        const strMod = abilityModifier(abilityScore(actor, "str"));
        const sizeMod = SIZE_ATTACK_MOD[actor.size];
        const touchBonus = effectiveBab(actor) + strMod + sizeMod + activeEffectAttackBonus(actor);
        const touchD20 = rollD20(rng);
        const touchTotal = touchD20 + touchBonus;
        const touchCover = combatCoverBonus(state, actor, target, { melee: true });
        const appliedTouchCover = touchCover >= 99 ? 0 : touchCover;
        const touchAc = combatantAc(target, actor, "touch", appliedTouchCover, { state, attackRange: "melee" });
        const touchHits = touchD20 !== 1 && (touchD20 === 20 || touchTotal >= touchAc);
        log(state, {
          type: touchHits ? "hit" : "miss",
          actorId: actor.id,
          targetId: target.id,
          attackKind: "touch",
          dice: [{ sides: 20, value: touchD20 }],
          bonus: touchBonus,
          dc: touchAc,
          total: touchTotal,
          cover: appliedTouchCover,
          message: `${actor.name} tenta tocar ${target.name} com ${spell.name}: d20 ${touchD20} ${touchBonus >= 0 ? `+ ${touchBonus}` : `− ${Math.abs(touchBonus)}`} = ${touchTotal} vs CA toque ${touchAc}${appliedTouchCover > 0 ? ` (cobertura +${appliedTouchCover})` : ""} → ${touchHits ? "acerto" : "erro"}.`,
        });
        if (!touchHits) return;
        if (
          state.interactiveRolls?.enabled &&
          !activeActionOptions?.bypassInteractivePrompt &&
          !activeActionOptions?.aiAuto &&
          !activeActionOptions?.srPreResolvedOutcomes
        ) {
          const enqueuedTouchSr = tryEnqueueInteractiveSpellSr({
            state,
            actor,
            spell,
            action,
            effectiveCl: cl,
            spellAbilityOverride,
            castMetadata: {
              ...(castMetadata ?? {}),
              effectiveSpellLevel: castMetadata?.effectiveSpellLevel ?? spell.level,
              ...(castMetadata?.spellSchool ?? spell.school
                ? { spellSchool: castMetadata?.spellSchool ?? spell.school }
                : {}),
              ...(castMetadata?.spellAbilityOverride ?? spellAbilityOverride
                ? { spellAbilityOverride: castMetadata?.spellAbilityOverride ?? spellAbilityOverride }
                : {}),
              ...(castMetadata?.preparedEntryId ?? action.preparedEntryId
                ? { preparedEntryId: castMetadata?.preparedEntryId ?? action.preparedEntryId }
                : {}),
              ...(castMetadata?.effectiveMetamagic ?? action.metamagic
                ? {
                    effectiveMetamagic: {
                      ...(castMetadata?.effectiveMetamagic ?? action.metamagic)!,
                    },
                  }
                : {}),
            },
            hostileCast: true,
            nowMs: activeActionOptions?.nowMs,
            singleTargetAfterTouch: target,
            hasSpellImmunityAgainst,
            hasAntimagicSuppressionAt,
            hasMagicMissileShield,
            hasDeathWardProtection: (t) => hasDeathWardProtection(t).active,
            isUndeadCombatant,
            isConstructCombatant,
            isLivingCureTarget,
            isTargetableEnemy,
            collectAreaDamageVictims: (st, act, foc, sp, clVal) =>
              collectAreaDamageSpellVictims(st, act, foc, sp, clVal),
            collectAreaVictims: areaVictims,
            collectSleepVictims: () => [],
            collectEnemyPenaltyFoes: () => [],
          });
          if (enqueuedTouchSr && enqueuedTouchSr.length > 0) return;
        }
      }
      if (spellResisted(state, castActor, target, rng, false, spell.id)) return;
      const saved = spellSave(state, castActor, target, spell.level, "will", rng, spell.school, {
        sourceLabel: spell.name,
        halfOnSave: true,
      });
      let applied = saved ? Math.floor(amount / 2) : amount;
      if (spell.id === "spell-heal") {
        applied = target.hp > 1 ? Math.min(applied, target.hp - 1) : 0;
      }
      const dealt = applied > 0 ? hurt(state, target, applied, { damageType: "magic", ignoreDr: true }) : 0;
      log(state, {
        type: "damage",
        actorId: actor.id,
        targetId: target.id,
        attackKind: "touch",
        dice: healDice,
        bonus: amount - sumDice(healDice),
        total: amount,
        dealt,
        message: damageText({
          name: target.name,
          amount: dealt,
          source: "energia positiva",
          hp: listedHp(target),
        }),
      });
      return;
    }

    if (!isLivingCureTarget(target)) {
      throw new Error(
        isConstructCombatant(target)
          ? `${spell.name} não cura construtos.`
          : `${spell.name} exige uma criatura viva elegível.`,
      );
    }

    if (spellResisted(state, castActor, target, rng, true, spell.id)) return;
    const beforeHp = target.hp;
    const beforeNl = target.nonlethalDamage ?? 0;
    heal(target, amount);
    const nlHealed = Math.max(0, beforeNl - (target.nonlethalDamage ?? 0));
    if (effect.clearsConditions?.length) {
      for (const cond of effect.clearsConditions) removeCondition(target, cond);
      target.activeEffects = (target.activeEffects ?? []).filter(
        (e) => !e.conditions.some((c) => effect.clearsConditions!.includes(c)) && !e.effectSpecId.startsWith("poison:"),
      );
    }
    if (effect.clearsAbilityDamage) {
      healCombatantAbilityDamage(target, 999);
    }
    log(state, {
      type: "heal",
      actorId: actor.id,
      targetId: target.id,
      dice: healDice,
      bonus: amount - sumDice(healDice),
      total: amount,
      hpHealed: target.hp - beforeHp,
      message: healText({
        name: target.name,
        amount,
        hp: listedHp(target),
        nonlethalHealed: nlHealed > 0 ? nlHealed : undefined,
        nonlethalRemaining: nlHealed > 0 ? listedNonlethal(target) : undefined,
      }),
    });
    return;
  }

  if (effect.kind === "buff") {
    const durationRounds = effect.baseRoundsPlusPerCl
      ? Math.min(effect.baseRoundsPlusPerCl.maxRounds, effect.baseRoundsPlusPerCl.base + cl)
      : (effect.fixedRounds ?? Math.max(1, (effect.roundsPerCl ?? 10) * cl));

    if (effect.requiresGoodCasterAndTarget && actor.alignment && !actor.alignment.endsWith("B")) {
      throw new Error(`${spell.name} é uma magia Santificada e exige conjurador de tendência Bondosa.`);
    }

    const primaryTarget = state.combatants.find((c) => c.id === action.targetId) ?? actor;

    if (effect.p1bMechanic === "spell-resistance") {
      if (spellResisted(state, castActor, primaryTarget, rng, true, spell.id)) return;
      resolveP1bSpellResistanceBuff({
        state,
        actor,
        primaryTarget,
        spell,
        effect,
        action,
        cl,
        durationRounds,
        durationKind: inferBuffDurationKind(effect),
        rulesVersion,
        logFn: (ev) => log(state, ev),
      });
      return;
    }

    if (effect.p1aMechanic) {
      resolveP1aBuffEffect({
        state,
        actor,
        primaryTarget,
        spell,
        effect,
        action,
        cl,
        durationRounds,
        durationKind: inferBuffDurationKind(effect),
        rulesVersion,
        logFn: (ev) => log(state, ev),
      });
      return;
    }

    if (effect.p2Mechanic) {
      resolveP2BuffEffect({
        state,
        actor,
        spell,
        action,
        cl,
        rng,
        hooks: buildP2Hooks(),
      });
      return;
    }

    if (effect.p6MassBuffMechanic) {
      resolveP6MassBuffEffect({
        state,
        actor,
        castActor,
        spell,
        mechanic: effect.p6MassBuffMechanic,
        action,
        cl,
        rng,
        rulesVersion,
        hooks: {
          logFn: (ev) => log(state, ev),
          spellDcFn: (cActor, lvl, school) => spellDc(cActor, lvl, school),
          spellResistedFn: (st, cActor, tgt, r, incl, sid) => spellResisted(st, cActor, tgt, r, incl, sid),
          spellSaveFn: (st, cActor, tgt, lvl, save, r, school, ctx) => spellSave(st, cActor, tgt, lvl, save, r, school, ctx),
          breakCharmOnHostileActFn: (st, act, tgt) => breakCharmOnHostileAct(st, act, tgt, (ev) => log(st, ev)),
          saveBannerTextFn: (saveType, sourceLabel, kind) => saveBannerText(saveType, sourceLabel, kind),
          nowMs: activeActionOptions?.nowMs,
          snapshotTargetIds: activeActionOptions?.srBatchSnapshotTargetIds,
          ...(activeActionOptions?.srBatchHiddenTargetIds?.length
            ? { hiddenTargetIds: new Set(activeActionOptions.srBatchHiddenTargetIds) }
            : {}),
          isTargetDetectable: activeActionOptions?.isTargetDetectable,
        },
      });
      return;
    }

    if (effect.p6DefenseMechanic) {
      resolveP6DefenseBuffEffect({
        state,
        actor,
        primaryTarget,
        spell,
        mechanic: effect.p6DefenseMechanic,
        action,
        cl,
        rulesVersion,
        logFn: (ev) => log(state, ev),
      });
      return;
    }

    if (
      effect.requiresGoodCasterAndTarget &&
      primaryTarget.alignment &&
      !primaryTarget.alignment.endsWith("B")
    ) {
      throw new Error(`${spell.name} só pode ser conjurada sobre um alvo de tendência Bondosa.`);
    }

    if (effect.requiresWoodenMeleeWeapon && (!eligibleSpikesWeapon(primaryTarget)||visionMagicSuppressedAt(state,primaryTarget)||visionMagicSuppressedAt(state,actor))) {
      throw new Error(
        `${spell.name} exige uma arma corpo a corpo de madeira equipada com instância física certificada (ex.: bordão, clava, clava grande).`,
      );
    }

    // Vestimenta Mágica: resolve alvo armadura/roupa vs escudo e bônus de melhoria +1/4 NC (máx. +5).
    if (effect.magicVestment) {
      const vestmentBonus = Math.min(
        effect.magicVestment.maxBonus,
        Math.floor(cl / effect.magicVestment.stepCl),
      );
      if (vestmentBonus <= 0) {
        throw new Error(`${spell.name} requer nível de conjurador 4 ou superior.`);
      }
      const hasEquippedShield =
        !primaryTarget.weaponTwoHanded &&
        ((primaryTarget.wornShieldBonus ?? 0) > 0 || Boolean(primaryTarget.shieldItemId));
      const existingArmorVestment = (primaryTarget.activeEffects ?? []).find(
        (e) => e.effectSpecId === "spell:magic-vestment:armor",
      );
      let slotTarget: "armor" | "shield" = "armor";
      if (action.magicVestmentTarget === "shield") {
        if (!hasEquippedShield) {
          throw new Error(`${primaryTarget.name} não está empunhando um escudo para Vestimenta Mágica.`);
        }
        slotTarget = "shield";
      } else if (action.magicVestmentTarget === "armor") {
        slotTarget = "armor";
      } else if (
        existingArmorVestment &&
        (existingArmorVestment.armorEnhancementBonus ?? 0) >= vestmentBonus &&
        hasEquippedShield
      ) {
        slotTarget = "shield";
      }

      const specId =
        slotTarget === "shield" ? "spell:magic-vestment:shield" : "spell:magic-vestment:armor";
      const slotLabel = slotTarget === "shield" ? "escudo" : "armadura/roupa";
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${slotTarget}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: specId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...metamagicDuration(durationRounds, inferBuffDurationKind(effect), action.metamagic),
        sourceLabel: "Magia",
        conditions: [],
        label: `${effect.label} (${slotLabel} +${vestmentBonus})`,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        bonusType: "enhancement",
        ...(slotTarget === "shield"
          ? { shieldEnhancementBonus: vestmentBonus }
          : { armorEnhancementBonus: vestmentBonus }),
      });
      log(state, {
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} em ${slotLabel} (+${vestmentBonus} melhoria).`,
      });
      return;
    }

    let recipients: Combatant[];
    if (spell.id === "vigorous-circle" || spell.id === "vigor-mass-lesser") {
      const checked=resolveAndValidateP1bTargets(state,actor,spell,action,cl);
      if(!checked.ok) return;
      recipients=checked.targets.filter(t=>!hasAntimagicSuppressionAt(state,actor)&&
        !hasAntimagicSuppressionAt(state,t)&&!spellResisted(state,castActor,t,rng,true,spell.id));
      if(!recipients.length) return;
    } else if (spell.id === "vigor-lesser") {
      if (p1bSingleTargetEligibilityError(actor,primaryTarget,spell) ||
          hasAntimagicSuppressionAt(state,actor) || hasAntimagicSuppressionAt(state,primaryTarget) ||
          spellResisted(state,castActor,primaryTarget,rng,true,spell.id)) return;
      recipients=[primaryTarget];
    } else if (effect.maxAlliesDivisor) {
      const maxTargets = Math.max(1, Math.floor(cl / effect.maxAlliesDivisor));
      const spreadFeet = effect.allySpreadFeet ?? 30;
      const spellRange = effectiveSpellRangeFeet(spell, cl);
      const eligible = state.combatants.filter(
        (c) =>
          c.team === actor.team &&
          !hasCondition(c, "dead") &&
          c.hp > -10 &&
          !c.construct &&
          !c.undead &&
          combatDistanceFeet(state, actor, c) <= spellRange &&
          combatDistanceFeet(state, primaryTarget, c) <= spreadFeet &&
          hasCombatantLineOfEffect(state, actor, c),
      );
      eligible.sort((a, b) => {
        if (a.id === primaryTarget.id) return -1;
        if (b.id === primaryTarget.id) return 1;
        const missingDiff = b.maxHp - b.hp - (a.maxHp - a.hp);
        if (missingDiff !== 0) return missingDiff;
        return combatDistanceFeet(state, primaryTarget, a) - combatDistanceFeet(state, primaryTarget, b);
      });
      recipients = eligible.slice(0, maxTargets);
      if (recipients.length === 0) recipients = [primaryTarget];
    } else if (effect.alliesInRadiusFeet) {
      recipients = state.combatants.filter(
        (c) =>
          c.team === actor.team &&
          !hasCondition(c, "dead") &&
          c.hp > -10 &&
          combatDistanceFeet(state, actor, c) <= effect.alliesInRadiusFeet! &&
          hasCombatantLineOfEffect(state, actor, c),
      );
    } else {
      recipients = [primaryTarget];
    }

    const deflectionBonus = effect.deflectionBase
      ? effect.deflectionStep
        ? Math.min(
            effect.deflectionStep.maxBonus,
            effect.deflectionBase + Math.floor(cl / effect.deflectionStep.every),
          )
        : effect.deflectionBase
      : undefined;

    const naturalArmorBonus = effect.naturalArmorBase
      ? effect.naturalArmorStep
        ? Math.min(
            effect.naturalArmorStep.maxBonus,
            effect.naturalArmorBase +
              Math.max(0, Math.floor((cl - effect.naturalArmorStep.startCl) / effect.naturalArmorStep.every)),
          )
        : effect.naturalArmorBase
      : undefined;

    const computedMeleeDamageBonus = effect.meleeDamagePerCl
      ? Math.min(effect.meleeDamagePerCl.maxBonus, cl)
      : effect.meleeDamageBonus;

    const buffDurationKind = inferBuffDurationKind(effect);

    for (const target of recipients) {
      if (effect.armorBonus && spell.id === "mage-armor") {
        if (target.wornArmorBonus === undefined) {
          target.wornArmorBonus = target.armorBonus;
        }
        target.armorBonus = Math.max(target.armorBonus, effect.armorBonus);
      }
      if (effect.shieldBonus) {
        target.spellShieldBonus = Math.max(target.spellShieldBonus ?? 0, effect.shieldBonus);
        refreshShield(target);
      }
      if (deflectionBonus) {
        if (target.wornDeflection === undefined) {
          target.wornDeflection = target.deflection;
        }
        target.deflection = Math.max(target.deflection, deflectionBonus);
      }
      if (effect.abilityBonus && spell.id === "bulls-strength") {
        target.abilityBonus = { ...target.abilityBonus, str: Math.max(target.abilityBonus?.str ?? 0, 4) };
      }
      if (effect.legacyFeat === "blessed") {
        if (!target.feats.includes("blessed")) target.feats.push("blessed");
      }
      if (effect.legacyFeat === "resistance") {
        if (!target.feats.includes("resistance")) target.feats.push("resistance");
      }
      const grantedTempHp = effect.tempHpFlat
        ? effect.tempHpFlat
        : effect.tempHpDice
          ? rollDice(rng, effect.tempHpDice).total + Math.min(effect.tempHpMaxCl ?? 10, cl)
          : (effect.tempHpPerCasterLevel ?? 0) *
            (effect.tempHpMaxCl !== undefined ? Math.min(effect.tempHpMaxCl, cl) : cl);

      const sameDeity = Boolean(
        effect.sameDeityAlliesBonus &&
          actor.deityId &&
          target.deityId &&
          actor.deityId === target.deityId,
      );
      const weaponLuckStep = effect.attackAndWeaponDamageStep;
      const steppedWeaponBonus = weaponLuckStep ? Math.min(weaponLuckStep.maxBonus, Math.max(weaponLuckStep.minBonus, Math.floor(cl / weaponLuckStep.everyCl))) : undefined;
      const effAttackBonus =
        sameDeity && effect.sameDeityAlliesBonus?.attackBonus !== undefined
          ? effect.sameDeityAlliesBonus.attackBonus
          : steppedWeaponBonus ?? effect.attackBonus;
      const effLuckAcBonus =
        sameDeity && effect.sameDeityAlliesBonus?.luckAcBonus !== undefined
          ? effect.sameDeityAlliesBonus.luckAcBonus
          : effect.luckAcBonus;
      const effSaveBonus =
        sameDeity && effect.sameDeityAlliesBonus?.saveBonus !== undefined
          ? effect.sameDeityAlliesBonus.saveBonus
          : effect.saveBonus;

      const buffId = `eff-${spell.id}-${target.id}-${state.round}-${state.log.length}`;
      applyActiveEffect(target, {
        id: buffId,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...metamagicDuration(durationRounds, buffDurationKind, action.metamagic),
        sourceLabel: "Magia",
        conditions: [],
        label: sameDeity ? `${effect.label} (mesma divindade)` : effect.label,
        casterLevel: cl,
        dispellable: effect.dispellable ?? true,
        school: spell.school,
        ...(effect.bonusType ? { bonusType: effect.bonusType } : {}),
        ...(effect.blocksMagicMissile ? { blocksMagicMissile: true } : {}),
        ...(effAttackBonus ? { attackBonus: effAttackBonus } : {}),
        ...(steppedWeaponBonus ? { weaponDamageBonus: steppedWeaponBonus } : {}),
        ...(effect.baseAttackBonusEqualsLevel ? {baseAttackBonusEqualsLevel:true} : {}),
        ...(effect.meleeAttackBonus ? { meleeAttackBonus: effect.meleeAttackBonus } : {}),
        ...(computedMeleeDamageBonus ? { meleeDamageBonus: computedMeleeDamageBonus } : {}),
        ...(effect.acBonus ? { acBonus: effect.acBonus } : {}),
        ...(effLuckAcBonus ? { luckAcBonus: effLuckAcBonus } : {}),
        ...(deflectionBonus ? { deflectionBonus } : {}),
        ...(naturalArmorBonus
          ? { naturalArmorBonus, naturalArmorBonusType: "enhancement" as const }
          : {}),
        ...(effect.armorBonus ? { armorBonus: effect.armorBonus } : {}),
        ...(effect.shieldBonus ? { shieldBonus: effect.shieldBonus } : {}),
        ...(effSaveBonus ? { saveBonus: effSaveBonus } : {}),
        ...(effect.fearSaveBonus ? { fearSaveBonus: effect.fearSaveBonus } : {}),
        ...(effect.refBonus ? { refBonus: effect.refBonus } : {}),
        ...(effect.speedBonus ? { speedBonus: effect.speedBonus } : {}),
        ...(effect.speedBonusLandOnly ? { speedBonusLandOnly: true } : {}),
        ...(spell.id==="spell-jump" ? {jumpEnhancementBonus:jumpEnhancementAtCasterLevel(cl)} : {}),
        ...(effect.extraAttack ? { extraAttack: true } : {}),
        ...(effect.extraMeleeAttack ? { extraMeleeAttack: true } : {}),
        ...(effect.fastHealing ? { fastHealing: effect.fastHealing } : {}),
        ...(effect.meleeAttackerPenalty ? { meleeAttackerPenalty: effect.meleeAttackerPenalty } : {}),
        ...(effect.sacrificeOnEnd ? { sacrificeOnEnd: { ...effect.sacrificeOnEnd } } : {}),
        ...(effect.doublesWeaponCritRange ? { doublesWeaponCritRange: true } : {}),
        ...(spell.id==="spikes" ? {spikesWeaponInstanceId:eligibleSpikesWeapon(target)!} : {}),
        ...(effect.magicCircleAgainstEvilRadiusFeet
          ? { magicCircleAgainstEvilRadiusFeet: effect.magicCircleAgainstEvilRadiusFeet }
          : {}),
        ...(effect.grantsFlight ? { grantsFlight: { ...effect.grantsFlight } } : {}),
        ...(effect.featherFall ? { featherFall: true } : {}),
        ...(effect.antimagicFieldRadiusFeet
          ? { antimagicFieldRadiusFeet: effect.antimagicFieldRadiusFeet }
          : {}),
        ...(effect.abilityBonus ? { abilityBonus: { ...effect.abilityBonus } } : {}),
      });
      if (grantedTempHp > 0) grantTemporaryHp(target,effect.effectId,grantedTempHp,buffId);
      if (effect.featherFall && target.flight) {
        target.flight.featherFallActive = true;
      }
    }
    if (effect.antimagicFieldRadiusFeet) {
      reconcileAntimagicFlightSuppression(state, rng, flightHooks());
    }

    if (effect.enemyPenalty && effect.alliesInRadiusFeet) {
      const foes = state.combatants.filter(
        (c) =>
          c.team !== actor.team &&
          isTargetableEnemy(c) &&
          combatDistanceFeet(state, actor, c) <= effect.alliesInRadiusFeet! &&
          hasCombatantLineOfEffect(state, actor, c),
      );
      for (const foe of foes) {
        if (spellResisted(state, castActor, foe, rng, false, spell.id)) continue;
        applyActiveEffect(foe, {
          id: `eff-${spell.id}-debuff-${foe.id}-${state.round}-${state.log.length}`,
          effectSpecId: `${effect.effectId}:debuff`,
          rulesVersion,
          sourceActorId: actor.id,
          appliedRound: state.round,
          ...metamagicDuration(durationRounds, buffDurationKind, action.metamagic),
          conditions: [],
          label: `${effect.label} (penalidade)`,
          casterLevel: cl,
          dispellable: true,
          school: spell.school,
          attackBonus: effect.enemyPenalty.attackBonus,
          saveBonus: effect.enemyPenalty.saveBonus,
        });
      }
    }
    const firstTarget = recipients[0] ?? actor;
    const summaryNote = deflectionBonus
      ? ` (+${deflectionBonus})`
      : naturalArmorBonus
        ? ` (+${naturalArmorBonus} melhoria em armadura natural)`
        : effect.fastHealing
          ? ` (Cura Acelerada ${effect.fastHealing}, ${recipients.length} alvo${recipients.length > 1 ? "s" : ""})`
          : computedMeleeDamageBonus && effect.meleeAttackBonus
            ? ` (+${effect.meleeAttackBonus} ataque / +${computedMeleeDamageBonus} dano corpo a corpo)`
            : effect.magicCircleAgainstEvilRadiusFeet
              ? " (aura 3 m: +2 deflexão e +2 resistência vs Mal)"
              : effect.meleeAttackerPenalty
                ? ` (+${effect.armorBonus ?? 0} armadura e ${effect.meleeAttackerPenalty} ataques corpo a corpo contra o alvo)`
                : effect.grantsFlight
                  ? ` (voo ${formatMeters(effect.grantsFlight.speedFeet)}, manobrabilidade boa)`
                  : effect.featherFall
                    ? " (descenso seguro sem dano de queda)"
                    : effect.antimagicFieldRadiusFeet
                      ? ` (emanação ${formatMeters(effect.antimagicFieldRadiusFeet)}: suprime magias e voo mágico)`
                      : effect.legacyFeat === "blessed"
                        ? " (+1 ataque e vs medo)"
                        : "";
    log(state, {
      type: "buff",
      actorId: actor.id,
      targetId: effect.alliesInRadiusFeet || effect.maxAlliesDivisor ? undefined : firstTarget.id,
      message:
        effect.alliesInRadiusFeet || effect.maxAlliesDivisor
          ? `O grupo recebe ${effect.label}${summaryNote}.`
          : `${firstTarget.name} recebe ${effect.label}${summaryNote}.`,
    });
    return;
  }

  if (effect.kind === "ray-or-touch") {
    if (effect.p6DamageMechanic) {
      resolveP6DamageEffect({
        state,
        actor,
        castActor,
        spell,
        mechanic: effect.p6DamageMechanic,
        action,
        cl,
        rng,
        rulesVersion,
        hooks: {
          logFn: (ev) => log(state, ev),
          spellDcFn: (cActor, lvl, school) => spellDc(cActor, lvl, school),
          spellResistedFn: (st, cActor, tgt, r, incl, sid) => spellResisted(st, cActor, tgt, r, incl, sid),
          spellSaveFn: (st, cActor, tgt, lvl, save, r, school, ctx) => spellSave(st, cActor, tgt, lvl, save, r, school, ctx),
          hurtFn: (st, tgt, dmg, opts) => hurt(st, tgt, dmg, opts),
          resolveAttackFn: (st, act, tgt, atk, r, opts) => resolveAttack(st, act, tgt, atk, r, opts),
          breakCharmOnHostileActFn: (st, act, tgt) => breakCharmOnHostileAct(st, act, tgt, (ev) => log(st, ev)),
          listedHpFn: (tgt) => listedHp(tgt),
          saveBannerTextFn: (saveType, sourceLabel, kind) => saveBannerText(saveType, sourceLabel, kind),
          abilityScoreFn: (c, ab) => abilityScore(c, ab),
          activeEffectAttackBonusFn: (c) => activeEffectAttackBonus(c),
          combatantAcFn: (tgt, atk, mode, cov, opts) => combatantAc(tgt, atk, mode, cov, opts),
          nowMs: activeActionOptions?.nowMs,
          snapshotTargetIds: activeActionOptions?.srBatchSnapshotTargetIds,
          ...(activeActionOptions?.srBatchHiddenTargetIds?.length
            ? { hiddenTargetIds: new Set(activeActionOptions.srBatchHiddenTargetIds) }
            : {}),
          isTargetDetectable: activeActionOptions?.isTargetDetectable,
        },
      });
      return;
    }
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    if (hasAntimagicSuppressionAt(state, target)) {
      log(state, {
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `Campo Antimagia suprime ${spell.name} sobre ${target.name}.`,
      });
      return;
    }
    if (effect.undeadOnly && !isUndeadCombatant(target)) {
      log(state, {
        type: "miss",
        actorId: actor.id,
        targetId: target.id,
        message: `${spell.name} só afeta mortos-vivos.`,
      });
      return;
    }
    if (effect.negativeEnergy && isConstructCombatant(target)) {
      log(state, {
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} é um construto e não é afetado pela energia negativa de ${spell.name}.`,
      });
      return;
    }
    if (effect.negativeEnergy && isUndeadCombatant(target)) {
      const diceExprNeg = effect.damageDice ?? "1d8";
      const parsed = parseDice(diceExprNeg);
      const rolled = rollDice(rng, diceExprNeg);
      const healDice = diceFromRolls(parsed.sides, rolled.rolls);
      const amount = rolled.total + Math.min(effect.damageBonusMaxCl ?? 0, cl);
      const beforeHp = target.hp;
      heal(target, amount);
      log(state, {
        type: "heal",
        actorId: actor.id,
        targetId: target.id,
        dice: healDice,
        bonus: amount - sumDice(healDice),
        total: amount,
        hpHealed: target.hp - beforeHp,
        message: healText({
          name: target.name,
          amount,
          hp: listedHp(target),
        }),
      });
      return;
    }
    if ((effect.negativeEnergy || spell.descriptors?.includes("death")) && hasDeathWardProtection(target).active) {
      const dw = hasDeathWardProtection(target);
      log(state, {
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} é imune a ${spell.name} (${dw.fromSoulfire ? "Soulfire" : "Proteção contra a Morte"} — energia negativa/morte).`,
      });
      return;
    }
    if (spellResisted(state, castActor, target, rng, false, spell.id)) return;

    const rayCount = effect.rayThresholds
      ? Math.max(1, effect.rayThresholds.filter((thr) => cl >= thr).length)
      : 1;

    const diceExpr = effect.dicePerCl
      ? `${Math.max(1, Math.min(effect.dicePerCl.maxDice, Math.floor(cl / effect.dicePerCl.stepCl)))}d${effect.dicePerCl.die}`
      : (effect.damageDice ?? "1d1-1");

    for (let rayIdx = 0; rayIdx < rayCount; rayIdx++) {
      if (target.hp <= -10 || hasCondition(target, "dead")) break;

      if (effect.save === "will" && effect.onSave === "half" && isChecksV3(state)) {
        const strMod = abilityModifier(abilityScore(actor, "str"));
        const sizeMod = SIZE_ATTACK_MOD[actor.size];
        const touchBonus = effectiveBab(actor) + strMod + sizeMod + activeEffectAttackBonus(actor);
        const touchD20 = rollD20(rng);
        const touchTotal = touchD20 + touchBonus;
        const touchCover = combatCoverBonus(state, actor, target, { melee: true });
        const appliedTouchCover = touchCover >= 99 ? 0 : touchCover;
        const touchAc = combatantAc(target, actor, "touch", appliedTouchCover, { state, attackRange: "melee" });
        const touchHits = touchD20 !== 1 && (touchD20 === 20 || touchTotal >= touchAc);
        log(state, {
          type: touchHits ? "hit" : "miss",
          actorId: actor.id,
          targetId: target.id,
          attackKind: "touch",
          dice: [{ sides: 20, value: touchD20 }],
          bonus: touchBonus,
          dc: touchAc,
          total: touchTotal,
          cover: appliedTouchCover,
          message: `${actor.name} tenta tocar ${target.name} com ${spell.name}: d20 ${touchD20} ${touchBonus >= 0 ? `+ ${touchBonus}` : `− ${Math.abs(touchBonus)}`} = ${touchTotal} vs CA toque ${touchAc}${appliedTouchCover > 0 ? ` (cobertura +${appliedTouchCover})` : ""} → ${touchHits ? "acerto" : "erro"}.`,
        });
        if (touchHits) {
          const parsed = parseDice(diceExpr);
          const rolled = rollDice(rng, diceExpr);
          const dice = diceFromRolls(parsed.sides, rolled.rolls);
          const fullDamage = rolled.total + Math.min(effect.damageBonusMaxCl ?? 0, cl);
          if (
            state.interactiveRolls?.enabled &&
            shouldPromptInteractiveRollForCombatant(state, target)
          ) {
            const dc = spellDc(castActor, spell.level, spell.school);
            const saveCtx: SaveContext = {
              source: "spell",
              school: spell.school,
              sourceLabel: spell.name,
              halfOnSave: true,
              magicCircleEvilBonus: magicCircleEvilBonus(state, target, castActor),
            };
            const imm = immunityReasonForSave(target, saveCtx);
            if (!imm) {
              const bd = effectiveSaveBreakdown(target, "will", saveCtx);
              const banner = saveBannerText("will", spell.name, "spell");
              enqueuePendingRoll(state.interactiveRolls, {
                kind: "save",
                subkind: "will",
                actor: target,
                dieSides: 20,
                bonus: bd.total,
                modifiers: bd.modifiers,
                dc,
                saveType: "will",
                sourceActorId: actor.id,
                sourceActorName: actor.name,
                sourceRef: spell.id,
                title: banner.title,
                narrative: banner.narrative,
                tooltip: banner.tooltip,
                nowMs: activeActionOptions?.nowMs,
                continuation: {
                  kind: "spell-damage-save",
                  casterId: actor.id,
                  targetId: target.id,
                  spellId: spell.id,
                  spellName: spell.name,
                  spellLevel: spell.level,
                  school: spell.school,
                  saveType: "will",
                  dc,
                  onSave: "half",
                  evasionEligible: false,
                  damageType: effect.damageType,
                  rolledDice: dice,
                  baseDamage: fullDamage,
                  sourceLabelPt: spell.name.toLowerCase(),
                  cl,
                  rulesVersion,
                },
              });
              continue;
            }
          }
          const saved = spellSave(state, castActor, target, spell.level, "will", rng, spell.school, {
            sourceLabel: spell.name,
            halfOnSave: true,
          });
          const applied = saved ? Math.floor(fullDamage / 2) : fullDamage;
          const dealt = hurt(state, target, applied, effect.damageType);
          log(state, {
            type: "damage",
            actorId: actor.id,
            targetId: target.id,
            attackKind: "touch",
            dice,
            bonus: fullDamage - sumDice(dice),
            total: fullDamage,
            dealt,
            message: damageText({
              name: target.name,
              amount: dealt,
              source: spell.name.toLowerCase(),
              hp: listedHp(target),
            }),
          });
        }
        continue;
      }

      const effectiveRange = effectiveSpellRangeFeet(spell, cl);
      const fake: AttackProfile = {
        id: spell.id,
        name: rayCount > 1 ? `${spell.name} (raio ${rayIdx + 1}/${rayCount})` : spell.name,
        kind: effect.touch ? "touch" : "ranged-touch",
        damage: effect.abilityPenalty ? "1d1-1" : diceExpr,
        damageType: effect.damageType,
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: effectiveRange,
        reachFeet: effect.touch ? 5 : effectiveRange,
        attackBonus: 0,
        damageBonus: effect.damageBonusMaxCl ? Math.min(effect.damageBonusMaxCl, cl) : 0,
      };
      const before = target.hp;
      const mark = state.log.length;
      resolveAttack(state, actor, target, fake, rng, { skipProvoke: true });
      const struck = state.log
        .slice(mark)
        .some((entry) => entry.type === "hit" && entry.targetId === target.id);
      if (!struck) continue;

      if (effect.grantTempHpFromDamage) {
        const dealtDmg = Math.max(0, before - target.hp);
        if (dealtDmg > 0) {
          const drainId = `eff-vampiric-touch-${actor.id}-${state.round}-${state.log.length}`;
          applyActiveEffect(actor,{id:drainId,effectSpecId:"spell:vampiric-touch",sourceActorId:actor.id,appliedRound:state.round,
            conditions:[],label:"Toque Vampirico (PV temporarios)",durationKind:"hours",durationRounds:600,remainingRounds:600,dispellable:false});
          grantTemporaryHp(actor,"spell:vampiric-touch",dealtDmg,drainId);
          log(state, {
            type: "buff",
            actorId: actor.id,
            targetId: actor.id,
            total: dealtDmg,
            message: `${actor.name} absorve ${dealtDmg} PV temporários com ${spell.name}.`,
          });
        }
      }

      if (effect.abilityPenalty) {
        const penSpec = effect.abilityPenalty;
        const rolled = rollDice(rng, penSpec.dice);
        const rawPen = rolled.total + Math.min(penSpec.maxBonus, Math.floor(cl / penSpec.bonusDivisor));
        const curScore = abilityScore(target, penSpec.ability);
        const appliedPen = Math.max(0, Math.min(rawPen, curScore - 1));
        const dur = Math.max(1, penSpec.roundsPerCl * cl);
        applyActiveEffect(target, {
          id: `eff-${spell.id}-${target.id}-${state.round}-${state.log.length}`,
          effectSpecId: `spell:${spell.id}`,
          rulesVersion,
          sourceActorId: actor.id,
          appliedRound: state.round,
          durationRounds: dur,
          remainingRounds: dur,
          conditions: [],
          label: spell.name,
          casterLevel: cl,
          dispellable: true,
          school: spell.school,
          abilityBonus: { [penSpec.ability]: -appliedPen },
        });
        log(state, {
          type: "condition",
          actorId: actor.id,
          targetId: target.id,
          total: appliedPen,
          message: `${target.name} sofre −${appliedPen} de penalidade em ${penSpec.ability.toUpperCase()} (${spell.name}).`,
        });
      }

      if (effect.dot && target.hp > -10 && !hasCondition(target, "dead")) {
        const dotRounds = Math.min(effect.dot.maxRounds, 1 + Math.floor(cl / effect.dot.roundsDivisor));
        applyActiveEffect(target, {
          id: `eff-${spell.id}-dot-${target.id}-${state.round}-${state.log.length}`,
          effectSpecId: `spell:${spell.id}`,
          rulesVersion,
          sourceActorId: actor.id,
          appliedRound: state.round,
          durationRounds: dotRounds,
          remainingRounds: dotRounds,
          conditions: [],
          label: spell.name,
          casterLevel: cl,
          dispellable: true,
          school: spell.school,
          dotDamageDice: effect.dot.dice,
          dotDamageType: effect.dot.damageType,
        });
      }

      if (effect.applyCondition) {
        if (
          effect.save &&
          effect.onSave === "negates" &&
          state.interactiveRolls?.enabled &&
          shouldPromptInteractiveRollForCombatant(state, target)
        ) {
          const dc = spellDc(castActor, spell.level, spell.school);
          const saveCtx: SaveContext = {
            source: "spell",
            school: spell.school,
            sourceLabel: spell.name,
            magicCircleEvilBonus: magicCircleEvilBonus(state, target, castActor),
          };
          const imm = immunityReasonForSave(target, saveCtx);
          if (!imm) {
            const bd = effectiveSaveBreakdown(target, effect.save, saveCtx);
            const banner = saveBannerText(effect.save, spell.name, "spell");
            enqueuePendingRoll(state.interactiveRolls, {
              kind: "save",
              subkind: effect.save,
              actor: target,
              dieSides: 20,
              bonus: bd.total,
              modifiers: bd.modifiers,
              dc,
              saveType: effect.save,
              sourceActorId: actor.id,
              sourceActorName: actor.name,
              sourceRef: spell.id,
              title: banner.title,
              narrative: banner.narrative,
              tooltip: banner.tooltip,
              nowMs: activeActionOptions?.nowMs,
              continuation: {
                kind: "spell-damage-save",
                casterId: actor.id,
                targetId: target.id,
                spellId: spell.id,
                spellName: spell.name,
                spellLevel: spell.level,
                school: spell.school,
                saveType: effect.save,
                dc,
                onSave: "negates",
                evasionEligible: false,
                damageType: effect.damageType,
                rolledDice: [],
                baseDamage: 0,
                sourceLabelPt: spell.name.toLowerCase(),
                cl,
                applyCondition: effect.applyCondition,
                conditionRounds: effect.conditionRoundsPerCl ? Math.max(1, effect.conditionRoundsPerCl * cl) : undefined,
                rulesVersion,
              },
            });
            continue;
          }
        }
        const negated =
          effect.save &&
          effect.onSave === "negates" &&
          spellSave(state, castActor, target, spell.level, effect.save, rng, spell.school, {
            sourceLabel: spell.name,
          });
        if (!negated) {
          const dur = effect.conditionRoundsPerCl ? Math.max(1, effect.conditionRoundsPerCl * cl) : null;
          applyActiveEffect(target, {
            id: `eff-${spell.id}-${target.id}-${state.round}-${state.log.length}`,
            effectSpecId: `spell:${spell.id}`,
            rulesVersion,
            sourceActorId: actor.id,
            appliedRound: state.round,
            durationRounds: dur,
            remainingRounds: dur,
            conditions: [effect.applyCondition],
            label: spell.name,
            casterLevel: cl,
            dispellable: true,
            school: spell.school,
          });
          log(state, {
            type: "condition",
            actorId: actor.id,
            targetId: target.id,
            tag: effect.applyCondition,
            message: `${target.name} fica ${effect.applyCondition === "fatigued" ? "fatigado" : effect.applyCondition} (${spell.name}).`,
          });
        }
      }

      if (
        effect.save === "will" &&
        effect.onSave === "half" &&
        !isChecksV3(state) &&
        spellSave(state, castActor, target, spell.level, "will", rng, spell.school)
      ) {
        const dealt = before - target.hp;
        const giveBack = Math.ceil(dealt / 2);
        if (giveBack > 0) heal(target, giveBack);
        const event = [...state.log]
          .reverse()
          .find((entry) => entry.type === "damage" && entry.actorId === actor.id && entry.targetId === target.id);
        if (event) event.dealt = Math.max(0, before - target.hp);
      }
    }
    return;
  }

  if (effect.kind === "mass-negative-energy") {
    resolveR2MassInflictEffect({
      state,
      actor,
      castActor,
      spell,
      effect,
      action,
      cl,
      rng,
      rulesVersion,
      inflictConversion: action.type === "convert-cleric-inflict",
      hooks: {
        logFn: (ev) => log(state, ev),
        spellDcFn: (cActor, lvl, school) => spellDc(cActor, lvl, school),
        spellResistedFn: (st, cActor, tgt, r, incl, sid) => spellResisted(st, cActor, tgt, r, incl, sid),
        spellSaveFn: (st, cActor, tgt, lvl, save, r, school, ctx) => spellSave(st, cActor, tgt, lvl, save, r, school, ctx),
        hurtFn: (st, tgt, dmg, opts) => hurt(st, tgt, dmg, opts),
        breakCharmOnHostileActFn: (st, act, tgt) => breakCharmOnHostileAct(st, act, tgt, (ev) => log(st, ev)),
        listedHpFn: (tgt) => listedHp(tgt),
        saveBannerTextFn: (saveType, sourceLabel, kind) => saveBannerText(saveType, sourceLabel, kind),
        nowMs: activeActionOptions?.nowMs,
        snapshotTargetIds: activeActionOptions?.srBatchSnapshotTargetIds,
        ...(activeActionOptions?.srBatchHiddenTargetIds?.length
          ? { hiddenTargetIds: new Set(activeActionOptions.srBatchHiddenTargetIds) }
          : {}),
        isTargetDetectable: activeActionOptions?.isTargetDetectable,
      },
    });
    return;
  }

  if (effect.kind === "p6-multi-damage") {
    resolveP6DamageEffect({
      state,
      actor,
      castActor,
      spell,
      mechanic: effect.mechanic,
      action,
      cl,
      rng,
      rulesVersion,
      hooks: {
        logFn: (ev) => log(state, ev),
        spellDcFn: (cActor, lvl, school) => spellDc(cActor, lvl, school),
        spellResistedFn: (st, cActor, tgt, r, incl, sid) => spellResisted(st, cActor, tgt, r, incl, sid),
        spellSaveFn: (st, cActor, tgt, lvl, save, r, school, ctx) => spellSave(st, cActor, tgt, lvl, save, r, school, ctx),
        hurtFn: (st, tgt, dmg, opts) => hurt(st, tgt, dmg, opts),
        resolveAttackFn: (st, act, tgt, atk, r, opts) => resolveAttack(st, act, tgt, atk, r, opts),
        breakCharmOnHostileActFn: (st, act, tgt) => breakCharmOnHostileAct(st, act, tgt, (ev) => log(st, ev)),
        listedHpFn: (tgt) => listedHp(tgt),
        saveBannerTextFn: (saveType, sourceLabel, kind) => saveBannerText(saveType, sourceLabel, kind),
        abilityScoreFn: (c, ab) => abilityScore(c, ab),
        activeEffectAttackBonusFn: (c) => activeEffectAttackBonus(c),
        combatantAcFn: (tgt, atk, mode, cov, opts) => combatantAc(tgt, atk, mode, cov, opts),
        nowMs: activeActionOptions?.nowMs,
        snapshotTargetIds: activeActionOptions?.srBatchSnapshotTargetIds,
        ...(activeActionOptions?.srBatchHiddenTargetIds?.length
          ? { hiddenTargetIds: new Set(activeActionOptions.srBatchHiddenTargetIds) }
          : {}),
        isTargetDetectable: activeActionOptions?.isTargetDetectable,
      },
    });
    return;
  }

  if (effect.kind === "area-damage") {
    if (effect.p6DamageMechanic) {
      resolveP6DamageEffect({
        state,
        actor,
        castActor,
        spell,
        mechanic: effect.p6DamageMechanic,
        action,
        cl,
        rng,
        rulesVersion,
        hooks: {
          logFn: (ev) => log(state, ev),
          spellDcFn: (cActor, lvl, school) => spellDc(cActor, lvl, school),
          spellResistedFn: (st, cActor, tgt, r, incl, sid) => spellResisted(st, cActor, tgt, r, incl, sid),
          spellSaveFn: (st, cActor, tgt, lvl, save, r, school, ctx) => spellSave(st, cActor, tgt, lvl, save, r, school, ctx),
          hurtFn: (st, tgt, dmg, opts) => hurt(st, tgt, dmg, opts),
          resolveAttackFn: (st, act, tgt, atk, r, opts) => resolveAttack(st, act, tgt, atk, r, opts),
          breakCharmOnHostileActFn: (st, act, tgt) => breakCharmOnHostileAct(st, act, tgt, (ev) => log(st, ev)),
          listedHpFn: (tgt) => listedHp(tgt),
          saveBannerTextFn: (saveType, sourceLabel, kind) => saveBannerText(saveType, sourceLabel, kind),
          abilityScoreFn: (c, ab) => abilityScore(c, ab),
          activeEffectAttackBonusFn: (c) => activeEffectAttackBonus(c),
          combatantAcFn: (tgt, atk, mode, cov, opts) => combatantAc(tgt, atk, mode, cov, opts),
          nowMs: activeActionOptions?.nowMs,
          focusPosition: activeActionOptions?.srBatchFocusPosition,
          focusElevationFeet: activeActionOptions?.srBatchFocusElevationFeet,
          snapshotTargetIds: activeActionOptions?.srBatchSnapshotTargetIds,
          ...(activeActionOptions?.srBatchHiddenTargetIds?.length
            ? { hiddenTargetIds: new Set(activeActionOptions.srBatchHiddenTargetIds) }
            : {}),
          isTargetDetectable: activeActionOptions?.isTargetDetectable,
        },
      });
      return;
    }
    const focus = state.combatants.find((c) => c.id === action.targetId) ?? null;
    const focusPos = activeActionOptions?.srBatchFocusPosition ?? action.destination ?? focus?.position;
    const focusElev =
      activeActionOptions?.srBatchFocusElevationFeet ??
      action.destinationElevationFeet ??
      (focus
        ? combatantElevationFeet(state.map, focus)
        : focusPos
          ? elevationAt(state.map, focusPos)
          : undefined);
    if (!focus && !focusPos) throw new Error("Alvo inválido");

    if (effect.createsDifficultTerrain && focusPos) {
      const cells = collectBurstCells(state, focusPos, spell.radiusFeet ?? 20);
      state.zones = [
        ...(state.zones ?? []),
        {
          id: `zone-${spell.id}-${state.round}-${state.log.length}`,
          kind: "difficult-terrain",
          cells,
          expiresRound: state.round + 1,
          sourceActorId: actor.id,
          label: spell.name,
        },
      ];
      log(state, {
        type: "info",
        actorId: actor.id,
        message: `${spell.name} cobre a área de granizo e gelo (terreno difícil até a próxima rodada).`,
      });
    }

    const victims = collectAreaDamageSpellVictims(state, actor, focus, spell, cl, {
      focusPosition: focusPos,
      focusElevationFeet: focusElev,
      snapshotTargetIds: activeActionOptions?.srBatchSnapshotTargetIds,
    });

    const rollBaseDamage = (): { dice: DieRoll[]; total: number; secondaryTotal?: number } => {
      const dice: DieRoll[] = [];
      let total = 0;
      if (effect.dice) {
        const p1 = parseDice(effect.dice);
        const r1 = rollDice(rng, effect.dice);
        dice.push(...diceFromRolls(p1.sides, r1.rolls));
        total += r1.total;
      } else if (effect.dicePerCl) {
        const count = Math.min(effect.dicePerCl.maxDice, cl);
        for (let i = 0; i < count; i++) {
          const r = rollDice(rng, `1d${effect.dicePerCl.die}`);
          dice.push(...diceFromRolls(effect.dicePerCl.die, r.rolls));
          total += r.total;
        }
      }
      if (effect.secondaryDamage) {
        const p2 = parseDice(effect.secondaryDamage.dice);
        const r2 = rollDice(rng, effect.secondaryDamage.dice);
        dice.push(...diceFromRolls(p2.sides, r2.rolls));
        return { dice, total, secondaryTotal: r2.total };
      }
      return { dice, total };
    };

    if (effect.damageType === "fire" && focusPos) {
      const burnedCells = new Set(collectBurstCells(state, focusPos, spell.radiusFeet ?? 20));
      burnObscuringMistCells(state, burnedCells, spell.name, (ev) => log(state, ev));
    }

    let lazySharedSplitRoll: ReturnType<typeof rollBaseDamage> | null = null;
    const shared = effect.splitFireDivine
      ? null
      : isChecksV3(state) || state.interactiveRolls?.enabled
        ? rollBaseDamage()
        : null;
    const areaGroupId = `spell-aoe:${spell.id}:r${state.round}:${state.log.length}`;
    const hiddenBatchSet = activeActionOptions?.srBatchHiddenTargetIds?.length
      ? new Set(activeActionOptions.srBatchHiddenTargetIds)
      : null;

    for (const enemy of victims) {
      if (enemy.id !== actor.id) {
        breakCharmOnHostileAct(state, actor, enemy, (ev) => log(state, ev));
      }
      if ((effect.splitFireDivine || effect.affectsAlliesAndSelf) && hasAntimagicSuppressionAt(state, enemy)) {
        log(state, {
          type: "info",
          actorId: actor.id,
          targetId: enemy.id,
          message: `Campo Antimagia protege ${enemy.name} contra ${spell.name}.`,
        });
        continue;
      }
      if (effect.damageType === "sonic" && isSonicDamageBlockedBySilence(state, enemy)) {
        log(state, {
          type: "info",
          actorId: actor.id,
          targetId: enemy.id,
          tag: "silence-blocked-sonic",
          message: `Silêncio mágico protege ${enemy.name} contra ${spell.name} (efeito sônico anulado).`,
        });
        continue;
      }
      if (spellResisted(state, castActor, enemy, rng, Boolean(effect.affectsAlliesAndSelf), spell.id)) continue;
      const rolled = effect.splitFireDivine
        ? (lazySharedSplitRoll ??= rollBaseDamage())
        : (shared ?? rollBaseDamage());
      const isChainSecondary = Boolean(
        effect.chainSecondaryRadiusFeet && enemy.id !== (focus?.id ?? action.targetId),
      );
      let primaryDmg = isChainSecondary ? Math.floor(rolled.total / 2) : rolled.total;
      let secondaryDmg = rolled.secondaryTotal ?? 0;
      const blinkMult = blinkAreaDamageMultiplier(state, enemy, effect.damageType);
      if (blinkMult < 1) {
        primaryDmg = Math.floor(primaryDmg * blinkMult);
        if (effect.secondaryDamage && effect.secondaryDamage.type !== "force") {
          secondaryDmg = Math.floor(secondaryDmg * blinkMult);
        }
      }
      const targetHiddenFromCaster =
        enemy.id !== actor.id &&
        (Boolean(hiddenBatchSet?.has(enemy.id)) ||
          Boolean(activeActionOptions?.isTargetDetectable && !activeActionOptions.isTargetDetectable(actor, enemy, state)));
      let evasionNote = "";
      if (
        effect.save &&
        !targetHiddenFromCaster &&
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, enemy)
      ) {
        const dc = spellDc(castActor, spell.level, spell.school);
        const saveCtx: SaveContext = {
          source: "spell",
          school: spell.school,
          sourceLabel: spell.name,
          halfOnSave: effect.onSave === "half",
          evasionEligible: Boolean(effect.evasionEligible),
          magicCircleEvilBonus: magicCircleEvilBonus(state, enemy, castActor),
        };
        const imm = immunityReasonForSave(enemy, saveCtx);
        if (imm) {
          log(state, {
            type: "save",
            actorId: actor.id,
            targetId: enemy.id,
            saveType: effect.save,
            dc,
            message: `${enemy.name} é imune (${imm}).`,
          });
          continue;
        }
        const bd = effectiveSaveBreakdown(enemy, effect.save, saveCtx);
        const banner = saveBannerText(effect.save, spell.name, "spell");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId: areaGroupId,
          kind: "save",
          subkind: effect.save,
          actor: enemy,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: effect.save,
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spell.id,
          title: banner.title,
          narrative: banner.narrative,
          tooltip: banner.tooltip,
          nowMs: activeActionOptions?.nowMs,
          continuation: {
            kind: "spell-area-save",
            casterId: actor.id,
            targetId: enemy.id,
            spellId: spell.id,
            spellName: spell.name,
            spellLevel: spell.level,
            school: spell.school,
            saveType: effect.save,
            dc,
            onSave: effect.onSave === "negates" ? "negates" : "half",
            evasionEligible: Boolean(effect.evasionEligible),
            damageType: effect.damageType,
            rolledDice: rolled.dice.map((d) => ({ ...d })),
            primaryDamage: primaryDmg,
            secondaryDamage: secondaryDmg,
            secondaryDamageType: effect.secondaryDamage?.type,
            sourceLabelPt: effect.sourceLabelPt,
            cl,
            rulesVersion,
            ...(effect.splitFireDivine ? { splitFireDivine: true } : {}),
            ...(effect.secondarySaveCondition ? { secondarySaveCondition: effect.secondarySaveCondition } : {}),
          },
        });
        continue;
      }
      if (effect.save) {
        const saved = spellSave(state, castActor, enemy, spell.level, effect.save, rng, spell.school, {
          sourceLabel: spell.name,
          halfOnSave: effect.onSave === "half",
          evasionEligible: Boolean(effect.evasionEligible),
        });
        if (effect.save === "ref" && effect.evasionEligible && (isChecksV3(state) || effect.splitFireDivine)) {
          const res = applyReflexDamageWithEvasion(primaryDmg, saved, enemy, true);
          primaryDmg = res.damage;
          if (res.evasionApplied === "evasion") evasionNote = " (Evasão)";
          else if (res.evasionApplied === "improved-evasion") evasionNote = " (Evasão Aprimorada)";
        } else if (saved) {
          primaryDmg = effect.onSave === "negates" ? 0 : Math.floor(primaryDmg / 2);
          secondaryDmg = effect.onSave === "negates" ? 0 : Math.floor(secondaryDmg / 2);
        }
      }

      if (effect.splitFireDivine) {
        const splitRes =
          primaryDmg > 0
            ? hurtFlameStrikeSplit(state, enemy, primaryDmg)
            : { dealt: 0, fireFinal: 0, divineFinal: 0 };
        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: enemy.id,
          attackKind: "ranged-touch",
          dice: rolled.dice.map((d) => ({ ...d })),
          bonus: primaryDmg - sumDice(rolled.dice),
          total: primaryDmg,
          dealt: splitRes.dealt,
          message:
            primaryDmg === 0 && evasionNote
              ? `${enemy.name} esquiva totalmente de ${spell.name}${evasionNote} (0 de dano).`
              : `${damageText({
                  name: enemy.name,
                  amount: splitRes.dealt,
                  source: `${effect.sourceLabelPt} (fogo ${splitRes.fireFinal} + divino ${splitRes.divineFinal})`,
                  hp: listedHp(enemy),
                })}${evasionNote}`,
        });
      } else {
        const dealtPrimary =
          primaryDmg > 0 ? hurt(state, enemy, primaryDmg, { damageType: effect.damageType, ignoreDr: true }) : 0;
        const dealtSecondary =
          secondaryDmg > 0 && effect.secondaryDamage
            ? hurt(state, enemy, secondaryDmg, { damageType: effect.secondaryDamage.type, ignoreDr: true })
            : 0;
        const dealtTotal = dealtPrimary + dealtSecondary;
        const rawTotal = primaryDmg + secondaryDmg;

        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: enemy.id,
          attackKind: "ranged-touch",
          dice: rolled.dice.map((d) => ({ ...d })),
          bonus: rawTotal - sumDice(rolled.dice),
          total: rawTotal,
          dealt: dealtTotal,
          message:
            rawTotal === 0 && evasionNote
              ? `${enemy.name} esquiva totalmente de ${spell.name}${evasionNote} (0 de dano).`
              : `${damageText({ name: enemy.name, amount: dealtTotal, source: effect.sourceLabelPt, hp: listedHp(enemy) })}${evasionNote}`,
        });
      }

      if (
        effect.secondarySaveCondition &&
        !hasCondition(enemy, "dead") &&
        enemy.hp > 0
      ) {
        const sec = effect.secondarySaveCondition;
        const stunImm = sec.condition === "stunned" ? isImmuneToStun(enemy) : { immune: false };
        if (stunImm.immune) {
          log(state, {
            type: "info",
            actorId: actor.id,
            targetId: enemy.id,
            message: `${enemy.name} é imune a atordoamento (${stunImm.reasonPt}).`,
          });
        } else {
          const saved = spellSave(state, castActor, enemy, spell.level, sec.save, rng, spell.school, {
            sourceLabel: spell.name,
          });
          if (!saved) {
            applyActiveEffect(enemy, {
              id: `eff-${spell.id}-sec-${enemy.id}-${state.round}-${state.log.length}`,
              effectSpecId: `spell:${spell.id}:sec`,
              rulesVersion,
              sourceActorId: actor.id,
              appliedRound: state.round,
              durationRounds: sec.rounds,
              remainingRounds: sec.rounds,
              conditions: [sec.condition],
              label: spell.name,
              casterLevel: cl,
              dispellable: true,
            });
            log(state, {
              type: sec.condition === "stunned" ? "condition" : "daze",
              ...(sec.condition === "stunned" ? { tag: "stunned" } : {}),
              actorId: actor.id,
              targetId: enemy.id,
              message: `${enemy.name} fica atordoado por ${spell.name}.`,
            });
          }
        }
      }
    }
    return;
  }

  if(effect.kind==="p7-enervation"){
    const target=state.combatants.find(c=>c.id===action.targetId),entry=actor.preparedEntries?.find(e=>e.entryId===castMetadata?.preparedEntryId);
    if(!target||!entry?.spent||!canPilotEnervationActor(state,actor)||!canPilotEnervationTarget(target))throw new Error("Magia indisponível neste contexto.");
    const castActionId=`enervation:${state.interactiveRolls?.nextSeq}:${state.round}:${state.rngState}:${state.log.length}`;
    const matchingDefense=state.interactiveRolls?.pending.filter(req=>req.status==="pending"&&req.actorId===actor.id&&
      req.continuation.kind==="combat-action-check"&&req.continuation.checkType==="defensive-cast"&&req.continuation.action.spellId===spell.id&&req.continuation.action.targetId===target.id&&
      (req.continuation.preparedEntryId??req.continuation.action.preparedEntryId)===entry.entryId)??[];
    const anchorState=matchingDefense.length===1&&state.interactiveRolls?{...state,interactiveRolls:{...state.interactiveRolls,
      pending:state.interactiveRolls.pending.filter(req=>req.id!==matchingDefense[0].id)}}:state;
    const host=prepareEnervationHost(anchorState,{casterId:actor.id,targetId:target.id,castActionId,entryId:entry.entryId,
      sourceActionVerified:true,targetPerceived:true,paidOccurrence:true,sourceHiddenFromTarget:Boolean(activeActionOptions?.isTargetDetectable&&!activeActionOptions.isTargetDetectable(target,actor,state))},cl+penetrationBonus(castActor));
    if(!host)return;
    const ray=resolveCriticalNonDamagingSpellRay(state,actor.id,target.id,spell,effectiveSpellRangeFeet(spell,cl),rng);
    const step=advanceEnervation(host.enervation,{kind:"ray",attackKind:"ranged-touch",hpDamage:0,critConfirmed:ray.criticalConfirmed,passed:ray.hit,verifiedByHost:true,castActionId,rollId:castActionId+":ray"});
    if(step&&step.continuation.stage!=="settled")enqueueOrResolveEnervationHost(state,{...host,enervation:step.continuation},rng,ev=>log(state,ev),activeActionOptions?.nowMs);
    return;
  }
  if(effect.kind==="p7-touch-idiocy"){
    const target=state.combatants.find(c=>c.id===action.targetId);
    const entry=actor.preparedEntries?.find(e=>e.entryId===castMetadata?.preparedEntryId);
    if(!target||target.ownerId||target.kind!=="monster"||target.companionMeta||!entry?.spent)throw new Error("Toque da Idiotice indisponível neste contexto.");
    const castActionId=`idiocy:${state.interactiveRolls?.nextSeq}:${state.round}:${state.rngState}:${state.log.length}`;
    // The canonical concentration handler is still executing its own pending
    // receipt while resolveSpellEffect runs. Ignore that one matching, paid
    // defensive receipt only in the read-only preflight/anchor snapshot; all
    // other pending rolls/reactions still block. Actual IR remains unchanged.
    const matchingDefense=state.interactiveRolls?.pending.filter(req=>req.status==="pending"&&req.actorId===actor.id&&
      req.continuation.kind==="combat-action-check"&&req.continuation.checkType==="defensive-cast"&&
      req.continuation.action.spellId===spell.id&&req.continuation.action.targetId===target.id&&
      (req.continuation.preparedEntryId??req.continuation.action.preparedEntryId)===entry.entryId)??[];
    const anchorState=matchingDefense.length===1&&state.interactiveRolls?{...state,interactiveRolls:{...state.interactiveRolls,
      pending:state.interactiveRolls.pending.filter(req=>req.id!==matchingDefense[0].id)}}:state;
    const continuation=prepareIdiocyContinuation(anchorState,{casterId:actor.id,targetId:target.id,castActionId,occurrenceId:entry.entryId,
      sourceAndActionVerifiedByHost:true,targetPerceivedByHost:true,targetPcConsentOrGmVerified:false,paidOccurrence:true,
      sourceHiddenFromTarget:Boolean(activeActionOptions?.isTargetDetectable&&!activeActionOptions.isTargetDetectable(target,actor,state))});
    if(!continuation)return;
    const sr=effectiveSpellResistance(target,{inAntimagic:false});
    const host=createIdiocyHost(anchorState,{...continuation,cast:{...continuation.cast,needsSr:sr>0}},sr,cl+penetrationBonus(castActor));
    if(!host)return;
    const hit=resolveNonDamagingSpellTouch(state,actor.id,target.id,spell,rng);
    const step=advanceIdiocyContinuation(host.idiocy,{kind:"touch",attackKind:"melee-touch",damageApplied:0,criticalApplied:false,
      sourceVerified:true,castActionId,rollId:castActionId+":touch",passed:hit});
    if(step&&step.continuation.stage!=="settled")enqueueOrResolveIdiocyHost(state,{...host,idiocy:step.continuation},rng,ev=>log(state,ev),activeActionOptions?.nowMs);
    return;
  }
  if(effect.kind==="p7-ray-exhaustion") {
    const target=state.combatants.find(c=>c.id===action.targetId);
    const entry=actor.preparedEntries?.find(e=>e.entryId===castMetadata?.preparedEntryId);
    if(state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||!target||!entry?.spent||entry.spellId!==spell.id||entry.progressionId!=="wizard"||entry.viaAnyspell||entry.domainRestricted)throw new Error("Raio da Exaustão indisponível neste contexto.");
    const hit=resolveNonDamagingSpellRay(state,actor.id,target.id,spell,effectiveSpellRangeFeet(spell,cl),rng);
    if(!hit)return;
    if(hasSpellImmunityAgainst(target,spell.id)||hasAntimagicSuppressionAt(state,target))return;
    const sr=effectiveSpellResistance(target,{inAntimagic:false});
    // A defensive-cast receipt remains pending until its own resolver returns.
    // Ignore only this exact paid cast in the read-only duration anchor snapshot.
    // All unrelated blocking rolls/reactions and the actual queue remain intact.
    const matchingDefense=state.interactiveRolls.pending.filter(req=>req.status==="pending"&&req.actorId===actor.id&&
      req.continuation.kind==="combat-action-check"&&req.continuation.checkType==="defensive-cast"&&
      req.continuation.action.spellId===spell.id&&req.continuation.action.targetId===target.id&&
      (req.continuation.preparedEntryId??req.continuation.action.preparedEntryId)===entry.entryId);
    const anchorState=matchingDefense.length===1?{...state,interactiveRolls:{...state.interactiveRolls,
      pending:state.interactiveRolls.pending.filter(req=>req.id!==matchingDefense[0].id)}}:state;
    const continuation=prepareRayExhaustionContinuation(anchorState,{casterId:actor.id,targetId:target.id,castActionId:`ray:${state.interactiveRolls.nextSeq}:${state.round}:${state.rngState}:${state.log.length}`,occurrenceId:entry.entryId,cl,
      dc:spellDc(castActor,3,spell.school),effectiveSpellLevel:3,slotCircle:entry.circle===4?4:3,extended:entry.circle===4,needsSr:sr>0});
    if(!continuation)return;
    const step=advanceRayExhaustionContinuation(continuation,{kind:"touch",passed:true});
    if(step&&step.continuation.stage!=="settled")enqueueOrResolveRayHost(state,{kind:"p7-ray-exhaustion",ray:step.continuation,sr,srBonus:cl+penetrationBonus(castActor),castRound:state.round,
      sourceHiddenFromTarget:Boolean(activeActionOptions?.isTargetDetectable&&!activeActionOptions.isTargetDetectable(target,actor,state))},rng,ev=>log(state,ev),activeActionOptions?.nowMs);
    return;
  }
  if (effect.kind === "p7-waves" && isP7WavesSpellId(spell.id)) {
      const victims = collectP7WavesVictims(state, actor, spell, action, activeActionOptions?.srBatchSnapshotTargetIds);
      for (const victim of victims) {
        if (victim.team !== actor.team) breakCharmOnHostileAct(state, actor, victim, ev => log(state, ev));
        const immune = p7WavesImmunity(state, actor, victim, spell.id);
        if (immune) {
          log(state, {type: "info", actorId: actor.id, targetId: victim.id, message: `${victim.name}: ${immune}.`});
          continue;
        }
        if (spellResisted(state, castActor, victim, rng, true, spell.id)) continue;
        if (applyP7WavesCondition(victim, spell.id)) {
          log(state, {type: "condition", actorId: actor.id, targetId: victim.id,
            tag: spell.id === "waves-of-fatigue" ? "fatigued" : "exhausted",
            message: `${victim.name} recebe ${spell.id === "waves-of-fatigue" ? "fadiga" : "exaustão"} por ${spell.name}.`});
        }
      }
      return;
  }
  if (effect.kind === "control") {
    if (effect.p2Mechanic) {
      resolveP2ControlEffect({
        state,
        actor,
        spell,
        action,
        cl,
        rng,
        hooks: buildP2Hooks(),
      });
      return;
    }
    if (effect.p6ControlMechanic === "crushing-despair") {
      resolveP6CrushingDespairEffect({
        state,
        actor,
        castActor,
        spell,
        action,
        cl,
        rng,
        rulesVersion,
        hooks: {
          logFn: (ev) => log(state, ev),
          spellDcFn: (cActor, lvl, school) => spellDc(cActor, lvl, school),
          spellResistedFn: (st, cActor, tgt, r, incl, sid) => spellResisted(st, cActor, tgt, r, incl, sid),
          spellSaveFn: (st, cActor, tgt, lvl, save, r, school, ctx) => spellSave(st, cActor, tgt, lvl, save, r, school, ctx),
          breakCharmOnHostileActFn: (st, act, tgt) => breakCharmOnHostileAct(st, act, tgt, (ev) => log(st, ev)),
          saveBannerTextFn: (saveType, sourceLabel, kind) => saveBannerText(saveType, sourceLabel, kind),
          nowMs: activeActionOptions?.nowMs,
          focusPosition: activeActionOptions?.srBatchFocusPosition,
          focusElevationFeet: activeActionOptions?.srBatchFocusElevationFeet,
          snapshotTargetIds: activeActionOptions?.srBatchSnapshotTargetIds,
          ...(activeActionOptions?.srBatchHiddenTargetIds?.length
            ? { hiddenTargetIds: new Set(activeActionOptions.srBatchHiddenTargetIds) }
            : {}),
          isTargetDetectable: activeActionOptions?.isTargetDetectable,
        },
      });
      return;
    }
    const focus = state.combatants.find((c) => c.id === action.targetId);
    if (!focus) throw new Error("Alvo inválido");

    if (effect.createsZone) {
      const radius = spell.radiusFeet ?? 20;
      const dur = Math.max(1, (effect.zoneRoundsPerCl ?? 10) * cl);
      state.zones = [
        ...(state.zones ?? []),
        {
          id: `zone-${spell.id}-${state.round}-${state.log.length}`,
          kind: effect.createsZone,
          cells: collectBurstCells(state, focus.position, radius),
          expiresRound: state.round + dur,
          sourceActorId: actor.id,
          dc: spellDc(castActor, spell.level, spell.school),
          label: spell.name,
        },
      ];
    }

    if (effect.hdBudget) {
      let hd = effect.hdBudget;
      const strict = usesSrdSleepAllocation(state);
      const victims = strict
        ? allocateSleepTargets(state, focus, effect.hdBudget, spell.radiusFeet ?? 10)
        : areaVictims(state, actor, focus, spell)
          .filter((v) => !v.undead && !v.construct)
          .sort((a, b) => a.maxHp - b.maxHp);
      for (const victim of victims) {
        const victimHd = strict ? victim.hitDiceCount! : Math.max(1, Math.round(victim.maxHp / 4));
        if (!strict && (victimHd > (effect.maxTargetHd ?? 4) || victimHd > hd)) continue;
        if (strict || isChecksV3(state)) {
          const sleepImmune = strict ? srdSleepImmunity(victim) : immunityReasonForSave(victim, {
            source: "spell",
            school: spell.school,
            descriptor: "sleep",
          });
          if (sleepImmune) {
            log(state, {
              type: "save",
              actorId: actor.id,
              targetId: victim.id,
              saveType: "will",
              dc: spellDc(castActor, spell.level, spell.school),
              check: {
                kind: "save",
                saveType: "will",
                actorId: actor.id,
                targetId: victim.id,
                sourceLabel: spell.name,
                dice: [],
                bonus: 0,
                modifiers: [],
                total: 0,
                dc: spellDc(castActor, spell.level, spell.school),
                status: "immune",
                appliedSummary: sleepImmune,
                rulesVersion,
              },
              message: `${victim.name} é imune a ${spell.name} (${sleepImmune}).`,
            });
            continue;
          }
        }
        if (spellResisted(state, castActor, victim, rng, strict, spell.id)) continue;
        if (
          state.interactiveRolls?.enabled &&
          shouldPromptInteractiveRollForCombatant(state, victim)
        ) {
          const dc = spellDc(castActor, spell.level, spell.school);
          const saveCtx: SaveContext = {
            source: "spell",
            school: spell.school,
            descriptor: "sleep",
            sourceLabel: spell.name,
            magicCircleEvilBonus: magicCircleEvilBonus(state, victim, castActor),
          };
          const bd = effectiveSaveBreakdown(victim, "will", saveCtx);
          const banner = saveBannerText("will", spell.name, "spell");
          enqueuePendingRoll(state.interactiveRolls, {
            groupId: `spell-sleep:${spell.id}:r${state.round}:${state.log.length}`,
            kind: "save",
            subkind: "will",
            actor: victim,
            dieSides: 20,
            bonus: bd.total,
            modifiers: bd.modifiers,
            dc,
            saveType: "will",
            sourceActorId: actor.id,
            sourceActorName: actor.name,
            sourceRef: spell.id,
            title: banner.title,
            narrative: banner.narrative,
            tooltip: banner.tooltip,
            nowMs: activeActionOptions?.nowMs,
            continuation: {
              kind: "spell-control-save",
              casterId: actor.id,
              targetId: victim.id,
              spellId: spell.id,
              spellName: spell.name,
              spellLevel: spell.level,
              school: spell.school,
              saveType: "will",
              dc,
              descriptor: "sleep",
              effectId: effect.effectId,
              label: effect.label,
              cl,
              rulesVersion,
              sleepControl: true,
            },
          });
          if (!strict) hd -= victimHd;
          if (!strict && hd <= 0) break;
          continue;
        }
        if (
          spellSave(state, castActor, victim, spell.level, "will", rng, spell.school, {
            sourceLabel: spell.name,
            descriptor: "sleep",
          })
        ) {
          continue;
        }
        if (!strict) hd -= victimHd;
        const sleepDur = Math.max(1, cl * 10);
        applyActiveEffect(victim, {
          id: `eff-${spell.id}-${victim.id}-${state.round}-${state.log.length}`,
          effectSpecId: effect.effectId,
          rulesVersion,
          sourceActorId: actor.id,
          appliedRound: state.round,
          durationRounds: sleepDur,
          remainingRounds: sleepDur,
          conditions: ["sleeping", "unconscious"],
          dc: spellDc(castActor, spell.level, spell.school),
          label: effect.label,
          casterLevel: cl,
          dispellable: true,
          school: spell.school,
        });
        log(state, { type: "sleep", actorId: actor.id, targetId: victim.id, message: `${victim.name} adormece.` });
        log(state, { type: "down", targetId: victim.id, message: `${victim.name} caiu, dormindo.` });
        if (!strict && hd <= 0) break;
      }
      return;
    }

    const targets = spell.target === "area" ? areaVictims(state, actor, focus, spell) : [focus];
    for (const target of targets) {
      if (effect.livingOnly && (target.undead || target.construct)) {
        log(state, {
          type: "miss",
          actorId: actor.id,
          targetId: target.id,
          message: `${spell.name} não afeta ${target.name}.`,
        });
        continue;
      }
      const creatureType = (target.creatureType ?? "humanoid").toLowerCase();
      const hd = Math.max(1, Math.round(target.maxHp / (effect.colorSpray ? 5 : 4)));
      if (effect.humanoidOnly && !creatureType.includes("humanoid")) {
        log(state, {
          type: "miss",
          actorId: actor.id,
          targetId: target.id,
          message: `${spell.name} só afeta humanoides.`,
        });
        continue;
      }
      if (effect.maxTargetHd && hd > effect.maxTargetHd) {
        log(state, {
          type: "miss",
          actorId: actor.id,
          targetId: target.id,
          message: `${spell.name} não afeta esse alvo.`,
        });
        continue;
      }
      if (spellResisted(state, castActor, target, rng, false, spell.id)) continue;
      if (spell.id === "daze-monster" && !singleConditionSpellCanAffect(state,target,spell.id)) {
        log(state,{type:"miss",actorId:actor.id,targetId:target.id,message:`${spell.name} não produz efeito.`}); continue;
      }

      if (
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, target)
      ) {
        const dc = spellDc(castActor, spell.level, spell.school);
        const saveCtx: SaveContext = {
          source: "spell",
          school: spell.school,
          descriptor: effect.descriptor,
          sourceLabel: spell.name,
          magicCircleEvilBonus: magicCircleEvilBonus(state, target, castActor),
        };
        const imm = immunityReasonForSave(target, saveCtx);
        if (imm) {
          log(state, {
            type: "save",
            actorId: actor.id,
            targetId: target.id,
            saveType: effect.save,
            dc,
            message: `${target.name} é imune (${imm}).`,
          });
          continue;
        }
        const bd = effectiveSaveBreakdown(target, effect.save, saveCtx);
        const banner = saveBannerText(effect.save, spell.name, "spell");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId: `spell-ctrl:${spell.id}:r${state.round}:${state.log.length}`,
          kind: "save",
          subkind: effect.save,
          actor: target,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: effect.save,
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spell.id,
          title: banner.title,
          narrative: banner.narrative,
          tooltip: banner.tooltip,
          nowMs: activeActionOptions?.nowMs,
          continuation: {
            kind: "spell-control-save",
            casterId: actor.id,
            targetId: target.id,
            spellId: spell.id,
            spellName: spell.name,
            spellLevel: spell.level,
            school: spell.school,
            saveType: effect.save,
            dc,
            descriptor: effect.descriptor,
            effectId: effect.effectId,
            label: effect.label,
            cl,
            rulesVersion,
            colorSpray: effect.colorSpray,
            ...(spell.id === "daze-monster" ? {} : { targetHd: hd }),
            onSaveCondition: effect.onSaveCondition,
            onSaveRounds: effect.onSaveRounds,
            onFailCondition: effect.onFailCondition,
            onFailRoundsDice: effect.onFailRoundsDice,
            onFailRoundsPerCl: effect.onFailRoundsPerCl,
            onFailFixedRounds: effect.onFailFixedRounds,
            onFailAttackPenalty: effect.onFailAttackPenalty,
            onFailFearSavePenalty: effect.onFailFearSavePenalty,
            onFailSlowed: effect.onFailSlowed,
          },
        });
        continue;
      }

      const saved = spellSave(state, castActor, target, spell.level, effect.save, rng, spell.school, {
        sourceLabel: spell.name,
        descriptor: effect.descriptor,
      });

      if (effect.colorSpray) {
        if (saved) continue;
        if (hd <= 2) {
          addCondition(target, "unconscious");
          log(state, { type: "daze", actorId: actor.id, targetId: target.id, message: `${target.name} cai inconsciente.` });
          log(state, { type: "down", targetId: target.id, message: `${target.name} caiu, inconsciente.` });
        } else if (hd <= 4) {
          addCondition(target, "dazed");
          log(state, { type: "daze", actorId: actor.id, targetId: target.id, message: `${target.name} fica atordoado.` });
        }
        continue;
      }

      if (saved) {
        if (effect.onSaveCondition) {
          const dur = effect.onSaveRounds ?? 1;
          applyActiveEffect(target, {
            id: `eff-${spell.id}-partial-${target.id}-${state.round}-${state.log.length}`,
            effectSpecId: effect.effectId,
            rulesVersion,
            sourceActorId: actor.id,
            appliedRound: state.round,
            durationRounds: dur,
            remainingRounds: dur,
            conditions: [effect.onSaveCondition],
            label: effect.label,
            casterLevel: cl,
            dispellable: true,
            school: spell.school,
          });
          log(state, {
            type: "condition",
            actorId: actor.id,
            targetId: target.id,
            tag: effect.onSaveCondition,
            message: `${target.name} resiste parcialmente a ${spell.name} e fica abalado por ${dur} rodada.`,
          });
        }
        continue;
      }

      const dur = effect.onFailRoundsDice
        ? Math.max(1, rollDice(rng, effect.onFailRoundsDice).total)
        : effect.onFailRoundsPerCl
          ? Math.max(1, effect.onFailRoundsPerCl * cl)
          : (effect.onFailFixedRounds ?? 1);

      if (spell.id === "daze-monster") {
        const settlingRequestId=state.interactiveRolls?.pending.find(r=>r.continuation.kind==="spell-resistance-check"&&
          r.continuation.spellId===spell.id&&r.continuation.casterId===actor.id&&r.continuation.targetId===target.id&&
          state.interactiveRolls?.settledSpellSrBatchIds?.includes(r.continuation.groupId))?.id;
        if(applySingleConditionSpell({state,casterId:actor.id,target,id:spell.id,label:spell.name,rounds:1,cl,rulesVersion,settlingRequestId,actionId:action.actionId}))
          log(state,{type:"condition",actorId:actor.id,targetId:target.id,tag:"dazed",message:`${target.name} fica pasmo.`});
        continue;
      }
      if (spell.id === "daze") {
        addCondition(target, "dazed");
        log(state, { type: "daze", actorId: actor.id, targetId: target.id, message: `${target.name} fica pasmo.` });
        continue;
      }

      applyActiveEffect(target, {
        id: `eff-${spell.id}-${target.id}-${state.round}-${state.log.length}`,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        durationRounds: dur,
        remainingRounds: dur,
        conditions: effect.onFailCondition ? [effect.onFailCondition] : [],
        dc: spellDc(castActor, spell.level, spell.school),
        label: effect.label,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        spellLevel: spell.level,
        saveType: effect.save,
        ...(effect.onFailAttackPenalty ? { attackBonus: effect.onFailAttackPenalty } : {}),
        ...(effect.onFailFearSavePenalty ? { fearSaveBonus: effect.onFailFearSavePenalty } : {}),
        ...(effect.onFailSlowed ? { slowed: true } : {}),
      });
      log(state, {
        type: "condition",
        actorId: actor.id,
        targetId: target.id,
        tag: effect.onFailCondition ?? (effect.onFailSlowed ? "slowed" : "debuff"),
        message: `${target.name} é afetado por ${spell.name} (${dur} rodada${dur > 1 ? "s" : ""}).`,
      });
    }
    return;
  }

  if (effect.kind === "dispel") {
    if (effect.p1bMechanic === "break-enchantment") {
      resolveP1bBreakEnchantmentEffect({
        state,
        actor,
        spell,
        action,
        cl,
        rng,
        hooks: buildP1bHooks(),
      });
      return;
    }
    if (effect.p1bMechanic === "dispel-magic-greater") {
      resolveP1bGreaterDispelEffect({
        state,
        actor,
        spell,
        action,
        cl,
        rng,
        hooks: buildP1bHooks(),
      });
      return;
    }
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    const anchoredZones = (state.zones ?? []).filter(
      (z) => z.expiresRound >= state.round && z.dispellable !== false && z.anchorActorId === target.id,
    );
    const dispellable = (target.activeEffects ?? []).filter((e) => e.dispellable);
    const dispellableForm = target.activeTransformation?.dispellable
      ? target.activeTransformation
      : undefined;
    if (dispellable.length === 0 && !dispellableForm && anchoredZones.length === 0) {
      if (action.dispelMode === "area" || action.destination) {
        const areaCells = new Set(collectBurstCells(state, action.destination ?? target.position, 20));
        const zonesDispelled = dispelP2ZonesInArea({
          state,
          actor,
          areaCells,
          cl,
          maxClBonus: effect.maxClBonus,
          rng,
          logFn: (ev) => log(state, ev),
        });
        if (zonesDispelled > 0) return;
      }
      log(state, {
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} não possui efeitos mágicos ativos para dissipar.`,
      });
      return;
    }
    const bonus = Math.min(effect.maxClBonus, cl);
    if (anchoredZones.length > 0) {
      const removedZoneIds = new Set<string>();
      for (const z of anchoredZones) {
        const dc = 11 + Math.max(1, z.casterLevel ?? 1);
        const autoOwn = z.sourceActorId === actor.id;
        const roll = autoOwn ? 20 : rollD20(rng);
        const total = autoOwn ? dc : roll + bonus;
        const ok = autoOwn || total >= dc;
        log(state, {
          type: "dispel",
          actorId: actor.id,
          targetId: target.id,
          ...(autoOwn ? {} : { dice: [{ sides: 20, value: roll }], bonus }),
          dc,
          total,
          message: ok
            ? `${actor.name} dissipa ${z.label ?? z.spellId} ancorado em ${target.name} (${autoOwn ? "sucesso automático — magia própria" : `${total} vs CD ${dc}`}).`
            : `${actor.name} falha ao dissipar ${z.label ?? z.spellId} em ${target.name} (${total} vs CD ${dc}).`,
        });
        if (ok) removedZoneIds.add(z.id);
      }
      if (removedZoneIds.size > 0) {
        state.zones = (state.zones ?? []).filter((z) => !removedZoneIds.has(z.id));
      }
    }
    const removedIds = new Set<string>();
    for (const eff of dispellable) {
      const dc = 11 + (eff.casterLevel ?? 1);
      const autoOwn = eff.sourceActorId === actor.id;
      const roll = autoOwn ? 20 : rollD20(rng);
      const total = autoOwn ? dc : roll + bonus;
      const ok = autoOwn || total >= dc;
      log(state, {
        type: "dispel",
        actorId: actor.id,
        targetId: target.id,
        ...(autoOwn ? {} : { dice: [{ sides: 20, value: roll }], bonus }),
        dc,
        total,
        message: ok
          ? `${actor.name} dissipa ${eff.label ?? eff.effectSpecId} em ${target.name} (${autoOwn ? "sucesso automático — magia própria" : `${total} vs CD ${dc}`}).`
          : `${actor.name} falha ao dissipar ${eff.label ?? eff.effectSpecId} em ${target.name} (${total} vs CD ${dc}).`,
      });
      if (ok) {
        removedIds.add(eff.id);
        if (eff.effectSpecId === "spell:shield") {
          target.spellShieldBonus = 0;
          refreshShield(target);
        }
        if (eff.effectSpecId === "spell:bless") {
          target.feats = target.feats.filter((f) => f !== "blessed");
        }
      }
    }
    if (dispellableForm) {
      const dc = 11 + Math.max(1, dispellableForm.sourceLevel);
      const autoOwn = dispellableForm.casterActorId === actor.id;
      const roll = autoOwn ? 20 : rollD20(rng);
      const total = autoOwn ? dc : roll + bonus;
      const ok = autoOwn || total >= dc;
      log(state, {
        type: "dispel",
        actorId: actor.id,
        targetId: target.id,
        ...(autoOwn ? {} : { dice: [{ sides: 20, value: roll }], bonus }),
        dc,
        total,
        message: ok
          ? `${actor.name} dissipa ${dispellableForm.sourceLabelPt} (${dispellableForm.formNamePt}) em ${target.name} (${autoOwn ? "sucesso automático — magia própria" : `${total} vs CD ${dc}`}).`
          : `${actor.name} falha ao dissipar ${dispellableForm.sourceLabelPt} (${dispellableForm.formNamePt}) em ${target.name} (${total} vs CD ${dc}).`,
      });
      if (ok) {
        const reverted = revertTransformationOnCombatant(state, target);
        cleanupInvalidHolds(state);
        syncVitalConditions(target);
        if (reverted.reverted && reverted.previous) {
          log(state, {
            type: "revert-form",
            tag: "revert-form",
            actorId: target.id,
            targetId: target.id,
            transformationFormId: reverted.previous.formId,
            transformationActivationId: reverted.previous.activationId,
            transformationRevision: reverted.previous.formRevision + 1,
            message: `${target.name} retorna à forma natural após dissipação (${reverted.previousFormNamePt}).`,
          });
        }
        reconcileAirborneAfterStateChange(state, target, rng, flightHooks(), "transformação dissipada");
      }
    }
    if (removedIds.size > 0) {
      const removed = (target.activeEffects ?? []).filter((e) => removedIds.has(e.id));
      target.activeEffects = (target.activeEffects ?? []).filter((e) => !removedIds.has(e.id));
      const stillHeld = new Set<string>();
      for (const e of target.activeEffects) {
        for (const c of e.conditions) stillHeld.add(c);
      }
      const rawClaims=new Set(removed.flatMap(e=>e.untrackedConditionClaims??[]));
      for (const e of removed) {
        for (const c of e.conditions) {
          if (!stillHeld.has(c)&&!rawClaims.has(c)) removeCondition(target, c);
        }
      }
      revertSizeGrowthEffectsOnCombatant(state, target, removed, (ev) => log(state, ev));
      syncLegacyCombatantBuffFields(target);
      reconcileShieldOtherLinks(state, (ev) => log(state, ev));
      resolveEndOfEffectSacrifices(state, target, removed, rng);
      handleFlightEffectsRemoved(state, target, removed, rng, flightHooks(), "dispelled");
    }
    return;
  }

  if (effect.kind === "cleanse") {
    if(spell.id==="neutralize-poison"){
      const target=state.combatants.find(c=>c.id===(action.targetId??actor.id));
      if(!target||target.team!==actor.team||target.conditions.includes("dead")||
         hasAntimagicSuppressionAt(state,actor)||hasAntimagicSuppressionAt(state,target)||
         spellResisted(state,castActor,target,rng,true,spell.id))return;
      // SRD 3.5: only temporary effects with explicit poison provenance end.
      // Existing ability/HP damage, drain, unrelated or permanent effects stay.
      const removed=(target.activeEffects??[]).filter(e=>e.effectSpecId.startsWith("poison:")&&
        typeof e.remainingRounds==="number"&&Number.isFinite(e.remainingRounds)&&e.remainingRounds>0&&
        e.durationKind!=="permanent");
      if(removed.length){
        const ids=new Set(removed.map(e=>e.id));
        // Zero-ability and HP conditions may have non-effect provenance.
        const physicalZero=(["str","dex"] as const).some(a=>(effectiveAbilityScoreDetailed(target,a)??1)<=0);
        const mentalZero=(["int","wis","cha"] as const).some(a=>(effectiveAbilityScoreDetailed(target,a)??1)<=0);
        const claims:Combatant["conditions"]=[];
        if(physicalZero)claims.push("paralyzed","helpless");
        if(mentalZero||target.hp<=0||(target.nonlethalDamage??0)>target.hp)claims.push("unconscious","helpless");
        if(target.restraint)claims.push("helpless");
        target.activeEffects=(target.activeEffects??[]).filter(e=>!ids.has(e.id));
        buildP1bHooks().onEffectsRemovedFn(state,target,removed.map(e=>({...e,untrackedConditionClaims:[...new Set([...(e.untrackedConditionClaims??[]),...claims])]})),rng);
      }
      const duration=metamagicDuration(100*cl,"minutes",action.metamagic);
      const live=(target.activeEffects??[]).find(e=>e.effectSpecId==="spell:neutralize-poison"&&e.sourceActorId===actor.id&&
        typeof e.remainingRounds==="number"&&e.remainingRounds>0);
      if(!live||live.remainingRounds!<duration.remainingRounds!){
        applyActiveEffect(target,{id:`eff-neutralize-poison-${target.id}-${state.round}-${state.log.length}`,
          effectSpecId:"spell:neutralize-poison",rulesVersion,sourceActorId:actor.id,appliedRound:state.round,
          ...duration,durationSeconds:duration.durationRounds!*6,remainingSeconds:duration.remainingRounds!*6,conditions:[],label:"Neutralizar Veneno (imunidade)",sourceLabel:"Magia",casterLevel:cl,dispellable:true,school:spell.school});
      }
      log(state,{type:"buff",actorId:actor.id,targetId:target.id,message:`${target.name} recebe Neutralizar Veneno: imunidade temporária; dano anterior permanece.`});
      return;
    }
    if(spell.id==="remove-curse"){
      if((action.targetId&&action.targetId!==actor.id)||hasAntimagicSuppressionAt(state,actor))return;
      const removed=(actor.activeEffects??[]).filter(isVerifiedCreatureCurseRemovable);
      if(removed.length){
        const ids=new Set(removed.map(e=>e.id));actor.activeEffects=(actor.activeEffects??[]).filter(e=>!ids.has(e.id));
        buildP1bHooks().onEffectsRemovedFn(state,actor,removed,rng);
      }
      log(state,{type:"info",actorId:actor.id,targetId:actor.id,message:removed.length?`${actor.name} remove maldição elegível.`:`${spell.name} não produz efeito adicional.`});
      return;
    }
    if (effect.p1bMechanic) {
      const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
      // Remove Paralysis has multiple targets and checks SR individually inside its resolver.
      if (effect.p1bMechanic !== "remove-paralysis" &&
          spellResisted(state, castActor, target, rng, true, spell.id)) return;
      if (
        effect.p1bMechanic === "restoration-lesser" ||
        effect.p1bMechanic === "restoration" ||
        effect.p1bMechanic === "restoration-greater"
      ) {
        resolveP1bRestorationEffect({
          state,
          actor,
          target,
          spell,
          action,
          cl,
          rng,
          logFn: (ev) => log(state, ev),
        });
        return;
      }
      if (effect.p1bMechanic === "remove-paralysis") {
        resolveP1bRemoveParalysisEffect({
          state,
          actor,
          spell,
          action,
          cl,
          rng,
          rulesVersion,
          hooks: buildP1bHooks(),
        });
        return;
      }
      if (effect.p1bMechanic === "remove-blindness-deafness") {
        resolveP1bRemoveBlindnessDeafnessEffect({
          state,
          actor,
          target,
          spell,
          action,
          rng,
          hooks: buildP1bHooks(),
        });
        return;
      }
      if (effect.p1bMechanic === "remove-disease") {
        resolveP1bRemoveDiseaseEffect({
          state,
          actor,
          target,
          spell,
          cl,
          rng,
          hooks: buildP1bHooks(),
        });
        return;
      }
    }
    const recipients = effect.alliesInRadiusFeet
      ? state.combatants.filter(
          (c) =>
            c.team === actor.team &&
            !hasCondition(c, "dead") &&
            c.hp > -10 &&
            combatDistanceFeet(state, actor, c) <= effect.alliesInRadiusFeet! &&
          hasCombatantLineOfEffect(state, actor, c),
        )
      : [state.combatants.find((c) => c.id === action.targetId) ?? actor];

    for (const target of recipients) {
      for (const cond of effect.clearsConditions) removeCondition(target, cond);
      if (effect.clearsPoisonEffects) {
        target.activeEffects = (target.activeEffects ?? []).filter(
          (e) => !e.effectSpecId.startsWith("poison:"),
        );
      }
      if (effect.clearsConditions.length > 0) {
        target.activeEffects = (target.activeEffects ?? []).filter(
          (e) => !e.conditions.some((c) => effect.clearsConditions.includes(c)),
        );
      }
      if (effect.grantFearSaveBonus) {
        applyActiveEffect(target, {
          id: `eff-${spell.id}-${target.id}-${state.round}-${state.log.length}`,
          effectSpecId: `spell:${spell.id}`,
          rulesVersion,
          sourceActorId: actor.id,
          appliedRound: state.round,
          durationRounds: effect.grantFearSaveBonus.rounds,
          remainingRounds: effect.grantFearSaveBonus.rounds,
          conditions: [],
          label: effect.label,
          casterLevel: cl,
          dispellable: true,
          school: spell.school,
          fearSaveBonus: effect.grantFearSaveBonus.bonus,
        });
      }
    }
    log(state, {
      type: "buff",
      actorId: actor.id,
      targetId: effect.alliesInRadiusFeet ? undefined : (recipients[0] ?? actor).id,
      message: `${actor.name} aplica ${effect.label}.`,
    });
  }
}

function isRangedAttack(attack: AttackProfile): boolean {
  return attack.kind === "ranged" || attack.kind === "ranged-touch";
}

export function isCrossbowAttack(attack: AttackProfile): boolean {
  return (
    Boolean(attack.crossbow) ||
    /crossbow|besta/i.test(attack.id) ||
    /\bcrossbow\b|\bbesta\b/i.test(attack.name)
  );
}

/** SRD 3.5: caído pode atacar corpo a corpo (−4) e usar bestas, mas não outras armas à distância. */
export function canUseAttackWhileProne(actor: Combatant, attack: AttackProfile): boolean {
  if (!hasCondition(actor, "prone")) return true;
  if (attack.kind !== "ranged") return true;
  return isCrossbowAttack(attack);
}

function rangedReachFeet(actor:Combatant,attack: AttackProfile,state:CombatState): number {
  return weaponMaximumRangeFeet(actor,attack,state);
}

function sees(
  state: CombatState,
  from: Position,
  to: Position,
  fromSize: Combatant["size"] = "medium",
  toSize: Combatant["size"] = "medium",
  fromElevationFeet?: number,
  toElevationFeet?: number,
): boolean {
  return hasCombatLineOfSight(
    state,
    from,
    to,
    fromSize,
    toSize,
    fromElevationFeet,
    toElevationFeet,
  );
}

function squaresWithin(
  state: CombatState,
  origin: Position,
  feet: number,
  needSight: boolean,
  originSize: Combatant["size"] = "medium",
  melee = false,
  originElevationFeet?: number,
): Position[] {
  const squares: Position[] = [];
  const walls = wallsOf(state.map);
  const terrain = hasTerrain(state.map);
  const origElev = originElevationFeet ?? elevationAt(state.map, origin);
  const ownMeleeCells=melee?new Set(footprintCells(origin,originSize).map(keyOf)):null;
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      const pos = { x, y };
      const surfElev = elevationAt(state.map, pos);
      if (origElev===surfElev&&((pos.x===origin.x&&pos.y===origin.y)||ownMeleeCells?.has(keyOf(pos)))) continue;
      if (walls.has(keyOf(pos))) continue;
      if (terrain && surfaceAt(state.map, pos).support !== "walkable") continue;
      if (melee) {
        if (!canMeleeReach(state, origin, originSize, feet, pos, "medium", origElev, surfElev)) {
          continue;
        }
      } else {
        if (terrainDistanceFeet(state.map, origin, originSize, pos, "medium", origElev, surfElev) > feet) {
          continue;
        }
        if (needSight && !sees(state, origin, pos, originSize, "medium", origElev, surfElev)) {
          continue;
        }
      }
      squares.push(pos);
    }
  }
  return squares;
}

function overlayActor(state: CombatState, actorId: string): Combatant | null {
  if (state.status !== "active" || state.pendingAoo) return null;
  const actor = state.combatants.find((c) => c.id === actorId);
  if (!actor || actor.id !== currentActor(state).id) return null;
  if (!canAct(actor) && !hasCondition(actor, "disabled")) return null;
  return actor;
}

export function remainingMoveFeet(actor: Combatant): number {
  if (actor.usedFullRound || actor.fiveFootStepUsed || actor.swapSpentMove) return 0;
  if (hasCondition(actor, "engulfed") || hasCondition(actor, "pinned") || Boolean(actor.restraint)) return 0;
  const speed = effectiveSpeedFeet(actor);
  const moved = actor.movedFeet ?? 0;
  if (isSlowed(actor) || hasCondition(actor, "staggered")) {
    if (actor.usedStandard || moved > 0) return 0;
    return speed;
  }
  if (actor.usedStandard) {
    if (actor.springTargetId) return springMoveLeft(actor);
    if (actor.moveLockedAfterStandard) return 0;
    if (actor.standardSpentByMove) return Math.max(0, speed * 2 - moved);
    return Math.max(0, speed - moved);
  }
  return Math.max(0, speed * 2 - moved);
}

/** Pés restantes na ação de movimento atual sem consumir a ação padrão. */
export function moveActionRemainingFeet(actor: Combatant): number {
  const total = remainingMoveFeet(actor);
  if (total <= 0) return 0;
  if (actor.usedStandard) return total;
  return Math.max(0, effectiveSpeedFeet(actor) - (actor.movedFeet ?? 0));
}

function syncMoveFlag(actor: Combatant): void {
  actor.usedMove = remainingMoveFeet(actor) < 5;
}

function walkPathCost(
  state: CombatState,
  actor: Combatant,
  path: Position[] | undefined,
  startingDiagonals = actor.diagonalsMoved ?? 0,
): number {
  if (!path || path.length < 2) return 0;
  let cost = terrainPathCostFeet(state.map, path, actor.size, startingDiagonals);
  if (state.zones?.length) {
    let diag = startingDiagonals;
    for (let i = 1; i < path.length; i++) {
      const prev = path[i - 1]!;
      const next = path[i]!;
      const isDiag = prev.x !== next.x && prev.y !== next.y;
      const stepBase = isDiag ? (diag % 2 === 0 ? 5 : 10) : 5;
      if (isDiag) diag += 1;
      if (!roughTerrainAt(state.map, next, actor.size) && !hasFreedomOfMovement(actor) && isDifficultTerrainCell(state, next)) cost += stepBase;
    }
  }
  return cost;
}

function spendWalk(state: CombatState, actor: Combatant, path: Position[] | undefined): void {
  const cost = walkPathCost(state, actor, path);
  const speed = effectiveSpeedFeet(actor);
  actor.movedFeet = (actor.movedFeet ?? 0) + cost;
  if (path && path.length >= 2) {
    actor.diagonalsMoved = (actor.diagonalsMoved ?? 0) + countPathDiagonals(path);
  }
  actor.movedThisTurn = true;
  clearAttackSequence(actor);
  if (isSlowed(actor) || hasCondition(actor, "staggered")) {
    actor.usedStandard = true;
    actor.moveLockedAfterStandard = true;
  } else if (!actor.usedStandard && actor.movedFeet > speed) {
    actor.usedStandard = true;
    actor.standardSpentByMove = true;
  }
  syncMoveFlag(actor);
}

function canAffordClimbMove(actor: Combatant, costFeet: number): boolean {
  if (costFeet > actor.speed) return false;
  return remainingMoveFeet(actor) >= costFeet;
}

function spendClimbMoveAction(actor: Combatant, costFeet: number): void {
  const prevMoved = actor.movedFeet ?? 0;
  const nextMoved = prevMoved + costFeet;
  if (hasCondition(actor, "staggered") || isSlowed(actor)) {
    actor.movedFeet = actor.speed;
    actor.usedStandard = true;
    actor.moveLockedAfterStandard = true;
  } else if (!actor.usedStandard && prevMoved < actor.speed && nextMoved <= actor.speed) {
    actor.movedFeet = actor.speed;
  } else if (!actor.usedStandard) {
    actor.usedStandard = true;
    actor.standardSpentByMove = true;
    actor.movedFeet = actor.speed * 2;
  } else {
    actor.movedFeet = Math.max(actor.standardSpentByMove ? actor.speed * 2 : actor.speed, nextMoved);
  }
  actor.movedThisTurn = true;
  clearAttackSequence(actor);
  syncMoveFlag(actor);
}

function canPerformHop(state: CombatState, actor: Combatant, edge: NonNullable<ReturnType<typeof findEdge>>): boolean {
  const to = parseCellKey(edge.to, state.map);
  if (!to) return false;
  const airSpace = occupiedTerrainKeys(state, actor.id, {
    moverSize: actor.size, moverElevationFeet: elevationAt(state.map, to) + 1,
  });
  return !airSpace.has(keyOf(actor.position)) && !airSpace.has(keyOf(to)) &&
    canAct(actor) && !hasCondition(actor, "prone") &&
    !hasCondition(actor, "disabled") && !hasCondition(actor, "grappled") &&
    !isCombatantAirborne(state.map, actor) &&
    !(isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0) &&
    effectiveSpeedFeet(actor) >= HOP_UP_COST_FEET && remainingMoveFeet(actor) >= HOP_UP_COST_FEET &&
    canUseHopEdge(state.map, actor, edge) && canOccupyAnchor(state, actor, to);
}

function spendHopMovement(actor: Combatant, costFeet = HOP_UP_COST_FEET): void {
  const speed = effectiveSpeedFeet(actor);
  actor.movedFeet = (actor.movedFeet ?? 0) + Math.min(costFeet, remainingMoveFeet(actor));
  actor.movedThisTurn = true;
  clearAttackSequence(actor);
  if (isSlowed(actor) || hasCondition(actor, "staggered")) {
    actor.usedStandard = true;
    actor.moveLockedAfterStandard = true;
  } else if (!actor.usedStandard && actor.movedFeet > speed) {
    actor.usedStandard = true;
    actor.standardSpentByMove = true;
  }
  syncMoveFlag(actor);
}

function resolveHopUp(state: CombatState, actor: Combatant, action: CombatAction, rng: Rng): void {
  if (!hasTerrain(state.map) || action.expectedRevision !== state.map.terrainLayout.revision) {
    throw new Error("Revisão de terreno divergente para salto");
  }
  const edge = action.edgeId ? findEdge(state.map, action.edgeId) : undefined;
  if (!edge || !canPerformHop(state, actor, edge)) throw new Error("Salto curto indisponível");
  const from = { ...actor.position };
  const to = parseCellKey(edge.to, state.map)!;
  const bonus = jumpModifier(actor,{inAntimagic:hasAntimagicSuppressionAt(state,actor)});
  const roll = rollD20(rng);
  const total = roll + bonus;
  const success = total >= HOP_UP_DC;
  // SRD Jump: destreinado aterrissa caído se não superar a CD em 5.
  const prone = (actor.jumpRanks ?? 0) <= 0 && total < HOP_UP_DC + 5;
  spendHopMovement(actor);
  if (success) {
    faceToward(actor, to);
    actor.position = { ...to };
    state.lastMove = { actorId: actor.id, path: [from, { ...to }], tag: "hop-up" };
  }
  if (prone) addCondition(actor, "prone");
  log(state, {
    type: success ? "hop-up" : "hop-up-fail",
    actorId: actor.id,
    dice: [{ sides: 20, value: roll }],
    bonus, dc: HOP_UP_DC, total,
    modifiers: [{ label: "Saltar", value: bonus }],
    ...(success ? { path: [from, { ...to }], tag: "hop-up" } : {}),
    message: `${actor.name} ${success ? `salta para o patamar de ${formatMeters(elevationAt(state.map, to))}` : "não alcança o patamar"} (Saltar ${total} vs CD ${HOP_UP_DC}; custo ${formatMeters(HOP_UP_COST_FEET)})${prone ? " · Caído (destreinado)" : ""}.`,
  });
}

function canPerformJumpDown(state: CombatState, actor: Combatant, edge: NonNullable<ReturnType<typeof findEdge>>): boolean {
  const to = parseCellKey(edge.to, state.map);
  if (!to || !canUseJumpDownEdge(state.map, actor, edge) || !canOccupyAnchor(state, actor, to) ||
      !canAct(actor) || hasCondition(actor, "prone") || hasCondition(actor, "disabled") ||
      hasCondition(actor, "grappled") || hasCondition(actor, "blinded") ||
      isCombatantAirborne(state.map, actor) ||
      (isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0) ||
      effectiveSpeedFeet(actor) < edge.traverseFeet || remainingMoveFeet(actor) < edge.traverseFeet ||
      isDifficultTerrainCell(state, to)) return false;
  // O patamar original e toda a coluna de aterrissagem devem estar livres.
  // Não abre caminho por unidades voadoras ocultas/intermediárias ou obstáculos.
  const fromHeight = elevationAt(state.map, actor.position);
  const toHeight = elevationAt(state.map, to);
  for (let z = toHeight; z <= fromHeight + 1; z++) {
    const occupied = occupiedTerrainKeys(state, actor.id, { moverSize: actor.size, moverElevationFeet: z });
    if (occupied.has(keyOf(to)) || (z >= fromHeight && occupied.has(keyOf(actor.position)))) return false;
  }
  return true;
}

function resolveJumpDown(state: CombatState, actor: Combatant, action: CombatAction, rng: Rng): void {
  if (!hasTerrain(state.map) || action.expectedRevision !== state.map.terrainLayout.revision) {
    throw new Error("Revisão de terreno divergente para descida");
  }
  const edge = action.edgeId ? findEdge(state.map, action.edgeId) : undefined;
  if (!edge || !canPerformJumpDown(state, actor, edge)) throw new Error("Descida por salto indisponível");
  const from = { ...actor.position };
  const to = parseCellKey(edge.to, state.map)!;
  const height = elevationAt(state.map, from) - elevationAt(state.map, to);
  const protectedFall = jumpDownFeatherFall(state, actor, edge);
  const bonus = jumpModifier(actor,{inAntimagic:hasAntimagicSuppressionAt(state,actor)});
  const roll = protectedFall ? undefined : rollD20(rng);
  const total = roll === undefined ? undefined : roll + bonus;
  const success = protectedFall || (total ?? 0) >= JUMP_DOWN_DC;
  const damage = protectedFall ? { nonlethalDice: 0, lethalDice: 0 } : jumpDownDamageDice(height, success);
  spendHopMovement(actor, edge.traverseFeet);
  faceToward(actor, to);
  actor.position = { ...to };
  state.lastMove = { actorId: actor.id, path: [from, { ...to }], tag: "jump-down" };
  // A descida ocorre mesmo quando o teste falha: o teste reduz dano, não
  // altera a intenção de saltar. Queda Suave dá aterrissagem segura.
  let prone = !protectedFall && (actor.jumpRanks ?? 0) <= 0 && (total ?? 0) < JUMP_DOWN_DC + 5;
  log(state, {
    type: success ? "jump-down" : "jump-down-fail",
    actorId: actor.id,
    ...(roll !== undefined ? { dice: [{ sides: 20, value: roll }], bonus, dc: JUMP_DOWN_DC, total,
      modifiers: [{ label: "Saltar", value: bonus }] } : {}),
    path: [from, { ...to }], tag: "jump-down",
    message: `${actor.name} salta voluntariamente de ${formatMeters(height)} (${protectedFall ? "Queda Suave · sem dano" : `Saltar ${total} vs CD ${JUMP_DOWN_DC}`}; custo ${formatMeters(edge.traverseFeet)}).`,
  });
  if (damage.nonlethalDice > 0) {
    const rolled = rollDice(rng, `${damage.nonlethalDice}d6`);
    const result = hurtNonlethal(state, actor, rolled.total, { ignoreDr: true });
    prone = prone || result.dealt > 0;
    log(state, {
      type: "fall", actorId: actor.id, nonlethal: true, dice: diceFromRolls(6, rolled.rolls),
      total: rolled.total, dealt: result.dealt, nonlethalTotal: listedNonlethal(actor),
      message: `${actor.name} sofre ${result.dealt} de dano não letal da descida voluntária${result.immune ? " (imune)" : ""}.`,
    });
  }
  if (damage.lethalDice > 0) {
    const rolled = rollDice(rng, `${damage.lethalDice}d6`);
    const dealt = hurt(state, actor, rolled.total, { ignoreDr: true });
    prone = prone || dealt > 0;
    log(state, {
      type: "fall", actorId: actor.id, dice: diceFromRolls(6, rolled.rolls), total: rolled.total, dealt,
      message: `${actor.name} sofre ${dealt} de dano letal da descida voluntária.`,
    });
  }
  if (prone && !hasCondition(actor, "dead")) {
    addCondition(actor, "prone");
    log(state, { type: "condition", actorId: actor.id, message: `${actor.name} aterrissa Caído.` });
  }
}

function canPerformLongJump(state: CombatState, actor: Combatant, edge: NonNullable<ReturnType<typeof findEdge>>): boolean {
  const lane = longJumpLane(state.map, actor, edge);
  if (!lane || !canAct(actor) || hasCondition(actor, "prone") || hasCondition(actor, "disabled") ||
      hasCondition(actor, "grappled") || hasCondition(actor, "blinded") ||
      isCombatantAirborne(state.map, actor) ||
      (isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0) ||
      effectiveSpeedFeet(actor) < 10 || remainingMoveFeet(actor) < 10 ||
      actor.fiveFootStepUsed || actor.swapSpentMove) return false;
  const height = elevationAt(state.map, lane[0]);
  // O salto não é uma fuga de Teia/efeito dinâmico e não ignora ocupantes aéreos.
  if (state.zones?.some(zone => zone.expiresRound >= state.round && lane.some(p => zone.cells.includes(keyOf(p))))) return false;
  if (lane.slice(1).some(p => !canOccupyAnchor(state, actor, p))) return false;
  for (let z = height; z <= height + 3; z++) {
    const occupied = occupiedTerrainKeys(state, actor.id, { moverSize: actor.size, moverElevationFeet: z });
    if (lane.some(p => occupied.has(keyOf(p)))) return false;
    // Recorte atômico: não oferece salto quando seria necessária uma reação intermediária.
    // O caminho caminhável continua normalmente disponível.
    if (state.combatants.some(enemy => enemy.team !== actor.team && canThreaten(enemy, state) &&
      isCombatantThreatenedBy(state, actor, enemy, effectiveThreatReachFeet(enemy),
        { targetPos: lane[1], targetElevationFeet: z }))) return false;
  }
  return true;
}

function resolveLongJump(state: CombatState, actor: Combatant, action: CombatAction, rng: Rng): void {
  const edge = action.edgeId ? findEdge(state.map, action.edgeId) : undefined;
  if (!hasTerrain(state.map) || action.expectedRevision !== state.map.terrainLayout.revision ||
      !edge || !canPerformLongJump(state, actor, edge)) throw new Error("Salto horizontal indisponível");
  const lane = longJumpLane(state.map, actor, edge)!;
  const dc = longJumpDc(state, actor, edge);
  const bonus = jumpModifier(actor,{inAntimagic:hasAntimagicSuppressionAt(state,actor)}), roll = rollD20(rng), total = roll + bonus;
  const success = total >= dc;
  // A distância possível em falha usa a metade do total sem corrida. A faixa
  // apoiada permite pouso curto, sem simular agarrar borda ou queda em abismo.
  const to = success ? lane[2] : total >= dc / 2 ? lane[1] : lane[0];
  const from = lane[0];
  const path = keyOf(from) === keyOf(to) ? [from] : [from, to];
  const prone = (actor.jumpRanks ?? 0) <= 0 && total < dc + 5;
  spendHopMovement(actor, 10);
  faceToward(actor, lane[2]);
  actor.position = { ...to };
  state.lastMove = { actorId: actor.id, path, tag: "long-jump" };
  if (prone) addCondition(actor, "prone");
  log(state, {
    type: success ? "long-jump" : "long-jump-fail", actorId: actor.id,
    dice: [{ sides: 20, value: roll }], bonus, dc, total,
    modifiers: [{ label: "Saltar", value: bonus }],
    ...(path.length > 1 ? { path, tag: "long-jump" } : {}),
    message: `${actor.name} ${success ? "salta sobre o solo irregular" : path.length > 1 ? "aterrissa no solo irregular" : "não alcança a casa seguinte"} (${dc === 10 ? "com corrida" : "sem corrida"}; Saltar ${total} vs CD ${dc}; custo 3 m)${prone ? " · Caído (destreinado)" : ""}.`,
  });
}

/** Cada segmento termina num patamar real; não há suspensão ou concessão
 * de mãos livres. Reserva apenas a distância de uma ação de movimento. */
function canPerformSupportedClimb(
  state: CombatState, actor: Combatant, edge: NonNullable<ReturnType<typeof findEdge>>, accelerated: boolean,
): boolean {
  const lane = supportedHandholdLane(state.map, actor, edge);
  if (!lane || !canAct(actor) || actor.hp <= 0 || hasCondition(actor, "prone") ||
      hasCondition(actor, "disabled") || hasCondition(actor, "grappled") || hasCondition(actor, "blinded") ||
      isCombatantAirborne(state.map, actor) || actor.fiveFootStepUsed || actor.swapSpentMove ||
      (isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0)) return false;
  const cost = climbMovementCostFeet(edge, actor, accelerated);
  const speed = effectiveSpeedFeet(actor), remaining = remainingMoveFeet(actor), moved = actor.movedFeet ?? 0;
  // Não agrega duas ações de movimento em um único teste.
  const actionRemaining = moved < speed ? speed - moved : remaining;
  if (cost > speed || cost > remaining || cost > actionRemaining) return false;
  if (state.zones?.some(zone => zone.expiresRound >= state.round && lane.some(p => zone.cells.includes(keyOf(p))))) return false;
  if (!canOccupyAnchor(state, actor, lane[1])) return false;
  const fromHeight = elevationAt(state.map, lane[0]), toHeight = elevationAt(state.map, lane[1]);
  for (let z = Math.min(fromHeight, toHeight); z <= Math.max(fromHeight, toHeight); z++) {
    const occupied = occupiedTerrainKeys(state, actor.id, { moverSize: actor.size, moverElevationFeet: z });
    if (lane.some(p => occupied.has(keyOf(p)))) return false;
  }
  return true;
}

function resolveClimb(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
): void {
  if (isCombatantAirborne(state.map, actor)) {
    throw new Error("Não é possível escalar enquanto estiver voando");
  }
  if (!hasTerrain(state.map)) throw new Error("Escalar exige mapa com terrainLayout");
  const layout = state.map.terrainLayout;
  if (!action.edgeId) throw new Error("Aresta de escalada não informada");
  if (action.expectedRevision !== layout.revision) {
    throw new Error("Revisão de terreno divergente");
  }
  const edge = findEdge(state.map, action.edgeId);
  if (!edge || edge.mode !== "climb") throw new Error("Aresta de escalada inválida");
  if (edge.from !== keyOf(actor.position)) throw new Error("Ator não está na origem da aresta");
  if (!canUseClimbEdge(actor, edge)) throw new Error("Ator não pode escalar esta aresta");
  const to = parseCellKey(edge.to, state.map);
  if (!to || !canOccupyAnchor(state, actor, to)) {
    throw new Error("Destino de escalada ocupado ou sem suporte");
  }

  const accelerated = Boolean(action.accelerated);
  const costFeet = climbMovementCostFeet(edge, actor, accelerated);
  if (edge.requiresFreeHands
    ? !canPerformSupportedClimb(state, actor, edge, accelerated)
    : !canAffordClimbMove(actor, costFeet)) {
    throw new Error("Deslocamento insuficiente ou face de escalada indisponível");
  }

  const from = { ...actor.position };
  const fromElev = elevationAt(state.map, from);
  const toElev = elevationAt(state.map, to);
  const baseMod = climbModifier(actor);
  const accelPenalty = accelerated ? -5 : 0;
  const bonus = baseMod + accelPenalty;
  const dc = edge.dc ?? 5;
  const roll = rollD20(rng);
  const total = roll + bonus;
  const modifiers: RollModifier[] = [{ label: "Escalar", value: baseMod }];
  if (accelPenalty) modifiers.push({ label: "acelerada", value: accelPenalty });

  if (edge.requiresFreeHands) spendHopMovement(actor, costFeet);
  else spendClimbMoveAction(actor, costFeet);
  faceToward(actor, to);

  const verb = toElev > fromElev ? "sobe" : toElev < fromElev ? "desce" : "escala";
  const accelLabel = accelerated ? " (acelerada −5)" : "";

  if (total >= dc) {
    actor.position = { ...to };
    state.lastMove = { actorId: actor.id, path: [from, { ...to }], tag: "climb" };
    log(state, {
      type: "climb",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      path: [from, { ...to }],
      tag: "climb",
      modifiers,
      message: `${actor.name} ${verb} com sucesso${accelLabel} (Escalar ${total} vs CD ${dc}, nível ${formatMeters(toElev)}${edge.requiresFreeHands ? `; custo ${formatMeters(costFeet)}` : ""}).`,
    });
    return;
  }

  const margin = dc - total;
  if (margin < 5) {
    log(state, {
      type: "climb-fail",
      actorId: actor.id,
      dice: [{ sides: 20, value: roll }],
      bonus,
      dc,
      total,
      modifiers,
      message: `${actor.name} falha ao escalar${accelLabel} (${total} vs CD ${dc}) e permanece em ${formatMeters(fromElev)}.`,
    });
    return;
  }

  const fall = resolveClimbFall(state.map, edge);
  const fellDown = fall.destination.x !== from.x || fall.destination.y !== from.y;
  if (fellDown) {
    actor.position = { ...fall.destination };
    state.lastMove = { actorId: actor.id, path: [from, { ...fall.destination }], tag: "fall" };
  }
  log(state, {
    type: "climb-fail",
    actorId: actor.id,
    dice: [{ sides: 20, value: roll }],
    bonus,
    dc,
    total,
    ...(fellDown ? { path: [from, { ...fall.destination }], tag: "fall" } : {}),
    modifiers,
    message: fellDown
      ? `${actor.name} falha por 5 ou mais ao escalar${accelLabel} (${total} vs CD ${dc}) e cai de ${formatMeters(fromElev)} para ${formatMeters(toElev)}.`
      : `${actor.name} falha por 5 ou mais ao escalar${accelLabel} (${total} vs CD ${dc}) e escorrega de volta à origem (${formatMeters(fromElev)}).`,
  });

  if (edge.requiresFreeHands && fellDown && jumpDownFeatherFall(state, { ...actor, position: from }, edge)) {
    log(state, { type: "condition", actorId: actor.id, message: `${actor.name} aterrissa sem dano graças a Queda Suave.` });
    return;
  }
  if (fall.diceCount > 0) {
    const solidRedDice = solidFogFallDamageReductionDice(state, actor.position, actor.size, fall.fallHeightFeet);
    const effectiveDiceCount = Math.max(0, fall.diceCount - solidRedDice);
    let rawFall = 0;
    let dice: DieRoll[] = [];
    if (effectiveDiceCount > 0) {
      const rolled = rollDice(rng, `${effectiveDiceCount}d6`);
      dice = diceFromRolls(6, rolled.rolls);
      rawFall = rolled.total;
    } else if (solidRedDice > 0) {
      rollSolidFogFallReduction(rng, 0);
    }
    const blinkHalved = hasActiveBlink(actor, visionMagicSuppressedAt(state, actor));
    const finalFall = blinkHalved ? Math.floor(rawFall / 2) : rawFall;
    const dealt = finalFall > 0 ? hurt(state, actor, finalFall, { ignoreDr: true }) : 0;
    addCondition(actor, "prone");
    log(state, {
      type: "fall",
      actorId: actor.id,
      dice,
      total: finalFall,
      dealt,
      message: `${actor.name} sofre ${dealt} de dano de queda (${effectiveDiceCount}d6 de ${formatMeters(fall.fallHeightFeet)}${solidRedDice > 0 ? `, reduzido em ${solidRedDice}d6 por Névoa Sólida` : ""}${blinkHalved ? ", metade por Piscar" : ""}) e cai no chão.`,
    });
  }
}

export type { FlightSquarePreview, MoveAooTrigger, MoveRouteOption, MoveSquarePreview };
export { remainingFlyFeet, flightMoveActionRemainingFeet };

function movementThreatsFor(state: CombatState, actor: Combatant): MovementThreatSpec[] {
  const specs: MovementThreatSpec[] = [];
  for (const enemy of state.combatants) {
    if (enemy.team === actor.team) continue;
    if (!canThreaten(enemy, state)) continue;
    specs.push({
      id: enemy.id,
      name: enemy.name,
      position: enemy.position,
      elevationFeet: combatantElevationFeet(state.map, enemy),
      size: enemy.size,
      reachFeet: effectiveThreatReachFeet(enemy),
      canReact: canMakeAoo(enemy, state) && !alreadyTookMovementAoo(enemy, actor.id),
      springExempt: enemy.id === actor.springTargetId,
    });
  }
  return specs;
}

/** Preview autoritativo 3D de voo compartilhado entre HUD, Arena, Mesa e IA. */
export function previewFlightTo(
  state: CombatState,
  actorId: string,
  destination: Position3D,
): FlightSquarePreview | null {
  const actor = overlayActor(state, actorId);
  if (!actor) return null;
  const threats = movementThreatsFor(state, actor);
  return buildFlightSquarePreview(state, actor, destination, threats, flightHooks());
}

/** Mapa de células alcançáveis em voo na camada `targetElevationFeet` (compartilhado entre HUD e IA). */
export function getFlightLayerRoutes(
  state: CombatState,
  actorId: string,
  targetElevationFeet: number,
): Map<string, ValidatedFlightPath> {
  const actor = overlayActor(state, actorId);
  if (!actor) return new Map();
  return getFlightReachableLayer(state, actor, targetElevationFeet, flightHooks());
}

function reachableMoves(
  state: CombatState,
  actor: Combatant,
  maxFeet: number,
  startingDiagonals = actor.diagonalsMoved ?? 0,
  opts: { avoidAoo?: boolean; firstStepSafe?: boolean } = {},
): CombatAction[] {
  const actions: CombatAction[] = [];
  const threats = opts.avoidAoo === false ? [] : movementThreatsFor(state, actor);
  const routes = computeReachableMoveRoutes(state, actor, maxFeet, threats, {
    startingDiagonals,
    avoidAoo: opts.avoidAoo !== false,
    firstStepSafe: opts.firstStepSafe,
  });
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      if (x === actor.position.x && y === actor.position.y) continue;
      const dest = { x, y };
      const pair = routes.get(keyOf(dest));
      if (pair) {
        actions.push({ type: "move", actorId: actor.id, path: pair.safe, destination: dest });
      }
    }
  }
  return actions;
}

export interface MoveRouteIndex {
  actorId: string;
  routes: Map<string, CellRoutePair>;
  threats: MovementThreatSpec[];
}

export function getMoveRouteIndex(
  state: CombatState,
  actorId: string,
  opts: { avoidAoo?: boolean } = {},
): MoveRouteIndex | null {
  const actor = overlayActor(state, actorId);
  if (!actor) return null;
  if (hasCondition(actor, "prone") || hasCondition(actor, "disabled") || actor.usedFullRound) {
    return null;
  }
  if (isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0) return null;
  const remaining = remainingMoveFeet(actor);
  if (remaining < 5) return null;
  const avoidAoo = opts.avoidAoo !== false;
  const threats = avoidAoo ? movementThreatsFor(state, actor) : [];
  const routes = computeReachableMoveRoutes(
    state,
    actor,
    Math.min(remaining, actor.speed),
    threats,
    { startingDiagonals: actor.diagonalsMoved ?? 0, avoidAoo },
  );
  return { actorId: actor.id, routes, threats };
}

export function previewMoveTo(
  state: CombatState,
  actorId: string,
  destination: Position,
  opts: {
    mode?: "move" | "step";
    preferDirect?: boolean;
    routeIndex?: MoveRouteIndex | null;
    legal?: CombatAction[];
  } = {},
): MoveSquarePreview | null {
  const actor = overlayActor(state, actorId);
  if (!actor) return null;
  const mode = opts.mode ?? "move";
  if (mode === "step") {
    const legal = opts.legal ?? getLegalActions(state, actor.id);
    const step = legal.find(
      (a) =>
        a.type === "five-foot-step" &&
        a.destination?.x === destination.x &&
        a.destination?.y === destination.y &&
        a.path &&
        a.path.length === 2,
    );
    if (!step?.path) return null;
    const option = buildMoveRouteOption(state, actor, step.path, [], "step");
    return {
      mode: "step",
      destination: { ...destination },
      active: option,
      safe: option,
      directAlternative: null,
      usingDirect: false,
    };
  }

  const index = opts.routeIndex !== undefined ? opts.routeIndex : getMoveRouteIndex(state, actor.id);
  if (!index || index.actorId !== actor.id) return null;
  const pair = index.routes.get(keyOf(destination));
  if (!pair) return null;

  const safe = buildMoveRouteOption(state, actor, pair.safe, index.threats, "move");
  const direct = buildMoveRouteOption(state, actor, pair.direct, index.threats, "move");
  const hasDirectShortcut =
    direct.distanceFeet < safe.distanceFeet && direct.aooCount > safe.aooCount;
  const directAlternative = hasDirectShortcut ? direct : null;
  const usingDirect = Boolean(opts.preferDirect && directAlternative);
  const active = usingDirect && directAlternative ? directAlternative : safe;

  return {
    mode: "move",
    destination: { ...destination },
    active,
    safe,
    directAlternative,
    usingDirect,
  };
}

function refreshShield(actor: Combatant): void {
  const worn = actor.weaponTwoHanded ? 0 : (actor.wornShieldBonus ?? 0);
  actor.shieldBonus = Math.max(worn, actor.spellShieldBonus ?? 0);
}

type SwapTarget = {
  source: "spare" | "ground";
  ready: boolean;
  index: number;
};

export type SwapCost = {
  allowed: boolean;
  moves: number;
  provokes: boolean;
  spendsTurn: boolean;
  stillAttacks: boolean;
};

function findSwapTarget(actor: Combatant, itemId: string | undefined, map?: ArenaMap): SwapTarget | null {
  // Pilot has a fixed, versioned hand/weapon fit. Legacy swap replaces attacks[0]
  // and does not reconcile the snapshot or occupied natural slots; fail closed.
  const activeEqState = getWildShapeEquipmentState(actor);
  if (!itemId || activeEqState?.polymorphCaveTrollFit || activeEqState?.polymorphTrollGearMask) return null;
  if(actor.activeTransformation&&(actor.weaponThrownEmptyHand||actor.weaponDancingEmptyHand||actor.weaponInFlight||(actor.droppedWeapons??[]).some(w=>w.attack.equipmentWeaponV12)))return null;
  const spare = actor.spareWeapons ?? [];
  const spareIndex = spare.findIndex((weapon) => weapon.itemId === itemId);
  if (spareIndex >= 0) {
    return { source: "spare", ready: spare[spareIndex]!.ready !== false, index: spareIndex };
  }
  const dropped = actor.droppedWeapons ?? [];
  const dropIndex = dropped.findIndex(
    (weapon) =>
      weapon.itemId === itemId &&
      (map
        ? terrainDistanceFeet(map, actor.position, actor.size, weapon.position, "medium") <= 5
        : distanceFeet(actor.position, weapon.position) <= 5),
  );
  if (dropIndex >= 0) return { source: "ground", ready: false, index: dropIndex };
  return null;
}

function swapMoveOpen(actor: Combatant): boolean {
  return (
    (!actor.usedMove || actor.fiveFootStepUsed) &&
    !actor.usedFullRound &&
    (actor.movedFeet ?? 0) === 0 &&
    !actor.movedThisTurn &&
    !actor.swapSpentMove
  );
}

function canPaySwapMoves(actor: Combatant, moves: number): boolean {
  if (actor.usedFullRound) return false;
  if (moves <= 0) return true;
  if (moves === 1) return swapMoveOpen(actor) || !actor.usedStandard;
  return swapMoveOpen(actor) && !actor.usedStandard;
}

export function swapCost(actor: Combatant, itemId: string | undefined, drop = false, map?: ArenaMap): SwapCost {
  const target = findSwapTarget(actor, itemId, map);
  const denied = { allowed: false, moves: 0, provokes: false, spendsTurn: false, stillAttacks: false };
  if (!target) return denied;

  let moves = 0;
  let provokes = false;
  if (!drop && !actor.weaponThrownEmptyHand && !actor.weaponDancingEmptyHand) {
    moves += 1;
    provokes = true;
  }

  const walked = (actor.movedFeet ?? 0) > 0 || Boolean(actor.movedThisTurn);
  const quick = hasFeat(actor, "quick-draw");
  if (target.source === "ground" || !target.ready) {
    moves += 1;
    provokes = true;
  } else if (!quick && !(effectiveBab(actor) >= 1 && walked && !actor.drewWeapon)) {
    moves += 1;
  }

  const allowed = canPaySwapMoves(actor, moves);
  const stillAttacks =
    allowed &&
    !actor.usedStandard &&
    (moves === 0 || (moves === 1 && swapMoveOpen(actor)));
  return { allowed, moves, provokes, spendsTurn: allowed && !stillAttacks, stillAttacks };
}

function paySwapCost(actor: Combatant, cost: SwapCost, drewFreeAfterMove: boolean): void {
  if (drewFreeAfterMove) actor.drewWeapon = true;
  if (cost.moves <= 0) return;
  if (cost.moves === 1 && swapMoveOpen(actor)) {
    actor.swapSpentMove = true;
    actor.usedMove = true;
    return;
  }
  if (cost.moves === 1) {
    actor.usedStandard = true;
    return;
  }
  actor.swapSpentMove = true;
  actor.usedMove = true;
  actor.usedStandard = true;
}

function swapWeapon(state: CombatState, actor: Combatant, itemId: string | undefined, drop: boolean): void {
  const target = findSwapTarget(actor, itemId, state.map);
  if (!target || !itemId) throw new Error("Arma inválida");
  const current = {
    itemId: actor.weaponItemId ?? actor.attacks[0]?.id ?? "",
    attack: actor.attacks[0]!,
    twoHanded: actor.weaponTwoHanded ?? false,
  };
  const emptyHand=(actor.weaponThrownEmptyHand||actor.weaponDancingEmptyHand)&&actor.weaponItemId==="unarmed-strike";
  let nextWeapon: { itemId: string; attack: AttackProfile; twoHanded: boolean };
  if (target.source === "spare") {
    const spare = actor.spareWeapons ?? [];
    nextWeapon = spare[target.index]!;
    const rest = [...spare.slice(0, target.index), ...spare.slice(target.index + 1)];
    if (drop) {
      actor.spareWeapons = rest;
      actor.droppedWeapons = [
        ...(actor.droppedWeapons ?? []),
        ...(emptyHand?[]:[{ ...current, position: { ...actor.position } }]),
      ];
    } else {
      actor.spareWeapons = [...rest, ...(emptyHand?[]:[{ ...current, ready: true }])];
    }
  } else {
    const dropped = actor.droppedWeapons ?? [];
    nextWeapon = dropped[target.index]!;
    const rest = [...dropped.slice(0, target.index), ...dropped.slice(target.index + 1)];
    if (drop) {
      actor.droppedWeapons = [...rest, ...(emptyHand?[]:[{ ...current, position: { ...actor.position } }])];
    } else {
      actor.droppedWeapons = rest;
      actor.spareWeapons = [...(actor.spareWeapons ?? []), ...(emptyHand?[]:[{ ...current, ready: true }])];
    }
  }
  actor.attacks = [nextWeapon.attack, ...actor.attacks.slice(1)];
  actor.weaponItemId = nextWeapon.itemId;
  delete actor.weaponThrownEmptyHand;
  delete actor.weaponDancingEmptyHand;
  actor.weaponTwoHanded = nextWeapon.twoHanded;
  refreshShield(actor);
  const release = drop ? "larga" : "guarda";
  const acquire = target.source === "ground" ? "pega" : "saca";
  log(state, {
    type: "swap",
    actorId: actor.id,
    message: emptyHand?`${actor.name} ${acquire} ${nextWeapon.attack.name} com a mão livre.`:`${actor.name} ${release} ${current.attack.name} e ${acquire} ${nextWeapon.attack.name}.`,
  });
}

function resolvePracticeThrow(state:CombatState,actor:Combatant,action:CombatAction,rng:Rng):void{
  const available=availableThrow(state,actor),target=state.combatants.find(c=>c.id===action.targetId);
  if(!available||available.cert.instanceId!==action.itemId||available.attack.id!==action.attackId||!canTargetSingleConditionSpell(state,actor,target)||!target||
    combatDistanceFeet(state,actor,target)>5*available.cert.increment||!hasCombatantLineOfSight(state,actor,target)||!hasCombatantLineOfEffect(state,actor,target))
    throw new Error("Arremesso indisponível.");
  const original=available.attack,landing={...target.position};
  const rangedAttack:AttackProfile={...original,kind:"ranged",name:original.name+" (arremesso)",rangeIncrement:available.cert.increment,reachFeet:5,finesse:false};
  resolveAttack(state,actor,target,rangedAttack,rng,{skipProvoke:true,forbidExtraAttacks:true,physicalThrowIncrement:available.cert.increment});
  dropOrLaunch(state,actor,original,available.cert,landing);
  refreshShield(actor);
  clearAttackSequence(actor);
  spendStandardAction(actor);
  log(state,{type:"swap",actorId:actor.id,tag:"equipment-v12-throw",message:available.cert.returning?"Arma arremessada: retorna antes do próximo turno.":"Arma arremessada: está no chão junto ao alvo."});
}

function resolveSwap(state: CombatState, actor: Combatant, action: CombatAction): void {
  const drop = Boolean(action.drop);
  const cost = swapCost(actor, action.itemId, drop, state.map);
  if (!cost.allowed) throw new Error("Arma inválida");
  const target = findSwapTarget(actor, action.itemId, state.map);
  const walked = (actor.movedFeet ?? 0) > 0 || Boolean(actor.movedThisTurn);
  const drewFreeAfterMove =
    Boolean(target?.ready) &&
    effectiveBab(actor) >= 1 &&
    walked &&
    !actor.drewWeapon &&
    !hasFeat(actor, "quick-draw") &&
    cost.moves === (drop ? 0 : 1);
  swapWeapon(state, actor, action.itemId, drop);
  reconcileWeaponAlignmentInCombat(state);
  paySwapCost(actor, cost, drewFreeAfterMove);
  if (actor.attackSequence) {
    const newPrimary = actor.attacks[0];
    if (
      cost.moves > 0 ||
      !newPrimary ||
      actor.attackSequence.source === "natural-multiattack" ||
      (actor.attackSequence.style === "rapid-shot" && !isRangedAttack(newPrimary)) ||
      (isTacticsV2(state) && newPrimary.kind === "natural")
    ) {
      clearAttackSequence(actor);
    } else {
      actor.attackSequence = {
        ...actor.attackSequence,
        attackId: newPrimary.id,
        slots: actor.attackSequence.slots.map((slot, idx) =>
          idx >= actor.attackSequence!.cursor ? { ...slot, attackId: newPrimary.id } : slot,
        ),
      };
    }
  }
}

function holyWaterHits(target: Combatant): boolean {
  if (target.undead) return true;
  const type = (target.creatureType ?? "").toLowerCase();
  return type.includes("outsider") && type.includes("evil");
}

function findConsumableForAction(
  actor: Combatant,
  action: CombatAction,
): { instance?: CombatConsumable; legacyIndex?: number; resolved: CombatConsumable } | null {
  const instances = actor.consumableInstances ?? [];
  if (action.consumableInstanceId !== undefined) {
    const inst = exactCombatConsumable(instances, action.consumableInstanceId, action.itemId);
    return inst ? { instance: inst, resolved: inst } : null;
  }
  if (action.itemId) {
    const matching = instances.filter((c) => c.itemId === action.itemId);
    // A represented inventory item is not a second legacy copy. Fail closed
    // on depleted/corrupt snapshots, or when the caller omitted its identity.
    if (matching.length) {
      const inst = matching.find(c => c.instanceId === undefined && c.charges > 0);
      return inst ? { instance: inst, resolved: inst } : null;
    }
    const bag = actor.consumables ?? [];
    const idx = bag.indexOf(action.itemId);
    if (idx >= 0) {
      const resolved = resolveCombatConsumableFromLegacyId(action.itemId);
      if (resolved) return { legacyIndex: idx, resolved };
    }
  }
  return null;
}

function spendValidatedConsumable(
  actor: Combatant,
  found: { instance?: CombatConsumable; legacyIndex?: number; resolved: CombatConsumable },
): void {
  if (found.instance) {
    found.instance.charges = Math.max(0, found.instance.charges - 1);
    actor.usedItemInstances = [
      ...(actor.usedItemInstances ?? []),
      {
        ...(found.instance.instanceId ? { instanceId: found.instance.instanceId } : {}),
        itemId: found.instance.itemId,
        chargesSpent: 1,
      },
    ];
    if (found.instance.charges <= 0) {
      // Sincroniza lista legada caso o mesmo itemId exista em consumables.
      const legacyIdx = (actor.consumables ?? []).indexOf(found.instance.itemId);
      if (legacyIdx >= 0) {
        actor.consumables = [
          ...(actor.consumables ?? []).slice(0, legacyIdx),
          ...(actor.consumables ?? []).slice(legacyIdx + 1),
        ];
      }
      actor.usedItems = [...(actor.usedItems ?? []), found.instance.itemId];
    }
    return;
  }
  if (found.legacyIndex !== undefined) {
    const bag = actor.consumables ?? [];
    const itemId = bag[found.legacyIndex]!;
    actor.consumables = [...bag.slice(0, found.legacyIndex), ...bag.slice(found.legacyIndex + 1)];
    actor.usedItems = [...(actor.usedItems ?? []), itemId];
  }
}

function resolveItem(state: CombatState, actor: Combatant, action: CombatAction, rng: Rng, privateEnlargedRangeFeet?: number): void {
  const found = findConsumableForAction(actor, action);
  if (!found) throw new Error("Item inválido");
  const item = found.resolved;

  // 1. Poções, pergaminhos e varinhas ligadas a uma magia executável: validar alvo/alcance ANTES de gastar carga!
  if (item.kind === "potion" || item.kind === "scroll" || item.kind === "wand") {
    if (!item.spellId) throw new Error("Consumível mágico sem efeito executável");
    const spell = getSpell(item.spellId);
    if(isInstantDeathSpellId(spell.id)||isSelfUtilitySpellId(spell.id)||spell.id==="touch-of-idiocy"||spell.id==="enervation")throw Error("Esta magia por item aguarda homologação.");
    if(isSingleConditionSpellId(spell.id)&&!canTargetSingleConditionSpell(state,actor,state.combatants.find(c=>c.id===action.targetId)))
      throw Error("Ação ilegal para o estado atual ou bloqueada pelas regras de visão/terreno.");
    if (item.kind === "potion") {
      const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
      if (target.id !== actor.id) {
        if (target.team !== actor.team || hasCondition(target, "dead") || target.hp <= -10) {
          throw new Error("Alvo inválido");
        }
        if (combatDistanceFeet(state, actor, target) > 5) {
          throw new Error("Alvo fora de alcance");
        }
      }
      if (target.id !== actor.id && isUndeadCombatant(target)) breakHideWardForActor(state, actor);
      spendValidatedConsumable(actor, found);
      log(state, {
        type: "use-item",
        actorId: actor.id,
        targetId: target.id,
        message: `${actor.name} usa ${item.namePt}.`,
      });
      resolveSpellEffect(state, actor, spell, { ...action, spellId: spell.id, targetId: target.id }, rng, item.casterLevel ?? 1);
      checkEnd(state);
      return;
    }

    // Pergaminho ou Varinha: valida alvo, alcance e linha de visão ANTES de gastar carga!
    if (spell.target === "self") {
      spendValidatedConsumable(actor, found);
      log(state, {
        type: "use-item",
        actorId: actor.id,
        targetId: actor.id,
        message: `${actor.name} ativa ${item.namePt} (${spell.name}).`,
      });
      resolveSpellEffect(state, actor, spell, { ...action, spellId: spell.id, targetId: actor.id }, rng, item.casterLevel ?? 1);
      checkEnd(state);
      return;
    }

    const itemRangeFeet = privateEnlargedRangeFeet ?? effectiveSpellRangeFeet(spell, item.casterLevel ?? 1);
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    const itemEffect = getSpellEffect(spell.id);
    const allowOffensiveUndeadCure =
      itemEffect?.kind === "cure" && target.team !== actor.team && isUndeadCombatant(target);
    const allowFriendlyUndeadInflict =
      itemEffect?.kind === "ray-or-touch" &&
      Boolean(itemEffect.negativeEnergy) &&
      target.team === actor.team &&
      isUndeadCombatant(target);
    if (spell.target === "ally" && !allowOffensiveUndeadCure) {
      if (target.team !== actor.team || hasCondition(target, "dead") || target.hp <= -10) {
        throw new Error("Alvo inválido");
      }
    } else if (allowFriendlyUndeadInflict) {
      if (hasCondition(target, "dead") || target.hp <= -10) {
        throw new Error("Alvo inválido");
      }
    } else if (!isTargetableEnemy(target) || target.team === actor.team) {
      throw new Error("Alvo inválido");
    }
    const itemEligErr = spellTargetEligibilityError(actor, target, spell, item.casterLevel ?? 1);
    if (itemEligErr) throw new Error(itemEligErr);
    if (combatDistanceFeet(state, actor, target) > itemRangeFeet) {
      throw new Error("Alvo fora de alcance");
    }
    if (!hasCombatantLineOfSight(state, actor, target) || !hasCombatantLineOfEffect(state, actor, target)) {
      throw new Error("Sem linha de visão para o alvo");
    }

    if (target.team !== actor.team || (spell.rangeSpec?.kind === "touch" && isUndeadCombatant(target))) {
      breakHideWardForActor(state, actor);
    }
    spendValidatedConsumable(actor, found);
    log(state, {
      type: "use-item",
      actorId: actor.id,
      targetId: target.id,
      message: `${actor.name} ativa ${item.namePt} (${spell.name}).`,
    });
    resolveSpellEffect(state, actor, spell, { ...action, spellId: spell.id, targetId: target.id }, rng, item.casterLevel ?? 1);
    checkEnd(state);
    return;
  }

  // 2. Alquímicos de arremesso (Água benta / Fogo alquímico): validar alvo ANTES de gastar!
  const itemId = item.itemId;
  const target = state.combatants.find((combatant) => combatant.id === action.targetId);
  if (!target || !isTargetableEnemy(target)) throw new Error("Alvo inválido");
  if (combatDistanceFeet(state, actor, target) > 50) throw new Error("Alvo fora de alcance");
  if (!hasCombatantLineOfSight(state, actor, target) || !hasCombatantLineOfEffect(state, actor, target)) {
    throw new Error("Sem linha de visão para o alvo");
  }
  spendValidatedConsumable(actor, found);
  faceToward(actor, target.position);
  const attack: AttackProfile = {
    id: itemId,
    name: itemId === "holy-water" ? "Água benta" : "Fogo alquímico",
    kind: "ranged-touch",
    damage: itemId === "holy-water" ? "2d4" : "1d6",
    damageType: itemId === "holy-water" ? "piercing" : "fire",
    critRange: 20,
    critMultiplier: 2,
    rangeIncrement: 10,
    reachFeet: 5,
    attackBonus: effectiveBab(actor) + abilityModifier(abilityScore(actor, "dex")) + SIZE_ATTACK_MOD[actor.size],
    damageBonus: 0,
  };
  const intoMelee = engagedInMelee(state, actor, target) && !hasFeat(actor, "precise-shot") ? -4 : 0;
  const d20 = rollD20(rng);
  const total = d20 + attack.attackBonus + intoMelee;
  const rawAlchCover = combatCoverBonus(state, actor, target, { melee: false });
  const ignoreAlchCover = hasFeat(actor, "improved-precise-shot") && rawAlchCover < 99;
  const appliedAlchCover = rawAlchCover >= 99 || ignoreAlchCover ? 0 : rawAlchCover;
  const ac = combatantAc(target, actor, "touch", appliedAlchCover, { state, attackRange: "ranged" });
  const hits = d20 !== 1 && (d20 === 20 || total >= ac);
  log(state, {
    type: hits ? "hit" : "miss",
    actorId: actor.id,
    targetId: target.id,
    attackKind: "ranged-touch",
    dice: [{ sides: 20, value: d20 }],
    bonus: attack.attackBonus + intoMelee,
    dc: ac,
    total,
    cover: appliedAlchCover,
    modifiers: intoMelee ? [{ label: "corpo a corpo", value: intoMelee }] : undefined,
    message: `${actor.name} arremessa ${attack.name} em ${target.name}: ${total} contra CA ${ac}${
      appliedAlchCover > 0 ? ` (cobertura +${appliedAlchCover})` : ""
    }${intoMelee ? " (corpo a corpo −4)" : ""} → ${hits ? "acerto" : "erro"}.`,
  });
  if (!hits) return;
  if (itemId === "holy-water") {
    if (!holyWaterHits(target)) {
      log(state, {
        type: "miss",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} não é afetado pela água benta.`,
      });
      return;
    }
    const rolled = rollDice(rng, "2d4");
    const dice = diceFromRolls(4, rolled.rolls);
    const dealt = hurt(state, target, rolled.total, { damageType: "force", ignoreDr: true });
    log(state, {
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      dice,
      dealt,
      message: damageText({ name: target.name, amount: dealt, hp: listedHp(target) }),
    });
    return;
  }
  const rolled = rollDice(rng, "1d6");
  const dice = diceFromRolls(6, rolled.rolls);
  const dealt = hurt(state, target, rolled.total, { damageType: "fire", ignoreDr: true });
  target.burning = 1;
  log(state, {
    type: "damage",
    actorId: actor.id,
    targetId: target.id,
    dice,
    dealt,
    message: damageText({ name: target.name, amount: dealt, hp: listedHp(target) }),
  });
}

function resolveMonsterAbility(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
): void {
  const spec = (actor.abilitiesSpec ?? []).find((s) => s.id === action.abilityId);
  if (!spec || spec.trigger !== "active") throw new Error("Habilidade de monstro inválida");
  if (!isAbilityReady(state, actor, spec)) throw new Error("Habilidade em recarga ou sem usos");
  const rulesVersion = effectiveRulesVersion(state);

  if (spec.effect.kind === "breath-weapon") {
    const focus = state.combatants.find((c) => c.id === action.targetId);
    if (!focus) throw new Error("Alvo inválido para sopro");
    faceToward(actor, focus.position);
    markAbilityUsed(state, actor, spec);
    const { enemies, allies } = estimateBreathVictims(state, actor, spec, focus.position);
    const victims = [...enemies, ...allies];
    log(state, {
      type: "monster-ability",
      actorId: actor.id,
      sourceAbilityId: spec.id,
      message: `${actor.name} dispara ${spec.name}!`,
    });

    const saveType = spec.effect.save ?? "ref";
    const dc = spec.effect.saveDc ?? 15;
    let baseDice: DieRoll[] = [];
    let baseDamage = 0;
    if (spec.effect.damage) {
      const parsed = parseDice(spec.effect.damage);
      const rolled = rollDice(rng, spec.effect.damage);
      baseDice = diceFromRolls(parsed.sides, rolled.rolls);
      baseDamage = Math.max(1, rolled.total);
    }

    const breathGroupId = `breath:${spec.id}:r${state.round}:${state.log.length}`;
    for (const victim of victims) {
      if (
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, victim)
      ) {
        const saveCtx: SaveContext = {
          source: "ability",
          sourceLabel: `${actor.name} · ${spec.name}`,
          halfOnSave: spec.effect.onSave === "half",
          evasionEligible: saveType === "ref" && spec.effect.onSave === "half",
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
        };
        const bd = effectiveSaveBreakdown(victim, saveType, saveCtx);
        const banner = saveBannerText(saveType, spec.name, "ability");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId: breathGroupId,
          kind: "save",
          subkind: saveType,
          actor: victim,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType,
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spec.id,
          title: banner.title,
          narrative: `${actor.name} disparou ${spec.name}! ${banner.narrative}`,
          tooltip: banner.tooltip,
          nowMs: activeActionOptions?.nowMs,
          continuation: {
            kind: "monster-breath-save",
            casterId: actor.id,
            targetId: victim.id,
            abilityId: spec.id,
            abilityName: spec.name,
            saveType,
            dc,
            onSave: spec.effect.onSave === "negates" ? "negates" : "half",
            damageType: spec.effect.damageType,
            baseDice: baseDice.map((d) => ({ ...d })),
            baseDamage,
            onFailCondition: spec.effect.onFail?.condition,
            onFailDurationDice: spec.effect.onFail?.durationDice,
            rulesVersion,
          },
        });
        continue;
      }
      const res = resolveSavingThrow(
        rng,
        victim,
        saveType,
        dc,
        {
          source: "ability",
          sourceLabel: `${actor.name} · ${spec.name}`,
          halfOnSave: spec.effect.onSave === "half",
          evasionEligible: saveType === "ref" && spec.effect.onSave === "half",
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
        },
        { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
      );
      log(state, {
        type: "save",
        actorId: actor.id,
        targetId: victim.id,
        sourceAbilityId: spec.id,
        saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        message: res.passed
          ? `${victim.name} resiste a ${spec.name} (${SAVE_LABEL[saveType]} ${res.total} vs CD ${dc}).`
          : `${victim.name} falha contra ${spec.name} (${SAVE_LABEL[saveType]} ${res.total} vs CD ${dc}).`,
      });

      if (baseDamage > 0) {
        let dmg = baseDamage;
        let evasionNote = "";
        if (saveType === "ref" && spec.effect.onSave === "half") {
          const ev = applyReflexDamageWithEvasion(baseDamage, res.passed, victim, true);
          dmg = ev.damage;
          if (ev.evasionApplied === "evasion") evasionNote = " (Evasão)";
          else if (ev.evasionApplied === "improved-evasion") evasionNote = " (Evasão Aprimorada)";
        } else if (res.passed) {
          dmg = spec.effect.onSave === "negates" ? 0 : Math.floor(baseDamage / 2);
        }
        const dealt = dmg > 0 ? hurt(state, victim, dmg, spec.effect.damageType) : 0;
        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: victim.id,
          sourceAbilityId: spec.id,
          dice: baseDice.map((d) => ({ ...d })),
          bonus: dmg - sumDice(baseDice),
          total: dmg,
          dealt,
          message:
            dmg === 0 && evasionNote
              ? `${victim.name} esquiva totalmente de ${spec.name}${evasionNote} (0 de dano).`
              : `${damageText({ name: victim.name, amount: dealt, source: spec.name.toLowerCase(), hp: listedHp(victim) })}${evasionNote}`,
        });
      }

      if (!res.passed && spec.effect.onFail?.condition && !hasCondition(victim, "dead")) {
        const cond = spec.effect.onFail.condition;
        const dur = spec.effect.onFail.durationDice
          ? Math.max(1, rollDice(rng, spec.effect.onFail.durationDice).total)
          : null;
        applyActiveEffect(victim, {
          id: `eff-${spec.id}-${victim.id}-${state.round}-${state.log.length}`,
          effectSpecId: spec.id,
          rulesVersion,
          sourceActorId: actor.id,
          appliedRound: state.round,
          durationRounds: dur,
          remainingRounds: dur,
          conditions: [cond],
          dc,
          label: spec.name,
        });
        log(state, {
          type: "condition",
          actorId: actor.id,
          targetId: victim.id,
          sourceAbilityId: spec.id,
          tag: cond,
          message: `${victim.name} sofre ${cond === "petrified" ? "petrificação" : cond} por ${spec.name}!`,
        });
      }
    }
    checkEnd(state);
    return;
  }

  if (spec.effect.kind === "web") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target || !isTargetableEnemy(target)) throw new Error("Alvo inválido para teia");
    faceToward(actor, target.position);
    markAbilityUsed(state, actor, spec);
    const dexMod = abilityModifier(abilityScore(actor, "dex"));
    const attackBonus = effectiveBab(actor) + dexMod + SIZE_ATTACK_MOD[actor.size] + activeEffectAttackBonus(actor);
    const d20 = rollD20(rng);
    const total = d20 + attackBonus;
    const rawWebCover = combatCoverBonus(state, actor, target, { melee: false });
    const ignoreWebCover = hasFeat(actor, "improved-precise-shot") && rawWebCover < 99;
    const appliedWebCover = rawWebCover >= 99 || ignoreWebCover ? 0 : rawWebCover;
    const ac = combatantAc(target, actor, "touch", appliedWebCover, { state, attackRange: "ranged" });
    const hits = d20 !== 1 && (d20 === 20 || total >= ac);
    log(state, {
      type: hits ? "hit" : "miss",
      actorId: actor.id,
      targetId: target.id,
      sourceAbilityId: spec.id,
      attackKind: "ranged-touch",
      dice: [{ sides: 20, value: d20 }],
      bonus: attackBonus,
      dc: ac,
      total,
      cover: appliedWebCover,
      message: `${actor.name} lança ${spec.name} em ${target.name}: ${total} vs CA toque ${ac}${appliedWebCover > 0 ? ` (cobertura +${appliedWebCover})` : ""} → ${hits ? "acerto" : "erro"}.`,
    });
    if (hits) {
      const escapeDc = spec.effect.entangleEscapeDc ?? spec.effect.escapeDc ?? 13;
      const dur = spec.effect.durationRounds ?? 5;
      applyActiveEffect(target, {
        id: `eff-${spec.id}-${target.id}-${state.round}-${state.log.length}`,
        effectSpecId: spec.id,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        durationRounds: dur,
        remainingRounds: dur,
        conditions: ["entangled"],
        dc: escapeDc,
        escapeDc,
        label: spec.name,
      });
      log(state, {
        type: "condition",
        actorId: actor.id,
        targetId: target.id,
        sourceAbilityId: spec.id,
        tag: "entangled",
        dc: escapeDc,
        message: `${target.name} fica enredado pela ${spec.name} de ${actor.name} (CD ${escapeDc}).`,
      });
    }
    return;
  }

  if (spec.effect.kind === "gaze") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target || !isTargetableEnemy(target)) throw new Error("Alvo inválido para olhar");
    faceToward(actor, target.position);
    markAbilityUsed(state, actor, spec);
    const saveType = spec.effect.save ?? "fort";
    const dc = spec.effect.saveDc ?? 13;
    const cond = spec.effect.onFail?.condition ?? "petrified";
    const gazeCtx: SaveContext = {
      source: "ability",
      sourceLabel: `${actor.name} · ${spec.name}`,
      immuneCreatureTypes: spec.effect.onFail?.immuneCreatureTypes ?? ["construct", "undead"],
      magicCircleEvilBonus: magicCircleEvilBonus(state, target, actor),
    };
    const gazeImm = immunityReasonForSave(target, gazeCtx);
    if (
      !gazeImm &&
      state.interactiveRolls?.enabled &&
      shouldPromptInteractiveRollForCombatant(state, target)
    ) {
      const bd = effectiveSaveBreakdown(target, saveType, gazeCtx);
      const banner = saveBannerText(saveType, spec.name, "ability");
      enqueuePendingRoll(state.interactiveRolls, {
        kind: "save",
        subkind: saveType,
        actor: target,
        dieSides: 20,
        bonus: bd.total,
        modifiers: bd.modifiers,
        dc,
        saveType,
        sourceActorId: actor.id,
        sourceActorName: actor.name,
        sourceRef: spec.id,
        title: banner.title,
        narrative: `${actor.name} fita ${target.name} com ${spec.name}! ${banner.narrative}`,
        tooltip: banner.tooltip,
        nowMs: activeActionOptions?.nowMs,
        continuation: {
          kind: "monster-gaze-save",
          casterId: actor.id,
          targetId: target.id,
          abilityId: spec.id,
          abilityName: spec.name,
          saveType,
          dc,
          condition: cond,
          immuneCreatureTypes: spec.effect.onFail?.immuneCreatureTypes ?? ["construct", "undead"],
          rulesVersion,
        },
      });
      return;
    }
    const res = resolveSavingThrow(
      rng,
      target,
      saveType,
      dc,
      gazeCtx,
      { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
    );
    log(state, {
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      sourceAbilityId: spec.id,
      saveType,
      dice: res.outcome.dice,
      bonus: res.bonus,
      dc,
      total: res.total,
      modifiers: res.modifiers,
      natural: res.natural,
      check: res.outcome,
      message: res.immune
        ? `${target.name} é imune ao ${spec.name} de ${actor.name}.`
        : res.passed
          ? `${target.name} resiste ao ${spec.name} de ${actor.name} (${SAVE_LABEL[saveType]} ${res.total} vs CD ${dc}).`
          : `${target.name} falha contra ${spec.name} (${SAVE_LABEL[saveType]} ${res.total} vs CD ${dc}) e é petrificado!`,
    });
    if (!res.passed && !res.immune) {
      applyActiveEffect(target, {
        id: `eff-${spec.id}-${target.id}-${state.round}-${state.log.length}`,
        effectSpecId: spec.id,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        durationRounds: null,
        remainingRounds: null,
        conditions: [cond],
        dc,
        label: spec.name,
      });
      log(state, {
        type: "condition",
        actorId: actor.id,
        targetId: target.id,
        sourceAbilityId: spec.id,
        tag: cond,
        message: `${target.name} vira pedra (${spec.name})!`,
      });
    }
    checkEnd(state);
    return;
  }

  if (spec.effect.kind === "frightful-presence") {
    markAbilityUsed(state, actor, spec);
    const radius = spec.effect.radiusFeet ?? 30;
    const dc = spec.effect.saveDc ?? 16;
    const fearCond = spec.effect.fearCondition ?? "shaken";
    const victims = state.combatants.filter(
      (e) =>
        e.team !== actor.team &&
        isTargetableEnemy(e) &&
        combatDistanceFeet(state, actor, e) <= radius &&
        hasCombatantLineOfSight(state, actor, e),
    );
    log(state, {
      type: "monster-ability",
      actorId: actor.id,
      sourceAbilityId: spec.id,
      message: `${actor.name} manifesta ${spec.name}!`,
    });
    const fearGroupId = `fear:${spec.id}:r${state.round}:${state.log.length}`;
    for (const victim of victims) {
      const fearCtx: SaveContext = {
        source: "ability",
        descriptor: "fear",
        sourceLabel: `${actor.name} · ${spec.name}`,
        magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
      };
      const fearImm = immunityReasonForSave(victim, fearCtx);
      if (
        !fearImm &&
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, victim)
      ) {
        const bd = effectiveSaveBreakdown(victim, "will", fearCtx);
        const banner = saveBannerText("will", spec.name, "ability");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId: fearGroupId,
          kind: "save",
          subkind: "will",
          actor: victim,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: "will",
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spec.id,
          title: banner.title,
          narrative: `${actor.name} manifesta ${spec.name}! Role Vontade contra o medo.`,
          tooltip: banner.tooltip,
          nowMs: activeActionOptions?.nowMs,
          continuation: {
            kind: "monster-frightful-save",
            casterId: actor.id,
            targetId: victim.id,
            abilityId: spec.id,
            abilityName: spec.name,
            dc,
            fearCondition: fearCond,
            durationDice: spec.effect.durationDice,
            durationRounds: spec.effect.durationRounds,
            rulesVersion,
          },
        });
        continue;
      }
      const res = resolveSavingThrow(
        rng,
        victim,
        "will",
        dc,
        fearCtx,
        { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
      );
      log(state, {
        type: "save",
        actorId: actor.id,
        targetId: victim.id,
        sourceAbilityId: spec.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        message: res.immune
          ? `${victim.name} é imune a ${spec.name} (${res.immuneReason}).`
          : res.passed
            ? `${victim.name} resiste a ${spec.name} (Vontade ${res.total} vs CD ${dc}).`
            : `${victim.name} falha contra ${spec.name} (Vontade ${res.total} vs CD ${dc}).`,
      });
      if (!res.passed && !res.immune) {
        const dur = spec.effect.durationDice
          ? Math.max(1, rollDice(rng, spec.effect.durationDice).total)
          : (spec.effect.durationRounds ?? 5);
        applyActiveEffect(victim, {
          id: `eff-${spec.id}-${victim.id}-${state.round}-${state.log.length}`,
          effectSpecId: spec.id,
          rulesVersion,
          sourceActorId: actor.id,
          appliedRound: state.round,
          durationRounds: dur,
          remainingRounds: dur,
          conditions: [fearCond],
          dc,
          label: spec.name,
        });
        log(state, {
          type: "condition",
          actorId: actor.id,
          targetId: victim.id,
          sourceAbilityId: spec.id,
          tag: fearCond,
          message: `${victim.name} fica ${fearCond === "frightened" ? "assustado" : fearCond === "panicked" ? "apavorado" : "abalado"} por ${dur} rodadas (${spec.name}).`,
        });
      }
    }
    return;
  }

  if (spec.effect.kind === "trample") {
    const path = action.path;
    if (!path || path.length < 2) throw new Error("Rota de atropelamento inválida");
    markAbilityUsed(state, actor, spec);
    const dest = path[path.length - 1]!;
    faceToward(actor, dest);
    actor.position = { ...dest };
    logWalkedPath(state, actor, path, {});
    const stepKeys = new Set(path.slice(1).map(keyOf));
    const victims = state.combatants.filter(
      (e) => e.team !== actor.team && isTargetableEnemy(e) && stepKeys.has(keyOf(e.position)),
    );
    const dc = spec.effect.saveDc ?? 18;
    const dmgExpr = spec.effect.damage ?? "2d8+10";
    for (const victim of victims) {
      const parsed = parseDice(dmgExpr);
      const rolled = rollDice(rng, dmgExpr);
      const dice = diceFromRolls(parsed.sides, rolled.rolls);
      if (
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, victim)
      ) {
        const trampleCtx: SaveContext = {
          source: "ability",
          sourceLabel: `${actor.name} · ${spec.name}`,
          halfOnSave: true,
          evasionEligible: false,
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
        };
        const bd = effectiveSaveBreakdown(victim, "ref", trampleCtx);
        const banner = saveBannerText("ref", spec.name, "ability");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId: `trample:${spec.id}:r${state.round}:${state.log.length}`,
          kind: "save",
          subkind: "ref",
          actor: victim,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: "ref",
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spec.id,
          title: banner.title,
          narrative: `${actor.name} avança para atropelar ${victim.name}! Role Reflexos.`,
          tooltip: banner.tooltip,
          nowMs: activeActionOptions?.nowMs,
          continuation: {
            kind: "monster-trample-save",
            casterId: actor.id,
            targetId: victim.id,
            abilityId: spec.id,
            abilityName: spec.name,
            dc,
            rolledDice: dice,
            baseDamage: rolled.total,
            rulesVersion,
          },
        });
        continue;
      }
      const res = resolveSavingThrow(
        rng,
        victim,
        "ref",
        dc,
        {
          source: "ability",
          sourceLabel: `${actor.name} · ${spec.name}`,
          halfOnSave: true,
          evasionEligible: false,
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
        },
        { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
      );
      const raw = res.passed ? Math.floor(rolled.total / 2) : rolled.total;
      const dealt = hurt(state, victim, raw, "bludgeoning");
      log(state, {
        type: "damage",
        actorId: actor.id,
        targetId: victim.id,
        sourceAbilityId: spec.id,
        dice,
        bonus: raw - sumDice(dice),
        total: raw,
        dealt,
        check: res.outcome,
        message: `${actor.name} atropela ${victim.name} (${res.passed ? "Reflexos metade" : "falha em Reflexos"} ${res.total} vs CD ${dc}): ${dealt} de dano (${listedHp(victim)}).`,
      });
    }
    checkEnd(state);
    return;
  }

  if (spec.effect.kind === "engulf") {
    const path = action.path;
    if (!path || path.length < 2) throw new Error("Rota de engolfamento inválida");
    markAbilityUsed(state, actor, spec);
    const dest = path[path.length - 1]!;
    faceToward(actor, dest);
    actor.position = { ...dest };
    logWalkedPath(state, actor, path, {});
    const stepKeys = new Set(path.slice(1).map(keyOf));
    const victims = state.combatants.filter(
      (e) => e.team !== actor.team && isTargetableEnemy(e) && stepKeys.has(keyOf(e.position)),
    );
    const dc = spec.effect.saveDc ?? 13;
    const engulfGroupId = `engulf:${spec.id}:r${state.round}:${state.log.length}`;
    for (const victim of victims) {
      if (
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, victim)
      ) {
        const engulfCtx: SaveContext = {
          source: "ability",
          sourceLabel: `${actor.name} · ${spec.name}`,
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
        };
        const bd = effectiveSaveBreakdown(victim, "ref", engulfCtx);
        const banner = saveBannerText("ref", spec.name, "ability");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId: engulfGroupId,
          kind: "save",
          subkind: "ref",
          actor: victim,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: "ref",
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spec.id,
          title: banner.title,
          narrative: `${actor.name} tenta engolfar ${victim.name}! Role Reflexos para saltar para o lado.`,
          tooltip: banner.tooltip,
          nowMs: activeActionOptions?.nowMs,
          continuation: {
            kind: "monster-engulf-save",
            casterId: actor.id,
            targetId: victim.id,
            abilityId: spec.id,
            abilityName: spec.name,
            dc,
            dest: { ...dest },
            engulfAcidDice: spec.effect.engulfAcidDice,
            engulfParalysisDc: spec.effect.engulfParalysisDc,
            engulfParalysisDurationDice: spec.effect.engulfParalysisDurationDice,
            rulesVersion,
          },
        });
        continue;
      }
      const res = resolveSavingThrow(
        rng,
        victim,
        "ref",
        dc,
        {
          source: "ability",
          sourceLabel: `${actor.name} · ${spec.name}`,
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
        },
        { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
      );
      const escapeSq = res.passed ? findFreeAdjacentSquare(state, dest, victim) : null;
      if (res.passed && escapeSq) {
        victim.position = escapeSq;
        log(state, {
          type: "save",
          actorId: actor.id,
          targetId: victim.id,
          sourceAbilityId: spec.id,
          saveType: "ref",
          dice: res.outcome.dice,
          bonus: res.bonus,
          dc,
          total: res.total,
          check: res.outcome,
          message: `${victim.name} desvia do engolfamento de ${actor.name} (Reflexos ${res.total} vs CD ${dc}).`,
        });
        continue;
      }
      victim.position = { ...dest };
      victim.engulfedById = actor.id;
      addCondition(victim, "engulfed");
      log(state, {
        type: "condition",
        actorId: actor.id,
        targetId: victim.id,
        sourceAbilityId: spec.id,
        tag: "engulfed",
        check: res.outcome,
        message: `${actor.name} engolfa ${victim.name} (Reflexos ${res.total} vs CD ${dc})!`,
      });
      if (spec.effect.engulfAcidDice) {
        const parsed = parseDice(spec.effect.engulfAcidDice);
        const rolled = rollDice(rng, spec.effect.engulfAcidDice);
        const dealt = hurt(state, victim, rolled.total, "acid");
        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: victim.id,
          sourceAbilityId: spec.id,
          dice: diceFromRolls(parsed.sides, rolled.rolls),
          total: rolled.total,
          dealt,
          message: damageText({
            name: victim.name,
            amount: dealt,
            source: "ácido do engolfamento",
            hp: listedHp(victim),
          }),
        });
      }
      if (spec.effect.engulfParalysisDc && !hasCondition(victim, "dead") && victim.hp > 0) {
        const pDc = spec.effect.engulfParalysisDc;
        const pRes = resolveSavingThrow(
          rng,
          victim,
          "fort",
          pDc,
          {
            source: "ability",
            descriptor: "paralysis",
            sourceLabel: `${actor.name} · Paralisia`,
            immuneCreatureTypes: ["undead", "construct"],
            magicCircleEvilBonus: magicCircleEvilBonus(state, victim, actor),
          },
          { actorId: actor.id, naturalAuto: true, rulesVersion, dynamic: true },
        );
        if (!pRes.passed && !pRes.immune) {
          const dur = spec.effect.engulfParalysisDurationDice
            ? Math.max(1, rollDice(rng, spec.effect.engulfParalysisDurationDice).total)
            : 3;
          applyActiveEffect(victim, {
            id: `eff-${spec.id}-para-${victim.id}-${state.round}-${state.log.length}`,
            effectSpecId: `${spec.id}:paralysis`,
            rulesVersion,
            sourceActorId: actor.id,
            appliedRound: state.round,
            durationRounds: dur,
            remainingRounds: dur,
            conditions: ["paralyzed"],
            dc: pDc,
            label: "Paralisia do Cubo",
          });
          log(state, {
            type: "condition",
            actorId: actor.id,
            targetId: victim.id,
            sourceAbilityId: spec.id,
            tag: "paralyzed",
            check: pRes.outcome,
            message: `${victim.name} falha em Fortitude (${pRes.total} vs CD ${pDc}) e fica paralisado por ${dur} rodadas!`,
          });
        }
      }
    }
    checkEnd(state);
  }
}

export function getLegalActions(state: CombatState, actorId?: string): CombatAction[] {
  const actions=getLegalActionsImpl(state,actorId);
  return (pounceOverlapPairs(state).length||state.holds?.some(h=>h.sourceAbilityId===FLESHRAKER_POUNCE_ID))?actions.filter(a=>!localPounceOverlapActionBlocked(state,a)):actions;
}
function getLegalActionsImpl(state: CombatState, actorId?: string): CombatAction[] {
  if (state.status !== "active") return [];
  if (hasBlockingPendingRolls(state)) return [];
  if (state.pendingHellfireShield) {
    const defenderId = state.pendingHellfireShield.defenderId;
    if (actorId && actorId !== defenderId) return [];
    if (state.pendingHellfireShield.attackerUnperceived ||
        !state.combatants.some(c => c.id === state.pendingHellfireShield!.attackerId)) {
      return [{ type: "decline-hellfire-shield", actorId: defenderId }];
    }
    return [
      {
        type: "hellfire-shield-react",
        actorId: defenderId,
        targetId: state.pendingHellfireShield.attackerId,
      },
      { type: "decline-hellfire-shield", actorId: defenderId },
    ];
  }
  if (state.pendingAoo) {
    const reactorId = state.pendingAoo.reactorId;
    if (actorId && actorId !== reactorId) return [];
    return [
      { type: "aoo", actorId: reactorId, targetId: state.pendingAoo.moverId },
      { type: "decline-aoo", actorId: reactorId },
    ];
  }
  const actor = actorId
    ? state.combatants.find((c) => c.id === actorId)
    : currentActor(state);
  if (!actor || actor.id !== currentActor(state).id) return [];
  if(actor.sizeGrowthRepairRequired)return [{type:"end-turn",actorId:actor.id}];
  if (!canAct(actor) && !hasCondition(actor, "disabled")) {
    return [{ type: "end-turn", actorId: actor.id }];
  }

  const actions: CombatAction[] = [{ type: "end-turn", actorId: actor.id }];

  // Algemado/amarrado (indefeso): só pode tentar escapar das amarras (Força ou Arte da Fuga) ou passar turno.
  if (actor.restraint) {
    if (hasStandardAction(actor)) {
      actions.push({
        type: "grapple-escape",
        actorId: actor.id,
        holdId: "restraint",
        targetId: actor.restraint.binderId,
        escapeMethod: "strength",
      });
      if (escapeArtistModifier(actor) !== null) {
        actions.push({
          type: "grapple-escape",
          actorId: actor.id,
          holdId: "restraint",
          targetId: actor.restraint.binderId,
          escapeMethod: "escape-artist",
        });
      }
    }
    return actions;
  }

  // Imobilizado no Agarrar (pinned): só pode tentar escapar da imobilização (Agarrar ou Arte da Fuga) ou passar turno.
  if (hasCondition(actor, "pinned")) {
    if (hasStandardAction(actor)) {
      for (const hold of holdsOnTarget(state, actor.id)) {
        if (!hold.pinned) continue;
        actions.push({
          type: "grapple-escape",
          actorId: actor.id,
          holdId: hold.id,
          targetId: hold.grapplerId,
          escapeMethod: "grapple",
        });
        if (escapeArtistModifier(actor) !== null) {
          actions.push({
            type: "grapple-escape",
            actorId: actor.id,
            holdId: hold.id,
            targetId: hold.grapplerId,
            escapeMethod: "escape-artist",
          });
        }
      }
    }
    return actions;
  }

  const enemies = state.combatants.filter(
    (c) => c.team !== actor.team && isTargetableEnemy(c) && !hideWardBlocksObserver(state, actor.id, c.id),
  );
  const allies = state.combatants.filter(
    (c) => c.team === actor.team && !hasCondition(c, "dead") && c.hp > -10,
  );
  const disabledOnly = hasCondition(actor, "disabled");
  const staggered = hasCondition(actor, "staggered");

  const movedFeet = actor.movedFeet ?? 0;
  const prone = hasCondition(actor, "prone");
  const tacticsV2 = isTacticsV2(state);
  const activeHolds = tacticsV2 ? holdsForCombatant(state, actor.id) : [];
  const hasActiveHold = activeHolds.length > 0;
  const globallyGrappled = tacticsV2 && isGloballyGrappled(state, actor.id);

  if (!globallyGrappled && !hasActiveHold && canStartFullRoundCast(actor) && hasBrimstoneFlames(actor)) {
    actions.push({ type: "extinguish-brimstone", actorId: actor.id });
  }

  const isAirborne = isCombatantAirborne(state.map, actor);

  const inSolidFog = isCombatantInSolidFog(state, actor);

  if (!hasActiveHold && !isAirborne && prone && canSpendMoveAction(actor) && !disabledOnly) {
    actions.push({ type: "stand-up", actorId: actor.id });
  }
  if (
    !hasActiveHold &&
    !isAirborne &&
    !prone &&
    !inSolidFog &&
    !actor.fiveFootStepUsed &&
    movedFeet === 0 &&
    !actor.movedThisTurn
  ) {
    const steps = reachableMoves(state, actor, 5, 0, { avoidAoo: false }).filter(
      (a) => a.path && a.path.length === 2,
    );
    for (const step of steps) {
      actions.push({ ...step, type: "five-foot-step" });
    }
  }

  const remaining = remainingMoveFeet(actor);
  if (!hasActiveHold && !isAirborne && !prone && remaining >= 5 && !actor.usedFullRound && !disabledOnly) {
    const effSpeed = inSolidFog ? 5 : effectiveSpeedFeet(actor);
    actions.push(...reachableMoves(state, actor, Math.min(remaining, effSpeed)));
    if (!inSolidFog && !actor.usedStandard && movedFeet === 0 && !isSlowed(actor) && !staggered) {
      const withdrawPath = reachableMoves(state, actor, effSpeed * 2, 0, {
        avoidAoo: true,
        firstStepSafe: true,
      });
      for (const move of withdrawPath) {
        actions.push({ ...move, type: "withdraw" });
      }
    }
    if (hasTerrain(state.map) && !actor.fiveFootStepUsed && !actor.swapSpentMove) {
      const revision = state.map.terrainLayout.revision;
      for (const edge of edgesFrom(state.map, actor.position)) {
        if (edge.mode === "long-jump") {
          if (canPerformLongJump(state, actor, edge)) actions.push({ type: "long-jump", actorId: actor.id,
            edgeId: edge.id, destination: parseCellKey(edge.to, state.map)!, expectedRevision: revision });
          continue;
        }
        if (edge.mode === "drop") {
          if (canPerformJumpDown(state, actor, edge)) {
            actions.push({ type: "jump-down", actorId: actor.id, edgeId: edge.id,
              destination: parseCellKey(edge.to, state.map)!, expectedRevision: revision });
          }
          continue;
        }
        if (edge.mode === "hop") {
          if (canPerformHop(state, actor, edge)) {
            actions.push({ type: "hop-up", actorId: actor.id, edgeId: edge.id,
              destination: parseCellKey(edge.to, state.map)!, expectedRevision: revision });
          }
          continue;
        }
        if (edge.mode !== "climb") continue;
        if (!canUseClimbEdge(actor, edge)) continue;
        const to = parseCellKey(edge.to, state.map);
        if (!to || !canOccupyAnchor(state, actor, to)) continue;
        const normalCost = climbMovementCostFeet(edge, actor, false);
        if (edge.requiresFreeHands ? canPerformSupportedClimb(state, actor, edge, false) : canAffordClimbMove(actor, normalCost)) {
          actions.push({
            type: "climb",
            actorId: actor.id,
            edgeId: edge.id,
            accelerated: false,
            destination: to,
            expectedRevision: revision,
          });
        }
        if ((actor.climbSpeed ?? 0) <= 0) {
          const accelCost = climbMovementCostFeet(edge, actor, true);
          if (accelCost < normalCost && (edge.requiresFreeHands ? canPerformSupportedClimb(state, actor, edge, true) : canAffordClimbMove(actor, accelCost))) {
            actions.push({
              type: "climb",
              actorId: actor.id,
              edgeId: edge.id,
              accelerated: true,
              destination: to,
              expectedRevision: revision,
            });
          }
        }
      }
    }
  }

  // Ações aéreas (decolagem, voo 3D, pairar, pouso e passo de ajuste aéreo)
  if (!hasActiveHold && !prone && !disabledOnly) {
    actions.push(...listLegalFlightActions(state, actor, flightHooks()));
  }

  if (actor.rageRemaining > 0 && !hasCondition(actor, "raging") && !hasCondition(actor, "fatigued") && !hasCondition(actor, "exhausted")) {
    actions.push({ type: "rage", actorId: actor.id });
  }
  if (actor.smiteRemaining > 0 && !actor.smiteArmed) {
    actions.push({ type: "smite", actorId: actor.id });
  }

  // Soltura voluntária pelo agarrador é ação livre.
  if (tacticsV2) {
    for (const hold of holdsByGrappler(state, actor.id)) {
      actions.push({
        type: "grapple-release",
        actorId: actor.id,
        holdId: hold.id,
        targetId: hold.targetId,
      });
    }
  }

  const canStandard = hasStandardAction(actor);
  if (canStandard && !globallyGrappled && supportedTurningCandidates(state, actor)) {
    actions.push({ type: "turn-undead", actorId: actor.id });
  }
  if (canStandard && !globallyGrappled && supportedTurningCandidates(state, actor, true)) {
    actions.push({ type: "greater-turn-undead", actorId: actor.id });
  }
  if (canStandard && !globallyGrappled && actor.layOnHands > 0) {
    for (const ally of allies) {
      if (ally.hp >= ally.maxHp && (ally.nonlethalDamage ?? 0) <= 0) continue;
      if (combatDistanceFeet(state, actor, ally) > 5) continue;
      actions.push({ type: "lay-on-hands", actorId: actor.id, targetId: ally.id });
    }
  }
  if (
    canStandard &&
    !globallyGrappled &&
    (actor.divineWholenessRemaining ?? 0) > 0 &&
    (actor.hp < actor.maxHp || (actor.nonlethalDamage ?? 0) > 0)
  ) {
    actions.push({ type: "divine-wholeness", actorId: actor.id });
  }
  if (!disabledOnly && !actor.usedFullRound && !globallyGrappled) {
    const swapIds = [
      ...(actor.spareWeapons ?? []).map((weapon) => weapon.itemId),
      ...(actor.droppedWeapons ?? [])
        .filter((weapon) => terrainDistanceFeet(state.map, actor.position, actor.size, weapon.position, "medium") <= 5)
        .map((weapon) => weapon.itemId),
    ];
    for (const itemId of swapIds) {
      for (const drop of (actor.weaponThrownEmptyHand||actor.weaponDancingEmptyHand)?[false]:[true, false]) {
        if (!swapCost(actor, itemId, drop, state.map).allowed) continue;
        actions.push({ type: "swap-weapon", actorId: actor.id, itemId, drop });
      }
    }
  }
  if(canStandard&&!disabledOnly&&!globallyGrappled){const throwing=availableThrow(state,actor);if(throwing)for(const enemy of enemies){if(canTargetSingleConditionSpell(state,actor,enemy)&&combatDistanceFeet(state,actor,enemy)<=5*throwing.cert.increment&&hasCombatantLineOfSight(state,actor,enemy)&&hasCombatantLineOfEffect(state,actor,enemy))actions.push({type:"throw-weapon",actorId:actor.id,targetId:enemy.id,attackId:throwing.attack.id,itemId:throwing.cert.instanceId});}}
  if(!disabledOnly&&!globallyGrappled){for(const amount of defendingOptions(actor,state))actions.push({type:"weapon-defending-allocation",actorId:actor.id,itemId:defendingInstance(actor),amount});}
  if (canStandard && hasFeat(actor, "power-attack") && !actor.usedFullRound) {
    for (let amount = 0; amount <= effectiveBab(actor); amount++) {
      actions.push({ type: "power-attack", actorId: actor.id, amount });
    }
  }
  if (canStandard && hasFeat(actor, "combat-expertise") && !actor.usedFullRound) {
    for (let amount = 0; amount <= stanceCap(effectiveBab(actor)); amount++) {
      actions.push({ type: "combat-expertise", actorId: actor.id, amount });
    }
  }
  if (canStandard) {
    // Escape de Engolfamento (ex.: Cubo Gelatinoso)
    if (hasCondition(actor, "engulfed") && actor.engulfedById) {
      actions.push({
        type: "grapple-escape",
        actorId: actor.id,
        holdId: `engulf:${actor.engulfedById}`,
        targetId: actor.engulfedById,
        escapeMethod: "strength",
      });
      if (escapeArtistModifier(actor) !== null) {
        actions.push({
          type: "grapple-escape",
          actorId: actor.id,
          holdId: `engulf:${actor.engulfedById}`,
          targetId: actor.engulfedById,
          escapeMethod: "escape-artist",
        });
      }
    }
    if (tacticsV2) {
      // Soltar-se (vítima de qualquer hold)
      for (const hold of holdsOnTarget(state, actor.id)) {
        if (hold.mode === "adhesive") {
          actions.push({
            type: "grapple-escape",
            actorId: actor.id,
            holdId: hold.id,
            targetId: hold.grapplerId,
            escapeMethod: "strength",
          });
        } else {
          actions.push({
            type: "grapple-escape",
            actorId: actor.id,
            holdId: hold.id,
            targetId: hold.grapplerId,
            escapeMethod: "grapple",
          });
          if (escapeArtistModifier(actor) !== null) {
            actions.push({
              type: "grapple-escape",
              actorId: actor.id,
              holdId: hold.id,
              targetId: hold.grapplerId,
              escapeMethod: "escape-artist",
            });
          }
        }
      }

      // Causar dano / Constrição no vínculo ativo
      for (const hold of activeHolds) {
        const canDamage =
          hold.grapplerId === actor.id ||
          (hold.targetId === actor.id && hold.mode === "normal");
        if (!canDamage) continue;
        const opponentId = hold.grapplerId === actor.id ? hold.targetId : hold.grapplerId;
        const opponent = state.combatants.find((c) => c.id === opponentId);
        if (!opponent || !isTargetableEnemy(opponent)) continue;
        actions.push({
          type: "grapple-damage",
          actorId: actor.id,
          holdId: hold.id,
          targetId: opponentId,
        });

        // Imobilizar (Pin — SRD 3.5)
        if (canPinInGrapple(actor, hold)) {
          actions.push({
            type: "grapple-pin",
            actorId: actor.id,
            holdId: hold.id,
            targetId: opponentId,
          });
        }

        // Algemar (Justiciar 5º+ / Algemar Aprimorado 8º+ — Complete Warrior, p. 60)
        if (hold.grapplerId === actor.id) {
          const hogTieCheck = canHogTieInGrapple(actor, opponent, hold, {
            canSpendMoveToDraw: canSpendMoveAction(actor),
          });
          if (hogTieCheck.allowed) {
            for (const restraint of availableRestraints(actor)) {
              actions.push({
                type: "grapple-hog-tie",
                actorId: actor.id,
                holdId: hold.id,
                targetId: opponentId,
                restraintKind: restraint.kind,
              });
            }
          }
        }
      }

      // Iniciar agarrar básico (manobra padrão 3.5)
      if (!disabledOnly) {
        for (const enemy of enemies) {
          if (canStartBasicGrapple(state, actor, enemy).allowed) {
            actions.push({
              type: "grapple-start",
              actorId: actor.id,
              targetId: enemy.id,
            });
          }
        }
      }
    }

    if (!disabledOnly && !globallyGrappled && !isSonicDamageBlockedBySilence(state,actor) &&
        !hasAntimagicSuppressionAt(state,actor) && (!actor.activeTransformation || actor.activeTransformation.allowsNormalSpellcasting)) {
      for(const option of weaponElementCommandOptions(actor)) actions.push({
        type:"weapon-element-command",actorId:actor.id,itemId:option.instanceId,abilityId:option.propertyId,armed:option.armed,
      });
    }
    if (!disabledOnly && !globallyGrappled && !isSonicDamageBlockedBySilence(state,actor) &&
        !hasAntimagicSuppressionAt(state,actor) && (!actor.activeTransformation || actor.activeTransformation.allowsNormalSpellcasting)) {
      for(const option of majorCloakCommandOptions(state,actor)) actions.push({
        type:"major-cloak-command",actorId:actor.id,itemId:option.instanceId,armed:option.armed,
      });
    }
    if (!globallyGrappled) {
      const seenItemKeys = new Set<string>();
      const pushConsumableActions = (item: CombatConsumable) => {
        const key = `${item.instanceId ?? ""}:${item.itemId}`;
        if (seenItemKeys.has(key) || item.charges <= 0 || (item.spellId&&(isInstantDeathSpellId(canonicalizeSpellId(item.spellId))||isSelfUtilitySpellId(canonicalizeSpellId(item.spellId))||["touch-of-idiocy","enervation"].includes(canonicalizeSpellId(item.spellId))))) return;
        seenItemKeys.add(key);
        const base = {
          type: "use-item" as const,
          actorId: actor.id,
          itemId: item.itemId,
          ...(item.instanceId ? { consumableInstanceId: item.instanceId } : {}),
        };
        if (item.kind === "potion") {
          actions.push({ ...base, targetId: actor.id });
          return;
        }
        if ((item.kind === "scroll" || item.kind === "wand") && item.spellId) {
          let def;
          try {
            def = getSpell(item.spellId);
          } catch {
            return;
          }
          const itemCl = item.casterLevel ?? 1;
          const itemRangeFeet = effectiveSpellRangeFeet(def, itemCl);
          const itemEffect = getSpellEffect(def.id);
          if (def.target === "self") {
            if (!spellTargetEligibilityError(actor, actor, def, itemCl)) {
              actions.push({ ...base, targetId: actor.id });
            }
          } else if (def.target === "ally") {
            for (const ally of allies) {
              if (spellTargetEligibilityError(actor, ally, def, itemCl)) continue;
              if (
                combatDistanceFeet(state, actor, ally) <= itemRangeFeet &&
                hasCombatantLineOfSight(state, actor, ally) &&
                hasCombatantLineOfEffect(state, actor, ally)
              ) {
                actions.push({ ...base, targetId: ally.id });
              }
            }
            if (itemEffect?.kind === "cure") {
              for (const enemy of enemies) {
                if (!isUndeadCombatant(enemy)) continue;
                if (
                  combatDistanceFeet(state, actor, enemy) <= itemRangeFeet &&
                  hasCombatantLineOfSight(state, actor, enemy) &&
                  hasCombatantLineOfEffect(state, actor, enemy)
                ) {
                  actions.push({ ...base, targetId: enemy.id });
                }
              }
            }
          } else {
            for (const enemy of enemies) {
              if (
                combatDistanceFeet(state, actor, enemy) <= itemRangeFeet &&
                hasCombatantLineOfSight(state, actor, enemy) &&
                hasCombatantLineOfEffect(state, actor, enemy)
              ) {
                actions.push({ ...base, targetId: enemy.id });
              }
            }
            if (itemEffect?.kind === "ray-or-touch" && itemEffect.negativeEnergy) {
              for (const ally of allies) {
                if (!isUndeadCombatant(ally)) continue;
                if (
                  combatDistanceFeet(state, actor, ally) <= itemRangeFeet &&
                  hasCombatantLineOfSight(state, actor, ally) &&
                  hasCombatantLineOfEffect(state, actor, ally)
                ) {
                  actions.push({ ...base, targetId: ally.id });
                }
              }
            }
          }
          return;
        }
        for (const enemy of enemies) {
          if (combatDistanceFeet(state, actor, enemy) > 50) continue;
          if (!hasCombatantLineOfSight(state, actor, enemy) || !hasCombatantLineOfEffect(state, actor, enemy)) {
            continue;
          }
          actions.push({ ...base, targetId: enemy.id });
        }
      };

      const instanceItemIds = new Set<string>();
      for (const inst of actor.consumableInstances ?? []) {
        instanceItemIds.add(inst.itemId);
        if (inst.charges <= 0) continue;
        if (inst.instanceId !== undefined && !exactCombatConsumable(actor.consumableInstances ?? [], inst.instanceId, inst.itemId)) continue;
        pushConsumableActions(inst);
      }
      for (const itemId of actor.consumables ?? []) {
        if (instanceItemIds.has(itemId)) continue;
        const resolved = resolveCombatConsumableFromLegacyId(itemId);
        if (resolved) pushConsumableActions(resolved);
      }
    }
    if (!disabledOnly && !globallyGrappled) {
      actions.push({ type: "total-defense", actorId: actor.id });
    }
    for (const attack of actor.attacks) {
      if (!canUseAttackWhileProne(actor, attack)) continue;
      for (const enemy of enemies) {
        const ranged = isRangedAttack(attack);
        if (ranged) {
          if (combatDistanceFeet(state, actor, enemy) > rangedReachFeet(actor,attack,state)) continue;
          if (attack.kind === "ranged" && doesRangedLineCrossSolidFog(state, actor.position, enemy.position)) {
            continue;
          }
          if (!hasCombatantLineOfSight(state, actor, enemy) || !hasCombatantLineOfEffect(state, actor, enemy)) {
            continue;
          }
        } else {
          if (!canCombatantMeleeReach(state, actor, enemy, effectiveAttackReachFeet(actor, attack))) {
            continue;
          }
        }
        if (tacticsV2 && !canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed) {
          continue;
        }
        if (attack.defaultNonlethal && !ranged && attack.kind !== "touch") {
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            damageMode: "nonlethal",
          });
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            damageMode: "lethal",
          });
        } else {
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
          });
          if (!ranged && attack.kind !== "touch") {
            actions.push({
              type: "attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              damageMode: "nonlethal",
            });
          }
        }
        if (tacticsV2 && !globallyGrappled && attack.slotId) {
          const grab = findImprovedGrabAbility(actor, attack.id, enemy);
          if (grab?.effect.memberHoldAllowed) {
            actions.push({
              type: "attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              grabIntent: "member",
            });
          }
        }
        if (
          !globallyGrappled &&
          ranged &&
          hasFeat(actor, "manyshot") &&
          combatDistanceFeet(state, actor, enemy) <= 30
        ) {
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            style: "manyshot",
          });
        }
      }
    }
    const pushCastActionsForSpell = (
      rawSpellId: string,
      defensive: boolean,
      preparedEntryId?: string,
      cureConversion = false,
      inflictConversion = false,
    ) => {
      const spellId = canonicalizeSpellId(rawSpellId);
      if(isSelfUtilitySpellId(spellId)&&hasAntimagicSuppressionAt(state,actor))return;
      if (!isSpellCastActionExecutable(spellId) && !(state.alignWeaponPilot&&spellId==="align-weapon")) return; // polymorph usa rota transform; Anyspell/glossário/consulta não são cast
      let def;
      try {
        def = getSpell(spellId);
      } catch {
        return;
      }
      if (tacticsV2 && !canCastInGrappleState(state, actor, def).allowed) return;
      if (isSpellBlockedBySilence(state, actor, def)) return;
      if (((def.castingTimeRounds ?? 1) >= 2 || def.completesNextTurn) && !canStartFullRoundCast(actor)) return;
      const entry = preparedEntryId
        ? actor.preparedEntries?.find((e) => e.entryId === preparedEntryId)
        : resolvePreparedEntryForCast(actor, spellId);
      if(spellId==="ray-of-exhaustion"&&(state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||!preparedEntryId||!entry||(actor.arcaneSpellFailurePercent??0)>0||entry.progressionId!=="wizard"||entry.viaAnyspell||entry.domainRestricted||entry.circle!==(entry.preparedMetamagic?.featId==="extend-spell"?4:3)))return;
      if(spellId==="enervation"&&(!canPilotEnervationActor(state,actor)||!canPilotEnervationEntry(actor,entry)||!preparedEntryId||!entry||entry.progressionId!=="wizard"||entry.circle!==4||entry.viaAnyspell||entry.domainRestricted||entry.preparedMetamagic||(actor.arcaneSpellFailurePercent??0)>0))return;
      if(spellId==="touch-of-idiocy"&&(state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||!preparedEntryId||!entry||(actor.arcaneSpellFailurePercent??0)>0||entry.progressionId!=="wizard"||entry.viaAnyspell||entry.domainRestricted||entry.circle!==(entry.preparedMetamagic?.featId==="extend-spell"?3:2)))return;
      const nativeCircle=entry?.preparedMetamagic?.nativeCircle??entry?.nativeDomainCircle??(entry?def.levelsByList?.[entry.progressionId]:undefined)??def.level;
      if(!idiocyCastAbilityAllowed(actor,entry,cureConversion||inflictConversion?def.level:nativeCircle,cureConversion||inflictConversion))return;
      const cl = effectiveCasterLevelForSpell(actor, entry);
      const rangeFeet = effectiveSpellRangeFeet(def, cl);
      const effect = getSpellEffect(def.id);
      const baseFields: Pick<CombatAction, "type" | "actorId" | "spellId" | "preparedEntryId" | "defensive"> = {
        type: cureConversion ? "convert-cleric-cure" : inflictConversion ? "convert-cleric-inflict" : "cast",
        actorId: actor.id,
        spellId,
        ...(preparedEntryId ? { preparedEntryId } : {}),
        ...(defensive ? { defensive: true } : {}),
      };
      if(spellId==="align-weapon"){
        if(!state.alignWeaponPilot || defensive || threatenedByEnemy(state,actor) || hasAntimagicSuppressionAt(state,actor))return;
        const item=alignWeaponInstance(actor,actor.attacks.find(a=>a.id===actor.weaponItemId));
        if(!item?.instanceId)return;
        for(const prep of actor.preparedEntries??[])for(const weaponAlignment of ALIGN_WEAPON_POLES){
          const candidate:CombatAction={...baseFields,targetId:actor.id,preparedEntryId:prep.entryId,targetWeaponInstanceId:item.instanceId,weaponAlignment};
          if((!state.alignWeaponLocalEligibleEntries||state.alignWeaponLocalEligibleEntries[actor.id]?.includes(prep.entryId))&&!alignWeaponError(actor,candidate))actions.push(candidate);
        }
        return;
      }
      if(effect?.kind==="instant-death"){
        // Current HP, type or wards are never menu eligibility. The target can
        // also be an ally; the player's explicit choice is hostile.
        for(const unit of state.combatants)if(canTargetInstantDeathSpell(state,actor,unit)&&combatDistanceFeet(state,actor,unit)<=rangeFeet&&
          hasCombatantLineOfSight(state,actor,unit)&&hasCombatantLineOfEffect(state,actor,unit))actions.push({...baseFields,targetId:unit.id});
      }else if (def.target === "self") {
        if (!spellTargetEligibilityError(actor, actor, def, cl, { cureConversion, inflictConversion })) {
          actions.push({ ...baseFields, targetId: actor.id });
        }
      } else if (def.target === "ally") {
        for (const ally of allies) {
          if (cureConversion && (!isLivingCureTarget(ally) || combatDistanceFeet(state, actor, ally) > rangeFeet)) continue;
          if (spellTargetEligibilityError(actor, ally, def, cl, { cureConversion, inflictConversion })) continue;
          if(def.id==="spikes"&&(visionMagicSuppressedAt(state,actor)||visionMagicSuppressedAt(state,ally)))continue;
          if (
            combatDistanceFeet(state, actor, ally) <= rangeFeet &&
            hasCombatantLineOfSight(state, actor, ally) &&
            hasCombatantLineOfEffect(state, actor, ally)
          ) {
            actions.push({ ...baseFields, targetId: ally.id });
          }
        }
        if (!cureConversion && !inflictConversion && effect?.kind === "cure") {
          for (const enemy of enemies) {
            if (!isUndeadCombatant(enemy)) continue;
            if (
              combatDistanceFeet(state, actor, enemy) <= rangeFeet &&
              hasCombatantLineOfSight(state, actor, enemy) &&
              hasCombatantLineOfEffect(state, actor, enemy)
            ) {
              actions.push({ ...baseFields, targetId: enemy.id });
            }
          }
        }
      } else {
        for (const enemy of enemies) {
          // Precise target only; never use the secret HP/DV threshold to decide which legal actions exist.
          if (isSingleConditionSpellId(def.id) && !canTargetSingleConditionSpell(state,actor,enemy)) continue;
          if (def.id==="ray-of-exhaustion" && !canTargetInstantDeathSpell(state,actor,enemy)) continue;
          if(spellId==="touch-of-idiocy"&&(enemy.ownerId||enemy.kind!=="monster"||enemy.companionMeta||!canTargetInstantDeathSpell(state,actor,enemy)||combatDistanceFeet(state,actor,enemy)>actor.reachFeet))continue;
          if(spellId==="enervation"&&(!canPilotEnervationTarget(enemy)||!canTargetInstantDeathSpell(state,actor,enemy)))continue;
          if (spellTargetEligibilityError(actor, enemy, def, cl, { cureConversion, inflictConversion, menuOnly: true })) continue;
          if (
            combatDistanceFeet(state, actor, enemy) <= rangeFeet &&
            hasCombatantLineOfSight(state, actor, enemy) &&
            hasCombatantLineOfEffect(state, actor, enemy)
          ) {
            actions.push({ ...baseFields, targetId: enemy.id });
          }
        }
        if (
          !cureConversion &&
          !inflictConversion &&
          (P2_POINT_CAST_SPELL_IDS.has(def.id) || P6_DAMAGE_POINT_CAST_SPELL_IDS.has(def.id) || isP7WavesSpellId(def.id))
        ) {
          // Permite conjurar zonas/poeira e explosões P6 diretamente em um ponto (ex.: quadrado suspeito sem alvo visível)
          actions.push({ ...baseFields, destination: { ...actor.position } });
        }
        if (!cureConversion && !inflictConversion && def.id === "silence") {
          for (const ally of allies) {
            if (
              combatDistanceFeet(state, actor, ally) <= rangeFeet &&
              hasCombatantLineOfSight(state, actor, ally) &&
              hasCombatantLineOfEffect(state, actor, ally)
            ) {
              actions.push({ ...baseFields, targetId: ally.id });
            }
          }
        }
        if (
          !cureConversion &&
          ((effect?.kind === "ray-or-touch" && effect.negativeEnergy) ||
            effect?.kind === "mass-negative-energy")
        ) {
          for (const ally of allies) {
            if (!isUndeadCombatant(ally)) continue;
            if (
              combatDistanceFeet(state, actor, ally) <= rangeFeet &&
              hasCombatantLineOfSight(state, actor, ally) &&
              hasCombatantLineOfEffect(state, actor, ally)
            ) {
              actions.push({ ...baseFields, targetId: ally.id });
            }
          }
        }
        if (!cureConversion && !inflictConversion && (def.id === "dispel-magic" || def.id === "dispel-magic-greater")) {
          for (const ally of allies) {
            if (hasCondition(ally, "dead") || ally.hp <= -10) continue;
            if (
              combatDistanceFeet(state, actor, ally) <= rangeFeet &&
              hasCombatantLineOfSight(state, actor, ally) &&
              hasCombatantLineOfEffect(state, actor, ally)
            ) {
              actions.push({ ...baseFields, targetId: ally.id });
            }
          }
        }
      }
    };
    const emitAllCastActions = (defensive: boolean) => {
      if(state.alignWeaponPilot)pushCastActionsForSpell("align-weapon",defensive);
      const hasPreparedEntries = Boolean(actor.preparedEntries && actor.preparedEntries.length > 0);
      const authoritativePrepared = hasAuthoritativePreparedEntries(actor);
      const seenNormal = new Set<string>();
      if (authoritativePrepared) {
        for (const entry of actor.preparedEntries!) {
          if (!entry.executable || entry.spent || entry.viaAnyspell || entry.preparedMetamagic) continue;
          const spellId = canonicalizeSpellId(entry.spellId);
          if(isInstantDeathSpellId(spellId)||isSelfUtilitySpellId(spellId)){pushCastActionsForSpell(spellId,defensive,entry.entryId);continue;}
          if(spellId==="ray-of-exhaustion"||spellId==="touch-of-idiocy"||spellId==="enervation") {pushCastActionsForSpell(spellId,defensive,entry.entryId);continue;}
          if (seenNormal.has(spellId) || !isSpellCastActionExecutable(spellId)) continue;
          seenNormal.add(spellId);
          pushCastActionsForSpell(spellId, defensive);
        }
      } else {
        for (const spell of actor.spells) {
          const spellId = canonicalizeSpellId(spell.id);
          if (seenNormal.has(spellId) || !spellAvailable(actor, spellId)) continue;
          seenNormal.add(spellId);
          pushCastActionsForSpell(spellId, defensive);
        }
      }
      if (hasPreparedEntries) {
        for (const entry of actor.preparedEntries!) {
          if ((!entry.viaAnyspell && !entry.preparedMetamagic) || entry.spent || !entry.executable || isSelfUtilitySpellId(canonicalizeSpellId(entry.spellId))) continue;
          pushCastActionsForSpell(entry.spellId, defensive, entry.entryId);
        }
        // Under threat, legacy/non-P3 and unsupported conversions stay defensive-only.
        // Explicit normal single-target conversion is legal when the exact
        // post-opportunity concentration continuation is available.
        if (actor.clericCureConversionEnabled && !globallyGrappled) {
          for (const entry of actor.preparedEntries!) {
            for (const cureId of CLERIC_SPONTANEOUS_CURES) {
              if (resolveClericCureConversion(actor,cureId,entry.entryId) && (defensive||!threatenedByEnemy(state,actor)||state.interactiveRolls?.enabled&&interruptedPreparedPlan(actor,{type:"convert-cleric-cure",actorId:actor.id,spellId:cureId,preparedEntryId:entry.entryId}))) {
                pushCastActionsForSpell(cureId, defensive, entry.entryId, true);
              }
            }
          }
        }
        if (actor.clericInflictConversionEnabled && !globallyGrappled) {
          for (const entry of actor.preparedEntries!) {
            for (const inflictId of CLERIC_SPONTANEOUS_INFLICTS) {
              if (resolveClericInflictConversion(actor, inflictId, entry.entryId) && (defensive||!threatenedByEnemy(state,actor)||state.interactiveRolls?.enabled&&interruptedPreparedPlan(actor,{type:"convert-cleric-inflict",actorId:actor.id,spellId:inflictId,preparedEntryId:entry.entryId}))) {
                pushCastActionsForSpell(inflictId, defensive, entry.entryId, false, true);
              }
            }
          }
        }
      }
      if (
        actor.pendingSpellCast &&
        actor.pendingSpellCast.roundsCompleted < actor.pendingSpellCast.roundsTotal &&
        actor.pendingSpellCast.lastChanneledRound < state.round &&
        canStartFullRoundCast(actor)
      ) {
        const pending = actor.pendingSpellCast;
        actions.push({
          type: "cast",
          actorId: actor.id,
          spellId: pending.spellId,
          ...(pending.preparedEntryId ? { preparedEntryId: pending.preparedEntryId } : {}),
          ...(pending.targetId ? { targetId: pending.targetId } : {}),
          ...(pending.targetIds ? { targetIds: [...pending.targetIds] } : {}),
          ...(defensive ? { defensive: true } : {}),
          continueCast: true,
        });
      }
    };
    if (!globallyGrappled && threatenedByEnemy(state, actor) && canCastSpellInCurrentForm(actor).allowed) {
      emitAllCastActions(true);
    }
    if (
      !hasActiveHold &&
      !prone &&
      !staggered &&
      !hasCondition(actor, "exhausted") &&
      !actor.movedThisTurn &&
      !actor.usedMove &&
      !actor.fiveFootStepUsed &&
      !disabledOnly
    ) {
      for (const attack of actor.attacks.filter((a) => a.kind === "melee" || a.kind === "natural")) {
        for (const enemy of enemies) {
          const charge = chargeAction(state, actor, enemy, attack);
          if (charge) {
            if (attack.defaultNonlethal) {
              actions.push({ ...charge, damageMode: "nonlethal" });
              actions.push({ ...charge, damageMode: "lethal" });
            } else {
              actions.push(charge);
              actions.push({ ...charge, damageMode: "nonlethal" });
            }
          }
        }
      }
    }
    if (canCastSpellInCurrentForm(actor).allowed) {
      emitAllCastActions(false);
    }
    if (!disabledOnly && canCastSpellInCurrentForm(actor).allowed && !visionMagicSuppressedAt(state, actor)) {
      const authoritativePrepared = hasAuthoritativePreparedEntries(actor);
      const threatened = threatenedByEnemy(state, actor);
      for (const polySpellId of ["polymorph", "draconic-polymorph"] as const) {
        const spellDef = getSpell(polySpellId);
        if (isSpellBlockedBySilence(state, actor, spellDef)) continue;
        if (globallyGrappled && !canCastInGrappleState(state, actor, spellDef).allowed) continue;
        const polyEntries = (actor.preparedEntries ?? []).filter(
          (entry) =>
            canonicalizeSpellId(entry.spellId) === polySpellId &&
            entry.executable &&
            !entry.spent &&
            (polySpellId !== "draconic-polymorph" || isValidDraconicPolymorphPreparedEntry(entry)),
        );
        const sources = authoritativePrepared
          ? polyEntries.map((entry) => ({
              entryId: entry.entryId,
              cl: effectiveCasterLevelForSpell(actor, entry),
            }))
          : polyEntries.length > 0
            ? polyEntries.map((entry) => ({
                entryId: entry.entryId,
                cl: effectiveCasterLevelForSpell(actor, entry),
              }))
            : hasPolymorphSpellAvailable(actor, undefined, polySpellId)
              ? [{ entryId: undefined, cl: actor.casterLevel }]
              : [];
        if (sources.length === 0) continue;
        if (threatened && polySpellId === "polymorph") continue;
        for (const source of sources) {
          const forms = listEligibleTransformationForms(actor, polySpellId, { casterLevel: source.cl, limit: 24 });
          for (const form of forms) {
            if (
              actor.activeTransformation?.formId === form.id &&
              actor.activeTransformation?.sourceKind === polySpellId
            ) continue;
            if (!findValidTransformationAnchor(state, actor, form.size)) continue;
            actions.push({
              type: "transform",
              actorId: actor.id,
              formId: form.id,
              transformationSource: polySpellId,
              ...(source.entryId ? { preparedEntryId: source.entryId } : {}),
              ...(threatened ? { defensive: true } : {}),
            });
          }
        }
      }
    }
    if (!disabledOnly && actor.activeTransformation?.canVoluntarilyRevert) {
      actions.push({ type: "revert-form", actorId: actor.id });
    }
    if (
      !disabledOnly &&
      !canUseFlashmorph(actor) &&
      (actor.druidLevel ?? 0) >= 5 &&
      ((actor.wildShapeUsesRemaining ?? 0) > 0 || canUseMultimorph(actor, "wild-shape"))
    ) {
      const forms = listEligibleTransformationForms(actor, "wild-shape", { limit: 12 });
      for (const form of forms) {
        if (actor.activeTransformation?.formId === form.id) continue;
        if (!findValidTransformationAnchor(state, actor, form.size)) continue;
        actions.push({
          type: "transform",
          actorId: actor.id,
          formId: form.id,
          transformationSource: "wild-shape",
        });
      }
    }
    if (
      !disabledOnly &&
      !actor.companionMeta &&
      (actor.druidLevel ?? 0) >= 5 &&
      actor.armorDragonshapeInstance &&
      state.dragonshapePersistence &&
      canPersistDragonshapeActivationInContext(state.dragonshapePersistence).allowed &&
      (getArmorDailyChargeState(actor.armorDragonshapeCharges, actor.armorDragonshapeInstance).available ||
        canUseMultimorph(actor, ARMOR_DRAGONSHAPE_SOURCE_KIND))
    ) {
      const dragonForms = listEligibleTransformationForms(actor, ARMOR_DRAGONSHAPE_SOURCE_KIND);
      for (const form of dragonForms) {
        if (actor.activeTransformation?.formId === form.id) continue;
        if (!findValidTransformationAnchor(state, actor, form.size)) continue;
        actions.push({
          type: "transform",
          actorId: actor.id,
          formId: form.id,
          transformationSource: ARMOR_DRAGONSHAPE_SOURCE_KIND,
        });
      }
    }
  }

  // Metamorfo de Guerra Nv 1 (Armas Mórficas) e Nv 5 (Forma Instantânea para fontes ilimitadas): ação de movimento
  if (canSpendMoveAction(actor) && !disabledOnly) {
    // Dominar Pessoa (SRD 3.5): redirecionar comando em humanoide NPC dominado é ação de movimento
    for (const candidate of state.combatants) {
      if (candidate.id === actor.id || hasCondition(candidate, "dead") || candidate.hp <= -10) continue;
      if (Boolean(candidate.ownerId) || candidate.kind === "pc") continue;
      const dom = getActiveMentalInfluenceEffect(state, candidate);
      if (dom?.mentalInfluence?.kind === "dominate" && dom.mentalInfluence.controllerActorId === actor.id) {
        for (const directive of ["stand-still", "fight-for-caster", "retreat"] as const) {
          actions.push({
            type: "dominate-command",
            actorId: actor.id,
            targetId: candidate.id,
            dominateDirective: directive,
          });
        }
      }
    }
    if (isWarshaperTransformed(actor, 1)) {
      for (const opt of listMorphicWeaponOptions(actor)) {
        if (opt.active) continue;
        actions.push({
          type: "morphic-weapon",
          actorId: actor.id,
          morphicWeaponKind: opt.weaponKind,
        });
      }
    }
    if (canUseFlashmorph(actor) && (actor.druidLevel ?? 0) >= 5) {
      const forms = listEligibleTransformationForms(actor, "wild-shape", { limit: 12 });
      for (const form of forms) {
        if (actor.activeTransformation?.formId === form.id) continue;
        if (!findValidTransformationAnchor(state, actor, form.size)) continue;
        actions.push({
          type: "transform",
          actorId: actor.id,
          formId: form.id,
          transformationSource: "wild-shape",
        });
      }
    }
  }

  const canFullAttack = canStartFullAttack(actor).allowed;
  const activeSeq = getActiveAttackSequence(state, actor);

  // Continuação manual (golpe a golpe) ou conclusão em lote do restante de um Ataque Total em andamento
  if (activeSeq) {
    const remainingSlots =
      activeSeq.source === "natural-multiattack"
        ? remainingNaturalSlotsForSequence(state, actor, activeSeq)
        : remainingWeaponSlotsForSequence(state,actor,activeSeq).slice(0,1);
    const seenAttackIds = new Set<string>();
    for (const slot of remainingSlots) {
      if (seenAttackIds.has(slot.attackId)) continue;
      seenAttackIds.add(slot.attackId);
      const attack = actor.attacks.find((a) => a.id === slot.attackId);
      if (!attack || !canUseAttackWhileProne(actor, attack)) continue;
      const ranged = isRangedAttack(attack);
      for (const enemy of enemies) {
        if (ranged) {
          if (combatDistanceFeet(state, actor, enemy) > rangedReachFeet(actor,attack,state)) continue;
          if (attack.kind === "ranged" && doesRangedLineCrossSolidFog(state, actor.position, enemy.position)) {
            continue;
          }
          if (!hasCombatantLineOfSight(state, actor, enemy) || !hasCombatantLineOfEffect(state, actor, enemy)) {
            continue;
          }
        } else {
          if (!canCombatantMeleeReach(state, actor, enemy, effectiveAttackReachFeet(actor, attack))) continue;
        }
        if (tacticsV2 && !canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed) {
          continue;
        }
        const styleField = activeSeq.style ? { style: activeSeq.style } : {};
        if (attack.defaultNonlethal && !ranged && attack.kind !== "touch") {
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            damageMode: "nonlethal",
          });
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            damageMode: "lethal",
          });
          actions.push({
            type: "full-attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            damageMode: "nonlethal",
            ...styleField,
          });
          actions.push({
            type: "full-attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            damageMode: "lethal",
            ...styleField,
          });
        } else {
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
          });
          actions.push({
            type: "full-attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            ...styleField,
          });
          if (!ranged && attack.kind !== "touch") {
            actions.push({
              type: "attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              damageMode: "nonlethal",
            });
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              damageMode: "nonlethal",
              ...styleField,
            });
          }
        }
        if (tacticsV2 && !globallyGrappled && attack.slotId) {
          const grab = findImprovedGrabAbility(actor, attack.id, enemy);
          if (grab?.effect.memberHoldAllowed) {
            actions.push({
              type: "attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              grabIntent: "member",
            });
          }
        }
      }
    }
  }

  // Metamorfo de Guerra Nv 4 — Cura Mórfica (ação de rodada completa + Concentração CD = dano sofrido)
  if (canFullAttack && !disabledOnly && canUseMorphicHealingFullRound(actor)) {
    actions.push({ type: "morphic-heal", actorId: actor.id });
  }

  // Companheiro Animal — Comandar truque conhecido via Elo (ação livre)
  if (!disabledOnly) {
    const ownedCompanions = state.combatants.filter(
      (c) =>
        c.companionMeta?.ownerCombatantId === actor.id &&
        !hasCondition(c, "dead") &&
        c.hp > -10,
    );
    for (const comp of ownedCompanions) {
      const tricks = comp.knownTricks ?? [];
      for (const trickId of ["attack", "defend", "heel", "stay", "down", "flank", "guard"]) {
        if (!tricks.includes(trickId)) continue;
        if (comp.activeCompanionCommand?.trickId === trickId) continue;
        actions.push({
          type: "command-companion",
          actorId: actor.id,
          targetId: comp.id,
          trickId,
        });
      }
    }
  }

  // Habilidades especiais ativas de monstros (Onda M2/M3: Sopro, Teia, Olhar, Medo, Atropelar, Engolfar).
  if (tacticsV2 && !disabledOnly) {
    actions.push(
      ...listActiveMonsterAbilities(state, actor, enemies, {
        canStandard,
        canFullRound: canFullAttack && !hasActiveHold,
        globallyGrappled,
        prone,
      }),
    );
  }
  if (canFullAttack) {
    if (tacticsV2 && hasNaturalMultiAttack(actor)) {
      const freeSlots = availableNaturalSlots(state, actor);
      const slotAttacks = freeSlots
        .map((slot) => ({
          slot,
          attack: actor.attacks.find((a) => a.id === slot.attackId),
        }))
        .filter(
          (entry): entry is { slot: (typeof freeSlots)[number]; attack: AttackProfile } =>
            Boolean(entry.attack),
        );

      if (slotAttacks.length >= 2) {
        // Ataque total focado em um alvo alcançável pelos membros livres
        for (const enemy of enemies) {
          const steps: FullAttackSequenceStep[] = [];
          let hasMemberGrab = false;
          for (const { slot, attack } of slotAttacks) {
            if (!canCombatantMeleeReach(state, actor, enemy, effectiveAttackReachFeet(actor, attack))) continue;
            if (!canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed) continue;
            if (!globallyGrappled && findImprovedGrabAbility(actor, attack.id, enemy)?.effect.memberHoldAllowed) {
              hasMemberGrab = true;
            }
            steps.push({ slotId: slot.id, attackId: attack.id, targetId: enemy.id });
          }
          if (steps.length >= 2) {
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: steps[0]!.attackId,
              sequence: steps,
            });
            if (hasMemberGrab) {
              actions.push({
                type: "full-attack",
                actorId: actor.id,
                targetId: enemy.id,
                attackId: steps[0]!.attackId,
                grabIntent: "member",
                sequence: steps.map((step, index) =>
                  index === 0 ? { ...step, grabIntent: "member" } : step,
                ),
              });
            }
          }
        }

        // Ataque total dividido entre dois alvos (ex.: tentáculo A prende herói A em modo membro, tentáculo B golpeia herói B)
        if (!globallyGrappled && enemies.length >= 2) {
          for (const enemyA of enemies) {
            for (const enemyB of enemies) {
              if (enemyA.id === enemyB.id) continue;
              const first = slotAttacks[0]!;
              const second = slotAttacks[1]!;
              if (!canCombatantMeleeReach(state, actor, enemyA, first.attack.reachFeet)) continue;
              if (!canCombatantMeleeReach(state, actor, enemyB, second.attack.reachFeet)) continue;
              if (!canUseAttackInGrappleState(state, actor, first.attack, enemyA.id).allowed) continue;
              if (!canUseAttackInGrappleState(state, actor, second.attack, enemyB.id).allowed) continue;
              const firstGrab = findImprovedGrabAbility(actor, first.attack.id, enemyA);
              const firstIntent: GrappleIntent | undefined = firstGrab?.effect.memberHoldAllowed
                ? "member"
                : undefined;
              const splitSteps: FullAttackSequenceStep[] = [
                {
                  slotId: first.slot.id,
                  attackId: first.attack.id,
                  targetId: enemyA.id,
                  ...(firstIntent ? { grabIntent: firstIntent } : {}),
                },
                {
                  slotId: second.slot.id,
                  attackId: second.attack.id,
                  targetId: enemyB.id,
                  ...(findImprovedGrabAbility(actor, second.attack.id, enemyB)?.effect.memberHoldAllowed
                    ? { grabIntent: "member" as const }
                    : {}),
                },
              ];
              for (const extra of slotAttacks.slice(2)) {
                const candidate = [enemyA, enemyB].find(
                  (e) =>
                    canCombatantMeleeReach(state, actor, e, extra.attack.reachFeet) &&
                    canUseAttackInGrappleState(state, actor, extra.attack, e.id).allowed&&
                    canUseFleshrakerSecondary(state,actor,extra.attack.id,e.id,splitSteps),
                );
                if (candidate) {
                  splitSteps.push({
                    slotId: extra.slot.id,
                    attackId: extra.attack.id,
                    targetId: candidate.id,
                  });
                }
              }
              actions.push({
                type: "full-attack",
                actorId: actor.id,
                targetId: enemyA.id,
                attackId: first.attack.id,
                sequence: splitSteps,
              });
            }
          }
        }
      }
    } else {
      for (const enemy of enemies) {
        const attack = actor.attacks[0];
        if (!attack) continue;
        if (!canUseAttackWhileProne(actor, attack)) continue;
        const ranged = isRangedAttack(attack);
        if (ranged) {
          if (combatDistanceFeet(state, actor, enemy) > rangedReachFeet(actor,attack,state)) continue;
          if (attack.kind === "ranged" && doesRangedLineCrossSolidFog(state, actor.position, enemy.position)) {
            continue;
          }
          if (!hasCombatantLineOfSight(state, actor, enemy) || !hasCombatantLineOfEffect(state, actor, enemy)) {
            continue;
          }
        } else {
          if (!canCombatantMeleeReach(state, actor, enemy, effectiveAttackReachFeet(actor, attack))) continue;
        }
        if (tacticsV2 && !canUseAttackInGrappleState(state, actor, attack, enemy.id).allowed) {
          continue;
        }
        const allowIterative = !(tacticsV2 && attack.kind === "natural");
        if (
          (allowIterative && iterativePenalties(effectiveBab(actor)).length > 1) ||
          hasHasteExtraAttack(actor, attack.kind) ||
          weaponSpeedAvailable(state,actor,attack) ||
          (ranged && hasFeat(actor, "rapid-shot"))
        ) {
          if (attack.defaultNonlethal && !ranged && attack.kind !== "touch") {
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              damageMode: "nonlethal",
            });
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              damageMode: "lethal",
            });
          } else {
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
            });
            if (!ranged && attack.kind !== "touch") {
              actions.push({
                type: "full-attack",
                actorId: actor.id,
                targetId: enemy.id,
                attackId: attack.id,
                damageMode: "nonlethal",
              });
            }
          }
        }
        if (!globallyGrappled && ranged && hasFeat(actor, "rapid-shot")) {
          actions.push({
            type: "full-attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
            style: "rapid-shot",
          });
        }
        if (
          !globallyGrappled &&
          !ranged &&
          hasFeat(actor, "whirlwind-attack") &&
          combatCoverBonus(state, actor, enemy, { melee: true }) < 99
        ) {
          if (attack.defaultNonlethal && attack.kind !== "touch") {
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              style: "whirlwind",
              damageMode: "nonlethal",
            });
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              style: "whirlwind",
              damageMode: "lethal",
            });
          } else {
            actions.push({
              type: "full-attack",
              actorId: actor.id,
              targetId: enemy.id,
              attackId: attack.id,
              style: "whirlwind",
            });
            if (attack.kind !== "touch") {
              actions.push({
                type: "full-attack",
                actorId: actor.id,
                targetId: enemy.id,
                attackId: attack.id,
                style: "whirlwind",
                damageMode: "nonlethal",
              });
            }
          }
        }
      }
    }
  }

  if (usesSrdSleepWake(state) && canStandard && !globallyGrappled) {
    for (const ally of allies) {
      if (ally.id !== actor.id && ally.hp > 0 && hasMagicalSleep(ally) &&
          combatDistanceFeet(state, actor, ally) <= 5 && !state.map.walls.includes(keyOf(ally.position)) && hasCombatantLineOfEffect(state, actor, ally)) {
        actions.push({ type: "wake-ally", actorId: actor.id, targetId: ally.id });
      }
    }
  }

  if (canStandard && (actor.team === "party" || actor.ownerId)) {
    for (const ally of allies) {
      if (hasCondition(ally, "dying") && combatDistanceFeet(state, actor, ally) <= 5) {
        actions.push({ type: "stabilize", actorId: actor.id, targetId: ally.id });
      }
    }
  }

  actions.push(
    ...listWarlockBinderLegalActions(state, actor, enemies, {
      canStandard,
      canFullRound:
        !actor.usedStandard &&
        !actor.usedMove &&
        !actor.usedFullRound &&
        !actor.movedThisTurn &&
        !staggered &&
        !disabledOnly,
      globallyGrappled,
      threatened: threatenedByEnemy(state, actor),
    }),
  );

  // Expose explicit pre-attack choices only for verified natural maneuvers
  // on versioned transformed forms. The host still checks target and hit.
  // Default action remains the historical automatic maneuver for AI.
  if (usesVersionedTransformedAbilities(state, actor)) {
    const optional = actions.filter((action) => {
      if (action.grabIntent || !["attack","full-attack","charge"].includes(action.type)) return false;
      const steps = action.sequence?.length
        ? action.sequence
        : action.type === "charge" && findPounceAbility(actor)
          ? (actor.naturalSlots ?? []).map(slot => ({attackId:slot.attackId,targetId:action.targetId}))
          : [{attackId: action.attackId, targetId: action.targetId}];
      return steps.some((step) => {
        const target = state.combatants.find(c => c.id === step.targetId);
        const attack = actor.attacks.find(a => a.id === step.attackId);
        if (!target || !attack || attack.kind !== "natural") return false;
        const trip = actor.abilitiesSpec?.some(spec => spec.effect.kind === "trip" &&
          spec.attackIds?.includes(attack.id)) && canTripTarget(actor, target);
        return trip || Boolean(findImprovedGrabAbility(actor, attack.id, target));
      });
    });
    for (const action of optional) {
      actions.push({
        ...action, grabIntent: "off",
        ...(action.sequence ? {sequence: action.sequence.map(step => ({...step, grabIntent:"off" as const}))} : {}),
      });
    }
  }

  if(isFleshrakerMm3Actor(state,actor)){
    return actions.filter(action=>!requiresEnlargeCompoundArbitration(state,actor,action)).flatMap(action=>{
      if(action.targetId&&action.attackId&&["attack","charge","full-attack"].includes(action.type)&&
        !canUseFleshrakerSecondary(state,actor,action.attackId,action.targetId))return [];
      if(action.type!=="full-attack"||!action.sequence?.length)return [action];
      const steps=selectFleshrakerSteps(state,actor,action.sequence,"tail");
      if(steps.length<2)return [];
      const alternate=selectFleshrakerSteps(state,actor,action.sequence,"bite");
      const first={...action,sequence:steps};
      const different=alternate.length>=2&&alternate.map(s=>s.attackId+":"+s.targetId).join("|")!==steps.map(s=>s.attackId+":"+s.targetId).join("|");
      return different?[first,{...action,attackId:"bite",sequence:alternate}]:[first];
    });
  }
  // This local ownership pilot cannot promise the specific AoO of an ordinary
  // unarmed strike. Keep spells/movement/pickup legal rather than grant a free punch.
  return actions.filter(a=>!actionTargetsHiddenWard(state,a)&&!requiresEnlargeCompoundArbitration(state,actor,a)&&seekingActionAllowed(state,actor,a)&&
    !(actor.weaponThrownEmptyHand&&!hasFeat(actor,"improved-unarmed-strike")&&["attack","full-attack","charge","spring-attack"].includes(a.type)));
}

function chargeAction(
  state: CombatState,
  actor: Combatant,
  enemy: Combatant,
  attack: Combatant["attacks"][number],
): CombatAction | null {
  if (isCombatantInSolidFog(state, actor)) return null;
  if (canCombatantMeleeReach(state, actor, enemy, effectiveAttackReachFeet(actor,attack))) {
    return null;
  }
  const enemyElev = combatantElevationFeet(state.map, enemy);
  if (isCombatantAirborne(state.map, actor)) {
    // Investida aérea 3D: não usa projeção 2D terrestre (exige trajetória aérea validada).
    return null;
  }
  const blocked = occupiedKeys(state, actor.id);
  const grid = { width: state.map.width, height: state.map.height };
  const terrain = hasTerrain(state.map);
  const squares: { dest: Position; path: Position[]; cost: number; open: boolean }[] = [];
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      const dest = { x, y };
      if (dest.x === actor.position.x && dest.y === actor.position.y) continue;
      if (!inBounds(dest, grid)) continue;
      if (
        !canMeleeReach(
          state,
          dest,
          actor.size,
          attack.reachFeet,
          enemy.position,
          enemy.size,
          elevationAt(state.map, dest),
          enemyElev,
        )
      ) {
        continue;
      }
      const path = linePath(actor.position, dest);
      if (!path || path.length < 2) continue;
      if (terrain) {
        if (!isValidWalkPath(state, actor, path)) continue;
        const cost = terrainPathCostFeet(state.map, path, actor.size);
        squares.push({ dest, path, cost, open: !path.slice(1).some(p => roughTerrainAt(state.map, p, actor.size)) });
      } else {
        const cost = pathCostFeet(path);
        const clear = path.every(
          (step, index) => index === 0 || !blocked.has(keyOf(step)),
        );
        squares.push({ dest, path, cost, open: clear && !blocked.has(keyOf(dest)) });
      }
    }
  }
  if (squares.length === 0) return null;
  const closest = Math.min(...squares.map((item) => item.cost));
  const pick = squares.find(
    (item) =>
      item.cost === closest &&
      item.open &&
      item.cost >= 10 &&
      item.cost <= effectiveSpeedFeet(actor) * 2,
  );
  if (!pick) return null;
  return {
    type: "charge",
    actorId: actor.id,
    targetId: enemy.id,
    attackId: attack.id,
    path: pick.path,
    destination: pick.dest,
  };
}

export function canChargeFrom(
  state: CombatState,
  actor: Combatant,
  from: Position,
  target: Combatant,
): boolean {
  const probe = { ...actor, position: from };
  return actor.attacks.some(
    (attack) =>
      (attack.kind === "melee" || attack.kind === "natural") &&
      chargeAction(state, probe, target, attack) !== null,
  );
}

export function getAttackOverlay(
  state: CombatState,
  actorId: string,
  options?: { isTargetVisible?: (target: Combatant) => boolean },
): { melee: Position[]; ranged: Position[]; charge: Position[] } {
  const empty = { melee: [] as Position[], ranged: [] as Position[], charge: [] as Position[] };
  const actor = overlayActor(state, actorId);
  if (!actor || actor.restraint || hasCondition(actor, "pinned")) {
    return empty;
  }
  const canStd = hasStandardAction(actor);
  const activeSeq = getActiveAttackSequence(state, actor);
  if (!canStd && !activeSeq) {
    return empty;
  }
  const meleeKeys = new Set<string>();
  const rangedKeys = new Set<string>();
  const melee: Position[] = [];
  const ranged: Position[] = [];
  const globallyGrappled = isTacticsV2(state) && isGloballyGrappled(state, actor.id);
  const occupied = occupiedMemberIds(state, actor.id);
  const candidateAttacks =
    !canStd && activeSeq
      ? (() => {
          const slots =
            activeSeq.source === "natural-multiattack"
              ? remainingNaturalSlotsForSequence(state, actor, activeSeq)
              : remainingWeaponSlotsForSequence(state,actor,activeSeq).slice(0,1);
          const ids = new Set(slots.map((s) => s.attackId));
          return actor.attacks.filter((a) => ids.has(a.id));
        })()
      : actor.attacks;
  for (const attack of candidateAttacks) {
    if (occupied.has(attack.slotId ?? attack.id)) continue;
    if (!canUseAttackWhileProne(actor, attack)) continue;
    if (globallyGrappled && !(attack.kind === "natural" || attack.light || attack.unarmed)) continue;
    const rangedAttack = isRangedAttack(attack);
    const reach = rangedAttack ? rangedReachFeet(actor,attack,state) : effectiveAttackReachFeet(actor, attack);
    const actorElev = combatantElevationFeet(state.map, actor);
    for (const pos of squaresWithin(state, actor.position, reach, rangedAttack, actor.size, !rangedAttack, actorElev)) {
      const key = keyOf(pos);
      if (rangedAttack) {
        if (rangedKeys.has(key)) continue;
        rangedKeys.add(key);
        ranged.push(pos);
      } else if (!meleeKeys.has(key)) {
        meleeKeys.add(key);
        melee.push(pos);
      }
    }
    // Inclui células de inimigos aéreos alcançáveis em 3D (mesmo se a superfície no solo abaixo estiver fora de alcance)
    for (const enemy of state.combatants) {
      if (enemy.team === actor.team || !isTargetableEnemy(enemy) || (rangedAttack&&!isCombatantAirborne(state.map, enemy))) continue;
      // Supplemental target anchors must not reveal hidden wide creatures.
      if (!rangedAttack && ((options?.isTargetVisible && !options.isTargetVisible(enemy)) ||
          (hasEffectiveInvisibility(state,enemy) && !hasActiveSeeInvisibility(state,actor,enemy) &&
           !hasActiveTrueSeeing(state,actor,enemy) && !hasBlindsightOnTarget(state,actor,enemy)))) continue;
      const reachable = rangedAttack
        ? combatDistanceFeet(state, actor, enemy) <= reach &&
          hasCombatantLineOfSight(state, actor, enemy) &&
          hasCombatantLineOfEffect(state, actor, enemy)
        : canCombatantMeleeReach(state, actor, enemy, reach);
      if (!reachable) continue;
      const key = keyOf(enemy.position);
      if (rangedAttack) {
        if (!rangedKeys.has(key)) {
          rangedKeys.add(key);
          ranged.push({ ...enemy.position });
        }
      } else if (!meleeKeys.has(key)) {
        meleeKeys.add(key);
        melee.push({ ...enemy.position });
      }
    }
  }
  const charge: Position[] = [];
  const hasHold = isTacticsV2(state) && holdsForCombatant(state, actor.id).length > 0;
  const canCharge =
    canStd &&
    !hasHold &&
    !hasCondition(actor, "prone") &&
    !actor.movedThisTurn &&
    !actor.usedMove &&
    !actor.fiveFootStepUsed &&
    !hasCondition(actor, "disabled");
  if (canCharge) {
    const seen = new Set<string>();
    const enemies = state.combatants.filter(
      (c) => c.team !== actor.team && isTargetableEnemy(c),
    );
    for (const attack of actor.attacks) {
      if (attack.kind !== "melee" && attack.kind !== "natural") continue;
      for (const enemy of enemies) {
        const action = chargeAction(state, actor, enemy, attack);
        if (!action?.destination) continue;
        for (const pos of [action.destination, enemy.position]) {
          const key = keyOf(pos);
          if (seen.has(key)) continue;
          seen.add(key);
          charge.push({ ...pos });
        }
      }
    }
  }
  return { melee, ranged, charge };
}

export function getSpellOverlay(state: CombatState, actorId: string, spellId: string): Position[] {
  const actor = overlayActor(state, actorId);
  if (!actor || !hasStandardAction(actor)) return [];
  const canonicalId = canonicalizeSpellId(spellId);
  if (!spellAvailable(actor, canonicalId)) return [];
  let spell;
  try {
    spell = getSpell(canonicalId);
  } catch {
    return [];
  }
  if (isTacticsV2(state) && !canCastInGrappleState(state, actor, spell).allowed) return [];
  const entry = resolvePreparedEntryForCast(actor, canonicalId);
  const rangeFeet = effectiveSpellRangeFeet(spell, effectiveCasterLevelForSpell(actor, entry));
  if (spell.target === "self" || rangeFeet <= 0) return [];
  const actorElev = combatantElevationFeet(state.map, actor);
  const base = squaresWithin(state, actor.position, rangeFeet, true, actor.size, false, actorElev);
  const seen = new Set(base.map(keyOf));
  for (const unit of state.combatants) {
    if (hasCondition(unit, "dead") || unit.hp <= -10 || !isCombatantAirborne(state.map, unit)) continue;
    if (
      combatDistanceFeet(state, actor, unit) <= rangeFeet &&
      hasCombatantLineOfSight(state, actor, unit) &&
      hasCombatantLineOfEffect(state, actor, unit) &&
      !seen.has(keyOf(unit.position))
    ) {
      seen.add(keyOf(unit.position));
      base.push({ ...unit.position });
    }
  }
  return base;
}

function walkedMessage(state: CombatState, actor: Combatant, traversed: Position[], opts: MoveOpts): string {
  const feet = walkPathCost(state, actor, traversed);
  if (opts.step) return stepText(actor.name);
  if (opts.charge) return `${actor.name} avança ${formatMeters(feet)} na investida.`;
  if (opts.withdraw) return `${actor.name} conclui a retirada após ${formatMeters(feet)}.`;
  return moveText({
    actor: actor.name,
    feet,
    squares: Math.max(0, traversed.length - 1),
    maxFeet: actor.speed,
  });
}

function logWalkedPath(
  state: CombatState,
  actor: Combatant,
  traversed: Position[],
  opts: MoveOpts,
): void {
  const tag = opts.step ? "five-foot-step" : opts.charge ? "charge" : opts.withdraw ? "withdraw" : undefined;
  state.lastMove = { actorId: actor.id, path: traversed, tag,
    ...(!tag && state.map.terrainLayout?.transitions.some(e => e.mode === "long-jump")
      ? { runUpTurn: `${state.round}:${state.turnIndex}` } : {}) };

  if (traversed.length < 2) return;
  log(state, {
    type: "move",
    actorId: actor.id,
    path: traversed.map((step) => ({ ...step })),
    tag,
    message: walkedMessage(state, actor, traversed, opts),
  });
}

function executeMove(
  state: CombatState,
  actor: Combatant,
  path: Position[],
  rng: Rng,
  opts: MoveOpts,
  context: {
    aooMode: AooMode;
    interrupted: CombatAction;
    resume?: boolean;
    startIndex?: number;
  },
): ProvokeResult | "geometry-settled" {
  if (!context.resume) {
    if (hasTerrain(state.map) && !isValidWalkPath(state, actor, path)) {
      throw new Error("Caminho inválido no terreno");
    }
    const cost = walkPathCost(state, actor, path, opts.step ? 0 : actor.diagonalsMoved ?? 0);
    const inSolidFog = isCombatantInSolidFog(state, actor);
    if (opts.step && inSolidFog) throw new Error("Névoa Sólida impede passo de 1,5 m.");
    const touchesSolidFog =
      !hasFreedomOfMovement(actor) &&
      path.some((p) =>
        (state.zones ?? []).some(
          (z) => z.kind === "solid-fog" && z.expiresRound >= state.round && getEffectiveZoneCells(state, z).includes(keyOf(p)),
        ),
      );
    if (opts.charge && touchesSolidFog) throw new Error("Investida não atravessa Névoa Sólida");
    if (touchesSolidFog && path.length > 2) throw new Error("Névoa Sólida reduz deslocamento para 1,5 m por ação de movimento.");
    const max = opts.step
      ? 5
      : inSolidFog
        ? 5
        : opts.withdraw || opts.charge
          ? actor.speed * 2
          : Math.min(remainingMoveFeet(actor), effectiveSpeedFeet(actor));
    if (opts.charge && path.slice(1).some(p => roughTerrainAt(state.map, p, actor.size))) throw new Error("Investida não atravessa terreno difícil");
    if (opts.charge && cost < 10) throw new Error("Investida exige pelo menos 3 metros");
    if (cost > max) throw new Error("Movimento além do deslocamento");
    if (!opts.step) {
      const sleetRes = checkSleetStormBalanceForPath({
        state,
        actor,
        path,
        rng,
        logFn: (ev) => log(state, ev),
      });
      if (!sleetRes.passed) {
        return sleetRes.fellProne ? "prone" : "stopped";
      }
    }
    if (opts.charge) {
      log(state, {
        type: "charge",
        actorId: actor.id,
        message: chargeText({
          actor: actor.name,
          target: opts.chargeTargetName ?? "o alvo",
          feet: cost,
          maxFeet: actor.speed * 2,
        }),
      });
    } else if (opts.withdraw) {
      log(state, {
        type: "withdraw",
        actorId: actor.id,
        message: withdrawText({ actor: actor.name, feet: cost }),
      });
    }
  }
  const geometryStartedInConvertedStandard=Boolean(actor.standardSpentByMove)||
    (!actor.usedStandard&&(actor.movedFeet??0)>=effectiveSpeedFeet(actor));
  const startIndex = context.startIndex ?? 1;
  const traversed: Position[] = path.slice(0, startIndex).map((p) => ({ ...p }));
  let skipLeaveCheck = Boolean(context.resume);
  for (let i = startIndex; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    const firstWithdrawSquare = opts.withdraw && i === 1;
    const stagedGrowth=state.combatants.some(c=>c.activeEffects?.some(e=>e.enlargeSelfCarryReceipt));
    if(stagedGrowth&&(actor.position.x!==from.x||actor.position.y!==from.y)){
      logWalkedPath(state,actor,[{...actor.position}],opts);
      spendGeometryInterruptedMove(state,actor,context.interrupted,[{...actor.position}],geometryStartedInConvertedStandard);
      return "geometry-settled";
    }
    if (!opts.step && !firstWithdrawSquare && !skipLeaveCheck) {
      const leavesThreat = state.combatants.some(
        (e) =>
          e.team !== actor.team &&
          e.id !== actor.springTargetId &&
          canThreaten(e, state) &&
          isCombatThreatenedBy(
            state,
            from,
            actor.size,
            e.position,
            e.size,
            effectiveThreatReachFeet(e),
            elevationAt(state.map, from),
            combatantElevationFeet(state.map, e),
          ) &&
          !isCombatThreatenedBy(
            state,
            to,
            actor.size,
            e.position,
            e.size,
            effectiveThreatReachFeet(e),
            elevationAt(state.map, to),
            combatantElevationFeet(state.map, e),
          ),
      );
      const leaseReactor=state.combatants.find(e=>e.team!==actor.team&&e.id!==actor.springTargetId&&canThreaten(e,state)&&
        isPounceOverlapThreat(state,actor.id,e.id,from,e.position,effectiveThreatReachFeet(e),elevationAt(state.map,from),combatantElevationFeet(state.map,e)));
      if (leavesThreat||leaseReactor) {
        const result = provokeAoo(state, actor, from, rng, "saiu de quadrado ameaçado", {
          ...(!leavesThreat&&leaseReactor?{onlyLeaseReactorId:leaseReactor.id}:{}),
          aooMode: context.aooMode,
          interrupted: context.interrupted,
          remainingPath: path.slice(i - 1),
          moveOpts: opts,
          movement: true,
        });
        if (result !== "ok") {
          logWalkedPath(state, actor, traversed, opts);
          return result;
        }
      }
      if (!canAct(actor) && actor.hp <= 0) {
        logWalkedPath(state, actor, traversed, opts);
        return "stopped";
      }
      if (hasCondition(actor, "prone")) {
        logWalkedPath(state, actor, traversed, opts);
        return "prone";
      }
    }
    skipLeaveCheck = false;
    actor.facing = facingToward(from, to);
    actor.position = { ...to };
    syncRebukeSuppression(state);
    traversed.push({ ...to });
    if(!canAct(actor)&&actor.hp<=0){logWalkedPath(state,actor,traversed,opts);return "stopped";}
    // Reconcile AMF at each actual grounded step; do not continue stale path.
    if(stagedGrowth&&reconcileEnlargePersonSuppression(state,ev=>log(state,ev)).size>0){
      logWalkedPath(state,actor,traversed,opts);
      spendGeometryInterruptedMove(state,actor,context.interrupted,traversed,geometryStartedInConvertedStandard);
      log(state,{type:"info",actorId:actor.id,message:"Movimento interrompido pela alteração de tamanho; recalcule o próximo deslocamento."});
      return "geometry-settled";
    }
    if (hasCondition(actor, "rebuked")) { logWalkedPath(state, actor, traversed, opts); return "stopped"; }
    if (hasCondition(actor, "prone")) {
      logWalkedPath(state, actor, traversed, opts);
      return "prone";
    }
  }
  actor.movedThisTurn = !opts.step;
  if (traversed.length >= 2) {
    actor.facing = facingToward(traversed[traversed.length - 2], traversed[traversed.length - 1]);
  }
  logWalkedPath(state, actor, traversed, opts);
  return "ok";
}

function executeFlightMove(
  state: CombatState,
  actor: Combatant,
  flightPath: Position3D[],
  rng: Rng,
  context: {
    aooMode: AooMode;
    interrupted: CombatAction;
    step?: boolean;
    resume?: boolean;
  },
): { result: ProvokeResult; traversed: Position3D[] } {
  const traversed: Position3D[] = [{ ...flightPath[0]! }];
  let skipLeaveCheck = Boolean(context.resume);

  for (let i = 1; i < flightPath.length; i++) {
    const from = flightPath[i - 1]!;
    const to = flightPath[i]!;
    if (!context.step && !skipLeaveCheck) {
      const leavesThreat = state.combatants.some(
        (e) =>
          e.team !== actor.team &&
          e.id !== actor.springTargetId &&
          canThreaten(e, state) &&
          isCombatThreatenedBy(
            state,
            from,
            actor.size,
            e.position,
            e.size,
            effectiveThreatReachFeet(e),
            from.elevationFeet,
            combatantElevationFeet(state.map, e),
          ) &&
          !isCombatThreatenedBy(
            state,
            to,
            actor.size,
            e.position,
            e.size,
            effectiveThreatReachFeet(e),
            to.elevationFeet,
            combatantElevationFeet(state.map, e),
          ),
      );
      if (leavesThreat) {
        const res = provokeAoo(state, actor, { x: from.x, y: from.y }, rng, "saiu de espaço aéreo ameaçado", {
          aooMode: context.aooMode,
          interrupted: context.interrupted,
          remainingPath: flightPath.slice(i - 1).map((p) => ({ x: p.x, y: p.y })),
          remainingFlightPath: flightPath.slice(i - 1),
          fromElevationFeet: from.elevationFeet,
          moveOpts: { fly: true, ...(context.step ? { step: true } : {}) },
          movement: true,
        });
        if (res !== "ok") {
          return { result: res, traversed };
        }
      }
      if (!canAct(actor) && actor.hp <= 0) {
        return { result: "stopped", traversed };
      }
      if (hasCondition(actor, "prone")) {
        return { result: "prone", traversed };
      }
    }
    skipLeaveCheck = false;
    if (from.x !== to.x || from.y !== to.y) {
      actor.facing = normalizeHeading45(facingToward(from, to));
    }
    actor.position = { x: to.x, y: to.y };
    if (to.elevationFeet > elevationAt(state.map, to)) {
      actor.flight = {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: to.elevationFeet,
        headingDeg: normalizeHeading45(actor.facing),
        sourceKind: actor.flight?.sourceKind,
        sourceId: actor.flight?.sourceId,
        forwardMovedThisTurnFeet: actor.flight?.forwardMovedThisTurnFeet ?? 0,
        levelFeetSinceDescent: actor.flight?.levelFeetSinceDescent ?? 0,
        straightFeetSinceTurn: actor.flight?.straightFeetSinceTurn ?? 0,
      };
    } else {
      actor.flight = undefined;
    }
    syncRebukeSuppression(state);
    traversed.push({ ...to });
    if (hasCondition(actor, "rebuked")) return { result: "stopped", traversed };
    if (hasCondition(actor, "prone") || (!canAct(actor) && actor.hp <= 0)) {
      return { result: hasCondition(actor, "prone") ? "prone" : "stopped", traversed };
    }
  }
  return { result: "ok", traversed };
}

function finalizeFlightAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  validatedOverride?: ReturnType<typeof validateFlightActionRequest>,
): void {
  let profile = validatedOverride && validatedOverride.ok ? validatedOverride.profile : null;
  let validated = validatedOverride && validatedOverride.ok ? validatedOverride.validated : null;
  let intent: "takeoff" | "fly" | "land" | "hover" =
    validatedOverride && validatedOverride.ok
      ? validatedOverride.intent
      : (action.flightIntent ?? "fly");

  if (!profile || !validated) {
    // Retomada pós-AoO: `actor` já percorreu o trajeto até o destino; reconstrói métricas sobre `action.flightPath`.
    const path = action.flightPath;
    if (!path || path.length === 0) return;
    profile = getBestFlightCapability(actor, { inAntimagic: hasAntimagicSuppressionAt(state, actor) });
    if (!profile) return;
    const start = path[0]!;
    const end = path[path.length - 1]!;
    const startProbe: Combatant = {
      ...actor,
      position: { x: start.x, y: start.y },
      flight:
        start.elevationFeet > elevationAt(state.map, start)
          ? {
              schemaVersion: 1,
              mode: "flying",
              elevationFeet: start.elevationFeet,
              headingDeg: normalizeHeading45(actor.flight?.headingDeg ?? actor.facing),
              sourceKind: profile.capability.sourceKind,
              sourceId: profile.capability.sourceId,
              forwardMovedThisTurnFeet: actor.flight?.forwardMovedThisTurnFeet ?? 0,
              levelFeetSinceDescent: actor.flight?.levelFeetSinceDescent ?? 0,
              straightFeetSinceTurn: actor.flight?.straightFeetSinceTurn ?? 10,
            }
          : undefined,
    };
    const rechecked = validateFlightActionRequest(
      state,
      startProbe,
      { ...action, flightPath: path },
      flightHooks(),
    );
    if (rechecked.ok) {
      validated = rechecked.validated;
      intent = rechecked.intent;
    } else {
      const steps = Math.max(0, path.length - 1);
      const fallbackCost = Math.min(profile.effectiveSpeedFeet, Math.max(5, steps * 5));
      validated = {
        ok: true,
        path: path.map((p) => ({ ...p })),
        costFeet: fallbackCost,
        costHalfFeet: fallbackCost * 2,
        groundedAtEnd: end.elevationFeet <= elevationAt(state.map, end),
        finalState: {
          pos: { x: end.x, y: end.y },
          elevationFeet: end.elevationFeet,
          headingDeg: normalizeHeading45(actor.facing),
          costHalfFeet: fallbackCost * 2,
          diagParity: ((actor.diagonalsMoved ?? 0) % 2) as 0 | 1,
          forwardMovedFeet: (actor.flight?.forwardMovedThisTurnFeet ?? 0) + steps * 5,
          levelFeetSinceDescent: actor.flight?.levelFeetSinceDescent ?? 0,
          straightFeetSinceTurn: actor.flight?.straightFeetSinceTurn ?? 5,
          needsLevelBeforeAscent: Boolean(actor.flight?.needsLevelBeforeAscent),
          justTookOff: false,
        },
      };
    }
  }

  const fromElev = validated.path[0]!.elevationFeet;
  const end = validated.path[validated.path.length - 1]!;
  applyFlightStateAfterPath(state, actor, profile, validated);
  spendFlightBudget(
    actor,
    validated.costFeet,
    profile.effectiveSpeedFeet,
    effectiveSpeedFeet(actor),
    isSlowed(actor),
  );
  const path2d = validated.path.map((p) => ({ x: p.x, y: p.y }));
  state.lastMove = {
    actorId: actor.id,
    path: path2d,
    flightPath: validated.path.map((p) => ({ ...p })),
    tag: "fly",
  };
  const relAlt = Math.max(0, end.elevationFeet - elevationAt(state.map, end));
  const eventType =
    intent === "takeoff"
      ? "fly-takeoff"
      : intent === "land"
        ? "fly-land"
        : intent === "hover"
          ? "fly-hover"
          : "fly";
  log(state, {
    type: eventType,
    actorId: actor.id,
    path: path2d,
    flightPath: validated.path.map((p) => ({ ...p })),
    fromElevationFeet: fromElev,
    elevationFeet: end.elevationFeet,
    tag: "fly",
    message: formatFlightIntentLogMessage(
      actor,
      intent,
      fromElev,
      end.elevationFeet,
      validated.costFeet,
      profile.effectiveSpeedFeet,
      relAlt,
      formatMeters,
    ),
  });
  reconcileAntimagicFlightSuppression(state, rng, flightHooks());
}

function spendStandUp(actor: Combatant): void {
  actor.movedFeet = (actor.movedFeet ?? 0) + actor.speed;
  actor.movedThisTurn = true;
  actor.usedMove = true;
  clearAttackSequence(actor);
  if (hasCondition(actor, "staggered") || isSlowed(actor)) {
    actor.usedStandard = true;
    actor.moveLockedAfterStandard = true;
  }
}

function spendInterruptedMove(state: CombatState, actor: Combatant, action: CombatAction, traversed?: Position[]): void {
  if (action.type === "five-foot-step") {
    actor.fiveFootStepUsed = true;
    actor.usedMove = true;
    return;
  }
  clearAttackSequence(actor);
  if (action.type === "fly") {
    const profile = getBestFlightCapability(actor, { inAntimagic: hasAntimagicSuppressionAt(state, actor) });
    const flySpeed = profile?.effectiveSpeedFeet ?? effectiveSpeedFeet(actor);
    spendFlightBudget(actor, flySpeed, flySpeed, effectiveSpeedFeet(actor), isSlowed(actor));
    return;
  }
  if (action.type === "hop-up" || action.type === "jump-down" || action.type === "long-jump") {
    const edge = action.edgeId ? findEdge(state.map, action.edgeId) : undefined;
    spendHopMovement(actor, action.type === "jump-down" ? (edge?.traverseFeet ?? actor.speed) : HOP_UP_COST_FEET);
    if (action.type === "long-jump") state.lastMove = { actorId: actor.id, path: [{ ...actor.position }], tag: "long-jump" };
    return;
  }
  if (action.type === "climb") {
    const edge = action.edgeId ? findEdge(state.map, action.edgeId) : undefined;
    const cost = edge ? climbMovementCostFeet(edge, actor, Boolean(action.accelerated)) : actor.speed;
    if (edge?.requiresFreeHands) spendHopMovement(actor, cost);
    else spendClimbMoveAction(actor, cost);
    return;
  }
  if (action.type === "withdraw") {
    actor.usedMove = true;
    actor.usedStandard = true;
    actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(state, actor, traversed ?? action.path);
    actor.movedThisTurn = true;
    return;
  }
  if (action.type === "charge") {
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(state, actor, traversed ?? action.path);
    actor.movedThisTurn = true;
    return;
  }
  spendWalk(state, actor, traversed ?? action.path);
  if ((actor.movedFeet ?? 0) < actor.speed) {
    actor.movedFeet = actor.speed;
  }
  actor.movedThisTurn = true;
  actor.usedMove = true;
}

function threatenedByEnemy(state: CombatState, actor: Combatant): boolean {
  return state.combatants.some(
    (enemy) =>
      enemy.team !== actor.team &&
      canThreaten(enemy, state) &&
      isCombatantThreatenedBy(state, actor, enemy, effectiveThreatReachFeet(enemy)),
  );
}

/** Ground geometry invalidated a selected route. Debit the actual current
 * move-action band (not both bands, and not raw base speed). In this engine
 * usedMove indicates exhaustion of ALL movement, including a standard action
 * converted to movement; the first band may be spent while it stays false. */
function spendGeometryInterruptedMove(state:CombatState,actor:Combatant,action:CombatAction,traversed:Position[],startedInConvertedStandard:boolean):void{
  spendInterruptedMove(state,actor,action,traversed);
  if(action.type!=="move")return;
  const speed=effectiveSpeedFeet(actor);
  if(startedInConvertedStandard||actor.standardSpentByMove){
    actor.usedStandard=true;actor.standardSpentByMove=true;
    actor.movedFeet=Math.max(actor.movedFeet??0,speed*2);
  }else actor.movedFeet=Math.max(actor.movedFeet??0,speed);
  syncMoveFlag(actor);
}

function warlockInterruptedEquivalentLevel(actor:Combatant,action:CombatAction):number {
  if(action.type==="warlock-invocation")return getWarlockInvocation(action.abilityId??"")?.equivalentSpellLevel??0;
  return resolveEldritchBlastMetrics({effectiveInvokingLevel:actor.effectiveInvokingLevel??actor.warlockClassLevel??1,invocationCasterLevel:actor.invocationCasterLevel??1,hellfireWarlockLevel:actor.hellfireWarlockLevel??0,chaScore:abilityScore(actor,"cha"),shapeId:action.type==="eldritch-glaive"?"eldritch-glaive":action.shapeId,essenceId:action.essenceId,hellfire:action.hellfire}).equivalentSpellLevel;
}

/** After all opportunity reactions finish, one concentration check precedes
 * the original invocation. Human authority comes from the existing P3 host;
 * no user-supplied die, no post-failure Hellfire CON debit. */
function settleInterruptedWarlock(state:CombatState,actor:Combatant,action:CombatAction,rng:Rng,damage:number,level:number,allowPrompt:boolean):boolean {
  const name=action.type==="warlock-invocation"?getWarlockInvocation(action.abilityId??"")?.namePt??"Invocação":action.type==="eldritch-glaive"?"Glaive Mística":"Rajada Mística";
  let disrupted=false;
  if(damage>0){
    const dc=10+damage+level,bonus=concentrationBonus(actor);
    if(allowPrompt&&canAct(actor)&&state.interactiveRolls?.enabled&&!activeActionOptions?.bypassInteractivePrompt&&!activeActionOptions?.aiAuto&&shouldPromptInteractiveRollForCombatant(state,actor)){
      enqueuePendingRoll(state.interactiveRolls,{kind:"concentration",subkind:"post-aoo-invocation",actor,dieSides:20,bonus,modifiers:[{label:"Concentração",value:bonus}],dc,sourceRef:action.abilityId??action.type,title:"Concentração — Sofreu dano durante a invocação!",narrative:`${actor.name} sofreu ${damage} de dano. Role 1d20 para manter ${name} (CD ${dc}).`,nowMs:activeActionOptions?.nowMs,continuation:{kind:"combat-action-check",checkType:"post-aoo-warlock-concentration",action:structuredClone(action),effectiveSpellLevel:level,opportunityDamage:damage},blocksTurnProgression:true});
      return true;
    }
    const roll=rollD20(rng),total=roll+bonus;disrupted=total<dc;
    log(state,{type:"concentration",actorId:actor.id,dice:[{sides:20,value:roll}],bonus,dc,total,message:disrupted?`${actor.name} perde ${name} após sofrer ${damage} de dano (Concentração ${total} vs CD ${dc}).`:`${actor.name} mantém Concentração para ${name} (${total} vs CD ${dc}).`});
  }
  if(!disrupted&&canAct(actor)){
    if(action.type==="warlock-invocation")resolveWarlockUtilityAction(state,actor,action,rng,warlockHooks(),{skipConcentration:true});
    else if(action.type==="eldritch-blast")resolveEldritchBlastAction(state,actor,action,rng,warlockHooks(),{skipConcentration:true});
    else if(action.type==="eldritch-glaive")resolveEldritchGlaiveAction(state,actor,action,rng,warlockHooks(),{skipConcentration:true});
    else throw Error("Invocação interrompida inválida.");
  }
  if(action.type==="eldritch-glaive"){actor.usedFullRound=true;actor.usedStandard=true;actor.usedMove=true;}
  else spendStandardAction(actor);
  return false;
}

/** Narrow first prepared-spell slice: exact single-target missiles and
 * single cure/inflict spells, no special host, metamagic, Anyspell or long cast. */
function interruptedPreparedPlan(actor:Combatant,action:CombatAction):{entry:CombatPreparedSpellEntry;spellId:string;level:number}|null {
  if(!["cast","convert-cleric-cure","convert-cleric-inflict"].includes(action.type)||!action.spellId||action.continueCast||action.metamagic||action.targetIds?.length||(action.type!=="cast"&&!action.preparedEntryId))return null;
  const spell=getSpell(action.spellId),id=spell.id;
  if(!["magic-missile","cure-light-wounds","cure-moderate-wounds","cure-serious-wounds","cure-critical-wounds","inflict-light-wounds","inflict-moderate-wounds","inflict-serious-wounds","inflict-critical-wounds"].includes(id)||spell.completesNextTurn||(spell.castingTimeRounds??0)>1)return null;
  const conversion=action.type!=="cast";
  const entry=action.type==="convert-cleric-cure"?resolveClericCureConversion(actor,id,action.preparedEntryId):action.type==="convert-cleric-inflict"?resolveClericInflictConversion(actor,id,action.preparedEntryId):resolvePreparedEntryForCast(actor,id,action.preparedEntryId);
  if(!entry||(actor.preparedEntries??[]).filter(e=>e.entryId===entry.entryId).length!==1||entry.spent||entry.viaAnyspell||entry.preparedMetamagic||!entry.executable)return null;
  const level=conversion?(spell.levelsByList?.cleric??spell.level):(entry.nativeDomainCircle??spell.levelsByList?.[entry.progressionId]??spell.level);
  if(!Number.isSafeInteger(level)||level<0||!idiocyCastAbilityAllowed(actor,entry,level,conversion))return null;
  return {entry,spellId:id,level};
}
function settleInterruptedPrepared(state:CombatState,actor:Combatant,action:CombatAction,rng:Rng,damage:number,plan:NonNullable<ReturnType<typeof interruptedPreparedPlan>>,allowPrompt:boolean):boolean {
  const spell=getSpell(plan.spellId),dc=10+damage+plan.level,bonus=concentrationBonus(actor);
  if(damage>0&&allowPrompt&&canAct(actor)&&state.interactiveRolls?.enabled&&!activeActionOptions?.bypassInteractivePrompt&&!activeActionOptions?.aiAuto&&shouldPromptInteractiveRollForCombatant(state,actor)){
    enqueuePendingRoll(state.interactiveRolls,{kind:"concentration",subkind:"post-aoo-prepared",actor,dieSides:20,bonus,modifiers:[{label:"Concentração",value:bonus}],dc,sourceRef:plan.spellId,title:"Concentração — Sofreu dano ao conjurar!",narrative:`${actor.name} sofreu ${damage} de dano. Role 1d20 para manter ${spell.name} (CD ${dc}).`,nowMs:activeActionOptions?.nowMs,continuation:{kind:"combat-action-check",checkType:"post-aoo-prepared-concentration",action:{...structuredClone(action),preparedEntryId:plan.entry.entryId},preparedEntryId:plan.entry.entryId,spellId:plan.spellId,effectiveSpellLevel:plan.level,opportunityDamage:damage},blocksTurnProgression:true});return true;
  }
  let disrupted=false;
  if(damage>0){const roll=rollD20(rng),total=roll+bonus;disrupted=total<dc;log(state,{type:"concentration",actorId:actor.id,dice:[{sides:20,value:roll}],bonus,dc,total,message:disrupted?`${actor.name} perde ${spell.name} após sofrer ${damage} de dano (Concentração ${total} vs CD ${dc}).`:`${actor.name} mantém Concentração para ${spell.name} (${total} vs CD ${dc}).`});}
  if(disrupted)debitExactPreparedEntry(actor,plan.entry);
  else resolveSpell(state,actor,action,rng,{skipProvoke:true});
  spendCastActionForSpell(actor,action.spellId);
  return false;
}

function opportunityDamageBaseline(actor:Combatant){return {tempHp:actor.tempHp??0,nonlethal:actor.nonlethalDamage??0};}
function opportunityDamageSince(actor:Combatant,hpBefore?:number,baseline?:{tempHp:number;nonlethal:number}):number {
  return (hpBefore===undefined?0:Math.max(0,hpBefore-actor.hp))+(baseline?Math.max(0,baseline.tempHp-(actor.tempHp??0))+Math.max(0,(actor.nonlethalDamage??0)-baseline.nonlethal):0);
}

function finishInterruptedAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  initiatorHpBefore?: number,
  damageBaseline?: {tempHp:number;nonlethal:number},
): void {
  if (action.type === "move") {
    spendWalk(state, actor, action.path);
  } else if (action.type === "fly") {
    finalizeFlightAction(state, actor, action, rng);
  } else if (action.type === "five-foot-step") {
    actor.fiveFootStepUsed = true;
    actor.usedMove = true;
  } else if (action.type === "hop-up" || action.type === "jump-down" || action.type === "long-jump") {
    const edge = action.edgeId ? findEdge(state.map, action.edgeId) : undefined;
    const down = action.type === "jump-down";
    const long = action.type === "long-jump";
    if (edge && (long ? canPerformLongJump(state, actor, edge) : down ? canPerformJumpDown(state, actor, edge) : canPerformHop(state, actor, edge))) {
      if (long) resolveLongJump(state, actor, action, rng);
      else if (down) resolveJumpDown(state, actor, action, rng);
      else resolveHopUp(state, actor, action, rng);
    } else {
      spendInterruptedMove(state, actor, action);
    }
  } else if (action.type === "climb") {
    const edge = action.edgeId ? findEdge(state.map, action.edgeId) : undefined;
    if (canAct(actor) && actor.hp > 0 && !hasCondition(actor, "prone") &&
        (!edge?.requiresFreeHands || canPerformSupportedClimb(state, actor, edge, Boolean(action.accelerated)))) {
      resolveClimb(state, actor, action, rng);
    } else {
      spendInterruptedMove(state, actor, action);
    }
  } else if (action.type === "withdraw") {
    actor.usedMove = true;
    actor.usedStandard = true;
    actor.movedThisTurn = true;
    actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(state, actor, action.path);
    clearAttackSequence(actor);
  } else if(action.type==="throw-weapon"){
    if(canAct(actor))resolvePracticeThrow(state,actor,action,rng);
  } else if (action.type === "attack") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target) throw new Error("Alvo inválido");
    if (!canAct(actor)) {
      clearAttackSequence(actor);
      return;
    }
    resolveManualOrInitialAttack(state, actor, target, attack, action, rng);
  } else if (action.type === "full-attack") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target && !action.sequence?.length) throw new Error("Alvo inválido");
    if (!canAct(actor)) {
      clearAttackSequence(actor);
      return;
    }
    resolveBatchOrRemainingFullAttack(state, actor, target ?? actor, attack, action, rng, {
      aiAuto: activeActionOptions?.aiAuto,
    });
  } else if (action.type === "charge") {
    addCondition(actor, "charging");
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (target && canAct(actor)) {
      const pounce = isTacticsV2(state) ? findPounceAbility(actor) : null;
      const powerfulCharge = isTacticsV2(state) ? findPowerfulChargeAbility(actor) : null;
      if(hasFleshrakerLeapingPounce(state,actor)&&hasNaturalMultiAttack(actor)){
        const mark=state.log.length;
        log(state,{type:"monster-ability",actorId:actor.id,targetId:target.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,
          message:actor.name+" executa Bote Saltador: investida legal, ataques naturais e um Rasgar."});
        resolveNaturalFullAttack(state,actor,{type:"full-attack",actorId:actor.id,targetId:target.id,attackId:attack.id,grabIntent:action.grabIntent,damageMode:action.damageMode},rng,{charge:true});
        const rake=fleshrakerChargeRake(state,actor);
        if(rake&&state.status==="active"&&canAct(actor)&&isTargetableEnemy(target)&&!state.pendingAoo&&!state.pendingHellfireShield&&
           canCombatantMeleeReach(state,actor,target,effectiveAttackReachFeet(actor,rake))){
          resolveAttack(state,actor,target,rake,rng,{charge:true,skipProvoke:true,forbidExtraAttacks:true,grabIntent:"off",damageMode:action.damageMode});
        }
        if(state.status==="active"&&canAct(actor)&&action.grabIntent!=="off"&&hasFleshrakerPostChargeTripWitness(state,actor,target,mark)&&
          !tryTrainingPounceTrip(state,actor,target,rng,ev=>log(state,ev),activeActionOptions?.nowMs)){
          log(state,{type:"monster-ability",actorId:actor.id,targetId:target.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,tag:"fleshraker-trip-chain-manual",
            message:"Bote Saltador: Derrubar, depois Agarrar/Imobilizar, exigem adjudicação do Mestre; nenhum teste foi rolado automaticamente."});
        }
      } else if (pounce && hasNaturalMultiAttack(actor)) {
        log(state, {
          type: "monster-ability",
          actorId: actor.id,
          targetId: target.id,
          sourceAbilityId: pounce.id,
          message: `${actor.name} dá o ${pounce.name} sobre ${target.name} com ataque total!`,
        });
        resolveNaturalFullAttack(
          state,
          actor,
          { type: "full-attack", actorId: actor.id, targetId: target.id, grabIntent: action.grabIntent },
          rng,
          { charge: true },
        );
      } else if (powerfulCharge && powerfulCharge.effect.damage) {
        const baseAtk =
          actor.attacks.find((a) => powerfulCharge.attackIds?.includes(a.id)) ?? attack;
        const boostedAttack: AttackProfile = {
          ...baseAtk,
          name: `${baseAtk.name} (${powerfulCharge.name})`,
          damage: powerfulCharge.effect.damage,
          damageBonus: 0,
          strMultiplier: 0,
        };
        resolveAttack(state, actor, target, boostedAttack, rng, {
          charge: true,
          skipProvoke: true,
          grabIntent: action.grabIntent,
        });
      } else {
        resolveAttack(state, actor, target, attack, rng, {
          charge: true,
          skipProvoke: true,
          grabIntent: action.grabIntent,
          damageMode: action.damageMode,
        });
      }
    }
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(state, actor, action.path);
  } else if (action.type === "grapple-start") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    const queued = target ? resolveGrappleStart(state, actor, target, rng, { initiatorHpBefore }) : false;
    if (!queued) spendStandardAction(actor);
  } else if (action.type === "cast" || action.type === "convert-cleric-cure" || action.type === "convert-cleric-inflict") {
    const damage=opportunityDamageSince(actor,initiatorHpBefore,damageBaseline),plan=interruptedPreparedPlan(actor,action);
    if(plan){if(settleInterruptedPrepared(state,actor,action,rng,damage,plan,true))return;}
    else {resolveSpell(state,actor,action,rng,{skipProvoke:true});spendCastActionForSpell(actor,action.spellId);}
  } else if (action.type === "warlock-invocation" || action.type === "eldritch-blast" || action.type === "eldritch-glaive") {
    const opportunityDamage=opportunityDamageSince(actor,initiatorHpBefore,damageBaseline);
    const level=warlockInterruptedEquivalentLevel(actor,action);
    if(settleInterruptedWarlock(state,actor,action,rng,opportunityDamage,level,true))return;
  } else if (action.type === "use-item") {
    resolveItem(state, actor, action, rng);
    spendStandardAction(actor);
  } else if (action.type === "swap-weapon") {
    resolveSwap(state, actor, action);
  } else if (action.type === "stand-up") {
    if (canAct(actor) && actor.hp > 0) {
      removeCondition(actor, "prone");
      log(state, { type: "stand-up", actorId: actor.id, message: `${actor.name} se levanta.` });
    }
    spendStandUp(actor);
  }
  syncMoveFlag(actor);
}

function resumeAfterAoo(
  state: CombatState,
  rng: Rng,
  aooMode: AooMode,
): void {
  const pending = state.pendingAoo;
  if (!pending) return;
  const mover = state.combatants.find((c) => c.id === pending.moverId);
  if (!mover) {
    state.pendingAoo = undefined;
    return;
  }

  if (pending.remainingReactorIds.length > 0 && canAct(mover) && mover.hp > 0) {
    const result = provokeAoo(state, mover, pending.from, rng, pending.reason, {
      aooMode,
      interrupted: pending.interrupted,
      remainingPath: pending.remainingPath,
      remainingFlightPath: pending.remainingFlightPath,
      fromElevationFeet: pending.fromElevationFeet,
      remainingReactorIds: pending.remainingReactorIds,
      moveOpts: pending.moveOpts,
      movement:
        pending.reason === "saiu de quadrado ameaçado" ||
        pending.reason === "saiu de espaço aéreo ameaçado" ||
        pending.reason === "escalada em área ameaçada" ||
        pending.reason === "salto em área ameaçada",
      initiatorHpBefore: pending.initiatorHpBefore,
      initiatorDamageBaseline:pending.initiatorDamageBaseline,
      warlockEssencePauseAllowed: pending.warlockEssencePauseAllowed,
    });
    if (result === "paused") return;
    if (result === "stopped") {
      state.pendingAoo = undefined;
      reconcileAirborneAfterStateChange(state, mover, rng, flightHooks(), "abatido durante ataque de oportunidade no ar");
      return;
    }
    if (result === "prone") {
      state.pendingAoo = undefined;
      spendInterruptedMove(state, mover, pending.interrupted, state.lastMove?.path);
      reconcileAirborneAfterStateChange(state, mover, rng, flightHooks(), "derrubado durante ataque de oportunidade no ar");
      return;
    }
  } else {
    state.pendingAoo = undefined;
  }

  if (state.pendingAoo) state.pendingAoo = undefined;
  if (!canAct(mover) && mover.hp <= 0) {
    reconcileAirborneAfterStateChange(state, mover, rng, flightHooks(), "abatido no ar");
    return;
  }
  if (state.status !== "active") return;
  if (
    hasCondition(mover, "prone") &&
    (pending.remainingPath.length > 1 ||
      (pending.remainingFlightPath?.length ?? 0) > 1 ||
      pending.interrupted.type === "climb" ||
      pending.interrupted.type === "hop-up" ||
      pending.interrupted.type === "jump-down" ||
      pending.interrupted.type === "long-jump" ||
      pending.interrupted.type === "fly")
  ) {
    spendInterruptedMove(state, mover, pending.interrupted, pending.remainingPath.slice(0, 1));
    reconcileAirborneAfterStateChange(state, mover, rng, flightHooks(), "derrubado no ar");
    return;
  }

  if (pending.remainingFlightPath && pending.remainingFlightPath.length > 1) {
    const flightRes = executeFlightMove(state, mover, pending.remainingFlightPath, rng, {
      aooMode,
      interrupted: pending.interrupted,
      step: pending.moveOpts.step,
      resume: true,
    });
    if (flightRes.result === "prone") {
      spendInterruptedMove(state, mover, pending.interrupted);
      reconcileAirborneAfterStateChange(state, mover, rng, flightHooks(), "derrubado durante voo");
      return;
    }
    if (flightRes.result !== "ok") {
      if (flightRes.result === "stopped") {
        reconcileAirborneAfterStateChange(state, mover, rng, flightHooks(), "abatido durante voo");
      }
      return;
    }
  } else if (pending.remainingPath.length > 1) {
    const moveResult = executeMove(state, mover, pending.remainingPath, rng, pending.moveOpts, {
      aooMode,
      interrupted: pending.interrupted,
      resume: true,
    });
    if (moveResult === "prone") {
      spendInterruptedMove(state, mover, pending.interrupted, state.lastMove?.path);
      return;
    }
    if (moveResult !== "ok") return;
  }

  finishInterruptedAction(state, mover, pending.interrupted, rng, pending.initiatorHpBefore,pending.initiatorDamageBaseline);
}

function applyPendingReaction(
  state: CombatState,
  action: CombatAction,
  rng: Rng,
  aooMode: AooMode,
): void {
  const pending = state.pendingAoo;
  if (!pending) throw new Error("Não há ataque de oportunidade pendente");
  if (action.actorId !== pending.reactorId) {
    throw new Error("Não é a vez deste combatente reagir");
  }
  if (action.type !== "aoo" && action.type !== "decline-aoo") {
    throw new Error("Há um ataque de oportunidade pendente");
  }
  const reactor = state.combatants.find((c) => c.id === pending.reactorId);
  const mover = state.combatants.find((c) => c.id === pending.moverId);
  if (!reactor || !mover) throw new Error("Combatente da reação não encontrado");

  if (action.type === "aoo") {
    if (action.targetId && action.targetId !== mover.id) {
      throw new Error("Alvo inválido");
    }
    if (!canMakeAoo(reactor, state)) throw new Error("Ataque de oportunidade indisponível");
    breakHideWardForActor(state, reactor);
    if (resolveOneAoo(state, reactor, mover, rng, pending.reason, {pending: structuredClone(pending), mode: aooMode})) {
      state.pendingAoo = undefined;
      return;
    }
  } else {
    log(state, {
      type: "aoo-declined",
      actorId: reactor.id,
      targetId: mover.id,
      message: `${reactor.name} deixou passar o ataque de oportunidade.`,
    });
  }

  resumeAfterAoo(state, rng, aooMode);
}

/**
 * Internal single-wolf pilot bridge. Host-only full disclosure, no route or
 * registry. A real host must load and lock actual state, focus/inventory,
 * deity and scene geometry. Test-only callers are not production ingress.
 */
export interface SnaCanonicalEngineHost extends Pick<SummonCastHost,"readLocked"> {
  verifyDruidFocusAndOrigin(record:Readonly<SummonHostRecord>,actor:Readonly<Combatant>): {
    divineFocusVerified:true;divineNoDeity?:boolean;deityAlignment?:Combatant["alignment"];
  }|null;
  inspectGeometry(record:Readonly<SummonHostRecord>): (NonNullable<ReturnType<SummonCastCanonicalBridge["inspectGeometry"]>>&{brightLightingVerified:true})|null;
}
type SnaEnginePilotProposal={kind:"engine-pilot-proposal";executable:false;expectedRevision:number;nextRevision:number;state:CombatState;noOpReplay:boolean};
const snaEnginePilotProposals=new WeakSet<object>();
export function isConfirmedSnaEnginePilotProposal(v:object):boolean{return snaEnginePilotProposals.has(v);}
function confirmSnaEnginePilotProposal(state:CombatState,revision:number,noOp=false):SnaEnginePilotProposal{
  const freeze=(x:unknown):void=>{if(x&&typeof x==="object"&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze);}};
  const p={kind:"engine-pilot-proposal",executable:false,expectedRevision:revision,nextRevision:noOp?revision:revision+1,state:cloneState(state),noOpReplay:noOp} as const;
  freeze(p);snaEnginePilotProposals.add(p);return p;
}
function verifySnaEngineLocked(state:CombatState,loc:SummonHostLocator,host:SnaCanonicalEngineHost,system=false):LockedSummonCastRecord|null{
  const lock=host.readLocked(loc),r=lock?.record;
  if(!lock?.authorityValid||!r||r.sessionId!==loc.sessionId||r.encounterId!==loc.encounterId||r.casterTurn!==state.round||
    !Number.isSafeInteger(r.revision)||r.revision<0||r.revision>=Number.MAX_SAFE_INTEGER||
    (!system&&lock.visibilityPolicy!=="host-full-disclosure")||
    (system?!r.systemTransitionAuthorized:(!r.actorAuthorized||!r.lease.active||r.lease.actorId!==loc.actorId))||
    summonHostStateFingerprint(r.state)!==summonHostStateFingerprint(state))return null;
  const pilot=state.temporarySummonsHost?.enginePilot;
  if(pilot&&(!r.row||r.row.actionId!==loc.actionId||r.row.casterActorId!==loc.actorId||pilot.occurrenceId!==summonOccurrenceId(r.row)||
    pilot.pendingBoundary&&!hasSnaPilotBoundary(state)))return null;
  return lock;
}
function canonicalSnaHost(state:CombatState,loc:SummonHostLocator,host:SnaCanonicalEngineHost,system=false):SummonCastHost|null{
  const locked=verifySnaEngineLocked(state,loc,host,system);
  if(!locked)return null;
  const bridge:SummonCastCanonicalBridge={
    inspectStart:(r,actor,entryId)=>{
      const a=actor as Combatant,entry=resolveExactPreparedEntry(a,C3A_SPELL_ID,entryId,false);
      const progression=a.casterProgressions?.find(p=>p.listId==="druid");
      const focus=host.verifyDruidFocusAndOrigin(r,a);
      if(!entry||entry.progressionId!=="druid"||entry.circle!==1||entry.domainRestricted||entry.preparedMetamagic||entry.viaAnyspell||
        !progression||progression.caster!=="divine"||progression.casting!=="prepared"||progression.maxUnlockedCircle<1||
        !focus?.divineFocusVerified||!locked.reservedActorNamespace||!canAct(a)||!canStartFullRoundCast(a)||!canCastSpellInCurrentForm(a).allowed||
        effectiveAbilityScore(a,progression.spellAbility)<11||a.restraint||isGloballyGrappled(r.state,a.id)||isCombatantSilenced(r.state,a)||
        isCellSuppressedByAntimagic(r.state,a.position)||hasCondition(a,"deafened")||hasActiveBlink(a,visionMagicSuppressedAt(r.state,a)))return null;
      return {facts:{actionAndSlotAuthorized:true,componentsAvailable:true,canConcentrate:true,startEnvironmentVerified:true,
        actorIdNamespace:locked.reservedActorNamespace,casterLevelBeforeNegativeLevels:progression.casterLevel,
        effectiveCasterLevel:effectiveCasterLevelForSpell(a,entry),divineNoDeity:focus.divineNoDeity,deityAlignment:focus.deityAlignment},
        threat:threatenedByEnemy(r.state,a)?"threatened":"clear",exactSlotAuthorized:true,fullRoundAvailable:true,divineFocusVerified:true};
    },
    inspectGeometry:r=>{const g=host.inspectGeometry(r);return g?.brightLightingVerified?g:null;},
    inspectCompletion:r=>{
      const row=r.row,pilot=r.state.temporarySummonsHost?.enginePilot;
      if(!row||!pilot||pilot.occurrenceId!==summonOccurrenceId(row)||pilot.startRevision!==row.start.expectedRevision+1)return null;
      const actor=r.state.combatants.find(c=>c.id===row.casterActorId),pending=actor?.pendingSpellCast;
      // The marker was installed at canonical debit. Its absence after
      // actual engine actions is a recorded interruption (damage/silence/
      // incapacity). No Count die; pending checks cannot be silently passed.
      if(!actor||!pending)return {uninterrupted:false,concentrationSucceeded:false,countLedgerVerified:true};
      if(!pending.summonHostPilot||pending.spellId!==C3A_SPELL_ID||pending.preparedEntryId!==row.preparedEntryId||
        pending.startedRound!==row.start.casterTurn||pending.spellLevel!==1||pending.casterLevel!==row.start.casterLevel||
        pending.pendingDamageChecks?.length)return null;
      // Unsupported component/focus/form changes mid-cast need adjudication,
      // not a falsely successful or automatically failed deafness check.
      if(hasCondition(actor,"deafened")||hasActiveBlink(actor,visionMagicSuppressedAt(r.state,actor))||
        isCellSuppressedByAntimagic(r.state,actor.position)||!canCastSpellInCurrentForm(actor).allowed||
        isGloballyGrappled(r.state,actor.id)||!host.verifyDruidFocusAndOrigin(r,actor)?.divineFocusVerified)return null;
      const maintained=canAct(actor)&&!isCombatantSilenced(r.state,actor);
      return {uninterrupted:maintained,concentrationSucceeded:maintained,countLedgerVerified:true};
    },
    prepareCanonicalDebit:(before,spend)=>{
      if(!("entryId" in spend)||spend.progressListId!=="druid")return null;
      const actor=structuredClone(before) as Combatant,entry=resolveExactPreparedEntry(actor,C3A_SPELL_ID,spend.entryId,false);
      if(!entry||entry.progressionId!=="druid"||entry.circle!==1||entry.domainRestricted||entry.viaAnyspell||entry.preparedMetamagic||!canStartFullRoundCast(actor))return null;
      debitExactPreparedEntry(actor,entry);spendFullRoundCastAction(actor);return actor;
    },
  };
  return {readLocked:l=>verifySnaEngineLocked(state,l,host,system),canonical:bridge};
}
export function prepareVerifiedSnaEngineStart(state:CombatState,input:SummonHostLocator&{preparedEntryId:string},host:SnaCanonicalEngineHost):SnaEnginePilotProposal|null{
  const canonical=canonicalSnaHost(state,input,host);if(!canonical)return null;
  const p=prepareSnaOneWolfStart(input,canonical);if(p.kind!=="prepared-transaction")return null;
  if(p.noOpReplay)return p.state.temporarySummonsHost?.enginePilot?confirmSnaEnginePilotProposal(p.state,p.expectedRevision,true):null;
  const next=cloneState(p.state),row=Object.values(next.temporarySummonsHost!.occurrences).find(o=>o.row.actionId===input.actionId&&o.row.casterActorId===input.actorId)?.row;
  const actor=next.combatants.find(c=>c.id===input.actorId);
  if(!row||!actor||actor.pendingSpellCast)return null;
  next.temporarySummonsHost={...next.temporarySummonsHost!,enginePilot:{schemaVersion:1,occurrenceId:summonOccurrenceId(row),startRevision:p.nextRevision}};
  actor.pendingSpellCast={summonHostPilot:true,spellId:C3A_SPELL_ID,preparedEntryId:row.preparedEntryId,casterLevel:row.start.casterLevel,spellAbility:"wis",spellLevel:1,
    startedRound:next.round,lastChanneledRound:next.round,roundsTotal:1,roundsCompleted:1};
  log(next,{type:"cast",actorId:actor.id,tag:"sna-host-pilot",message:`${actor.name} inicia Invocar Aliado da Natureza I (1 rodada).`});
  return confirmSnaEnginePilotProposal(next,p.expectedRevision);
}
function settleSnaMarker(p:ReturnType<typeof prepareSnaOneWolfCompletion>,input:SummonHostLocator):SnaEnginePilotProposal|null{
  if(p.kind!=="prepared-transaction")return null;
  if(p.noOpReplay)return confirmSnaEnginePilotProposal(p.state,p.expectedRevision,true);
  const next=cloneState(p.state),actor=next.combatants.find(c=>c.id===input.actorId);
  if(actor?.pendingSpellCast?.summonHostPilot)delete actor.pendingSpellCast;
  return confirmSnaEnginePilotProposal(next,p.expectedRevision);
}
export function prepareVerifiedSnaEngineCompletion(state:CombatState,input:SummonHostLocator&{position:Position},host:SnaCanonicalEngineHost):SnaEnginePilotProposal|null{
  if(!state.temporarySummonsHost?.enginePilot)return null;
  const canonical=canonicalSnaHost(state,input,host);if(!canonical)return null;
  const result=prepareSnaOneWolfCompletion(input,canonical);
  if(!hasSnaPilotBoundary(state)&&(result.kind!=="prepared-transaction"||!result.noOpReplay))return null;
  return settleSnaMarker(result,input);
}
/** Host-only explicit adjudication to abandon an already-spent cast.
 * Never chooses a creature, refunds a slot, or resolves a pending check.
 * A separate sealed lifecycle settlement removes the record at this boundary. */
export function prepareVerifiedSnaEngineAbandonCast(state:CombatState,input:SummonHostLocator,host:SnaCanonicalEngineHost):SnaEnginePilotProposal|null{
  const lock=verifySnaEngineLocked(state,input,host,true),row=lock?.record.row;
  if(!lock||!row||lock.record.revision!==input.expectedRevision||!state.temporarySummonsHost?.enginePilot||
    state.status!=="active"||hasBlockingPendingRolls(state)||hasPendingCombatResolution(state)||
    replayAuthoritativeSummonLifecycle(row)?.kind!=="casting")return null;
  const next=cloneState(state),caster=next.combatants.find(c=>c.id===row.casterActorId);
  if(!caster?.pendingSpellCast?.summonHostPilot)return null;
  cancelPendingSpellCast(next,caster,"conjuração abandonada por adjudicação do Mestre");
  if(!hasSnaPilotBoundary(next))markSnaPilotBoundary(next,"mid-turn");
  return confirmSnaEnginePilotProposal(next,input.expectedRevision);
}
export function prepareVerifiedSnaEngineSystemTransition(state:CombatState,input:SummonHostLocator,host:SnaCanonicalEngineHost):SnaEnginePilotProposal|null{
  if(!state.temporarySummonsHost?.enginePilot)return null;
  const canonical=canonicalSnaHost(state,input,host,true);if(!canonical)return null;
  const result=prepareSnaOneWolfSystemTransition(input,canonical);
  if(state.status==="active"&&!hasSnaPilotBoundary(state)&&(result.kind!=="prepared-transaction"||!result.noOpReplay))return null;
  return settleSnaMarker(result,input);
}
/** Explicit encounter closure by the authorized GM store, with no fake
 * victory/loss or new roll. The host must stamp the real closing boundary in
 * the same locked command that finalizes the encounter/session. */
export function prepareVerifiedSnaEngineEncounterClose(state:CombatState,input:SummonHostLocator,host:SnaCanonicalEngineHost):SnaEnginePilotProposal|null{
  const lock=verifySnaEngineLocked(state,input,host,true),row=lock?.record.row;
  if(!lock||!row||lock.boundary!=="encounter-ended"||lock.record.revision!==input.expectedRevision||!state.temporarySummonsHost?.enginePilot||
    hasBlockingPendingRolls(state)||hasPendingCombatResolution(state))return null;
  const plan=replayAuthoritativeSummonLifecycle(row);if(!plan)return null;
  let next=cloneState(state);
  if(plan.kind==="casting"||plan.kind==="completed"&&plan.actors.length){
    const canonical=canonicalSnaHost(state,input,host,true);if(!canonical)return null;
    const result=prepareSnaOneWolfSystemTransition(input,canonical),settled=settleSnaMarker(result,input);if(!settled||settled.noOpReplay)return null;
    next=cloneState(settled.state);
  }
  if(next.combatants.some(c=>c.temporarySummon||c.pendingSpellCast?.summonHostPilot))return null;
  const {enginePilot,scheduler,...tombstones}=next.temporarySummonsHost!;void enginePilot;void scheduler;
  next.temporarySummonsHost=tombstones;
  return confirmSnaEnginePilotProposal(next,input.expectedRevision);
}
function withSnaPilotToken<T>(revision:number,run:(token:SnaEnginePilotToken)=>T):T{
  const old=activeActionOptions,token={revision};snaEnginePilotTokens.add(token);
  activeActionOptions={...old,snaEnginePilotToken:token};
  try{return run(token);}finally{activeActionOptions=old;snaEnginePilotTokens.delete(token);}
}
/** Exact detection from the temporary actor's OWN profile, never caster
 * shared vision or GM override. Bright lighting is an explicit pilot scope.
 * No precise scent/blindsense target inferred. */
export function getVerifiedSnaPilotPerceivedEnemyIds(state:CombatState,loc:SummonHostLocator,host:SnaCanonicalEngineHost):Set<string>|null{
  const lock=verifySnaEngineLocked(state,loc,host,true);
  if(!lock||lock.visibilityPolicy!=="host-full-disclosure"||lock.record.revision!==loc.expectedRevision||
    !host.inspectGeometry(lock.record)?.brightLightingVerified||!state.temporarySummonsHost?.enginePilot)return null;
  const actorId=currentSummonSubturnActorId(state),actor=state.combatants.find(c=>c.id===actorId);
  if(!actor)return null;
  const observer=combatantVisionObserver(state.map,actor,undefined,state);
  const visual={enabled:false,width:state.map.width,height:state.map.height,cells:new Uint8Array(state.map.width*state.map.height).fill(4)};
  return new Set(state.combatants.filter(target=>target.team!==actor.team&&target.hp>0&&hasCombatantLineOfSight(state,actor,target)&&
    isTargetPreciselyDetected({map:state.map,observer,visualProjection:visual,combat:state,gmOverride:{forcedVisible:[],forcedHidden:[]},
      target:{position:target.position,size:target.size,elevationFeet:combatantElevationFeet(state.map,target),invisible:isInvisibleInCombat(state,target)}})).map(c=>c.id));
}
/** Host advances actual canonical actions, only after boundary settlements.
 * No public action can drive a state with enginePilot marker. */
export function applyVerifiedSnaEngineHostAction(state:CombatState,loc:SummonHostLocator,host:SnaCanonicalEngineHost,action:CombatAction,options:Omit<ApplyActionOptions,"snaEnginePilotToken">={}):SnaEnginePilotProposal|null{
  const lock=verifySnaEngineLocked(state,loc,host,true);
  if(!lock||lock.visibilityPolicy!=="host-full-disclosure"||!state.temporarySummonsHost?.enginePilot||lock.record.revision!==loc.expectedRevision||state.status!=="active")return null;
  const decision=prepareSummonSubturn(loc.expectedRevision,{readCurrent:()=>({state,revision:loc.expectedRevision,boundary:"before-anchor"})});
  const pending=hasBlockingPendingRolls(state)||hasPendingCombatResolution(state);
  if((hasSnaPilotBoundary(state)||decision.kind==="blocked")&&!pending)return null;
  if(state.temporarySummonsHost.scheduler?.phase==="acting"&&(decision.kind==="lifecycle"||decision.kind==="blocked")&&!pending)return null;
  // Existing P3/AoO legality is still enforced by applyAction. Do not allow
  // an ordinary action to bypass paused mandatory resolution.
  if(pending&&!["resolve-roll","resolve-rolls-batch","aoo","decline-aoo","hellfire-shield-react","decline-hellfire-shield"].includes(action.type))return null;
  const current=pending?undefined:currentActor(state),casting=current?.pendingSpellCast;
  if(!pending&&casting?.summonHostPilot&&action.type!=="end-turn")return null;
  if(!pending&&current?.temporarySummon){
    const visible=getVerifiedSnaPilotPerceivedEnemyIds(state,loc,host);
    if(!visible||!["attack","full-attack","move","five-foot-step","charge","total-defense","end-turn"].includes(action.type)||
      action.targetId&&!visible.has(action.targetId)||action.targetIds?.some(id=>!visible.has(id))||
      action.sequence?.some(step=>!visible.has(step.targetId))||
      !visible.size&&["attack","full-attack","charge","move","five-foot-step"].includes(action.type))return null;
  }
  const next=withSnaPilotToken(loc.expectedRevision,token=>{
    // A normal, single melee attack selected by the sealed host automatic
    // policy may declare the template's one daily use. The target must be
    // precisely perceived and the instantiated template has a private receipt.
    if(!pending&&current?.temporarySummon&&action.type==="attack"&&!action.style&&!current.attackSequence&&action.targetId&&action.damageMode!=="nonlethal"){
      const a=current.attacks.find(x=>x.id===action.attackId);
      if(a&&["melee","natural"].includes(a.kind)) token.smite={actorId:current.id,targetId:action.targetId,attackId:a.id,occurrenceId:current.temporarySummon.occurrenceId};
    }
    return applyAction(state,action,{...options,snaEnginePilotToken:token});
  });
  // If the wolf was slain mid-turn, stop the host before another action.
  // Canonical lifecycle cleanup then resumes the same normal turn without
  // repeating its initial ticks.
  if(next.status==="active"&&!hasSnaPilotBoundary(next)&&!hasBlockingPendingRolls(next)&&!hasPendingCombatResolution(next)){
    const d=prepareSummonSubturn(loc.expectedRevision,{readCurrent:()=>({state:next,revision:loc.expectedRevision,boundary:"within-subturn"})});
    if(d.kind==="lifecycle"&&(d.operation==="slain"||d.operation==="interrupt"))markSnaPilotBoundary(next,"mid-turn");
  }
  return confirmSnaEnginePilotProposal(next,loc.expectedRevision);
}
/** Host boundary tick: C2 cursor CAS and the actual canonical skipInactive
 * pre-turn path. The anchor remains in initiative and ticks only after the
 * summoned actor's finalized subturn; no extra initiative or round. */
export function prepareVerifiedSnaEngineBoundary(state:CombatState,loc:SummonHostLocator,host:SnaCanonicalEngineHost):SnaEnginePilotProposal|null{
  const lock=verifySnaEngineLocked(state,loc,host,true);
  if(!lock||lock.visibilityPolicy!=="host-full-disclosure"||!state.temporarySummonsHost?.enginePilot||!hasSnaPilotBoundary(state)||lock.record.revision!==loc.expectedRevision||lock.boundary!=="before-anchor")return null;
  const d=prepareSummonSubturn(loc.expectedRevision,{readCurrent:()=>({state,revision:loc.expectedRevision,boundary:"before-anchor"})});
  if(d.kind!=="cursor"&&!["anchor-ready"].includes(d.kind))return null;
  if(d.kind==="cursor"&&!isConfirmedSummonSchedulerDecision(d))return null;
  const next=cloneState(d.kind==="cursor"?d.state:state),rng=restoreRng(next.rngState),boundaryKind=state.temporarySummonsHost.enginePilot.pendingBoundary?.kind;
  clearSnaPilotBoundary(next);
  if(boundaryKind!=="mid-turn"||d.kind==="cursor"){
    withSnaPilotToken(loc.expectedRevision,()=>skipInactive(next,rng));next.rngState=rng.state();
  }
  checkEnd(next);
  return confirmSnaEnginePilotProposal(next,loc.expectedRevision);
}

/** Scoped Mesa self-only pilot; the host proves ownership, revision and source. */
export function beginVerifiedHideWardSelfCast(
  state: CombatState, input: { actorId: string; entryId: string; castId: string; authorizedHost: boolean; nowMs: number },
): CombatState {
  const actor = state.combatants.find(c => c.id === input.actorId);
  if (!input.authorizedHost || !actor?.ownerId || actor.team !== "party" || actor.pendingSpellCast ||
      !canAct(actor) || !hasStandardAction(actor) || !canCastSpellInCurrentForm(actor).allowed ||
      !actor.turnUndeadHasHolySymbol || hasCondition(actor, "deafened") || isCombatantSilenced(state, actor) ||
      isGloballyGrappled(state, actor.id) || threatenedByEnemy(state, actor) ||
      state.combatants.some(c=>c.ownerId && c.id!==actor.id && (c.undead || /\bundead\b/i.test(c.creatureType??""))) ||
      actor.activeEffects?.some(e => e.effectSpecId === HIDE_WARD_EFFECT)) throw Error("Conjuração indisponível.");
  const plan = prepareHideWard(state, { casterId: actor.id, entryId: input.entryId, castId: input.castId,
    authorizedSourceAndAction: true, targets: [{ id: actor.id, willingVerified: true }] });
  if (!plan) throw Error("Conjuração indisponível.");
  const next = cloneState(state);
  const caster = next.combatants.find(c => c.id === actor.id)!;
  const entry = caster.preparedEntries!.find(e => e.entryId === input.entryId)!;
  entry.spent = true;
  const legacy = caster.spells.find(e => e.id === entry.spellId && e.remaining > 0);
  if (legacy) legacy.remaining -= 1;
  spendStandardAction(caster);
  // SRD: a creature's own spell resistance never interferes with its own magic.
  const ward = settleHideWard(plan, 0, { castId: plan.castId, entryId: plan.entryId, paidOnce: true, completed: true,
    recipients: [{ id: caster.id, harmlessWillSatisfied: true, srSatisfied: true }] });
  if (!ward) throw Error("Conjuração indisponível.");
  applyActiveEffect(caster, { id: "hide-ward:" + plan.castId, effectSpecId: HIDE_WARD_EFFECT,
    sourceActorId: caster.id, appliedRound: next.round, conditions: [], durationKind: "minutes",
    durationSeconds: plan.durationSeconds, remainingSeconds: plan.durationSeconds,
    durationRounds: plan.durationSeconds / 6, remainingRounds: plan.durationSeconds / 6,
    casterLevel: plan.casterLevel, dispellable: true, school: "abjuration", sourceLabel: "Magia",
    label: "Esconder-se dos Mortos-Vivos", hideWardPrivate: { ward },
  });
  enqueueHideWardObserverSaves(next, input.nowMs);
  log(next, { type: "cast", actorId: caster.id, message: caster.name + " conjura Esconder-se dos Mortos-Vivos (em si)." });
  return next;
}

/** Internal Mesa-only self-cast. No public command, registry or CTA. The host
 * coordinates owner/GM authority, CAS and idempotency before calling this. */
export function beginVerifiedInvisibilityPurgeSelfCast(state:CombatState,input:{actorId:string;entryId:string;castId:string;authorizedHost:boolean}):CombatState {
  const actor=state.combatants.find(c=>c.id===input.actorId);
  if(!input.authorizedHost||!input.castId||state.status!=="active"||state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||state.interactiveRolls.phase!=="combat"||
    hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||state.initiative[state.turnIndex]?.id!==input.actorId||!actor?.ownerId||actor.team!=="party"||actor.pendingSpellCast||
    !canAct(actor)||!hasStandardAction(actor)||!canCastSpellInCurrentForm(actor).allowed||hasCondition(actor,"deafened")||isCombatantSilenced(state,actor)||
    isGloballyGrappled(state,actor.id)||threatenedByEnemy(state,actor)||hasAntimagicSuppressionAt(state,actor))throw Error("Conjuração indisponível.");
  const progression=actor.casterProgressions?.find(p=>p.listId==="cleric"&&p.casting==="prepared"&&p.caster==="divine");
  const entry=actor.preparedEntries?.find(e=>e.entryId===input.entryId);
  if(!progression||progression.maxUnlockedCircle<3||!Number.isSafeInteger(progression.casterLevel)||progression.casterLevel<1||effectiveAbilityScore(actor,progression.spellAbility)<13||
    !entry||entry.spent||entry.spellId!=="invisibility-purge"||entry.progressionId!=="cleric"||entry.circle!==3||entry.domainRestricted||entry.viaAnyspell||entry.preparedMetamagic||
    actor.activeEffects?.some(e=>e.id===`purge:${input.castId}`))throw Error("Conjuração indisponível.");
  const next=cloneState(state),caster=currentActor(next),selected=caster.preparedEntries!.find(e=>e.entryId===input.entryId)!;
  const effect=makeInvisibilityPurgeEffect({effectId:`purge:${input.castId}`,sourceActorId:caster.id,casterLevel:Math.max(1,progression.casterLevel-activeNegativeLevels(caster)),appliedRound:next.round,rulesVersion:effectiveRulesVersion(next)});
  selected.spent=true;
  const legacy=caster.spells.find(e=>e.id===selected.spellId&&e.remaining>0);if(legacy)legacy.remaining--;
  spendStandardAction(caster);
  // Separate overlapping receipts: max reach is evaluated per live aura, not pooled.
  caster.activeEffects=[...(caster.activeEffects??[]),effect];
  log(next,{type:"cast",actorId:caster.id,message:`${caster.name} conjura Purga de Invisibilidade (em si).`});
  return next;
}

/** Private Spell Storing loading adapter. Only called by the synthetic Mesa
 * store after authenticating owner/GM and the exact weapon in the same locked
 * transaction. Conservative first recorte: Wizard C1, no ASF, no AoO or check
 * needed; never perform an extra touch attack or call generic skipSpend. */
export function beginVerifiedSpellStorageLoad(state:CombatState,input:{actorId:string;entryId:string;instanceId:string;authorizedHost:boolean}):CombatState{
  const actor=state.combatants.find(c=>c.id===input.actorId);
  if(input.authorizedHost!==true||!input.instanceId||state.status!=="active"||state.endPolicy!=="manual-gm"||!state.interactiveRolls?.enabled||state.interactiveRolls.phase!=="combat"||
    hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||state.initiative[state.turnIndex]?.id!==input.actorId||!actor?.ownerId||actor.team!=="party"||actor.kind!=="pc"||actor.pendingSpellCast||actor.attackSequence||
    !canAct(actor)||hasCondition(actor,"disabled")||!hasStandardAction(actor)||actor.usedStandard||actor.usedFullRound||actor.activeTransformation||actor.meldedEquipment||!canCastSpellInCurrentForm(actor).allowed||
    hasCondition(actor,"deafened")||isCombatantSilenced(state,actor)||isGloballyGrappled(state,actor.id)||threatenedByEnemy(state,actor)||hasAntimagicSuppressionAt(state,actor)||
    (actor.arcaneSpellFailurePercent??0)!==0||actor.spellcasting!=="prepared")throw Error("Conjuração indisponível.");
  const progresses=actor.casterProgressions?.filter(p=>p.listId==="wizard")??[],progression=progresses[0];
  const entry=resolveExactPreparedEntry(actor,"shocking-grasp",input.entryId,true);
  if(progresses.length!==1||!progression||progression.casting!=="prepared"||progression.caster!=="arcane"||progression.maxUnlockedCircle<1||progression.spellAbility!=="int"||!Number.isSafeInteger(progression.casterLevel)||progression.casterLevel<1||
    effectiveAbilityScore(actor,"int")<11||!entry||entry.progressionId!=="wizard"||entry.circle!==1||entry.domainRestricted||entry.viaAnyspell||entry.preparedMetamagic||!idiocyCastAbilityAllowed(actor,entry,1))throw Error("Conjuração indisponível.");
  const next=cloneState(state),caster=currentActor(next),selected=resolveExactPreparedEntry(caster,"shocking-grasp",input.entryId,true)!;
  debitExactPreparedEntry(caster,selected);
  spendStandardAction(caster);
  syncMoveFlag(caster);
  log(next,{type:"cast",actorId:caster.id,message:`${caster.name} carrega uma magia em sua arma.`});
  return next;
}

/** Private detached first strike/discharge bridge, no public action or route.
 * Exact C1 Toque Chocante only, CL>=5 so both item CL12 and stored CL
 * give the same capped 5d6. No target SR in this first bridge: the manual
 * item RM continuation must be modelled before other targets are admitted.
 * Caller must hold campaign+run+ledger lock, disallow other actions when
 * pending, derive evidence internally and commit run+ledger together. */
function storageBridgeEvidence(state:CombatState,auth:SpellStorageAuthority,ledger:SpellStoragePreview,items:InstanceEvidence["items"]){
  const actor=state.combatants.find(x=>x.id===auth.actorId);
  const item=items.find(x=>x.instanceId===ledger.instanceId);
  if(state.status!=="active"||state.endPolicy!=="manual-gm"||state.interactiveRolls?.phase!=="combat"||
    hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||!actor||state.initiative[state.turnIndex]?.id!==actor.id||
    !canAct(actor)||hasCondition(actor,"disabled")||actor.attackSequence||actor.activeTransformation||actor.meldedEquipment||
    hasAntimagicSuppressionAt(state,actor)||!item||item.composition?.specialAbilityIds.length!==1||
    item.composition.specialAbilityIds[0]!==SPELL_STORING_ID||!ledger.charge||ledger.charge.loadCasterLevel<5||
    hasFeat(actor,"cleave")||hasFeat(actor,"great-cleave")||actor.pendingSpellCast)throw Error("Arma armazenadora indisponível.");
  const source={actor,items};
  if(!projectSpellStoragePreviewForOwner(ledger,auth,source))throw Error("Arma armazenadora indisponível.");
  return source;
}
function storageTarget(state:CombatState,source:Combatant,targetId:string,cl:number){
  const target=state.combatants.find(x=>x.id===targetId);
  // Ownerless visible target. Incorporeal creatures, SR and effects
  // that can prompt a check during the strike remain manual.
  if(!target||target.ownerId||target.team===source.team||target.kind==="pc"||target.hp<=0||
    !isTargetableEnemy(target)||incorporealTarget(target)||target.pendingSpellCast||
    hasAntimagicSuppressionAt(state,target)||(effectiveSpellResistance(target,{inAntimagic:false})>0&&cl!==12)||
    !seekingTargetPerceived(state,source,target))throw Error("Alvo indisponível.");
  return target;
}
export function beginVerifiedSpellStorageStrike(state:CombatState,auth:SpellStorageAuthority,ledger:SpellStoragePreview,items:InstanceEvidence["items"],input:{runId:string;hitId:string;targetId:string;nowMs:number}){
  const source=storageBridgeEvidence(state,auth,ledger,items);
  const actor=source.actor,target=storageTarget(state,actor,input.targetId,ledger.charge!.loadCasterLevel),attack=actor.attacks.find(a=>a.id===actor.weaponItemId);
  if(ledger.pending||actor.usedStandard||actor.usedFullRound||!hasStandardAction(actor)||!attack||attack.kind!=="melee"||attack.unarmed||
    canStartFullAttack(actor).allowed&&buildCanonicalAttackSequenceSlots(state,actor,attack).slots.length>1||
    state.actionLog.some(a=>a.actionId===input.hitId)||storageStrikeWitness)throw Error("Ataque indisponível.");
  let witness=0;
  try{
    storageStrikeWitness=(actorId,targetId,attackId,dealt)=>{
      if(actorId===actor.id&&targetId===target.id&&attackId===attack.id){
        if(witness)throw Error("Múltiplos golpes não homologados.");
        witness=dealt;
      }
    };
    const next=applyAction(state,{type:"attack",actorId:actor.id,targetId:target.id,attackId:attack.id,actionId:input.hitId,damageMode:"lethal"},{nowMs:input.nowMs});
    if(!witness)return {combat:next,ledger};
    // If a strike ended combat, incapacitated the target or generated a
    // different continuation, do not silently consume an item or invent
    // another strike. This first bridge refuses to offer and keeps charge.
    const afterActor=next.combatants.find(x=>x.id===actor.id),afterTarget=next.combatants.find(x=>x.id===target.id);
    if(next.status!=="active"||next.round!==state.round||next.turnIndex!==state.turnIndex||!afterActor||!afterTarget||
      afterTarget.hp<=0||!canAct(afterActor)||hasPendingCombatResolution(next)||hasBlockingPendingRolls(next)||afterActor.attackSequence)return {combat:next,ledger};
    const offered=offerSpellStorageDischarge(ledger,auth,{actor:afterActor,items},{opId:input.hitId,expectedRevision:ledger.revision},{
      hitId:input.hitId,runId:input.runId,targetId:target.id,weaponInstanceId:ledger.instanceId,attackProfileId:attack.id,actorId:actor.id,landed:true,
      damageAfterMitigation:witness,actualCreature:true,targetEligibleAfterHit:true,antimagicSuppressed:false,continuationHeld:true,
      ...(state.interactiveRolls?.timerMode==="timed-10s"&&!state.interactiveRolls.timerPaused?{deadlineAtMs:input.nowMs+10000}:{})});
    if(!offered.ok)throw Error("Arma armazenadora indisponível.");
    next.privateSpellStorageDrainMarker=true;
    return {combat:next,ledger:offered.state};
  }finally{storageStrikeWitness=undefined;}
}
export function decideVerifiedSpellStorageStrike(state:CombatState,auth:SpellStorageAuthority,ledger:SpellStoragePreview,items:InstanceEvidence["items"],input:{runId:string;hitId:string;opId:string;approve:boolean;nowMs?:number}){
  const source=storageBridgeEvidence(state,auth,ledger,items),actor=source.actor;
  const pending=ledger.pending;
  const latest=state.actionLog.at(-1);
  if(!pending||pending.runId!==input.runId||pending.hitId!==input.hitId||!latest||latest.type!=="attack"||
    latest.actionId!==input.hitId||latest.actorId!==actor.id||latest.targetId!==pending.targetId||latest.attackId!==pending.attackProfileId||
    !actor.usedStandard)throw Error("Decisão de arma armazenadora indisponível.");
  const op={opId:input.opId,expectedRevision:ledger.revision};
  if(input.approve&&pending.deadlineAtMs!==undefined&&input.nowMs!==undefined&&input.nowMs>=pending.deadlineAtMs)throw Error("Oferta da arma armazenadora expirada.");
  if(!input.approve){
    const declined=declineSpellStorageDischarge(ledger,auth,source,op,input.hitId);
    if(!declined.ok)throw Error("Decisão de arma armazenadora indisponível.");
    const next=cloneState(state);delete next.privateSpellStorageDrainMarker;
    return {combat:next,ledger:declined.state};
  }
  const target=storageTarget(state,actor,pending.targetId,ledger.charge!.loadCasterLevel);
  const plan=planSpellStorageDischarge(ledger,auth,source,op,input.hitId,true,false);
  if(!plan.ok)throw Error("Decisão de arma armazenadora indisponível.");
  const sr=effectiveSpellResistance(target,{inAntimagic:false});
  if(sr>0&&!hasSpellImmunityAgainst(target,plan.spellId)){
    // CL 12 matches the item's listed CL and the exact independently stored
    // CL in this pilot; no speculative policy about other load levels.
    if(plan.loadCasterLevel!==12||!state.interactiveRolls?.enabled)throw Error("RM indisponível.");
    const next=cloneState(state),caster=next.combatants.find(c=>c.id===actor.id)!;
    enqueuePendingRoll(next.interactiveRolls!,{id:"spell-storage-sr:"+input.hitId,kind:"spell-resistance",subkind:"spell-resistance",
      actor:caster,authorizedController:"player",dieSides:20,bonus:12,modifiers:[{label:"nível de conjurador do item",value:12}],dc:sr,
      dcVisibility:"gm-only",visibility:"owner-and-gm",sourceActorId:target.id,sourceActorName:target.name,sourceRef:"shocking-grasp",
      title:"Resistência à Magia — arma armazenadora",narrative:"Role o teste da magia descarregada pela arma.",
      nowMs:input.nowMs,continuation:{kind:"private-spell-storage-sr",casterId:actor.id,targetId:target.id,instanceId:ledger.instanceId,hitId:input.hitId,cl:12,sr}});
    return {combat:next,ledger};
  }
  return finishVerifiedSpellStorageDischarge(state,auth,ledger,items,input,source,target,false);
}
function finishVerifiedSpellStorageDischarge(state:CombatState,auth:SpellStorageAuthority,ledger:SpellStoragePreview,items:InstanceEvidence["items"],input:{runId:string;hitId:string;opId:string},source:InstanceEvidence,target:Combatant,resisted:boolean){
  const actor=source.actor,op={opId:input.opId,expectedRevision:ledger.revision};
  const plan=planSpellStorageDischarge(ledger,auth,{actor,items},op,input.hitId,true,false);
  if(!plan.ok)throw Error("Decisão de arma armazenadora indisponível.");
  const next=cloneState(state),victim=next.combatants.find(x=>x.id===target.id)!,rng=restoreRng(next.rngState);
  // Shocking Grasp's weapon-delivered spell needs no touch roll or second
  // slot/standard action. Damage is strictly independent of weapon critical.
  const immune=hasSpellImmunityAgainst(victim,plan.spellId);
  const rolled=immune||resisted?{total:0,rolls:[]}:rollDice(rng,"5d6");
  const dealt=immune||resisted?0:hurt(next,victim,rolled.total,{damageType:"electricity",ignoreDr:true});
  log(next,{type:"damage",tag:"equipment-spell-storage-discharge",actorId:actor.id,targetId:victim.id,dice:diceFromRolls(6,rolled.rolls),total:rolled.total,dealt,
    message:damageText({name:victim.name,amount:dealt,source:"Arma armazenadora — Toque Chocante",hp:listedHp(victim)})});
  if(hasBlockingPendingRolls(next)||hasPendingCombatResolution(next))throw Error("Descarga exige continuação ainda não homologada.");
  const receipt:SettledItemCast={hitId:plan.hitId,runId:plan.runId,targetId:plan.targetId,instanceId:plan.instanceId,castId:plan.castId,spellId:plan.spellId,
    attemptedAsItem:true,actionCost:"free",additionalAttackRoll:false,sourceSlotSpent:false,hostCasterLevelPolicySettled:true,
    spellResistanceAndMitigationSettled:true,outcome:resisted?"resisted":immune||victim.damageImmunities?.includes("electricity")?"immune":"applied"};
  const settled=settleSpellStorageDischarge(ledger,auth,source,op,receipt,true,false);
  if(!settled.ok)throw Error("Decisão de arma armazenadora indisponível.");
  next.rngState=rng.state();delete next.privateSpellStorageDrainMarker;checkEnd(next);
  return {combat:next,ledger:settled.state};
}

/** Own item, exact prepared wizard C1, public scene already attested by
 * host. No target hit simulation or hidden outcome is used to build options. */
export function projectVerifiedSpellStorageOwnerOptions(state:CombatState,auth:SpellStorageAuthority,ledger:SpellStoragePreview,items:InstanceEvidence["items"]){
  const actor=state.combatants.find(c=>c.id===auth.actorId);
  if(!actor)return undefined;
  const source={actor,items},projected=projectSpellStoragePreviewForOwner(ledger,auth,source);
  if(!projected)return undefined;
  const base={actorId:actor.id,instanceId:ledger.instanceId,storedSpellNamePt:projected.storedSpellNamePt,
    preparedEntryIds:[] as string[],targets:[] as {id:string;name:string}[]};
  if(ledger.pending){
    const roll=state.interactiveRolls?.pending.find(r=>r.continuation.kind==="private-spell-storage-sr"&&r.continuation.hitId===ledger.pending!.hitId&&r.authorizedOwnerUserId===auth.authenticatedUserId);
    return {...base,hitId:ledger.pending.hitId,...(roll?{rollId:roll.id}:{}),...(ledger.pending.deadlineAtMs!==undefined?{offerDeadlineMs:ledger.pending.deadlineAtMs}:{})};
  }
  if(!ledger.charge){
    const prog=actor.casterProgressions?.find(p=>p.listId==="wizard");
    if(!prog||prog.casterLevel-activeNegativeLevels(actor)!==12)return base;
    for(const entry of actor.preparedEntries??[]){
      if(entry.spellId!=="shocking-grasp")continue;
      try{beginVerifiedSpellStorageLoad(state,{actorId:actor.id,entryId:entry.entryId,instanceId:ledger.instanceId,authorizedHost:true});base.preparedEntryIds.push(entry.entryId);}catch{/* unavailable */}
    }
    return base;
  }
  // Browser recorte is NC12 only. No filtering by secret RM for NC<12.
  if(ledger.charge.loadCasterLevel!==12)return base;
  try{
    storageBridgeEvidence(state,auth,ledger,items);
    const attack=actor.attacks.find(a=>a.id===actor.weaponItemId);
    if(actor.usedStandard||actor.usedFullRound||!hasStandardAction(actor)||!attack||
      canStartFullAttack(actor).allowed&&buildCanonicalAttackSequenceSlots(state,actor,attack).slots.length>1)return base;
    for(const action of getLegalActions(state,actor.id)){
      if(action.type!=="attack"||!action.targetId||action.attackId!==attack.id||base.targets.some(t=>t.id===action.targetId))continue;
      try{const target=storageTarget(state,actor,action.targetId,12);base.targets.push({id:target.id,name:target.name});}catch{/* unavailable */}
    }
  }catch{/* charged but not eligible now */}
  return base;
}

/** A canonical P3 roll is resolved only by the host holding item/run locks. */
export function resolveVerifiedSpellStorageSr(state:CombatState,auth:SpellStorageAuthority,ledger:SpellStoragePreview,items:InstanceEvidence["items"],input:{runId:string;hitId:string;opId:string;rollId:string;nowMs:number;timeout?:true}){
  const pending=ledger.pending,req=state.interactiveRolls?.pending.find(r=>r.id===input.rollId),cont=req?.continuation;
  const actor=state.combatants.find(c=>c.id===auth.actorId);
  if(!pending||pending.runId!==input.runId||pending.hitId!==input.hitId||ledger.charge?.loadCasterLevel!==12||!actor||
    !req||cont?.kind!=="private-spell-storage-sr"||req.authorizedOwnerUserId!==auth.authenticatedUserId||!projectSpellStoragePreviewForOwner(ledger,auth,{actor,items})||
    cont.instanceId!==ledger.instanceId||cont.hitId!==pending.hitId||cont.casterId!==actor.id||cont.targetId!==pending.targetId||
    state.interactiveRolls?.pending.length!==1||state.actionLog.at(-1)?.actionId!==pending.hitId)throw Error("RM de arma armazenadora indisponível.");
  if(input.timeout&&(state.interactiveRolls?.timerPaused||req.deadlineAtMs===null||input.nowMs<req.deadlineAtMs))throw Error("RM ainda não expirou.");
  const target=storageTarget(state,actor,pending.targetId,12);
  if(effectiveSpellResistance(target,{inAntimagic:false})!==cont.sr)throw Error("RM de arma armazenadora indisponível.");
  const rolled=applyAction(state,{type:"resolve-roll",actorId:actor.id,rollRequestId:req.id,expectedRollVersion:req.version,actionId:input.opId},
    {nowMs:input.nowMs,rollResolvedByUserId:input.timeout?undefined:auth.authenticatedUserId,rollResolutionSource:input.timeout?"timeout":"manual",privateSpellStorageSrHost:privateSpellStorageSrAuthority});
  const settled=rolled.interactiveRolls?.recentResolved.find(r=>r.id===req.id);
  if(!settled?.result||settled.continuation.kind!=="private-spell-storage-sr"||settled.result.bonus!==12||settled.result.dc!==cont.sr||
     hasBlockingPendingRolls(rolled)||rolled.round!==state.round||rolled.turnIndex!==state.turnIndex)throw Error("RM de arma armazenadora indisponível.");
  const afterActor=rolled.combatants.find(c=>c.id===actor.id)!,afterTarget=rolled.combatants.find(c=>c.id===target.id)!;
  return finishVerifiedSpellStorageDischarge(rolled,auth,ledger,items,input,{actor:afterActor,items},afterTarget,settled.result.passed!==true);
}

/** Detached narrow proof of one real Hellfire Infusion. NOT a CombatAction
 * or legal/public host. Caller must retain the resulting wand custody and
 * receipt together via a future CAS journal. The only supported sequence is
 * draw a certified wand from a free hand (move), Enlarge infusion (swift),
 * then voluntary Deceive Item Take 10 and activate (standard). No dice are
 * rolled for UMD Take 10; all other UMD paths require a future P3 host.
 * The state remains unchanged if any preflight or canonical resolution fails. */
export function executeDetachedHellfireWandEnlarge(state:CombatState,input:{authorizedHost:boolean;request:SpellTriggerRequest;witness:SpellTriggerHostWitness;operationId:string;targetId:string;expectedRound:number;expectedTurnIndex:number;expectedRngState:number;expectedCharges:number;expectedRemaining:number;method:"umd-take10";metamagic:"enlarge"}):{combat:CombatState;receipt:{operationId:string;instanceId:string;actorId:string;held:true;chargesSpent:1;dailySpent:1;rangeFeet:number}} {
  const {request,witness}=input, actor=state.combatants.find(c=>c.id===request.actorId),target=state.combatants.find(c=>c.id===input.targetId);
  if(!input.authorizedHost||!input.operationId||input.method!=="umd-take10"||input.metamagic!=="enlarge"||state.weaponThrowingPractice!==true||state.status!=="active"||state.round!==input.expectedRound||state.turnIndex!==input.expectedTurnIndex||state.rngState!==input.expectedRngState||state.initiative[state.turnIndex]?.id!==request.actorId||state.combatants.filter(c=>c.team==="party").length!==1||!actor||actor.ownerId!==request.ownerId||actor.kind!=="pc"||actor.team!=="party"||actor.size!=="medium"||actor.activeEffects?.length||actor.negativeLevels||actor.abilityDamage&&Object.values(actor.abilityDamage).some(Boolean)||actor.abilityDrain&&Object.values(actor.abilityDrain).some(Boolean)||actor.activeTransformation||actor.meldedEquipment||(!actor.weaponItemId||actor.weaponTwoHanded!==false||actor.attacks.length!==1)||actor.weaponInFlight||actor.weaponThrownEmptyHand||actor.weaponDancingEmptyHand||state.localDancingPractice||actor.shieldItemId&&actor.shieldItemId!=="none"||actor.pendingSpellCast||actor.attackSequence||!canAct(actor)||hasCondition(actor,"disabled")||hasCondition(actor,"staggered")||hasCondition(actor,"grappled")||isGloballyGrappled(state,actor.id)||!canSpendMoveAction(actor)||!hasStandardAction(actor)||actor.usedSwiftAction||actor.usedImmediateAction||threatenedByEnemy(state,actor)||isCombatantSilenced(state,actor)||hasAntimagicSuppressionAt(state,actor)||hasPendingCombatResolution(state)||hasBlockingPendingRolls(state))throw Error("Infusão de treino indisponível.");
  if(!target||target.ownerId||target.team===actor.team||!isTargetableEnemy(target)||!seekingTargetPerceived(state,actor,target)||hasAntimagicSuppressionAt(state,target))throw Error("Alvo indisponível.");
  const eligibility=preflightSpellTrigger(actor.consumableInstances??[],witness,request,input.method);
  if(!eligibility||witness.warlockClassLevel!==actor.warlockClassLevel||eligibility.item.spellId!=="magic-missile"||eligibility.item.casterLevel!==5||eligibility.item.charges!==input.expectedCharges||input.expectedRemaining!==actor.hellfireInfusionRemaining||!adjudicateSpellTrigger(eligibility)?.authorized)throw Error("Ativação da varinha indisponível.");
  const plan=preflightHellfireEnlarge(eligibility,{realHellfireLevel:actor.hellfireWarlockLevel??0,remaining:actor.hellfireInfusionRemaining??0,swiftAvailable:true,antimagic:false});
  if(!plan||combatDistanceFeet(state,actor,target)>plan.enlargedRangeFeet)throw Error("Alvo fora do alcance ampliado.");
  // The private host cannot yet coordinate P3 RM. This narrow witness is an
  // ownerless target without RM; reject rather than silently auto-roll.
  if((target.spellResistance??0)>0)throw Error("Resistência à magia requer host de rolagem.");
  const next=cloneState(state),owner=currentActor(next),rng=restoreRng(next.rngState);
  owner.usedMove=true;
  owner.usedSwiftAction=true;
  owner.hellfireInfusionRemaining!--;
  log(next,{type:"info",tag:"hellfire-infusion",actorId:owner.id,message:`${owner.name}: Infusão Infernal (Ampliar alcance).`});
  resolveItem(next,owner,{type:"use-item",actorId:owner.id,itemId:request.itemId,consumableInstanceId:request.instanceId,targetId:target.id},rng,plan.enlargedRangeFeet);
  spendStandardAction(owner);
  next.rngState=rng.state();
  return {combat:next,receipt:{operationId:input.operationId,instanceId:request.instanceId,actorId:owner.id,held:true,chargesSpent:1,dailySpent:1,rangeFeet:plan.enlargedRangeFeet}};
}

/** Stow the privately held wand as a real movement action, never a free reset. */
export function stowDetachedHellfireWandPractice(state:CombatState,actorId:string,ownerId:string):CombatState{
  const a=state.combatants.find(c=>c.id===actorId&&c.ownerId===ownerId);
  if(!a||state.weaponThrowingPractice!==true||state.status!=="active"||state.initiative[state.turnIndex]?.id!==actorId||!canAct(a)||hasCondition(a,"disabled")||hasCondition(a,"grappled")||isGloballyGrappled(state,actorId)||!canSpendMoveAction(a)||threatenedByEnemy(state,a)||hasPendingCombatResolution(state)||hasBlockingPendingRolls(state))throw Error("Guardar varinha indisponível.");
  const next=cloneState(state);currentActor(next).usedMove=true;log(next,{type:"info",actorId,message:"Varinha guardada (ação de movimento)."});return next;
}

/** Detached isolated training bridge, never exposed in legal actions or a
 * public route. The physical weapon is not inserted as a creature/collision
 * body, does not threaten or react, and uses a virtual attack profile with
 * neutral ability scores solely for the actual canonical resolveAttack.
 * Caller must keep combat and private ledger together. The next step is
 * binding this to a persistent host-owned custody and turn scheduler. */
export interface DetachedDancingPractice {
  readonly ledger:DancingLedger;
  readonly physicalAttack:AttackProfile;
}
type DancingAuthority=Parameters<typeof beginDancing>[0];
type DancingItems=Parameters<typeof beginDancing>[1]["items"];
function dancingPracticeOwner(state:CombatState,auth:DancingAuthority){
  const actor=state.combatants.find(c=>c.id===auth.actorId);
  if(state.weaponThrowingPractice!==true||state.status!=="active"||!auth.authorizedHost||!auth.isolatedPractice||
    !actor||actor.ownerId!==auth.ownerId||actor.kind!=="pc"||actor.team!=="party"||actor.size!=="medium"||
    state.initiative[state.turnIndex]?.id!==actor.id||hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||
    !canAct(actor)||hasCondition(actor,"disabled")||hasCondition(actor,"grappled")||actor.activeTransformation||actor.meldedEquipment||
    actor.shieldItemId&&actor.shieldItemId!=="none"||actor.pendingSpellCast||actor.attackSequence||actor.weaponInFlight||
    (actor.activeEffects?.length??0)>0||state.zones?.length||state.combatants.some(c=>c.team===actor.team&&c.id!==actor.id)||isCombatantAirborne(state.map,actor)||hasAntimagicSuppressionAt(state,actor))throw Error("Arma dançarina indisponível no treino.");
  return actor;
}
export function beginDetachedDancingPractice(state:CombatState,auth:DancingAuthority,items:DancingItems,input:{instanceId:string;opId:string;recordAbsentUnderLock:boolean}){
  const actor=dancingPracticeOwner(state,auth);
  if(actor.attacks.length!==1||actor.usedStandard||actor.usedFullRound||!hasStandardAction(actor)||hasCondition(actor,"prone"))throw Error("Arma dançarina indisponível no treino.");
  const oldAttack=structuredClone(actor.attacks[0]!);
  const next=cloneState(state),owner=currentActor(next);
  owner.attacks=[{id:"unarmed-strike",name:"Ataque desarmado",kind:"melee",damage:"1d3",damageType:"bludgeoning",critRange:20,critMultiplier:2,
    rangeIncrement:0,reachFeet:5,attackBonus:0,damageBonus:0,unarmed:true,light:true,defaultNonlethal:!hasFeat(owner,"improved-unarmed-strike")}];
  owner.weaponItemId="unarmed-strike";owner.weaponTwoHanded=false;owner.weaponDancingEmptyHand=true;
  spendStandardAction(owner);syncMoveFlag(owner);
  const started=beginDancing(auth,{actor,items,round:state.round,ownerTurn:true,antimagic:false,opId:input.opId},input.instanceId,owner,input.recordAbsentUnderLock);
  if(!started.ok)throw Error("Arma dançarina indisponível no treino.");
  log(next,{type:"info",actorId:owner.id,tag:"equipment-dancing-private-launch",message:"Arma dançarina liberada no treino."});
  return {combat:next,custody:{ledger:started.ledger,physicalAttack:oldAttack} satisfies DetachedDancingPractice};
}
function dancingSimpleTarget(state:CombatState,owner:Combatant,target:Combatant){
  return target.team!==owner.team&&!target.ownerId&&target.kind==="monster"&&target.hp>0&&isTargetableEnemy(target)&&target.creatureType?.split("(")[0]?.trim().toLowerCase()==="humanoid"&&
    !target.pendingSpellCast&&!target.activeTransformation&&!target.hellfireShieldArmed&&!incorporealTarget(target)&&!(target.activeEffects?.length)&&
    !isCombatantAirborne(state.map,target)&&combatantElevationFeet(state.map,owner)===combatantElevationFeet(state.map,target)&&!hasAntimagicSuppressionAt(state,target)&&combatDistanceFeet(state,owner,target)===5&&
    seekingTargetPerceived(state,owner,target)&&hasCombatantLineOfEffect(state,owner,target);
}
export function runDetachedDancingPracticeRound(state:CombatState,auth:DancingAuthority,items:DancingItems,custody:DetachedDancingPractice,input:{opId:string;targetIds?:readonly string[]}){
  const actor=dancingPracticeOwner(state,auth),ledger=custody.ledger,original=custody.physicalAttack;
  if(!dancingHandDoesNotHold(actor,ledger)||actor.attacks.length!==1||
    original.id!==ledger.weapon.attackId||original.equipmentPhysicalInstanceId!==ledger.instanceId||
    original.damage!==ledger.weapon.damageDice||original.kind!=="melee"||original.unarmed)throw Error("Posse da arma dançarina indisponível.");
  const adjacent=state.combatants.filter(c=>c.team!==actor.team&&c.hp>0&&isTargetableEnemy(c)&&combatDistanceFeet(state,actor,c)<=5);
  // No hidden or special creature is silently ignored or surfaced as a
  // target. This deliberately rejects those fixtures until the real host
  // supports perception, reactions, objects and item-specific continuations.
  if(adjacent.some(c=>!dancingSimpleTarget(state,actor,c)))throw Error("Treino de arma dançarina indisponível.");
  const automatic=input.targetIds===undefined;
  const numberOfSlots=Math.max(1,Math.ceil(ledger.weapon.bab/5));
  adjacent.sort((a,b)=>a.id.localeCompare(b.id));
  const chosenTargets=input.targetIds??(adjacent[0]?Array.from({length:numberOfSlots},()=>adjacent[0]!.id):[]);
  if(chosenTargets.some(id=>!adjacent.some(c=>c.id===id)))throw Error("Treino de arma dançarina indisponível.");
  const evidence=(targetId:string)=>({targetId,preciselyPerceived:true,edgeDistanceFeet:5,lineOfEffect:true,hostileCreature:true});
  const targetEvidence=chosenTargets.map(evidence);
  const ctx={actor,items,round:state.round,ownerTurn:true,antimagic:false,opId:input.opId};
  const planned=planDancingRound(auth,ctx,ledger,ledger.revision,targetEvidence,adjacent.length===0);
  if(!planned.ok)throw Error("Treino de arma dançarina indisponível.");
  const next=cloneState(state),owner=currentActor(next),rng=restoreRng(next.rngState);
  const attack:AttackProfile={id:original.id,name:"Arma dançarina",kind:"melee",damage:ledger.weapon.damageDice,damageType:ledger.weapon.damageType,critRange:ledger.weapon.critRange,
    critMultiplier:ledger.weapon.critMultiplier,rangeIncrement:0,reachFeet:5,attackBonus:ledger.weapon.enhancement,damageBonus:ledger.weapon.enhancement,magical:true,
    enhancementBonus:ledger.weapon.enhancement};
  // Virtual source shares activator id/space only for canonical geometry and
  // log attribution; it is never registered in initiative or actor arrays.
  const virtual=makeCombatant({id:owner.id,name:"Arma dançarina",team:owner.team,position:{...owner.position},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},
    hp:1,bab:ledger.weapon.bab,attacks:[attack],kind:"pc",size:"medium"});
  virtual.weaponItemId=attack.id;
  const attempts:{targetId:string;attackBonus:number}[]=[];
  for(const [index,targetId] of chosenTargets.entries()){
    const target=automatic?next.combatants.filter(c=>dancingSimpleTarget(next,owner,c)).sort((a,b)=>a.id.localeCompare(b.id))[0]:next.combatants.find(c=>c.id===targetId);
    if(!target&&automatic)break;
    if(!target||!dancingSimpleTarget(next,owner,target))throw Error("Treino não suporta retarget após morte.");
    resolveAttack(next,virtual,target,attack,rng,{skipProvoke:true,forbidExtraAttacks:true,iterativePenalty:-5*index});
    attempts.push({targetId:target.id,attackBonus:planned.attackBonuses[index]!});
    if(hasPendingCombatResolution(next)||hasBlockingPendingRolls(next))throw Error("Treino exige continuação não homologada.");
  }
  const shortenedCanonicalTail=automatic&&attempts.length<chosenTargets.length&&!next.combatants.some(c=>dancingSimpleTarget(next,owner,c));
  const dropping=ledger.roundsCompleted===3;
  if(dropping){
    owner.droppedWeapons=[...(owner.droppedWeapons??[]),{itemId:original.id,attack:structuredClone(original),twoHanded:false,position:{...owner.position}}];
    log(next,{type:"info",actorId:owner.id,tag:"equipment-dancing-private-drop",message:"Arma dançarina cai ao chão."});
  }
  const settled=settleDancingRound(auth,ctx,ledger,ledger.revision,attempts.map(a=>evidence(a.targetId)),adjacent.length===0,{runId:ledger.runId,instanceId:ledger.instanceId,round:state.round,
    attempts,source:"dancing-weapon",noOwnerSpend:actor.usedStandard===owner.usedStandard&&actor.usedMove===owner.usedMove&&actor.usedFullRound===owner.usedFullRound,
    noAoo:true,canonicalExecuted:true,shortenedCanonicalTail,...(dropping?{droppedAtOwnerPosition:{...owner.position}}:{})});
  if(!settled.ok)throw Error("Treino de arma dançarina indisponível.");
  next.rngState=rng.state();checkEnd(next);
  return {combat:next,custody:{ledger:settled.ledger,physicalAttack:original} satisfies DetachedDancingPractice};
}

/** A free recovery by the activating actor in the private training bridge;
 * valid exact item + demonstrably unoccupied hand. Preserve cooldown in
 * returned ledger; never initialize an empty cycle after retrieval. */
export function retrieveDetachedDancingPractice(state:CombatState,auth:DancingAuthority,items:DancingItems,custody:DetachedDancingPractice,opId:string){
  const actor=dancingPracticeOwner(state,auth),ledger=custody.ledger,physical=custody.physicalAttack;
  if(actor.weaponItemId!=="unarmed-strike"||actor.attacks.length!==1||!actor.attacks[0]?.unarmed||physical.id!==ledger.weapon.attackId||
    physical.equipmentPhysicalInstanceId!==ledger.instanceId||physical.kind!=="melee"||physical.unarmed)throw Error("Mão livre e arma dançarina exigidas.");
  const next=cloneState(state),owner=currentActor(next);
  owner.attacks=[structuredClone(physical)];owner.weaponItemId=physical.id;owner.weaponTwoHanded=false;delete owner.weaponDancingEmptyHand;
  const ctx={actor,items,round:state.round,ownerTurn:true,antimagic:false,opId};
  const restored=retrieveDancing(auth,ctx,ledger,ledger.revision,{...ctx,actor:owner},{freeHand:true,freeAction:true,noDuplicate:true});
  if(!restored.ok)throw Error("Recuperação de arma dançarina indisponível.");
  log(next,{type:"info",actorId:owner.id,tag:"equipment-dancing-private-retrieve",message:"Arma dançarina recuperada em ação livre."});
  return {combat:next,custody:{ledger:restored.ledger,physicalAttack:physical} satisfies DetachedDancingPractice};
}

/** Explicit fail-closed isolated-training cancellation when the private
 * bridge encounters unsupported facts. Does not claim SRD AMF/death rule. */
export function cancelDetachedDancingPractice(state:CombatState,auth:DancingAuthority,custody:DetachedDancingPractice,opId:string){
  if(state.weaponThrowingPractice!==true)throw Error("Treino indisponível.");
  const actor=state.combatants.find(c=>c.id===auth.actorId),original=custody.physicalAttack;
  if(!actor||original.id!==custody.ledger.weapon.attackId||original.equipmentPhysicalInstanceId!==custody.ledger.instanceId)throw Error("Posse inconsistente.");
  const settled=cancelDancingPractice(auth,custody.ledger,actor,state.round,opId);
  if(!settled.ok)throw Error("Posse inconsistente.");
  const next=cloneState(state),owner=next.combatants.find(c=>c.id===actor.id)!;
  owner.droppedWeapons=[...(owner.droppedWeapons??[]),{itemId:original.id,attack:structuredClone(original),twoHanded:false,position:{...owner.position}}];
  log(next,{type:"info",actorId:owner.id,tag:"equipment-dancing-private-cancel",message:"Treino da arma dançarina interrompido; arma colocada no chão."});
  return {combat:next,custody:{ledger:settled.ledger,physicalAttack:original} satisfies DetachedDancingPractice};
}

/** Pure eligibility shared by the private Mesa pilot projection and execution. */
export function canBeginVerifiedR4HostCast(state:CombatState,preflight:R4Preflight,ctx:R4RuntimeHostContext):boolean{
  if(state.temporarySummonsHost?.enginePilot||!isApprovedR4PreflightForState(preflight,state)||preflight.intent.sessionId!==ctx.sessionId||preflight.intent.expectedRevision!==ctx.currentRevision||
    ctx.nextRevision!==ctx.currentRevision+1||state.status!=="active"||!state.interactiveRolls?.enabled||state.interactiveRolls.phase!=="combat"||
    hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||state.interactiveRolls.settledR4Casts?.some(r=>r.actionId===preflight.intent.actionId))return false;
  const actor=state.combatants.find(c=>c.id===state.initiative[state.turnIndex]?.id);
  if(!actor||actor.id!==preflight.intent.actorId||!actor.ownerId||!canAct(actor)||!hasStandardAction(actor)||!canCastSpellInCurrentForm(actor).allowed||
    threatenedByEnemy(state,actor))return false;
  const entry=resolveExactPreparedEntry(actor,preflight.intent.spellId,preflight.intent.preparedEntryId,false);
  return Boolean(entry&&!entry.spent&&entry.spellId===preflight.intent.spellId&&entry.circle===7&&!entry.viaAnyspell&&!entry.preparedMetamagic);
}
/** Host-only Mesa pilot start. No global cast route/availability or badge. */
export function beginVerifiedR4HostCast(state:CombatState,preflight:R4Preflight,ctx:R4RuntimeHostContext,nowMs:number):CombatState{
  if(!canBeginVerifiedR4HostCast(state,preflight,ctx))throw Error("Conjuração indisponível para execução automática.");
  const next=cloneState(state),actor=currentActor(next);
  const entry=resolveExactPreparedEntry(actor,preflight.intent.spellId,preflight.intent.preparedEntryId,false)!;
  // Exact reference preparation debit only on this sealed internal host path.
  debitExactPreparedEntry(actor,entry);
  spendStandardAction(actor);
  const rng=restoreRng(next.rngState);
  startR4RuntimeAfterDebit(next,preflight,ctx,rng,nowMs,log);
  checkEnd(next);
  if(next.status==="active"&&!hasPendingCombatResolution(next)&&!canAct(currentActor(next)))advanceTurn(next,rng,false);
  next.rngState=rng.state();
  return next;
}

/** Private Mesa host start, never available via generic cast actions. The
 * surrounding trusted transaction must authorize owner, CAS and source build. */
export function beginVerifiedArcaneEnlargeSelfCast(state:CombatState,intent:ArcaneEnlargeSelfHostIntent,ctx:ArcaneEnlargeSelfHostContext):CombatState{
  const next=cloneState(state);
  const source=verifyArcaneEnlargeSelfSource(next,intent,ctx),actor=source.actor;
  const def=getSpell("enlarge-person");
  if(!Number.isFinite(ctx.nowMs)||!canStartFullRoundCast(actor)||!canCastSpellInCurrentForm(actor).allowed||
    threatenedByEnemy(next,actor)||isGloballyGrappled(next,actor.id)||isSpellBlockedBySilence(next,actor,def)||
    hasCondition(actor,"deafened")||hasActiveBlink(actor,visionMagicSuppressedAt(next,actor)))
    throw new Error("Conjuração indisponível neste piloto (ameaça, forma ou interrupção).");
  if(source.entry){source.entry.spent=true;const mirror=actor.spells.find(s=>s.id==="enlarge-person"&&s.remaining>0);if(mirror)mirror.remaining--;}
  else if(source.slot)source.slot.remaining--;
  else throw new Error("Slot indisponível.");
  next.enlargeSelfStartedIds=[...(next.enlargeSelfStartedIds??[]),intent.actionId];
  actor.pendingSpellCast={spellId:"enlarge-person",targetId:actor.id,
    ...(source.entry?{preparedEntryId:source.entry.entryId}:{}),
    casterLevel:source.cl,spellAbility:source.prog.spellAbility,spellLevel:1,startedRound:next.round,lastChanneledRound:next.round,
    roundsTotal:1,roundsCompleted:1,arcaneEnlargeSelf:{actionId:intent.actionId,ownerUserId:intent.ownerUserId,listId:source.listId,
      ...(source.entry?{entryId:source.entry.entryId}:{slotRemainingAfter:source.slot!.remaining}),damageSeq:0,
      ...(source.listId==="cleric"&&ctx.sourceRunId?{sourceRunId:ctx.sourceRunId}:{})}};
  spendCastActionForSpell(actor,"enlarge-person");
  clearAttackSequence(actor);
  log(next,{type:"cast",actorId:actor.id,targetId:actor.id,message:`${actor.name} inicia Aumentar Pessoa (1 rodada inteira; espaço gasto).`});
  return next;
}

/** Private trusted Mesa caller; cancel only the exact pending P3 check. */
export function cancelVerifiedEnlargeSelfCast(state:CombatState,actorId:string,ownerUserId:string,nowMs:number):CombatState{
  const next=cloneState(state),actor=next.combatants.find(c=>c.id===actorId&&c.ownerId===ownerUserId&&c.kind==="pc");
  if(!actor||next.status!=="active"||next.endPolicy!=="manual-gm"||!Number.isFinite(nowMs)||!next.interactiveRolls?.enabled||next.interactiveRolls.phase!=="combat")throw Error("Conjuração indisponível.");
  const pending=actor.pendingSpellCast,cast=pending?.arcaneEnlargeSelf,ir=next.interactiveRolls;
  if(!cast||cast.ownerUserId!==ownerUserId||cast.listId!=="cleric"||cast.entryId!==ENLARGE_SELF_D1||!actor.preparedEntries?.some(e=>e.entryId===cast.entryId&&e.spent&&e.domainRestricted))throw Error("Conjuração indisponível.");
  const roll=cast.pendingRollId?ir.pending.find(r=>r.id===cast.pendingRollId&&r.actorId===actor.id&&r.authorizedOwnerUserId===ownerUserId&&r.status==="pending"&&r.continuation.kind==="enlarge-self-concentration"&&r.continuation.castId===cast.actionId):undefined;
  if(cast.pendingRollId&&!roll)throw Error("Conjuração indisponível.");
  if(next.pendingAoo||next.pendingHellfireShield||ir.pendingR4Cast||Object.keys(ir.pendingSpellSrBatches??{}).length||ir.pending.some(r=>r.status==="pending"&&r.blocksTurnProgression&&r.id!==roll?.id))throw Error("Resolva a outra ação pendente.");
  cancelPendingSpellCast(next,actor,"desistência do jogador; espaço permanece gasto");
  if(roll)archiveResolvedRoll(ir,{...roll,status:"cancelled",cancelReason:"enlarge-self-owner-cancel",resolvedAtMs:nowMs,version:roll.version+1});
  return next;
}

/** RAW dismissal (D): standard action, no attack of opportunity. Own proven
 * finite domain effect only; suppressed/incompatible states fail closed. */
export function dismissVerifiedEnlargeSelf(state:CombatState,actorId:string,ownerUserId:string,effectId:string):CombatState{
  const next=cloneState(state),actor=next.combatants.find(c=>c.id===actorId&&c.ownerId===ownerUserId&&c.kind==="pc");
  if(!actor||next.status!=="active"||next.endPolicy!=="manual-gm"||!next.interactiveRolls?.enabled||next.interactiveRolls.phase!=="combat"||
     currentActor(next).id!==actor.id||!canAct(actor)||hasCondition(actor,"disabled")||!hasStandardAction(actor)||actor.pendingSpellCast||
     hasBlockingPendingRolls(next)||hasPendingCombatResolution(next)||hasAntimagicSuppressionAt(next,actor)||isSpellBlockedBySilence(next,actor,getSpell("enlarge-person")))throw Error("Dissipação voluntária indisponível.");
  const effect=actor.activeEffects?.find(e=>e.id===effectId&&validCarryStructure(e,actor.id)),snap=effect?.sizeGrowthSnapshot;
  if(!effect||!snap||effect.enlargePersonCarryBlocked||actor.sizeGrowthRepairRequired||!actor.preparedEntries?.some(e=>e.entryId===ENLARGE_SELF_D1&&e.spent&&e.domainRestricted))throw Error("Dissipação voluntária indisponível.");
  if(effect.enlargePersonSuppressed?actor.size!==snap.previousSize:actor.size!==snap.newSize||!currentFootprintShrinkAnchor(next,actor,snap.previousSize))throw Error("Dissipação voluntária indisponível.");
  actor.activeEffects=actor.activeEffects?.filter(e=>e.id!==effect.id);
  revertSizeGrowthEffectsOnCombatant(next,actor,[effect],ev=>log(next,ev));
  syncLegacyCombatantBuffFields(actor);
  spendStandardAction(actor);clearAttackSequence(actor);
  return next;
}

export function applyAction(
  state: CombatState,
  action: CombatAction,
  options: ApplyActionOptions = {},
): CombatState {
  const previousOptions = activeActionOptions;
  activeActionOptions = options;
  try {
    if(state.fleshrakerOverlapView)throw Error("Estado projetado do Bote não pode resolver ações.");
    if(localPounceOverlapActionBlocked(state,action))throw Error("Saia do espaço compartilhado do Bote antes desta ação.");
    const result=applyActionImpl(state, action, options);
    markThrownMovement(state,result);
    reconcileEnlargePersonSuppression(result,ev=>log(result,ev));
    reconcileWeaponAlignmentInCombat(result);
    advanceLocalPounceGrapple(state,result,action,options.nowMs);
    return result;
  } finally {
    activeActionOptions = previousOptions;
  }
}

function applyActionImpl(
  state: CombatState,
  action: CombatAction,
  options: ApplyActionOptions = {},
): CombatState {
  const aooMode = options.aooMode ?? "auto";
  if(state.temporarySummonsHost?.enginePilot&&(!options.snaEnginePilotToken||!snaEnginePilotTokens.has(options.snaEnginePilotToken)))
    throw Error("Invocação piloto indisponível fora do host autorizado.");
  const next = cloneState(state);
  if (next.status !== "active") throw new Error("O combate já terminou");
  if (actionTargetsHiddenWard(next, action)) throw new Error("Ação ilegal para o estado atual ou bloqueada pelas regras de visão/terreno.");
  const tamperedAction = detectTamperedCombatActionPayload(action);
  if (tamperedAction) throw new Error(tamperedAction);
  if (action.actionId && next.actionLog.some((prev) => prev.actionId === action.actionId)) {
    throw new Error("Ação duplicada já aplicada (actionId).");
  }
  reconcileEnlargePersonSuppression(next,ev=>log(next,ev));
  syncRebukeSuppression(next);
  const rng = restoreRng(next.rngState);

  if (action.type === "resolve-roll" || action.type === "resolve-rolls-batch") {
    const tampered = detectTamperedRollPayload(action);
    if (tampered) throw new Error(tampered);
    resolveInteractiveRollAction(
      next,
      action,
      rng,
      {
        resolutionSource: options.rollResolutionSource,
        resolvedByUserId: options.rollResolvedByUserId,
        nowMs: options.nowMs,
      },
      interactiveHooks(),
    );
    next.actionLog.push(action);
    next.rngState = rng.state();
    return next;
  }

  enqueueHideWardObserverSaves(next, options.nowMs);
  reconcilePendingRollsOnState(next, options.nowMs, { rng, hooks: interactiveHooks() });
  if (hasBlockingPendingRolls(next)||(action.type==="end-turn"&&hasPendingCombatResolution(next)&&!next.pendingAoo&&!next.pendingHellfireShield)) {
    throw new Error("Há uma rolagem pendente aguardando resolução antes de continuar.");
  }

  if (next.pendingHellfireShield) {
    const pending = next.pendingHellfireShield;
    if (action.actorId !== pending.defenderId) {
      throw new Error("Não é a vez deste combatente reagir ao Escudo Infernal");
    }
    if (action.type !== "hellfire-shield-react" && action.type !== "decline-hellfire-shield") {
      throw new Error("Há uma reação pendente de Escudo Infernal");
    }
    next.actionLog.push(action);
    next.pendingHellfireShield = undefined;
    const defender = next.combatants.find((c) => c.id === pending.defenderId);
    const attacker = next.combatants.find((c) => c.id === pending.attackerId);
    if (action.type === "hellfire-shield-react" && defender && attacker) {
      resolveHellfireShieldBlast(next, defender, attacker, rng, warlockHooks());
    } else if (defender) {
      log(next, {
        type: "info",
        actorId: defender.id,
        tag: "hellfire-shield-declined",
        message: `${defender.name} optou por não ativar Escudo Infernal (economizando 1 dano CON e ação imediata).`,
      });
    }
    next.rngState = rng.state();
    checkEnd(next);
    if (next.status === "active" && !hasSnaPilotBoundary(next) && !next.pendingAoo && !next.pendingHellfireShield) {
      const active = currentActor(next);
      if (active.attackSequence && !getActiveAttackSequence(next, active)) {
        clearAttackSequence(active);
      }
      if (!canAct(active)) {
        advanceTurn(next, rng, false);
        next.rngState = rng.state();
      }
    }
    return next;
  }

  if (next.pendingAoo) {
    next.actionLog.push(action);
    applyPendingReaction(next, action, rng, aooMode);
    next.rngState = rng.state();
    checkEnd(next);
    if (next.status === "active" && !hasSnaPilotBoundary(next) && !next.pendingAoo && !next.pendingHellfireShield) {
      const active = currentActor(next);
      if (active.attackSequence && !getActiveAttackSequence(next, active)) {
        clearAttackSequence(active);
      }
      if (!canAct(active)) {
        advanceTurn(next, rng, false);
        next.rngState = rng.state();
      }
    }
    return next;
  }

  const actor = currentActor(next);
  if (action.actorId !== actor.id) throw new Error("Não é o turno deste combatente");
  if(!seekingActionAllowed(next,actor,action))throw Error("Ação ilegal para o estado atual ou bloqueada pelas regras de visão/terreno.");
  if(action.spellId&&isSelfUtilitySpellId(canonicalizeSpellId(action.spellId))&&
    (action.type==="artifact-cast"||(action.type==="cast"&&((action.targetId&&action.targetId!==actor.id)||action.targetIds?.length||hasAntimagicSuppressionAt(next,actor)))))
    throw Error("Conjuração pessoal indisponível.");
  if(action.spellId&&isInstantDeathSpellId(canonicalizeSpellId(action.spellId))&&
     (action.type==="artifact-cast"||(action.type==="cast"&&!canTargetInstantDeathSpell(next,actor,next.combatants.find(c=>c.id===action.targetId)))))
    throw Error("Ação ilegal para o estado atual ou bloqueada pelas regras de visão/terreno.");
  if ((action.type === "cast" || action.type === "artifact-cast") && action.spellId &&
      isSingleConditionSpellId(canonicalizeSpellId(action.spellId)) &&
      !canTargetSingleConditionSpell(next,actor,next.combatants.find(c=>c.id===action.targetId))) {
    throw Error("Ação ilegal para o estado atual ou bloqueada pelas regras de visão/terreno.");
  }
  if (action.type === "face") {
    if (typeof action.facing !== "number" || !Number.isFinite(action.facing)) {
      throw new Error("Direção inválida");
    }
    if (!canAct(actor) && !hasCondition(actor, "disabled")) {
      throw new Error("Ação ilegal: face");
    }
    actor.facing = normalizeFacing(action.facing);
    next.actionLog.push(action);
    next.rngState = rng.state();
    return next;
  }
  if (action.type === "artifact-cast") {
    clearAttackSequence(actor);
    resolveArtifactCastAction(next, actor, action, rng, options);
    syncMoveFlag(actor);
    next.actionLog.push(action);
    next.rngState = rng.state();
    checkEnd(next);
    if (next.status === "active" && !hasSnaPilotBoundary(next) && !next.pendingAoo && !next.pendingHellfireShield && !canAct(currentActor(next))) {
      advanceTurn(next, rng, false);
      next.rngState = rng.state();
    }
    return next;
  }
  if (action.type === "bind-vestige") {
    resolveBindVestigeCombatAction(next, actor, action, rng, warlockHooks());
    next.actionLog.push(action);
    next.rngState = rng.state();
    return next;
  }
  if (action.type === "transform") {
    const sourceKind = action.transformationSource ?? "wild-shape";
    const isSpellTransform = sourceKind === "polymorph" || sourceKind === "draconic-polymorph";
    const spellTransformId: PolymorphTransformSpellId | null = isSpellTransform ? sourceKind : null;
    if (sourceKind === "gm-adjudicated" && !options.allowGmTransformation) {
      throw new Error("Transformação adjudicada exige autorização explícita do Mestre.");
    }
    if (sourceKind === "draconic-polymorph" && action.targetId && action.targetId !== actor.id) {
      throw new Error("Metamorfose Dracônica tem alvo Pessoal (somente o próprio conjurador).");
    }
    const transformTarget =
      sourceKind === "polymorph" && action.targetId
        ? next.combatants.find((c) => c.id === action.targetId && c.team === actor.team)
        : actor;
    if (!transformTarget) {
      throw new Error("Alvo voluntário inválido para Metamorfose.");
    }
    const isFlashmorph =
      sourceKind === "wild-shape" && canUseFlashmorph(actor) && transformTarget.id === actor.id;
    const hasTransformAction = isFlashmorph
      ? canSpendMoveAction(actor) && !hasCondition(actor, "disabled") && canAct(actor)
      : !actor.usedStandard &&
        !actor.usedFullRound &&
        !hasCondition(actor, "disabled") &&
        canAct(actor);
    if (!hasTransformAction) {
      throw new Error(
        isFlashmorph
          ? "Sem ação de movimento disponível para Forma Instantânea."
          : "Sem ação padrão disponível para transformar-se.",
      );
    }
    if (!action.formId) {
      throw new Error("Forma de transformação não informada.");
    }
    const isMultimorphSwap = canUseMultimorph(transformTarget, sourceKind);
    const spellTransformDef = spellTransformId ? getSpell(spellTransformId) : null;
    if (spellTransformId && !isMultimorphSwap) {
      if (!hasPolymorphSpellAvailable(actor, action.preparedEntryId, spellTransformId)) {
        throw new Error(
          spellTransformId === "draconic-polymorph"
            ? "Metamorfose Dracônica exige espaço autorizado disponível (ex.: Anyspell Maior Domínio 6º ou preparo C5)."
            : "Metamorfose exige a magia Metamorfose disponível em fonte legítima.",
        );
      }
      if (
        spellTransformId === "polymorph" &&
        transformTarget.id !== actor.id &&
        combatDistanceFeet(next, actor, transformTarget) > 5
      ) {
        throw new Error("Metamorfose exige toque em alvo aliado adjacente (1,5 m).");
      }
    }
    const selectedPolymorphEntry = spellTransformId && action.preparedEntryId
      ? resolveTransformPreparedEntry(actor, spellTransformId, action.preparedEntryId)
      : undefined;
    const viaAnyspellPolymorph = selectedPolymorphEntry?.viaAnyspell;
    let grappleConcentrationDc: number | null = null;
    if (spellTransformId && spellTransformDef && !isMultimorphSwap) {
      if (!canCastSpellInCurrentForm(actor).allowed) {
        throw new Error(`${spellTransformDef.name} requer capacidade de conjurar na forma atual.`);
      }
      if (isSpellBlockedBySilence(next, actor, spellTransformDef)) {
        throw new Error("Silêncio mágico impede conjuração com componente verbal.");
      }
      if (visionMagicSuppressedAt(next, actor)) {
        throw new Error("Campo Antimagia suprime conjuração mágica nesta área.");
      }
      if (isGloballyGrappled(next, actor.id)) {
        const grappleCheck = canCastInGrappleState(next, actor, spellTransformDef);
        if (!grappleCheck.allowed) {
          throw new Error(grappleCheck.reason ?? "Conjuração bloqueada enquanto agarrado.");
        }
        grappleConcentrationDc = grappleCheck.concentrationDc;
      }
      if (threatenedByEnemy(next, actor) && !action.defensive) {
        throw new Error(
          spellTransformId === "draconic-polymorph"
            ? "Metamorfose Dracônica sob ameaça exige afastar-se ou conjurar na defensiva."
            : "Metamorfose requer conjuração livre; afaste-se da ameaça antes de transformar.",
        );
      }
    }
    const rawSpellTransformCl = isMultimorphSwap
      ? transformTarget.activeTransformation?.sourceLevel ?? actor.casterLevel
      : selectedPolymorphEntry
        ? effectiveCasterLevelForSpell(actor, selectedPolymorphEntry)
        : actor.casterLevel;
    const effectiveSpellTransformCl = Math.max(1, rawSpellTransformCl - activeNegativeLevels(actor));
    const transformInput = {
      sourceKind,
      formId: action.formId,
      preferredAnchor: action.transformationAnchor,
      isMultimorphSwap,
      ...(action.dragonshapeIdempotencyKey
        ? { dragonshapeIdempotencyKey: action.dragonshapeIdempotencyKey }
        : {}),
      ...(spellTransformId
        ? {
            casterLevel: effectiveSpellTransformCl,
            casterActorId: isMultimorphSwap
              ? transformTarget.activeTransformation?.casterActorId ?? actor.id
              : actor.id,
            verifiedSpellSource: true,
          }
        : {}),
    };
    const check = validateTransformationRequest(next, transformTarget, transformInput);
    if (!check.ok) {
      throw new Error(check.error);
    }
    // A validação da forma, silêncio, AMF, alvo e espaço precede QUALQUER gasto de slot ou ação.
    if (spellTransformId && spellTransformDef && !isMultimorphSwap) {
      const spellCircle = viaAnyspellPolymorph?.arcaneCircle ?? spellTransformDef.level;
      if (grappleConcentrationDc !== null) {
        const roll = rollD20(rng);
        const bonus = concentrationBonus(actor);
        const total = roll + bonus;
        log(next, {
          type: "concentration",
          actorId: actor.id,
          dice: [{ sides: 20, value: roll }],
          bonus,
          dc: grappleConcentrationDc,
          total,
          message:
            total >= grappleConcentrationDc
              ? `${actor.name} mantém Concentração agarrado (${total} contra CD ${grappleConcentrationDc}) para ${spellTransformDef.name}.`
              : `${actor.name} perde ${spellTransformDef.name} agarrado (Concentração ${total} contra CD ${grappleConcentrationDc}).`,
        });
        if (total < grappleConcentrationDc) {
          if (!spendPolymorphSpell(actor, action.preparedEntryId, spellTransformId)) {
            throw new Error(`Espaço de ${spellTransformDef.name} indisponível.`);
          }
          clearAttackSequence(actor);
          spendStandardAction(actor);
          next.actionLog.push(action);
          next.rngState = rng.state();
          return next;
        }
      }
      if (threatenedByEnemy(next, actor) && action.defensive) {
        const dc = 15 + spellCircle;
        const roll = rollD20(rng);
        const bonus = concentrationBonus(actor);
        const total = roll + bonus;
        log(next, {
          type: "concentration",
          actorId: actor.id,
          dice: [{ sides: 20, value: roll }],
          bonus,
          dc,
          total,
          message:
            total >= dc
              ? `${actor.name} conjura ${spellTransformDef.name} na defensiva (${total} contra CD ${dc}).`
              : `${actor.name} falha na Concentração (${total} contra CD ${dc}) e perde ${spellTransformDef.name}.`,
        });
        if (total < dc) {
          if (!spendPolymorphSpell(actor, action.preparedEntryId, spellTransformId)) {
            throw new Error(`Espaço de ${spellTransformDef.name} indisponível.`);
          }
          clearAttackSequence(actor);
          spendStandardAction(actor);
          next.actionLog.push(action);
          next.rngState = rng.state();
          return next;
        }
      }
      // Débito atômico do slot exato antes de testes pós-conjuração (ASF para gestual, Surdez/Piscar).
      if (!spendPolymorphSpell(actor, action.preparedEntryId, spellTransformId)) {
        throw new Error(`Espaço de ${spellTransformDef.name} indisponível.`);
      }
      // Metamorfose Dracônica é V apenas (hasSomaticComponent === false): NUNCA rola ASF.
      if (viaAnyspellPolymorph) {
        if (!rollArcaneSpellFailureForAnyspell(next, actor, viaAnyspellPolymorph, spellTransformDef.name, rng).passed) {
          clearAttackSequence(actor);
          spendStandardAction(actor);
          next.actionLog.push(action);
          next.rngState = rng.state();
          return next;
        }
      }
      if (hasCondition(actor, "deafened") && spellTransformDef.components?.verbal !== false) {
        const pct = rollDie(rng, 100);
        if (pct <= 20) {
          log(next, {
            type: "miss",
            actorId: actor.id,
            dice: [{ sides: 100, value: pct }],
            dc: 20,
            total: pct,
            tag: "deafened-spell-failure",
            message: `Surdez (20%): d% ${pct} ≤ 20% — ${actor.name} falha ao conjurar ${spellTransformDef.name} (componente verbal; espaço gasto).`,
          });
          clearAttackSequence(actor);
          spendStandardAction(actor);
          next.actionLog.push(action);
          next.rngState = rng.state();
          return next;
        }
      }
      if (hasActiveBlink(actor, false)) {
        const pct = rollDie(rng, 100);
        if (pct <= 20) {
          log(next, {
            type: "miss",
            actorId: actor.id,
            dice: [{ sides: 100, value: pct }],
            dc: 20,
            total: pct,
            tag: "blink-spell-failure",
            message: `Piscar (20%): d% ${pct} ≤ 20% — ${actor.name} conjura ${spellTransformDef.name} no Plano Etéreo sem efeito no Material (espaço gasto).`,
          });
          clearAttackSequence(actor);
          spendStandardAction(actor);
          next.actionLog.push(action);
          next.rngState = rng.state();
          return next;
        }
      }
    }
    const applied = applyTransformationToCombatant(next, transformTarget, transformInput);
    if (!applied.ok) {
      throw new Error(applied.error);
    }
    suspendMajorCloakIfIncompatible(next,transformTarget);
    if (isFlashmorph) {
      spendStandUp(actor);
    } else {
      clearAttackSequence(actor);
      spendStandardAction(actor);
    }
    cleanupInvalidHolds(next);
    syncVitalConditions(transformTarget);
    const modeNote = isFlashmorph
      ? "Forma Instantânea — ação de movimento"
      : isMultimorphSwap
        ? "Multiforme — mesma ativação"
        : applied.transformation.sourceLabelPt;
    log(next, {
      type: "transform",
      tag: "transform",
      actorId: actor.id,
      targetId: transformTarget.id,
      transformationFormId: applied.transformation.formId,
      transformationActivationId: applied.transformation.activationId,
      transformationRevision: applied.transformation.formRevision,
      message: `${transformTarget.name} assume a forma de ${applied.transformation.formNamePt} (${modeNote}, ${formatTransformationDurationPt(applied.transformation.remainingDurationSeconds)})${applied.healedHp > 0 ? ` e recupera ${applied.healedHp} PV` : ""}.`,
    });
    if (isCombatantAirborne(next.map, transformTarget)) {
      reconcileAirborneAfterStateChange(
        next,
        transformTarget,
        rng,
        flightHooks(),
        `troca para forma sem voo (${applied.transformation.formNamePt})`,
      );
    }
    syncMoveFlag(actor);
    next.actionLog.push(action);
    next.rngState = rng.state();
    checkEnd(next);
    if (next.status === "active" && !hasSnaPilotBoundary(next) && !next.pendingAoo && !next.pendingHellfireShield && !canAct(currentActor(next))) {
      advanceTurn(next, rng, false);
      next.rngState = rng.state();
    }
    return next;
  }
  if (action.type === "morphic-weapon") {
    if (!canSpendMoveAction(actor) || hasCondition(actor, "disabled") || !canAct(actor)) {
      throw new Error("Sem ação de movimento disponível para Armas Mórficas.");
    }
    if (!action.morphicWeaponKind) {
      throw new Error("Tipo de arma natural não informado para Armas Mórficas.");
    }
    const res = selectMorphicWeaponOnCombatant(actor, action.morphicWeaponKind);
    if (!res.ok) {
      throw new Error(res.error);
    }
    spendStandUp(actor);
    log(next, {
      type: "buff",
      tag: "morphic-weapon",
      actorId: actor.id,
      targetId: actor.id,
      message:
        res.slot.kind === "upgraded"
          ? `${actor.name} amplia ${res.slot.name} via Armas Mórficas (${res.slot.damage}; ação de movimento).`
          : `${actor.name} desenvolve ${res.slot.name} via Armas Mórficas (${res.slot.damage}; ação de movimento).`,
    });
    syncMoveFlag(actor);
    next.actionLog.push(action);
    next.rngState = rng.state();
    checkEnd(next);
    return next;
  }
  if (action.type === "command-companion") {
    const companion = next.combatants.find(
      (c) =>
        c.id === action.targetId &&
        c.companionMeta?.ownerCombatantId === actor.id &&
        !hasCondition(c, "dead") &&
        c.hp > -10,
    );
    if (!companion) {
      throw new Error("Companheiro animal alvo inválido ou não vinculado a este combatente.");
    }
    const trickId = (action.trickId ?? "defend") as AnimalCompanionTrickId;
    const evaluation = evaluateCompanionCommand({
      owner: actor,
      companion,
      trickId,
      d20: rollDie(rng, 20),
    });
    if (evaluation.actionCost === "move") {
      if (!canSpendMoveAction(actor)) {
        throw new Error("Forçar truque não conhecido exige ação de movimento disponível.");
      }
      spendStandUp(actor);
    } else if (evaluation.actionCost === "full-round") {
      if (actor.usedStandard || actor.usedFullRound || (actor.movedFeet ?? 0) > 0) {
        throw new Error("Forçar truque sem Elo exige ação de rodada completa.");
      }
      actor.usedStandard = true;
      actor.usedFullRound = true;
      spendStandUp(actor);
    }
    if (evaluation.succeeded) {
      companion.activeCompanionCommand = {
        trickId,
        issuedRound: next.round,
      };
    }
    log(next, {
      type: "command-companion",
      actorId: actor.id,
      targetId: companion.id,
      dice: [{ sides: 20, value: evaluation.roll }],
      bonus: evaluation.totalBonus,
      dc: evaluation.dc,
      total: evaluation.total,
      message: evaluation.summaryPt,
    });
    syncMoveFlag(actor);
    next.actionLog.push(action);
    next.rngState = rng.state();
    checkEnd(next);
    return next;
  }
  if (action.type === "morphic-heal") {
    const canFull =
      !actor.usedStandard &&
      !actor.usedFullRound &&
      !isSlowed(actor) &&
      !hasCondition(actor, "staggered") &&
      !hasCondition(actor, "disabled") &&
      (actor.movedFeet ?? 0) === 0 &&
      (!actor.usedMove || actor.fiveFootStepUsed) &&
      canAct(actor);
    if (!canFull) {
      throw new Error("Cura Mórfica ativa exige ação de rodada completa.");
    }
    if (!canUseMorphicHealingFullRound(actor)) {
      throw new Error("Cura Mórfica ativa exige Metamorfo de Guerra Nv 4+, forma alterada e dano sofrido.");
    }
    const dc = morphicHealingConcentrationDc(actor);
    const d20 = rollD20(rng);
    const bonus = concentrationBonus(actor);
    const total = d20 + bonus;
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
    if (total >= dc) {
      const beforeHp = actor.hp;
      const beforeNl = actor.nonlethalDamage ?? 0;
      heal(actor, 10);
      const gained = actor.hp - beforeHp;
      const nlHealed = beforeNl - (actor.nonlethalDamage ?? 0);
      log(next, {
        type: "heal",
        tag: "morphic-heal",
        actorId: actor.id,
        targetId: actor.id,
        dice: [{ sides: 20, value: d20 }],
        bonus,
        dc,
        total,
        hpHealed: gained,
        message: `${actor.name} usa Cura Mórfica (Concentração ${total} vs CD ${dc}) e recupera ${gained} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} (${listedHp(actor)}).`,
      });
    } else {
      log(next, {
        type: "concentration",
        tag: "morphic-heal",
        actorId: actor.id,
        targetId: actor.id,
        dice: [{ sides: 20, value: d20 }],
        bonus,
        dc,
        total,
        message: `${actor.name} falha na Cura Mórfica (Concentração ${total} vs CD ${dc}).`,
      });
    }
    syncMoveFlag(actor);
    next.actionLog.push(action);
    next.rngState = rng.state();
    checkEnd(next);
    return next;
  }
  if(requiresEnlargeCompoundArbitration(next,actor,action))throw new Error("Movimento composto requer arbitragem do Mestre durante Aumentar Pessoa.");
  const validatedFly =
    action.type === "fly"
      ? validateFlightActionRequest(next, actor, action, flightHooks())
      : null;
  if (validatedFly && !validatedFly.ok) {
    throw new Error(validatedFly.error);
  }
  const customFlightAction: CombatAction | undefined =
    validatedFly && validatedFly.ok
      ? {
          ...action,
          destination: {
            x: validatedFly.validated.path[validatedFly.validated.path.length - 1]!.x,
            y: validatedFly.validated.path[validatedFly.validated.path.length - 1]!.y,
          },
          destinationElevationFeet:
            validatedFly.validated.path[validatedFly.validated.path.length - 1]!.elevationFeet,
          flightPath: validatedFly.validated.path,
          flightIntent: validatedFly.intent,
        }
      : undefined;

  const customMove =
    !customFlightAction &&
    action.type === "move" &&
    !isCombatantAirborne(next.map, actor) &&
    action.path &&
    action.path.length >= 2
      ? validateCustomMoveAction(next, actor, action)
      : undefined;
  if (action.type === "attack" || action.type === "full-attack") {
    if (action.sequenceCursor !== undefined) {
      const expectedCursor = getActiveAttackSequence(next, actor)?.cursor ?? 0;
      if (!Number.isInteger(action.sequenceCursor) || action.sequenceCursor !== expectedCursor) {
        throw new Error("Sequência de ataque desatualizada (golpe já resolvido ou turno alterado).");
      }
    }
  }

  const normalizedAction: CombatAction =
    action.spellId &&
    (action.type === "cast" || action.type === "convert-cleric-cure" || action.type === "convert-cleric-inflict")
      ? {
          ...action,
          spellId: canonicalizeSpellId(action.spellId),
          ...(!action.targetId && action.targetIds?.length ? { targetId: action.targetIds[0] } : {}),
        }
      : action;

  if (
    (normalizedAction.type === "cast" ||
      normalizedAction.type === "convert-cleric-cure" ||
      normalizedAction.type === "convert-cleric-inflict") &&
    normalizedAction.spellId
  ) {
    const blocked = spellMandatoryResourceBlockReason(normalizedAction.spellId);
    if (blocked) throw new Error(blocked);
  }
  if(normalizedAction.type==="cast"&&normalizedAction.spellId&&isSelfUtilitySpellId(normalizedAction.spellId)&&!normalizedAction.targetId)normalizedAction.targetId=actor.id;
  if(normalizedAction.type==="cast"&&normalizedAction.spellId&&(isInstantDeathSpellId(normalizedAction.spellId)||isSelfUtilitySpellId(normalizedAction.spellId))&&hasAuthoritativePreparedEntries(actor)&&!normalizedAction.preparedEntryId){
    const matching=actor.preparedEntries!.filter(e=>!e.spent&&e.executable&&!e.viaAnyspell&&!e.preparedMetamagic&&canonicalizeSpellId(e.spellId)===normalizedAction.spellId);
    if(matching.length!==1)throw new Error("Escolha o espaço de magia preparada exato.");
    normalizedAction.preparedEntryId=matching[0].entryId;
  }
  if(normalizedAction.type==="cast"&&(normalizedAction.spellId==="ray-of-exhaustion"||normalizedAction.spellId==="touch-of-idiocy"||normalizedAction.spellId==="enervation")&&!normalizedAction.preparedEntryId)throw new Error("Esta magia exige a ocorrência preparada exata.");
  if(normalizedAction.spellId==="align-weapon" && options.aiAuto)throw new Error("Alinhar Arma requer escolha consciente.");
  const legal = customFlightAction || customMove ? [] : getLegalActions(next, actor.id);
  if (normalizedAction.metamagic) {
    if (normalizedAction.type !== "cast" || !normalizedAction.preparedEntryId || !normalizedAction.spellId) throw new Error("Metamagia exige preparo explícito");
    const entry = resolvePreparedEntryForCast(actor, normalizedAction.spellId, normalizedAction.preparedEntryId);
    const reason = validateDivineMetamagic(actor, entry, normalizedAction.metamagic);
    if (reason) throw new Error(reason);
  }
  const explicitMetamagic = normalizedAction.metamagic
    ? legal.find(candidate => candidate.type === "cast" && actionsEqual(candidate, {
        ...normalizedAction, metamagic: undefined, preparedEntryId: candidate.preparedEntryId
      }) && (!candidate.preparedEntryId || candidate.preparedEntryId === normalizedAction.preparedEntryId))
    : undefined;
  let explicitPreparedNormal: CombatAction | undefined;
  if (
    !explicitMetamagic &&
    !normalizedAction.continueCast &&
    normalizedAction.type === "cast" &&
    normalizedAction.preparedEntryId &&
    normalizedAction.spellId
  ) {
    const exactEntry = normalizedAction.spellId==="align-weapon"&&next.alignWeaponPilot&&!alignWeaponError(actor,normalizedAction)
      ? actor.preparedEntries?.find(e=>e.entryId===normalizedAction.preparedEntryId&&!e.spent)
      : resolvePreparedEntryForCast(actor, normalizedAction.spellId, normalizedAction.preparedEntryId);
    if (!exactEntry) {
      throw new Error("Espaço de magia preparada indisponível ou já gasto.");
    }
    if (!exactEntry.preparedMetamagic && !exactEntry.viaAnyspell) {
      const normalLegalMatch = legal.find(
        (candidate) =>
          candidate.type === "cast" &&
          !candidate.preparedEntryId &&
          actionsEqual(candidate, { ...normalizedAction, preparedEntryId: undefined }),
      );
      if (normalLegalMatch) {
        explicitPreparedNormal = normalizedAction;
      } else if (
        hasStandardAction(actor) &&
        canCastSpellInCurrentForm(actor).allowed &&
        isSpellCastActionExecutable(normalizedAction.spellId)
      ) {
        // Caso o preparo exato pertença a uma progressão com NC maior que o padrão, revalida o alcance real.
        let exactDef;
        try {
          exactDef = getSpell(normalizedAction.spellId);
        } catch {
          exactDef = null;
        }
        const exactTarget = normalizedAction.targetId
          ? next.combatants.find((c) => c.id === normalizedAction.targetId)
          : undefined;
        if (exactDef && exactTarget) {
          const exactCl = effectiveCasterLevelForSpell(actor, exactEntry);
          const exactRange = effectiveSpellRangeFeet(exactDef, exactCl);
          const exactElig = spellTargetEligibilityError(actor, exactTarget, exactDef, exactCl, {
            action: normalizedAction,
          });
          const legalDefensive = !normalizedAction.defensive || (!isGloballyGrappled(next, actor.id) && threatenedByEnemy(next, actor));
          if (
            !exactElig &&
            legalDefensive &&
            (!isTacticsV2(next) || canCastInGrappleState(next, actor, exactDef).allowed) &&
            (exactDef.target === "self"
              ? exactTarget.id === actor.id
              : combatDistanceFeet(next, actor, exactTarget) <= exactRange &&
                hasCombatantLineOfSight(next, actor, exactTarget) &&
                hasCombatantLineOfEffect(next, actor, exactTarget))
          ) {
            explicitPreparedNormal = normalizedAction;
          }
        }
      }
    }
  }
  const match =
    (explicitMetamagic ? normalizedAction : undefined) ??
    explicitPreparedNormal ??
    customFlightAction ??
    customMove ??
    legal.find((candidate) => actionsEqual(candidate, normalizedAction)) ??
    // Conjuração baseada em ponto (`destination`) para zonas/poeira P2, Coluna de Chamas e explosões P6-DANO
    (normalizedAction.type === "cast" &&
    normalizedAction.spellId &&
    (P2_POINT_CAST_SPELL_IDS.has(normalizedAction.spellId) ||
      normalizedAction.spellId === "flame-strike" ||
      P6_DAMAGE_POINT_CAST_SPELL_IDS.has(normalizedAction.spellId) || isP7WavesSpellId(normalizedAction.spellId)) &&
    isValidSpellDestination(next.map, normalizedAction.destination) &&
    hasStandardAction(actor) &&
    canCastSpellInCurrentForm(actor).allowed &&
    spellAvailable(actor, normalizedAction.spellId, normalizedAction.preparedEntryId)
      ? (() => {
          const pDef = getSpell(normalizedAction.spellId!);
          if (isSpellBlockedBySilence(next, actor, pDef)) return undefined;
          const pEntry = resolvePreparedEntryForCast(actor, pDef.id, normalizedAction.preparedEntryId);
          const pCl = effectiveCasterLevelForSpell(actor, pEntry);
          const pRange = effectiveSpellRangeFeet(pDef, pCl);
          const destElev =
            normalizedAction.destinationElevationFeet ??
            elevationAt(next.map, normalizedAction.destination!);
          if (
            terrainDistanceFeet(
              next.map,
              actor.position,
              actor.size,
              normalizedAction.destination!,
              "medium",
              combatantElevationFeet(next.map, actor),
              destElev,
            ) <= pRange &&
            hasCombatLineOfEffect(
              next,
              actor.position,
              normalizedAction.destination!,
              actor.size,
              "medium",
              combatantElevationFeet(next.map, actor),
              destElev,
            )
          ) {
            return normalizedAction;
          }
          return undefined;
        })()
      : undefined) ??
    (normalizedAction.type === "cast" && !normalizedAction.preparedEntryId
      ? legal.find(
          (candidate) =>
            Boolean(candidate.preparedEntryId) &&
            !actor.preparedEntries?.find((entry) => entry.entryId === candidate.preparedEntryId)?.preparedMetamagic &&
            actionsEqual({ ...candidate, preparedEntryId: undefined }, normalizedAction),
        )
      : undefined) ??
    (normalizedAction.type === "divine-wholeness" &&
    legal.some(
      (candidate) =>
        candidate.type === "divine-wholeness" && candidate.actorId === normalizedAction.actorId,
    ) &&
    normalizedAction.amount !== undefined &&
    Number.isInteger(normalizedAction.amount) &&
    normalizedAction.amount >= 1 &&
    normalizedAction.amount <= (actor.divineWholenessRemaining ?? 0)
      ? normalizedAction
      : undefined) ??
    (validateCustomNaturalSequence(next, actor, normalizedAction) ? normalizedAction : undefined);
  if (!match && normalizedAction.type !== "end-turn") {
    if (normalizedAction.type === "cast" && normalizedAction.spellId && hasStandardAction(actor)) {
      let attemptedSpell;
      try {
        attemptedSpell = getSpell(normalizedAction.spellId);
      } catch {
        attemptedSpell = null;
      }
      if (attemptedSpell && spellAvailable(actor, attemptedSpell.id, normalizedAction.preparedEntryId)) {
        const attemptedTarget =
          attemptedSpell.target === "self"
            ? actor
            : next.combatants.find((c) => c.id === normalizedAction.targetId);
        if (attemptedTarget) {
          const attemptedEntry = resolvePreparedEntryForCast(actor, attemptedSpell.id, normalizedAction.preparedEntryId);
          const attemptedCl = effectiveCasterLevelForSpell(actor, attemptedEntry);
          const domainReason = spellTargetEligibilityError(actor, attemptedTarget, attemptedSpell, attemptedCl, {
            action: normalizedAction,
          });
          if (domainReason) throw new Error(domainReason);
        }
      }
    }
    throw new Error(`Ação ilegal: ${normalizedAction.type}`);
  }

  next.actionLog.push(normalizedAction);
  const chosen: CombatAction =
    match &&
    (normalizedAction.type === "cast" ||
      normalizedAction.type === "convert-cleric-cure" ||
      normalizedAction.type === "convert-cleric-inflict")
      ? {
          ...match,
          ...(normalizedAction.actionId ? { actionId: normalizedAction.actionId } : {}),
          ...(normalizedAction.magicVestmentTarget ? { magicVestmentTarget: normalizedAction.magicVestmentTarget } : {}),
          ...(normalizedAction.energyType ? { energyType: normalizedAction.energyType } : {}),
          ...(normalizedAction.targetWeaponId ? { targetWeaponId: normalizedAction.targetWeaponId } : {}),
          ...(normalizedAction.magicFangMode ? { magicFangMode: normalizedAction.magicFangMode } : {}),
          ...(normalizedAction.spellImmunityIds ? { spellImmunityIds: normalizedAction.spellImmunityIds } : {}),
          ...(normalizedAction.shareWithCompanion ? { shareWithCompanion: normalizedAction.shareWithCompanion } : {}),
          ...(normalizedAction.targetIds ? { targetIds: normalizedAction.targetIds } : {}),
          ...(normalizedAction.restorationAbility ? { restorationAbility: normalizedAction.restorationAbility } : {}),
          ...(normalizedAction.restorationMode ? { restorationMode: normalizedAction.restorationMode } : {}),
          ...(normalizedAction.cleanseChoice ? { cleanseChoice: normalizedAction.cleanseChoice } : {}),
          ...(normalizedAction.blindnessDeafnessChoice ? { blindnessDeafnessChoice: normalizedAction.blindnessDeafnessChoice } : {}),
          ...(normalizedAction.destination ? { destination: { ...normalizedAction.destination } } : {}),
          ...(normalizedAction.dispelMode ? { dispelMode: normalizedAction.dispelMode } : {}),
          ...(normalizedAction.dispelEffectId ? { dispelEffectId: normalizedAction.dispelEffectId } : {}),
          ...(normalizedAction.continueCast ? { continueCast: true } : {}),
        }
      : (match ?? normalizedAction);
  let paused = false;
  if (["attack","full-attack","charge","grapple-start","grapple-damage","grapple-pin","grapple-hog-tie",
    "turn-undead","greater-turn-undead","eldritch-blast","eldritch-glaive","hellfire-shield-react"].includes(chosen.type)) {
    breakHideWardForActor(next, actor);
  }
  if (["artifact-cast","use-item","monster-ability","lay-on-hands"].includes(chosen.type) &&
    [chosen.targetId,...(chosen.targetIds??[])].some(id=>{
      const t=next.combatants.find(c=>c.id===id);
      return t && (t.team!==actor.team || (chosen.type==="lay-on-hands" && (t.undead || /\bundead\b/i.test(t.creatureType??""))));
    })) breakHideWardForActor(next,actor);
  // Touching a known undead ally also ends the ward, even when a beneficial spell would not end ordinary invisibility.
  if (["cast","convert-cleric-cure","convert-cleric-inflict"].includes(chosen.type) && chosen.spellId) {
    const spell = getSpell(chosen.spellId);
    if (spell.rangeSpec?.kind === "touch" && [chosen.targetId,...(chosen.targetIds??[])].some(id=>{
      const t=next.combatants.find(c=>c.id===id);
      return t && (t.undead || /\bundead\b/i.test(t.creatureType??""));
    })) breakHideWardForActor(next,actor);
  }

  // Qualquer ação que abandona a sequência manual (movimento, magia, manobra, defesa etc.) descarta ataques restantes
  if (
    actor.pendingSpellCast &&
    !(action.type === "cast" && chosen.continueCast) &&
    action.type !== "five-foot-step" &&
    action.type !== "end-turn" &&
    action.type !== "toggle-hellfire-shield"
  ) {
    cancelPendingSpellCast(next, actor, "outra ação executada durante a canalização");
  }
  if (
    action.type !== "attack" &&
    action.type !== "full-attack" &&
    action.type !== "five-foot-step" &&
    action.type !== "rage" &&
    action.type !== "smite" &&
    action.type !== "grapple-release" &&
    action.type !== "swap-weapon" &&
    action.type !== "toggle-hellfire-shield"
  ) {
    clearAttackSequence(actor);
  }

  if (action.type === "end-turn") {
    advanceTurn(next, rng, true);
  } else if (action.type === "fly" && validatedFly && validatedFly.ok) {
    const flightPath = validatedFly.validated.path;
    if (flightPath.length > 1) {
      const flightExec = executeFlightMove(next, actor, flightPath, rng, {
        aooMode,
        interrupted: chosen,
      });
      if (flightExec.result === "ok") {
        finalizeFlightAction(next, actor, chosen, rng, validatedFly);
      } else if (flightExec.result === "prone") {
        spendInterruptedMove(next, actor, chosen);
        reconcileAirborneAfterStateChange(next, actor, rng, flightHooks(), "derrubado durante voo");
      } else if (flightExec.result === "stopped") {
        reconcileAirborneAfterStateChange(next, actor, rng, flightHooks(), "abatido durante voo");
      }
      paused = flightExec.result === "paused";
    } else {
      finalizeFlightAction(next, actor, chosen, rng, validatedFly);
    }
  } else if (action.type === "move" && chosen.path) {
    const result = executeMove(next, actor, chosen.path, rng, {}, {
      aooMode,
      interrupted: chosen,
    });
    if (result === "ok") spendWalk(next, actor, chosen.path);
    else if (result === "prone") spendInterruptedMove(next, actor, chosen, next.lastMove?.path);
    else if (result === "stopped") spendInterruptedMove(next, actor, chosen, [actor.position]);
    paused = result === "paused";
  } else if (action.type === "dominate-command") {
    if (!canSpendMoveAction(actor)) throw new Error("Redirecionar Dominar Pessoa exige ação de movimento.");
    const domTarget = next.combatants.find((c) => c.id === chosen.targetId);
    if (!domTarget || !chosen.dominateDirective) throw new Error("Alvo ou diretiva inválida para Dominar Pessoa.");
    resolveP2DominateCommand({
      state: next,
      actor,
      target: domTarget,
      directive: chosen.dominateDirective,
      rng,
      hooks: {
        logFn: (ev) => log(next, ev),
        onEffectsRemovedFn: (st, tgt, removed, r) => {
          revertSizeGrowthEffectsOnCombatant(st, tgt, removed, (ev) => log(st, ev));
          syncLegacyCombatantBuffFields(tgt);
          resolveEndOfEffectSacrifices(st, tgt, removed, r);
          handleFlightEffectsRemoved(st, tgt, removed, r, flightHooks(), "expired");
        },
        nowMs: options.nowMs,
        magicCircleEvilBonusFn: magicCircleEvilBonus,
      },
    });
    actor.usedMove = true;
    actor.movedFeet = Math.max(actor.movedFeet ?? 0, effectiveSpeedFeet(actor));
  } else if (action.type === "five-foot-step" && chosen.flightPath && chosen.flightPath.length === 2) {
    const profile = getBestFlightCapability(actor, { inAntimagic: hasAntimagicSuppressionAt(next, actor) });
    const check = profile
      ? canAirborneFiveFootStep(next, actor, profile, chosen.flightPath[1]!)
      : { ok: false as const, reason: "Sem voo ativo." };
    if (!check.ok || !profile) throw new Error(check.ok ? "Sem voo ativo." : check.reason);
    const fromElev = chosen.flightPath[0]!.elevationFeet;
    const end = chosen.flightPath[1]!;
    applyFlightStateAfterPath(next, actor, profile, check.validated);
    actor.fiveFootStepUsed = true;
    actor.usedMove = true;
    const path2d = chosen.flightPath.map((p) => ({ x: p.x, y: p.y }));
    next.lastMove = {
      actorId: actor.id,
      path: path2d,
      flightPath: chosen.flightPath.map((p) => ({ ...p })),
      tag: "five-foot-step",
    };
    log(next, {
      type: "five-foot-step",
      actorId: actor.id,
      path: path2d,
      flightPath: chosen.flightPath.map((p) => ({ ...p })),
      fromElevationFeet: fromElev,
      elevationFeet: end.elevationFeet,
      tag: "five-foot-step",
      message: `${actor.name} faz passo de ajuste aéreo para ${formatMeters(end.elevationFeet)}.`,
    });
    reconcileAntimagicFlightSuppression(next, rng, flightHooks());
  } else if (action.type === "five-foot-step" && chosen.path) {
    const result = executeMove(next, actor, chosen.path, rng, { step: true }, {
      aooMode,
      interrupted: chosen,
    });
    if (result === "ok") {
      actor.fiveFootStepUsed = true;
      actor.usedMove = true;
    } else if (result === "prone") spendInterruptedMove(next, actor, chosen, next.lastMove?.path);
    paused = result === "paused";
  } else if (action.type === "hop-up" || action.type === "jump-down" || action.type === "long-jump") {
    // Valida a aresta antes da reação; o d20 só ocorre após o AoO.
    const edge = chosen.edgeId ? findEdge(next.map, chosen.edgeId) : undefined;
    const down = action.type === "jump-down";
    const long = action.type === "long-jump";
    if ((down || long) && options.aiAuto) throw new Error("Salto requer escolha consciente.");
    const canJump = () => edge && (long ? canPerformLongJump(next, actor, edge) : down ? canPerformJumpDown(next, actor, edge) : canPerformHop(next, actor, edge));
    const resolveJump = () => {
      if (tryEnqueueActivePlayerCheck(next, actor, chosen, options)) {
        paused = true;
        return;
      }
      if (long) resolveLongJump(next, actor, chosen, rng);
      else if (down) resolveJumpDown(next, actor, chosen, rng);
      else resolveHopUp(next, actor, chosen, rng);
    };
    if (!canJump()) throw new Error("Salto indisponível");
    if (threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, "salto em área ameaçada", {
        aooMode, interrupted: chosen, remainingPath: [], moveOpts: {}, movement: true,
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canJump()) resolveJump();
      else if (result === "prone" || result === "ok") spendInterruptedMove(next, actor, chosen);
    } else {
      resolveJump();
    }
  } else if (action.type === "climb") {
    const edge = chosen.edgeId ? findEdge(next.map, chosen.edgeId) : undefined;
    const strict = edge?.requiresFreeHands;
    if (strict && options.aiAuto) throw new Error("Escalada com apoios requer escolha consciente.");
    const canResume = () => !strict || (edge && canPerformSupportedClimb(next, actor, edge, Boolean(chosen.accelerated)));
    const runClimb = () => {
      if (tryEnqueueActivePlayerCheck(next, actor, chosen, options)) {
        paused = true;
        return;
      }
      resolveClimb(next, actor, chosen, rng);
    };
    const threatened = threatenedByEnemy(next, actor);
    if (threatened) {
      const result = provokeAoo(next, actor, actor.position, rng, "escalada em área ameaçada", {
        aooMode,
        interrupted: chosen,
        remainingPath: [],
        moveOpts: {},
        movement: true,
      });
      if (result === "paused") {
        paused = true;
      } else if (result === "ok" && canAct(actor) && !hasCondition(actor, "prone") && canResume()) {
        runClimb();
      } else if (result === "prone" || (strict && result === "ok")) {
        spendInterruptedMove(next, actor, chosen);
      }
    } else {
      runClimb();
    }
  } else if (action.type === "withdraw" && chosen.path) {
    addCondition(actor, "withdrawing");
    const result = executeMove(next, actor, chosen.path, rng, { withdraw: true }, {
      aooMode,
      interrupted: chosen,
    });
    if (result === "ok") {
      actor.usedMove = true;
      actor.usedStandard = true;
      actor.movedThisTurn = true;
      actor.movedFeet = (actor.movedFeet ?? 0) + walkPathCost(next, actor, chosen.path);
    } else if (result === "prone") spendInterruptedMove(next, actor, chosen, next.lastMove?.path);
    paused = result === "paused";
  } else if (action.type === "stand-up") {
    const threatened = threatenedByEnemy(next, actor);
    if (threatened) {
      const result = provokeAoo(next, actor, actor.position, rng, "levantar", {
        aooMode,
        warlockEssencePauseAllowed:true,
        interrupted: action,
        remainingPath: [],
        moveOpts: {},
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        removeCondition(actor, "prone");
        spendStandUp(actor);
        log(next, { type: "stand-up", actorId: actor.id, message: `${actor.name} se levanta.` });
      } else if (result === "prone" || result === "stopped") {
        spendStandUp(actor);
      }
    } else {
      removeCondition(actor, "prone");
      spendStandUp(actor);
      log(next, { type: "stand-up", actorId: actor.id, message: `${actor.name} se levanta.` });
    }
  } else if (action.type === "throw-weapon") {
    if(threatenedByEnemy(next,actor)){const result=provokeAoo(next,actor,actor.position,rng,"arremesso em combate corpo a corpo",{aooMode,interrupted:chosen,remainingPath:[],moveOpts:{}});if(result==="paused")paused=true;else if(result==="ok"&&canAct(actor))resolvePracticeThrow(next,actor,chosen,rng);}
    else resolvePracticeThrow(next,actor,chosen,rng);
  } else if (action.type === "attack") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === chosen.attackId) ?? actor.attacks[0];
    if (!target) throw new Error("Alvo inválido");
    const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
    const resolvedAction: CombatAction = {
      ...chosen,
      damageMode: chosen.damageMode ?? action.damageMode,
    };
    const finishAttack = () => {
      resolveManualOrInitialAttack(next, actor, target, attack, resolvedAction, rng);
    };
    if (ranged && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(
        next,
        actor,
        actor.position,
        rng,
        "ataque à distância em combate corpo a corpo",
        { aooMode, warlockEssencePauseAllowed:true, interrupted: resolvedAction, remainingPath: [], moveOpts: {} },
      );
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) finishAttack();
      else clearAttackSequence(actor);
    } else {
      finishAttack();
    }
  } else if (action.type === "full-attack") {
    const target = next.combatants.find((c) => c.id === chosen.targetId);
    const attack = actor.attacks.find((a) => a.id === chosen.attackId) ?? actor.attacks[0];
    if (!target && !chosen.sequence?.length) throw new Error("Alvo inválido");
    const ranged = attack ? attack.kind === "ranged" || attack.kind === "ranged-touch" : false;
    const finishFull = () => {
      resolveBatchOrRemainingFullAttack(next, actor, target ?? actor, attack, chosen, rng, {
        aiAuto: options.aiAuto,
      });
    };
    if (ranged && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(
        next,
        actor,
        actor.position,
        rng,
        "ataque à distância em combate corpo a corpo",
        { aooMode, warlockEssencePauseAllowed:true, interrupted: chosen, remainingPath: [], moveOpts: {} },
      );
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) finishFull();
      else clearAttackSequence(actor);
    } else {
      finishFull();
    }
  } else if (action.type === "grapple-start") {
    const target = next.combatants.find((c) => c.id === chosen.targetId);
    if (!target) throw new Error("Alvo inválido");
    const provokes = !hasFeat(actor, "improved-grapple");
    const hpBefore = actor.hp;
    if (
      provokes &&
      canMakeAoo(target, next) &&
      !attackingWhileUnseen(next, actor, target) &&
      isCombatantThreatenedBy(next, actor, target, effectiveThreatReachFeet(target))
    ) {
      const result = provokeAoo(next, actor, actor.position, rng, "tentativa de agarrar", {
        aooMode,
        interrupted: chosen,
        remainingPath: [],
        moveOpts: {},
        onlyReactorId: target.id,
        initiatorHpBefore: hpBefore,
      });
      if (result === "paused") {
        paused = true;
      } else if (result === "ok" && canAct(actor)) {
        const queued = resolveGrappleStart(next, actor, target, rng, { initiatorHpBefore: hpBefore });
        endOrdinaryInvisibility(next, actor);
        if (queued) paused = true;
        else spendStandardAction(actor);
      } else if (result === "prone" || result === "stopped") {
        spendStandardAction(actor);
      }
    } else {
      const queued = resolveGrappleStart(next, actor, target, rng);
      endOrdinaryInvisibility(next, actor);
      if (queued) paused = true;
      else spendStandardAction(actor);
    }
  } else if (action.type === "grapple-escape") {
    if (tryEnqueueActivePlayerCheck(next, actor, chosen, options)) {
      paused = true;
    } else {
      resolveGrappleEscape(next, actor, chosen, rng);
      spendStandardAction(actor);
    }
  } else if (action.type === "grapple-damage") {
    endOrdinaryInvisibility(next, actor);
    if (enqueuePinnedFleshrakerCheck(next,actor,chosen,rng,options.nowMs)||tryEnqueueActivePlayerCheck(next, actor, chosen, options)) {
      paused = true;
    } else {
      resolveGrappleDamage(next, actor, chosen, rng);
      spendStandardAction(actor);
    }
  } else if (action.type === "grapple-pin") {
    endOrdinaryInvisibility(next, actor);
    if (tryEnqueueActivePlayerCheck(next, actor, chosen, options)) {
      paused = true;
    } else {
      resolveGrapplePin(next, actor, chosen, rng);
      spendStandardAction(actor);
    }
  } else if (action.type === "grapple-hog-tie") {
    const hogAction = { ...chosen, ...(action.useRope !== undefined ? { useRope: action.useRope } : {}) };
    endOrdinaryInvisibility(next, actor);
    if (tryEnqueueActivePlayerCheck(next, actor, hogAction, options)) {
      paused = true;
    } else {
      resolveGrappleHogTie(next, actor, hogAction, rng);
      spendStandardAction(actor);
    }
  } else if (action.type === "grapple-release") {
    resolveGrappleRelease(next, actor, chosen);
  } else if (action.type === "monster-ability") {
    const spec = (actor.abilitiesSpec ?? []).find((s) => s.id === chosen.abilityId);
    resolveMonsterAbility(next, actor, chosen, rng);
    if (spec?.cost === "full-round") {
      actor.usedFullRound = true;
      actor.usedStandard = true;
      actor.usedMove = true;
    } else {
      spendStandardAction(actor);
    }
  } else if (action.type === "charge" && chosen.path) {
    const chargeTarget = next.combatants.find((c) => c.id === action.targetId);
    const result = executeMove(
      next,
      actor,
      chosen.path,
      rng,
      { charge: true, chargeTargetName: chargeTarget?.name },
      {
        aooMode,
        interrupted: chosen,
      },
    );
    if (result === "ok") {
      finishInterruptedAction(next, actor, action, rng);
    } else if (result === "prone") {
      spendInterruptedMove(next, actor, chosen, next.lastMove?.path);
    }
    paused = result === "paused";
  } else if (action.type === "extinguish-brimstone") {
    if (!canStartFullRoundCast(actor) || isGloballyGrappled(next, actor.id) || !extinguishBrimstoneFlames(actor)) {
      throw new Error("Não é possível extinguir as chamas agora.");
    }
    clearAttackSequence(actor);
    spendFullRoundCastAction(actor);
    log(next,{type:"condition-end",actorId:actor.id,targetId:actor.id,tag:"extinguish-brimstone",
      message: `${actor.name} usa uma rodada completa para apagar as Chamas de Enxofre.`});
  } else if (action.type === "total-defense") {
    addCondition(actor, "total-defense");
    spendStandardAction(actor);
    const ac = publicAc(actor, next);
    log(next, {
      type: "defend",
      tag: "total-defense",
      actorId: actor.id,
      bonus: 4,
      total: ac,
      message: totalDefenseText({ actor: actor.name, bonus: 4, ac }),
    });
  } else if (action.type === "rage") {
    beginRage(next, actor);
  } else if (action.type === "smite") {
    if (actor.smiteRemaining > 0 && !actor.smiteArmed) {
      actor.smiteRemaining -= 1;
      actor.smiteArmed = true;
      log(next, { type: "buff", actorId: actor.id, message: `${actor.name} prepara Destruir o Mal.` });
    }
  } else if (action.type === "lay-on-hands") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    if (target && actor.layOnHands > 0) {
      const need = Math.max(Math.max(0, target.maxHp - target.hp), target.nonlethalDamage ?? 0);
      const amount = Math.min(actor.layOnHands, need);
      if (amount > 0) {
        actor.layOnHands -= amount;
        const beforeHp = target.hp;
        const beforeNl = target.nonlethalDamage ?? 0;
        heal(target, amount);
        const nlHealed = Math.max(0, beforeNl - (target.nonlethalDamage ?? 0));
        log(next, {
          type: "heal",
          actorId: actor.id,
          targetId: target.id,
          dice: [{ sides: 1, value: 1 }],
          bonus: amount - 1,
          total: amount,
          hpHealed: target.hp - beforeHp,
          message: healText({
            name: target.name,
            amount,
            hp: listedHp(target),
            nonlethalHealed: nlHealed > 0 ? nlHealed : undefined,
            nonlethalRemaining: nlHealed > 0 ? listedNonlethal(target) : undefined,
          }),
        });
      }
    }
    spendStandardAction(actor);
  } else if (action.type === "turn-undead" || action.type === "greater-turn-undead") {
    executeSupportedTurning(next, actor, rng, action.type === "greater-turn-undead");
  } else if (action.type === "divine-wholeness") {
    const pool = actor.divineWholenessRemaining ?? 0;
    if (pool <= 0) {
      throw new Error("Sem reserva restante de Plenitude Divina.");
    }
    const need = Math.max(Math.max(0, actor.maxHp - actor.hp), actor.nonlethalDamage ?? 0);
    const requested =
      typeof action.amount === "number" && action.amount > 0
        ? Math.floor(action.amount)
        : need;
    const amount = Math.min(pool, need, requested);
    if (amount <= 0) {
      throw new Error("Plenitude Divina só pode curar ferimentos próprios.");
    }
    actor.divineWholenessRemaining = pool - amount;
    const beforeHp = actor.hp;
    const beforeNl = actor.nonlethalDamage ?? 0;
    heal(actor, amount);
    const nlHealed = Math.max(0, beforeNl - (actor.nonlethalDamage ?? 0));
    log(next, {
      type: "heal",
      actorId: actor.id,
      targetId: actor.id,
      dice: [{ sides: 1, value: 1 }],
      bonus: amount - 1,
      total: amount,
      hpHealed: actor.hp - beforeHp,
      message: `${actor.name} usa Plenitude Divina e recupera ${amount} PV (${listedHp(actor)} · restante: ${actor.divineWholenessRemaining} PV/dia)${nlHealed > 0 ? ` e ${nlHealed} não letal` : ""}.`,
    });
    spendStandardAction(actor);
  } else if (action.type === "power-attack") {
    const amount = action.amount ?? 0;
    if (!hasFeat(actor, "power-attack") || amount < 0 || amount > effectiveBab(actor)) {
      throw new Error("Ataque Poderoso inválido");
    }
    actor.powerAttack = amount;
    log(next, {
      type: "stance",
      actorId: actor.id,
      message:
        amount > 0
          ? `${actor.name} usa Ataque Poderoso (−${amount} ataque).`
          : `${actor.name} encerra o Ataque Poderoso.`,
    });
  } else if (action.type === "combat-expertise") {
    const amount = action.amount ?? 0;
    if (!hasFeat(actor, "combat-expertise") || amount < 0 || amount > stanceCap(effectiveBab(actor))) {
      throw new Error("Especialização em Combate inválida");
    }
    actor.combatExpertise = amount;
    log(next, {
      type: "stance",
      actorId: actor.id,
      message:
        amount > 0
          ? `${actor.name} usa Especialização em Combate (−${amount} ataque, +${amount} CA).`
          : `${actor.name} encerra a Especialização em Combate.`,
    });
  } else if (
    action.type === "cast" ||
    action.type === "convert-cleric-cure" ||
    action.type === "convert-cleric-inflict"
  ) {
    if (isTacticsV2(next) && isGloballyGrappled(next, actor.id)) {
      resolveSpell(next, actor, chosen, rng, { skipProvoke: true });
      spendCastActionForSpell(actor, chosen.spellId);
    } else if (chosen.defensive && threatenedByEnemy(next, actor)) {
      const baseSpell = chosen.spellId ? getSpell(chosen.spellId) : null;
      if (!baseSpell) throw new Error("Magia não informada");
      const prepEntry = chosen.continueCast
        ? undefined
        : chosen.type === "convert-cleric-cure"
          ? resolveClericCureConversion(actor, baseSpell.id, chosen.preparedEntryId)
          : chosen.type === "convert-cleric-inflict"
            ? resolveClericInflictConversion(actor, baseSpell.id, chosen.preparedEntryId)
            : resolvePreparedEntryForCast(actor, baseSpell.id, chosen.preparedEntryId);
      if (!chosen.continueCast && chosen.preparedEntryId && !prepEntry) {
        throw new Error("Espaço de magia preparada indisponível ou já gasto.");
      }
      const effectiveLevel = chosen.continueCast && actor.pendingSpellCast
        ? actor.pendingSpellCast.spellLevel
        : prepEntry?.viaAnyspell
          ? prepEntry.viaAnyspell.arcaneCircle
          : prepEntry?.preparedMetamagic
            ? prepEntry.preparedMetamagic.nativeCircle
            : prepEntry
              ? (prepEntry.nativeDomainCircle ?? baseSpell.levelsByList?.[prepEntry.progressionId] ?? prepEntry.circle)
              : baseSpell.level;
      const dc = 15 + effectiveLevel;
      if (tryEnqueueActivePlayerCheck(next, actor, chosen, options, { dc, effectiveSpellLevel: effectiveLevel, preparedEntryId: prepEntry?.entryId, spellId: baseSpell.id })) {
        paused = true;
      } else {
      const roll = rollD20(rng);
      const bonus = concentrationBonus(actor);
      const total = roll + bonus;
      log(next, {
        type: "concentration",
        actorId: actor.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message:
          total >= dc
            ? `${actor.name} conjura na defensiva (${total} contra CD ${dc}).`
            : `${actor.name} falha na Concentração (${total} contra CD ${dc}) e perde a magia.`,
      });
      if (total < dc) {
        if (chosen.continueCast) {
          actor.pendingSpellCast = undefined;
        } else {
          const spent = spendSpell(
            actor,
            chosen.type === "convert-cleric-cure" || chosen.type === "convert-cleric-inflict"
              ? prepEntry!.spellId
              : baseSpell.id,
            prepEntry?.entryId ?? chosen.preparedEntryId,
          );
          if (spent && chosen.metamagic) debitDivineMetamagic(next, actor, chosen.metamagic);
        }
        spendCastActionForSpell(actor, chosen.spellId);
      } else {
        resolveSpell(next, actor, chosen, rng, { skipProvoke: true });
        spendCastActionForSpell(actor, chosen.spellId);
      }
      }
    } else if (threatenedByEnemy(next, actor)) {
      const hpBefore=actor.hp,baseline=opportunityDamageBaseline(actor),plan=interruptedPreparedPlan(actor,chosen);
      const interrupted=plan?{...chosen,preparedEntryId:plan.entry.entryId}:chosen;
      const result = provokeAoo(next, actor, actor.position, rng, "conjuração", {
        aooMode,interrupted,remainingPath:[],moveOpts:{},initiatorHpBefore:hpBefore,initiatorDamageBaseline:baseline,
        ...(plan?{warlockEssencePauseAllowed:true as const}:{}),
      });
      if(result==="paused")paused=true;
      else if(result==="ok"&&canAct(actor)){
        finishInterruptedAction(next,actor,interrupted,rng,hpBefore,baseline);paused=hasBlockingPendingRolls(next);
      }
    } else {
      resolveSpell(next, actor, chosen, rng, { skipProvoke: true });
      spendCastActionForSpell(actor, chosen.spellId);
    }
  } else if (action.type === "swap-weapon") {
    const cost = swapCost(actor, action.itemId, Boolean(action.drop), next.map);
    if (cost.provokes && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, action.drop ? "pegar arma" : "guardar arma", {
        aooMode,
        interrupted: action,
        remainingPath: [],
        moveOpts: {},
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) resolveSwap(next, actor, action);
    } else {
      resolveSwap(next, actor, action);
    }
  } else if (action.type === "weapon-defending-allocation") {
    if(!chosen.itemId||typeof chosen.amount!=="number"||!allocateDefending(actor,next,chosen.itemId,chosen.amount))throw new Error("Alocação Defensora indisponível.");
    log(next,{type:"buff",actorId:actor.id,targetId:actor.id,tag:"weapon-v9-defending",message:`Defensora: transfere +${chosen.amount} à CA (–${chosen.amount} ataque/dano) até o próximo turno.`});
  } else if (action.type === "weapon-element-command") {
    if(!chosen.itemId||!chosen.abilityId||typeof chosen.armed!=="boolean" || hasAntimagicSuppressionAt(next,actor)||isSonicDamageBlockedBySilence(next,actor))throw new Error("Comando de arma indisponível.");
    const message=executeWeaponElementCommand(actor,chosen.itemId,chosen.abilityId,chosen.armed);
    if(!message)throw new Error("Comando de arma indisponível.");
    spendStandardAction(actor);
    log(next,{type:"buff",actorId:actor.id,targetId:actor.id,tag:"weapon-element-command",message});
  } else if (action.type === "major-cloak-command") {
    // Command word: standard action, does not provoke. Exact legal action was resolved above.
    if(!chosen.itemId||typeof chosen.armed!=="boolean")throw new Error("Comando do manto invalido.");
    if(next.roundItemContext?.contextId.startsWith("mesa:") &&
        (options.majorCloakMesaOwner?.actorId!==actor.id ||
          options.majorCloakMesaOwner?.encounterId!==next.roundItemContext.encounterId ||
          action.roundItemEncounterId!==next.roundItemContext.encounterId))
      throw new Error("Manto na Mesa exige autorização direta do dono.");
    const result=executeMajorCloakCommand(next,actor,chosen.itemId,chosen.armed);
    if(!result.ok)throw new Error("Manto indisponivel neste contexto.");
    clearAttackSequence(actor);
    spendStandardAction(actor);
    log(next,{type:"buff",actorId:actor.id,targetId:actor.id,tag:"major-cloak-command",
      message:`Manto do Deslocamento Maior: ${result.active?"ativado":"desativado"} (restam ${result.remaining} rodadas de uso diario).`});
  } else if (action.type === "use-item") {
    if (threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, "uso de item", {
        aooMode,
        warlockEssencePauseAllowed:true,
        interrupted: action,
        remainingPath: [],
        moveOpts: {},
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        resolveItem(next, actor, action, rng);
        spendStandardAction(actor);
      }
    } else {
      resolveItem(next, actor, action, rng);
      spendStandardAction(actor);
    }
  } else if (action.type === "warlock-invocation") {
    const hpBefore = actor.hp,baseline=opportunityDamageBaseline(actor);
    if (!chosen.defensive && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, "invocação", {
        aooMode, warlockEssencePauseAllowed:true, interrupted: chosen, remainingPath: [], moveOpts: {}, initiatorHpBefore: hpBefore,initiatorDamageBaseline:baseline,
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {finishInterruptedAction(next, actor, chosen, rng, hpBefore,baseline);paused=hasBlockingPendingRolls(next);}
    } else {
      resolveWarlockUtilityAction(next, actor, chosen, rng, warlockHooks());
      spendStandardAction(actor);
    }
  } else if (action.type === "eldritch-blast") {
    const hpBefore = actor.hp,baseline=opportunityDamageBaseline(actor);
    if (!chosen.defensive && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, "invocação (Rajada Mística)", {
        aooMode,
        warlockEssencePauseAllowed:true,
        interrupted: chosen,
        remainingPath: [],
        moveOpts: {},
        initiatorHpBefore: hpBefore,
        initiatorDamageBaseline:baseline,
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        finishInterruptedAction(next, actor, chosen, rng, hpBefore,baseline);
        paused=hasBlockingPendingRolls(next);
      }
    } else {
      resolveEldritchBlastAction(next, actor, chosen, rng, warlockHooks());
      spendStandardAction(actor);
    }
  } else if (action.type === "eldritch-glaive") {
    const hpBefore = actor.hp,baseline=opportunityDamageBaseline(actor);
    if (!chosen.defensive && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, "invocação (Glaive Mística)", {
        aooMode,
        warlockEssencePauseAllowed:true,
        interrupted: chosen,
        remainingPath: [],
        moveOpts: {},
        initiatorHpBefore: hpBefore,
        initiatorDamageBaseline:baseline,
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        finishInterruptedAction(next, actor, chosen, rng, hpBefore,baseline);
        paused=hasBlockingPendingRolls(next);
      }
    } else {
      resolveEldritchGlaiveAction(next, actor, chosen, rng, warlockHooks());
      actor.usedFullRound = true;
      actor.usedStandard = true;
      actor.usedMove = true;
    }
  } else if (action.type === "fiendish-resilience") {
    resolveFiendishResilienceAction(next, actor, warlockHooks());
  } else if (action.type === "hellfire-infusion") {
    resolveHellfireInfusionAction();
  } else if (action.type === "toggle-hellfire-shield") {
    if ((actor.hellfireWarlockLevel ?? 0) < 3) {
      throw new Error("Escudo Infernal exige Bruxo do Fogo Infernal 3º nível.");
    }
    actor.hellfireShieldArmed = Boolean(chosen.armed);
    log(next, {
      type: "info",
      actorId: actor.id,
      tag: "hellfire-shield-toggle",
      message: actor.hellfireShieldArmed
        ? `${actor.name} armou Escudo Infernal (reação imediata autorizada; custo 1 dano CON ao disparar).`
        : `${actor.name} desarmou Escudo Infernal.`,
    });
  } else if (action.type === "revert-form") {
    if (!actor.activeTransformation?.canVoluntarilyRevert) {
      throw new Error("Não há transformação ativa reversível voluntariamente.");
    }
    const reverted = revertTransformationOnCombatant(next, actor);
    spendStandardAction(actor);
    cleanupInvalidHolds(next);
    syncVitalConditions(actor);
    if (reverted.reverted && reverted.previous) {
      log(next, {
        type: "revert-form",
        tag: "revert-form",
        actorId: actor.id,
        targetId: actor.id,
        transformationFormId: reverted.previous.formId,
        transformationActivationId: reverted.previous.activationId,
        transformationRevision: reverted.previous.formRevision + 1,
        message: `${actor.name} retorna à forma natural (encerrou ${reverted.previousFormNamePt}).`,
      });
    }
    reconcileAirborneAfterStateChange(next, actor, rng, flightHooks(), "encerrou forma voadora no ar");
  } else if (action.type === "wake-ally") {
    const target = next.combatants.find(c => c.id === chosen.targetId);
    if (!usesSrdSleepWake(next) || !target || target.team !== actor.team ||
        target.id === actor.id || target.hp <= 0 || !hasStandardAction(actor) ||
        isGloballyGrappled(next, actor.id) || combatDistanceFeet(next, actor, target) > 5 ||
        next.map.walls.includes(keyOf(target.position)) || !hasCombatantLineOfEffect(next, actor, target) || !awakenMagicalSleep(target)) {
      throw new Error("Aliado dormindo fora de alcance ou ação indisponível");
    }
    spendStandardAction(actor);
    log(next, { type: "condition-end", actorId: actor.id, targetId: target.id,
      message: `${actor.name} desperta ${target.name} do Sono mágico.` });
  } else if (action.type === "stabilize") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    if (target && isChecksV3(next) && tryEnqueueActivePlayerCheck(next, actor, chosen, options)) {
      paused = true;
    } else {
    if (target) {
      if (isChecksV3(next)) {
        const res = resolveHealStabilizeCheck(rng, actor, target, effectiveRulesVersion(next));
        if (res.stabilized) {
          removeCondition(target, "dying");
          addCondition(target, "stable");
        }
        log(next, {
          type: "stabilize",
          actorId: actor.id,
          targetId: target.id,
          dice: res.outcome.dice,
          bonus: res.bonus,
          dc: 15,
          total: res.total,
          modifiers: res.outcome.modifiers,
          check: res.outcome,
          message: res.stabilized
            ? `${actor.name} estabiliza ${target.name} (Cura ${res.total} contra CD 15).`
            : `${actor.name} falha ao estabilizar ${target.name} (Cura ${res.total} contra CD 15).`,
        });
      } else {
        removeCondition(target, "dying");
        addCondition(target, "stable");
        log(next, { type: "stabilize", targetId: target.id, message: `${target.name} foi estabilizado.` });
      }
    }
    spendStandardAction(actor);
    }
  }

  if (!paused) syncMoveFlag(actor);

  const strenuous =
    action.type === "throw-weapon" ||
    action.type === "attack" ||
    action.type === "full-attack" ||
    action.type === "charge" ||
    action.type === "total-defense" ||
    action.type === "withdraw" ||
    action.type === "cast" ||
    action.type === "convert-cleric-cure" ||
    action.type === "convert-cleric-inflict" ||
    action.type === "turn-undead" ||
    action.type === "greater-turn-undead" ||
    action.type === "eldritch-blast" ||
    action.type === "eldritch-glaive" ||
    action.type === "warlock-invocation" ||
    action.type === "use-item" ||
    action.type === "stabilize" ||
    action.type === "wake-ally" ||
    action.type === "grapple-start" ||
    action.type === "grapple-escape" ||
    action.type === "grapple-damage" ||
    action.type === "grapple-pin" ||
    action.type === "grapple-hog-tie";
  if (!paused && hasCondition(actor, "disabled") && strenuous) {
    const hpBefore = actor.hp;
    actor.hp -= 1;
    if (actor.hp < 0) {
      addCondition(actor, "dying");
      addCondition(actor, "unconscious");
    }
    noteDown(next, actor, hpBefore);
  }

  if (!paused && next.status === "active") {
    resolvePendingSpellDamageChecks(next, rng);
    reconcileShieldOtherLinks(next, (ev) => log(next, ev));
    reconcileAntimagicFlightSuppression(next, rng, flightHooks());
    for (const unit of next.combatants) {
      if (isCombatantAirborne(next.map, unit)) {
        reconcileAirborneAfterStateChange(next, unit, rng, flightHooks(), "perdeu sustentação no ar");
      }
    }
  }

  reconcilePendingRollsOnState(next, options.nowMs, { rng, hooks: interactiveHooks() });
  next.rngState = rng.state();
  checkEnd(next);
  if (
    next.status === "active" &&
    !paused &&
    !next.pendingAoo &&
    !next.pendingHellfireShield &&
    !hasBlockingPendingRolls(next) &&
    !hasSnaPilotBoundary(next) &&
    !canAct(currentActor(next))
  ) {
    advanceTurn(next, rng, false);
    next.rngState = rng.state();
  }
  return next;
}

function tryEnqueueActivePlayerCheck(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  options: ApplyActionOptions,
  extra?: { dc?: number; effectiveSpellLevel?: number; preparedEntryId?: string; spellId?: string },
): boolean {
  if (
    options.bypassInteractivePrompt ||
    options.aiAuto ||
    !state.interactiveRolls?.enabled ||
    !shouldPromptInteractiveRollForCombatant(state, actor)
  ) {
    return false;
  }

  const ir = state.interactiveRolls;
  const nowMs = options.nowMs;

  if (action.type === "grapple-escape") {
    if (actor.restraint && (!action.holdId || action.holdId === "restraint")) {
      const useEa = action.escapeMethod === "escape-artist";
      const ea = useEa ? escapeArtistModifier(actor) : null;
      if (useEa && ea === null) throw new Error("Arte da Fuga indisponível para esta ficha");
      const dc = useEa ? actor.restraint.useRopeDc : actor.restraint.strengthDc;
      const bonus = useEa ? ea! : abilityModifier(abilityScore(actor, "str"))-weaponAlignmentNegativeLevels(actor);
      const label = useEa ? "Arte da Fuga" : "Força";
      enqueuePendingRoll(ir, {
        kind: "skill",
        subkind: useEa ? "escape-artist" : "strength",
        actor,
        dieSides: 20,
        bonus,
        modifiers: [{ label, value: bonus }],
        dc,
        title: `Libertar-se — ${label}!`,
        narrative: `${actor.name} tenta se soltar de ${actor.restraint.label} (${label} vs CD ${dc}).`,
        nowMs,
        continuation: { kind: "combat-action-check", checkType: "grapple-escape", action },
      });
      return true;
    }
    if (
      hasCondition(actor, "engulfed") &&
      actor.engulfedById &&
      (!action.holdId || action.holdId === `engulf:${actor.engulfedById}`)
    ) {
      const engulfer = state.combatants.find((c) => c.id === actor.engulfedById);
      const dc = engulfEscapeDc(engulfer);
      const useEa = action.escapeMethod === "escape-artist";
      const ea = useEa ? escapeArtistModifier(actor) : null;
      const bonus = ea !== null ? ea : abilityModifier(abilityScore(actor, "str"))-weaponAlignmentNegativeLevels(actor);
      const label = ea !== null ? "Arte da Fuga" : "Força";
      enqueuePendingRoll(ir, {
        kind: "skill",
        subkind: ea !== null ? "escape-artist" : "strength",
        actor,
        dieSides: 20,
        bonus,
        modifiers: [{ label, value: bonus }],
        dc,
        sourceActorId: engulfer?.id,
        sourceActorName: engulfer?.name,
        title: `Escapar do Engolfamento — ${label}!`,
        narrative: `${actor.name} tenta escapar do engolfamento (${label} vs CD ${dc}).`,
        nowMs,
        continuation: { kind: "combat-action-check", checkType: "grapple-escape", action },
      });
      return true;
    }
    const hold = (state.holds ?? []).find((h) => h.id === action.holdId && h.targetId === actor.id);
    if (!hold) throw new Error("Vínculo de agarrar inválido");
    const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
    if (!grappler) throw new Error("Agarrador não encontrado");
    if (hold.mode === "adhesive" || action.escapeMethod === "strength") {
      const dc = adhesiveEscapeDc(grappler, hold);
      const strMod = abilityModifier(abilityScore(actor, "str"));
      enqueuePendingRoll(ir, {
        kind: "skill",
        subkind: "strength",
        actor,
        dieSides: 20,
        bonus: strMod,
        modifiers: [{ label: "Força", value: strMod }],
        dc,
        sourceActorId: grappler.id,
        sourceActorName: grappler.name,
        title: "Força — Romper adesivo!",
        narrative: `${actor.name} puxa para romper o adesivo de ${grappler.name} (Força vs CD ${dc}).`,
        nowMs,
        continuation: { kind: "combat-action-check", checkType: "grapple-escape", action },
      });
      return true;
    }
    // Movimentação Livre escapa automaticamente sem rolagem desnecessária!
    if (hasFreedomOfMovement(actor)) return false;
    const useEa = action.escapeMethod === "escape-artist";
    const ea = useEa ? escapeArtistModifier(actor) : null;
    if (useEa && ea === null) throw new Error("Arte da Fuga indisponível para esta ficha");
    const bonus = useEa ? ea! : grappleModifier(actor);
    const label = useEa ? "Arte da Fuga" : "Agarrar";
    const dualHuman = isDualHumanOpposed(state, actor, grappler);
    const memberPenalty = hold.mode === "member" ? -20 : 0;
    const grapplerBonus = grappleModifier(grappler, { memberPenalty });
    enqueuePendingRoll(ir, {
      kind: "opposed",
      subkind: useEa ? "escape-artist" : "grapple",
      actor,
      dieSides: 20,
      bonus,
      modifiers: [{ label, value: bonus }],
      dcVisibility: "hidden",
      sourceActorId: grappler.id,
      sourceActorName: grappler.name,
      title: `Escapar do Agarrão — ${label}!`,
      narrative: `${actor.name} tenta se soltar de ${grappler.name} usando ${label}. Role 1d20!`,
      nowMs,
      continuation: dualHuman
        ? {
            kind: "opposed-dual-human-initiator",
            maneuverKind: "grapple-escape",
            opposedCheckKind: useEa ? "escape-artist" : "grapple",
            attackerId: actor.id,
            defenderId: grappler.id,
            attackerBonus: bonus,
            defenderBonus: grapplerBonus,
            attackerSkillLabel: label,
            defenderSkillLabel: "Agarrar",
            defenderModifiers: [{ label: "Agarrar", value: grapplerBonus }],
            action,
          }
        : { kind: "combat-action-check", checkType: "grapple-escape", action, opponentId: grappler.id },
    });
    return true;
  }

  if (action.type === "grapple-damage") {
    const hold = (state.holds ?? []).find(
      (h) => h.id === action.holdId && (h.grapplerId === actor.id || (h.targetId === actor.id && h.mode === "normal")),
    );
    if (!hold) throw new Error("Vínculo de agarrar inválido");
    const oppId = hold.grapplerId === actor.id ? hold.targetId : hold.grapplerId;
    const opp = state.combatants.find((c) => c.id === oppId);
    if (!opp || !isTargetableEnemy(opp)) throw new Error("Alvo inválido");
    const actorPenalty = hold.grapplerId === actor.id && hold.mode === "member" ? -20 : 0;
    const oppPenalty = hold.grapplerId === opp.id && hold.mode === "member" ? -20 : 0;
    const bonus = grappleModifier(actor, { memberPenalty: actorPenalty });
    const oppBonus = grappleModifier(opp, { memberPenalty: oppPenalty });
    const dualHuman = isDualHumanOpposed(state, actor, opp);
    enqueuePendingRoll(ir, {
      kind: "opposed",
      subkind: "grapple",
      actor,
      dieSides: 20,
      bonus,
      modifiers: [{ label: "Agarrar", value: bonus }],
      dcVisibility: "hidden",
      sourceActorId: opp.id,
      sourceActorName: opp.name,
      title: `Agarrar — Causar dano em ${opp.name}!`,
      narrative: `${actor.name} pressiona ${opp.name} no agarrar. Role seu teste oposto de Agarrar!`,
      nowMs,
      continuation: dualHuman
        ? {
            kind: "opposed-dual-human-initiator",
            maneuverKind: "grapple-damage",
            opposedCheckKind: "grapple",
            attackerId: actor.id,
            defenderId: opp.id,
            attackerBonus: bonus,
            defenderBonus: oppBonus,
            attackerSkillLabel: "Agarrar",
            defenderSkillLabel: "Agarrar",
            defenderModifiers: [{ label: "Agarrar", value: oppBonus }],
            action,
          }
        : { kind: "combat-action-check", checkType: "grapple-damage", action, opponentId: opp.id },
    });
    return true;
  }

  if (action.type === "grapple-pin") {
    const hold = (state.holds ?? []).find((h) => h.id === action.holdId && canPinInGrapple(actor, h));
    if (!hold) throw new Error("Vínculo inválido para imobilizar no Agarrar");
    const oppId = hold.grapplerId === actor.id ? hold.targetId : hold.grapplerId;
    const opp = state.combatants.find((c) => c.id === oppId);
    if (!opp || !isTargetableEnemy(opp)) throw new Error("Alvo inválido");
    const actorPenalty = hold.grapplerId === actor.id && hold.mode === "member" ? -20 : 0;
    const oppPenalty = hold.grapplerId === opp.id && hold.mode === "member" ? -20 : 0;
    const bonus = grappleModifier(actor, { memberPenalty: actorPenalty });
    const oppBonus = grappleModifier(opp, { memberPenalty: oppPenalty });
    const dualHuman = isDualHumanOpposed(state, actor, opp);
    enqueuePendingRoll(ir, {
      kind: "opposed",
      subkind: "pin",
      actor,
      dieSides: 20,
      bonus,
      modifiers: [{ label: "Agarrar", value: bonus }],
      dcVisibility: "hidden",
      sourceActorId: opp.id,
      sourceActorName: opp.name,
      title: `Imobilizar — ${opp.name}!`,
      narrative: `${actor.name} tenta imobilizar ${opp.name} no agarrar. Role seu teste oposto!`,
      nowMs,
      continuation: dualHuman
        ? {
            kind: "opposed-dual-human-initiator",
            maneuverKind: "grapple-pin",
            opposedCheckKind: "pin",
            attackerId: actor.id,
            defenderId: opp.id,
            attackerBonus: bonus,
            defenderBonus: oppBonus,
            attackerSkillLabel: "Agarrar",
            defenderSkillLabel: "Agarrar",
            defenderModifiers: [{ label: "Agarrar", value: oppBonus }],
            action,
          }
        : { kind: "combat-action-check", checkType: "grapple-pin", action, opponentId: opp.id },
    });
    return true;
  }

  if (action.type === "grapple-hog-tie") {
    const hold = (state.holds ?? []).find((h) => h.id === action.holdId && h.grapplerId === actor.id);
    if (!hold) throw new Error("Vínculo de agarrar inválido para Algemar");
    const target = state.combatants.find((c) => c.id === hold.targetId);
    if (!target) throw new Error("Alvo inválido");
    const eligibility = canHogTieInGrapple(actor, target, hold, { canSpendMoveToDraw: canSpendMoveAction(actor) });
    if (!eligibility.allowed) throw new Error(eligibility.reason ?? "Algemar indisponível");
    const avail = availableRestraints(actor);
    const restraint = (action.restraintKind ? avail.find((r) => r.kind === action.restraintKind) : undefined) ?? avail[0];
    if (!restraint) throw new Error("Sem corda, corrente ou algemas disponíveis");
    const grappleMod = grappleModifier(actor);
    const ropeMod = ropeSkillModifier(actor, restraint.kind);
    const useRopeChosen = action.useRope !== undefined ? action.useRope : ropeMod > grappleMod;
    const bonus = useRopeChosen ? ropeMod : grappleMod;
    const label = useRopeChosen ? "Usar Cordas" : "Agarrar";
    const targetGrapple = grappleModifier(target);
    const targetEa = escapeArtistModifier(target);
    const targetUsesEa = targetEa !== null && targetEa > targetGrapple;
    const targetBonus = targetUsesEa ? targetEa! : targetGrapple;
    const targetLabel = targetUsesEa ? "Arte da Fuga" : "Agarrar";
    const dualHuman = isDualHumanOpposed(state, actor, target);
    enqueuePendingRoll(ir, {
      kind: "opposed",
      subkind: "hog-tie",
      actor,
      dieSides: 20,
      bonus,
      modifiers: [{ label, value: bonus }],
      dcVisibility: "hidden",
      sourceActorId: target.id,
      sourceActorName: target.name,
      title: `Algemar — ${target.name}!`,
      narrative: `${actor.name} tenta prender ${target.name} com ${restraint.label} (${label}). Role 1d20!`,
      nowMs,
      continuation: dualHuman
        ? {
            kind: "opposed-dual-human-initiator",
            maneuverKind: "grapple-hog-tie",
            opposedCheckKind: "hog-tie",
            attackerId: actor.id,
            defenderId: target.id,
            attackerBonus: bonus,
            defenderBonus: targetBonus,
            attackerSkillLabel: label,
            defenderSkillLabel: targetLabel,
            defenderModifiers: [{ label: targetLabel, value: targetBonus }],
            action,
            useRopeChosen,
            targetUsesEa,
            restraintKind: restraint.kind,
          }
        : { kind: "combat-action-check", checkType: "grapple-hog-tie", action, opponentId: target.id },
    });
    return true;
  }

  if (action.type === "climb") {
    if (!hasTerrain(state.map) || !action.edgeId) return false;
    const edge = findEdge(state.map, action.edgeId);
    if (!edge || edge.mode !== "climb") return false;
    const baseMod = climbModifier(actor);
    const accelPenalty = action.accelerated ? -5 : 0;
    const bonus = baseMod + accelPenalty;
    const dc = edge.dc ?? 5;
    const mods: RollModifier[] = [{ label: "Escalar", value: baseMod }];
    if (accelPenalty) mods.push({ label: "acelerada", value: accelPenalty });
    enqueuePendingRoll(ir, {
      kind: "skill",
      subkind: "climb",
      actor,
      dieSides: 20,
      bonus,
      modifiers: mods,
      dc,
      title: "Escalar — Subir obstáculo!",
      narrative: `${actor.name} tenta escalar${action.accelerated ? " (acelerada −5)" : ""} (Escalar vs CD ${dc}).`,
      nowMs,
      continuation: { kind: "combat-action-check", checkType: "climb", action },
    });
    return true;
  }

  if (action.type === "hop-up" || action.type === "jump-down" || action.type === "long-jump") {
    if (!hasTerrain(state.map) || !action.edgeId) return false;
    const edge = findEdge(state.map, action.edgeId);
    if (!edge) return false;
    // Queda Suave em descida voluntária não requer rolagem (determinístico)!
    if (action.type === "jump-down" && jumpDownFeatherFall(state, actor, edge)) return false;
    const bonus = jumpModifier(actor,{inAntimagic:hasAntimagicSuppressionAt(state,actor)});
    const dc =
      action.type === "hop-up"
        ? HOP_UP_DC
        : action.type === "jump-down"
          ? JUMP_DOWN_DC
          : longJumpDc(state, actor, edge);
    enqueuePendingRoll(ir, {
      kind: "skill",
      subkind: action.type,
      actor,
      dieSides: 20,
      bonus,
      modifiers: [{ label: "Saltar", value: bonus }],
      dc,
      title: `Saltar — CD ${dc}!`,
      narrative: `${actor.name} salta (Saltar vs CD ${dc}). Role 1d20!`,
      nowMs,
      continuation: { kind: "combat-action-check", checkType: action.type, action },
    });
    return true;
  }

  if (action.type === "stabilize") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) return false;
    const bonus = (actor.heal ?? abilityModifier(abilityScore(actor, "wis")))-weaponAlignmentNegativeLevels(actor);
    enqueuePendingRoll(ir, {
      kind: "skill",
      subkind: "heal-stabilize",
      actor,
      dieSides: 20,
      bonus,
      modifiers: [{ label: "Cura", value: bonus }],
      dc: 15,
      title: `Cura — Estabilizar ${target.name}!`,
      narrative: `${actor.name} presta socorro a ${target.name} (Cura vs CD 15). Role 1d20!`,
      nowMs,
      continuation: { kind: "combat-action-check", checkType: "stabilize-heal", action },
    });
    return true;
  }

  if (
    (action.type === "cast" ||
      action.type === "convert-cleric-cure" ||
      action.type === "convert-cleric-inflict") &&
    action.defensive
  ) {
    const bonus = concentrationBonus(actor);
    const dc = extra?.dc ?? 15;
    enqueuePendingRoll(ir, {
      kind: "concentration",
      subkind: "defensive-cast",
      actor,
      dieSides: 20,
      bonus,
      modifiers: [{ label: "Concentração", value: bonus }],
      dc,
      sourceRef: extra?.spellId ?? action.spellId,
      title: "Concentração — Conjurar na defensiva!",
      narrative: `${actor.name} conjura sob ameaça (Concentração vs CD ${dc}). Role 1d20!`,
      nowMs,
      continuation: {
        kind: "combat-action-check",
        checkType: "defensive-cast",
        action,
        preparedEntryId: extra?.preparedEntryId,
        spellId: extra?.spellId,
        effectiveSpellLevel: extra?.effectiveSpellLevel,
      },
    });
    return true;
  }

  return false;
}

function resolveEffectiveSpellForSrBatch(
  caster: Combatant,
  batch: PendingSpellSrBatch,
): {
  spell: ReturnType<typeof getSpell>;
  action: CombatAction;
  spellAbilityOverride?: Ability;
  castMetadata: SpellSrCastMetadata;
} {
  const baseSpell = getSpell(batch.spellId);
  const entryId = batch.preparedEntryId ?? batch.action.preparedEntryId;
  const matchedEntry = entryId
    ? caster.preparedEntries?.find((e) => e.entryId === entryId)
    : undefined;
  const anyspell = batch.viaAnyspell ?? matchedEntry?.viaAnyspell;
  const isConversion =
    batch.action.type === "convert-cleric-cure" ||
    batch.action.type === "convert-cleric-inflict";

  let effectiveLevel = batch.effectiveSpellLevel;
  let effectiveAbility = batch.spellAbilityOverride;
  let effectiveMeta = batch.effectiveMetamagic ?? batch.action.metamagic;
  let originProgressionId = batch.originProgressionId ?? matchedEntry?.progressionId;
  let originListId = batch.originListId;
  let originKind = batch.originKind;

  // Compatibilidade estritamente read-only para snapshots legados sem `effectiveSpellLevel`
  // (jamais consome espaço novamente, jamais toca RNG nem promove círculo falso do catálogo).
  if (effectiveLevel === undefined) {
    if (anyspell) {
      effectiveLevel = anyspell.arcaneCircle;
      effectiveAbility = effectiveAbility ?? anyspell.spellAbility;
      originListId = originListId ?? anyspell.arcaneListId;
      originKind = originKind ?? "anyspell";
    } else if (matchedEntry) {
      const prog = caster.casterProgressions?.find((p) => p.listId === matchedEntry.progressionId);
      const listId = originListId ?? prog?.listId ?? matchedEntry.progressionId;
      effectiveLevel = isConversion
        ? (baseSpell.levelsByList?.[listId] ?? baseSpell.levelsByList?.cleric ?? baseSpell.level)
        : (matchedEntry.preparedMetamagic?.nativeCircle ??
          matchedEntry.nativeDomainCircle ??
          baseSpell.levelsByList?.[listId] ??
          matchedEntry.circle);
      effectiveAbility = effectiveAbility ?? prog?.spellAbility;
      originListId = originListId ?? listId;
      if (!effectiveMeta && matchedEntry.preparedMetamagic) {
        effectiveMeta = { featId: matchedEntry.preparedMetamagic.featId, paidWithDmm: false };
      }
      originKind =
        originKind ??
        (batch.action.type === "convert-cleric-cure"
          ? "cleric-cure-conversion"
          : batch.action.type === "convert-cleric-inflict"
            ? "cleric-inflict-conversion"
            : matchedEntry.preparedMetamagic
              ? "prepared-metamagic"
              : matchedEntry.domainRestricted
                ? "prepared-domain"
                : "prepared-normal");
    } else if (isConversion) {
      effectiveLevel = baseSpell.levelsByList?.cleric ?? baseSpell.level;
      originListId = originListId ?? "cleric";
      originKind =
        originKind ??
        (batch.action.type === "convert-cleric-cure"
          ? "cleric-cure-conversion"
          : "cleric-inflict-conversion");
    } else if (originListId && baseSpell.levelsByList?.[originListId] !== undefined) {
      effectiveLevel = baseSpell.levelsByList[originListId];
    } else if (caster.casterProgressions?.length === 1) {
      const onlyProg = caster.casterProgressions[0]!;
      effectiveLevel = baseSpell.levelsByList?.[onlyProg.listId] ?? baseSpell.level;
      effectiveAbility = effectiveAbility ?? onlyProg.spellAbility;
      originProgressionId = originProgressionId ?? onlyProg.listId;
      originListId = originListId ?? onlyProg.listId;
    } else if (caster.preparedEntries?.length) {
      const candidateLevels = new Set<number>();
      for (const candidate of caster.preparedEntries) {
        if (canonicalizeSpellId(candidate.spellId) !== baseSpell.id) continue;
        if (candidate.viaAnyspell) {
          candidateLevels.add(candidate.viaAnyspell.arcaneCircle);
        } else {
          const prog = caster.casterProgressions?.find((p) => p.listId === candidate.progressionId);
          const listId = prog?.listId ?? candidate.progressionId;
          candidateLevels.add(
            candidate.preparedMetamagic?.nativeCircle ??
              candidate.nativeDomainCircle ??
              baseSpell.levelsByList?.[listId] ??
              candidate.circle,
          );
        }
      }
      effectiveLevel = candidateLevels.size === 1 ? [...candidateLevels][0]! : baseSpell.level;
    } else {
      effectiveLevel = baseSpell.level;
    }
    originKind = originKind ?? "legacy";
  }

  const effectiveSchool = batch.spellSchool ?? baseSpell.school;
  const effectiveSpell = {
    ...baseSpell,
    level: effectiveLevel,
    ...(effectiveSchool ? { school: effectiveSchool } : {}),
  };
  const resumedAction: CombatAction =
    effectiveMeta && !batch.action.metamagic
      ? { ...batch.action, metamagic: { ...effectiveMeta } }
      : batch.action;

  const castMetadata: SpellSrCastMetadata = {
    effectiveSpellLevel: effectiveSpell.level,
    ...(effectiveSpell.school ? { spellSchool: effectiveSpell.school } : {}),
    ...(effectiveAbility ? { spellAbilityOverride: effectiveAbility } : {}),
    ...(entryId ? { preparedEntryId: entryId } : {}),
    ...(originProgressionId ? { originProgressionId } : {}),
    ...(originListId ? { originListId } : {}),
    ...(originKind ? { originKind } : {}),
    ...(batch.domainRestricted ?? matchedEntry?.domainRestricted ? { domainRestricted: true } : {}),
    ...(batch.slotCircle ?? matchedEntry?.circle !== undefined
      ? { slotCircle: batch.slotCircle ?? matchedEntry?.circle }
      : {}),
    ...(anyspell ? { viaAnyspell: structuredClone(anyspell) } : {}),
    ...(effectiveMeta ? { effectiveMetamagic: { ...effectiveMeta } } : {}),
  };

  return {
    spell: effectiveSpell,
    action: resumedAction,
    spellAbilityOverride: effectiveAbility,
    castMetadata,
  };
}

function interactiveHooks(): InteractiveCombatHooks {
  return {
    r4HostContext:()=>activeActionOptions?.r4HostContext,
    canResolvePrivateSpellStorageSr:()=>activeActionOptions?.privateSpellStorageSrHost===privateSpellStorageSrAuthority,
    log,
    hurt: (state, target, amount, opts) => hurt(state, target, amount, opts as DamageOptions),
    hurtFlameStrikeSplit: (state, target, postSaveAmount) =>
      hurtFlameStrikeSplit(state, target, postSaveAmount),
    listedHp,
    checkEnd,
    stepTurnIndex,
    skipInactive,
    advanceTurn,
    killInstantDeath,
    revertTransformationIfDead,
    nextHoldId,
    applyConstrictDamage,
    currentActor,
    continueWarlockEssence: (state, cont, rng) => {
      if (cont.aooResume) {
        if (state.pendingAoo || state.status !== "active") return;
        state.pendingAoo = cont.aooResume.pending;
        resumeAfterAoo(state,rng,cont.aooResume.mode);
        return;
      }
      const actor = state.combatants.find(c => c.id === cont.actorId);
      const target = state.combatants.find(c => c.id === cont.targetId);
      if (actor && target && cont.glaive && state.initiative[state.turnIndex]?.id === actor.id && actor.usedFullRound) {
        continueEldritchGlaiveStrikes(state, actor, target, rng, warlockHooks(), cont.glaive);
      }
    },
    executeDeferredCombatActionCheck: (state, actor, cont, rng) => {
      const prevOpts = activeActionOptions;
      activeActionOptions = { ...(prevOpts ?? {}), bypassInteractivePrompt: true };
      const logStart = state.log.length;
      try {
        const action = cont.action;
        if (cont.checkType === "grapple-start") {
          const target = state.combatants.find((c) => c.id === action.targetId);
          if (!target) throw new Error("Alvo inválido");
          resolveGrappleStart(state, actor, target, rng, { skipTouch: true });
          spendStandardAction(actor);
        } else if (cont.checkType === "grapple-escape") {
          resolveGrappleEscape(state, actor, action, rng);
          spendStandardAction(actor);
        } else if (cont.checkType === "grapple-damage") {
          resolveGrappleDamage(state, actor, action, rng);
          spendStandardAction(actor);
        } else if (cont.checkType === "grapple-pin") {
          resolveGrapplePin(state, actor, action, rng);
          spendStandardAction(actor);
        } else if (cont.checkType === "grapple-hog-tie") {
          resolveGrappleHogTie(state, actor, action, rng);
          spendStandardAction(actor);
        } else if (cont.checkType === "climb") {
          resolveClimb(state, actor, action, rng);
        } else if (cont.checkType === "hop-up") {
          resolveHopUp(state, actor, action, rng);
        } else if (cont.checkType === "jump-down") {
          resolveJumpDown(state, actor, action, rng);
        } else if (cont.checkType === "long-jump") {
          resolveLongJump(state, actor, action, rng);
        } else if (cont.checkType === "stabilize-heal") {
          const target = state.combatants.find((c) => c.id === action.targetId);
          if (target) {
            const res = resolveHealStabilizeCheck(rng, actor, target, effectiveRulesVersion(state));
            if (res.stabilized) {
              removeCondition(target, "dying");
              addCondition(target, "stable");
            }
            log(state, {
              type: "stabilize",
              actorId: actor.id,
              targetId: target.id,
              dice: res.outcome.dice,
              bonus: res.bonus,
              dc: 15,
              total: res.total,
              modifiers: res.outcome.modifiers,
              check: res.outcome,
              message: res.stabilized
                ? `${actor.name} estabiliza ${target.name} (Cura ${res.total} contra CD 15).`
                : `${actor.name} falha ao estabilizar ${target.name} (Cura ${res.total} contra CD 15).`,
            });
          }
          spendStandardAction(actor);
        } else if(cont.checkType==="post-aoo-prepared-concentration"){
          const plan=interruptedPreparedPlan(actor,action);
          if(!plan||plan.entry.entryId!==cont.preparedEntryId||plan.spellId!==cont.spellId||plan.level!==cont.effectiveSpellLevel||!Number.isSafeInteger(cont.opportunityDamage)||cont.opportunityDamage!<=0||state.initiative[state.turnIndex]?.id!==actor.id||!canAct(actor))throw Error("Concentração de magia preparada indisponível.");
          activeActionOptions={...(prevOpts??{}),bypassInteractivePrompt:false};
          settleInterruptedPrepared(state,actor,action,rng,cont.opportunityDamage!,plan,false);
        } else if (cont.checkType === "post-aoo-warlock-concentration") {
          if(!["warlock-invocation","eldritch-blast","eldritch-glaive"].includes(action.type)||!Number.isSafeInteger(cont.opportunityDamage)||cont.opportunityDamage!<=0||!Number.isSafeInteger(cont.effectiveSpellLevel)||cont.effectiveSpellLevel!<0||state.initiative[state.turnIndex]?.id!==actor.id||!canAct(actor))throw Error("Concentração de invocação indisponível.");
          activeActionOptions={...(prevOpts??{}),bypassInteractivePrompt:false};
          settleInterruptedWarlock(state,actor,action,rng,cont.opportunityDamage!,cont.effectiveSpellLevel!,false);
        } else if (cont.checkType === "defensive-cast") {
          const baseSpell = (cont.spellId ?? action.spellId) ? getSpell(cont.spellId ?? action.spellId!) : null;
          if (!baseSpell) throw new Error("Magia não informada");
          const prepEntry =
            action.type === "convert-cleric-cure"
              ? resolveClericCureConversion(actor, baseSpell.id, cont.preparedEntryId ?? action.preparedEntryId)
              : action.type === "convert-cleric-inflict"
                ? resolveClericInflictConversion(actor, baseSpell.id, cont.preparedEntryId ?? action.preparedEntryId)
                : resolvePreparedEntryForCast(actor, baseSpell.id, cont.preparedEntryId ?? action.preparedEntryId);
          const effectiveLevel = cont.effectiveSpellLevel ?? baseSpell.level;
          if(!idiocyCastAbilityAllowed(actor,prepEntry,effectiveLevel,action.type==="convert-cleric-cure"||action.type==="convert-cleric-inflict"))throw new Error("Atributo efetivo insuficiente para conjurar esta magia.");
          const dc = 15 + effectiveLevel;
          const roll = rollD20(rng);
          const bonus = concentrationBonus(actor);
          const total = roll + bonus;
          log(state, {
            type: "concentration",
            actorId: actor.id,
            dice: [{ sides: 20, value: roll }],
            bonus,
            dc,
            total,
            message:
              total >= dc
                ? `${actor.name} conjura na defensiva (${total} contra CD ${dc}).`
                : `${actor.name} falha na Concentração (${total} contra CD ${dc}) e perde a magia.`,
          });
          if (total < dc) {
            const spent = spendSpell(
              actor,
              action.type === "convert-cleric-cure" || action.type === "convert-cleric-inflict"
                ? prepEntry!.spellId
                : baseSpell.id,
              prepEntry?.entryId ?? action.preparedEntryId,
            );
            if (spent && action.metamagic) debitDivineMetamagic(state, actor, action.metamagic);
            spendStandardAction(actor);
          } else {
            // Permite que RM do conjurador e saves dos alvos continuem interativos após passar na Concentração defensiva!
            activeActionOptions = { ...(prevOpts ?? {}), bypassInteractivePrompt: false };
            resolveSpell(state, actor, action, rng, { skipProvoke: true });
            spendStandardAction(actor);
          }
        }
        syncMoveFlag(actor);
        const strenuousCheck =
          cont.checkType === "grapple-start" ||
          cont.checkType === "grapple-escape" ||
          cont.checkType === "grapple-damage" ||
          cont.checkType === "grapple-pin" ||
          cont.checkType === "grapple-hog-tie" ||
          cont.checkType === "stabilize-heal" ||
          cont.checkType === "defensive-cast" || cont.checkType === "post-aoo-warlock-concentration" || cont.checkType === "post-aoo-prepared-concentration";
        if (hasCondition(actor, "disabled") && strenuousCheck) {
          const hpBefore = actor.hp;
          actor.hp -= 1;
          if (actor.hp < 0) {
            addCondition(actor, "dying");
            addCondition(actor, "unconscious");
          }
          noteDown(state, actor, hpBefore);
        }
      } finally {
        activeActionOptions = prevOpts;
      }
      const emitted = state.log.slice(logStart);
      const primary = emitted.find((e) => e.dice && e.dice.length > 0) ?? emitted[0];
      return {
        dice: primary?.dice ?? [],
        bonus: primary?.bonus ?? 0,
        total: primary?.total ?? 0,
        dc: primary?.dc,
        passed: primary?.opposed
          ? primary.opposed.winner === "actor"
          : primary?.dc !== undefined && primary?.total !== undefined
            ? primary.total >= primary.dc
            : undefined,
        summaryPt: primary?.message ?? `${actor.name} resolveu o teste.`,
        opposed: primary?.opposed,
      };
    },
    executeSpellAfterSrSuccess: (state, caster, batch: PendingSpellSrBatch, rng) => {
      const resolved = resolveEffectiveSpellForSrBatch(caster, batch);
      const prevOpts = activeActionOptions;
      activeActionOptions = {
        ...(prevOpts ?? {}),
        bypassInteractivePrompt: false,
        srPreResolvedOutcomes: batch.srOutcomes,
        ...(batch.touchAlreadyHit ? { srTouchAlreadyHit: true } : {}),
        ...(batch.focusPosition ? { srBatchFocusPosition: batch.focusPosition } : {}),
        ...(batch.focusElevationFeet !== undefined
          ? { srBatchFocusElevationFeet: batch.focusElevationFeet }
          : {}),
        ...(batch.snapshotTargetIds ? { srBatchSnapshotTargetIds: batch.snapshotTargetIds } : {}),
        ...(batch.hiddenTargetIds ? { srBatchHiddenTargetIds: batch.hiddenTargetIds } : {}),
      };
      try {
        resolveSpellEffect(
          state,
          caster,
          resolved.spell,
          resolved.action,
          rng,
          batch.effectiveCl,
          resolved.spellAbilityOverride,
          resolved.castMetadata,
        );
        if (batch.hostileCast) endOrdinaryInvisibility(state, caster, false);
        checkEnd(state);
      } finally {
        activeActionOptions = prevOpts;
      }
    },
    executeDualHumanOpposedOutcome: (state, attacker, defender, cont, check, rng) => {
      if(cont.sourceLabel===FLESHRAKER_POUNCE_GRAPPLE_SOURCE)return {summaryPt:settleLocalPounceGrappleP3(state,attacker.id,defender.id,check)};
      const prevOpts = activeActionOptions;
      activeActionOptions = { ...(prevOpts ?? {}), bypassInteractivePrompt: true };
      const logStart = state.log.length;
      try {
        if (cont.maneuverKind === "grapple-start") {
          resolveGrappleStart(state, attacker, defender, rng, {
            skipTouch: true,
            preResolvedOpposed: check,
          });
          spendStandardAction(attacker);
          syncMoveFlag(attacker);
        } else if (cont.maneuverKind === "grapple-escape" && cont.action) {
          resolveGrappleEscape(state, attacker, cont.action, rng, check);
          spendStandardAction(attacker);
          syncMoveFlag(attacker);
        } else if (cont.maneuverKind === "grapple-damage" && cont.action) {
          resolveGrappleDamage(state, attacker, cont.action, rng, check,cont.sourceLabel===FLESHRAKER_PINNED_RAKE_SOURCE);
          spendStandardAction(attacker);
          syncMoveFlag(attacker);
        } else if (cont.maneuverKind === "grapple-pin" && cont.action) {
          resolveGrapplePin(state, attacker, cont.action, rng, check);
          spendStandardAction(attacker);
          syncMoveFlag(attacker);
        } else if (cont.maneuverKind === "grapple-hog-tie" && cont.action) {
          resolveGrappleHogTie(state, attacker, cont.action, rng, check);
          spendStandardAction(attacker);
          syncMoveFlag(attacker);
        } else if (cont.maneuverKind === "trip") {
          const pounceTrip=isFleshrakerTripEnabled(state)&&cont.sourceLabel===FLESHRAKER_POUNCE_TRIP_SOURCE;
          const summary = formatOpposedCheck({
            actorName: attacker.name,
            targetName: defender.name,
            actorRoll: check.actorRoll,
            actorBonus: check.actorBonus,
            actorTotal: check.actorTotal,
            targetRoll: check.targetRoll!,
            targetBonus: check.targetBonus!,
            targetTotal: check.targetTotal!,
            rerolls: check.rerolls,
          });
          if (check.winner === "actor") {
            addCondition(defender, "prone");
            log(state, {
              type: "trip",
              ...(pounceTrip?{tag:FLESHRAKER_POUNCE_TRIP_SOURCE,sourceAbilityId:FLESHRAKER_POUNCE_ID}:{}),
              actorId: attacker.id,
              targetId: defender.id,
              dice: [{ sides: 20, value: check.targetRoll! }],
              bonus: check.targetBonus!,
              total: check.targetTotal!,
              opposed: check,
              message: `${defender.name} foi derrubado (${check.actorTotal} × ${check.targetTotal}). ${summary}.`,
            });
            if(pounceTrip)logPounceGrappleAdjudication(attacker,defender,ev=>log(state,ev),state.fleshrakerPounceGrapplePractice===true);
          } else {
            log(state, {
              type: "trip-fail",
              ...(pounceTrip?{tag:FLESHRAKER_POUNCE_TRIP_SOURCE,sourceAbilityId:FLESHRAKER_POUNCE_ID}:{}),
              actorId: attacker.id,
              targetId: defender.id,
              dice: [{ sides: 20, value: check.targetRoll! }],
              bonus: check.targetBonus!,
              total: check.targetTotal!,
              opposed: check,
              message: `${defender.name} resiste à tentativa de derrubar (${check.targetTotal} × ${check.actorTotal}). ${summary}.`,
            });
          }
        } else if (cont.maneuverKind === "improved-grab") {
          const summary = formatOpposedCheck({
            actorName: attacker.name,
            targetName: defender.name,
            actorRoll: check.actorRoll,
            actorBonus: check.actorBonus,
            actorTotal: check.actorTotal,
            targetRoll: check.targetRoll!,
            targetBonus: check.targetBonus!,
            targetTotal: check.targetTotal!,
            rerolls: check.rerolls,
          });
          if (check.winner === "actor") {
            const hold: Hold = {
              id: nextHoldId(state),
              grapplerId: attacker.id,
              targetId: defender.id,
              mode: cont.mode ?? "normal",
              sourceAbilityId: cont.grabSpecId ?? "improved-grab",
              memberId: cont.slotKey,
              initiatingAttackId: cont.attackId ?? "natural",
              anchor: { ...attacker.position },
              escapeSquare: { ...defender.position },
              roundStarted: state.round,
            };
            state.holds = [...(state.holds ?? []), hold];
            defender.position = { ...attacker.position };
            syncGrappledConditions(state);
            const modeNote = cont.mode === "member" ? " (mantido com o membro, −20)" : "";
            log(state, {
              type: "grapple-hold",
              actorId: attacker.id,
              targetId: defender.id,
              holdId: hold.id,
              sourceAbilityId: cont.grabSpecId,
              dice: [{ sides: 20, value: check.targetRoll! }],
              bonus: check.targetBonus!,
              total: check.targetTotal!,
              opposed: check,
              message: `${cont.attackName ?? "Agarrar"} prendeu ${defender.name} (${check.actorTotal} × ${check.targetTotal})${modeNote}. ${summary}.`,
            });
            const constrict = findConstrictAbility(attacker);
            if (constrict) {
              applyConstrictDamage(state, attacker, defender, constrict, rng);
            }
          } else {
            log(state, {
              type: "grapple-fail",
              actorId: attacker.id,
              targetId: defender.id,
              sourceAbilityId: cont.grabSpecId,
              dice: [{ sides: 20, value: check.targetRoll! }],
              bonus: check.targetBonus!,
              total: check.targetTotal!,
              opposed: check,
              message: `${defender.name} escapa do Agarrar Melhorado de ${attacker.name} (${check.targetTotal} × ${check.actorTotal}). ${summary}.`,
            });
          }
        }
        const strenuousManeuver =
          cont.maneuverKind === "grapple-start" ||
          cont.maneuverKind === "grapple-escape" ||
          cont.maneuverKind === "grapple-damage" ||
          cont.maneuverKind === "grapple-pin" ||
          cont.maneuverKind === "grapple-hog-tie";
        if (hasCondition(attacker, "disabled") && strenuousManeuver) {
          const hpBefore = attacker.hp;
          attacker.hp -= 1;
          if (attacker.hp < 0) {
            addCondition(attacker, "dying");
            addCondition(attacker, "unconscious");
          }
          noteDown(state, attacker, hpBefore);
        }
        checkEnd(state);
      } finally {
        activeActionOptions = prevOpts;
      }
      const emitted = state.log.slice(logStart);
      return {
        summaryPt: emitted[0]?.message ?? `${defender.name} concluiu o teste oposto.`,
      };
    },
    resolveFlightStallFailure: (state, actor, rng) => {
      reconcileAirborneAfterStateChange(state, actor, rng, flightHooks(), "falhou em recuperar estol");
    },
    collectBurstCells: (state, center, radius) => collectBurstCells(state, center, radius),
    onP2EffectsRemoved: (state, target, removed, rng) => {
      revertSizeGrowthEffectsOnCombatant(state, target, removed, (ev) => log(state, ev));
      syncLegacyCombatantBuffFields(target);
      resolveEndOfEffectSacrifices(state, target, removed, rng);
      handleFlightEffectsRemoved(state, target, removed, rng, flightHooks(), "expired");
    },
    finishParalyzedTurnAfterRepeatedSave: (state, actor, broken, rng) => {
      finishParalyzedTurn(state, actor, broken, rng);
    },
    reconcileAfterStateChange: (state, rng) => {
      // Damage may have come from an interactive save or a reaction. Give
      // the pilot's owner a P3 request before allowing continuation.
      for(const unit of state.combatants){
        if(unit.pendingSpellCast?.arcaneEnlargeSelf){
          if(!canAct(unit)||hasAntimagicSuppressionAt(state,unit)||isSpellBlockedBySilence(state,unit,getSpell("enlarge-person")))cancelPendingSpellCast(state,unit,"interrompido durante conjuração");
          else enqueueNextEnlargeSelfConcentration(state,unit,activeActionOptions?.nowMs??Date.now(),ev=>log(state,ev));
        }
      }
      reconcilePendingRollsOnState(state, activeActionOptions?.nowMs, {
        rng,
        hooks: interactiveHooks(),
      });
      if (state.status === "active") {
        reconcileShieldOtherLinks(state, (ev) => log(state, ev));
        reconcileAntimagicFlightSuppression(state, rng, flightHooks());
        for (const unit of state.combatants) {
          if (isCombatantAirborne(state.map, unit)) {
            reconcileAirborneAfterStateChange(state, unit, rng, flightHooks(), "perdeu sustentação no ar");
          }
        }
      }
    },
  };
}

/**
 * Expira pedidos de rolagem pendentes cujo prazo (10s) venceu, usando EXATAMENTE o mesmo
 * caminho canônico (`applyAction` com `rollResolutionSource: "timeout"`). Idempotente.
 */
registerDefaultInteractiveCombatHooks(interactiveHooks);

/**
 * Reconcilia pedidos pendentes e liquida lotes de RM prontos após mutações externas (ex.: adjudicação do Mestre
 * que abate um alvo enquanto outros alvos da magia permanecem vivos), preservando RNG e idempotência.
 */
export function reconcileCombatPendingRolls(
  state: CombatState,
  nowMs?: number,
  options: Omit<ApplyActionOptions, "rollResolutionSource" | "nowMs"> = {},
): { combat: CombatState; changed: boolean } {
  if (state.status !== "active" || !state.interactiveRolls?.enabled) {
    return { combat: state, changed: false };
  }
  const hadPending = state.interactiveRolls.pending.length;
  const hadReady = hasReadyPendingSpellSrBatches(state);
  if (hadPending === 0 && !hadReady) {
    return { combat: state, changed: false };
  }
  const next = cloneState(state);
  const rng = restoreRng(next.rngState);
  const prevOpts = activeActionOptions;
  activeActionOptions = { ...options, nowMs };
  try {
    const cancelled = reconcilePendingRollsOnState(next, nowMs, {
      rng,
      hooks: interactiveHooks(),
    });
    const changed = cancelled > 0 || hadReady;
    if (!changed) return { combat: state, changed: false };
    next.rngState = rng.state();
    checkEnd(next);
    reconcileLocalPounceLeases(next);
    return { combat: next, changed: true };
  } finally {
    activeActionOptions = prevOpts;
  }
}

export function expirePendingRolls(
  state: CombatState,
  nowMs: number,
  options: Omit<ApplyActionOptions, "rollResolutionSource" | "nowMs"> = {},
): { combat: CombatState; changed: boolean; resolvedIds: string[] } {
  if (state.status !== "active" || !state.interactiveRolls?.enabled) {
    return { combat: state, changed: false, resolvedIds: [] };
  }
  const reconciled = reconcileCombatPendingRolls(state, nowMs, options);
  let cur = reconciled.combat;
  let changed = reconciled.changed;

  const actions = listExpiredRollActions(cur, nowMs);
  if (actions.length === 0) {
    return { combat: cur, changed, resolvedIds: [] };
  }
  const resolvedIds: string[] = [];
  for (const act of actions) {
    if (cur.status !== "active") break;
    const stillPending = cur.interactiveRolls?.pending.some(
      (item) => item.id === act.rollRequestId && item.status === "pending",
    );
    if (!stillPending) continue;
    cur = applyAction(cur, act, {
      ...options,
      rollResolutionSource: "timeout",
      nowMs,
    });
    if (act.rollRequestId) resolvedIds.push(act.rollRequestId);
    changed = true;
  }
  return { combat: cur, changed, resolvedIds };
}

function sequenceEqual(a?: FullAttackSequenceStep[], b?: FullAttackSequenceStep[]): boolean {
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every(
    (step, i) =>
      step.slotId === b[i]!.slotId &&
      step.attackId === b[i]!.attackId &&
      step.targetId === b[i]!.targetId &&
      (step.grabIntent ?? "") === (b[i]!.grabIntent ?? ""),
  );
}

function actionsEqual(a: CombatAction, b: CombatAction): boolean {
  if (a.type !== b.type || a.actorId !== b.actorId) return false;
  if ((a.targetId ?? "") !== (b.targetId ?? "")) return false;
  if ((a.attackId ?? "") !== (b.attackId ?? "")) return false;
  if ((a.spellId ? canonicalizeSpellId(a.spellId) : "") !== (b.spellId ? canonicalizeSpellId(b.spellId) : "")) return false;
  if ((a.preparedEntryId ?? "") !== (b.preparedEntryId ?? "")) return false;
  if(a.weaponAlignment!==b.weaponAlignment || a.targetWeaponInstanceId!==b.targetWeaponInstanceId)return false;
  if ((a.metamagic?.featId ?? "") !== (b.metamagic?.featId ?? "") ||
      a.metamagic?.paidWithDmm !== b.metamagic?.paidWithDmm) return false;
  if ((a.itemId ?? "") !== (b.itemId ?? "")) return false;
  if ((a.consumableInstanceId ?? "") !== (b.consumableInstanceId ?? "")) return false;
  if ((a.abilityId ?? "") !== (b.abilityId ?? "")) return false;
  if ((a.formId ?? "") !== (b.formId ?? "")) return false;
  if ((a.transformationSource ?? "") !== (b.transformationSource ?? "")) return false;
  if ((a.morphicWeaponKind ?? "") !== (b.morphicWeaponKind ?? "")) return false;
  if (a.transformationAnchor || b.transformationAnchor) {
    if (
      !a.transformationAnchor ||
      !b.transformationAnchor ||
      a.transformationAnchor.x !== b.transformationAnchor.x ||
      a.transformationAnchor.y !== b.transformationAnchor.y
    ) {
      return false;
    }
  }
  if ((a.holdId ?? "") !== (b.holdId ?? "")) return false;
  if ((a.escapeMethod ?? "") !== (b.escapeMethod ?? "")) return false;
  if ((a.grabIntent ?? "") !== (b.grabIntent ?? "")) return false;
  if ((a.damageMode ?? "lethal") !== (b.damageMode ?? "lethal")) return false;
  if ((a.restraintKind ?? "") !== (b.restraintKind ?? "")) return false;
  if ((a.edgeId ?? "") !== (b.edgeId ?? "")) return false;
  if (Boolean(a.accelerated) !== Boolean(b.accelerated)) return false;
  if ((a.expectedRevision ?? "") !== (b.expectedRevision ?? "")) return false;
  if (!sequenceEqual(a.sequence, b.sequence)) return false;
  if (Boolean(a.drop) !== Boolean(b.drop)) return false;
  if ((a.style ?? "") !== (b.style ?? "")) return false;
  if (Boolean(a.defensive) !== Boolean(b.defensive)) return false;
  if (Boolean(a.continueCast) !== Boolean(b.continueCast)) return false;
  if ((a.dominateDirective ?? "") !== (b.dominateDirective ?? "")) return false;
  if ((a.blindnessDeafnessChoice ?? "") !== (b.blindnessDeafnessChoice ?? "")) return false;
  if ((a.essenceId ?? "") !== (b.essenceId ?? "")) return false;
  if ((a.shapeId ?? "") !== (b.shapeId ?? "")) return false;
  if (Boolean(a.hellfire) !== Boolean(b.hellfire)) return false;
  if (a.armed !== b.armed && (a.armed !== undefined || b.armed !== undefined)) return false;
  if ((a.infusionMetamagic ?? "") !== (b.infusionMetamagic ?? "")) return false;
  if ((a.vestigeId ?? "") !== (b.vestigeId ?? "")) return false;
  if ((a.amount ?? 0) !== (b.amount ?? 0) && (a.amount !== undefined || b.amount !== undefined)) return false;
  if (
    a.destinationElevationFeet !== b.destinationElevationFeet &&
    (a.destinationElevationFeet !== undefined || b.destinationElevationFeet !== undefined)
  ) {
    return false;
  }
  if ((a.flightIntent ?? "") !== (b.flightIntent ?? "")) return false;
  if (
    a.flightHeadingDeg !== b.flightHeadingDeg &&
    (a.flightHeadingDeg !== undefined || b.flightHeadingDeg !== undefined)
  ) {
    return false;
  }
  if (a.destination && b.destination) {
    return a.destination.x === b.destination.x && a.destination.y === b.destination.y;
  }
  if (a.path && b.path) {
    return (
      a.path.length === b.path.length &&
      a.path.every((p, i) => p.x === b.path![i].x && p.y === b.path![i].y)
    );
  }
  if (a.facing !== undefined || b.facing !== undefined) {
    return a.facing === b.facing;
  }
  return true;
}

function canonicalSortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalSortValue(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const val = (value as Record<string, unknown>)[key];
      if (val !== undefined) {
        out[key] = canonicalSortValue(val);
      }
    }
    return out;
  }
  return value;
}

/**
 * Impressão digital canônica e determinística de uma `CombatAction` para idempotência estrita
 * por `actionId`: retries idênticos (mesmo ator, tipo, magia/alvo/opções) retornam recibo,
 * enquanto qualquer divergência de ator ou payload é rejeitada (409).
 */
export function canonicalCombatActionFingerprint(action: CombatAction): string {
  const normalized: CombatAction =
    action.spellId &&
    (action.type === "cast" ||
      action.type === "convert-cleric-cure" ||
      action.type === "convert-cleric-inflict")
      ? {
          ...action,
          spellId: canonicalizeSpellId(action.spellId),
          ...(!action.targetId && action.targetIds?.length ? { targetId: action.targetIds[0] } : {}),
        }
      : action;
  return JSON.stringify(canonicalSortValue(normalized));
}

export function areCombatActionsIdempotentMatch(
  recorded: CombatAction,
  incoming: CombatAction,
): boolean {
  if (!recorded.actionId || recorded.actionId !== incoming.actionId) return false;
  if (recorded.actorId !== incoming.actorId) return false;
  return canonicalCombatActionFingerprint(recorded) === canonicalCombatActionFingerprint(incoming);
}

export function replayCombat(input: {
  seed: number;
  party: Combatant[];
  monsters: Combatant[];
  map: ArenaMap;
  actions: CombatAction[];
  rulesVersion?: CombatRuleVersion;
  sleepAllocationVersion?: CombatState["sleepAllocationVersion"];
  transformationAbilityVersion?: CombatState["transformationAbilityVersion"];
  catalogRevision?: string;
  fleshrakerPoisonPractice?: true;
  fleshrakerPounceTripPractice?: true;
  fleshrakerPounceGrapplePractice?: true;
  fleshrakerPinnedRakePractice?: true;
  aiDifficulty?: AiDifficulty;
  fallImpactEnabled?: boolean;
}): CombatState {
  let state = startCombat(input);
  for (const action of input.actions) {
    state = applyAction(state, action);
  }
  return state;
}

export function publicAc(
  c: Combatant,
  state?: CombatState,
  attackRange: "melee" | "ranged" = "melee",
): number {
  return combatantAc(c, null, c.flatFooted ? "flat" : "normal", 0, { state, attackRange });
}

export function publicTouchAc(
  c: Combatant,
  state?: CombatState,
  attackRange: "melee" | "ranged" = "melee",
): number {
  return combatantAc(c, null, "touch", 0, { state, attackRange });
}

export function publicFlatFootedAc(
  c: Combatant,
  state?: CombatState,
  attackRange: "melee" | "ranged" = "melee",
): number {
  return combatantAc(c, null, "flat", 0, { state, attackRange });
}
