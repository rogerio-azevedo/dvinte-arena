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
import type { BoardDiceState } from "@/lib/dice3d/board-dice";
import { pickDiceZone, type AvoidRect, type DiceZoneRect } from "@/lib/dice3d/zone";
import { shouldHoldFalls } from "@/lib/game/board-anim";
import { positionsBeforePlayback } from "@/lib/game/dice-feed";
import { withDisplayedHp, withDisplayedPositions } from "@/lib/game/hp-display";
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
}: UseCombatPresentationOptions) {
  const muted = useDiceMuted();
  const [animating, setAnimating] = useState(false);
  const [zone, setZone] = useState<DiceZoneRect | null>(null);
  const avoidRef = useRef<AvoidRect[]>([]);

  const { view, notifySettled, consumeFx } = useDiceFeed(
    combat,
    muted,
    phone,
    skipInitialPlayback,
    presentationEpoch,
  );

  const displayCombat = useMemo(() => {
    const positions = {
      ...positionsBeforePlayback(combat.combatants, combat.log.slice(view.logSeen)),
      ...view.positionsShown,
    };
    const shown = withDisplayedPositions(
      withDisplayedHp(combat, view.hpShown),
      positions,
      view.lastMoveShown,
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
    view.hpShown,
    view.positionsShown,
    view.lastMoveShown,
    view.logSeen,
    previewFacing,
    previewFacingActorId,
  ]);

  const presenting = animating || view.playing || view.fx.length > 0;
  const holdFalls = shouldHoldFalls(presenting, combat.log.length, view.logSeen);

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

  const monsterThrow = Boolean(
    view.ownerId && combat.combatants.find((c) => c.id === view.ownerId)?.team === "monsters",
  );

  const boardDice = useMemo<BoardDiceState>(
    () => ({
      key: view.batch?.id ?? "",
      throws: view.throws,
      monster: monsterThrow,
      fading: view.fading,
    }),
    [view.batch?.id, view.throws, monsterThrow, view.fading],
  );

  return {
    view,
    displayCombat,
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
    rememberRect,
    refreshZone,
  };
}
