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
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";
import {
  CAMPAIGN_MONSTER_TOKENS,
  CAPITAO_ORC_TOKEN,
  ESPECTRO_TOKEN,
  GUARDIAO_KOBOLD_TOKEN,
  ZUMBI_HUMANO_TOKEN,
  HOBGOBLIN_CAPATAZ_TOKEN,
  CARNICAL_TOKEN,
  ARANHA_GIGANTE_TOKEN,
  PREDADORA_DA_FLORESTA_TOKEN,
  LOBO_ATROZ_TOKEN,
  ESQUELETO_DA_VIGILIA_TOKEN,
  GARGULA_TOKEN,
  CUBO_GELATINOSO_TOKEN,
  GELATINA_OCRE_TOKEN,
  GOBLIN_SUCATEIRO_TOKEN,
  KOBOLD_TOKEN,
  MORCEGO_ATROZ_TOKEN,
  OGRO_RACHA_PEDRA_TOKEN,
  ORC_ARQUEIRO_TOKEN,
  ORC_GUERREIRO_TOKEN,
  WOLF_TOKEN,
  MIMICO_CAIXOTE_TOKEN,
  SINEIRO_CORROMPIDO_TOKEN,
  GUARDIAO_DE_BRONZE_TOKEN,
  GUARDIAO_DO_ABISMO_TOKEN,
  BUGBEAR_MERCENARIO_TOKEN,
  ETTERCAP_DAS_TEIAS_TOKEN,
  TROLL_DAS_RUINAS_TOKEN,
  MINOTAURO_DA_PASSAGEM_TOKEN,
} from "./monster-tokens";
import {
  CORUJA_URSO_TOKEN,
  HARPIA_TOKEN,
  MEDUSA_TOKEN,
  MONTE_AMBULANTE_TOKEN,
} from "./criaturas-miticas";
import {
  MUMIA_TOKEN,
  WIGHT_TOKEN,
  BODAK_TOKEN,
  MOHRG_TOKEN,
} from "./mortos-vivos";
import {
  CAO_INFERNAL_TOKEN,
  BARGHEST_TOKEN,
  DIABO_DAS_CORRENTES_TOKEN,
  VROCK_TOKEN,
} from "./extraplanares";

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

describe("Integrated Buddy monster GLB registry", () => {
  test("registers all 539 distinct monster GLB tokens without duplicate IDs", () => {
    expect(CAMPAIGN_MONSTER_TOKENS).toHaveLength(539);
    const ids = CAMPAIGN_MONSTER_TOKENS.map((t) => t.id);
    expect(new Set(ids).size).toBe(539);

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
      if (token.projectileReleaseMs !== undefined) {
        const rangedClip = token.attackClips.ranged ?? token.attackClips.melee;
        const rangedDurMs = (animations.get(rangedClip) ?? 0) * 1000;
        expect(token.projectileReleaseMs).toBeGreaterThan(0);
        expect(token.projectileReleaseMs).toBeLessThan(rangedDurMs);
      }
      if (token.attackClips.spell) {
        expect(animations.has(token.attackClips.spell)).toBe(true);
        expect(token.spellReleaseMs).toBeGreaterThan(0);
        expect(token.spellReleaseMs).toBeLessThan(1000 * animations.get(token.attackClips.spell)!);
      }
      if (token.inspection) {
        expect(animations.has(token.inspection.disguise)).toBe(true);
        expect(token.inspection.revealCueMs).toBeGreaterThan(0);
        expect(token.inspection.revealCueMs).toBeLessThan(1000 * animations.get(token.inspection.reveal)!);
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
    expect(monsterMotionClips("goblin").death).toContain("Death");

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

  test("maps the new authorial GLBs to canonical SRD IDs and preserves their sheet attributes", () => {
    const entries = [
      ["hobgoblin-1st-level-warrior", HOBGOBLIN_CAPATAZ_TOKEN, "medium", 0.5, "Sword_Shield_Slash", 630],
      ["ghoul", CARNICAL_TOKEN, "medium", 1, "Claw_Swipe", 600],
      ["monstrous-spider-medium", ARANHA_GIGANTE_TOKEN, "medium", 1, "Attack", 460],
      ["monstrous-spider-large", PREDADORA_DA_FLORESTA_TOKEN, "large", 2, "Attack", 546],
      ["dire-wolf", LOBO_ATROZ_TOKEN, "large", 3, "Attack", 512],
      ["human-warrior-skeleton", ESQUELETO_DA_VIGILIA_TOKEN, "medium", 1/3, "Claw", 420],
    ] as const;
    for (const [id, token, size, cr, attack, cue] of entries) {
      expect(getMonster(id).size).toBe(size);
      expect(getMonster(id).cr).toBe(cr);
      expect(resolveMonsterToken(id)).toBe(token);
      expect(miniSpec(id)?.url).toBe(token.url);
      expect(tokenStatus(id)).toBe("unique");
      expect(isEmbeddedMonster(id)).toBe(true);
      expect(kaykitAttackClip(id, "natural", "claw")).toBe(attack);
      expect(token.impactCueMs).toBe(cue);
      expect(monsterMotionClips(id).hit).toContain(token.clips.hit);
      expect(monsterMotionClips(id).death).toContain(token.clips.death);
    }
    expect(resolveMonsterToken("hobgoblin")).toBe(HOBGOBLIN_CAPATAZ_TOKEN);
    expect(resolveMonsterToken("carnical")).toBe(CARNICAL_TOKEN);
    expect(resolveMonsterToken("aranha-gigante")).toBe(ARANHA_GIGANTE_TOKEN);
    expect(miniSpec("monstrous-spider-medium")?.height).toBe(sizeScale("medium"));
    expect(miniSpec("monstrous-spider-large")?.height).toBe(sizeScale("large"));
    expect(sizeScale("medium") * miniSpec("monstrous-spider-medium")!.scale).toBeCloseTo(0.48, 2);
    expect(sizeScale("large") * miniSpec("monstrous-spider-large")!.scale).toBeCloseTo(0.985, 3);
    expect(baseRadius("large")).toBeGreaterThan(baseRadius("medium"));
    // Somente os portes aprovados ganham a malha específica; Huge usa seu próprio GLB do Lote 15 e Tiny segue genérico.
    expect(miniSpec("monstrous-spider-huge")?.url).toBe("/minis/tokens/monsters/monstrous-spider-huge.glb");
    expect(miniSpec("prismatic-dragon-young-adult")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("ghast")?.url).toBe("/minis/tokens/monsters/ghast.glb");
  });

  test("maps lote 2 canonic IDs without changing the current SRD sheet sizes", () => {
    const entries = [
      ["gargoyle", GARGULA_TOKEN, "medium", 4, 1, 834],
      ["gelatinous-cube", CUBO_GELATINOSO_TOKEN, "huge", 3, 3, 678],
      ["ochre-jelly", GELATINA_OCRE_TOKEN, "large", 5, 2, 742],
    ] as const;
    for (const [id, token, size, cr, squares, cue] of entries) {
      const sheet = getMonster(id);
      const spec = miniSpec(id)!;
      expect(sheet).toMatchObject({ id, size, cr });
      expect(token.size).toBe(sheet.size);
      expect(sizeGridSquares(sheet.size)).toBe(squares);
      expect(resolveMonsterToken(id)).toBe(token);
      expect(resolveMonsterToken(token.id)).toBe(token);
      expect(spec.url).toBe(token.url);
      expect(spec.height * spec.scale).toBeCloseTo(token.targetHeight, 2);
      expect(tokenStatus(id)).toBe("unique");
      expect(kaykitAttackClip(id, "natural", "claw")).toBe("Attack");
      expect(token.impactCueMs).toBe(cue);
      expect(monsterMotionClips(id).death).toContain("Death");
    }
    expect(GARGULA_TOKEN.embeddedFlight).toBe(true);
    expect(miniSpec("gargoyle")?.elevation).toBeUndefined();
  });

  test("registra variantes apenas para inspeção e liga os mortos-vivos só às fichas SRD exatas", () => {
    for (const variant of [GUARDIAO_KOBOLD_TOKEN, CAPITAO_ORC_TOKEN]) {
      expect(variant.monsterIds).toEqual([]);
      expect(resolveMonsterToken(variant.id)).toBe(variant);
      expect(miniSpec(variant.id)?.url).toBe(variant.url);
      expect(listMonsterCatalog().some((entry) => entry.id === variant.id)).toBe(false);
    }
    for (const [id, token, cr] of [
      ["human-commoner-zombie", ZUMBI_HUMANO_TOKEN, 0.5],
      ["spectre", ESPECTRO_TOKEN, 7],
    ] as const) {
      expect(token.monsterIds).toEqual([id]);
      expect(getMonster(id)).toMatchObject({ id, cr, size: "medium", reachFeet: 5 });
      expect(resolveMonsterToken(id)).toBe(token);
      expect(tokenStatus(id)).toBe("unique");
      expect(miniSpec(id)!.height * miniSpec(id)!.scale).toBeCloseTo(token.targetHeight, 4);
      expect(monsterMotionClips(id).death).toContain("Death");
    }
    expect(resolveMonsterToken("zombie")).toBeUndefined();
    expect(miniSpec("spectre")?.elevation).toBe(0.22);
    expect(resolveMonsterToken("goblin")).toBe(GOBLIN_SUCATEIRO_TOKEN);
    expect(resolveMonsterToken("kobold")).toBe(KOBOLD_TOKEN);
    expect(resolveMonsterToken("orc")).toBe(ORC_GUERREIRO_TOKEN);
  });

  test("resolves the final chapter artworks without adding SRD sheets or replacing existing entries", () => {
    const srdCatalog = listMonsterCatalog();
    const art = [
      [SINEIRO_CORROMPIDO_TOKEN, "medium", 1],
      [GUARDIAO_DE_BRONZE_TOKEN, "large", 2],
      [GUARDIAO_DO_ABISMO_TOKEN, "huge", 3],
    ] as const;
    for (const [tok, size, footprint] of art) {
      const spec = miniSpec(tok.id)!;
      expect(tok.artOnly).toBe(true);
      expect(tok.monsterIds).toEqual([]);
      expect(tok.size).toBe(size);
      expect(sizeGridSquares(tok.size)).toBe(footprint);
      expect(srdCatalog.some(row => row.id === tok.id)).toBe(false);
      expect(resolveMonsterToken(tok.id)).toBe(tok);
      expect(spec.url).toBe(tok.url);
      expect(spec.height * spec.scale).toBeCloseTo(tok.targetHeight);
    }
    const caster = SINEIRO_CORROMPIDO_TOKEN;
    expect(caster.projectileSocket).toBe("Spell_Origin");
    expect(caster.spellReleaseMs).toBe(928);
    expect(attackVisual(caster.id, "ranged-touch", undefined)).toBe("spell");
    expect(kaykitAttackClip(caster.id, "ranged-touch", undefined)).toBe("Attack");
    expect(resolveMonsterToken("ochre-jelly")).toBe(GELATINA_OCRE_TOKEN);
    expect(resolveMonsterToken("spectre")).toBe(ESPECTRO_TOKEN);
  });

  test("associates the adult mimic to its existing Large CR 4 sheet without adding a young variant", () => {
    const tok = MIMICO_CAIXOTE_TOKEN;
    const sheet = getMonster("mimic");
    expect(sheet).toMatchObject({ id: "mimic", size: "large", cr: 4, hp: 52, reachFeet: 10 });
    expect(sizeGridSquares(sheet.size)).toBe(2);
    expect(tok.monsterIds).toEqual(["mimic"]);
    expect(resolveMonsterToken("mimic")).toBe(tok);
    expect(resolveMonsterToken(tok.id)).toBe(tok);
    expect(resolveMonsterToken("mimico-caixote-jovem")).toBeUndefined();
    expect(miniSpec("mimic")?.url).toBe(tok.url);
    expect(miniSpec("mimic")?.height).toBe(sizeScale("large"));
    expect(listMonsterCatalog().filter(r => r.id.includes("mimic"))).toEqual([
      expect.objectContaining({ id: "mimic", name: "Mímico", size: "large", cr: 4, token: "unique" }),
    ]);
    expect(kaykitAttackClip("mimic", "natural", "slam")).toBe("Attack");
    expect(tok.impactCueMs).toBe(638);
    expect(monsterMotionClips("mimic").idle).toContain("Idle");
    expect(monsterMotionClips("mimic").idle).not.toContain("Disguise");
    expect(tok.inspection).toMatchObject({ disguise: "Disguise", reveal: "Reveal", revealCueMs: 628 });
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

  test("unmapped monsters keep Skeleton_Minion fallback and catalog reports supported SRD unique entries", () => {
    expect(miniSpec("prismatic-dragon-young-adult")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("zombie")?.url).toBe(KAYKIT_GENERIC_ENEMY);
    expect(miniSpec("human-warrior-skeleton")?.url).toBe(ESQUELETO_DA_VIGILIA_TOKEN.url);
    expect(miniSpec("bugbear")?.url).toBe(BUGBEAR_MERCENARIO_TOKEN.url);
    expect(miniSpec("ettercap")?.url).toBe(ETTERCAP_DAS_TEIAS_TOKEN.url);
    expect(miniSpec("troll")?.url).toBe(TROLL_DAS_RUINAS_TOKEN.url);
    expect(miniSpec("minotaur")?.url).toBe(MINOTAURO_DA_PASSAGEM_TOKEN.url);
    expect(miniSpec("owlbear")?.url).toBe(CORUJA_URSO_TOKEN.url);
    expect(miniSpec("harpy")?.url).toBe(HARPIA_TOKEN.url);
    expect(miniSpec("medusa")?.url).toBe(MEDUSA_TOKEN.url);
    expect(miniSpec("shambling-mound")?.url).toBe(MONTE_AMBULANTE_TOKEN.url);
    expect(miniSpec("mummy")?.url).toBe(MUMIA_TOKEN.url);
    expect(miniSpec("wight")?.url).toBe(WIGHT_TOKEN.url);
    expect(miniSpec("bodak")?.url).toBe(BODAK_TOKEN.url);
    expect(miniSpec("mohrg")?.url).toBe(MOHRG_TOKEN.url);
    expect(miniSpec("hellhound")?.url).toBe(CAO_INFERNAL_TOKEN.url);
    expect(miniSpec("barghest")?.url).toBe(BARGHEST_TOKEN.url);
    expect(miniSpec("greater-barghest")?.url).toBe(BARGHEST_TOKEN.url);
    expect(miniSpec("chain-devil")?.url).toBe(DIABO_DAS_CORRENTES_TOKEN.url);
    expect(miniSpec("vrock")?.url).toBe(VROCK_TOKEN.url);
    expect(isKaykitMonster("prismatic-dragon-young-adult")).toBe(true);
    expect(kaykitLoadout("prismatic-dragon-young-adult", "claw", false)).toEqual({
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
