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
  turnPassedSinceDice,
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
        modifiers: [{ label: "Força", value: 3 }],
        cover: 0,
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
    expect(segments[0]?.batches[0]?.stages[0]?.modifiers).toEqual([{ label: "Força", value: 3 }]);
    expect(segments[0]?.batches[0]?.stages[0]?.cover).toBe(0);
    expect(segments[1]?.actorId).toBe("orc");
    expect(segments[1]?.batches[0]?.stages.map((stage) => stage.kind)).toEqual(["attack"]);
    expect(segments[1]?.batches[0]?.stages[0]?.modifiers).toBeUndefined();
    expect(segments[1]?.batches[0]?.stages[0]?.cover).toBeUndefined();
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
    expect(batch.stages[1]?.label).toBe("Crítico confirmado");
    expect(stageSummary(batch.stages[0]!)).toContain("d20");
  });

  test("converts ad-hoc skill checks and free dice rolls into DiceBatches", () => {
    const events: CombatEvent[] = [
      {
        type: "skill",
        actorId: "pc",
        targetId: "pc",
        dice: [{ sides: 20, value: 14 }],
        bonus: 5,
        total: 19,
        dc: 15,
        check: {
          kind: "skill",
          subkind: "spot",
          actorId: "pc",
          targetId: "pc",
          sourceLabel: "Observar armadilha",
          dice: [{ sides: 20, value: 14 }],
          bonus: 5,
          modifiers: [{ label: "Observar", value: 5 }],
          total: 19,
          dc: 15,
          status: "success",
          appliedSummary: "Sucesso",
          rulesVersion: "checks-v3",
        },
        message: "Fizzwick — Observar armadilha",
      },
      {
        type: "dice",
        actorId: "table",
        dice: [
          { sides: 6, value: 4 },
          { sides: 6, value: 5 },
        ],
        bonus: 2,
        total: 11,
        check: {
          kind: "special",
          subkind: "custom",
          actorId: "table",
          sourceLabel: "Rolagem livre",
          dice: [
            { sides: 6, value: 4 },
            { sides: 6, value: 5 },
          ],
          bonus: 2,
          modifiers: [{ label: "bônus", value: 2 }],
          total: 11,
          status: "success",
          appliedSummary: "2d6+2 = 11",
          rulesVersion: "checks-v3",
        },
        message: "Rolagem livre: 2d6+2 → 11",
      },
    ];
    const batches = segmentByTurn(events, combatants)[0]!.batches;
    expect(batches).toHaveLength(2);
    expect(batches[0]!.stages[0]).toMatchObject({
      kind: "skill",
      total: 19,
      dc: 15,
      outcome: "success",
    });
    expect(batches[1]!.stages[0]).toMatchObject({
      kind: "special",
      total: 11,
      label: "Rolagem livre",
    });
    expect(batches[1]!.stages[0]!.outcome).toBeUndefined();
  });

  test("an unconfirmed critical adds a failed confirm stage while keeping attack outcome as hit", () => {
    const events: CombatEvent[] = [
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 20 }],
        bonus: 5,
        dc: 21,
        total: 25,
        message: "",
      },
      {
        type: "crit-fail",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 9 }],
        bonus: 5,
        dc: 21,
        total: 14,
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
    const [batch] = segmentByTurn(events, combatants)[0]!.batches;
    expect(batch.stages.map((stage) => stage.kind)).toEqual(["attack", "confirm", "damage"]);
    expect(batch.stages[0]?.outcome).toBe("hit");
    expect(batch.stages[1]?.outcome).toBe("fail");
    expect(batch.stages[1]?.label).toBe("Crítico não confirmado");
    expect(batch.fx?.outcome).toBe("hit");
  });
});

describe("attack effects", () => {
  test("a ranged hit keeps the attack kind so the bow animation can play", () => {
    const events: CombatEvent[] = [
      { type: "turn", actorId: "pc", message: "" },
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        attackKind: "ranged",
        dice: [{ sides: 20, value: 16 }],
        bonus: 4,
        total: 20,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 8, value: 5 }],
        bonus: 0,
        total: 5,
        message: "",
      },
    ];
    const [batch] = segmentByTurn(events, combatants)[0]!.batches;
    expect(batch.fx).toMatchObject({ attackKind: "ranged", outcome: "hit", damage: 5 });
  });

  test("a ranged miss still produces an effect with the attack kind", () => {
    const events: CombatEvent[] = [
      {
        type: "miss",
        actorId: "pc",
        targetId: "orc",
        attackKind: "ranged",
        dice: [{ sides: 20, value: 2 }],
        bonus: 4,
        total: 6,
        message: "",
      },
    ];
    const [batch] = segmentByTurn(events, combatants)[0]!.batches;
    expect(batch.fx).toMatchObject({ attackKind: "ranged", outcome: "miss" });
  });

  test("spell damage without an attack roll keeps the spell kind", () => {
    const events: CombatEvent[] = [
      { type: "cast", actorId: "pc", message: "" },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        attackKind: "ranged-touch",
        dice: [{ sides: 4, value: 3 }],
        bonus: 1,
        total: 4,
        message: "",
      },
    ];
    const [batch] = segmentByTurn(events, combatants)[0]!.batches;
    expect(batch.fx).toMatchObject({
      attackKind: "ranged-touch",
      actorId: "pc",
      targetId: "orc",
      damage: 4,
    });
    expect(batch.fx?.gesture).not.toBe(false);
  });

  test("a second blast of the same spell does not replay the gesture", () => {
    const gob = unit("gob", "Goblin", "monsters");
    const events: CombatEvent[] = [
      { type: "cast", actorId: "pc", message: "" },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        attackKind: "ranged-touch",
        dice: [{ sides: 4, value: 2 }],
        total: 2,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "gob",
        attackKind: "ranged-touch",
        dice: [{ sides: 4, value: 3 }],
        total: 3,
        message: "",
      },
    ];
    const batches = segmentByTurn(events, [...combatants, gob])[0]!.batches;
    expect(batches[0]?.fx?.gesture).not.toBe(false);
    expect(batches[1]?.fx).toMatchObject({ gesture: false, damage: 3, targetId: "gob" });
  });

  test("Cura Mórfica separa o teste de Concentração dos PV recuperados", () => {
    const event: CombatEvent = {
      type: "heal", tag: "morphic-heal", actorId: "pc", targetId: "pc",
      dice: [{sides: 20, value: 16}], bonus: 12, total: 28, hpHealed: 4, message: "",
    };
    const batch = segmentByTurn([event], combatants).flatMap((segment) => segment.batches)[0];
    expect(batch?.stages[0]?.total).toBe(28);
    expect(batch?.fx?.healed).toBe(4);
    const old = segmentByTurn([{ ...event, hpHealed: undefined }], combatants).flatMap((segment) => segment.batches)[0];
    expect(old?.fx?.healed).toBeUndefined();
  });

  test("healing, protection and sleep gesture once without a projectile", () => {
    const events: CombatEvent[] = [
      { type: "cast", actorId: "pc", message: "" },
      {
        type: "heal",
        actorId: "pc",
        targetId: "pc",
        dice: [{ sides: 8, value: 5 }],
        bonus: 1,
        total: 6,
        message: "",
      },
      { type: "cast", actorId: "pc", message: "" },
      { type: "buff", actorId: "pc", targetId: "pc", message: "Armadura Arcana" },
      { type: "cast", actorId: "pc", message: "" },
      { type: "sleep", actorId: "pc", targetId: "orc", message: "" },
      { type: "down", targetId: "orc", message: "" },
      { type: "sleep", actorId: "pc", targetId: "gob", message: "" },
    ];
    const batches = segmentByTurn(events, combatants).flatMap((segment) => segment.batches);
    expect(batches[0]?.fx).toMatchObject({ support: true, healed: 6, actorId: "pc", targetId: "pc" });
    expect(batches[1]?.fx).toMatchObject({ support: true, actorId: "pc" });
    expect(batches[1]?.fx?.healed).toBeUndefined();
    expect(batches.filter((batch) => batch.fx?.support)).toHaveLength(3);
    expect(batches[2]?.fx?.gesture).not.toBe(false);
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

describe("turnPassedSinceDice", () => {
  const hit: CombatEvent = { type: "hit", actorId: "pc", dice: [{ sides: 20, value: 15 }], message: "" };
  const turn: CombatEvent = { type: "turn", actorId: "orc", message: "" };

  test("is true once the turn moves on after the last roll", () => {
    expect(turnPassedSinceDice([hit, turn])).toBe(true);
    expect(turnPassedSinceDice([hit, turn, { type: "move", actorId: "orc", message: "" }])).toBe(true);
  });

  test("is false while the roll belongs to the current turn", () => {
    expect(turnPassedSinceDice([turn, hit])).toBe(false);
    expect(turnPassedSinceDice([])).toBe(false);
  });
});

describe("saves, opposed checks, SR, concentration, and stabilization in dice-feed", () => {
  test("renders saving throw with modifiers and pairs with followup spell damage", () => {
    const events: CombatEvent[] = [
      { type: "turn", actorId: "pc", message: "" },
      { type: "cast", actorId: "pc", message: "" },
      {
        type: "save",
        actorId: "pc",
        targetId: "orc",
        saveType: "ref",
        dice: [{ sides: 20, value: 20 }],
        bonus: 2,
        dc: 15,
        total: 22,
        natural: 20,
        modifiers: [{ label: "base", value: 1 }, { label: "Destreza", value: 1 }],
        check: {
          kind: "save",
          saveType: "ref",
          actorId: "pc",
          targetId: "orc",
          sourceLabel: "Bola de Fogo",
          dice: [{ sides: 20, value: 20 }],
          bonus: 2,
          dc: 15,
          total: 22,
          natural: 20,
          status: "success",
        },
        message: "Orc 1 resiste (Reflexos 22 contra CD 15) (20 natural).",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        attackKind: "ranged-touch",
        dice: [{ sides: 6, value: 4 }],
        bonus: -2,
        total: 2,
        dealt: 2,
        message: "",
      },
    ];
    const [batch] = segmentByTurn(events, combatants)[0]!.batches;
    expect(batch.stages.map((s) => s.kind)).toEqual(["save", "damage"]);
    expect(stageSummary(batch.stages[0]!)).toContain("vs CD 15 · 20 natural");
    expect(batch.stages[0]?.outcome).toBe("success");
  });

  test("renders opposed checks (grapple escape, adhesive break) and immune saves", () => {
    const events: CombatEvent[] = [
      {
        type: "grapple-escape",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 20, value: 13 }],
        bonus: 7,
        total: 20,
        opposed: {
          kind: "escape-artist",
          actorRoll: 13,
          actorBonus: 7,
          actorTotal: 20,
          targetRoll: 8,
          targetBonus: 9,
          targetTotal: 17,
          winner: "actor",
        },
        message: "",
      },
      {
        type: "save",
        actorId: "orc",
        targetId: "pc",
        saveType: "fort",
        dc: 12,
        check: {
          kind: "save",
          saveType: "fort",
          actorId: "orc",
          targetId: "pc",
          sourceLabel: "Carniçal · Paralisia",
          dice: [],
          total: 0,
          dc: 12,
          status: "immune",
          appliedSummary: "elfo imune",
        },
        message: "",
      },
      {
        type: "stabilize",
        actorId: "pc",
        targetId: "pc",
        dice: [{ sides: 100, value: 7 }],
        dc: 10,
        total: 7,
        check: {
          kind: "special",
          subkind: "dying-stabilize",
          actorId: "pc",
          targetId: "pc",
          sourceLabel: "Estabilização (10%)",
          dice: [{ sides: 100, value: 7 }],
          total: 7,
          dc: 10,
          status: "success",
        },
        message: "",
      },
    ];
    const batches = segmentByTurn(events, combatants)[0]!.batches;
    expect(batches).toHaveLength(3);
    expect(batches[0]!.stages[0]!.kind).toBe("opposed");
    expect(stageSummary(batches[0]!.stages[0]!)).toBe("1d20 (13) + 7 = 20 × 1d20 (8) + 9 = 17");
    expect(batches[1]!.stages[0]!.outcome).toBe("immune");
    expect(stageSummary(batches[1]!.stages[0]!)).toBe("Imune (elfo imune)");
    expect(batches[2]!.stages[0]!.kind).toBe("special");
    expect(stageSummary(batches[2]!.stages[0]!)).toBe("1d100 (7) · meta ≤ 10%");
  });

  test("shows effective damage and DR label in dice stage and fx when damage reduction applies", () => {
    const events: CombatEvent[] = [
      {
        type: "hit",
        actorId: "pc",
        targetId: "orc",
        attackKind: "melee",
        dice: [{ sides: 20, value: 15 }],
        bonus: 6,
        total: 21,
        dc: 16,
        message: "",
      },
      {
        type: "damage",
        actorId: "pc",
        targetId: "orc",
        dice: [{ sides: 6, value: 2 }],
        bonus: 1,
        total: 3,
        dealt: 0,
        drLabel: "RD 10/mágico",
        message: "",
      },
    ];
    const batch = segmentByTurn(events, combatants)[0]!.batches[0]!;
    expect(stageSummary(batch.stages[1]!)).toBe("1d6 (2) + 1 = 3 → 0 (RD 10/mágico)");
    expect(batch.fx?.damage).toBe(0);
    expect(batch.fx?.drReduced).toBe(true);
    expect(batch.fx?.drLabel).toBe("RD 10/mágico");
  });

  test("pairs failed poison Fortitude save with 1d6 ability damage stage and never fabricates RESISTIU when DC/check are redacted", () => {
    const failedPoisonEvents: CombatEvent[] = [
      {
        type: "save",
        actorId: "pc",
        targetId: "orc",
        sourceAbilityId: "fleshraker-poison",
        saveType: "fort",
        dice: [{ sides: 20, value: 7 }],
        bonus: 5,
        dc: 15,
        total: 12,
        check: {
          kind: "save",
          saveType: "fort",
          actorId: "pc",
          targetId: "orc",
          sourceLabel: "Dino Sauro · Veneno de Fleshraker (Ext)",
          dice: [{ sides: 20, value: 7 }],
          bonus: 5,
          modifiers: [{ label: "Fortitude", value: 5 }],
          total: 12,
          dc: 15,
          status: "fail",
        },
        message: "Orc 1 falha contra Veneno de Fleshraker (Ext) (Fortitude 12 contra CD 15).",
      },
      {
        type: "condition",
        actorId: "pc",
        targetId: "orc",
        sourceAbilityId: "fleshraker-poison",
        tag: "poison",
        dice: [{ sides: 6, value: 4 }],
        bonus: 0,
        total: 4,
        message: "Orc 1 sofre 4 de dano de DEX por Veneno de Fleshraker (Ext) (restante: 10).",
      },
    ];
    const batch = segmentByTurn(failedPoisonEvents, combatants)[0]!.batches[0]!;
    expect(batch.stages).toHaveLength(2);
    expect(batch.stages[0]).toMatchObject({ kind: "save", outcome: "fail", total: 12, dc: 15 });
    expect(batch.stages[1]).toMatchObject({
      kind: "damage",
      label: "Veneno (dano DES)",
      dice: [{ sides: 6, value: 4 }],
      total: 4,
    });

    // Save sem dc e sem check (ex.: projeção de CD secreta) jamais fabrica outcome="success"
    const redactedSave: CombatEvent = {
      type: "save",
      actorId: "pc",
      targetId: "orc",
      saveType: "fort",
      dice: [{ sides: 20, value: 7 }],
      bonus: 5,
      total: 12,
      message: "Orc 1: teste resolvido.",
    };
    const redactedBatch = segmentByTurn([redactedSave], combatants)[0]!.batches[0]!;
    expect(redactedBatch.stages[0]!.outcome).toBeUndefined();

    // Natural 1 sem check (mas com dc presente) respeita falha automática
    const nat1Fallback: CombatEvent = {
      type: "save",
      actorId: "pc",
      targetId: "orc",
      saveType: "fort",
      dice: [{ sides: 20, value: 1 }],
      bonus: 18,
      dc: 15,
      total: 19,
      natural: 1,
      message: "",
    };
    const nat1Batch = segmentByTurn([nat1Fallback], combatants)[0]!.batches[0]!;
    expect(nat1Batch.stages[0]!.outcome).toBe("fail");
  });
});
