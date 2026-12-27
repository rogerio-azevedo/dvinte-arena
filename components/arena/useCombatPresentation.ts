"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import type { ArenaBoardHandle } from "@/components/ArenaBoard3D";
import { useMyDiceStyle } from "@/lib/client/dice-style";
import type { BoardDiceState } from "@/lib/dice3d/board-dice";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import { pickDiceZone, type AvoidRect, type DiceZoneRect } from "@/lib/dice3d/zone";
import { shouldHoldFalls } from "@/lib/game/board-anim";
import {
  elevationsBeforePlayback,
  logUsesExplicitSeq,
  positionsBeforePlayback,
  unseenEventsForPlayback,
} from "@/lib/game/dice-feed";
import { isDefeatedForDisplay, withDisplayedHp, withDisplayedPositions } from "@/lib/game/hp-display";
import type { CombatState } from "@/lib/rules/types";
import { useDiceFeed } from "./useDiceFeed";

const MUTE_EVENT = "dvinte-mute";

function loadMuted(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem("dvinte:mute") === "1";
}

function subscribeMuted(onStoreChange: () => void) {
  window.addEventListener(MUTE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(MUTE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

export function writeDiceMuted(muted: boolean) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem("dvinte:mute", muted ? "1" : "0");
  window.dispatchEvent(new Event(MUTE_EVENT));
}

export function useDiceMuted(): boolean {
  return useSyncExternalStore(subscribeMuted, loadMuted, () => false);
}

export interface UseCombatPresentationOptions {
  combat: CombatState;
  phone: boolean;
  skipInitialPlayback?: boolean;
  presentationEpoch?: number;
  boardRef: RefObject<ArenaBoardHandle | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  previewFacing?: number | null;
  previewFacingActorId?: string | null;
  onPresentingChange?: (presenting: boolean) => void;
  you?: string | null;
  diceStylesByUserId?: Record<string, DiceCustomization | null | undefined>;
}

/**
 * Camada compartilhada de apresentação 3D de combate (Arena, História e Mesa da Campanha).
 * Conecta `useDiceFeed`, posições/PV sincronizados com animação/impacto, zona segura dos dados,
 * `holdFalls`, controle de áudio/mute e callbacks do `ArenaBoard3D` sem criar RNG no cliente.
 */
export function useCombatPresentation({
  combat,
  phone,
  skipInitialPlayback = false,
  presentationEpoch = 0,
  boardRef,
  stageRef,
  previewFacing = null,
  previewFacingActorId = null,
  onPresentingChange,
  you = null,
  diceStylesByUserId,
}: UseCombatPresentationOptions) {
  const muted = useDiceMuted();
  const { style: myDiceStyle } = useMyDiceStyle();
  const [animating, setAnimating] = useState(false);
  const [zone, setZone] = useState<DiceZoneRect | null>(null);
  const avoidRef = useRef<AvoidRect[]>([]);

  const { view, notifySettled, consumeFx, applyFxImpact } = useDiceFeed(
    combat,
    muted,
    phone,
    skipInitialPlayback,
    presentationEpoch,
  );

  const unseenEvents = useMemo(
    () => unseenEventsForPlayback(combat.log, view.logSeen, view.seqSeen),
    [combat.log, view.logSeen, view.seqSeen],
  );

  // The playback HP layer may temporarily hold an earlier positive value.
  // Chrome/labels must use the current viewer-projected authoritative state.
  const defeatedVisualIds = useMemo(
    () => combat.combatants.filter(isDefeatedForDisplay).map(c => c.id),
    [combat.combatants],
  );

  const displayCombat = useMemo(() => {
    const positions = {
      ...positionsBeforePlayback(combat.combatants, unseenEvents),
      ...view.positionsShown,
    };
    const elevations = {
      ...elevationsBeforePlayback(combat.combatants, unseenEvents),
      ...view.elevationsShown,
    };
    const shown = withDisplayedPositions(
      withDisplayedHp(combat, view.hpShown),
      positions,
      view.lastMoveShown,
      elevations,
    );
    if (previewFacing === null || !previewFacingActorId) return shown;
    return {
      ...shown,
      combatants: shown.combatants.map((combatant) =>
        combatant.id === previewFacingActorId
          ? { ...combatant, facing: previewFacing }
          : combatant,
      ),
    };
  }, [
    combat,
    unseenEvents,
    view.hpShown,
    view.positionsShown,
    view.elevationsShown,
    view.lastMoveShown,
    previewFacing,
    previewFacingActorId,
  ]);

  const presenting = animating || view.playing || view.fx.length > 0;
  const hasPendingLog = logUsesExplicitSeq(combat.log)
    ? unseenEvents.length > 0
    : combat.log.length !== view.logSeen;
  const holdFalls = shouldHoldFalls(presenting, hasPendingLog ? 1 : 0, 0);

  useEffect(() => {
    onPresentingChange?.(presenting);
  }, [presenting, onPresentingChange]);

  const refreshZone = useCallback(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const tokens = boardRef.current?.getTokenScreenRects() ?? [];
    const next = pickDiceZone({
      width: stageEl.clientWidth,
      height: stageEl.clientHeight,
      tokens,
      avoid: avoidRef.current,
    });
    setZone((current) =>
      current &&
      current.x === next.x &&
      current.y === next.y &&
      current.w === next.w &&
      current.h === next.h
        ? current
        : next,
    );
  }, [boardRef, stageRef]);

  useEffect(() => {
    refreshZone();
    window.addEventListener("resize", refreshZone);
    if (view.throws.length === 0) {
      return () => {
        window.removeEventListener("resize", refreshZone);
      };
    }
    const timer = window.setInterval(refreshZone, 400);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", refreshZone);
    };
  }, [refreshZone, combat.combatants.length, view.throws.length]);

  const rememberRect = useCallback((rect: AvoidRect | null) => {
    if (!rect) return;
    avoidRef.current = [
      ...avoidRef.current.filter((item) => item.x !== rect.x || item.y !== rect.y),
      rect,
    ];
  }, []);

  const throwingActor = view.ownerId
    ? combat.combatants.find((c) => c.id === view.ownerId)
    : undefined;
  const monsterThrow = Boolean(
    throwingActor &&
      throwingActor.team === "monsters" &&
      throwingActor.kind !== "pc",
  );
  const throwingOwnerId =
    throwingActor?.ownerId ??
    (throwingActor?.companionMeta?.ownerCombatantId
      ? combat.combatants.find(
          (c) => c.id === throwingActor.companionMeta?.ownerCombatantId,
        )?.ownerId
      : undefined);

  const activeDiceCustomization = useMemo<DiceCustomization | null>(() => {
    if (monsterThrow) return null;
    if (throwingOwnerId) {
      if (you && throwingOwnerId === you) return myDiceStyle;
      if (diceStylesByUserId) {
        return diceStylesByUserId[throwingOwnerId] ?? null;
      }
      return myDiceStyle;
    }
    return myDiceStyle;
  }, [monsterThrow, throwingOwnerId, you, myDiceStyle, diceStylesByUserId]);

  const boardDice = useMemo<BoardDiceState>(
    () => ({
      key: view.batch?.id ?? "",
      throws: view.throws,
      monster: monsterThrow,
      fading: view.fading,
      customization: activeDiceCustomization,
    }),
    [
      view.batch?.id,
      view.throws,
      monsterThrow,
      view.fading,
      activeDiceCustomization,
    ],
  );

  return {
    view,
    displayCombat,
    defeatedVisualIds,
    boardDice,
    zone,
    muted,
    setMuted: writeDiceMuted,
    animating,
    setAnimating,
    presenting,
    holdFalls,
    notifySettled,
    consumeFx,
    applyFxImpact,
    rememberRect,
    refreshZone,
  };
}
