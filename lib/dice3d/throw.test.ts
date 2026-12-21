import { describe, expect, test } from "vitest";
import { Quaternion } from "three";
import { getUpsideValue, shiftUpperValue } from "./polyhedra";
import {
  addDie,
  applyThrow,
  createDefaultThrow,
  createDiceTable,
  createDiceWorld,
  createThrow,
  DEFAULT_DICE_ZONE,
  restoreBody,
  simulateUntilStable,
  snapshotBody,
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
