import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE38_TOKENS } from "../../../lib/minis/bestiario-lote38";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote38/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group, lift = 0) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) {
    const dy = lift - box.min.y;
    for (const c of root.children) c.position.y += dy;
  }
}

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.05,
    Walk: 0.94,
    Attack: Number(Math.max(0.82, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
}

// 1. FORMIAN WORKER — Centauroid crimson-chitin law-ant outsider (lower ant abdomen + 4 legs, upright worker torso + 2 arms)
function buildFormianWorker(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const chitin = 0x8c2320;
  const dark = 0x451212;
  const trim = 0xc97b32;
  const eye = lit(0xffcc33);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.24, 0]);

  // Lower centauroid ant thorax & bulbous ringed gaster abdomen
  rock(body, chitin, [0, 0.0, 0.04], [0.14, 0.1, 0.18], [0, 0, 0], true);
  rock(body, chitin, [0, 0.05, -0.24], [0.16, 0.14, 0.22], [-0.15, 0, 0], true);
  rock(body, dark, [0, 0.07, -0.24], [0.165, 0.035, 0.08], [0, 0, 0], true);

  // 4 jointed lower insectoid legs
  const legs = [0.12, -0.06].flatMap((z, ri) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg${ri}_${s < 0 ? "R" : "L"}`, [s * 0.13, -0.02, z]);
      rod(l, dark, [0, 0, 0], [s * 0.14, 0.04, 0.02], 0.024, 0.018, 5);
      rod(l, chitin, [s * 0.14, 0.04, 0.02], [s * 0.18, -0.22, 0.03], 0.018, 0.01, 5);
      return { s, ri, l };
    }),
  );

  // Upright upper centauroid torso + 2 worker arms + ant head
  const torso = joint(body, "Torso", [0, 0.08, 0.14]);
  rod(torso, chitin, [0, 0, 0], [0, 0.26, 0.04], 0.11, 0.095, 7);
  rock(torso, trim, [0, 0.16, 0.09], [0.085, 0.08, 0.04], [0, 0, 0], true);

  const arms = SIDES.map((s) => {
    const a = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.12, 0.22, 0.04]);
    rod(a, dark, [0, 0, 0], [s * 0.06, -0.1, 0.14], 0.028, 0.02, 5);
    rod(a, chitin, [s * 0.06, -0.1, 0.14], [s * 0.03, -0.08, 0.28], 0.022, 0.014, 5);
    return { s, a };
  });

  const head = joint(torso, "Head", [0, 0.3, 0.06]);
  rock(head, chitin, [0, 0.04, 0.04], [0.095, 0.085, 0.11], [0.15, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.065, 0.06, 0.1], [0.028, 0.036, 0.024], [0, s * 0.25, 0], true);
    rod(head, dark, [s * 0.035, 0.11, 0.09], [s * 0.12, 0.22, 0.2], 0.012, 0.004, 4); // antennae
    rod(head, trim, [s * 0.045, -0.01, 0.13], [s * 0.015, -0.03, 0.24], 0.018, 0.005, 5); // mandibles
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.24 * (1 - 0.52 * fall), strike * 0.28 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.12 - load * 0.16 - flinch * 0.2 + fall * 0.15, 0, fall * 0.15);
    body.scale.set(1 + 0.1 * fall, 1 - 0.65 * fall, 1 + 0.1 * fall);
    torso.rotation.set(strike * 0.35 - load * 0.22 + fall * 1.15, 0, 0);
    head.rotation.set(strike * 0.24, idle ? sin(u) * 0.16 : 0, 0);
    for (const ar of arms) ar.a.rotation.set(-load * 0.4 + strike * 0.45 + (idle ? sin(u) * 0.1 : 0), 0, 0);
    for (const lg of legs) lg.l.rotation.set(0, walk ? sin(u + (lg.ri + (lg.s > 0 ? 1 : 0)) * PI) * 0.4 : 0, fall * lg.s * 0.85);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2 & 3. TIEFLING & ELAN 1ST-LEVEL WARRIORS
function buildPlanarWarrior(kind: "tiefling" | "elan", impactCueMs: number) {
  const { rock, rod, box, loop, lit, finish } = sculpt();
  const isTief = kind === "tiefling";
  const skin = isTief ? 0x8f3338 : 0xdcb89a;
  const hair = isTief ? 0x1a141c : 0x2c3445;
  const armor = isTief ? 0x2e222b : 0x364d7a;
  const tunic = isTief ? 0x6e1a28 : 0x1e2c4a;
  const trim = isTief ? 0xb88940 : 0xc7d6e8;
  const eye = lit(isTief ? 0xffa824 : 0x5ce6ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1, -0.02, 0]);
    rod(leg, tunic, [0, 0, 0], [0, -0.22, 0], 0.054, 0.044, 6);
    rod(leg, 0x241d22, [0, -0.22, 0], [0, -0.44, 0], 0.044, 0.038, 6);
    box(leg, 0x241d22, [0, -0.45, 0.04], [0.085, 0.05, 0.135], [0, 0, 0], 0.018);
    return { s, leg };
  });

  let tail: T.Group | null = null;
  if (isTief) {
    tail = joint(body, "Tail", [0, 0.02, -0.1]);
    rod(tail, skin, [0, 0, 0], [0, -0.08, -0.34], 0.026, 0.014, 5);
    rock(tail, 0x241218, [0, -0.07, -0.39], [0.042, 0.022, 0.06], [0, 0, 0], true);
  }

  const torso = joint(body, "Torso", [0, 0.02, 0]);
  box(torso, armor, [0, 0.18, 0], [0.3, 0.36, 0.19], [0, 0, 0], 0.036);
  box(torso, tunic, [0, 0.0, 0], [0.31, 0.1, 0.21], [0, 0, 0], 0.022);
  for (const s of SIDES) rock(torso, trim, [s * 0.19, 0.31, 0], [0.075, 0.06, 0.085], [0, 0, s * -0.2], true);

  const head = joint(torso, "Head", [0, 0.39, 0.01]);
  rock(head, skin, [0, 0.095, 0], [0.095, 0.102, 0.095], [0, 0, 0], true);
  rock(head, hair, [0, 0.13, -0.02], [0.104, 0.078, 0.104], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.038, 0.104, 0.09], [0.018, 0.016, 0.013], [0, 0, 0], true);
    if (isTief) {
      // Sweeping dark obsidian devil horns!
      rod(head, 0x1c1418, [s * 0.06, 0.16, 0.03], [s * 0.16, 0.29, -0.08], 0.026, 0.006, 5);
    } else {
      // Elan glowing psionic temple sigils + floating psionic crown ring
      rock(head, eye, [s * 0.095, 0.125, 0.03], [0.016, 0.03, 0.02], [0, 0, 0], true);
    }
  }
  if (!isTief) loop(head, eye, [0, 0.155, 0], 0.105, 0.012, [PI / 2, 0, 0], 14);

  const armR = joint(torso, "ArmR", [-0.19, 0.29, 0]);
  rod(armR, armor, [0, 0, 0], [-0.03, -0.18, 0.07], 0.044, 0.036, 6);
  rock(armR, skin, [-0.03, -0.19, 0.11], [0.036, 0.036, 0.04], [0, 0, 0], true);
  if (isTief) {
    // Sleek dark-steel Rapier
    box(armR, trim, [-0.03, -0.19, 0.17], [0.09, 0.035, 0.03], [0, 0, 0], 0.008);
    box(armR, 0xcad6e3, [-0.03, -0.19, 0.45], [0.016, 0.016, 0.56], [0, 0, 0], 0.005);
  } else {
    // Psionic steel Warhammer with glowing cyan rune head
    rod(armR, 0x4b3322, [-0.03, -0.2, 0.06], [-0.03, -0.16, 0.46], 0.02, 0.018, 6);
    box(armR, 0xc9d6e5, [-0.03, -0.15, 0.44], [0.16, 0.09, 0.1], [0, 0, 0], 0.016);
    box(armR, eye, [-0.03, -0.15, 0.49], [0.08, 0.04, 0.02], [0, 0, 0], 0.006);
  }

  const armL = joint(torso, "ArmL", [0.19, 0.29, 0]);
  rod(armL, armor, [0, 0, 0], [0.03, -0.18, 0.08], 0.044, 0.036, 6);
  const shR = isTief ? 0.12 : 0.175;
  rock(armL, trim, [0.08, -0.17, 0.16], [0.034, shR * 1.15, shR], [0, 0.35, 0], true);
  rock(armL, tunic, [0.09, -0.17, 0.165], [0.03, shR * 0.85, shR * 0.78], [0, 0.35, 0], true);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.48 * (1 - 0.68 * fall) + (walk ? Math.abs(sin(u)) * 0.025 : 0), strike * 0.32 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.14 - load * 0.15 - flinch * 0.22 + fall * 1.5, strike * 0.16 - load * 0.2, fall * 0.08);
    body.scale.set(1, 1 - 0.38 * fall, 1);
    armR.rotation.set(-load * 1.05 + strike * 0.1 - fall * 1.48 + (walk ? sin(u) * 0.32 : 0), 0, -0.06 - fall * 0.35);
    armL.rotation.set(load * 0.18 - strike * 0.22 - fall * 1.2 + (walk ? -sin(u) * 0.28 : 0), 0.22, 0.08 + fall * 0.45);
    if (tail) tail.rotation.set(idle ? sin(u) * 0.14 : 0, idle || walk ? sin(u) * 0.26 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.44 : 0, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. BRAIN MOLE — Plump charcoal-violet burrowing psionic mole with star-nosed pink snout, broad digging paws & glowing violet brain crest
function buildBrainMole(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const fur = 0x383240;
  const belly = 0x5c5266;
  const pink = 0xd98a96;
  const claw = 0xe8dec8;
  const psi = lit(0xd94dff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.14, 0]);

  rock(body, fur, [0, 0.01, -0.02], [0.16, 0.12, 0.24], [0, 0, 0], true);
  rock(body, belly, [0, -0.05, 0], [0.13, 0.06, 0.19], [0, 0, 0], true);
  rod(body, pink, [0, -0.02, -0.24], [0, -0.04, -0.34], 0.024, 0.012, 5);

  const head = joint(body, "Head", [0, 0.02, 0.2]);
  rock(head, fur, [0, 0.02, 0.02], [0.1, 0.085, 0.1], [0, 0, 0], true);
  // Exposed glowing psionic brain lobe crest on crown!
  rock(head, psi, [0, 0.1, 0.02], [0.068, 0.045, 0.072], [0, 0, 0], true);
  // Iconic pink star-nosed mole snout
  rod(head, pink, [0, -0.01, 0.09], [0, -0.02, 0.2], 0.048, 0.028, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    rod(head, pink, [0, -0.02, 0.19], [cos(a) * 0.055, -0.02 + sin(a) * 0.055, 0.23], 0.01, 0.003, 4);
  }

  // Broad spade-like digging forepaws + small hind feet
  const legs = [
    { s: -1, rear: false, z: 0.14, ph: 0 },
    { s: 1, rear: false, z: 0.14, ph: PI },
    { s: -1, rear: true, z: -0.15, ph: PI },
    { s: 1, rear: true, z: -0.15, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.14, -0.03, d.z]);
    rock(leg, pink, [d.s * (d.rear ? 0.03 : 0.07), -0.06, 0.04], [d.rear ? 0.035 : 0.07, 0.026, 0.075], [0, d.s * -0.25, 0], true);
    if (!d.rear) {
      for (const ci of [-1, 0, 1]) rod(leg, claw, [d.s * 0.07 + ci * 0.022, -0.065, 0.09], [d.s * 0.08 + ci * 0.026, -0.07, 0.16], 0.011, 0.002, 4);
    }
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.14 * (1 - 0.55 * fall), strike * 0.24 - load * 0.07 - flinch * 0.06);
    body.rotation.set(strike * 0.14 - load * 0.16 - flinch * 0.2, walk ? sin(u) * 0.14 : 0, fall * 3.05);
    body.scale.set(1 + 0.1 * fall, 1 - 0.6 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.18 + (idle ? sin(u * 2) * 0.08 : 0), idle ? sin(u) * 0.15 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.5 : 0, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. STIRGE — Blood-drinking Tiny subterranean flyer with 4 bat-like wings, 4 pincer legs & long needle proboscis
function buildStirge(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const bodyCol = 0x8f2e24;
  const belly = 0xb8523b;
  const wingCol = 0x3b1c1a;
  const legCol = 0x261a18;
  const eye = lit(0xffe042);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.28, 0]);

  rock(body, bodyCol, [0, 0, -0.02], [0.11, 0.1, 0.18], [-0.12, 0, 0], true);
  rock(body, belly, [0, -0.03, -0.01], [0.09, 0.07, 0.14], [0, 0, 0], true);

  // Head + LONG needle-sharp blood-drinking proboscis!
  const head = joint(body, "Head", [0, 0.04, 0.15]);
  rock(head, bodyCol, [0, 0.01, 0.02], [0.065, 0.062, 0.07], [0, 0, 0], true);
  rod(head, 0xd9cbb8, [0, 0.0, 0.08], [0, -0.02, 0.34], 0.02, 0.003, 6); // iconic stirge proboscis!
  for (const s of SIDES) {
    rock(head, eye, [s * 0.044, 0.03, 0.06], [0.018, 0.018, 0.016], [0, 0, 0], true);
  }

  // 4 bat-like wings (fore + hind pair)
  const wings = [0.06, -0.06].flatMap((z, wi) =>
    SIDES.map((s) => {
      const w = joint(body, `Wing${wi}_${s < 0 ? "R" : "L"}`, [s * 0.09, 0.04, z]);
      const span = wi === 0 ? 0.32 : 0.24;
      rod(w, legCol, [0, 0, 0], [s * span, 0.06, -0.03], 0.014, 0.006, 5);
      rock(w, wingCol, [s * span * 0.55, 0.02, -0.06], [span * 0.58, 0.014, 0.09], [0.12, 0, s * 0.15], true);
      return { s, wi, w };
    }),
  );

  // 4 hanging clinging pincer legs underneath
  const claws = [0.06, -0.07].flatMap((z, ci) =>
    SIDES.map((s) => {
      const c = joint(body, `Claw${ci}_${s < 0 ? "R" : "L"}`, [s * 0.065, -0.06, z]);
      rod(c, legCol, [0, 0, 0], [s * 0.05, -0.13, 0.04], 0.014, 0.008, 4);
      rod(c, 0xd9cbb8, [s * 0.05, -0.13, 0.04], [s * 0.02, -0.17, 0.09], 0.009, 0.002, 4);
      return { s, c };
    }),
  );

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    const flap = idle ? sin(u * 2) * 0.48 : walk ? sin(u * 2) * 0.72 : attack ? (strike - load) * 0.6 : 0;
    body.position.set(0, 0.28, strike * 0.32 - load * 0.1 - flinch * 0.08);
    body.rotation.set(strike * 0.26 - load * 0.22 - flinch * 0.28 + fall * 0.2, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    for (const wg of wings) wg.w.rotation.set(0, -fall * wg.s * 0.65, wg.s * (flap * (1 - fall)));
    for (const cl of claws) cl.c.rotation.set(attack ? -0.8 * strike : fall * 1.1, 0, 0);
    const lift = idle ? (1 - cos(u * 2)) * 0.04 : walk ? 0.16 + sin(u * 2) * 0.045 : attack ? strike * 0.06 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. ANIMATED OBJECT TINY — Enchanted brass tavern lantern-candelabrum with curling legs, warm living flame & hopping slam
function buildAnimatedObjectTiny(impactCueMs: number) {
  const { rock, rod, box, loop, lit, finish } = sculpt();
  const brass = 0xc99634;
  const darkBrass = 0x6b4c1a;
  const iron = 0x333640;
  const flame = lit(0xffa824);
  const core = lit(0xfff08a);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.18, 0]);

  // Brass lantern housing + corner bars + pitched roof + top bail ring
  box(body, iron, [0, 0.0, 0], [0.2, 0.05, 0.2], [0, 0, 0], 0.015);
  for (const sx of SIDES) {
    for (const sz of SIDES) {
      rod(body, brass, [sx * 0.085, 0.02, sz * 0.085], [sx * 0.085, 0.22, sz * 0.085], 0.014, 0.014, 5);
    }
  }
  // Glowing enchanted flame core inside lantern
  rock(body, flame, [0, 0.12, 0], [0.062, 0.085, 0.062], [0, 0, 0], true);
  rock(body, core, [0, 0.11, 0], [0.036, 0.052, 0.036], [0, 0, 0], true);
  // Lantern roof cap & top ring
  rod(body, darkBrass, [0, 0.22, 0], [0, 0.33, 0], 0.14, 0.03, 6);
  loop(body, brass, [0, 0.37, 0], 0.045, 0.01, [0, 0, 0], 10);

  // 4 animated brass tripod/clawed feet
  const legs = [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ].map(([sx, sz], i) => {
    const l = joint(body, `Leg${i}`, [sx * 0.09, -0.02, sz * 0.09]);
    rod(l, brass, [0, 0, 0], [sx * 0.07, -0.14, sz * 0.07], 0.02, 0.014, 5);
    rock(l, darkBrass, [sx * 0.08, -0.15, sz * 0.08], [0.032, 0.02, 0.032], [0, 0, 0], true);
    return { sx, sz, l };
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    const hop = walk ? Math.abs(sin(u * 2)) * 0.08 : 0;
    body.position.set(0, 0.18 * (1 - 0.58 * fall), strike * 0.3 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.32 - load * 0.25 - flinch * 0.28 + fall * 1.52, idle ? sin(u) * 0.12 : 0, fall * 0.12);
    body.scale.set(1, 1 - 0.36 * fall, 1);
    for (const lg of legs) lg.l.rotation.set(walk ? sin(u * 2 + (lg.sx + lg.sz) * 0.8) * 0.48 : 0, 0, 0);
    groundRoot(root, hop);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. KOBOLD ZOMBIE — Hunched decaying ash-green reptilian undead kobold with exposed ribs, broken horns & dragging tail
function buildKoboldZombie(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const flesh = 0x5c6b52;
  const rot = 0x3b4536;
  const bone = 0xd9d0b8;
  const rag = 0x4d3a2c;
  const eye = lit(0x88ff4d);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.3, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.08, -0.02, 0]);
    rod(leg, flesh, [0, 0, 0], [0, -0.14, 0.04], 0.042, 0.032, 5);
    rod(leg, rot, [0, -0.14, 0.04], [0, -0.27, -0.01], 0.03, 0.024, 5);
    rock(leg, bone, [0, -0.28, 0.035], [0.038, 0.022, 0.068], [0, 0, 0], true);
    return { s, leg };
  });

  const tail = joint(body, "Tail", [0, 0.0, -0.1]);
  rod(tail, flesh, [0, 0, 0], [0, -0.08, -0.28], 0.035, 0.018, 5);
  rod(tail, bone, [0, -0.08, -0.28], [0.03, -0.12, -0.44], 0.016, 0.006, 5); // bony tail tip

  const torso = joint(body, "Torso", [0, 0.02, 0]);
  rock(torso, flesh, [0, 0.12, 0.02], [0.11, 0.14, 0.095], [0.22, 0, 0], true);
  rock(torso, rag, [0, 0.0, 0], [0.115, 0.06, 0.105], [0, 0, 0], true);
  // Exposed necrotic ribs on chest!
  for (let i = 0; i < 3; i++) {
    rod(torso, bone, [-0.075, 0.16 - i * 0.04, 0.1], [0.075, 0.16 - i * 0.04, 0.1], 0.012, 0.012, 4);
  }

  const head = joint(torso, "Head", [0, 0.24, 0.07]);
  rock(head, flesh, [0, 0.05, 0.02], [0.075, 0.068, 0.085], [0, 0, 0], true);
  rod(head, rot, [0, 0.035, 0.07], [0, 0.02, 0.19], 0.046, 0.026, 6); // kobold snout
  for (const s of SIDES) {
    rock(head, eye, [s * 0.042, 0.065, 0.085], [0.016, 0.016, 0.014], [0, 0, 0], true);
    rod(head, bone, [s * 0.042, 0.11, -0.01], [s * 0.072, 0.18 - (s > 0 ? 0.03 : 0), -0.06], 0.016, 0.005, 5); // one chipped horn!
  }

  // Outstretched lurching zombie arms
  const arms = SIDES.map((s) => {
    const a = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.13, 0.2, 0.04]);
    rod(a, flesh, [0, 0, 0], [s * 0.02, -0.06, 0.16], 0.032, 0.024, 5);
    rod(a, rot, [s * 0.02, -0.06, 0.16], [0, -0.07, 0.3], 0.022, 0.016, 5);
    for (const ci of [-1, 0, 1]) rod(a, bone, [ci * 0.014, -0.07, 0.3], [ci * 0.018, -0.09, 0.37], 0.007, 0.002, 4);
    return { s, a };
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.3 * (1 - 0.65 * fall), strike * 0.28 - load * 0.07 - flinch * 0.07);
    body.rotation.set(0.14 + strike * 0.22 - load * 0.15 - flinch * 0.24 + fall * 1.48, idle ? sin(u) * 0.08 : 0, (walk ? sin(u) * 0.14 : 0) + fall * 0.1);
    body.scale.set(1, 1 - 0.38 * fall, 1);
    for (const ar of arms) ar.a.rotation.set(-load * 0.5 + strike * 0.25 - fall * 1.45 + (idle ? sin(u + ar.s) * 0.1 : 0), 0, 0);
    tail.rotation.set(-fall * 1.45, idle || walk ? sin(u) * 0.2 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.36 : 0, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. BRACHYURUS — Epic CR 23 Large silver-slate & obsidian-maned primordial apex wolf-beast with dorsal spines & sabre fangs
function buildBrachyurus(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const coat = 0x525c6b;
  const mane = 0x1d222b;
  const belly = 0x8d99ab;
  const spine = 0xdbe3ed;
  const eye = lit(0x4de6ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  rock(body, coat, [0, 0.05, 0.16], [0.26, 0.25, 0.36], [0, 0, 0], true);
  rock(body, mane, [0, 0.18, 0.24], [0.3, 0.22, 0.28], [-0.14, 0, 0], true); // heavy apex ruff
  rock(body, coat, [0, 0.02, -0.22], [0.21, 0.2, 0.32], [0, 0, 0], true);
  rock(body, belly, [0, -0.1, 0.02], [0.18, 0.12, 0.42], [0, 0, 0], true);
  // Razor-ridged silver-bone dorsal spine crest
  for (let i = 0; i < 5; i++) {
    const z = 0.34 - i * 0.18;
    rod(body, spine, [0, 0.3 - i * 0.02, z], [0, 0.48 - i * 0.02, z - 0.1], 0.036, 0.006, 5);
  }

  const tail = joint(body, "Tail", [0, 0.08, -0.48]);
  rod(tail, mane, [0, 0, 0], [0, 0.04, -0.34], 0.065, 0.032, 6);

  const head = joint(body, "Head", [0, 0.24, 0.48]);
  rock(head, mane, [0, 0.04, 0.02], [0.17, 0.16, 0.18], [0, 0, 0], true);
  rod(head, coat, [0, 0.01, 0.1], [0, -0.02, 0.36], 0.105, 0.058, 7);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.085, 0.07, 0.16], [0.028, 0.024, 0.022], [0, 0, 0], true);
    rod(head, mane, [s * 0.1, 0.16, -0.02], [s * 0.15, 0.32, -0.06], 0.04, 0.008, 5); // swept wolf ears
    // Sabre canines!
    rod(head, spine, [s * 0.048, -0.03, 0.3], [s * 0.048, -0.15, 0.32], 0.018, 0.003, 5);
  }
  const jaw = joint(head, "Jaw", [0, -0.06, 0.1]);
  rod(jaw, coat, [0, 0, 0], [0, -0.02, 0.24], 0.075, 0.042, 6);

  const legs = [
    { s: -1, z: 0.3, rear: false, ph: 0 },
    { s: 1, z: 0.3, rear: false, ph: PI },
    { s: -1, z: -0.32, rear: true, ph: PI },
    { s: 1, z: -0.32, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * (d.rear ? 0.18 : 0.22), -0.04, d.z]);
    rod(leg, coat, [0, 0, 0], [0, -0.26, d.rear ? -0.04 : 0.02], 0.08, 0.056, 6);
    rod(leg, mane, [0, -0.26, d.rear ? -0.04 : 0.02], [0, -0.5, 0.03], 0.054, 0.044, 6);
    rock(leg, mane, [0, -0.51, 0.08], [0.065, 0.036, 0.095], [0, 0, 0], true);
    for (const ci of [-1, 0, 1]) rod(leg, spine, [ci * 0.028, -0.52, 0.14], [ci * 0.032, -0.53, 0.24], 0.014, 0.003, 4);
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.56 * (1 - 0.56 * fall) + (walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.34 - load * 0.1 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.22 - flinch * 0.22 + fall * 0.15, 0, fall * 0.18);
    body.scale.set(1 + 0.12 * fall, 1 - 0.64 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.22 - load * 0.18 + (idle ? sin(u) * 0.07 : 0), idle ? sin(u * 0.5) * 0.14 : 0, 0);
    jaw.rotation.set(strike * 0.58 + load * 0.24, 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.24 : 0, 0);
    for (const l of legs) {
      const swipe = attack && !l.rear ? -load * 0.65 + strike * 0.78 : 0;
      l.leg.rotation.set(walk ? sin(u + l.ph) * 0.52 : swipe, 0, fall * l.s * 1.15);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. PRISMASAURUS — Epic CR 28 Huge crystalline-plated titanic theropod encrusted with iridescent prismatic plates
function buildPrismasaurus(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const hide = 0x383e54;
  const darkHide = 0x222638;
  const prismColors = [lit(0x4de6ff), lit(0xff52c9), lit(0xffd23f), lit(0x52ff8c)];
  const eye = lit(0xffffff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  // Heavy muscular horizontal theropod torso + dazzling multi-hued crystal dorsal ridges!
  rock(body, hide, [0, 0.08, 0.04], [0.28, 0.28, 0.48], [-0.14, 0, 0], true);
  rock(body, darkHide, [0, -0.08, 0.06], [0.22, 0.16, 0.4], [-0.1, 0, 0], true);
  for (let i = 0; i < 6; i++) {
    const col = prismColors[i % prismColors.length];
    const z = 0.36 - i * 0.16;
    const h = 0.24 - Math.abs(i - 2) * 0.025;
    rod(body, col, [0, 0.28, z], [0, 0.28 + h, z - 0.08], 0.055, 0.008, 5);
    for (const s of SIDES) {
      rod(body, prismColors[(i + 1) % prismColors.length], [s * 0.18, 0.18, z], [s * 0.3, 0.3, z - 0.06], 0.036, 0.006, 5);
    }
  }

  // Heavy sweeping crystal-spiked theropod tail
  const tail0 = joint(body, "Tail0", [0, 0.04, -0.42]);
  rod(tail0, hide, [0, 0, 0], [0, -0.02, -0.44], 0.19, 0.11, 7);
  rod(tail0, prismColors[0], [0, 0.14, -0.18], [0, 0.3, -0.28], 0.042, 0.006, 5);
  const tail1 = joint(tail0, "Tail1", [0, -0.02, -0.44]);
  rod(tail1, darkHide, [0, 0, 0], [0, -0.04, -0.44], 0.11, 0.035, 6);
  rod(tail1, prismColors[1], [0, 0.08, -0.22], [0, 0.2, -0.34], 0.034, 0.005, 5);

  // Muscular neck & titanic crystal-crested tyrannosaurid skull
  const neck = joint(body, "Neck", [0, 0.22, 0.38]);
  rod(neck, hide, [0, -0.04, -0.04], [0, 0.24, 0.22], 0.18, 0.14, 7);
  rod(neck, prismColors[2], [0, 0.16, 0.04], [0, 0.36, -0.02], 0.042, 0.006, 5);

  const head = joint(neck, "Head", [0, 0.26, 0.24]);
  rock(head, hide, [0, 0.04, 0.06], [0.16, 0.16, 0.22], [0, 0, 0], true);
  rod(head, hide, [0, 0.03, 0.14], [0, 0.0, 0.44], 0.135, 0.085, 7);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.11, 0.09, 0.15], [0.028, 0.028, 0.026], [0, 0, 0], true);
    rod(head, prismColors[3], [s * 0.08, 0.14, 0.08], [s * 0.16, 0.3, -0.06], 0.04, 0.006, 5); // brow crystal horns
    for (let ti = 0; ti < 3; ti++) {
      rod(head, 0xf7f7ff, [s * 0.065, -0.04, 0.22 + ti * 0.08], [s * 0.065, -0.11, 0.23 + ti * 0.08], 0.015, 0.003, 4);
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.08, 0.08]);
  rod(jaw, darkHide, [0, 0, 0], [0, -0.02, 0.32], 0.1, 0.062, 6);

  // Small muscular fore-claws + massive bipedal pillar hind legs
  for (const s of SIDES) {
    rod(body, darkHide, [s * 0.24, -0.04, 0.32], [s * 0.26, -0.22, 0.46], 0.048, 0.032, 5);
  }
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.24, -0.06, -0.06]);
    rod(leg, hide, [0, 0, 0], [0, -0.34, 0.08], 0.135, 0.095, 7);
    rod(leg, darkHide, [0, -0.34, 0.08], [0, -0.66, -0.02], 0.09, 0.072, 7);
    rock(leg, darkHide, [0, -0.67, 0.08], [0.11, 0.052, 0.16], [0, 0, 0], true);
    for (const ci of [-1, 0, 1]) rod(leg, prismColors[0], [ci * 0.055, -0.68, 0.18], [ci * 0.065, -0.69, 0.29], 0.02, 0.004, 4);
    return { s, leg };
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.72 * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.36 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.24 - load * 0.22 - flinch * 0.24 + fall * 0.2, 0, fall * 1.48);
    body.scale.set(1, 1 - 0.38 * fall, 1);
    neck.rotation.set(strike * 0.32 - load * 0.22 + (idle ? sin(u) * 0.08 : 0), idle ? sin(u * 0.5) * 0.12 : 0, 0);
    jaw.rotation.set(strike * 0.62 + load * 0.28, 0, 0);
    tail0.rotation.set(0, (walk ? sin(u) * 0.32 : idle ? sin(u) * 0.14 : 0), 0);
    tail1.rotation.set(0, (walk ? cos(u) * 0.38 : idle ? cos(u) * 0.18 : 0), 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.46 : 0, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. SIRRUSH — Legendary CR 24 Large Mesopotamian draconic chimera (golden-amber scales, lion forelegs, eagle hind talons, horned serpent neck)
function buildSirrush(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const gold = 0xc9922e;
  const amber = 0x8f561c;
  const belly = 0xe8cf8e;
  const horn = 0x261d18;
  const talon = 0xf0c238;
  const eye = lit(0x4dff9e);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.58, 0]);

  rock(body, gold, [0, 0.04, 0.08], [0.22, 0.21, 0.42], [0, 0, 0], true);
  rock(body, belly, [0, -0.08, 0.08], [0.17, 0.12, 0.36], [0, 0, 0], true);
  for (let i = 0; i < 4; i++) {
    rod(body, amber, [0, 0.22, 0.26 - i * 0.16], [0, 0.32, 0.18 - i * 0.16], 0.028, 0.005, 5);
  }

  // Long whip-like scaled dragon tail
  const tail = joint(body, "Tail", [0, 0.06, -0.34]);
  rod(tail, gold, [0, 0, 0], [0, 0.08, -0.34], 0.056, 0.032, 6);
  rod(tail, amber, [0, 0.08, -0.34], [0, 0.16, -0.64], 0.032, 0.012, 6);

  // Long sinuous horned serpentine-dragon neck & head!
  const neck = joint(body, "Neck", [0, 0.14, 0.36]);
  rod(neck, gold, [0, -0.02, -0.02], [0, 0.34, 0.18], 0.105, 0.075, 7);
  rod(neck, belly, [0, 0.0, 0.06], [0, 0.3, 0.23], 0.065, 0.048, 6);

  const head = joint(neck, "Head", [0, 0.36, 0.2]);
  rock(head, gold, [0, 0.03, 0.04], [0.105, 0.09, 0.14], [0, 0, 0], true);
  rod(head, gold, [0, 0.01, 0.12], [0, -0.01, 0.3], 0.072, 0.042, 7);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.065, 0.05, 0.13], [0.022, 0.02, 0.02], [0, 0, 0], true);
    // Twin swept Mesopotamian dragon horns!
    rod(head, horn, [s * 0.055, 0.09, 0.0], [s * 0.12, 0.28, -0.14], 0.022, 0.005, 5);
  }
  const jaw = joint(head, "Jaw", [0, -0.04, 0.08]);
  rod(jaw, amber, [0, 0, 0], [0, -0.015, 0.2], 0.052, 0.03, 6);
  rod(jaw, 0xd92938, [0, 0.004, 0.16], [0, 0.004, 0.32], 0.009, 0.003, 4); // forked crimson tongue

  // Front LION paws vs Rear EAGLE talons!
  const legs = [
    { s: -1, z: 0.28, rear: false, ph: 0 },
    { s: 1, z: 0.28, rear: false, ph: PI },
    { s: -1, z: -0.26, rear: true, ph: PI },
    { s: 1, z: -0.26, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.17, -0.04, d.z]);
    rod(leg, d.rear ? amber : gold, [0, 0, 0], [0, -0.28, d.rear ? -0.04 : 0.02], 0.068, 0.046, 6);
    rod(leg, d.rear ? talon : gold, [0, -0.28, d.rear ? -0.04 : 0.02], [0, -0.52, 0.02], 0.044, 0.034, 6);
    rock(leg, d.rear ? talon : belly, [0, -0.53, 0.06], [0.056, 0.03, 0.082], [0, 0, 0], true);
    for (const ci of [-1, 0, 1]) {
      rod(leg, horn, [ci * 0.026, -0.54, 0.11], [ci * (d.rear ? 0.04 : 0.028), -0.55, d.rear ? 0.22 : 0.19], 0.012, 0.003, 4);
    }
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.58 * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.34 - load * 0.1 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.22 - flinch * 0.22 + fall * 0.16, 0, fall * 0.16);
    body.scale.set(1 + 0.1 * fall, 1 - 0.66 * fall, 1 + 0.1 * fall);
    neck.rotation.set(strike * 0.34 - load * 0.22 + fall * 0.95 + (idle ? sin(u) * 0.08 : 0), idle ? sin(u * 0.5) * 0.16 : 0, 0);
    jaw.rotation.set(strike * 0.55 + load * 0.22, 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.28 : 0, 0);
    for (const l of legs) {
      const swipe = attack && !l.rear ? -load * 0.65 + strike * 0.82 : 0;
      l.leg.rotation.set(walk ? sin(u + l.ph) * 0.52 : swipe, 0, fall * l.s * 1.15);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "formian-worker": buildFormianWorker,
  "tiefling-1st-level-warrior": (c) => buildPlanarWarrior("tiefling", c),
  "elan-1st-level-warrior": (c) => buildPlanarWarrior("elan", c),
  "brain-mole": buildBrainMole,
  stirge: buildStirge,
  "animated-object-tiny": buildAnimatedObjectTiny,
  "kobold-zombie": buildKoboldZombie,
  brachyurus: buildBrachyurus,
  prismasaurus: buildPrismasaurus,
  sirrush: buildSirrush,
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest: Array<{
    id: string;
    label: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }> = [];

  for (const token of BESTIARIO_LOTE38_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 440);
    const outPath = resolve(OUT_DIR, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);
    const buf = readFileSync(outPath);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    manifest.push({
      id: token.id,
      label: token.label,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: buf.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(4)) })),
    });
    console.log(`Built ${token.id}.glb (${buf.length} bytes)`);
  }

  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Manifest written: ${MANIFEST_PATH} (${manifest.length} entries)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
