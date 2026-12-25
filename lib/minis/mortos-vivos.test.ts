import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import {
  KAYKIT_GENERIC_ENEMY,
  attackVisual,
  isEmbeddedMonster,
  isKaykitMonster,
  kaykitAttackClip,
  kaykitLoadout,
  monsterMotionClips,
  resolveMonsterToken,
} from "./kaykit";
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";
import manifest from "../../assets/monsters/mortos-vivos/manifest.json";

const matrix = [
  {
    id: "mummy",
    tokenId: "mumia",
    cr: 5,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 55,
    attackId: "slam",
    attackKind: "natural",
    feetNames: ["Mummy_Foot_L", "Mummy_Foot_R"],
  },
  {
    id: "wight",
    tokenId: "wight",
    cr: 3,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 26,
    attackId: "slam",
    attackKind: "natural",
    feetNames: ["Wight_Foot_L", "Wight_Foot_R"],
  },
  {
    id: "bodak",
    tokenId: "bodak",
    cr: 8,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 58,
    attackId: "slam",
    attackKind: "natural",
    feetNames: ["Bodak_Foot_L", "Bodak_Foot_R"],
  },
  {
    id: "mohrg",
    tokenId: "mohrg",
    cr: 8,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 91,
    attackId: "slam",
    attackKind: "natural",
    feetNames: ["Mohrg_Foot_L", "Mohrg_Foot_R"],
  },
] as const;

const catalog = listMonsterCatalog();

test.each(matrix)(
  "$id ($tokenId) preserves SRD rules, self-contained GLB contract, cue timing, and grounded poses",
  async ({ id, tokenId, cr, size, squares, reachFeet, hp, attackId, attackKind, feetNames }) => {
    const monster = getMonster(id);
    const token = resolveMonsterToken(id)!;
    expect(token.id).toBe(tokenId);
    expect(resolveMonsterToken(tokenId)).toBe(token);
    expect(monster).toMatchObject({ id, cr, size, reachFeet, hp, undead: true });
    expect(sizeGridSquares(monster.size)).toBe(squares);
    expect(catalog.find((e) => e.id === id)?.token).toBe("unique");

    // Executable attack profile matches sheet (unarmed/natural slam, no invented gaze/paralysis projectile)
    expect(monster.attacks).toHaveLength(1);
    expect(monster.attacks[0]).toMatchObject({ id: attackId, kind: attackKind });
    expect(token.projectileSocket).toBeUndefined();
    expect(token.spellReleaseMs).toBeUndefined();
    expect(isEmbeddedMonster(id)).toBe(true);
    expect(isKaykitMonster(id)).toBe(false);
    expect(kaykitLoadout(id, attackId, false)).toBeNull();
    expect(kaykitAttackClip(id, attackKind, attackId)).toBe("Attack");
    expect(attackVisual(id, attackKind, attackId)).toBe("melee");
    expect(monsterMotionClips(id)).toMatchObject({
      idle: expect.arrayContaining(["Idle"]),
      walk: expect.arrayContaining(["Walk"]),
      hit: ["Hit"],
      death: ["Death"],
    });

    const spec = miniSpec(id)!;
    expect(spec.elevation).toBeUndefined();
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

      const steps = 60;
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
        expect((peakStrikeZ - startStrikePos!.z) * scale).toBeGreaterThan(0.3);
        expect(Math.abs(peakStrikeMs - token.impactCueMs!)).toBeLessThanOrEqual(30);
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

    if (id === "mohrg") {
      // Confirm 3-joint articulated purple tongue animates cleanly in Idle and lashes forward in Attack
      const tongueTip = scene.getObjectByName("Mohrg_Tongue_2")!;
      expect(tongueTip).toBeTruthy();
      const atkClip = animations.find((c) => c.name === "Attack")!;
      const act = mixer.clipAction(atkClip).reset();
      act.play();
      act.time = 0;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      const p0 = tongueTip.getWorldPosition(new T.Vector3());
      act.time = atkClip.duration * 0.46;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      const pPeak = tongueTip.getWorldPosition(new T.Vector3());
      expect((pPeak.z - p0.z) * scale).toBeGreaterThan(0.12);
      mixer.stopAllAction();
    }
  },
);

test("keeps remaining epic dragon sentinel generic and preserves unique lord/epic undead and aberration models", () => {
  for (const untouchedId of [
    "prismatic-dragon-young-adult",
  ]) {
    expect(resolveMonsterToken(untouchedId)).toBeUndefined();
    expect(miniSpec(untouchedId)?.url).toBe(KAYKIT_GENERIC_ENEMY);
  }
  expect(resolveMonsterToken("mummy-lord-10th-level-cleric")?.id).toBe("mummy-lord-10th-level-cleric");
  expect(miniSpec("mummy-lord-10th-level-cleric")?.url).toBe("/minis/tokens/monsters/mummy-lord-10th-level-cleric.glb");
  expect(resolveMonsterToken("winterwight")?.id).toBe("winterwight");
  expect(miniSpec("winterwight")?.url).toBe("/minis/tokens/monsters/winterwight.glb");
  for (const id of ["aboleth", "chuul", "otyugh", "roper"]) {
    expect(resolveMonsterToken(id)?.id).toBe(id);
    expect(miniSpec(id)?.url).toBe(`/minis/tokens/monsters/${id}.glb`);
  }
  // Preserves prior undead tokens distinctly
  expect(resolveMonsterToken("human-warrior-skeleton")?.id).toBe("esqueleto-da-vigilia");
  expect(resolveMonsterToken("ghoul")?.id).toBe("carnical");
  expect(resolveMonsterToken("spectre")?.id).toBe("espectro");
  expect(resolveMonsterToken("human-commoner-zombie")?.id).toBe("zumbi-humano");
});
