"use client";
import {getLocalHellfireWandActions,localHellfireAcceptsOrdinaryAction} from "@/lib/game/local-hellfire-wand-host";
import { computeHiddenEnemyIdsForTeam } from "@/lib/rules/combat-vision";
import { useFleshrakerAttackChoice, type FleshrakerRequest } from "@/components/arena/FleshrakerAttackChoice";
import { useNaturalManeuverControls } from "@/components/arena/NaturalManeuverControls";
import { useMassCastSelection } from "@/components/arena/useMassCastSelection";
import { isP1bMultiTargetSpell } from "@/lib/rules/spells/p1b-rules";
import { MajorCloakControl } from "./arena/MajorCloakControl";
import { projectMajorCloakOwnerView } from "@/lib/rules/equipment-property-runtime/major-cloak-runtime";
import { AlignWeaponControl } from "./arena/AlignWeaponControl";
import { UnseenPresenceBadge } from "@/components/arena/UnseenPresenceBadge";
import { getEmptyAttackTargetsMessage } from "@/components/arena/attack-target-feedback";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IDLE_END_TURN_MS, onlyEndTurnRemains } from "@/lib/game/arena-session";
import {getLocalDancingPracticeActions} from "@/lib/game/local-dancing-practice";
import {
  canUseAttackWhileProne,
  currentActor,
  getAttackOverlay,
  getAttackSequenceSummary,
  getFlightLayerRoutes,
  getFullAttackBlockedReason,
  getLegalActions,
  getMoveRouteIndex,
  getSpellOverlay,
  isCrossbowAttack,
  previewFlightTo,
  previewMoveTo,
} from "@/lib/rules/combat/engine";
import { formatMeters } from "@/lib/rules/combat/log-text";
import { hasCondition } from "@/lib/rules/conditions";
import { combatDistanceFeet, combatantElevationFeet, elevationAt, edgesFrom, hasTwoClimbingHands } from "@/lib/rules/terrain";
import { ANIMAL_COMPANION_TRICKS, chooseCompanionAction } from "@/lib/rules/companions";
import { encounterXp } from "@/lib/data/srd";
import {
  heldDamageLog,
  mergeTally,
  tallyDamage,
  type DamageTally,
} from "@/lib/game/damage-meter";
import { tradeForUser, type ArenaTrade } from "@/lib/game/trade";
import type { ExtendedEquipmentCommand } from "@/lib/client/equipment";
import type { TradeCommand } from "@/lib/client/trade";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import type { CharacterBuild, CombatAction, CombatState, HighlightSquare, Position, SquareTone, StageReward, Team } from "@/lib/rules/types";
import { isPositionVisibleInProjection, type ViewerVisionProjection } from "@/lib/rules/vision";
import { visionMatchesMap } from "@/lib/minis/cloud-of-war";
import type { HeroLightItemId } from "@/lib/campaign/vision";
import { CharacterSheet, type SheetTab } from "./sheet/CharacterSheet";
import type { EffectiveSheetContextKind } from "@/lib/rules/effective-sheet";
import { getSpell } from "@/lib/rules/spells/catalog";
import type { ArenaBoardHandle } from "./ArenaBoard3D";
import type { BoardExplorationMarker, BoardPathPreview } from "@/lib/minis/board-scene";
import type { FallImpactFootprint } from "@/lib/rules/combat/fall-impact";
import type { EphemeralCueBroadcast } from "@/lib/tabletop/scene";
import type { BoardScenePreset } from "@/lib/minis/caravan-scenery";
import {
  ActionBar,
  actorHasMagic,
  canCastDefensively,
  attackChoiceAvailable,
  matchesAttackChoice,
  readySpells,
  resolveReadyPreparedEntryId,
  matchesReadyPreparedSlot,
  type ActionMode,
  type AttackChoice,
  type SpellCastOptions,
} from "./arena/ActionBar";
import {
  hasBlockingPendingRolls,
  isInitiativePending,
  type PendingRollRequest,
} from "@/lib/rules/interactive-rolls";
import {
  InteractiveRollPrompt,
  type GmRollTimerControlAction,
} from "./arena/InteractiveRollPrompt";
import { AooPrompt } from "./arena/AooPrompt";
import { BottomSheet } from "./arena/BottomSheet";
import { ClimbPrompt, groupClimbActions } from "./arena/ClimbPrompt";
import { CombatLog, CombatLogBody } from "./arena/CombatLog";
import { DamageMeter } from "./arena/DamageMeter";
import { FloatingPanel } from "./arena/FloatingPanel";
import { DiceResultCard, DiceResultLine } from "./arena/DiceResultCard";
import {
  useDynamicMusic,
  useRegisterMusicSurface,
  type MusicRealmKind,
} from "./audio/DynamicMusicProvider";
import { filterPublicMusicCombatants, resolveCombatMusicTrack } from "@/lib/audio/music-context-map";
import { EncounterEndOverlay } from "./arena/EncounterEndOverlay";
import {
  FlightControls,
  StackedColumnPicker,
  getFlightHudSummary,
  getFlightStallWarning,
  stackedColumnCombatants,
} from "./arena/FlightControls";
import { TradePanel } from "./arena/TradePanel";
import { GameShell } from "./arena/GameShell";
import { HeroCard, HeroLine } from "./arena/HeroCard";
import { InitiativeStrip, InitiativeTracker } from "./arena/InitiativeTracker";
import { PhoneNav, type PhonePanel } from "./arena/PhoneNav";
import { TurnBanner } from "./arena/TurnBanner";
import { useCombatPresentation } from "./arena/useCombatPresentation";
import { usePhone } from "./arena/usePhone";

const ArenaBoard3D = dynamic(
  () => import("./ArenaBoard3D").then((mod) => mod.ArenaBoard3D),
  { ssr: false, loading: () => <p className="p-6 text-[#b9a48a]">Carregando tabuleiro...</p> },
);

export function ArenaClient({
  title,
  combat,
  builds,
  stage,
  damageHistory = {},
  canControl,
  busy,
  onAction,
  onNextStage,
  onReturn,
  onRematch,
  onPresentingChange,
  reward = null,
  sandbox = false,
  canEditBuild,
  onBuildChange,
  onSandboxEquipment,
  trades = [],
  you = null,
  diceStylesByUserId,
  onTradeCommand,
  shell,
  topBanner,
  topNotice,
  accessibleTargets = false,
  scenePreset,
  vision = null,
  projectLocalDisplayVision,
  viewerTeam: viewerTeamProp,
  presentationEpoch = 0,
  lightItems = [],
  lightStatusText = null,
  onToggleLight,
  currentActorHidden = false,
  turnBannerOverride,
  postCombatMode,
  renderEndOverlay,
  skipInitialPlayback = false,
  sheetContext,
  sheetRevision,
  serverNowMs,
  onExpirePendingRolls,
  canResolveRoll,
  isGm = false,
  onGmRollControl,
}: {
  title: string;
  combat: CombatState;
  builds: CharacterBuild[];
  stage: number;
  damageHistory?: DamageTally;
  canControl: (actorId: string) => boolean;
  busy?: boolean;
  onAction: (action: CombatAction) => void | Promise<void>;
  onNextStage?: () => void;
  onReturn?: () => void;
  onRematch?: () => void;
  onPresentingChange?: (presenting: boolean) => void;
  reward?: StageReward | null;
  sandbox?: boolean;
  canEditBuild?: (build: CharacterBuild) => boolean;
  onBuildChange?: (build: CharacterBuild) => void;
  onSandboxEquipment?: (buildId: string, command: ExtendedEquipmentCommand) => Promise<CharacterBuild>;
  trades?: ArenaTrade[];
  you?: string | null;
  diceStylesByUserId?: Record<string, DiceCustomization | null | undefined>;
  onTradeCommand?: (command: TradeCommand) => void | Promise<void>;
  shell?: {
    exitHref?: string;
    exitLabel?: string;
    onExit?: () => void;
    stageLabel?: string;
    badge?: string;
  };
  topBanner?: ReactNode;
  topNotice?: ReactNode;
  accessibleTargets?: boolean;
  scenePreset?: BoardScenePreset;
  vision?: ViewerVisionProjection | null;
  /**
   * Somente modo local: projeta a visão para as posições exibidas durante animação passo a passo
   * sem recomputar visão no multiplayer nem revelar inimigos ocultos.
   */
  projectLocalDisplayVision?: (displayCombat: CombatState) => ViewerVisionProjection | null;
  viewerTeam?: Team;
  presentationEpoch?: number;
  lightItems?: Array<{ id: HeroLightItemId; label: string; active: boolean; title?: string }>;
  lightStatusText?: string | null;
  onToggleLight?: (itemId: HeroLightItemId, active: boolean) => void | Promise<void>;
  currentActorHidden?: boolean;
  turnBannerOverride?: string | null;
  postCombatMode?: {
    activeHeroId: string;
    markers: BoardExplorationMarker[];
    liveCue?: EphemeralCueBroadcast | null;
    onMoveHero: (heroId: string, pos: Position) => void | Promise<void>;
    onClickMarker?: (markerId: string) => void;
    onSelectHero?: (heroId: string) => void;
    bar: ReactNode;
  } | null;
  skipInitialPlayback?: boolean;
  sheetContext?: EffectiveSheetContextKind;
  sheetRevision?: string;
  serverNowMs?: number | null;
  onExpirePendingRolls?: () => void | Promise<void>;
  canResolveRoll?: (req: PendingRollRequest) => boolean;
  isGm?: boolean;
  onGmRollControl?: (control: GmRollTimerControlAction) => void | Promise<void>;
  renderEndOverlay?: (args: {
    combat: CombatState;
    presenting: boolean;
    currentDamage: DamageTally;
    accumulatedDamage: DamageTally;
  }) => ReactNode;
}) {
  const blockingRolls = hasBlockingPendingRolls(combat);
  const initiativePending = isInitiativePending(combat);
  const isHiddenTurn = Boolean(
    currentActorHidden ||
      (combat.status === "active" &&
        (combat.turnIndex < 0 || combat.turnIndex >= combat.initiative.length)),
  );
  const actor = combat.status === "active" && !isHiddenTurn && combat.initiative.length > 0 && !initiativePending ? currentActor(combat) : null;
  const pending = combat.pendingAoo;
  const pendingShield = combat.pendingHellfireShield;
  const reactor = pending
    ? combat.combatants.find((c) => c.id === pending.reactorId)
    : null;
  const shieldDefender = pendingShield
    ? combat.combatants.find((c) => c.id === pendingShield.defenderId)
    : null;
  const canReact = Boolean(pending && reactor && canControl(reactor.id) && !busy && !blockingRolls);
  const canReactShield = Boolean(
    pendingShield && shieldDefender && canControl(shieldDefender.id) && !busy && !blockingRolls,
  );
  const ownTurn = Boolean(actor && canControl(actor.id) && !pending && !pendingShield && !blockingRolls);
  const playerTurn = Boolean(ownTurn && !busy);
  const effectiveCanResolveRoll = useCallback(
    (req: PendingRollRequest) => {
      if (canResolveRoll) return canResolveRoll(req);
      if (req.authorizedController === "ai") return false;
      if (req.authorizedController === "gm") return Boolean(isGm);
      if (you && req.authorizedOwnerUserId) return req.authorizedOwnerUserId === you;
      return canControl(req.actorId);
    },
    [canResolveRoll, isGm, you, canControl],
  );
  const legal = useMemo(
    () => (ownTurn && actor ? [...getLegalActions(combat, actor.id).filter(a=>sheetContext!=="arena-local"||!sandbox||localHellfireAcceptsOrdinaryAction(combat,a)),...(sheetContext==="arena-local"&&sandbox?[...getLocalDancingPracticeActions(combat,actor.id),...getLocalHellfireWandActions(combat,actor.id)]:[])].filter(action =>
      (action.type !== "turn-undead" && action.type !== "greater-turn-undead") || !vision?.enabled ||
      (sheetContext !== "story-combat" && sheetContext !== "arena-coop")) : []),
    [ownTurn, actor, combat, vision?.enabled, sheetContext,sandbox],
  );
  const [mode, setMode] = useState<ActionMode>("move");
  const [spellId, setSpellId] = useState<string | null>(null);
  const [spellEntryId, setSpellEntryId] = useState<string | null>(null);
  const [spellCastOptions, setSpellCastOptions] = useState<SpellCastOptions>({
    energyType: "fire",
    magicFangMode: "single",
    spellImmunityIds: ["magic-missile"],
    targetIds: [],
    restorationAbility: "str",
    restorationMode: "cure-damage",
    cleanseChoice: "blinded",
    blindnessDeafnessChoice: "blinded",
    dispelMode: "targeted",
  });
  const [attackChoice, setAttackChoice] = useState<AttackChoice>("normal");
  const [damageMode, setDamageMode] = useState<"lethal" | "nonlethal">("lethal");
  const [defensiveCast, setDefensiveCast] = useState(false);
  const [flightLayerState, setFlightLayerState] = useState<{ actorId: string; elevationFeet: number } | null>(null);
  const [flightFeedback, setFlightFeedback] = useState<string | null>(null);
  const [stackedColumnPos, setStackedColumnPos] = useState<Position | null>(null);
  const lastAttackDispatchKeyRef = useRef<string | null>(null);

  const attackSequence = useMemo(
    () => (ownTurn && actor ? getAttackSequenceSummary(combat, actor) : null),
    [ownTurn, actor, combat],
  );
  const fullAttackBlockedReason = useMemo(
    () => (ownTurn && actor ? getFullAttackBlockedReason(combat, actor) : null),
    [ownTurn, actor, combat],
  );

  const flightSummary = useMemo(
    () => (ownTurn ? getFlightHudSummary(combat, actor) : null),
    [ownTurn, combat, actor],
  );
  const canFlyMode = Boolean(flightSummary?.canFly);
  const defaultFlightElevation = flightSummary
    ? flightSummary.airborne
      ? flightSummary.currentElevationFeet
      : Math.min(flightSummary.maxAllowedElevationFeet, flightSummary.surfaceElevationFeet + 5)
    : 0;
  const targetFlightElevationFeet =
    actor && flightLayerState && flightLayerState.actorId === actor.id
      ? Math.max(0, Math.min(flightSummary?.maxAllowedElevationFeet ?? 120, flightLayerState.elevationFeet))
      : defaultFlightElevation;
  const setTargetFlightElevationFeet = (elevationFeet: number) => {
    if (!actor) return;
    setFlightLayerState({ actorId: actor.id, elevationFeet });
  };
  const hasMagic = actorHasMagic(actor);
  const isActorProne = Boolean(actor && hasCondition(actor, "prone"));
  const isActorGrappled = Boolean(actor && hasCondition(actor, "grappled"));
  const canWalk = legal.some((a) => a.type === "move");
  const canWalkOrClimb = canWalk || legal.some((a) => a.type === "climb" || a.type === "hop-up" || a.type === "jump-down" || a.type === "long-jump");
  const canStep = legal.some((a) => a.type === "five-foot-step");
  const canAttack = legal.some(
    (a) => a.type === "attack" || a.type === "charge" || a.type === "full-attack",
  );
  const allAttacksBlockedByProne = Boolean(
    actor &&
      isActorProne &&
      actor.attacks.length > 0 &&
      actor.attacks.every((attack) => !canUseAttackWhileProne(actor, attack)),
  );
  const moveBlocked =
    ((isActorProne || isActorGrappled) && !canWalkOrClimb) ||
    Boolean(attackSequence?.active && attackSequence.committed && !canWalkOrClimb);
  const actorReadySpells = useMemo(() => readySpells(actor), [actor]);
  const effectiveMode: ActionMode =
    mode === "cast" && !hasMagic
      ? (moveBlocked || attackSequence?.active) && canAttack
        ? "attack"
        : "move"
      : mode === "fly" && !canFlyMode
        ? (moveBlocked || attackSequence?.active) && canAttack
          ? "attack"
          : "move"
        : mode === "step" && !canStep
          ? (moveBlocked || !canWalkOrClimb || attackSequence?.active) && canAttack
            ? "attack"
            : "move"
          : mode === "move" && moveBlocked && canAttack
            ? "attack"
            : mode;
  const resolvedSpellEntryId = resolveReadyPreparedEntryId(actor, spellId, spellEntryId);
  // A stale explicit occurrence must not silently spend a different prepared slot.
  const effectiveSpellId =
    spellId && actorReadySpells.some((entry) => entry.id === spellId) &&
    (!spellEntryId || resolvedSpellEntryId) ? spellId : null;
  const effectiveSpellEntryId = effectiveSpellId ? resolvedSpellEntryId : null;
  const activeAttackChoice = attackChoiceAvailable(legal, attackChoice) ? attackChoice : "normal";
  const naturalManeuver = useNaturalManeuverControls(actor, legal);
  const maneuverLegal = naturalManeuver.filteredLegal;
  const activeDamageMode: "lethal" | "nonlethal" =
    damageMode === "nonlethal" && legal.some((action) => action.damageMode === "nonlethal")
      ? "nonlethal"
      : "lethal";
  const fleshChoice = useFleshrakerAttackChoice({state:combat,actor,legal:maneuverLegal,enabled:playerTurn,mode:effectiveMode,attackChoice:activeAttackChoice,damageMode:activeDamageMode,maneuver:naturalManeuver.choice});
  const activeDefensiveCast =
    defensiveCast && canCastDefensively(legal);
  const combatantNames = useMemo(
    () => Object.fromEntries(combat.combatants.map((combatant) => [combatant.id, combatant.name])),
    [combat.combatants],
  );
  const [aooLeftMs, setAooLeftMs] = useState(2500);
  const [hoverId, setHoverId] = useState<string | undefined>();
  const [hoveredSquare, setHoveredSquare] = useState<Position | null>(null);
  const [previewFacing, setPreviewFacing] = useState<number | null>(null);
  const [fallImpactPreview, setFallImpactPreview] = useState<FallImpactFootprint | null>(null);
  const [climbPromptEdgeId, setClimbPromptEdgeId] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [sheetInitialTab, setSheetInitialTab] = useState<SheetTab>("bag");
  const [sheetOpenSeq, setSheetOpenSeq] = useState(0);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [moveStepState, setMoveStepState] = useState<{
    epoch: number;
    moveKey: string | null;
    actorId: string;
    position: Position | null;
  } | null>(null);
  const phone = usePhone();
  const [phonePanel, setPhonePanel] = useState<PhonePanel | null>(null);
  const sheetAooKey = pending
    ? `${combat.round}:${combat.log.length}:${pending.moverId}:${pending.reactorId}`
    : null;
  const [closedForAoo, setClosedForAoo] = useState<string | null>(null);
  if (sheetAooKey && sheetId && closedForAoo !== sheetAooKey) {
    setClosedForAoo(sheetAooKey);
    setSheetId(null);
  }
  if (sheetAooKey && phonePanel) setPhonePanel(null);
  const boardRef = useRef<ArenaBoardHandle | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const {
    view,
    displayCombat,
    defeatedVisualIds,
    boardDice,
    zone,
    muted,
    setMuted: writeMuted,
    animating,
    setAnimating,
    presenting,
    holdFalls,
    notifySettled,
    consumeFx,
    applyFxImpact,
    rememberRect,
  } = useCombatPresentation({
    combat,
    phone,
    skipInitialPlayback,
    presentationEpoch,
    boardRef,
    stageRef,
    previewFacing,
    previewFacingActorId: actor?.id ?? null,
    onPresentingChange,
    you,
    diceStylesByUserId,
  });
  const currentMoveKey =
    view.lastMoveShown && view.lastMoveShown.path.length >= 2
      ? `${view.lastMoveShown.actorId}:${view.lastMoveShown.path.map((p) => `${p.x},${p.y}`).join(">")}`
      : null;

  const handleMoveStep = useCallback(
    (step: { actorId: string; position: Position } | null) => {
      if (!step) {
        setMoveStepState((current) =>
          currentMoveKey
            ? {
                epoch: presentationEpoch,
                moveKey: currentMoveKey,
                actorId: view.lastMoveShown?.actorId ?? current?.actorId ?? "",
                position: null,
              }
            : null,
        );
        return;
      }
      setMoveStepState({
        epoch: presentationEpoch,
        moveKey: currentMoveKey,
        actorId: step.actorId,
        position: step.position,
      });
    },
    [presentationEpoch, currentMoveKey, view.lastMoveShown?.actorId],
  );

  const activeMoveStep = useMemo<{ actorId: string; position: Position } | null>(() => {
    if (!presenting) return null;
    if (
      moveStepState &&
      moveStepState.epoch === presentationEpoch &&
      (moveStepState.moveKey === currentMoveKey || currentMoveKey === null)
    ) {
      return moveStepState.position
        ? { actorId: moveStepState.actorId, position: moveStepState.position }
        : null;
    }
    if (view.lastMoveShown && view.lastMoveShown.path.length >= 2) {
      return {
        actorId: view.lastMoveShown.actorId,
        position: view.lastMoveShown.path[0]!,
      };
    }
    return null;
  }, [presenting, moveStepState, presentationEpoch, currentMoveKey, view.lastMoveShown]);

  const effectiveVision = useMemo<ViewerVisionProjection | null>(() => {
    if (!vision) return null;
    if (!visionMatchesMap(vision, displayCombat.map)) {
      return vision;
    }
    if (!vision.enabled || vision.gmTranslucentOverlay || !projectLocalDisplayVision) {
      return vision;
    }
    const positionsLagBehindAuthoritative =
      Boolean(activeMoveStep) ||
      displayCombat.combatants.some((dc) => {
        const auth = combat.combatants.find((c) => c.id === dc.id);
        return (
          auth !== undefined &&
          (auth.position.x !== dc.position.x || auth.position.y !== dc.position.y)
        );
      });
    if (!positionsLagBehindAuthoritative) {
      return vision;
    }
    const stepCombat: CombatState = activeMoveStep
      ? {
          ...displayCombat,
          combatants: displayCombat.combatants.map((c) =>
            c.id === activeMoveStep.actorId ? { ...c, position: activeMoveStep.position } : c,
          ),
        }
      : displayCombat;
    const localProjection = projectLocalDisplayVision(stepCombat);
    if (!localProjection || !visionMatchesMap(localProjection, displayCombat.map)) {
      return vision;
    }
    return localProjection;
  }, [vision, displayCombat, combat, activeMoveStep, projectLocalDisplayVision]);

  const displayActor = actor
    ? (displayCombat.combatants.find((c) => c.id === actor.id) ?? actor)
    : null;
  const ownHero =
    displayActor && canControl(displayActor.id)
      ? displayActor
      : (displayCombat.combatants.find((c) => canControl(c.id)) ?? null);
  const viewerTeam: Team = viewerTeamProp ?? ownHero?.team ?? "party";
  const shieldAttacker = pendingShield ? combat.combatants.find(c => c.id === pendingShield.attackerId) : undefined;
  const shieldAttackerUnperceived = Boolean(pendingShield && (
    pendingShield.attackerUnperceived || !shieldAttacker ||
    (!isGm && (computeHiddenEnemyIdsForTeam(combat, viewerTeam).has(shieldAttacker.id) ||
      (effectiveVision?.enabled && !effectiveVision.gmTranslucentOverlay &&
        shieldAttacker.team !== viewerTeam && !isPositionVisibleInProjection(effectiveVision, shieldAttacker.position, shieldAttacker.size))))
  ));

  const { duck: duckMusic } = useDynamicMusic();
  const visibleMusicCombatants = useMemo(
    () =>
      filterPublicMusicCombatants(displayCombat.combatants, viewerTeam, effectiveVision),
    [displayCombat.combatants, viewerTeam, effectiveVision],
  );
  const desiredMusicTrack = useMemo(
    () =>
      resolveCombatMusicTrack({
        inCombat: combat.status === "active" && !postCombatMode,
        combatStatus: combat.status,
        postCombatExploring: Boolean(postCombatMode),
        scenePreset,
        map: combat.map,
        ambientLight: effectiveVision?.ambientLight ?? null,
        publicTitle: title,
        restrictedVisibility: Boolean(effectiveVision?.enabled),
        arenaStage: stage,
        visibleCombatants: visibleMusicCombatants,
      }),
    [
      combat.status,
      postCombatMode,
      scenePreset,
      combat.map,
      effectiveVision?.ambientLight,
      effectiveVision?.enabled,
      title,
      stage,
      visibleMusicCombatants,
    ],
  );
  const musicRealmKind: MusicRealmKind =
    sheetContext === "story-combat"
      ? "story-solo"
      : sheetContext === "arena-coop"
        ? "story-coop"
        : sheetContext === "arena-local"
          ? "arena-local"
          : "arena-online";
  useRegisterMusicSurface({
    realmKey: `${musicRealmKind}:${stage}:${combat.seed}:${title}`,
    realmKind: musicRealmKind,
    desiredTrackId: desiredMusicTrack,
    globalMutedByGm: false,
    canControlSessionMute: false,
  });

  // Atenuação suave durante impactos visuais/sonoros importantes de combate
  const lastDuckedFxRef = useRef<unknown>(null);
  useEffect(() => {
    const firstFx = view.fx[0];
    if (!firstFx || lastDuckedFxRef.current === firstFx) return;
    lastDuckedFxRef.current = firstFx;
    duckMusic(0.62, 950);
  }, [view.fx, duckMusic]);
  const phoneHeroId = phone ? ownHero?.id : undefined;
  const banner =
    turnBannerOverride !== undefined
      ? (turnBannerOverride ?? "")
      : initiativePending
        ? "Role sua iniciativa!"
        : blockingRolls
          ? ""
          : isHiddenTurn
            ? "Aguardando turno de ator oculto..."
            : actor
            ? canControl(actor.id)
              ? `Sua vez — ${actor.name}`
              : `Turno de ${actor.name}`
            : "";

  const resolveSheetCandidateId = useCallback(
    (preferredActorId?: string | null): string | null => {
      const buildIds = new Set(builds.map((b) => b.id));
      if (preferredActorId) {
        if (buildIds.has(preferredActorId)) {
          const unit = combat.combatants.find((c) => c.id === preferredActorId);
          if (combat.status !== "active" || !unit || unit.team === viewerTeam) {
            return preferredActorId;
          }
        }
        const preferredUnit = combat.combatants.find((c) => c.id === preferredActorId);
        const ownerHeroId = preferredUnit?.companionMeta?.ownerCombatantId;
        if (ownerHeroId && buildIds.has(ownerHeroId)) return ownerHeroId;
      }
      return (
        (phoneHeroId && buildIds.has(phoneHeroId) ? phoneHeroId : null) ??
        (actor && canControl(actor.id) && buildIds.has(actor.id)
          ? actor.id
          : actor?.companionMeta?.ownerCombatantId &&
              buildIds.has(actor.companionMeta.ownerCombatantId)
            ? actor.companionMeta.ownerCombatantId
            : null) ??
        builds.find((b) => canControl(b.id))?.id ??
        null
      );
    },
    [actor, builds, canControl, combat.combatants, combat.status, phoneHeroId, viewerTeam],
  );

  const toggleSheet = useCallback(() => {
    setSheetId((current) => {
      if (current) return null;
      setSheetInitialTab("bag");
      setSheetOpenSeq((seq) => seq + 1);
      return resolveSheetCandidateId();
    });
  }, [resolveSheetCandidateId]);

  const openEffectsSheet = useCallback(
    (preferredActorId?: string | null) => {
      const candidate = resolveSheetCandidateId(preferredActorId);
      if (!candidate) return;
      setSheetInitialTab("effects");
      setSheetOpenSeq((seq) => seq + 1);
      setSheetId(candidate);
    },
    [resolveSheetCandidateId],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (event.key === "Escape") {
        setSheetId(null);
        return;
      }
      if (event.key.toLowerCase() === "c" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        toggleSheet();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleSheet]);

  const heroIds = builds.map((build) => build.id);
  const [heldLog, setHeldLog] = useState(combat.log);
  const nextHeldLog = heldDamageLog(heldLog, combat.log, holdFalls);
  if (nextHeldLog !== heldLog) {
    setHeldLog(nextHeldLog);
  }
  const currentDamage = tallyDamage(nextHeldLog, heroIds, combat.combatants);
  const accumulatedDamage = mergeTally(damageHistory, currentDamage);

  const bindBoard = useCallback((handle: ArenaBoardHandle | null) => {
    boardRef.current = handle;
  }, []);

  const handleFxDone = () => consumeFx();

  const aooKey = pending ? `${pending.reactorId}:${pending.moverId}` : "";
  const [aooSession, setAooSession] = useState(aooKey);
  const aooLock = useRef(false);
  const onActionRef = useRef(onAction);
  if (aooKey !== aooSession) {
    setAooSession(aooKey);
    setAooLeftMs(2500);
  }

  useEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);

  useEffect(() => {
    aooLock.current = false;
  }, [aooKey]);

  const sendAoo = useCallback((action: CombatAction) => {
    if (aooLock.current) return;
    aooLock.current = true;
    void Promise.resolve(onActionRef.current(action)).finally(() => {
      aooLock.current = false;
    });
  }, []);

  const reactorId = reactor?.id;
  useEffect(() => {
    if (!aooKey || animating || view.playing || !canReact || !reactorId) return;
    const started = Date.now();
    const tick = window.setInterval(() => {
      setAooLeftMs(Math.max(0, 2500 - (Date.now() - started)));
    }, 100);
    const timer = window.setTimeout(() => {
      sendAoo({ type: "decline-aoo", actorId: reactorId });
    }, 2500);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(timer);
    };
  }, [aooKey, animating, view.playing, canReact, reactorId, sendAoo]);

  const idleActorId = actor?.id;
  const idleTurnKey = `${combat.round}:${combat.turnIndex}:${combat.log.length}`;
  const idleReady = Boolean(
    playerTurn &&
      !blockingRolls &&
      idleActorId &&
      !presenting &&
      !legal.some(a=>a.type==="dancing-practice-launch"||a.type==="dancing-practice-retrieve"||a.type==="hellfire-practice-enlarge"||a.type==="hellfire-practice-stow")&&
      onlyEndTurnRemains(combat, idleActorId),
  );
  useEffect(() => {
    if (!idleReady || !idleActorId) return;
    const timer = window.setTimeout(() => {
      void Promise.resolve(onActionRef.current({ type: "end-turn", actorId: idleActorId }));
    }, IDLE_END_TURN_MS);
    return () => window.clearTimeout(timer);
  }, [idleReady, idleActorId, idleTurnKey]);

  const flightLayerRoutes = useMemo(() => {
    if (!ownTurn || !actor || effectiveMode !== "fly" || !canFlyMode) return null;
    return getFlightLayerRoutes(combat, actor.id, targetFlightElevationFeet);
  }, [ownTurn, actor, effectiveMode, canFlyMode, combat, targetFlightElevationFeet]);

  const highlights = useMemo(() => {
    if (!ownTurn || !actor) return [];
    const paint = (
      squares: Position[],
      tone: SquareTone,
      into: Map<string, HighlightSquare>,
      rank: number,
      ranks: Map<string, number>,
      elevationFeet?: number,
    ) => {
      for (const pos of squares) {
        const key = `${pos.x},${pos.y}`;
        if ((ranks.get(key) ?? -1) >= rank) continue;
        ranks.set(key, rank);
        into.set(key, {
          ...pos,
          tone,
          ...(elevationFeet !== undefined ? { elevationFeet } : {}),
        });
      }
    };
    const into = new Map<string, HighlightSquare>();
    const ranks = new Map<string, number>();
    if (effectiveMode === "fly" && flightLayerRoutes) {
      const destinations = [...flightLayerRoutes.values()].map((v) => {
        const end = v.path[v.path.length - 1]!;
        return { x: end.x, y: end.y };
      });
      paint(destinations, "fly", into, 1, ranks, targetFlightElevationFeet);
    } else if (effectiveMode === "move") {
      paint(
        legal
          .filter((a) => a.type === "move")
          .map((a) => a.destination)
          .filter((p): p is Position => Boolean(p)),
        "move",
        into,
        1,
        ranks,
      );
      paint(
        legal
          .filter((a) => a.type === "climb" || a.type === "hop-up" || a.type === "jump-down" || a.type === "long-jump")
          .map((a) => a.destination)
          .filter((p): p is Position => Boolean(p)),
        "climb",
        into,
        2,
        ranks,
      );
    } else if (effectiveMode === "step") {
      paint(
        legal
          .filter((a) => a.type === "five-foot-step")
          .map((a) => a.destination)
          .filter((p): p is Position => Boolean(p)),
        "step",
        into,
        1,
        ranks,
      );
    } else if (effectiveMode === "attack") {
      const overlay = getAttackOverlay(combat, actor.id, {
        isTargetVisible: (target) => !effectiveVision?.enabled || effectiveVision.gmTranslucentOverlay ||
          isPositionVisibleInProjection(effectiveVision,target.position,target.size),
      });
      paint(overlay.ranged, "ranged", into, 1, ranks);
      paint(overlay.charge, "charge", into, 2, ranks);
      paint(overlay.melee, "melee", into, 3, ranks);
    } else if (effectiveMode === "cast" && effectiveSpellId) {
      paint(getSpellOverlay(combat, actor.id, effectiveSpellId), "ranged", into, 1, ranks);
    }
    return [...into.values()];
  }, [ownTurn, actor, effectiveMode, effectiveSpellId, legal, combat, flightLayerRoutes, targetFlightElevationFeet, effectiveVision]);

  const climbGroups = useMemo(
    () => (ownTurn && actor ? groupClimbActions(combat, legal) : []),
    [ownTurn, actor, combat, legal],
  );
  const activeClimbEdgeId =
    climbPromptEdgeId && climbGroups.some((g) => g.edgeId === climbPromptEdgeId)
      ? climbPromptEdgeId
      : null;
  const climbButtonLabel = useMemo(() => {
    if (climbGroups.length === 0) return undefined;
    if (climbGroups.every((g) => g.actions[0]?.type === "hop-up" || g.actions[0]?.type === "jump-down" || g.actions[0]?.type === "long-jump")) return "Saltar";
    if (climbGroups.some((g) => g.actions[0]?.type === "hop-up" || g.actions[0]?.type === "jump-down" || g.actions[0]?.type === "long-jump")) return "Saltar / Escalar";
    const allUp = climbGroups.every((g) => g.toElev > g.fromElev);
    const allDown = climbGroups.every((g) => g.toElev < g.fromElev);
    return allUp ? "Subir" : allDown ? "Descer" : "Subir / Descer";
  }, [climbGroups]);

  const routeIndex = useMemo(
    () => (ownTurn && actor ? getMoveRouteIndex(combat, actor.id, { avoidAoo: false }) : null),
    [ownTurn, actor, combat],
  );

  const movePreview = useMemo(() => {
    if (!playerTurn || !actor || presenting || !hoveredSquare) return null;
    if (effectiveMode !== "move" && effectiveMode !== "step") return null;
    return previewMoveTo(combat, actor.id, hoveredSquare, {
      mode: effectiveMode,
      routeIndex,
      legal,
    });
  }, [playerTurn, actor, presenting, hoveredSquare, effectiveMode, combat, routeIndex, legal]);

  const flightPreview = useMemo(() => {
    if (!playerTurn || !actor || presenting || !hoveredSquare) return null;
    if (effectiveMode !== "fly" || !canFlyMode) return null;
    return previewFlightTo(combat, actor.id, {
      x: hoveredSquare.x,
      y: hoveredSquare.y,
      elevationFeet: targetFlightElevationFeet,
    });
  }, [playerTurn, actor, presenting, hoveredSquare, effectiveMode, canFlyMode, combat, targetFlightElevationFeet]);

  const boardPathPreview = useMemo<BoardPathPreview | null>(() => {
    if (flightPreview && flightPreview.flightPath.length >= 2) {
      return {
        path: flightPreview.flightPath.map((p) => ({ x: p.x, y: p.y })),
        flightPath: flightPreview.flightPath,
        tone: "fly",
      };
    }
    if (!movePreview) return null;
    return {
      path: movePreview.active.path,
      tone: movePreview.mode === "step" ? "step" : "move",
    };
  }, [movePreview, flightPreview]);

  function tryMove(pos: Position): boolean {
    if (!playerTurn || !actor) return false;
    if (effectiveMode === "fly") {
      const planned = previewFlightTo(combat, actor.id, {
        x: pos.x,
        y: pos.y,
        elevationFeet: targetFlightElevationFeet,
      });
      if (planned) {
        setFlightFeedback(null);
        setClimbPromptEdgeId(null);
        setHoveredSquare(null);
        setStackedColumnPos(null);
        onAction({
          type: "fly",
          actorId: actor.id,
          destination: { x: planned.destination.x, y: planned.destination.y },
          destinationElevationFeet: planned.destination.elevationFeet,
          flightPath: planned.flightPath,
          flightIntent: planned.intent,
        });
        return true;
      }
      setFlightFeedback(
        `Destino em (${pos.x},${pos.y}) a ${formatMeters(targetFlightElevationFeet)} indisponível (orçamento, teto, obstáculo ou manobrabilidade).`,
      );
      return false;
    }
    if (effectiveMode === "step") {
      const step = legal.find(
        (a) =>
          a.type === "five-foot-step" &&
          a.destination?.x === pos.x &&
          a.destination?.y === pos.y,
      );
      if (step) {
        setClimbPromptEdgeId(null);
        setHoveredSquare(null);
        onAction(step);
        return true;
      }
      return false;
    }
    const climbMatch = legal.find(
      (a) =>
        (a.type === "climb" || a.type === "hop-up" || a.type === "jump-down" || a.type === "long-jump") &&
        a.edgeId &&
        a.destination?.x === pos.x &&
        a.destination?.y === pos.y,
    );
    if (climbMatch?.edgeId) {
      setClimbPromptEdgeId(climbMatch.edgeId);
      return false;
    }
    const planned = previewMoveTo(combat, actor.id, pos, {
      mode: "move",
      routeIndex,
      legal,
    });
    if (planned) {
      setClimbPromptEdgeId(null);
      setHoveredSquare(null);
      onAction({
        type: "move",
        actorId: actor.id,
        destination: pos,
        path: planned.active.path,
      });
      return true;
    }
    const move = legal.find(
      (a) =>
        a.type === "move" && a.destination?.x === pos.x && a.destination?.y === pos.y,
    );
    if (move) {
      setClimbPromptEdgeId(null);
      setHoveredSquare(null);
      onAction(move);
      return true;
    }
    return false;
  }

  function handleSquare(pos: Position) {
    if (postCombatMode) {
      if (!busy) void postCombatMode.onMoveHero(postCombatMode.activeHeroId, pos);
      return;
    }
    if (effectiveMode !== "move" && effectiveMode !== "step" && effectiveMode !== "fly") {
      const stacked = stackedColumnCombatants(displayCombat, pos);
      if (stacked.length > 1) {
        setStackedColumnPos(pos);
        return;
      }
      const occupant = phone ? stacked[0]?.combatant : undefined;
      if (occupant) handleToken(occupant.id);
      return;
    }
    tryMove(pos);
  }

  function handleToken(id: string, request?: FleshrakerRequest) {
    if(request && (!playerTurn || effectiveMode!=="attack")) return;
    if (postCombatMode) {
      const clicked = displayCombat.combatants.find((c) => c.id === id);
      if (clicked && clicked.team === "party" && canControl(clicked.id)) {
        postCombatMode.onSelectHero?.(clicked.id);
      } else if (clicked && !busy) {
        void postCombatMode.onMoveHero(postCombatMode.activeHeroId, clicked.position);
      }
      return;
    }
    if (!playerTurn || !actor) return;
    if (effectiveMode === "fly") {
      const clicked = displayCombat.combatants.find((c) => c.id === id);
      if (clicked) tryMove(clicked.position);
      return;
    }
    if (effectiveMode === "move" || effectiveMode === "step") {
      const clicked = displayCombat.combatants.find((c) => c.id === id);
      if (
        clicked &&
        (hasCondition(clicked, "dead") || clicked.hp <= -10 || (clicked.kind === "monster" && clicked.hp <= 0))
      ) {
        tryMove(clicked.position);
      }
      return;
    }
    if (effectiveMode === "cast" && effectiveSpellId) {
      if(isP1bMultiTargetSpell(effectiveSpellId)){massCast.selection?.toggle(id);return;}
      const matchesSlot = (a: CombatAction) =>
        matchesReadyPreparedSlot(actor, effectiveSpellEntryId, a);
      const defensive =
        legal.find(
          (a) =>
            a.type === "cast" &&
            a.spellId === effectiveSpellId &&
            a.targetId === id &&
            a.defensive &&
            matchesSlot(a),
        ) ??
        legal.find(
          (a) => a.type === "cast" && a.spellId === effectiveSpellId && a.targetId === id && a.defensive && (!effectiveSpellEntryId || matchesSlot(a)),
        );
      const plain =
        legal.find(
          (a) =>
            a.type === "cast" &&
            a.spellId === effectiveSpellId &&
            a.targetId === id &&
            !a.defensive &&
            matchesSlot(a),
        ) ??
        legal.find(
          (a) => a.type === "cast" && a.spellId === effectiveSpellId && a.targetId === id && !a.defensive && (!effectiveSpellEntryId || matchesSlot(a)),
        );
      const cast = activeDefensiveCast ? (defensive ?? plain) : plain;
      if (cast) {
        const enriched: CombatAction = {
          ...cast,
          ...(effectiveSpellEntryId && !cast.preparedEntryId
            ? { preparedEntryId: effectiveSpellEntryId }
            : {}),
          ...((effectiveSpellId === "resist-energy" || effectiveSpellId === "protection-from-energy") &&
          spellCastOptions.energyType
            ? { energyType: spellCastOptions.energyType }
            : {}),
          ...(effectiveSpellId === "magic-fang-greater" && spellCastOptions.magicFangMode
            ? { magicFangMode: spellCastOptions.magicFangMode }
            : {}),
          ...((effectiveSpellId === "magic-weapon" ||
            effectiveSpellId === "magic-weapon-greater" ||
            effectiveSpellId === "magic-fang" ||
            effectiveSpellId === "magic-fang-greater") &&
          spellCastOptions.targetWeaponId
            ? { targetWeaponId: spellCastOptions.targetWeaponId }
            : {}),
          ...((effectiveSpellId === "spell-immunity" ||
            effectiveSpellId === "spell-immunity-greater") &&
          spellCastOptions.spellImmunityIds?.length
            ? { spellImmunityIds: spellCastOptions.spellImmunityIds }
            : {}),
          ...(effectiveSpellId === "restoration-lesser" && spellCastOptions.restorationAbility
            ? { restorationAbility: spellCastOptions.restorationAbility }
            : {}),
          ...(effectiveSpellId === "restoration-lesser" && spellCastOptions.restorationMode
            ? { restorationMode: spellCastOptions.restorationMode }
            : {}),
          ...(effectiveSpellId === "remove-blindness-deafness" && spellCastOptions.cleanseChoice
            ? { cleanseChoice: spellCastOptions.cleanseChoice }
            : {}),
          ...(effectiveSpellId === "blindness-deafness" && spellCastOptions.blindnessDeafnessChoice
            ? { blindnessDeafnessChoice: spellCastOptions.blindnessDeafnessChoice }
            : {}),
          ...(effectiveSpellId === "dispel-magic-greater" && spellCastOptions.dispelMode
            ? { dispelMode: spellCastOptions.dispelMode }
            : {}),
        };
        onAction(enriched);
      }
      return;
    }
    const chosen =
      maneuverLegal.find((action) => matchesAttackChoice(action, activeAttackChoice, id, activeDamageMode)) ??
      maneuverLegal.find((action) => matchesAttackChoice(action, activeAttackChoice, id));
    const fallback =
      activeAttackChoice === "normal"
        ? maneuverLegal.find(
            (a) =>
              a.type === "attack" &&
              a.targetId === id &&
              !a.style &&
              (a.damageMode ?? "lethal") === activeDamageMode,
          ) ??
          maneuverLegal.find(
            (a) =>
              a.type === "charge" &&
              a.targetId === id &&
              (a.damageMode ?? "lethal") === activeDamageMode,
          ) ??
          maneuverLegal.find((a) => a.type === "attack" && a.targetId === id && !a.style) ??
          maneuverLegal.find((a) => a.type === "charge" && a.targetId === id)
        : null;
    const candidate = chosen ?? fallback;
    const selected = candidate ? fleshChoice.resolve(candidate,id,request) : null;
    if (selected) {
      const dispatchKey = `${combat.round}:${combat.turnIndex}:${combat.log.length}:${actor.attackSequence?.revision ?? 0}`;
      if (lastAttackDispatchKeyRef.current === dispatchKey) return;
      lastAttackDispatchKeyRef.current = dispatchKey;
      const withCursor: CombatAction =
        selected.type === "attack" || selected.type === "full-attack"
          ? { ...selected, sequenceCursor: actor.attackSequence ? actor.attackSequence.cursor : 0 }
          : selected;
      void Promise.resolve(onAction(withCursor))
        .catch(() => {
          if (lastAttackDispatchKeyRef.current === dispatchKey) {
            lastAttackDispatchKeyRef.current = null;
          }
        })
        .finally(() => {
          window.setTimeout(() => {
            if (lastAttackDispatchKeyRef.current === dispatchKey) {
              lastAttackDispatchKeyRef.current = null;
            }
          }, 450);
        });
    }
  }

  const targetIds = new Set(
    maneuverLegal
      .filter((a) =>
        effectiveMode === "attack"
          ? matchesAttackChoice(a, activeAttackChoice) ||
            (activeAttackChoice === "normal" && (a.type === "attack" || a.type === "charge") && !a.style)
          : effectiveMode === "cast" &&
            a.type === "cast" &&
            a.spellId === effectiveSpellId &&
            Boolean(a.defensive) ===
              (activeDefensiveCast &&
                legal.some((other) => other.type === "cast" && other.spellId === effectiveSpellId && other.defensive)),
      )
      .map((a) => a.targetId),
  );
  const targets = combat.combatants
    .filter((c) => {
      if (!targetIds.has(c.id)) return false;
      if (
        effectiveVision?.enabled &&
        !effectiveVision.gmTranslucentOverlay &&
        c.team !== viewerTeam &&
        !isPositionVisibleInProjection(effectiveVision, c.position, c.size)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (actor) {
        const d = combatDistanceFeet(combat, actor, a) - combatDistanceFeet(combat, actor, b);
        if (d !== 0) return d;
      }
      return a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id);
    })
    .map((c) => {
      const elev = combatantElevationFeet(combat.map, c);
      const rel = Math.max(0, elev - elevationAt(combat.map, c.position));
      return {
        ...c,
        altitudeLabel: rel > 0 ? `+${formatMeters(rel)}` : undefined,
      };
    });
  const massCast=useMassCastSelection({combat,actor,legal,visibleTargets:targets,enabled:playerTurn&&effectiveMode==="cast",spellId:effectiveSpellId,preparedEntryId:effectiveSpellEntryId,defensive:activeDefensiveCast});
  const stackedColumnEntries = useMemo(
    () => (stackedColumnPos ? stackedColumnCombatants(displayCombat, stackedColumnPos) : []),
    [displayCombat, stackedColumnPos],
  );
  const canStandUp = legal.some((a) => a.type === "stand-up");
  const proneHasCrossbow = Boolean(
    actor && isActorProne && actor.attacks.some((a) => a.kind === "ranged" && isCrossbowAttack(a)),
  );
  const proneHint = allAttacksBlockedByProne
    ? canStandUp
      ? phone
        ? "Caído: Levantar (L) ou trocar arma"
        : "Caído: arma à distância bloqueada · use Levantar (L, provoca AoO) ou troque de arma"
      : "Caído: arma à distância bloqueada e sem ação de movimento para levantar"
    : proneHasCrossbow && !actor?.attacks.some((a) => a.kind === "melee" || a.kind === "natural")
      ? canStandUp
        ? phone
          ? "Caído: Levantar (L) ou disparar besta"
          : "Caído: use Levantar (L, provoca AoO) ou dispare a besta do chão"
        : "Caído: você pode disparar a besta do chão (sem movimento para levantar)"
      : canStandUp
        ? phone
          ? "Caído: Levantar (L) ou atacar (−4)"
          : "Caído: use Levantar (L, provoca AoO) ou ataque corpo a corpo do chão (−4 no ataque)"
        : "Caído (sem movimento para levantar): ataques corpo a corpo sofrem −4";
  const heldBy = actor
    ? (combat.holds ?? []).find((h) => h.targetId === actor.id)
    : undefined;
  const heldByName = heldBy
    ? (combat.combatants.find((c) => c.id === heldBy.grapplerId)?.name ?? "inimigo")
    : null;
  const emptyAttackTargetsMessage = useMemo(
    () =>
      getEmptyAttackTargetsMessage({
        combat,
        actor: ownTurn ? actor : null,
        legal: maneuverLegal,
        attackSequence,
        vision: effectiveVision,
        viewerTeam,
        attackChoice: activeAttackChoice,
      }),
    [combat, ownTurn, actor, maneuverLegal, attackSequence, effectiveVision, viewerTeam, activeAttackChoice],
  );
  const turnHint = pendingShield
    ? canReactShield
      ? "Decida se deseja ativar Escudo Infernal (−1 CON, ação imediata) ou recusar"
      : "Aguardando decisão de Escudo Infernal"
    : pending
    ? canReact
      ? "Escolha o ataque de oportunidade antes que o tempo acabe"
      : "Aguardando reação de ataque de oportunidade"
    : animating || view.playing
      ? "Resolvendo a ação"
        : !ownTurn
        ? turnBannerOverride
          ? turnBannerOverride
          : isHiddenTurn
            ? "Aguardando ação de ator oculto..."
            : actor?.team === "monsters" && !actor.ownerId
              ? "Os monstros estão agindo"
              : `Aguardando a vez de ${actor?.name ?? "outro jogador"}`
        : busy
          ? "Sincronizando ação..."
        : actor && actor.restraint
          ? `Algemado (${actor.restraint.label}) · Indefeso: tente escapar com Força CD ${actor.restraint.strengthDc} ou Arte da Fuga CD ${actor.restraint.useRopeDc}`
        : actor && hasCondition(actor, "pinned")
          ? `Imobilizado por ${heldByName ?? "oponente"}: use Soltar-se ou Arte da Fuga para sair da imobilização`
        : actor && hasCondition(actor, "staggered")
          ? "Cambaleante (contusão = PV atuais): apenas 1 ação padrão ou 1 ação de movimento por rodada"
        : actor && hasCondition(actor, "disabled")
          ? "Debilitado (0 PV): faça uma ação ou encerre o turno"
        : actor && heldBy && heldByName
          ? heldBy.mode === "adhesive"
            ? `Preso ao adesivo de ${heldByName} — use Soltar-se (Força CD 16) ou ataque leve`
            : `Agarrado por ${heldByName} — use Soltar-se, Arte da Fuga ou ataque com arma leve`
        : actor && hasCondition(actor, "prone")
          ? proneHint
          : attackSequence?.active
            ? attackSequence.pausedAfterTargetDown
              ? targets.length > 0
                ? "Alvo caiu · escolha outro alvo para os golpes restantes ou encerre o turno."
                : canStep
                  ? "Alvo caiu · nenhum inimigo ao alcance. Use Passo 1,5 m ou encerre o turno."
                  : "Alvo caiu · nenhum outro inimigo ao alcance. Encerre o turno."
              : !attackSequence.committed && attackSequence.canSwitchToMove
                ? `Ataque ${attackSequence.completedCount}/${attackSequence.totalCount}: clique no próximo alvo para continuar ou use Mover (encerra os extras).`
                : `Ataque total ${attackSequence.completedCount}/${attackSequence.totalCount}: escolha o próximo alvo${canStep ? ", use Passo 1,5 m" : ""} ou encerre o turno.`
          : phone && effectiveMode === "attack"
            ? targets.length > 0
              ? "Toque no alvo"
              : emptyAttackTargetsMessage
          : phone && effectiveMode === "cast"
            ? !effectiveSpellId
              ? "Escolha a magia"
              : targets.length > 0
                ? `${getSpell(effectiveSpellId).name}: toque no alvo`
                : `${getSpell(effectiveSpellId).name}: ninguém ao alcance`
          : effectiveMode === "fly"
            ? phone
              ? `Voo (${formatMeters(targetFlightElevationFeet)}): toque no quadrado azul ou use ↑/↓`
              : `Modo Voo (camada ${formatMeters(targetFlightElevationFeet)}): clique em um quadrado azul ou use ↑/↓, Decolar e Pousar.`
          : effectiveMode === "step"
            ? phone
              ? "Passo 1,5 m: toque em um quadrado ciano (sem AoO, encerra deslocamento)"
              : "Passo de ajuste (1,5 m): clique ou arraste para um quadrado ciano · não provoca AoO e impede outro movimento no turno."
          : effectiveMode === "attack"
            ? targets.length === 0 && !canAttack && !attackSequence?.active
              ? emptyAttackTargetsMessage
              : "Vermelho: corpo a corpo · amarelo: investida · azul: à distância. Clique no inimigo."
            : effectiveMode === "cast"
              ? !effectiveSpellId
                ? "Escolha uma magia para ver o alcance e os alvos."
                : targets.length > 0
                  ? `${getSpell(effectiveSpellId).name}: clique no alvo destacado em azul.`
                  : `${getSpell(effectiveSpellId).name}: nenhum alvo ao alcance.`
              : actor && !hasTwoClimbingHands(actor) && edgesFrom(combat.map, actor.position).some(edge => edge.requiresFreeHands)
                ? "Parede com apoios: requer duas mãos livres (sem arma ou escudo empunhados)."
              : climbGroups.length > 0
                ? phone
                  ? "Verde: andar/rampa · âmbar: Escalar/Saltar"
                  : "Verde: andar/rampa · âmbar: Escalar/Saltar. Clique no obstáculo ou no botão de movimento vertical."
              : canWalk
                ? phone
                  ? "Toque em um quadrado verde (1,5 m por vez ou destino)"
                  : "Clique ou arraste para andar (1,5 m por vez ou destino) · use Passo 1,5 m (P) para ajuste sem AoO"
                : canStep
                  ? phone
                    ? "Toque em Passo 1,5 m para ajustar sem provocar"
                    : "Use Passo 1,5 m (P) para se ajustar sem provocar ataque de oportunidade"
                : canAttack
                  ? phone
                    ? "Toque em Atacar"
                    : "Clique em Atacar e depois no inimigo"
                  : "Encerre o turno quando terminar";

  const xpEach = useMemo(() => {
    if (combat.status !== "party_won" || builds.length === 0) return 0;
    const avgLevel = Math.max(
      1,
      Math.round(builds.reduce((sum, build) => sum + build.level, 0) / builds.length),
    );
    return encounterXp(
      combat.combatants.filter((c) => c.team === "monsters").map((m) => m.cr),
      avgLevel,
      builds.length,
    );
  }, [combat, builds]);

  const sheetBuild = builds.find((build) => build.id === sheetId) ?? null;
  const ownTrade = you ? (tradeForUser(trades, you) ?? null) : null;
  const tradePartner = ownTrade
    ? builds.find((build) => build.id === ownTrade.sides.find((side) => side.userId !== you)?.characterId)
    : null;
  const tradeNotice =
    ownTrade && you && ownTrade.sides[0]?.userId !== you
      ? `${tradePartner?.name ?? "Um colega"} quer trocar com você`
      : null;
  const canTrade = Boolean(onTradeCommand && you && combat.status === "party_won" && reward);
  const sheetToken = sheetBuild
    ? displayCombat.combatants.find((combatant) => combatant.id === sheetBuild.id)
    : null;

  const companionAutoSlot =
    actor?.companionMeta && playerTurn ? (
      <button
        type="button"
        disabled={busy || animating || view.playing}
        title={`Executa a IA conservadora do companheiro seguindo o comando ativo (${
          ANIMAL_COMPANION_TRICKS.find((t) => t.id === actor.activeCompanionCommand?.trickId)
            ?.labelPt ?? "Defender"
        })`}
        onClick={() => onAction(chooseCompanionAction(combat, actor))}
        className={`shrink-0 rounded-full border border-amber-400/55 bg-amber-950/90 px-3 text-xs font-medium text-amber-100 shadow-lg hover:bg-amber-900/90 disabled:opacity-45 ${
          phone ? "h-9" : "py-1.5"
        }`}
      >
        Seguir comando (
        {ANIMAL_COMPANION_TRICKS.find((t) => t.id === actor.activeCompanionCommand?.trickId)
          ?.labelPt ?? "Defender"}
        )
      </button>
    ) : undefined;

  const onlineMajorCloak = sheetContext === "arena-coop" && sandbox && Boolean(combat.roundItemContext);
  const majorCloakSlot = (sheetContext === "arena-local" || onlineMajorCloak) && ownTurn && actor && projectMajorCloakOwnerView(combat,actor)
    ? <MajorCloakControl combat={combat} actor={actor} legal={legal}
        disabled={!playerTurn || animating || view.playing} onAction={(action)=>{void onAction(onlineMajorCloak
          ? { ...action, roundItemEncounterId: combat.roundItemContext?.encounterId } : action);}} /> : undefined;

  const alignWeaponSlot=sheetContext==="arena-local"&&sandbox&&ownTurn&&actor&&combat.alignWeaponPilot
    ? <AlignWeaponControl key={actor.id} combat={combat} actor={actor} legal={legal} disabled={!playerTurn||animating||view.playing} onAction={action=>{void onAction(action);}}/>:undefined;

  const flightSlot =
    ownTurn && actor && (flightSummary || stackedColumnEntries.length > 1) ? (
      <div className="flex w-full max-w-full min-w-0 flex-col items-center gap-1.5">
        {stackedColumnEntries.length > 1 && (
          <StackedColumnPicker
            entries={stackedColumnEntries}
            mode={effectiveMode}
            phone={phone}
            onSelect={handleToken}
            onClose={() => setStackedColumnPos(null)}
          />
        )}
        {flightSummary && (
          <FlightControls
            combat={combat}
            actor={actor}
            legal={legal}
            mode={effectiveMode}
            targetElevationFeet={targetFlightElevationFeet}
            disabled={!playerTurn || animating || view.playing}
            phone={phone}
            feedback={flightFeedback}
            onMode={(next)=>{massCast.clear();setMode(next);}}
            onTargetElevationChange={setTargetFlightElevationFeet}
            onFlyAction={(action) => {
              setFlightFeedback(null);
              void onAction(action);
            }}
            onFeedback={setFlightFeedback}
          />
        )}
      </div>
    ) : undefined;

  const dancingLedger=sheetContext==="arena-local"&&sandbox&&actor&&combat.localDancingPractice?.actorId===actor.id
    ?combat.localDancingPractice.custody?.ledger:undefined;
  const dancingSlot=dancingLedger?<span className="rounded-lg border border-[#d4a054]/40 bg-[#3a2a1c] px-2 py-1 text-xs text-[#f0c36a]">
    {dancingLedger.phase==="dancing"?`Dancing · ${4-dancingLedger.roundsCompleted} rodadas restantes`:
      dancingLedger.phase==="retrieved"&&dancingLedger.cooldownUntilRound!==undefined&&combat.round<dancingLedger.cooldownUntilRound
      ?`Dancing · relançar em ${dancingLedger.cooldownUntilRound-combat.round} rodadas`:
      dancingLedger.phase==="dropped"?"Arma dançarina no chão":dancingLedger.phase==="cancelled"?"Treino da arma interrompido":"Arma dançarina recuperada"}
  </span>:undefined;
  const actionBar = (
    <ActionBar
      actor={actor&&canControl(actor.id)?actor:null}
      fallImpactMap={combat.fallImpactEnabled === true ? combat.map : undefined}
      onFallImpactPreview={setFallImpactPreview}
      mode={effectiveMode}
      spellId={effectiveSpellId}
      spellEntryId={effectiveSpellEntryId}
      legal={legal.filter((action) => {
        // Invocations use list buttons rather than map target selection; apply
        // the same Fog-of-War presentation gate to avoid identifying concealed foes.
        if (action.type !== "eldritch-blast" && action.type !== "eldritch-glaive" && action.type !== "hellfire-practice-enlarge") return true;
        if (!effectiveVision?.enabled || effectiveVision.gmTranslucentOverlay) return true;
        const target = combat.combatants.find((c) => c.id === action.targetId);
        return Boolean(target && (target.team === viewerTeam || isPositionVisibleInProjection(effectiveVision, target.position, target.size)));
      })}
      hint={massCast.selection?"Selecione os alvos da magia e confirme em Conjurar.":turnHint}
      result={phone && view.batch && view.visibleStages.length > 0 ? <DiceResultLine batch={view.batch} stages={view.visibleStages} /> : null}
      disabled={!playerTurn || animating || view.playing}
      hotkeysEnabled={!sheetId}
      phone={phone}
      targets={targets}
      accessibleTargets={accessibleTargets && !presenting}
      combatantNames={combatantNames}
      attackChoice={activeAttackChoice}
      fleshrakerPrompt={fleshChoice.prompt}
      onFleshrakerChoice={request=>handleToken(request.targetId,request)}
      naturalManeuver={naturalManeuver}
      attackSequence={attackSequence}
      fullAttackBlockedReason={fullAttackBlockedReason}
      emptyAttackTargetsMessage={emptyAttackTargetsMessage}
      damageMode={activeDamageMode}
      defensiveCast={activeDefensiveCast}
      climbLabel={climbButtonLabel}
      canFlyMode={canFlyMode}
      flightPreview={flightPreview}
      flightSlot={flightSlot}
      flightStallWarning={ownTurn && actor ? getFlightStallWarning(combat, actor) : null}
      extraContextSlot={companionAutoSlot ?? (majorCloakSlot||alignWeaponSlot||dancingSlot?<div className="flex flex-wrap gap-2">{majorCloakSlot}{alignWeaponSlot}{dancingSlot}</div>:undefined)}
      onOpenClimb={
        climbGroups.length > 0
          ? () => setClimbPromptEdgeId(climbGroups[0]!.edgeId)
          : undefined
      }
      onTarget={handleToken}
      onMode={(next)=>{massCast.clear();setMode(next);}}
      onAttackChoice={setAttackChoice}
      onDamageMode={setDamageMode}
      onDefensiveCast={(next)=>{massCast.clear();setDefensiveCast(next);}}
      massCastSelection={massCast.selection}
      massCastCombat={combat}
      spellCastOptions={spellCastOptions}
      onSpellCastOptions={setSpellCastOptions}
      onSpell={(id, preparedEntryId) => {
        massCast.clear();
        setSpellId(id);
        setSpellEntryId(preparedEntryId ?? null);
        const matchesSlot = (a: CombatAction) =>
          matchesReadyPreparedSlot(actor, preparedEntryId ?? null, a);
        const selfDef =
          legal.find(
            (a) =>
              a.type === "cast" &&
              a.spellId === id &&
              a.targetId === actor?.id &&
              a.defensive &&
              matchesSlot(a),
          ) ??
          legal.find(
            (a) => a.type === "cast" && a.spellId === id && a.targetId === actor?.id && a.defensive && (!preparedEntryId || matchesSlot(a)),
          );
        const self =
          legal.find(
            (a) =>
              a.type === "cast" &&
              a.spellId === id &&
              a.targetId === actor?.id &&
              !a.defensive &&
              matchesSlot(a),
          ) ??
          legal.find(
            (a) => a.type === "cast" && a.spellId === id && a.targetId === actor?.id && !a.defensive && (!preparedEntryId || matchesSlot(a)),
          );
        const chosen = activeDefensiveCast ? (selfDef ?? self) : self;
        if (chosen && !isP1bMultiTargetSpell(id) && getSpell(id).target === "self") onAction(preparedEntryId ? { ...chosen, preparedEntryId } : chosen);
      }}
      onAction={onAction}
      onPreviewFacing={setPreviewFacing}
      movePreview={movePreview}
    />
  );

  return (
    <GameShell
      title={combat.map.scenarioName ?? title}
      stage={stage}
      round={combat.round}
      muted={muted}
      onMutedChange={writeMuted}
      onResetCamera={() => boardRef.current?.resetCamera()}
      onOpenSheet={toggleSheet}
      exitHref={shell?.exitHref}
      exitLabel={shell?.exitLabel}
      onExit={shell?.onExit}
      stageLabel={shell?.stageLabel}
      badge={shell?.badge}
    >
      <div className="flex h-full flex-col phone:landscape:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {phone && (
            <InitiativeStrip
              combat={displayCombat}
              currentId={isHiddenTurn ? undefined : actor?.id}
              viewerTeam={viewerTeam}
              hoverId={hoverId}
              onHover={setHoverId}
            />
          )}
          <div
            ref={stageRef}
            className="relative min-h-0 w-full flex-1 overflow-clip"
            onScroll={(event) => {
              event.currentTarget.scrollLeft = 0;
              event.currentTarget.scrollTop = 0;
            }}
          >
            <ArenaBoard3D
              onReady={bindBoard}
              combat={displayCombat}
              defeatedVisualIds={defeatedVisualIds}
              scenePreset={scenePreset}
              sceneMode={postCombatMode ? "exploration" : "combat"}
              vision={effectiveVision}
              viewerTeam={viewerTeam}
              resetEpoch={presentationEpoch}
              liveCue={postCombatMode?.liveCue ?? null}
              explorationMarkers={postCombatMode?.markers}
              onClickMarker={postCombatMode?.onClickMarker}
              selectedId={postCombatMode ? postCombatMode.activeHeroId : actor?.id}
              currentId={postCombatMode ? postCombatMode.activeHeroId : actor?.id}
              highlights={postCombatMode ? [] : highlights}
              pathPreview={postCombatMode ? null : boardPathPreview}
              fallImpactPreview={!postCombatMode && combat.fallImpactEnabled === true && playerTurn && !presenting ? fallImpactPreview : null}
              canDragCurrent={
                postCombatMode
                  ? !busy && !animating
                  : playerTurn && (effectiveMode === "move" || effectiveMode === "step") && !animating
              }
              fx={view.fx}
              dice={boardDice}
              holdFalls={holdFalls}
              hoverId={hoverId}
              onSquare={handleSquare}
              onHoverSquare={setHoveredSquare}
              onToken={handleToken}
              onDrop={tryMove}
              onDropToken={
                postCombatMode
                  ? (tokenId, pos) => {
                      if (busy || !canControl(tokenId)) return false;
                      void postCombatMode.onMoveHero(tokenId, pos);
                      return true;
                    }
                  : undefined
              }
              onAnimatingChange={setAnimating}
              onMoveStep={projectLocalDisplayVision ? handleMoveStep : undefined}
              onFxImpact={applyFxImpact}
              onFxDone={handleFxDone}
              onDiceSettled={notifySettled}
            />
            <p className="pointer-events-none absolute bottom-2 right-4 z-10 hidden whitespace-nowrap rounded-full bg-[#1a120e]/80 px-2.5 py-1 text-[10px] text-[#e6d7be] sm:block">
              Arraste o fundo para girar · Direito para deslocar · Roda para zoom
            </p>
            {!phone && (
              <DiceResultCard batch={view.batch} stages={view.visibleStages} zone={zone} fading={view.fading} />
            )}
            {!phone && (
              <div className="pointer-events-none absolute inset-0 z-30">
                <InitiativeTracker
                  combat={displayCombat}
                  currentId={isHiddenTurn ? undefined : actor?.id}
                  viewerTeam={viewerTeam}
                  onHover={setHoverId}
                  onRect={rememberRect}
                />
                <CombatLog combat={combat} builds={builds} onRect={rememberRect} />
                <FloatingPanel
                  id="damage"
                  title="Dano"
                  defaultX={16}
                  defaultY={280}
                  onRect={rememberRect}
                >
                  <div className="w-48">
                    <DamageMeter builds={builds} current={currentDamage} accumulated={accumulatedDamage} />
                  </div>
                </FloatingPanel>
                <HeroCard
                  combat={displayCombat}
                  viewerTeam={viewerTeam}
                  onRect={rememberRect}
                  actor={
                    displayActor?.team === viewerTeam
                      ? displayActor
                      : ownHero
                  }
                  onOpenEffects={
                    builds.length > 0
                      ? () =>
                          openEffectsSheet(
                            displayActor?.team === viewerTeam ? displayActor.id : ownHero?.id,
                          )
                      : undefined
                  }
                />
              </div>
            )}
            {!phone && (postCombatMode ? postCombatMode.bar : actionBar)}
            {(topBanner || vision?.enabled || topNotice) && (
              <div
                data-testid="arena-top-hud-stack"
                className="pointer-events-none absolute inset-x-0 top-2 z-30 flex flex-col items-center gap-1.5 px-2 sm:top-3 sm:px-4 lg:left-[272px] lg:right-[416px]"
              >
                {topBanner}
                {vision?.enabled && (
                  <div
                    data-testid="vision-hud"
                    className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl border border-[#d4a054]/45 bg-[#140f0c]/95 px-3 py-1.5 text-center text-[12px] leading-snug text-[#f3e6d0] shadow-lg backdrop-blur-sm sm:max-w-[min(100%,36rem)] sm:text-sm sm:leading-5"
                  >
                    <span
                      title={
                        vision.ambientLight === "darkness"
                          ? "Iluminação ambiente do local; fontes de luz ativas e sentidos continuam iluminando ao redor."
                          : undefined
                      }
                      className="font-semibold text-[#f0c36a]"
                    >
                      {vision.ambientLight === "darkness"
                        ? "Ambiente: Escuridão total"
                        : vision.ambientLight === "dim"
                          ? "Ambiente: Penumbra"
                          : "Ambiente: Luz clara"}
                    </span>
                    <span className="min-w-0 break-words text-[#e6d7be]">
                      {vision.observerSummary.badges.join(" · ")}
                    </span>
                    <UnseenPresenceBadge vision={vision} />
                    {lightStatusText && (
                      <span className="max-w-full break-words rounded-lg border border-[#d4a054]/40 bg-[#221812] px-2 py-0.5 font-medium text-[#f0c36a]">
                        {lightStatusText}
                      </span>
                    )}
                    {onToggleLight &&
                      lightItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          title={item.title}
                          disabled={
                            Boolean(busy) ||
                            animating ||
                            view.playing ||
                            (combat.status !== "active" && !postCombatMode)
                          }
                          onClick={() => void onToggleLight(item.id, !item.active)}
                          className={`min-h-8 rounded-lg border px-3 py-1 text-[12px] font-semibold transition focus-visible:outline-2 focus-visible:outline-[#f0c36a] disabled:opacity-50 sm:min-h-7 sm:text-sm ${
                            item.active
                              ? "border-[#d97736] bg-[#3b1f10] text-[#ffd8b0] hover:bg-[#4d2814]"
                              : "border-[#5a432d] bg-[#241912] text-[#f0c36a] hover:border-[#d4a054]"
                          }`}
                        >
                          {item.active ? `Apagar ${item.label}` : `Acender ${item.label}`}
                        </button>
                      ))}
                  </div>
                )}
                {topNotice}
              </div>
            )}
            <TurnBanner text={banner} />
            {actor && activeClimbEdgeId && playerTurn && !presenting && (
              <ClimbPrompt
                actor={actor}
                combat={combat}
                groups={climbGroups}
                selectedEdgeId={activeClimbEdgeId}
                phone={phone}
                onSelectEdge={setClimbPromptEdgeId}
                onConfirm={(climbAction) => {
                  setClimbPromptEdgeId(null);
                  onAction(climbAction);
                }}
                onCancel={() => setClimbPromptEdgeId(null)}
              />
            )}
            {pendingShield && canReactShield && shieldDefender && !animating && !view.playing && (
              <div
                role="dialog"
                aria-label="Reação de Escudo Infernal"
                className="pointer-events-auto absolute left-1/2 top-4 z-50 w-[min(360px,calc(100%-24px))] -translate-x-1/2 rounded-2xl border border-red-500/75 bg-[#1a120e]/95 p-4 shadow-2xl"
              >
                <p className="text-sm font-semibold text-red-300">
                  Escudo Infernal — Confirmação Necessária
                </p>
                <p className="mt-1 text-xs text-[#e6d7be]">
                  {shieldAttackerUnperceived
                    ? "O atacante não está percebido. Recuse sem custo para continuar o combate."
                    : `${combat.combatants.find((c) => c.id === pendingShield.attackerId)?.name ?? "Inimigo"} atacou ${shieldDefender.name} corpo a corpo. Ativar retaliação automática (Reflexos CD ${pendingShield.saveDc} metade)?`}
                </p>
                {!shieldAttackerUnperceived && <p className="mt-1 text-[11px] text-rose-300">
                  Custo imediato: 1 ponto de dano de CON e a ação rápida do próximo turno.
                </p>}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busy || shieldAttackerUnperceived}
                    onClick={() =>
                      onAction({ type: "hellfire-shield-react", actorId: shieldDefender.id })
                    }
                    className="flex-1 rounded-lg bg-red-700 py-2 text-xs font-semibold text-white hover:bg-red-600"
                  >
                    Ativar (−1 CON)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onAction({ type: "decline-hellfire-shield", actorId: shieldDefender.id })
                    }
                    className="flex-1 rounded-lg bg-[#3a2a1c] py-2 text-xs text-[#f3e6d0] hover:bg-[#4a3625]"
                  >
                    Recusar
                  </button>
                </div>
              </div>
            )}
            {combat.interactiveRolls?.enabled && (
              <InteractiveRollPrompt
                interactiveRolls={combat.interactiveRolls}
                serverNowMs={serverNowMs}
                canResolveRequest={effectiveCanResolveRoll}
                onResolveRoll={(req) =>
                  onAction({
                    type: "resolve-roll",
                    actorId: req.actorId,
                    rollRequestId: req.id,
                    expectedRollVersion: req.version,
                  })
                }
                onResolveBatch={(reqs) =>
                  onAction({
                    type: "resolve-rolls-batch",
                    actorId: reqs[0]!.actorId,
                    rollRequestIds: reqs.map((r) => r.id),
                  })
                }
                onTimeoutCheck={onExpirePendingRolls}
                busy={Boolean(busy)}
                phone={phone}
                isGm={isGm}
                onGmRollControl={onGmRollControl}
                hotkeysEnabled={!sheetId && !tradeOpen}
              />
            )}
            {pending && canReact && reactor && !animating && !view.playing && (
              <AooPrompt
                reactorName={reactor.name}
                moverName={combat.combatants.find((c) => c.id === pending.moverId)?.name ?? "inimigo"}
                leftMs={aooLeftMs}
                onAttack={() =>
                  sendAoo({ type: "aoo", actorId: reactor.id, targetId: pending.moverId })
                }
                onDecline={() => sendAoo({ type: "decline-aoo", actorId: reactor.id })}
              />
            )}
            {renderEndOverlay ? (
              renderEndOverlay({
                combat,
                presenting,
                currentDamage: tallyDamage(combat.log, heroIds, combat.combatants),
                accumulatedDamage: mergeTally(damageHistory, tallyDamage(combat.log, heroIds, combat.combatants)),
              })
            ) : (
              <EncounterEndOverlay
                combat={combat}
                builds={builds}
                xpEach={xpEach}
                currentDamage={tallyDamage(combat.log, heroIds, combat.combatants)}
                accumulatedDamage={mergeTally(damageHistory, tallyDamage(combat.log, heroIds, combat.combatants))}
                reward={reward}
                sandbox={sandbox}
                onNextStage={onNextStage}
                onReturn={onReturn}
                onRematch={onRematch}
                onAdjust={
                  combat.status === "party_won" && (!sandbox || Boolean(onSandboxEquipment))
                    ? () => {
                        const own = builds.find((build) => canEditBuild?.(build)) ?? builds[0];
                        if (own) setSheetId(own.id);
                      }
                    : undefined
                }
                onTrade={!sandbox && canTrade ? () => setTradeOpen(true) : undefined}
                tradeNotice={!sandbox && canTrade ? tradeNotice : null}
                presenting={presenting}
              />
            )}
            {tradeOpen && canTrade && you && onTradeCommand && (
              <TradePanel
                builds={builds}
                you={you}
                trade={ownTrade}
                onOpen={(partnerUserId) => void onTradeCommand({ action: "open", partnerUserId })}
                onOffer={(tradeId, items) => void onTradeCommand({ action: "offer", tradeId, items })}
                onConfirm={(tradeId, revision) => void onTradeCommand({ action: "confirm", tradeId, revision })}
                onCancel={(tradeId) => void onTradeCommand({ action: "cancel", tradeId })}
                onClose={() => setTradeOpen(false)}
              />
            )}
            {sheetId && (
              <div className="absolute inset-0 z-[70] overflow-auto bg-black/75 p-4 phone:fixed phone:p-2 phone:pt-[max(0.5rem,env(safe-area-inset-top))]">
                <div className="mx-auto max-w-6xl rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4">
                  <div className="mb-3 flex justify-end phone:sticky phone:top-0 phone:z-10">
                    <button
                      type="button"
                      className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs phone:h-11 phone:px-5 phone:text-sm"
                      onClick={() => setSheetId(null)}
                    >
                      Fechar
                    </button>
                  </div>
                  {sheetBuild ? (
                    <CharacterSheet
                      key={sheetOpenSeq}
                      build={sheetBuild}
                      initialTab={sheetInitialTab}
                      sandboxMode={sandbox}
                      editable={
                        combat.status !== "active" &&
                        Boolean(canEditBuild?.(sheetBuild)) &&
                        (!sandbox || Boolean(onSandboxEquipment))
                      }
                      perform={
                        sandbox && onSandboxEquipment
                          ? (buildId, cmd) => onSandboxEquipment(buildId, cmd)
                          : undefined
                      }
                      performClasp={
                        sandbox && onSandboxEquipment
                          ? (buildId, cmd) => onSandboxEquipment(buildId, cmd)
                          : undefined
                      }
                      combat={
                        sheetToken
                          ? {
                              hp: sheetToken.hp,
                              maxHp: sheetToken.maxHp,
                              spells: sheetToken.spells,
                              combatant: sheetToken,
                              combatState: displayCombat,
                              context: sheetContext ?? (sandbox ? "arena-local" : "arena-pve"),
                              viewerRole:
                                combat.status === "active" && sheetToken.team !== viewerTeam
                                  ? "opponent"
                                  : canControl(sheetToken.id)
                                    ? "owner"
                                    : "ally",
                              revision:
                                sheetRevision ??
                                `${displayCombat.round}:${displayCombat.log.length}`,
                            }
                          : null
                      }
                      spentPreparedEntryIds={
                        sheetToken?.preparedEntries
                          ?.filter((e) => e.spent)
                          .map((e) => e.entryId)
                      }
                      liveAnyspellPreparations={
                        sheetToken?.preparedEntries?.length
                          ? Object.fromEntries(
                              sheetToken.preparedEntries
                                .filter((e) => Boolean(e.viaAnyspell))
                                .map((e) => [e.entryId, e.viaAnyspell!]),
                            )
                          : undefined
                      }
                      anyspellSurface={sandbox ? "arena-sandbox" : "sheet"}
                      party={builds
                        .filter((build) => {
                          if (combat.status !== "active") return true;
                          const unit = combat.combatants.find((c) => c.id === build.id);
                          return !unit || unit.team === viewerTeam;
                        })
                        .map((build) => ({ id: build.id, name: build.name }))}
                      onSelectHero={setSheetId}
                      onChanged={onBuildChange}
                    />
                  ) : (
                    <p className="text-sm text-[#b9a48a]">Herói não encontrado.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        {phone && (
          <aside className="flex shrink-0 flex-col border-t border-[#d4a054]/15 bg-[#1a120e] landscape:w-80 landscape:justify-end landscape:overflow-auto landscape:border-l landscape:border-t-0">
            {ownHero && (
              <HeroLine
                hero={ownHero}
                combat={displayCombat}
                onOpenEffects={
                  builds.length > 0 ? () => openEffectsSheet(ownHero.id) : undefined
                }
              />
            )}
            {postCombatMode ? postCombatMode.bar : actionBar}
            <PhoneNav onOpen={setPhonePanel} onOpenSheet={toggleSheet} />
          </aside>
        )}
        {phone && phonePanel && (
          <BottomSheet title={phonePanel === "log" ? "Registro" : "Dano"} onClose={() => setPhonePanel(null)}>
            {phonePanel === "log" ? (
              <CombatLogBody combat={combat} builds={builds} />
            ) : (
              <DamageMeter builds={builds} current={currentDamage} accumulated={accumulatedDamage} />
            )}
          </BottomSheet>
        )}
      </div>
    </GameShell>
  );
}
