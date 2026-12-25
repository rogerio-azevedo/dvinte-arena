import { anatomy } from "../wildshape/anatomy";
import { surface } from "../wildshape/surface";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE34_TOKENS } from "../../../lib/minis/bestiario-lote34";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote34/manifest.json");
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

// 1. BABOON — Agile olive-ochre quadrupedal monkey with shaggy mantle, dog-like muzzle & high-arched curved tail
function buildBaboon(impactCueMs: number) {
  const { rock, rod, lit, finish } = anatomy("baboon");
  const fur = 0x7d6b43;
  const mane = 0x9c8856;
  const belly = 0xb9a87c;
  const face = 0x2f2523;
  const muzzleAccent = 0x9e4b45;
  const dark = 0x3b3120;
  const eye = lit(0xe8a838);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Lithe deep chest + narrower waist + shaggy shoulder mantle
  rock(body, fur, [0, 0.05, 0.14], [0.16, 0.16, 0.22], [0.06, 0, 0], true);
  rock(body, mane, [0, 0.14, 0.16], [0.19, 0.14, 0.2], [-0.1, 0, 0], true);
  rock(body, fur, [0, 0.01, -0.14], [0.13, 0.13, 0.2], [-0.08, 0, 0], true);
  rock(body, belly, [0, -0.05, 0.02], [0.12, 0.09, 0.24], [0, 0, 0], true);
  rock(body, muzzleAccent, [0, 0.0, -0.32], [0.08, 0.07, 0.05], [0, 0, 0], true);

  // Iconic high-arched then drooping baboon tail
  const tail = joint(body, "Tail", [0, 0.06, -0.3]);
  rod(tail, fur, [0, 0, 0], [0, 0.22, -0.1], 0.028, 0.024, 6);
  rod(tail, fur, [0, 0.22, -0.1], [0, 0.12, -0.26], 0.024, 0.018, 6);
  rod(tail, dark, [0, 0.12, -0.26], [0, -0.08, -0.32], 0.018, 0.012, 5);

  const head = joint(body, "Head", [0, 0.16, 0.32]);
  rock(head, mane, [0, 0.04, 0.0], [0.125, 0.12, 0.12], [0, 0, 0], true);
  rock(head, mane, [0, 0.02, -0.02], [0.145, 0.095, 0.08], [0, 0, 0], true); // cheek ruffs
  // Dog-like elongated dark muzzle & prominent brow ridge
  rock(head, face, [0, 0.085, 0.1], [0.095, 0.032, 0.065], [0, 0, 0], true);
  rod(head, face, [0, 0.015, 0.06], [0, -0.025, 0.24], 0.068, 0.044, 7);
  rock(head, muzzleAccent, [0, 0.01, 0.17], [0.048, 0.035, 0.07], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.045, 0.055, 0.115], [0.017, 0.017, 0.015], [0, 0, 0], true);
    rock(head, face, [s * 0.11, 0.075, -0.01], [0.026, 0.035, 0.018], [0, 0, s * 0.2], true);
    rod(head, 0xf6ebd2, [s * 0.028, -0.025, 0.21], [s * 0.028, -0.078, 0.22], 0.011, 0.002, 4);
  }
  const jaw = joint(head, "Jaw", [0, -0.04, 0.06]);
  rod(jaw, face, [0, 0, 0], [0, -0.015, 0.16], 0.048, 0.03, 6);

  const legs = [
    { s: -1, z: 0.2, rear: false, ph: 0 },
    { s: 1, z: 0.2, rear: false, ph: PI },
    { s: -1, z: -0.22, rear: true, ph: PI },
    { s: 1, z: -0.22, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * (d.rear ? 0.11 : 0.14), -0.02, d.z]);
    const kneeY = d.rear ? -0.19 : -0.21;
    const kneeZ = d.rear ? 0.06 : -0.02;
    rod(leg, fur, [0, 0, 0], [0, kneeY, kneeZ], 0.052, 0.038, 6);
    rod(leg, dark, [0, kneeY, kneeZ], [0, -0.4, d.rear ? -0.02 : 0.04], 0.036, 0.028, 6);
    rock(leg, face, [0, -0.41, d.rear ? 0.02 : 0.08], [0.044, 0.026, 0.068], [0, 0, 0], true);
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
    const strike = attack ? bell(t, 0.24, 0.5, 0.86) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.44 * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.26 - load * 0.09 - flinch * 0.08);
    body.rotation.set(strike * 0.18 - load * 0.26 - flinch * 0.24 + fall * 0.2, 0, fall * 0.22);
    body.scale.set(1 + 0.1 * fall, 1 - 0.62 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.26 - load * 0.22 + (idle ? sin(u) * 0.08 : 0) + fall * 0.25, idle ? sin(u * 0.5) * 0.16 : 0, 0);
    jaw.rotation.set(strike * 0.58 + load * 0.24, 0, 0);
    tail.rotation.set(idle ? sin(u) * 0.12 : strike * 0.25 - fall * 0.65, idle || walk ? cos(u) * 0.2 : 0, 0);
    for (const l of legs) {
      const swing = walk ? sin(u + l.ph) * 0.52 : attack && !l.rear ? -load * 0.55 + strike * 0.42 : 0;
      l.leg.rotation.set(swing, 0, fall * l.s * 1.15);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. BADGER — Low-slung stocky burrowing mustelid, bold black/white head stripes, silver-gray coat, digging claws
function buildBadger(impactCueMs: number) {
  const { rock, rod, finish } = anatomy("badger");
  const coat = 0x7a7c82;
  const dark = 0x1e1d22;
  const white = 0xedf0f5;
  const claw = 0xd9cdb2;
  const nose = 0x161314;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.21, 0]);

  rock(body, coat, [0, 0.02, 0], [0.22, 0.17, 0.34], [0, 0, 0], true);
  rock(body, dark, [0, -0.06, 0.02], [0.19, 0.1, 0.29], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, -0.01, -0.32]);
  rod(tail, coat, [0, 0, 0], [0, -0.04, -0.14], 0.055, 0.028, 6);

  const head = joint(body, "Head", [0, 0.03, 0.3]);
  rock(head, white, [0, 0.02, 0.05], [0.12, 0.1, 0.13], [0, 0, 0], true);
  rod(head, white, [0, 0.01, 0.07], [0, -0.02, 0.23], 0.075, 0.038, 7);
  rock(head, nose, [0, -0.018, 0.24], [0.032, 0.026, 0.024], [0, 0, 0], true);
  // Iconic black facial mask stripes over the eyes & white-edged rounded ears
  for (const s of SIDES) {
    rod(head, dark, [s * 0.052, 0.045, 0.01], [s * 0.036, -0.005, 0.2], 0.038, 0.022, 6);
    rock(head, dark, [s * 0.088, 0.09, -0.01], [0.028, 0.032, 0.018], [0, 0, 0], true);
    rock(head, white, [s * 0.092, 0.105, -0.005], [0.02, 0.016, 0.014], [0, 0, 0], true);
    rock(head, 0x161214, [s * 0.062, 0.03, 0.12], [0.016, 0.016, 0.014], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.04, 0.06]);
  rod(jaw, dark, [0, 0, 0], [0, -0.01, 0.14], 0.05, 0.028, 6);

  const legs = [
    { s: -1, z: 0.19, rear: false, ph: 0 },
    { s: 1, z: 0.19, rear: false, ph: PI },
    { s: -1, z: -0.2, rear: true, ph: PI },
    { s: 1, z: -0.2, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.16, -0.04, d.z]);
    rod(leg, dark, [0, 0, 0], [0, -0.15, 0.02], 0.058, 0.046, 6);
    rock(leg, dark, [0, -0.16, 0.04], [0.055, 0.032, 0.072], [0, 0, 0], true);
    if (!d.rear) {
      for (const ci of [-1, 0, 1]) {
        rod(leg, claw, [ci * 0.022, -0.16, 0.09], [ci * 0.024, -0.17, 0.18], 0.011, 0.002, 4);
      }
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

    body.position.set(0, 0.21 * (1 - 0.55 * fall), strike * 0.22 - load * 0.07 - flinch * 0.07);
    body.rotation.set(strike * 0.14 - load * 0.18 - flinch * 0.2 + fall * 0.12, walk ? sin(u) * 0.08 : 0, fall * 0.18);
    body.scale.set(1 + 0.12 * fall, 1 - 0.58 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.18 + (idle ? sin(u) * 0.08 : 0), idle ? sin(u) * 0.14 : 0, 0);
    jaw.rotation.set(strike * 0.42, 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.22 : 0, 0);
    for (const l of legs) {
      const swing = walk ? sin(u + l.ph) * 0.46 : attack && !l.rear ? -load * 0.6 + strike * 0.65 : 0;
      l.leg.rotation.set(swing, 0, fall * l.s * 1.1);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. BAT — Diminutive flying mammal with wide scalloped leathery wings, oversized radar ears & swooping flight
function buildBat(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const fur = 0x3b2c26;
  const belly = 0x5c463b;
  const wingMem = 0x261c1d;
  const wingBone = 0x4b3832;
  const earPink = 0x7d4c4c;
  const eye = lit(0xffc966);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.28, 0]);

  rock(body, fur, [0, 0, 0], [0.095, 0.11, 0.14], [-0.25, 0, 0], true);
  rock(body, belly, [0, -0.02, 0.04], [0.075, 0.08, 0.1], [-0.25, 0, 0], true);
  // Tiny hanging hind feet + tail membrane
  for (const s of SIDES) {
    rod(body, wingBone, [s * 0.04, -0.06, -0.11], [s * 0.05, -0.12, -0.18], 0.012, 0.006, 5);
  }
  rock(body, wingMem, [0, -0.06, -0.15], [0.06, 0.012, 0.06], [0.2, 0, 0], true);

  const head = joint(body, "Head", [0, 0.06, 0.13]);
  rock(head, fur, [0, 0.02, 0.02], [0.072, 0.068, 0.078], [0, 0, 0], true);
  // Upturned leaf nose & tiny fangs
  rod(head, earPink, [0, 0.01, 0.08], [0, 0.055, 0.11], 0.022, 0.008, 5);
  for (const s of SIDES) {
    // Oversized radar ears
    rod(head, fur, [s * 0.045, 0.06, 0.0], [s * 0.085, 0.19, 0.02], 0.036, 0.01, 6);
    rod(head, earPink, [s * 0.044, 0.065, 0.014], [s * 0.078, 0.165, 0.03], 0.022, 0.006, 5);
    rock(head, eye, [s * 0.032, 0.03, 0.076], [0.013, 0.013, 0.012], [0, 0, 0], true);
    rod(head, 0xf7f0df, [s * 0.016, -0.015, 0.088], [s * 0.016, -0.042, 0.09], 0.006, 0.002, 4);
  }

  // Broad articulated leathery bat wings (inner arm + outer finger fan)
  const wings = SIDES.map((s) => {
    const inner = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.08, 0.04, 0.04]);
    rod(inner, wingBone, [0, 0, 0], [s * 0.24, 0.08, 0.05], 0.018, 0.013, 5);
    rock(inner, wingMem, [s * 0.13, 0.02, -0.05], [0.15, 0.016, 0.14], [0.1, 0, s * 0.22], true);
    const outer = joint(inner, s < 0 ? "WingTipR" : "WingTipL", [s * 0.24, 0.08, 0.05]);
    rod(outer, wingBone, [0, 0, 0], [s * 0.28, -0.02, -0.04], 0.013, 0.006, 5);
    rod(outer, wingBone, [0, 0, 0], [s * 0.22, -0.08, -0.14], 0.01, 0.005, 4);
    rod(outer, wingBone, [0, 0, 0], [s * 0.09, -0.1, -0.19], 0.009, 0.004, 4);
    rock(outer, wingMem, [s * 0.14, -0.04, -0.09], [0.16, 0.014, 0.13], [0.15, 0, s * -0.18], true);
    return { s, inner, outer };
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

    const flap = idle ? sin(u * 2) * 0.48 : walk ? sin(u * 2) * 0.72 : attack ? (strike - load) * 0.65 : 0;
    body.position.set(0, 0.28, strike * 0.28 - load * 0.09 - flinch * 0.08);
    body.rotation.set(-0.2 + (walk ? 0.22 : 0) + strike * 0.32 - load * 0.22 - flinch * 0.28 + fall * 0.35, 0, fall * 0.1);
    body.scale.set(1 + 0.08 * fall, 1 - 0.64 * fall, 1 + 0.08 * fall);
    head.rotation.set(strike * 0.22 + fall * 0.2, idle ? sin(u) * 0.12 : 0, 0);
    for (const w of wings) {
      w.inner.rotation.set(0, -fall * w.s * 0.68, w.s * (flap * (1 - fall)));
      w.outer.rotation.set(0, -fall * w.s * 0.55, w.s * ((flap * 0.55 - 0.18) * (1 - fall)));
    }
    const flightLift = idle ? (1 - cos(u * 2)) * 0.04 : walk ? 0.16 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, flightLift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. CAT — Lithe ginger-tabby feline with white paws/bib, pointed ears, upright S-curved tail & swift claw swipe
function buildCat(impactCueMs: number) {
  const { rock, rod, lit, finish } = anatomy("cat");
  const coat = 0xc9732e;
  const stripe = 0x7c3c14;
  const cream = 0xf4e8d4;
  const nose = 0xd97b84;
  const eye = lit(0x6bd94b);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.28, 0]);

  rock(body, coat, [0, 0.01, 0.06], [0.11, 0.11, 0.23], [0, 0, 0], true);
  rock(body, coat, [0, 0.02, -0.14], [0.105, 0.11, 0.16], [0, 0, 0], true);
  rock(body, cream, [0, -0.02, 0.16], [0.08, 0.08, 0.1], [0, 0, 0], true);
  // Tabby saddle stripes across the back
  for (let i = 0; i < 3; i++) {
    const z = 0.09 - i * 0.11;
    rock(body, stripe, [0, 0.085, z], [0.095, 0.036, 0.03], [0, 0, 0], true);
  }

  // Graceful upright S-curved cat tail
  const tail = joint(body, "Tail", [0, 0.07, -0.26]);
  rod(tail, coat, [0, 0, 0], [0, 0.16, -0.12], 0.026, 0.022, 6);
  rod(tail, stripe, [0, 0.16, -0.12], [0, 0.34, -0.09], 0.022, 0.018, 6);
  rod(tail, cream, [0, 0.34, -0.09], [0, 0.42, -0.15], 0.018, 0.013, 5);

  const head = joint(body, "Head", [0, 0.11, 0.26]);
  rock(head, coat, [0, 0.04, 0.01], [0.095, 0.088, 0.092], [0, 0, 0], true);
  rock(head, cream, [0, 0.005, 0.08], [0.052, 0.036, 0.04], [0, 0, 0], true);
  rock(head, nose, [0, 0.02, 0.115], [0.018, 0.014, 0.012], [0, 0, 0], true);
  rock(head, stripe, [0, 0.11, 0.01], [0.05, 0.018, 0.06], [0, 0, 0], true);
  for (const s of SIDES) {
    // Pointed triangular feline ears
    rod(head, coat, [s * 0.058, 0.095, 0.0], [s * 0.076, 0.195, 0.01], 0.034, 0.005, 5);
    rod(head, nose, [s * 0.056, 0.1, 0.014], [s * 0.07, 0.168, 0.022], 0.018, 0.003, 4);
    rock(head, eye, [s * 0.038, 0.048, 0.086], [0.019, 0.018, 0.012], [0, 0, 0], true);
  }

  const legs = [
    { s: -1, z: 0.17, rear: false, ph: 0 },
    { s: 1, z: 0.17, rear: false, ph: PI },
    { s: -1, z: -0.18, rear: true, ph: PI },
    { s: 1, z: -0.18, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.075, -0.02, d.z]);
    rod(leg, coat, [0, 0, 0], [0, -0.15, d.rear ? -0.02 : 0], 0.036, 0.026, 6);
    rod(leg, coat, [0, -0.15, d.rear ? -0.02 : 0], [0, -0.25, 0.01], 0.026, 0.022, 6);
    rock(leg, cream, [0, -0.26, 0.03], [0.03, 0.02, 0.042], [0, 0, 0], true);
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

    body.position.set(0, 0.28 * (1 - 0.5 * fall) + (walk ? Math.abs(sin(u)) * 0.025 : 0), strike * 0.24 - load * 0.08 - flinch * 0.07);
    body.rotation.set(strike * 0.15 - load * 0.22 - flinch * 0.2 + fall * 0.12, 0, fall * 1.46);
    body.scale.set(1, 1 - 0.32 * fall, 1);
    head.rotation.set(strike * 0.16 - load * 0.12 + (idle ? sin(u) * 0.06 : 0), idle ? sin(u * 0.5) * 0.18 : 0, 0);
    tail.rotation.set(idle ? sin(u) * 0.14 : 0, idle || walk ? cos(u) * 0.28 : 0, 0);
    for (const l of legs) {
      const swipe = attack && !l.rear && l.s > 0 ? -load * 0.55 + strike * 0.95 : 0;
      l.leg.rotation.set(walk ? sin(u + l.ph) * 0.48 : swipe, 0, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. DIRE RAT — Hunched oversized feral sewer rat with bristly dark fur, buck teeth, pink ears & long scaly tail
function buildDireRat(impactCueMs: number) {
  const { rock, rod, lit, finish } = anatomy("dire-rat");
  const fur = 0x4c4036;
  const bristle = 0x2f2620;
  const belly = 0x736355;
  const pink = 0xb57c7c;
  const teeth = 0xe8d58e;
  const eye = lit(0xff4230);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.24, 0]);

  // Hunched bulky rodent silhouette with bristly dorsal spines
  rock(body, fur, [0, 0.04, -0.02], [0.18, 0.17, 0.28], [-0.14, 0, 0], true);
  rock(body, belly, [0, -0.05, 0.0], [0.15, 0.09, 0.23], [0, 0, 0], true);
  for (let i = 0; i < 4; i++) {
    const z = 0.15 - i * 0.11;
    rod(body, bristle, [0, 0.17, z], [0, 0.25, z - 0.06], 0.032, 0.005, 5);
  }

  // Long thick segmented scaly pink-gray tail
  const tail = joint(body, "Tail", [0, -0.01, -0.26]);
  rod(tail, pink, [0, 0, 0], [0.02, -0.05, -0.24], 0.038, 0.025, 6);
  rod(tail, pink, [0.02, -0.05, -0.24], [-0.03, -0.08, -0.48], 0.025, 0.012, 6);
  rod(tail, 0x9c6565, [-0.03, -0.08, -0.48], [-0.06, -0.08, -0.64], 0.012, 0.005, 5);

  const head = joint(body, "Head", [0, 0.03, 0.25]);
  rock(head, fur, [0, 0.02, 0.03], [0.1, 0.085, 0.11], [0, 0, 0], true);
  rod(head, fur, [0, 0.01, 0.06], [0, -0.02, 0.24], 0.068, 0.022, 7);
  rock(head, pink, [0, -0.018, 0.255], [0.022, 0.018, 0.02], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, pink, [s * 0.075, 0.095, -0.02], [0.044, 0.052, 0.016], [0, s * 0.35, s * 0.25], true);
    rock(head, eye, [s * 0.052, 0.035, 0.105], [0.017, 0.017, 0.015], [0, 0, 0], true);
    // Prominent yellow buck incisors
    rod(head, teeth, [s * 0.014, -0.022, 0.2], [s * 0.014, -0.078, 0.22], 0.011, 0.004, 4);
  }
  const jaw = joint(head, "Jaw", [0, -0.035, 0.05]);
  rod(jaw, belly, [0, 0, 0], [0, -0.015, 0.14], 0.042, 0.018, 6);

  const legs = [
    { s: -1, z: 0.16, rear: false, ph: 0 },
    { s: 1, z: 0.16, rear: false, ph: PI },
    { s: -1, z: -0.17, rear: true, ph: PI },
    { s: 1, z: -0.17, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * (d.rear ? 0.14 : 0.11), -0.04, d.z]);
    rod(leg, fur, [0, 0, 0], [0, -0.15, d.rear ? -0.03 : 0.03], 0.046, 0.03, 6);
    rock(leg, pink, [0, -0.17, 0.05], [0.036, 0.022, 0.068], [0, 0, 0], true);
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

    body.position.set(0, 0.24 * (1 - 0.55 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.26 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.16 - load * 0.22 - flinch * 0.22 + fall * 0.12, 0, fall * 0.2);
    body.scale.set(1 + 0.12 * fall, 1 - 0.6 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.24 - load * 0.18 + (idle ? sin(u * 2) * 0.06 : 0), idle ? sin(u) * 0.12 : 0, 0);
    jaw.rotation.set(strike * 0.52, 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.3 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.52 : 0, 0, fall * l.s * 1.15);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. DOG — Alert russet-chestnut camp/hunting hound with dark saddle, floppy hound ears, leather collar & brass ring
function buildDog(impactCueMs: number) {
  const { rock, rod, finish } = anatomy("dog");
  const coat = 0xa95b2a;
  const saddle = 0x38271c;
  const cream = 0xe8d4b2;
  const collar = 0x6b1d1c;
  const brass = 0xd9a838;
  const nose = 0x1a1514;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.36, 0]);

  rock(body, coat, [0, 0.02, 0.05], [0.135, 0.14, 0.27], [0, 0, 0], true);
  rock(body, saddle, [0, 0.09, -0.02], [0.125, 0.08, 0.21], [0, 0, 0], true);
  rock(body, cream, [0, -0.03, 0.18], [0.095, 0.1, 0.12], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, 0.08, -0.23]);
  rod(tail, coat, [0, 0, 0], [0, 0.16, -0.15], 0.03, 0.02, 6);
  rod(tail, cream, [0, 0.16, -0.15], [0, 0.24, -0.12], 0.02, 0.012, 5);

  const neck = joint(body, "Neck", [0, 0.08, 0.22]);
  rod(neck, coat, [0, 0, -0.02], [0, 0.13, 0.08], 0.082, 0.068, 7);
  // Leather collar with brass tag
  rod(neck, collar, [0, 0.05, 0.02], [0, 0.085, 0.045], 0.086, 0.082, 8);
  rock(neck, brass, [0, 0.02, 0.11], [0.022, 0.026, 0.014], [0, 0, 0], true);

  const head = joint(neck, "Head", [0, 0.15, 0.09]);
  rock(head, coat, [0, 0.02, 0.02], [0.095, 0.09, 0.1], [0, 0, 0], true);
  rod(head, cream, [0, -0.005, 0.06], [0, -0.025, 0.22], 0.056, 0.036, 7);
  rock(head, nose, [0, -0.015, 0.23], [0.025, 0.022, 0.02], [0, 0, 0], true);
  for (const s of SIDES) {
    // Floppy hound ears drooping neatly beside cheeks
    rock(head, saddle, [s * 0.095, 0.02, -0.01], [0.03, 0.088, 0.055], [0.1, 0, s * 0.16], true);
    rock(head, 0x1d1612, [s * 0.046, 0.038, 0.092], [0.016, 0.016, 0.014], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.038, 0.06]);
  rod(jaw, cream, [0, 0, 0], [0, -0.012, 0.14], 0.042, 0.026, 6);

  const legs = [
    { s: -1, z: 0.19, rear: false, ph: 0 },
    { s: 1, z: 0.19, rear: false, ph: PI },
    { s: -1, z: -0.18, rear: true, ph: PI },
    { s: 1, z: -0.18, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.095, -0.02, d.z]);
    rod(leg, coat, [0, 0, 0], [0, -0.18, d.rear ? -0.02 : 0], 0.042, 0.03, 6);
    rod(leg, cream, [0, -0.18, d.rear ? -0.02 : 0], [0, -0.33, 0.01], 0.028, 0.024, 6);
    rock(leg, cream, [0, -0.34, 0.035], [0.034, 0.024, 0.048], [0, 0, 0], true);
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

    body.position.set(0, 0.36 * (1 - 0.52 * fall) + (walk ? Math.abs(sin(u)) * 0.035 : 0), strike * 0.26 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.16 - load * 0.2 - flinch * 0.2 + fall * 0.12, 0, fall * 1.46);
    body.scale.set(1, 1 - 0.32 * fall, 1);
    head.rotation.set(strike * 0.22 - load * 0.16 + (idle ? sin(u) * 0.06 : 0), idle ? sin(u * 0.5) * 0.14 : 0, 0);
    jaw.rotation.set(strike * 0.52, 0, 0);
    tail.rotation.set(0, idle ? sin(u * 2) * 0.35 : walk ? sin(u) * 0.24 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.5 : 0, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. DONKEY — Sturdy grey-taupe Medium equid with huge dark-tipped ears, shoulder cross-stripe, pale muzzle & pack halter
function buildDonkey(impactCueMs: number) {
  const { rock, rod, box, finish } = anatomy("donkey");
  const coat = 0x8d8983;
  const dark = 0x3b3733;
  const pale = 0xe3dacb;
  const hoof = 0x24201d;
  const leather = 0x6e4326;
  const canvas = 0xbaa37b;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.62, 0]);

  // Compact barrel torso + pale belly + iconic dark dorsal cross-stripe
  rock(body, coat, [0, 0.02, 0], [0.22, 0.23, 0.48], [0, 0, 0], true);
  rock(body, pale, [0, -0.1, 0.02], [0.18, 0.12, 0.38], [0, 0, 0], true);
  rod(body, dark, [0, 0.23, 0.22], [0, 0.22, -0.34], 0.032, 0.024, 5);
  rod(body, dark, [-0.21, 0.06, 0.18], [0.21, 0.06, 0.18], 0.026, 0.026, 5);
  // Small rustic pack blanket & side saddlebags (distinct from armored warhorses!)
  box(body, leather, [0, 0.15, -0.02], [0.46, 0.14, 0.28], [0, 0, 0], 0.03);
  for (const s of SIDES) {
    box(body, canvas, [s * 0.25, 0.04, -0.04], [0.09, 0.2, 0.24], [0, 0, s * 0.08], 0.025);
  }

  // Tufted donkey tail
  const tail = joint(body, "Tail", [0, 0.06, -0.45]);
  rod(tail, coat, [0, 0, 0], [0, -0.26, -0.08], 0.026, 0.016, 5);
  rock(tail, dark, [0, -0.32, -0.1], [0.04, 0.08, 0.04], [0, 0, 0], true);

  const neck = joint(body, "Neck", [0, 0.12, 0.36]);
  rod(neck, coat, [0, -0.02, -0.04], [0, 0.28, 0.16], 0.13, 0.1, 7);
  // Upright roached dark mane
  rod(neck, dark, [0, 0.06, -0.09], [0, 0.34, 0.08], 0.045, 0.038, 5);

  const head = joint(neck, "Head", [0, 0.31, 0.18]);
  rock(head, coat, [0, 0.02, 0.03], [0.105, 0.115, 0.14], [0.25, 0, 0], true);
  rod(head, pale, [0, -0.02, 0.1], [0, -0.08, 0.28], 0.082, 0.058, 7);
  // Rope halter around muzzle
  rod(head, leather, [0, -0.03, 0.16], [0, -0.05, 0.19], 0.082, 0.078, 8);
  for (const s of SIDES) {
    // Signature VERY LONG dark-tipped donkey ears!
    rod(head, coat, [s * 0.062, 0.1, -0.02], [s * 0.13, 0.36, -0.03], 0.036, 0.018, 6);
    rod(head, dark, [s * 0.115, 0.29, -0.03], [s * 0.142, 0.4, -0.03], 0.022, 0.008, 5);
    rock(head, 0x1e1916, [s * 0.075, 0.03, 0.095], [0.02, 0.02, 0.018], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.06, 0.08]);
  rod(jaw, pale, [0, 0, 0], [0, -0.03, 0.17], 0.052, 0.04, 6);

  const legs = [
    { s: -1, z: 0.3, rear: false, ph: 0 },
    { s: 1, z: 0.3, rear: false, ph: PI },
    { s: -1, z: -0.32, rear: true, ph: PI },
    { s: 1, z: -0.32, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.14, -0.06, d.z]);
    rod(leg, coat, [0, 0, 0], [0, -0.28, d.rear ? -0.03 : 0], 0.058, 0.042, 6);
    rod(leg, coat, [0, -0.28, d.rear ? -0.03 : 0], [0, -0.52, 0], 0.04, 0.034, 6);
    rod(leg, hoof, [0, -0.51, 0], [0, -0.57, 0.01], 0.04, 0.044, 6);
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

    body.position.set(0, 0.62 * (1 - 0.55 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.24 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.12 - load * 0.16 - flinch * 0.18 + fall * 0.12, 0, fall * 1.48);
    body.scale.set(1, 1 - 0.3 * fall, 1);
    neck.rotation.set(strike * 0.28 - load * 0.2 + (idle ? sin(u) * 0.06 : 0), 0, 0);
    head.rotation.set(strike * 0.18, idle ? sin(u * 0.5) * 0.12 : 0, 0);
    jaw.rotation.set(strike * 0.45, 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.24 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.42 : 0, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. EAGLE — Noble broad-winged Small raptor with white head & fan tail, dark espresso plumage & hooked golden beak/talons
function buildEagle(impactCueMs: number) {
  const root=new T.Group();
  root.name="Root";
  const {loft,oval,finish}=surface(root);
  const brown=0x583422, dark=0x291e1c, ivory=0xfff9e9, gold=0xffbb28;
  const body=joint(root,"Body",[0,.36,0]);
  loft("Body",brown,[[0,-.055,-.28,.046,.051],[0,-.025,-.18,.106,.095],
    [0,.003,-.065,.143,.137],[0,.025,.058,.156,.151],[0,.058,.15,.122,.124],
    [0,.088,.225,.075,.074]],20);
  const head=joint(body,"Head",[0,.13,.2]);
  loft("Head",ivory,[[0,-.043,-.135,.067,.061],[0,-.028,-.071,.112,.11],
    [0,.014,.002,.101,.097],[0,.028,.058,.081,.076],[0,.02,.108,.049,.046]],18);
  loft("Head",gold,[[0,.023,.075,.049,.034],[0,.018,.125,.043,.035],
    [0,.012,.163,.033,.032],[0,-.008,.188,.024,.018],[0,-.046,.19,.003,.003]],14);
  loft("Head",0xb97615,[[0,-.01,.084,.039,.017],[0,-.02,.128,.033,.012],[0,-.021,.175,.009,.003]]);
  const tail=joint(body,"Tail",[0,-.04,-.22]);
  for(let j=-5;j<=5;j++){
    loft("Tail",j%2?0xeee2cd:ivory,[[j*.009,.005,0,.019,.011],[j*.02,0,-.112,.028,.012],
      [j*.031,-.026,-.246+.001*j*j,.023,.006],[j*.032,-.03,-.27+.001*j*j,.006,.003]],8);
  }
  const wings=SIDES.map(s=>{
    const suffix=s<0?"R":"L";
    oval("Head",dark,[s*.065,.041,.077],[.021,.02,.019]);
    oval("Head",gold,[s*.074,.042,.084],[.014,.014,.015]);
    oval("Head",0x0e1015,[s*.081,.043,.091],[.009,.01,.009]);
    oval("Head",dark,[s*.031,.029,.142],[.006,.004,.01]);
    loft("Head",ivory,[[s*.026,.051,.111,.009,.008],[s*.075,.062,.081,.014,.013],[s*.098,.057,.026,.009,.007]]);
    for(let i=0;i<6;i++){
      const z=.046-i*.024;
      loft("Head",i%2?ivory:0xeaddc8,[[s*.075,.021,z,.022,.02],[s*.085,-.044,z-.024,.024,.023],
        [s*.091,-.101+.005*i,z-.071,.004,.004]],8);
    }
    const inner=joint(body,"Wing"+suffix,[s*.12,.07,.05]);
    const outer=joint(inner,"WingTip"+suffix,[s*.4,.06,-.02]);
    loft(inner.name,brown,[[0,0,0,.124,.063],[s*.12,.021,-.02,.151,.054],
      [s*.26,.044,-.015,.154,.045],[s*.4,.06,.012,.11,.031],[s*.438,.06,.009,.06,.02]]);
    loft(outer.name,brown,[[0,0,.026,.109,.032],[s*.09,0,.017,.112,.03],
      [s*.22,-.008,-.023,.096,.024],[s*.31,-.016,-.045,.041,.014]]);
    for(let i=0;i<11;i++){
      const u=i/10,x=.015+u*.38;
      loft(inner.name,i%2?0x473027:0x36251f,[[s*x,x*.152,-.03,.032,.017],
        [s*(x+.016),x*.156,-.16,.04,.015],[s*(x+.034),x*.16-.018,-.292+.042*u,.034,.01],
        [s*(x+.04),x*.16-.023,-.317+.043*u,.007,.003]],8);
      loft(inner.name,i%2?0x704a33:0x603b28,[[s*x,x*.15+.04,.062,.029,.018],
        [s*(x+.008),x*.15+.043,-.062,.035,.018],[s*(x+.033),x*.15+.007,-.205,.003,.003]],8);
    }
    for(let i=0;i<10;i++){
      const u=i/9,x=.44-.34*u*u,z=.04-.35*u;
      loft(outer.name,i%2?dark:0x382823,[[s*.022,0,.063-u*.13,.028,.014],
        [s*x*.58,-.006,z*.54,.043,.016],[s*x*.91,-.009,z*.91,.029,.009],
        [s*x,.015-u*.04,z,.004,.003]],10);
    }
    return {inner,outer,s};
  });
  const talons=SIDES.map(s=>{
    const leg=joint(body,s<0?"TalonR":"TalonL",[s*.075,-.08,.02]);
    loft(leg.name,brown,[[0,0,0,.058,.065],[0,-.052,-.01,.053,.062],[0,-.125,-.019,.026,.035]]);
    loft(leg.name,gold,[[0,-.109,-.019,.024,.023],[0,-.154,-.009,.018,.019],[0,-.211,.042,.021,.027]]);
    for(const j of [-1,0,1]){
      loft(leg.name,gold,[[0,-.204,.037,.016,.014],[j*.023,-.212,.072,.014,.013],[j*.036,-.223,.095,.011,.011]],8);
      loft(leg.name,0x221715,[[j*.036,-.223,.095,.011,.011],[j*.041,-.236,.111,.008,.008],[j*.04,-.259,.104,.002,.002]],8);
    }
    return {s,leg};
  });
  finish();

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

    const flap = idle ? sin(u) * 0.28 : walk ? sin(u * 2) * 0.56 : attack ? (strike - load) * 0.55 : 0;
    body.position.set(0, 0.36, strike * 0.32 - load * 0.1 - flinch * 0.08);
    body.rotation.set((walk ? 0.18 : 0) + strike * 0.28 - load * 0.24 - flinch * 0.26 + fall * 0.32, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.62 * fall, 1 + 0.08 * fall);
    head.rotation.set(strike * 0.22 - load * 0.15 + fall * 0.18, idle ? sin(u) * 0.16 : 0, 0);
    tail.rotation.set(strike * 0.24 + (idle ? sin(u) * 0.08 : 0), 0, 0);
    for (const w of wings) {
      w.inner.rotation.set(0, -fall * w.s * 0.62, w.s * (flap * (1 - fall)));
      w.outer.rotation.set(0, -fall * w.s * 0.55, w.s * ((flap * 0.45 - 0.12 + (idle || walk ? .12 * cos(walk ? 2*u : u) : 0)) * (1 - fall)));
    }
    for (const tl of talons) {
      tl.leg.rotation.set(attack ? -0.95 * strike + 0.35 * load : walk ? 0.3 : fall * 1.15, 0, 0);
    }
    const flightLift = idle ? (1 - cos(u)) * 0.045 : walk ? 0.18 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, flightLift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. HAWK — Sleek Tiny falcon/hawk raptor with slate-blue swept pointed wings, barred cream-russet breast & diving stoop
function buildHawk(impactCueMs: number) {
  const { rock, rod, lit, finish } = anatomy("hawk");
  const slate = 0x4b5869;
  const darkSlate = 0x262f3b;
  const breast = 0xe8d9c0;
  const bar = 0x9c5533;
  const beak = 0xe5b22e;
  const eye = lit(0xffb830);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.3, 0]);

  rock(body, slate, [0, 0.02, 0], [0.105, 0.105, 0.19], [-0.32, 0, 0], true);
  rock(body, breast, [0, -0.01, 0.05], [0.092, 0.095, 0.14], [-0.32, 0, 0], true);
  // Barred russet breast flecks
  for (let i = 0; i < 3; i++) {
    rock(body, bar, [0, 0.02 - i * 0.04, 0.13 - i * 0.02], [0.078, 0.015, 0.025], [0, 0, 0], true);
  }

  // Long sleek barred falcon tail
  const tail = joint(body, "Tail", [0, -0.04, -0.17]);
  rod(tail, slate, [0, 0, 0], [0, -0.05, -0.24], 0.036, 0.024, 6);
  rock(tail, darkSlate, [0, -0.04, -0.18], [0.045, 0.015, 0.05], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.1, 0.15]);
  rock(head, darkSlate, [0, 0.03, 0.01], [0.072, 0.068, 0.08], [0, 0, 0], true);
  rock(head, breast, [0, 0.005, 0.03], [0.068, 0.038, 0.055], [0, 0, 0], true);
  rod(head, beak, [0, 0.02, 0.075], [0, -0.02, 0.16], 0.028, 0.006, 5);
  for (const s of SIDES) {
    rock(head, darkSlate, [s * 0.05, -0.01, 0.055], [0.018, 0.038, 0.02], [0, 0, 0], true); // falcon malar stripe
    rock(head, eye, [s * 0.044, 0.04, 0.062], [0.015, 0.014, 0.013], [0, 0, 0], true);
  }

  // Swept pointed falcate wings (distinctly sharper & swept back compared to Eagle!)
  const wings = SIDES.map((s) => {
    const inner = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.085, 0.05, 0.04]);
    rock(inner, slate, [s * 0.16, 0.03, -0.05], [0.18, 0.026, 0.11], [0.08, s * -0.28, s * 0.14], true);
    const outer = joint(inner, s < 0 ? "WingTipR" : "WingTipL", [s * 0.3, 0.04, -0.09]);
    rod(outer, darkSlate, [0, 0, 0], [s * 0.34, -0.02, -0.18], 0.052, 0.008, 5);
    // Overlapping secondaries and primaries remain attached to their own wing joint.
    for(let j=0;j<9;j++) {
      const u=j/8;
      const x=.325-.195*u;
      const z=-.155-.118*u;
      rock(inner,j%2?slate:darkSlate,[s*(.035+u*.28),.003+.025*u,-.091],[.033,.012,.119],[.06,-s*.19,0],true);
      const length=Math.hypot(x,z);
      rock(outer,j%2?darkSlate:slate,[s*x*.5,-.009-.012*u,z*.5],
        [.026,.009,length*.53],[0,Math.atan2(s*x,z),0],true);
    }
    return { s, inner, outer };
  });

  const talons = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "TalonR" : "TalonL", [s * 0.055, -0.06, 0.01]);
    rod(leg, breast, [0, 0, 0], [0, -0.08, 0.01], 0.03, 0.018, 5);
    rod(leg, beak, [0, -0.08, 0.01], [0, -0.16, 0.03], 0.016, 0.012, 5);
    for (const ci of [-1, 0, 1]) {
      rod(leg, 0x1e1a18, [ci * 0.016, -0.16, 0.03], [ci * 0.024, -0.18, 0.095], 0.008, 0.002, 4);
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

    const flap = idle ? sin(u * 2) * 0.34 : walk ? sin(u * 2) * 0.64 : attack ? (strike - load) * 0.52 : 0;
    body.position.set(0, 0.3, strike * 0.3 - load * 0.09 - flinch * 0.08);
    body.rotation.set((walk ? 0.22 : 0) + strike * 0.34 - load * 0.22 - flinch * 0.26 + fall * 0.35, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.64 * fall, 1 + 0.08 * fall);
    head.rotation.set(strike * 0.2 + fall * 0.18, idle ? sin(u) * 0.14 : 0, 0);
    for (const w of wings) {
      w.inner.rotation.set(0, -fall * w.s * 0.65, w.s * (flap * (1 - fall)));
      w.outer.rotation.set(0, -fall * w.s * 0.55, w.s * ((flap * 0.45 - 0.15) * (1 - fall)));
    }
    for (const tl of talons) tl.leg.rotation.set(attack ? -0.95 * strike + 0.3 * load : walk ? 0.32 : fall * 1.15, 0, 0);
    const flightLift = idle ? (1 - cos(u * 2)) * 0.04 : walk ? 0.17 + sin(u * 2) * 0.045 : attack ? strike * 0.08 : 0;
    groundRoot(root, flightLift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. LIZARD — Agile Tiny emerald-and-amber banded forest lizard with splayed reptilian limbs, dorsal crest & sinuous tail
function buildLizard(impactCueMs: number) {
  const { rock, rod, lit, finish } = anatomy("lizard");
  const scale = 0x3b8c47;
  const band = 0x8e6b29;
  const belly = 0xb9cc7a;
  const crest = 0x265c30;
  const eye = lit(0xffc938);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.13, 0]);

  rock(body, scale, [0, 0.01, 0], [0.1, 0.075, 0.24], [0, 0, 0], true);
  rock(body, belly, [0, -0.03, 0], [0.085, 0.045, 0.2], [0, 0, 0], true);
  // Subtle bronze bands & dorsal ridge crest
  for (let i = 0; i < 4; i++) {
    const z = 0.14 - i * 0.095;
    rock(body, band, [0, 0.055, z], [0.082, 0.022, 0.028], [0, 0, 0], true);
    rod(body, crest, [0, 0.072, z], [0, 0.115, z - 0.02], 0.015, 0.003, 4);
  }

  // Long tapering sinuous tail (2 articulated segments)
  const tail0 = joint(body, "Tail0", [0, 0.0, -0.22]);
  rod(tail0, scale, [0, 0, 0], [0.04, -0.01, -0.22], 0.046, 0.028, 6);
  const tail1 = joint(tail0, "Tail1", [0.04, -0.01, -0.22]);
  rod(tail1, band, [0, 0, 0], [-0.05, -0.02, -0.24], 0.028, 0.008, 5);

  const head = joint(body, "Head", [0, 0.03, 0.22]);
  rock(head, scale, [0, 0.01, 0.04], [0.078, 0.056, 0.095], [0, 0, 0], true);
  rod(head, scale, [0, 0.0, 0.07], [0, -0.01, 0.18], 0.055, 0.026, 6);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.05, 0.036, 0.07], [0.02, 0.02, 0.018], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.02, 0.05]);
  rod(jaw, belly, [0, 0, 0], [0, -0.008, 0.12], 0.038, 0.018, 5);
  rod(jaw, 0xd43b45, [0, 0.004, 0.08], [0, 0.002, 0.18], 0.008, 0.004, 4); // darting tongue

  // Splayed reptilian legs
  const legs = [
    { s: -1, z: 0.14, rear: false, ph: 0 },
    { s: 1, z: 0.14, rear: false, ph: PI },
    { s: -1, z: -0.14, rear: true, ph: PI },
    { s: 1, z: -0.14, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.085, -0.01, d.z]);
    rod(leg, scale, [0, 0, 0], [d.s * 0.11, -0.03, 0.02], 0.028, 0.022, 5);
    rod(leg, scale, [d.s * 0.11, -0.03, 0.02], [d.s * 0.12, -0.11, 0.05], 0.022, 0.015, 5);
    rock(leg, band, [d.s * 0.12, -0.115, 0.075], [0.035, 0.014, 0.044], [0, 0, 0], true);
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

    body.position.set(0, 0.13 * (1 - 0.38 * fall), strike * 0.24 - load * 0.07 - flinch * 0.06);
    body.rotation.set(strike * 0.1 - load * 0.14 - flinch * 0.16, walk ? sin(u) * 0.18 : 0, fall * 3.05);
    body.scale.set(1, 1 - 0.42 * fall, 1);
    head.rotation.set(strike * 0.16 + (idle ? sin(u) * 0.06 : 0), idle ? sin(u) * 0.16 : walk ? -sin(u) * 0.18 : 0, 0);
    jaw.rotation.set(strike * 0.55, 0, 0);
    tail0.rotation.set(0, (idle ? sin(u) * 0.22 : walk ? sin(u) * 0.42 : 0), 0);
    tail1.rotation.set(0, (idle ? cos(u) * 0.28 : walk ? cos(u) * 0.5 : 0), 0);
    for (const l of legs) l.leg.rotation.set(0, walk ? sin(u + l.ph) * 0.45 : 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  baboon: buildBaboon,
  badger: buildBadger,
  bat: buildBat,
  cat: buildCat,
  "dire-rat": buildDireRat,
  dog: buildDog,
  donkey: buildDonkey,
  eagle: buildEagle,
  hawk: buildHawk,
  lizard: buildLizard,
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

  for (const token of BESTIARIO_LOTE34_TOKENS) {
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
