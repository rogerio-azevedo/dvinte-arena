"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMyDiceStyle } from "@/lib/client/dice-style";
import type { BoardDiceState } from "@/lib/dice3d/board-dice";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import type { DiceBatch, DiceStage } from "@/lib/game/dice-feed";
import { eventToDiceBatch } from "@/lib/game/gm-campaign/event-dice";
import type { GmEventEntry } from "@/lib/game/gm-campaign/types";

const SETTLE_FALLBACK_MS = 2200;
const HOLD_CARD_MS = 2400;
const THEATER_HOLD_MS = 3200;
const FADE_MS = 340;

function playDiceSound(muted: boolean) {
  if (muted || typeof Audio === "undefined") return;
  const audio = new Audio("/dice-roll.mp3");
  audio.volume = 0.6;
  void audio.play().catch(() => {});
}

export interface SceneDiceView {
  batch: DiceBatch | null;
  visibleStages: DiceStage[];
  fading: boolean;
  playing: boolean;
}

/**
 * Apresentador de dados 3D + DiceResultCard para eventos fora de combate
 * (Cena 3D, Espaço Livre / Teatro da Mente, armadilhas, percepção, arbitragem
 * manual e rolagens secretas exclusivas do Mestre durante ou fora de combate).
 *
 * Regras:
 * - Nunca faz replay de eventos históricos já existentes na carga inicial.
 * - Reseta sem replay quando `presentationEpoch` muda (aba oculta/reconexão/troca de visão).
 * - Deduplica rigorosamente por `event.id` e pula eventos públicos que já foram
 *   espelhados para `combat.log` durante combate ativo (evita animação dupla).
 */
export function useSceneDicePresentation({
  events,
  inCombat,
  has3dBoard,
  muted,
  presentationEpoch,
  you = null,
  diceStylesByUserId,
  heroOwnerByHeroId,
  gmUserId = null,
}: {
  events: readonly GmEventEntry[];
  inCombat: boolean;
  has3dBoard: boolean;
  muted: boolean;
  presentationEpoch: number;
  you?: string | null;
  diceStylesByUserId?: Record<string, DiceCustomization | null | undefined>;
  heroOwnerByHeroId?: Record<string, string>;
  gmUserId?: string | null;
}) {
  const { style: myDiceStyle } = useMyDiceStyle();
  const seenIdsRef = useRef<Set<string> | null>(null);
  const lastEpochRef = useRef(presentationEpoch);
  const queueRef = useRef<DiceBatch[]>([]);
  const timersRef = useRef<number[]>([]);
  const activeBatchRef = useRef<DiceBatch | null>(null);
  const settledRef = useRef(false);
  const mutedRef = useRef(muted);
  const has3dRef = useRef(has3dBoard);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    has3dRef.current = has3dBoard;
  }, [has3dBoard]);

  const [activeBatch, setActiveBatch] = useState<DiceBatch | null>(null);
  const [stageRevealed, setStageRevealed] = useState(false);
  const [fading, setFading] = useState(false);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const advanceQueueRef = useRef<() => void>(() => {});

  const revealAndFinish = useCallback(
    (batch: DiceBatch) => {
      if (activeBatchRef.current?.id !== batch.id || settledRef.current) return;
      settledRef.current = true;
      clearTimers();
      setStageRevealed(true);
      const holdMs = has3dRef.current ? HOLD_CARD_MS : THEATER_HOLD_MS;
      const tFade = window.setTimeout(() => {
        if (activeBatchRef.current?.id !== batch.id) return;
        setFading(true);
        const tDone = window.setTimeout(() => {
          if (activeBatchRef.current?.id !== batch.id) return;
          activeBatchRef.current = null;
          setActiveBatch(null);
          setStageRevealed(false);
          setFading(false);
          advanceQueueRef.current();
        }, FADE_MS);
        timersRef.current.push(tDone);
      }, holdMs);
      timersRef.current.push(tFade);
    },
    [clearTimers],
  );

  const startBatch = useCallback(
    (batch: DiceBatch) => {
      clearTimers();
      activeBatchRef.current = batch;
      settledRef.current = false;
      setActiveBatch(batch);
      setFading(false);
      playDiceSound(mutedRef.current);
      if (!has3dRef.current) {
        setStageRevealed(true);
        const tFade = window.setTimeout(() => {
          if (activeBatchRef.current?.id !== batch.id) return;
          setFading(true);
          const tDone = window.setTimeout(() => {
            if (activeBatchRef.current?.id !== batch.id) return;
            activeBatchRef.current = null;
            setActiveBatch(null);
            setStageRevealed(false);
            setFading(false);
            advanceQueueRef.current();
          }, FADE_MS);
          timersRef.current.push(tDone);
        }, THEATER_HOLD_MS);
        timersRef.current.push(tFade);
        return;
      }

      setStageRevealed(false);
      const fallback = window.setTimeout(() => {
        revealAndFinish(batch);
      }, SETTLE_FALLBACK_MS);
      timersRef.current.push(fallback);
    },
    [clearTimers, revealAndFinish],
  );

  useEffect(() => {
    advanceQueueRef.current = () => {
      const next = queueRef.current.shift();
      if (next) startBatch(next);
    };
  }, [startBatch]);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  useEffect(() => {
    if (seenIdsRef.current === null || lastEpochRef.current !== presentationEpoch) {
      lastEpochRef.current = presentationEpoch;
      seenIdsRef.current = new Set(events.map((e) => e.id));
      queueRef.current = [];
      clearTimers();
      activeBatchRef.current = null;
      const resetTimer = window.setTimeout(() => {
        setActiveBatch(null);
        setStageRevealed(false);
        setFading(false);
      }, 0);
      timersRef.current.push(resetTimer);
      return;
    }

    const added: DiceBatch[] = [];
    for (const ev of events) {
      if (seenIdsRef.current.has(ev.id)) continue;
      seenIdsRef.current.add(ev.id);

      if (
        inCombat &&
        ev.visibility === "public" &&
        ev.kind === "check" &&
        ev.payload &&
        typeof ev.payload.check === "object" &&
        ev.payload.check !== null &&
        typeof (ev.payload.check as Record<string, unknown>).rulesVersion === "string"
      ) {
        continue;
      }

      const batch = eventToDiceBatch(ev);
      if (batch) added.push(batch);
    }

    if (added.length === 0) return;

    const trimmed = added.slice(-3);
    queueRef.current.push(...trimmed);
    if (!activeBatchRef.current) {
      const next = queueRef.current.shift();
      if (next) {
        const kickoff = window.setTimeout(() => {
          startBatch(next);
        }, 0);
        timersRef.current.push(kickoff);
      }
    }
  }, [events, inCombat, presentationEpoch, clearTimers, startBatch]);

  const notifySettled = useCallback(() => {
    if (activeBatchRef.current) {
      revealAndFinish(activeBatchRef.current);
    }
  }, [revealAndFinish]);

  const boardDice = useMemo<BoardDiceState | undefined>(() => {
    if (!activeBatch || !has3dBoard) return undefined;
    const stage = activeBatch.stages[0];
    if (!stage || stage.dice.length === 0) return undefined;
    const heroOwnerId = activeBatch.actorId
      ? heroOwnerByHeroId?.[activeBatch.actorId]
      : undefined;
    const rollerUserId = heroOwnerId ?? activeBatch.actorUserId ?? gmUserId ?? undefined;
    const customization = rollerUserId
      ? you && rollerUserId === you
        ? myDiceStyle
        : diceStylesByUserId
          ? (diceStylesByUserId[rollerUserId] ?? null)
          : myDiceStyle
      : myDiceStyle;
    return {
      key: activeBatch.id,
      throws: stage.dice.map((d) => ({
        sides: d.sides,
        value: d.value,
        kind: stage.kind,
      })),
      monster: false,
      fading,
      customization,
    };
  }, [
    activeBatch,
    has3dBoard,
    fading,
    heroOwnerByHeroId,
    gmUserId,
    you,
    myDiceStyle,
    diceStylesByUserId,
  ]);

  const view = useMemo<SceneDiceView>(
    () => ({
      batch: activeBatch,
      visibleStages: activeBatch && stageRevealed ? activeBatch.stages : [],
      fading,
      playing: Boolean(activeBatch),
    }),
    [activeBatch, stageRevealed, fading],
  );

  return {
    view,
    boardDice,
    notifySettled,
  };
}
