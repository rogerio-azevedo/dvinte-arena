// Build and self-verify the four animated GLB tokens for the Mythic & Forest Creatures batch:
// Coruja-urso (owlbear), Harpia (harpy), Medusa (medusa), and Monte ambulante (shambling-mound).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { exportGlb } from "../../../scripts/tokens/export";
import { CRIATURAS_MITICAS_TOKENS } from "../../../lib/minis/criaturas-miticas";
import { buildOwlbear } from "./owlbear";
import { buildHarpy } from "./harpy";
import { buildMedusa } from "./medusa";
import { buildShamblingMound } from "./shambling-mound";
import type { BakedModelResult } from "./lib";

const BUILDERS: Record<string, () => BakedModelResult> = {
  "coruja-urso": buildOwlbear,
  harpia: buildHarpy,
  medusa: buildMedusa,
  "monte-ambulante": buildShamblingMound,
};

async function measureGlb(
  filePath: string,
  targetHeight: number,
  strikeNodeName: string,
  releaseNodeName?: string,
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
  let measuredReleaseMs: number | undefined;
  let releaseSocketWorld: [number, number, number] | undefined;

  if (releaseNodeName) {
    const releaseNode = scene.getObjectByName(releaseNodeName);
    if (!releaseNode) throw new Error(`Missing release node ${releaseNodeName} in ${filePath}`);
    let wasVisible = false;
    for (let i = 0; i <= samples; i++) {
      const t = (attackClip.duration * i) / samples;
      mixer.setTime(t);
      scene.updateMatrixWorld(true);
      const vis = releaseNode.scale.x > 0.5;
      if (wasVisible && !vis && measuredReleaseMs === undefined) {
        measuredReleaseMs = Math.round(t * 1000);
        strikeNode.getWorldPosition(curPos);
        releaseSocketWorld = curPos
          .clone()
          .multiplyScalar(scale)
          .toArray()
          .map((n) => Number(n.toFixed(3))) as [number, number, number];
      }
      wasVisible = vis;
      strikeNode.getWorldPosition(curPos);
      if (curPos.z > bestZ) bestZ = curPos.z;
    }
  } else {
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
  }

  mixer.setTime(attackClip.duration);
  scene.updateMatrixWorld(true);
  const endPos = strikeNode.getWorldPosition(new T.Vector3());
  const attackReturnError = endPos.distanceTo(startPos) * scale;
  mixer.stopAllAction();

  // Measure Walk peak lift (useful to verify Harpy embedded visual flight)
  const walkClip = animations.find((c) => c.name === "Walk");
  let walkMaxMinY = 0;
  if (walkClip) {
    const walkAct = mixer.clipAction(walkClip).setLoop(T.LoopOnce, 1);
    walkAct.clampWhenFinished = true;
    walkAct.play();
    for (let i = 0; i <= 40; i++) {
      mixer.setTime((walkClip.duration * i) / 40);
      scene.updateMatrixWorld(true);
      const wb = new T.Box3().setFromObject(scene, true);
      const liftY = (wb.min.y - idleBox.min.y) * scale;
      if (liftY > walkMaxMinY) walkMaxMinY = liftY;
    }
    mixer.stopAllAction();
  }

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
    ...(measuredReleaseMs !== undefined
      ? { measuredProjectileReleaseMs: measuredReleaseMs, releaseSocketWorld }
      : { measuredImpactCueMs: peakMs }),
    strikeForwardReach: Number(((bestZ - startPos.z) * scale).toFixed(3)),
    attackReturnError: Number(attackReturnError.toFixed(4)),
    walkPeakClearanceY: Number(walkMaxMinY.toFixed(3)),
    deathCoreY: Number(deathCoreY.toFixed(3)),
    deathEndHeight: Number(deathEndHeight.toFixed(3)),
    seconds: Object.fromEntries(animations.map((c) => [c.name, Number(c.duration.toFixed(3))])),
  };
}

async function main() {
  const manifest = [];
  for (const token of CRIATURAS_MITICAS_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Builder not registered for ${token.id}`);
    const { root, clips, strikeNodeName, releaseNodeName } = builder();
    const outPath = "public" + token.url;
    await exportGlb(root, clips, outPath);
    const metrics = await measureGlb(outPath, token.targetHeight, strikeNodeName, releaseNodeName);
    const row = {
      ...token,
      ...metrics,
    };
    manifest.push(row);
    const cueStr =
      "measuredProjectileReleaseMs" in metrics
        ? `release=${metrics.measuredProjectileReleaseMs} ms (declared=${token.projectileReleaseMs} ms) socket=${metrics.releaseSocketWorld?.join(",")}`
        : `cue=${metrics.measuredImpactCueMs} ms (declared=${token.impactCueMs} ms)`;
    console.log(
      `${token.id}: ${metrics.bytes} B | scaled=${metrics.scaledBounds.join("×")} | ${cueStr} | reach=+${metrics.strikeForwardReach} u | returnErr=${metrics.attackReturnError} | walkLift=${metrics.walkPeakClearanceY} u | deathCoreY=${metrics.deathCoreY} u`,
    );
  }
  writeFileSync(
    "assets/monsters/criaturas-miticas/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

void main();
