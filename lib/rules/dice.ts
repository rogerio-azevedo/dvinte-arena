import type { DiceExpr } from "./types";

export interface Rng {
  next: () => number;
  state: () => number;
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return {
    next() {
      state += 0x6d2b79f5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    state() {
      return state >>> 0;
    },
  };
}

export function restoreRng(state: number): Rng {
  let current = state >>> 0;
  return {
    next() {
      current += 0x6d2b79f5;
      let t = current;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    state() {
      return current >>> 0;
    },
  };
}

export function rollDie(rng: Rng, sides: number): number {
  return Math.floor(rng.next() * sides) + 1;
}

export function parseDice(expr: string): DiceExpr {
  const match = expr.trim().match(/^(\d+)d(\d+)([+-]\d+)?$/i);
  if (!match) {
    throw new Error(`Expressão de dado inválida: ${expr}`);
  }
  return {
    count: Number(match[1]),
    sides: Number(match[2]),
    bonus: match[3] ? Number(match[3]) : 0,
  };
}

export function rollDice(
  rng: Rng,
  expr: string,
): { rolls: number[]; total: number; expr: string } {
  const parsed = parseDice(expr);
  const rolls: number[] = [];
  for (let i = 0; i < parsed.count; i++) {
    rolls.push(rollDie(rng, parsed.sides));
  }
  const total = rolls.reduce((sum, n) => sum + n, 0) + parsed.bonus;
  return { rolls, total, expr };
}

export function rollD20(rng: Rng): number {
  return rollDie(rng, 20);
}
