import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildMephit } from "./mephit";
import { BESTIARIO_LOTE26_TOKENS } from "../../../lib/minis/bestiario-lote26";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote26/manifest.json");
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
    Idle: 2.0,
    Walk: 0.96,
    Attack: Number(Math.max(0.8, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.54,
    Death: 1.05,
  });
}

// 1. GRIG — Tiny cricket-sprite fey with emerald cricket abdomen, hopping hind legs, gossamer wings, fiddle & needle sword
function buildGrig(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.62;
  const skin = 0xe8d9bc;
  const chitin = 0x3b8a3e;
  const chitinDark = 0x255c28;
  const wing = 0xbef5e8;
  const wood = 0x8a5228;
  const blade = 0xdbe9f2;
  const eye = lit(0x84ff9e);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.34 * sc, 0]);

  // Cricket abdomen extending back + slender fey upper torso
  rock(body, chitin, [0, 0.02 * sc, -0.18 * sc], [0.13 * sc, 0.11 * sc, 0.24 * sc], [-0.25, 0, 0], true);
  rock(body, chitinDark, [0, -0.02 * sc, -0.34 * sc], [0.09 * sc, 0.08 * sc, 0.14 * sc], [-0.35, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0.04 * sc]);
  rod(torso, chitin, [0, 0, 0], [0, 0.26 * sc, 0.02 * sc], 0.095 * sc, 0.105 * sc, 7);

  // Sprite head + curling antennae
  const head = joint(torso, "Head", [0, 0.3 * sc, 0.02 * sc]);
  rock(head, skin, [0, 0.08 * sc, 0.01 * sc], [0.09 * sc, 0.095 * sc, 0.09 * sc], [0, 0, 0], true);
  rock(head, 0x336e2c, [0, 0.14 * sc, -0.02 * sc], [0.095 * sc, 0.065 * sc, 0.095 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.038 * sc, 0.09 * sc, 0.088 * sc], [0.018 * sc, 0.016 * sc, 0.012 * sc], [0, 0, 0], true);
    rod(head, chitinDark, [s * 0.03 * sc, 0.17 * sc, 0.04 * sc], [s * 0.09 * sc, 0.32 * sc, 0.12 * sc], 0.01 * sc, 0.004 * sc, 4);
  }

  // Gossamer translucent cricket-fairy wings
  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.08 * sc, 0.2 * sc, -0.06 * sc]);
    rock(w, wing, [s * 0.2 * sc, 0.1 * sc, -0.06 * sc], [0.22 * sc, 0.1 * sc, 0.018 * sc], [0, 0, s * 0.3], true);
    return { s, w };
  });

  // Bent hopping cricket hind legs + 2 tiny front cricket legs
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "HopR" : "HopL", [s * 0.12 * sc, 0.02 * sc, -0.08 * sc]);
    rod(leg, chitinDark, [0, 0, 0], [s * 0.08 * sc, 0.14 * sc, -0.14 * sc], 0.042 * sc, 0.028 * sc, 5);
    rod(leg, chitin, [s * 0.08 * sc, 0.14 * sc, -0.14 * sc], [s * 0.1 * sc, -0.34 * sc, 0.04 * sc], 0.026 * sc, 0.016 * sc, 5);
    return { s, leg };
  });

  // Right hand: tiny needle short sword; Left hand: miniature wooden grig fiddle!
  const armR = joint(torso, "ArmR", [-0.12 * sc, 0.22 * sc, 0.02 * sc]);
  rod(armR, skin, [0, 0, 0], [-0.04 * sc, -0.14 * sc, 0.08 * sc], 0.03 * sc, 0.024 * sc, 5);
  rod(armR, wood, [-0.04 * sc, -0.14 * sc, 0.08 * sc], [-0.04 * sc, -0.14 * sc, 0.15 * sc], 0.016 * sc, 0.016 * sc, 4);
  rod(armR, blade, [-0.04 * sc, -0.14 * sc, 0.15 * sc], [-0.04 * sc, -0.1 * sc, 0.4 * sc], 0.02 * sc, 0.004 * sc, 4);

  const armL = joint(torso, "ArmL", [0.12 * sc, 0.22 * sc, 0.02 * sc]);
  rod(armL, skin, [0, 0, 0], [0.05 * sc, -0.12 * sc, 0.08 * sc], 0.03 * sc, 0.024 * sc, 5);
  rock(armL, wood, [0.07 * sc, -0.12 * sc, 0.13 * sc], [0.055 * sc, 0.085 * sc, 0.026 * sc], [0.2, -0.3, 0.2], true);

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

    body.position.set(0, 0.34 * sc * (1 - 0.65 * fall) + (walk ? Math.abs(sin(u)) * 0.08 * sc : idle ? sin(u) * 0.02 * sc : 0), strike * 0.22 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(strike * 0.26 - load * 0.15 - flinch * 0.25 + fall * 0.14, 0, fall * 0.2);
    body.scale.set(1, 1 - 0.58 * fall, 1);
    torso.rotation.set(strike * 0.2 + fall * 1.12, idle ? sin(u) * 0.08 : 0, 0);
    for (const w of wings) w.w.rotation.set(fall * 0.4, w.s * (-0.25 + (idle || walk ? sin(u * 4) * 0.5 : 0) - fall * 0.5), w.s * (0.15 - fall * 0.65));
    for (const l of legs) l.leg.rotation.set((walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.4 : 0), 0, l.s * fall * 0.75);
    armR.rotation.set(load * 0.6 - strike * 1.15 + (idle ? sin(u) * 0.1 : 0), -strike * 0.2, 0);
    armL.rotation.set(idle ? cos(u) * 0.15 : 0, 0, 0.15);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. NIXIE — Small aquatic river-sprite fey with sea-green skin, fin-ears, kelp hair & coral short sword
function buildNixie(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.78;
  const skin = 0x7bc2a8;
  const hair = 0x1e6650;
  const tunic = 0x2c8c7c;
  const coral = 0xe86c5a;
  const blade = 0xdbf0f8;
  const eye = lit(0x69f7ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.42 * sc, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.08 * sc, 0, 0]);
    rod(leg, skin, [0, 0, 0], [0, -0.4 * sc, 0], 0.052 * sc, 0.038 * sc, 6);
    rock(leg, tunic, [0, -0.4 * sc, 0.04 * sc], [0.055 * sc, 0.025 * sc, 0.095 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, tunic, [0, -0.14 * sc, 0], [0, 0.32 * sc, 0], 0.15 * sc, 0.11 * sc, 8);
  rock(torso, coral, [0, 0.06 * sc, 0], [0.14 * sc, 0.035 * sc, 0.12 * sc], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.36 * sc, 0]);
  rock(head, skin, [0, 0.1 * sc, 0.01 * sc], [0.095 * sc, 0.105 * sc, 0.095 * sc], [0, 0, 0], true);
  rock(head, hair, [0, 0.12 * sc, -0.04 * sc], [0.115 * sc, 0.12 * sc, 0.11 * sc], [0, 0, 0], true);
  rock(head, hair, [0, -0.02 * sc, -0.09 * sc], [0.12 * sc, 0.16 * sc, 0.06 * sc], [0.18, 0, 0], true);
  for (const s of SIDES) {
    // Aquatic fin ears!
    rock(head, tunic, [s * 0.13 * sc, 0.1 * sc, -0.02 * sc], [0.065 * sc, 0.045 * sc, 0.018 * sc], [0, s * -0.4, s * 0.2], true);
    rock(head, eye, [s * 0.04 * sc, 0.11 * sc, 0.095 * sc], [0.02 * sc, 0.016 * sc, 0.012 * sc], [0, 0, 0], true);
  }

  const armR = joint(torso, "ArmR", [-0.14 * sc, 0.28 * sc, 0]);
  rod(armR, skin, [0, 0, 0], [-0.04 * sc, -0.18 * sc, 0.08 * sc], 0.038 * sc, 0.03 * sc, 6);
  rod(armR, coral, [-0.04 * sc, -0.18 * sc, 0.08 * sc], [-0.04 * sc, -0.18 * sc, 0.16 * sc], 0.02 * sc, 0.02 * sc, 5);
  rod(armR, blade, [-0.04 * sc, -0.18 * sc, 0.16 * sc], [-0.04 * sc, -0.13 * sc, 0.48 * sc], 0.026 * sc, 0.005 * sc, 5);

  const armL = joint(torso, "ArmL", [0.14 * sc, 0.28 * sc, 0]);
  rod(armL, skin, [0, 0, 0], [0.05 * sc, -0.2 * sc, 0.08 * sc], 0.038 * sc, 0.03 * sc, 6);
  rock(armL, coral, [0.06 * sc, -0.22 * sc, 0.11 * sc], [0.045 * sc, 0.045 * sc, 0.025 * sc], [0, 0, 0], true);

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

    body.position.set(0, 0.42 * sc * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 * sc : 0), strike * 0.22 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(fall * 1.38, 0, fall * 0.22);
    torso.rotation.set(strike * 0.26 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.24 + strike * 0.26, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.44 : 0, 0, 0);
    armR.rotation.set(load * 0.65 - strike * 1.12 + (walk ? -sin(u) * 0.35 : 0) + (idle ? sin(u) * 0.08 : 0), -strike * 0.22, -0.06);
    armL.rotation.set((walk ? sin(u) * 0.35 : 0) + (idle ? cos(u) * 0.1 : 0), 0, 0.16 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. NYMPH — Radiant ethereal nature fey in flowing ivory-gold & sea-emerald silken gown with luminous halo & ornate dagger
function buildNymph(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0xf6e2c8;
  const gown = 0xf2f0e4;
  const sash = 0x3ba88a;
  const hair = 0xf0c248;
  const halo = lit(0xfff09e);
  const eye = lit(0x63f5e8);
  const blade = 0xe8f4ff;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.46, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.075, 0, 0]);
    rod(leg, skin, [0, 0, 0], [0, -0.44, 0], 0.05, 0.036, 6);
    return { s, leg };
  });

  // Billowing silken flowing gown & shimmering emerald-gold shawl
  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, gown, [0, -0.38, 0], [0, 0.08, 0], 0.25, 0.11, 9);
  rod(torso, gown, [0, 0.06, 0], [0, 0.35, 0], 0.11, 0.12, 8);
  rock(torso, sash, [0, 0.07, 0], [0.135, 0.04, 0.125], [0, 0, 0], true);
  // Flowing floating silken veil ribbon behind shoulders
  const veil = joint(torso, "Veil", [0, 0.3, -0.1]);
  rock(veil, sash, [0, -0.16, -0.08], [0.24, 0.28, 0.035], [0.22, 0, 0], true);
  rock(veil, halo, [0, 0.16, -0.05], [0.2, 0.16, 0.025], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.39, 0]);
  rod(head, skin, [0, -0.02, 0], [0, 0.05, 0], 0.04, 0.038, 6);
  rock(head, skin, [0, 0.12, 0.01], [0.092, 0.105, 0.092], [0, 0, 0], true);
  rock(head, hair, [0, 0.15, -0.04], [0.115, 0.12, 0.115], [0, 0, 0], true);
  rock(head, hair, [0, -0.02, -0.09], [0.13, 0.2, 0.07], [0.15, 0, 0], true);
  rock(head, halo, [0, 0.23, 0], [0.125, 0.03, 0.125], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.036, 0.13, 0.09], [0.018, 0.014, 0.012], [0, 0, 0], true);
  }

  const armR = joint(torso, "ArmR", [-0.14, 0.31, 0]);
  rod(armR, skin, [0, 0, 0], [-0.05, -0.18, 0.08], 0.036, 0.028, 6);
  const foreR = joint(armR, "ForeR", [-0.05, -0.18, 0.08]);
  rod(foreR, skin, [0, 0, 0], [0.02, -0.08, 0.16], 0.028, 0.022, 6);
  rod(foreR, hair, [0.02, -0.08, 0.15], [0.02, -0.08, 0.23], 0.018, 0.018, 5);
  rod(foreR, blade, [0.02, -0.08, 0.23], [0.02, -0.03, 0.46], 0.024, 0.005, 5);

  const armL = joint(torso, "ArmL", [0.14, 0.31, 0]);
  rod(armL, skin, [0, 0, 0], [0.06, -0.18, 0.08], 0.036, 0.028, 6);
  rock(armL, halo, [0.08, -0.22, 0.13], [0.042, 0.042, 0.042], [0, 0, 0], true);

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

    body.position.set(0, 0.46 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.025 : 0), strike * 0.24 - load * 0.08 - flinch * 0.08);
    body.rotation.set(fall * 1.38, 0, fall * 0.2);
    torso.rotation.set(strike * 0.26 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.26 + strike * 0.24, 0);
    veil.rotation.set((idle ? sin(u) * 0.14 : 0) + (walk ? 0.24 : 0) + strike * 0.2, 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.34 : 0, 0, 0);
    armR.rotation.set(load * 0.62 - strike * 1.08 + (walk ? -sin(u) * 0.28 : 0) + (idle ? sin(u) * 0.08 : 0), -strike * 0.2, -0.06);
    foreR.rotation.set(-0.2 + load * 0.24 - strike * 0.2, 0, 0);
    armL.rotation.set((idle ? cos(u) * 0.12 : 0) - strike * 0.35, 0, 0.2 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. PIXIE — Hovering winged fairy duelist with large butterfly/dragonfly wings, leaf-green tunic & gleaming fairy short sword
function buildPixie(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.78;
  const skin = 0xf2d9be;
  const tunic = 0x3a8846;
  const trim = 0xd9a83b;
  const hair = 0xf2cf52;
  const wingTop = lit(0x69f0e4);
  const wingBot = 0xa266eb;
  const blade = 0xe4f3ff;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.4 * sc, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.07 * sc, 0, 0]);
    rod(leg, skin, [0, 0, 0], [0, -0.36 * sc, -0.04 * sc], 0.044 * sc, 0.032 * sc, 6);
    rock(leg, tunic, [0, -0.36 * sc, 0], [0.045 * sc, 0.03 * sc, 0.075 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, tunic, [0, -0.1 * sc, 0], [0, 0.3 * sc, 0], 0.13 * sc, 0.105 * sc, 7);
  rock(torso, trim, [0, 0.05 * sc, 0], [0.12 * sc, 0.03 * sc, 0.11 * sc], [0, 0, 0], true);

  // Large iridescent 4-lobed fairy wings!
  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.08 * sc, 0.22 * sc, -0.08 * sc]);
    rock(w, wingTop, [s * 0.26 * sc, 0.16 * sc, -0.06 * sc], [0.26 * sc, 0.14 * sc, 0.018 * sc], [0, 0, s * 0.34], true);
    rock(w, wingBot, [s * 0.2 * sc, -0.06 * sc, -0.05 * sc], [0.18 * sc, 0.11 * sc, 0.016 * sc], [0, 0, s * -0.28], true);
    return { s, w };
  });

  const head = joint(torso, "Head", [0, 0.34 * sc, 0]);
  rock(head, skin, [0, 0.09 * sc, 0.01 * sc], [0.088 * sc, 0.095 * sc, 0.088 * sc], [0, 0, 0], true);
  rock(head, hair, [0, 0.14 * sc, -0.02 * sc], [0.102 * sc, 0.09 * sc, 0.1 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, skin, [s * 0.08 * sc, 0.1 * sc, 0], [s * 0.18 * sc, 0.14 * sc, -0.04 * sc], 0.022 * sc, 0.006 * sc, 4);
    rock(head, wingTop, [s * 0.036 * sc, 0.1 * sc, 0.085 * sc], [0.018 * sc, 0.015 * sc, 0.012 * sc], [0, 0, 0], true);
  }

  const armR = joint(torso, "ArmR", [-0.13 * sc, 0.26 * sc, 0]);
  rod(armR, skin, [0, 0, 0], [-0.04 * sc, -0.16 * sc, 0.08 * sc], 0.034 * sc, 0.026 * sc, 5);
  rod(armR, trim, [-0.04 * sc, -0.16 * sc, 0.08 * sc], [-0.04 * sc, -0.16 * sc, 0.16 * sc], 0.018 * sc, 0.018 * sc, 5);
  rod(armR, blade, [-0.04 * sc, -0.16 * sc, 0.16 * sc], [-0.04 * sc, -0.11 * sc, 0.48 * sc], 0.024 * sc, 0.004 * sc, 5);

  const armL = joint(torso, "ArmL", [0.13 * sc, 0.26 * sc, 0]);
  rod(armL, skin, [0, 0, 0], [0.05 * sc, -0.16 * sc, 0.08 * sc], 0.034 * sc, 0.026 * sc, 5);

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

    const hover = idle ? sin(u) * 0.035 * sc : walk ? sin(u * 2) * 0.04 * sc : 0;
    body.position.set(0, 0.4 * sc * (1 - 0.65 * fall) + hover, strike * 0.24 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(0.1 + (walk ? 0.22 : 0) + strike * 0.28 - load * 0.15 - flinch * 0.24 + fall * 1.24, 0, fall * 0.2);
    body.scale.set(1, 1 - 0.3 * fall, 1);

    const flap = idle ? sin(u * 3) * 0.48 : walk ? sin(u * 3) * 0.6 : strike ? -0.45 : 0.3;
    for (const wg of wings) wg.w.rotation.set(fall * 0.5, wg.s * (-0.28 + flap - fall * 0.4), wg.s * (0.12 - fall * 0.6));
    for (const l of legs) l.leg.rotation.set(0.2 + (walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.2 : 0), 0, 0);
    armR.rotation.set(load * 0.65 - strike * 1.12 + (idle ? sin(u) * 0.1 : 0), -strike * 0.2, 0);
    armL.rotation.set(idle ? cos(u) * 0.14 : 0, 0, 0.18 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. SATYR — Goat-legged woodland fey with curling spiral ram horns, shaggy fur legs, panpipes & headbutt charge!
function buildSatyr(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0xd9a780;
  const fur = 0x6e4728;
  const furDark = 0x452b17;
  const hoof = 0x261d17;
  const horn = 0xc9b48a;
  const pipes = 0xd6b065;
  const leaf = 0x497d32;
  const eye = lit(0xffd24d);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.46, 0]);

  // Shaggy digitigrade goat legs + cloven hooves
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1, 0.02, 0]);
    rod(leg, fur, [0, 0, 0], [0, -0.2, 0.06], 0.082, 0.062, 6);
    rod(leg, furDark, [0, -0.2, 0.06], [0, -0.34, -0.04], 0.056, 0.042, 6);
    rod(leg, fur, [0, -0.34, -0.04], [0, -0.45, 0.02], 0.042, 0.038, 6);
    rock(leg, hoof, [0, -0.45, 0.04], [0.048, 0.036, 0.065], [0, 0, 0], true);
    return { s, leg };
  });

  // Muscular tan torso + leafy belt & shaggy goat tail
  const torso = joint(body, "Torso", [0, 0, 0]);
  rock(torso, fur, [0, 0.02, 0], [0.16, 0.11, 0.13], [0, 0, 0], true);
  rock(torso, furDark, [0, 0.02, -0.14], [0.045, 0.055, 0.065], [0.4, 0, 0], true);
  rod(torso, skin, [0, 0.06, 0], [0, 0.36, 0], 0.13, 0.155, 8);
  rock(torso, leaf, [0, 0.08, 0], [0.16, 0.04, 0.14], [0, 0, 0], true);

  // Bearded satyr head + iconic curled spiral ram horns!
  const head = joint(torso, "Head", [0, 0.4, 0.02]);
  rock(head, skin, [0, 0.1, 0.01], [0.098, 0.11, 0.1], [0, 0, 0], true);
  rock(head, furDark, [0, 0.14, -0.02], [0.11, 0.085, 0.11], [0, 0, 0], true);
  rock(head, furDark, [0, 0.0, 0.075], [0.055, 0.075, 0.045], [0.15, 0, 0], true); // goat beard
  for (const s of SIDES) {
    rock(head, eye, [s * 0.04, 0.115, 0.098], [0.02, 0.014, 0.012], [0, 0, 0], true);
    // Curling spiral ram horns curving out, back, and forward-tip!
    rod(head, horn, [s * 0.065, 0.18, 0.02], [s * 0.18, 0.28, -0.04], 0.038, 0.028, 6);
    rod(head, horn, [s * 0.18, 0.28, -0.04], [s * 0.24, 0.2, -0.12], 0.028, 0.02, 6);
    rod(head, horn, [s * 0.24, 0.2, -0.12], [s * 0.21, 0.1, 0.04], 0.02, 0.008, 5);
  }

  // Arms — left hand carries panpipes, right hand clenched for charge!
  const armR = joint(torso, "ArmR", [-0.18, 0.32, 0]);
  rod(armR, skin, [0, 0, 0], [-0.04, -0.22, 0.08], 0.048, 0.038, 6);
  rod(armR, skin, [-0.04, -0.22, 0.08], [-0.02, -0.24, 0.22], 0.038, 0.032, 6);

  const armL = joint(torso, "ArmL", [0.18, 0.32, 0]);
  rod(armL, skin, [0, 0, 0], [0.04, -0.2, 0.08], 0.048, 0.038, 6);
  // Panpipes in left hand!
  for (let p = 0; p < 5; p++) {
    rod(armL, pipes, [0.02 + p * 0.018, -0.24, 0.16], [0.02 + p * 0.018, -0.12 - p * 0.012, 0.16], 0.009, 0.009, 4);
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

    // Dramatic lowered-horns headbutt charge forward on Attack!
    body.position.set(0, 0.46 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.34 - load * 0.12 - flinch * 0.08);
    body.rotation.set(fall * 1.36, 0, fall * 0.22);
    torso.rotation.set(strike * 0.55 - load * 0.22 - flinch * 0.24, idle ? sin(u) * 0.08 : 0, walk ? sin(u) * 0.06 : 0);
    head.rotation.set(strike * 0.58 - load * 0.2, idle ? cos(u) * 0.1 : 0, 0);

    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.46 : strike * -0.22, 0, 0);
    armR.rotation.set(load * 0.4 - strike * 0.45 + (walk ? -sin(u) * 0.4 : 0), 0, -0.12);
    armL.rotation.set((walk ? sin(u) * 0.4 : 0) - load * 0.2 + strike * 0.25 + (idle ? sin(u) * 0.12 : 0), 0, 0.12 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  grig: buildGrig,
  nixie: buildNixie,
  nymph: buildNymph,
  pixie: buildPixie,
  satyr: buildSatyr,
  "air-mephit": (cue) =>
    buildMephit(cue, {
      element: "air",
      skin: 0xb7dff0,
      skinDark: 0x7cb4cf,
      wing: 0xdcf4ff,
      wingEdge: 0x8cc8e6,
      accent: 0xeafaff,
      eye: 0xffffff,
      hornStyle: "swept",
      opacity: 0.84,
      roughness: 0.32,
    }),
  "dust-mephit": (cue) =>
    buildMephit(cue, {
      element: "dust",
      skin: 0xb89a6c,
      skinDark: 0x7d6542,
      wing: 0x9c825a,
      wingEdge: 0x634d2f,
      accent: 0xd9be8c,
      eye: 0xffc847,
      hornStyle: "swept",
      roughness: 0.88,
    }),
  "earth-mephit": (cue) =>
    buildMephit(cue, {
      element: "earth",
      skin: 0x6c6e69,
      skinDark: 0x454743,
      wing: 0x575953,
      wingEdge: 0x3b3d38,
      accent: 0x5c7548,
      eye: 0xffb32c,
      hornStyle: "rock",
      bulky: true,
      roughness: 0.92,
    }),
  "fire-mephit": (cue) =>
    buildMephit(cue, {
      element: "fire",
      skin: 0x9e2518,
      skinDark: 0x3a1815,
      wing: 0xd9481c,
      wingEdge: 0x471710,
      accent: 0xff8c1a,
      eye: 0xfff059,
      hornStyle: "flame",
      roughness: 0.42,
    }),
  "ice-mephit": (cue) =>
    buildMephit(cue, {
      element: "ice",
      skin: 0x8ad8f5,
      skinDark: 0x4d9ec7,
      wing: 0xc2f0ff,
      wingEdge: 0x5cb3db,
      accent: 0xdafaff,
      eye: 0xffffff,
      hornStyle: "crystal",
      roughness: 0.16,
      metalness: 0.25,
      opacity: 0.88,
    }),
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

  for (const token of BESTIARIO_LOTE26_TOKENS) {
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
