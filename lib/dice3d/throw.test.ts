import { describe, expect, test } from "vitest";
import { Quaternion } from "three";
import { getUpsideValue, shiftUpperValue } from "./d20";
import {
  applyThrow,
  createDefaultThrow,
  createDiceWorld,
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
    expect(travelX(session)).toBeGreaterThan(10);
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
    expect(Math.abs(session.body.position.x)).toBeLessThan(11);
    expect(Math.abs(session.body.position.z)).toBeLessThan(9);
  });
});
