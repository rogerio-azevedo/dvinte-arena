import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { test, expect } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";
import { kaykitAttackClip, resolveMonsterToken } from "./kaykit";
import manifest from "../../assets/monsters/batch6/manifest.json";

const matrix = [
  ["worg", 2, 1, 4, "bite"],
  ["ankheg", 3, 2, 6, "bite"],
  ["griffon", 4, 2, 4, "bite"],
  ["basilisk", 5, 1, 8, "bite"],
  ["manticore", 5, 2, 4, "claw"],
] as const;
const entries = listMonsterCatalog();
test.each(matrix)(
  "%s uses its canonical footprint, contact cue and grounded poses",
  async (id, cr, squares, legs, attack) => {
    const monster = getMonster(id);
    const token = resolveMonsterToken(id)!;
    expect(monster.cr).toBe(cr);
    expect(monster.size).toBe(token.size);
    expect(sizeGridSquares(monster.size)).toBe(squares);
    expect(entries.find((e) => e.id === id)?.token).toBe("unique");
    expect(monster.attacks[0]).toMatchObject({ id: attack, kind: "natural" });
    expect(token.projectileSocket).toBeUndefined();
    expect(kaykitAttackClip(id, "natural", attack)).toBe("Attack");
    const spec = miniSpec(id)!;
    const height = sizeScale(monster.size) * spec.scale;
    expect(height).toBeCloseTo(token.targetHeight);
    const file = readFileSync("public" + spec.url);
    expect(manifest.find((row) => row.id === id)).toMatchObject({
      ...token,
      bytes: file.length,
      sha256: createHash("sha256").update(file).digest("hex"),
    });
    const { scene, animations, parser } = await new GLTFLoader().parseAsync(
      new Uint8Array(file).buffer,
      "",
    );
    expect(parser.json.buffers[0].uri).toBeUndefined();
    expect(parser.json.images ?? []).toHaveLength(0);
    const bounds = new T.Box3().setFromObject(scene);
    const scale = height / (bounds.max.y - bounds.min.y);
    const center = bounds.getCenter(new T.Vector3());
    const mix = new T.AnimationMixer(scene);
    const feet: T.Object3D[] = [];
    scene.traverse((n) => {
      if (n.name.startsWith("Paw")) feet.push(n);
    });
    expect(feet).toHaveLength(legs);
    expect(animations.map((c) => c.name)).toEqual([
      "Idle",
      "Walk",
      "Attack",
      "Hit",
      "Death",
    ]);
    for (const clip of animations) {
      expect(clip.validate()).toBe(true);
      expect(clip.tracks.some((t) => t.name.startsWith("Root."))).toBe(false);
      if (clip.name === "Attack")
        expect(clip.duration * 500).toBeCloseTo(token.impactCueMs!, 2);
      const action = mix.clipAction(clip).setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const samples: T.Vector3[][] = [];
      const extent: number[] = [];
      for (let i = 0; i <= 24; i++) {
        mix.setTime((clip.duration * i) / 24);
        scene.updateMatrixWorld(true);
        const pose = new T.Box3().setFromObject(scene, true);
        expect((pose.min.y - bounds.min.y) * scale).toBeGreaterThan(-0.01);
        extent.push(pose.max.z);
        const points = feet.map((f) =>
          f.getWorldPosition(new T.Vector3()).sub(center).multiplyScalar(scale),
        );
        samples.push(points);
        if (clip.name === "Idle")
          for (const p of points)
            expect(p.clone().setY(0).length()).toBeLessThan(
              baseRadius(monster.size),
            );
      }
      if (clip.name === "Walk") {
        for (let j = 0; j < legs; j++) {
          expect(samples[0][j].distanceTo(samples[24][j])).toBeLessThan(0.0001);
          expect(
            Math.max(...samples.map((f) => f[j].y)) -
              Math.min(...samples.map((f) => f[j].y)),
          ).toBeGreaterThan(token.embeddedFlight ? 0.4 : 0.04);
        }
      }
      if (clip.name === "Attack")
        expect(extent[12]).toBeGreaterThan(extent[0] + 0.15);
      mix.stopAllAction();
    }
  },
);
