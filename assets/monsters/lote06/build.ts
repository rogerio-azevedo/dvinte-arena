import { anatomy } from "../wildshape/anatomy";
import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE06_TOKENS } from "../../../lib/minis/bestiario-lote06";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { buildHydra, animateHydra } from "../hidras/hydra";
import { animateLote06 } from "./motion";

const SIDES = [-1, 1] as const;

export interface LegRig {
  side: -1 | 1;
  rear: boolean;
  hip: Point;
  footRest: Point;
  upper: T.Group;
  lower: T.Group;
  foot: T.Group;
}

export interface TentacleRig {
  baseAngle: number;
  isAttackArm: boolean;
  isLongClub?: boolean;
  segs: T.Group[];
  segLens: number[];
}

export interface RatUnit {
  group: T.Group;
  tail: T.Group;
  baseX: number;
  baseZ: number;
  baseYaw: number;
  phase: number;
  isFront: boolean;
}

export interface Lote06Rig {
  id: string;
  family: "octopus" | "squid" | "orca" | "rats" | "rhino" | "roc" | "wolverine";
  root: T.Group;
  body: T.Group;
  mantle?: T.Group;
  neckSegments: T.Group[];
  head?: T.Group;
  jaw?: T.Group;
  tail: T.Group[];
  legs: LegRig[];
  tentacles: TentacleRig[];
  fins: { side: -1 | 1; group: T.Group }[];
  wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[];
  raptorLegs?: { side: -1 | 1; thigh: T.Group; shin: T.Group; talon: T.Group }[];
  rats: RatUnit[];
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

function buildOctopus(id: "octopus" | "octopus-giant"): Lote06Rig {
  const giant = id === "octopus-giant";
  const brush = anatomy(id);
  const { rock, rod, lit, finish } = brush;

  const skin = giant ? 0x7d1e3c : 0xc95a2e;
  const dark = giant ? 0x4b1024 : 0x873218;
  const sucker = giant ? 0xebd3b0 : 0xf0ca9e;
  const eyeCol = lit(giant ? 0xffaa24 : 0xffcc30);
  const sc = giant ? 1.85 : 0.72;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.22 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Head collar & bulbous mantle tilted gracefully backward
  rock(body, skin, [0, 0.02 * sc, 0.02 * sc], [0.16 * sc, 0.13 * sc, 0.18 * sc], [0, 0, 0], true);
  const mantle = joint(body, "Mantle", [0, 0.12 * sc, -0.06 * sc]);
  rock(mantle, skin, [0, 0.14 * sc, -0.14 * sc], [0.22 * sc, 0.24 * sc, 0.28 * sc], [-0.42, 0, 0], true);
  rock(mantle, dark, [0, 0.24 * sc, -0.22 * sc], [0.17 * sc, 0.16 * sc, 0.18 * sc], [-0.45, 0, 0], true);
  if (giant) {
    for (let i = 0; i < 4; i++) {
      const a = (i - 1.5) * 0.35;
      rock(mantle, dark, [Math.sin(a) * 0.16 * sc, 0.26 * sc, -0.12 * sc - Math.abs(a) * 0.08 * sc], [0.045 * sc, 0.04 * sc, 0.055 * sc], [0, 0, 0], true);
    }
  }

  // Prominent lidded octopus eyes & dark parrot beak underneath
  for (const side of SIDES) {
    rock(body, dark, [side * 0.13 * sc, 0.1 * sc, 0.09 * sc], [0.06 * sc, 0.055 * sc, 0.065 * sc], [0, 0, 0], true);
    rock(body, eyeCol, [side * 0.155 * sc, 0.1 * sc, 0.125 * sc], [0.036 * sc, 0.036 * sc, 0.034 * sc], [0, 0, 0], true);
    rock(body, 0x161214, [side * 0.17 * sc, 0.1 * sc, 0.148 * sc], [0.026 * sc, 0.01 * sc, 0.012 * sc], [0, 0, 0], true);
  }
  rod(body, 0x1e1818, [0, -0.05 * sc, 0.08 * sc], [0, -0.11 * sc, 0.14 * sc], 0.042 * sc, 0.008 * sc, 5);

  // 8 radial articulated tentacles (3 segments each) with pale sucker studs
  const tentacles: TentacleRig[] = [];
  const angles = [0.28, -0.28, 0.88, -0.88, 1.55, -1.55, 2.35, -2.35];
  for (let t = 0; t < 8; t++) {
    const a = angles[t];
    const isAttackArm = t < 2;
    const baseLen = (isAttackArm ? 0.27 : 0.22) * sc;
    const segLens = [baseLen, baseLen * 0.85, baseLen * 0.72];
    const segs: T.Group[] = [];
    let parent: T.Group = body;
    for (let s = 0; s < 3; s++) {
      const pos: Point = s === 0
        ? [Math.sin(a) * 0.12 * sc, -0.06 * sc, Math.cos(a) * 0.12 * sc]
        : [0, 0, segLens[s - 1] * 0.94];
      const seg = joint(parent, `Tent${t}_${s}`, pos);
      const r0 = (0.056 - s * 0.015) * sc;
      const r1 = (0.042 - s * 0.014) * sc;
      rod(seg, s === 2 ? dark : skin, [0, 0, 0], [0, 0, segLens[s]], r0, Math.max(0.006 * sc, r1), 6);
      // Pale sucker studs underneath
      for (let k = 0; k < 2; k++) {
        const z = segLens[s] * (0.3 + k * 0.42);
        rock(seg, sucker, [0, -r0 * 0.78, z], [r0 * 0.62, r0 * 0.34, r0 * 0.56], [0, 0, 0], true);
      }
      if (t === 0 && s === 2) {
        joint(seg, "Contact", [0, 0, segLens[s]]);
      }
      segs.push(seg);
      parent = seg;
    }
    tentacles.push({ baseAngle: a, isAttackArm, segs, segLens });
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "octopus",
    root,
    body,
    mantle,
    neckSegments: [],
    tail: [],
    legs: [],
    tentacles,
    fins: [],
    wings: [],
    rats: [],
    bodyY,
    collapseY: 0.1 * sc,
    collapseRoll: 0.1,
  };
}

function buildSquid(id: "squid" | "squid-giant"): Lote06Rig {
  const giant = id === "squid-giant";
  const brush = anatomy(id);
  const { rock, rod, plate, lit, finish } = brush;

  const skin = giant ? 0xa31c26 : 0xc97b7f;
  const dark = giant ? 0x611018 : 0x914450;
  const pale = giant ? 0xf0d2bc : 0xf0d7d2;
  const eyeCol = lit(giant ? 0xffcc26 : 0xffe478);
  const sc = giant ? 2.15 : 0.92;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.25 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Hydrodynamic torpedo mantle trailing toward -Z with rear diamond fins
  const mantle = joint(body, "Mantle", [0, 0.04 * sc, -0.06 * sc]);
  rod(mantle, skin, [0, 0, 0.04 * sc], [0, 0.06 * sc, -0.66 * sc], 0.155 * sc, 0.045 * sc, 8);
  rock(mantle, skin, [0, 0.03 * sc, -0.24 * sc], [0.165 * sc, 0.155 * sc, 0.34 * sc], [0.08, 0, 0], true);
  rod(mantle, dark, [0, 0.06 * sc, -0.62 * sc], [0, 0.07 * sc, -0.82 * sc], 0.05 * sc, 0.008 * sc, 6);
  // Subtle dorsal stripes on giant squid
  if (giant) {
    for (let i = 0; i < 3; i++) {
      rock(mantle, dark, [0, 0.155 * sc, -0.14 * sc - i * 0.15 * sc], [0.11 * sc, 0.03 * sc, 0.045 * sc], [0, 0, 0], true);
    }
  }

  // Paired triangular lateral fins at rear of mantle
  const fins: { side: -1 | 1; group: T.Group }[] = [];
  for (const side of SIDES) {
    const fin = joint(mantle, side > 0 ? "FinL" : "FinR", [side * 0.07 * sc, 0.06 * sc, -0.56 * sc]);
    plate(
      fin,
      dark,
      [0, 0, 0],
      [
        [0, 0.14 * sc],
        [side * 0.28 * sc, -0.04 * sc],
        [0, -0.24 * sc],
      ],
      0.025 * sc,
      [Math.PI / 2, 0, 0],
    );
    fins.push({ side, group: fin });
  }

  // Head collar, huge eyes & central beak
  rock(body, skin, [0, 0, 0.06 * sc], [0.14 * sc, 0.13 * sc, 0.14 * sc], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(body, dark, [side * 0.125 * sc, 0.02 * sc, 0.09 * sc], [0.052 * sc, 0.058 * sc, 0.058 * sc], [0, 0, 0], true);
    rock(body, eyeCol, [side * 0.148 * sc, 0.02 * sc, 0.11 * sc], [0.034 * sc, 0.042 * sc, 0.04 * sc], [0, 0, 0], true);
    rock(body, 0x151218, [side * 0.165 * sc, 0.02 * sc, 0.122 * sc], [0.016 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
  }
  rod(body, 0x1c1416, [0, -0.03 * sc, 0.14 * sc], [0, -0.06 * sc, 0.22 * sc], 0.04 * sc, 0.008 * sc, 5);

  // 2 long club-tipped feeding tentacles + 6 shorter trailing arms projecting forward (+Z)
  const tentacles: TentacleRig[] = [];
  const armSpecs = [
    { a: 0.16, yOff: -0.01, long: true },
    { a: -0.16, yOff: -0.01, long: true },
    { a: 0.34, yOff: 0.05, long: false },
    { a: -0.34, yOff: 0.05, long: false },
    { a: 0.42, yOff: -0.05, long: false },
    { a: -0.42, yOff: -0.05, long: false },
    { a: 0.14, yOff: 0.07, long: false },
    { a: -0.14, yOff: -0.07, long: false },
  ];
  for (let t = 0; t < armSpecs.length; t++) {
    const spec = armSpecs[t];
    const baseLen = (spec.long ? 0.29 : 0.18) * sc;
    const segLens = [baseLen, baseLen * 0.9, baseLen * (spec.long ? 0.85 : 0.72)];
    const segs: T.Group[] = [];
    let parent: T.Group = body;
    for (let s = 0; s < 3; s++) {
      const pos: Point = s === 0
        ? [Math.sin(spec.a) * 0.1 * sc, spec.yOff * sc, 0.16 * sc]
        : [0, 0, segLens[s - 1] * 0.95];
      const seg = joint(parent, `Arm${t}_${s}`, pos);
      const r0 = (spec.long ? 0.032 : 0.038 - s * 0.009) * sc;
      const r1 = (spec.long && s === 2 ? 0.042 : Math.max(0.008, 0.028 - s * 0.009)) * sc;
      rod(seg, spec.long && s === 2 ? pale : skin, [0, 0, 0], [0, 0, segLens[s]], r0, r1, 6);
      if (spec.long && s === 2) {
        rock(seg, pale, [0, 0, segLens[s] * 0.72], [0.052 * sc, 0.026 * sc, 0.095 * sc], [0, 0, 0], true);
        if (giant) {
          for (const side of SIDES) {
            rod(seg, 0xfff0d4, [side * 0.035 * sc, 0, segLens[s] * 0.65], [side * 0.065 * sc, 0, segLens[s] * 0.85], 0.012 * sc, 0.002, 4);
          }
        }
        if (t === 0) joint(seg, "Contact", [0, 0, segLens[s] * 0.95]);
      }
      segs.push(seg);
      parent = seg;
    }
    tentacles.push({ baseAngle: spec.a, isAttackArm: spec.long, isLongClub: spec.long, segs, segLens });
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    family: "squid",
    root,
    body,
    mantle,
    neckSegments: [],
    tail: [],
    legs: [],
    tentacles,
    fins,
    wings: [],
    rats: [],
    bodyY,
    collapseY: 0.14 * sc,
    collapseRoll: Math.PI,
  };
}

function buildOrca(): Lote06Rig {
  const brush = anatomy("orca");
  const { rock, rod, plate, finish } = brush;

  const black = 0x161a24;
  const white = 0xf2f4f8;
  const saddle = 0x6a7384;
  const mouth = 0x7c2c3c;
  const sc = 1.65;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.42 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Streamlined black dorsal fuselage + crisp white ventral belly & flanking sweep
  rock(body, black, [0, 0.04 * sc, 0.05 * sc], [0.34 * sc, 0.32 * sc, 0.88 * sc], [0, 0, 0], true);
  rock(body, white, [0, -0.14 * sc, 0.1 * sc], [0.27 * sc, 0.21 * sc, 0.72 * sc], [0, 0, 0], true);
  // Iconic pale grey saddle patch behind dorsal fin
  rock(body, saddle, [0, 0.28 * sc, -0.24 * sc], [0.21 * sc, 0.09 * sc, 0.18 * sc], [0, 0, 0], true);

  // Iconic tall black triangular dorsal fin!
  plate(
    body,
    black,
    [-0.032 * sc, 0.26 * sc, 0.02 * sc],
    [
      [0, 0],
      [0.34 * sc, 0],
      [0.12 * sc, 0.56 * sc],
      [-0.02 * sc, 0.52 * sc],
    ],
    0.064 * sc,
    [0, Math.PI / 2, 0],
  );

  // Rounded whale melon snout & iconic white oval eye-patches
  const head = joint(body, "Head", [0, 0.02 * sc, 0.68 * sc]);
  rock(head, black, [0, 0.06 * sc, 0.14 * sc], [0.25 * sc, 0.21 * sc, 0.34 * sc], [0.1, 0, 0], true);
  rock(head, black, [0, 0.03 * sc, 0.34 * sc], [0.18 * sc, 0.13 * sc, 0.22 * sc], [0.06, 0, 0], true);
  for (const side of SIDES) {
    // White eye patch!
    rock(head, white, [side * 0.22 * sc, 0.09 * sc, 0.06 * sc], [0.055 * sc, 0.055 * sc, 0.135 * sc], [0, side * 0.18, 0], true);
    rock(head, 0x0c0e14, [side * 0.21 * sc, 0.04 * sc, 0.22 * sc], [0.022 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
    // White flank blaze sweeping up rear belly
    rock(body, white, [side * 0.28 * sc, -0.06 * sc, -0.36 * sc], [0.075 * sc, 0.095 * sc, 0.22 * sc], [0.32, 0, 0], true);
    // Upper teeth
    for (let t = 0; t < 4; t++) {
      const z = 0.16 * sc + t * 0.07 * sc;
      rod(head, white, [side * (0.14 - t * 0.02) * sc, -0.05 * sc, z], [side * (0.13 - t * 0.02) * sc, -0.1 * sc, z], 0.014 * sc, 0.002, 4);
    }
  }

  // Articulated white-chin lower jaw
  const jaw = joint(head, "Jaw", [0, -0.08 * sc, 0.08 * sc]);
  rock(jaw, white, [0, -0.04 * sc, 0.16 * sc], [0.16 * sc, 0.075 * sc, 0.24 * sc], [0, 0, 0], true);
  rock(jaw, mouth, [0, 0.01 * sc, 0.16 * sc], [0.12 * sc, 0.03 * sc, 0.2 * sc], [0, 0, 0], true);
  for (const side of SIDES) {
    for (let t = 0; t < 3; t++) {
      const z = 0.1 * sc + t * 0.07 * sc;
      rod(jaw, white, [side * (0.11 - t * 0.018) * sc, 0.01 * sc, z], [side * (0.11 - t * 0.018) * sc, 0.055 * sc, z], 0.012 * sc, 0.002, 4);
    }
  }
  joint(head, "Contact", [0, -0.02 * sc, 0.54 * sc]);

  // Broad rounded paddle pectoral flippers
  const fins: { side: -1 | 1; group: T.Group }[] = [];
  for (const side of SIDES) {
    const fin = joint(body, side > 0 ? "FinL" : "FinR", [side * 0.26 * sc, -0.14 * sc, 0.22 * sc]);
    rock(fin, black, [side * 0.2 * sc, -0.04 * sc, -0.06 * sc], [0.24 * sc, 0.038 * sc, 0.16 * sc], [0.1, side * -0.25, side * -0.28], true);
    fins.push({ side, group: fin });
  }

  // 3-segment undulating tail + horizontal tail flukes
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.01 * sc, -0.68 * sc] : [0, 0, -0.27 * sc]);
    const r0 = (0.21 - i * 0.05) * sc;
    const r1 = (0.16 - i * 0.05) * sc;
    rod(seg, black, [0, 0, 0], [0, 0, -0.3 * sc], r0, Math.max(0.05 * sc, r1), 7);
    if (i === 0) {
      rock(seg, white, [0, -0.1 * sc, -0.06 * sc], [0.14 * sc, 0.08 * sc, 0.14 * sc], [0, 0, 0], true);
    }
    if (i === 2) {
      for (const side of SIDES) {
        plate(
          seg,
          black,
          [0, 0.02 * sc, -0.26 * sc],
          [
            [0, 0.08 * sc],
            [side * 0.44 * sc, -0.12 * sc],
            [side * 0.34 * sc, -0.22 * sc],
            [0, -0.1 * sc],
          ],
          0.036 * sc,
          [Math.PI / 2, 0, 0],
        );
      }
    }
    tail.push(seg);
    tParent = seg;
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "orca",
    family: "orca",
    root,
    body,
    neckSegments: [],
    head,
    jaw,
    tail,
    legs: [],
    tentacles: [],
    fins,
    wings: [],
    rats: [],
    bodyY,
    collapseY: 0.2 * sc,
    collapseRoll: Math.PI,
  };
}

function buildRatSwarm(): Lote06Rig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0, 0]);

  const coats = [0x6e6054, 0x544940, 0x7c6c5d, 0x473f3a, 0x67584c];
  const pink = 0xb97c84;
  const pawCol = 0x6e5458;
  const eyeCol = lit(0xff2c24);

  const placements = [
    { x: 0.0, z: 0.16, yaw: 0.02, sc: 1.08, front: true },
    { x: -0.14, z: 0.11, yaw: -0.2, sc: 1.0, front: true },
    { x: 0.14, z: 0.1, yaw: 0.18, sc: 1.02, front: true },
    { x: -0.07, z: 0.01, yaw: 0.12, sc: 0.96, front: true },
    { x: 0.08, z: -0.01, yaw: -0.14, sc: 0.98, front: false },
    { x: -0.2, z: -0.04, yaw: -0.25, sc: 0.92, front: false },
    { x: 0.2, z: -0.05, yaw: 0.24, sc: 0.94, front: false },
    { x: -0.11, z: -0.15, yaw: -0.08, sc: 0.96, front: false },
    { x: 0.11, z: -0.16, yaw: 0.1, sc: 0.94, front: false },
  ];

  const rats: RatUnit[] = [];
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    const fur = coats[i % coats.length];
    const s = p.sc;
    const g = joint(body, `Rat${i}`, [p.x, 0.055 * s, p.z]);
    g.rotation.y = p.yaw;

    // Plump arched rodent torso, pointed snout, pink nose, round ears, glowing red eyes (flat low-poly for crisp compact swarm)
    rock(g, fur, [0, 0.01 * s, 0], [0.046 * s, 0.042 * s, 0.082 * s], [0, 0, 0], false);
    rock(g, fur, [0, 0.02 * s, 0.078 * s], [0.032 * s, 0.028 * s, 0.048 * s], [0.12, 0, 0], false);
    rock(g, pink, [0, 0.015 * s, 0.124 * s], [0.012 * s, 0.01 * s, 0.012 * s], [0, 0, 0], false);
    for (const side of SIDES) {
      rock(g, pink, [side * 0.024 * s, 0.044 * s, 0.056 * s], [0.01 * s, 0.014 * s, 0.006 * s], [0, 0, side * -0.25], false);
      rock(g, eyeCol, [side * 0.022 * s, 0.028 * s, 0.095 * s], [0.007 * s, 0.007 * s, 0.007 * s], [0, 0, 0], false);
      // Subtle muted paws tucked under body
      rock(g, pawCol, [side * 0.028 * s, -0.028 * s, 0.042 * s], [0.008 * s, 0.011 * s, 0.013 * s], [0, 0, 0], false);
      rock(g, pawCol, [side * 0.03 * s, -0.028 * s, -0.038 * s], [0.009 * s, 0.012 * s, 0.014 * s], [0, 0, 0], false);
    }
    const tail = joint(g, `RatTail${i}`, [0, -0.005 * s, -0.074 * s]);
    rod(tail, pink, [0, 0, 0], [0, -0.018 * s, -0.11 * s], 0.011 * s, 0.003 * s, 5);
    if (i === 0) joint(g, "Contact", [0, 0.01 * s, 0.14 * s]);

    rats.push({ group: g, tail, baseX: p.x, baseZ: p.z, baseYaw: p.yaw, phase: i * 1.15, isFront: p.front });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "rat-swarm",
    family: "rats",
    root,
    body,
    neckSegments: [],
    tail: [],
    legs: [],
    tentacles: [],
    fins: [],
    wings: [],
    rats,
    bodyY: 0,
    collapseY: 0,
    collapseRoll: 0,
  };
}

function buildRhino(): Lote06Rig {
  const brush = anatomy("rhino");
  const { rock, rod, finish } = brush;

  const hide = 0x676d74;
  const fold = 0x484d54;
  const belly = 0x7e8388;
  const hornCol = 0xcfc4ac;
  const hornTip = 0x3b3630;
  const sc = 1.24;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const bw = 0.34 * sc;
  const bh = 0.32 * sc;
  const bl = 0.66 * sc;

  // Massive armored hide torso with overlapping shoulder & rump armor folds
  rock(body, hide, [0, 0.02 * sc, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, belly, [0, -bh * 0.42, 0], [bw * 0.86, bh * 0.55, bl * 0.82], [0, 0, 0], true);
  // Shoulder armor shield + hump
  rock(body, fold, [0, 0.08 * sc, bl * 0.38], [bw * 1.08, bh * 1.06, bl * 0.3], [0, 0, 0], true);
  rock(body, hide, [0, 0.1 * sc, bl * 0.42], [bw * 1.03, bh * 1.02, bl * 0.24], [0, 0, 0], true);
  // Rump armor plate
  rock(body, fold, [0, 0.03 * sc, -bl * 0.42], [bw * 1.02, bh * 0.96, bl * 0.28], [0, 0, 0], true);
  rock(body, hide, [0, 0.04 * sc, -bl * 0.46], [bw * 0.96, bh * 0.92, bl * 0.22], [0, 0, 0], true);

  // Short thick neck & low-slung heavy horned head
  const neck = joint(body, "Neck0", [0, 0.02 * sc, bl * 0.78]);
  rod(neck, fold, [0, 0.02 * sc, -0.06 * sc], [0, -0.02 * sc, 0.22 * sc], 0.24 * sc, 0.2 * sc, 7);

  const head = joint(neck, "Head", [0, -0.03 * sc, 0.2 * sc]);
  rock(head, hide, [0, 0.02 * sc, 0.08 * sc], [0.19 * sc, 0.18 * sc, 0.24 * sc], [0.16, 0, 0], true);
  rod(head, hide, [0, 0.01 * sc, 0.14 * sc], [0, -0.05 * sc, 0.46 * sc], 0.16 * sc, 0.125 * sc, 7);
  // Iconic huge curved front nasal horn + smaller rear horn!
  rod(head, hornCol, [0, 0.02 * sc, 0.4 * sc], [0, 0.26 * sc, 0.56 * sc], 0.072 * sc, 0.036 * sc, 7);
  rod(head, hornTip, [0, 0.24 * sc, 0.55 * sc], [0, 0.44 * sc, 0.59 * sc], 0.038 * sc, 0.006 * sc, 6);
  rod(head, hornCol, [0, 0.08 * sc, 0.24 * sc], [0, 0.23 * sc, 0.3 * sc], 0.048 * sc, 0.01 * sc, 6);

  for (const side of SIDES) {
    rock(head, 0x161414, [side * 0.16 * sc, 0.04 * sc, 0.18 * sc], [0.022 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(head, fold, [side * 0.14 * sc, 0.15 * sc, -0.02 * sc], [side * 0.18 * sc, 0.26 * sc, -0.06 * sc], 0.042 * sc, 0.024 * sc, 5);
  }
  const jaw = joint(head, "Jaw", [0, -0.1 * sc, 0.14 * sc]);
  rod(jaw, fold, [0, 0, 0], [0, -0.02 * sc, 0.26 * sc], 0.11 * sc, 0.08 * sc, 6);
  joint(head, "Contact", [0, 0.38 * sc, 0.6 * sc]);

  // Short tufted tail
  const tail0 = joint(body, "Tail0", [0, 0.04 * sc, -bl * 0.94]);
  rod(tail0, fold, [0, 0, 0], [0, -0.24 * sc, -0.12 * sc], 0.038 * sc, 0.022 * sc, 5);
  rock(tail0, 0x262424, [0, -0.27 * sc, -0.14 * sc], [0.038 * sc, 0.055 * sc, 0.038 * sc], [0, 0, 0], true);

  // 4 stout pillar IK legs with 3-toed hooves
  const legR = 0.115 * sc;
  const legs: LegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.72, -bh * 0.32, bl * 0.54] as Point, foot: [-bw * 0.74, 0, bl * 0.56] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.72, -bh * 0.32, bl * 0.54] as Point, foot: [bw * 0.74, 0, bl * 0.56] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.72, -bh * 0.28, -bl * 0.54] as Point, foot: [-bw * 0.74, 0, -bl * 0.56] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.72, -bh * 0.28, -bl * 0.54] as Point, foot: [bw * 0.74, 0, -bl * 0.56] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Hoof${def.name}`);
    rod(upper, hide, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.96, 7);
    rod(lower, fold, [0, 0, 0], [0, 1, 0], legR * 0.94, legR * 0.84, 7);
    rock(foot, fold, [0, 0.055 * sc, 0.01 * sc], [legR * 0.98, 0.055 * sc, legR * 1.08], [0, 0, 0], true);
    for (let j = -1; j <= 1; j++) {
      rock(foot, hornCol, [j * legR * 0.48, 0.03 * sc, legR * 0.92], [legR * 0.28, 0.032 * sc, legR * 0.3], [0, 0, 0], true);
    }
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "rhinoceros",
    family: "rhino",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail: [tail0],
    legs,
    tentacles: [],
    fins: [],
    wings: [],
    rats: [],
    bodyY,
    collapseY: 0.24 * sc,
    collapseRoll: 0.52,
  };
}

function buildRoc(): Lote06Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const plumage = 0x7a4d26;
  const darkPlume = 0x3b2314;
  const goldNeck = 0xd6a452;
  const chest = 0xa0703a;
  const beakCol = 0xeab946;
  const talonCol = 0xdfab3c;
  const clawCol = 0x1b1614;
  const eyeCol = lit(0xffd42c);
  const sc = 1.68;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.74 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Noble upright-angled raptor torso
  rock(body, plumage, [0, 0.06 * sc, 0.02 * sc], [0.32 * sc, 0.34 * sc, 0.54 * sc], [-0.28, 0, 0], true);
  rock(body, chest, [0, 0.02 * sc, 0.22 * sc], [0.27 * sc, 0.28 * sc, 0.34 * sc], [-0.24, 0, 0], true);
  // Shaggy golden shoulder mantle feathers
  for (let i = 0; i < 6; i++) {
    const a = (i / 5 - 0.5) * 1.9;
    rod(body, goldNeck, [Math.sin(a) * 0.22 * sc, 0.32 * sc, 0.2 * sc + Math.cos(a) * 0.08 * sc], [Math.sin(a) * 0.28 * sc, 0.14 * sc, 0.12 * sc], 0.075 * sc, 0.025 * sc, 5);
  }

  // Sweeping neck & eagle head with fierce hooked golden beak & crest plumes
  const neck = joint(body, "Neck0", [0, 0.3 * sc, 0.22 * sc]);
  rod(neck, goldNeck, [0, -0.04 * sc, 0], [0, 0.28 * sc, 0.1 * sc], 0.17 * sc, 0.135 * sc, 7);

  const head = joint(neck, "Head", [0, 0.3 * sc, 0.11 * sc]);
  rock(head, goldNeck, [0, 0.04 * sc, 0.04 * sc], [0.145 * sc, 0.135 * sc, 0.17 * sc], [0, 0, 0], true);
  // Fierce swept crest plumes
  for (let i = -1; i <= 1; i++) {
    rod(head, darkPlume, [i * 0.055 * sc, 0.12 * sc, -0.04 * sc], [i * 0.1 * sc, 0.2 * sc, -0.26 * sc], 0.042 * sc, 0.008 * sc, 5);
  }
  // Hooked eagle beak!
  rod(head, beakCol, [0, 0.03 * sc, 0.15 * sc], [0, 0.01 * sc, 0.36 * sc], 0.082 * sc, 0.045 * sc, 6);
  rod(head, clawCol, [0, 0.01 * sc, 0.34 * sc], [0, -0.1 * sc, 0.42 * sc], 0.042 * sc, 0.005 * sc, 5);
  const jaw = joint(head, "Jaw", [0, -0.04 * sc, 0.14 * sc]);
  rod(jaw, beakCol, [0, 0, 0], [0, -0.02 * sc, 0.18 * sc], 0.052 * sc, 0.02 * sc, 5);

  for (const side of SIDES) {
    rock(head, darkPlume, [side * 0.11 * sc, 0.08 * sc, 0.1 * sc], [0.04 * sc, 0.025 * sc, 0.075 * sc], [0.1, 0, side * -0.25], true);
    rock(head, eyeCol, [side * 0.115 * sc, 0.05 * sc, 0.11 * sc], [0.026 * sc, 0.026 * sc, 0.028 * sc], [0, 0, 0], true);
    rock(head, clawCol, [side * 0.132 * sc, 0.05 * sc, 0.128 * sc], [0.012 * sc, 0.015 * sc, 0.012 * sc], [0, 0, 0], true);
  }

  // Broad fanned wedge tail feathers
  const tail0 = joint(body, "Tail0", [0, -0.12 * sc, -0.44 * sc]);
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.24;
    plate(
      tail0,
      i % 2 === 0 ? darkPlume : plumage,
      [0, 0, 0],
      [
        [0, 0],
        [Math.sin(a - 0.12) * 0.72 * sc, -Math.cos(a - 0.12) * 0.72 * sc],
        [Math.sin(a + 0.12) * 0.72 * sc, -Math.cos(a + 0.12) * 0.72 * sc],
      ],
      0.024 * sc,
      [Math.PI / 2 - 0.22, 0, 0],
    );
  }

  // Colossal 2-stage articulated feathered wings!
  const wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[] = [];
  for (const side of SIDES) {
    const arm = joint(body, side > 0 ? "WingL" : "WingR", [side * 0.26 * sc, 0.22 * sc, 0.06 * sc]);
    rod(arm, plumage, [0, 0, 0], [side * 0.68 * sc, 0.14 * sc, -0.08 * sc], 0.1 * sc, 0.068 * sc, 6);
    plate(
      arm,
      plumage,
      [0, 0.02 * sc, -0.02 * sc],
      [
        [0, 0],
        [side * 0.68 * sc, 0.14 * sc],
        [side * 0.62 * sc, -0.42 * sc],
        [0, -0.34 * sc],
      ],
      0.032 * sc,
      [0.12, 0, 0],
    );
    const fan = joint(arm, side > 0 ? "WingLFan" : "WingRFan", [side * 0.68 * sc, 0.14 * sc, -0.08 * sc]);
    rod(fan, darkPlume, [0, 0, 0], [side * 0.88 * sc, 0.08 * sc, -0.04 * sc], 0.065 * sc, 0.018 * sc, 6);
    // 5 fanned sweeping primary flight feathers!
    for (let f = 0; f < 5; f++) {
      const fx = side * (0.98 - f * 0.14) * sc;
      const fy = (0.04 - f * 0.17) * sc;
      rod(fan, f < 3 ? darkPlume : plumage, [side * (0.12 + f * 0.08) * sc, 0, -0.02 * sc], [fx, fy, -0.06 * sc], 0.055 * sc, 0.015 * sc, 5);
    }
    plate(
      fan,
      darkPlume,
      [0, 0, -0.03 * sc],
      [
        [0, 0.04 * sc],
        [side * 0.88 * sc, 0.08 * sc],
        [side * 0.66 * sc, -0.46 * sc],
        [0, -0.52 * sc],
      ],
      0.024 * sc,
      [0.08, 0, 0],
    );
    wings.push({ side, arm, fan });
  }

  // Two muscular feathered raptor legs + giant 4-clawed grasping talons!
  const raptorLegs: NonNullable<Lote06Rig["raptorLegs"]> = [];
  for (const side of SIDES) {
    const thigh = joint(body, side > 0 ? "ThighL" : "ThighR", [side * 0.2 * sc, -0.18 * sc, 0.02 * sc]);
    rod(thigh, plumage, [0, 0, 0], [0, -0.26 * sc, -0.04 * sc], 0.135 * sc, 0.085 * sc, 6);
    const shin = joint(thigh, side > 0 ? "ShinL" : "ShinR", [0, -0.26 * sc, -0.04 * sc]);
    rod(shin, talonCol, [0, 0, 0], [0, -0.28 * sc, 0.06 * sc], 0.068 * sc, 0.052 * sc, 6);
    const talon = joint(shin, side > 0 ? "TalonL" : "TalonR", [0, -0.28 * sc, 0.06 * sc]);
    rock(talon, talonCol, [0, 0.02 * sc, 0.02 * sc], [0.08 * sc, 0.045 * sc, 0.09 * sc], [0, 0, 0], true);
    // 3 forward curved talons + 1 rear hallux
    for (let c = -1; c <= 1; c++) {
      const tx = c * 0.065 * sc;
      rod(talon, talonCol, [tx * 0.5, 0.01 * sc, 0.06 * sc], [tx, -0.01 * sc, 0.2 * sc], 0.026 * sc, 0.016 * sc, 5);
      rod(talon, clawCol, [tx, -0.01 * sc, 0.19 * sc], [tx * 1.1, -0.06 * sc, 0.29 * sc], 0.018 * sc, 0.002, 4);
    }
    rod(talon, talonCol, [0, 0.01 * sc, -0.05 * sc], [0, -0.01 * sc, -0.16 * sc], 0.025 * sc, 0.014 * sc, 4);
    rod(talon, clawCol, [0, -0.01 * sc, -0.15 * sc], [0, -0.06 * sc, -0.23 * sc], 0.016 * sc, 0.002, 4);
    if (side === -1) joint(talon, "Contact", [0, -0.04 * sc, 0.3 * sc]);
    raptorLegs.push({ side, thigh, shin, talon });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "roc",
    family: "roc",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail: [tail0],
    legs: [],
    tentacles: [],
    fins: [],
    wings,
    raptorLegs,
    rats: [],
    bodyY,
    collapseY: 0.2 * sc,
    collapseRoll: 0.14,
  };
}

function buildWolverine(): Lote06Rig {
  const brush = anatomy("wolverine");
  const { rock, rod, lit, finish } = brush;

  const fur = 0x3b271c;
  const dark = 0x20150f;
  const stripe = 0xd6aa68;
  const brow = 0x9b8064;
  const bone = 0xdfd0ae;
  const eyeCol = lit(0xffa428);
  const sc = 0.88;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.36 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const bw = 0.23 * sc;
  const bh = 0.2 * sc;
  const bl = 0.42 * sc;

  rock(body, fur, [0, 0.02 * sc, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, dark, [0, -bh * 0.42, 0.02 * sc], [bw * 0.86, bh * 0.56, bl * 0.84], [0, 0, 0], true);
  // Flush contoured golden flank saddle band (NO dire bone spikes!)
  for (const side of SIDES) {
    rod(body, stripe, [side * bw * 0.68, 0.05 * sc, bl * 0.48], [side * bw * 0.84, 0.04 * sc, 0], 0.04 * sc, 0.044 * sc, 6);
    rod(body, stripe, [side * bw * 0.84, 0.04 * sc, 0], [side * bw * 0.58, 0.03 * sc, -bl * 0.66], 0.044 * sc, 0.028 * sc, 6);
  }

  const neck = joint(body, "Neck0", [0, 0.04 * sc, bl * 0.78]);
  rod(neck, fur, [0, 0, -0.04 * sc], [0, 0.05 * sc, 0.14 * sc], bw * 0.72, bw * 0.58, 7);

  const head = joint(neck, "Head", [0, 0.06 * sc, 0.16 * sc]);
  const hw = 0.14 * sc;
  rock(head, fur, [0, 0.02 * sc, 0.04 * sc], [hw, hw * 0.84, hw * 1.02], [0, 0, 0], true);
  rock(head, brow, [0, 0.06 * sc, 0.08 * sc], [hw * 0.86, hw * 0.42, hw * 0.72], [0, 0, 0], true);
  rod(head, dark, [0, 0.01 * sc, 0.06 * sc], [0, -0.02 * sc, 0.22 * sc], hw * 0.66, hw * 0.36, 7);
  rock(head, 0x161212, [0, -0.015 * sc, 0.23 * sc], [hw * 0.26, hw * 0.22, 0.03 * sc], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(head, eyeCol, [side * hw * 0.6, 0.04 * sc, 0.11 * sc], [0.02 * sc, 0.02 * sc, 0.02 * sc], [0, 0, 0], true);
    rock(head, dark, [side * hw * 0.72, hw * 0.74, -0.01 * sc], [0.035 * sc, 0.04 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(head, 0xf7efd8, [side * hw * 0.26, -0.03 * sc, 0.18 * sc], [side * hw * 0.26, -0.075 * sc, 0.18 * sc], 0.012 * sc, 0.002, 4);
  }
  const jaw = joint(head, "Jaw", [0, -0.04 * sc, 0.06 * sc]);
  rod(jaw, dark, [0, -0.01 * sc, 0], [0, -0.02 * sc, 0.15 * sc], hw * 0.46, hw * 0.28, 6);

  // Bushy 2-segment golden-to-dark tail
  const tail: T.Group[] = [];
  const tSegLen = 0.17 * sc;
  let tParent: T.Group = body;
  for (let i = 0; i < 2; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.02 * sc, -bl * 0.92] : [0, -0.015 * sc, -tSegLen * 0.88]);
    rod(seg, i === 0 ? stripe : dark, [0, 0, 0], [0, -0.02 * sc, -tSegLen], (0.058 - i * 0.01) * sc, (0.046 - i * 0.012) * sc, 6);
    tail.push(seg);
    tParent = seg;
  }

  const legR = 0.066 * sc;
  const legs: LegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.72, -bh * 0.3, bl * 0.56] as Point, foot: [-bw * 0.76, 0, bl * 0.62] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.72, -bh * 0.3, bl * 0.56] as Point, foot: [bw * 0.76, 0, bl * 0.62] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.72, -bh * 0.26, -bl * 0.58] as Point, foot: [-bw * 0.76, 0, -bl * 0.62] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.72, -bh * 0.26, -bl * 0.58] as Point, foot: [bw * 0.76, 0, -bl * 0.62] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);
    rod(upper, fur, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.96, 6);
    rod(lower, dark, [0, 0, 0], [0, 1, 0], legR * 0.94, legR * 0.82, 6);
    const pw = 0.088 * sc;
    rock(foot, dark, [0, 0.034 * sc, 0.02 * sc], [pw, 0.034 * sc, pw * 1.18], [0, 0, 0], true);
    const clawLen = 0.095 * sc;
    for (let c = 0; c < 4; c++) {
      const cx = (c - 1.5) * pw * 0.44;
      rod(foot, bone, [cx, 0.026 * sc, pw * 0.9], [cx, 0.008 * sc, pw * 0.9 + clawLen], 0.013 * sc, 0.002, 4);
    }
    if (def.name === "FR") {
      joint(foot, "Contact", [0, 0.02 * sc, pw * 0.9 + clawLen]);
    }
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: "wolverine",
    family: "wolverine",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail,
    legs,
    tentacles: [],
    fins: [],
    wings: [],
    rats: [],
    bodyY,
    collapseY: 0.15 * sc,
    collapseRoll: 0.4,
  };
}

export function buildLote06Model(id: string): { root: T.Group; clips: T.AnimationClip[] } {
  const token = BESTIARIO_LOTE06_TOKENS.find((t) => t.id === id);
  const cueMs = token?.impactCueMs ?? 500;
  if (id === "six-headed-hydra") {
    const rig = buildHydra(id, 6);
    return { root: rig.root, clips: animateHydra(rig, cueMs) };
  }
  const rig: Lote06Rig =
    id === "octopus" || id === "octopus-giant"
      ? buildOctopus(id)
      : id === "squid" || id === "squid-giant"
        ? buildSquid(id)
        : id === "orca"
          ? buildOrca()
          : id === "rat-swarm"
            ? buildRatSwarm()
            : id === "rhinoceros"
              ? buildRhino()
              : id === "roc"
                ? buildRoc()
                : buildWolverine();
  return { root: rig.root, clips: animateLote06(rig, cueMs) };
}

async function main() {
  const manifestEntries: Record<string, unknown>[] = [];
  for (const token of BESTIARIO_LOTE06_TOKENS) {
    const { root, clips } = buildLote06Model(token.id);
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
    resolve(process.cwd(), "assets/monsters/lote06/manifest.json"),
    `${JSON.stringify(manifestEntries, null, 2)}\n`,
  );
}

const isEntry = process.argv[1]?.endsWith("lote06/build.ts") || process.argv[1]?.endsWith("lote06\\build.ts");
if (isEntry) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
