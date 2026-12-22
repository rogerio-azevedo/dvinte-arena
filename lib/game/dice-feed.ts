import type { CombatEvent, CombatState, Combatant, DieRoll, Position, RollModifier } from "@/lib/rules/types";
import { buildAttackFx, type AttackFx } from "./attack-fx";

export type DiceStageKind = "attack" | "confirm" | "damage" | "sneak" | "heal" | "skill";
export type DiceOutcome = "hit" | "miss" | "crit" | "success" | "fail";

export interface DiceStage {
  kind: DiceStageKind;
  dice: DieRoll[];
  bonus: number;
  total: number;
  dc?: number;
  outcome?: DiceOutcome;
  label: string;
  modifiers?: RollModifier[];
  cover?: number;
  attackKind?: CombatEvent["attackKind"];
}

export interface DiceBatch {
  id: string;
  actorId?: string;
  targetId?: string;
  actorName: string;
  targetName: string;
  stages: DiceStage[];
  fx: AttackFx | null;
}

export interface TurnSegment {
  actorId?: string;
  batches: DiceBatch[];
}

export type PlaybackStep =
  | { kind: "move"; actorId: string; path: Position[]; tag?: string }
  | { kind: "batch"; batch: DiceBatch };

function nameOf(combatants: Combatant[], id: string | undefined, fallback: string): string {
  if (!id) return fallback;
  return combatants.find((c) => c.id === id)?.name ?? fallback;
}

function sumDice(dice: DieRoll[]): number {
  return dice.reduce((sum, die) => sum + die.value, 0);
}

function formatDice(dice: DieRoll[]): string {
  if (dice.length === 0) return "";
  const sides = dice[0]!.sides;
  const same = dice.every((die) => die.sides === sides);
  if (!same) return dice.map((die) => `d${die.sides} ${die.value}`).join(" + ");
  const values = dice.map((die) => die.value).join(", ");
  return `${dice.length}d${sides} (${values})`;
}

export function stageSummary(stage: DiceStage): string {
  const rolled = formatDice(stage.dice);
  const bonus =
    stage.bonus === 0 ? "" : stage.bonus > 0 ? ` + ${stage.bonus}` : ` − ${Math.abs(stage.bonus)}`;
  const vsLabel = stage.kind === "skill" ? "CD" : "CA";
  const vs = stage.dc !== undefined ? ` vs ${vsLabel} ${stage.dc}` : "";
  return `${rolled}${bonus} = ${stage.total}${vs}`.trim();
}

function attackLabel(actor: string, target: string): string {
  return `${actor} ataca ${target}`;
}

function isSpellFx(fx: AttackFx): boolean {
  return Boolean(fx.support || fx.attackKind === "touch" || fx.attackKind === "ranged-touch");
}

export function segmentByTurn(events: CombatEvent[], combatants: Combatant[]): TurnSegment[] {
  const segments: TurnSegment[] = [];
  let current: TurnSegment = { batches: [] };
  let open: DiceBatch | null = null;
  let batchIndex = 0;
  let lastCaster: string | undefined;
  let gesturedThisCast = false;
  let sleepNoted = false;

  const present = (fx: AttackFx): AttackFx => {
    if (!isSpellFx(fx)) {
      gesturedThisCast = false;
      return fx;
    }
    if (gesturedThisCast) return { ...fx, gesture: false };
    gesturedThisCast = true;
    return fx;
  };

  const flushBatch = () => {
    if (!open) return;
    if (!open.fx) {
      const attack = open.stages.find((stage) => stage.kind === "attack");
      if (attack?.outcome === "miss" && open.actorId && open.targetId) {
        open.fx =
          buildAttackFx(
            [
              {
                type: "miss",
                actorId: open.actorId,
                targetId: open.targetId,
                attackKind: attack.attackKind,
                dice: attack.dice,
                message: "",
              },
            ],
            combatants,
          )[0] ?? null;
      }
    }
    if (open.fx) open.fx = present(open.fx);
    if (open.stages.length > 0 || open.fx) current.batches.push(open);
    open = null;
  };

  const flushSegment = () => {
    flushBatch();
    if (current.batches.length > 0 || current.actorId) segments.push(current);
  };

  const startBatch = (event: CombatEvent): DiceBatch => {
    flushBatch();
    batchIndex += 1;
    open = {
      id: `batch-${batchIndex}`,
      actorId: event.actorId,
      targetId: event.targetId,
      actorName: nameOf(combatants, event.actorId, "Alguém"),
      targetName: nameOf(combatants, event.targetId, "alvo"),
      stages: [],
      fx: null,
    };
    return open;
  };

  for (let index = 0; index < events.length; index++) {
    const event = events[index]!;
    if (event.type === "initiative") continue;

    if (event.type === "turn") {
      flushSegment();
      current = { actorId: event.actorId, batches: [] };
      gesturedThisCast = false;
      sleepNoted = false;
      continue;
    }

    if (event.type === "cast") {
      lastCaster = event.actorId ?? lastCaster;
      gesturedThisCast = false;
      sleepNoted = false;
      continue;
    }

    if (event.type === "buff" || event.type === "sleep") {
      if (event.type === "sleep" && sleepNoted) continue;
      if (event.type === "sleep") sleepNoted = true;
      const actorId = event.actorId ?? lastCaster;
      const batch = startBatch({ ...event, actorId });
      batch.fx = {
        actorId,
        targetId: event.targetId ?? actorId ?? "",
        outcome: "hit",
        killed: false,
        support: true,
        attackKind: "touch",
      };
      flushBatch();
      continue;
    }

    if ((event.type === "climb" || event.type === "climb-fail") && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      batch.stages.push({
        kind: "skill",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        dc: event.dc,
        outcome: event.type === "climb" ? "success" : "fail",
        label: `${batch.actorName} · Escalar`,
        modifiers: event.modifiers,
      });
      const next = events[index + 1];
      if (next?.type !== "fall") flushBatch();
      continue;
    }

    if (event.type === "fall" && event.dice && event.dice.length > 0) {
      if (!open) startBatch(event);
      open!.stages.push({
        kind: "damage",
        dice: event.dice,
        bonus: 0,
        total: event.total ?? sumDice(event.dice),
        label: "Dano de queda",
      });
      flushBatch();
      continue;
    }

    if ((event.type === "hit" || event.type === "miss") && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      batch.stages.push({
        kind: "attack",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        dc: event.dc,
        outcome: event.type,
        label: attackLabel(batch.actorName, batch.targetName),
        modifiers: event.modifiers,
        cover: event.cover,
        attackKind: event.attackKind,
      });
      if (event.type === "miss") flushBatch();
      continue;
    }

    if (event.type === "crit" && event.dice && event.dice.length > 0) {
      if (!open) startBatch(event);
      open!.stages[0]!.outcome = "crit";
      open!.stages.push({
        kind: "confirm",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        dc: event.dc,
        outcome: "crit",
        label: "Confirmação de crítico",
      });
      continue;
    }

    if (event.type === "sneak" && event.dice && event.dice.length > 0) {
      if (!open) startBatch(event);
      open!.stages.push({
        kind: "sneak",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice),
        label: "Ataque furtivo",
      });
      continue;
    }

    if ((event.type === "damage" || event.type === "constrict") && event.dice && event.dice.length > 0) {
      if (!open) startBatch(event);
      const sneak = open!.stages.find((stage) => stage.kind === "sneak");
      const sneakTotal = event.type === "constrict" ? 0 : (sneak?.total ?? 0);
      const total = (event.total ?? 0) - sneakTotal;
      open!.stages.push({
        kind: "damage",
        dice: event.dice,
        bonus: (event.bonus ?? 0) - sneakTotal,
        total,
        label: event.type === "constrict" ? "Constrição" : "Dano",
      });
      const fxEvents: CombatEvent[] = [];
      const attack = open!.stages.find((stage) => stage.kind === "attack");
      if (attack) {
        fxEvents.push({
          type: attack.outcome === "miss" ? "miss" : "hit",
          actorId: open!.actorId,
          targetId: open!.targetId,
          attackKind: attack.attackKind,
          dice: attack.dice,
          message: "",
        });
        if (attack.outcome === "crit") {
          fxEvents.push({ type: "crit", actorId: open!.actorId, targetId: open!.targetId, message: "" });
        }
      }
      fxEvents.push({
        type: "damage",
        actorId: open!.actorId,
        targetId: open!.targetId,
        attackKind: event.attackKind ?? attack?.attackKind,
        total: event.total,
        message: "",
      });
      const next = events[index + 1];
      if (next?.type === "down" && next.targetId === open!.targetId) {
        fxEvents.push(next);
      }
      open!.fx = buildAttackFx(fxEvents, combatants)[0] ?? null;
      flushBatch();
      continue;
    }

    if (event.type === "heal" && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      batch.stages.push({
        kind: "heal",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        label: `${batch.actorName} cura ${batch.targetName}`,
      });
      const actorId = event.actorId ?? lastCaster;
      batch.fx = {
        actorId,
        targetId: event.targetId ?? actorId ?? "",
        outcome: "hit",
        killed: false,
        support: true,
        healed: event.total,
        attackKind: "touch",
      };
      flushBatch();
    }
  }

  flushSegment();
  return segments.filter((segment) => segment.batches.length > 0 || Boolean(segment.actorId));
}

export function playbackSteps(events: CombatEvent[], combatants: Combatant[]): PlaybackStep[] {
  const steps: PlaybackStep[] = [];
  let chunk: CombatEvent[] = [];
  const flush = () => {
    if (chunk.length === 0) return;
    for (const segment of segmentByTurn(chunk, combatants)) {
      for (const batch of segment.batches) steps.push({ kind: "batch", batch });
    }
    chunk = [];
  };
  for (const event of events) {
    if (event.type === "move" && event.actorId && event.path && event.path.length > 1) {
      flush();
      steps.push({ kind: "move", actorId: event.actorId, path: event.path, tag: event.tag });
      continue;
    }
    if ((event.type === "climb" || event.type === "climb-fail") && event.actorId && event.path && event.path.length > 1) {
      // Primeiro rola o d20 de Escalar (e eventual queda); só depois anima a subida/descida no 3D.
      chunk.push(event);
      flush();
      steps.push({ kind: "move", actorId: event.actorId, path: event.path, tag: event.tag ?? "climb" });
      continue;
    }
    chunk.push(event);
  }
  flush();
  return steps;
}

export function positionsBeforePlayback(
  _combatants: Combatant[],
  events: CombatEvent[],
): Record<string, Position> {
  const held: Record<string, Position> = {};
  const seen = new Set<string>();
  for (const event of events) {
    if (
      (event.type !== "move" && event.type !== "climb" && event.type !== "climb-fail") ||
      !event.actorId ||
      !event.path ||
      event.path.length < 2
    ) {
      continue;
    }
    if (seen.has(event.actorId)) continue;
    seen.add(event.actorId);
    held[event.actorId] = { ...event.path[0]! };
  }
  return held;
}

export function initialSeenLog(combat: Pick<CombatState, "round" | "log">): number {
  return combat.round <= 1 ? 0 : combat.log.length;
}

export function turnPassedSinceDice(log: CombatEvent[]): boolean {
  for (let index = log.length - 1; index >= 0; index--) {
    const event = log[index]!;
    if (event.type === "turn") return true;
    if (event.dice && event.dice.length > 0) return false;
  }
  return false;
}

export function batchNeedsDamagePause(batch: DiceBatch): boolean {
  const attack = batch.stages.find((stage) => stage.kind === "attack");
  if (!attack) return false;
  if (attack.outcome === "miss") return false;
  return batch.stages.some((stage) => stage.kind === "damage" || stage.kind === "sneak" || stage.kind === "confirm");
}
