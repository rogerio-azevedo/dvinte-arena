import { readFileSync, writeFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KAYKIT_RIG_MEDIUM_ANIMS_DIR } from "./paths";
import { sanitizeNodeName } from "./rig";

const ANIM_FILES = [
  `${KAYKIT_RIG_MEDIUM_ANIMS_DIR}/Rig_Medium_General.glb`,
  `${KAYKIT_RIG_MEDIUM_ANIMS_DIR}/Rig_Medium_MovementBasic.glb`,
  `${KAYKIT_RIG_MEDIUM_ANIMS_DIR}/Rig_Medium_MovementAdvanced.glb`,
  `${KAYKIT_RIG_MEDIUM_ANIMS_DIR}/Rig_Medium_CombatMelee.glb`,
  `${KAYKIT_RIG_MEDIUM_ANIMS_DIR}/Rig_Medium_CombatRanged.glb`,
  `${KAYKIT_RIG_MEDIUM_ANIMS_DIR}/Rig_Medium_Special.glb`,
];

let clipCache: Promise<Map<string, THREE.AnimationClip>> | null = null;

async function loadAllKaykitClips(): Promise<Map<string, THREE.AnimationClip>> {
  const loader = new GLTFLoader();
  const clips = new Map<string, THREE.AnimationClip>();
  for (const file of ANIM_FILES) {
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
  if (!clipCache) clipCache = loadAllKaykitClips();
  return clipCache;
}

export function cloneClip(
  library: Map<string, THREE.AnimationClip>,
  sourceName: string,
  targetName = sourceName,
  options: { timeScale?: number; keepNodes?: Set<string> } = {},
): THREE.AnimationClip {
  const src = library.get(sourceName);
  if (!src) throw new Error(`Clipe KayKit ausente: ${sourceName}`);
  const scale = options.timeScale ?? 1;
  const tracks: THREE.KeyframeTrack[] = [];

  for (const track of src.tracks) {
    const dot = track.name.lastIndexOf(".");
    const nodeName = sanitizeNodeName(track.name.slice(0, dot));
    const prop = track.name.slice(dot + 1);
    if (prop === "scale") continue;
    if (options.keepNodes && !options.keepNodes.has(nodeName)) continue;

    const cloned = track.clone();
    cloned.name = `${nodeName}.${prop}`;
    if (scale !== 1) {
      const times = new Float32Array(cloned.times.length);
      for (let i = 0; i < times.length; i++) times[i] = cloned.times[i] * scale;
      cloned.times = times;
    }
    tracks.push(cloned);
  }

  return new THREE.AnimationClip(targetName, src.duration * scale, tracks);
}

/**
 * Multiplica (pós-composição local ou pré-composição) um delta de rotação dependente do tempo
 * sobre o track `.quaternion` de um osso existente no clipe.
 */
export function modifyBoneRotation(
  clip: THREE.AnimationClip,
  boneName: string,
  fn: (tNorm: number, timeSec: number) => [number, number, number],
  mode: "post" | "pre" = "post",
): void {
  const target = `${sanitizeNodeName(boneName)}.quaternion`;
  const track = clip.tracks.find((tr) => tr.name === target);
  if (!track) return;
  const qOrig = new THREE.Quaternion();
  const qDelta = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, "XYZ");
  const dur = clip.duration || 1;

  for (let i = 0; i < track.times.length; i++) {
    const timeSec = track.times[i];
    const tNorm = Math.min(1, Math.max(0, timeSec / dur));
    const [rx, ry, rz] = fn(tNorm, timeSec);
    euler.set(rx, ry, rz, "XYZ");
    qDelta.setFromEuler(euler);
    qOrig.set(
      track.values[i * 4],
      track.values[i * 4 + 1],
      track.values[i * 4 + 2],
      track.values[i * 4 + 3],
    );
    if (mode === "post") qOrig.multiply(qDelta);
    else qOrig.premultiply(qDelta);
    qOrig.normalize();
    track.values[i * 4] = qOrig.x;
    track.values[i * 4 + 1] = qOrig.y;
    track.values[i * 4 + 2] = qOrig.z;
    track.values[i * 4 + 3] = qOrig.w;
  }
}

/**
 * Interpola (slerp) o track `.quaternion` de um osso em direção a uma rotação alvo local,
 * usando peso dependente do tempo (0..1). Ideal para manter braço do escudo em guarda!
 */
export function blendBoneRotation(
  clip: THREE.AnimationClip,
  boneName: string,
  targetEuler: (tNorm: number, timeSec: number) => [number, number, number],
  weightFn: (tNorm: number) => number,
): void {
  const target = `${sanitizeNodeName(boneName)}.quaternion`;
  const track = clip.tracks.find((tr) => tr.name === target);
  if (!track) return;
  const qOrig = new THREE.Quaternion();
  const qGoal = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, "XYZ");
  const dur = clip.duration || 1;

  for (let i = 0; i < track.times.length; i++) {
    const timeSec = track.times[i];
    const tNorm = Math.min(1, Math.max(0, timeSec / dur));
    const w = THREE.MathUtils.clamp(weightFn(tNorm), 0, 1);
    if (w <= 0) continue;
    const [rx, ry, rz] = targetEuler(tNorm, timeSec);
    euler.set(rx, ry, rz, "XYZ");
    qGoal.setFromEuler(euler);
    qOrig.set(
      track.values[i * 4],
      track.values[i * 4 + 1],
      track.values[i * 4 + 2],
      track.values[i * 4 + 3],
    );
    qOrig.slerp(qGoal, w).normalize();
    track.values[i * 4] = qOrig.x;
    track.values[i * 4 + 1] = qOrig.y;
    track.values[i * 4 + 2] = qOrig.z;
    track.values[i * 4 + 3] = qOrig.w;
  }
}

/**
 * Ajusta o track `.position` de um osso (ex.: `hips`) para adicionar deslocamento vertical/sagital
 * e garantir zero root drift acumulado.
 */
export function modifyBonePosition(
  clip: THREE.AnimationClip,
  boneName: string,
  fn: (tNorm: number, orig: [number, number, number]) => [number, number, number],
): void {
  const target = `${sanitizeNodeName(boneName)}.position`;
  const track = clip.tracks.find((tr) => tr.name === target);
  if (!track) return;
  const dur = clip.duration || 1;

  for (let i = 0; i < track.times.length; i++) {
    const tNorm = Math.min(1, Math.max(0, track.times[i] / dur));
    const [nx, ny, nz] = fn(tNorm, [
      track.values[i * 3],
      track.values[i * 3 + 1],
      track.values[i * 3 + 2],
    ]);
    track.values[i * 3] = nx;
    track.values[i * 3 + 1] = ny;
    track.values[i * 3 + 2] = nz;
  }
}

/**
 * Remove qualquer drift global acumulado em `root` e (para clipes não-morte) garante que `hips`
 * termine exatamente na mesma posição XZ do início do clipe (drift zero!).
 */
export function enforceZeroRootDrift(
  clip: THREE.AnimationClip,
  options: { isDeath?: boolean; clampXZ?: number } = {},
): void {
  const rootPos = clip.tracks.find((t) => t.name === "root.position");
  if (rootPos) {
    for (let i = 0; i < rootPos.values.length; i++) rootPos.values[i] = 0;
  }
  const rootRot = clip.tracks.find((t) => t.name === "root.quaternion");
  if (rootRot) {
    for (let i = 0; i < rootRot.times.length; i++) {
      rootRot.values[i * 4] = 0;
      rootRot.values[i * 4 + 1] = 0;
      rootRot.values[i * 4 + 2] = 0;
      rootRot.values[i * 4 + 3] = 1;
    }
  }

  const hipsPos = clip.tracks.find((t) => t.name === "hips.position");
  if (hipsPos && !options.isDeath) {
    const n = hipsPos.times.length;
    if (n >= 2) {
      const x0 = hipsPos.values[0];
      const z0 = hipsPos.values[2];
      const dx = hipsPos.values[(n - 1) * 3] - x0;
      const dz = hipsPos.values[(n - 1) * 3 + 2] - z0;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        let x = hipsPos.values[i * 3] - dx * u;
        let z = hipsPos.values[i * 3 + 2] - dz * u;
        if (options.clampXZ !== undefined) {
          x = THREE.MathUtils.clamp(x, -options.clampXZ, options.clampXZ);
          z = THREE.MathUtils.clamp(z, -options.clampXZ, options.clampXZ);
        }
        hipsPos.values[i * 3] = x;
        hipsPos.values[i * 3 + 2] = z;
      }
    }
  }
}

export function addRotationTrack(
  clip: THREE.AnimationClip,
  nodeName: string,
  times: number[],
  eulers: Array<[number, number, number]>,
  order: THREE.EulerOrder = "XYZ",
): void {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, order);
  for (const [x, y, z] of eulers) {
    e.set(x, y, z, order);
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  clip.tracks.push(
    new THREE.QuaternionKeyframeTrack(`${sanitizeNodeName(nodeName)}.quaternion`, times, values),
  );
}

export function addPositionTrack(
  clip: THREE.AnimationClip,
  nodeName: string,
  times: number[],
  positions: Array<[number, number, number]>,
): void {
  clip.tracks.push(
    new THREE.VectorKeyframeTrack(`${sanitizeNodeName(nodeName)}.position`, times, positions.flat()),
  );
}

/** Verifica se todos os tracks de todos os clipes apontam para nós reais na cena. */
export function assertClipTargetsExist(
  root: THREE.Object3D,
  clips: THREE.AnimationClip[],
): void {
  const names = new Set<string>();
  root.traverse((obj) => {
    if (obj.name) names.add(obj.name);
  });
  for (const clip of clips) {
    for (const track of clip.tracks) {
      const node = track.name.slice(0, track.name.lastIndexOf("."));
      if (!names.has(node)) {
        throw new Error(`Track órfão no clipe "${clip.name}": nó "${node}" não existe.`);
      }
    }
  }
}

class NodeFileReader {
  result: ArrayBuffer | null = null;
  onloadend: ((event: { target: NodeFileReader }) => void) | null = null;
  onerror: ((error: unknown) => void) | null = null;
  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then(
      (buffer) => {
        this.result = buffer;
        this.onloadend?.({ target: this });
      },
      (error) => this.onerror?.(error),
    );
  }
}

export async function exportGlb(
  root: THREE.Object3D,
  clips: THREE.AnimationClip[],
  outPath: string,
): Promise<{ bytes: number; triangles: number; meshes: number }> {
  const g = globalThis as typeof globalThis & { FileReader?: unknown };
  if (typeof g.FileReader === "undefined") {
    g.FileReader = NodeFileReader as unknown as typeof FileReader;
  }
  assertClipTargetsExist(root, clips);

  let triangles = 0;
  let meshes = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes++;
      const geom = (obj as THREE.Mesh).geometry;
      if (geom.index) triangles += geom.index.count / 3;
      else if (geom.attributes.position) triangles += geom.attributes.position.count / 3;
    }
  });

  const scene = new THREE.Scene();
  scene.add(root);
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(scene, {
    binary: true,
    animations: clips,
    onlyVisible: false,
  });
  if (!(result instanceof ArrayBuffer)) {
    throw new Error("GLTFExporter não retornou ArrayBuffer binário.");
  }
  const bytes = Buffer.from(result);
  writeFileSync(outPath, bytes);
  return { bytes: bytes.byteLength, triangles: Math.round(triangles), meshes };
}
