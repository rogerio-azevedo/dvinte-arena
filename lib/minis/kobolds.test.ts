import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { CHAPTER02_JOURNEY } from "@/lib/campaign/ch02";
import { CHAPTER03_JOURNEY } from "@/lib/campaign/ch03";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { getCampaignChapter } from "@/lib/campaign/valdoria";
import { buildPilotRoster } from "@/lib/campaign/party";
import {
  combatantVisualMiniId,
  KOBOLD_TOKEN,
  KOBOLD_ELITE_TOKEN,
  CONTRAMESTRE_KOBOLD_TOKEN,
  GUARDIAO_KOBOLD_TOKEN,
} from "./monster-tokens";
import { resolveMonsterToken, kaykitAttackClip } from "./kaykit";
import { normalizeModel } from "./figure";
import { miniSpec, sizeGridSquares } from "./manifest";

test("kobold roles in the mill and mines survive restoring the combat snapshot", () => {
  const observed = new Set<string>();
  for (const [chapterId, journey] of [
    ["ch02-moinho-abandonado", CHAPTER02_JOURNEY],
    ["ch03-minas-de-cobre", CHAPTER03_JOURNEY],
  ] as const) {
    const chapter = getCampaignChapter(chapterId)!;
    for (const stage of journey.stages) {
      if (stage.kind !== "encounter") continue;
      for (const level of [1, 4, 8, 16]) {
        const party = buildPilotRoster(level).slice(0, 4);
        const { combat } = buildCampaignChapterCombat({
          chapter,
          party,
          encounter: stage.encounter,
          settings: { ...DEFAULT_CAMPAIGN_SETTINGS, startingLevel: level },
        });
        const saved = JSON.stringify(combat);
        const restored: typeof combat = JSON.parse(saved);
        for (const actor of restored.combatants) {
          if (actor.templateId !== "kobold-1st-level-warrior") continue;
          const visual = combatantVisualMiniId(actor);
          const token = resolveMonsterToken(visual)!;
          observed.add(token.id);
          if (actor.miniId === "guardiao-kobold") expect(token).toBe(GUARDIAO_KOBOLD_TOKEN);
          else if (actor.name.startsWith("Contramestre")) expect(token).toBe(CONTRAMESTRE_KOBOLD_TOKEN);
          else if (/^Kobold (de Elite|Veterano|Ancestral)/.test(actor.name)) {
            expect(token).toBe(KOBOLD_ELITE_TOKEN);
            expect(combatantVisualMiniId({ ...actor, id: "other-enemy-1" })).toBe(actor.miniId);
            expect(combatantVisualMiniId({ ...actor, team: "heroes" })).toBe(actor.miniId);
          } else expect(token).toBe(KOBOLD_TOKEN);
        }
        expect(JSON.stringify(restored)).toEqual(saved);
      }
    }
  }
  expect(observed.size).toBe(4);
});
test.each([KOBOLD_TOKEN, KOBOLD_ELITE_TOKEN, CONTRAMESTRE_KOBOLD_TOKEN, GUARDIAO_KOBOLD_TOKEN])(
  "$id stays small, thrusts on cue and falls to the ground",
  async (token) => {
    const spec = miniSpec(token.id)!;
    expect(spec.url).toBe(token.url);
    expect(sizeGridSquares(token.size)).toBe(1);
    const { scene, animations } = await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync("public" + spec.url)).buffer,
      "",
    );
    const wrapper = normalizeModel(scene, spec.scale * spec.height);
    const height = new T.Box3().setFromObject(wrapper, true).getSize(new T.Vector3()).y;
    expect(Math.abs(height - token.targetHeight)).toBeLessThan(0.02);
    const tip = scene.getObjectByName("Contact")!;
    expect(tip.parent?.name).toBe("Spear");
    expect(tip.parent?.parent?.name).toBe("handslotr");
    expect(kaykitAttackClip(token.id, "melee", "spear")).toBe(token.attackClips.melee);
    const feet = ["LegL", "LegR"].map((name) => scene.getObjectByName(name)!);
    const mixer = new T.AnimationMixer(scene);
    for (const clip of animations) {
      const action = mixer.clipAction(clip);
      action.clampWhenFinished = true;
      action.setLoop(T.LoopOnce, 1).play();
      const reach = [];
      for (let i = 0; i <= 96; i++) {
        mixer.setTime((clip.duration * i) / 96);
        wrapper.updateMatrixWorld(true);
        const b = new T.Box3().setFromObject(wrapper, true);
        expect(Math.abs(b.min.y)).toBeLessThan(0.014);
        if (clip.name !== token.clips.death) {
          const floor = Math.min(...feet.map((foot) => new T.Box3().setFromObject(foot, true).min.y));
          expect(Math.abs(floor)).toBeLessThan(0.014);
        }
        if (clip.name === token.clips.death && i === 96) expect(b.max.y).toBeLessThan(0.75 * height);
        reach.push(tip.getWorldPosition(new T.Vector3()).z);
      }
      if (clip.name === token.attackClips.melee) {
        expect(reach[48] - reach[0]).toBeGreaterThan(0.35);
        expect((reach.indexOf(Math.max(...reach)) * clip.duration * 1000) / 96).toBeCloseTo(640, 2);
      }
      action.stop();
    }
  },
);
