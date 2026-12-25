import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildNightmare } from "./nightmare";
import { BESTIARIO_LOTE32_TOKENS } from "../../../lib/minis/bestiario-lote32";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote32/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.1,
    Walk: 0.98,
    Attack: Number(Math.max(0.82, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
}

// 1. MERCANE — Tall slender sapphire-blue planar merchant giant in regal purple-gold robes with masterwork falchion
function buildMercane(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.48;
  const skin = 0x3869b5;
  const robe = 0x4b226b;
  const gold = 0xe6b83c;
  const blade = 0xe2eef8;
  const eye = lit(0xffffff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.5 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.08 * sc, 0, 0]);
    rod(leg, robe, [0, 0, 0], [0, -0.48 * sc, 0], 0.056 * sc, 0.046 * sc, 6);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, robe, [0, -0.36 * sc, 0], [0, 0.42 * sc, 0], 0.22 * sc, 0.145 * sc, 8);
  rock(torso, gold, [0, 0.08 * sc, 0], [0.17 * sc, 0.045 * sc, 0.15 * sc], [0, 0, 0], true);
  rock(torso, gold, [0, 0.4 * sc, 0], [0.2 * sc, 0.06 * sc, 0.15 * sc], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.46 * sc, 0.01 * sc]);
  rod(head, skin, [0, -0.02 * sc, 0], [0, 0.06 * sc, 0], 0.045 * sc, 0.042 * sc, 6);
  rock(head, skin, [0, 0.14 * sc, 0.01 * sc], [0.092 * sc, 0.125 * sc, 0.095 * sc], [0, 0, 0], true);
  for (const s of SIDES) rock(head, eye, [s * 0.038 * sc, 0.15 * sc, 0.092 * sc], [0.022 * sc, 0.016 * sc, 0.012 * sc], [0, 0, 0], true);

  const armR = joint(torso, "ArmR", [-0.18 * sc, 0.36 * sc, 0]);
  rod(armR, robe, [0, 0, 0], [-0.04 * sc, -0.22 * sc, 0.08 * sc], 0.05 * sc, 0.04 * sc, 6);
  const foreR = joint(armR, "ForeR", [-0.04 * sc, -0.22 * sc, 0.08 * sc]);
  rod(foreR, skin, [0, 0, 0], [0.02 * sc, -0.06 * sc, 0.16 * sc], 0.036 * sc, 0.03 * sc, 6);
  // Masterwork curved broad falchion!
  rod(foreR, gold, [0.02 * sc, -0.06 * sc, 0.12 * sc], [0.02 * sc, -0.06 * sc, 0.24 * sc], 0.022 * sc, 0.022 * sc, 5);
  rock(foreR, blade, [0.02 * sc, -0.02 * sc, 0.56 * sc], [0.022 * sc, 0.065 * sc, 0.36 * sc], [-0.12, 0, 0], true);

  const armL = joint(torso, "ArmL", [0.18 * sc, 0.36 * sc, 0]);
  rod(armL, robe, [0, 0, 0], [0.05 * sc, -0.24 * sc, 0.08 * sc], 0.05 * sc, 0.04 * sc, 6);
  rock(armL, gold, [0.07 * sc, -0.26 * sc, 0.14 * sc], [0.05 * sc, 0.065 * sc, 0.05 * sc], [0, 0, 0], true);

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

    body.position.set(0, bodyY * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 * sc : 0), strike * 0.28 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(fall * 1.44, 0, fall * 0.16);
    torso.rotation.set(strike * 0.26 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.26 + strike * 0.26, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.36 : 0, 0, 0);
    armR.rotation.set(load * 0.7 - strike * 0.65 + (walk ? -sin(u) * 0.3 : 0) - fall * 1.45, -strike * 0.18, -0.06 - fall * 0.35);
    foreR.rotation.set(-0.2 + load * 0.25 - strike * 0.16, 0, 0);
    armL.rotation.set((idle ? cos(u) * 0.1 : 0) - strike * 0.25, 0, 0.14 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2 & 10. NESSIAN WARHOUND + SHADOW MASTIFF — Armored infernal warhound vs shadowy Plane-of-Shadow hound!
function buildPlanarHound(impactCueMs: number, variant: "nessian" | "shadow") {
  const { rock, rod, lit, finish } = sculpt();
  const isNessian = variant === "nessian";
  const sc = isNessian ? 1.42 : 0.96;
  const fur = isNessian ? 0x521d18 : 0x1a1726;
  const armor = isNessian ? 0x2c2e38 : 0x2e2347;
  const accent = lit(isNessian ? 0xff621a : 0xb36bff);
  const eye = lit(isNessian ? 0xffe44d : 0xd9b3ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.42 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, fur, [0, 0.1 * sc, 0], [0.22 * sc, 0.21 * sc, 0.48 * sc], [0, 0, 0], true);
  if (isNessian) {
    // Spiked dark-iron infernal barding & magma collar!
    rock(body, armor, [0, 0.18 * sc, 0.04 * sc], [0.25 * sc, 0.14 * sc, 0.4 * sc], [0, 0, 0], true);
    rock(body, accent, [0, 0.18 * sc, 0.34 * sc], [0.18 * sc, 0.14 * sc, 0.1 * sc], [0, 0, 0], true);
    for (const dz of [-0.14, 0.06, 0.24]) rod(body, 0xc7bfb0, [0, 0.3 * sc, dz * sc], [0, 0.44 * sc, (dz - 0.06) * sc], 0.03 * sc, 0.008 * sc, 4);
  } else {
    // Trailing shadowy violet-black wisps along spine!
    for (const dz of [-0.22, 0.0, 0.22]) rock(body, armor, [0, 0.28 * sc, dz * sc], [0.12 * sc, 0.12 * sc, 0.16 * sc], [0.3, 0, 0], true);
  }

  const head = joint(body, "Head", [0, 0.18 * sc, 0.44 * sc]);
  rock(head, fur, [0, 0.06 * sc, 0.12 * sc], [0.16 * sc, 0.14 * sc, 0.18 * sc], [0, 0, 0], true);
  rock(head, armor, [0, 0.02 * sc, 0.28 * sc], [0.1 * sc, 0.08 * sc, 0.12 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, fur, [s * 0.1 * sc, 0.16 * sc, 0.08 * sc], [s * 0.14 * sc, 0.28 * sc, 0.04 * sc], 0.035 * sc, 0.008 * sc, 4);
    rock(head, eye, [s * 0.08 * sc, 0.11 * sc, 0.24 * sc], [0.034 * sc, 0.024 * sc, 0.024 * sc], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.02 * sc, 0.16 * sc]);
  rock(jaw, accent, [0, -0.04 * sc, 0.14 * sc], [0.1 * sc, 0.05 * sc, 0.14 * sc], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, 0.12 * sc, -0.44 * sc]);
  rod(tail, isNessian ? accent : armor, [0, 0, 0], [0, 0.08 * sc, -0.44 * sc], 0.055 * sc, 0.02 * sc, 5);

  const legs = [
    { name: "FR", x: -0.17 * sc, z: 0.3 * sc, s: -1, ph: 0 },
    { name: "FL", x: 0.17 * sc, z: 0.3 * sc, s: 1, ph: PI },
    { name: "BR", x: -0.17 * sc, z: -0.32 * sc, s: -1, ph: PI },
    { name: "BL", x: 0.17 * sc, z: -0.32 * sc, s: 1, ph: 0 },
  ].map((d) => {
    const leg = joint(body, `Leg_${d.name}`, [d.x, 0, d.z]);
    rod(leg, fur, [0, 0, 0], [0, -0.4 * sc, 0.02 * sc], 0.075 * sc, 0.052 * sc, 6);
    rock(leg, armor, [0, -0.4 * sc, 0.08 * sc], [0.072 * sc, 0.04 * sc, 0.11 * sc], [0, 0, 0], true);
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

    body.position.set(0, bodyY * (1 - 0.62 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.3 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(strike * 0.16 - load * 0.18 - flinch * 0.22 + fall * 0.14, 0, fall * 0.16);
    body.scale.set(1 + 0.14 * fall, 1 - 0.6 * fall, 1 + 0.14 * fall);
    head.rotation.set(strike * 0.22 - load * 0.18, idle ? sin(u) * 0.1 : 0, 0);
    jaw.rotation.set(0.16 + (idle ? sin(u * 2) * 0.08 : 0) + load * 0.5 + strike * 0.65, 0, 0);
    tail.rotation.set(idle ? sin(u) * 0.16 : 0, idle || walk ? cos(u) * 0.24 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.45 : 0, 0, l.s * fall * 0.72);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. NIGHT HAG — Sinister dark-indigo planar crone with curved pale horns, glowing heartstone & razor claws
function buildNightHag(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0x2c2b4a;
  const cloak = 0x1a1526;
  const hair = 0x12121a;
  const horn = 0xc9c2b2;
  const eye = lit(0xff3859);
  const heartstone = lit(0xb84aff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.085, 0, 0]);
    rod(leg, cloak, [0, 0, 0], [0, -0.42, 0], 0.056, 0.044, 6);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, cloak, [0, -0.32, 0], [0, 0.34, 0.05], 0.22, 0.14, 8);
  rock(torso, skin, [0, 0.32, 0.04], [0.16, 0.1, 0.14], [0.18, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.37, 0.08]);
  rock(head, skin, [0, 0.1, 0.02], [0.095, 0.11, 0.105], [0, 0, 0], true);
  rock(head, hair, [0, 0.12, -0.04], [0.12, 0.13, 0.11], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.04, 0.115, 0.1], [0.024, 0.018, 0.014], [0, 0, 0], true);
    rod(head, horn, [s * 0.06, 0.18, 0.01], [s * 0.15, 0.31, -0.05], 0.026, 0.006, 5);
  }

  const armR = joint(torso, "ArmR", [-0.17, 0.3, 0.05]);
  rod(armR, skin, [0, 0, 0], [-0.04, -0.18, 0.12], 0.042, 0.032, 6);
  for (const ci of [-1, 0, 1]) rod(armR, horn, [-0.04 + ci * 0.02, -0.18, 0.12], [-0.04 + ci * 0.024, -0.2, 0.28], 0.012, 0.004, 4);

  const armL = joint(torso, "ArmL", [0.17, 0.3, 0.05]);
  rod(armL, skin, [0, 0, 0], [0.05, -0.18, 0.12], 0.042, 0.032, 6);
  // Glowing planar soul-heartstone!
  rock(armL, heartstone, [0.06, -0.19, 0.18], [0.055, 0.065, 0.045], [0.3, 0.3, 0], true);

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

    body.position.set(0, 0.44 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.28 - load * 0.08 - flinch * 0.08);
    body.rotation.set(0.12 + fall * 1.38, 0, fall * 0.16);
    torso.rotation.set(strike * 0.34 - load * 0.18 - flinch * 0.22, idle ? sin(u) * 0.08 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.36 : 0, 0, 0);
    armR.rotation.set(load * 0.65 - strike * 0.95 - fall * 1.2, -strike * 0.2, -0.06);
    armL.rotation.set((idle ? cos(u) * 0.12 : 0) - strike * 0.3, 0, 0.14 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. QUASIT — Tiny warty emerald-green horned abyssal demon familiar with tattered bat wings & venomous claws!
function buildQuasit(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.62;
  const skin = 0x3b7a42;
  const skinDark = 0x224a28;
  const wing = 0x1e3824;
  const horn = 0x2b2422;
  const eye = lit(0xffe042);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.38 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, skin, [0, 0, 0], [0, 0.28 * sc, 0.04 * sc], 0.11 * sc, 0.13 * sc, 7);

  const head = joint(torso, "Head", [0, 0.32 * sc, 0.06 * sc]);
  rock(head, skin, [0, 0.09 * sc, 0.02 * sc], [0.11 * sc, 0.105 * sc, 0.115 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.048 * sc, 0.11 * sc, 0.115 * sc], [0.026 * sc, 0.02 * sc, 0.015 * sc], [0, 0, 0], true);
    rod(head, horn, [s * 0.06 * sc, 0.17 * sc, 0.02 * sc], [s * 0.16 * sc, 0.33 * sc, -0.05 * sc], 0.028 * sc, 0.006 * sc, 5);
    rod(head, skinDark, [s * 0.1 * sc, 0.1 * sc, 0], [s * 0.24 * sc, 0.15 * sc, -0.04 * sc], 0.032 * sc, 0.008 * sc, 4);
  }

  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.1 * sc, 0.24 * sc, -0.08 * sc]);
    rod(w, skinDark, [0, 0, 0], [s * 0.36 * sc, 0.24 * sc, -0.06 * sc], 0.022 * sc, 0.012 * sc, 5);
    rock(w, wing, [s * 0.28 * sc, 0.08 * sc, -0.08 * sc], [0.24 * sc, 0.15 * sc, 0.02 * sc], [0, 0, s * 0.2], true);
    return { s, w };
  });

  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.1 * sc]);
  rod(tail, skinDark, [0, 0, 0], [0, -0.06 * sc, -0.34 * sc], 0.032 * sc, 0.014 * sc, 5);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.085 * sc, 0, 0]);
    rod(leg, skinDark, [0, 0, 0], [0, -0.34 * sc, 0], 0.045 * sc, 0.032 * sc, 5);
    return { s, leg };
  });

  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.14 * sc, 0.24 * sc, 0.04 * sc]);
    rod(arm, skin, [0, 0, 0], [s * 0.05 * sc, -0.18 * sc, 0.12 * sc], 0.038 * sc, 0.028 * sc, 5);
    for (const ci of [-1, 1]) rod(arm, horn, [s * 0.05 * sc + ci * 0.018 * sc, -0.18 * sc, 0.12 * sc], [s * 0.05 * sc + ci * 0.022 * sc, -0.2 * sc, 0.24 * sc], 0.012 * sc, 0.004 * sc, 4);
    return { s, arm };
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

    const hover = idle ? sin(u) * 0.03 * sc : walk ? sin(u * 2) * 0.04 * sc : 0;
    body.position.set(0, bodyY * (1 - 0.68 * fall) + hover, strike * 0.26 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(0.1 + (walk ? 0.2 : 0) + strike * 0.24 - load * 0.16 - flinch * 0.24 + fall * 1.38, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.42 * fall, 1);

    tail.rotation.set(fall * 1.3, idle ? cos(u) * 0.2 : 0, 0);
    const flap = idle ? sin(u * 2) * 0.45 : walk ? sin(u * 2) * 0.6 : strike ? -0.4 : 0.3;
    for (const wg of wings) wg.w.rotation.set(fall * 0.5, wg.s * (-0.25 + flap - fall * 0.4), wg.s * (0.12 + flap * 0.25 - fall * 0.7));
    for (const l of legs) l.leg.rotation.set(0.18 + (walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.24 : 0), 0, 0);
    for (const a of arms) a.arm.rotation.set(load * 0.5 - strike * 0.95 - fall * 1.2, a.s * -strike * 0.2, a.s * 0.12);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. RAKSHASA — Tiger-headed noble fiend in sumptuous crimson-and-gold Maharaja brocade robes & royal turban!
function buildRakshasa(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const tiger = 0xd97d28;
  const stripe = 0x261d1c;
  const coat = 0x8c1926;
  const gold = 0xe8b83c;
  const sash = 0x451a59;
  const eye = lit(0x63f56b);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.46, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.085, 0, 0]);
    rod(leg, sash, [0, 0, 0], [0, -0.44, 0], 0.06, 0.048, 6);
    rock(leg, gold, [0, -0.44, 0.04], [0.058, 0.036, 0.1], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, coat, [0, -0.26, 0], [0, 0.36, 0], 0.21, 0.155, 8);
  rock(torso, gold, [0, 0.08, 0], [0.165, 0.05, 0.15], [0, 0, 0], true);
  rock(torso, gold, [0, 0.34, 0.02], [0.18, 0.055, 0.14], [0, 0, 0], true);

  // Striped Bengal tiger head with royal jeweled collar/turban!
  const head = joint(torso, "Head", [0, 0.4, 0.02]);
  rock(head, tiger, [0, 0.1, 0.01], [0.11, 0.11, 0.115], [0, 0, 0], true);
  rock(head, 0xf2e6d0, [0, 0.06, 0.12], [0.075, 0.06, 0.08], [0, 0, 0], true);
  rock(head, stripe, [0, 0.14, 0.08], [0.115, 0.025, 0.08], [0, 0, 0], true);
  rock(head, sash, [0, 0.2, 0], [0.125, 0.07, 0.125], [0, 0, 0], true);
  rock(head, gold, [0, 0.22, 0.11], [0.035, 0.045, 0.028], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.052, 0.12, 0.115], [0.022, 0.016, 0.014], [0, 0, 0], true);
  }

  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.19, 0.32, 0]);
    rod(arm, coat, [0, 0, 0], [s * 0.05, -0.18, 0.09], 0.05, 0.042, 6);
    rod(arm, tiger, [s * 0.05, -0.18, 0.09], [s * 0.02, -0.22, 0.24], 0.04, 0.034, 6);
    for (const ci of [-1, 0, 1]) rod(arm, 0xf2efe6, [s * 0.02 + ci * 0.02, -0.22, 0.24], [s * 0.02 + ci * 0.024, -0.24, 0.36], 0.012, 0.004, 4);
    return { s, arm };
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

    body.position.set(0, 0.46 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.28 - load * 0.08 - flinch * 0.08);
    body.rotation.set(fall * 1.44, 0, fall * 0.16);
    torso.rotation.set(strike * 0.26 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.25 + strike * 0.25, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.4 : 0, 0, 0);
    for (const a of arms) a.arm.rotation.set(load * 0.65 - strike * 0.95 + (walk ? -sin(u + (a.s < 0 ? 0 : PI)) * 0.34 : 0) - fall * 1.2, a.s * -strike * 0.22, a.s * (0.1 + fall * 0.3));
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. RAST — Floating Elemental Fire horror: armored volcanic carapace dome with 10 dangling clawed spider-legs & blazing eyes!
function buildRast(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const crust = 0x3b2626;
  const armor = 0x5c2e26;
  const claw = 0xc9b99e;
  const fire = lit(0xff771a);
  const eye = lit(0xffe84d);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  rock(body, crust, [0, 0.12, 0], [0.28, 0.22, 0.32], [0, 0, 0], true);
  rock(body, armor, [0, 0.26, -0.02], [0.22, 0.14, 0.24], [0, 0, 0], true);
  rock(body, fire, [0, 0.1, 0.28], [0.14, 0.08, 0.1], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(body, eye, [s * 0.12, 0.2, 0.26], [0.042, 0.036, 0.03], [0, 0, 0], true);
    rod(body, claw, [s * 0.1, 0.04, 0.32], [s * 0.06, -0.06, 0.42], 0.026, 0.006, 4);
  }

  // Iconic 10 dangling fire-elemental spider-claws (5 per side)!
  const legs: Array<{ s: number; idx: number; leg: T.Group }> = [];
  for (let idx = 0; idx < 5; idx++) {
    const a = -0.75 + idx * 0.38;
    for (const s of SIDES) {
      const leg = joint(body, `RastLeg_${s < 0 ? "R" : "L"}_${idx}`, [s * 0.22, 0.02, -a * 0.28]);
      rod(leg, armor, [0, 0, 0], [s * 0.16, -0.22, 0.08], 0.034, 0.024, 5);
      rod(leg, claw, [s * 0.16, -0.22, 0.08], [s * 0.1, -0.46, 0.16], 0.024, 0.006, 4);
      legs.push({ s, idx, leg });
    }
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

    const bob = idle ? sin(u) * 0.035 : walk ? sin(u * 2) * 0.045 : 0;
    body.position.set(0, 0.48 * (1 - 0.65 * fall) + bob, strike * 0.28 - load * 0.1 - flinch * 0.08);
    body.rotation.set(strike * 0.2 - load * 0.18 - flinch * 0.22, 0, fall * 0.16);
    body.scale.set(1 + 0.18 * fall, 1 - 0.62 * fall, 1 + 0.18 * fall);

    for (const l of legs) {
      const ph = l.idx * 1.1 + (l.s < 0 ? 0 : PI);
      l.leg.rotation.set((idle || walk ? sin(u * 2 + ph) * 0.26 : 0) + load * 0.4 - strike * 0.65, 0, l.s * fall * 0.78);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. RAVID — Hovering luminous Positive Energy Plane serpent-eel in ivory-and-gold with single grasping claw & radiant tail!
function buildRavid(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const ivory = 0xf2eee0;
  const gold = 0xe6b83c;
  const glow = lit(0xfff6a8);
  const eye = lit(0x63f5ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Luminous ivory-gold hovering eel torso
  rock(body, ivory, [0, 0.1, 0.06], [0.15, 0.16, 0.34], [0, 0, 0], true);
  rock(body, gold, [0, 0.2, 0.08], [0.1, 0.07, 0.24], [0, 0, 0], true);

  // Expressive alien-dragon head with glowing twin antennae!
  const head = joint(body, "Head", [0, 0.18, 0.36]);
  rock(head, ivory, [0, 0.06, 0.1], [0.12, 0.11, 0.14], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.075, 0.1, 0.18], [0.03, 0.026, 0.024], [0, 0, 0], true);
    rod(head, glow, [s * 0.05, 0.16, 0.08], [s * 0.2, 0.36, -0.06], 0.02, 0.006, 4);
  }

  // Iconic single long grasping front claw-arm beneath chest!
  const clawArm = joint(body, "ClawArm", [0, -0.04, 0.22]);
  rod(clawArm, gold, [0, 0, 0], [0, -0.22, 0.14], 0.045, 0.032, 5);
  for (const ci of [-1, 0, 1]) rod(clawArm, ivory, [ci * 0.024, -0.22, 0.14], [ci * 0.03, -0.24, 0.3], 0.014, 0.004, 4);

  // Long luminous articulated positive-energy tail that whips forward on Attack!
  const tail1 = joint(body, "Tail1", [0, 0.04, -0.24]);
  rod(tail1, ivory, [0, 0, 0], [0, -0.2, -0.34], 0.1, 0.065, 6);
  const tail2 = joint(tail1, "Tail2", [0, -0.2, -0.34]);
  rod(tail2, gold, [0, 0, 0], [0, -0.14, 0.18], 0.065, 0.03, 6);
  rock(tail2, glow, [0, -0.16, 0.24], [0.09, 0.09, 0.12], [0, 0, 0], true);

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

    const bob = idle ? sin(u) * 0.04 : walk ? sin(u * 2) * 0.05 : 0;
    body.position.set(0, 0.44 * (1 - 0.65 * fall) + bob, strike * 0.32 - load * 0.1 - flinch * 0.1);
    body.rotation.set(strike * 0.18 - load * 0.18 - flinch * 0.22 + fall * 0.14, idle ? sin(u) * 0.08 : 0, fall * 0.16);
    body.scale.set(1 + 0.14 * fall, 1 - 0.62 * fall, 1 + 0.14 * fall);

    clawArm.rotation.set(load * 0.5 - strike * 0.85 + (idle ? sin(u) * 0.16 : 0), 0, 0);
    tail1.rotation.set(strike * 0.35 - load * 0.25 + (idle ? sin(u) * 0.14 : 0), idle || walk ? cos(u) * 0.25 : 0, 0);
    tail2.rotation.set(strike * 0.5, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  mercane: buildMercane,
  "nessian-warhound": (cue) => buildPlanarHound(cue, "nessian"),
  "night-hag": buildNightHag,
  nightmare: (cue) => buildNightmare(cue, false),
  "nightmare-cauchemar": (cue) => buildNightmare(cue, true),
  quasit: buildQuasit,
  rakshasa: buildRakshasa,
  rast: buildRast,
  ravid: buildRavid,
  "shadow-mastiff": (cue) => buildPlanarHound(cue, "shadow"),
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

  for (const token of BESTIARIO_LOTE32_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 450);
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
