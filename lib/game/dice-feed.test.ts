import { describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatEvent, Combatant } from "@/lib/rules/types";
import {
  batchNeedsDamagePause,
  initialSeenLog,
  playbackSteps,
  positionsBeforePlayback,
  segmentByTurn,
  stageSummary,
} from "./dice-feed";

function unit(id: string, name: string, team: Combatant["team"]): Combatant {
  return makeCombatant({
    id,
    name,
    team,
    position: { x: 0, y: 0 },
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: 10,
    bab: 1,
    attacks: [],
  });
}

const combatants = [unit("pc", "Fizzwick", "party"), unit("orc", "Orc 1", "monsters")];

describe("segmentByTurn", () => {
  test("splits fresh events by turn and ignores initiative", () => {
    const events: CombatEvent[] = [
      { type: "initiative", actorId: "pc", dice: [{ sides: 20, value: 14 }], total: 16, message: "" },
      { type: "turn", actorId: "pc", message: "Vez de Fizzwick." },
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 15 }],
        bonus: 4,
        dc: 13,
        total: 19,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 8, value: 6 }],
        bonus: 3,
        total: 9,
        message: "",
      },
      { type: "turn", actorId: "orc", message: "Vez de Orc 1." },
      {
        type: "miss",
        actorId: "orc",
        targetId: "pc",
        dice: [{ sides: 20, value: 4 }],
        bonus: 3,
        dc: 16,
        total: 7,
        message: "",
      },
    ];
    const segments = segmentByTurn(events, combatants);
    expect(segments).toHaveLength(2);
    expect(segments[0]?.actorId).toBe("pc");
    expect(segments[0]?.batches).toHaveLength(1);
    expect(segments[0]?.batches[0]?.stages.map((stage) => stage.kind)).toEqual(["attack", "damage"]);
    expect(segments[1]?.actorId).toBe("orc");
    expect(segments[1]?.batches[0]?.stages.map((stage) => stage.kind)).toEqual(["attack"]);
    expect(batchNeedsDamagePause(segments[0]!.batches[0]!)).toBe(true);
    expect(batchNeedsDamagePause(segments[1]!.batches[0]!)).toBe(false);
  });

  test("keeps sneak dice out of the weapon damage total", () => {
    const events: CombatEvent[] = [
      { type: "turn", actorId: "pc", message: "" },
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 18 }],
        bonus: 5,
        dc: 14,
        total: 23,
        message: "",
      },
      {
        type: "sneak",
        actorId: "pc",
        targetId: "orc",
        dice: [
          { sides: 6, value: 3 },
          { sides: 6, value: 2 },
        ],
        bonus: 0,
        total: 5,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 8, value: 7 }],
        bonus: 8,
        total: 15,
        message: "",
      },
    ];
    const [batch] = segmentByTurn(events, combatants)[0]!.batches;
    const damage = batch.stages.find((stage) => stage.kind === "damage");
    expect(damage?.total).toBe(10);
    expect(damage?.bonus).toBe(3);
    expect(batch.stages.map((stage) => stage.kind)).toEqual(["attack", "sneak", "damage"]);
  });

  test("a confirmed critical adds a confirm stage before damage", () => {
    const events: CombatEvent[] = [
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 20 }],
        bonus: 4,
        dc: 12,
        total: 24,
        message: "",
      },
      {
        type: "crit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 16 }],
        bonus: 4,
        dc: 12,
        total: 20,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [
          { sides: 8, value: 5 },
          { sides: 8, value: 4 },
        ],
        bonus: 6,
        total: 15,
        message: "",
      },
    ];
    const [batch] = segmentByTurn(events, combatants)[0]!.batches;
    expect(batch.stages.map((stage) => stage.kind)).toEqual(["attack", "confirm", "damage"]);
    expect(batch.stages[0]?.outcome).toBe("crit");
    expect(stageSummary(batch.stages[0]!)).toContain("d20");
  });
});

describe("playbackSteps", () => {
  test("two monsters moving in the same round produce two moves in log order", () => {
    const events: CombatEvent[] = [
      { type: "turn", actorId: "orc", message: "" },
      {
        type: "move",
        actorId: "orc",
        path: [
          { x: 4, y: 1 },
          { x: 3, y: 1 },
        ],
        message: "",
      },
      { type: "turn", actorId: "gob", message: "" },
      {
        type: "move",
        actorId: "gob",
        path: [
          { x: 5, y: 2 },
          { x: 4, y: 2 },
        ],
        message: "",
      },
    ];
    const steps = playbackSteps(events, [
      ...combatants,
      unit("gob", "Goblin", "monsters"),
    ]);
    expect(steps.map((step) => (step.kind === "move" ? step.actorId : step.kind))).toEqual([
      "orc",
      "gob",
    ]);
    expect(steps[0]).toMatchObject({ kind: "move", path: events[1]!.path });
    expect(steps[1]).toMatchObject({ kind: "move", path: events[3]!.path });
  });

  test("a move stays before the attack that follows it", () => {
    const events: CombatEvent[] = [
      {
        type: "move",
        actorId: "orc",
        path: [
          { x: 2, y: 0 },
          { x: 1, y: 0 },
        ],
        message: "",
      },
      {
        type: "hit",
        actorId: "orc",
        targetId: "pc",
        dice: [{ sides: 20, value: 15 }],
        bonus: 3,
        dc: 16,
        total: 18,
        message: "",
      },
      {
        type: "damage",
        actorId: "orc",
        targetId: "pc",
        dice: [{ sides: 6, value: 4 }],
        bonus: 1,
        total: 5,
        message: "",
      },
    ];
    const steps = playbackSteps(events, combatants);
    expect(steps.map((step) => step.kind)).toEqual(["move", "batch"]);
  });

  test("a down event after damage marks that blow as the fall", () => {
    const events: CombatEvent[] = [
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 16 }],
        bonus: 4,
        dc: 13,
        total: 20,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 8, value: 7 }],
        bonus: 3,
        total: 10,
        message: "",
      },
      { type: "down", targetId: "orc", message: "Orc 1 caiu, morrendo (PV -2)." },
    ];
    const dying = combatants.map((combatant) =>
      combatant.id === "orc" ? { ...combatant, hp: -2, conditions: ["dying" as const] } : combatant,
    );
    const steps = playbackSteps(events, dying);
    const batch = steps.find((step) => step.kind === "batch");
    expect(batch?.kind === "batch" && batch.batch.fx?.killed).toBe(true);
  });

  test("a move without a walked path is ignored", () => {
    const steps = playbackSteps(
      [{ type: "move", actorId: "orc", path: [{ x: 1, y: 1 }], message: "" }],
      combatants,
    );
    expect(steps).toEqual([]);
  });
});

describe("positionsBeforePlayback", () => {
  test("rewinds every mover to the start of its first unseen path", () => {
    const orc = unit("orc", "Orc 1", "monsters");
    orc.position = { x: 1, y: 1 };
    const gob = unit("gob", "Goblin", "monsters");
    gob.position = { x: 2, y: 2 };
    const held = positionsBeforePlayback(
      [orc, gob],
      [
        {
          type: "move",
          actorId: "orc",
          path: [
            { x: 4, y: 1 },
            { x: 1, y: 1 },
          ],
          message: "",
        },
        {
          type: "move",
          actorId: "gob",
          path: [
            { x: 5, y: 2 },
            { x: 2, y: 2 },
          ],
          message: "",
        },
      ],
    );
    expect(held).toEqual({
      orc: { x: 4, y: 1 },
      gob: { x: 5, y: 2 },
    });
  });
});

describe("initialSeenLog", () => {
  const events: CombatEvent[] = [
    { type: "turn", actorId: "orc", message: "" },
    { type: "miss", actorId: "orc", targetId: "pc", dice: [{ sides: 20, value: 3 }], message: "" },
  ];

  test("plays the opening of a fresh battle", () => {
    expect(initialSeenLog({ round: 1, log: events })).toBe(0);
  });

  test("skips past history when reopening a battle already under way", () => {
    expect(initialSeenLog({ round: 5, log: events })).toBe(events.length);
  });
});
