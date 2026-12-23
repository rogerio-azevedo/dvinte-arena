import { Group, Vector3 } from "three";
import { expect, test } from "vitest";
import { arrowPoint, poseArrow } from "./solar-projectile";

test.each([0.55, 1, 2.85, 12])("a level arrow stays shallow over %s squares", (range) => {
  const from = new Vector3(0, 0.5, 0);
  const to = new Vector3(range, 0.5, 0);
  const arrow = new Group();
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    poseArrow(arrow, from, to, t, 0.42);
    const direction = arrow.getWorldDirection(new Vector3());
    expect(direction.x).toBeGreaterThan(0.97);
    expect(Math.sign(direction.y)).toBe(Math.sign(0.5 - t));
  }
  expect(arrowPoint(from, to, 0.5).y - from.y).toBeLessThanOrEqual(0.45);
});

test.each([0.42, 0.6])("the %s arrow starts at the string and hits tip first", (length) => {
  const from = new Vector3(1, 0.76, 0.14);
  const to = new Vector3(-2, 1.51, -2.85);
  const arrow = new Group();
  poseArrow(arrow, from, to, 0, length);
  expect(arrow.position.distanceTo(from)).toBeLessThan(1e-6);
  poseArrow(arrow, from, to, 1, length);
  const tip = arrow.localToWorld(new Vector3(0, 0, length));
  expect(tip.distanceTo(to)).toBeLessThan(1e-6);
  const tangent = to.clone().sub(arrowPoint(from, to, 0.999)).normalize();
  expect(arrow.getWorldDirection(new Vector3()).dot(tangent)).toBeGreaterThan(0.999);
});
