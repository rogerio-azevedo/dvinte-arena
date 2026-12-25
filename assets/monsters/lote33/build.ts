import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE33_TOKENS } from "../../../lib/minis/bestiario-lote33";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote33/manifest.json");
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

// 1. SUCCUBUS — Winged abyssal demoness in crimson-obsidian battle corset, wide bat wings, delicate horns & pointed tail
function buildSuccubus(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0xdba6a0;
  const outfit = 0x241622;
  const crimson = 0x8f1a38;
  const wing = 0x3b1526;
  const hair = 0x1a121c;
  const eye = lit(0xff429e);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.08, 0, 0]);
    rod(leg, skin, [0, 0, 0], [0, -0.22, 0], 0.052, 0.044, 6);
    rod(leg, outfit, [0, -0.22, 0], [0, -0.45, 0], 0.044, 0.036, 6);
    rock(leg, crimson, [0, -0.45, 0.04], [0.05, 0.034, 0.095], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, crimson, [0, -0.2, 0], [0, 0.08, 0], 0.19, 0.11, 8);
  rod(torso, outfit, [0, 0.06, 0], [0, 0.35, 0], 0.11, 0.135, 8);

  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.11, 0.28, -0.09]);
    rod(w, outfit, [0, 0, 0], [s * 0.42, 0.28, -0.06], 0.03, 0.018, 5);
    rock(w, wing, [s * 0.28, 0.12, -0.09], [0.26, 0.17, 0.025], [0, 0, s * 0.24], true);
    rock(w, crimson, [s * 0.5, 0.06, -0.1], [0.18, 0.13, 0.02], [0, 0, s * -0.22], true);
    return { s, w };
  });

  const tail = joint(body, "Tail", [0, 0.04, -0.11]);
  rod(tail, skin, [0, 0, 0], [0, -0.06, -0.34], 0.026, 0.014, 5);
  rock(tail, crimson, [0, -0.04, -0.39], [0.045, 0.025, 0.065], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.39, 0.01]);
  rock(head, skin, [0, 0.1, 0.01], [0.09, 0.105, 0.09], [0, 0, 0], true);
  rock(head, hair, [0, 0.14, -0.04], [0.11, 0.11, 0.11], [0, 0, 0], true);
  rock(head, hair, [0, 0.0, -0.09], [0.12, 0.18, 0.065], [0.15, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.036, 0.115, 0.09], [0.02, 0.015, 0.012], [0, 0, 0], true);
    rod(head, outfit, [s * 0.055, 0.18, 0.02], [s * 0.13, 0.3, -0.05], 0.022, 0.006, 5);
  }

  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.16, 0.31, 0]);
    rod(arm, skin, [0, 0, 0], [s * 0.04, -0.18, 0.09], 0.038, 0.03, 6);
    rod(arm, outfit, [s * 0.04, -0.18, 0.09], [s * 0.02, -0.22, 0.24], 0.03, 0.024, 6);
    for (const ci of [-1, 0, 1]) rod(arm, crimson, [s * 0.02 + ci * 0.018, -0.22, 0.24], [s * 0.02 + ci * 0.022, -0.24, 0.36], 0.01, 0.003, 4);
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

    const hover = idle ? sin(u) * 0.035 : walk ? sin(u * 2) * 0.045 : 0;
    body.position.set(0, 0.48 * (1 - 0.72 * fall) + hover, strike * 0.3 - load * 0.08 - flinch * 0.08);
    body.rotation.set(0.06 + (walk ? 0.18 : 0) + strike * 0.22 - load * 0.14 - flinch * 0.24 + fall * 1.44, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.38 * fall, 1);

    tail.rotation.set(fall * 1.3, idle ? cos(u) * 0.25 : 0, 0);
    const flap = idle ? sin(u * 2) * 0.38 : walk ? sin(u * 2) * 0.54 : strike ? -0.45 : 0.3;
    for (const wg of wings) wg.w.rotation.set(fall * 0.5, wg.s * (-0.25 + flap - fall * 0.45), wg.s * (0.12 + flap * 0.25 - fall * 0.7));
    for (const l of legs) l.leg.rotation.set(0.14 + (walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.24 : 0), 0, 0);
    for (const a of arms) a.arm.rotation.set(load * 0.6 - strike * 0.95 - fall * 1.3, a.s * -strike * 0.22, a.s * (0.1 + fall * 0.3));
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. TRITON — Noble oceanic outsider champion with cerulean skin, silver scale armor, leg-fins & 3-pronged sea trident!
function buildTriton(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0x4ba0cc;
  const scale = 0xb8d4e3;
  const fin = 0x26789e;
  const gold = 0xe6be48;
  const hair = 0x1e5c78;
  const eye = lit(0x80ffff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  // Twin aquatic sea-fin leg-tails!
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.095, 0, 0]);
    rod(leg, scale, [0, 0, 0], [0, -0.44, 0], 0.065, 0.044, 6);
    rock(leg, fin, [s * 0.06, -0.34, -0.02], [0.055, 0.14, 0.025], [0, 0, s * -0.25], true);
    rock(leg, fin, [0, -0.45, 0.05], [0.085, 0.032, 0.13], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, scale, [0, -0.06, 0], [0, 0.38, 0], 0.15, 0.18, 8);
  rock(torso, gold, [0, 0.08, 0], [0.17, 0.045, 0.15], [0, 0, 0], true);
  for (const s of SIDES) rock(torso, fin, [s * 0.2, 0.36, 0], [0.085, 0.055, 0.085], [0, 0, s * -0.2], true);

  const head = joint(torso, "Head", [0, 0.42, 0.01]);
  rock(head, skin, [0, 0.1, 0.01], [0.095, 0.105, 0.095], [0, 0, 0], true);
  rock(head, hair, [0, 0.15, -0.03], [0.115, 0.1, 0.115], [0, 0, 0], true);
  rock(head, gold, [0, 0.21, 0.02], [0.11, 0.038, 0.11], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, fin, [s * 0.12, 0.11, -0.02], [0.055, 0.04, 0.016], [0, s * -0.3, s * 0.2], true);
    rock(head, eye, [s * 0.038, 0.115, 0.095], [0.02, 0.015, 0.012], [0, 0, 0], true);
  }

  // Right arm wielding 3-pronged golden-steel sea trident!
  const armR = joint(torso, "ArmR", [-0.2, 0.34, 0]);
  rod(armR, skin, [0, 0, 0], [-0.04, -0.2, 0.09], 0.05, 0.04, 6);
  const foreR = joint(armR, "ForeR", [-0.04, -0.2, 0.09]);
  rod(foreR, scale, [0, 0, 0], [0.02, -0.05, 0.16], 0.042, 0.036, 6);
  rod(foreR, gold, [0.02, -0.05, -0.34], [0.02, -0.02, 0.64], 0.02, 0.018, 5);
  rock(foreR, gold, [0.02, -0.02, 0.64], [0.14, 0.025, 0.025], [0, 0, 0], true);
  rod(foreR, scale, [0.02, -0.02, 0.64], [0.02, -0.01, 0.94], 0.022, 0.005, 4);
  for (const s of SIDES) rod(foreR, scale, [0.02 + s * 0.065, -0.02, 0.64], [0.02 + s * 0.075, -0.01, 0.88], 0.018, 0.004, 4);

  const armL = joint(torso, "ArmL", [0.2, 0.34, 0]);
  rod(armL, skin, [0, 0, 0], [0.05, -0.2, 0.09], 0.05, 0.04, 6);
  rock(armL, fin, [0.08, -0.22, 0.14], [0.07, 0.14, 0.04], [0, -0.35, 0], true);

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

    body.position.set(0, 0.48 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.28 - load * 0.1 - flinch * 0.08);
    body.rotation.set(fall * 1.45, 0, fall * 0.15);
    torso.rotation.set(strike * 0.26 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.25 + strike * 0.24, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    armR.rotation.set(load * 0.55 - strike * 0.5 + (walk ? -sin(u) * 0.34 : 0) - fall * 1.45, -strike * 0.14, -0.06 - fall * 0.35);
    foreR.position.set(-0.04, -0.2, 0.09 + strike * 0.2 - load * 0.08);
    armL.rotation.set((walk ? sin(u) * 0.34 : 0) - strike * 0.25, 0, 0.14 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. VARGOUILLE — Horrifying flying severed demon-head with bat-wings sprouting from ears, tentacle-hair & snapping fangs!
function buildVargouille(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0x5c4a6b;
  const skinDark = 0x352842;
  const wing = 0x2c1e33;
  const fang = 0xede6d0;
  const eye = lit(0xff3838);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.42, 0]);

  // Grotesque fanged floating head
  rock(body, skin, [0, 0.1, 0], [0.2, 0.22, 0.22], [0, 0, 0], true);
  rock(body, 0x2e111a, [0, 0.0, 0.16], [0.15, 0.075, 0.09], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(body, eye, [s * 0.095, 0.16, 0.19], [0.04, 0.032, 0.028], [0, 0, 0], true);
    rod(body, fang, [s * 0.08, 0.05, 0.23], [s * 0.075, -0.04, 0.24], 0.022, 0.005, 4);
    rod(body, skinDark, [s * 0.09, 0.26, 0.02], [s * 0.18, 0.4, -0.06], 0.032, 0.008, 5);
  }
  const jaw = joint(body, "Jaw", [0, -0.05, 0.12]);
  rock(jaw, skinDark, [0, -0.04, 0.08], [0.15, 0.06, 0.12], [0, 0, 0], true);

  // Writhing dangling hair-tentacles beneath chin/neck!
  const tents = Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * 2 * PI;
    const tn = joint(body, `Tent_${i}`, [sin(a) * 0.12, -0.1, cos(a) * 0.12]);
    rod(tn, skinDark, [0, 0, 0], [sin(a) * 0.06, -0.32, cos(a) * 0.06], 0.032, 0.012, 5);
    return { i, a, tn };
  });

  // Wide leathery bat-wings sprouting right from the temples/ears!
  const wings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.19, 0.14, 0]);
    rod(w, skinDark, [0, 0, 0], [s * 0.4, 0.24, -0.05], 0.028, 0.016, 5);
    rock(w, wing, [s * 0.28, 0.08, -0.06], [0.26, 0.18, 0.025], [0, 0, s * 0.24], true);
    rock(w, skin, [s * 0.5, 0.02, -0.08], [0.18, 0.14, 0.02], [0, 0, s * -0.2], true);
    return { s, w };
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

    const bob = idle ? sin(u) * 0.04 : walk ? sin(u * 2) * 0.05 : 0;
    body.position.set(0, 0.42 * (1 - 0.68 * fall) + bob, strike * 0.3 - load * 0.1 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.26 + fall * 0.16, idle ? sin(u) * 0.1 : 0, fall * 0.16);
    body.scale.set(1 + 0.16 * fall, 1 - 0.62 * fall, 1 + 0.16 * fall);
    jaw.rotation.set(0.16 + (idle ? sin(u * 2) * 0.1 : 0) + load * 0.55 + strike * 0.7, 0, 0);

    const flap = idle ? sin(u * 2) * 0.45 : walk ? sin(u * 2) * 0.62 : strike ? -0.45 : 0.35;
    for (const wg of wings) wg.w.rotation.set(fall * 0.4, wg.s * (-0.2 + flap - fall * 0.4), wg.s * (0.1 + flap * 0.25 - fall * 0.72));
    for (const tn of tents) tn.tn.rotation.set((idle || walk ? sin(u * 2 + tn.i) * 0.26 : 0) + cos(tn.a) * fall * 0.8, 0, -sin(tn.a) * fall * 0.8);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. XILL — Ethereal Plane FOUR-ARMED crimson reptilian warrior wielding paired short swords & lower razor claws!
function buildXill(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const scale = 0xa82822;
  const scaleDark = 0x5c1717;
  const armor = 0x3b3d47;
  const blade = 0xdbe9f5;
  const eye = lit(0xffe047);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.095, 0, 0]);
    rod(leg, scaleDark, [0, 0, 0], [0, -0.24, 0.06], 0.062, 0.048, 6);
    rod(leg, scale, [0, -0.24, 0.06], [0, -0.46, 0], 0.046, 0.036, 6);
    rock(leg, armor, [0, -0.46, 0.05], [0.06, 0.036, 0.11], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, scale, [0, -0.04, 0], [0, 0.4, 0.03], 0.135, 0.175, 8);
  rock(torso, armor, [0, 0.08, 0], [0.16, 0.045, 0.14], [0, 0, 0], true);
  for (const s of SIDES) rock(torso, armor, [s * 0.2, 0.38, 0.02], [0.09, 0.055, 0.085], [0, 0, s * -0.2], true);

  const head = joint(torso, "Head", [0, 0.44, 0.04]);
  rock(head, scale, [0, 0.1, 0.02], [0.105, 0.115, 0.12], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.05, 0.125, 0.12], [0.026, 0.02, 0.016], [0, 0, 0], true);
    // Reptilian-insectoid mandibles framing mouth!
    rod(head, scaleDark, [s * 0.06, 0.04, 0.12], [s * 0.03, 0.0, 0.21], 0.022, 0.006, 4);
  }

  // UPPER ARMS: paired gleaming Ethereal short swords!
  const upperArms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "UpArmR" : "UpArmL", [s * 0.2, 0.35, 0.02]);
    rod(arm, scale, [0, 0, 0], [s * 0.05, -0.18, 0.09], 0.046, 0.036, 6);
    const fore = joint(arm, s < 0 ? "UpForeR" : "UpForeL", [s * 0.05, -0.18, 0.09]);
    rod(fore, scaleDark, [0, 0, 0], [0, -0.04, 0.16], 0.036, 0.028, 6);
    rod(fore, armor, [0, -0.04, 0.14], [0, -0.04, 0.22], 0.02, 0.02, 5);
    rod(fore, blade, [0, -0.04, 0.22], [0, 0.0, 0.62], 0.026, 0.005, 5);
    return { s, arm, fore };
  });

  // LOWER ARMS: paired secondary clawed arms emerging from ribs!
  const lowerArms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "LoArmR" : "LoArmL", [s * 0.17, 0.18, 0.06]);
    rod(arm, scaleDark, [0, 0, 0], [s * 0.06, -0.12, 0.16], 0.038, 0.028, 5);
    for (const ci of [-1, 1]) rod(arm, 0xe8e0c8, [s * 0.06 + ci * 0.018, -0.12, 0.16], [s * 0.06 + ci * 0.022, -0.14, 0.28], 0.012, 0.004, 4);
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

    body.position.set(0, 0.48 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.035 : 0), strike * 0.32 - load * 0.08 - flinch * 0.08);
    body.rotation.set(fall * 1.45, 0, fall * 0.15);
    torso.rotation.set(strike * 0.26 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.24 + strike * 0.24, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.44 : 0, 0, 0);
    for (const ua of upperArms) {
      const asym = ua.s < 0 ? 1 : 0.8;
      ua.arm.rotation.set(load * 0.65 * asym - strike * 0.55 * asym + (walk ? -sin(u + (ua.s < 0 ? 0 : PI)) * 0.32 : 0) - fall * 1.45, ua.s * -strike * 0.18, ua.s * (0.08 + fall * 0.35));
      ua.fore.rotation.set(-0.18 + load * 0.2 - strike * 0.16, 0, 0);
    }
    for (const la of lowerArms) {
      la.arm.rotation.set((idle ? sin(u * 2 + la.s) * 0.18 : 0) - strike * 0.45 - fall * 1.1, la.s * -0.15, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. YETH HOUND — Night-flying pitch-black fiendish hound with uncanny pale quasi-humanoid sinister face & glowing red eyes!
function buildYethHound(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const coat = 0x1a1922;
  const coatDark = 0x100f17;
  const paleFace = 0xa89ea6;
  const eye = lit(0xff2e38);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.46, 0]);

  rock(body, coat, [0, 0.1, 0], [0.19, 0.18, 0.46], [0, 0, 0], true);
  // Uncanny pale quasi-humanoid snarling face atop dark hound neck!
  const head = joint(body, "Head", [0, 0.18, 0.42]);
  rod(head, coatDark, [0, 0, 0], [0, 0.08, 0.12], 0.1, 0.085, 6);
  rock(head, paleFace, [0, 0.1, 0.2], [0.135, 0.14, 0.13], [0, 0, 0], true);
  rock(head, 0x2c1117, [0, 0.02, 0.3], [0.09, 0.045, 0.05], [0, 0, 0], true);
  for (const s of SIDES) {
    // Tall pointed bat-hound ears!
    rod(head, coat, [s * 0.1, 0.2, 0.16], [s * 0.18, 0.38, 0.08], 0.036, 0.008, 4);
    rock(head, eye, [s * 0.055, 0.13, 0.32], [0.028, 0.02, 0.018], [0, 0, 0], true);
  }

  const tail = joint(body, "Tail", [0, 0.12, -0.44]);
  rod(tail, coatDark, [0, 0, 0], [0, 0.08, -0.42], 0.045, 0.018, 5);

  const legs = [
    { name: "FR", x: -0.15, z: 0.28, s: -1, ph: 0 },
    { name: "FL", x: 0.15, z: 0.28, s: 1, ph: PI },
    { name: "BR", x: -0.15, z: -0.3, s: -1, ph: PI },
    { name: "BL", x: 0.15, z: -0.3, s: 1, ph: 0 },
  ].map((d) => {
    const leg = joint(body, `Leg_${d.name}`, [d.x, 0, d.z]);
    rod(leg, coat, [0, 0, 0], [0, -0.42, 0.02], 0.062, 0.044, 6);
    rock(leg, coatDark, [0, -0.42, 0.07], [0.06, 0.035, 0.1], [0, 0, 0], true);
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

    const hover = idle ? sin(u) * 0.035 : walk ? sin(u * 2) * 0.045 : 0;
    body.position.set(0, 0.46 * (1 - 0.62 * fall) + hover, strike * 0.3 - load * 0.1 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.18 - flinch * 0.22 + fall * 0.14, 0, fall * 0.16);
    body.scale.set(1 + 0.14 * fall, 1 - 0.6 * fall, 1 + 0.14 * fall);
    head.rotation.set(strike * 0.22 - load * 0.18, idle ? sin(u) * 0.1 : 0, 0);
    tail.rotation.set(idle ? sin(u) * 0.16 : 0, idle || walk ? cos(u) * 0.26 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.44 : 0.12, 0, l.s * fall * 0.72);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  succubus: buildSuccubus,
  triton: buildTriton,
  vargouille: buildVargouille,
  xill: buildXill,
  "yeth-hound": buildYethHound,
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

  for (const token of BESTIARIO_LOTE33_TOKENS) {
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
