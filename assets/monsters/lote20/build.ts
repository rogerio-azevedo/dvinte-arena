import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE20_TOKENS } from "../../../lib/minis/bestiario-lote20";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote20/manifest.json");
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

interface GolemStyle {
  scale: number;
  bodyCol: number;
  limbCol: number;
  accentCol: number;
  eyeCol: number;
  variant: "clay" | "flesh" | "psion" | "annis" | "derro" | "doppel";
}

function buildBipedConstructOrHumanoid(cfg: GolemStyle, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const eyeMat = lit(cfg.eyeCol);
  const bulk = cfg.variant === "clay" || cfg.variant === "flesh" || cfg.variant === "psion" ? 1.24 : cfg.variant === "derro" ? 1.05 : 0.92;
  const hunch = cfg.variant === "annis" ? 0.1 * sc : cfg.variant === "clay" || cfg.variant === "flesh" ? 0.05 * sc : 0.02 * sc;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.52 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, cfg.accentCol, [0, 0, 0], [0.18 * sc * bulk, 0.095 * sc, 0.14 * sc * bulk], [0, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  const torsoH = 0.46 * sc;
  rod(torso, cfg.bodyCol, [0, 0, 0], [0, torsoH, hunch], 0.18 * sc * bulk, 0.24 * sc * bulk, 7);

  if (cfg.variant === "clay") {
    // Terracotta loincloth + shoulder slabs + glowing Hebrew-inspired forehead/chest glyph
    rock(body, cfg.accentCol, [0, -0.14 * sc, 0.12 * sc], [0.14 * sc, 0.18 * sc, 0.04 * sc], [0.12, 0, 0], true);
    rock(torso, eyeMat, [0, torsoH * 0.62, hunch + 0.24 * sc], [0.065 * sc, 0.08 * sc, 0.03 * sc], [0, 0, 0], true);
    for (const s of SIDES) {
      rock(torso, cfg.limbCol, [s * 0.3 * sc, torsoH * 0.86, hunch], [0.13 * sc, 0.12 * sc, 0.13 * sc], [0, 0, -s * 0.2], true);
    }
  } else if (cfg.variant === "flesh") {
    // Patchwork mismatched shoulder + iron chest sutures + neck bolts!
    rock(torso, cfg.limbCol, [0.14 * sc, torsoH * 0.56, hunch + 0.14 * sc], [0.14 * sc, 0.18 * sc, 0.12 * sc], [0, 0, 0], true);
    for (let i = 0; i < 4; i++) {
      rod(torso, 0x383e46, [-0.04 * sc, (0.14 + i * 0.08) * sc, hunch + 0.24 * sc], [0.06 * sc, (0.16 + i * 0.08) * sc, hunch + 0.24 * sc], 0.015 * sc, 0.015 * sc, 4);
    }
    for (const s of SIDES) {
      rod(torso, 0x7e8896, [s * 0.1 * sc, torsoH + 0.02 * sc, hunch], [s * 0.22 * sc, torsoH + 0.02 * sc, hunch], 0.025 * sc, 0.025 * sc, 5);
    }
  } else if (cfg.variant === "psion") {
    // Faceted psychic crystal core + jagged crystalline shoulder shards!
    rock(torso, eyeMat, [0, torsoH * 0.58, hunch + 0.22 * sc], [0.09 * sc, 0.13 * sc, 0.06 * sc], [0, 0, PI * 0.25], true);
    for (const s of SIDES) {
      rod(torso, eyeMat, [s * 0.26 * sc, torsoH * 0.86, hunch], [s * 0.42 * sc, torsoH * 1.24, hunch - 0.08 * sc], 0.068 * sc, 0.012 * sc, 5);
      rod(torso, cfg.accentCol, [s * 0.22 * sc, torsoH * 0.72, hunch - 0.1 * sc], [s * 0.34 * sc, torsoH * 1.0, hunch - 0.22 * sc], 0.048 * sc, 0.01 * sc, 5);
    }
  } else if (cfg.variant === "annis") {
    // Tattered hag shawl & skirt
    rock(torso, cfg.accentCol, [0, torsoH * 0.46, hunch - 0.14 * sc], [0.24 * sc, 0.4 * sc, 0.045 * sc], [0.2, 0, 0], true);
    rock(body, cfg.accentCol, [0, -0.14 * sc, 0], [0.21 * sc, 0.22 * sc, 0.17 * sc], [0, 0, 0], true);
  } else if (cfg.variant === "derro") {
    // Dark Underdark vest & cloak
    rock(torso, cfg.accentCol, [0, torsoH * 0.42, -0.14 * sc], [0.22 * sc, 0.38 * sc, 0.04 * sc], [0.18, 0, 0], true);
  } else if (cfg.variant === "doppel") {
    // Half-shifting shadowy wisp trail on left shoulder
    rock(torso, cfg.accentCol, [0.18 * sc, torsoH * 0.46, -0.12 * sc], [0.14 * sc, 0.34 * sc, 0.036 * sc], [0.2, 0.25, -0.15], true);
  }

  const head = joint(torso, "Head", [0, torsoH + 0.05 * sc, hunch + 0.02 * sc]);
  if (cfg.variant === "psion") {
    rod(head, cfg.bodyCol, [0, 0, 0], [0, 0.28 * sc, 0], 0.12 * sc, 0.025 * sc, 5);
    rock(head, eyeMat, [0, 0.12 * sc, 0.11 * sc], [0.09 * sc, 0.03 * sc, 0.03 * sc], [0, 0, 0], true);
  } else if (cfg.variant === "clay") {
    rock(head, cfg.bodyCol, [0, 0.11 * sc, 0.02 * sc], [0.14 * sc, 0.15 * sc, 0.14 * sc], [0, 0, 0], true);
    rock(head, eyeMat, [0, 0.17 * sc, 0.155 * sc], [0.055 * sc, 0.035 * sc, 0.02 * sc], [0, 0, 0], true);
    for (const s of SIDES) rock(head, eyeMat, [s * 0.055 * sc, 0.11 * sc, 0.15 * sc], [0.024 * sc, 0.018 * sc, 0.015 * sc], [0, 0, 0], true);
  } else {
    rock(head, cfg.bodyCol, [0, 0.11 * sc, 0.02 * sc], [0.125 * sc, 0.135 * sc, 0.13 * sc], [0, 0, 0], true);
    if (cfg.variant === "annis") {
      // Wild tangled dark hag hair & hooked witch nose
      rock(head, 0x22252c, [0, 0.16 * sc, -0.05 * sc], [0.16 * sc, 0.14 * sc, 0.15 * sc], [-0.15, 0, 0], true);
      rod(head, cfg.bodyCol, [0, 0.1 * sc, 0.13 * sc], [0, 0.06 * sc, 0.22 * sc], 0.026 * sc, 0.008 * sc, 4);
    } else if (cfg.variant === "derro") {
      // Shock of wild yellow hair & short beard
      rock(head, 0xded280, [0, 0.2 * sc, -0.02 * sc], [0.16 * sc, 0.1 * sc, 0.15 * sc], [0, 0, 0], true);
      rock(head, 0xded280, [0, 0.01 * sc, 0.11 * sc], [0.08 * sc, 0.08 * sc, 0.05 * sc], [0, 0, 0], true);
    } else if (cfg.variant === "flesh") {
      rock(head, 0x222024, [0, 0.21 * sc, 0], [0.13 * sc, 0.05 * sc, 0.13 * sc], [0, 0, 0], true);
    }
    for (const s of SIDES) {
      rock(head, eyeMat, [s * 0.05 * sc, 0.12 * sc, 0.14 * sc], [0.025 * sc, 0.02 * sc, 0.016 * sc], [0, 0, 0], true);
    }
  }

  const armR = (cfg.variant === "clay" || cfg.variant === "flesh" || cfg.variant === "psion" ? 0.088 : 0.056) * sc;
  const armUpL = joint(torso, "ArmUpL", [0.27 * sc * bulk, torsoH * 0.84, hunch]);
  rod(armUpL, cfg.limbCol, [0, 0, 0], [0.05 * sc, -0.24 * sc, 0.06 * sc], armR, armR * 0.9, 6);
  const armLowL = joint(armUpL, "ArmLowL", [0.05 * sc, -0.24 * sc, 0.06 * sc]);
  rod(armLowL, cfg.limbCol, [0, 0, 0], [0, -0.22 * sc, 0.18 * sc], armR * 0.9, armR * 0.88, 6);

  const armUpR = joint(torso, "ArmUpR", [-0.27 * sc * bulk, torsoH * 0.84, hunch]);
  rod(armUpR, cfg.bodyCol, [0, 0, 0], [-0.05 * sc, -0.24 * sc, 0.06 * sc], armR, armR * 0.9, 6);
  const armLowR = joint(armUpR, "ArmLowR", [-0.05 * sc, -0.24 * sc, 0.06 * sc]);
  rod(armLowR, cfg.limbCol, [0, 0, 0], [0, -0.22 * sc, 0.18 * sc], armR * 0.9, armR * 0.88, 6);

  if (cfg.variant === "clay" || cfg.variant === "flesh" || cfg.variant === "psion") {
    const fistCol = cfg.variant === "psion" ? eyeMat : cfg.limbCol;
    rock(armLowL, fistCol, [0, -0.24 * sc, 0.22 * sc], [armR * 1.3, armR * 1.2, armR * 1.35], [0, 0, 0], true);
    rock(armLowR, fistCol, [0, -0.24 * sc, 0.22 * sc], [armR * 1.3, armR * 1.2, armR * 1.35], [0, 0, 0], true);
  } else if (cfg.variant === "annis") {
    for (const dx of [-0.032, 0, 0.032]) {
      rod(armLowL, 0x262a32, [dx * sc, -0.22 * sc, 0.18 * sc], [dx * sc, -0.28 * sc, 0.38 * sc], 0.015 * sc, 0.004 * sc, 4);
      rod(armLowR, 0x262a32, [dx * sc, -0.22 * sc, 0.18 * sc], [dx * sc, -0.28 * sc, 0.38 * sc], 0.015 * sc, 0.004 * sc, 4);
    }
  } else if (cfg.variant === "derro") {
    // Gleaming short sword in right hand
    rod(armLowR, 0x563c24, [0, -0.22 * sc, 0.16 * sc], [0, -0.18 * sc, 0.28 * sc], 0.025 * sc, 0.025 * sc, 5);
    rod(armLowR, 0xb8c4d2, [0, -0.18 * sc, 0.28 * sc], [0, 0.1 * sc, 0.72 * sc], 0.034 * sc, 0.008 * sc, 4);
  } else if (cfg.variant === "doppel") {
    for (const dx of [-0.022, 0, 0.022]) {
      rod(armLowL, cfg.limbCol, [dx * sc, -0.22 * sc, 0.18 * sc], [dx * sc, -0.26 * sc, 0.32 * sc], 0.012 * sc, 0.004 * sc, 4);
      rod(armLowR, cfg.limbCol, [dx * sc, -0.22 * sc, 0.18 * sc], [dx * sc, -0.26 * sc, 0.32 * sc], 0.012 * sc, 0.004 * sc, 4);
    }
  }

  const legR = (cfg.variant === "clay" || cfg.variant === "flesh" || cfg.variant === "psion" ? 0.095 : 0.064) * sc;
  const thighL = joint(body, "ThighL", [0.12 * sc * bulk, -0.04 * sc, 0]);
  rod(thighL, cfg.accentCol, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], legR, legR * 0.85, 6);
  const shinL = joint(thighL, "ShinL", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinL, cfg.limbCol, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], legR * 0.85, legR * 0.78, 6);
  rock(shinL, cfg.limbCol, [0, -0.24 * sc, 0.05 * sc], [legR * 1.05, 0.045 * sc, legR * 1.55], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.12 * sc * bulk, -0.04 * sc, 0]);
  rod(thighR, cfg.accentCol, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], legR, legR * 0.85, 6);
  const shinR = joint(thighR, "ShinR", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinR, cfg.bodyCol, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], legR * 0.85, legR * 0.78, 6);
  rock(shinR, cfg.bodyCol, [0, -0.24 * sc, 0.05 * sc], [legR * 1.05, 0.045 * sc, legR * 1.55], [0, 0, 0], true);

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
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    body.position.set(0, bodyY + (idle ? 0.018 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.38 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.16 * load + 0.26 * strike - 0.18 * flinch + 1.48 * fall, walk ? 0.08 * sin(u) : -0.18 * load + 0.24 * strike, flinch * 0.15 + 0.12 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.38);

    torso.rotation.set(-0.12 * load + 0.22 * strike + 0.05 * sin(u) * (1 - fall), -0.16 * load + 0.22 * strike, 0);
    head.rotation.set(-0.08 * load + 0.14 * strike - 0.16 * flinch - 0.24 * fall, 0.1 * sin(u) * (1 - fall), 0);

    const legSwing = walk ? 0.46 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.14 * strike + 0.12 * fall, 0, 0.12 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.55, 0, 0);
    thighR.rotation.set(-legSwing + 0.2 * strike + 0.12 * fall, 0, -0.12 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.55, 0, 0);

    const armWalk = walk ? 0.36 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.38 * load - 0.95 * strike - 0.35 * fall, 0, -0.18 - 0.42 * fall);
    armLowR.rotation.set(-0.28 - 0.32 * load + 0.38 * strike, 0, 0);
    const leftAtk = cfg.variant === "derro" ? 0.1 * load - 0.25 * strike : -1.1 * load - 0.88 * strike;
    armUpL.rotation.set(-armWalk + leftAtk - 0.35 * fall, 0, 0.18 + 0.42 * fall);
    armLowL.rotation.set(-0.28, 0, 0);

    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.08, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildHomunculus(impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 0.56;
  const skin = 0x829472;
  const dark = 0x546249;
  const wingCol = 0x5c4640;
  const eyeMat = lit(0xffb832);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rod(body, skin, [0, -0.14 * sc, 0], [0, 0.24 * sc, 0.04 * sc], 0.13 * sc, 0.15 * sc, 6);
  const head = joint(body, "Head", [0, 0.26 * sc, 0.06 * sc]);
  rock(head, skin, [0, 0.1 * sc, 0.02 * sc], [0.14 * sc, 0.13 * sc, 0.14 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, dark, [s * 0.12 * sc, 0.14 * sc, 0], [s * 0.28 * sc, 0.22 * sc, -0.06 * sc], 0.036 * sc, 0.008 * sc, 4);
    rock(head, eyeMat, [s * 0.06 * sc, 0.11 * sc, 0.15 * sc], [0.032 * sc, 0.026 * sc, 0.02 * sc], [0, 0, 0], true);
  }

  const wings: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Wing${s > 0 ? "L" : "R"}`, [s * 0.14 * sc, 0.16 * sc, -0.08 * sc]);
    rod(g, dark, [0, 0, 0], [s * 0.48 * sc, 0.28 * sc, -0.12 * sc], 0.026 * sc, 0.012 * sc, 4);
    plate(
      g,
      wingCol,
      [0, 0, 0],
      [
        [0, 0],
        [s * 0.48 * sc, 0.28 * sc],
        [s * 0.56 * sc, -0.08 * sc],
        [s * 0.22 * sc, -0.18 * sc],
        [0, -0.1 * sc],
      ],
      0.016 * sc,
      [0.2, 0, 0],
    );
    wings.push({ side: s, g });
  }

  const arms: T.Group[] = [];
  for (const s of SIDES) {
    const a = joint(body, `Arm${s > 0 ? "L" : "R"}`, [s * 0.16 * sc, 0.16 * sc, 0.06 * sc]);
    rod(a, skin, [0, 0, 0], [s * 0.04 * sc, -0.16 * sc, 0.16 * sc], 0.042 * sc, 0.028 * sc, 5);
    arms.push(a);
  }

  const tail = joint(body, "Tail", [0, -0.12 * sc, -0.1 * sc]);
  rod(tail, dark, [0, 0, 0], [0, -0.12 * sc, -0.34 * sc], 0.036 * sc, 0.012 * sc, 5);

  const legs: T.Group[] = [];
  for (const s of SIDES) {
    const l = joint(body, `Leg${s > 0 ? "L" : "R"}`, [s * 0.09 * sc, -0.14 * sc, 0]);
    rod(l, dark, [0, 0, 0], [0, -0.26 * sc, 0.02 * sc], 0.044 * sc, 0.03 * sc, 5);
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
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    body.position.set(0, bodyY + (idle ? 0.06 * sin(u) * sc : walk ? 0.12 * sc + 0.06 * sin(u * 2) * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.12 * sc), (0.44 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set((walk ? 0.26 : 0.08) - 0.22 * load + 0.34 * strike - 0.18 * flinch + 1.44 * fall, 0, flinch * 0.18 + 0.14 * fall);
    body.scale.set(1 + fall * 0.1, 1 - fall * 0.44, 1 - fall * 0.25);
    for (const w of wings) {
      w.g.rotation.set(0.15 * fall, 0, w.side * ((idle ? 0.35 * sin(u * 2) : walk ? 0.65 * sin(u * 3) : 0.4 * load - 0.55 * strike) * (1 - fall) - 0.5 * fall));
    }
    for (const a of arms) a.rotation.set(-0.8 * load - 0.85 * strike, 0, 0);
    tail.rotation.set(0.18 * sin(u) * (1 - fall), 0.28 * sin(u) * (1 - fall), 0);
    for (let i = 0; i < legs.length; i++) legs[i].rotation.set((i === 0 ? 1 : -1) * (walk ? 0.24 * sin(u) : 0) + 0.3 * fall, 0, 0);

    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.16, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildRetriever(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.65;
  const iron = 0x262932;
  const bronze = 0x8a3d28;
  const darkMetal = 0x16181f;
  const eyeFire = lit(0xff4222);
  const eyeCold = lit(0x42e0ff);
  const eyeBolt = lit(0xffe042);
  const eyeStone = lit(0x74ff44);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.62 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Heavy demonic armored spider-construct carapace + rear abdomen reactor
  rock(body, iron, [0, 0.06 * sc, 0.08 * sc], [0.42 * sc, 0.24 * sc, 0.48 * sc], [0, 0, 0], true);
  rock(body, bronze, [0, 0.24 * sc, 0.06 * sc], [0.34 * sc, 0.1 * sc, 0.38 * sc], [0, 0, 0], true);
  rock(body, darkMetal, [0, 0.16 * sc, -0.46 * sc], [0.46 * sc, 0.34 * sc, 0.42 * sc], [0.16, 0, 0], true);
  rock(body, bronze, [0, 0.36 * sc, -0.46 * sc], [0.3 * sc, 0.12 * sc, 0.28 * sc], [0.16, 0, 0], true);

  // Iconic 4-eye elemental optic array on the front carapace!
  rock(body, eyeFire, [-0.14 * sc, 0.14 * sc, 0.55 * sc], [0.055 * sc, 0.055 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(body, eyeCold, [-0.045 * sc, 0.18 * sc, 0.57 * sc], [0.055 * sc, 0.055 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(body, eyeBolt, [0.045 * sc, 0.18 * sc, 0.57 * sc], [0.055 * sc, 0.055 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(body, eyeStone, [0.14 * sc, 0.14 * sc, 0.55 * sc], [0.055 * sc, 0.055 * sc, 0.04 * sc], [0, 0, 0], true);

  // 2 front scythe-blade arms
  const claws: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Scythe${s > 0 ? "L" : "R"}`, [s * 0.32 * sc, 0.04 * sc, 0.42 * sc]);
    rod(g, bronze, [0, 0, 0], [s * 0.16 * sc, -0.14 * sc, 0.36 * sc], 0.068 * sc, 0.052 * sc, 6);
    rod(g, 0xb8c2ce, [s * 0.16 * sc, -0.14 * sc, 0.36 * sc], [s * 0.04 * sc, -0.32 * sc, 0.78 * sc], 0.055 * sc, 0.01 * sc, 5);
    claws.push({ side: s, g });
  }

  // 6 heavy mechanical spider legs
  const legs = [
    { name: "FR", side: -1, z: 0.3, idx: 0, hip: [-0.36 * sc, -0.02 * sc, 0.28 * sc] as Point, foot: [-0.76 * sc, 0, 0.46 * sc] as Point },
    { name: "FL", side: 1, z: 0.3, idx: 1, hip: [0.36 * sc, -0.02 * sc, 0.28 * sc] as Point, foot: [0.76 * sc, 0, 0.46 * sc] as Point },
    { name: "MR", side: -1, z: 0.0, idx: 2, hip: [-0.38 * sc, -0.02 * sc, -0.02 * sc] as Point, foot: [-0.84 * sc, 0, -0.02 * sc] as Point },
    { name: "ML", side: 1, z: 0.0, idx: 3, hip: [0.38 * sc, -0.02 * sc, -0.02 * sc] as Point, foot: [0.84 * sc, 0, -0.02 * sc] as Point },
    { name: "BR", side: -1, z: -0.3, idx: 4, hip: [-0.36 * sc, -0.02 * sc, -0.34 * sc] as Point, foot: [-0.74 * sc, 0, -0.52 * sc] as Point },
    { name: "BL", side: 1, z: -0.3, idx: 5, hip: [0.36 * sc, -0.02 * sc, -0.34 * sc] as Point, foot: [0.74 * sc, 0, -0.52 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    rod(upper, iron, [0, 0, 0], [0, 1, 0], 0.072 * sc, 0.056 * sc, 6);
    rod(lower, bronze, [0, 0, 0], [0, 1, 0], 0.056 * sc, 0.026 * sc, 6);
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

    body.position.set(0, bodyY + (idle ? 0.03 * sin(u) * sc : walk ? Math.abs(sin(u * 2)) * 0.05 * sc : 0.1 * load * sc) - 0.06 * flinch * sc - fall * (bodyY - 0.18 * sc), (0.48 * strike - 0.16 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.2 * load + 0.22 * strike - 0.14 * flinch + 0.12 * fall, 0, flinch * 0.14 + 0.16 * fall);
    body.scale.set(1 + fall * 0.1, 1 - fall * 0.52, 1);

    for (const c of claws) {
      c.g.rotation.set(-0.75 * load + 0.45 * strike + 0.08 * sin(u) * (1 - fall), c.side * (-0.2 * load + 0.25 * strike), c.side * fall * 0.5);
    }

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.idx % 2 === 0 ? 0 : PI);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.18 * sc;
        b.z -= cos(ph) * 0.2 * sc;
      }
      b.x += l.side * fall * 0.24 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.y += 0.36 * sc * (1 - fall * 0.75);
      m.x += l.side * 0.14 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.08, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildCentaurOrZelekhut(kind: "centaur" | "zelekhut", impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 1.24;
  const isZel = kind === "zelekhut";
  const horseCol = isZel ? 0xb48a3c : 0x824c28;
  const horseDark = isZel ? 0x3b404c : 0x4d2c16;
  const torsoCol = isZel ? 0xc8a048 : 0x3b663e;
  const skinCol = isZel ? 0x424854 : 0xc89a74;
  const eyeMat = lit(isZel ? 0x4ce0ff : 0xffe094);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.64 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Equine barrel torso + tail
  rod(body, horseCol, [0, 0.04 * sc, -0.44 * sc], [0, 0.08 * sc, 0.4 * sc], 0.22 * sc, 0.24 * sc, 7);
  const tail = joint(body, "Tail", [0, 0.08 * sc, -0.46 * sc]);
  rod(tail, horseDark, [0, 0, 0], [0, -0.34 * sc, -0.22 * sc], 0.065 * sc, 0.024 * sc, 5);

  // Upright humanoid upper torso rising from horse chest!
  const torso = joint(body, "Torso", [0, 0.18 * sc, 0.34 * sc]);
  rod(torso, torsoCol, [0, 0, 0], [0, 0.44 * sc, 0.02 * sc], 0.17 * sc, 0.22 * sc, 7);
  for (const s of SIDES) {
    rock(torso, isZel ? horseCol : horseDark, [s * 0.24 * sc, 0.38 * sc, 0.02 * sc], [0.1 * sc, 0.08 * sc, 0.1 * sc], [0, 0, -s * 0.2], true);
  }

  const head = joint(torso, "Head", [0, 0.48 * sc, 0.03 * sc]);
  rock(head, isZel ? horseCol : skinCol, [0, 0.11 * sc, 0.01 * sc], [0.12 * sc, 0.135 * sc, 0.125 * sc], [0, 0, 0], true);
  if (isZel) {
    // Crested Inevitable automaton helm + glowing blue visor
    rock(head, horseDark, [0, 0.24 * sc, -0.02 * sc], [0.035 * sc, 0.1 * sc, 0.16 * sc], [-0.15, 0, 0], true);
    rock(head, eyeMat, [0, 0.12 * sc, 0.135 * sc], [0.095 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
  } else {
    // Woodland dark hair + eyes
    rock(head, horseDark, [0, 0.16 * sc, -0.04 * sc], [0.13 * sc, 0.09 * sc, 0.14 * sc], [-0.15, 0, 0], true);
    for (const s of SIDES) rock(head, eyeMat, [s * 0.046 * sc, 0.11 * sc, 0.135 * sc], [0.02 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
  }

  // Sweeping golden metallic mechanical wings for Zelekhut!
  const wings: { side: -1 | 1; g: T.Group }[] = [];
  if (isZel) {
    for (const s of SIDES) {
      const g = joint(torso, `Wing${s > 0 ? "L" : "R"}`, [s * 0.18 * sc, 0.36 * sc, -0.14 * sc]);
      rod(g, horseDark, [0, 0, 0], [s * 0.56 * sc, 0.38 * sc, -0.22 * sc], 0.038 * sc, 0.024 * sc, 5);
      plate(
        g,
        0xd4ad4c,
        [0, 0, 0],
        [
          [0, 0],
          [s * 0.56 * sc, 0.38 * sc],
          [s * 0.88 * sc, 0.08 * sc],
          [s * 0.44 * sc, -0.2 * sc],
          [0, -0.12 * sc],
        ],
        0.022 * sc,
        [0.2, 0, 0],
      );
      wings.push({ side: s, g });
    }
  }

  // Arms + weapon (Spiked chain for Zelekhut, Longsword + wooden buckler for Centaur)
  const armUpL = joint(torso, "ArmUpL", [0.24 * sc, 0.38 * sc, 0.02 * sc]);
  rod(armUpL, skinCol, [0, 0, 0], [0.04 * sc, -0.22 * sc, 0.08 * sc], 0.056 * sc, 0.046 * sc, 5);
  const armLowL = joint(armUpL, "ArmLowL", [0.04 * sc, -0.22 * sc, 0.08 * sc]);
  rod(armLowL, isZel ? horseCol : skinCol, [0, 0, 0], [0, -0.16 * sc, 0.18 * sc], 0.048 * sc, 0.042 * sc, 5);
  if (!isZel) {
    rock(armLowL, 0x6f4b2a, [0.08 * sc, -0.14 * sc, 0.2 * sc], [0.04 * sc, 0.18 * sc, 0.18 * sc], [0, 0.25, 0], true);
  } else {
    // Second spiked chain coil on left forearm
    rod(armLowL, 0x727c88, [0, -0.16 * sc, 0.18 * sc], [0, -0.06 * sc, 0.62 * sc], 0.024 * sc, 0.018 * sc, 5);
    rock(armLowL, eyeMat, [0, -0.06 * sc, 0.64 * sc], [0.048 * sc, 0.048 * sc, 0.048 * sc], [0, 0, 0], true);
  }

  const armUpR = joint(torso, "ArmUpR", [-0.24 * sc, 0.38 * sc, 0.02 * sc]);
  rod(armUpR, skinCol, [0, 0, 0], [-0.04 * sc, -0.22 * sc, 0.08 * sc], 0.056 * sc, 0.046 * sc, 5);
  const armLowR = joint(armUpR, "ArmLowR", [-0.04 * sc, -0.22 * sc, 0.08 * sc]);
  rod(armLowR, isZel ? horseCol : skinCol, [0, 0, 0], [0, -0.16 * sc, 0.18 * sc], 0.048 * sc, 0.042 * sc, 5);
  if (isZel) {
    // Articulated spiked chain with glowing tip!
    rod(armLowR, 0x727c88, [0, -0.16 * sc, 0.18 * sc], [0, 0.1 * sc, 0.88 * sc], 0.026 * sc, 0.018 * sc, 5);
    rock(armLowR, eyeMat, [0, 0.1 * sc, 0.9 * sc], [0.058 * sc, 0.058 * sc, 0.058 * sc], [0, 0, 0], true);
  } else {
    // Steel longsword
    rod(armLowR, 0x5c3c22, [0, -0.16 * sc, 0.16 * sc], [0, -0.12 * sc, 0.28 * sc], 0.025 * sc, 0.025 * sc, 5);
    rod(armLowR, 0xc8d2de, [0, -0.12 * sc, 0.28 * sc], [0, 0.26 * sc, 0.88 * sc], 0.036 * sc, 0.008 * sc, 4);
  }

  // 4 articulated equine legs
  const legs = [
    { name: "FR", side: -1, front: true, hip: [-0.2 * sc, -0.06 * sc, 0.32 * sc] as Point, foot: [-0.22 * sc, 0, 0.36 * sc] as Point },
    { name: "FL", side: 1, front: true, hip: [0.2 * sc, -0.06 * sc, 0.32 * sc] as Point, foot: [0.22 * sc, 0, 0.36 * sc] as Point },
    { name: "BR", side: -1, front: false, hip: [-0.2 * sc, -0.06 * sc, -0.36 * sc] as Point, foot: [-0.22 * sc, 0, -0.38 * sc] as Point },
    { name: "BL", side: 1, front: false, hip: [0.2 * sc, -0.06 * sc, -0.36 * sc] as Point, foot: [0.22 * sc, 0, -0.38 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, horseCol, [0, 0, 0], [0, 1, 0], 0.068 * sc, 0.048 * sc, 6);
    rod(lower, horseDark, [0, 0, 0], [0, 1, 0], 0.048 * sc, 0.038 * sc, 6);
    rock(foot, horseDark, [0, 0.03 * sc, 0.03 * sc], [0.056 * sc, 0.035 * sc, 0.075 * sc], [0, 0, 0], true);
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

    body.position.set(0, bodyY + (idle ? 0.025 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.06 * sc : 0.08 * load * sc) - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.44 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.22 * load + 0.22 * strike - 0.14 * flinch + 0.24 * fall, 0, flinch * 0.14 + 0.18 * fall);
    body.scale.set(1 + fall * 0.08, 1 - fall * 0.56, 1);

    torso.rotation.set(-0.14 * load + 0.26 * strike + 0.04 * sin(u) * (1 - fall) + 1.15 * fall, -0.18 * load + 0.24 * strike, 0);
    head.rotation.set(-0.08 * load + 0.14 * strike - 0.22 * fall, 0.1 * sin(u) * (1 - fall), 0);
    armUpR.rotation.set(-1.35 * load - 0.9 * strike - 0.3 * fall, 0, -0.18 - 0.4 * fall);
    armLowR.rotation.set(-0.25 - 0.3 * load + 0.38 * strike, 0, 0);
    armUpL.rotation.set(isZel ? -0.95 * load - 0.8 * strike : 0.1 * load - 0.2 * strike, 0, 0.18 + 0.4 * fall);
    tail.rotation.set(0.14 * sin(u) * (1 - fall), 0.24 * sin(u) * (1 - fall), 0);
    for (const w of wings) {
      w.g.rotation.set(0.35 * fall, 0, w.side * ((idle ? 0.15 * sin(u) : walk ? 0.42 * sin(u) : 0.3 * load - 0.45 * strike) * (1 - fall) - 0.55 * fall));
    }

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
        b.y += 0.22 * sc * load;
        b.z += 0.24 * sc * strike;
      }
      b.x += l.side * fall * 0.35 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.z -= 0.12 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, fall * 1.1);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

type BuildResult = { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, (cue: number) => BuildResult> = {
  "clay-golem": (cue) =>
    buildBipedConstructOrHumanoid(
      { scale: 1.48, bodyCol: 0x9c6244, limbCol: 0x7e4a30, accentCol: 0x5c3622, eyeCol: 0xffc83c, variant: "clay" },
      cue,
    ),
  "flesh-golem": (cue) =>
    buildBipedConstructOrHumanoid(
      { scale: 1.46, bodyCol: 0x8e9a86, limbCol: 0x9c8886, accentCol: 0x3b3836, eyeCol: 0x62dcff, variant: "flesh" },
      cue,
    ),
  homunculus: (cue) => buildHomunculus(cue),
  "psion-killer": (cue) =>
    buildBipedConstructOrHumanoid(
      { scale: 1.48, bodyCol: 0x453270, limbCol: 0x5c448e, accentCol: 0x2a1d48, eyeCol: 0x58e8ff, variant: "psion" },
      cue,
    ),
  retriever: (cue) => buildRetriever(cue),
  zelekhut: (cue) => buildCentaurOrZelekhut("zelekhut", cue),
  annis: (cue) =>
    buildBipedConstructOrHumanoid(
      { scale: 1.42, bodyCol: 0x404a64, limbCol: 0x31394f, accentCol: 0x2c362e, eyeCol: 0xffe244, variant: "annis" },
      cue,
    ),
  centaur: (cue) => buildCentaurOrZelekhut("centaur", cue),
  derro: (cue) =>
    buildBipedConstructOrHumanoid(
      { scale: 0.72, bodyCol: 0x9ab6ca, limbCol: 0x829eb4, accentCol: 0x382e3e, eyeCol: 0xf4f8ff, variant: "derro" },
      cue,
    ),
  doppelganger: (cue) =>
    buildBipedConstructOrHumanoid(
      { scale: 0.98, bodyCol: 0x9da2a8, limbCol: 0x868b92, accentCol: 0x4a4f5c, eyeCol: 0xede282, variant: "doppel" },
      cue,
    ),
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [];
  for (const token of BESTIARIO_LOTE20_TOKENS) {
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
