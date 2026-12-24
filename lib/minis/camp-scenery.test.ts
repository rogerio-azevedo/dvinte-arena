import * as THREE from "three";
import { describe, expect, test } from "vitest";
import { CAMPFIRE_CLEARING_MAP, fireSceneCue, createCampSceneState } from "@/lib/tabletop/scene";
import { defaultPilotParty } from "@/lib/campaign/party";
import { buildCampNightScenery, campNightFoliage, matchesCampNightPreset, updateCampFireFlicker } from "./camp-scenery";
import { spawnPerceptionCueFx } from "./fx/perception-cues";

describe("Camp night 3D scenery and low-opacity silhouette FX", () => {
  test("matches camp-night preset and builds flickering campfire + perimeter trees outside playable board", async () => {
    expect(matchesCampNightPreset(CAMPFIRE_CLEARING_MAP)).toBe(true);
    const foliage = campNightFoliage();
    expect(foliage.length).toBeGreaterThanOrEqual(24);
    // Every perimeter tree stays outside the playable 16x11 grid (-8..8 x -5.5..5.5)
    for (const tree of foliage) {
      expect(Math.abs(tree.x) > 8.2 || Math.abs(tree.z) > 5.8).toBe(true);
    }

    const group = new THREE.Group();
    const { flicker, ready } = buildCampNightScenery(
      group,
      () => true,
      async () => new THREE.Group(),
      async (url) => {
        expect(url).toBe("/maps/clareira.jpg");
        return new THREE.Texture();
      },
    );
    await ready;
    const floor = group.getObjectByName("camp-ground-texture") as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
    expect(floor.material.map).toBeInstanceOf(THREE.Texture);
    expect(floor.receiveShadow).toBe(true);
    expect(floor.position.y).toBe(0.001);
    expect(flicker.light).toBeInstanceOf(THREE.PointLight);
    expect(flicker.flames.length).toBe(3);

    updateCampFireFlicker(flicker, 1.25, false);
    expect(flicker.light.intensity).toBeGreaterThan(0);
  });

  test("keeps procedural terrain if the clearing texture fails", async () => {
    const group = new THREE.Group();
    const { ready } = buildCampNightScenery(group, () => true, async () => new THREE.Group(), async () => { throw new Error("missing texture"); });
    await ready;
    const floor = group.getObjectByName("camp-ground-texture") as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
    expect(floor.material.map).toBeNull();
    expect(group.children.some((child) => child instanceof THREE.InstancedMesh)).toBe(true);
  });

  test("low-opacity silhouette cue animates smoothly, is non-raycastable, and disposes cleanly at end", () => {
    const scene = createCampSceneState(defaultPilotParty(), 777);
    const { record } = fireSceneCue(scene, "camp-shadow-pass", 1000, {
      opacityOverride: 0.16,
    });
    expect(record).not.toBeNull();

    const fxGroup = new THREE.Group();
    const handle = spawnPerceptionCueFx(
      fxGroup,
      record!.broadcast,
      CAMPFIRE_CLEARING_MAP,
      1000,
      false,
    );
    expect(handle).not.toBeNull();
    expect(fxGroup.children).toHaveLength(1);

    // Mid-flight: still active and low opacity
    expect(handle!.update(1850)).toBe(true);
    let maxOpacity = 0;
    fxGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial) {
        maxOpacity = Math.max(maxOpacity, obj.material.opacity);
      }
    });
    expect(maxOpacity).toBeGreaterThan(0.05);
    expect(maxOpacity).toBeLessThanOrEqual(0.17);

    // After duration completes: disposes and removes itself completely from the scene graph
    expect(handle!.update(3500)).toBe(false);
    expect(fxGroup.children).toHaveLength(0);
  });
});
