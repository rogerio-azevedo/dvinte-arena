import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips, buildSpectralUndead } from "../lote17/undead";
import { BESTIARIO_LOTE19_TOKENS } from "../../../lib/minis/bestiario-lote19";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote19/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function linkLimb(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.set(1, Math.max(0.001, v.length()), 1);
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

function buildWolfSkeleton(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.85;
  const bone = 0xe6dec8;
  const dark = 0xb5aa92;
  const eyeMat = lit(0x6aff72);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Spine + ribcage + pelvis
  rod(body, bone, [0, 0.06 * sc, -0.44 * sc], [0, 0.08 * sc, 0.44 * sc], 0.055 * sc, 0.062 * sc, 6);
  rock(body, bone, [0, 0.02 * sc, -0.38 * sc], [0.16 * sc, 0.1 * sc, 0.14 * sc], [0, 0, 0], true);
  for (let i = 0; i < 5; i++) {
    const z = (0.36 - i * 0.12) * sc;
    const rw = (0.16 + (i === 1 ? 0.03 : 0)) * sc;
    for (const s of SIDES) {
      rod(body, bone, [0, 0.08 * sc, z], [s * rw, -0.04 * sc, z], 0.02 * sc, 0.015 * sc, 4);
      rod(body, bone, [s * rw, -0.04 * sc, z], [s * 0.04 * sc, -0.16 * sc, z + 0.02 * sc], 0.015 * sc, 0.011 * sc, 4);
    }
  }

  const neck = joint(body, "Neck", [0, 0.08 * sc, 0.44 * sc]);
  rod(neck, bone, [0, 0, 0], [0, 0.18 * sc, 0.24 * sc], 0.05 * sc, 0.044 * sc, 5);
  rock(neck, bone, [0, 0.22 * sc, 0.34 * sc], [0.115 * sc, 0.11 * sc, 0.15 * sc], [0, 0, 0], true);
  rod(neck, bone, [0, 0.21 * sc, 0.44 * sc], [0, 0.17 * sc, 0.62 * sc], 0.068 * sc, 0.036 * sc, 5);
  for (const s of SIDES) {
    rod(neck, dark, [s * 0.08 * sc, 0.3 * sc, 0.28 * sc], [s * 0.12 * sc, 0.4 * sc, 0.24 * sc], 0.024 * sc, 0.005 * sc, 4);
    rock(neck, eyeMat, [s * 0.062 * sc, 0.25 * sc, 0.43 * sc], [0.024 * sc, 0.02 * sc, 0.018 * sc], [0, 0, 0], true);
  }
  const jaw = joint(neck, "Jaw", [0, 0.14 * sc, 0.36 * sc]);
  rod(jaw, dark, [0, 0, 0], [0, -0.02 * sc, 0.24 * sc], 0.045 * sc, 0.022 * sc, 5);

  const tail = joint(body, "Tail", [0, 0.06 * sc, -0.46 * sc]);
  rod(tail, bone, [0, 0, 0], [0, -0.1 * sc, -0.42 * sc], 0.032 * sc, 0.01 * sc, 5);

  const legDefs = [
    { name: "FR", side: -1, front: true, hip: [-0.17 * sc, -0.02 * sc, 0.3 * sc] as Point, foot: [-0.18 * sc, 0, 0.32 * sc] as Point },
    { name: "FL", side: 1, front: true, hip: [0.17 * sc, -0.02 * sc, 0.3 * sc] as Point, foot: [0.18 * sc, 0, 0.32 * sc] as Point },
    { name: "BR", side: -1, front: false, hip: [-0.17 * sc, -0.02 * sc, -0.34 * sc] as Point, foot: [-0.18 * sc, 0, -0.36 * sc] as Point },
    { name: "BL", side: 1, front: false, hip: [0.17 * sc, -0.02 * sc, -0.34 * sc] as Point, foot: [0.18 * sc, 0, -0.36 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, bone, [0, 0, 0], [0, 1, 0], 0.042 * sc, 0.03 * sc, 5);
    rod(lower, bone, [0, 0, 0], [0, 1, 0], 0.03 * sc, 0.022 * sc, 5);
    rock(foot, dark, [0, 0.024 * sc, 0.04 * sc], [0.045 * sc, 0.024 * sc, 0.08 * sc], [0, 0, 0], true);
    return { ...d, footRest: d.foot, upper, lower, foot };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.05 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.42 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.22 * load + 0.24 * strike - 0.14 * flinch + 0.16 * fall, 0, flinch * 0.16 + 1.44 * fall);
    body.scale.set(1, 1 - fall * 0.36, 1);
    neck.rotation.set(-0.22 * load + 0.34 * strike + 0.06 * sin(u) * (1 - fall) + 0.35 * fall, 0.1 * sin(u) * (1 - fall), 0);
    jaw.rotation.x = 0.08 + 0.62 * strike + 0.15 * fall;
    tail.rotation.set(0.1 * sin(u) * (1 - fall), 0.28 * sin(u) * (1 - fall), 0);

    body.updateMatrixWorld(true);
    for (const l of legDefs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.16 * sc;
        b.z -= cos(ph) * 0.22 * sc;
      }
      if (attack && l.front) {
        b.y += 0.18 * sc * strike;
        b.z += 0.26 * sc * strike;
      }
      b.x += l.side * fall * 0.3 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.z += (l.front ? -0.1 : -0.12) * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, fall * 1.1);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 0.96, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildWyvernZombie(impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 1.24;
  const hide = 0x586652;
  const darkHide = 0x3b4537;
  const wingCol = 0x3d2e35;
  const bone = 0xe0d8c0;
  const eyeMat = lit(0xdce644);
  const venomMat = lit(0x74e638);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.72 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Wyvern torso + exposed zombie ribs on flank
  rod(body, hide, [0, -0.06 * sc, -0.34 * sc], [0, 0.16 * sc, 0.36 * sc], 0.2 * sc, 0.24 * sc, 7);
  for (let r = 0; r < 3; r++) {
    rod(body, bone, [0.12 * sc, (0.04 + r * 0.06) * sc, (0.04 + r * 0.08) * sc], [0.24 * sc, (-0.02 + r * 0.05) * sc, (0.02 + r * 0.08) * sc], 0.018 * sc, 0.014 * sc, 4);
  }

  // Long serpentine wyvern neck & horned head
  const neck = joint(body, "Neck", [0, 0.16 * sc, 0.34 * sc]);
  rod(neck, hide, [0, 0, 0], [0, 0.32 * sc, 0.28 * sc], 0.12 * sc, 0.095 * sc, 6);
  rock(neck, hide, [0, 0.36 * sc, 0.38 * sc], [0.15 * sc, 0.13 * sc, 0.19 * sc], [0, 0, 0], true);
  rod(neck, darkHide, [0, 0.34 * sc, 0.52 * sc], [0, 0.3 * sc, 0.74 * sc], 0.09 * sc, 0.048 * sc, 5);
  for (const s of SIDES) {
    rod(neck, bone, [s * 0.1 * sc, 0.44 * sc, 0.32 * sc], [s * 0.2 * sc, 0.6 * sc, 0.16 * sc], 0.032 * sc, 0.006 * sc, 5);
    rock(neck, eyeMat, [s * 0.09 * sc, 0.39 * sc, 0.5 * sc], [0.028 * sc, 0.022 * sc, 0.02 * sc], [0, 0, 0], true);
  }
  const jaw = joint(neck, "Jaw", [0, 0.26 * sc, 0.42 * sc]);
  rod(jaw, darkHide, [0, 0, 0], [0, -0.02 * sc, 0.28 * sc], 0.06 * sc, 0.03 * sc, 5);

  // Two huge tattered wyvern wings
  const wings: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Wing${s > 0 ? "L" : "R"}`, [s * 0.22 * sc, 0.2 * sc, 0.14 * sc]);
    rod(g, bone, [0, 0, 0], [s * 0.68 * sc, 0.46 * sc, -0.1 * sc], 0.04 * sc, 0.026 * sc, 5);
    rod(g, bone, [s * 0.68 * sc, 0.46 * sc, -0.1 * sc], [s * 1.18 * sc, 0.14 * sc, -0.44 * sc], 0.026 * sc, 0.012 * sc, 5);
    plate(
      g,
      wingCol,
      [0, 0, 0],
      [
        [0, 0],
        [s * 0.68 * sc, 0.46 * sc],
        [s * 1.16 * sc, 0.12 * sc],
        [s * 0.52 * sc, -0.18 * sc],
        [0, -0.12 * sc],
      ],
      0.024 * sc,
      [0.2, 0, 0],
    );
    wings.push({ side: s, g });
  }

  // Long venomous stinger tail arching over back!
  const tailSegs: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, -0.04 * sc, -0.38 * sc] : [0, 0.04 * sc, -0.34 * sc]);
    rod(seg, i === 2 ? darkHide : hide, [0, 0, 0], [0, (0.04 + i * 0.08) * sc, -0.36 * sc], (0.095 - i * 0.022) * sc, (0.072 - i * 0.02) * sc, 5);
    if (i === 2) {
      rod(seg, venomMat, [0, 0.2 * sc, -0.36 * sc], [0, 0.34 * sc, -0.54 * sc], 0.042 * sc, 0.006 * sc, 5);
    }
    tailSegs.push(seg);
    tp = seg;
  }

  // Bipedal wyvern hind legs with talons
  const legs = [
    { name: "R", side: -1, hip: [-0.2 * sc, -0.1 * sc, -0.06 * sc] as Point, foot: [-0.24 * sc, 0, 0.02 * sc] as Point },
    { name: "L", side: 1, hip: [0.2 * sc, -0.1 * sc, -0.06 * sc] as Point, foot: [0.24 * sc, 0, 0.02 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, hide, [0, 0, 0], [0, 1, 0], 0.082 * sc, 0.062 * sc, 6);
    rod(lower, darkHide, [0, 0, 0], [0, 1, 0], 0.062 * sc, 0.048 * sc, 6);
    rock(foot, darkHide, [0, 0.03 * sc, 0.08 * sc], [0.09 * sc, 0.035 * sc, 0.16 * sc], [0, 0, 0], true);
    for (const dx of [-0.04, 0, 0.04]) {
      rod(foot, bone, [dx * sc, 0.03 * sc, 0.18 * sc], [dx * sc, 0.02 * sc, 0.28 * sc], 0.016 * sc, 0.004 * sc, 4);
    }
    return { ...d, footRest: d.foot, upper, lower, foot };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.04 * sin(u) * sc : walk ? 0.14 * sc + 0.06 * sin(u) * sc : 0) - 0.06 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.46 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.18 * load + 0.28 * strike - 0.16 * flinch + 0.18 * fall, 0, flinch * 0.14 + 0.14 * fall);
    body.scale.set(1 + fall * 0.08, 1 - fall * 0.56, 1);
    neck.rotation.set(-0.22 * load + 0.38 * strike + 0.08 * sin(u) * (1 - fall) + 0.55 * fall, 0.1 * sin(u) * (1 - fall), 0);
    jaw.rotation.x = 0.08 + 0.56 * strike + 0.16 * fall;

    for (const w of wings) {
      const flap = (idle ? 0.18 * sin(u) : walk ? 0.48 * sin(u) : 0.36 * load - 0.52 * strike) * (1 - fall);
      w.g.rotation.set(0.1 * sin(u) * (1 - fall) + 0.3 * fall, 0, w.side * (flap - 0.58 * fall));
    }
    for (let i = 0; i < tailSegs.length; i++) {
      tailSegs[i].rotation.set((0.12 * sin(u - i * 0.7) + 0.25 * strike) * (1 - fall) - 0.12 * fall, 0.22 * sin(u - i * 0.7) * (1 - fall), 0);
    }

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += 0.12 * sc + Math.max(0, sin(ph)) * 0.12 * sc;
        b.z -= cos(ph) * 0.18 * sc;
      }
      b.x += l.side * fall * 0.35 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.z -= 0.16 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, fall * 1.1);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.38, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildRedDragonSkeleton(impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 1.62;
  const bone = 0xe8dfd0;
  const darkBone = 0xb8ad98;
  const charredWing = 0x3b2220;
  const emberMat = lit(0xff5a1f);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.66 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Spine + massive draconic bone ribcage + dorsal bone crest
  rod(body, bone, [0, 0.06 * sc, -0.56 * sc], [0, 0.12 * sc, 0.54 * sc], 0.072 * sc, 0.088 * sc, 6);
  rock(body, bone, [0, 0.02 * sc, -0.48 * sc], [0.22 * sc, 0.13 * sc, 0.18 * sc], [0, 0, 0], true);
  for (let i = 0; i < 6; i++) {
    const z = (0.44 - i * 0.15) * sc;
    const rw = (0.24 + (i === 1 || i === 2 ? 0.04 : 0)) * sc;
    rod(body, darkBone, [0, 0.12 * sc, z], [0, 0.24 * sc, z - 0.04 * sc], 0.022 * sc, 0.005 * sc, 4);
    for (const s of SIDES) {
      rod(body, bone, [0, 0.1 * sc, z], [s * rw, -0.05 * sc, z], 0.024 * sc, 0.018 * sc, 4);
      rod(body, bone, [s * rw, -0.05 * sc, z], [s * 0.06 * sc, -0.2 * sc, z + 0.03 * sc], 0.018 * sc, 0.013 * sc, 4);
    }
  }

  // Sweeping serpentine dragon skeletal neck + horned skull + glowing ember eyes
  const neck = joint(body, "Neck", [0, 0.12 * sc, 0.54 * sc]);
  rod(neck, bone, [0, 0, 0], [0, 0.38 * sc, 0.34 * sc], 0.072 * sc, 0.058 * sc, 6);
  for (let i = 0; i < 3; i++) {
    const f = (i + 1) / 4;
    rod(neck, darkBone, [0, f * 0.38 * sc, f * 0.34 * sc], [0, (f * 0.38 + 0.09) * sc, (f * 0.34 - 0.06) * sc], 0.018 * sc, 0.004 * sc, 4);
  }
  rock(neck, bone, [0, 0.42 * sc, 0.44 * sc], [0.15 * sc, 0.14 * sc, 0.2 * sc], [0, 0, 0], true);
  rod(neck, bone, [0, 0.4 * sc, 0.58 * sc], [0, 0.35 * sc, 0.86 * sc], 0.095 * sc, 0.052 * sc, 6);
  for (const s of SIDES) {
    // Swept-back red dragon horns!
    rod(neck, darkBone, [s * 0.11 * sc, 0.5 * sc, 0.38 * sc], [s * 0.24 * sc, 0.72 * sc, 0.1 * sc], 0.036 * sc, 0.007 * sc, 5);
    rod(neck, darkBone, [s * 0.13 * sc, 0.44 * sc, 0.34 * sc], [s * 0.22 * sc, 0.52 * sc, 0.16 * sc], 0.024 * sc, 0.006 * sc, 4);
    rock(neck, emberMat, [s * 0.088 * sc, 0.45 * sc, 0.56 * sc], [0.032 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
  }
  const jaw = joint(neck, "Jaw", [0, 0.32 * sc, 0.46 * sc]);
  rod(jaw, darkBone, [0, 0, 0], [0, -0.03 * sc, 0.36 * sc], 0.065 * sc, 0.032 * sc, 5);

  // Huge skeletal dragon wings with charred remnants
  const wings: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Wing${s > 0 ? "L" : "R"}`, [s * 0.22 * sc, 0.18 * sc, 0.22 * sc]);
    rod(g, bone, [0, 0, 0], [s * 0.72 * sc, 0.54 * sc, -0.06 * sc], 0.042 * sc, 0.028 * sc, 5);
    rod(g, bone, [s * 0.72 * sc, 0.54 * sc, -0.06 * sc], [s * 1.32 * sc, 0.18 * sc, -0.46 * sc], 0.028 * sc, 0.012 * sc, 5);
    rod(g, bone, [s * 0.72 * sc, 0.54 * sc, -0.06 * sc], [s * 0.92 * sc, -0.06 * sc, -0.32 * sc], 0.018 * sc, 0.008 * sc, 4);
    plate(
      g,
      charredWing,
      [0, 0, 0],
      [
        [0, 0],
        [s * 0.72 * sc, 0.54 * sc],
        [s * 1.28 * sc, 0.16 * sc],
        [s * 0.62 * sc, -0.18 * sc],
        [0, -0.1 * sc],
      ],
      0.022 * sc,
      [0.18, 0, 0],
    );
    wings.push({ side: s, g });
  }

  // Long skeletal dragon tail
  const tailSegs: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.04 * sc, -0.58 * sc] : [0, -0.02 * sc, -0.42 * sc]);
    rod(seg, bone, [0, 0, 0], [0, -0.02 * sc, -0.44 * sc], (0.062 - i * 0.016) * sc, (0.044 - i * 0.014) * sc, 5);
    tailSegs.push(seg);
    tp = seg;
  }

  const legs = [
    { name: "FR", side: -1, front: true, hip: [-0.24 * sc, -0.06 * sc, 0.36 * sc] as Point, foot: [-0.28 * sc, 0, 0.38 * sc] as Point },
    { name: "FL", side: 1, front: true, hip: [0.24 * sc, -0.06 * sc, 0.36 * sc] as Point, foot: [0.28 * sc, 0, 0.38 * sc] as Point },
    { name: "BR", side: -1, front: false, hip: [-0.24 * sc, -0.06 * sc, -0.4 * sc] as Point, foot: [-0.28 * sc, 0, -0.42 * sc] as Point },
    { name: "BL", side: 1, front: false, hip: [0.24 * sc, -0.06 * sc, -0.4 * sc] as Point, foot: [0.28 * sc, 0, -0.42 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, bone, [0, 0, 0], [0, 1, 0], 0.056 * sc, 0.042 * sc, 5);
    rod(lower, bone, [0, 0, 0], [0, 1, 0], 0.042 * sc, 0.032 * sc, 5);
    rock(foot, darkBone, [0, 0.03 * sc, 0.06 * sc], [0.068 * sc, 0.032 * sc, 0.12 * sc], [0, 0, 0], true);
    return { ...d, footRest: d.foot, upper, lower, foot };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.03 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.06 * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.48 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.18 * load + 0.26 * strike - 0.14 * flinch + 0.14 * fall, 0, flinch * 0.14 + 0.14 * fall);
    body.scale.set(1 + fall * 0.08, 1 - fall * 0.58, 1);
    neck.rotation.set(-0.24 * load + 0.42 * strike + 0.08 * sin(u) * (1 - fall) + 0.62 * fall, 0.12 * sin(u) * (1 - fall), 0);
    jaw.rotation.x = 0.08 + 0.64 * strike + 0.18 * fall;

    for (const w of wings) {
      const flap = (idle ? 0.16 * sin(u) : walk ? 0.42 * sin(u) : 0.34 * load - 0.48 * strike) * (1 - fall);
      w.g.rotation.set(0.08 * sin(u) * (1 - fall) + 0.28 * fall, 0, w.side * (flap - 0.6 * fall));
    }
    for (let i = 0; i < tailSegs.length; i++) {
      tailSegs[i].rotation.set(-0.08 * fall, 0.24 * sin(u - i * 0.7) * (1 - fall), 0);
    }

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.18 * sc;
        b.z -= cos(ph) * 0.24 * sc;
      }
      if (attack && l.front) {
        b.y += 0.2 * sc * strike;
        b.z += 0.3 * sc * strike;
      }
      b.x += l.side * fall * 0.38 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.z -= 0.12 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, fall * 1.1);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.24, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildAnimatedChairSmall(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.78;
  const oak = 0x7c502c;
  const darkOak = 0x4f3018;
  const brass = 0xc89e44;
  const runeMat = lit(0xffb838);

  const root = new T.Group();
  root.name = "Root";
  const seatY = 0.42 * sc;
  const body = joint(root, "Body", [0, seatY, 0]);

  // Carved oak seat + glowing animation rune emblem
  rock(body, oak, [0, 0, 0], [0.26 * sc, 0.045 * sc, 0.25 * sc], [0, 0, 0], true);
  rock(body, brass, [0, 0.03 * sc, 0.14 * sc], [0.16 * sc, 0.025 * sc, 0.04 * sc], [0, 0, 0], true);
  // High ornate backrest with slats + glowing amber sigil
  const back = joint(body, "Back", [0, 0.04 * sc, -0.22 * sc]);
  for (const s of SIDES) {
    rod(back, darkOak, [s * 0.21 * sc, 0, 0], [s * 0.22 * sc, 0.56 * sc, -0.04 * sc], 0.034 * sc, 0.03 * sc, 6);
    rock(back, brass, [s * 0.22 * sc, 0.58 * sc, -0.04 * sc], [0.042 * sc, 0.045 * sc, 0.042 * sc], [0, 0, 0], true);
  }
  rock(back, oak, [0, 0.48 * sc, -0.03 * sc], [0.24 * sc, 0.07 * sc, 0.038 * sc], [0, 0, 0], true);
  rock(back, oak, [0, 0.26 * sc, -0.02 * sc], [0.21 * sc, 0.055 * sc, 0.032 * sc], [0, 0, 0], true);
  rock(back, runeMat, [0, 0.38 * sc, 0.015 * sc], [0.068 * sc, 0.068 * sc, 0.028 * sc], [0, 0, PI * 0.25], true);

  // 4 animated wooden chair legs!
  const legs = [
    { name: "FR", x: -0.19 * sc, z: 0.19 * sc, front: true, side: -1 },
    { name: "FL", x: 0.19 * sc, z: 0.19 * sc, front: true, side: 1 },
    { name: "BR", x: -0.19 * sc, z: -0.19 * sc, front: false, side: -1 },
    { name: "BL", x: 0.19 * sc, z: -0.19 * sc, front: false, side: 1 },
  ].map((d) => {
    const leg = joint(body, `Leg${d.name}`, [d.x, -0.02 * sc, d.z]);
    rod(leg, darkOak, [0, 0, 0], [0, -0.4 * sc, 0], 0.036 * sc, 0.026 * sc, 6);
    rock(leg, brass, [0, -0.39 * sc, 0], [0.036 * sc, 0.026 * sc, 0.036 * sc], [0, 0, 0], true);
    return { ...d, leg };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    body.position.set(0, seatY + (idle ? 0.025 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.07 * sc : 0.12 * strike * sc) - 0.04 * flinch * sc - fall * (seatY - 0.14 * sc), (0.44 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.3 * load + 0.42 * strike - 0.2 * flinch + 1.52 * fall, walk ? 0.12 * sin(u) : 0, (idle ? 0.05 * sin(u) : 0) + flinch * 0.2 + 0.22 * fall);
    body.scale.set(1 + fall * 0.1, 1 - fall * 0.42, 1 - fall * 0.34);

    for (const l of legs) {
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      const stride = walk ? 0.55 * sin(ph) : 0;
      const kick = attack && l.front ? -0.65 * strike : 0;
      l.leg.rotation.set(stride + kick + fall * (l.front ? -0.8 : 0.8), 0, l.side * fall * 0.45);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 0.92, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildAnimatedArmorMedium(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.02;
  const steel = 0x7c8694;
  const darkSteel = 0x454d58;
  const gold = 0xcda448;
  const glowMat = lit(0x4ee0ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.52 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Empty floating plate armor segments held together by glowing arcane blue force!
  rock(body, darkSteel, [0, 0, 0], [0.18 * sc, 0.09 * sc, 0.14 * sc], [0, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  rod(torso, steel, [0, 0.02 * sc, 0], [0, 0.44 * sc, 0.02 * sc], 0.17 * sc, 0.23 * sc, 7);
  rock(torso, gold, [0, 0.26 * sc, 0.18 * sc], [0.11 * sc, 0.12 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(torso, glowMat, [0, 0.26 * sc, 0.21 * sc], [0.055 * sc, 0.075 * sc, 0.025 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(torso, steel, [s * 0.25 * sc, 0.4 * sc, 0.02 * sc], [0.11 * sc, 0.09 * sc, 0.11 * sc], [0, 0, -s * 0.25], true);
    rock(torso, gold, [s * 0.26 * sc, 0.44 * sc, 0.02 * sc], [0.08 * sc, 0.03 * sc, 0.08 * sc], [0, 0, -s * 0.25], true);
  }

  // Hollow knight helm with glowing cyan visor slit + plume crest
  const head = joint(torso, "Head", [0, 0.5 * sc, 0.02 * sc]);
  rock(head, steel, [0, 0.1 * sc, 0.01 * sc], [0.125 * sc, 0.145 * sc, 0.135 * sc], [0, 0, 0], true);
  rock(head, glowMat, [0, 0.11 * sc, 0.135 * sc], [0.095 * sc, 0.024 * sc, 0.024 * sc], [0, 0, 0], true);
  rock(head, gold, [0, 0.23 * sc, -0.02 * sc], [0.03 * sc, 0.09 * sc, 0.14 * sc], [-0.15, 0, 0], true);

  // Heavy gauntleted arms
  const armUpL = joint(torso, "ArmUpL", [0.27 * sc, 0.36 * sc, 0.02 * sc]);
  rod(armUpL, darkSteel, [0, 0, 0], [0.04 * sc, -0.22 * sc, 0.06 * sc], 0.068 * sc, 0.058 * sc, 6);
  const armLowL = joint(armUpL, "ArmLowL", [0.04 * sc, -0.22 * sc, 0.06 * sc]);
  rod(armLowL, steel, [0, 0, 0], [0, -0.18 * sc, 0.18 * sc], 0.06 * sc, 0.056 * sc, 6);
  rock(armLowL, gold, [0, -0.2 * sc, 0.22 * sc], [0.072 * sc, 0.068 * sc, 0.082 * sc], [0, 0, 0], true);

  const armUpR = joint(torso, "ArmUpR", [-0.27 * sc, 0.36 * sc, 0.02 * sc]);
  rod(armUpR, darkSteel, [0, 0, 0], [-0.04 * sc, -0.22 * sc, 0.06 * sc], 0.068 * sc, 0.058 * sc, 6);
  const armLowR = joint(armUpR, "ArmLowR", [-0.04 * sc, -0.22 * sc, 0.06 * sc]);
  rod(armLowR, steel, [0, 0, 0], [0, -0.18 * sc, 0.18 * sc], 0.06 * sc, 0.056 * sc, 6);
  rock(armLowR, gold, [0, -0.2 * sc, 0.22 * sc], [0.072 * sc, 0.068 * sc, 0.082 * sc], [0, 0, 0], true);

  const thighL = joint(body, "ThighL", [0.11 * sc, -0.04 * sc, 0]);
  rod(thighL, steel, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], 0.074 * sc, 0.062 * sc, 6);
  const shinL = joint(thighL, "ShinL", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinL, darkSteel, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], 0.064 * sc, 0.054 * sc, 6);
  rock(shinL, steel, [0, -0.24 * sc, 0.05 * sc], [0.072 * sc, 0.042 * sc, 0.13 * sc], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.11 * sc, -0.04 * sc, 0]);
  rod(thighR, steel, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], 0.074 * sc, 0.062 * sc, 6);
  const shinR = joint(thighR, "ShinR", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinR, darkSteel, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], 0.064 * sc, 0.054 * sc, 6);
  rock(shinR, steel, [0, -0.24 * sc, 0.05 * sc], [0.072 * sc, 0.042 * sc, 0.13 * sc], [0, 0, 0], true);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.38 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.16 * load + 0.26 * strike - 0.18 * flinch + 1.48 * fall, walk ? 0.06 * sin(u) : -0.18 * load + 0.24 * strike, flinch * 0.14 + 0.14 * fall);
    body.scale.set(1 + fall * 0.12, 1, 1 - fall * 0.38);

    torso.rotation.set(-0.12 * load + 0.22 * strike, -0.16 * load + 0.22 * strike, 0);
    head.rotation.set(-0.08 * load + 0.14 * strike - 0.24 * fall, 0.1 * sin(u) * (1 - fall), 0);

    const legSwing = walk ? 0.48 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.14 * strike + 0.12 * fall, 0, 0.14 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.55, 0, 0);
    thighR.rotation.set(-legSwing + 0.2 * strike + 0.12 * fall, 0, -0.14 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.55, 0, 0);

    const armWalk = walk ? 0.36 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.35 * load - 0.95 * strike - 0.35 * fall, 0, -0.18 - 0.45 * fall);
    armLowR.rotation.set(-0.3 - 0.3 * load + 0.35 * strike, 0, 0);
    armUpL.rotation.set(-armWalk - 0.9 * load - 0.8 * strike - 0.35 * fall, 0, 0.18 + 0.45 * fall);
    armLowL.rotation.set(-0.3, 0, 0);

    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildAnimatedTableLarge(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.25;
  const oak = 0x6f4726;
  const plank = 0x865730;
  const iron = 0x3b4048;
  const runeMat = lit(0x4cd4ff);

  const root = new T.Group();
  root.name = "Root";
  const topY = 0.66 * sc;
  const body = joint(root, "Body", [0, topY, 0]);

  // Heavy banquet tabletop + iron corner braces + arcane rune crest + tabletop chalice/candle prop!
  rock(body, plank, [0, 0, 0], [0.52 * sc, 0.068 * sc, 0.72 * sc], [0, 0, 0], true);
  rock(body, oak, [0, -0.08 * sc, 0], [0.44 * sc, 0.06 * sc, 0.62 * sc], [0, 0, 0], true);
  for (const dz of [-0.52, 0, 0.52]) {
    rock(body, iron, [0, 0.04 * sc, dz * sc], [0.54 * sc, 0.03 * sc, 0.06 * sc], [0, 0, 0], true);
  }
  rock(body, runeMat, [0, 0.075 * sc, 0.18 * sc], [0.14 * sc, 0.03 * sc, 0.14 * sc], [0, PI * 0.25, 0], true);
  // Front iron ram edge
  rock(body, iron, [0, 0, 0.74 * sc], [0.46 * sc, 0.075 * sc, 0.045 * sc], [0, 0, 0], true);
  rock(body, runeMat, [0, 0, 0.77 * sc], [0.18 * sc, 0.035 * sc, 0.025 * sc], [0, 0, 0], true);

  const legs = [
    { name: "FR", x: -0.38 * sc, z: 0.52 * sc, front: true, side: -1 },
    { name: "FL", x: 0.38 * sc, z: 0.52 * sc, front: true, side: 1 },
    { name: "BR", x: -0.38 * sc, z: -0.52 * sc, front: false, side: -1 },
    { name: "BL", x: 0.38 * sc, z: -0.52 * sc, front: false, side: 1 },
  ].map((d) => {
    const leg = joint(body, `Leg${d.name}`, [d.x, -0.06 * sc, d.z]);
    rod(leg, oak, [0, 0, 0], [0, -0.6 * sc, 0], 0.075 * sc, 0.056 * sc, 6);
    rock(leg, iron, [0, -0.58 * sc, 0], [0.08 * sc, 0.05 * sc, 0.08 * sc], [0, 0, 0], true);
    return { ...d, leg };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    body.position.set(0, topY + (idle ? 0.025 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.06 * sc : 0.14 * strike * sc) - 0.04 * flinch * sc - fall * (topY - 0.12 * sc), (0.56 * strike - 0.18 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.24 * load + 0.28 * strike - 0.16 * flinch + 0.08 * fall, walk ? 0.08 * sin(u) : 0, flinch * 0.18 + 0.14 * fall);
    body.scale.set(1 + fall * 0.08, 1 - fall * 0.4, 1);

    for (const l of legs) {
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      const stride = walk ? 0.5 * sin(ph) : 0;
      l.leg.rotation.set(stride + (attack && l.front ? -0.55 * strike : 0), 0, l.side * fall * 1.45);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.04, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildAnimatedWagonHuge(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.65;
  const wood = 0x6f4a29;
  const darkWood = 0x4b3019;
  const canvas = 0xd4c7ab;
  const iron = 0x3b4048;
  const runeMat = lit(0xffb438);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Heavy merchant wagon bed + side plank rails
  rock(body, darkWood, [0, 0, 0], [0.46 * sc, 0.12 * sc, 0.78 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(body, wood, [s * 0.44 * sc, 0.2 * sc, 0], [0.045 * sc, 0.18 * sc, 0.76 * sc], [0, 0, 0], true);
    rock(body, iron, [s * 0.47 * sc, 0.2 * sc, 0], [0.025 * sc, 0.05 * sc, 0.78 * sc], [0, 0, 0], true);
    // Front harness shafts that thrust forward like horns/rams!
    rod(body, darkWood, [s * 0.28 * sc, 0.04 * sc, 0.72 * sc], [s * 0.22 * sc, 0.08 * sc, 1.18 * sc], 0.042 * sc, 0.032 * sc, 5);
  }
  // Arched covered-wagon canvas roof!
  rock(body, canvas, [0, 0.54 * sc, -0.04 * sc], [0.46 * sc, 0.34 * sc, 0.68 * sc], [0, 0, 0], true);
  for (const dz of [-0.56, -0.18, 0.2, 0.58]) {
    rock(body, wood, [0, 0.54 * sc, dz * sc], [0.48 * sc, 0.36 * sc, 0.04 * sc], [0, 0, 0], true);
  }
  // Glowing arcane lanterns on front
  for (const s of SIDES) {
    rock(body, runeMat, [s * 0.36 * sc, 0.38 * sc, 0.74 * sc], [0.06 * sc, 0.075 * sc, 0.055 * sc], [0, 0, 0], true);
  }

  // 4 rotating spoked iron-rimmed wagon wheels
  const wheels = [
    { name: "FR", x: -0.52 * sc, z: 0.46 * sc, side: -1 },
    { name: "FL", x: 0.52 * sc, z: 0.46 * sc, side: 1 },
    { name: "BR", x: -0.52 * sc, z: -0.46 * sc, side: -1 },
    { name: "BL", x: 0.52 * sc, z: -0.46 * sc, side: 1 },
  ].map((d) => {
    const w = joint(body, `Wheel${d.name}`, [d.x, -0.1 * sc, d.z]);
    rock(w, iron, [0, 0, 0], [0.065 * sc, 0.32 * sc, 0.32 * sc], [0, 0, 0], true);
    rock(w, wood, [0, 0, 0], [0.08 * sc, 0.24 * sc, 0.24 * sc], [0, 0, 0], true);
    rock(w, iron, [0, 0, 0], [0.1 * sc, 0.09 * sc, 0.09 * sc], [0, 0, 0], true);
    return { ...d, w };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.025 * sin(u) * sc : walk ? Math.abs(sin(u * 2)) * 0.05 * sc : 0.08 * strike * sc) - 0.05 * flinch * sc - fall * (bodyY - 0.2 * sc), (0.64 * strike - 0.2 * load - 0.14 * flinch) * sc);
    body.rotation.set(-0.14 * load + 0.2 * strike - 0.14 * flinch + 0.08 * fall, 0, (walk ? 0.05 * sin(u) : 0) + flinch * 0.14 + 0.16 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);

    for (const wh of wheels) {
      wh.w.rotation.x = walk ? u : attack ? strike * 1.4 : 0;
      wh.w.rotation.z = wh.side * fall * 1.35;
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.18, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildAnimatedStatueGargantuan(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 2.48;
  const marble = 0xd2cec4;
  const stone = 0x9b968c;
  const bronze = 0x8e6b3a;
  const runeMat = lit(0xffcc44);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.52 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, stone, [0, 0, 0], [0.22 * sc, 0.11 * sc, 0.16 * sc], [0, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  rod(torso, marble, [0, 0, 0], [0, 0.46 * sc, 0.02 * sc], 0.22 * sc, 0.28 * sc, 7);
  // Classical temple breastplate + glowing golden arcane core seal
  rock(torso, bronze, [0, 0.28 * sc, 0.22 * sc], [0.16 * sc, 0.16 * sc, 0.05 * sc], [0, 0, 0], true);
  rock(torso, runeMat, [0, 0.28 * sc, 0.26 * sc], [0.075 * sc, 0.095 * sc, 0.025 * sc], [0, 0, PI * 0.25], true);
  for (const s of SIDES) {
    rock(torso, bronze, [s * 0.3 * sc, 0.42 * sc, 0.02 * sc], [0.13 * sc, 0.11 * sc, 0.13 * sc], [0, 0, -s * 0.2], true);
  }

  // Classical crested bronze-and-marble colossus head
  const head = joint(torso, "Head", [0, 0.5 * sc, 0.02 * sc]);
  rock(head, marble, [0, 0.11 * sc, 0.01 * sc], [0.135 * sc, 0.15 * sc, 0.14 * sc], [0, 0, 0], true);
  rock(head, bronze, [0, 0.25 * sc, -0.02 * sc], [0.04 * sc, 0.11 * sc, 0.18 * sc], [-0.12, 0, 0], true);
  for (const s of SIDES) {
    rock(head, runeMat, [s * 0.052 * sc, 0.12 * sc, 0.145 * sc], [0.028 * sc, 0.022 * sc, 0.018 * sc], [0, 0, 0], true);
  }

  // Huge stone arms + carved stone tower shield on left, pillar/fist on right
  const armUpL = joint(torso, "ArmUpL", [0.32 * sc, 0.38 * sc, 0.02 * sc]);
  rod(armUpL, marble, [0, 0, 0], [0.05 * sc, -0.24 * sc, 0.06 * sc], 0.088 * sc, 0.076 * sc, 6);
  const armLowL = joint(armUpL, "ArmLowL", [0.05 * sc, -0.24 * sc, 0.06 * sc]);
  rod(armLowL, stone, [0, 0, 0], [0, -0.22 * sc, 0.18 * sc], 0.078 * sc, 0.072 * sc, 6);
  rock(armLowL, bronze, [0.1 * sc, -0.14 * sc, 0.18 * sc], [0.05 * sc, 0.26 * sc, 0.18 * sc], [0, 0.2, 0], true);

  const armUpR = joint(torso, "ArmUpR", [-0.32 * sc, 0.38 * sc, 0.02 * sc]);
  rod(armUpR, marble, [0, 0, 0], [-0.05 * sc, -0.24 * sc, 0.06 * sc], 0.088 * sc, 0.076 * sc, 6);
  const armLowR = joint(armUpR, "ArmLowR", [-0.05 * sc, -0.24 * sc, 0.06 * sc]);
  rod(armLowR, stone, [0, 0, 0], [0, -0.22 * sc, 0.18 * sc], 0.078 * sc, 0.072 * sc, 6);
  rock(armLowR, marble, [0, -0.24 * sc, 0.22 * sc], [0.105 * sc, 0.095 * sc, 0.11 * sc], [0, 0, 0], true);

  const thighL = joint(body, "ThighL", [0.13 * sc, -0.04 * sc, 0]);
  rod(thighL, marble, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], 0.096 * sc, 0.082 * sc, 6);
  const shinL = joint(thighL, "ShinL", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinL, stone, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], 0.084 * sc, 0.076 * sc, 6);
  rock(shinL, stone, [0, -0.24 * sc, 0.05 * sc], [0.095 * sc, 0.05 * sc, 0.16 * sc], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.13 * sc, -0.04 * sc, 0]);
  rod(thighR, marble, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], 0.096 * sc, 0.082 * sc, 6);
  const shinR = joint(thighR, "ShinR", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinR, stone, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], 0.084 * sc, 0.076 * sc, 6);
  rock(shinR, stone, [0, -0.24 * sc, 0.05 * sc], [0.095 * sc, 0.05 * sc, 0.16 * sc], [0, 0, 0], true);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.25, 0.46) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.015 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.035 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.36 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.16 * load + 0.24 * strike - 0.14 * flinch + 1.48 * fall, walk ? 0.06 * sin(u) : -0.18 * load + 0.24 * strike, flinch * 0.12 + 0.12 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.38);

    torso.rotation.set(-0.12 * load + 0.22 * strike, -0.16 * load + 0.22 * strike, 0);
    head.rotation.set(-0.08 * load + 0.14 * strike - 0.22 * fall, 0.08 * sin(u) * (1 - fall), 0);

    const legSwing = walk ? 0.42 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.12 * strike + 0.12 * fall, 0, 0.12 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.5, 0, 0);
    thighR.rotation.set(-legSwing + 0.18 * strike + 0.12 * fall, 0, -0.12 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.5, 0, 0);

    const armWalk = walk ? 0.3 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.45 * load - 0.95 * strike - 0.35 * fall, 0, -0.16 - 0.4 * fall);
    armLowR.rotation.set(-0.28 - 0.3 * load + 0.35 * strike, 0, 0);
    armUpL.rotation.set(-armWalk + 0.1 * load - 0.25 * strike - 0.35 * fall, 0, 0.16 + 0.4 * fall);
    armLowL.rotation.set(-0.32, 0, 0);

    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.24, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildAnimatedSiegeRamColossal(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 3.1;
  const timber = 0x5c3c22;
  const darkTimber = 0x3b2514;
  const iron = 0x3a404a;
  const bronze = 0xb88c3c;
  const runeMat = lit(0x52e0ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Heavy wheeled timber chassis + sloped iron-plated penthouse roof!
  rock(body, darkTimber, [0, 0, 0], [0.58 * sc, 0.12 * sc, 0.92 * sc], [0, 0, 0], true);
  // 4 stout corner posts
  for (const sx of SIDES) {
    for (const sz of [-0.66, 0, 0.66]) {
      rod(body, timber, [sx * 0.48 * sc, 0.04 * sc, sz * sc], [sx * 0.42 * sc, 0.62 * sc, sz * sc], 0.068 * sc, 0.058 * sc, 6);
    }
    // Sloped siege roof flanks + iron reinforcement ribs
    rock(body, timber, [sx * 0.28 * sc, 0.72 * sc, 0], [0.36 * sc, 0.08 * sc, 0.96 * sc], [0, 0, -sx * 0.58], true);
    rock(body, iron, [sx * 0.3 * sc, 0.75 * sc, 0.48 * sc], [0.38 * sc, 0.04 * sc, 0.1 * sc], [0, 0, -sx * 0.58], true);
    rock(body, iron, [sx * 0.3 * sc, 0.75 * sc, -0.48 * sc], [0.38 * sc, 0.04 * sc, 0.1 * sc], [0, 0, -sx * 0.58], true);
    // Glowing arcane sigils along the siege engine flanks!
    rock(body, runeMat, [sx * 0.52 * sc, 0.36 * sc, 0.36 * sc], [0.04 * sc, 0.09 * sc, 0.14 * sc], [0, 0, 0], true);
    rock(body, runeMat, [sx * 0.52 * sc, 0.36 * sc, -0.36 * sc], [0.04 * sc, 0.09 * sc, 0.14 * sc], [0, 0, 0], true);
  }
  // Ridge beam across apex
  rock(body, iron, [0, 0.88 * sc, 0], [0.12 * sc, 0.09 * sc, 0.98 * sc], [0, 0, 0], true);

  // Suspended massive iron-shod battering ram log that swings forward on Attack!
  const ram = joint(body, "Ram", [0, 0.36 * sc, 0]);
  rod(ram, darkTimber, [0, 0, -0.82 * sc], [0, 0, 0.96 * sc], 0.15 * sc, 0.17 * sc, 7);
  // Sculpted bronze/iron ram head at the tip!
  rock(ram, bronze, [0, 0.02 * sc, 1.06 * sc], [0.22 * sc, 0.21 * sc, 0.24 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(ram, iron, [s * 0.16 * sc, 0.14 * sc, 1.02 * sc], [s * 0.28 * sc, 0.24 * sc, 0.86 * sc], 0.055 * sc, 0.018 * sc, 5);
    rock(ram, runeMat, [s * 0.14 * sc, 0.06 * sc, 1.2 * sc], [0.042 * sc, 0.036 * sc, 0.032 * sc], [0, 0, 0], true);
  }

  // 6 heavy iron-shod siege wheels
  const wheels = [
    { name: "FR", x: -0.62 * sc, z: 0.62 * sc, side: -1 },
    { name: "FL", x: 0.62 * sc, z: 0.62 * sc, side: 1 },
    { name: "MR", x: -0.62 * sc, z: 0, side: -1 },
    { name: "ML", x: 0.62 * sc, z: 0, side: 1 },
    { name: "BR", x: -0.62 * sc, z: -0.62 * sc, side: -1 },
    { name: "BL", x: 0.62 * sc, z: -0.62 * sc, side: 1 },
  ].map((d) => {
    const w = joint(body, `Wheel${d.name}`, [d.x, -0.1 * sc, d.z]);
    rock(w, iron, [0, 0, 0], [0.08 * sc, 0.32 * sc, 0.32 * sc], [0, 0, 0], true);
    rock(w, timber, [0, 0, 0], [0.095 * sc, 0.22 * sc, 0.22 * sc], [0, 0, 0], true);
    return { ...d, w };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u * 2)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.24 * sc), (0.34 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.08 * load + 0.12 * strike - 0.1 * flinch + 0.12 * fall, 0, flinch * 0.1 + 0.26 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.54, 1);

    // Massive battering ram draws back on load and blasts far forward on strike!
    ram.position.set(0, 0.36 * sc + (idle ? 0.02 * sin(u) * sc : 0) + 0.08 * load * sc, (-0.36 * load + 0.62 * strike) * sc);
    ram.rotation.set(0.1 * load - 0.08 * strike + 0.18 * fall, 0, 0);

    for (const wh of wheels) {
      wh.w.rotation.x = walk ? u : attack ? strike * 1.2 : 0;
      wh.w.rotation.z = wh.side * fall * 1.25;
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.32, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

type BuildResult = { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, (cue: number) => BuildResult> = {
  "wolf-skeleton": (cue) => buildWolfSkeleton(cue),
  wraith: (cue) =>
    buildSpectralUndead(
      {
        id: "wraith",
        scale: 0.98,
        cloakCol: 0x161822,
        wispCol: 0x5c6884,
        eyeCol: 0xff3636,
        hooded: true,
      },
      cue,
    ),
  "wyvern-zombie": (cue) => buildWyvernZombie(cue),
  "young-adult-red-dragon-skeleton": (cue) => buildRedDragonSkeleton(cue),
  "animated-object-small": (cue) => buildAnimatedChairSmall(cue),
  "animated-object-medium": (cue) => buildAnimatedArmorMedium(cue),
  "animated-object-large": (cue) => buildAnimatedTableLarge(cue),
  "animated-object-huge": (cue) => buildAnimatedWagonHuge(cue),
  "animated-object-gargantuan": (cue) => buildAnimatedStatueGargantuan(cue),
  "animated-object-colossal": (cue) => buildAnimatedSiegeRamColossal(cue),
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [];
  for (const token of BESTIARIO_LOTE19_TOKENS) {
    const fn = BUILDERS[token.id];
    if (!fn) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = fn(token.impactCueMs!);
    const outPath = resolve(OUT_DIR, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);
    const glb = readFileSync(outPath);
    const sha256 = createHash("sha256").update(glb).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: glb.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(glb.length / 1024).toFixed(1)} KB [${clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
