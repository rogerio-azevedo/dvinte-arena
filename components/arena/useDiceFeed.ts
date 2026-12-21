"use client";

import { useEffect, useRef, useState } from "react";
import type { AttackFx } from "@/lib/game/attack-fx";
import {
  batchNeedsDamagePause,
  initialSeenLog,
  segmentByTurn,
  type DiceBatch,
  type DiceStage,
  type TurnSegment,
} from "@/lib/game/dice-feed";
import type { CombatState, DieRoll } from "@/lib/rules/types";

export interface TrayThrow {
  sides: number;
  value: number;
  kind: DiceStage["kind"];
}

export interface DiceFeedView {
  ownerId?: string;
  batch: DiceBatch | null;
  visibleStages: DiceStage[];
  throws: TrayThrow[];
  fading: boolean;
  playing: boolean;
  fx: AttackFx[];
  hpShown: Record<string, number>;
}

const EMPTY: DiceFeedView = {
  batch: null,
  visibleStages: [],
  throws: [],
  fading: false,
  playing: false,
  fx: [],
  hpShown: {},
};

function playDiceSound(muted: boolean) {
  if (muted) return;
  const audio = new Audio("/dice-roll.mp3");
  audio.volume = 0.6;
  void audio.play().catch(() => {});
}

function throwsFrom(stages: DiceStage[]): TrayThrow[] {
  return stages.flatMap((stage) =>
    stage.dice.map((die: DieRoll) => ({ sides: die.sides, value: die.value, kind: stage.kind })),
  );
}

export function useDiceFeed(combat: CombatState, muted: boolean) {
  const [view, setView] = useState<DiceFeedView>(EMPTY);
  const seenLog = useRef(initialSeenLog(combat));
  const queue = useRef<TurnSegment[]>([]);
  const playing = useRef(false);
  const generation = useRef(0);
  const ownerId = useRef<string | undefined>(undefined);
  const timers = useRef<number[]>([]);
  const settledWait = useRef<(() => void) | null>(null);
  const waiters = useRef<Array<() => void>>([]);
  const mutedRef = useRef(muted);
  const abortRef = useRef<() => void>(() => {});
  const lastHp = useRef<Record<string, number>>({});
  const hpShownRef = useRef<Record<string, number>>({});

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const clearTimers = () => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  };

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      waiters.current.push(resolve);
      const id = window.setTimeout(() => {
        waiters.current = waiters.current.filter((item) => item !== resolve);
        resolve();
      }, ms);
      timers.current.push(id);
    });

  const waitSettled = () =>
    new Promise<void>((resolve) => {
      settledWait.current = resolve;
      const id = window.setTimeout(() => {
        if (settledWait.current === resolve) {
          settledWait.current = null;
          resolve();
        }
      }, 2800);
      timers.current.push(id);
    });

  const abortPlayback = () => {
    clearTimers();
    const pending = settledWait.current;
    settledWait.current = null;
    pending?.();
    const hanging = waiters.current;
    waiters.current = [];
    hanging.forEach((resolve) => resolve());
    playing.current = false;
    generation.current += 1;
    queue.current = [];
    seenLog.current = 0;
    ownerId.current = undefined;
    lastHp.current = {};
    hpShownRef.current = {};
    setView(EMPTY);
  };

  useEffect(() => {
    abortRef.current = abortPlayback;
  });

  const notifySettled = () => {
    const resolve = settledWait.current;
    settledWait.current = null;
    resolve?.();
  };

  const playBatch = async (batch: DiceBatch, hasMore: boolean) => {
    const attack = batch.stages.filter((stage) => stage.kind === "attack" || stage.kind === "confirm");
    const rest = batch.stages.filter((stage) => stage.kind !== "attack" && stage.kind !== "confirm");

    if (attack.length > 0) {
      playDiceSound(mutedRef.current);
      setView((current) => ({
        ...current,
        batch,
        visibleStages: attack.slice(0, 1),
        throws: throwsFrom(attack.slice(0, 1)),
        fading: false,
        playing: true,
      }));
      await waitSettled();
      if (batch.fx) {
        setView((current) => ({ ...current, fx: [...current.fx, batch.fx!] }));
      }
      if (attack.length > 1) {
        playDiceSound(mutedRef.current);
        setView((current) => ({
          ...current,
          visibleStages: attack,
          throws: throwsFrom(attack),
        }));
        await waitSettled();
      }
    } else if (batch.fx) {
      setView((current) => ({ ...current, fx: [...current.fx, batch.fx!] }));
    }

    if (batchNeedsDamagePause(batch) && rest.length > 0) {
      await wait(350);
      playDiceSound(mutedRef.current);
      setView((current) => ({
        ...current,
        visibleStages: [...attack, ...rest],
        throws: throwsFrom([...attack, ...rest]),
      }));
      await waitSettled();
    } else if (attack.length === 0 && rest.length > 0) {
      playDiceSound(mutedRef.current);
      setView((current) => ({
        ...current,
        batch,
        visibleStages: rest,
        throws: throwsFrom(rest),
        fading: false,
        playing: true,
      }));
      await waitSettled();
    }

    if (hasMore) await wait(1500);
  };

  const pump = async () => {
    if (playing.current) return;
    playing.current = true;
    const token = generation.current;
    setView((current) => ({ ...current, playing: true }));

    while (queue.current.length > 0) {
      if (token !== generation.current) return;
      const segment = queue.current[0]!;
      if (segment.actorId && segment.actorId !== ownerId.current) {
        setView((current) => ({ ...current, fading: true, throws: current.throws, playing: true }));
        await wait(300);
        if (token !== generation.current) return;
        ownerId.current = segment.actorId;
        setView((current) => ({
          ...current,
          ownerId: segment.actorId,
          batch: null,
          visibleStages: [],
          throws: [],
          fading: false,
        }));
      } else if (segment.actorId) {
        ownerId.current = segment.actorId;
      }

      queue.current.shift();
      for (let i = 0; i < segment.batches.length; i++) {
        const batch = segment.batches[i]!;
        const hasMore = i < segment.batches.length - 1 || queue.current.length > 0;
        await playBatch(batch, hasMore);
        if (token !== generation.current) return;
      }
    }

    playing.current = false;
    setView((current) => {
      const hpShown = current.fx.length === 0 ? {} : hpShownRef.current;
      hpShownRef.current = hpShown;
      return { ...current, playing: false, fading: false, hpShown };
    });
  };

  useEffect(() => {
    if (combat.log.length < seenLog.current) {
      abortPlayback();
    }
    if (combat.log.length <= seenLog.current) {
      seenLog.current = combat.log.length;
      for (const combatant of combat.combatants) lastHp.current[combatant.id] = combatant.hp;
      return;
    }
    const fresh = combat.log.slice(seenLog.current);
    seenLog.current = combat.log.length;
    const held = { ...hpShownRef.current };
    let heldChanged = false;
    for (const combatant of combat.combatants) {
      const previous = lastHp.current[combatant.id];
      if (previous !== undefined && combatant.hp !== previous) {
        held[combatant.id] = held[combatant.id] ?? previous;
        heldChanged = true;
      }
      lastHp.current[combatant.id] = combatant.hp;
    }
    if (heldChanged) {
      hpShownRef.current = held;
      setView((current) => ({ ...current, hpShown: held }));
    }
    const segments = segmentByTurn(fresh, combat.combatants);
    if (segments.length === 0) {
      if (heldChanged && !playing.current && queue.current.length === 0) {
        hpShownRef.current = {};
        setView((current) => ({ ...current, hpShown: {} }));
      }
      return;
    }
    queue.current.push(...segments);
    void pump();
    // pump reads the latest queue through refs; listing it would restart playback every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combat.log, combat.combatants]);

  useEffect(() => () => abortRef.current(), []);

  const consumeFx = () =>
    setView((current) => {
      const fx = current.fx[0];
      const nextFx = current.fx.slice(1);
      let hpShown = { ...hpShownRef.current };
      if (fx?.damage !== undefined && hpShown[fx.targetId] !== undefined) {
        hpShown[fx.targetId] = hpShown[fx.targetId]! - fx.damage;
      }
      if (!playing.current && nextFx.length === 0) hpShown = {};
      hpShownRef.current = hpShown;
      return { ...current, fx: nextFx, hpShown };
    });

  return { view, notifySettled, consumeFx };
}
