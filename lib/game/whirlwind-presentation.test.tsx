/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { DiceResultCard, DiceResultLine } from "@/components/arena/DiceResultCard";
import { attackFxPending } from "@/lib/game/board-anim";
import { buildAttackFx } from "@/lib/game/attack-fx";
import { playbackSteps, segmentByTurn } from "@/lib/game/dice-feed";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatEvent, CombatPresentationGroup, Combatant } from "@/lib/rules/types";

function unit(id: string, name: string, team: Combatant["team"], hp = 30): Combatant {
  const c = makeCombatant({
    id,
    name,
    team,
    position: { x: 5, y: 5 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 30,
    bab: 13,
    attacks: [],
  });
  c.hp = hp;
  return c;
}

const GROUP: CombatPresentationGroup = {
  id: "whirlwind:r1:t0:a1:l1",
  kind: "whirlwind",
  actorId: "gunther",
  attackId: "longsword",
  reachFeet: 5,
};

const combatants: Combatant[] = [
  unit("gunther", "Gunther", "party", 100),
  unit("gob-a", "Goblin A", "monsters", 21),
  unit("gob-b", "Goblin B", "monsters", 30),
  unit("gob-c", "Goblin C", "monsters", -4),
];

const whirlwindEvents: CombatEvent[] = [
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
    presentationGroup: GROUP,
    message: "Gunther ataca Goblin A: acerto.",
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
    presentationGroup: GROUP,
    message: "Goblin A sofre 9 de dano.",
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
    presentationGroup: GROUP,
    message: "Gunther ataca Goblin B: erro.",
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
    presentationGroup: GROUP,
    message: "Gunther ataca Goblin C: acerto.",
  },
  {
    type: "crit",
    actorId: "gunther",
    targetId: "gob-c",
    dice: [{ sides: 20, value: 15 }],
    bonus: 18,
    total: 33,
    dc: 18,
    presentationGroup: GROUP,
    message: "Crítico confirmado!",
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
    presentationGroup: GROUP,
    message: "Goblin C sofre 21 de dano.",
  },
  {
    type: "down",
    targetId: "gob-c",
    presentationGroup: GROUP,
    message: "Goblin C caiu.",
  },
];

afterEach(cleanup);

describe("Apresentação de Ataque Giratório (roll-first + giro único 360°)", () => {
  test("segmentByTurn rola TODOS os dados individuais primeiro (fx null) e anexa UM único AttackFx 360° só no último lote", () => {
    const segments = segmentByTurn(whirlwindEvents, combatants);
    expect(segments).toHaveLength(1);
    const batches = segments[0]!.batches;
    expect(batches).toHaveLength(3);

    // Lotes 1 e 2: dados claros por alvo, SEM disparar animação prematura
    expect(batches[0]!.targetId).toBe("gob-a");
    expect(batches[0]!.fx).toBeNull();
    expect(batches[0]!.presentationGroup).toEqual({
      id: GROUP.id,
      kind: "whirlwind",
      index: 1,
      total: 3,
      reachFeet: 5,
    });
    expect(batches[0]!.stages.map((s) => s.kind)).toEqual(["attack", "damage"]);

    expect(batches[1]!.targetId).toBe("gob-b");
    expect(batches[1]!.fx).toBeNull();
    expect(batches[1]!.presentationGroup?.index).toBe(2);
    expect(batches[1]!.stages[0]?.outcome).toBe("miss");

    // Lote 3 (último): mantém rolagem + confirmação + dano e anexa o ÚNICO FX 360° sincronizado
    expect(batches[2]!.targetId).toBe("gob-c");
    expect(batches[2]!.presentationGroup?.index).toBe(3);
    expect(batches[2]!.stages.map((s) => s.kind)).toEqual(["attack", "confirm", "damage"]);
    expect(batches[2]!.fx).not.toBeNull();
    expect(batches[2]!.fx?.damage).toBeUndefined();
    expect(batches[2]!.fx?.whirlwind).toEqual({
      groupId: GROUP.id,
      reachFeet: 5,
      impacts: [
        { targetId: "gob-a", outcome: "hit", damage: 9, killed: false },
        { targetId: "gob-b", outcome: "miss", killed: false },
        { targetId: "gob-c", outcome: "crit", damage: 21, killed: true },
      ],
    });
  });

  test("não infere Giratório por proximidade temporal quando eventos não têm presentationGroup", () => {
    const plainEvents = whirlwindEvents.map((e) => {
      const copy = { ...e };
      delete copy.presentationGroup;
      return copy;
    });
    const fxList = buildAttackFx(plainEvents, combatants);
    expect(fxList).toHaveLength(3);
    expect(fxList.every((fx) => fx.whirlwind === undefined)).toBe(true);

    const steps = playbackSteps(plainEvents, combatants);
    expect(steps).toHaveLength(3);
    expect(steps.every((step) => step.kind === "batch" && step.batch.fx !== null)).toBe(true);
  });

  test("dano elemental extra no mesmo alvo dentro do Giratório agrega em um único impacto", () => {
    const flamingEvents: CombatEvent[] = [
      whirlwindEvents[0]!,
      whirlwindEvents[1]!,
      {
        type: "damage",
        actorId: "gunther",
        targetId: "gob-a",
        dice: [{ sides: 6, value: 4 }],
        bonus: 0,
        total: 4,
        dealt: 4,
        presentationGroup: GROUP,
        message: "Goblin A sofre 4 de dano de fogo.",
      },
      whirlwindEvents[2]!,
    ];

    const batches = segmentByTurn(flamingEvents, combatants)[0]!.batches;
    expect(batches).toHaveLength(2);
    expect(batches[0]!.stages.filter((s) => s.kind === "damage")).toHaveLength(2);
    expect(batches[1]!.fx?.whirlwind?.impacts).toEqual([
      { targetId: "gob-a", outcome: "hit", damage: 13, nonlethal: false, killed: false },
      { targetId: "gob-b", outcome: "miss", killed: false },
    ]);
  });

  test("attackFxPending segura queda/estado visual para TODOS os alvos do giro 360°", () => {
    const [fx] = buildAttackFx(whirlwindEvents, combatants);
    expect(fx?.whirlwind).toBeDefined();
    expect(attackFxPending([fx!], "gob-a")).toBe(true);
    expect(attackFxPending([fx!], "gob-b")).toBe(true);
    expect(attackFxPending([fx!], "gob-c")).toBe(true);
    expect(attackFxPending([fx!], "other")).toBe(false);
  });

  test("DiceResultCard e DiceResultLine identificam o lote Ataque Giratório (k/N) e o alvo claramente", () => {
    const batch = segmentByTurn(whirlwindEvents, combatants)[0]!.batches[0]!;
    render(
      <>
        <DiceResultCard
          batch={batch}
          stages={batch.stages}
          zone={{ x: 0, y: 0, w: 600, h: 400 }}
        />
        <DiceResultLine batch={batch} stages={batch.stages} />
      </>,
    );
    expect(screen.getByTestId("dice-whirlwind-header").textContent).toContain(
      "Ataque Giratório (1/3)",
    );
    expect(screen.getByTestId("dice-result-card").textContent).toContain(
      "Gunther ataca Goblin A",
    );
    expect(screen.getByTestId("dice-result-line").textContent).toContain(
      "Giratório 1/3 · Gunther ataca Goblin A",
    );
  });
});
