import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { VERTICAL_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import type { ArenaMap } from "@/lib/rules/types";
import {
  buildTerrainGeometry,
  elevationToWorldY,
  rampSlopeAt,
  surfaceWorldY,
  terrainDiceObstacles,
  terrainLayoutKey,
} from "./terrain-scene";

describe("terrain-scene 3D helpers and fallback calibration", () => {
  it("maps discrete feet elevations to exact world Y and keeps flat maps at Y = 0", () => {
    const flat: ArenaMap = { width: 10, height: 10, walls: ["3,3"] };
    expect(surfaceWorldY(flat, { x: 4, y: 4 })).toBe(0);
    expect(terrainLayoutKey(flat)).toBe("");
    expect(terrainDiceObstacles(flat)).toEqual([]);

    expect(elevationToWorldY(4)).toBeCloseTo(0.8, 5);
    expect(elevationToWorldY(5)).toBeCloseTo(1.0, 5);
    expect(elevationToWorldY(10)).toBeCloseTo(2.0, 5);

    expect(surfaceWorldY(VERTICAL_ARENA_MAP, { x: 4, y: 6 })).toBe(0);
    expect(surfaceWorldY(VERTICAL_ARENA_MAP, { x: 5, y: 6 })).toBeCloseTo(0.8, 5); // 4 ft crate
    expect(surfaceWorldY(VERTICAL_ARENA_MAP, { x: 8, y: 2 })).toBeCloseTo(1.0, 5); // 5 ft ledge
    expect(surfaceWorldY(VERTICAL_ARENA_MAP, { x: 10, y: 8 })).toBeCloseTo(2.0, 5); // 10 ft tower

    // Ramp cell (7,2) slopes 0 -> 5 ft, mid-slope Y = 0.5
    const ramp = rampSlopeAt(VERTICAL_ARENA_MAP, { x: 7, y: 2 });
    expect(ramp).not.toBeNull();
    expect(ramp!.dx).toBe(1);
    expect(ramp!.dz).toBe(0);
    expect(surfaceWorldY(VERTICAL_ARENA_MAP, { x: 7, y: 2 })).toBeCloseTo(0.5, 5);
    expect(terrainLayoutKey(VERTICAL_ARENA_MAP)).toBe("t1:arena-vertical-v1");
  });

  it("emits calibrated 3D dice obstacles for every solid and preserves exact fallback crate height on GLTF 404", async () => {
    const obstacles = terrainDiceObstacles(VERTICAL_ARENA_MAP);
    expect(obstacles.length).toBe(VERTICAL_ARENA_MAP.terrainLayout!.solids.length);
    const towerObs = obstacles.find((o) => o.height >= 2.0);
    expect(towerObs).toBeDefined();

    const group = new THREE.Group();
    const built = buildTerrainGeometry(
      group,
      VERTICAL_ARENA_MAP,
      () => true,
      async () => {
        throw new Error("404 simulated");
      },
    );
    await built.ready;

    // Occluders created for every elevated surface (2 crates + 6 ledge tiles + 1 tower = 9)
    expect(built.occluders).toHaveLength(9);
    // Crates, ledges, ramps, rungs and occluders are all mounted in group
    expect(group.children.length).toBeGreaterThan(built.occluders.length);

    // Check crate fallback world bounding box top is calibrated to 0.8 (4 ft)
    group.updateMatrixWorld(true);
    const crateOccluder = built.occluders.find(
      (mesh) => mesh.userData.surfaceCell?.x === 5 && mesh.userData.surfaceCell?.y === 6,
    )!;
    expect(crateOccluder).toBeDefined();
    const crateBox = new THREE.Box3().setFromObject(crateOccluder);
    expect(crateBox.max.y).toBeCloseTo(0.78, 2);
  });
});
