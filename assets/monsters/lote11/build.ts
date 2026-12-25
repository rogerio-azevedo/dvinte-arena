import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE11_TOKENS } from "../../../lib/minis/bestiario-lote11";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animateBiped, buildBiped, optimizeBipedGeometry, type BipedConfig } from "./biped";
import { animateLote11Beast } from "./motion";

const SIDES = [-1, 1] as const;

export interface QuadLegRig {
  side: -1 | 1;
  rear: boolean;
  hip: Point;
  footRest: Point;
  upper: T.Group;
  lower: T.Group;
  foot: T.Group;
}

export interface Lote11BeastRig {
  id: string;
  family: "quad" | "spider-eater" | "yrthak";
  root: T.Group;
  body: T.Group;
  neck?: T.Group;
  head?: T.Group;
  jaw?: T.Group;
  tail: T.Group[];
  quadLegs: QuadLegRig[];
  spiderLegs: { side: -1 | 1; index: number; baseYaw: number; hip: T.Group; knee: T.Group }[];
  wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[];
  bodyY: number;
  collapseY: number;
  collapseRoll: number;
}

function addQuadLegs(
  root: T.Group,
  rock: ReturnType<typeof sculpt>["rock"],
  rod: ReturnType<typeof sculpt>["rod"],
  coat: number,
  footCol: number,
  sc: number,
  bw: number,
  bh: number,
  bl: number,
  legR: number,
  spread = 0.74,
): QuadLegRig[] {
  const quadLegs: QuadLegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [-bw * spread, 0, bl * 0.62] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [bw * spread, 0, bl * 0.62] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [-bw * spread, 0, -bl * 0.62] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [bw * spread, 0, -bl * 0.62] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.94, 6);
    rod(lower, coat, [0, 0, 0], [0, 1, 0], legR * 0.92, legR * 0.74, 6);
    rock(foot, footCol, [0, 0.032 * sc, 0.02 * sc], [legR * 1.15, 0.035 * sc, legR * 1.35], [0, 0, 0], true);
    quadLegs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }
  return quadLegs;
}

function buildShockerLizard(): Lote11BeastRig {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.74;
  const scales = 0x2a6a82;
  const belly = 0x9cd2de;
  const spark = lit(0x4cf6ff);
  const eyeCol = lit(0xfff066);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.26 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.18 * sc;
  const bh = 0.13 * sc;
  const bl = 0.44 * sc;

  rock(body, scales, [0, 0, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, belly, [0, -bh * 0.42, 0], [bw * 0.8, bh * 0.5, bl * 0.82], [0, 0, 0], true);
  for (let i = 0; i < 4; i++) {
    rod(body, spark, [0, bh * 0.7, (0.28 - i * 0.18) * sc], [0, bh * 1.8, (0.22 - i * 0.18) * sc], 0.026 * sc, 0.006 * sc, 4);
  }

  const neck = joint(body, "Neck", [0, 0.04 * sc, bl * 0.78]);
  rod(neck, scales, [0, 0, 0], [0, 0.09 * sc, 0.18 * sc], 0.11 * sc, 0.095 * sc, 6);
  const head = joint(neck, "Head", [0, 0.09 * sc, 0.18 * sc]);
  rock(head, scales, [0, 0.02 * sc, 0.08 * sc], [0.115 * sc, 0.08 * sc, 0.15 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, spark, [s * 0.08 * sc, 0.06 * sc, 0.02 * sc], [s * 0.19 * sc, 0.2 * sc, -0.06 * sc], 0.022 * sc, 0.005 * sc, 4);
    rock(head, eyeCol, [s * 0.075 * sc, 0.05 * sc, 0.12 * sc], [0.022 * sc, 0.018 * sc, 0.016 * sc], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.02 * sc, 0.04 * sc]);
  rock(jaw, belly, [0, -0.02 * sc, 0.08 * sc], [0.09 * sc, 0.032 * sc, 0.13 * sc], [0, 0, 0], true);

  const tail: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0, -bl * 0.82] : [0, -0.01 * sc, -0.24 * sc]);
    rod(seg, scales, [0, 0, 0], [0, -0.01 * sc, -0.26 * sc], (0.09 - i * 0.024) * sc, (0.068 - i * 0.02) * sc, 5);
    rod(seg, spark, [0, (0.06 - i * 0.014) * sc, -0.1 * sc], [0, (0.14 - i * 0.03) * sc, -0.15 * sc], 0.018 * sc, 0.004 * sc, 4);
    tail.push(seg);
    tp = seg;
  }

  const quadLegs = addQuadLegs(root, rock, rod, scales, belly, sc, bw, bh, bl, 0.048 * sc, 1.32);
  finish();
  optimizeBipedGeometry(root);
  return { id: "shocker-lizard", family: "quad", root, body, neck, head, jaw, tail, quadLegs, spiderLegs: [], wings: [], bodyY, collapseY: 0.08 * sc, collapseRoll: 0.15 };
}

function buildSpiderEater(): Lote11BeastRig {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 1.08;
  const chitin = 0x26344c;
  const amber = 0xd68a24;
  const dark = 0x161c2a;
  const wingCol = 0x9ecce6;
  const eyeCol = lit(0xff5222);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.64 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Thorax
  rock(body, chitin, [0, 0.04 * sc, 0.06 * sc], [0.24 * sc, 0.2 * sc, 0.34 * sc], [0, 0, 0], true);
  rock(body, amber, [0, 0.14 * sc, 0.06 * sc], [0.18 * sc, 0.08 * sc, 0.24 * sc], [0, 0, 0], true);

  // Wasp-spider head + mandibles
  const head = joint(body, "Head", [0, 0.06 * sc, 0.36 * sc]);
  rock(head, chitin, [0, 0.02 * sc, 0.08 * sc], [0.18 * sc, 0.15 * sc, 0.17 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeCol, [s * 0.1 * sc, 0.06 * sc, 0.18 * sc], [0.045 * sc, 0.052 * sc, 0.036 * sc], [0, 0, 0], true);
    rod(head, dark, [s * 0.06 * sc, -0.05 * sc, 0.18 * sc], [s * 0.04 * sc, -0.15 * sc, 0.34 * sc], 0.032 * sc, 0.008 * sc, 5);
    rod(head, dark, [s * 0.05 * sc, 0.12 * sc, 0.16 * sc], [s * 0.14 * sc, 0.28 * sc, 0.32 * sc], 0.014 * sc, 0.005 * sc, 4);
  }

  // Bulbous striped wasp abdomen + stinger
  const tail: T.Group[] = [];
  const abd = joint(body, "Tail0", [0, 0.02 * sc, -0.22 * sc]);
  rock(abd, chitin, [0, -0.02 * sc, -0.26 * sc], [0.28 * sc, 0.24 * sc, 0.36 * sc], [-0.15, 0, 0], true);
  rock(abd, amber, [0, 0.02 * sc, -0.2 * sc], [0.3 * sc, 0.14 * sc, 0.1 * sc], [0, 0, 0], true);
  rock(abd, amber, [0, -0.02 * sc, -0.36 * sc], [0.26 * sc, 0.12 * sc, 0.09 * sc], [0, 0, 0], true);
  rod(abd, dark, [0, -0.06 * sc, -0.56 * sc], [0, -0.14 * sc, -0.82 * sc], 0.045 * sc, 0.008 * sc, 5);
  tail.push(abd);

  // 8 chitin legs
  const spiderLegs: Lote11BeastRig["spiderLegs"] = [];
  const yaws = [0.62, 0.2, -0.22, -0.62];
  for (const side of SIDES) {
    for (let idx = 0; idx < 4; idx++) {
      const zOff = (0.24 - idx * 0.13) * sc;
      const baseYaw = side * yaws[idx];
      const hip = joint(body, `LegHip${side > 0 ? "L" : "R"}${idx}`, [side * 0.2 * sc, -0.06 * sc, zOff]);
      hip.rotation.y = baseYaw;
      rod(hip, dark, [0, 0, 0], [side * 0.34 * sc, 0.12 * sc, 0], 0.032 * sc, 0.022 * sc, 5);
      const knee = joint(hip, `LegKnee${side > 0 ? "L" : "R"}${idx}`, [side * 0.34 * sc, 0.12 * sc, 0]);
      rod(knee, chitin, [0, 0, 0], [side * 0.28 * sc, -0.72 * sc, 0], 0.022 * sc, 0.01 * sc, 5);
      spiderLegs.push({ side, index: idx, baseYaw, hip, knee });
    }
  }

  // 2 pairs of sweeping translucent insectoid wings
  const wings: Lote11BeastRig["wings"] = [];
  for (const side of SIDES) {
    const arm = joint(body, `WingArm${side > 0 ? "L" : "R"}`, [side * 0.16 * sc, 0.18 * sc, 0.08 * sc]);
    rod(arm, dark, [0, 0, 0], [side * 0.56 * sc, 0.2 * sc, -0.06 * sc], 0.022 * sc, 0.012 * sc, 4);
    plate(arm, wingCol, [0, 0, -0.02 * sc], [[0, 0], [side * 0.56 * sc, 0.2 * sc], [side * 0.44 * sc, -0.22 * sc], [0, -0.18 * sc]], 0.016 * sc, [0.08, 0, 0]);
    const fan = joint(arm, `WingFan${side > 0 ? "L" : "R"}`, [side * 0.56 * sc, 0.2 * sc, -0.06 * sc]);
    plate(fan, wingCol, [0, 0, -0.02 * sc], [[0, 0], [side * 0.58 * sc, 0.12 * sc], [side * 0.42 * sc, -0.28 * sc], [0, -0.28 * sc]], 0.014 * sc, [0.06, 0, 0]);
    wings.push({ side, arm, fan });
  }

  finish();
  optimizeBipedGeometry(root);
  return { id: "spider-eater", family: "spider-eater", root, body, head, tail, quadLegs: [], spiderLegs, wings, bodyY, collapseY: 0.22 * sc, collapseRoll: 0.14 };
}

function buildUnicorn(): Lote11BeastRig {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.18;
  const coat = 0xf4f6fa;
  const mane = 0xdce4f0;
  const horn = 0xf2d278;
  const hoof = 0xc8b48a;
  const eyeCol = lit(0x66ccff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.64 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.24 * sc;
  const bh = 0.23 * sc;
  const bl = 0.58 * sc;

  rock(body, coat, [0, 0, 0], [bw, bh, bl], [0, 0, 0], true);
  const neck = joint(body, "Neck", [0, 0.14 * sc, bl * 0.68]);
  rod(neck, coat, [0, 0, 0], [0, 0.42 * sc, 0.2 * sc], 0.14 * sc, 0.1 * sc, 7);
  rod(neck, mane, [0, 0.06 * sc, -0.08 * sc], [0, 0.44 * sc, 0.1 * sc], 0.075 * sc, 0.05 * sc, 5);

  const head = joint(neck, "Head", [0, 0.44 * sc, 0.22 * sc]);
  rock(head, coat, [0, 0.02 * sc, 0.08 * sc], [0.1 * sc, 0.11 * sc, 0.18 * sc], [0.16, 0, 0], true);
  rod(head, coat, [0, -0.02 * sc, 0.18 * sc], [0, -0.09 * sc, 0.34 * sc], 0.07 * sc, 0.048 * sc, 6);
  // Goatee beard
  rod(head, mane, [0, -0.08 * sc, 0.22 * sc], [0, -0.22 * sc, 0.24 * sc], 0.038 * sc, 0.012 * sc, 5);
  // Prominent spiraled golden-ivory horn!
  rod(head, horn, [0, 0.09 * sc, 0.16 * sc], [0, 0.28 * sc, 0.62 * sc], 0.036 * sc, 0.007 * sc, 7);
  for (const s of SIDES) {
    rod(head, coat, [s * 0.065 * sc, 0.1 * sc, 0.02 * sc], [s * 0.09 * sc, 0.22 * sc, 0.04 * sc], 0.026 * sc, 0.007 * sc, 4);
    rock(head, eyeCol, [s * 0.078 * sc, 0.04 * sc, 0.14 * sc], [0.018 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
  }

  const tail: T.Group[] = [];
  const t0 = joint(body, "Tail0", [0, 0.06 * sc, -bl * 0.84]);
  rod(t0, coat, [0, 0, 0], [0, -0.22 * sc, -0.18 * sc], 0.042 * sc, 0.028 * sc, 5);
  const t1 = joint(t0, "Tail1", [0, -0.22 * sc, -0.18 * sc]);
  rod(t1, mane, [0, 0, 0], [0, -0.22 * sc, -0.14 * sc], 0.065 * sc, 0.032 * sc, 6);
  tail.push(t0, t1);

  const quadLegs = addQuadLegs(root, rock, rod, coat, hoof, sc, bw, bh, bl, 0.062 * sc, 0.72);
  finish();
  optimizeBipedGeometry(root);
  return { id: "unicorn", family: "quad", root, body, neck, head, tail, quadLegs, spiderLegs: [], wings: [], bodyY, collapseY: 0.16 * sc, collapseRoll: 0.14 };
}

function buildWinterWolf(): Lote11BeastRig {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.12;
  const fur = 0xe6eff8;
  const ice = 0x9ec8e8;
  const dark = 0x4b6278;
  const eyeCol = lit(0x4cf6ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.5 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.23 * sc;
  const bh = 0.22 * sc;
  const bl = 0.56 * sc;

  rock(body, fur, [0, 0, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, ice, [0, 0.12 * sc, bl * 0.36], [bw * 1.12, bh * 0.85, 0.28 * sc], [0, 0, 0], true);
  for (let i = 0; i < 3; i++) {
    rod(body, ice, [0, bh * 0.9, (0.3 - i * 0.22) * sc], [0, bh * 1.5, (0.18 - i * 0.22) * sc], 0.038 * sc, 0.008 * sc, 4);
  }

  const neck = joint(body, "Neck", [0, 0.1 * sc, bl * 0.72]);
  rod(neck, fur, [0, 0, 0], [0, 0.22 * sc, 0.2 * sc], 0.16 * sc, 0.125 * sc, 7);
  const head = joint(neck, "Head", [0, 0.22 * sc, 0.2 * sc]);
  rock(head, fur, [0, 0.02 * sc, 0.06 * sc], [0.135 * sc, 0.12 * sc, 0.15 * sc], [0, 0, 0], true);
  rod(head, fur, [0, 0, 0.14 * sc], [0, -0.02 * sc, 0.32 * sc], 0.08 * sc, 0.048 * sc, 6);
  rock(head, dark, [0, 0, 0.33 * sc], [0.032 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, fur, [s * 0.085 * sc, 0.1 * sc, 0], [s * 0.115 * sc, 0.24 * sc, -0.02 * sc], 0.036 * sc, 0.008 * sc, 5);
    rock(head, eyeCol, [s * 0.072 * sc, 0.06 * sc, 0.15 * sc], [0.022 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.04 * sc, 0.08 * sc]);
  rod(jaw, ice, [0, -0.02 * sc, 0], [0, -0.03 * sc, 0.22 * sc], 0.062 * sc, 0.036 * sc, 5);

  const tail: T.Group[] = [];
  const t0 = joint(body, "Tail0", [0, 0.04 * sc, -bl * 0.8]);
  rod(t0, fur, [0, 0, 0], [0, -0.08 * sc, -0.26 * sc], 0.085 * sc, 0.068 * sc, 6);
  const t1 = joint(t0, "Tail1", [0, -0.08 * sc, -0.26 * sc]);
  rod(t1, ice, [0, 0, 0], [0, -0.1 * sc, -0.24 * sc], 0.068 * sc, 0.024 * sc, 6);
  tail.push(t0, t1);

  const quadLegs = addQuadLegs(root, rock, rod, fur, dark, sc, bw, bh, bl, 0.065 * sc, 0.76);
  finish();
  optimizeBipedGeometry(root);
  return { id: "winter-wolf", family: "quad", root, body, neck, head, jaw, tail, quadLegs, spiderLegs: [], wings: [], bodyY, collapseY: 0.15 * sc, collapseRoll: 0.14 };
}

function buildYrthak(): Lote11BeastRig {
  const { rock, rod, plate, finish } = sculpt();
  const sc = 1.24;
  const hide = 0x5c7246;
  const bronze = 0x9c7b42;
  const wingMem = 0x7c8a52;
  const bone = 0xdad0b2;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.66 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.28 * sc;
  const bh = 0.25 * sc;
  const bl = 0.56 * sc;

  rock(body, hide, [0, 0.04 * sc, 0], [bw, bh, bl], [0.12, 0, 0], true);
  rock(body, bronze, [0, -bh * 0.42, 0.04 * sc], [bw * 0.84, bh * 0.5, bl * 0.8], [0.12, 0, 0], true);

  // Long muscular neck + blind eyeless head with HUGE sonic lance horn!
  const neck = joint(body, "Neck", [0, 0.16 * sc, bl * 0.62]);
  rod(neck, hide, [0, 0, 0], [0, 0.34 * sc, 0.28 * sc], 0.15 * sc, 0.11 * sc, 7);
  const head = joint(neck, "Head", [0, 0.34 * sc, 0.28 * sc]);
  rock(head, hide, [0, 0.02 * sc, 0.1 * sc], [0.13 * sc, 0.11 * sc, 0.22 * sc], [0, 0, 0], true);
  // Iconic massive smooth sonic horn projecting forward/upward from brow
  rod(head, bronze, [0, 0.1 * sc, 0.04 * sc], [0, 0.24 * sc, 0.66 * sc], 0.072 * sc, 0.014 * sc, 7);
  // Swept-back crest
  rod(head, hide, [0, 0.08 * sc, -0.02 * sc], [0, 0.16 * sc, -0.34 * sc], 0.065 * sc, 0.018 * sc, 5);
  const jaw = joint(head, "Jaw", [0, -0.05 * sc, 0.06 * sc]);
  rod(jaw, bronze, [0, -0.02 * sc, 0], [0, -0.04 * sc, 0.28 * sc], 0.085 * sc, 0.044 * sc, 6);
  for (const s of SIDES) {
    rod(head, bone, [s * 0.06 * sc, -0.02 * sc, 0.24 * sc], [s * 0.055 * sc, -0.09 * sc, 0.25 * sc], 0.016 * sc, 0.005 * sc, 4);
  }

  // Long spiked tail
  const tail: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, -0.04 * sc, -bl * 0.78] : [0, -0.04 * sc, -0.34 * sc]);
    rod(seg, hide, [0, 0, 0], [0, -0.04 * sc, -0.36 * sc], (0.11 - i * 0.026) * sc, (0.085 - i * 0.024) * sc, 6);
    if (i === 2) {
      rock(seg, bronze, [0, -0.04 * sc, -0.4 * sc], [0.14 * sc, 0.04 * sc, 0.18 * sc], [0, 0, 0], true);
    }
    tail.push(seg);
    tp = seg;
  }

  // Sweeping pterosaur/wyvern wings (swept BACKWARD via positive side * yaw in motion!)
  const wings: Lote11BeastRig["wings"] = [];
  for (const side of SIDES) {
    const arm = joint(body, `WingArm${side > 0 ? "L" : "R"}`, [side * bw * 0.85, bh * 0.56, bl * 0.24]);
    rod(arm, hide, [0, 0, 0], [side * 0.74 * sc, 0.34 * sc, -0.08 * sc], 0.062 * sc, 0.042 * sc, 6);
    plate(arm, wingMem, [0, 0, -0.02 * sc], [[0, 0], [side * 0.74 * sc, 0.34 * sc], [side * 0.58 * sc, -0.34 * sc], [0, -0.28 * sc]], 0.024 * sc, [0.1, 0, 0]);
    const fan = joint(arm, `WingFan${side > 0 ? "L" : "R"}`, [side * 0.74 * sc, 0.34 * sc, -0.08 * sc]);
    rod(fan, hide, [0, 0, 0], [side * 0.84 * sc, 0.2 * sc, -0.08 * sc], 0.04 * sc, 0.016 * sc, 5);
    plate(fan, wingMem, [0, 0, -0.02 * sc], [[0, 0], [side * 0.84 * sc, 0.2 * sc], [side * 0.56 * sc, -0.42 * sc], [0, -0.44 * sc]], 0.022 * sc, [0.06, 0, 0]);
    wings.push({ side, arm, fan });
  }

  // Hind wyvern legs
  const quadLegs: QuadLegRig[] = [];
  for (const def of [
    { name: "BR", side: -1 as const, hip: [-bw * 0.76, -bh * 0.32, -bl * 0.2] as Point, foot: [-bw * 0.96, 0, -bl * 0.08] as Point },
    { name: "BL", side: 1 as const, hip: [bw * 0.76, -bh * 0.32, -bl * 0.2] as Point, foot: [bw * 0.96, 0, -bl * 0.08] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, hide, [0, 0, 0], [0, 1, 0], 0.095 * sc, 0.072 * sc, 6);
    rod(lower, hide, [0, 0, 0], [0, 1, 0], 0.07 * sc, 0.052 * sc, 6);
    rock(foot, bone, [0, 0.04 * sc, 0.04 * sc], [0.085 * sc, 0.042 * sc, 0.13 * sc], [0, 0, 0], true);
    quadLegs.push({ side: def.side, rear: true, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeBipedGeometry(root);
  return { id: "yrthak", family: "yrthak", root, body, neck, head, jaw, tail, quadLegs, spiderLegs: [], wings, bodyY, collapseY: 0.22 * sc, collapseRoll: 0.1 };
}

function buildDireRat(): Lote11BeastRig {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.76;
  const fur = 0x48403c;
  const dark = 0x2c2624;
  const pink = 0xc68a8a;
  const eyeCol = lit(0xff3824);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.28 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.2 * sc;
  const bh = 0.19 * sc;
  const bl = 0.42 * sc;

  rock(body, fur, [0, 0.04 * sc, -0.02 * sc], [bw, bh * 1.12, bl], [0.1, 0, 0], true);
  rock(body, dark, [0, bh * 0.9, -0.02 * sc], [bw * 0.65, 0.08 * sc, bl * 0.78], [0.1, 0, 0], true);

  const neck = joint(body, "Neck", [0, 0.02 * sc, bl * 0.74]);
  rod(neck, fur, [0, 0, 0], [0, 0.04 * sc, 0.14 * sc], 0.12 * sc, 0.1 * sc, 6);
  const head = joint(neck, "Head", [0, 0.04 * sc, 0.14 * sc]);
  rock(head, fur, [0, 0.02 * sc, 0.05 * sc], [0.115 * sc, 0.1 * sc, 0.14 * sc], [0, 0, 0], true);
  rod(head, fur, [0, 0, 0.12 * sc], [0, -0.02 * sc, 0.28 * sc], 0.072 * sc, 0.028 * sc, 6);
  rock(head, pink, [0, -0.018 * sc, 0.29 * sc], [0.024 * sc, 0.02 * sc, 0.02 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, pink, [s * 0.095 * sc, 0.12 * sc, -0.01 * sc], [0.056 * sc, 0.068 * sc, 0.026 * sc], [0, s * 0.25, -s * 0.3], true);
    rock(head, eyeCol, [s * 0.062 * sc, 0.05 * sc, 0.14 * sc], [0.022 * sc, 0.018 * sc, 0.016 * sc], [0, 0, 0], true);
    rod(head, 0xe8dd96, [s * 0.022 * sc, -0.03 * sc, 0.23 * sc], [s * 0.02 * sc, -0.08 * sc, 0.24 * sc], 0.012 * sc, 0.004 * sc, 4);
  }
  const jaw = joint(head, "Jaw", [0, -0.04 * sc, 0.06 * sc]);
  rod(jaw, dark, [0, -0.02 * sc, 0], [0, -0.03 * sc, 0.18 * sc], 0.052 * sc, 0.024 * sc, 5);

  const tail: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, -0.02 * sc, -bl * 0.8] : [0, -0.01 * sc, -0.24 * sc]);
    rod(seg, pink, [0, 0, 0], [0, -0.01 * sc, -0.26 * sc], (0.04 - i * 0.01) * sc, (0.03 - i * 0.008) * sc, 5);
    tail.push(seg);
    tp = seg;
  }

  const quadLegs = addQuadLegs(root, rock, rod, fur, pink, sc, bw, bh, bl, 0.052 * sc, 0.88);
  finish();
  optimizeBipedGeometry(root);
  return { id: "wererat-dire-rat-form", family: "quad", root, body, neck, head, jaw, tail, quadLegs, spiderLegs: [], wings: [], bodyY, collapseY: 0.1 * sc, collapseRoll: 0.15 };
}

const BIPED_CONFIGS: Record<string, BipedConfig> = {
  "wererat-human-form": {
    id: "wererat-human-form",
    scale: 0.94,
    headKind: "human",
    build: "lean",
    weaponRight: "rapier",
    offhandLeft: "buckler",
    tail: "none",
    hood: true,
    cloak: true,
    palette: {
      skin: 0xd4ae8a,
      hair: 0x322824,
      tunic: 0x3b3532,
      armor: 0x564638,
      trim: 0x9c8256,
      weapon: 0xd4dde6,
      weaponTrim: 0xc29e44,
      eye: 0xffc844,
      cloak: 0x2c282a,
    },
  },
  "wererat-hybrid-form": {
    id: "wererat-hybrid-form",
    scale: 0.96,
    headKind: "rat",
    build: "hunched",
    weaponRight: "rapier",
    offhandLeft: "claw",
    tail: "rat",
    cloak: true,
    palette: {
      skin: 0x544a44,
      fur: 0x4c4440,
      snout: 0x6c5e56,
      hair: 0x322a26,
      tunic: 0x3e342c,
      armor: 0x5c4a3a,
      trim: 0x8e724a,
      weapon: 0xd4dde6,
      weaponTrim: 0xc29e44,
      eye: 0xff3c28,
      cloak: 0x2e2828,
    },
  },
  "werewolf-human-form": {
    id: "werewolf-human-form",
    scale: 0.98,
    headKind: "human",
    build: "athletic",
    weaponRight: "longsword",
    offhandLeft: "shield",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0xd6a882,
      hair: 0x4a3424,
      tunic: 0x3f4c36,
      armor: 0x664e38,
      trim: 0xa68e68,
      weapon: 0xcfd6de,
      weaponTrim: 0x9a7b44,
      eye: 0xffcc44,
      cloak: 0x5c4c40,
    },
  },
  "werewolf-hybrid-form": {
    id: "werewolf-hybrid-form",
    scale: 1.06,
    headKind: "wolf",
    build: "bulky",
    weaponRight: "claw",
    offhandLeft: "claw",
    tail: "wolf",
    palette: {
      skin: 0x544c46,
      fur: 0x4c4642,
      snout: 0x6c625a,
      hair: 0x2c2826,
      tunic: 0x3c4434,
      armor: 0x4a3e34,
      trim: 0x7a6852,
      weapon: 0xe6e0cc,
      weaponTrim: 0x7a6852,
      eye: 0xffb822,
    },
  },
};

const BEAST_BUILDERS: Record<string, () => Lote11BeastRig> = {
  "shocker-lizard": buildShockerLizard,
  "spider-eater": buildSpiderEater,
  unicorn: buildUnicorn,
  "winter-wolf": buildWinterWolf,
  yrthak: buildYrthak,
  "wererat-dire-rat-form": buildDireRat,
};

async function main() {
  const outDir = resolve(process.cwd(), "public/minis/tokens/monsters");
  const manifest: {
    id: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }[] = [];

  for (const token of BESTIARIO_LOTE11_TOKENS) {
    let root: T.Group;
    let clips: T.AnimationClip[];
    const bipedCfg = BIPED_CONFIGS[token.id];
    if (bipedCfg) {
      const rig = buildBiped(bipedCfg);
      root = rig.root;
      clips = animateBiped(rig, token.impactCueMs ?? 460);
    } else {
      const rig = BEAST_BUILDERS[token.id]();
      root = rig.root;
      clips = animateLote11Beast(rig, token.impactCueMs ?? 480);
    }

    const outPath = resolve(outDir, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);

    const bytes = readFileSync(outPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: bytes.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes.length / 1024).toFixed(1)} KB [${clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote11/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
