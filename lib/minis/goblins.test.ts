import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { CHAPTER02_JOURNEY } from "@/lib/campaign/ch02";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { buildPilotRoster } from "@/lib/campaign/party";
import { getCampaignChapter } from "@/lib/campaign/valdoria";
import { combatantVisualMiniId } from "./monster-tokens";
import { resolveMonsterToken } from "./kaykit";
import { miniSpec, sizeGridSquares } from "./manifest";

test.each([false, true])(
  "mill encounters select the original sheets and distinct visuals (adaptive %s)",
  (adaptive) => {
    const chapter = getCampaignChapter("ch02-moinho-abandonado")!;
    const party = buildPilotRoster(4).slice(0, 4);
    const seen = new Set<string>();
    for (const stage of CHAPTER02_JOURNEY.stages) {
      if (stage.kind !== "encounter") continue;
      const { combat } = buildCampaignChapterCombat({
        chapter,
        party,
        encounter: stage.encounter,
        settings: adaptive ? { ...DEFAULT_CAMPAIGN_SETTINGS, startingLevel: 4 } : undefined,
      });
      for (const actor of combat.combatants) {
        const visual = combatantVisualMiniId(actor);
        if (actor.miniId === "kobold-1st-level-warrior") {
          expect(visual).toBe(actor.name.startsWith("Kobold de Elite") ? "kobold-elite" : actor.miniId);
          continue;
        }
        if (actor.team !== "monsters" || actor.miniId !== "goblin-1st-level-warrior") {
          expect(visual).toBe(actor.miniId);
          continue;
        }
        const id = stage.id === "mill-boss" ? "goblin-guarda" : "goblin-sucateiro";
        seen.add(id);
        expect(resolveMonsterToken(visual)?.id).toBe(id);
        expect(miniSpec(visual)?.url).toBe("/minis/tokens/monsters/" + id + ".glb");
        expect(combatantVisualMiniId({ ...actor, id: "other-enemy-2" })).toBe(actor.miniId);
        expect(combatantVisualMiniId({ ...actor, team: "heroes" })).toBe(actor.miniId);
      }
    }
    expect(seen.size).toBe(2);
  },
);
test.each(["goblin-sucateiro", "goblin-guarda", "hobgoblin-capataz"])(
  "%s has grounded clips and weapon contact on cue",
  async (id) => {
    const token = resolveMonsterToken(id)!;
    const boss = id === "hobgoblin-capataz";
    expect(sizeGridSquares(token.size)).toBe(1);
    expect(token.targetHeight).toBe(boss ? 1.14 : 0.75);
    const bytes = readFileSync("public" + token.url);
    const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const h = new T.Box3().setFromObject(scene).max.y;
    const contact = scene.getObjectByName("Contact")!;
    expect(contact.parent?.name).toBe(boss ? "Longsword" : "Morningstar");
    expect(scene.getObjectByName("Shield")?.parent?.name).toBe("HandL");
    expect(animations.map((c) => c.name)).toEqual([
      token.clips.idle,
      token.clips.walk,
      token.attackClips.melee,
      token.clips.hit,
      token.clips.death,
    ]);
    const mixer = new T.AnimationMixer(scene);
    for (const clip of animations) {
      const action = mixer.clipAction(clip);
      action.clampWhenFinished = true;
      action.setLoop(T.LoopOnce, 1).play();
      const reach = [];
      for (let i = 0; i <= 96; i++) {
        mixer.setTime((clip.duration * i) / 96);
        scene.updateMatrixWorld(true);
        const bounds = new T.Box3().setFromObject(scene, true);
        expect(Math.abs(bounds.min.y)).toBeLessThan(0.012);
        if (clip.name === token.clips.death && i === 96) expect(bounds.max.y / h).toBeLessThan(0.65);
        reach.push(contact.getWorldPosition(new T.Vector3()).z);
      }
      if (clip.name === token.attackClips.melee) {
        expect(reach[48] - reach[0]).toBeGreaterThan(0.5);
        expect((reach.indexOf(Math.max(...reach)) * clip.duration * 1000) / 96).toBeCloseTo(token.impactCueMs!, 2);
      }
      action.stop();
    }
  },
);
