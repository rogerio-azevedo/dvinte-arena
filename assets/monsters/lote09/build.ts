import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE09_TOKENS } from "../../../lib/minis/bestiario-lote09";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animateLote09 } from "./motion";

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

export interface ArmRig {
  side: -1 | 1;
  tier: 0 | 1; // 0 = upper arm, 1 = lower arm (for 4-armed Girallon!)
  upper: T.Group;
  lower: T.Group;
}

export interface WaspUnit {
  group: T.Group;
  wingL: T.Group;
  wingR: T.Group;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  isFront: boolean;
}

export interface Lote09Rig {
  id: string;
  family: "worm" | "brute" | "quad" | "wasps" | "kraken";
  root: T.Group;
  body: T.Group;
  neck?: T.Group;
  head?: T.Group;
  jaw?: T.Group;
  mantle?: T.Group;
  tail: T.Group[];
  wormSegs: T.Group[];
  quadLegs: QuadLegRig[];
  arms: ArmRig[];
  bipedLegs: { side: -1 | 1; thigh: T.Group; shin: T.Group }[];
  wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[];
  tentacles: { angle: number; isHunter: boolean; segs: T.Group[] }[];
  wasps: WaspUnit[];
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

function buildFrostWorm(): Lote09Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const ice = 0x5ca4cc;
  const deep = 0x2f5f8a;
  const frost = 0xdff5ff;
  const crystal = lit(0x9af4ff);
  const maw = 0x2a1a38;
  const sc = 1.32;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.22 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Grounded coiled lower worm base + 5 rearing articulated upper segments
  rock(body, deep, [0, 0, -0.22 * sc], [0.34 * sc, 0.24 * sc, 0.44 * sc], [0, 0, 0], true);

  // Rear tapering ground tail segments
  const tail: T.Group[] = [];
  let tp: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, [0, 0, i === 0 ? -0.52 * sc : -0.34 * sc]);
    const r0 = (0.28 - i * 0.07) * sc;
    const r1 = (0.21 - i * 0.06) * sc;
    rod(seg, i % 2 === 0 ? ice : deep, [0, 0, 0], [0, 0, -0.36 * sc], r0, Math.max(0.04 * sc, r1), 8);
    rod(seg, crystal, [0, r0 * 0.9, -0.16 * sc], [0, r0 * 1.45, -0.26 * sc], 0.045 * sc, 0.004, 4);
    tail.push(seg);
    tp = seg;
  }

  // 4 rearing anterior segments arcing upward into the terrifying frost maw!
  const wormSegs: T.Group[] = [];
  let wp: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(wp, `WormSeg${i}`, i === 0 ? [0, 0.1 * sc, 0.14 * sc] : [0, 0.28 * sc, 0.06 * sc]);
    const r = (0.28 - i * 0.015) * sc;
    rod(seg, i % 2 === 0 ? ice : frost, [0, 0, 0], [0, 0.3 * sc, 0.06 * sc], r, r * 0.95, 8);
    // Jagged ice crystal dorsal fin on every ring!
    rod(seg, crystal, [0, 0.14 * sc, -r * 0.85], [0, 0.22 * sc, -r * 1.65], 0.055 * sc, 0.005, 5);
    wormSegs.push(seg);
    wp = seg;
  }

  const head = joint(wp, "Head", [0, 0.28 * sc, 0.08 * sc]);
  rock(head, ice, [0, 0.08 * sc, 0.08 * sc], [0.29 * sc, 0.28 * sc, 0.3 * sc], [0, 0, 0], true);
  // Circular dark icy maw ringed with 6 glowing icicle fangs!
  rock(head, maw, [0, 0.06 * sc, 0.3 * sc], [0.22 * sc, 0.22 * sc, 0.09 * sc], [0, 0, 0], true);
  for (let f = 0; f < 6; f++) {
    const a = (f / 6) * Math.PI * 2;
    rod(head, frost, [Math.cos(a) * 0.17 * sc, 0.06 * sc + Math.sin(a) * 0.17 * sc, 0.3 * sc], [Math.cos(a) * 0.11 * sc, 0.06 * sc + Math.sin(a) * 0.11 * sc, 0.48 * sc], 0.042 * sc, 0.003, 4);
  }
  // Crown of frost crystals
  for (let c = -2; c <= 2; c++) {
    rod(head, crystal, [c * 0.08 * sc, 0.22 * sc, -0.02 * sc], [c * 0.14 * sc, 0.4 * sc, -0.22 * sc], 0.042 * sc, 0.004, 4);
  }
  joint(head, "Contact", [0, 0.06 * sc, 0.5 * sc]);

  finish();
  optimizeGeometry(root);
  return {
    id: "frost-worm",
    family: "worm",
    root,
    body,
    head,
    tail,
    wormSegs,
    quadLegs: [],
    arms: [],
    bipedLegs: [],
    wings: [],
    tentacles: [],
    wasps: [],
    bodyY,
    collapseY: 0.18 * sc,
    collapseRoll: 0.12,
  };
}

function buildBrute(id: "girallon" | "gray-render"): Lote09Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const isGir = id === "girallon";
  const bodyCol = isGir ? 0xebeef2 : 0x626973;
  const dark = isGir ? 0x3b3d46 : 0x3b414a;
  const accent = isGir ? 0xcad2dc : 0x858d99;
  const eyeCol = lit(isGir ? 0xff9420 : 0xffe438);
  const ivory = 0xf5ecd4;
  const sc = isGir ? 1.18 : 1.24;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.58 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Hulking muscular hunched torso
  rock(body, bodyCol, [0, 0.24 * sc, 0.04 * sc], [0.34 * sc, 0.36 * sc, 0.28 * sc], [0.18, 0, 0], true);
  rock(body, accent, [0, 0.06 * sc, 0.08 * sc], [0.26 * sc, 0.24 * sc, 0.22 * sc], [0, 0, 0], true);
  if (!isGir) {
    // Hunched dorsal bony hump & stubby tail on Gray Render
    rock(body, dark, [0, 0.44 * sc, -0.1 * sc], [0.26 * sc, 0.22 * sc, 0.24 * sc], [0, 0, 0], true);
    rod(body, dark, [0, -0.02 * sc, -0.2 * sc], [0, -0.14 * sc, -0.46 * sc], 0.09 * sc, 0.025 * sc, 5);
  }

  // Fierce fanged head
  const head = joint(body, "Head", [0, 0.52 * sc, 0.2 * sc]);
  rock(head, isGir ? dark : bodyCol, [0, 0.08 * sc, 0.04 * sc], [0.18 * sc, 0.17 * sc, 0.19 * sc], [0, 0, 0], true);
  if (isGir) {
    // White gorilla sagittal crest!
    rock(head, bodyCol, [0, 0.21 * sc, -0.02 * sc], [0.13 * sc, 0.1 * sc, 0.16 * sc], [0, 0, 0], true);
    for (const side of SIDES) {
      rock(head, eyeCol, [side * 0.075 * sc, 0.1 * sc, 0.18 * sc], [0.024 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
    }
  } else {
    // Gray Render iconic SIX small glowing yellow eyes across heavy brow!
    for (let e = 0; e < 6; e++) {
      const ex = (e - 2.5) * 0.052 * sc;
      const ey = 0.11 * sc + (e % 2 ? 0.025 : -0.015) * sc;
      rock(head, eyeCol, [ex, ey, 0.19 * sc], [0.02 * sc, 0.02 * sc, 0.02 * sc], [0, 0, 0], true);
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.02 * sc, 0.1 * sc]);
  rock(jaw, dark, [0, -0.03 * sc, 0.08 * sc], [0.13 * sc, 0.06 * sc, 0.12 * sc], [0, 0, 0], true);
  for (const side of SIDES) {
    rod(head, ivory, [side * 0.07 * sc, 0, 0.18 * sc], [side * 0.07 * sc, -0.07 * sc, 0.19 * sc], 0.018 * sc, 0.002, 4);
    rod(jaw, ivory, [side * 0.06 * sc, 0, 0.13 * sc], [side * 0.06 * sc, 0.05 * sc, 0.14 * sc], 0.016 * sc, 0.002, 4);
  }
  joint(head, "Contact", [0, 0, 0.24 * sc]);

  // Arms: FOUR muscular arms on Girallon (2 upper + 2 lower), TWO huge rending arms on Gray Render!
  const arms: ArmRig[] = [];
  const tiers: (0 | 1)[] = isGir ? [0, 1] : [0];
  for (const tier of tiers) {
    const scaleA = tier === 0 ? 1.0 : 0.84;
    const yOff = tier === 0 ? 0.36 * sc : 0.12 * sc;
    const zOff = tier === 0 ? 0.06 * sc : 0.12 * sc;
    for (const side of SIDES) {
      const upper = joint(body, `ArmUp${side > 0 ? "L" : "R"}${tier}`, [side * 0.32 * sc, yOff, zOff]);
      rod(upper, bodyCol, [0, 0, 0], [side * 0.14 * sc, -0.34 * sc * scaleA, 0.08 * sc], 0.105 * sc * scaleA, 0.082 * sc * scaleA, 6);
      const lower = joint(upper, `ArmLow${side > 0 ? "L" : "R"}${tier}`, [side * 0.14 * sc, -0.34 * sc * scaleA, 0.08 * sc]);
      rod(lower, isGir ? bodyCol : dark, [0, 0, 0], [0, -0.32 * sc * scaleA, 0.14 * sc], 0.082 * sc * scaleA, 0.068 * sc * scaleA, 6);
      rock(lower, dark, [0, -0.34 * sc * scaleA, 0.16 * sc], [0.095 * sc * scaleA, 0.07 * sc * scaleA, 0.1 * sc * scaleA], [0, 0, 0], true);
      for (let c = -1; c <= 1; c++) {
        rod(lower, ivory, [c * 0.04 * sc, -0.36 * sc * scaleA, 0.2 * sc], [c * 0.045 * sc, -0.45 * sc * scaleA, 0.28 * sc], 0.018 * sc, 0.002, 4);
      }
      arms.push({ side, tier, upper, lower });
    }
  }

  // 2 thick grounded brute legs
  const bipedLegs: Lote09Rig["bipedLegs"] = [];
  for (const side of SIDES) {
    const thigh = joint(body, side > 0 ? "ThighL" : "ThighR", [side * 0.2 * sc, -0.1 * sc, -0.02 * sc]);
    rod(thigh, bodyCol, [0, 0, 0], [0, -0.26 * sc, 0.04 * sc], 0.12 * sc, 0.092 * sc, 6);
    const shin = joint(thigh, side > 0 ? "ShinL" : "ShinR", [0, -0.26 * sc, 0.04 * sc]);
    rod(shin, dark, [0, 0, 0], [0, -0.24 * sc, -0.02 * sc], 0.088 * sc, 0.072 * sc, 6);
    rock(shin, dark, [0, -0.25 * sc, 0.06 * sc], [0.105 * sc, 0.05 * sc, 0.15 * sc], [0, 0, 0], true);
    for (let c = -1; c <= 1; c++) {
      rod(shin, ivory, [c * 0.045 * sc, -0.26 * sc, 0.16 * sc], [c * 0.05 * sc, -0.27 * sc, 0.25 * sc], 0.016 * sc, 0.002, 4);
    }
    bipedLegs.push({ side, thigh, shin });
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "brute",
    root,
    body,
    head,
    jaw,
    tail: [],
    wormSegs: [],
    quadLegs: [],
    arms,
    bipedLegs,
    wings: [],
    tentacles: [],
    wasps: [],
    bodyY,
    collapseY: 0.22 * sc,
    collapseRoll: 0.18,
  };
}

function buildQuadLote09(id: "gorgon" | "gray-glutton" | "hippogriff" | "hoary-steed" | "krenshar"): Lote09Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const isGorgon = id === "gorgon";
  const isGlutton = id === "gray-glutton";
  const isHippo = id === "hippogriff";
  const isHoary = id === "hoary-steed";
  const isKren = id === "krenshar";

  const coat = isGorgon ? 0x525d6b : isGlutton ? 0x6e737c : isHippo ? 0x8f562b : isHoary ? 0xe8f2fa : 0xc9a87a;
  const dark = isGorgon ? 0x2f3640 : isGlutton ? 0x454952 : isHippo ? 0x563218 : isHoary ? 0x8ab8d8 : 0x735b44;
  const accent = isGorgon ? lit(0x52ff76) : isHoary ? lit(0x9cf0ff) : isHippo ? 0xeab940 : isKren ? 0x9e1c26 : 0x9aa0aa;
  const eyeCol = lit(isGorgon ? 0x5eff74 : isHoary ? 0xa6f4ff : isKren ? 0xff3620 : 0xffbe2e);

  const sc = isGlutton ? 1.38 : isGorgon ? 1.18 : isHoary ? 1.22 : isHippo ? 1.12 : 0.78;
  const bodyY = (isHoary ? 0.68 : isKren ? 0.48 : 0.56) * sc;
  const bw = (isGorgon || isGlutton ? 0.31 : isKren ? 0.18 : 0.24) * sc;
  const bh = (isGorgon || isGlutton ? 0.29 : isKren ? 0.18 : 0.23) * sc;
  const bl = (isGorgon || isGlutton ? 0.6 : isKren ? 0.46 : 0.56) * sc;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, coat, [0, 0.02 * sc, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, dark, [0, -bh * 0.42, 0], [bw * 0.85, bh * 0.55, bl * 0.84], [0, 0, 0], true);

  if (isGorgon || isGlutton) {
    // Heavy overlapping iron-plate bull armor (Gorgon) or hunched slate carapace (Gray Glutton)
    for (let p = 0; p < 3; p++) {
      const z = (0.34 - p * 0.34) * bl;
      rock(body, p % 2 === 0 ? dark : coat, [0, 0.09 * sc, z], [bw * (1.08 - p * 0.04), bh * (1.02 - p * 0.04), bl * 0.28], [0, 0, 0], true);
    }
  } else if (isHippo) {
    // Feathered eagle forequarters on chestnut horse hindquarters!
    rock(body, 0xd4a259, [0, 0.06 * sc, bl * 0.34], [bw * 1.05, bh * 1.05, bl * 0.46], [0, 0, 0], true);
  }

  const neck = joint(body, "Neck0", [0, 0.08 * sc, bl * 0.74]);
  const nLen = (isHoary ? 0.44 : isHippo ? 0.32 : isGorgon || isGlutton ? 0.2 : 0.24) * sc;
  rod(neck, isHippo ? 0xd4a259 : coat, [0, -0.02 * sc, -0.04 * sc], [0, nLen * (isGorgon || isGlutton ? 0.15 : 0.82), nLen * (isGorgon || isGlutton ? 0.95 : 0.45)], bw * 0.65, bw * 0.48, 7);

  if (isHoary) {
    // Gleaming frost-crystal mane along Hoary Steed neck
    for (let m = 0; m < 4; m++) {
      const f = m / 3;
      rod(neck, accent, [0, f * nLen * 0.78 + 0.04 * sc, f * nLen * 0.38 - 0.06 * sc], [0, f * nLen * 0.78 + 0.1 * sc, f * nLen * 0.38 - 0.22 * sc], 0.062 * sc, 0.008, 5);
    }
  }

  const head = joint(neck, "Head", [0, nLen * (isGorgon || isGlutton ? 0.18 : 0.86), nLen * (isGorgon || isGlutton ? 0.96 : 0.46)]);
  const hw = (isGorgon || isGlutton ? 0.175 : isKren ? 0.12 : 0.14) * sc;

  if (isKren) {
    // Krenshar iconic exposed ivory skull face with crimson muscle rim!
    rock(head, accent, [0, 0.02 * sc, 0.02 * sc], [hw * 1.06, hw * 0.92, hw * 0.95], [0, 0, 0], true);
    rock(head, 0xf2ead6, [0, 0.02 * sc, 0.1 * sc], [hw * 0.92, hw * 0.82, hw * 1.02], [0, 0, 0], true);
    rod(head, 0xf2ead6, [0, 0, 0.14 * sc], [0, -0.03 * sc, 0.28 * sc], hw * 0.65, hw * 0.42, 6);
    for (const side of SIDES) {
      rock(head, 0x1a1414, [side * hw * 0.56, 0.04 * sc, 0.17 * sc], [0.034 * sc, 0.034 * sc, 0.024 * sc], [0, 0, 0], true);
      rock(head, eyeCol, [side * hw * 0.56, 0.04 * sc, 0.19 * sc], [0.018 * sc, 0.018 * sc, 0.016 * sc], [0, 0, 0], true);
      rod(head, coat, [side * hw * 0.72, hw * 0.7, -0.02 * sc], [side * hw * 0.9, hw * 1.35, -0.04 * sc], 0.03 * sc, 0.008, 5);
    }
    joint(head, "Contact", [0, -0.02 * sc, 0.3 * sc]);
  } else if (isHippo) {
    // Fierce hooked eagle beak on Hippogriff!
    rock(head, 0xe8d5a8, [0, 0.03 * sc, 0.04 * sc], [hw, hw * 0.88, hw * 1.02], [0, 0, 0], true);
    rod(head, accent, [0, 0.02 * sc, 0.14 * sc], [0, 0, 0.34 * sc], 0.075 * sc, 0.034 * sc, 6);
    rod(head, 0x261e18, [0, 0, 0.32 * sc], [0, -0.09 * sc, 0.38 * sc], 0.035 * sc, 0.004, 5);
    for (const side of SIDES) {
      rock(head, eyeCol, [side * hw * 0.82, 0.04 * sc, 0.11 * sc], [0.024 * sc, 0.024 * sc, 0.024 * sc], [0, 0, 0], true);
      rod(head, 0x8f562b, [side * hw * 0.55, hw * 0.7, -0.02 * sc], [side * hw * 0.85, hw * 1.28, -0.1 * sc], 0.03 * sc, 0.006, 5);
    }
    joint(head, "Contact", [0, -0.04 * sc, 0.38 * sc]);
  } else {
    rock(head, coat, [0, 0.02 * sc, 0.06 * sc], [hw, hw * 0.88, hw * 1.08], [0, 0, 0], true);
    rod(head, isGorgon ? dark : coat, [0, 0.01 * sc, 0.1 * sc], [0, -0.05 * sc, (isHoary ? 0.34 : 0.32) * sc], hw * 0.74, hw * 0.48, 7);
    for (const side of SIDES) {
      rock(head, eyeCol, [side * hw * 0.76, 0.04 * sc, 0.14 * sc], [0.024 * sc, 0.024 * sc, 0.024 * sc], [0, 0, 0], true);
      if (isGorgon) {
        // Gleaming curving metallic bull horns + emerald petrifying breath nostrils!
        rod(head, 0xc8d2de, [side * hw * 0.65, 0.1 * sc, 0.04 * sc], [side * hw * 1.75, 0.2 * sc, 0.16 * sc], 0.052 * sc, 0.028 * sc, 6);
        rod(head, 0xe8eff6, [side * hw * 1.72, 0.19 * sc, 0.16 * sc], [side * hw * 1.48, 0.34 * sc, 0.42 * sc], 0.03 * sc, 0.004, 6);
        rock(head, accent, [side * hw * 0.34, -0.03 * sc, 0.33 * sc], [0.026 * sc, 0.026 * sc, 0.026 * sc], [0, 0, 0], true);
      } else if (isGlutton) {
        rod(head, 0xf2ead6, [side * hw * 0.38, -0.05 * sc, 0.28 * sc], [side * hw * 0.38, -0.14 * sc, 0.29 * sc], 0.026 * sc, 0.003, 5);
      } else {
        rod(head, coat, [side * hw * 0.55, hw * 0.72, -0.02 * sc], [side * hw * 0.72, hw * 1.44, -0.04 * sc], 0.032 * sc, 0.008, 5);
      }
    }
    joint(head, "Contact", [0, 0, (isGorgon ? 0.44 : 0.36) * sc]);
  }
  const jaw = joint(head, "Jaw", [0, -0.05 * sc, 0.08 * sc]);
  rod(jaw, isKren ? 0xf2ead6 : dark, [0, -0.01 * sc, 0], [0, -0.02 * sc, 0.2 * sc], hw * 0.52, hw * 0.32, 6);

  // Swept-back feathered wings for Hippogriff!
  const wings: Lote09Rig["wings"] = [];
  if (isHippo) {
    for (const side of SIDES) {
      const arm = joint(body, side > 0 ? "WingL" : "WingR", [side * bw * 0.72, bh * 0.72, bl * 0.22]);
      rod(arm, 0x8f562b, [0, 0, 0], [side * 0.54 * sc, 0.22 * sc, -0.1 * sc], 0.074 * sc, 0.048 * sc, 6);
      plate(arm, 0xb88446, [0, 0, -0.02 * sc], [[0, 0], [side * 0.54 * sc, 0.22 * sc], [side * 0.48 * sc, -0.26 * sc], [0, -0.22 * sc]], 0.024 * sc, [0.1, 0, 0]);
      const fan = joint(arm, side > 0 ? "WingLFan" : "WingRFan", [side * 0.54 * sc, 0.22 * sc, -0.1 * sc]);
      rod(fan, 0x563218, [0, 0, 0], [side * 0.68 * sc, 0.12 * sc, -0.04 * sc], 0.048 * sc, 0.014 * sc, 6);
      for (let f = 0; f < 4; f++) {
        rod(fan, 0x563218, [side * (0.08 + f * 0.08) * sc, 0, -0.02 * sc], [side * (0.72 - f * 0.13) * sc, (0.04 - f * 0.14) * sc, -0.04 * sc], 0.038 * sc, 0.01 * sc, 5);
      }
      plate(fan, 0x563218, [0, 0, -0.02 * sc], [[0, 0], [side * 0.68 * sc, 0.12 * sc], [side * 0.5 * sc, -0.34 * sc], [0, -0.36 * sc]], 0.02 * sc, [0.06, 0, 0]);
      wings.push({ side, arm, fan });
    }
  }

  // Tail tucked flush into rump
  const tail: T.Group[] = [];
  let tp: T.Group = body;
  for (let i = 0; i < 2; i++) {
    const droop = isHoary || isHippo || isGorgon;
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.04 * sc, -bl * 0.78] : [0, (droop ? -0.15 : -0.03) * sc, -0.22 * sc]);
    rod(seg, isHoary ? accent : dark, [0, 0, 0], [0, (droop ? -0.16 : -0.03) * sc, -0.24 * sc], (0.048 - i * 0.01) * sc, (0.038 - i * 0.012) * sc, 6);
    tail.push(seg);
    tp = seg;
  }

  // 4 grounded IK legs
  const legR = (isGorgon || isGlutton ? 0.088 : isKren ? 0.05 : 0.068) * sc;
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
    rod(upper, isHippo && !def.rear ? 0xd4a259 : coat, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.94, 6);
    rod(lower, isHippo && !def.rear ? accent : dark, [0, 0, 0], [0, 1, 0], legR * 0.9, legR * 0.74, 6);
    rock(foot, isHoary ? accent : isHippo && !def.rear ? accent : dark, [0, 0.038 * sc, 0.02 * sc], [legR * 1.15, 0.04 * sc, legR * 1.32], [0, 0, 0], true);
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
    wormSegs: [],
    quadLegs,
    arms: [],
    bipedLegs: [],
    wings,
    tentacles: [],
    wasps: [],
    bodyY,
    collapseY: 0.16 * sc,
    collapseRoll: isHippo ? 0.1 : 0.42,
  };
}

function buildHellwaspSwarm(): Lote09Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0, 0]);

  const black = 0x1b161a;
  const ember = lit(0xff6218);
  const wingCol = 0x5c3e44;

  const placements = [
    { x: 0.0, y: 0.24, z: 0.14, front: true },
    { x: -0.14, y: 0.28, z: 0.1, front: true },
    { x: 0.14, y: 0.22, z: 0.11, front: true },
    { x: -0.06, y: 0.34, z: 0.04, front: true },
    { x: 0.07, y: 0.18, z: 0.03, front: true },
    { x: -0.18, y: 0.2, z: -0.03, front: false },
    { x: 0.19, y: 0.29, z: -0.04, front: false },
    { x: 0.0, y: 0.32, z: -0.09, front: false },
    { x: -0.11, y: 0.16, z: -0.12, front: false },
    { x: 0.12, y: 0.24, z: -0.13, front: false },
    { x: 0.0, y: 0.2, z: -0.18, front: false },
  ];

  const wasps: WaspUnit[] = [];
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    const g = joint(body, `Wasp${i}`, [p.x, p.y, p.z]);
    // Striped hellfire-orange & obsidian wasp thorax + pointed stinger abdomen
    rock(g, black, [0, 0, 0.02], [0.022, 0.022, 0.03], [0, 0, 0], false);
    rock(g, ember, [0, 0.004, 0.052], [0.016, 0.016, 0.016], [0, 0, 0], false);
    rod(g, ember, [0, 0, -0.005], [0, -0.012, -0.068], 0.022, 0.003, 5);
    rock(g, black, [0, -0.004, -0.032], [0.023, 0.02, 0.012], [0, 0, 0], false);
    const wingL = joint(g, `WWingL${i}`, [0.015, 0.018, 0.01]);
    const wingR = joint(g, `WWingR${i}`, [-0.015, 0.018, 0.01]);
    plate(wingL, wingCol, [0, 0, 0], [[0, 0], [0.065, 0.02], [0.05, -0.02]], 0.004, [Math.PI / 2, 0, 0]);
    plate(wingR, wingCol, [0, 0, 0], [[0, 0], [-0.065, 0.02], [-0.05, -0.02]], 0.004, [Math.PI / 2, 0, 0]);
    if (i === 0) joint(g, "Contact", [0, 0, 0.07]);
    wasps.push({ group: g, wingL, wingR, baseX: p.x, baseY: p.y, baseZ: p.z, phase: i * 1.1, isFront: p.front });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "hellwasp-swarm",
    family: "wasps",
    root,
    body,
    tail: [],
    wormSegs: [],
    quadLegs: [],
    arms: [],
    bipedLegs: [],
    wings: [],
    tentacles: [],
    wasps,
    bodyY: 0,
    collapseY: 0,
    collapseRoll: 0,
  };
}

function buildKraken(): Lote09Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const skin = 0x1a4854;
  const dark = 0x102836;
  const barb = 0xd9c298;
  const eyeCol = lit(0xffb420);
  const sc = 2.45;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.24 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Spiked abyssal titan mantle cone + broad jagged fins + burning golden eyes!
  rock(body, skin, [0, 0.04 * sc, 0.04 * sc], [0.18 * sc, 0.15 * sc, 0.2 * sc], [0, 0, 0], true);
  const mantle = joint(body, "Mantle", [0, 0.14 * sc, -0.08 * sc]);
  rod(mantle, skin, [0, 0, 0], [0, 0.42 * sc, -0.44 * sc], 0.24 * sc, 0.055 * sc, 8);
  rock(mantle, dark, [0, 0.2 * sc, -0.2 * sc], [0.24 * sc, 0.22 * sc, 0.26 * sc], [-0.55, 0, 0], true);
  for (let sp = 0; sp < 4; sp++) {
    rod(mantle, barb, [0, (0.12 + sp * 0.09) * sc, (-0.1 - sp * 0.09) * sc], [0, (0.25 + sp * 0.09) * sc, (-0.18 - sp * 0.09) * sc], 0.036 * sc, 0.004, 5);
  }
  for (const side of SIDES) {
    plate(mantle, dark, [side * 0.1 * sc, 0.3 * sc, -0.3 * sc], [[0, 0.14 * sc], [side * 0.34 * sc, -0.02 * sc], [0, -0.2 * sc]], 0.03 * sc, [Math.PI / 2 - 0.55, 0, 0]);
    rock(body, dark, [side * 0.15 * sc, 0.1 * sc, 0.12 * sc], [0.06 * sc, 0.055 * sc, 0.06 * sc], [0, 0, 0], true);
    rock(body, eyeCol, [side * 0.175 * sc, 0.1 * sc, 0.15 * sc], [0.038 * sc, 0.034 * sc, 0.032 * sc], [0, 0, 0], true);
  }
  rod(body, 0x161214, [0, -0.06 * sc, 0.1 * sc], [0, -0.14 * sc, 0.18 * sc], 0.055 * sc, 0.01, 5);

  // 10 tentacles: 2 colossal barbed forward hunter-tentacles + 8 radial arms
  const tentacles: Lote09Rig["tentacles"] = [];
  const angles = [0.22, -0.22, 0.62, -0.62, 1.12, -1.12, 1.72, -1.72, 2.38, -2.38];
  for (let t = 0; t < 10; t++) {
    const a = angles[t];
    const isHunter = t < 2;
    const baseLen = (isHunter ? 0.31 : 0.22) * sc;
    const segs: T.Group[] = [];
    let parent: T.Group = body;
    for (let s = 0; s < 3; s++) {
      const len = baseLen * (1 - s * 0.14);
      const pos: Point = s === 0
        ? [Math.sin(a) * 0.14 * sc, -0.06 * sc, Math.cos(a) * 0.14 * sc]
        : [0, 0, baseLen * (1 - (s - 1) * 0.14) * 0.94];
      const seg = joint(parent, `KTent${t}_${s}`, pos);
      const r0 = (isHunter ? 0.052 : 0.048) * (1 - s * 0.26) * sc;
      const r1 = Math.max(0.008 * sc, r0 * 0.72);
      rod(seg, s === 2 ? dark : skin, [0, 0, 0], [0, 0, len], r0, r1, 6);
      if (isHunter && s >= 1) {
        for (const side of SIDES) {
          rod(seg, barb, [side * r0 * 0.7, 0, len * 0.55], [side * r0 * 1.8, 0.02 * sc, len * 0.8], 0.016 * sc, 0.002, 4);
        }
      }
      if (t === 0 && s === 2) joint(seg, "Contact", [0, 0, len]);
      segs.push(seg);
      parent = seg;
    }
    tentacles.push({ angle: a, isHunter, segs });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "kraken",
    family: "kraken",
    root,
    body,
    mantle,
    tail: [],
    wormSegs: [],
    quadLegs: [],
    arms: [],
    bipedLegs: [],
    wings: [],
    tentacles,
    wasps: [],
    bodyY,
    collapseY: 0.11 * sc,
    collapseRoll: 0.08,
  };
}

export function buildLote09Model(id: string): { root: T.Group; clips: T.AnimationClip[] } {
  const token = BESTIARIO_LOTE09_TOKENS.find((t) => t.id === id);
  const cueMs = token?.impactCueMs ?? 500;
  const rig: Lote09Rig =
    id === "frost-worm"
      ? buildFrostWorm()
      : id === "girallon" || id === "gray-render"
        ? buildBrute(id)
        : id === "hellwasp-swarm"
          ? buildHellwaspSwarm()
          : id === "kraken"
            ? buildKraken()
            : buildQuadLote09(id as "gorgon" | "gray-glutton" | "hippogriff" | "hoary-steed" | "krenshar");
  return { root: rig.root, clips: animateLote09(rig, cueMs) };
}

async function main() {
  const manifestEntries: Record<string, unknown>[] = [];
  for (const token of BESTIARIO_LOTE09_TOKENS) {
    const { root, clips } = buildLote09Model(token.id);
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
    resolve(process.cwd(), "assets/monsters/lote09/manifest.json"),
    `${JSON.stringify(manifestEntries, null, 2)}\n`,
  );
}

const isEntry = process.argv[1]?.endsWith("lote09/build.ts") || process.argv[1]?.endsWith("lote09\\build.ts");
if (isEntry) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
