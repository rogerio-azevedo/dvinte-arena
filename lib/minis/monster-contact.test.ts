import { readFileSync } from "node:fs";
import { AnimationMixer, LoopOnce, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { resolveMonsterToken } from "./kaykit";

// Local contact points on the striking joint, independent of the moving
// silhouette (wings, tails and secondary heads can extend past the attack).
const contacts: [string, string, number, number, number][] = [
  ["astral-construct", "ElbowL", 0, -0.42, 0.05],
  ["shield-guardian", "Aegis", 0, 0.077, 0.36],
  ["bebilith", "MandibleR", 0.081, -0.196, 0.291],
  ["erinyes", "ForeR", 0.02, 0.02, 0.72],
  ["mohrg", "Strike_Tip", 0, 0, 0],
  ["nine-headed-hydra", "Head5", 0, 0, 0.22],
  ["troglodyte-zombie", "ArmLowR", 0, 0.192, 0.691],
  ["xeph-1st-level-warrior", "ArmR", -0.03, -0.19, 0.716],
  ["young-adult-red-dragon-skeleton", "Jaw", 0, -0.064, 0.601],
  ["giant-ant-worker", "MandibleL", -0.071, 0.011, 0.246],
  ["giant-ant-soldier", "MandibleL", -0.071, 0.011, 0.343],
  ["giant-ant-queen", "MandibleL", -0.071, 0.011, 0.246],
  ["giant-bee", "Stinger", 0, 0, -0.285],
  ["giant-wasp", "Stinger", 0, 0, -0.285],
  ["giant-praying-mantis", "ScytheBladeL", -0.09, -0.406, 0.464],
  ["giant-fire-beetle", "MandibleL", -0.071, 0.011, 0.246],
  ["giant-bombardier-beetle", "MandibleL", -0.071, 0.011, 0.246],
  ["giant-stag-beetle", "MandibleL", -0.071, 0.011, 0.582],
  ["devastation-beetle", "MandibleL", -0.071, 0.011, 0.372],
  ["tarrasque", "Head", 0, -0.138, 0.519],
  ["werewolf-hybrid-form", "HandR", 0, -0.287, 0.096],
  ["werewolf-lord-hybrid-form", "HandR", 0, -0.287, 0.096],
  ["athach", "StarChest", 0, 0.265, 0],
];

test.each(contacts)("%s atinge o alcance máximo na marca de contato", async (id, bone, x, y, z) => {
  const token = resolveMonsterToken(id)!;
  const bytes = readFileSync("public" + token.url);
  const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
  const anchor = scene.getObjectByName(bone)!;
  const clip = animations.find((c) => c.name === token.attackClips?.melee)!;
  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const reach = (time: number) => {
    mixer.setTime(time);
    return anchor.localToWorld(new Vector3(x, y, z)).z;
  };
  const atContact = reach(token.impactCueMs! / 1000);
  const samples = Array.from({ length: 201 }, (_, i) => reach(clip.duration * i / 200));
  expect(atContact).toBeGreaterThan(samples[0] + 0.1);
  expect(Math.max(...samples) - atContact).toBeLessThan(0.002);
});
