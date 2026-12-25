import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE21_TOKENS } from "../../../lib/minis/bestiario-lote21";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote21/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

interface HumanoidSpec {
  scale: number;
  skin: number;
  dark: number;
  cloth: number;
  eyeCol?: number;
  variant: "green-hag" | "sea-hag" | "grimlock" | "phthisic" | "sahuagin" | "athach" | "choker";
}

function buildAberrantHumanoid(cfg: HumanoidSpec, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const eyeMat = cfg.eyeCol !== undefined ? lit(cfg.eyeCol) : null;
  const bulk = cfg.variant === "athach" ? 1.24 : cfg.variant === "phthisic" ? 1.12 : cfg.variant === "choker" ? 0.96 : 1.0;
  const hunch = cfg.variant === "green-hag" || cfg.variant === "sea-hag" || cfg.variant === "phthisic" || cfg.variant === "choker" ? 0.1 * sc : 0.04 * sc;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = (cfg.variant === "choker" ? 0.42 : 0.52) * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, cfg.cloth, [0, 0, 0], [0.18 * sc * bulk, 0.095 * sc, 0.14 * sc * bulk], [0, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  const torsoH = (cfg.variant === "choker" ? 0.36 : 0.46) * sc;
  rod(torso, cfg.skin, [0, 0, 0], [0, torsoH, hunch], 0.17 * sc * bulk, 0.22 * sc * bulk, 7);

  if (cfg.variant === "green-hag" || cfg.variant === "sea-hag") {
    rock(torso, cfg.cloth, [0, torsoH * 0.44, hunch - 0.13 * sc], [0.23 * sc, 0.38 * sc, 0.04 * sc], [0.2, 0, 0], true);
    rock(body, cfg.cloth, [0, -0.14 * sc, 0], [0.2 * sc, 0.2 * sc, 0.16 * sc], [0, 0, 0], true);
  } else if (cfg.variant === "sahuagin") {
    // Tall jagged aquatic dorsal fin along spine!
    for (let i = 0; i < 4; i++) {
      const fy = (0.1 + i * 0.1) * sc;
      rod(torso, 0x48b69e, [0, fy, -0.12 * sc], [0, fy + 0.04 * sc, -0.28 * sc], 0.025 * sc, 0.006 * sc, 4);
    }
  } else if (cfg.variant === "phthisic") {
    // Glowing violet psionic dorsal crest
    const psiMat = lit(0xba5eff);
    for (let i = 0; i < 4; i++) {
      rod(torso, psiMat, [0, (0.14 + i * 0.09) * sc, -0.12 * sc], [0, (0.18 + i * 0.09) * sc, -0.25 * sc], 0.026 * sc, 0.006 * sc, 4);
    }
  }

  const head = joint(torso, "Head", [0, torsoH + 0.05 * sc, hunch + 0.02 * sc]);
  rock(head, cfg.skin, [0, 0.11 * sc, 0.02 * sc], [0.125 * sc, 0.13 * sc, 0.13 * sc], [0, 0, 0], true);

  if (cfg.variant === "green-hag" || cfg.variant === "sea-hag") {
    const hairCol = cfg.variant === "sea-hag" ? 0x224a3a : 0x1c221a;
    rock(head, hairCol, [0, 0.16 * sc, -0.04 * sc], [0.16 * sc, 0.13 * sc, 0.15 * sc], [-0.15, 0, 0], true);
    rod(head, cfg.skin, [0, 0.09 * sc, 0.13 * sc], [0, 0.05 * sc, 0.22 * sc], 0.024 * sc, 0.008 * sc, 4);
  } else if (cfg.variant === "grimlock") {
    // Eyeless muscular Underdark brute with shaggy dark mane & snarling lower jaw
    rock(head, 0x2b292c, [0, 0.17 * sc, -0.05 * sc], [0.14 * sc, 0.1 * sc, 0.14 * sc], [-0.15, 0, 0], true);
    rock(head, cfg.dark, [0, 0.03 * sc, 0.1 * sc], [0.09 * sc, 0.045 * sc, 0.08 * sc], [0, 0, 0], true);
  } else if (cfg.variant === "sahuagin") {
    // Shark-like head crest fin & snout
    rock(head, 0x48b69e, [0, 0.22 * sc, -0.04 * sc], [0.025 * sc, 0.12 * sc, 0.16 * sc], [-0.15, 0, 0], true);
    rod(head, cfg.skin, [0, 0.07 * sc, 0.11 * sc], [0, 0.05 * sc, 0.22 * sc], 0.068 * sc, 0.038 * sc, 5);
  } else if (cfg.variant === "phthisic") {
    // Huge split fanged maw & psionic brow glow
    rock(head, lit(0xba5eff), [0, 0.21 * sc, 0.02 * sc], [0.06 * sc, 0.05 * sc, 0.12 * sc], [0, 0, 0], true);
    for (const s of SIDES) rod(head, 0xe8e2d4, [s * 0.06 * sc, 0.02 * sc, 0.14 * sc], [s * 0.06 * sc, 0.08 * sc, 0.16 * sc], 0.015 * sc, 0.004 * sc, 4);
  } else if (cfg.variant === "athach") {
    // Heavy brow + twin lower tusks!
    for (const s of SIDES) rod(head, 0xe8dec6, [s * 0.07 * sc, 0.02 * sc, 0.13 * sc], [s * 0.08 * sc, 0.1 * sc, 0.18 * sc], 0.02 * sc, 0.005 * sc, 4);
  }
  if (eyeMat) {
    for (const s of SIDES) {
      rock(head, eyeMat, [s * 0.052 * sc, 0.12 * sc, 0.142 * sc], [0.026 * sc, 0.02 * sc, 0.016 * sc], [0, 0, 0], true);
    }
  }

  // Arms! Choker has super-long flexible tentacle arms; Athach gets a THIRD CHEST ARM!
  const armR = (cfg.variant === "athach" ? 0.075 : cfg.variant === "choker" ? 0.044 : 0.056) * sc;
  const armLen = cfg.variant === "choker" ? 1.55 : 1.0;

  const armUpL = joint(torso, "ArmUpL", [0.24 * sc * bulk, torsoH * 0.84, hunch]);
  rod(armUpL, cfg.skin, [0, 0, 0], [0.05 * sc, -0.22 * sc * armLen, 0.08 * sc * armLen], armR, armR * 0.85, 5);
  const armLowL = joint(armUpL, "ArmLowL", [0.05 * sc, -0.22 * sc * armLen, 0.08 * sc * armLen]);
  rod(armLowL, cfg.dark, [0, 0, 0], [0, -0.16 * sc * armLen, 0.22 * sc * armLen], armR * 0.85, armR * 0.72, 5);

  const armUpR = joint(torso, "ArmUpR", [-0.24 * sc * bulk, torsoH * 0.84, hunch]);
  rod(armUpR, cfg.skin, [0, 0, 0], [-0.05 * sc, -0.22 * sc * armLen, 0.08 * sc * armLen], armR, armR * 0.85, 5);
  const armLowR = joint(armUpR, "ArmLowR", [-0.05 * sc, -0.22 * sc * armLen, 0.08 * sc * armLen]);
  rod(armLowR, cfg.dark, [0, 0, 0], [0, -0.16 * sc * armLen, 0.22 * sc * armLen], armR * 0.85, armR * 0.72, 5);

  let armChest: T.Group | undefined;
  if (cfg.variant === "athach") {
    // Iconic Athach THIRD ARM erupting straight from the center of its chest!
    armChest = joint(torso, "ArmChest", [0, torsoH * 0.48, hunch + 0.22 * sc]);
    rod(armChest, cfg.skin, [0, 0, 0], [0, -0.1 * sc, 0.26 * sc], 0.068 * sc, 0.056 * sc, 5);
    rod(armChest, cfg.dark, [0, -0.1 * sc, 0.26 * sc], [0, -0.06 * sc, 0.52 * sc], 0.054 * sc, 0.044 * sc, 5);
    for (const dx of [-0.03, 0, 0.03]) {
      rod(armChest, 0xe0d8c0, [dx * sc, -0.06 * sc, 0.52 * sc], [dx * sc, -0.1 * sc, 0.66 * sc], 0.015 * sc, 0.004 * sc, 4);
    }
    // Huge morningstar in right hand
    rod(armLowR, 0x5c3c22, [0, -0.18 * sc, 0.16 * sc], [0, 0.24 * sc, 0.82 * sc], 0.03 * sc, 0.058 * sc, 6);
    rock(armLowR, 0x8a929c, [0, 0.24 * sc, 0.82 * sc], [0.105 * sc, 0.105 * sc, 0.105 * sc], [0, 0, 0], true);
  } else if (cfg.variant === "grimlock") {
    // Crude Underdark battleaxe in right hand
    rod(armLowR, 0x5c3e26, [0, -0.18 * sc, 0.14 * sc], [0, 0.22 * sc, 0.76 * sc], 0.026 * sc, 0.024 * sc, 5);
    rock(armLowR, 0x9aa4ae, [0, 0.2 * sc, 0.68 * sc], [0.03 * sc, 0.18 * sc, 0.14 * sc], [0.22, 0, 0], true);
  } else {
    const clawCol = cfg.variant === "choker" ? cfg.dark : 0x262a2e;
    for (const dx of [-0.026, 0, 0.026]) {
      rod(armLowL, clawCol, [dx * sc, -0.16 * sc * armLen, 0.22 * sc * armLen], [dx * sc, -0.22 * sc * armLen, (0.22 * armLen + 0.16) * sc], 0.014 * sc, 0.004 * sc, 4);
      rod(armLowR, clawCol, [dx * sc, -0.16 * sc * armLen, 0.22 * sc * armLen], [dx * sc, -0.22 * sc * armLen, (0.22 * armLen + 0.16) * sc], 0.014 * sc, 0.004 * sc, 4);
    }
  }

  let tail: T.Group | undefined;
  if (cfg.variant === "sahuagin") {
    tail = joint(body, "Tail", [0, -0.02 * sc, -0.14 * sc]);
    rod(tail, cfg.skin, [0, 0, 0], [0, -0.08 * sc, -0.48 * sc], 0.072 * sc, 0.022 * sc, 5);
    rock(tail, 0x48b69e, [0, -0.04 * sc, -0.52 * sc], [0.024 * sc, 0.12 * sc, 0.1 * sc], [0.2, 0, 0], true);
  }

  const legR = (cfg.variant === "athach" ? 0.088 : 0.064) * sc;
  const thighL = joint(body, "ThighL", [0.11 * sc * bulk, -0.04 * sc, 0]);
  rod(thighL, cfg.cloth, [0, 0, 0], [0, -0.22 * sc, 0.04 * sc], legR, legR * 0.84, 5);
  const shinL = joint(thighL, "ShinL", [0, -0.22 * sc, 0.04 * sc]);
  rod(shinL, cfg.skin, [0, 0, 0], [0, -(cfg.variant === "choker" ? 0.18 : 0.24) * sc, -0.04 * sc], legR * 0.84, legR * 0.74, 5);
  rock(shinL, cfg.dark, [0, -(cfg.variant === "choker" ? 0.18 : 0.24) * sc, 0.04 * sc], [legR * 1.1, 0.04 * sc, legR * 1.55], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.11 * sc * bulk, -0.04 * sc, 0]);
  rod(thighR, cfg.cloth, [0, 0, 0], [0, -0.22 * sc, 0.04 * sc], legR, legR * 0.84, 5);
  const shinR = joint(thighR, "ShinR", [0, -0.22 * sc, 0.04 * sc]);
  rod(shinR, cfg.skin, [0, 0, 0], [0, -(cfg.variant === "choker" ? 0.18 : 0.24) * sc, -0.04 * sc], legR * 0.84, legR * 0.74, 5);
  rock(shinR, cfg.dark, [0, -(cfg.variant === "choker" ? 0.18 : 0.24) * sc, 0.04 * sc], [legR * 1.1, 0.04 * sc, legR * 1.55], [0, 0, 0], true);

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
    body.rotation.set((cfg.variant === "choker" ? 0.16 : 0.04) - 0.16 * load + 0.26 * strike - 0.18 * flinch + 1.46 * fall, walk ? 0.08 * sin(u) : -0.16 * load + 0.22 * strike, flinch * 0.15 + 0.12 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.38);

    torso.rotation.set(-0.14 * load + 0.24 * strike + 0.05 * sin(u) * (1 - fall), -0.14 * load + 0.2 * strike, 0);
    head.rotation.set(-0.08 * load + 0.16 * strike - 0.22 * fall, 0.1 * sin(u) * (1 - fall), 0);

    const legSwing = walk ? 0.48 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.14 * strike + 0.12 * fall, 0, 0.12 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.58, 0, 0);
    thighR.rotation.set(-legSwing + 0.2 * strike + 0.12 * fall, 0, -0.12 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.58, 0, 0);

    const armWalk = walk ? 0.38 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.35 * load - 0.95 * strike - 0.35 * fall, 0, -0.18 - 0.42 * fall);
    armLowR.rotation.set(-0.28 - 0.3 * load + 0.38 * strike, 0, 0);
    armUpL.rotation.set(-armWalk - 1.05 * load - 0.9 * strike - 0.35 * fall, 0, 0.18 + 0.42 * fall);
    armLowL.rotation.set(-0.28 - 0.25 * load + 0.35 * strike, 0, 0);
    if (armChest) armChest.rotation.set(-0.55 * load + 0.3 * strike + 0.12 * sin(u) * (1 - fall), 0.18 * sin(u) * (1 - fall), 0);
    if (tail) tail.rotation.set(0.1 * sin(u) * (1 - fall), 0.26 * sin(u) * (1 - fall), 0);

    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildHarpyArcher(impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 1.0;
  const skin = 0xb89678;
  const leather = 0x463428;
  const feather = 0x6b4832;
  const goldTrim = 0xc69844;
  const bowWood = 0x5c3a1e;
  const eyeMat = lit(0xffe048);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, feather, [0, 0, 0], [0.16 * sc, 0.1 * sc, 0.13 * sc], [0, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  rod(torso, leather, [0, 0, 0], [0, 0.42 * sc, 0.02 * sc], 0.14 * sc, 0.18 * sc, 7);
  rock(torso, goldTrim, [0, 0.26 * sc, 0.14 * sc], [0.1 * sc, 0.12 * sc, 0.04 * sc], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.45 * sc, 0.03 * sc]);
  rock(head, skin, [0, 0.1 * sc, 0.02 * sc], [0.11 * sc, 0.12 * sc, 0.115 * sc], [0, 0, 0], true);
  rock(head, 0x2c1d18, [0, 0.15 * sc, -0.04 * sc], [0.14 * sc, 0.12 * sc, 0.14 * sc], [-0.15, 0, 0], true);
  for (const s of SIDES) rock(head, eyeMat, [s * 0.046 * sc, 0.11 * sc, 0.125 * sc], [0.022 * sc, 0.017 * sc, 0.014 * sc], [0, 0, 0], true);

  // Feathered raptor wings!
  const wings: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(torso, `Wing${s > 0 ? "L" : "R"}`, [s * 0.16 * sc, 0.34 * sc, -0.1 * sc]);
    rod(g, feather, [0, 0, 0], [s * 0.56 * sc, 0.36 * sc, -0.18 * sc], 0.04 * sc, 0.022 * sc, 5);
    plate(
      g,
      feather,
      [0, 0, 0],
      [
        [0, 0],
        [s * 0.56 * sc, 0.36 * sc],
        [s * 0.86 * sc, 0.06 * sc],
        [s * 0.42 * sc, -0.22 * sc],
        [0, -0.12 * sc],
      ],
      0.022 * sc,
      [0.2, 0, 0],
    );
    wings.push({ side: s, g });
  }

  // Left arm holding recurve warbow + Arrow_Origin socket!
  const armL = joint(torso, "ArmL", [0.2 * sc, 0.36 * sc, 0.04 * sc]);
  rod(armL, skin, [0, 0, 0], [0, -0.06 * sc, 0.36 * sc], 0.048 * sc, 0.036 * sc, 5);
  // Recurve bow + arrow shaft
  rod(armL, bowWood, [0, -0.06 * sc, 0.38 * sc], [0, 0.34 * sc, 0.3 * sc], 0.022 * sc, 0.014 * sc, 5);
  rod(armL, bowWood, [0, -0.06 * sc, 0.38 * sc], [0, -0.44 * sc, 0.3 * sc], 0.022 * sc, 0.014 * sc, 5);
  rod(armL, 0xdce4ee, [0, -0.06 * sc, 0.24 * sc], [0, -0.06 * sc, 0.68 * sc], 0.012 * sc, 0.004 * sc, 4);
  joint(armL, "Arrow_Origin", [0, -0.06 * sc, 0.68 * sc]);

  // Right arm drawing the bowstring
  const armR = joint(torso, "ArmR", [-0.2 * sc, 0.36 * sc, 0.04 * sc]);
  rod(armR, skin, [0, 0, 0], [0.06 * sc, -0.12 * sc, 0.26 * sc], 0.048 * sc, 0.036 * sc, 5);

  // Avian taloned bird legs
  const legs: T.Group[] = [];
  for (const s of SIDES) {
    const l = joint(body, `Leg${s > 0 ? "L" : "R"}`, [s * 0.1 * sc, -0.06 * sc, 0]);
    rod(l, feather, [0, 0, 0], [0, -0.22 * sc, -0.04 * sc], 0.058 * sc, 0.04 * sc, 5);
    rod(l, goldTrim, [0, -0.22 * sc, -0.04 * sc], [0, -0.46 * sc, 0.04 * sc], 0.038 * sc, 0.028 * sc, 5);
    for (const dx of [-0.03, 0, 0.03]) rod(l, 0x2a2420, [dx * sc, -0.46 * sc, 0.04 * sc], [dx * sc, -0.48 * sc, 0.16 * sc], 0.014 * sc, 0.004 * sc, 4);
    legs.push(l);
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

    body.position.set(0, bodyY + (idle ? 0.05 * sin(u) * sc : walk ? 0.14 * sc + 0.06 * sin(u * 2) * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.15 * sc), (0.36 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set((walk ? 0.2 : 0.04) - 0.14 * load + 0.18 * strike - 0.18 * flinch + 1.44 * fall, 0, flinch * 0.16 + 0.14 * fall);
    body.scale.set(1 + fall * 0.1, 1 - fall * 0.46, 1 - fall * 0.26);

    armL.rotation.set(-0.08 * load + 0.06 * strike, 0, 0);
    armL.position.set(0.2 * sc, 0.36 * sc, (0.04 + 0.18 * strike) * sc);
    armR.rotation.set(-0.35 * load + 0.15 * strike, 0.2 * load, 0);
    for (const w of wings) {
      w.g.rotation.set(0.25 * fall, 0, w.side * ((idle ? 0.22 * sin(u) : walk ? 0.54 * sin(u * 2) : 0.32 * load - 0.4 * strike) * (1 - fall) - 0.65 * fall));
    }
    for (let i = 0; i < legs.length; i++) legs[i].rotation.set((i === 0 ? 1 : -1) * (walk ? 0.28 * sin(u) : 0) + 0.2 * fall, 0, 0);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.28, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildUnbodied(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.98;
  const brainCol = lit(0xc292ff);
  const coreCol = lit(0x6cf4ff);
  const ridgeCol = 0x7b56b8;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.64 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Iconic floating glowing psychic brain (left + right cerebral hemispheres + glowing stem + halo tendrils!)
  rock(body, brainCol, [-0.1 * sc, 0.12 * sc, 0], [0.14 * sc, 0.17 * sc, 0.22 * sc], [0, 0, 0.08], true);
  rock(body, brainCol, [0.1 * sc, 0.12 * sc, 0], [0.14 * sc, 0.17 * sc, 0.22 * sc], [0, 0, -0.08], true);
  rock(body, coreCol, [0, 0.1 * sc, 0.18 * sc], [0.12 * sc, 0.1 * sc, 0.08 * sc], [0, 0, 0], true);
  // Brain cortex ridges
  for (let i = 0; i < 3; i++) {
    const z = (-0.12 + i * 0.12) * sc;
    rod(body, ridgeCol, [-0.18 * sc, 0.22 * sc, z], [0.18 * sc, 0.22 * sc, z], 0.025 * sc, 0.025 * sc, 5);
  }
  // Trailing luminous psionic spinal tendrils!
  const tendrils: T.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * 2 * PI;
    const g = joint(body, `Tendril${i}`, [cos(ang) * 0.12 * sc, -0.04 * sc, sin(ang) * 0.12 * sc]);
    rod(g, i % 2 === 0 ? coreCol : brainCol, [0, 0, 0], [cos(ang) * 0.1 * sc, -0.44 * sc, sin(ang) * 0.1 * sc - 0.08 * sc], 0.036 * sc, 0.008 * sc, 5);
    tendrils.push(g);
  }
  // Front psionic mind-lances that project forward on Attack!
  const lances: T.Group[] = [];
  for (const s of SIDES) {
    const l = joint(body, `PsiLance${s > 0 ? "L" : "R"}`, [s * 0.16 * sc, 0.06 * sc, 0.16 * sc]);
    rod(l, coreCol, [0, 0, 0], [s * 0.06 * sc, -0.04 * sc, 0.34 * sc], 0.032 * sc, 0.006 * sc, 4);
    lances.push(l);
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

    body.position.set(0, bodyY + (idle ? 0.07 * sin(u) * sc : walk ? 0.14 * sc + 0.06 * sin(u * 2) * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.48 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set((walk ? 0.2 : 0) - 0.16 * load + 0.24 * strike - 0.16 * flinch + 0.18 * fall, idle ? 0.14 * sin(u) : 0, flinch * 0.2 + 0.16 * fall);
    body.scale.set(1 + fall * 0.18, 1 - fall * 0.56, 1 - fall * 0.2);

    for (let i = 0; i < tendrils.length; i++) {
      tendrils[i].rotation.set(0.22 * sin(u + i) * (1 - fall) + 1.2 * fall, 0, 0.22 * cos(u + i) * (1 - fall));
    }
    for (const l of lances) {
      l.scale.set(1, 1, 1 + strike * 0.8 - fall * 0.6);
      l.rotation.set(-0.2 * load + 0.18 * strike, 0, 0);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.44, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildAbolethPsionic(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.65;
  const hide = 0x2a4e64;
  const belly = 0x5c7c8c;
  const fin = 0x3b768c;
  const psiMat = lit(0x64ebff);
  const eyeMat = lit(0xff3696);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Elongated aquatic fish-aberration torso + glowing psionic dorsal crest!
  rock(body, hide, [0, 0.1 * sc, 0.04 * sc], [0.44 * sc, 0.28 * sc, 0.68 * sc], [0, 0, 0], true);
  rock(body, belly, [0, -0.08 * sc, 0.04 * sc], [0.36 * sc, 0.14 * sc, 0.58 * sc], [0, 0, 0], true);
  // Iconic 3 VERTICAL STACKED RUBY-MAGENTA EYES on the front brow!
  rock(body, eyeMat, [0, 0.24 * sc, 0.66 * sc], [0.068 * sc, 0.045 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(body, eyeMat, [0, 0.15 * sc, 0.71 * sc], [0.075 * sc, 0.048 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(body, eyeMat, [0, 0.06 * sc, 0.68 * sc], [0.065 * sc, 0.042 * sc, 0.04 * sc], [0, 0, 0], true);
  // Psionic crystal-frill along dorsal ridge!
  for (let i = 0; i < 5; i++) {
    const z = (0.36 - i * 0.22) * sc;
    rod(body, i % 2 === 0 ? psiMat : fin, [0, 0.32 * sc, z], [0, 0.56 * sc, z - 0.12 * sc], 0.045 * sc, 0.01 * sc, 5);
  }
  // Wide pectoral side fins
  for (const s of SIDES) {
    rock(body, fin, [s * 0.48 * sc, 0.04 * sc, 0.08 * sc], [0.28 * sc, 0.04 * sc, 0.26 * sc], [0, -s * 0.2, -s * 0.18], true);
  }

  // Sweeping multi-segment aquatic tail fluke
  const tailSegs: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.06 * sc, -0.62 * sc] : [0, 0, -0.36 * sc]);
    rod(seg, hide, [0, 0, 0], [0, 0.02 * sc, -0.38 * sc], (0.24 - i * 0.065) * sc, (0.17 - i * 0.05) * sc, 6);
    if (i === 2) {
      rock(seg, fin, [0, 0.04 * sc, -0.44 * sc], [0.04 * sc, 0.34 * sc, 0.26 * sc], [0, 0, 0], true);
    }
    tailSegs.push(seg);
    tp = seg;
  }

  // 4 long articulated whipping tentacles extending from sides of head!
  const tentacles: { side: -1 | 1; idx: number; base: T.Group; tip: T.Group }[] = [];
  for (const s of SIDES) {
    for (let k = 0; k < 2; k++) {
      const base = joint(body, `Tent${s > 0 ? "L" : "R"}${k}`, [s * (0.26 + k * 0.14) * sc, -0.02 * sc, (0.5 - k * 0.18) * sc]);
      rod(base, hide, [0, 0, 0], [s * 0.18 * sc, -0.08 * sc, 0.44 * sc], 0.065 * sc, 0.042 * sc, 5);
      const tip = joint(base, `TentTip${s > 0 ? "L" : "R"}${k}`, [s * 0.18 * sc, -0.08 * sc, 0.44 * sc]);
      rod(tip, psiMat, [0, 0, 0], [s * 0.04 * sc, -0.04 * sc, 0.48 * sc], 0.042 * sc, 0.012 * sc, 5);
      tentacles.push({ side: s, idx: k, base, tip });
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
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.04 * sin(u) * sc : walk ? 0.08 * sc + 0.05 * sin(u * 2) * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.12 * sc), (0.48 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.14 * load + 0.18 * strike - 0.14 * flinch, walk ? 0.14 * sin(u) : 0, flinch * 0.16 + 0.04 * fall);
    body.scale.set(1 + fall * 0.16, 1 - fall * 0.62, 1);

    for (let i = 0; i < tailSegs.length; i++) {
      tailSegs[i].rotation.set(0, (walk ? 0.36 : 0.16) * sin(u - i * 0.8) * (1 - fall), 0);
    }
    for (const tn of tentacles) {
      const ph = u + tn.idx * 1.4 + (tn.side > 0 ? PI : 0);
      tn.base.rotation.set(-0.28 * load + 0.16 * strike + 0.12 * sin(ph) * (1 - fall), tn.side * (0.28 * load - 0.24 * strike + 0.16 * cos(ph) * (1 - fall)), 0);
      tn.tip.rotation.set(-0.24 * load + 0.2 * strike, tn.side * (-0.2 * strike + 0.22 * sin(ph) * (1 - fall)), 0);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.24, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

type BuildResult = { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, (cue: number) => BuildResult> = {
  "green-hag": (cue) =>
    buildAberrantHumanoid({ scale: 0.98, skin: 0x4b6e49, dark: 0x334d32, cloth: 0x2c3826, eyeCol: 0xb6ff44, variant: "green-hag" }, cue),
  grimlock: (cue) =>
    buildAberrantHumanoid({ scale: 1.0, skin: 0x8e9296, dark: 0x62666b, cloth: 0x3b3028, variant: "grimlock" }, cue),
  "harpy-archer-7th-level-fighter": (cue) => buildHarpyArcher(cue),
  phthisic: (cue) =>
    buildAberrantHumanoid({ scale: 1.44, skin: 0x76889a, dark: 0x4d5d6e, cloth: 0x2e283b, eyeCol: 0xc26eff, variant: "phthisic" }, cue),
  sahuagin: (cue) =>
    buildAberrantHumanoid({ scale: 1.0, skin: 0x2c6858, dark: 0x1c453c, cloth: 0x243038, eyeCol: 0xffe042, variant: "sahuagin" }, cue),
  "sea-hag": (cue) =>
    buildAberrantHumanoid({ scale: 0.96, skin: 0x668b86, dark: 0x44635f, cloth: 0x26423a, eyeCol: 0xd8ff74, variant: "sea-hag" }, cue),
  unbodied: (cue) => buildUnbodied(cue),
  "aboleth-psionic": (cue) => buildAbolethPsionic(cue),
  athach: (cue) =>
    buildAberrantHumanoid({ scale: 1.98, skin: 0x5c6e56, dark: 0x3f4d3b, cloth: 0x463626, eyeCol: 0xffe248, variant: "athach" }, cue),
  choker: (cue) =>
    buildAberrantHumanoid({ scale: 0.74, skin: 0x6f6258, dark: 0x4b4139, cloth: 0x38312c, eyeCol: 0xffb838, variant: "choker" }, cue),
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [];
  for (const token of BESTIARIO_LOTE21_TOKENS) {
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
