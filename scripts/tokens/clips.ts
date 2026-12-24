import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const ROOT = "public/minis/KayKit_Character_Animations_1.1/Animations/gltf/Rig_Medium";

const FILES = [
  `${ROOT}/Rig_Medium_General.glb`,
  `${ROOT}/Rig_Medium_MovementBasic.glb`,
  `${ROOT}/Rig_Medium_MovementAdvanced.glb`,
  `${ROOT}/Rig_Medium_CombatMelee.glb`,
  `${ROOT}/Rig_Medium_CombatRanged.glb`,
  `${ROOT}/Rig_Medium_Simulation.glb`,
];

let cache: Promise<Map<string, THREE.AnimationClip>> | null = null;

async function loadAll(): Promise<Map<string, THREE.AnimationClip>> {
  const loader = new GLTFLoader();
  const clips = new Map<string, THREE.AnimationClip>();
  for (const file of FILES) {
    const buf = readFileSync(file);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await loader.parseAsync(ab, "");
    for (const clip of gltf.animations) {
      if (clip.name !== "T-Pose") clips.set(clip.name, clip);
    }
  }
  return clips;
}

export function loadKaykitClipLibrary(): Promise<Map<string, THREE.AnimationClip>> {
  if (!cache) cache = loadAll();
  return cache;
}

export function pickClips(
  library: Map<string, THREE.AnimationClip>,
  names: string[],
): THREE.AnimationClip[] {
  return names.map((name) => {
    const clip = library.get(name);
    if (!clip) throw new Error(`Clipe KayKit ausente: ${name}`);
    return clip.clone();
  });
}

export function renameClip(clip: THREE.AnimationClip, name: string): THREE.AnimationClip {
  const next = clip.clone();
  next.name = name;
  return next;
}

export function addRotationTrack(
  clip: THREE.AnimationClip,
  node: string,
  times: number[],
  eulers: Array<[number, number, number]>,
): void {
  const values: number[] = [];
  for (const [x, y, z] of eulers) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
    values.push(q.x, q.y, q.z, q.w);
  }
  clip.tracks.push(new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, times, values));
}

export function addPositionTrack(
  clip: THREE.AnimationClip,
  node: string,
  times: number[],
  positions: Array<[number, number, number]>,
): void {
  const values = positions.flat();
  clip.tracks.push(new THREE.VectorKeyframeTrack(`${node}.position`, times, values));
}
