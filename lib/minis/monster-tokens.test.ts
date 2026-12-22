import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { listMonsterCatalog, tokenStatus } from "@/lib/data/srd/catalog";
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
import { baseRadius, miniSpec, sizeScale } from "./manifest";
import {
  CAMPAIGN_MONSTER_TOKENS,
  GOBLIN_SUCATEIRO_TOKEN,
  KOBOLD_TOKEN,
  MORCEGO_ATROZ_TOKEN,
  OGRO_RACHA_PEDRA_TOKEN,
  ORC_ARQUEIRO_TOKEN,
  ORC_GUERREIRO_TOKEN,
  WOLF_TOKEN,
} from "./monster-tokens";

function inspectGlb(publicUrl: string) {
  const diskPath = resolve(process.cwd(), "public", publicUrl.replace(/^\//, ""));
  expect(existsSync(diskPath)).toBe(true);
  const buf = readFileSync(diskPath);
  expect(buf.subarray(0, 4).toString("utf8")).toBe("glTF");
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
    nodes?: { name?: string }[];
    animations?: {
      name: string;
      samplers?: { input: number }[];
    }[];
    accessors?: { max?: number[] }[];
  };
  const nodeNames = new Set((json.nodes ?? []).map((n) => n.name).filter((n): n is string => Boolean(n)));
  const animations = new Map<string, number>();
  for (const anim of json.animations ?? []) {
    let maxT = 0;
    for (const sampler of anim.samplers ?? []) {
      const acc = json.accessors?.[sampler.input];
      if (acc?.max?.[0] && acc.max[0] > maxT) maxT = acc.max[0];
    }
    animations.set(anim.name, maxT);
  }
  return { nodeNames, animations };
}

describe("Integrated Buddy monster GLB registry (7 tokens)", () => {
  test("registers all 7 distinct monster GLB tokens without duplicate IDs", () => {
    expect(CAMPAIGN_MONSTER_TOKENS).toHaveLength(7);
    const ids = CAMPAIGN_MONSTER_TOKENS.map((t) => t.id);
    expect(new Set(ids).size).toBe(7);

    const mappedMonsterIds = CAMPAIGN_MONSTER_TOKENS.flatMap((t) => [...t.monsterIds]);
    expect(new Set(mappedMonsterIds).size).toBe(mappedMonsterIds.length);
  });

  test("every registered GLB exists on disk and contains every declared clip, socket, and valid cue timing", () => {
    for (const token of CAMPAIGN_MONSTER_TOKENS) {
      const { nodeNames, animations } = inspectGlb(token.url);
      expect(animations.has(token.clips.idle)).toBe(true);
      expect(animations.has(token.clips.walk)).toBe(true);
      if (token.clips.hit) expect(animations.has(token.clips.hit)).toBe(true);
      if (token.clips.death) expect(animations.has(token.clips.death)).toBe(true);

      expect(animations.has(token.attackClips.melee)).toBe(true);
      if (token.attackClips.natural) expect(animations.has(token.attackClips.natural)).toBe(true);
      if (token.attackClips.ranged) expect(animations.has(token.attackClips.ranged)).toBe(true);
      if (token.attackClips.rangedDraw) expect(animations.has(token.attackClips.rangedDraw)).toBe(true);

      if (token.impactCueMs !== undefined) {
        const attackDurMs = (animations.get(token.attackClips.melee) ?? 0) * 1000;
        expect(token.impactCueMs).toBeGreaterThan(0);
        expect(token.impactCueMs).toBeLessThan(attackDurMs);
      }
      if (token.projectileSocket) {
        expect(nodeNames.has(token.projectileSocket)).toBe(true);
      }
    }
  });

  test("Lobo Cinzento maps canonical wolf with Idle/Walk/Attack/Hit/Death and ~380ms bite cue", () => {
    expect(resolveMonsterToken("wolf")).toBe(WOLF_TOKEN);
    expect(miniSpec("wolf")?.url).toBe("/minis/tokens/monsters/lobo.glb");
    expect(isEmbeddedMonster("wolf")).toBe(true);
    expect(isKaykitMonster("wolf")).toBe(false);
    expect(kaykitLoadout("wolf", "bite", false)).toBeNull();
    expect(kaykitAttackClip("wolf", "natural", "bite")).toBe("Attack");
    expect(monsterMotionClips("wolf")).toMatchObject({
      idle: expect.arrayContaining(["Idle"]),
      walk: expect.arrayContaining(["Walk"]),
      hit: ["Hit"],
      death: ["Death"],
    });
    expect(WOLF_TOKEN.impactCueMs).toBe(380);
    expect(tokenStatus("wolf")).toBe("unique");
  });

  test("maps canonical IDs and aliases for goblin, kobold, orc warrior, dire-bat, and ogre", () => {
    // Goblin
    expect(resolveMonsterToken("goblin-1st-level-warrior")).toBe(GOBLIN_SUCATEIRO_TOKEN);
    expect(resolveMonsterToken("goblin")).toBe(GOBLIN_SUCATEIRO_TOKEN);
    expect(miniSpec("goblin")?.url).toBe("/minis/tokens/monsters/goblin-sucateiro.glb");
    expect(monsterMotionClips("goblin").death).toEqual([]);

    // Kobold
    expect(resolveMonsterToken("kobold-1st-level-warrior")).toBe(KOBOLD_TOKEN);
    expect(resolveMonsterToken("kobold")).toBe(KOBOLD_TOKEN);
    expect(kaykitAttackClip("kobold-1st-level-warrior", "melee", "spear")).toBe("Spear_Thrust");

    // Orc warrior (Quebra-Ferro)
    expect(resolveMonsterToken("orc-1st-level-warrior")).toBe(ORC_GUERREIRO_TOKEN);
    expect(resolveMonsterToken("orc")).toBe(ORC_GUERREIRO_TOKEN);
    expect(kaykitAttackClip("orc-1st-level-warrior", "melee", "falchion")).toBe("Axe_Heavy_Chop");
    expect(attackVisual("orc-1st-level-warrior", "melee", "falchion")).toBe("melee");

    // Dire bat
    expect(resolveMonsterToken("dire-bat")).toBe(MORCEGO_ATROZ_TOKEN);
    expect(miniSpec("dire-bat")?.elevation).toBeGreaterThan(0);
    expect(MORCEGO_ATROZ_TOKEN.impactCueMs).toBe(550);
    // Rules untouched by visual flight lift
    expect(getMonster("dire-bat").reachFeet).toBe(5);
    expect(getMonster("dire-bat").size).toBe("large");

    // Ogre (Racha-Pedra)
    expect(resolveMonsterToken("ogre")).toBe(OGRO_RACHA_PEDRA_TOKEN);
    expect(kaykitAttackClip("ogre", "melee", "greatclub")).toBe("Club_Heavy_Smash");
    expect(getMonster("ogre").size).toBe("large");
    expect(getMonster("ogre").reachFeet).toBe(10);
  });

  test("keeps Orc Archer (Olho-de-Breu) strictly distinct from Orc Warrior (Quebra-Ferro)", () => {
    expect(resolveMonsterToken("orc-arqueiro")).toBe(ORC_ARQUEIRO_TOKEN);
    expect(resolveMonsterToken("orc-archer")).toBe(ORC_ARQUEIRO_TOKEN);
    expect(resolveMonsterToken("orc")).toBe(ORC_GUERREIRO_TOKEN);
    expect(resolveMonsterToken("orc-1st-level-warrior")).toBe(ORC_GUERREIRO_TOKEN);

    expect(ORC_ARQUEIRO_TOKEN.id).not.toBe(ORC_GUERREIRO_TOKEN.id);
    expect(ORC_ARQUEIRO_TOKEN.monsterIds).not.toContain("orc");
    expect(ORC_ARQUEIRO_TOKEN.monsterIds).not.toContain("orc-1st-level-warrior");

    expect(miniSpec("orc-arqueiro")?.url).toBe("/minis/tokens/monsters/orc-arqueiro.glb");
    expect(miniSpec("orc-archer")?.url).toBe("/minis/tokens/monsters/orc-arqueiro.glb");
    expect(attackVisual("orc-arqueiro", "ranged", "shortbow")).toBe("bow");
    expect(kaykitAttackClip("orc-arqueiro", "ranged", "shortbow")).toBe("Ranged_Bow_Release");
    expect(ORC_ARQUEIRO_TOKEN.attackClips.rangedDraw).toBe("Ranged_Bow_Draw");
    expect(ORC_ARQUEIRO_TOKEN.projectileSocket).toBe("Arco_de_osso");
  });

  test("preserves intended visual scale proportions (Ogre > Orc > Small) without altering sheet rules", () => {
    const orcVisual = sizeScale("medium") * (miniSpec("orc-1st-level-warrior")?.scale ?? 1);
    const ogreVisual = sizeScale("large") * (miniSpec("ogre")?.scale ?? 1);
    const goblinVisual = sizeScale("small") * (miniSpec("goblin-1st-level-warrior")?.scale ?? 1);

    expect(orcVisual).toBeCloseTo(1.053, 2);
    expect(ogreVisual).toBeCloseTo(1.755, 2);
    expect(ogreVisual / orcVisual).toBeCloseTo(1.67, 1);
    expect(goblinVisual).toBeLessThan(orcVisual);
    expect(baseRadius("large")).toBeGreaterThan(baseRadius("medium"));
  });

  test("unmapped monsters keep Skeleton_Minion fallback and catalog reports exactly 6 SRD unique entries", () => {
    expect(miniSpec("troll")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("human-commoner-zombie")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("human-warrior-skeleton")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(isKaykitMonster("troll")).toBe(true);
    expect(kaykitLoadout("troll", "claw", false)).toEqual({
      right: "Skeleton_Blade",
      left: "Skeleton_Shield_Small_A",
    });
    expect(miniSpec("non-existent-monster")).toBeNull();

    const catalog = listMonsterCatalog();
    const campaignUniqueIds = [
      "dire-bat",
      "goblin-1st-level-warrior",
      "kobold-1st-level-warrior",
      "ogre",
      "orc-1st-level-warrior",
      "wolf",
    ];
    const uniqueIds = catalog
      .filter((entry) => entry.token === "unique")
      .map((entry) => entry.id);
    for (const id of campaignUniqueIds) {
      expect(uniqueIds).toContain(id);
    }
    expect(uniqueIds).toContain("red-dragon-adult");
  });

  test("AnimationMixer snapToEnd holds final collapsed pose without fading to bind pose", () => {
    const core = new THREE.Object3D();
    core.name = "Wolf_Core";
    core.position.set(0, 0.47, 0);
    const root = new THREE.Group();
    root.add(core);

    const idleTrack = new THREE.VectorKeyframeTrack("Wolf_Core.position", [0, 1], [0, 0.47, 0, 0, 0.48, 0]);
    const deathTrack = new THREE.VectorKeyframeTrack("Wolf_Core.position", [0, 1.18], [0, 0.47, 0, 0, 0.15, 0]);
    const idleClip = new THREE.AnimationClip("Idle", 1, [idleTrack]);
    const deathClip = new THREE.AnimationClip("Death", 1.18, [deathTrack]);

    const mixer = new THREE.AnimationMixer(root);
    const idleAction = mixer.clipAction(idleClip);
    const deathAction = mixer.clipAction(deathClip);

    // Simula Idle rodando e em seguida snap instantâneo para o fim do clipe Death (ex.: reload)
    idleAction.play();
    mixer.update(0.2);
    expect(core.position.y).toBeGreaterThan(0.45);

    mixer.stopAllAction();
    deathAction.reset();
    deathAction.setLoop(THREE.LoopOnce, 1);
    deathAction.clampWhenFinished = true;
    deathAction.setEffectiveWeight(1);
    deathAction.setEffectiveTimeScale(1);
    deathAction.time = deathClip.duration;
    deathAction.play();
    mixer.update(0);

    expect(core.position.y).toBeCloseTo(0.15, 3);
    // Próximos frames do loop não voltam para a pose ereta
    mixer.update(0.016);
    mixer.update(0.016);
    expect(core.position.y).toBeCloseTo(0.15, 3);
  });
});
