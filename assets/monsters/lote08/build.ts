import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE08_TOKENS } from "../../../lib/minis/bestiario-lote08";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animateLote08 } from "./motion";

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

export interface SpiderLegRig {
  side: -1 | 1;
  index: number;
  baseYaw: number;
  hip: T.Group;
  knee: T.Group;
}

export interface BipedLegRig {
  side: -1 | 1;
  thigh: T.Group;
  shin: T.Group;
  foot: T.Group;
}

export interface Lote08Rig {
  id: string;
  family: "aranea" | "behir" | "quad" | "bird" | "darkmantle" | "biped";
  root: T.Group;
  body: T.Group;
  neck?: T.Group;
  head?: T.Group;
  jaw?: T.Group;
  extraJaws?: T.Group[];
  tail: T.Group[];
  quadLegs: QuadLegRig[];
  spiderLegs: SpiderLegRig[];
  bipedLegs: BipedLegRig[];
  wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[];
  tentacles: { angle: number; seg0: T.Group; seg1: T.Group }[];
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

function buildAranea(): Lote08Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const carapace = 0x2e2256;
  const dark = 0x1a1333;
  const gold = lit(0xffb830);
  const eyeCol = lit(0xff2c40);
  const sc = 0.86;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.28 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Cephalothorax + large arcane-runed abdomen
  rock(body, carapace, [0, 0.02 * sc, 0.14 * sc], [0.16 * sc, 0.12 * sc, 0.18 * sc], [0, 0, 0], true);
  rock(body, carapace, [0, 0.07 * sc, -0.22 * sc], [0.24 * sc, 0.2 * sc, 0.28 * sc], [0.16, 0, 0], true);
  // Glowing mystical gold chevrons on abdomen
  for (let i = 0; i < 3; i++) {
    rock(body, gold, [0, (0.24 - i * 0.03) * sc, (-0.12 - i * 0.11) * sc], [(0.14 - i * 0.025) * sc, 0.028 * sc, 0.032 * sc], [0.16, 0, 0], true);
  }

  const head = joint(body, "Head", [0, 0.01 * sc, 0.28 * sc]);
  for (const side of SIDES) {
    // 6-eye crimson spider cluster + arcane chelicerae fangs
    rock(head, eyeCol, [side * 0.045 * sc, 0.05 * sc, 0.06 * sc], [0.022 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.088 * sc, 0.04 * sc, 0.04 * sc], [0.016 * sc, 0.016 * sc, 0.016 * sc], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.022 * sc, 0.075 * sc, 0.055 * sc], [0.013 * sc, 0.013 * sc, 0.013 * sc], [0, 0, 0], true);
    rod(head, dark, [side * 0.055 * sc, -0.02 * sc, 0.05 * sc], [side * 0.04 * sc, -0.1 * sc, 0.14 * sc], 0.028 * sc, 0.004, 5);
    // Pedipalps
    rod(head, carapace, [side * 0.1 * sc, -0.01 * sc, 0.03 * sc], [side * 0.14 * sc, -0.06 * sc, 0.16 * sc], 0.022 * sc, 0.012 * sc, 5);
  }
  joint(head, "Contact", [0, -0.06 * sc, 0.18 * sc]);

  // 8 jointed 2-segment spider legs
  const spiderLegs: SpiderLegRig[] = [];
  const yaws = [0.68, 0.24, -0.22, -0.68];
  for (const side of SIDES) {
    for (let i = 0; i < 4; i++) {
      const z = (0.2 - i * 0.08) * sc;
      const hip = joint(body, `SpHip${side > 0 ? "L" : "R"}${i}`, [side * 0.13 * sc, 0, z]);
      rod(hip, dark, [0, 0, 0], [side * 0.28 * sc, 0.22 * sc, 0], 0.03 * sc, 0.022 * sc, 5);
      const knee = joint(hip, `SpKnee${side > 0 ? "L" : "R"}${i}`, [side * 0.28 * sc, 0.22 * sc, 0]);
      rod(knee, carapace, [0, 0, 0], [side * 0.2 * sc, -0.48 * sc, 0], 0.024 * sc, 0.008 * sc, 5);
      spiderLegs.push({ side, index: i, baseYaw: side * yaws[i], hip, knee });
    }
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "aranea",
    family: "aranea",
    root,
    body,
    head,
    tail: [],
    quadLegs: [],
    spiderLegs,
    bipedLegs: [],
    wings: [],
    tentacles: [],
    bodyY,
    collapseY: 0.11 * sc,
    collapseRoll: 0.08,
  };
}

function buildBehir(): Lote08Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const cobalt = 0x1b4e92;
  const deep = 0x102d5c;
  const belly = 0x9ec6e4;
  const bolt = lit(0x5ae6ff);
  const ivory = 0xf4ead2;
  const sc = 1.28;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.28 * sc;
  const body = joint(root, "Body", [0, bodyY, 0.34 * sc]);

  // Front serpentine trunk + 1st pair of legs
  rock(body, cobalt, [0, 0.02 * sc, 0], [0.22 * sc, 0.19 * sc, 0.36 * sc], [0, 0, 0], true);
  rock(body, belly, [0, -0.1 * sc, 0], [0.17 * sc, 0.1 * sc, 0.32 * sc], [0, 0, 0], true);
  rod(body, bolt, [0, 0.18 * sc, 0.08 * sc], [0, 0.3 * sc, -0.06 * sc], 0.04 * sc, 0.004, 4);

  const spiderLegs: SpiderLegRig[] = [];
  const addBehirPair = (parent: T.Group, idx: number, zOff: number, legScale: number) => {
    for (const side of SIDES) {
      const hip = joint(parent, `BLeg${side > 0 ? "L" : "R"}${idx}`, [side * 0.18 * sc * legScale, -0.04 * sc, zOff]);
      rod(hip, deep, [0, 0, 0], [side * 0.18 * sc * legScale, -0.04 * sc, 0.04 * sc], 0.055 * sc * legScale, 0.04 * sc * legScale, 5);
      const knee = joint(hip, `BKnee${side > 0 ? "L" : "R"}${idx}`, [side * 0.18 * sc * legScale, -0.04 * sc, 0.04 * sc]);
      rod(knee, cobalt, [0, 0, 0], [side * 0.06 * sc, -0.22 * sc, 0.06 * sc], 0.042 * sc * legScale, 0.03 * sc * legScale, 5);
      rod(knee, ivory, [side * 0.06 * sc, -0.22 * sc, 0.08 * sc], [side * 0.08 * sc, -0.24 * sc, 0.16 * sc], 0.018 * sc, 0.002, 4);
      spiderLegs.push({ side, index: idx, baseYaw: 0, hip, knee });
    }
  };
  addBehirPair(body, 0, 0.14 * sc, 1.0);
  addBehirPair(body, 1, -0.16 * sc, 1.0);

  // Crocodilian-dragon lightning head with swept twin horns
  const neck = joint(body, "Neck0", [0, 0.04 * sc, 0.32 * sc]);
  rod(neck, cobalt, [0, 0, -0.04 * sc], [0, 0.08 * sc, 0.24 * sc], 0.16 * sc, 0.14 * sc, 7);
  const head = joint(neck, "Head", [0, 0.1 * sc, 0.24 * sc]);
  rock(head, cobalt, [0, 0.04 * sc, 0.06 * sc], [0.16 * sc, 0.13 * sc, 0.18 * sc], [0, 0, 0], true);
  rod(head, cobalt, [0, 0.02 * sc, 0.12 * sc], [0, 0, 0.42 * sc], 0.125 * sc, 0.075 * sc, 7);
  for (const side of SIDES) {
    rock(head, bolt, [side * 0.125 * sc, 0.07 * sc, 0.14 * sc], [0.028 * sc, 0.026 * sc, 0.03 * sc], [0, 0, 0], true);
    // Iconic swept backward behir horns!
    rod(head, ivory, [side * 0.09 * sc, 0.11 * sc, 0.02 * sc], [side * 0.22 * sc, 0.26 * sc, -0.34 * sc], 0.048 * sc, 0.005, 6);
    for (let t = 0; t < 3; t++) {
      const z = 0.22 * sc + t * 0.07 * sc;
      rod(head, ivory, [side * 0.065 * sc, -0.03 * sc, z], [side * 0.06 * sc, -0.09 * sc, z], 0.014 * sc, 0.002, 4);
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.05 * sc, 0.08 * sc]);
  rod(jaw, belly, [0, -0.02 * sc, 0], [0, -0.02 * sc, 0.32 * sc], 0.09 * sc, 0.055 * sc, 6);
  joint(head, "Contact", [0, 0, 0.44 * sc]);

  // 4 articulated serpentine trunk + tail segments (with remaining 4 leg pairs = 12 legs total!)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const segLen = (i < 2 ? 0.42 : 0.36) * sc;
    const seg = joint(tParent, `Tail${i}`, [0, 0, i === 0 ? -0.3 * sc : -segLen * 0.88]);
    const r0 = (0.21 - i * 0.04) * sc;
    const r1 = (0.17 - i * 0.04) * sc;
    rod(seg, i % 2 === 0 ? deep : cobalt, [0, 0, 0], [0, 0, -segLen], r0, Math.max(0.03 * sc, r1), 7);
    if (i < 3) {
      rod(seg, bolt, [0, r0 * 0.9, -segLen * 0.4], [0, r0 * 1.4, -segLen * 0.65], 0.035 * sc, 0.004, 4);
    }
    if (i === 0) {
      addBehirPair(seg, 2, -0.1 * sc, 0.96);
      addBehirPair(seg, 3, -0.32 * sc, 0.92);
    } else if (i === 1) {
      addBehirPair(seg, 4, -0.1 * sc, 0.88);
      addBehirPair(seg, 5, -0.32 * sc, 0.84);
    }
    tail.push(seg);
    tParent = seg;
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "behir",
    family: "behir",
    root,
    body,
    neck,
    head,
    jaw,
    tail,
    quadLegs: [],
    spiderLegs,
    bipedLegs: [],
    wings: [],
    tentacles: [],
    bodyY,
    collapseY: 0.14 * sc,
    collapseRoll: 0.18,
  };
}

function buildQuadBeast(id: "blink-dog" | "celestial-charger-7th-level-cleric" | "dragonne"): Lote08Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const isDog = id === "blink-dog";
  const isUnicorn = id === "celestial-charger-7th-level-cleric";
  const isDragonne = id === "dragonne";

  const coat = isDog ? 0xd9b372 : isUnicorn ? 0xf3f5fa : 0xc99636;
  const dark = isDog ? 0x8f6636 : isUnicorn ? 0xd6dce8 : 0x7c4c1c;
  const accent = isDog ? lit(0x6cf0ff) : isUnicorn ? lit(0xffe066) : 0xe8bc48;
  const eyeCol = lit(isDog ? 0x7ef2ff : isUnicorn ? 0xffe478 : 0xffaa24);

  const sc = isDog ? 0.78 : isUnicorn ? 1.24 : 1.12;
  const bodyY = (isUnicorn ? 0.7 : 0.54) * sc;
  const bw = (isDog ? 0.19 : 0.25) * sc;
  const bh = (isDog ? 0.19 : 0.24) * sc;
  const bl = (isDog ? 0.44 : 0.58) * sc;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, coat, [0, 0.02 * sc, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, isUnicorn ? 0xffffff : dark, [0, -bh * 0.42, 0], [bw * 0.84, bh * 0.54, bl * 0.84], [0, 0, 0], true);

  if (isUnicorn) {
    // Embossed golden celestial barding & radiant cleric breastplate!
    rock(body, 0xe4b840, [0, 0.08 * sc, bl * 0.36], [bw * 1.07, bh * 0.85, bl * 0.36], [0, 0, 0], true);
    rock(body, 0x26529c, [0, 0.11 * sc, 0], [bw * 1.04, bh * 0.65, bl * 0.32], [0, 0, 0], true);
    rock(body, accent, [0, 0.1 * sc, bl * 0.68], [0.1 * sc, 0.1 * sc, 0.05 * sc], [0, 0, 0], true);
  } else if (isDragonne) {
    // Metallic bronze-gold mane ruff around shoulders
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      rock(body, dark, [Math.cos(a) * 0.22 * sc, 0.12 * sc + Math.sin(a) * 0.18 * sc, bl * 0.68], [0.11 * sc, 0.12 * sc, 0.16 * sc], [0, 0, a], true);
    }
  } else if (isDog) {
    // Shimmering ethereal cyan arcane ruff
    for (let i = -2; i <= 2; i++) {
      rod(body, accent, [i * 0.055 * sc, bh * 0.72, bl * 0.56], [i * 0.08 * sc, bh * 1.12, bl * 0.36], 0.03 * sc, 0.004, 4);
    }
  }

  const neck = joint(body, "Neck0", [0, 0.1 * sc, bl * 0.72]);
  const nLen = (isUnicorn ? 0.44 : 0.26) * sc;
  rod(neck, coat, [0, -0.02 * sc, -0.04 * sc], [0, nLen * 0.85, nLen * 0.42], bw * 0.62, bw * 0.46, 7);
  if (isUnicorn) {
    // Flowing silver-gold mane along neck
    for (let m = 0; m < 4; m++) {
      const f = m / 3;
      rod(neck, 0xebddaa, [0, f * nLen * 0.78 + 0.04 * sc, f * nLen * 0.35 - 0.06 * sc], [0, f * nLen * 0.74 + 0.08 * sc, f * nLen * 0.35 - 0.2 * sc], 0.065 * sc, 0.015 * sc, 5);
    }
  }

  const head = joint(neck, "Head", [0, nLen * 0.88, nLen * 0.44]);
  const hw = (isDog ? 0.11 : 0.145) * sc;
  rock(head, coat, [0, 0.02 * sc, 0.04 * sc], [hw, hw * 0.85, hw * 1.05], [0, 0, 0], true);
  rod(head, coat, [0, 0.01 * sc, 0.08 * sc], [0, -0.05 * sc, (isUnicorn ? 0.34 : 0.26) * sc], hw * 0.72, hw * 0.42, 7);
  for (const side of SIDES) {
    rock(head, eyeCol, [side * hw * 0.74, 0.04 * sc, 0.12 * sc], [0.022 * sc, 0.022 * sc, 0.024 * sc], [0, 0, 0], true);
    if (isDragonne) {
      rod(head, 0x3b2616, [side * hw * 0.55, 0.1 * sc, -0.02 * sc], [side * hw * 1.35, 0.26 * sc, -0.26 * sc], 0.042 * sc, 0.005, 5);
    } else {
      rod(head, coat, [side * hw * 0.55, hw * 0.72, -0.02 * sc], [side * hw * 0.75, hw * 1.48, -0.04 * sc], 0.032 * sc, 0.008 * sc, 5);
    }
  }
  if (isUnicorn) {
    // Iconic spiraling glowing golden unicorn horn!
    rod(head, accent, [0, 0.1 * sc, 0.12 * sc], [0, 0.24 * sc, 0.56 * sc], 0.046 * sc, 0.004, 7);
    joint(head, "Contact", [0, 0.24 * sc, 0.58 * sc]);
  } else {
    joint(head, "Contact", [0, -0.04 * sc, 0.28 * sc]);
  }
  const jaw = joint(head, "Jaw", [0, -0.05 * sc, 0.06 * sc]);
  rod(jaw, isUnicorn ? coat : dark, [0, -0.01 * sc, 0], [0, -0.02 * sc, 0.18 * sc], hw * 0.5, hw * 0.3, 6);

  // Swept-back brass dragon wings for Dragonne!
  const wings: Lote08Rig["wings"] = [];
  if (isDragonne) {
    for (const side of SIDES) {
      const arm = joint(body, side > 0 ? "WingL" : "WingR", [side * bw * 0.72, bh * 0.7, bl * 0.2]);
      rod(arm, dark, [0, 0, 0], [side * 0.54 * sc, 0.24 * sc, -0.1 * sc], 0.075 * sc, 0.048 * sc, 6);
      plate(arm, 0xdfa83c, [0, 0, -0.02 * sc], [[0, 0], [side * 0.54 * sc, 0.24 * sc], [side * 0.48 * sc, -0.26 * sc], [0, -0.2 * sc]], 0.024 * sc, [0.1, 0, 0]);
      const fan = joint(arm, side > 0 ? "WingLFan" : "WingRFan", [side * 0.54 * sc, 0.24 * sc, -0.1 * sc]);
      rod(fan, dark, [0, 0, 0], [side * 0.68 * sc, 0.14 * sc, -0.04 * sc], 0.048 * sc, 0.012 * sc, 6);
      for (let f = 0; f < 3; f++) {
        rod(fan, dark, [0, 0, 0], [side * (0.66 - f * 0.16) * sc, (0.04 - f * 0.22) * sc, -0.02 * sc], 0.03 * sc, 0.008 * sc, 5);
      }
      plate(fan, 0xb87624, [0, 0, -0.02 * sc], [[0, 0], [side * 0.68 * sc, 0.14 * sc], [side * 0.48 * sc, -0.34 * sc], [0, -0.36 * sc]], 0.02 * sc, [0.06, 0, 0]);
      wings.push({ side, arm, fan });
    }
  }

  // Tail tucked flush into rump
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  const tCount = 2;
  for (let i = 0; i < tCount; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.04 * sc, -bl * 0.78] : [0, (isUnicorn ? -0.15 : -0.03) * sc, -0.22 * sc]);
    const tCol = isDog && i === 1 ? accent : isUnicorn ? 0xebddaa : coat;
    rod(seg, tCol, [0, 0, 0], [0, isUnicorn ? -0.16 * sc : -0.03 * sc, -0.24 * sc], (0.05 - i * 0.01) * sc, (0.042 - i * 0.015) * sc, 6);
    if (isDragonne && i === 1) {
      rock(seg, dark, [0, -0.04 * sc, -0.26 * sc], [0.055 * sc, 0.055 * sc, 0.095 * sc], [0, 0, 0], true);
    }
    tail.push(seg);
    tParent = seg;
  }

  // 4 grounded IK legs
  const legR = (isDog ? 0.052 : 0.068) * sc;
  const quadLegs: QuadLegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.7, -bh * 0.24, bl * 0.56] as Point, foot: [-bw * 0.74, 0, bl * 0.6] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.7, -bh * 0.24, bl * 0.56] as Point, foot: [bw * 0.74, 0, bl * 0.6] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.7, -bh * 0.2, -bl * 0.56] as Point, foot: [-bw * 0.74, 0, -bl * 0.6] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.7, -bh * 0.2, -bl * 0.56] as Point, foot: [bw * 0.74, 0, -bl * 0.6] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.94, 6);
    rod(lower, isDog ? coat : dark, [0, 0, 0], [0, 1, 0], legR * 0.9, legR * 0.72, 6);
    rock(foot, isUnicorn ? 0xe4b840 : dark, [0, 0.036 * sc, 0.02 * sc], [legR * 1.15, 0.038 * sc, legR * 1.32], [0, 0, 0], true);
    quadLegs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "quad",
    root,
    body,
    neck,
    head,
    jaw,
    tail,
    quadLegs,
    spiderLegs: [],
    bipedLegs: [],
    wings,
    tentacles: [],
    bodyY,
    collapseY: 0.16 * sc,
    collapseRoll: isDragonne ? 0.12 : 0.44,
  };
}

function buildWingedBird(id: "cockatrice" | "eagle-giant"): Lote08Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const cock = id === "cockatrice";
  const bodyCol = cock ? 0x8e3824 : 0x5c3b20;
  const headCol = cock ? 0xa64228 : 0xf4f2ea;
  const wingCol = cock ? 0x30242c : 0x452a16;
  const wingMem = cock ? 0x4e3044 : 0x6b4524;
  const beakCol = cock ? 0xe6b83c : 0xf0be3c;
  const eyeCol = lit(cock ? 0xff3624 : 0xffd028);
  const sc = cock ? 0.54 : 1.06;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.62 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, bodyCol, [0, 0.04 * sc, 0], [0.28 * sc, 0.3 * sc, 0.46 * sc], [-0.26, 0, 0], true);
  const neck = joint(body, "Neck0", [0, 0.24 * sc, 0.18 * sc]);
  rod(neck, headCol, [0, -0.04 * sc, 0], [0, 0.26 * sc, 0.1 * sc], 0.15 * sc, 0.115 * sc, 7);

  const head = joint(neck, "Head", [0, 0.28 * sc, 0.12 * sc]);
  rock(head, headCol, [0, 0.03 * sc, 0.04 * sc], [0.13 * sc, 0.12 * sc, 0.15 * sc], [0, 0, 0], true);
  rod(head, beakCol, [0, 0.02 * sc, 0.14 * sc], [0, 0, 0.34 * sc], 0.072 * sc, 0.025 * sc, 6);
  if (!cock) {
    rod(head, 0x261e18, [0, 0, 0.32 * sc], [0, -0.09 * sc, 0.38 * sc], 0.035 * sc, 0.004, 5);
  } else {
    // Rooster scarlet comb & wattle on Cockatrice!
    for (let c = 0; c < 3; c++) {
      rock(head, 0xd81c28, [0, 0.14 * sc, (0.08 - c * 0.07) * sc], [0.03 * sc, 0.07 * sc, 0.04 * sc], [0, 0, 0], true);
    }
    rock(head, 0xd81c28, [0, -0.09 * sc, 0.15 * sc], [0.038 * sc, 0.055 * sc, 0.038 * sc], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.04 * sc, 0.12 * sc]);
  rod(jaw, beakCol, [0, 0, 0], [0, -0.02 * sc, 0.16 * sc], 0.045 * sc, 0.015 * sc, 5);
  for (const side of SIDES) {
    rock(head, eyeCol, [side * 0.105 * sc, 0.05 * sc, 0.1 * sc], [0.024 * sc, 0.024 * sc, 0.024 * sc], [0, 0, 0], true);
  }
  joint(head, "Contact", [0, -0.02 * sc, 0.38 * sc]);

  // Tail: scaly serpentine tail on Cockatrice, snow-white feathered wedge tail on Giant Eagle!
  const tail: T.Group[] = [];
  if (cock) {
    let tp: T.Group = body;
    for (let i = 0; i < 3; i++) {
      const seg = joint(tp, `Tail${i}`, i === 0 ? [0, -0.06 * sc, -0.36 * sc] : [0, -0.02 * sc, -0.28 * sc]);
      rod(seg, 0x486932, [0, 0, 0], [0, -0.02 * sc, -0.3 * sc], (0.075 - i * 0.02) * sc, (0.055 - i * 0.02) * sc, 6);
      tail.push(seg);
      tp = seg;
    }
  } else {
    const tail0 = joint(body, "Tail0", [0, -0.1 * sc, -0.38 * sc]);
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.24;
      plate(tail0, headCol, [0, 0, 0], [[0, 0], [Math.sin(a - 0.12) * 0.64 * sc, -Math.cos(a - 0.12) * 0.64 * sc], [Math.sin(a + 0.12) * 0.64 * sc, -Math.cos(a + 0.12) * 0.64 * sc]], 0.022 * sc, [Math.PI / 2 - 0.22, 0, 0]);
    }
    tail.push(tail0);
  }

  // Majestic lifted feathered / bat wings!
  const wings: Lote08Rig["wings"] = [];
  for (const side of SIDES) {
    const arm = joint(body, side > 0 ? "WingL" : "WingR", [side * 0.24 * sc, 0.18 * sc, 0.04 * sc]);
    rod(arm, wingCol, [0, 0, 0], [side * 0.58 * sc, 0.16 * sc, -0.08 * sc], 0.085 * sc, 0.055 * sc, 6);
    plate(arm, wingMem, [0, 0, -0.02 * sc], [[0, 0], [side * 0.58 * sc, 0.16 * sc], [side * 0.52 * sc, -0.34 * sc], [0, -0.26 * sc]], 0.026 * sc, [0.1, 0, 0]);
    const fan = joint(arm, side > 0 ? "WingLFan" : "WingRFan", [side * 0.58 * sc, 0.16 * sc, -0.08 * sc]);
    rod(fan, wingCol, [0, 0, 0], [side * 0.74 * sc, 0.08 * sc, -0.04 * sc], 0.055 * sc, 0.016 * sc, 6);
    for (let f = 0; f < 4; f++) {
      rod(fan, wingCol, [side * (0.08 + f * 0.08) * sc, 0, -0.02 * sc], [side * (0.78 - f * 0.14) * sc, (0.04 - f * 0.16) * sc, -0.04 * sc], 0.042 * sc, 0.012 * sc, 5);
    }
    plate(fan, wingMem, [0, 0, -0.02 * sc], [[0, 0], [side * 0.74 * sc, 0.08 * sc], [side * 0.54 * sc, -0.4 * sc], [0, -0.42 * sc]], 0.022 * sc, [0.06, 0, 0]);
    wings.push({ side, arm, fan });
  }

  // 2 avian clawed legs
  const bipedLegs: BipedLegRig[] = [];
  for (const side of SIDES) {
    const thigh = joint(body, side > 0 ? "ThighL" : "ThighR", [side * 0.16 * sc, -0.16 * sc, 0]);
    rod(thigh, bodyCol, [0, 0, 0], [0, -0.22 * sc, -0.03 * sc], 0.11 * sc, 0.07 * sc, 6);
    const shin = joint(thigh, side > 0 ? "ShinL" : "ShinR", [0, -0.22 * sc, -0.03 * sc]);
    rod(shin, beakCol, [0, 0, 0], [0, -0.24 * sc, 0.05 * sc], 0.055 * sc, 0.042 * sc, 6);
    const foot = joint(shin, side > 0 ? "TalonL" : "TalonR", [0, -0.24 * sc, 0.05 * sc]);
    for (let c = -1; c <= 1; c++) {
      rod(foot, beakCol, [c * 0.03 * sc, 0, 0.04 * sc], [c * 0.065 * sc, -0.02 * sc, 0.18 * sc], 0.022 * sc, 0.008 * sc, 4);
    }
    bipedLegs.push({ side, thigh, shin, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "bird",
    root,
    body,
    neck,
    head,
    jaw,
    tail,
    quadLegs: [],
    spiderLegs: [],
    bipedLegs,
    wings,
    tentacles: [],
    bodyY,
    collapseY: 0.16 * sc,
    collapseRoll: 0.12,
  };
}

function buildDarkmantle(): Lote08Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const cloak = 0x262130;
  const dark = 0x16121c;
  const underside = 0x4b2434;
  const eyeCol = lit(0xff2838);
  const sc = 0.72;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.42 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Pointed fluted cavern stalactite mantle cone + glowing crimson eyes
  rod(body, cloak, [0, -0.04 * sc, 0], [0, 0.42 * sc, 0], 0.24 * sc, 0.025 * sc, 8);
  rock(body, dark, [0, 0.04 * sc, 0], [0.24 * sc, 0.18 * sc, 0.24 * sc], [0, 0, 0], true);
  rock(body, underside, [0, -0.06 * sc, 0], [0.2 * sc, 0.08 * sc, 0.2 * sc], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(body, eyeCol, [side * 0.11 * sc, 0.06 * sc, 0.18 * sc], [0.036 * sc, 0.024 * sc, 0.022 * sc], [0, 0, side * -0.25], true);
  }
  joint(body, "Contact", [0, 0, 0.26 * sc]);

  // 6 webbed shadowy hanging tentacles
  const tentacles: Lote08Rig["tentacles"] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    const seg0 = joint(body, `DM_Tent${i}_0`, [Math.sin(a) * 0.16 * sc, -0.05 * sc, Math.cos(a) * 0.16 * sc]);
    rod(seg0, cloak, [0, 0, 0], [0, -0.2 * sc, 0.06 * sc], 0.055 * sc, 0.036 * sc, 5);
    const seg1 = joint(seg0, `DM_Tent${i}_1`, [0, -0.2 * sc, 0.06 * sc]);
    rod(seg1, dark, [0, 0, 0], [0, -0.18 * sc, 0.08 * sc], 0.036 * sc, 0.008 * sc, 5);
    tentacles.push({ angle: a, seg0, seg1 });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "darkmantle",
    family: "darkmantle",
    root,
    body,
    tail: [],
    quadLegs: [],
    spiderLegs: [],
    bipedLegs: [],
    wings: [],
    tentacles,
    bodyY,
    collapseY: 0.14 * sc,
    collapseRoll: 0.08,
  };
}

function buildBipedPredator(id: "digester" | "ethereal-marauder"): Lote08Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const isDig = id === "digester";
  const bodyCol = isDig ? 0x9c823b : 0x4b2e7a;
  const accent = isDig ? 0x4b5c2c : 0x2b7688;
  const glow = lit(isDig ? 0x8eff36 : 0x66f0ff);
  const ivory = 0xf4ead2;
  const sc = 0.94;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, bodyCol, [0, 0.04 * sc, 0], [0.22 * sc, 0.22 * sc, 0.44 * sc], [-0.14, 0, 0], true);
  // Spotted dorsal stripes / planar carapace ridges
  for (let i = 0; i < 4; i++) {
    rock(body, accent, [0, 0.22 * sc, (0.24 - i * 0.16) * sc], [0.16 * sc, 0.06 * sc, 0.09 * sc], [0, 0, 0], true);
  }

  const head = joint(body, "Head", [0, 0.12 * sc, 0.36 * sc]);
  const extraJaws: T.Group[] = [];

  if (isDig) {
    // Digester: elongated tubular acid-spraying snout cap!
    rod(head, bodyCol, [0, 0, -0.04 * sc], [0, 0.04 * sc, 0.42 * sc], 0.17 * sc, 0.1 * sc, 8);
    rod(head, accent, [0, 0.04 * sc, 0.38 * sc], [0, 0.04 * sc, 0.5 * sc], 0.11 * sc, 0.095 * sc, 8);
    rock(head, glow, [0, 0.04 * sc, 0.49 * sc], [0.068 * sc, 0.068 * sc, 0.025 * sc], [0, 0, 0], true);
    for (const side of SIDES) {
      rock(head, lit(0xffcc28), [side * 0.13 * sc, 0.1 * sc, 0.16 * sc], [0.025 * sc, 0.025 * sc, 0.025 * sc], [0, 0, 0], true);
    }
    joint(head, "Contact", [0, 0.04 * sc, 0.52 * sc]);
  } else {
    // Ethereal Marauder: eyeless domed purple crest + iconic 3-jawed toothy triangular maw!
    rock(head, bodyCol, [0, 0.06 * sc, 0.06 * sc], [0.18 * sc, 0.17 * sc, 0.2 * sc], [0, 0, 0], true);
    rock(head, glow, [0, 0.02 * sc, 0.22 * sc], [0.09 * sc, 0.09 * sc, 0.05 * sc], [0, 0, 0], true);
    // 3 hinged triangular mandibles arranged at 90°, 210°, 330° around the central glowing throat!
    const angles = [Math.PI / 2, (7 * Math.PI) / 6, (11 * Math.PI) / 6];
    for (let j = 0; j < 3; j++) {
      const a = angles[j];
      const mj = joint(head, `TriJaw${j}`, [Math.cos(a) * 0.11 * sc, 0.02 * sc + Math.sin(a) * 0.11 * sc, 0.18 * sc]);
      mj.rotation.z = a - Math.PI / 2;
      rod(mj, accent, [0, 0, 0], [0, 0.03 * sc, 0.24 * sc], 0.068 * sc, 0.028 * sc, 6);
      rod(mj, ivory, [0, -0.02 * sc, 0.2 * sc], [0, -0.07 * sc, 0.25 * sc], 0.02 * sc, 0.002, 4);
      extraJaws.push(mj);
    }
    joint(head, "Contact", [0, 0.02 * sc, 0.44 * sc]);
  }

  // Balancing multi-segment tail
  const tail: T.Group[] = [];
  let tp: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.02 * sc, -0.38 * sc] : [0, 0, -0.28 * sc]);
    rod(seg, i % 2 === 0 ? bodyCol : accent, [0, 0, 0], [0, 0.02 * sc, -0.3 * sc], (0.11 - i * 0.028) * sc, (0.08 - i * 0.024) * sc, 6);
    tail.push(seg);
    tp = seg;
  }

  // 2 powerful digitigrade raptor legs with forward claws
  const bipedLegs: BipedLegRig[] = [];
  for (const side of SIDES) {
    const thigh = joint(body, side > 0 ? "ThighL" : "ThighR", [side * 0.19 * sc, -0.08 * sc, -0.04 * sc]);
    rod(thigh, bodyCol, [0, 0, 0], [0, -0.26 * sc, 0.08 * sc], 0.11 * sc, 0.075 * sc, 6);
    const shin = joint(thigh, side > 0 ? "ShinL" : "ShinR", [0, -0.26 * sc, 0.08 * sc]);
    rod(shin, accent, [0, 0, 0], [0, -0.28 * sc, -0.08 * sc], 0.065 * sc, 0.048 * sc, 6);
    const foot = joint(shin, side > 0 ? "FootL" : "FootR", [0, -0.28 * sc, -0.08 * sc]);
    rock(foot, accent, [0, 0.02 * sc, 0.08 * sc], [0.08 * sc, 0.04 * sc, 0.12 * sc], [0, 0, 0], true);
    for (let c = -1; c <= 1; c++) {
      rod(foot, ivory, [c * 0.045 * sc, 0.02 * sc, 0.15 * sc], [c * 0.055 * sc, 0, 0.28 * sc], 0.018 * sc, 0.002, 4);
    }
    bipedLegs.push({ side, thigh, shin, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "biped",
    root,
    body,
    head,
    extraJaws,
    tail,
    quadLegs: [],
    spiderLegs: [],
    bipedLegs,
    wings: [],
    tentacles: [],
    bodyY,
    collapseY: 0.18 * sc,
    collapseRoll: 0.16,
  };
}

export function buildLote08Model(id: string): { root: T.Group; clips: T.AnimationClip[] } {
  const token = BESTIARIO_LOTE08_TOKENS.find((t) => t.id === id);
  const cueMs = token?.impactCueMs ?? 480;
  const rig: Lote08Rig =
    id === "aranea"
      ? buildAranea()
      : id === "behir"
        ? buildBehir()
        : id === "blink-dog" || id === "celestial-charger-7th-level-cleric" || id === "dragonne"
          ? buildQuadBeast(id)
          : id === "cockatrice" || id === "eagle-giant"
            ? buildWingedBird(id)
            : id === "darkmantle"
              ? buildDarkmantle()
              : buildBipedPredator(id as "digester" | "ethereal-marauder");
  return { root: rig.root, clips: animateLote08(rig, cueMs) };
}

async function main() {
  const manifestEntries: Record<string, unknown>[] = [];
  for (const token of BESTIARIO_LOTE08_TOKENS) {
    const { root, clips } = buildLote08Model(token.id);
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
    resolve(process.cwd(), "assets/monsters/lote08/manifest.json"),
    `${JSON.stringify(manifestEntries, null, 2)}\n`,
  );
}

const isEntry = process.argv[1]?.endsWith("lote08/build.ts") || process.argv[1]?.endsWith("lote08\\build.ts");
if (isEntry) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
