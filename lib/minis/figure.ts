import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { Team } from "@/lib/rules/types";
import { miniSpec } from "./manifest";

export const TEAM_COLORS: Record<Team, { body: number; trim: number }> = {
  party: { body: 0x3d7ea6, trim: 0x8ec8ea },
  monsters: { body: 0xa63d3d, trim: 0xe08a7a },
};

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Object3D | null>>();

function loadTemplate(url: string): Promise<THREE.Object3D | null> {
  let pending = cache.get(url);
  if (!pending) {
    pending = loader
      .loadAsync(url)
      .then((gltf) => gltf.scene)
      .catch(() => null);
    cache.set(url, pending);
  }
  return pending;
}

export function createPawn(team: Team, initials: string): THREE.Group {
  const colors = TEAM_COLORS[team];
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.2, 0.55, 20),
    new THREE.MeshStandardMaterial({ color: colors.body, roughness: 0.55 }),
  );
  body.position.y = 0.275;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 20, 16),
    new THREE.MeshStandardMaterial({ color: colors.trim, roughness: 0.45 }),
  );
  head.position.y = 0.68;
  const label = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: textTexture(initials, "#ffffff"), transparent: true, depthTest: false }),
  );
  label.scale.set(0.26, 0.13, 1);
  label.position.set(0, 0.3, 0.2);
  for (const mesh of [body, head]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  group.add(body, head, label);
  return group;
}

function normalizeModel(model: THREE.Object3D, targetHeight: number): THREE.Group {
  const wrapper = new THREE.Group();
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const scale = size.y > 0 ? targetHeight / size.y : 1;
  model.scale.setScalar(scale);
  const scaled = new THREE.Box3().setFromObject(model);
  const center = scaled.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= scaled.min.y;
  model.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  wrapper.add(model);
  return wrapper;
}

export async function loadFigure(
  miniId: string | undefined,
  team: Team,
  initials: string,
  height: number,
): Promise<THREE.Group> {
  const spec = miniSpec(miniId);
  if (spec) {
    const template = await loadTemplate(spec.url);
    if (template) {
      const model = SkeletonUtils.clone(template);
      const figure = normalizeModel(model, height * spec.scale);
      figure.userData.placeholder = false;
      return figure;
    }
  }
  const pawn = createPawn(team, initials);
  pawn.scale.setScalar(height / 0.85);
  pawn.userData.placeholder = true;
  return pawn;
}

export function textTexture(
  text: string,
  color: string,
  options: { background?: string; font?: string; width?: number; height?: number } = {},
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = options.width ?? 256;
  canvas.height = options.height ?? 128;
  const ctx = canvas.getContext("2d")!;
  if (options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.font = options.font ?? `bold ${Math.floor(canvas.height * 0.6)}px Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(0,0,0,0.85)";
  ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function ringTexture(text: string, team: Team): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = team === "party" ? "#e9e2d0" : "#efe3cf";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (text) {
    ctx.font = "bold 40px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#b3261e";
    const copies = 4;
    for (let i = 0; i < copies; i++) {
      ctx.fillText(text, (canvas.width / copies) * (i + 0.5), canvas.height / 2 + 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

export function healthColor(hp: number, maxHp: number): string {
  const ratio = maxHp <= 0 ? 0 : hp / maxHp;
  if (ratio > 0.6) return "#4ade80";
  if (ratio > 0.3) return "#fbbf24";
  return "#ef4444";
}

export function statusTexture(combatant: {
  name: string;
  hp: number;
  maxHp: number;
  team: Team;
}): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 34px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(0,0,0,0.9)";
  const label = combatant.name.length > 14 ? `${combatant.name.slice(0, 13)}…` : combatant.name;
  ctx.strokeText(label, 128, 26);
  ctx.fillStyle = combatant.team === "party" ? "#cfe8f7" : "#f7d2cb";
  ctx.fillText(label, 128, 26);
  ctx.fillStyle = "#1f2937";
  ctx.fillRect(28, 58, 200, 22);
  const ratio = combatant.maxHp > 0 ? Math.max(0, combatant.hp) / combatant.maxHp : 0;
  ctx.fillStyle = healthColor(combatant.hp, combatant.maxHp);
  ctx.fillRect(31, 61, 194 * Math.min(1, ratio), 16);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = (child as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    const materials = Array.isArray(material) ? material : material ? [material] : [];
    for (const mat of materials) {
      const mapped = mat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
      mapped.map?.dispose();
      mat.dispose();
    }
  });
}
