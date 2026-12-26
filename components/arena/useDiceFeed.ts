"use client";

import { useEffect, useRef, useState } from "react";
import type { AttackFx } from "@/lib/game/attack-fx";
import {
  batchNeedsDamagePause,
  elevationsBeforePlayback,
  initialSeenLog,
  logUsesExplicitSeq,
  playbackSteps,
  positionsBeforePlayback,
  turnPassedSinceDice,
  type DiceBatch,
  type DiceStage,
  type PlaybackStep,
} from "@/lib/game/dice-feed";
import { moveAnimationMs } from "@/lib/game/move-animation";
import type { CombatEvent, CombatState, DieRoll, LastMove, Position } from "@/lib/rules/types";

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
  /** Impactos já revelados do FX atual; estado idempotente sob reexecução React. */
  appliedFxImpactIds: string[];
  hpShown: Record<string, number>;
  positionsShown: Record<string, Position>;
  elevationsShown: Record<string, number>;
  lastMoveShown: LastMove | undefined;
  logSeen: number;
  seqSeen: number;
}

const DICE_READ_MS = 1500;
const DICE_FADE_MS = 300;

const EMPTY: DiceFeedView = {
  batch: null,
  visibleStages: [],
  throws: [],
  fading: false,
  playing: false,
  fx: [],
  appliedFxImpactIds: [],
  hpShown: {},
  positionsShown: {},
  elevationsShown: {},
  lastMoveShown: undefined,
  logSeen: 0,
  seqSeen: -1,
};

function openingView(combat: CombatState, skipInitialPlayback: boolean): DiceFeedView {
  const seen = skipInitialPlayback ? combat.log.length : initialSeenLog(combat);
  const seqSeen = maxSeqInLog(combat.log, seen);
  const fresh = combat.log.slice(seen);
  const steps = playbackSteps(fresh, combat.combatants);
  if (steps.length === 0) {
    return {
      ...EMPTY,
      logSeen: combat.log.length,
      seqSeen: maxSeqInLog(combat.log),
    };
  }
  return {
    ...EMPTY,
    playing: true,
    positionsShown: positionsBeforePlayback(combat.combatants, fresh),
    elevationsShown: elevationsBeforePlayback(combat.combatants, fresh),
    logSeen: seen,
    seqSeen,
  };
}

function playDiceSound(muted: boolean) {
  if (muted) return;
  const audio = new Audio("/dice-roll.mp3");
  audio.volume = 0.6;
  void audio.play().catch(() => {});
}

function isDamageStage(stage: DiceStage): boolean {
  return stage.kind === "damage" || stage.kind === "sneak";
}

function throwsFrom(stages: DiceStage[]): TrayThrow[] {
  return stages.flatMap((stage) =>
    stage.dice.map((die: DieRoll) => ({ sides: die.sides, value: die.value, kind: stage.kind })),
  );
}

function eventSeq(event: CombatEvent, index: number): number {
  return event.seq ?? index;
}

function maxSeqInLog(log: CombatEvent[], upTo = log.length): number {
  let max = -1;
  const limit = Math.min(upTo, log.length);
  for (let i = 0; i < limit; i++) {
    const seq = eventSeq(log[i]!, i);
    if (seq > max) max = seq;
  }
  return max;
}

/** `autoDismiss` clears the dice after the reading time instead of waiting for the turn to pass. */
export function useDiceFeed(
  combat: CombatState,
  muted: boolean,
  autoDismiss = false,
  skipInitialPlayback = false,
  resetEpoch = 0,
) {
  const [view, setView] = useState<DiceFeedView>(() => openingView(combat, skipInitialPlayback));
  const initialSeen = skipInitialPlayback ? combat.log.length : initialSeenLog(combat);
  const seenLog = useRef(initialSeen);
  const seenSeq = useRef(maxSeqInLog(combat.log, initialSeen));
  const lastResetEpoch = useRef(resetEpoch);
  const queue = useRef<PlaybackStep[]>([]);
  const positionsShownRef = useRef<Record<string, Position>>(
    openingView(combat, skipInitialPlayback).positionsShown,
  );
  const elevationsShownRef = useRef<Record<string, number>>(
    openingView(combat, skipInitialPlayback).elevationsShown,
  );
  const playing = useRef(false);
  const generation = useRef(0);
  const ownerId = useRef<string | undefined>(undefined);
  const timers = useRef<number[]>([]);
  const settledWait = useRef<(() => void) | null>(null);
  const waiters = useRef<Array<() => void>>([]);
  const mutedRef = useRef(muted);
  const abortRef = useRef<() => void>(() => {});
  const latestLogLength = useRef(combat.log.length);
  const latestMaxSeq = useRef(maxSeqInLog(combat.log));
  const settledAt = useRef(0);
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

  const abortPlayback = (seen = 0, seq = -1) => {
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
    seenLog.current = seen;
    seenSeq.current = seq;
    ownerId.current = undefined;
    lastHp.current = {};
    hpShownRef.current = {};
    positionsShownRef.current = {};
    elevationsShownRef.current = {};
    setView({ ...EMPTY, logSeen: seen, seqSeen: seq });
  };

  useEffect(() => {
    latestLogLength.current = combat.log.length;
    latestMaxSeq.current = maxSeqInLog(combat.log);
    abortRef.current = () =>
      abortPlayback(
        skipInitialPlayback ? latestLogLength.current : 0,
        skipInitialPlayback ? latestMaxSeq.current : -1,
      );
  });

  const notifySettled = () => {
    const resolve = settledWait.current;
    settledWait.current = null;
    resolve?.();
  };

  const playBatch = async (batch: DiceBatch, hasMore: boolean, token: number) => {
    const attack = batch.stages.filter((stage) => stage.kind === "attack" || stage.kind === "confirm");
    const rest = batch.stages.filter((stage) => stage.kind !== "attack" && stage.kind !== "confirm");
    const pushFx = (current: DiceFeedView) => (batch.fx ? [...current.fx, batch.fx] : current.fx);

    if (attack.length > 0) {
      const firstAttack = attack[0]!;
      const hasConfirm = attack.length > 1;
      const hasDamage = batchNeedsDamagePause(batch) && rest.length > 0;
      const attackThrows = throwsFrom([firstAttack]);

      if (attackThrows.length > 0) {
        playDiceSound(mutedRef.current);
        setView((current) => ({
          ...current,
          batch,
          visibleStages: [],
          throws: attackThrows,
          fading: false,
          playing: true,
        }));
        await waitSettled();
        if (token !== generation.current) return;
      }

      const revealedAttack: DiceStage =
        hasConfirm && firstAttack.outcome === "crit"
          ? { ...firstAttack, outcome: "hit" }
          : firstAttack;
      setView((current) => ({
        ...current,
        batch,
        visibleStages: [revealedAttack],
        throws: attackThrows,
        fading: false,
        playing: true,
        fx: !hasConfirm && !hasDamage ? pushFx(current) : current.fx,
      }));

      if (hasConfirm) {
        const confirmThrows = throwsFrom(attack);
        if (confirmThrows.length > attackThrows.length) {
          playDiceSound(mutedRef.current);
          setView((current) => ({
            ...current,
            throws: confirmThrows,
          }));
          await waitSettled();
          if (token !== generation.current) return;
        }
        setView((current) => ({
          ...current,
          visibleStages: attack,
          fx: !hasDamage ? pushFx(current) : current.fx,
        }));
      }

      if (hasDamage) {
        await wait(350);
        if (token !== generation.current) return;
        const allThrows = throwsFrom([...attack, ...rest]);
        if (allThrows.length > throwsFrom(attack).length) {
          playDiceSound(mutedRef.current);
          setView((current) => ({
            ...current,
            throws: allThrows,
          }));
          await waitSettled();
          if (token !== generation.current) return;
        }
        setView((current) => ({
          ...current,
          visibleStages: [...attack, ...rest],
          fx: pushFx(current),
        }));
      }
    } else if (rest.length > 0) {
      const lead = rest.filter((stage) => !isDamageStage(stage));
      const damage = rest.filter(isDamageStage);

      if (lead.length > 0 && damage.length > 0) {
        const leadThrows = throwsFrom(lead);
        if (leadThrows.length > 0) {
          playDiceSound(mutedRef.current);
          setView((current) => ({
            ...current,
            batch,
            visibleStages: [],
            throws: leadThrows,
            fading: false,
            playing: true,
          }));
          await waitSettled();
          if (token !== generation.current) return;
        }
        setView((current) => ({
          ...current,
          batch,
          visibleStages: lead,
          throws: leadThrows,
          fading: false,
          playing: true,
        }));

        await wait(350);
        if (token !== generation.current) return;
        const allThrows = throwsFrom(rest);
        if (allThrows.length > leadThrows.length) {
          playDiceSound(mutedRef.current);
          setView((current) => ({
            ...current,
            throws: allThrows,
          }));
          await waitSettled();
          if (token !== generation.current) return;
        }
        setView((current) => ({
          ...current,
          visibleStages: rest,
          fx: pushFx(current),
        }));
      } else {
        const restThrows = throwsFrom(rest);
        if (restThrows.length > 0) {
          playDiceSound(mutedRef.current);
          setView((current) => ({
            ...current,
            batch,
            visibleStages: [],
            throws: restThrows,
            fading: false,
            playing: true,
          }));
          await waitSettled();
          if (token !== generation.current) return;
        }
        setView((current) => ({
          ...current,
          batch,
          visibleStages: rest,
          throws: restThrows,
          fading: false,
          playing: true,
          fx: pushFx(current),
        }));
      }
    } else if (batch.fx) {
      setView((current) => ({ ...current, fx: pushFx(current) }));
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
      const step = queue.current[0]!;
      const actorId = step.kind === "move" ? step.actorId : step.batch.actorId;
      if (actorId && actorId !== ownerId.current) {
        setView((current) => ({ ...current, fading: true, throws: current.throws, playing: true }));
        await wait(300);
        if (token !== generation.current) return;
        ownerId.current = actorId;
        setView((current) => ({
          ...current,
          ownerId: actorId,
          batch: null,
          visibleStages: [],
          throws: [],
          fading: false,
        }));
      } else if (actorId) {
        ownerId.current = actorId;
      }

      queue.current.shift();
      if (step.kind === "move") {
        const destination = step.path[step.path.length - 1]!;
        positionsShownRef.current = {
          ...positionsShownRef.current,
          [step.actorId]: destination,
        };
        if (step.flightPath && step.flightPath.length > 0) {
          elevationsShownRef.current = {
            ...elevationsShownRef.current,
            [step.actorId]: step.flightPath[step.flightPath.length - 1]!.elevationFeet,
          };
        }
        setView((current) => ({
          ...current,
          playing: true,
          positionsShown: positionsShownRef.current,
          elevationsShown: elevationsShownRef.current,
          lastMoveShown: {
            actorId: step.actorId,
            path: step.path,
            ...(step.flightPath ? { flightPath: step.flightPath } : {}),
            tag: step.tag,
          },
        }));
        await wait(moveAnimationMs(step.flightPath ?? step.path, step.tag));
        if (token !== generation.current) return;
        continue;
      }
      const hasMore = queue.current.length > 0;
      await playBatch(step.batch, hasMore, token);
      if (token !== generation.current) return;
    }

    playing.current = false;
    settledAt.current = Date.now();
    positionsShownRef.current = {};
    elevationsShownRef.current = {};
    setView((current) => {
      const hpShown = current.fx.length === 0 ? {} : hpShownRef.current;
      hpShownRef.current = hpShown;
      return {
        ...current,
        playing: false,
        fading: false,
        hpShown,
        positionsShown: {},
        elevationsShown: {},
        lastMoveShown: undefined,
      };
    });
  };

  useEffect(() => {
    if (resetEpoch !== lastResetEpoch.current) {
      lastResetEpoch.current = resetEpoch;
      abortPlayback(combat.log.length, maxSeqInLog(combat.log));
      for (const combatant of combat.combatants) lastHp.current[combatant.id] = combatant.hp;
      return;
    }

    const usesSeq = logUsesExplicitSeq(combat.log);
    let fresh: CombatEvent[];

    if (usesSeq) {
      // Log filtrado por Fog of War: eventos ocultos podem sumir e reaparecer ao acender/apagar tocha.
      // Nunca reprocessamos eventos com seq <= seenSeq.current!
      fresh = combat.log.filter((event, index) => eventSeq(event, index) > seenSeq.current);
      if (fresh.length === 0) {
        seenLog.current = combat.log.length;
        for (const combatant of combat.combatants) lastHp.current[combatant.id] = combatant.hp;
        setView((current) =>
          current.logSeen === combat.log.length && current.seqSeen === seenSeq.current
            ? current
            : { ...current, logSeen: combat.log.length, seqSeen: seenSeq.current },
        );
        return;
      }
      seenSeq.current = Math.max(seenSeq.current, maxSeqInLog(combat.log));
      seenLog.current = combat.log.length;
    } else {
      if (combat.log.length < seenLog.current) {
        abortPlayback(
          skipInitialPlayback ? combat.log.length : 0,
          skipInitialPlayback ? maxSeqInLog(combat.log) : -1,
        );
      }
      if (combat.log.length <= seenLog.current) {
        seenLog.current = combat.log.length;
        seenSeq.current = Math.max(seenSeq.current, maxSeqInLog(combat.log));
        for (const combatant of combat.combatants) lastHp.current[combatant.id] = combatant.hp;
        setView((current) =>
          current.logSeen === combat.log.length && current.seqSeen === seenSeq.current
            ? current
            : { ...current, logSeen: combat.log.length, seqSeen: seenSeq.current },
        );
        return;
      }
      fresh = combat.log.slice(seenLog.current);
      seenLog.current = combat.log.length;
      seenSeq.current = Math.max(seenSeq.current, maxSeqInLog(combat.log));
    }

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
    const steps = playbackSteps(fresh, combat.combatants);
    if (steps.length === 0) {
      const releaseHp = heldChanged && !playing.current && queue.current.length === 0;
      if (releaseHp) hpShownRef.current = {};
      setView((current) => {
        const hpShown = releaseHp ? {} : current.hpShown;
        if (
          current.logSeen === combat.log.length &&
          current.seqSeen === seenSeq.current &&
          hpShown === current.hpShown
        ) {
          return current;
        }
        return { ...current, hpShown, logSeen: combat.log.length, seqSeen: seenSeq.current };
      });
      return;
    }
    const heldPositions = { ...positionsShownRef.current };
    for (const [id, position] of Object.entries(
      positionsBeforePlayback(combat.combatants, fresh),
    )) {
      if (heldPositions[id] === undefined) heldPositions[id] = position;
    }
    const heldElevations = { ...elevationsShownRef.current };
    for (const [id, elev] of Object.entries(
      elevationsBeforePlayback(combat.combatants, fresh),
    )) {
      if (heldElevations[id] === undefined) heldElevations[id] = elev;
    }
    positionsShownRef.current = heldPositions;
    elevationsShownRef.current = heldElevations;
    setView((current) => ({
      ...current,
      playing: true,
      positionsShown: heldPositions,
      elevationsShown: heldElevations,
      logSeen: combat.log.length,
      seqSeen: seenSeq.current,
    }));
    queue.current.push(...steps);
    void pump();
    // pump reads the latest queue through refs; listing it would restart playback every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combat.log, combat.combatants, resetEpoch]);

  const dismiss = autoDismiss || turnPassedSinceDice(combat.log);
  const { batch, playing: viewPlaying } = view;
  useEffect(() => {
    if (!dismiss || viewPlaying || !batch) return;
    const delay = Math.max(0, DICE_READ_MS - (Date.now() - settledAt.current));
    const timer = window.setTimeout(() => {
      setView((current) => (current.batch === batch ? { ...current, fading: true } : current));
      // Not cancelled with the effect: a move that starts mid-fade must not bring the old dice back.
      timers.current.push(
        window.setTimeout(() => {
          setView((current) =>
            current.batch === batch
              ? { ...current, batch: null, visibleStages: [], throws: [], fading: false }
              : current,
          );
        }, DICE_FADE_MS),
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [dismiss, viewPlaying, batch]);

  useEffect(() => () => abortRef.current(), []);

  const applyFxImpact = (impact: { targetId: string; damage?: number; nonlethal?: boolean }) =>
    setView((current) => {
      if (current.fx.length === 0) return current;
      if (current.appliedFxImpactIds.includes(impact.targetId)) return current;
      const appliedFxImpactIds = [...current.appliedFxImpactIds, impact.targetId];
      if (
        impact.damage === undefined ||
        impact.nonlethal ||
        current.hpShown[impact.targetId] === undefined
      ) {
        return { ...current, appliedFxImpactIds };
      }
      const hpShown = {
        ...current.hpShown,
        [impact.targetId]: current.hpShown[impact.targetId]! - impact.damage,
      };
      hpShownRef.current = hpShown;
      return { ...current, hpShown, appliedFxImpactIds };
    });

  const consumeFx = () =>
    setView((current) => {
      const fx = current.fx[0];
      const nextFx = current.fx.slice(1);
      let hpShown = { ...current.hpShown };
      if (fx?.whirlwind) {
        for (const impact of fx.whirlwind.impacts) {
          if (current.appliedFxImpactIds.includes(impact.targetId)) continue;
          if (impact.damage !== undefined && !impact.nonlethal && hpShown[impact.targetId] !== undefined) {
            hpShown[impact.targetId] = hpShown[impact.targetId]! - impact.damage;
          }
        }
      } else if (fx?.damage !== undefined && !fx.nonlethal && hpShown[fx.targetId] !== undefined) {
        hpShown[fx.targetId] = hpShown[fx.targetId]! - fx.damage;
      }
      // A cura é revelada quando o FX termina, assim como o dano. Não esperar
      // que a fila inteira (inclusive ataques de oportunidade) termine.
      if (fx?.healed !== undefined && hpShown[fx.targetId] !== undefined) {
        const maxHp = combat?.combatants.find((unit) => unit.id === fx.targetId)?.maxHp;
        hpShown[fx.targetId] = Math.min(maxHp ?? Infinity, hpShown[fx.targetId]! + fx.healed);
      }
      if (!playing.current && nextFx.length === 0) hpShown = {};
      hpShownRef.current = hpShown;
      return { ...current, fx: nextFx, hpShown, appliedFxImpactIds: [] };
    });

  return { view, notifySettled, consumeFx, applyFxImpact };
}
