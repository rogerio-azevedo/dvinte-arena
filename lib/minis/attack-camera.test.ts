import { describe, expect, test } from "vitest";
import { attackCameraPose } from "./attack-camera";

describe("attackCameraPose", () => {
  test("looks between the attacker and the target", () => {
    const pose = attackCameraPose({ x: -2, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    expect(pose.lookAt.x).toBeCloseTo(-1);
    expect(pose.lookAt.z).toBeCloseTo(0);
    expect(pose.lookAt.y).toBeGreaterThan(0.3);
  });

  test("comes closer and lower than the overhead play camera", () => {
    const pose = attackCameraPose({ x: 1, y: 0, z: 1 }, { x: 2, y: 0, z: 1 });
    const dx = pose.position.x - pose.lookAt.x;
    const dy = pose.position.y - pose.lookAt.y;
    const dz = pose.position.z - pose.lookAt.z;
    const distance = Math.hypot(dx, dy, dz);
    expect(distance).toBeLessThan(8);
    expect(dy).toBeGreaterThan(0);
    expect(dz).toBeGreaterThan(dy);
  });

  test("pulls back when the two miniatures are far apart", () => {
    const close = attackCameraPose({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    const far = attackCameraPose({ x: 0, y: 0, z: 0 }, { x: 6, y: 0, z: 0 });
    const closeDist = Math.hypot(
      close.position.x - close.lookAt.x,
      close.position.y - close.lookAt.y,
      close.position.z - close.lookAt.z,
    );
    const farDist = Math.hypot(
      far.position.x - far.lookAt.x,
      far.position.y - far.lookAt.y,
      far.position.z - far.lookAt.z,
    );
    expect(farDist).toBeGreaterThan(closeDist);
  });
});
