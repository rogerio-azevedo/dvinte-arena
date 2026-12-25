import { coil } from "../wildshape/coil";
import { anatomy } from "../wildshape/anatomy";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE35_TOKENS } from "../../../lib/minis/bestiario-lote35";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote35/manifest.json");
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
    Idle: 2.0,
    Walk: 0.92,
    Attack: Number(Math.max(0.8, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.54,
    Death: 1.02,
  });
}

// 1. MONKEY — Nimble Tiny capuchin tree monkey with cream face/chest mask, dark crown cap & spiral prehensile tail
function buildMonkey(impactCueMs: number) {
  const { rock, rod, finish } = anatomy("monkey");
  const fur = 0x6f4324;
  const dark = 0x2e1a10;
  const cream = 0xe8cfb0;
  const skin = 0xc99c7c;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.28, 0]);

  rock(body, fur, [0, 0.04, 0], [0.1, 0.14, 0.11], [0.35, 0, 0], true);
  rock(body, cream, [0, 0.05, 0.06], [0.08, 0.11, 0.07], [0.35, 0, 0], true);

  // Curled prehensile spiral tail
  const tail = joint(body, "Tail", [0, -0.05, -0.1]);
  rod(tail, fur, [0, 0, 0], [0, 0.1, -0.16], 0.022, 0.018, 6);
  rod(tail, dark, [0, 0.1, -0.16], [0, 0.25, -0.18], 0.018, 0.015, 6);
  rod(tail, dark, [0, 0.25, -0.18], [0, 0.28, -0.1], 0.015, 0.011, 5);

  const head = joint(body, "Head", [0, 0.17, 0.08]);
  rock(head, cream, [0, 0.03, 0.01], [0.09, 0.088, 0.09], [0, 0, 0], true);
  rock(head, dark, [0, 0.095, -0.01], [0.082, 0.04, 0.084], [0, 0, 0], true); // capuchin crown cap
  rock(head, skin, [0, 0.015, 0.078], [0.055, 0.046, 0.045], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, skin, [s * 0.092, 0.035, 0.0], [0.028, 0.035, 0.018], [0, 0, 0], true);
    rock(head, 0x1a1310, [s * 0.032, 0.045, 0.095], [0.015, 0.016, 0.012], [0, 0, 0], true);
  }

  const limbs = [
    { s: -1, rear: false, y: 0.09, z: 0.07, ph: 0 },
    { s: 1, rear: false, y: 0.09, z: 0.07, ph: PI },
    { s: -1, rear: true, y: -0.06, z: -0.04, ph: PI },
    { s: 1, rear: true, y: -0.06, z: -0.04, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Limb${i}`, [d.s * 0.095, d.y, d.z]);
    const h = d.rear ? -0.2 : -0.3;
    rod(leg, fur, [0, 0, 0], [0, h * 0.55, d.rear ? 0.04 : 0.05], 0.028, 0.022, 6);
    rod(leg, dark, [0, h * 0.55, d.rear ? 0.04 : 0.05], [0, h, d.rear ? 0.02 : 0.08], 0.022, 0.018, 5);
    rock(leg, skin, [0, h - 0.01, d.rear ? 0.05 : 0.1], [0.028, 0.018, 0.042], [0, 0, 0], true);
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

    body.position.set(0, 0.28 * (1 - 0.52 * fall) + (walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.25 - load * 0.08 - flinch * 0.07);
    body.rotation.set(strike * 0.2 - load * 0.22 - flinch * 0.2 + fall * 0.4, 0, fall * 0.22);
    body.scale.set(1 + 0.1 * fall, 1 - 0.62 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.22 + (idle ? sin(u * 2) * 0.08 : 0), idle ? sin(u) * 0.24 : 0, 0);
    tail.rotation.set(-fall * 0.65 + (idle ? sin(u) * 0.16 : 0), idle || walk ? cos(u) * 0.25 : 0, 0);
    for (const l of limbs) {
      const swing = walk ? sin(u + l.ph) * 0.56 : attack && !l.rear ? -load * 0.6 + strike * 0.85 : 0;
      l.leg.rotation.set(swing, 0, fall * l.s * 1.1);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. OWL — Nocturnal Tiny horned/barn owl with heart-shaped pale facial disc, ear tufts, huge golden eyes & soft rounded wings
function buildOwl(impactCueMs: number) {
  const { rock, rod, lit, finish } = anatomy("owl");
  const plumage = 0x8b6748;
  const darkPlume = 0x4c3624;
  const cream = 0xf0e4ce;
  const beak = 0x3b3026;
  const eye = lit(0xffc933);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.3, 0]);

  rock(body, plumage, [0, 0.02, 0], [0.12, 0.12, 0.17], [-0.22, 0, 0], true);
  rock(body, cream, [0, -0.01, 0.05], [0.1, 0.1, 0.12], [-0.22, 0, 0], true);
  // Short rounded barred tail
  const tail = joint(body, "Tail", [0, -0.04, -0.15]);
  rock(tail, darkPlume, [0, -0.02, -0.09], [0.08, 0.02, 0.11], [-0.1, 0, 0], true);

  const head = joint(body, "Head", [0, 0.11, 0.1]);
  rock(head, plumage, [0, 0.04, 0], [0.11, 0.095, 0.095], [0, 0, 0], true);
  // Iconic pale heart-shaped owl facial disc
  rock(head, cream, [0, 0.035, 0.068], [0.1, 0.082, 0.038], [0, 0, 0], true);
  rod(head, beak, [0, 0.02, 0.095], [0, -0.015, 0.13], 0.022, 0.005, 5);
  for (const s of SIDES) {
    // Huge forward-facing golden nocturnal owl eyes + ear tufts
    rock(head, darkPlume, [s * 0.044, 0.048, 0.088], [0.034, 0.034, 0.016], [0, 0, 0], true);
    rock(head, eye, [s * 0.044, 0.048, 0.098], [0.024, 0.024, 0.012], [0, 0, 0], true);
    rock(head, 0x141010, [s * 0.044, 0.048, 0.106], [0.012, 0.012, 0.008], [0, 0, 0], true);
    rod(head, darkPlume, [s * 0.072, 0.095, 0.01], [s * 0.12, 0.175, -0.01], 0.026, 0.005, 5);
  }

  // Broad rounded soft-edged nocturnal owl wings
  const wings = SIDES.map((s) => {
    const inner = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.1, 0.05, 0.02]);
    rock(inner, plumage, [s * 0.17, 0.02, -0.03], [0.19, 0.028, 0.14], [0.08, 0, s * 0.12], true);
    const outer = joint(inner, s < 0 ? "WingTipR" : "WingTipL", [s * 0.31, 0.03, -0.03]);
    rock(outer, darkPlume, [s * 0.14, -0.01, -0.03], [0.16, 0.022, 0.12], [0.08, 0, s * -0.1], true);
    rock(outer, cream, [s * 0.12, -0.015, -0.02], [0.11, 0.015, 0.08], [0.08, 0, s * -0.1], true);
    // Overlapping secondaries and primaries remain attached to their own wing joint.
    for(let j=0;j<9;j++) {
      const u=j/8;
      const x=.31-.19*u*u;
      const z=.02-.269*u;
      rock(inner,j%2?plumage:darkPlume,[s*(.035+u*.28),.003+.025*u,-.091],[.033,.012,.119],[.06,-s*.19,0],true);
      const length=Math.hypot(x,z);
      rock(outer,j%2?darkPlume:plumage,[s*x*.5,-.009-.012*u,z*.5],
        [.026,.009,length*.53],[0,Math.atan2(s*x,z),0],true);
    }
    return { s, inner, outer };
  });

  const talons = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "TalonR" : "TalonL", [s * 0.055, -0.07, 0.02]);
    rod(leg, cream, [0, 0, 0], [0, -0.1, 0.02], 0.032, 0.02, 5);
    for (const ci of [-1, 0, 1]) {
      rod(leg, beak, [ci * 0.016, -0.1, 0.02], [ci * 0.024, -0.13, 0.085], 0.008, 0.002, 4);
    }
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

    const flap = idle ? sin(u) * 0.24 : walk ? sin(u * 2) * 0.5 : attack ? (strike - load) * 0.48 : 0;
    body.position.set(0, 0.3, strike * 0.28 - load * 0.09 - flinch * 0.07);
    body.rotation.set((walk ? 0.16 : 0) + strike * 0.28 - load * 0.2 - flinch * 0.24 + fall * 0.32, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.64 * fall, 1 + 0.08 * fall);
    head.rotation.set(strike * 0.16 + fall * 0.18, idle ? sin(u) * 0.32 : 0, 0);
    for (const w of wings) {
      w.inner.rotation.set(0, -fall * w.s * 0.65, w.s * (flap * (1 - fall)));
      w.outer.rotation.set(0, -fall * w.s * 0.55, w.s * ((flap * 0.45 - 0.1) * (1 - fall)));
    }
    for (const tl of talons) tl.leg.rotation.set(attack ? -0.9 * strike + 0.3 * load : fall * 1.1, 0, 0);
    const flightLift = idle ? (1 - cos(u)) * 0.04 : walk ? 0.17 + sin(u * 2) * 0.045 : attack ? strike * 0.08 : 0;
    groundRoot(root, flightLift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3 & 4. PONY / WAR PONY — Compact Medium riding pony vs steel-barded crimson cavalry warpony
function buildPony(war: boolean, impactCueMs: number) {
  const { rock, rod, box, finish } = anatomy(war ? "pony-war" : "pony");
  const coat = war ? 0x3b2c26 : 0xa65f2e;
  const belly = war ? 0x56433a : 0xd4a472;
  const mane = war ? 0x1b1514 : 0xe8d7b2;
  const hoof = 0x221d1a;
  const saddle = war ? 0x7c1c24 : 0x5c3720;
  const steel = 0x9aa4b2;
  const trim = 0xd9a838;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.58, 0]);

  rock(body, coat, [0, 0.02, 0], [0.23, 0.24, 0.46], [0, 0, 0], true);
  rock(body, belly, [0, -0.1, 0.02], [0.19, 0.12, 0.37], [0, 0, 0], true);

  if (war) {
    // Crimson quilted barding + steel chest & flank plates + high-cantle war saddle
    box(body, saddle, [0, 0.04, 0.02], [0.5, 0.34, 0.68], [0, 0, 0], 0.04);
    rock(body, steel, [0, 0.04, 0.43], [0.2, 0.18, 0.1], [0, 0, 0], true);
    box(body, trim, [0, 0.24, -0.02], [0.32, 0.09, 0.3], [0, 0, 0], 0.02);
    for (const s of SIDES) {
      box(body, steel, [s * 0.255, 0.06, 0.02], [0.04, 0.2, 0.46], [0, 0, 0], 0.015);
    }
  } else {
    // Rustic leather saddle & forest-green saddle blanket
    box(body, 0x3b6340, [0, 0.16, -0.02], [0.48, 0.16, 0.32], [0, 0, 0], 0.03);
    box(body, saddle, [0, 0.24, -0.01], [0.3, 0.08, 0.26], [0, 0, 0], 0.025);
  }

  // Full flowing pony tail
  const tail = joint(body, "Tail", [0, 0.08, -0.44]);
  rod(tail, mane, [0, 0, 0], [0, -0.34, -0.12], 0.052, 0.026, 6);

  const neck = joint(body, "Neck", [0, 0.14, 0.34]);
  rod(neck, coat, [0, -0.02, -0.03], [0, 0.26, 0.16], 0.14, 0.105, 7);
  rod(neck, mane, [0, 0.04, -0.11], [0, 0.3, 0.07], 0.068, 0.052, 6); // shaggy pony mane
  if (war) rod(neck, steel, [0, 0.05, 0.09], [0, 0.24, 0.22], 0.09, 0.072, 6); // steel crinet

  const head = joint(neck, "Head", [0, 0.28, 0.18]);
  rock(head, coat, [0, 0.02, 0.03], [0.1, 0.11, 0.13], [0.25, 0, 0], true);
  rod(head, war ? coat : belly, [0, -0.02, 0.09], [0, -0.075, 0.25], 0.078, 0.052, 7);
  rock(head, mane, [0, 0.11, 0.08], [0.06, 0.045, 0.07], [0.3, 0, 0], true); // forelock
  if (war) {
    // Steel chamfron forehead armor + crimson plume
    rod(head, steel, [0, 0.07, 0.09], [0, -0.04, 0.25], 0.062, 0.04, 6);
    rod(head, saddle, [0, 0.13, 0.02], [0, 0.25, -0.05], 0.035, 0.015, 5);
  }
  for (const s of SIDES) {
    rod(head, coat, [s * 0.058, 0.1, -0.02], [s * 0.072, 0.2, 0.01], 0.026, 0.008, 5);
    rock(head, 0x1a1412, [s * 0.072, 0.03, 0.092], [0.018, 0.018, 0.016], [0, 0, 0], true);
  }

  const legs = [
    { s: -1, z: 0.29, rear: false, ph: 0 },
    { s: 1, z: 0.29, rear: false, ph: PI },
    { s: -1, z: -0.3, rear: true, ph: PI },
    { s: 1, z: -0.3, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.14, -0.05, d.z]);
    rod(leg, coat, [0, 0, 0], [0, -0.26, d.rear ? -0.03 : 0], 0.06, 0.044, 6);
    rod(leg, war ? steel : mane, [0, -0.26, d.rear ? -0.03 : 0], [0, -0.47, 0], 0.044, 0.038, 6);
    rod(leg, hoof, [0, -0.46, 0], [0, -0.52, 0.01], 0.042, 0.046, 6);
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

    body.position.set(0, 0.58 * (1 - 0.55 * fall) + (walk ? Math.abs(sin(u)) * 0.035 : 0), strike * 0.26 - load * 0.09 - flinch * 0.08);
    body.rotation.set(strike * 0.12 - load * 0.28 - flinch * 0.18 + fall * 0.14, 0, fall * 1.48);
    body.scale.set(1, 1 - 0.32 * fall, 1);
    neck.rotation.set(strike * 0.24 - load * 0.18 + (idle ? sin(u) * 0.06 : 0), 0, 0);
    head.rotation.set(strike * 0.15, idle ? sin(u * 0.5) * 0.12 : 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.24 : 0, 0);
    for (const l of legs) {
      const hoofStrike = attack && !l.rear ? -load * 0.65 + strike * 0.8 : 0;
      l.leg.rotation.set(walk ? sin(u + l.ph) * 0.45 : hoofStrike, 0, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. PORPOISE — Sleek slate-blue marine cetacean with pale belly, curved dorsal fin, pectoral flippers & horizontal flukes
function buildPorpoise(impactCueMs: number) {
  const { rock, rod, finish } = anatomy("porpoise");
  const back = 0x4b6378;
  const dark = 0x2b3c4d;
  const belly = 0xdce4eb;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.28, 0]);

  // Hydrodynamic torpedo torso
  rock(body, back, [0, 0.02, 0.06], [0.16, 0.155, 0.42], [0, 0, 0], true);
  rock(body, belly, [0, -0.055, 0.08], [0.135, 0.095, 0.36], [0, 0, 0], true);
  // Swept curved dorsal fin
  rod(body, dark, [0, 0.14, 0.04], [0, 0.32, -0.14], 0.068, 0.016, 5);

  // Rounded melon forehead + bottlenose rostrum
  const head = joint(body, "Head", [0, 0.01, 0.42]);
  rock(head, back, [0, 0.02, 0.04], [0.12, 0.115, 0.14], [0, 0, 0], true);
  rod(head, dark, [0, -0.025, 0.12], [0, -0.035, 0.28], 0.055, 0.026, 7);
  rock(head, belly, [0, -0.05, 0.1], [0.09, 0.05, 0.11], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, 0x121820, [s * 0.096, 0.005, 0.09], [0.018, 0.018, 0.016], [0, 0, 0], true);
  }

  // Paired pectoral flippers
  const fins = SIDES.map((s) => {
    const f = joint(body, s < 0 ? "FinR" : "FinL", [s * 0.14, -0.05, 0.2]);
    rod(f, dark, [0, 0, 0], [s * 0.22, -0.06, -0.12], 0.052, 0.014, 5);
    return { s, f };
  });

  // Articulated tail peduncle + wide horizontal flukes
  const tail0 = joint(body, "Tail0", [0, 0.0, -0.34]);
  rod(tail0, back, [0, 0, 0], [0, -0.01, -0.28], 0.1, 0.048, 7);
  const tail1 = joint(tail0, "Tail1", [0, -0.01, -0.28]);
  for (const s of SIDES) {
    rock(tail1, dark, [s * 0.14, 0, -0.06], [0.16, 0.018, 0.085], [0, s * -0.35, 0], true);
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

    const swim = idle ? sin(u) * 0.16 : walk ? sin(u * 2) * 0.36 : attack ? (strike - load) * 0.35 : 0;
    body.position.set(0, 0.28, strike * 0.34 - load * 0.1 - flinch * 0.08);
    body.rotation.set(swim * 0.35 + strike * 0.12 - load * 0.15 - flinch * 0.2 + fall * 0.1, 0, fall * 3.05);
    body.scale.set(1 + 0.08 * fall, 1 - 0.58 * fall, 1 + 0.08 * fall);
    tail0.rotation.set(-swim * 0.75, 0, 0);
    tail1.rotation.set(-swim * 0.9, 0, 0);
    for (const fl of fins) fl.f.rotation.set(0, 0, fl.s * swim * 0.35);
    const lift = idle ? (1 - cos(u)) * 0.04 : walk ? 0.12 + sin(u * 2) * 0.05 : attack ? strike * 0.06 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. RAT — Natural Tiny brown familiar rat (smooth tawny-brown fur, pink ears, slender pink tail — no dire spines!)
function buildRat(impactCueMs: number) {
  const { rock, rod, finish } = anatomy("rat");
  const fur = 0x7d624a;
  const belly = 0xbaa690;
  const pink = 0xd69696;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.15, 0]);

  rock(body, fur, [0, 0.01, -0.02], [0.11, 0.095, 0.19], [-0.08, 0, 0], true);
  rock(body, belly, [0, -0.04, 0], [0.09, 0.055, 0.16], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, -0.01, -0.19]);
  rod(tail, pink, [0, 0, 0], [0.02, -0.04, -0.22], 0.02, 0.012, 5);
  rod(tail, pink, [0.02, -0.04, -0.22], [-0.03, -0.06, -0.44], 0.012, 0.005, 5);

  const head = joint(body, "Head", [0, 0.02, 0.17]);
  rock(head, fur, [0, 0.01, 0.02], [0.068, 0.058, 0.078], [0, 0, 0], true);
  rod(head, fur, [0, 0.0, 0.05], [0, -0.015, 0.16], 0.042, 0.014, 6);
  rock(head, pink, [0, -0.014, 0.17], [0.016, 0.014, 0.014], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, pink, [s * 0.055, 0.068, -0.01], [0.032, 0.038, 0.012], [0, s * 0.3, s * 0.2], true);
    rock(head, 0x161212, [s * 0.038, 0.024, 0.076], [0.013, 0.013, 0.012], [0, 0, 0], true);
  }

  const legs = [
    { s: -1, z: 0.11, rear: false, ph: 0 },
    { s: 1, z: 0.11, rear: false, ph: PI },
    { s: -1, z: -0.11, rear: true, ph: PI },
    { s: 1, z: -0.11, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.08, -0.03, d.z]);
    rod(leg, fur, [0, 0, 0], [0, -0.09, 0], 0.028, 0.018, 5);
    rock(leg, pink, [0, -0.1, 0.03], [0.024, 0.014, 0.045], [0, 0, 0], true);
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

    body.position.set(0, 0.15 * (1 - 0.52 * fall), strike * 0.22 - load * 0.06 - flinch * 0.06);
    body.rotation.set(strike * 0.14 - load * 0.16 - flinch * 0.18 + fall * 0.12, 0, fall * 0.18);
    body.scale.set(1 + 0.1 * fall, 1 - 0.62 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.2 + (idle ? sin(u * 2) * 0.08 : 0), idle ? sin(u) * 0.16 : 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.32 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.55 : 0, 0, fall * l.s * 1.1);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. RAVEN — Glossy blue-black iridescent Tiny corvid with heavy straight black beak, ruffled throat & wedge tail
function buildRaven(impactCueMs: number) {
  const { rock, rod, lit, finish } = anatomy("raven");
  const black = 0x1c1e26;
  const sheen = 0x2c3652;
  const beak = 0x2d2c33;
  const eye = lit(0x88b4ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.3, 0]);

  rock(body, black, [0, 0.02, 0], [0.11, 0.105, 0.2], [-0.26, 0, 0], true);
  rock(body, sheen, [0, 0.06, 0.04], [0.095, 0.075, 0.14], [-0.26, 0, 0], true);

  // Wedge-shaped glossy black tail
  const tail = joint(body, "Tail", [0, -0.04, -0.18]);
  for (const fi of [-1, 0, 1]) {
    rod(tail, fi === 0 ? sheen : black, [fi * 0.025, 0, 0], [fi * 0.055, -0.04, -0.22 - (fi === 0 ? 0.04 : 0)], 0.024, 0.012, 5);
  }

  const head = joint(body, "Head", [0, 0.1, 0.16]);
  rock(head, black, [0, 0.03, 0.01], [0.075, 0.072, 0.088], [0, 0, 0], true);
  // Shaggy raven throat hackles
  rock(head, sheen, [0, -0.03, 0.02], [0.065, 0.048, 0.055], [0, 0, 0], true);
  // Heavy straight corvid beak (distinct from hooked raptor beaks!)
  rod(head, beak, [0, 0.028, 0.075], [0, 0.012, 0.21], 0.034, 0.01, 6);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.048, 0.044, 0.064], [0.014, 0.014, 0.012], [0, 0, 0], true);
  }

  const wings = SIDES.map((s) => {
    const inner = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.09, 0.05, 0.03]);
    rock(inner, black, [s * 0.17, 0.03, -0.03], [0.19, 0.026, 0.13], [0.08, 0, s * 0.14], true);
    const outer = joint(inner, s < 0 ? "WingTipR" : "WingTipL", [s * 0.32, 0.04, -0.03]);
    rock(outer, sheen, [s * 0.15, -0.01, -0.04], [0.17, 0.02, 0.1], [0.1, 0, s * -0.14], true);
    for (let f = 0; f < 3; f++) {
      rod(outer, black, [s * 0.22, -0.01, 0.02 - f * 0.04], [s * 0.34, 0.0 - f * 0.01, -0.01 - f * 0.06], 0.013, 0.005, 4);
    }
    // Overlapping secondaries and primaries remain attached to their own wing joint.
    for(let j=0;j<9;j++) {
      const u=j/8;
      const x=.342-.206*u*u;
      const z=.02-.269*u;
      rock(inner,j%2?sheen:black,[s*(.035+u*.28),.003+.025*u,-.091],[.033,.012,.119],[.06,-s*.19,0],true);
      const length=Math.hypot(x,z);
      rock(outer,j%2?black:sheen,[s*x*.5,-.009-.012*u,z*.5],
        [.026,.009,length*.53],[0,Math.atan2(s*x,z),0],true);
    }
    return { s, inner, outer };
  });

  const talons = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "TalonR" : "TalonL", [s * 0.05, -0.06, 0.01]);
    rod(leg, black, [0, 0, 0], [0, -0.15, 0.03], 0.02, 0.012, 5);
    for (const ci of [-1, 0, 1]) {
      rod(leg, beak, [ci * 0.016, -0.15, 0.03], [ci * 0.022, -0.17, 0.09], 0.007, 0.002, 4);
    }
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

    const flap = idle ? sin(u) * 0.3 : walk ? sin(u * 2) * 0.58 : attack ? (strike - load) * 0.52 : 0;
    body.position.set(0, 0.3, strike * 0.3 - load * 0.09 - flinch * 0.07);
    body.rotation.set((walk ? 0.18 : 0) + strike * 0.28 - load * 0.22 - flinch * 0.24 + fall * 0.14, 0, fall * 0.04);
    body.scale.set(1 + 0.08 * fall, 1 - 0.74 * fall, 1 + 0.08 * fall);
    head.rotation.set(strike * 0.22 + fall * 0.08, idle ? sin(u) * 0.22 : 0, 0);
    for (const w of wings) {
      w.inner.rotation.set(0, -fall * w.s * 0.65, w.s * (flap * (1 - fall)));
      w.outer.rotation.set(0, -fall * w.s * 0.55, w.s * ((flap * 0.45 - 0.12) * (1 - fall)));
    }
    for (const tl of talons) tl.leg.rotation.set(attack ? -0.88 * strike + 0.28 * load : fall * 1.1, 0, 0);
    const flightLift = idle ? (1 - cos(u)) * 0.04 : walk ? 0.17 + sin(u * 2) * 0.045 : attack ? strike * 0.08 : 0;
    groundRoot(root, flightLift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8 & 9. SNAKE VIPERS (Small olive diamond pit viper vs Tiny crimson-gold-black coral viper)
function buildViper(coral: boolean, impactCueMs: number) {
  const { rock, rod, lit, finish } = anatomy(coral ? "snake-tiny-viper" : "snake-small-viper");
  const base = coral ? 0xc22b26 : 0x566b38;
  const band = coral ? 0x1c181a : 0x2c361e;
  const accent = coral ? 0xf2c94c : 0xc4b57a;
  const eye = lit(coral ? 0xffd23f : 0xff9a24);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.08, 0]);

  // Coiled lower body resting cleanly on the ground
  const points: [number,number,number][] = [];
  const radii: number[] = [];
  for (let i=0; i<=14; i++) {
    const u=i/14;
    const angle=u*PI*1.7-.5;
    const radius=.2-.073*u;
    points.push([sin(angle)*radius,.04-.018*u,cos(angle)*radius-.08]);
    radii.push(.056-.042*u*u);
  }
  coil(body,points,radii,base,band,accent,coral);

  // Rising S-shaped striking neck
  const neck0 = joint(body, "Neck0", [-0.08, 0.06, 0.08]);
  rod(neck0, base, [0, 0, 0], [0.06, 0.17, -0.02], 0.052, 0.046, 7);
  rod(neck0, band, [0.02, 0.07, -0.01], [0.045, 0.12, -0.015], 0.05, 0.048, 7);

  const neck1 = joint(neck0, "Neck1", [0.06, 0.17, -0.02]);
  rod(neck1, coral ? accent : base, [0, 0, 0], [-0.04, 0.16, 0.1], 0.045, 0.038, 7);
  rod(neck1, band, [-0.015, 0.07, 0.045], [-0.03, 0.12, 0.08], 0.044, 0.04, 7);

  // Broad venomous triangular viper head + fangs + forked tongue
  const head = joint(neck1, "Head", [-0.04, 0.16, 0.1]);
  rock(head, coral ? band : base, [0, 0.01, 0.05], [0.088, 0.048, 0.095], [0, 0, 0], true);
  rod(head, base, [0, 0.01, 0.08], [0, 0.0, 0.18], 0.062, 0.026, 6);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.055, 0.028, 0.095], [0.018, 0.018, 0.016], [0, 0, 0], true);
    rod(head, 0xf7f2e4, [s * 0.024, -0.008, 0.155], [s * 0.024, -0.062, 0.165], 0.008, 0.002, 4); // venom fangs
  }
  const jaw = joint(head, "Jaw", [0, -0.02, 0.04]);
  rod(jaw, accent, [0, 0, 0], [0, -0.01, 0.12], 0.044, 0.02, 6);
  rod(jaw, 0xd92938, [0, 0.004, 0.09], [0, 0.004, 0.21], 0.007, 0.003, 4); // forked tongue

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

    body.position.set(0, 0.08, strike * 0.26 - load * 0.08 - flinch * 0.06);
    body.rotation.set(0, walk ? sin(u) * 0.26 : idle ? sin(u) * 0.08 : 0, 0);
    body.scale.set(1 + 0.12 * fall, 1 - 0.68 * fall, 1 + 0.12 * fall);
    neck0.rotation.set(strike * 0.42 - load * 0.32 - flinch * 0.25 + fall * 1.15, idle ? sin(u) * 0.18 : 0, 0);
    neck1.rotation.set(strike * 0.36 - load * 0.24 + fall * 0.35, idle ? cos(u) * 0.18 : 0, 0);
    head.rotation.set(-strike * 0.35 + load * 0.25, 0, 0);
    jaw.rotation.set(strike * 0.65 + load * 0.25, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. TOAD — Plump warty mossy-olive Diminutive toad with cream vocal sac, golden bulging eyes & leaping hind legs
function buildToad(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0x586b38;
  const wart = 0x3b4724;
  const belly = 0xd9cfa8;
  const eye = lit(0xffc938);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.16, 0]);

  // Plump squat pear-shaped body + dorsal warts
  rock(body, skin, [0, 0.02, -0.02], [0.19, 0.145, 0.22], [-0.28, 0, 0], true);
  rock(body, belly, [0, -0.045, 0.04], [0.16, 0.085, 0.17], [-0.22, 0, 0], true);
  for (const [wx, wy, wz] of [
    [-0.09, 0.13, -0.02],
    [0.08, 0.13, -0.06],
    [0.0, 0.15, -0.1],
    [-0.1, 0.09, -0.14],
    [0.11, 0.1, 0.02],
  ] as const) {
    rock(body, wart, [wx, wy, wz], [0.032, 0.024, 0.032], [0, 0, 0], true);
  }

  // Puffable vocal throat sac
  const throat = joint(body, "Throat", [0, -0.01, 0.18]);
  rock(throat, belly, [0, -0.015, 0.02], [0.11, 0.072, 0.085], [0, 0, 0], true);

  // Wide toad head + prominent golden eye domes + snapping pink tongue
  const head = joint(body, "Head", [0, 0.06, 0.14]);
  rock(head, skin, [0, 0.01, 0.04], [0.155, 0.085, 0.12], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, wart, [s * 0.085, 0.085, 0.06], [0.05, 0.048, 0.05], [0, 0, 0], true);
    rock(head, eye, [s * 0.092, 0.092, 0.09], [0.032, 0.032, 0.024], [0, 0, 0], true);
    rock(head, 0x161212, [s * 0.096, 0.092, 0.112], [0.022, 0.01, 0.008], [0, 0, 0], true);
  }
  const tongue = joint(head, "Tongue", [0, -0.015, 0.13]);
  rod(tongue, 0xd95f76, [0, 0, 0], [0, 0.01, 0.18], 0.022, 0.016, 6);

  // Short sturdy front legs + muscular folded leaping hind legs
  const legs = [
    { s: -1, rear: false, x: -0.14, y: -0.03, z: 0.12 },
    { s: 1, rear: false, x: 0.14, y: -0.03, z: 0.12 },
    { s: -1, rear: true, x: -0.16, y: -0.04, z: -0.12 },
    { s: 1, rear: true, x: 0.16, y: -0.04, z: -0.12 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.x, d.y, d.z]);
    if (d.rear) {
      rod(leg, skin, [0, 0, 0], [d.s * 0.08, 0.04, -0.09], 0.062, 0.048, 6);
      rod(leg, wart, [d.s * 0.08, 0.04, -0.09], [d.s * 0.06, -0.11, 0.02], 0.046, 0.03, 6);
      rock(leg, skin, [d.s * 0.08, -0.12, 0.07], [0.055, 0.018, 0.085], [0, d.s * -0.2, 0], true);
    } else {
      rod(leg, skin, [0, 0, 0], [d.s * 0.03, -0.12, 0.04], 0.038, 0.026, 5);
      rock(leg, wart, [d.s * 0.04, -0.13, 0.07], [0.042, 0.018, 0.055], [0, 0, 0], true);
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

    const hop = walk ? Math.max(0, sin(u)) * 0.14 : 0;
    body.position.set(0, 0.16 * (1 - 0.45 * fall), strike * 0.2 - load * 0.06 - flinch * 0.06);
    body.rotation.set(strike * 0.12 - load * 0.18 - flinch * 0.2 + (walk ? -hop * 1.4 : 0), 0, fall * 3.05);
    body.scale.set(1 + 0.12 * fall, 1 - 0.55 * fall, 1 + 0.12 * fall);
    const puff = idle ? 1 + (1 - cos(u * 2)) * 0.18 : 1;
    throat.scale.set(puff, puff, puff);
    // Tongue tucked inside during Idle/Walk, whips out during Attack!
    const tScale = attack ? 0.1 + strike * 1.35 : 0.05;
    tongue.scale.set(1, 1, tScale);
    for (const l of legs) {
      l.leg.rotation.set(dJump(l.rear, walk, hop, strike), 0, 0);
    }
    groundRoot(root, hop);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

function dJump(rear: boolean, walk: boolean, hop: number, strike: number) {
  if (rear) return walk ? hop * 4.5 : strike * 0.55;
  return walk ? -hop * 2.5 : -strike * 0.35;
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  monkey: buildMonkey,
  owl: buildOwl,
  pony: (cue) => buildPony(false, cue),
  "pony-war": (cue) => buildPony(true, cue),
  porpoise: buildPorpoise,
  rat: buildRat,
  raven: buildRaven,
  "snake-small-viper": (cue) => buildViper(false, cue),
  "snake-tiny-viper": (cue) => buildViper(true, cue),
  toad: buildToad,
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

  for (const token of BESTIARIO_LOTE35_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 430);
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
