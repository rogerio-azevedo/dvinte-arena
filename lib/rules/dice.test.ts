import { describe, expect, test } from "vitest";
import { createRng, parseDice, rollDice, rollDie } from "./dice";

describe("createRng", () => {
  test("same seed produces the same sequence", () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });

  test("different seeds diverge", () => {
    const a = createRng(1);
    const b = createRng(2);
    expect(a.next()).not.toBe(b.next());
  });
});

describe("rollDie", () => {
  test("d20 stays between 1 and 20", () => {
    const rng = createRng(7);
    for (let i = 0; i < 200; i++) {
      const value = rollDie(rng, 20);
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(20);
    }
  });
});

describe("parseDice", () => {
  test("parses 2d6+3", () => {
    expect(parseDice("2d6+3")).toEqual({ count: 2, sides: 6, bonus: 3 });
  });

  test("parses 1d8", () => {
    expect(parseDice("1d8")).toEqual({ count: 1, sides: 8, bonus: 0 });
  });
});

describe("rollDice", () => {
  test("returns deterministic total for a seed", () => {
    const first = rollDice(createRng(99), "2d6+3");
    const second = rollDice(createRng(99), "2d6+3");
    expect(first).toEqual(second);
    expect(first.total).toBe(first.rolls.reduce((sum, n) => sum + n, 0) + 3);
  });
});
