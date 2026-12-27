import { describe, expect, test } from "vitest";
import { Quaternion, Vector3 } from "three";
import { getUpsideValue, shiftUpperValue } from "./polyhedra";
import {
  BOARD_DICE_FLOOR_Y,
  DICE_FIXED_DT,
  DICE_STABLE_FRAMES,
  accommodateBoardDie,
  displaysBoardDieResult,
  isDieFlatOnFloor,
  addDie,
  applyThrow,
  boardDiceZone,
  boardDieSize,
  createBoardDiceTable,
  createDefaultThrow,
  createDiceTable,
  createDiceWorld,
  createThrow,
  DEFAULT_DICE_ZONE,
  dieCircumradius,
  freezeBody,
  isBodyStable,
  isRestingOnBoard,
  planBoardDice,
  restoreBody,
  simulateUntilStable,
  snapshotBody,
  type BoardObstacle,
} from "./throw";

function upside(session: ReturnType<typeof createDiceWorld>) {
  return getUpsideValue(
    session.die,
    new Quaternion(
      session.body.quaternion.x,
      session.body.quaternion.y,
      session.body.quaternion.z,
      session.body.quaternion.w,
    ),
  );
}

function travelX(session: ReturnType<typeof createDiceWorld>, steps = 90) {
  const startX = session.body.position.x;
  let maxX = startX;
  for (let i = 0; i < steps; i++) {
    session.world.step(1 / 60);
    maxX = Math.max(maxX, session.body.position.x);
  }
  return maxX - startX;
}

function peakRise(session: ReturnType<typeof createDiceWorld>, steps = 90) {
  const startY = session.body.position.y;
  let peak = startY;
  for (let i = 0; i < steps; i++) {
    session.world.step(1 / 60);
    peak = Math.max(peak, session.body.position.y);
  }
  return peak - startY;
}

describe("forced d20 throw", () => {
  test("replay lands on the predetermined result without swapping faces after the stop", () => {
    const result = 14;
    const session = createDiceWorld(1.4);
    applyThrow(session, createDefaultThrow());
    const start = snapshotBody(session.body);

    simulateUntilStable(session);
    shiftUpperValue(
      session.die,
      new Quaternion(
        session.body.quaternion.x,
        session.body.quaternion.y,
        session.body.quaternion.z,
        session.body.quaternion.w,
      ),
      result,
    );
    expect(upside(session)).toBe(result);

    restoreBody(session.body, start);
    simulateUntilStable(session);
    expect(upside(session)).toBe(result);
  });

  test("default throw crosses the table instead of dropping in place", () => {
    const session = createDiceWorld(1.4);
    applyThrow(session, createDefaultThrow());
    expect(travelX(session)).toBeGreaterThan(8);
  });

  test("default throw arcs upward like a tossed die", () => {
    const session = createDiceWorld(1.4);
    applyThrow(session, createDefaultThrow());
    expect(peakRise(session)).toBeGreaterThan(3);
  });

  test("settled throw stays inside the table with room for the camera frame", () => {
    const session = createDiceWorld(1.4);
    applyThrow(session, createDefaultThrow());
    simulateUntilStable(session);
    expect(session.body.position.x).toBeGreaterThan(DEFAULT_DICE_ZONE.minX);
    expect(session.body.position.x).toBeLessThan(DEFAULT_DICE_ZONE.maxX);
    expect(session.body.position.z).toBeGreaterThan(DEFAULT_DICE_ZONE.minZ);
    expect(session.body.position.z).toBeLessThan(DEFAULT_DICE_ZONE.maxZ);
  });

  test("a custom zone keeps several dice inside its walls", () => {
    const zone = { minX: -6, maxX: 6, minZ: -5, maxZ: 5 };
    const session = createDiceTable(zone);
    for (let i = 0; i < 3; i++) {
      const instance = addDie(session, i === 2 ? 8 : 6, 1.2);
      applyThrow(session, createThrow(zone, i, 3), instance);
    }
    simulateUntilStable(session);
    for (const instance of session.dice) {
      expect(instance.body.position.x).toBeGreaterThan(zone.minX);
      expect(instance.body.position.x).toBeLessThan(zone.maxX);
      expect(instance.body.position.z).toBeGreaterThan(zone.minZ);
      expect(instance.body.position.z).toBeLessThan(zone.maxZ);
    }
  });
});

function seededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function replayUntilSettled(session: ReturnType<typeof createBoardDiceTable>) {
  let stableCount = 0;
  for (let step = 0; step < 60 * 8; step++) {
    session.world.step(DICE_FIXED_DT);
    const stable = session.dice.every((instance) => isBodyStable(instance.body));
    stableCount = stable ? stableCount + 1 : 0;
    if (stableCount >= DICE_STABLE_FRAMES) return step + 1;
  }
  return 60 * 8;
}

describe("board-space dice physics", () => {
  const caravanObstacles: BoardObstacle[] = [
    // Caravan walls (16x12): 7,4; 8,4; 7,5; 5,8; 10,8; 9,2
    { x: -0.5, z: -1.5, radius: 0.48, height: 0.78, kind: "wall" },
    { x: 0.5, z: -1.5, radius: 0.48, height: 0.78, kind: "wall" },
    { x: -0.5, z: -0.5, radius: 0.48, height: 0.78, kind: "wall" },
    { x: -2.5, z: 2.5, radius: 0.48, height: 0.78, kind: "wall" },
    { x: 2.5, z: 2.5, radius: 0.48, height: 0.78, kind: "wall" },
    { x: 1.5, z: -3.5, radius: 0.48, height: 0.78, kind: "wall" },
    // Party & wolves cluster in mid-board
    { x: -3.5, z: 1.5, radius: 0.42, height: 0.9, kind: "mini" },
    { x: -2.5, z: 1.5, radius: 0.42, height: 0.9, kind: "mini" },
    { x: -1.5, z: 1.5, radius: 0.42, height: 0.9, kind: "mini" },
    { x: -0.5, z: 1.5, radius: 0.42, height: 0.9, kind: "mini" },
    { x: 0.5, z: 1.5, radius: 0.42, height: 0.9, kind: "mini" },
  ];

  test("boardDiceZone stays strictly inside the board perimeter", () => {
    const zone = boardDiceZone(16, 12);
    expect(zone.minX).toBeGreaterThan(-8);
    expect(zone.maxX).toBeLessThan(8);
    expect(zone.minZ).toBeGreaterThan(-6);
    expect(zone.maxZ).toBeLessThan(6);
  });

  test.each([3, 4, 6, 8, 10, 12, 20])(
    "d%s lands flat inside the 16x12 board with exact predetermined value",
    (sides) => {
      const target = sides === 3 ? 2 : Math.max(1, Math.min(sides, 16));
      const zone = boardDiceZone(16, 12);
      const size = boardDieSize(16, 12);
      const session = createBoardDiceTable(zone, caravanObstacles, BOARD_DICE_FLOOR_Y);
      planBoardDice(session, [{ sides, value: target }], size, {
        obstacles: caravanObstacles,
        yaw: Math.PI / 7,
        rng: seededRng(100 + sides),
      });

      const steps = replayUntilSettled(session);
      expect(steps).toBeLessThan(260);
      const instance = session.dice[0]!;
      expect(isRestingOnBoard(instance, zone, BOARD_DICE_FLOOR_Y, caravanObstacles)).toBe(true);
      expect(instance.body.position.y).toBeLessThan(BOARD_DICE_FLOOR_Y + dieCircumradius(instance.die));
      const rolled = getUpsideValue(
        instance.die,
        new Quaternion(
          instance.body.quaternion.x,
          instance.body.quaternion.y,
          instance.body.quaternion.z,
          instance.body.quaternion.w,
        ),
      );
      expect(rolled).toBe(target);
    },
  );

  test("multi-die board throw lands every die on its exact value clear of walls and minis", () => {
    const zone = boardDiceZone(16, 12);
    const size = boardDieSize(16, 12);
    const specs = [
      { sides: 20, value: 19 },
      { sides: 8, value: 7 },
      { sides: 6, value: 5 },
    ];
    const session = createBoardDiceTable(zone, caravanObstacles, BOARD_DICE_FLOOR_Y);
    planBoardDice(session, specs, size, {
      obstacles: caravanObstacles,
      focus: { x: 1, z: -1 },
      yaw: 0.9,
      rng: seededRng(4242),
    });

    replayUntilSettled(session);
    session.dice.forEach((instance, index) => {
      expect(isRestingOnBoard(instance, zone, BOARD_DICE_FLOOR_Y, caravanObstacles)).toBe(true);
      const rolled = getUpsideValue(
        instance.die,
        new Quaternion(
          instance.body.quaternion.x,
          instance.body.quaternion.y,
          instance.body.quaternion.z,
          instance.body.quaternion.w,
        ),
      );
      expect(rolled).toBe(specs[index]!.value);
    });
  });

  test("appending a damage die preserves the frozen attack die position and face", () => {
    const zone = boardDiceZone(16, 12);
    const size = boardDieSize(16, 12);
    const session = createBoardDiceTable(zone, caravanObstacles, BOARD_DICE_FLOOR_Y);
    planBoardDice(session, [{ sides: 20, value: 20 }], size, {
      obstacles: caravanObstacles,
      rng: seededRng(77),
    });
    replayUntilSettled(session);

    const attackDie = session.dice[0]!;
    const frozenPos = {
      x: attackDie.body.position.x,
      y: attackDie.body.position.y,
      z: attackDie.body.position.z,
    };
    const frozenQuat = {
      x: attackDie.body.quaternion.x,
      y: attackDie.body.quaternion.y,
      z: attackDie.body.quaternion.z,
      w: attackDie.body.quaternion.w,
    };
    freezeBody(attackDie.body);

    planBoardDice(session, [{ sides: 8, value: 6 }], size, {
      obstacles: caravanObstacles,
      rng: seededRng(88),
    });
    replayUntilSettled(session);

    expect(attackDie.body.position.x).toBe(frozenPos.x);
    expect(attackDie.body.position.y).toBe(frozenPos.y);
    expect(attackDie.body.position.z).toBe(frozenPos.z);
    expect(attackDie.body.quaternion.x).toBe(frozenQuat.x);
    expect(attackDie.body.quaternion.y).toBe(frozenQuat.y);
    expect(attackDie.body.quaternion.z).toBe(frozenQuat.z);
    expect(attackDie.body.quaternion.w).toBe(frozenQuat.w);

    const damageDie = session.dice[1]!;
    expect(isRestingOnBoard(damageDie, zone, BOARD_DICE_FLOOR_Y, caravanObstacles)).toBe(true);
    const damageRolled = getUpsideValue(
      damageDie.die,
      new Quaternion(
        damageDie.body.quaternion.x,
        damageDie.body.quaternion.y,
        damageDie.body.quaternion.z,
        damageDie.body.quaternion.w,
      ),
    );
    expect(damageRolled).toBe(6);
  });
});

describe("visual-only settlement of cocked dice", () => {
  test.each([4, 6, 8, 10, 12, 20])("d%s: low obstacle, tilted face, exact authoritative value and no relabel", sides => {
    const zone = boardDiceZone(16, 12);
    const low: BoardObstacle = { x: 0, z: 0, radius: 0.48, height: 0.18, kind: "wall" };
    const high: BoardObstacle = { x: 2, z: 0, radius: 0.5, height: 3, kind: "wall" };
    const obstacles = [low, high];
    const session = createBoardDiceTable(zone, obstacles);
    const value = sides - 1;
    const instance = addDie(session, sides, boardDieSize(16, 12));
    // Seeded starting body; obtain an exact legal orientation without changing labels.
    applyThrow(session, { position: { x: -3, y: 2, z: -2 }, quaternion: { x: 0.2, y: 0.3, z: 0.1, w: 0.9 }, velocity: { x: 0, y: 0, z: 0 }, angularVelocity: { x: 0, y: 0, z: 0 } }, instance);
    expect(accommodateBoardDie(session, instance, value, obstacles)).toBe(true);
    const labelsBefore = [...instance.die.faceValues, ...instance.die.vertexValues];

    // Force a physically stable-looking body supported by a low wall,
    // turned off its numbered face (speed zero is not sufficient).
    const q = new Quaternion(
      instance.body.quaternion.x, instance.body.quaternion.y, instance.body.quaternion.z, instance.body.quaternion.w,
    );
    q.premultiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 7));
    instance.body.quaternion.set(q.x, q.y, q.z, q.w);
    instance.body.position.set(low.x, session.floorY + dieCircumradius(instance.die) + 0.18, low.z);
    expect(isBodyStable(instance.body)).toBe(true);
    expect(isDieFlatOnFloor(instance, session.floorY)).toBe(false);
    expect(isRestingOnBoard(instance, zone, session.floorY, obstacles)).toBe(false);

    expect(accommodateBoardDie(session, instance, value, obstacles)).toBe(true);
    expect(isRestingOnBoard(instance, zone, session.floorY, obstacles)).toBe(true);
    expect(displaysBoardDieResult(instance, value)).toBe(true);
    expect([...instance.die.faceValues, ...instance.die.vertexValues]).toEqual(labelsBefore);
    for (const obstacle of obstacles) {
      expect(Math.hypot(instance.body.position.x - obstacle.x, instance.body.position.z - obstacle.z))
        .toBeGreaterThan(obstacle.radius + dieCircumradius(instance.die));
    }
  });

  test("a fully blocked board never removes a high obstacle or pretends there is a free pose", () => {
    const zone = boardDiceZone(3, 3);
    const obstacle: BoardObstacle = { x: 0, z: 0, radius: 4, height: 5, kind: "wall" };
    const session = createBoardDiceTable(zone, [obstacle]);
    const die = addDie(session, 20, boardDieSize(3, 3));
    const before = snapshotBody(die.body);
    const bodies = session.world.bodies.length;
    expect(accommodateBoardDie(session, die, 17, [obstacle])).toBe(false);
    expect(snapshotBody(die.body)).toEqual(before);
    expect(session.world.bodies).toHaveLength(bodies);
  });
});
