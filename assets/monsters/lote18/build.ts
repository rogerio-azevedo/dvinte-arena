import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { buildBipedUndead, buildSpectralUndead, bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE18_TOKENS } from "../../../lib/minis/bestiario-lote18";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote18/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function buildGhast(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.96;
  const skin = 0x748567;
  const darkSkin = 0x4d5945;
  const rag = 0x3b2228;
  const bone = 0xdcd3bc;
  const eyeMat = lit(0xcdf03c);
  const stenchMat = lit(0x8bc832);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, rag, [0, 0, 0], [0.16 * sc, 0.08 * sc, 0.12 * sc], [0, 0, 0], true);
  // Tattered hanging loincloth strips
  rock(body, rag, [0, -0.14 * sc, 0.08 * sc], [0.11 * sc, 0.16 * sc, 0.03 * sc], [0.15, 0, 0], true);
  rock(body, rag, [0, -0.14 * sc, -0.09 * sc], [0.12 * sc, 0.18 * sc, 0.03 * sc], [-0.2, 0, 0], true);

  // Deep predatory forward hunch
  const torso = joint(body, "Torso", [0, 0.04 * sc, 0.02 * sc]);
  rod(torso, skin, [0, 0, 0], [0, 0.36 * sc, 0.18 * sc], 0.14 * sc, 0.18 * sc, 7);
  // Jagged dorsal spine nodules + exposed ribs
  for (let i = 0; i < 4; i++) {
    const f = i / 3;
    rod(torso, bone, [0, (0.08 + f * 0.28) * sc, (-0.1 + f * 0.14) * sc], [0, (0.12 + f * 0.28) * sc, (-0.19 + f * 0.12) * sc], 0.022 * sc, 0.005 * sc, 4);
  }
  for (let r = 0; r < 3; r++) {
    for (const s of SIDES) {
      rod(torso, bone, [s * 0.03 * sc, (0.14 + r * 0.06) * sc, 0.18 * sc], [s * 0.15 * sc, (0.14 + r * 0.06) * sc, 0.11 * sc], 0.015 * sc, 0.011 * sc, 4);
    }
  }
  // Small noxious stench vapor beads around shoulders
  rock(torso, stenchMat, [-0.22 * sc, 0.34 * sc, 0.06 * sc], [0.03 * sc, 0.03 * sc, 0.03 * sc], [0, 0, 0], true);
  rock(torso, stenchMat, [0.24 * sc, 0.26 * sc, 0.02 * sc], [0.026 * sc, 0.026 * sc, 0.026 * sc], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.36 * sc, 0.22 * sc]);
  rock(head, skin, [0, 0.07 * sc, 0.04 * sc], [0.115 * sc, 0.11 * sc, 0.13 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, darkSkin, [s * 0.1 * sc, 0.09 * sc, 0], [s * 0.18 * sc, 0.14 * sc, -0.06 * sc], 0.024 * sc, 0.005 * sc, 4);
    rock(head, eyeMat, [s * 0.05 * sc, 0.09 * sc, 0.145 * sc], [0.025 * sc, 0.02 * sc, 0.015 * sc], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, 0.01 * sc, 0.06 * sc]);
  rock(jaw, darkSkin, [0, -0.03 * sc, 0.06 * sc], [0.075 * sc, 0.035 * sc, 0.08 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(jaw, bone, [s * 0.045 * sc, 0, 0.11 * sc], [s * 0.045 * sc, 0.05 * sc, 0.12 * sc], 0.011 * sc, 0.003 * sc, 4);
  }

  // Long gaunt predatory arms with curved ghast claws
  const armUpL = joint(torso, "ArmUpL", [0.21 * sc, 0.34 * sc, 0.16 * sc]);
  rod(armUpL, skin, [0, 0, 0], [0.06 * sc, -0.22 * sc, 0.14 * sc], 0.048 * sc, 0.038 * sc, 5);
  const armLowL = joint(armUpL, "ArmLowL", [0.06 * sc, -0.22 * sc, 0.14 * sc]);
  rod(armLowL, darkSkin, [0, 0, 0], [0, -0.14 * sc, 0.24 * sc], 0.038 * sc, 0.028 * sc, 5);
  for (const dx of [-0.028, 0, 0.028]) {
    rod(armLowL, bone, [dx * sc, -0.14 * sc, 0.24 * sc], [dx * sc, -0.2 * sc, 0.42 * sc], 0.013 * sc, 0.003 * sc, 4);
  }

  const armUpR = joint(torso, "ArmUpR", [-0.21 * sc, 0.34 * sc, 0.16 * sc]);
  rod(armUpR, skin, [0, 0, 0], [-0.06 * sc, -0.22 * sc, 0.14 * sc], 0.048 * sc, 0.038 * sc, 5);
  const armLowR = joint(armUpR, "ArmLowR", [-0.06 * sc, -0.22 * sc, 0.14 * sc]);
  rod(armLowR, darkSkin, [0, 0, 0], [0, -0.14 * sc, 0.24 * sc], 0.038 * sc, 0.028 * sc, 5);
  for (const dx of [-0.028, 0, 0.028]) {
    rod(armLowR, bone, [dx * sc, -0.14 * sc, 0.24 * sc], [dx * sc, -0.2 * sc, 0.42 * sc], 0.013 * sc, 0.003 * sc, 4);
  }

  const thighL = joint(body, "ThighL", [0.11 * sc, -0.02 * sc, 0]);
  rod(thighL, skin, [0, 0, 0], [0, -0.2 * sc, 0.08 * sc], 0.056 * sc, 0.044 * sc, 5);
  const shinL = joint(thighL, "ShinL", [0, -0.2 * sc, 0.08 * sc]);
  rod(shinL, darkSkin, [0, 0, 0], [0, -0.22 * sc, -0.06 * sc], 0.044 * sc, 0.034 * sc, 5);
  rock(shinL, darkSkin, [0, -0.22 * sc, 0.04 * sc], [0.055 * sc, 0.032 * sc, 0.1 * sc], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.11 * sc, -0.02 * sc, 0]);
  rod(thighR, skin, [0, 0, 0], [0, -0.2 * sc, 0.08 * sc], 0.056 * sc, 0.044 * sc, 5);
  const shinR = joint(thighR, "ShinR", [0, -0.2 * sc, 0.08 * sc]);
  rod(shinR, darkSkin, [0, 0, 0], [0, -0.22 * sc, -0.06 * sc], 0.044 * sc, 0.034 * sc, 5);
  rock(shinR, darkSkin, [0, -0.22 * sc, 0.04 * sc], [0.055 * sc, 0.032 * sc, 0.1 * sc], [0, 0, 0], true);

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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.05 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.13 * sc), (0.4 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(0.14 - 0.2 * load + 0.26 * strike - 0.18 * flinch + 1.38 * fall, walk ? 0.1 * sin(u) : 0, flinch * 0.16 + 0.12 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.36);

    torso.rotation.set(-0.16 * load + 0.28 * strike + 0.06 * sin(u) * (1 - fall), 0, 0);
    head.rotation.set(-0.12 * load + 0.2 * strike - 0.2 * fall, 0.12 * sin(u) * (1 - fall), 0);
    jaw.rotation.x = 0.14 + 0.55 * strike + 0.15 * sin(u) * (1 - fall);

    const legSwing = walk ? 0.52 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.14 * strike + 0.12 * fall, 0, 0.14 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.65, 0, 0);
    thighR.rotation.set(-legSwing + 0.2 * strike + 0.12 * fall, 0, -0.14 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.65, 0, 0);

    const armWalk = walk ? 0.4 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.2 * load - 0.9 * strike - 0.35 * fall, 0, -0.18 - 0.4 * fall);
    armLowR.rotation.set(-0.25 - 0.3 * load + 0.4 * strike, 0, 0);
    armUpL.rotation.set(-armWalk - 1.0 * load - 0.85 * strike - 0.35 * fall, 0, 0.18 + 0.4 * fall);
    armLowL.rotation.set(-0.25 - 0.3 * load + 0.4 * strike, 0, 0);

    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.02, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildGrayRenderZombie(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.44;
  const hide = 0x5c665d;
  const darkHide = 0x3b443e;
  const rot = 0x4b3430;
  const bone = 0xdfd7be;
  const eyeMat = lit(0xdce642);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.46 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, darkHide, [0, 0, 0], [0.24 * sc, 0.12 * sc, 0.18 * sc], [0, 0, 0], true);
  // Massive ape-like hulking torso with exposed rotting rib gash + jagged spine ridge
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  rod(torso, hide, [0, 0, -0.02 * sc], [0, 0.48 * sc, 0.14 * sc], 0.24 * sc, 0.3 * sc, 7);
  rock(torso, rot, [0.06 * sc, 0.26 * sc, 0.22 * sc], [0.14 * sc, 0.14 * sc, 0.08 * sc], [0, 0, 0], true);
  for (let r = 0; r < 3; r++) {
    rod(torso, bone, [0, (0.2 + r * 0.06) * sc, 0.28 * sc], [0.16 * sc, (0.2 + r * 0.06) * sc, 0.22 * sc], 0.018 * sc, 0.014 * sc, 4);
  }
  for (let i = 0; i < 5; i++) {
    const f = i / 4;
    rod(torso, darkHide, [0, (0.1 + f * 0.36) * sc, (-0.18 + f * 0.08) * sc], [0, (0.14 + f * 0.36) * sc, (-0.3 + f * 0.06) * sc], 0.038 * sc, 0.01 * sc, 5);
  }

  // Squat bulbous 6-eyed head set low between massive shoulders!
  const head = joint(torso, "Head", [0, 0.44 * sc, 0.26 * sc]);
  rock(head, hide, [0, 0.06 * sc, 0.06 * sc], [0.18 * sc, 0.15 * sc, 0.19 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    // 3 glowing yellow eyes on each side = 6 eyes!
    rock(head, eyeMat, [s * 0.06 * sc, 0.11 * sc, 0.23 * sc], [0.024 * sc, 0.02 * sc, 0.018 * sc], [0, 0, 0], true);
    rock(head, eyeMat, [s * 0.11 * sc, 0.09 * sc, 0.2 * sc], [0.02 * sc, 0.018 * sc, 0.016 * sc], [0, 0, 0], true);
    rock(head, eyeMat, [s * 0.15 * sc, 0.06 * sc, 0.15 * sc], [0.018 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.02 * sc, 0.08 * sc]);
  rock(jaw, darkHide, [0, -0.04 * sc, 0.08 * sc], [0.13 * sc, 0.05 * sc, 0.12 * sc], [0, 0, 0], true);
  for (const dx of [-0.08, -0.03, 0.03, 0.08]) {
    rod(jaw, bone, [dx * sc, 0, 0.16 * sc], [dx * sc, 0.06 * sc, 0.17 * sc], 0.016 * sc, 0.004 * sc, 4);
  }

  // Massive knuckle-dragging rending arms
  const armUpL = joint(torso, "ArmUpL", [0.32 * sc, 0.44 * sc, 0.12 * sc]);
  rod(armUpL, hide, [0, 0, 0], [0.08 * sc, -0.28 * sc, 0.1 * sc], 0.095 * sc, 0.08 * sc, 6);
  const armLowL = joint(armUpL, "ArmLowL", [0.08 * sc, -0.28 * sc, 0.1 * sc]);
  rod(armLowL, darkHide, [0, 0, 0], [0, -0.24 * sc, 0.22 * sc], 0.08 * sc, 0.068 * sc, 6);
  for (const dx of [-0.045, 0, 0.045]) {
    rod(armLowL, bone, [dx * sc, -0.24 * sc, 0.22 * sc], [dx * sc, -0.3 * sc, 0.42 * sc], 0.022 * sc, 0.005 * sc, 4);
  }

  const armUpR = joint(torso, "ArmUpR", [-0.32 * sc, 0.44 * sc, 0.12 * sc]);
  rod(armUpR, hide, [0, 0, 0], [-0.08 * sc, -0.28 * sc, 0.1 * sc], 0.095 * sc, 0.08 * sc, 6);
  const armLowR = joint(armUpR, "ArmLowR", [-0.08 * sc, -0.28 * sc, 0.1 * sc]);
  rod(armLowR, darkHide, [0, 0, 0], [0, -0.24 * sc, 0.22 * sc], 0.08 * sc, 0.068 * sc, 6);
  for (const dx of [-0.045, 0, 0.045]) {
    rod(armLowR, bone, [dx * sc, -0.24 * sc, 0.22 * sc], [dx * sc, -0.3 * sc, 0.42 * sc], 0.022 * sc, 0.005 * sc, 4);
  }

  const thighL = joint(body, "ThighL", [0.16 * sc, -0.04 * sc, 0]);
  rod(thighL, hide, [0, 0, 0], [0, -0.22 * sc, 0.04 * sc], 0.095 * sc, 0.078 * sc, 6);
  const shinL = joint(thighL, "ShinL", [0, -0.22 * sc, 0.04 * sc]);
  rod(shinL, darkHide, [0, 0, 0], [0, -0.22 * sc, -0.04 * sc], 0.078 * sc, 0.066 * sc, 6);
  rock(shinL, darkHide, [0, -0.22 * sc, 0.06 * sc], [0.095 * sc, 0.045 * sc, 0.15 * sc], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.16 * sc, -0.04 * sc, 0]);
  rod(thighR, hide, [0, 0, 0], [0, -0.22 * sc, 0.04 * sc], 0.095 * sc, 0.078 * sc, 6);
  const shinR = joint(thighR, "ShinR", [0, -0.22 * sc, 0.04 * sc]);
  rod(shinR, darkHide, [0, 0, 0], [0, -0.22 * sc, -0.04 * sc], 0.078 * sc, 0.066 * sc, 6);
  rock(shinR, darkHide, [0, -0.22 * sc, 0.06 * sc], [0.095 * sc, 0.045 * sc, 0.15 * sc], [0, 0, 0], true);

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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.36 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(0.08 - 0.18 * load + 0.24 * strike - 0.16 * flinch + 1.44 * fall, walk ? 0.08 * sin(u) : 0, (walk ? 0.1 * sin(u) : 0) + flinch * 0.14 + 0.12 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.36);

    torso.rotation.set(-0.14 * load + 0.26 * strike + 0.05 * sin(u) * (1 - fall), 0, 0);
    head.rotation.set(-0.12 * load + 0.22 * strike - 0.2 * fall, 0.1 * sin(u) * (1 - fall), 0);
    jaw.rotation.x = 0.12 + 0.58 * strike + 0.1 * sin(u) * (1 - fall);

    const legSwing = walk ? 0.44 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.14 * strike + 0.12 * fall, 0, 0.12 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.55, 0, 0);
    thighR.rotation.set(-legSwing + 0.18 * strike + 0.12 * fall, 0, -0.12 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.55, 0, 0);

    const armWalk = walk ? 0.34 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.15 * load - 0.9 * strike - 0.35 * fall, 0, -0.16 - 0.4 * fall);
    armLowR.rotation.set(-0.3 - 0.3 * load + 0.35 * strike, 0, 0);
    armUpL.rotation.set(-armWalk - 1.15 * load - 0.9 * strike - 0.35 * fall, 0, 0.16 + 0.4 * fall);
    armLowL.rotation.set(-0.3 - 0.3 * load + 0.35 * strike, 0, 0);

    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.14, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildGreaterShadow(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.14;
  const voidCol = 0x090a12;
  const wispCol = 0x221b3a;
  const eyeMat = lit(0xb866ff);
  const runeMat = lit(0x8844dd);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.58 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Sweeping dark shadowy mantle + flared spectral wing-shroud
  rod(body, voidCol, [0, -0.46 * sc, -0.06 * sc], [0, 0.38 * sc, 0.02 * sc], 0.09 * sc, 0.3 * sc, 7);
  for (const s of SIDES) {
    rock(body, wispCol, [s * 0.28 * sc, 0.16 * sc, -0.1 * sc], [0.16 * sc, 0.32 * sc, 0.04 * sc], [0.18, s * 0.32, -s * 0.18], true);
    rod(body, runeMat, [s * 0.24 * sc, 0.34 * sc, -0.04 * sc], [s * 0.38 * sc, 0.54 * sc, -0.12 * sc], 0.04 * sc, 0.008 * sc, 5);
  }
  const wisps: T.Group[] = [];
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * 2 * PI;
    const w = joint(body, `Wisp${i}`, [cos(ang) * 0.18 * sc, -0.34 * sc, sin(ang) * 0.18 * sc]);
    rod(w, wispCol, [0, 0, 0], [cos(ang) * 0.12 * sc, -0.24 * sc, sin(ang) * 0.12 * sc - 0.1 * sc], 0.055 * sc, 0.012 * sc, 5);
    wisps.push(w);
  }

  // Crowned abyssal shadow head with twin smoke-horns
  const head = joint(body, "Head", [0, 0.44 * sc, 0.04 * sc]);
  rock(head, voidCol, [0, 0.1 * sc, 0], [0.14 * sc, 0.16 * sc, 0.14 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, wispCol, [s * 0.09 * sc, 0.2 * sc, 0], [s * 0.19 * sc, 0.38 * sc, -0.08 * sc], 0.036 * sc, 0.007 * sc, 5);
    rock(head, eyeMat, [s * 0.055 * sc, 0.11 * sc, 0.145 * sc], [0.03 * sc, 0.022 * sc, 0.018 * sc], [0, 0, 0], true);
  }

  const arms: { side: -1 | 1; upper: T.Group; lower: T.Group }[] = [];
  for (const s of SIDES) {
    const upper = joint(body, `ArmUp${s > 0 ? "L" : "R"}`, [s * 0.28 * sc, 0.3 * sc, 0.04 * sc]);
    rod(upper, voidCol, [0, 0, 0], [s * 0.1 * sc, -0.18 * sc, 0.18 * sc], 0.072 * sc, 0.046 * sc, 5);
    const lower = joint(upper, `ArmLow${s > 0 ? "L" : "R"}`, [s * 0.1 * sc, -0.18 * sc, 0.18 * sc]);
    rod(lower, wispCol, [0, 0, 0], [0, -0.06 * sc, 0.36 * sc], 0.042 * sc, 0.018 * sc, 5);
    for (const dx of [-0.028, 0, 0.028]) {
      rod(lower, eyeMat, [dx * sc, -0.06 * sc, 0.34 * sc], [dx * sc, -0.1 * sc, 0.5 * sc], 0.014 * sc, 0.004 * sc, 4);
    }
    arms.push({ side: s, upper, lower });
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
    const hover = (idle ? 0.06 * sin(u) : walk ? 0.14 + 0.06 * sin(u * 2) : 0) * sc * (1 - fall);

    body.position.set(0, bodyY + hover - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.44 * strike - 0.12 * load - 0.12 * flinch) * sc);
    body.rotation.set((walk ? 0.22 : 0.06) - 0.18 * load + 0.28 * strike - 0.18 * flinch + 1.46 * fall, walk ? 0.12 * sin(u) : 0, flinch * 0.18 + 0.14 * fall);
    body.scale.set(1 + fall * 0.2, 1 - fall * 0.45, 1 - fall * 0.35);

    head.rotation.set(-0.1 * load + 0.16 * strike - 0.25 * fall, 0.14 * sin(u) * (1 - fall), 0);
    for (const a of arms) {
      a.upper.rotation.set(-0.6 * load - 0.9 * strike + 0.1 * sin(u) * (1 - fall), a.side * (0.2 * load - 0.22 * strike), a.side * (0.14 + 0.4 * fall));
      a.lower.rotation.set(-0.2 * load + 0.2 * strike, 0, 0);
    }
    for (let i = 0; i < wisps.length; i++) {
      wisps[i].rotation.set(0.22 * sin(u + i) * (1 - fall), 0, 0.22 * cos(u + i) * (1 - fall));
    }

    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.48, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildVampireSpawn(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.98;
  const skin = 0xcad0d8;
  const coat = 0x1b1420;
  const crimson = 0x7e1422;
  const hair = 0x141218;
  const eyeMat = lit(0xff243a);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.52 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, coat, [0, 0, 0], [0.16 * sc, 0.09 * sc, 0.12 * sc], [0, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.05 * sc, 0]);
  rod(torso, coat, [0, 0, 0], [0, 0.44 * sc, 0.02 * sc], 0.15 * sc, 0.2 * sc, 7);
  // Crimson waistcoat front + high flared vampire cloak collar!
  rock(torso, crimson, [0, 0.24 * sc, 0.12 * sc], [0.11 * sc, 0.18 * sc, 0.05 * sc], [0, 0, 0], true);
  // High pointed aristocratic collar behind neck
  rock(torso, coat, [0, 0.48 * sc, -0.12 * sc], [0.22 * sc, 0.18 * sc, 0.035 * sc], [-0.28, 0, 0], true);
  rock(torso, crimson, [0, 0.47 * sc, -0.095 * sc], [0.19 * sc, 0.15 * sc, 0.022 * sc], [-0.28, 0, 0], true);
  // Draped long vampire cloak
  rock(torso, coat, [0, 0.12 * sc, -0.16 * sc], [0.24 * sc, 0.46 * sc, 0.036 * sc], [0.18, 0, 0], true);
  rock(torso, crimson, [0, 0.12 * sc, -0.135 * sc], [0.2 * sc, 0.42 * sc, 0.022 * sc], [0.18, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.48 * sc, 0.03 * sc]);
  rock(head, skin, [0, 0.1 * sc, 0.02 * sc], [0.115 * sc, 0.125 * sc, 0.12 * sc], [0, 0, 0], true);
  // Swept dark aristocratic hair + pointed ears
  rock(head, hair, [0, 0.17 * sc, -0.02 * sc], [0.125 * sc, 0.075 * sc, 0.135 * sc], [-0.15, 0, 0], true);
  for (const s of SIDES) {
    rod(head, skin, [s * 0.1 * sc, 0.1 * sc, 0], [s * 0.16 * sc, 0.14 * sc, -0.04 * sc], 0.018 * sc, 0.004 * sc, 4);
    rock(head, eyeMat, [s * 0.046 * sc, 0.11 * sc, 0.13 * sc], [0.022 * sc, 0.017 * sc, 0.014 * sc], [0, 0, 0], true);
    // Sharp white vampire fangs!
    rod(head, 0xf6f6f2, [s * 0.03 * sc, 0.04 * sc, 0.13 * sc], [s * 0.03 * sc, 0.005 * sc, 0.135 * sc], 0.009 * sc, 0.002 * sc, 4);
  }

  const armUpL = joint(torso, "ArmUpL", [0.22 * sc, 0.4 * sc, 0.02 * sc]);
  rod(armUpL, coat, [0, 0, 0], [0.04 * sc, -0.22 * sc, 0.06 * sc], 0.056 * sc, 0.046 * sc, 5);
  const armLowL = joint(armUpL, "ArmLowL", [0.04 * sc, -0.22 * sc, 0.06 * sc]);
  rod(armLowL, skin, [0, 0, 0], [0, -0.18 * sc, 0.18 * sc], 0.042 * sc, 0.032 * sc, 5);
  for (const dx of [-0.024, 0, 0.024]) {
    rod(armLowL, 0xeae6e0, [dx * sc, -0.18 * sc, 0.18 * sc], [dx * sc, -0.23 * sc, 0.34 * sc], 0.011 * sc, 0.003 * sc, 4);
  }

  const armUpR = joint(torso, "ArmUpR", [-0.22 * sc, 0.4 * sc, 0.02 * sc]);
  rod(armUpR, coat, [0, 0, 0], [-0.04 * sc, -0.22 * sc, 0.06 * sc], 0.056 * sc, 0.046 * sc, 5);
  const armLowR = joint(armUpR, "ArmLowR", [-0.04 * sc, -0.22 * sc, 0.06 * sc]);
  rod(armLowR, skin, [0, 0, 0], [0, -0.18 * sc, 0.18 * sc], 0.042 * sc, 0.032 * sc, 5);
  for (const dx of [-0.024, 0, 0.024]) {
    rod(armLowR, 0xeae6e0, [dx * sc, -0.18 * sc, 0.18 * sc], [dx * sc, -0.23 * sc, 0.34 * sc], 0.011 * sc, 0.003 * sc, 4);
  }

  const thighL = joint(body, "ThighL", [0.1 * sc, -0.04 * sc, 0]);
  rod(thighL, coat, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], 0.064 * sc, 0.052 * sc, 5);
  const shinL = joint(thighL, "ShinL", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinL, 0x101016, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], 0.052 * sc, 0.044 * sc, 5);
  rock(shinL, 0x101016, [0, -0.24 * sc, 0.04 * sc], [0.056 * sc, 0.036 * sc, 0.11 * sc], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.1 * sc, -0.04 * sc, 0]);
  rod(thighR, coat, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], 0.064 * sc, 0.052 * sc, 5);
  const shinR = joint(thighR, "ShinR", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinR, 0x101016, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], 0.052 * sc, 0.044 * sc, 5);
  rock(shinR, 0x101016, [0, -0.24 * sc, 0.04 * sc], [0.056 * sc, 0.036 * sc, 0.11 * sc], [0, 0, 0], true);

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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.05 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.42 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set((walk ? 0.12 : 0.02) - 0.18 * load + 0.28 * strike - 0.18 * flinch + 1.48 * fall, walk ? 0.08 * sin(u) : -0.18 * load + 0.24 * strike, flinch * 0.16 + 0.12 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.38);

    torso.rotation.set(-0.14 * load + 0.24 * strike + 0.05 * sin(u) * (1 - fall), -0.14 * load + 0.2 * strike, 0);
    head.rotation.set(-0.1 * load + 0.18 * strike - 0.16 * flinch - 0.26 * fall, 0.12 * sin(u) * (1 - fall), 0);

    const legSwing = walk ? 0.5 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.14 * strike + 0.14 * fall, 0, 0.12 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.6, 0, 0);
    thighR.rotation.set(-legSwing + 0.22 * strike + 0.12 * fall, 0, -0.12 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.6, 0, 0);

    const armWalk = walk ? 0.36 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.25 * load - 0.95 * strike - 0.35 * fall, 0, -0.22 - 0.42 * fall);
    armLowR.rotation.set(-0.28 - 0.32 * load + 0.38 * strike, 0, 0);
    armUpL.rotation.set(-armWalk - 0.95 * load - 0.85 * strike - 0.35 * fall, 0, 0.22 + 0.42 * fall);
    armLowL.rotation.set(-0.28 - 0.32 * load + 0.38 * strike, 0, 0);

    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.04, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

type BuildResult = { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, (cue: number) => BuildResult> = {
  ghast: (cue) => buildGhast(cue),
  "gray-render-zombie": (cue) => buildGrayRenderZombie(cue),
  "greater-shadow": (cue) => buildGreaterShadow(cue),
  "minotaur-zombie": (cue) =>
    buildBipedUndead(
      {
        id: "minotaur-zombie",
        scale: 1.48,
        kind: "zombie",
        skullStyle: "minotaur",
        weaponRight: "greataxe",
        offhandLeft: "none",
        bodyCol: 0x5c493b,
        ragCol: 0x382820,
        trimCol: 0x62666c,
        eyeCol: 0xe6ad38,
      },
      cue,
    ),
  "ogre-zombie": (cue) =>
    buildBipedUndead(
      {
        id: "ogre-zombie",
        scale: 1.44,
        kind: "zombie",
        skullStyle: "ogre",
        weaponRight: "club",
        offhandLeft: "none",
        bodyCol: 0x6a786e,
        ragCol: 0x4d3f30,
        trimCol: 0x5b4c3d,
        eyeCol: 0xa2e674,
      },
      cue,
    ),
  "owlbear-skeleton": (cue) =>
    buildBipedUndead(
      {
        id: "owlbear-skeleton",
        scale: 1.4,
        kind: "skeleton",
        skullStyle: "owlbear",
        weaponRight: "claw",
        offhandLeft: "claw",
        bodyCol: 0xe4dcc6,
        ragCol: 0x4e4438,
        trimCol: 0x7c6e5c,
        eyeCol: 0x6cd8ff,
      },
      cue,
    ),
  shadow: (cue) =>
    buildSpectralUndead(
      {
        id: "shadow",
        scale: 0.96,
        cloakCol: 0x0d1018,
        wispCol: 0x262c40,
        eyeCol: 0x8cd2ff,
        hooded: false,
      },
      cue,
    ),
  "troglodyte-zombie": (cue) =>
    buildBipedUndead(
      {
        id: "troglodyte-zombie",
        scale: 0.96,
        kind: "zombie",
        skullStyle: "lizard",
        weaponRight: "club",
        offhandLeft: "claw",
        bodyCol: 0x566852,
        ragCol: 0x3f362a,
        trimCol: 0x4d5846,
        eyeCol: 0xbce64a,
        hasTail: true,
      },
      cue,
    ),
  "troll-skeleton": (cue) =>
    buildBipedUndead(
      {
        id: "troll-skeleton",
        scale: 1.42,
        kind: "skeleton",
        skullStyle: "troll",
        weaponRight: "claw",
        offhandLeft: "claw",
        bodyCol: 0xe4dcc6,
        ragCol: 0x2f4432,
        trimCol: 0x4c6248,
        eyeCol: 0x6cff64,
      },
      cue,
    ),
  "vampire-spawn": (cue) => buildVampireSpawn(cue),
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [];
  for (const token of BESTIARIO_LOTE18_TOKENS) {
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
