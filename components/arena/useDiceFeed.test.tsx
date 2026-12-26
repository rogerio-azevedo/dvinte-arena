/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatEvent, CombatState, Combatant } from "@/lib/rules/types";
import { useDiceFeed } from "./useDiceFeed";
import { withDisplayedHp } from "@/lib/game/hp-display";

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

  test("cura sobe o PV no FX, sem esperar a próxima ação ou fim do turno", async () => {
    // Simula a Arena: ataque de oportunidade, cura própria e outra rolagem na fila.
    const event = (type: string, actorId: string, targetId: string, total: number, sides: number): CombatEvent => ({
      type, actorId, targetId, total, dice: [{ sides, value: total }], message: "",
    });
    const initial = { ...combatWith([turn]), combatants: [{ ...combatants[0]!, hp: 8 }, combatants[1]!] };
    const fresh = {
      ...initial,
      combatants: [{ ...combatants[0]!, hp: 7 }, combatants[1]!],
      log: [...initial.log,
        event("hit", "orc", "pc", 19, 20),
        event("damage", "orc", "pc", 3, 6),
        { type: "cast", actorId: "pc", message: "" },
        event("heal", "pc", "pc", 7, 8),
        event("hit", "orc", "pc", 19, 20),
        event("damage", "orc", "pc", 3, 6),
      ],
    };
    const { result, rerender } = renderHook(({ combat }) => useDiceFeed(combat, true, false, true), {
      initialProps: { combat: initial },
    });
    const displayed = () => withDisplayedHp(fresh, result.current.view.hpShown).combatants[0]!.hp;
    rerender({ combat: fresh });
    await pass(350);
    expect(displayed()).toBe(8);
    await act(async () => result.current.notifySettled());
    await pass(400);
    expect(displayed()).toBe(8);
    await act(async () => result.current.notifySettled());
    expect(result.current.view.fx[0]?.damage).toBe(3);
    act(() => result.current.consumeFx());
    expect(displayed()).toBe(5);
    await pass(1850);
    expect(result.current.view.batch?.stages.some((stage) => stage.kind === "heal")).toBe(true);
    expect(displayed()).toBe(5);
    expect(result.current.view.fx).toHaveLength(0);
    await act(async () => result.current.notifySettled());
    expect(result.current.view.fx[0]?.healed).toBe(7);
    expect(displayed()).toBe(5);
    act(() => result.current.consumeFx());
    expect(displayed()).toBe(10); // limite maxHp, não os 7 PV do snapshot após o ataque seguinte
    expect(result.current.view.playing).toBe(true);
    expect(fresh.round).toBe(initial.round);
    await pass(1850);
    await act(async () => result.current.notifySettled());
    await pass(400);
    await act(async () => result.current.notifySettled());
    act(() => result.current.consumeFx());
    expect(displayed()).toBe(7);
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

  test("só revela o resultado do ataque, confirmação e dano depois que cada rolagem de dados assenta", async () => {
    const critEvents: CombatEvent[] = [
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 20 }],
        bonus: 6,
        total: 26,
        dc: 16,
        message: "",
      },
      {
        type: "crit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 10 }],
        bonus: 6,
        total: 16,
        dc: 16,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [
          { sides: 6, value: 2 },
          { sides: 6, value: 1 },
          { sides: 6, value: 6 },
        ],
        bonus: 3,
        total: 12,
        message: "",
      },
    ];
    const { result } = renderHook(() => useDiceFeed(combatWith(critEvents), true));

    // Troca de ator (300ms) -> lança o d20 de ataque, ainda sem revelar o texto
    await pass(350);
    expect(result.current.view.throws.map((t) => t.kind)).toEqual(["attack"]);
    expect(result.current.view.visibleStages).toHaveLength(0);
    expect(result.current.view.fx).toHaveLength(0);

    // d20 de ataque assenta -> revela o ataque (ainda sem CRÍTICO nem dano) e lança o d20 de confirmação
    await act(async () => {
      result.current.notifySettled();
    });
    expect(result.current.view.throws.map((t) => t.kind)).toEqual(["attack", "confirm"]);
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual(["attack"]);
    expect(result.current.view.visibleStages[0]?.outcome).toBe("hit");
    expect(result.current.view.fx).toHaveLength(0);

    // d20 de confirmação assenta -> revela confirmação + CRÍTICO, ainda sem dano
    await act(async () => {
      result.current.notifySettled();
    });
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual(["attack", "confirm"]);
    expect(result.current.view.visibleStages[0]?.outcome).toBe("crit");
    expect(result.current.view.fx).toHaveLength(0);

    // Pausa de 350ms -> lança os 3d6 de dano; dano NÃO pode aparecer nem disparar FX enquanto rolam
    await pass(400);
    expect(result.current.view.throws.map((t) => t.kind)).toEqual([
      "attack",
      "confirm",
      "damage",
      "damage",
      "damage",
    ]);
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual(["attack", "confirm"]);
    expect(result.current.view.fx).toHaveLength(0);

    // Dados de dano assentam -> agora sim revela Dano e dispara FX
    await act(async () => {
      result.current.notifySettled();
    });
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual([
      "attack",
      "confirm",
      "damage",
    ]);
    expect(result.current.view.fx).toHaveLength(1);
    expect(result.current.view.fx[0]?.damage).toBe(12);
    expect(result.current.view.playing).toBe(false);
  });

  test("ameaça de crítico não confirmada ainda rola o d20 de confirmação e mantém o ataque como hit", async () => {
    const failedCritEvents: CombatEvent[] = [
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 20 }],
        bonus: 5,
        total: 25,
        dc: 21,
        message: "",
      },
      {
        type: "crit-fail",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 9 }],
        bonus: 5,
        total: 14,
        dc: 21,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 8, value: 3 }],
        bonus: 1,
        total: 4,
        dealt: 0,
        drLabel: "RD 10/prata",
        message: "",
      },
    ];
    const { result } = renderHook(() => useDiceFeed(combatWith(failedCritEvents), true));

    await pass(350);
    await act(async () => {
      result.current.notifySettled();
    });
    expect(result.current.view.throws.map((t) => t.kind)).toEqual(["attack", "confirm"]);

    await act(async () => {
      result.current.notifySettled();
    });
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual(["attack", "confirm"]);
    expect(result.current.view.visibleStages[0]?.outcome).toBe("hit");
    expect(result.current.view.visibleStages[1]?.outcome).toBe("fail");

    await pass(400);
    await act(async () => {
      result.current.notifySettled();
    });
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual([
      "attack",
      "confirm",
      "damage",
    ]);
    expect(result.current.view.fx).toHaveLength(1);
    expect(result.current.view.fx[0]?.outcome).toBe("hit");
    expect(result.current.view.playing).toBe(false);
  });

  test("resistência seguida de dano só exibe o dano e o FX após os dados de dano assentarem", async () => {
    const saveAndDamage: CombatEvent[] = [
      {
        type: "save",
        actorId: "pc",
        targetId: "orc",
        saveType: "ref",
        dice: [{ sides: 20, value: 8 }],
        bonus: 2,
        total: 10,
        dc: 15,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [
          { sides: 6, value: 4 },
          { sides: 6, value: 5 },
        ],
        bonus: 0,
        total: 9,
        message: "",
      },
    ];
    const { result } = renderHook(() => useDiceFeed(combatWith(saveAndDamage), true));

    await pass(350);
    expect(result.current.view.throws.map((t) => t.kind)).toEqual(["save"]);
    expect(result.current.view.visibleStages).toHaveLength(0);
    expect(result.current.view.fx).toHaveLength(0);

    await act(async () => {
      result.current.notifySettled();
    });
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual(["save"]);
    expect(result.current.view.fx).toHaveLength(0);

    await pass(400);
    expect(result.current.view.throws.map((t) => t.kind)).toEqual(["save", "damage", "damage"]);
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual(["save"]);
    expect(result.current.view.fx).toHaveLength(0);

    await act(async () => {
      result.current.notifySettled();
    });
    expect(result.current.view.visibleStages.map((s) => s.kind)).toEqual(["save", "damage"]);
    expect(result.current.view.fx).toHaveLength(1);
    expect(result.current.view.fx[0]?.damage).toBe(9);
  });

  test("teste de resistência com imunidade (sem dados) revela imediatamente sem travar no timeout", async () => {
    const immune: CombatEvent[] = [
      {
        type: "save",
        actorId: "orc",
        targetId: "pc",
        saveType: "fort",
        check: {
          kind: "save",
          actorId: "pc",
          status: "immune",
          saveType: "fort",
          sourceLabel: "Paralisia",
          dice: [],
          dc: 12,
          total: 0,
          bonus: 0,
          modifiers: [],
          appliedSummary: "elfo imune",
        },
        message: "",
      },
    ];
    const { result } = renderHook(() => useDiceFeed(combatWith(immune), true));

    await pass(350);
    expect(result.current.view.throws).toEqual([]);
    expect(result.current.view.visibleStages).toHaveLength(1);
    expect(result.current.view.visibleStages[0]?.outcome).toBe("immune");
    expect(result.current.view.playing).toBe(false);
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

test("toggling torch under Fog of War hides and re-reveals old log entries without replaying or teleporting", async () => {
  vi.useFakeTimers();
  try {
    const heroMove: CombatEvent = {
      seq: 0,
      type: "move",
      actorId: "pc",
      path: [{ x: 0, y: 0 }, { x: 1, y: 0 }],
      message: "pc anda",
    };
    const orcAttack: CombatEvent = {
      seq: 1,
      type: "miss",
      actorId: "orc",
      targetId: "pc",
      dice: [{ sides: 20, value: 4 }],
      total: 6,
      dc: 15,
      message: "orc erra",
    };
    const heroAttack: CombatEvent = {
      seq: 2,
      type: "miss",
      actorId: "pc",
      targetId: "orc",
      dice: [{ sides: 20, value: 7 }],
      total: 9,
      dc: 14,
      message: "pc erra",
    };
    const newHeroAttack: CombatEvent = {
      seq: 3,
      type: "miss",
      actorId: "pc",
      targetId: "orc",
      dice: [{ sides: 20, value: 12 }],
      total: 14,
      dc: 14,
      message: "pc ataca de novo",
    };

    const full = combatWith([heroMove, orcAttack, heroAttack]);
    const hook = renderHook(
      ({ combat, epoch }) => useDiceFeed(combat, true, false, true, epoch),
      { initialProps: { combat: full, epoch: 0 } },
    );

    // Torch OFF: orc events (seq 1 & 2) are filtered out of visible log
    hook.rerender({ combat: combatWith([heroMove]), epoch: 0 });
    await pass(400);
    expect(hook.result.current.view.playing).toBe(false);
    expect(hook.result.current.view.throws).toEqual([]);
    expect(hook.result.current.view.positionsShown).toEqual({});

    // Torch ON: orc events (seq 1 & 2) reappear -> must NOT replay them!
    hook.rerender({ combat: full, epoch: 0 });
    await pass(400);
    expect(hook.result.current.view.playing).toBe(false);
    expect(hook.result.current.view.throws).toEqual([]);
    expect(hook.result.current.view.positionsShown).toEqual({});

    // Genuine new event (seq 3) plays normally
    hook.rerender({ combat: combatWith([heroMove, orcAttack, heroAttack, newHeroAttack]), epoch: 0 });
    await pass(350);
    expect(hook.result.current.view.playing).toBe(true);
    expect(hook.result.current.view.throws).toHaveLength(1);

    // Incrementing resetEpoch snaps immediately without unmounting
    hook.rerender({ combat: combatWith([heroMove, orcAttack, heroAttack, newHeroAttack]), epoch: 1 });
    expect(hook.result.current.view.playing).toBe(false);
    expect(hook.result.current.view.throws).toEqual([]);
    expect(hook.result.current.view.positionsShown).toEqual({});
  } finally {
    vi.useRealTimers();
  }
});

test.each([false, true])("Ataque Giratório (StrictMode=%s): rola TODOS os dados primeiro com PV segurado, dispara UM único FX 360° e atualiza PV por impacto sem duplicar nem repetir no reconnect", async (strictMode) => {
  vi.useFakeTimers();
  try {
    const gunther = unit("gunther", "party");
    const gobA = { ...unit("gob-a", "monsters"), hp: 20, maxHp: 20 };
    const gobB = { ...unit("gob-b", "monsters"), hp: 20, maxHp: 20 };
    const gobC = { ...unit("gob-c", "monsters"), hp: 20, maxHp: 20 };
    const group = {
      id: "whirlwind:r1:t0:a1:l1",
      kind: "whirlwind" as const,
      actorId: "gunther",
      attackId: "longsword",
      reachFeet: 5,
    };

    const initial = {
      round: 1,
      log: [{ type: "turn", actorId: "gunther", message: "" }],
      combatants: [gunther, gobA, gobB, gobC],
    } as unknown as CombatState;

    const after = {
      round: 1,
      combatants: [
        gunther,
        { ...gobA, hp: 11 }, // -9
        { ...gobB, hp: 20 }, // erro
        { ...gobC, hp: -1 }, // -21 (crítico + down)
      ],
      log: [
        ...initial.log,
        {
          type: "hit",
          actorId: "gunther",
          targetId: "gob-a",
          attackId: "longsword",
          attackKind: "melee",
          dice: [{ sides: 20, value: 14 }],
          bonus: 18,
          total: 32,
          dc: 18,
          presentationGroup: group,
          message: "",
        },
        {
          type: "damage",
          actorId: "gunther",
          targetId: "gob-a",
          attackId: "longsword",
          attackKind: "melee",
          dice: [{ sides: 8, value: 5 }],
          bonus: 4,
          total: 9,
          dealt: 9,
          presentationGroup: group,
          message: "",
        },
        {
          type: "miss",
          actorId: "gunther",
          targetId: "gob-b",
          attackId: "longsword",
          attackKind: "melee",
          dice: [{ sides: 20, value: 1 }],
          bonus: 18,
          total: 19,
          dc: 18,
          presentationGroup: group,
          message: "",
        },
        {
          type: "hit",
          actorId: "gunther",
          targetId: "gob-c",
          attackId: "longsword",
          attackKind: "melee",
          dice: [{ sides: 20, value: 20 }],
          bonus: 18,
          total: 38,
          dc: 18,
          presentationGroup: group,
          message: "",
        },
        {
          type: "crit",
          actorId: "gunther",
          targetId: "gob-c",
          dice: [{ sides: 20, value: 15 }],
          bonus: 18,
          total: 33,
          dc: 18,
          presentationGroup: group,
          message: "",
        },
        {
          type: "damage",
          actorId: "gunther",
          targetId: "gob-c",
          attackId: "longsword",
          attackKind: "melee",
          dice: [
            { sides: 8, value: 7 },
            { sides: 8, value: 6 },
          ],
          bonus: 8,
          total: 21,
          dealt: 21,
          presentationGroup: group,
          message: "",
        },
        {
          type: "down",
          targetId: "gob-c",
          presentationGroup: group,
          message: "",
        },
      ],
    } as unknown as CombatState;

    const { result, rerender } = renderHook(
      ({ combat, epoch }) => useDiceFeed(combat, true, false, true, epoch),
      { initialProps: { combat: initial, epoch: 0 }, reactStrictMode: strictMode },
    );

    const displayedHp = (id: string) =>
      withDisplayedHp(after, result.current.view.hpShown).combatants.find((c) => c.id === id)!.hp;

    rerender({ combat: after, epoch: 0 });
    await pass(350);

    // Lote 1 (Goblin A): ataque + dano assentam SEM disparar FX nem vazar PV
    expect(result.current.view.batch?.targetId).toBe("gob-a");
    expect(result.current.view.batch?.presentationGroup?.index).toBe(1);
    expect(result.current.view.fx).toHaveLength(0);
    await act(async () => result.current.notifySettled());
    await pass(400);
    await act(async () => result.current.notifySettled());
    expect(result.current.view.fx).toHaveLength(0);
    expect(displayedHp("gob-a")).toBe(20);
    expect(displayedHp("gob-c")).toBe(20);

    // Lote 2 (Goblin B): erro assenta SEM disparar FX
    await pass(1550);
    expect(result.current.view.batch?.targetId).toBe("gob-b");
    expect(result.current.view.batch?.presentationGroup?.index).toBe(2);
    await act(async () => result.current.notifySettled());
    expect(result.current.view.fx).toHaveLength(0);
    expect(displayedHp("gob-a")).toBe(20);
    expect(displayedHp("gob-c")).toBe(20);

    // Lote 3 (Goblin C): ataque -> confirmação -> dano -> SÓ AGORA entra o ÚNICO FX 360°
    await pass(1550);
    expect(result.current.view.batch?.targetId).toBe("gob-c");
    expect(result.current.view.batch?.presentationGroup?.index).toBe(3);
    await act(async () => result.current.notifySettled()); // d20 ataque
    expect(result.current.view.fx).toHaveLength(0);
    await act(async () => result.current.notifySettled()); // d20 confirmação
    expect(result.current.view.fx).toHaveLength(0);
    await pass(400);
    await act(async () => result.current.notifySettled()); // dados de dano crítico

    // Exatamente UM FX com os 3 impactos; PVs ainda segurados até cada impacto do giro 360°
    expect(result.current.view.fx).toHaveLength(1);
    expect(result.current.view.fx[0]?.whirlwind?.impacts).toHaveLength(3);
    expect(displayedHp("gob-a")).toBe(20);
    expect(displayedHp("gob-c")).toBe(20);

    // Lâmina cruza Goblin A -> só Goblin A perde 9 PV; Goblin C continua segurado
    act(() => result.current.applyFxImpact({ targetId: "gob-a", damage: 9, nonlethal: false }));
    expect(displayedHp("gob-a")).toBe(11);
    expect(displayedHp("gob-c")).toBe(20);
    // Callback repetido de um frame 3D nunca subtrai PV duas vezes.
    act(() => result.current.applyFxImpact({ targetId: "gob-a", damage: 9, nonlethal: false }));
    expect(displayedHp("gob-a")).toBe(11);

    // Fim do giro 360° -> aplica restante (Goblin C) sem subtrair Goblin A duas vezes
    act(() => result.current.consumeFx());
    expect(result.current.view.fx).toHaveLength(0);
    expect(displayedHp("gob-a")).toBe(11);
    expect(displayedHp("gob-b")).toBe(20);
    expect(displayedHp("gob-c")).toBe(-1);

    // Reconnect (resetEpoch++) nunca repete o giro nem os dados
    rerender({ combat: after, epoch: 1 });
    await pass(500);
    expect(result.current.view.fx).toHaveLength(0);
    expect(result.current.view.playing).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
