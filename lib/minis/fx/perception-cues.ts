import * as THREE from "three";
import type { ArenaMap, Position } from "@/lib/rules/types";
import type { EphemeralCueBroadcast } from "@/lib/tabletop/scene";
import { disposeObject } from "../figure";

export interface ActivePerceptionCueFx {
  /** Returns true while still animating; false once complete & disposed. */
  update: (nowMs: number) => boolean;
  dispose: () => void;
}

function cellToWorld(map: ArenaMap, pos: Position): THREE.Vector3 {
  return new THREE.Vector3(pos.x + 0.5 - map.width / 2, 0, pos.y + 0.5 - map.height / 2);
}

/**
 * Builds a low-opacity translucent silhouette figure that glides silently along the edge
 * of the 3D tabletop (never raycastable, never in combatants, no nameplate/ring).
 */
function buildShadowSilhouetteMesh(
  preset: "small" | "medium" | "quadruped",
): { root: THREE.Group; materials: THREE.MeshBasicMaterial[] } {
  const root = new THREE.Group();
  const materials: THREE.MeshBasicMaterial[] = [];

  const makeMat = (color: number, scale = 1) => {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.opacityScale = scale;
    materials.push(mat);
    return mat;
  };

  const bodyMat = makeMat(0x06080f, 1.0);
  const wispMat = makeMat(0x0d1322, 0.55);

  if (preset === "quadruped") {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.55, 4, 8), bodyMat);
    body.rotation.z = Math.PI / 2;
    body.position.set(0, 0.42, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 7), bodyMat);
    head.position.set(0.36, 0.54, 0);
    const mist = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.6, 8, 1, true), wispMat);
    mist.position.set(-0.08, 0.34, 0);
    root.add(body, head, mist);
  } else {
    const scale = preset === "small" ? 0.72 : 1.0;
    const cloak = new THREE.Mesh(
      new THREE.ConeGeometry(0.34 * scale, 1.15 * scale, 8, 1, true),
      bodyMat,
    );
    cloak.position.y = 0.62 * scale;
    const shoulders = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 * scale, 8, 6),
      bodyMat,
    );
    shoulders.scale.set(1.15, 0.72, 0.75);
    shoulders.position.y = 1.05 * scale;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 8, 8), bodyMat);
    head.position.y = 1.32 * scale;
    const aura = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26 * scale, 0.48 * scale, 1.28 * scale, 8, 1, true),
      wispMat,
    );
    aura.position.y = 0.66 * scale;
    root.add(cloak, shoulders, head, aura);
  }

  root.traverse((obj) => {
    obj.raycast = () => {};
  });

  return { root, materials };
}

/**
 * Spawns a subtle, ephemeral 3D perception visual effect directly on the tabletop.
 * Plays ONCE and cleans up all GPU allocations automatically on finish.
 */
export function spawnPerceptionCueFx(
  parent: THREE.Group,
  cue: EphemeralCueBroadcast,
  map: ArenaMap,
  nowMs: number,
  reducedMotion: boolean,
): ActivePerceptionCueFx | null {
  const visual = cue.visual;
  if (!visual) return null;

  const durationMs = Math.max(450, visual.durationMs);

  if (visual.effect === "silhouette_pass") {
    const startPos = cellToWorld(map, visual.from);
    const endPos = cellToWorld(map, visual.to ?? { x: visual.from.x + 6, y: visual.from.y });
    const targetOpacity = Math.max(0.06, Math.min(0.42, visual.opacity ?? 0.16));
    const { root, materials } = buildShadowSilhouetteMesh(visual.silhouettePreset ?? "medium");

    const dir = endPos.clone().sub(startPos);
    const yaw = Math.atan2(dir.x, dir.z);
    root.rotation.y = yaw;
    root.position.copy(startPos);
    parent.add(root);

    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      parent.remove(root);
      disposeObject(root);
    };

    return {
      update(currentMs: number) {
        if (disposed) return false;
        const t = Math.min(1, Math.max(0, (currentMs - nowMs) / durationMs));
        if (t >= 1) {
          dispose();
          return false;
        }
        // Smooth fade-in -> subtle glide -> fade-out envelope
        const envelope =
          t < 0.22 ? t / 0.22 : t > 0.76 ? (1 - t) / 0.24 : 1;
        const alpha = targetOpacity * Math.max(0, Math.min(1, envelope));
        for (const mat of materials) {
          mat.opacity = alpha * ((mat.userData.opacityScale as number | undefined) ?? 1);
        }

        if (reducedMotion) {
          root.position.lerpVectors(startPos, endPos, 0.5);
        } else {
          const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          root.position.lerpVectors(startPos, endPos, eased);
          // Slight organic sway & crouched stride
          root.position.y = Math.abs(Math.sin(t * Math.PI * 5)) * 0.055;
          root.position.z += Math.sin(t * Math.PI) * 0.25;
        }
        return true;
      },
      dispose,
    };
  }

  if (visual.effect === "bush_rustle" || visual.effect === "chest_twitch" || visual.effect === "rune_glint") {
    const origin = cellToWorld(map, visual.from);
    const root = new THREE.Group();
    root.position.set(origin.x, 0.18, origin.z);

    const pieces: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; rot: number }> = [];
    const isGlint = visual.effect === "rune_glint";
    const color = isGlint ? 0xd9e8ff : 0x3b4f34;
    const count = isGlint ? 3 : 6;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      const geo = isGlint
        ? new THREE.OctahedronGeometry(0.08, 0)
        : new THREE.PlaneGeometry(0.14, 0.08);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(Math.cos(angle) * 0.14, 0.1 + (i % 3) * 0.08, Math.sin(angle) * 0.14);
      mesh.raycast = () => {};
      root.add(mesh);
      pieces.push({
        mesh,
        vx: Math.cos(angle) * (isGlint ? 0.12 : 0.35),
        vy: isGlint ? 0.18 : 0.42 + (i % 2) * 0.14,
        vz: Math.sin(angle) * (isGlint ? 0.12 : 0.35),
        rot: (i % 2 === 0 ? 1 : -1) * 4.5,
      });
    }

    parent.add(root);
    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      parent.remove(root);
      disposeObject(root);
    };

    return {
      update(currentMs: number) {
        if (disposed) return false;
        const t = Math.min(1, Math.max(0, (currentMs - nowMs) / durationMs));
        if (t >= 1) {
          dispose();
          return false;
        }
        const peak = isGlint ? 0.42 : 0.5;
        mat.opacity = peak * Math.sin(t * Math.PI);
        if (!reducedMotion) {
          for (const piece of pieces) {
            piece.mesh.position.x = piece.vx * t * 0.9;
            piece.mesh.position.y = 0.12 + piece.vy * t - 0.38 * t * t;
            piece.mesh.position.z = piece.vz * t * 0.9;
            piece.mesh.rotation.z = piece.rot * t;
            piece.mesh.rotation.x = piece.rot * t * 0.6;
          }
        }
        return true;
      },
      dispose,
    };
  }

  return null;
}
