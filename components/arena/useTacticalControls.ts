"use client";

import { useMemo, useRef, useState } from "react";
import type { BoardPathPreview } from "@/lib/minis/board-scene";
import {
  canUseAttackWhileProne,
  getAttackOverlay,
  getAttackSequenceSummary,
  getFlightLayerRoutes,
  getFullAttackBlockedReason,
  getMoveRouteIndex,
  getSpellOverlay,
  isCrossbowAttack,
  previewFlightTo,
  previewMoveTo,
} from "@/lib/rules/combat/engine";
import { formatMeters } from "@/lib/rules/combat/log-text";
import { hasCondition } from "@/lib/rules/conditions";
import { getSpell } from "@/lib/rules/spells/catalog";
import { combatDistanceFeet, combatantElevationFeet, elevationAt, edgesFrom, hasTwoClimbingHands } from "@/lib/rules/terrain";
import { getFlightHudSummary, stackedColumnCombatants } from "./FlightControls";
import type {
  CombatAction,
  CombatState,
  Combatant,
  HighlightSquare,
  Position,
  SquareTone,
} from "@/lib/rules/types";
import {
  actorHasMagic,
  attackChoiceAvailable,
  matchesAttackChoice,
  readySpells,
  resolveReadyPreparedEntryId,
  matchesReadyPreparedSlot,
  type ActionMode,
  type AttackChoice,
  type SpellCastOptions,
} from "./ActionBar";
import { groupClimbActions } from "./ClimbPrompt";
import { useFleshrakerAttackChoice, type FleshrakerRequest } from "./FleshrakerAttackChoice";
import { useNaturalManeuverControls } from "./NaturalManeuverControls";
import { getEmptyAttackTargetsMessage } from "./attack-target-feedback";
import { useMassCastSelection } from "./useMassCastSelection";
import { isP1bMultiTargetSpell } from "@/lib/rules/spells/p1b-rules";

export interface UseTacticalControlsOptions {
  combat: CombatState | null;
  actor: Combatant | null;
  legal: CombatAction[];
  ownTurn: boolean;
  canActNow: boolean;
  busy: boolean;
  presenting: boolean;
  phone: boolean;
  hasPendingAoo: boolean;
  canReactAoo: boolean;
  waitingHint?: string;
  onAction: (action: CombatAction) => void | Promise<void>;
}

/**
 * Hook tático compartilhado entre Mesa da Campanha, Ensaio (Dry-run) e Arena.
 * Opera estritamente sobre `legal` autoritativo do servidor (ou do motor local),
 * sem nunca revelar inimigos ocultos sob Fog of War.
 */
export function useTacticalControls({
  combat,
  actor,
  legal,
  ownTurn,
  canActNow,
  busy,
  presenting,
  phone,
  hasPendingAoo,
  canReactAoo,
  waitingHint,
  onAction,
}: UseTacticalControlsOptions) {
  const [mode, setMode] = useState<ActionMode>("move");
  const [spellId, setSpellId] = useState<string | null>(null);
  const [spellEntryId, setSpellEntryId] = useState<string | null>(null);
  const [spellCastOptions, setSpellCastOptions] = useState<SpellCastOptions>({
    energyType: "fire",
    magicFangMode: "single",
    spellImmunityIds: ["magic-missile"],
    restorationAbility: "str",
    restorationMode: "cure-damage",
    cleanseChoice: "blinded",
    blindnessDeafnessChoice: "blinded",
    dispelMode: "targeted",
    targetIds: [],
  });
  const [attackChoice, setAttackChoice] = useState<AttackChoice>("normal");
  const [damageMode, setDamageMode] = useState<"lethal" | "nonlethal">("lethal");
  const [defensiveCast, setDefensiveCast] = useState(false);
  const [hoveredSquare, setHoveredSquare] = useState<Position | null>(null);
  const [previewFacing, setPreviewFacing] = useState<number | null>(null);
  const [climbPromptEdgeId, setClimbPromptEdgeId] = useState<string | null>(null);
  const [flightLayerState, setFlightLayerState] = useState<{ actorId: string; elevationFeet: number } | null>(null);
  const [flightFeedback, setFlightFeedback] = useState<string | null>(null);
  const [stackedColumnPos, setStackedColumnPos] = useState<Position | null>(null);
  const lastAttackDispatchKeyRef = useRef<string | null>(null);

  const attackSequence = useMemo(
    () => (combat && ownTurn && actor ? getAttackSequenceSummary(combat, actor) : null),
    [combat, ownTurn, actor],
  );
  const fullAttackBlockedReason = useMemo(
    () => (combat && ownTurn && actor ? getFullAttackBlockedReason(combat, actor) : null),
    [combat, ownTurn, actor],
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
  const isActorProne = Boolean(actor && Array.isArray(actor.conditions) && hasCondition(actor, "prone"));
  const isActorGrappled = Boolean(actor && Array.isArray(actor.conditions) && hasCondition(actor, "grappled"));
  const canWalk = legal.some((a) => a.type === "move");
  const canWalkOrClimb = canWalk || legal.some((a) => a.type === "climb" || a.type === "hop-up" || a.type === "jump-down" || a.type === "long-jump");
  const canStep = legal.some((a) => a.type === "five-foot-step");
  const canAttack = legal.some(
    (a) => a.type === "attack" || a.type === "charge" || a.type === "full-attack",
  );
  const actorAttacks = actor?.attacks ?? [];
  const allAttacksBlockedByProne = Boolean(
    actor &&
      isActorProne &&
      actorAttacks.length > 0 &&
      actorAttacks.every((attack) => !canUseAttackWhileProne(actor, attack)),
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
  const fleshChoice=useFleshrakerAttackChoice({state:combat,actor,legal:maneuverLegal,enabled:canActNow&&!presenting,mode:effectiveMode,attackChoice:activeAttackChoice,damageMode:activeDamageMode,maneuver:naturalManeuver.choice});
  const activeDefensiveCast =
    defensiveCast && legal.some((action) => action.type === "cast" && action.defensive);

  const combatantNames = useMemo(
    () =>
      combat
        ? Object.fromEntries(combat.combatants.map((combatant) => [combatant.id, combatant.name]))
        : {},
    [combat],
  );

  const flightLayerRoutes = useMemo(() => {
    if (!combat || !ownTurn || !actor || effectiveMode !== "fly" || !canFlyMode) return null;
    return getFlightLayerRoutes(combat, actor.id, targetFlightElevationFeet);
  }, [combat, ownTurn, actor, effectiveMode, canFlyMode, targetFlightElevationFeet]);

  const highlights = useMemo<HighlightSquare[]>(() => {
    if (!combat || !ownTurn || !actor) return [];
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
      const overlay = getAttackOverlay(combat, actor.id);
      paint(overlay.ranged, "ranged", into, 1, ranks);
      paint(overlay.charge, "charge", into, 2, ranks);
      paint(overlay.melee, "melee", into, 3, ranks);
    } else if (effectiveMode === "cast" && effectiveSpellId) {
      paint(getSpellOverlay(combat, actor.id, effectiveSpellId), "ranged", into, 1, ranks);
    }
    return [...into.values()];
  }, [combat, ownTurn, actor, effectiveMode, effectiveSpellId, legal, flightLayerRoutes, targetFlightElevationFeet]);

  const climbGroups = useMemo(
    () => (combat && ownTurn && actor ? groupClimbActions(combat, legal) : []),
    [combat, ownTurn, actor, legal],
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
    () => (combat && ownTurn && actor ? getMoveRouteIndex(combat, actor.id, { avoidAoo: false }) : null),
    [combat, ownTurn, actor],
  );

  const movePreview = useMemo(() => {
    if (!combat || !canActNow || !actor || presenting || !hoveredSquare) return null;
    if (effectiveMode !== "move" && effectiveMode !== "step") return null;
    return previewMoveTo(combat, actor.id, hoveredSquare, {
      mode: effectiveMode,
      routeIndex,
      legal,
    });
  }, [combat, canActNow, actor, presenting, hoveredSquare, effectiveMode, routeIndex, legal]);

  const flightPreview = useMemo(() => {
    if (!combat || !canActNow || !actor || presenting || !hoveredSquare) return null;
    if (effectiveMode !== "fly" || !canFlyMode) return null;
    return previewFlightTo(combat, actor.id, {
      x: hoveredSquare.x,
      y: hoveredSquare.y,
      elevationFeet: targetFlightElevationFeet,
    });
  }, [combat, canActNow, actor, presenting, hoveredSquare, effectiveMode, canFlyMode, targetFlightElevationFeet]);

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

  const targets = useMemo(() => {
    if (!combat || !ownTurn) return [];
    const targetIds = new Set(
      maneuverLegal
        .filter((a) =>
          effectiveMode === "attack"
            ? matchesAttackChoice(a, activeAttackChoice) ||
              (activeAttackChoice === "normal" &&
                (a.type === "attack" || a.type === "charge") &&
                !a.style)
            : effectiveMode === "cast" &&
              a.type === "cast" &&
              a.spellId === effectiveSpellId &&
              (effectiveSpellEntryId
                ? matchesReadyPreparedSlot(actor, effectiveSpellEntryId, a)
                : !a.preparedEntryId ||
                  !legal.some(
                    (other) =>
                      other.type === "cast" &&
                      other.spellId === effectiveSpellId &&
                      !other.preparedEntryId,
                  )) &&
              Boolean(a.defensive) ===
                (activeDefensiveCast &&
                  legal.some(
                    (other) =>
                      other.type === "cast" &&
                      other.spellId === effectiveSpellId &&
                      other.defensive,
                  )),
        )
        .map((a) => a.targetId),
    );
    return combat.combatants
      .filter((c) => targetIds.has(c.id))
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
  }, [combat, ownTurn, actor, legal, maneuverLegal, effectiveMode, activeAttackChoice, effectiveSpellId, effectiveSpellEntryId, activeDefensiveCast]);

  const stackedColumnEntries = useMemo(() => {
    if (!combat || !stackedColumnPos) return [];
    return stackedColumnCombatants(combat, stackedColumnPos);
  }, [combat, stackedColumnPos]);

  function tryMove(pos: Position): boolean {
    if (!combat || !canActNow || !actor || presenting) return false;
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
        void onAction({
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
        void onAction(step);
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
      void onAction({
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
      void onAction(move);
      return true;
    }
    return false;
  }

  function handleToken(id: string, request?: FleshrakerRequest): boolean {
    if(request && effectiveMode!=="attack")return false;
    if (!combat || !canActNow || !actor || presenting) return false;
    if (effectiveMode === "fly") {
      const clicked = combat.combatants.find((c) => c.id === id);
      if (clicked) return tryMove(clicked.position);
      return false;
    }
    if (effectiveMode === "move" || effectiveMode === "step") {
      const clicked = combat.combatants.find((c) => c.id === id);
      if (
        clicked &&
        (hasCondition(clicked, "dead") ||
          clicked.hp <= -10 ||
          (clicked.kind === "monster" && clicked.hp <= 0))
      ) {
        return tryMove(clicked.position);
      }
      return false;
    }
    if (effectiveMode === "cast" && effectiveSpellId) {
      if(isP1bMultiTargetSpell(effectiveSpellId)){massCast.selection?.toggle(id);return false;}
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
          (a) =>
            a.type === "cast" &&
            a.spellId === effectiveSpellId &&
            a.targetId === id &&
            a.defensive && (!effectiveSpellEntryId || matchesSlot(a)),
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
          (a) =>
            a.type === "cast" &&
            a.spellId === effectiveSpellId &&
            a.targetId === id &&
            !a.defensive && (!effectiveSpellEntryId || matchesSlot(a)),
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
        void onAction(enriched);
        return true;
      }
      return false;
    }
    const chosen =
      maneuverLegal.find((action) =>
        matchesAttackChoice(action, activeAttackChoice, id, activeDamageMode),
      ) ?? maneuverLegal.find((action) => matchesAttackChoice(action, activeAttackChoice, id));
    const fallback =
      activeAttackChoice === "normal"
        ? (maneuverLegal.find(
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
          maneuverLegal.find((a) => a.type === "charge" && a.targetId === id))
        : null;
    const candidate = chosen ?? fallback;
    const selected = candidate ? fleshChoice.resolve(candidate,id,request) : null;
    if(candidate&&!selected)return true;
    if (selected) {
      const dispatchKey = `${combat.round}:${combat.turnIndex}:${combat.log.length}:${actor.attackSequence?.revision ?? 0}`;
      if (lastAttackDispatchKeyRef.current === dispatchKey) return false;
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
      return true;
    }
    return false;
  }

  function handleSquare(pos: Position): boolean {
    if (!combat || !canActNow || !actor || presenting) return false;
    if (effectiveMode !== "move" && effectiveMode !== "step" && effectiveMode !== "fly") {
      const stacked = stackedColumnCombatants(combat, pos);
      if (stacked.length > 1) {
        setStackedColumnPos(pos);
        return true;
      }
      const occupant = phone ? stacked[0]?.combatant : undefined;
      if (occupant) return handleToken(occupant.id);
      return false;
    }
    return tryMove(pos);
  }

  function handleSpellSelect(id: string, preparedEntryId?: string) {
    massCast.clear();
    setSpellId(id);
    setSpellEntryId(preparedEntryId ?? null);
    if (!actor) return;
    const matchesSlot = (a: CombatAction) =>
      matchesReadyPreparedSlot(actor, preparedEntryId ?? null, a);
    const selfDef =
      legal.find(
        (a) =>
          a.type === "cast" &&
          a.spellId === id &&
          a.targetId === actor.id &&
          a.defensive &&
          matchesSlot(a),
      ) ??
      legal.find(
        (a) => a.type === "cast" && a.spellId === id && a.targetId === actor.id && a.defensive && (!preparedEntryId || matchesSlot(a)),
      );
    const self =
      legal.find(
        (a) =>
          a.type === "cast" &&
          a.spellId === id &&
          a.targetId === actor.id &&
          !a.defensive &&
          matchesSlot(a),
      ) ??
      legal.find(
        (a) => a.type === "cast" && a.spellId === id && a.targetId === actor.id && !a.defensive && (!preparedEntryId || matchesSlot(a)),
      );
    const chosen = activeDefensiveCast ? (selfDef ?? self) : self;
    try {
      if (chosen && !isP1bMultiTargetSpell(id) && getSpell(id).target === "self") {
        void onAction(preparedEntryId ? { ...chosen, preparedEntryId } : chosen);
      }
    } catch {
      // Magia desconhecida no catálogo local
    }
  }

  const massCast=useMassCastSelection({combat,actor,legal,visibleTargets:targets,enabled:canActNow&&!busy&&!presenting&&ownTurn&&effectiveMode==="cast",spellId:effectiveSpellId,preparedEntryId:effectiveSpellEntryId,defensive:activeDefensiveCast});

  const canStandUp = legal.some((a) => a.type === "stand-up");
  const proneHasCrossbow = Boolean(
    actor &&
      isActorProne &&
      actor.attacks.some((a) => a.kind === "ranged" && isCrossbowAttack(a)),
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

  const heldBy =
    combat && actor ? (combat.holds ?? []).find((h) => h.targetId === actor.id) : undefined;
  const heldByName =
    combat && heldBy
      ? (combat.combatants.find((c) => c.id === heldBy.grapplerId)?.name ?? "inimigo")
      : null;

  const spellTitle = (() => {
    if (!effectiveSpellId) return "";
    try {
      return getSpell(effectiveSpellId).name;
    } catch {
      return effectiveSpellId;
    }
  })();

  const emptyAttackTargetsMessage = useMemo(
    () =>
      getEmptyAttackTargetsMessage({
        combat,
        actor: ownTurn ? actor : null,
        legal: maneuverLegal,
        attackSequence,
        attackChoice: activeAttackChoice,
      }),
    [combat, ownTurn, actor, maneuverLegal, attackSequence, activeAttackChoice],
  );

  const turnHint = hasPendingAoo
    ? canReactAoo
      ? "Ataque de oportunidade disponível — escolha atacar ou deixar passar"
      : "Aguardando reação de ataque de oportunidade"
    : presenting
      ? "Resolvendo a ação"
      : !ownTurn
        ? (waitingHint ?? `Aguardando a vez de ${actor?.name ?? "outro participante"}`)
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
                              ? `${spellTitle}: toque no alvo`
                              : `${spellTitle}: ninguém ao alcance`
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
                                    ? `${spellTitle}: clique no alvo destacado em azul.`
                                    : `${spellTitle}: nenhum alvo ao alcance.`
                                : combat && actor && !hasTwoClimbingHands(actor) && edgesFrom(combat.map, actor.position).some(edge => edge.requiresFreeHands)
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

  return {
    effectiveMode,
    effectiveSpellId,
    effectiveSpellEntryId,
    activeAttackChoice,
    fleshrakerPrompt:fleshChoice.prompt,
    onFleshrakerChoice:(request:FleshrakerRequest)=>handleToken(request.targetId,request),
    naturalManeuver,
    attackSequence,
    fullAttackBlockedReason,
    emptyAttackTargetsMessage,
    activeDamageMode,
    activeDefensiveCast,
    combatantNames,
    highlights,
    climbGroups,
    activeClimbEdgeId,
    climbButtonLabel,
    movePreview,
    flightPreview,
    canFlyMode,
    flightSummary,
    targetFlightElevationFeet,
    flightFeedback,
    stackedColumnEntries,
    boardPathPreview,
    targets,
    turnHint:massCast.selection?"Selecione os alvos da magia e confirme em Conjurar.":turnHint,
    hoveredSquare,
    previewFacing,
    setMode:(next:ActionMode)=>{massCast.clear();setMode(next);},
    setTargetFlightElevationFeet,
    setFlightFeedback,
    clearStackedColumn: () => setStackedColumnPos(null),
    setAttackChoice,
    setDamageMode,
    setDefensiveCast:(next:boolean)=>{massCast.clear();setDefensiveCast(next);},
    massCastSelection:massCast.selection,
    spellCastOptions,
    setSpellCastOptions,
    setHoveredSquare,
    setPreviewFacing,
    setClimbPromptEdgeId,
    tryMove,
    handleSquare,
    handleToken,
    handleSpellSelect,
  };
}
