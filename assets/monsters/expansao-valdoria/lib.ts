// Shared procedural low-poly sculpt, kinematics, and animation-baking toolkit
// for the DVinte Valdória Bestiary expansion (Bugbear, Ettercap, Troll, Minotaur).
// Coordinate system: right-handed, +Y up, +Z forward, +X creature-left, -X creature-right.
import * as T from "three";

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export const UP = new T.Vector3(0, 1, 0);
export const TAU = Math.PI * 2;
export const V = (p: Vec3) => new T.Vector3(p[0], p[1], p[2]);

export function mat(
  name: string,
  color: number,
  opts: Partial<T.MeshStandardMaterialParameters> = {},
): T.MeshStandardMaterial {
  return new T.MeshStandardMaterial({
    name,
    color,
    flatShading: true,
    roughness: 0.84,
    metalness: 0.04,
    ...opts,
  });
}

export function metalMat(
  name: string,
  color: number,
  roughness = 0.48,
  metalness = 0.58,
): T.MeshStandardMaterial {
  return mat(name, color, { roughness, metalness });
}

export function glowMat(
  name: string,
  color: number,
  emissive: number,
  emissiveIntensity = 0.95,
): T.MeshStandardMaterial {
  return mat(name, color, {
    roughness: 0.32,
    metalness: 0.05,
    emissive,
    emissiveIntensity,
  });
}

export function grp(
  parent: T.Object3D,
  name: string,
  pos: Vec3 = [0, 0, 0],
  rot: Vec3 = [0, 0, 0],
): T.Group {
  const g = new T.Group();
  g.name = name;
  g.position.set(...pos);
  g.rotation.set(...rot);
  parent.add(g);
  return g;
}

export function addMesh(
  parent: T.Object3D,
  name: string,
  geometry: T.BufferGeometry,
  material: T.Material,
  pos: Vec3 = [0, 0, 0],
  rot: Vec3 = [0, 0, 0],
  scale: Vec3 = [1, 1, 1],
): T.Mesh {
  const m = new T.Mesh(geometry, material);
  m.name = name;
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function ell(
  parent: T.Object3D,
  name: string,
  pos: Vec3,
  radii: Vec3,
  material: T.Material,
  seg = 10,
  rot: Vec3 = [0, 0, 0],
): T.Mesh {
  const geo = new T.SphereGeometry(1, seg, Math.max(5, Math.round(seg * 0.65))).scale(
    radii[0],
    radii[1],
    radii[2],
  );
  return addMesh(parent, name, geo, material, pos, rot);
}

export function box(
  parent: T.Object3D,
  name: string,
  pos: Vec3,
  size: Vec3,
  material: T.Material,
  rot: Vec3 = [0, 0, 0],
): T.Mesh {
  return addMesh(parent, name, new T.BoxGeometry(size[0], size[1], size[2]), material, pos, rot);
}

export function rod(
  parent: T.Object3D,
  name: string,
  a: Vec3,
  b: Vec3,
  rBottom: number,
  rTop: number,
  material: T.Material,
  seg = 8,
): T.Mesh {
  const av = V(a);
  const bv = V(b);
  const d = bv.clone().sub(av);
  const len = Math.max(1e-4, d.length());
  const mid = av.addScaledVector(d, 0.5);
  const geo = new T.CylinderGeometry(rTop, rBottom, len, seg);
  const m = addMesh(parent, name, geo, material, [mid.x, mid.y, mid.z]);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

export interface LoftRing {
  center: Vec3;
  rx: number;
  ry: number;
  flatBottom?: number;
  flatTop?: number;
  ridge?: number;
  pitch?: number;
}

/** Organic closed loft connecting elliptical rings along +Y (horizontal slices) or +Z (front-to-back). */
export function loftGeo(rings: LoftRing[], radial = 12, axis: "y" | "z" = "y"): T.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const euler = new T.Euler();
  const pt = new T.Vector3();

  for (const ring of rings) {
    euler.set(ring.pitch ?? 0, 0, 0, "XYZ");
    const fb = ring.flatBottom ?? 1;
    const ft = ring.flatTop ?? 1;
    const ridge = ring.ridge ?? 0;

    for (let s = 0; s < radial; s++) {
      const th = (s / radial) * TAU;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      if (axis === "z") {
        const x = c * ring.rx;
        let y = sn * ring.ry;
        if (sn < 0) y *= fb;
        if (sn > 0) y *= ft;
        if (sn > 0.6 && ridge > 0) y += Math.pow((sn - 0.6) / 0.4, 2) * ridge;
        pt.set(x, y, 0).applyEuler(euler);
      } else {
        const x = c * ring.rx;
        let z = sn * ring.ry;
        if (sn < 0) z *= fb;
        if (sn > 0) z *= ft;
        if (sn < -0.6 && ridge > 0) z -= Math.pow((-sn - 0.6) / 0.4, 2) * ridge;
        pt.set(x, 0, z).applyEuler(euler);
      }
      positions.push(ring.center[0] + pt.x, ring.center[1] + pt.y, ring.center[2] + pt.z);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    const a0 = r * radial;
    const b0 = (r + 1) * radial;
    for (let s = 0; s < radial; s++) {
      const next = (s + 1) % radial;
      const a = a0 + s;
      const b = a0 + next;
      const c = b0 + next;
      const d = b0 + s;
      indices.push(a, d, b, b, d, c);
    }
  }

  const firstCenter = positions.length / 3;
  positions.push(...rings[0].center);
  for (let s = 0; s < radial; s++) {
    indices.push(firstCenter, s, (s + 1) % radial);
  }
  const lastCenter = positions.length / 3;
  positions.push(...rings[rings.length - 1].center);
  const lastStart = (rings.length - 1) * radial;
  for (let s = 0; s < radial; s++) {
    indices.push(lastCenter, lastStart + ((s + 1) % radial), lastStart + s);
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function loft(
  parent: T.Object3D,
  name: string,
  rings: LoftRing[],
  material: T.Material,
  radial = 12,
  axis: "y" | "z" = "y",
  pos: Vec3 = [0, 0, 0],
  rot: Vec3 = [0, 0, 0],
): T.Mesh {
  return addMesh(parent, name, loftGeo(rings, radial, axis), material, pos, rot);
}

/** Tapered faceted tube along a 3D CatmullRom spline (horns, claws, fangs, ears, tail, hair tufts). */
export function taperedTubeGeo(
  points: Vec3[],
  radii: number[],
  tubular = 10,
  radial = 7,
  flattenY = 1,
): T.BufferGeometry {
  const curve = new T.CatmullRomCurve3(points.map(V));
  const frames = curve.computeFrenetFrames(tubular, false);
  const positions: number[] = [];
  const indices: number[] = [];
  const p = new T.Vector3();
  const n = new T.Vector3();
  const b = new T.Vector3();

  const radAt = (t: number) => {
    const s = t * (radii.length - 1);
    const i0 = Math.min(radii.length - 1, Math.floor(s));
    const i1 = Math.min(radii.length - 1, i0 + 1);
    return T.MathUtils.lerp(radii[i0], radii[i1], s - i0);
  };

  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    curve.getPointAt(t, p);
    const r = Math.max(0.0015, radAt(t));
    n.copy(frames.normals[i]);
    b.copy(frames.binormals[i]);
    for (let s = 0; s < radial; s++) {
      const th = (s / radial) * TAU;
      const c = Math.cos(th);
      const sn = Math.sin(th) * flattenY;
      positions.push(
        p.x + r * (c * n.x + sn * b.x),
        p.y + r * (c * n.y + sn * b.y),
        p.z + r * (c * n.z + sn * b.z),
      );
    }
  }

  for (let i = 0; i < tubular; i++) {
    for (let s = 0; s < radial; s++) {
      const next = (s + 1) % radial;
      const a = i * radial + s;
      const d = (i + 1) * radial + s;
      const bIdx = i * radial + next;
      const c = (i + 1) * radial + next;
      indices.push(a, bIdx, d, bIdx, c, d);
    }
  }

  const startCap = positions.length / 3;
  curve.getPointAt(0, p);
  positions.push(p.x, p.y, p.z);
  for (let s = 0; s < radial; s++) {
    indices.push(startCap, (s + 1) % radial, s);
  }
  const endCap = positions.length / 3;
  curve.getPointAt(1, p);
  positions.push(p.x, p.y, p.z);
  const lastStart = tubular * radial;
  for (let s = 0; s < radial; s++) {
    indices.push(endCap, lastStart + s, lastStart + ((s + 1) % radial));
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function tube(
  parent: T.Object3D,
  name: string,
  points: Vec3[],
  radii: number[],
  material: T.Material,
  tubular = 10,
  radial = 7,
  flattenY = 1,
): T.Mesh {
  return addMesh(parent, name, taperedTubeGeo(points, radii, tubular, radial, flattenY), material);
}

/** Extruded beveled 2D contour centered along Z. */
export function plate(
  parent: T.Object3D,
  name: string,
  contour: Vec2[],
  depth: number,
  material: T.Material,
  pos: Vec3 = [0, 0, 0],
  rot: Vec3 = [0, 0, 0],
  bevel = 0.008,
): T.Mesh {
  const shape = new T.Shape();
  shape.moveTo(contour[0][0], contour[0][1]);
  for (let i = 1; i < contour.length; i++) shape.lineTo(contour[i][0], contour[i][1]);
  shape.closePath();
  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return addMesh(parent, name, geo, material, pos, rot);
}

/** Smoothstep piecewise envelope curve for punchy keyframe timing. */
export function env(t: number, keys: Array<[number, number]>): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      const u = T.MathUtils.clamp((t - t0) / Math.max(1e-6, t1 - t0), 0, 1);
      return T.MathUtils.lerp(v0, v1, u * u * (3 - 2 * u));
    }
  }
  return keys[keys.length - 1][1];
}

export function smooth01(x: number): number {
  const u = T.MathUtils.clamp(x, 0, 1);
  return u * u * (3 - 2 * u);
}

/**
 * Analytical 2-bone IK solver in world space for an arm/leg chain where
 * upperBone local -Y points from shoulder to elbow (length l1), and
 * lowerBone local -Y points from elbow to hand (length l2).
 */
export function solveTwoBoneChainDown(
  upper: T.Object3D,
  lower: T.Object3D,
  targetWorld: T.Vector3,
  poleDirWorld: T.Vector3,
  l1: number,
  l2: number,
): void {
  upper.parent!.updateMatrixWorld(true);
  const start = new T.Vector3();
  upper.getWorldPosition(start);

  const delta = targetWorld.clone().sub(start);
  const rawDist = delta.length();
  if (rawDist < 1e-5) return;
  const dir = delta.clone().divideScalar(rawDist);
  const dist = T.MathUtils.clamp(rawDist, Math.abs(l1 - l2) + 0.015, l1 + l2 - 0.004);

  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));

  const bend = poleDirWorld.clone().addScaledVector(dir, -poleDirWorld.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, 0, -1);
  bend.normalize();

  const elbowWorld = start.clone().addScaledVector(dir, along).addScaledVector(bend, height);
  const upperDir = elbowWorld.clone().sub(start).normalize();
  const lowerDir = targetWorld.clone().sub(elbowWorld).normalize();

  const down = new T.Vector3(0, -1, 0);
  const parentWorldQ = new T.Quaternion();
  upper.parent!.getWorldQuaternion(parentWorldQ);

  // Align -Y of upper to upperDir, with local +Z facing generally forward/outward smoothly
  const upperWorldQ = new T.Quaternion().setFromUnitVectors(down, upperDir);
  upper.quaternion.copy(parentWorldQ.clone().invert().multiply(upperWorldQ));
  upper.updateMatrixWorld(true);

  const upperWorldActual = new T.Quaternion();
  upper.getWorldQuaternion(upperWorldActual);
  const lowerWorldQ = new T.Quaternion().setFromUnitVectors(down, lowerDir);
  lower.quaternion.copy(upperWorldActual.clone().invert().multiply(lowerWorldQ));
  lower.updateMatrixWorld(true);
}

export interface BakedModelResult {
  root: T.Group;
  clips: T.AnimationClip[];
  strikeNodeName: string;
}

/**
 * Bakes Idle, Walk, Attack, Hit, and Death clips cleanly from a procedural pose function.
 * - Never writes tracks for `root` (guaranteed zero root drift).
 * - Clamps `core.position.y` against ground penetration on every frame when grounded.
 * - Omits static identity tracks matching the Idle(0) bind pose.
 */
export function bakeCharacterClips(
  root: T.Group,
  core: T.Group,
  animated: T.Object3D[],
  poseFn: (clip: string, u: number) => void,
  durations: Record<"Idle" | "Walk" | "Attack" | "Hit" | "Death", number>,
  fps = 36,
): T.AnimationClip[] {
  // Ground bind pose at Idle(0)
  poseFn("Idle", 0);
  root.updateMatrixWorld(true);
  const idleBox = new T.Box3().setFromObject(root, true);
  const groundLift = -idleBox.min.y;
  const applyGroundedPose = (clip: string, u: number) => {
    poseFn(clip, u);
    core.position.y += groundLift;
    root.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(root, true);
    if (b.min.y < 0.002) {
      core.position.y += 0.002 - b.min.y;
      root.updateMatrixWorld(true);
    }
  };

  // Capture bind pose at Idle(0)
  applyGroundedPose("Idle", 0);
  const bindPos = new Map<string, number[]>();
  const bindQuat = new Map<string, number[]>();
  for (const n of animated) {
    bindPos.set(n.name, n.position.toArray());
    bindQuat.set(n.name, n.quaternion.toArray());
  }

  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(durations)) {
    const steps = Math.max(12, Math.ceil(duration * fps));
    const times: number[] = [];
    const posBuf = new Map<string, number[]>(animated.map((n) => [n.name, []]));
    const quatBuf = new Map<string, number[]>(animated.map((n) => [n.name, []]));

    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      times.push(duration * u);
      applyGroundedPose(name, u);
      for (const n of animated) {
        posBuf.get(n.name)!.push(...n.position.toArray());
        quatBuf.get(n.name)!.push(...n.quaternion.toArray());
      }
    }

    const tracks: T.KeyframeTrack[] = [];
    for (const n of animated) {
      const pv = posBuf.get(n.name)!;
      const bp = bindPos.get(n.name)!;
      const posStatic = pv.every((v, idx) => Math.abs(v - pv[idx % 3]) < 1e-5);
      const posSameAsBind = posStatic && bp.every((v, idx) => Math.abs(v - pv[idx]) < 1e-5);
      if (!posSameAsBind) {
        tracks.push(
          posStatic
            ? new T.VectorKeyframeTrack(`${n.name}.position`, [0], pv.slice(0, 3))
            : new T.VectorKeyframeTrack(`${n.name}.position`, times, pv),
        );
      }

      const qv = quatBuf.get(n.name)!;
      const bq = bindQuat.get(n.name)!;
      const quatStatic = qv.every((v, idx) => Math.abs(v - qv[idx % 4]) < 1e-5);
      const quatSameAsBind = quatStatic && bq.every((v, idx) => Math.abs(v - qv[idx]) < 1e-5);
      if (!quatSameAsBind) {
        tracks.push(
          quatStatic
            ? new T.QuaternionKeyframeTrack(`${n.name}.quaternion`, [0], qv.slice(0, 4))
            : new T.QuaternionKeyframeTrack(`${n.name}.quaternion`, times, qv),
        );
      }
    }

    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }

  // Restore exact bind pose for GLB export
  applyGroundedPose("Idle", 0);
  return clips;
}
