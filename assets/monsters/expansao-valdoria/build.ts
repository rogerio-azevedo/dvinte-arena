// Build and self-verify the four animated GLB tokens for the Valdória Bestiary expansion:
// Bugbear Mercenário (bugbear), Ettercap das Teias (ettercap),
// Troll das Ruínas (troll), and Minotauro da Passagem (minotaur).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { exportGlb } from "../../../scripts/tokens/export";
import { EXPANSAO_VALDORIA_TOKENS } from "../../../lib/minis/monster-tokens";
import { buildBugbear } from "./bugbear";
import { buildEttercap } from "./ettercap";
import { buildTroll } from "./troll";
import { buildMinotaur } from "./minotaur";
import type { BakedModelResult } from "./lib";

const BUILDERS: Record<string, () => BakedModelResult> = {
  "bugbear-mercenario": buildBugbear,
  "ettercap-das-teias": buildEttercap,
  "troll-das-ruinas": buildTroll,
  "minotauro-da-passagem": buildMinotaur,
};

async function measureGlb(filePath: string, targetHeight: number, strikeNodeName: string) {
  const buf = readFileSync(filePath);
  const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(buf).buffer, "");
  const idleBox = new T.Box3().setFromObject(scene, true);
  const idleSize = idleBox.getSize(new T.Vector3());
  const scale = targetHeight / idleSize.y;

  const mixer = new T.AnimationMixer(scene);
  const attackClip = animations.find((c) => c.name === "Attack");
  if (!attackClip) throw new Error(`Missing Attack clip in ${filePath}`);

  const strikeNode = scene.getObjectByName(strikeNodeName);
  if (!strikeNode) throw new Error(`Missing strike node ${strikeNodeName} in ${filePath}`);

  const action = mixer.clipAction(attackClip).setLoop(T.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();

  let bestZ = -Infinity;
  let peakMs = 0;
  const startPos = new T.Vector3();
  const curPos = new T.Vector3();
  mixer.setTime(0);
  scene.updateMatrixWorld(true);
  strikeNode.getWorldPosition(startPos);

  const samples = 120;
  for (let i = 0; i <= samples; i++) {
    const t = (attackClip.duration * i) / samples;
    mixer.setTime(t);
    scene.updateMatrixWorld(true);
    strikeNode.getWorldPosition(curPos);
    if (curPos.z > bestZ) {
      bestZ = curPos.z;
      peakMs = Math.round(t * 1000);
    }
  }
  mixer.setTime(attackClip.duration);
  scene.updateMatrixWorld(true);
  const endPos = strikeNode.getWorldPosition(new T.Vector3());
  const attackReturnError = endPos.distanceTo(startPos) * scale;
  mixer.stopAllAction();

  // Measure Death final settled core & box height to prevent floating or handstand deaths!
  const deathClip = animations.find((c) => c.name === "Death");
  if (!deathClip) throw new Error(`Missing Death clip in ${filePath}`);
  const deathAction = mixer.clipAction(deathClip).setLoop(T.LoopOnce, 1);
  deathAction.clampWhenFinished = true;
  deathAction.play();
  mixer.setTime(deathClip.duration);
  scene.updateMatrixWorld(true);
  const deathBox = new T.Box3().setFromObject(scene, true);
  const coreNode = scene.children[0]?.children[0];
  const deathCoreY = coreNode ? coreNode.getWorldPosition(new T.Vector3()).y * scale : 0;
  const deathEndHeight = (deathBox.max.y - deathBox.min.y) * scale;
  mixer.stopAllAction();

  return {
    sha256: createHash("sha256").update(buf).digest("hex"),
    bytes: buf.byteLength,
    rawBounds: idleSize.toArray().map((n) => Number(n.toFixed(4))),
    scaledBounds: idleSize.clone().multiplyScalar(scale).toArray().map((n) => Number(n.toFixed(3))),
    minY: Number(idleBox.min.y.toFixed(4)),
    measuredImpactCueMs: peakMs,
    strikeForwardReach: Number(((bestZ - startPos.z) * scale).toFixed(3)),
    attackReturnError: Number(attackReturnError.toFixed(4)),
    deathCoreY: Number(deathCoreY.toFixed(3)),
    deathEndHeight: Number(deathEndHeight.toFixed(3)),
    seconds: Object.fromEntries(animations.map((c) => [c.name, Number(c.duration.toFixed(3))])),
  };
}

async function main() {
  const manifest = [];
  for (const token of EXPANSAO_VALDORIA_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Builder not registered for ${token.id}`);
    const { root, clips, strikeNodeName } = builder();
    const outPath = "public" + token.url;
    await exportGlb(root, clips, outPath);
    const metrics = await measureGlb(outPath, token.targetHeight, strikeNodeName);
    const row = {
      ...token,
      ...metrics,
    };
    manifest.push(row);
    console.log(
      `${token.id}: ${metrics.bytes} B | scaled=${metrics.scaledBounds.join("×")} | cue=${metrics.measuredImpactCueMs} ms (declared=${token.impactCueMs} ms) | reach=+${metrics.strikeForwardReach} u | returnErr=${metrics.attackReturnError}`,
    );
  }
  writeFileSync(
    "assets/monsters/expansao-valdoria/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

void main();
