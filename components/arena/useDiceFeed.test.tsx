/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatEvent, CombatState, Combatant } from "@/lib/rules/types";
import { useDiceFeed } from "./useDiceFeed";

function unit(id: string, team: Combatant["team"]): Combatant {
  return makeCombatant({
    id,
    name: id,
    team,
    position: { x: 0, y: 0 },
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: 10,
    bab: 1,
    attacks: [],
  });
}

const combatants = [unit("pc", "party"), unit("orc", "monsters")];
const miss: CombatEvent = {
  type: "miss",
  actorId: "pc",
  targetId: "orc",
  dice: [{ sides: 20, value: 3 }],
  total: 5,
  dc: 13,
  message: "",
};
const turn: CombatEvent = { type: "turn", actorId: "orc", message: "" };

function combatWith(log: CombatEvent[]): CombatState {
  return { round: 1, log, combatants } as unknown as CombatState;
}

const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("useDiceFeed", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("os dados ficam na mesa durante a vez e somem quando ela passa", async () => {
    const { result, rerender } = renderHook(({ combat }) => useDiceFeed(combat, true), {
      initialProps: { combat: combatWith([miss]) },
    });
    await pass(10_000);
    expect(result.current.view.playing).toBe(false);
    expect(result.current.view.throws).toHaveLength(1);

    rerender({ combat: combatWith([miss, turn]) });
    await pass(400);
    expect(result.current.view.throws).toHaveLength(0);
    expect(result.current.view.batch).toBeNull();
    expect(result.current.view.fading).toBe(false);
  });

  test("no celular os dados somem depois da leitura, mesmo sem passar a vez", async () => {
    const { result } = renderHook(() => useDiceFeed(combatWith([miss]), true, true));
    await pass(3_400);
    expect(result.current.view.playing).toBe(false);
    expect(result.current.view.throws).toHaveLength(1);
    await pass(2_000);
    expect(result.current.view.throws).toHaveLength(0);
    expect(result.current.view.batch).toBeNull();
  });

  test("dá tempo de ler quando a vez passa junto com a rolagem", async () => {
    const { result } = renderHook(() => useDiceFeed(combatWith([miss, turn]), true));
    await pass(3_400);
    expect(result.current.view.playing).toBe(false);
    expect(result.current.view.throws).toHaveLength(1);
    await pass(2_000);
    expect(result.current.view.throws).toHaveLength(0);
  });
});
