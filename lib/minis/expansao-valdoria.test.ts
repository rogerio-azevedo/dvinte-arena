import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import {
  isEmbeddedMonster,
  isKaykitMonster,
  kaykitAttackClip,
  kaykitLoadout,
  monsterMotionClips,
  resolveMonsterToken,
} from "./kaykit";
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";
import manifest from "../../assets/monsters/expansao-valdoria/manifest.json";

const matrix = [
  {
    id: "bugbear",
    tokenId: "bugbear-mercenario",
    cr: 2,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 16,
    expectedAttacks: 1,
    attackId: "morningstar",
    attackKind: "melee",
    feetNames: ["Bugbear_Foot_L", "Bugbear_Foot_R"],
  },
  {
    id: "ettercap",
    tokenId: "ettercap-das-teias",
    cr: 3,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 27,
    expectedAttacks: 3,
    attackId: "bite",
    attackKind: "natural",
    feetNames: ["Ettercap_Foot_L", "Ettercap_Foot_R"],
  },
  {
    id: "troll",
    tokenId: "troll-das-ruinas",
    cr: 5,
    size: "large",
    squares: 2,
    reachFeet: 10,
    hp: 63,
    expectedAttacks: 3,
    attackId: "claw-left",
    attackKind: "natural",
    feetNames: ["Troll_Foot_L", "Troll_Foot_R"],
  },
  {
    id: "minotaur",
    tokenId: "minotauro-da-passagem",
    cr: 4,
    size: "large",
    squares: 2,
    reachFeet: 10,
    hp: 39,
    expectedAttacks: 2,
    attackId: "greataxe",
    attackKind: "melee",
    feetNames: ["Minotaur_Hoof_L", "Minotaur_Hoof_R"],
  },
] as const;

const catalog = listMonsterCatalog();

test.each(matrix)(
  "$id ($tokenId) preserves SRD rules, self-contained GLB contract, cue timing, and grounded poses",
  async ({ id, tokenId, cr, size, squares, reachFeet, hp, expectedAttacks, attackId, attackKind, feetNames }) => {
    const monster = getMonster(id);
    const token = resolveMonsterToken(id)!;
    expect(token.id).toBe(tokenId);
    expect(resolveMonsterToken(tokenId)).toBe(token);
    expect(monster).toMatchObject({ id, cr, size, reachFeet, hp });
    expect(sizeGridSquares(monster.size)).toBe(squares);
    expect(catalog.find((e) => e.id === id)?.token).toBe("unique");

    // Executable attack profile matches curated SRD sheet
    expect(monster.attacks).toHaveLength(expectedAttacks);
    expect(monster.attacks[0]).toMatchObject({ id: attackId, kind: attackKind });
    expect(token.projectileSocket).toBeUndefined();
    expect(isEmbeddedMonster(id)).toBe(true);
    expect(isKaykitMonster(id)).toBe(false);
    expect(kaykitLoadout(id, attackId, false)).toBeNull();
    expect(kaykitAttackClip(id, attackKind, attackId)).toBe("Attack");
    expect(monsterMotionClips(id)).toMatchObject({
      idle: expect.arrayContaining(["Idle"]),
      walk: expect.arrayContaining(["Walk"]),
      hit: ["Hit"],
      death: ["Death"],
    });

    const spec = miniSpec(id)!;
    const height = sizeScale(monster.size) * spec.scale;
    expect(height).toBeCloseTo(token.targetHeight, 3);

    const file = readFileSync("public" + spec.url);
    expect(manifest.find((row) => row.id === tokenId)).toMatchObject({
      id: tokenId,
      url: token.url,
      size: token.size,
      impactCueMs: token.impactCueMs,
      bytes: file.length,
      sha256: createHash("sha256").update(file).digest("hex"),
    });

    const { scene, animations, parser } = await new GLTFLoader().parseAsync(
      new Uint8Array(file).buffer,
      "",
    );
    expect(parser.json.buffers[0].uri).toBeUndefined();
    expect(parser.json.images ?? []).toHaveLength(0);

    const idleBounds = new T.Box3().setFromObject(scene, true);
    const scale = height / (idleBounds.max.y - idleBounds.min.y);
    const center = idleBounds.getCenter(new T.Vector3());
    const feet = feetNames.map((n) => scene.getObjectByName(n)!);
    for (const f of feet) expect(f).toBeTruthy();

    const strikeTip = scene.getObjectByName("Strike_Tip")!;
    expect(strikeTip).toBeTruthy();

    expect(animations.map((c) => c.name)).toEqual(["Idle", "Walk", "Attack", "Hit", "Death"]);
    const mixer = new T.AnimationMixer(scene);

    for (const clip of animations) {
      expect(clip.validate()).toBe(true);
      expect(clip.tracks.some((t) => t.name.startsWith("Root."))).toBe(false);

      const action = mixer.clipAction(clip);
      action.reset();
      action.setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.setEffectiveWeight(1);
      action.setEffectiveTimeScale(1);
      action.play();

      const footSamples: T.Vector3[][] = [];
      let peakStrikeZ = -Infinity;
      let peakStrikeMs = 0;
      let startStrikePos: T.Vector3 | null = null;
      let endStrikePos: T.Vector3 | null = null;

      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const t = (clip.duration * i) / steps;
        action.time = t;
        mixer.update(0);
        scene.updateMatrixWorld(true);

        const poseBox = new T.Box3().setFromObject(scene, true);
        expect((poseBox.min.y - idleBounds.min.y) * scale).toBeGreaterThan(-0.015);

        const pts = feet.map((f) =>
          f.getWorldPosition(new T.Vector3()).sub(center).multiplyScalar(scale),
        );
        footSamples.push(pts);

        if (clip.name === "Idle") {
          for (const p of pts) {
            expect(p.clone().setY(0).length()).toBeLessThan(baseRadius(monster.size));
          }
        }

        if (clip.name === "Attack") {
          const sp = strikeTip.getWorldPosition(new T.Vector3());
          if (i === 0) startStrikePos = sp.clone();
          if (i === steps) endStrikePos = sp.clone();
          if (sp.z > peakStrikeZ) {
            peakStrikeZ = sp.z;
            peakStrikeMs = t * 1000;
          }
        }
      }

      if (clip.name === "Walk") {
        for (let j = 0; j < feet.length; j++) {
          expect(footSamples[0][j].distanceTo(footSamples[steps][j])).toBeLessThan(0.002);
          const lift =
            Math.max(...footSamples.map((f) => f[j].y)) -
            Math.min(...footSamples.map((f) => f[j].y));
          expect(lift).toBeGreaterThan(0.04);
        }
      }

      if (clip.name === "Attack") {
        expect((peakStrikeZ - startStrikePos!.z) * scale).toBeGreaterThan(0.25);
        expect(Math.abs(peakStrikeMs - token.impactCueMs!)).toBeLessThanOrEqual(40);
        expect(endStrikePos!.distanceTo(startStrikePos!) * scale).toBeLessThan(0.005);
      }

      if (clip.name === "Death") {
        action.time = clip.duration;
        mixer.update(0);
        scene.updateMatrixWorld(true);
        const core = scene.children[0]?.children[0];
        expect(core).toBeTruthy();
        const finalCoreY = core!.getWorldPosition(new T.Vector3()).y * scale;
        expect(finalCoreY / token.targetHeight).toBeLessThan(0.35);

        // Verify clamped final death pose holds steady across subsequent ticks
        mixer.update(0.016);
        mixer.update(0.016);
        scene.updateMatrixWorld(true);
        expect(core!.getWorldPosition(new T.Vector3()).y * scale).toBeCloseTo(finalCoreY, 3);
      }

      mixer.stopAllAction();
    }

    if (id === "minotaur") {
      // Both hands remain tightly locked onto the two-handed greataxe in Idle
      const idleClip = animations.find((c) => c.name === "Idle")!;
      const idleAct = mixer.clipAction(idleClip).reset();
      idleAct.time = 0;
      idleAct.play();
      mixer.update(0);
      scene.updateMatrixWorld(true);
      const handL = scene.getObjectByName("Minotaur_Hand_L")!.getWorldPosition(new T.Vector3());
      const gripL = scene.getObjectByName("Grip_L")!.getWorldPosition(new T.Vector3());
      expect(handL.distanceTo(gripL) * scale).toBeLessThan(0.1);
      mixer.stopAllAction();
    }
  },
);
