import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { CHAPTER05_JOURNEY } from "@/lib/campaign/ch05";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { getCampaignChapter } from "@/lib/campaign/valdoria";
import { buildPilotRoster } from "@/lib/campaign/party";
import {
  combatantVisualMiniId,
  ORC_BATEDOR_TOKEN,
  ORC_GUERREIRO_TOKEN,
  ORC_GUARDA_TOKEN,
  CAPITAO_ORC_TOKEN,
  ORC_ARQUEIRO_TOKEN,
} from "./monster-tokens";
import { resolveMonsterToken, kaykitAttackClip } from "./kaykit";
import { normalizeModel } from "./figure";
import { miniSpec, sizeGridSquares } from "./manifest";

const roles = [ORC_BATEDOR_TOKEN, ORC_GUERREIRO_TOKEN, ORC_GUARDA_TOKEN, CAPITAO_ORC_TOKEN];
test("the bridge assigns each role in legacy and adaptive encounters without rewriting saves", () => {
  const seen = new Set<string>();
  const chapter = getCampaignChapter("ch05-ponte-dos-exilados")!;
  for (const stage of CHAPTER05_JOURNEY.stages) {
    if (stage.kind !== "encounter" && stage.kind !== "camp") continue;
    for (const level of [1, 4, 12]) {
      const party = buildPilotRoster(level).slice(0, 4);
      for (const settings of [undefined, { ...DEFAULT_CAMPAIGN_SETTINGS, startingLevel: level }]) {
        const { combat } = buildCampaignChapterCombat({ chapter, party, encounter: stage.encounter, settings });
        const saved = JSON.stringify(combat);
        const restored: typeof combat = JSON.parse(saved);
        for (const actor of restored.combatants.filter((c) => c.team === "monsters")) {
          const visual = combatantVisualMiniId(actor);
          const expected = actor.name.startsWith("Capitão Orc")
            ? CAPITAO_ORC_TOKEN
            : actor.name.startsWith("Orc da Guarda")
              ? ORC_GUARDA_TOKEN
              : actor.name.startsWith("Orc Batedor")
                ? ORC_BATEDOR_TOKEN
                : ORC_GUERREIRO_TOKEN;
          seen.add(expected.id);
          expect(resolveMonsterToken(visual)).toBe(expected);
          expect(miniSpec(visual)?.url).toBe(expected.url);
          expect(actor.attacks[0].kind).toBe("melee");
          expect(kaykitAttackClip(visual, "melee", actor.attacks[0].id)).toBe(expected.attackClips.melee);
          expect(combatantVisualMiniId({ ...actor, id: "other-enemy-1" })).toBe(actor.miniId);
          expect(combatantVisualMiniId({ ...actor, team: "heroes" })).toBe(actor.miniId);
          expect(resolveMonsterToken(combatantVisualMiniId({ ...actor, miniId: "orc-archer" }))).toBe(
            ORC_ARQUEIRO_TOKEN,
          );
        }
        expect(JSON.stringify(restored)).toBe(saved);
      }
    }
  }
  expect(seen).toEqual(new Set(roles.map((role) => role.id)));
});

test.each(roles)("$id holds the axe in its right hand and lands the blow on cue", async (token) => {
  const spec = miniSpec(token.id)!;
  expect(token.size).toBe("medium");
  expect(sizeGridSquares(token.size)).toBe(1);
  const { scene, animations } = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync("public" + spec.url)).buffer,
    "",
  );
  const wrapper = normalizeModel(scene, spec.height * spec.scale);
  const h = new T.Box3().setFromObject(wrapper, true).getSize(new T.Vector3()).y;
  expect(Math.abs(h - (token === CAPITAO_ORC_TOKEN ? 1.13 : 1.053))).toBeLessThan(0.01);
  expect(animations.map((c) => c.name)).toEqual([
    token.clips.idle,
    token.clips.walk,
    token.attackClips.melee,
    token.clips.hit,
    token.clips.death,
  ]);
  const contact = scene.getObjectByName("Contact")!;
  expect(contact.parent?.parent?.name).toBe("Axe");
  expect(contact.parent?.parent?.parent?.name).toBe("handslotr");
  const feet = ["L", "R"].map((s) => scene.getObjectByName("Boot" + s)!);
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
      expect(Math.abs(b.min.y)).toBeLessThan(0.012);
      if (clip.name !== token.clips.death) {
        expect(Math.abs(Math.min(...feet.map((f) => new T.Box3().setFromObject(f, true).min.y)))).toBeLessThan(
          0.012,
        );
      } else if (i === 96) {
        expect(b.max.y).toBeLessThan(0.65 * h);
        expect(new T.Box3().setFromObject(contact.parent!, true).min.y).toBeLessThan(0.05);
        for (const foot of feet) expect(new T.Box3().setFromObject(foot, true).min.y).toBeLessThan(0.065);
      }
      reach.push(contact.getWorldPosition(new T.Vector3()).z);
    }
    if (clip.name === token.attackClips.melee) {
      expect(reach[48] - reach[0]).toBeGreaterThan(0.45);
      expect((reach.indexOf(Math.max(...reach)) * clip.duration * 1000) / 96).toBeCloseTo(token.impactCueMs!, 2);
      expect(reach[96]).toBeCloseTo(reach[0], 4);
    }
    action.stop();
  }
});
