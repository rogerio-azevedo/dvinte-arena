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
import manifest from "../../assets/monsters/extraplanares/manifest.json";

const matrix = [
  {
    id: "hellhound",
    tokenId: "cao-infernal",
    cr: 3,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 22,
    attackId: "bite",
    attackKind: "natural",
    embeddedFlight: false,
    expectedClips: ["Idle", "Walk", "Attack", "Dragon_Breath", "Hit", "Death"],
    breathSocket: "Spell_Origin",
    feetNames: [
      "Hellhound_Paw_FL",
      "Hellhound_Paw_FR",
      "Hellhound_Paw_BL",
      "Hellhound_Paw_BR",
    ],
  },
  {
    id: "barghest",
    tokenId: "barghest",
    cr: 4,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 33,
    attackId: "bite",
    attackKind: "natural",
    embeddedFlight: false,
    expectedClips: ["Idle", "Walk", "Attack", "Hit", "Death"],
    breathSocket: undefined,
    feetNames: [
      "Barghest_Paw_FL",
      "Barghest_Paw_FR",
      "Barghest_Paw_BL",
      "Barghest_Paw_BR",
    ],
  },
  {
    id: "chain-devil",
    tokenId: "diabo-das-correntes",
    cr: 6,
    size: "medium",
    squares: 1,
    reachFeet: 5,
    hp: 52,
    attackId: "chain",
    attackKind: "melee",
    embeddedFlight: false,
    expectedClips: ["Idle", "Walk", "Attack", "Hit", "Death"],
    breathSocket: undefined,
    feetNames: ["ChainDevil_Foot_L", "ChainDevil_Foot_R"],
  },
  {
    id: "vrock",
    tokenId: "vrock",
    cr: 9,
    size: "large",
    squares: 2,
    reachFeet: 10,
    hp: 115,
    attackId: "claw",
    attackKind: "natural",
    embeddedFlight: true,
    expectedClips: ["Idle", "Walk", "Attack", "Hit", "Death"],
    breathSocket: undefined,
    feetNames: ["Vrock_Foot_L", "Vrock_Foot_R"],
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
    attackId,
    attackKind,
    embeddedFlight,
    expectedClips,
    breathSocket,
    feetNames,
  }) => {
    const monster = getMonster(id);
    const token = resolveMonsterToken(id)!;
    expect(token.id).toBe(tokenId);
    expect(resolveMonsterToken(tokenId)).toBe(token);
    expect(monster).toMatchObject({ id, cr, size, reachFeet, hp, type: "Outsider" });
    expect(sizeGridSquares(monster.size)).toBe(squares);
    expect(catalog.find((e) => e.id === id)?.token).toBe("unique");

    // Executable attack profile matches sheet exactly (no invented unsupported mechanics)
    expect(monster.attacks).toHaveLength(1);
    expect(monster.attacks[0]).toMatchObject({ id: attackId, kind: attackKind });
    expect(Boolean(token.embeddedFlight)).toBe(embeddedFlight);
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

    if (breathSocket) {
      expect(monster.abilitiesSpec?.some((a) => a.id === "hellhound-breath")).toBe(true);
      expect(token.breathVisual).toBe("fire");
      expect(token.projectileSocket).toBe(breathSocket);
      expect(token.breathReleaseMs).toBeGreaterThan(0);
      expect(kaykitAttackClip(id, "ranged", "hellhound-breath")).toBe("Dragon_Breath");
      expect(attackVisual(id, "ranged", "hellhound-breath")).toBe("spell");
    } else {
      expect(token.projectileSocket).toBeUndefined();
      expect(token.spellReleaseMs).toBeUndefined();
      expect(token.breathVisual).toBeUndefined();
    }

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

    expect(animations.map((c) => c.name)).toEqual([...expectedClips]);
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
          expect(lift).toBeGreaterThan(embeddedFlight ? 0.35 : 0.04);
        }
      }

      if (clip.name === "Attack") {
        expect((peakStrikeZ - startStrikePos!.z) * scale).toBeGreaterThan(0.3);
        expect(Math.abs(peakStrikeMs - token.impactCueMs!)).toBeLessThanOrEqual(25);
        expect(endStrikePos!.distanceTo(startStrikePos!) * scale).toBeLessThan(0.005);
      }

      if (clip.name === "Death") {
        action.time = clip.duration;
        mixer.update(0);
        scene.updateMatrixWorld(true);
        const core = scene.children[0]?.children[0];
        expect(core).toBeTruthy();
        const finalCoreY = core!.getWorldPosition(new T.Vector3()).y * scale;
        expect(finalCoreY / token.targetHeight).toBeLessThan(0.36);

        // Clamped final death pose holds steady across subsequent ticks
        mixer.update(0.016);
        mixer.update(0.016);
        scene.updateMatrixWorld(true);
        expect(core!.getWorldPosition(new T.Vector3()).y * scale).toBeCloseTo(finalCoreY, 3);
      }

      mixer.stopAllAction();
    }

    if (id === "hellhound") {
      // Confirm Spell_Origin socket and wide jaw opening during Dragon_Breath
      const socket = scene.getObjectByName("Spell_Origin")!;
      const jaw = scene.getObjectByName("Hellhound_Jaw")!;
      expect(socket).toBeTruthy();
      expect(jaw).toBeTruthy();
      const breathClip = animations.find((c) => c.name === "Dragon_Breath")!;
      const act = mixer.clipAction(breathClip).reset();
      act.play();
      act.time = 0;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      const jawStart = jaw.rotation.x;
      act.time = token.breathReleaseMs! / 1000;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      const socketAtRelease = socket.getWorldPosition(new T.Vector3()).multiplyScalar(scale);
      expect(jaw.rotation.x).toBeGreaterThan(jawStart + 0.4);
      expect(socketAtRelease.z).toBeGreaterThan(0.35);
      expect(socketAtRelease.y).toBeGreaterThan(0.25);
      mixer.stopAllAction();
    }

    if (id === "chain-devil") {
      // Confirm 4-segment barbed whip-chain articulates and lashes straight forward in Attack
      const tipSeg = scene.getObjectByName("Chain_R_3")!;
      expect(tipSeg).toBeTruthy();
      for (let seg = 0; seg < 4; seg++) {
        expect(scene.getObjectByName(`Chain_R_${seg}`)).toBeTruthy();
      }
      const atkClip = animations.find((c) => c.name === "Attack")!;
      const act = mixer.clipAction(atkClip).reset();
      act.play();
      act.time = 0;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      const p0 = strikeTip.getWorldPosition(new T.Vector3());
      act.time = token.impactCueMs! / 1000;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      const pPeak = strikeTip.getWorldPosition(new T.Vector3());
      expect((pPeak.z - p0.z) * scale).toBeGreaterThan(0.65);
      mixer.stopAllAction();
    }

    if (id === "vrock") {
      // Confirm articulated 2-segment wings flap strongly during visual Walk cycle
      const wingL = scene.getObjectByName("Vrock_WingOuter_L")!;
      const wingR = scene.getObjectByName("Vrock_WingOuter_R")!;
      expect(wingL).toBeTruthy();
      expect(wingR).toBeTruthy();
      const walkClip = animations.find((c) => c.name === "Walk")!;
      const act = mixer.clipAction(walkClip).reset();
      act.play();
      const wingYs: number[] = [];
      for (let i = 0; i <= 24; i++) {
        act.time = (walkClip.duration * i) / 24;
        mixer.update(0);
        scene.updateMatrixWorld(true);
        wingYs.push(wingL.getWorldPosition(new T.Vector3()).y * scale);
      }
      expect(Math.max(...wingYs) - Math.min(...wingYs)).toBeGreaterThan(0.45);
      mixer.stopAllAction();
    }
  },
);

test("maps greater-barghest to Large 2x2 scale while preserving unrelated fiends, wolves, and Codex giants", () => {
  const greater = getMonster("greater-barghest");
  const token = resolveMonsterToken("greater-barghest")!;
  const spec = miniSpec("greater-barghest")!;
  expect(greater).toMatchObject({ id: "greater-barghest", cr: 5, size: "large", reachFeet: 5, hp: 67 });
  expect(sizeGridSquares(greater.size)).toBe(2);
  expect(token.id).toBe("barghest");
  expect(catalog.find((e) => e.id === "greater-barghest")?.token).toBe("unique");
  expect(spec.url).toBe("/minis/tokens/monsters/barghest.glb");
  expect(spec.height).toBe(sizeScale("large"));
  expect(spec.height * spec.scale).toBeCloseTo(1.35, 2);
  expect(kaykitAttackClip("greater-barghest", "natural", "bite")).toBe("Attack");

  // Lote 31 outsiders now resolve to their own dedicated models (never aliased to barghest/hellhound)
  for (const ownId of ["hellcat", "hound-archon"]) {
    expect(resolveMonsterToken(ownId)?.id).toBe(ownId);
    expect(miniSpec(ownId)?.url).toBe(`/minis/tokens/monsters/${ownId}.glb`);
  }

  // Unrelated epic creatures not yet built remain generic (balor and angel-astral-deva now have Lote 39 unique GLBs)
  for (const ownId of ["balor", "angel-astral-deva"]) {
    expect(resolveMonsterToken(ownId)?.id).toBe(ownId);
    expect(miniSpec(ownId)?.url).toBe(`/minis/tokens/monsters/${ownId}.glb`);
  }
  for (const untouchedId of ["prismatic-dragon-young-adult"]) {
    expect(resolveMonsterToken(untouchedId)).toBeUndefined();
    expect(miniSpec(untouchedId)?.url).toBe(KAYKIT_GENERIC_ENEMY);
  }

  // Existing wolves and Codex giants remain untouched
  expect(resolveMonsterToken("wolf")?.id).toBe("lobo-cinzento");
  expect(resolveMonsterToken("dire-wolf")?.id).toBe("lobo-atroz");
  expect(resolveMonsterToken("worg")?.id).toBe("worg");
  for (const giantId of ["hill-giant", "stone-giant", "frost-giant", "fire-giant"]) {
    expect(resolveMonsterToken(giantId)?.id).toBe(giantId);
    expect(miniSpec(giantId)?.url).toBe(`/minis/tokens/monsters/${giantId}.glb`);
  }
});
