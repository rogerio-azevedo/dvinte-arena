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
import manifest from "../../assets/monsters/criaturas-miticas/manifest.json";

const matrix = [
  {
    id: "owlbear",
    tokenId: "coruja-urso",
    cr: 4,
    size: "large",
    squares: 2,
    reachFeet: 5,
    hp: 52,
    expectedAttacks: 3,
    attackId: "claw-left",
    attackKind: "natural",
    visual: "melee",
    embeddedFlight: false,
    feetNames: ["Owlbear_Foot_L", "Owlbear_Foot_R"],
    strikeNode: "Strike_Tip",
    rangedSocket: undefined,
  },
  {
    id: "harpy",
    tokenId: "harpia",
    cr: 4,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 31,
    expectedAttacks: 1,
    attackId: "club",
    attackKind: "melee",
    visual: "melee",
    embeddedFlight: true,
    feetNames: ["Harpy_Foot_L", "Harpy_Foot_R"],
    strikeNode: "Strike_Tip",
    rangedSocket: undefined,
  },
  {
    id: "medusa",
    tokenId: "medusa",
    cr: 7,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 33,
    expectedAttacks: 1,
    attackId: "shortbow",
    attackKind: "ranged",
    visual: "bow",
    embeddedFlight: false,
    feetNames: ["Medusa_Foot_L", "Medusa_Foot_R"],
    strikeNode: "Arrow_Origin",
    rangedSocket: "Arrow_Origin",
  },
  {
    id: "shambling-mound",
    tokenId: "monte-ambulante",
    cr: 6,
    size: "large",
    squares: 2,
    reachFeet: 10,
    hp: 60,
    expectedAttacks: 1,
    attackId: "slam",
    attackKind: "natural",
    visual: "melee",
    embeddedFlight: false,
    feetNames: ["Mound_Foot_L", "Mound_Foot_R"],
    strikeNode: "Strike_Tip",
    rangedSocket: undefined,
  },
] as const;

const catalog = listMonsterCatalog();

test.each(matrix)(
  "$id ($tokenId) preserves SRD rules, self-contained GLB contract, cue timing, and grounded poses",
  async ({
    id,
    tokenId,
    cr,
    size,
    squares,
    reachFeet,
    hp,
    expectedAttacks,
    attackId,
    attackKind,
    visual,
    embeddedFlight,
    feetNames,
    strikeNode,
    rangedSocket,
  }) => {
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
    expect(token.projectileSocket).toBe(rangedSocket);
    expect(Boolean(token.embeddedFlight)).toBe(embeddedFlight);
    expect(isEmbeddedMonster(id)).toBe(true);
    expect(isKaykitMonster(id)).toBe(false);
    expect(kaykitLoadout(id, attackId, false)).toBeNull();
    expect(kaykitAttackClip(id, attackKind, attackId)).toBe("Attack");
    expect(attackVisual(id, attackKind, attackId)).toBe(visual);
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
      ...(token.impactCueMs !== undefined ? { impactCueMs: token.impactCueMs } : {}),
      ...(token.projectileReleaseMs !== undefined
        ? { projectileReleaseMs: token.projectileReleaseMs }
        : {}),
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

    const strikeObj = scene.getObjectByName(strikeNode)!;
    expect(strikeObj).toBeTruthy();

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
      let measuredReleaseMs: number | undefined;
      let releaseSocketPos: T.Vector3 | null = null;
      let wasArrowVisible = false;
      const arrowNode = rangedSocket ? scene.getObjectByName("Flecha_Arco") : null;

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
          const sp = strikeObj.getWorldPosition(new T.Vector3());
          if (i === 0) startStrikePos = sp.clone();
          if (i === steps) endStrikePos = sp.clone();
          if (sp.z > peakStrikeZ) {
            peakStrikeZ = sp.z;
            peakStrikeMs = t * 1000;
          }
          if (arrowNode) {
            const vis = arrowNode.scale.x > 0.5;
            if (wasArrowVisible && !vis && measuredReleaseMs === undefined) {
              measuredReleaseMs = t * 1000;
              releaseSocketPos = sp.clone().multiplyScalar(scale);
            }
            wasArrowVisible = vis;
          }
        }
      }

      if (clip.name === "Walk") {
        for (let j = 0; j < feet.length; j++) {
          expect(footSamples[0][j].distanceTo(footSamples[steps][j])).toBeLessThan(0.002);
          const lift =
            Math.max(...footSamples.map((f) => f[j].y)) -
            Math.min(...footSamples.map((f) => f[j].y));
          expect(lift).toBeGreaterThan(embeddedFlight ? 0.3 : 0.04);
        }
      }

      if (clip.name === "Attack") {
        expect(endStrikePos!.distanceTo(startStrikePos!) * scale).toBeLessThan(0.005);
        if (rangedSocket) {
          expect(measuredReleaseMs).toBeDefined();
          expect(Math.abs(measuredReleaseMs! - token.projectileReleaseMs!)).toBeLessThanOrEqual(30);
          expect(releaseSocketPos!.z).toBeGreaterThan(0.25);
          expect(releaseSocketPos!.y).toBeGreaterThan(0.5);
        } else {
          expect((peakStrikeZ - startStrikePos!.z) * scale).toBeGreaterThan(0.3);
          expect(Math.abs(peakStrikeMs - token.impactCueMs!)).toBeLessThanOrEqual(30);
        }
      }

      if (clip.name === "Death") {
        action.time = clip.duration;
        mixer.update(0);
        scene.updateMatrixWorld(true);
        const core = scene.children[0]?.children[0];
        expect(core).toBeTruthy();
        const finalCoreY = core!.getWorldPosition(new T.Vector3()).y * scale;
        expect(finalCoreY / token.targetHeight).toBeLessThan(0.35);

        // Clamped final death pose holds steady across subsequent ticks
        mixer.update(0.016);
        mixer.update(0.016);
        scene.updateMatrixWorld(true);
        expect(core!.getWorldPosition(new T.Vector3()).y * scale).toBeCloseTo(finalCoreY, 3);
      }

      mixer.stopAllAction();
    }

    if (id === "medusa") {
      // Confirm all 7 crown serpents are articulated and animate in Idle
      const idleClip = animations.find((c) => c.name === "Idle")!;
      const act = mixer.clipAction(idleClip).reset();
      act.play();
      for (let sIdx = 0; sIdx < 7; sIdx++) {
        const snakeHead = scene.getObjectByName(`Snake_${sIdx}_Head`)!;
        expect(snakeHead).toBeTruthy();
        act.time = 0;
        mixer.update(0);
        scene.updateMatrixWorld(true);
        const p0 = snakeHead.getWorldPosition(new T.Vector3());
        act.time = idleClip.duration * 0.25;
        mixer.update(0);
        scene.updateMatrixWorld(true);
        const p1 = snakeHead.getWorldPosition(new T.Vector3());
        expect(p0.distanceTo(p1) * scale).toBeGreaterThan(0.005);
      }
      mixer.stopAllAction();
    }
  },
);

test("preserves all four Codex legendary beast tokens alongside this batch without altering unmapped monsters", () => {
  for (const codexId of ["five-headed-hydra", "chimera", "wyvern", "bulette"]) {
    const token = resolveMonsterToken(codexId);
    expect(token?.id).toBe(codexId);
    expect(miniSpec(codexId)?.url).toBe(`/minis/tokens/monsters/${codexId}.glb`);
    expect(catalog.find((e) => e.id === codexId)?.token).toBe("unique");
  }
  expect(resolveMonsterToken("prismatic-dragon-young-adult")).toBeUndefined();
  expect(miniSpec("prismatic-dragon-young-adult")?.url).toBe(KAYKIT_GENERIC_ENEMY);
});
