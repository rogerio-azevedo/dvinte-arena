import { readFileSync } from "node:fs";
import * as THREE from "three";
import { KAYKIT_KNIGHT_GLB } from "./paths";

interface GltfNode {
  name?: string;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

interface GltfDoc {
  nodes: GltfNode[];
  scenes: { nodes: number[] }[];
}

const KAYKIT_BONES = new Set([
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

export function sanitizeNodeName(name: string): string {
  return name.replace(/\s/g, "_").replace(/[\[\].:\/]/g, "");
}

function readGlbJson(path: string): GltfDoc {
  const data = readFileSync(path);
  const jsonLength = data.readUInt32LE(12);
  return JSON.parse(data.subarray(20, 20 + jsonLength).toString("utf8")) as GltfDoc;
}

/**
 * Cria a hierarquia de ossos Rig_Medium idêntica ao padrão KayKit Adventurers 2.0
 * e aos 5 modelos humanoides aprovados do DVinte (Goblin, Kobold, Orcs, Ogro).
 * Os nomes são sanitizados (`upperarm.r` -> `upperarmr`) para bater 1:1 com os
 * tracks exportados pelo Three.js / GLTFLoader.
 */
export function createKaykitMediumRig(): THREE.Group {
  const doc = readGlbJson(KAYKIT_KNIGHT_GLB);
  const rigRoot = new THREE.Group();
  rigRoot.name = "Rig_Medium";

  const build = (index: number, parent: THREE.Object3D) => {
    const def = doc.nodes[index];
    const raw = def.name ?? "";
    if (!KAYKIT_BONES.has(raw)) {
      for (const child of def.children ?? []) build(child, parent);
      return;
    }
    const node = new THREE.Bone();
    node.name = sanitizeNodeName(raw);
    if (def.translation) node.position.fromArray(def.translation);
    if (def.rotation) node.quaternion.fromArray(def.rotation);
    if (def.scale) node.scale.fromArray(def.scale);
    parent.add(node);
    for (const child of def.children ?? []) build(child, node);
  };

  for (const index of doc.scenes[0].nodes) build(index, rigRoot);
  return rigRoot;
}

export function getBone(rig: THREE.Object3D, name: string): THREE.Object3D {
  const found = rig.getObjectByName(sanitizeNodeName(name));
  if (!found) throw new Error(`Osso ausente no rig: ${name}`);
  return found;
}

/**
 * Anexa um subgrupo a um osso compensando a rotação mundial de repouso do osso,
 * permitindo esculpir peças (botas, joelheiras, ombreiras) em eixos intuitivos
 * (+X esquerda, +Y cima, +Z frente) enquanto continuam herdando 100% da animação do osso.
 */
export function attachWorldAlignedGroup(
  rig: THREE.Object3D,
  boneName: string,
  groupName: string,
  worldOffset: [number, number, number] = [0, 0, 0],
): THREE.Group {
  rig.updateMatrixWorld(true);
  const parentBone = getBone(rig, boneName);
  const worldQuat = new THREE.Quaternion();
  parentBone.getWorldQuaternion(worldQuat);
  const invQuat = worldQuat.clone().invert();

  const localPos = new THREE.Vector3(...worldOffset).applyQuaternion(invQuat);
  const group = new THREE.Group();
  group.name = groupName;
  group.position.copy(localPos);
  group.quaternion.copy(invQuat);
  parentBone.add(group);
  return group;
}
