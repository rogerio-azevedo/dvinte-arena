import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildNaga } from "../lote22/naga";
import { BESTIARIO_LOTE23_TOKENS } from "../../../lib/minis/bestiario-lote23";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote23/manifest.json");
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

function buildIntellectDevourer(impactCueMs: number) {
  const { rock, rod, finish } = sculpt();
  const sc = 0.72;
  const brain = 0xc97b96;
  const sulci = 0x7e3e56;
  const legCol = 0x9b7e68;
  const clawCol = 0x2a2420;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.42 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Iconic walking pink-violet brain (two sculpted cerebral lobes + cortex folds)!
  rock(body, brain, [-0.14 * sc, 0.12 * sc, 0], [0.18 * sc, 0.2 * sc, 0.34 * sc], [0, 0, 0.08], true);
  rock(body, brain, [0.14 * sc, 0.12 * sc, 0], [0.18 * sc, 0.2 * sc, 0.34 * sc], [0, 0, -0.08], true);
  for (let i = 0; i < 4; i++) {
    const z = (-0.2 + i * 0.13) * sc;
    rod(body, sulci, [-0.26 * sc, 0.22 * sc, z], [0.26 * sc, 0.22 * sc, z], 0.028 * sc, 0.028 * sc, 5);
  }
  rod(body, sulci, [0, 0.28 * sc, -0.28 * sc], [0, 0.28 * sc, 0.28 * sc], 0.026 * sc, 0.026 * sc, 5);

  // 4 muscular clawed feline predator legs sprouting under the brain!
  const legs = [
    { name: "FR", side: -1, front: true, hip: [-0.22 * sc, -0.02 * sc, 0.2 * sc] as Point, foot: [-0.28 * sc, 0, 0.28 * sc] as Point },
    { name: "FL", side: 1, front: true, hip: [0.22 * sc, -0.02 * sc, 0.2 * sc] as Point, foot: [0.28 * sc, 0, 0.28 * sc] as Point },
    { name: "BR", side: -1, front: false, hip: [-0.22 * sc, -0.02 * sc, -0.22 * sc] as Point, foot: [-0.28 * sc, 0, -0.28 * sc] as Point },
    { name: "BL", side: 1, front: false, hip: [0.22 * sc, -0.02 * sc, -0.22 * sc] as Point, foot: [0.28 * sc, 0, -0.28 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, legCol, [0, 0, 0], [0, 1, 0], 0.068 * sc, 0.05 * sc, 5);
    rod(lower, legCol, [0, 0, 0], [0, 1, 0], 0.05 * sc, 0.036 * sc, 5);
    rock(foot, legCol, [0, 0.03 * sc, 0.04 * sc], [0.068 * sc, 0.034 * sc, 0.095 * sc], [0, 0, 0], true);
    for (const dx of [-0.03, 0, 0.03]) rod(foot, clawCol, [dx * sc, 0.03 * sc, 0.1 * sc], [dx * sc, 0.02 * sc, 0.18 * sc], 0.013 * sc, 0.004 * sc, 4);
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

    body.position.set(0, bodyY + (idle ? 0.025 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.05 * sc : 0.12 * strike * sc) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.44 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.22 * load + 0.24 * strike - 0.16 * flinch, 0, flinch * 0.18 + 0.1 * fall);
    body.scale.set(1 + fall * 0.18, 1 - fall * 0.62, 1);

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.16 * sc;
        b.z -= cos(ph) * 0.2 * sc;
      }
      if (attack && l.front) {
        b.y += 0.22 * sc * strike;
        b.z += 0.34 * sc * strike;
      }
      b.x += l.side * fall * 0.24 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.y += 0.08 * sc;
      m.x += l.side * 0.08 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, l.side * fall * 0.6);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 0.94, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildPhasm(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.0;
  const colA = 0x5c3e8a;
  const colB = 0x2e8294;
  const glowMat = lit(0x88f4ff);
  const violetMat = lit(0xd278ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44 * sc, 0]);

  // Swirling iridescent shapeshifting vortex pillar + amorphous face + 3 sweeping pseudopod whips!
  rod(body, colA, [0, -0.4 * sc, 0], [0, 0.48 * sc, 0.04 * sc], 0.34 * sc, 0.16 * sc, 7);
  rock(body, colB, [0.12 * sc, 0.04 * sc, 0.08 * sc], [0.24 * sc, 0.26 * sc, 0.22 * sc], [0.1, 0.4, 0], true);
  rock(body, colB, [-0.14 * sc, 0.24 * sc, -0.06 * sc], [0.2 * sc, 0.22 * sc, 0.2 * sc], [-0.1, -0.3, 0], true);
  rock(body, violetMat, [0, 0.46 * sc, 0.06 * sc], [0.15 * sc, 0.16 * sc, 0.15 * sc], [0, 0, 0], true);
  for (const s of SIDES) rock(body, glowMat, [s * 0.06 * sc, 0.48 * sc, 0.2 * sc], [0.032 * sc, 0.026 * sc, 0.022 * sc], [0, 0, 0], true);

  const pods: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Pod${s > 0 ? "L" : "R"}`, [s * 0.22 * sc, 0.24 * sc, 0.08 * sc]);
    rod(g, colB, [0, 0, 0], [s * 0.18 * sc, 0.06 * sc, 0.36 * sc], 0.075 * sc, 0.036 * sc, 5);
    rod(g, glowMat, [s * 0.18 * sc, 0.06 * sc, 0.36 * sc], [s * 0.06 * sc, 0.02 * sc, 0.62 * sc], 0.036 * sc, 0.01 * sc, 5);
    pods.push({ side: s, g });
  }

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

    body.position.set(0, 0.44 * sc - fall * 0.3 * sc, (0.44 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.18 * load + 0.28 * strike - 0.18 * flinch, idle ? 0.24 * sin(u) : walk ? 0.35 * sin(u) : 0, flinch * 0.2);
    body.scale.set(1 + 0.08 * sin(u) * (1 - fall) + fall * 0.38, 1 - 0.06 * sin(u) * (1 - fall) - fall * 0.68, 1 + fall * 0.24);

    for (const p of pods) {
      p.g.rotation.set(-0.55 * load + 0.35 * strike + 0.14 * sin(u) * (1 - fall), p.side * (0.28 * load - 0.3 * strike), p.side * fall * 0.4);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.16, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildRustMonster(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.92;
  const rust = 0xa84f24;
  const shell = 0x622e18;
  const belly = 0xc68e52;
  const eyeMat = lit(0xffe048);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Armadillo-plated rusty insectoid body!
  rock(body, belly, [0, -0.02 * sc, 0], [0.28 * sc, 0.18 * sc, 0.46 * sc], [0, 0, 0], true);
  for (let i = 0; i < 4; i++) {
    const z = (0.28 - i * 0.2) * sc;
    rock(body, i % 2 === 0 ? rust : shell, [0, 0.14 * sc, z], [(0.32 - Math.abs(i - 1.5) * 0.03) * sc, 0.12 * sc, 0.14 * sc], [0.08, 0, 0], true);
  }

  // Head + ICONIC LONG FEATHERED RUST-SENSING ANTENNAE!!
  const head = joint(body, "Head", [0, 0.08 * sc, 0.46 * sc]);
  rock(head, rust, [0, 0.02 * sc, 0.1 * sc], [0.18 * sc, 0.15 * sc, 0.22 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeMat, [s * 0.12 * sc, 0.08 * sc, 0.18 * sc], [0.032 * sc, 0.028 * sc, 0.026 * sc], [0, 0, 0], true);
  }
  const antennae: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(head, `Ant${s > 0 ? "L" : "R"}`, [s * 0.08 * sc, 0.08 * sc, 0.24 * sc]);
    rod(g, shell, [0, 0, 0], [s * 0.22 * sc, 0.1 * sc, 0.56 * sc], 0.026 * sc, 0.012 * sc, 5);
    // Feathered sensory plumes along antennae!
    for (let k = 1; k <= 3; k++) {
      const f = k / 3.4;
      rock(g, rust, [s * 0.22 * f * sc, 0.1 * f * sc, 0.56 * f * sc], [0.095 * sc, 0.024 * sc, 0.055 * sc], [0, s * 0.25, 0], true);
    }
    antennae.push({ side: s, g });
  }

  // Propeller-bladed tail!
  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.46 * sc]);
  rod(tail, rust, [0, 0, 0], [0, 0.16 * sc, -0.52 * sc], 0.11 * sc, 0.042 * sc, 5);
  rock(tail, shell, [0, 0.18 * sc, -0.56 * sc], [0.22 * sc, 0.045 * sc, 0.16 * sc], [0.15, 0, 0], true);

  const legs = [
    { name: "FR", side: -1, front: true, hip: [-0.26 * sc, -0.04 * sc, 0.26 * sc] as Point, foot: [-0.34 * sc, 0, 0.3 * sc] as Point },
    { name: "FL", side: 1, front: true, hip: [0.26 * sc, -0.04 * sc, 0.26 * sc] as Point, foot: [0.34 * sc, 0, 0.3 * sc] as Point },
    { name: "BR", side: -1, front: false, hip: [-0.26 * sc, -0.04 * sc, -0.26 * sc] as Point, foot: [-0.34 * sc, 0, -0.3 * sc] as Point },
    { name: "BL", side: 1, front: false, hip: [0.26 * sc, -0.04 * sc, -0.26 * sc] as Point, foot: [0.34 * sc, 0, -0.3 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    rod(upper, shell, [0, 0, 0], [0, 1, 0], 0.056 * sc, 0.042 * sc, 5);
    rod(lower, rust, [0, 0, 0], [0, 1, 0], 0.042 * sc, 0.026 * sc, 5);
    return { ...d, footRest: d.foot, upper, lower };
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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.12 * sc), (0.44 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.18 * load + 0.22 * strike - 0.14 * flinch, 0, flinch * 0.16 + 0.1 * fall);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.62, 1);

    head.rotation.set(-0.16 * load + 0.24 * strike + 0.15 * fall, 0.12 * sin(u) * (1 - fall), 0);
    for (const a of antennae) {
      a.g.rotation.set(-0.24 * load + 0.22 * strike + 0.14 * sin(u) * (1 - fall), a.side * (0.25 * load - 0.3 * strike + 0.15 * cos(u) * (1 - fall)), 0);
    }
    tail.rotation.set(-0.18 * fall, (walk ? 0.3 : 0.14) * sin(u) * (1 - fall), 0);

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.15 * sc;
        b.z -= cos(ph) * 0.2 * sc;
      }
      b.x += l.side * fall * 0.24 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.y += 0.14 * sc * (1 - fall * 0.7);
      m.x += l.side * 0.08 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 0.98, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildSkum(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.98;
  const skin = 0x54786b;
  const dark = 0x354d45;
  const fin = 0x6ea896;
  const eyeMat = lit(0xe4f482);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.5 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, dark, [0, 0, 0], [0.18 * sc, 0.095 * sc, 0.14 * sc], [0, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  rod(torso, skin, [0, 0, 0], [0, 0.44 * sc, 0.1 * sc], 0.17 * sc, 0.22 * sc, 7);
  for (let i = 0; i < 4; i++) rod(torso, fin, [0, (0.1 + i * 0.1) * sc, -0.1 * sc], [0, (0.14 + i * 0.1) * sc, -0.24 * sc], 0.022 * sc, 0.006 * sc, 4);

  const head = joint(torso, "Head", [0, 0.46 * sc, 0.12 * sc]);
  rock(head, skin, [0, 0.1 * sc, 0.03 * sc], [0.135 * sc, 0.125 * sc, 0.15 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, fin, [s * 0.14 * sc, 0.08 * sc, 0], [0.055 * sc, 0.09 * sc, 0.04 * sc], [0, s * 0.3, 0], true);
    rock(head, eyeMat, [s * 0.068 * sc, 0.12 * sc, 0.14 * sc], [0.034 * sc, 0.03 * sc, 0.025 * sc], [0, 0, 0], true);
  }
  const tail = joint(body, "Tail", [0, -0.02 * sc, -0.14 * sc]);
  rod(tail, skin, [0, 0, 0], [0, -0.06 * sc, -0.52 * sc], 0.08 * sc, 0.024 * sc, 5);
  rock(tail, fin, [0, -0.02 * sc, -0.56 * sc], [0.028 * sc, 0.14 * sc, 0.12 * sc], [0.15, 0, 0], true);

  const armUpL = joint(torso, "ArmUpL", [0.24 * sc, 0.38 * sc, 0.1 * sc]);
  rod(armUpL, skin, [0, 0, 0], [0.04 * sc, -0.22 * sc, 0.08 * sc], 0.056 * sc, 0.046 * sc, 5);
  const armLowL = joint(armUpL, "ArmLowL", [0.04 * sc, -0.22 * sc, 0.08 * sc]);
  rod(armLowL, dark, [0, 0, 0], [0, -0.16 * sc, 0.2 * sc], 0.046 * sc, 0.036 * sc, 5);
  for (const dx of [-0.026, 0, 0.026]) rod(armLowL, 0xd8d8cc, [dx * sc, -0.16 * sc, 0.2 * sc], [dx * sc, -0.22 * sc, 0.34 * sc], 0.014 * sc, 0.004 * sc, 4);

  const armUpR = joint(torso, "ArmUpR", [-0.24 * sc, 0.38 * sc, 0.1 * sc]);
  rod(armUpR, skin, [0, 0, 0], [-0.04 * sc, -0.22 * sc, 0.08 * sc], 0.056 * sc, 0.046 * sc, 5);
  const armLowR = joint(armUpR, "ArmLowR", [-0.04 * sc, -0.22 * sc, 0.08 * sc]);
  rod(armLowR, dark, [0, 0, 0], [0, -0.16 * sc, 0.2 * sc], 0.046 * sc, 0.036 * sc, 5);
  for (const dx of [-0.026, 0, 0.026]) rod(armLowR, 0xd8d8cc, [dx * sc, -0.16 * sc, 0.2 * sc], [dx * sc, -0.22 * sc, 0.34 * sc], 0.014 * sc, 0.004 * sc, 4);

  const thighL = joint(body, "ThighL", [0.11 * sc, -0.04 * sc, 0]);
  rod(thighL, skin, [0, 0, 0], [0, -0.22 * sc, 0.04 * sc], 0.068 * sc, 0.056 * sc, 5);
  const shinL = joint(thighL, "ShinL", [0, -0.22 * sc, 0.04 * sc]);
  rod(shinL, dark, [0, 0, 0], [0, -0.22 * sc, -0.04 * sc], 0.056 * sc, 0.044 * sc, 5);
  rock(shinL, fin, [0, -0.22 * sc, 0.05 * sc], [0.085 * sc, 0.032 * sc, 0.14 * sc], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.11 * sc, -0.04 * sc, 0]);
  rod(thighR, skin, [0, 0, 0], [0, -0.22 * sc, 0.04 * sc], 0.068 * sc, 0.056 * sc, 5);
  const shinR = joint(thighR, "ShinR", [0, -0.22 * sc, 0.04 * sc]);
  rod(shinR, dark, [0, 0, 0], [0, -0.22 * sc, -0.04 * sc], 0.056 * sc, 0.044 * sc, 5);
  rock(shinR, fin, [0, -0.22 * sc, 0.05 * sc], [0.085 * sc, 0.032 * sc, 0.14 * sc], [0, 0, 0], true);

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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.045 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.4 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(0.08 - 0.16 * load + 0.26 * strike - 0.18 * flinch + 1.46 * fall, walk ? 0.08 * sin(u) : 0, flinch * 0.16 + 0.12 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.38);

    torso.rotation.set(-0.14 * load + 0.24 * strike + 0.05 * sin(u) * (1 - fall), 0, 0);
    head.rotation.set(-0.08 * load + 0.16 * strike - 0.22 * fall, 0.12 * sin(u) * (1 - fall), 0);
    const legSwing = walk ? 0.48 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.14 * strike + 0.12 * fall, 0, 0.12 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.55, 0, 0);
    thighR.rotation.set(-legSwing + 0.2 * strike + 0.12 * fall, 0, -0.12 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.55, 0, 0);
    const armWalk = walk ? 0.36 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.25 * load - 0.9 * strike - 0.35 * fall, 0, -0.18 - 0.42 * fall);
    armUpL.rotation.set(-armWalk - 1.05 * load - 0.85 * strike - 0.35 * fall, 0, 0.18 + 0.42 * fall);
    tail.rotation.set(0.1 * sin(u) * (1 - fall), 0.26 * sin(u) * (1 - fall), 0);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildTemporalFilcher(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.44;
  const bodyCol = 0x356878;
  const accentCol = 0x9c7b38;
  const eyeMat = lit(0x5cf4ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rod(body, bodyCol, [0, -0.1 * sc, 0], [0, 0.48 * sc, 0.02 * sc], 0.17 * sc, 0.22 * sc, 7);
  rock(body, accentCol, [0, 0.48 * sc, 0.02 * sc], [0.18 * sc, 0.15 * sc, 0.18 * sc], [0, 0, 0], true);
  // Chronal brass halo crest behind head + huge glowing cyan cyclops eye!
  rock(body, accentCol, [0, 0.62 * sc, -0.06 * sc], [0.22 * sc, 0.14 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(body, eyeMat, [0, 0.54 * sc, 0.19 * sc], [0.08 * sc, 0.068 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(body, 0x101824, [0, 0.54 * sc, 0.225 * sc], [0.028 * sc, 0.038 * sc, 0.018 * sc], [0, 0, 0], true);
  rock(body, 0x1a1426, [0, 0.24 * sc, 0.19 * sc], [0.12 * sc, 0.08 * sc, 0.06 * sc], [0, 0, 0], true);

  const arms: { side: -1 | 1; row: number; g: T.Group }[] = [];
  for (let row = 0; row < 2; row++) {
    for (const s of SIDES) {
      const g = joint(body, `Arm${row}${s > 0 ? "L" : "R"}`, [s * 0.2 * sc, (0.38 - row * 0.18) * sc, 0.06 * sc]);
      rod(g, bodyCol, [0, 0, 0], [s * 0.18 * sc, -0.06 * sc, 0.26 * sc], 0.042 * sc, 0.03 * sc, 5);
      rod(g, accentCol, [s * 0.18 * sc, -0.06 * sc, 0.26 * sc], [s * 0.08 * sc, -0.04 * sc, 0.5 * sc], 0.03 * sc, 0.014 * sc, 5);
      arms.push({ side: s, row, g });
    }
  }
  const leg = joint(body, "Leg", [0, -0.08 * sc, 0]);
  rod(leg, accentCol, [0, 0, 0], [0, -0.46 * sc, 0], 0.084 * sc, 0.06 * sc, 6);
  rock(leg, bodyCol, [0, -0.46 * sc, 0.04 * sc], [0.15 * sc, 0.048 * sc, 0.2 * sc], [0, 0, 0], true);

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

    const hop = walk ? Math.abs(sin(u)) * 0.14 * sc : 0;
    body.position.set(0, bodyY + (idle ? 0.025 * sin(u) * sc : hop) - 0.04 * flinch * sc - fall * (bodyY - 0.15 * sc), (0.44 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set((walk ? 0.12 * cos(u) : 0) - 0.2 * load + 0.3 * strike - 0.18 * flinch + 1.46 * fall, idle ? 0.1 * sin(u) : 0, flinch * 0.18 + 0.14 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.38);

    leg.rotation.set(walk ? -0.35 * sin(u) : 0, 0, 0);
    for (const a of arms) {
      const ph = u + a.row * 1.5 + (a.side > 0 ? PI : 0);
      a.g.rotation.set(-0.5 * load + 0.28 * strike + 0.15 * sin(ph) * (1 - fall), a.side * (0.24 * load - 0.26 * strike), a.side * fall * 0.5);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.02, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildThoughtEater(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.74;
  const bone = 0xb8d4e6;
  const glowMat = lit(0x66e8ff);
  const billCol = 0x7c9cb4;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.5 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Iconic floating skeletal platypus! Spine + glowing ethereal ribcage + broad duck-platypus bill + flat tail!
  rod(body, bone, [0, 0.04 * sc, -0.38 * sc], [0, 0.06 * sc, 0.36 * sc], 0.055 * sc, 0.062 * sc, 6);
  for (let i = 0; i < 4; i++) {
    const z = (0.26 - i * 0.14) * sc;
    for (const s of SIDES) {
      rod(body, glowMat, [0, 0.06 * sc, z], [s * 0.18 * sc, -0.08 * sc, z], 0.022 * sc, 0.015 * sc, 4);
    }
  }
  const head = joint(body, "Head", [0, 0.08 * sc, 0.38 * sc]);
  rock(head, bone, [0, 0.04 * sc, 0.08 * sc], [0.13 * sc, 0.11 * sc, 0.14 * sc], [0, 0, 0], true);
  // Broad unmistakable flat platypus bill!
  rock(head, billCol, [0, 0.01 * sc, 0.28 * sc], [0.14 * sc, 0.038 * sc, 0.18 * sc], [0, 0, 0], true);
  for (const s of SIDES) rock(head, glowMat, [s * 0.075 * sc, 0.08 * sc, 0.16 * sc], [0.026 * sc, 0.022 * sc, 0.018 * sc], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, 0.02 * sc, -0.4 * sc]);
  rock(tail, billCol, [0, -0.02 * sc, -0.24 * sc], [0.16 * sc, 0.032 * sc, 0.28 * sc], [0.1, 0, 0], true);

  const legs: { side: -1 | 1; front: boolean; g: T.Group }[] = [];
  for (const [name, x, z, front, side] of [
    ["FR", -0.18, 0.22, true, -1],
    ["FL", 0.18, 0.22, true, 1],
    ["BR", -0.18, -0.24, false, -1],
    ["BL", 0.18, -0.24, false, 1],
  ] as const) {
    const g = joint(body, `Leg${name}`, [x * sc, -0.06 * sc, z * sc]);
    rod(g, bone, [0, 0, 0], [side * 0.08 * sc, -0.24 * sc, 0.04 * sc], 0.036 * sc, 0.024 * sc, 5);
    rock(g, glowMat, [side * 0.08 * sc, -0.26 * sc, 0.08 * sc], [0.065 * sc, 0.024 * sc, 0.095 * sc], [0, 0, 0], true);
    legs.push({ side, front, g });
  }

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

    body.position.set(0, bodyY + (idle ? 0.06 * sin(u) * sc : walk ? 0.12 * sc + 0.05 * sin(u * 2) * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.12 * sc), (0.48 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.2 * load + 0.26 * strike - 0.16 * flinch, walk ? 0.12 * sin(u) : 0, flinch * 0.18 + 0.08 * fall);
    body.scale.set(1 + fall * 0.16, 1 - fall * 0.64, 1);

    tail.rotation.set(0.18 * sin(u) * (1 - fall), 0.24 * sin(u) * (1 - fall), 0);
    for (const l of legs) {
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      l.g.rotation.set(walk ? 0.42 * sin(ph) : 0, 0, l.side * fall * 1.1);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.24, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildThoughtSlayer(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.66;
  const bone = 0x3b345c;
  const ribCol = 0x766aa8;
  const psiMat = lit(0xff42dc);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.64 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Huge gaunt psionic apex hound-horror with glowing magenta spine crystals & gaping skeletal jaws!
  rod(body, bone, [0, 0.04 * sc, -0.52 * sc], [0, 0.12 * sc, 0.48 * sc], 0.12 * sc, 0.15 * sc, 6);
  for (let i = 0; i < 5; i++) {
    const z = (0.36 - i * 0.18) * sc;
    rod(body, psiMat, [0, 0.14 * sc, z], [0, 0.36 * sc, z - 0.08 * sc], 0.042 * sc, 0.008 * sc, 5);
    for (const s of SIDES) rod(body, ribCol, [0, 0.1 * sc, z], [s * 0.24 * sc, -0.1 * sc, z], 0.028 * sc, 0.02 * sc, 4);
  }

  const neck = joint(body, "Neck", [0, 0.12 * sc, 0.48 * sc]);
  rod(neck, bone, [0, 0, 0], [0, 0.24 * sc, 0.28 * sc], 0.11 * sc, 0.095 * sc, 6);
  rock(neck, bone, [0, 0.28 * sc, 0.42 * sc], [0.18 * sc, 0.16 * sc, 0.26 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(neck, psiMat, [s * 0.11 * sc, 0.34 * sc, 0.56 * sc], [0.042 * sc, 0.032 * sc, 0.028 * sc], [0, 0, 0], true);
    rod(neck, ribCol, [s * 0.12 * sc, 0.38 * sc, 0.34 * sc], [s * 0.26 * sc, 0.56 * sc, 0.14 * sc], 0.038 * sc, 0.008 * sc, 5);
  }
  const jaw = joint(neck, "Jaw", [0, 0.18 * sc, 0.42 * sc]);
  rod(jaw, ribCol, [0, 0, 0], [0, -0.04 * sc, 0.36 * sc], 0.088 * sc, 0.045 * sc, 5);

  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.54 * sc]);
  rod(tail, bone, [0, 0, 0], [0, 0.08 * sc, -0.66 * sc], 0.08 * sc, 0.02 * sc, 5);

  const legs = [
    { name: "FR", side: -1, front: true, hip: [-0.24 * sc, -0.04 * sc, 0.34 * sc] as Point, foot: [-0.28 * sc, 0, 0.38 * sc] as Point },
    { name: "FL", side: 1, front: true, hip: [0.24 * sc, -0.04 * sc, 0.34 * sc] as Point, foot: [0.28 * sc, 0, 0.38 * sc] as Point },
    { name: "BR", side: -1, front: false, hip: [-0.24 * sc, -0.04 * sc, -0.36 * sc] as Point, foot: [-0.28 * sc, 0, -0.38 * sc] as Point },
    { name: "BL", side: 1, front: false, hip: [0.24 * sc, -0.04 * sc, -0.36 * sc] as Point, foot: [0.28 * sc, 0, -0.38 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, bone, [0, 0, 0], [0, 1, 0], 0.072 * sc, 0.052 * sc, 5);
    rod(lower, ribCol, [0, 0, 0], [0, 1, 0], 0.052 * sc, 0.036 * sc, 5);
    rock(foot, psiMat, [0, 0.03 * sc, 0.08 * sc], [0.078 * sc, 0.036 * sc, 0.15 * sc], [0, 0, 0], true);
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

    body.position.set(0, bodyY + (idle ? 0.03 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.06 * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.48 * strike - 0.16 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.2 * load + 0.26 * strike - 0.14 * flinch + 0.14 * fall, 0, flinch * 0.16 + 0.14 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.6, 1);
    neck.rotation.set(-0.22 * load + 0.36 * strike + 0.5 * fall, 0.12 * sin(u) * (1 - fall), 0);
    jaw.rotation.x = 0.12 + 0.64 * strike + 0.16 * fall;
    tail.rotation.set(-0.15 * fall, 0.26 * sin(u) * (1 - fall), 0);

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.18 * sc;
        b.z -= cos(ph) * 0.26 * sc;
      }
      if (attack && l.front) {
        b.y += 0.22 * sc * strike;
        b.z += 0.32 * sc * strike;
      }
      b.x += l.side * fall * 0.36 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.z -= 0.12 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, l.side * fall * 0.9);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.14, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildWillOWisp(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.72;
  const coreMat = lit(0xd8fbff);
  const haloMat = lit(0x64dcff);
  const arcMat = lit(0xb084ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Radiant floating plasma orb + orbiting crackling lightning arcs!
  rock(body, coreMat, [0, 0.12 * sc, 0], [0.22 * sc, 0.22 * sc, 0.22 * sc], [0, 0, 0], true);
  // Subtle ghostly eyes/flicker inside the lantern orb
  for (const s of SIDES) rock(body, 0x1a385c, [s * 0.075 * sc, 0.15 * sc, 0.2 * sc], [0.032 * sc, 0.04 * sc, 0.025 * sc], [0, 0, 0], true);

  const rings: T.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * 2 * PI;
    const g = joint(body, `Arc${i}`, [cos(ang) * 0.2 * sc, 0.08 * sc, sin(ang) * 0.2 * sc]);
    rod(g, i % 2 === 0 ? haloMat : arcMat, [0, 0, 0], [cos(ang) * 0.18 * sc, (i % 2 === 0 ? 0.22 : -0.34) * sc, sin(ang) * 0.18 * sc], 0.032 * sc, 0.006 * sc, 4);
    rings.push(g);
  }
  // Forward shocking lightning bolt arc!
  const bolt = joint(body, "Bolt", [0, 0.08 * sc, 0.22 * sc]);
  rod(bolt, haloMat, [0, 0, 0], [0.06 * sc, 0.02 * sc, 0.26 * sc], 0.034 * sc, 0.008 * sc, 4);
  rod(bolt, coreMat, [0.06 * sc, 0.02 * sc, 0.26 * sc], [-0.04 * sc, -0.02 * sc, 0.48 * sc], 0.026 * sc, 0.006 * sc, 4);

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

    body.position.set(idle ? 0.06 * cos(u) * sc : 0, bodyY + (idle ? 0.08 * sin(u) * sc : walk ? 0.12 * sc + 0.06 * sin(u * 2) * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.1 * sc), (0.48 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set(0, idle ? u * 0.5 : walk ? u : 0, flinch * 0.25);
    body.scale.set(1 + 0.1 * strike + fall * 0.18, 1 - fall * 0.68, 1 + 0.1 * strike);

    for (let i = 0; i < rings.length; i++) {
      rings[i].rotation.set(0.3 * sin(u * 2 + i) * (1 - fall) + 1.1 * fall, u + i, 0.25 * cos(u + i) * (1 - fall));
    }
    bolt.scale.set(1, 1, 0.45 + strike * 1.4 - fall * 0.35);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.24, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

type BuildResult = { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, (cue: number) => BuildResult> = {
  "intellect-devourer": (cue) => buildIntellectDevourer(cue),
  phasm: (cue) => buildPhasm(cue),
  "rust-monster": (cue) => buildRustMonster(cue),
  skum: (cue) => buildSkum(cue),
  "spirit-naga": (cue) =>
    buildNaga(
      {
        scale: 1.24,
        scaleCol: 0x7e1c26,
        bellyCol: 0x26161c,
        hoodCol: 0x52121a,
        faceCol: 0xc8b2b6,
        hairCol: 0x161218,
        eyeCol: 0xff3646,
      },
      cue,
    ),
  "temporal-filcher": (cue) => buildTemporalFilcher(cue),
  "thought-eater": (cue) => buildThoughtEater(cue),
  "thought-slayer": (cue) => buildThoughtSlayer(cue),
  "water-naga": (cue) =>
    buildNaga(
      {
        scale: 1.24,
        scaleCol: 0x247488,
        bellyCol: 0x7ad6dc,
        hoodCol: 0x3eb8c4,
        faceCol: 0x9ad0d6,
        hairCol: 0x1b4c5e,
        eyeCol: 0x64ffe8,
        crestFin: true,
      },
      cue,
    ),
  "will-o-wisp": (cue) => buildWillOWisp(cue),
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [];
  for (const token of BESTIARIO_LOTE23_TOKENS) {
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
