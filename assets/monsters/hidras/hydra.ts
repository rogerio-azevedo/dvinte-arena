import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { sculptHead } from "../feras/heads";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

export interface HydraHeadSlot {
  /** Normalized horizontal slot in [-1, 1] */
  slot: number;
  /** Row: 0 = front/lower fan, 1 = upper crown row (for 8+ heads) */
  row: 0 | 1;
  n: T.Group;
  jaw: T.Group;
  neck: T.Group[];
}

export interface HydraRig {
  id: string;
  headCount: number;
  root: T.Group;
  body: T.Group;
  y: number;
  legs: {
    upper: T.Group;
    lower: T.Group;
    foot: T.Group;
    hip: Point;
    paw: Point;
    s: number;
    rear: boolean;
  }[];
  heads: HydraHeadSlot[];
  tail: T.Group[];
  tip: T.Group;
}

export interface HydraPalette {
  skin: number;
  shadow: number;
  belly: number;
  accent: number;
  scuteAlt: number;
}

/**
 * Distinct but cohesive palette progression derived from the 5-headed hydra
 * (`0x148577` emerald / `0xd8c970` gold belly / `0xf27d35` amber-orange crests)
 * deepening slightly as head count and CR rise (6 → 12 heads).
 */
export function hydraPalette(headCount: number): HydraPalette {
  const palettes: Record<number, HydraPalette> = {
    6: { skin: 0x168a73, shadow: 0x104c50, belly: 0xd9ca72, accent: 0xf48436, scuteAlt: 0xf0da88 },
    7: { skin: 0x1b7d64, shadow: 0x0f4441, belly: 0xd7c16c, accent: 0xf26b2e, scuteAlt: 0xebd180 },
    8: { skin: 0x1f725a, shadow: 0x123e3a, belly: 0xd0ba69, accent: 0xe85a2b, scuteAlt: 0xe4c674 },
    9: { skin: 0x19696b, shadow: 0x103647, belly: 0xcab870, accent: 0xf0922e, scuteAlt: 0xe2ce84 },
    10: { skin: 0x1c5f6e, shadow: 0x102f46, belly: 0xc8b272, accent: 0xec6d33, scuteAlt: 0xdec480 },
    11: { skin: 0x26546c, shadow: 0x142842, belly: 0xc7aa6b, accent: 0xe84d35, scuteAlt: 0xdab979 },
    12: { skin: 0x2f4868, shadow: 0x181f3b, belly: 0xd4b168, accent: 0xff6230, scuteAlt: 0xe8c77a },
  };
  return palettes[headCount] ?? palettes[6];
}

function optimizeHydraGeometry(root: T.Group) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const raw = obj.geometry;
    const merged = mergeVertices(raw, 1e-4);
    const col = merged.getAttribute("color");
    if (col && col.array instanceof Float32Array) {
      const u8 = new Uint8Array(col.count * 3);
      for (let i = 0; i < col.count * 3; i++) {
        u8[i] = Math.max(0, Math.min(255, Math.round(col.array[i] * 255)));
      }
      merged.setAttribute("color", new T.Uint8BufferAttribute(u8, 3, true));
    }
    raw.dispose();
    obj.geometry = merged;
  });
}

function link(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.y = Math.max(0.001, v.length());
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

function spine(chain: T.Group[], points: T.Vector3[]) {
  const curve = new T.CatmullRomCurve3(points);
  let prev = points[0];
  for (const [i, n] of chain.entries()) {
    const next = curve.getPoint((i + 1) / chain.length);
    link(n, prev, next);
    prev = next;
  }
}

/**
 * Generates balanced fan layout slots for 6..12 heads:
 * - 6..7 heads: single wide arched fan (like the canonical 5-headed hydra)
 * - 8..12 heads: 2 staggered rows (front-lower fan + rear-upper crown) so every head
 *   has a crisp, non-overlapping silhouette and legible count at tabletop zoom.
 */
function buildHeadLayout(headCount: number): { slot: number; row: 0 | 1 }[] {
  if (headCount <= 7) {
    return Array.from({ length: headCount }, (_, i) => ({
      slot: headCount === 1 ? 0 : (i / (headCount - 1)) * 2 - 1,
      row: 0 as const,
    }));
  }
  const upperCount = Math.floor(headCount / 2);
  const lowerCount = headCount - upperCount;
  const slots: { slot: number; row: 0 | 1 }[] = [];
  for (let i = 0; i < lowerCount; i++) {
    slots.push({
      slot: lowerCount === 1 ? 0 : (i / (lowerCount - 1)) * 2 - 1,
      row: 0,
    });
  }
  for (let i = 0; i < upperCount; i++) {
    slots.push({
      slot: upperCount === 1 ? 0 : ((i / (upperCount - 1)) * 2 - 1) * 0.84,
      row: 1,
    });
  }
  return slots;
}

export function buildHydra(id: string, headCount: number): HydraRig {
  const pal = hydraPalette(headCount);
  const ivory = 0xffe4ae;
  const brush = sculpt();
  const { rock, rod, finish } = brush;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");

  // Slightly broader shoulders as head count grows from 6 -> 12
  const bulk = 1 + (headCount - 5) * 0.028;
  const y = 0.61;
  const width = 0.56 * bulk;
  const length = 0.9 * (1 + (headCount - 5) * 0.015);
  const tall = 0.37 * (1 + (headCount - 5) * 0.014);

  rock(body, pal.skin, [0, 0, 0], [width, tall, length], [0, 0, 0], true);
  rock(body, pal.belly, [0, -tall * 0.36, 0.04], [width * 0.91, tall * 0.73, length * 0.84], [0, 0, 0], true);
  rock(body, pal.skin, [0, 0.06, 0.3], [width * 1.08, tall * 1.08, length * 0.68], [0, 0, 0], true);

  for (let i = 0; i < 5; i++) {
    const z = 0.14 - i * 0.21;
    rod(body, pal.accent, [0, tall * 0.83, z], [0, tall + 0.19 - i * 0.02, z - 0.16], 0.105, 0.006, 5);
    for (const s of SIDES) {
      rock(body, i % 2 ? pal.shadow : pal.skin, [s * width * 0.79, 0.04, z], [width * 0.25, 0.22, 0.23], [0.36, 0, 0]);
    }
  }

  for (let j = 0; j < 4; j++) {
    const radius = width * (0.52 - j * 0.065);
    rock(body, j % 2 ? pal.belly : pal.scuteAlt, [0, -0.236 + j * 0.079, length * (0.67 + 0.065 * j)], [radius, 0.112, 0.15]);
    for (const s of SIDES) {
      rock(body, pal.shadow, [s * width * 0.71, 0.034 - j * 0.064, length * 0.6 - j * 0.034], [width * 0.21, 0.16, 0.155], [0.44, 0, s * 0.41]);
    }
  }

  if (headCount === 9) {
    for (const s of SIDES) {
      for (let i=0;i<6;i++) {
        rock(body,i%2 ? pal.shadow : pal.skin,[s*.528,.146,.52-i*.208],[.172,.196,.214],[.25,0,-s*.27]);
        rod(body,pal.accent,[s*.532,.238,.518-i*.208],[s*.741,.37,.348-i*.208],.071,.002,5);
      }
      for(let i=0;i<4;i++) {
        rock(body,pal.scuteAlt,[s*(.31-i*.046),.169-i*.079,.773+i*.026],[.196,.079,.116],[0,0,s*.41]);
      }
    }
  }
  const legs: HydraRig["legs"] = [];
  for (const s of SIDES) {
    for (const rear of [false, true]) {
      const tag = (rear ? "Back" : "Front") + (s === 1 ? "L" : "R");
      const upper = joint(root, "Thigh" + tag);
      const lower = joint(root, "Shin" + tag);
      const foot = joint(root, "Paw" + tag);
      const r = 0.146;
      const z = rear ? -length * 0.535 : length * 0.495;
      const hip: Point = [s * width * 0.67, 0, z];
      const paw: Point = [s * (width + 0.114), r * 0.61, z + (rear ? -0.066 : 0.113)];
      rod(upper, pal.skin, [0, 0, 0], [0, 1, 0], r * 1.25, r * 0.97, 6);
      rock(upper, pal.skin, [0, 0.25, 0], [r * 1.44, 0.58, r * 1.44], [0, 0, 0], true);
      rod(lower, pal.shadow, [0, 0, 0], [0, 0.95, 0], r * 0.94, r * 0.58, 6);
      rod(lower, pal.skin, [0, 0.09, 0], [0, 0.7, 0], r, r * 0.77, 6);
      rock(lower, pal.shadow, [s * r * 0.45, 0.235, 0.01], [r * 1.04, 0.58, r * 1.12]);
      rod(lower, pal.belly, [s * r * 0.69, 0.23, 0], [s * r * 1.65, 0.06, -0.15], r * 0.52, 0.002, 5);
      rock(foot, pal.skin, [0, 0.04, 0.046], [r * 1.22, r * 0.84, r * 1.42], [0, 0, 0], true);
      for (let j = -1; j <= 1; j++) {
        const x = j * r * 0.74;
        const front = r * (j === 0 ? 1.3 : 1.08);
        rock(foot, pal.shadow, [x, 0, front], [r * 0.54, r * 0.62, r * 0.74]);
        rod(foot, ivory, [x, 0.016, front], [x * 1.22, -r * 0.46, front + r * 1.38], r * 0.38, 0.002, 5);
      }
      legs.push({ upper, lower, foot, hip, paw, s, rear });
    }
  }

  const headScale = headCount <= 6 ? 0.96 : headCount <= 8 ? 0.88 : headCount <= 10 ? 0.8 : 0.74;
  const neckLinks = headCount <= 7 ? 4 : 3;
  const layout = buildHeadLayout(headCount);
  const heads: HydraHeadSlot[] = layout.map(({ slot, row }, i) => {
    const n = joint(body, "Head" + (i + 1));
    const jaw = joint(n, "Jaw" + (i + 1));
    sculptHead(brush, n, jaw, "five-headed-hydra");
    n.scale.setScalar(headScale);

    const radius = 0.104 * headScale;
    const neck = Array.from({ length: neckLinks }, (_, k) => {
      const linkNode = joint(body, `Neck${i + 1}_${k}`);
      const taper = radius * (1.36 - 0.11 * k);
      rod(linkNode, pal.skin, [0, -0.08, 0], [0, 1.12, 0], taper, taper * 0.94, 5);
      rod(linkNode, pal.belly, [0, -0.05, taper * 0.68], [0, 1.05, taper * 0.66], taper * 0.44, taper * 0.39, 4);
      rod(linkNode, pal.accent, [0, 0.52, -taper * 0.58], [0, 0.88, -taper * 1.65], taper * 0.46, 0.001, 4);
      if (headCount === 9) {
        // A ring of neck scales bridges each flexible joint.
        rock(linkNode,pal.skin,[0,.07,0],[taper*1.22,.235,taper*1.16]);
        for(const side of SIDES) {
          rod(linkNode,pal.accent,[side*taper*.73,.26,0],[side*taper*1.67,.48,-taper*.84],taper*.34,.002,4);
          rock(linkNode,pal.scuteAlt,[side*taper*.31,.36,taper*.84],[taper*.46,.175,taper*.24],[0,0,-side*.28]);
        }
      }
      return linkNode;
    });
    return { slot, row, n, jaw, neck };
  });

  const tail = Array.from({ length: 7 }, (_, i) => {
    const n = joint(body, "Tail" + i);
    const r = 0.23 - i * 0.028;
    rod(n, pal.skin, [0, -0.06, 0], [0, 1.08, 0], r, r * 0.82, 6);
    rod(n, pal.shadow, [0, 0.03, 0], [0, 0.29, 0], r * 1.08, r * 1.01, 6);
    if (i < 5) {
      rod(n, pal.accent, [0, 0.48, -r * 0.6], [0, 0.84, -r * 1.65], r * 0.42, 0.002, 4);
    }
    return n;
  });
  const tip = joint(body, "TailTip");
  rod(tip, pal.accent, [0, 0, 0], [0, 0.03, -0.22], 0.05, 0.002, 5);

  finish();
  optimizeHydraGeometry(root);
  return { id, headCount, root, body, y, legs, heads, tail, tip };
}

/**
 * Picks up to 5 evenly distributed variant head indices (plus the primary center head for `Attack`)
 * so every Hydra displays rich alternating multi-head strikes without bloating GLB size.
 */
export function hydraVariantHeadIndices(headCount: number): { primary: number; variants: number[] } {
  const primary = Math.ceil(headCount / 2); // 1-based center head
  if (headCount === 6) {
    return { primary: 4, variants: [1, 6, 2, 5] };
  }
  const picks = new Set<number>([
    1,
    headCount,
    Math.max(1, Math.round(headCount * 0.28)),
    Math.min(headCount, Math.round(headCount * 0.72)),
  ]);
  picks.delete(primary);
  return { primary, variants: [...picks] };
}

export function animateHydra(rig: HydraRig, ms: number): T.AnimationClip[] {
  const { root, headCount, y, body, legs, heads, tail, tip } = rig;
  const { primary, variants } = hydraVariantHeadIndices(headCount);
  const fanWidth = headCount <= 6 ? 1.18 : headCount <= 8 ? 1.28 : 1.38;
  const twoRows = headCount >= 8;

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name.startsWith("Attack");
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) =>
      smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const strike = attack ? bell(0.26, 0.5, 0.81) : 0;
    const load = attack ? bell(0, 0.24, 0.46) : 0;
    const snap = attack ? bell(0.1, 0.37, 0.5) : 0;
    const flinch = name === "Hit" ? bell(0, 0.28, 1) : 0;
    const fall = name === "Death" ? smooth((t - 0.14) / 0.74) : 0;
    const bob = idle ? 0.021 * sin(u) : walk ? 0.043 * sin(2 * u) : 0;

    body.position.set(
      walk ? 0.052 * sin(u) : 0,
      y + bob - load * 0.085 - strike * 0.032 - flinch * 0.042 - fall * (y - 0.28),
      0.16 * strike - 0.11 * load - 0.14 * flinch,
    );
    body.rotation.set(
      0.12 * load - 0.12 * flinch + fall * 0.06,
      0,
      (walk ? 0.042 * sin(u) : 0) + fall * 0.16 + 0.12 * flinch,
    );

    const activeHead1Based =
      name === "Attack"
        ? primary
        : name.startsWith("Attack_Head")
          ? Number(name.slice("Attack_Head".length))
          : -1;

    for (const [i, { slot, row, n, jaw, neck }] of heads.entries()) {
      const attacking = activeHead1Based === i + 1;
      const phaseOffset = i * 1.13 + row * 1.4;
      const wave = sin(u + phaseOffset);
      const breathe = idle || walk ? wave : 0;
      const bite = attacking ? strike : 0;
      const prep = attacking ? load : 0;

      const start = V([
        slot * (twoRows ? 0.38 : 0.36),
        0.05 + row * 0.14,
        0.44 - 0.11 * Math.abs(slot) - row * 0.12,
      ]);

      const baseH = twoRows
        ? row === 1
          ? 1.54 - 0.22 * Math.abs(slot)
          : 1.02 - 0.22 * Math.abs(slot)
        : 1.46 - 0.38 * Math.abs(slot);

      const baseZ = twoRows
        ? (row === 1 ? 0.56 : 0.84) - 0.1 * Math.abs(slot)
        : 0.7 - 0.12 * Math.abs(slot);

      n.position.set(
        slot * fanWidth * (row === 1 ? 0.86 : 1) * (1 + 0.22 * fall) + breathe * 0.038,
        0.07 +
          breathe * 0.05 +
          baseH * (1 - fall) +
          prep * 0.14 -
          bite * (baseH - 0.42) -
          flinch * 0.12,
        baseZ +
          0.044 * cos(u + phaseOffset) +
          0.42 * fall +
          0.52 * fall * (1 - Math.abs(slot) * 0.28) +
          1.34 * bite -
          0.26 * prep -
          0.15 * flinch,
      );
      n.position.x *= 1 - 0.72 * bite;

      n.rotation.set(
        0.08 + wave * 0.034 - 0.36 * prep + 0.12 * bite - 0.24 * flinch + 0.14 * fall,
        slot * 0.28 * (1 - bite) - slot * 0.22 * bite + 0.08 * breathe,
        fall * 0.24 * slot + 0.06 * breathe,
      );

      const bend = start.clone().lerp(n.position, 0.44);
      bend.x += 0.28 * slot * (1 - fall) + 0.14 * slot * bite;
      bend.z -= (0.2 + row * 0.1) * (1 - fall) + 0.28 * prep;
      bend.y += 0.16 * bite + 0.08 * fall + row * 0.14 * (1 - fall);

      const crest = bend.clone().lerp(n.position, 0.56);
      crest.z -= 0.09 * (1 - fall);
      crest.y += 0.11 * (1 - fall);

      spine(neck, [start, bend, crest, n.position]);

      jaw.rotation.x =
        0.13 +
        0.048 * wave +
        (attacking ? snap * 0.78 - 0.1 * bite : 0) +
        flinch * 0.24 +
        fall * 0.14;
    }

    const tailWave = sin(u - 0.52);
    const tailZ = -1.75;
    const end = V([0.46 + 0.16 * tailWave, -0.28 * (1 - fall), tailZ]);
    spine(tail, [
      V([0, 0, -0.45]),
      V([0.08, -0.12 * (1 - fall), -0.82]),
      V([0.33, 0.16 * tailWave * (1 - fall), tailZ * 0.84]),
      end,
    ]);
    tip.position.copy(end);

    body.updateMatrixWorld(true);
    const floor = new T.Box3().setFromObject(body, true).min.y;
    body.position.y += Math.max(0, 0.02 - floor);
    body.updateMatrix();

    for (const { s, rear, hip, paw, upper, lower, foot } of legs) {
      const a = V(hip).applyMatrix4(body.matrix);
      const b = V(paw);
      const phase = u + (s > 0 ? PI : 0) + (rear ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(phase)) * 0.15;
        b.z -= 0.22 * cos(phase);
      }
      b.x += s * fall * 0.21;
      b.z += fall * (rear ? -0.13 : 0.26) + (!rear ? 0.26 * strike : 0);
      if (!rear) b.y += 0.09 * strike;
      const m = a.clone().lerp(b, 0.51);
      m.x += s * 0.13;
      m.y += 0.036;
      m.z += (rear ? 1 : -1) * (0.17 + fall * 0.068);
      link(upper, a, m);
      link(lower, m, b);
      foot.position.copy(b);
      foot.rotation.set(0, s * 0.12, 0);
    }

    // Exact vertex-level ground contact clamp (never sinks below y = 0)
    root.updateMatrixWorld(true);
    const fullBox = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(fullBox.min.y)) {
      const shiftY = -fullBox.min.y;
      for (const child of root.children) child.position.y += shiftY;
    }
  }

  pose("Idle", 0);
  const clips: T.AnimationClip[] = [];
  const lengths: Record<string, number> = {
    Idle: 2.66,
    Walk: 1.145,
    Attack: ms * 0.002,
    Hit: 0.525,
    Death: 1.495,
  };
  for (const h of variants) {
    lengths[`Attack_Head${h}`] = ms * 0.002;
  }

  // Keep keyframe density compact so multi-head GLBs stay within existing Hydra budget
  const sampleHz = headCount <= 7 ? 12 : headCount <= 10 ? 10 : 8;

  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [];
    const tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = Math.max(12, Math.ceil(duration * sampleHz));
    const data = new Map<string, number[]>();
    for (let i = 0; i <= frames; i++) {
      times.push((duration * i) / frames);
      pose(name, i / frames);
      for (const n of nodes) {
        for (const k of ["position", "quaternion", "scale"] as const) {
          const key = n.name + "." + k;
          if (!data.has(key)) data.set(key, []);
          data.get(key)!.push(...n[k].toArray());
        }
      }
    }
    pose("Idle", 0);
    for (const [key, values] of data) {
      const q = key.endsWith(".quaternion");
      const width = q ? 4 : 3;
      if (values.every((x, i) => Math.abs(x - values[i % width]) < 1e-5)) {
        const [node, prop] = key.split(".");
        const base = root
          .getObjectByName(node)!
          [prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-5)) continue;
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4))
            : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)),
        );
      } else {
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, times, values)
            : new T.VectorKeyframeTrack(key, times, values),
        );
      }
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}
