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

test("online entry during round one shows current state immediately, then plays only new events",async()=>{
 vi.useFakeTimers();
 try {
  const past=[miss,turn,miss];
  const {result,rerender}=renderHook(({combat})=>useDiceFeed(combat,true,false,true),{initialProps:{combat:combatWith(past)}});
  expect(result.current.view.logSeen).toBe(3);
  expect(result.current.view.playing).toBe(false);
  expect(result.current.view.throws).toEqual([]);
  expect(result.current.view.fx).toEqual([]);
  const live=[...past,miss];
  rerender({combat:combatWith(live)});
  await pass(350);
  expect(result.current.view.throws).toHaveLength(1);
  await pass(3000);
  expect(result.current.view.playing).toBe(false);
  rerender({combat:combatWith([...live])});
  await pass(4000);
  expect(result.current.view.playing).toBe(false);
  expect(result.current.view.logSeen).toBe(4);
  const next=[...live,turn,miss];
  rerender({combat:combatWith(next)});
  await pass(350);
  expect(result.current.view.playing).toBe(true);
  expect(result.current.view.logSeen).toBe(6);
 } finally {vi.useRealTimers()}
});

test("re-entry after queued action immediately displays current snapshot rather than old dice",async()=>{
 vi.useFakeTimers();
 try {
  const initial=combatWith([miss]);
  const old=renderHook(({combat})=>useDiceFeed(combat,true,false,true),{initialProps:{combat:initial}});
  const later=combatWith([miss,miss,turn,miss]);
  old.rerender({combat:later});
  await pass(350);
  expect(old.result.current.view.playing).toBe(true);
  old.unmount();
  const now=renderHook(()=>useDiceFeed(later,true,false,true));
  await pass(10000);
  expect(now.result.current.view.playing).toBe(false);
  expect(now.result.current.view.logSeen).toBe(4);
  expect(now.result.current.view.throws).toEqual([]);
  expect(now.result.current.view.fx).toEqual([]);
 } finally {vi.useRealTimers()}
});

test("two viewers: present live action in one, jump directly to same authoritative state in returning viewer",async()=>{
 vi.useFakeTimers();
 try {
  const initial=combatWith([miss]);
  const live=renderHook(({combat})=>useDiceFeed(combat,true,false,true),{initialProps:{combat:initial}});
  const away=renderHook(()=>useDiceFeed(initial,true,false,true));
  const fresh=combatWith([miss,turn,miss]);
  live.rerender({combat:fresh});
  away.unmount();
  const returning=renderHook(()=>useDiceFeed(fresh,true,false,true));
  await pass(350);
  expect(live.result.current.view.playing).toBe(true);
  expect(live.result.current.view.throws).toHaveLength(1);
  expect(returning.result.current.view.playing).toBe(false);
  expect(returning.result.current.view.throws).toEqual([]);
  expect(returning.result.current.view.logSeen).toBe(fresh.log.length);
  expect(returning.result.current.view.hpShown).toEqual({});
  expect(returning.result.current.view.positionsShown).toEqual({});
 } finally {vi.useRealTimers()}
});
