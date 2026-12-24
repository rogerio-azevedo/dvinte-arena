// Build and self-verify the four animated GLB tokens for the Infernal Extraplanars batch:
// Cão Infernal (hellhound), Barghest (barghest / greater-barghest), Diabo das Correntes
// (chain-devil), and Vrock (vrock).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { exportGlb } from "../../../scripts/tokens/export";
import { EXTRAPLANARES_TOKENS } from "../../../lib/minis/extraplanares";
import { buildHellhound } from "./hellhound";
import { buildBarghest } from "./barghest";
import { buildChainDevil } from "./chain-devil";
import { buildVrock } from "./vrock";
import type { BakedModelResult } from "./lib";

const BUILDERS: Record<string, () => BakedModelResult> = {
  "cao-infernal": buildHellhound,
  barghest: buildBarghest,
  "diabo-das-correntes": buildChainDevil,
  vrock: buildVrock,
};

async function measureGlb(
  filePath: string,
  targetHeight: number,
  strikeNodeName: string,
  breathSocketName?: string,
) {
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

  const startPos = new T.Vector3();
  const curPos = new T.Vector3();
  mixer.setTime(0);
  scene.updateMatrixWorld(true);
  strikeNode.getWorldPosition(startPos);

  const samples = 160;
  let bestZ = -Infinity;
  let peakMs = 0;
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

  // Measure Death final settled core & box height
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

  // Optional breath socket verification
  let breathSocketPos: number[] | undefined;
  if (breathSocketName) {
    const breathClip = animations.find((c) => c.name === "Dragon_Breath");
    const socket = scene.getObjectByName(breathSocketName);
    if (!breathClip || !socket) {
      throw new Error(`Missing Dragon_Breath clip or ${breathSocketName} socket in ${filePath}`);
    }
    const bAct = mixer.clipAction(breathClip).setLoop(T.LoopOnce, 1);
    bAct.clampWhenFinished = true;
    bAct.play();
    mixer.setTime(breathClip.duration * 0.36);
    scene.updateMatrixWorld(true);
    breathSocketPos = socket
      .getWorldPosition(new T.Vector3())
      .multiplyScalar(scale)
      .toArray()
      .map((n) => Number(n.toFixed(3)));
    mixer.stopAllAction();
  }

  return {
    sha256: createHash("sha256").update(buf).digest("hex"),
    bytes: buf.byteLength,
    rawBounds: idleSize.toArray().map((n) => Number(n.toFixed(4))),
    scaledBounds: idleSize
      .clone()
      .multiplyScalar(scale)
      .toArray()
      .map((n) => Number(n.toFixed(3))),
    minY: Number(idleBox.min.y.toFixed(4)),
    measuredImpactCueMs: peakMs,
    strikeForwardReach: Number(((bestZ - startPos.z) * scale).toFixed(3)),
    attackReturnError: Number(attackReturnError.toFixed(4)),
    deathCoreY: Number(deathCoreY.toFixed(3)),
    deathEndHeight: Number(deathEndHeight.toFixed(3)),
    ...(breathSocketPos ? { breathSocketPos } : {}),
    seconds: Object.fromEntries(animations.map((c) => [c.name, Number(c.duration.toFixed(3))])),
  };
}

async function main() {
  const manifest = [];
  for (const token of EXTRAPLANARES_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Builder not registered for ${token.id}`);
    const { root, clips, strikeNodeName, breathSocketName } = builder();
    const outPath = "public" + token.url;
    await exportGlb(root, clips, outPath);
    const metrics = await measureGlb(
      outPath,
      token.targetHeight,
      strikeNodeName,
      breathSocketName,
    );
    const row = {
      ...token,
      ...metrics,
    };
    manifest.push(row);
    console.log(
      `${token.id}: ${metrics.bytes} B | scaled=${metrics.scaledBounds.join("×")} | cue=${metrics.measuredImpactCueMs} ms (declared=${token.impactCueMs} ms) | reach=+${metrics.strikeForwardReach} u | returnErr=${metrics.attackReturnError} | deathCoreY=${metrics.deathCoreY} u | deathH=${metrics.deathEndHeight} u`,
    );
  }
  writeFileSync(
    "assets/monsters/extraplanares/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

void main();
