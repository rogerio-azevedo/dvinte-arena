import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE10_TOKENS } from "../../../lib/minis/bestiario-lote10";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animateLote10 } from "./motion";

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

export interface Lote10Rig {
  id: string;
  family: "lamia" | "winged-quad" | "owl" | "spider" | "leech" | "worm" | "seacat";
  root: T.Group;
  body: T.Group;
  torso?: T.Group;
  neck?: T.Group;
  head?: T.Group;
  jaw?: T.Group;
  arms?: { side: -1 | 1; upper: T.Group; lower: T.Group }[];
  tail: T.Group[];
  wormSegs: T.Group[];
  quadLegs: QuadLegRig[];
  spiderLegs: { side: -1 | 1; index: number; baseYaw: number; hip: T.Group; knee: T.Group }[];
  bipedLegs: { side: -1 | 1; thigh: T.Group; shin: T.Group }[];
  wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[];
  fins: { side: -1 | 1; group: T.Group }[];
  bodyY: number;
  collapseY: number;
  collapseRoll: number;
}

function optimizeGeometry(root: T.Group) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const raw = obj.geometry;
    const merged = mergeVertices(raw, 1e-4);
    const col = merged.getAttribute("color");
    if (col && col.array instanceof Float32Array) {
      const u8 = new Uint8Array(col.count * 3);
      for (let i = 0; i < col.count * 3; i++) {
        u8[i] = Math.max(0, Math.min(255, Math.round(col.array[i] * 255)));
      }
      merged.setAttribute("color", new T.Uint8BufferAttribute(u8, 3, true));
    }
    raw.dispose();
    obj.geometry = merged;
  });
}

function buildLamia(): Lote10Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const coat = 0xd2a25e;
  const belly = 0xeed4a2;
  const skin = 0xd49c74;
  const hair = 0x261a18;
  const silk = 0x1e6c7a;
  const gold = 0xe8bc42;
  const eyeCol = lit(0x52ffaa);
  const sc = 1.06;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.54 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.24 * sc;
  const bh = 0.22 * sc;
  const bl = 0.56 * sc;

  // Sleek lioness lower body
  rock(body, coat, [0, 0.02 * sc, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, belly, [0, -bh * 0.42, 0], [bw * 0.82, bh * 0.52, bl * 0.84], [0, 0, 0], true);
  // Desert silk waist sash joining feline & humanoid halves!
  rock(body, silk, [0, 0.16 * sc, bl * 0.52], [bw * 0.94, 0.12 * sc, 0.2 * sc], [0, 0, 0], true);
  rock(body, gold, [0, 0.22 * sc, bl * 0.54], [bw * 0.86, 0.05 * sc, 0.18 * sc], [0, 0, 0], true);

  // Upright humanoid upper torso + arms + head
  const torso = joint(body, "Torso", [0, 0.22 * sc, bl * 0.52]);
  rod(torso, skin, [0, 0, 0], [0, 0.42 * sc, 0.04 * sc], 0.16 * sc, 0.17 * sc, 7);
  rock(torso, silk, [0, 0.28 * sc, 0.06 * sc], [0.18 * sc, 0.13 * sc, 0.14 * sc], [0, 0, 0], true);
  rock(torso, gold, [0, 0.38 * sc, 0.06 * sc], [0.16 * sc, 0.05 * sc, 0.14 * sc], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.48 * sc, 0.05 * sc]);
  rock(head, skin, [0, 0.06 * sc, 0.02 * sc], [0.115 * sc, 0.135 * sc, 0.12 * sc], [0, 0, 0], true);
  rock(head, hair, [0, 0.1 * sc, -0.04 * sc], [0.135 * sc, 0.14 * sc, 0.14 * sc], [0, 0, 0], true);
  rod(head, hair, [0, 0.04 * sc, -0.1 * sc], [0, -0.18 * sc, -0.18 * sc], 0.1 * sc, 0.05 * sc, 6);
  rock(head, gold, [0, 0.15 * sc, 0.05 * sc], [0.12 * sc, 0.03 * sc, 0.11 * sc], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(head, eyeCol, [side * 0.048 * sc, 0.08 * sc, 0.125 * sc], [0.018 * sc, 0.014 * sc, 0.012 * sc], [0, 0, 0], true);
  }

  const arms: NonNullable<Lote10Rig["arms"]> = [];
  for (const side of SIDES) {
    const upper = joint(torso, `ArmUp${side > 0 ? "L" : "R"}`, [side * 0.2 * sc, 0.36 * sc, 0.04 * sc]);
    rod(upper, skin, [0, 0, 0], [side * 0.08 * sc, -0.22 * sc, 0.06 * sc], 0.052 * sc, 0.042 * sc, 6);
    const lower = joint(upper, `ArmLow${side > 0 ? "L" : "R"}`, [side * 0.08 * sc, -0.22 * sc, 0.06 * sc]);
    rod(lower, skin, [0, 0, 0], [0, -0.2 * sc, 0.14 * sc], 0.042 * sc, 0.034 * sc, 6);
    rock(lower, gold, [0, -0.14 * sc, 0.1 * sc], [0.048 * sc, 0.04 * sc, 0.048 * sc], [0, 0, 0], true);
    if (side === -1) joint(lower, "Contact", [0, -0.22 * sc, 0.18 * sc]);
    arms.push({ side, upper, lower });
  }

  const tail: T.Group[] = [];
  let tp: T.Group = body;
  for (let i = 0; i < 2; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.04 * sc, -bl * 0.78] : [0, -0.02 * sc, -0.22 * sc]);
    rod(seg, coat, [0, 0, 0], [0, -0.02 * sc, -0.24 * sc], (0.04 - i * 0.008) * sc, (0.032 - i * 0.008) * sc, 5);
    if (i === 1) rock(seg, hair, [0, -0.03 * sc, -0.26 * sc], [0.048 * sc, 0.048 * sc, 0.085 * sc], [0, 0, 0], true);
    tail.push(seg);
    tp = seg;
  }

  const legR = 0.066 * sc;
  const quadLegs: QuadLegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [-bw * 0.74, 0, bl * 0.6] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [bw * 0.74, 0, bl * 0.6] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [-bw * 0.74, 0, -bl * 0.6] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [bw * 0.74, 0, -bl * 0.6] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.94, 6);
    rod(lower, coat, [0, 0, 0], [0, 1, 0], legR * 0.9, legR * 0.74, 6);
    rock(foot, belly, [0, 0.036 * sc, 0.02 * sc], [legR * 1.15, 0.038 * sc, legR * 1.32], [0, 0, 0], true);
    quadLegs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "lamia",
    family: "lamia",
    root,
    body,
    torso,
    head,
    arms,
    tail,
    wormSegs: [],
    quadLegs,
    spiderLegs: [],
    bipedLegs: [],
    wings: [],
    fins: [],
    bodyY,
    collapseY: 0.16 * sc,
    collapseRoll: 0.12,
  };
}

function buildWingedQuad(id: "lammasu" | "pegasus"): Lote10Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const isLam = id === "lammasu";
  const coat = isLam ? 0xd4a448 : 0xf4f6fa;
  const dark = isLam ? 0x7c4a1e : 0xdbe2ee;
  const wingBase = isLam ? 0xe8bc48 : 0xffffff;
  const wingTip = isLam ? 0x9b6424 : 0xd2dceb;
  const gold = 0xf0c646;
  const eyeCol = lit(isLam ? 0xffe466 : 0x78e8ff);
  const sc = isLam ? 1.14 : 1.2;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = (isLam ? 0.56 : 0.68) * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.25 * sc;
  const bh = 0.24 * sc;
  const bl = 0.58 * sc;

  rock(body, coat, [0, 0.02 * sc, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, isLam ? 0xefd388 : 0xffffff, [0, -bh * 0.42, 0], [bw * 0.84, bh * 0.54, bl * 0.84], [0, 0, 0], true);
  if (isLam) {
    // Golden Assyrian chest armor & thick royal lion mane
    rock(body, gold, [0, 0.08 * sc, bl * 0.68], [bw * 0.94, bh * 0.72, 0.16 * sc], [0.2, 0, 0], true);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      rock(body, dark, [Math.cos(a) * 0.21 * sc, 0.18 * sc + Math.sin(a) * 0.16 * sc, bl * 0.66], [0.11 * sc, 0.12 * sc, 0.16 * sc], [0, 0, a], true);
    }
  }

  const neck = joint(body, "Neck0", [0, 0.12 * sc, bl * 0.72]);
  const nLen = (isLam ? 0.3 : 0.44) * sc;
  rod(neck, isLam ? 0xc89268 : coat, [0, -0.02 * sc, -0.04 * sc], [0, nLen * 0.85, nLen * 0.42], bw * 0.6, bw * 0.45, 7);
  if (!isLam) {
    for (let m = 0; m < 4; m++) {
      const f = m / 3;
      rod(neck, 0xe8eff8, [0, f * nLen * 0.78 + 0.04 * sc, f * nLen * 0.36 - 0.06 * sc], [0, f * nLen * 0.74 + 0.08 * sc, f * nLen * 0.36 - 0.2 * sc], 0.062 * sc, 0.015 * sc, 5);
    }
  }

  const head = joint(neck, "Head", [0, nLen * 0.88, nLen * 0.44]);
  const jaw = joint(head, "Jaw", [0, -0.05 * sc, 0.06 * sc]);
  if (isLam) {
    // Bearded Assyrian noble face + golden horned tiara crown!
    rock(head, 0xc89268, [0, 0.04 * sc, 0.04 * sc], [0.13 * sc, 0.145 * sc, 0.13 * sc], [0, 0, 0], true);
    rod(head, gold, [0, 0.13 * sc, 0.02 * sc], [0, 0.28 * sc, 0.02 * sc], 0.14 * sc, 0.11 * sc, 7);
    rod(jaw, 0x221a16, [0, -0.02 * sc, 0.08 * sc], [0, -0.22 * sc, 0.12 * sc], 0.072 * sc, 0.042 * sc, 6);
    for (const side of SIDES) {
      rock(head, eyeCol, [side * 0.055 * sc, 0.065 * sc, 0.15 * sc], [0.02 * sc, 0.015 * sc, 0.012 * sc], [0, 0, 0], true);
    }
  } else {
    // Noble white Pegasus equine head
    const hw = 0.14 * sc;
    rock(head, coat, [0, 0.02 * sc, 0.04 * sc], [hw, hw * 0.85, hw * 1.05], [0, 0, 0], true);
    rod(head, coat, [0, 0.01 * sc, 0.08 * sc], [0, -0.05 * sc, 0.34 * sc], hw * 0.72, hw * 0.42, 7);
    rod(jaw, coat, [0, -0.01 * sc, 0], [0, -0.02 * sc, 0.18 * sc], hw * 0.48, hw * 0.28, 6);
    for (const side of SIDES) {
      rock(head, eyeCol, [side * hw * 0.74, 0.04 * sc, 0.12 * sc], [0.022 * sc, 0.022 * sc, 0.024 * sc], [0, 0, 0], true);
      rod(head, coat, [side * hw * 0.55, hw * 0.72, -0.02 * sc], [side * hw * 0.72, hw * 1.46, -0.04 * sc], 0.032 * sc, 0.008 * sc, 5);
    }
  }

  // Swept-back majestic feathered wings!
  const wings: Lote10Rig["wings"] = [];
  for (const side of SIDES) {
    const arm = joint(body, side > 0 ? "WingL" : "WingR", [side * bw * 0.72, bh * 0.72, bl * 0.22]);
    rod(arm, wingBase, [0, 0, 0], [side * 0.58 * sc, 0.24 * sc, -0.1 * sc], 0.08 * sc, 0.052 * sc, 6);
    plate(arm, wingBase, [0, 0, -0.02 * sc], [[0, 0], [side * 0.58 * sc, 0.24 * sc], [side * 0.52 * sc, -0.28 * sc], [0, -0.24 * sc]], 0.026 * sc, [0.1, 0, 0]);
    const fan = joint(arm, side > 0 ? "WingLFan" : "WingRFan", [side * 0.58 * sc, 0.24 * sc, -0.1 * sc]);
    rod(fan, wingTip, [0, 0, 0], [side * 0.74 * sc, 0.12 * sc, -0.04 * sc], 0.052 * sc, 0.016 * sc, 6);
    for (let f = 0; f < 4; f++) {
      rod(fan, f < 2 ? wingTip : wingBase, [side * (0.08 + f * 0.08) * sc, 0, -0.02 * sc], [side * (0.78 - f * 0.14) * sc, (0.04 - f * 0.14) * sc, -0.04 * sc], 0.042 * sc, 0.012 * sc, 5);
    }
    plate(fan, wingTip, [0, 0, -0.02 * sc], [[0, 0], [side * 0.74 * sc, 0.12 * sc], [side * 0.54 * sc, -0.36 * sc], [0, -0.38 * sc]], 0.022 * sc, [0.06, 0, 0]);
    wings.push({ side, arm, fan });
  }

  const tail: T.Group[] = [];
  let tp: T.Group = body;
  for (let i = 0; i < 2; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.04 * sc, -bl * 0.78] : [0, (isLam ? -0.03 : -0.15) * sc, -0.22 * sc]);
    rod(seg, isLam ? coat : 0xe8eff8, [0, 0, 0], [0, (isLam ? -0.03 : -0.16) * sc, -0.24 * sc], (0.048 - i * 0.01) * sc, (0.038 - i * 0.012) * sc, 6);
    if (isLam && i === 1) rock(seg, dark, [0, -0.04 * sc, -0.26 * sc], [0.055 * sc, 0.055 * sc, 0.095 * sc], [0, 0, 0], true);
    tail.push(seg);
    tp = seg;
  }

  const legR = 0.068 * sc;
  const quadLegs: QuadLegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [-bw * 0.74, 0, bl * 0.6] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [bw * 0.74, 0, bl * 0.6] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [-bw * 0.74, 0, -bl * 0.6] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [bw * 0.74, 0, -bl * 0.6] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.94, 6);
    rod(lower, coat, [0, 0, 0], [0, 1, 0], legR * 0.9, legR * 0.74, 6);
    rock(foot, isLam ? gold : dark, [0, 0.038 * sc, 0.02 * sc], [legR * 1.15, 0.04 * sc, legR * 1.32], [0, 0, 0], true);
    if (def.name === "FR") joint(foot, "Contact", [0, 0.03 * sc, legR * 1.4]);
    quadLegs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "winged-quad",
    root,
    body,
    neck,
    head,
    jaw,
    tail,
    wormSegs: [],
    quadLegs,
    spiderLegs: [],
    bipedLegs: [],
    wings,
    fins: [],
    bodyY,
    collapseY: 0.16 * sc,
    collapseRoll: 0.1,
  };
}

function buildGiantOwl(): Lote10Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const plumage = 0x7c6048;
  const cream = 0xede5d4;
  const dark = 0x3b2d24;
  const eyeCol = lit(0xffc624);
  const sc = 1.06;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.6 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, plumage, [0, 0.06 * sc, 0], [0.3 * sc, 0.34 * sc, 0.4 * sc], [-0.18, 0, 0], true);
  rock(body, cream, [0, 0.04 * sc, 0.16 * sc], [0.24 * sc, 0.28 * sc, 0.26 * sc], [-0.15, 0, 0], true);

  // Iconic wide round horned-owl head with pale facial disc & huge golden eyes!
  const head = joint(body, "Head", [0, 0.44 * sc, 0.12 * sc]);
  rock(head, plumage, [0, 0.04 * sc, 0], [0.22 * sc, 0.19 * sc, 0.18 * sc], [0, 0, 0], true);
  rock(head, cream, [0, 0.04 * sc, 0.11 * sc], [0.2 * sc, 0.15 * sc, 0.08 * sc], [0, 0, 0], true);
  // Small hooked owl beak
  rod(head, 0x302822, [0, 0.02 * sc, 0.17 * sc], [0, -0.06 * sc, 0.25 * sc], 0.046 * sc, 0.005, 5);
  for (const side of SIDES) {
    // Huge round owl eyes & ear tufts!
    rock(head, dark, [side * 0.085 * sc, 0.07 * sc, 0.165 * sc], [0.052 * sc, 0.052 * sc, 0.025 * sc], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.085 * sc, 0.07 * sc, 0.182 * sc], [0.038 * sc, 0.038 * sc, 0.018 * sc], [0, 0, 0], true);
    rock(head, 0x161214, [side * 0.085 * sc, 0.07 * sc, 0.196 * sc], [0.018 * sc, 0.018 * sc, 0.012 * sc], [0, 0, 0], true);
    rod(head, dark, [side * 0.14 * sc, 0.16 * sc, 0.02 * sc], [side * 0.25 * sc, 0.3 * sc, -0.06 * sc], 0.048 * sc, 0.006, 5);
  }

  const tail0 = joint(body, "Tail0", [0, -0.1 * sc, -0.34 * sc]);
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.22;
    plate(tail0, i % 2 === 0 ? dark : plumage, [0, 0, 0], [[0, 0], [Math.sin(a - 0.11) * 0.56 * sc, -Math.cos(a - 0.11) * 0.56 * sc], [Math.sin(a + 0.11) * 0.56 * sc, -Math.cos(a + 0.11) * 0.56 * sc]], 0.022 * sc, [Math.PI / 2 - 0.22, 0, 0]);
  }

  const wings: Lote10Rig["wings"] = [];
  for (const side of SIDES) {
    const arm = joint(body, side > 0 ? "WingL" : "WingR", [side * 0.25 * sc, 0.18 * sc, 0.02 * sc]);
    rod(arm, plumage, [0, 0, 0], [side * 0.56 * sc, 0.14 * sc, -0.08 * sc], 0.085 * sc, 0.055 * sc, 6);
    plate(arm, plumage, [0, 0, -0.02 * sc], [[0, 0], [side * 0.56 * sc, 0.14 * sc], [side * 0.5 * sc, -0.32 * sc], [0, -0.26 * sc]], 0.026 * sc, [0.1, 0, 0]);
    const fan = joint(arm, side > 0 ? "WingLFan" : "WingRFan", [side * 0.56 * sc, 0.14 * sc, -0.08 * sc]);
    rod(fan, dark, [0, 0, 0], [side * 0.72 * sc, 0.06 * sc, -0.04 * sc], 0.055 * sc, 0.016 * sc, 6);
    plate(fan, dark, [0, 0, -0.02 * sc], [[0, 0], [side * 0.72 * sc, 0.06 * sc], [side * 0.54 * sc, -0.38 * sc], [0, -0.4 * sc]], 0.022 * sc, [0.06, 0, 0]);
    wings.push({ side, arm, fan });
  }

  const bipedLegs: Lote10Rig["bipedLegs"] = [];
  for (const side of SIDES) {
    const thigh = joint(body, side > 0 ? "ThighL" : "ThighR", [side * 0.16 * sc, -0.16 * sc, 0.02 * sc]);
    rod(thigh, cream, [0, 0, 0], [0, -0.22 * sc, -0.02 * sc], 0.105 * sc, 0.07 * sc, 6);
    const shin = joint(thigh, side > 0 ? "ShinL" : "ShinR", [0, -0.22 * sc, -0.02 * sc]);
    rod(shin, cream, [0, 0, 0], [0, -0.22 * sc, 0.04 * sc], 0.06 * sc, 0.046 * sc, 6);
    for (let c = -1; c <= 1; c++) {
      rod(shin, 0x26201c, [c * 0.032 * sc, -0.22 * sc, 0.06 * sc], [c * 0.068 * sc, -0.24 * sc, 0.22 * sc], 0.02 * sc, 0.003, 4);
    }
    if (side === -1) joint(shin, "Contact", [0, -0.24 * sc, 0.24 * sc]);
    bipedLegs.push({ side, thigh, shin });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "owl-giant",
    family: "owl",
    root,
    body,
    head,
    tail: [tail0],
    wormSegs: [],
    quadLegs: [],
    spiderLegs: [],
    bipedLegs,
    wings,
    fins: [],
    bodyY,
    collapseY: 0.16 * sc,
    collapseRoll: 0.1,
  };
}

function buildPhaseSpider(): Lote10Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const bodyCol = 0x245478;
  const silver = 0x9bd2e8;
  const glow = lit(0x7af4ff);
  const dark = 0x162e48;
  const sc = 1.48;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.28 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, bodyCol, [0, 0.02 * sc, 0.14 * sc], [0.16 * sc, 0.12 * sc, 0.18 * sc], [0, 0, 0], true);
  rock(body, bodyCol, [0, 0.08 * sc, -0.22 * sc], [0.25 * sc, 0.21 * sc, 0.29 * sc], [0.16, 0, 0], true);
  // Shimmering ethereal silver-cyan phase bands across abdomen!
  for (let i = 0; i < 3; i++) {
    rock(body, i === 1 ? glow : silver, [0, (0.25 - i * 0.03) * sc, (-0.1 - i * 0.12) * sc], [(0.18 - i * 0.03) * sc, 0.03 * sc, 0.04 * sc], [0.16, 0, 0], true);
  }

  const head = joint(body, "Head", [0, 0.01 * sc, 0.28 * sc]);
  for (const side of SIDES) {
    rock(head, glow, [side * 0.05 * sc, 0.05 * sc, 0.06 * sc], [0.025 * sc, 0.025 * sc, 0.025 * sc], [0, 0, 0], true);
    rock(head, glow, [side * 0.095 * sc, 0.04 * sc, 0.04 * sc], [0.018 * sc, 0.018 * sc, 0.018 * sc], [0, 0, 0], true);
    rod(head, silver, [side * 0.055 * sc, -0.02 * sc, 0.05 * sc], [side * 0.04 * sc, -0.11 * sc, 0.16 * sc], 0.03 * sc, 0.004, 5);
  }
  joint(head, "Contact", [0, -0.06 * sc, 0.19 * sc]);

  const spiderLegs: Lote10Rig["spiderLegs"] = [];
  const yaws = [0.68, 0.24, -0.22, -0.68];
  for (const side of SIDES) {
    for (let i = 0; i < 4; i++) {
      const z = (0.2 - i * 0.08) * sc;
      const hip = joint(body, `SpHip${side > 0 ? "L" : "R"}${i}`, [side * 0.13 * sc, 0, z]);
      rod(hip, dark, [0, 0, 0], [side * 0.28 * sc, 0.22 * sc, 0], 0.032 * sc, 0.024 * sc, 5);
      const knee = joint(hip, `SpKnee${side > 0 ? "L" : "R"}${i}`, [side * 0.28 * sc, 0.22 * sc, 0]);
      rod(knee, i % 2 === 0 ? bodyCol : silver, [0, 0, 0], [side * 0.2 * sc, -0.48 * sc, 0], 0.026 * sc, 0.009 * sc, 5);
      spiderLegs.push({ side, index: i, baseYaw: side * yaws[i], hip, knee });
    }
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "phase-spider",
    family: "spider",
    root,
    body,
    head,
    tail: [],
    wormSegs: [],
    quadLegs: [],
    spiderLegs,
    bipedLegs: [],
    wings: [],
    fins: [],
    bodyY,
    collapseY: 0.12 * sc,
    collapseRoll: 0.08,
  };
}

function buildLeech(id: "puppeteer" | "puppeteer-flesh-harrower"): Lote10Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const flesh = id === "puppeteer-flesh-harrower";
  const bodyCol = flesh ? 0x7d1c2e : 0x4b2462;
  const dark = flesh ? 0x45101b : 0x2a143a;
  const nodeCol = lit(flesh ? 0xff4658 : 0xe45aff);
  const sc = flesh ? 0.84 : 0.56;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.1 * sc;
  const body = joint(root, "Body", [0, bodyY, 0.12 * sc]);

  rock(body, bodyCol, [0, 0.04 * sc, 0], [0.16 * sc, 0.12 * sc, 0.24 * sc], [0, 0, 0], true);
  rock(body, nodeCol, [0, 0.15 * sc, 0.02 * sc], [0.06 * sc, 0.04 * sc, 0.07 * sc], [0, 0, 0], true);
  for (const side of SIDES) {
    rod(body, dark, [side * 0.12 * sc, 0.02 * sc, 0.18 * sc], [side * 0.16 * sc, 0, 0.36 * sc], 0.028 * sc, 0.006, 5);
    if (flesh) {
      rod(body, 0xf2e4cc, [side * 0.13 * sc, 0.08 * sc, 0.02 * sc], [side * 0.22 * sc, 0.18 * sc, -0.08 * sc], 0.024 * sc, 0.003, 4);
    }
  }
  joint(body, "Contact", [0, 0.02 * sc, 0.36 * sc]);

  const tail: T.Group[] = [];
  let tp: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, [0, 0, i === 0 ? -0.2 * sc : -0.2 * sc]);
    const r0 = (0.14 - i * 0.03) * sc;
    const r1 = Math.max(0.03 * sc, r0 - 0.03 * sc);
    rod(seg, i % 2 === 0 ? dark : bodyCol, [0, 0.02 * sc, 0], [0, 0.01 * sc, -0.22 * sc], r0, r1, 7);
    rock(seg, nodeCol, [0, r0 * 0.9, -0.1 * sc], [0.038 * sc, 0.03 * sc, 0.04 * sc], [0, 0, 0], true);
    tail.push(seg);
    tp = seg;
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "leech",
    root,
    body,
    tail,
    wormSegs: [],
    quadLegs: [],
    spiderLegs: [],
    bipedLegs: [],
    wings: [],
    fins: [],
    bodyY,
    collapseY: 0.05 * sc,
    collapseRoll: 0.1,
  };
}

function buildTitanWorm(id: "purple-worm" | "remorhaz"): Lote10Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const rem = id === "remorhaz";
  const main = rem ? 0x3b86b8 : 0x5c2672;
  const dark = rem ? 0x1d4b72 : 0x38144a;
  const accent = rem ? lit(0xff5a18) : 0xa05cb8;
  const ivory = 0xf4ead2;
  const sc = rem ? 1.38 : 1.88;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.22 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, dark, [0, 0, -0.22 * sc], [0.34 * sc, 0.24 * sc, 0.44 * sc], [0, 0, 0], true);

  const tail: T.Group[] = [];
  let tp: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, [0, 0, i === 0 ? -0.52 * sc : -0.34 * sc]);
    const r0 = (0.28 - i * 0.07) * sc;
    const r1 = (0.21 - i * 0.06) * sc;
    rod(seg, i % 2 === 0 ? main : dark, [0, 0, 0], [0, 0, -0.36 * sc], r0, Math.max(0.04 * sc, r1), 8);
    if (rem) {
      // Glowing molten heated dorsal ridge plates along Remorhaz back!
      rod(seg, accent, [0, r0 * 0.85, -0.14 * sc], [0, r0 * 1.5, -0.24 * sc], 0.055 * sc, 0.008, 4);
    } else if (i === 2) {
      // Purple Worm iconic curved venomous tail stinger!
      rod(seg, ivory, [0, 0.04 * sc, -0.34 * sc], [0, 0.28 * sc, -0.52 * sc], 0.065 * sc, 0.005, 6);
    }
    tail.push(seg);
    tp = seg;
  }

  const wormSegs: T.Group[] = [];
  let wp: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(wp, `WormSeg${i}`, i === 0 ? [0, 0.1 * sc, 0.14 * sc] : [0, 0.28 * sc, 0.06 * sc]);
    const r = (0.28 - i * 0.015) * sc;
    rod(seg, i % 2 === 0 ? main : dark, [0, 0, 0], [0, 0.3 * sc, 0.06 * sc], r, r * 0.95, 8);
    if (rem) {
      // Blazing molten dorsal heat-fins + icy centipede legs on Remorhaz!
      rod(seg, accent, [0, 0.14 * sc, -r * 0.85], [0, 0.24 * sc, -r * 1.8], 0.065 * sc, 0.008, 5);
      for (const side of SIDES) {
        rod(seg, dark, [side * r * 0.85, 0.1 * sc, 0], [side * r * 1.65, 0.02 * sc, 0.12 * sc], 0.042 * sc, 0.008, 4);
      }
    } else {
      // Armored purple carapace ring ridge
      rock(seg, accent, [0, 0.16 * sc, 0], [r * 1.06, 0.06 * sc, r * 1.06], [0, 0, 0], true);
    }
    wormSegs.push(seg);
    wp = seg;
  }

  const head = joint(wp, "Head", [0, 0.28 * sc, 0.08 * sc]);
  rock(head, main, [0, 0.08 * sc, 0.08 * sc], [0.3 * sc, 0.28 * sc, 0.32 * sc], [0, 0, 0], true);
  rock(head, 0x260c1c, [0, 0.06 * sc, 0.32 * sc], [0.23 * sc, 0.23 * sc, 0.1 * sc], [0, 0, 0], true);
  for (let f = 0; f < 6; f++) {
    const a = (f / 6) * Math.PI * 2;
    rod(head, ivory, [Math.cos(a) * 0.18 * sc, 0.06 * sc + Math.sin(a) * 0.18 * sc, 0.32 * sc], [Math.cos(a) * 0.11 * sc, 0.06 * sc + Math.sin(a) * 0.11 * sc, 0.52 * sc], 0.044 * sc, 0.003, 4);
  }
  if (rem) {
    for (const side of SIDES) {
      // Swept Remorhaz antennae & glowing ember eyes
      rod(head, accent, [side * 0.14 * sc, 0.2 * sc, 0.16 * sc], [side * 0.38 * sc, 0.36 * sc, -0.06 * sc], 0.036 * sc, 0.005, 5);
      rock(head, accent, [side * 0.22 * sc, 0.14 * sc, 0.22 * sc], [0.038 * sc, 0.038 * sc, 0.038 * sc], [0, 0, 0], true);
    }
  }
  joint(head, "Contact", [0, 0.06 * sc, 0.54 * sc]);

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "worm",
    root,
    body,
    head,
    tail,
    wormSegs,
    quadLegs: [],
    spiderLegs: [],
    bipedLegs: [],
    wings: [],
    fins: [],
    bodyY,
    collapseY: 0.18 * sc,
    collapseRoll: 0.12,
  };
}

function buildSeaCat(): Lote10Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const coat = 0x5c8a7a;
  const belly = 0xb8d8ca;
  const spot = 0x2a4a44;
  const eyeCol = lit(0xffe048);
  const sc = 1.24;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.32 * sc;
  const body = joint(root, "Body", [0, bodyY, 0.08 * sc]);

  // Sleek aquatic big-cat forequarters tapering into marine seal/fluke tail!
  rock(body, coat, [0, 0.04 * sc, 0.1 * sc], [0.28 * sc, 0.24 * sc, 0.56 * sc], [0, 0, 0], true);
  rock(body, belly, [0, -0.1 * sc, 0.12 * sc], [0.22 * sc, 0.15 * sc, 0.48 * sc], [0, 0, 0], true);
  for (let i = 0; i < 3; i++) {
    rock(body, spot, [0, 0.24 * sc, (0.28 - i * 0.22) * sc], [0.16 * sc, 0.04 * sc, 0.09 * sc], [0, 0, 0], true);
  }

  const head = joint(body, "Head", [0, 0.12 * sc, 0.58 * sc]);
  rock(head, coat, [0, 0.04 * sc, 0.06 * sc], [0.17 * sc, 0.15 * sc, 0.19 * sc], [0, 0, 0], true);
  rod(head, belly, [0, 0, 0.16 * sc], [0, -0.03 * sc, 0.3 * sc], 0.11 * sc, 0.075 * sc, 6);
  for (const side of SIDES) {
    rock(head, eyeCol, [side * 0.12 * sc, 0.06 * sc, 0.14 * sc], [0.025 * sc, 0.024 * sc, 0.024 * sc], [0, 0, 0], true);
    rock(head, spot, [side * 0.13 * sc, 0.15 * sc, 0], [0.042 * sc, 0.055 * sc, 0.026 * sc], [0, 0, side * -0.2], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.05 * sc, 0.08 * sc]);
  rod(jaw, belly, [0, -0.01 * sc, 0], [0, -0.02 * sc, 0.18 * sc], 0.085 * sc, 0.052 * sc, 6);
  joint(head, "Contact", [0, -0.02 * sc, 0.34 * sc]);

  // Clawed webbed fore-flippers!
  const fins: Lote10Rig["fins"] = [];
  for (const side of SIDES) {
    const fin = joint(body, side > 0 ? "FinL" : "FinR", [side * 0.24 * sc, -0.1 * sc, 0.32 * sc]);
    rod(fin, coat, [0, 0, 0], [side * 0.18 * sc, -0.14 * sc, 0.18 * sc], 0.075 * sc, 0.052 * sc, 6);
    rock(fin, spot, [side * 0.2 * sc, -0.16 * sc, 0.22 * sc], [0.11 * sc, 0.04 * sc, 0.16 * sc], [0, 0, 0], true);
    for (let c = -1; c <= 1; c++) {
      rod(fin, 0xf2e4c8, [side * 0.2 * sc + c * 0.04 * sc, -0.16 * sc, 0.34 * sc], [side * 0.2 * sc + c * 0.045 * sc, -0.17 * sc, 0.44 * sc], 0.014 * sc, 0.002, 4);
    }
    fins.push({ side, group: fin });
  }

  // 3-segment marine tail ending in broad horizontal flukes
  const tail: T.Group[] = [];
  let tp: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0, -0.44 * sc] : [0, 0, -0.26 * sc]);
    const r0 = (0.18 - i * 0.04) * sc;
    const r1 = Math.max(0.05 * sc, r0 - 0.04 * sc);
    rod(seg, i % 2 === 0 ? coat : spot, [0, 0, 0], [0, 0, -0.28 * sc], r0, r1, 7);
    if (i === 2) {
      for (const side of SIDES) {
        plate(seg, spot, [0, 0.02 * sc, -0.24 * sc], [[0, 0.08 * sc], [side * 0.4 * sc, -0.1 * sc], [side * 0.32 * sc, -0.2 * sc], [0, -0.08 * sc]], 0.03 * sc, [Math.PI / 2, 0, 0]);
      }
    }
    tail.push(seg);
    tp = seg;
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "sea-cat",
    family: "seacat",
    root,
    body,
    head,
    jaw,
    tail,
    wormSegs: [],
    quadLegs: [],
    spiderLegs: [],
    bipedLegs: [],
    wings: [],
    fins,
    bodyY,
    collapseY: 0.16 * sc,
    collapseRoll: Math.PI,
  };
}

export function buildLote10Model(id: string): { root: T.Group; clips: T.AnimationClip[] } {
  const token = BESTIARIO_LOTE10_TOKENS.find((t) => t.id === id);
  const cueMs = token?.impactCueMs ?? 500;
  const rig: Lote10Rig =
    id === "lamia"
      ? buildLamia()
      : id === "lammasu" || id === "pegasus"
        ? buildWingedQuad(id)
        : id === "owl-giant"
          ? buildGiantOwl()
          : id === "phase-spider"
            ? buildPhaseSpider()
            : id === "puppeteer" || id === "puppeteer-flesh-harrower"
              ? buildLeech(id)
              : id === "purple-worm" || id === "remorhaz"
                ? buildTitanWorm(id)
                : buildSeaCat();
  return { root: rig.root, clips: animateLote10(rig, cueMs) };
}

async function main() {
  const manifestEntries: Record<string, unknown>[] = [];
  for (const token of BESTIARIO_LOTE10_TOKENS) {
    const { root, clips } = buildLote10Model(token.id);
    const outPath = resolve(process.cwd(), "public", token.url.replace(/^\//, ""));
    await exportGlb(root, clips, outPath);
    const buf = readFileSync(outPath);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    manifestEntries.push({
      id: token.id,
      label: token.label,
      size: token.size,
      url: token.url,
      targetHeight: token.targetHeight,
      impactCueMs: token.impactCueMs,
      bytes: buf.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(buf.length / 1024).toFixed(1)} KB [${clips
        .map((c) => `${c.name}:${c.duration.toFixed(2)}s`)
        .join(", ")}]`,
    );
  }
  writeFileSync(
    resolve(process.cwd(), "assets/monsters/lote10/manifest.json"),
    `${JSON.stringify(manifestEntries, null, 2)}\n`,
  );
}

const isEntry = process.argv[1]?.endsWith("lote10/build.ts") || process.argv[1]?.endsWith("lote10\\build.ts");
if (isEntry) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
