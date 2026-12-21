import * as THREE from "three";
import { readGlbJson, sanitizeNodeName } from "./glb";

const KNIGHT = "public/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Knight.glb";

const BONE_NAMES = new Set([
  "root",
  "hips",
  "spine",
  "chest",
  "head",
  "upperarm.l",
  "lowerarm.l",
  "wrist.l",
  "hand.l",
  "handslot.l",
  "upperarm.r",
  "lowerarm.r",
  "wrist.r",
  "hand.r",
  "handslot.r",
  "upperleg.l",
  "lowerleg.l",
  "foot.l",
  "toes.l",
  "upperleg.r",
  "lowerleg.r",
  "foot.r",
  "toes.r",
]);

export function createKaykitRig(): THREE.Group {
  const doc = readGlbJson(KNIGHT);
  const root = new THREE.Group();
  root.name = "Rig_Medium";

  const build = (index: number, parent: THREE.Object3D) => {
    const def = doc.nodes[index];
    const raw = def.name ?? "";
    if (!BONE_NAMES.has(raw)) {
      for (const child of def.children ?? []) build(child, parent);
      return;
    }
    const bone = new THREE.Bone();
    bone.name = sanitizeNodeName(raw);
    if (def.translation) bone.position.fromArray(def.translation);
    if (def.rotation) bone.quaternion.fromArray(def.rotation);
    if (def.scale) bone.scale.fromArray(def.scale);
    parent.add(bone);
    for (const child of def.children ?? []) build(child, bone);
  };

  for (const index of doc.scenes[0].nodes) build(index, root);
  return root;
}

export function bone(rig: THREE.Object3D, name: string): THREE.Object3D {
  const found = rig.getObjectByName(sanitizeNodeName(name));
  if (!found) throw new Error(`Osso ausente: ${name}`);
  return found;
}
