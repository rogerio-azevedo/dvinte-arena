import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BESTIARIO_LOTE03_TOKENS } from "../../../lib/minis/bestiario-lote03";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animateLote03, type LegRig, type Lote03Rig } from "./motion";

const SIDES: readonly (-1 | 1)[] = [-1, 1];
const { PI } = Math;

function optimizeGeometry(root: T.Group) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const geometry = mergeVertices(obj.geometry, 1e-5);
    const rgb = geometry.getAttribute("color");
    const bytes = Uint8Array.from(rgb.array, (c: number) => Math.round(c * 255));
    geometry.setAttribute("color", new T.Uint8BufferAttribute(bytes, 3, true));
    obj.geometry = geometry;
  });
}

function buildTRex(): Lote03Rig {
  const brush = sculpt();
  const { rock, box, rod, lit, finish } = brush;

  const skin = 0x566337;
  const dark = 0x333b22;
  const stripe = 0x26291a;
  const belly = 0xbfb07e;
  const tooth = 0xf6eed8;
  const eyeCol = lit(0xf5a623);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 1.12;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Massive muscular theropod trunk
  rock(body, skin, [0, 0.08, 0.04], [0.42, 0.44, 0.72], [-0.14, 0, 0], true);
  rock(body, belly, [0, -0.1, 0.08], [0.34, 0.3, 0.62], [-0.12, 0, 0], true);
  // Dark dorsal tiger-bands & osteoderm spine bumps
  for (let i = 0; i < 5; i++) {
    const z = 0.48 - i * 0.24;
    rock(body, stripe, [0, 0.24, z], [0.38 - i * 0.02, 0.26, 0.075], [0, 0, 0], true);
    rock(body, dark, [0, 0.51, z], [0.06, 0.08, 0.08], [0, 0, 0], true);
  }

  // Iconic tiny two-fingered T-Rex forelimbs!
  for (const side of SIDES) {
    rod(body, skin, [side * 0.34, -0.02, 0.48], [side * 0.32, -0.22, 0.56], 0.068, 0.046, 6);
    rod(body, dark, [side * 0.32, -0.22, 0.56], [side * 0.28, -0.28, 0.7], 0.044, 0.032, 6);
    for (const c of [-0.025, 0.025]) {
      rod(body, tooth, [side * 0.28 + c, -0.28, 0.7], [side * 0.28 + c, -0.34, 0.77], 0.015, 0.002, 4);
    }
  }

  // Thick muscular S-neck
  const neck = joint(body, "Neck0", [0, 0.22, 0.54]);
  rod(neck, skin, [0, -0.04, -0.06], [0, 0.32, 0.36], 0.29, 0.22, 8);
  rod(neck, belly, [0, -0.12, 0.04], [0, 0.18, 0.4], 0.22, 0.16, 7);

  // Iconic MASSIVE boxy Tyrannosaurus skull!
  const head = joint(neck, "Head", [0, 0.34, 0.38]);
  box(head, skin, [0, 0.08, 0.14], [0.38, 0.32, 0.34], [0, 0, 0], 0.07);
  box(head, skin, [0, 0.06, 0.48], [0.3, 0.24, 0.48], [0.05, 0, 0], 0.065);
  box(head, dark, [0, 0.19, 0.38], [0.24, 0.09, 0.56], [0.04, 0, 0], 0.03);
  // Heavy brow ridges, eyes, and lethal rows of banana-sized teeth!
  for (const side of SIDES) {
    box(head, dark, [side * 0.17, 0.2, 0.16], [0.07, 0.08, 0.18], [0, 0, side * 0.18], 0.02);
    rock(head, 0x161410, [side * 0.18, 0.12, 0.18], [0.038, 0.04, 0.04], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.195, 0.12, 0.195], [0.028, 0.03, 0.026], [0, 0, 0], true);
    for (let t = 0; t < 6; t++) {
      rod(
        head,
        tooth,
        [side * (0.125 - t * 0.006), -0.055, 0.26 + t * 0.082],
        [side * (0.12 - t * 0.006), -0.155, 0.26 + t * 0.082],
        0.024,
        0.004,
        5,
      );
    }
  }

  // Heavy articulated lower jaw + tongue + lower teeth
  const jaw = joint(head, "Jaw", [0, -0.08, 0.12]);
  box(jaw, belly, [0, -0.05, 0.3], [0.26, 0.13, 0.56], [0, 0, 0], 0.04);
  rock(jaw, 0xba484e, [0, 0.015, 0.28], [0.1, 0.03, 0.24], [0, 0, 0], true);
  for (const side of SIDES) {
    for (let t = 0; t < 5; t++) {
      rod(
        jaw,
        tooth,
        [side * (0.1 - t * 0.005), 0.01, 0.2 + t * 0.078],
        [side * (0.095 - t * 0.005), 0.09, 0.2 + t * 0.078],
        0.02,
        0.003,
        4,
      );
    }
  }
  joint(head, "Contact", [0, -0.04, 0.76]);

  // Massive tapering counterbalance tail (4 segments)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(
      tParent,
      `Tail${i}`,
      i === 0 ? [0, 0.1, -0.58] : [0, 0, -0.44],
    );
    seg.rotation.set(i === 0 ? 0.06 : 0.02, 0, 0);
    rod(seg, skin, [0, 0, 0], [0, 0, -0.46], 0.27 - i * 0.058, 0.21 - i * 0.052, 7);
    if (i < 3) {
      rock(seg, stripe, [0, 0.14 - i * 0.03, -0.22], [0.16 - i * 0.035, 0.08, 0.08], [0, 0, 0], true);
    }
    tail.push(seg);
    tParent = seg;
  }

  // 2 Towering Muscular Hind Legs + 3-toed dinosaur feet
  const legs: LegRig[] = [];
  for (const side of SIDES) {
    const suffix = side < 0 ? "R" : "L";
    const upper = joint(root, `LegUpper${suffix}`);
    const lower = joint(root, `LegLower${suffix}`);
    const foot = joint(root, `Foot${suffix}`);

    rod(upper, skin, [0, 0, 0], [0, 1, 0], 0.22, 0.125, 8);
    rod(lower, dark, [0, 0, 0], [0, 1, 0], 0.118, 0.092, 7);

    const fh = 0.08;
    rock(foot, dark, [0, fh, 0.06], [0.16, fh, 0.22], [0, 0, 0], true);
    for (const tx of [-0.11, 0, 0.11]) {
      rod(foot, dark, [tx, fh * 0.8, 0.18], [tx * 1.15, fh * 0.45, 0.36], 0.048, 0.032, 5);
      rod(foot, tooth, [tx * 1.15, fh * 0.45, 0.36], [tx * 1.22, fh * 0.15, 0.46], 0.03, 0.004, 5);
    }

    legs.push({
      side,
      rear: true,
      hip: [side * 0.32, -0.06, -0.08],
      footRest: [side * 0.34, 0.0, 0.0],
      upper,
      lower,
      foot,
    });
  }

  finish();
  optimizeGeometry(root);

  return {
    id: "tyrannosaurus",
    family: "trex",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail,
    legs,
    bodyY,
    collapseY: 0.4,
    collapseRoll: 1.38,
  };
}

function buildTriceratops(): Lote03Rig {
  const brush = sculpt();
  const { rock, rod, plate, finish } = brush;

  const skin = 0x7c5c43;
  const dark = 0x4f3928;
  const plateCol = 0x996d49;
  const belly = 0xb59777;
  const horn = 0xf2e6c8;
  const eyeCol = 0x261a12;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.78;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Massive armored quadrupedal ceratopsian barrel
  rock(body, skin, [0, 0.04, 0], [0.54, 0.48, 0.78], [0, 0, 0], true);
  rock(body, belly, [0, -0.18, 0], [0.46, 0.32, 0.68], [0, 0, 0], true);
  rock(body, dark, [0, 0.34, 0.04], [0.42, 0.24, 0.66], [0, 0, 0], true);
  // Subtle dorsal armor ridges
  for (let i = 0; i < 4; i++) {
    rock(body, plateCol, [0, 0.48, 0.36 - i * 0.24], [0.16, 0.08, 0.14], [0, 0, 0], true);
  }

  // Thick short armored neck
  const neck = joint(body, "Neck0", [0, 0.08, 0.62]);
  rod(neck, skin, [0, 0, -0.06], [0, 0.06, 0.26], 0.34, 0.3, 8);

  // Iconic Triceratops Skull: massive scalloped bone frill + 3 horns + hooked beak!
  const head = joint(neck, "Head", [0, 0.08, 0.28]);
  // Huge sweeping armored frill!
  plate(
    head,
    plateCol,
    [0, -0.05, -0.06],
    [
      [-0.56, 0.14],
      [-0.48, 0.56],
      [-0.22, 0.76],
      [0, 0.82],
      [0.22, 0.76],
      [0.48, 0.56],
      [0.56, 0.14],
      [0.34, -0.06],
      [-0.34, -0.06],
    ],
    0.11,
    [-0.34, 0, 0],
  );
  // Scalloped ivory hornlets ringing outer frill edge!
  const frillEdge: [number, number][] = [
    [-0.52, 0.32], [-0.42, 0.58], [-0.2, 0.75], [0, 0.8], [0.2, 0.75], [0.42, 0.58], [0.52, 0.32],
  ];
  for (const [fx, fy] of frillEdge) {
    rod(head, horn, [fx, fy * 0.88 - 0.02, -0.06 - fy * 0.28], [fx * 1.15, fy * 1.02 + 0.04, -0.14 - fy * 0.34], 0.048, 0.008, 5);
  }
  // Skull & parrot-like hooked beak
  rock(head, skin, [0, 0.04, 0.18], [0.28, 0.25, 0.32], [0, 0, 0], true);
  rod(head, dark, [0, 0.01, 0.28], [0, -0.08, 0.64], 0.22, 0.12, 7);
  // Hooked keratin beak tip
  rod(head, 0x3b2c20, [0, -0.05, 0.6], [0, -0.18, 0.7], 0.1, 0.03, 6);

  // TWO HUGE SWEEPING BROW HORNS + ONE NASAL HORN!
  for (const side of SIDES) {
    rod(head, horn, [side * 0.19, 0.24, 0.16], [side * 0.28, 0.36, 0.58], 0.085, 0.052, 7);
    rod(head, horn, [side * 0.28, 0.36, 0.58], [side * 0.3, 0.42, 0.94], 0.052, 0.008, 7);
    rock(head, eyeCol, [side * 0.24, 0.09, 0.22], [0.034, 0.034, 0.034], [0, 0, 0], true);
    rock(head, 0xffffff, [side * 0.26, 0.105, 0.235], [0.01, 0.01, 0.01], [0, 0, 0], true);
  }
  // Nasal horn
  rod(head, horn, [0, 0.06, 0.52], [0, 0.32, 0.66], 0.068, 0.01, 6);
  // Contact marker at sweeping brow-horn tips!
  joint(head, "Contact", [0, 0.38, 0.95]);

  // Articulated lower beak jaw
  const jaw = joint(head, "Jaw", [0, -0.1, 0.18]);
  rod(jaw, belly, [0, -0.02, 0.04], [0, -0.05, 0.4], 0.14, 0.08, 6);

  // Heavy tapering ceratopsian tail (3 segments)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.02, -0.66] : [0, -0.04, -0.34]);
    rod(seg, skin, [0, 0, 0], [0, -0.04, -0.36], 0.24 - i * 0.065, 0.17 - i * 0.055, 7);
    tail.push(seg);
    tParent = seg;
  }

  // 4 Pillar-like Elephantine Legs
  const legDefs: Array<{ name: string; side: -1 | 1; rear: boolean; hip: Point; foot: Point }> = [
    { name: "FR", side: -1, rear: false, hip: [-0.42, -0.18, 0.44], foot: [-0.46, 0, 0.48] },
    { name: "FL", side: 1, rear: false, hip: [0.42, -0.18, 0.44], foot: [0.46, 0, 0.48] },
    { name: "BR", side: -1, rear: true, hip: [-0.44, -0.16, -0.46], foot: [-0.46, 0, -0.48] },
    { name: "BL", side: 1, rear: true, hip: [0.44, -0.16, -0.46], foot: [0.46, 0, -0.48] },
  ];
  const legs: LegRig[] = [];
  for (const def of legDefs) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);

    rod(upper, skin, [0, 0, 0], [0, 1, 0], 0.17, 0.135, 7);
    rod(lower, dark, [0, 0, 0], [0, 1, 0], 0.13, 0.115, 7);
    rock(foot, dark, [0, 0.075, 0.02], [0.145, 0.075, 0.16], [0, 0, 0], true);
    for (const c of [-0.07, 0, 0.07]) {
      rock(foot, horn, [c, 0.04, 0.155], [0.036, 0.038, 0.04], [0, 0, 0], true);
    }

    legs.push({
      side: def.side,
      rear: def.rear,
      hip: def.hip,
      footRest: def.foot,
      upper,
      lower,
      foot,
    });
  }

  finish();
  optimizeGeometry(root);

  return {
    id: "triceratops",
    family: "triceratops",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail,
    legs,
    bodyY,
    collapseY: 0.34,
    collapseRoll: 0.4,
  };
}

interface SharkSpec {
  back: number;
  flank: number;
  belly: number;
  finTip: number;
  eye: number;
  litEye?: boolean;
  scale: number;
  stripes?: boolean;
  dire?: boolean;
}

const SHARK_SPECS: Record<string, SharkSpec> = {
  "shark-medium": {
    back: 0x4c6b82,
    flank: 0x6b8aa1,
    belly: 0xe3ecf0,
    finTip: 0x202d38,
    eye: 0x101418,
    scale: 0.85,
  },
  "shark-large": {
    back: 0x4b5c69,
    flank: 0x6b7d8a,
    belly: 0xdce4e8,
    finTip: 0x2a353d,
    eye: 0x121518,
    scale: 1.05,
    stripes: true,
  },
  "shark-huge": {
    back: 0x384d63,
    flank: 0x546e87,
    belly: 0xf0f4f7,
    finTip: 0x223040,
    eye: 0x0d1014,
    scale: 1.28,
  },
  "dire-shark": {
    back: 0x242838,
    flank: 0x3b4057,
    belly: 0xb6bec9,
    finTip: 0x141621,
    eye: 0xff8c1f,
    litEye: true,
    scale: 1.44,
    dire: true,
  },
};

function buildShark(id: string): Lote03Rig {
  const s = SHARK_SPECS[id]!;
  const sc = s.scale;
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;
  const eyeCol = s.litEye ? lit(s.eye) : s.eye;
  const tooth = 0xf7f2e4;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.36 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Sleek hydrodynamic torpedo body
  rock(body, s.back, [0, 0.04 * sc, 0], [0.26 * sc, 0.25 * sc, 0.66 * sc], [0, 0, 0], true);
  rock(body, s.belly, [0, -0.08 * sc, 0.02 * sc], [0.22 * sc, 0.16 * sc, 0.6 * sc], [0, 0, 0], true);

  // Tiger shark flank stripes OR Dire shark armored dorsal ridges!
  if (s.stripes) {
    for (let i = 0; i < 5; i++) {
      rock(body, s.finTip, [0, 0.11 * sc, (0.32 - i * 0.16) * sc], [0.25 * sc, 0.15 * sc, 0.036 * sc], [0, 0, 0], true);
    }
  }
  if (s.dire) {
    for (let i = 0; i < 4; i++) {
      rod(body, 0xc9be9e, [0, 0.25 * sc, (0.34 - i * 0.22) * sc], [0, 0.38 * sc, (0.24 - i * 0.22) * sc], 0.042 * sc, 0.006, 5);
    }
  }

  // Gill slits on sides
  for (const side of SIDES) {
    for (let g = 0; g < 4; g++) {
      rod(
        body,
        0x1d252e,
        [side * 0.245 * sc, 0.04 * sc, (0.28 - g * 0.045) * sc],
        [side * 0.245 * sc, -0.07 * sc, (0.28 - g * 0.045) * sc],
        0.01 * sc,
        0.008 * sc,
        4,
      );
    }
  }

  // ICONIC TALL TRIANGULAR DORSAL FIN!
  plate(
    body,
    s.back,
    [-0.022 * sc, 0.2 * sc, 0.2 * sc],
    [
      [0, 0],
      [0.32 * sc, 0],
      [0.36 * sc, 0.44 * sc],
      [0.14 * sc, 0.24 * sc],
    ],
    0.044 * sc,
    [0, PI / 2, 0],
  );
  if (s.dire) {
    rod(body, 0xd9ceb2, [0, 0.24 * sc, 0.12 * sc], [0, 0.68 * sc, -0.08 * sc], 0.032 * sc, 0.006, 5);
  }

  // Swept Pectoral Fins
  const fins: { side: -1 | 1; node: T.Group }[] = [];
  for (const side of SIDES) {
    const fin = joint(body, side < 0 ? "FinR" : "FinL", [side * 0.22 * sc, -0.08 * sc, 0.22 * sc]);
    fin.rotation.set(0.08, 0, -side * 0.22);
    plate(
      fin,
      s.flank,
      [0, 0, 0],
      [
        [0, 0.1 * sc],
        [side * 0.48 * sc, -0.14 * sc],
        [side * 0.26 * sc, -0.18 * sc],
        [0, -0.12 * sc],
      ],
      0.032 * sc,
      [PI / 2, 0, 0],
    );
    fins.push({ side, node: fin });
  }

  // Head & Pointed Shark Snout + Articulated Serrated Jaw
  const neck = joint(body, "Neck0", [0, 0.02 * sc, 0.5 * sc]);
  const head = joint(neck, "Head", [0, 0, 0]);
  rod(head, s.back, [0, 0.05 * sc, -0.04 * sc], [0, 0.02 * sc, 0.46 * sc], 0.22 * sc, 0.055 * sc, 8);
  rock(head, s.belly, [0, -0.02 * sc, 0.16 * sc], [0.18 * sc, 0.08 * sc, 0.22 * sc], [0, 0, 0], true);
  // Eyes & Upper serrated tooth arc
  for (const side of SIDES) {
    rock(head, eyeCol, [side * 0.165 * sc, 0.055 * sc, 0.18 * sc], [0.028 * sc, 0.028 * sc, 0.028 * sc], [0, 0, 0], true);
    for (let t = 0; t < 5; t++) {
      const ang = (t / 4) * 1.15;
      rod(
        head,
        tooth,
        [side * Math.sin(ang) * 0.15 * sc, -0.04 * sc, (0.08 + Math.cos(ang) * 0.22) * sc],
        [side * Math.sin(ang) * 0.14 * sc, (-0.1 - (s.dire ? 0.04 : 0)) * sc, (0.08 + Math.cos(ang) * 0.22) * sc],
        0.018 * sc,
        0.002,
        4,
      );
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.07 * sc, 0.06 * sc]);
  rod(jaw, s.belly, [0, -0.015 * sc, 0], [0, -0.02 * sc, 0.28 * sc], 0.15 * sc, 0.065 * sc, 7);
  rock(jaw, 0xc2555a, [0, 0.01 * sc, 0.12 * sc], [0.08 * sc, 0.02 * sc, 0.12 * sc], [0, 0, 0], true);
  joint(head, "Contact", [0, -0.02 * sc, 0.46 * sc]);

  // Articulated Shark Tail + Iconic Crescent Caudal Fin!
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(
      tParent,
      `Tail${i}`,
      i === 0 ? [0, 0.01 * sc, -0.54 * sc] : [0, 0, -0.28 * sc],
    );
    rod(seg, s.back, [0, 0, 0], [0, 0, -0.3 * sc], (0.18 - i * 0.05) * sc, (0.13 - i * 0.045) * sc, 7);
    if (i === 1) {
      // Secondary small dorsal fin
      plate(seg, s.finTip, [-0.012 * sc, 0.08 * sc, -0.06 * sc], [[0, 0], [0.14 * sc, 0], [0.16 * sc, 0.14 * sc]], 0.024 * sc, [0, PI / 2, 0]);
    }
    if (i === 2) {
      // Iconic crescent shark tail fin (tall upper lobe + swept lower lobe!)
      plate(
        seg,
        s.finTip,
        [-0.016 * sc, 0, -0.22 * sc],
        [
          [0, 0.05 * sc],
          [0.24 * sc, 0.36 * sc],
          [0.1 * sc, 0.02 * sc],
          [0.2 * sc, -0.24 * sc],
          [0, -0.06 * sc],
        ],
        0.032 * sc,
        [0, PI / 2, 0],
      );
    }
    tail.push(seg);
    tParent = seg;
  }

  finish();
  optimizeGeometry(root);

  return {
    id,
    family: "shark",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail,
    legs: [],
    fins,
    bodyY,
    collapseY: 0.24 * sc,
    collapseRoll: 2.35, // Rolls sideways/belly-up when defeated!
  };
}

interface SnakeSpec {
  scaleCol: number;
  patternCol: number;
  belly: number;
  eye: number;
  litEye?: boolean;
  scale: number;
  girth: number;
  hood?: number;
  fangLen: number;
}

const SNAKE_SPECS: Record<string, SnakeSpec> = {
  "snake-medium-viper": {
    scaleCol: 0x3b8544,
    patternCol: 0x1b4523,
    belly: 0xc2db95,
    eye: 0xffe033,
    litEye: true,
    scale: 0.78,
    girth: 0.095,
    fangLen: 0.055,
  },
  "constrictor-snake": {
    scaleCol: 0x8f663e,
    patternCol: 0x402716,
    belly: 0xd9c7a3,
    eye: 0xd48e24,
    scale: 0.84,
    girth: 0.135, // Thick muscular constrictor!
    fangLen: 0.032,
  },
  "snake-large-viper": {
    scaleCol: 0xb38236,
    patternCol: 0x2b2016,
    belly: 0xe6d3a5,
    eye: 0xff9d24,
    litEye: true,
    scale: 1.08,
    girth: 0.115,
    hood: 0.19,
    fangLen: 0.075,
  },
  "snake-huge-viper": {
    scaleCol: 0x7d2326,
    patternCol: 0x1d171c,
    belly: 0xe3b85b,
    eye: 0xffd233,
    litEye: true,
    scale: 1.42,
    girth: 0.135,
    hood: 0.3, // Colossal flared cobra-viper hood!
    fangLen: 0.105,
  },
};

function buildSnake(id: string): Lote03Rig {
  const s = SNAKE_SPECS[id]!;
  const sc = s.scale;
  const g = s.girth * sc;
  const brush = sculpt();
  const { rock, rod, plate, curl, lit, finish } = brush;
  const eyeCol = s.litEye ? lit(s.eye) : s.eye;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = g * 0.96;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Iconic ground-hugging S-coil serpent base!
  const coilPts: Point[] = [];
  const coilRadii: number[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const ang = f * PI * 2.55 - 0.5;
    const rad = (0.36 - f * 0.16) * sc;
    const y = f * g * 1.15;
    coilPts.push([Math.cos(ang) * rad, y, Math.sin(ang) * rad - 0.08 * sc]);
    coilRadii.push(g * (0.45 + Math.sin(f * PI) * 0.65));
  }
  curl(body, s.scaleCol, coilPts, coilRadii);
  // Patterned dorsal diamond blotches along the coil!
  for (let i = 2; i < steps - 1; i += 2) {
    const p = coilPts[i]!;
    rock(body, s.patternCol, [p[0], p[1] + coilRadii[i]! * 0.72, p[2]], [coilRadii[i]! * 0.85, coilRadii[i]! * 0.42, coilRadii[i]! * 0.85], [0, 0, 0], true);
  }

  // Rising poised strike neck (3 articulated segments!)
  const startPt = coilPts[coilPts.length - 1]!;
  const neckSpecs = [
    { len: 0.24 * sc, r0: g * 0.96, r1: g * 0.84, pitch: -1.18 },
    { len: 0.22 * sc, r0: g * 0.84, r1: g * 0.74, pitch: 0.35 },
    { len: 0.18 * sc, r0: g * 0.74, r1: g * 0.64, pitch: 0.78 },
  ];
  const neckSegments: T.Group[] = [];
  let nParent: T.Group = body;
  for (let i = 0; i < neckSpecs.length; i++) {
    const ns = neckSpecs[i]!;
    const seg = joint(
      nParent,
      `Neck${i}`,
      i === 0 ? [startPt[0] * 0.3, startPt[1], startPt[2] + 0.08 * sc] : [0, 0, neckSpecs[i - 1]!.len * 0.92],
    );
    seg.rotation.set(ns.pitch, 0, 0);
    rod(seg, s.scaleCol, [0, 0, -0.02], [0, 0, ns.len], ns.r0, ns.r1, 8);
    rod(seg, s.belly, [0, -ns.r0 * 0.4, 0], [0, -ns.r1 * 0.4, ns.len * 0.95], ns.r0 * 0.72, ns.r1 * 0.7, 6);
    rock(seg, s.patternCol, [0, ns.r0 * 0.65, ns.len * 0.5], [ns.r0 * 0.68, ns.r0 * 0.38, ns.len * 0.35], [0, 0, 0], true);

    // Flared Cobra/King-Viper Hood on large & huge vipers!
    if (s.hood && i === 1) {
      const hw = s.hood * sc;
      plate(
        seg,
        s.patternCol,
        [0, 0, 0],
        [
          [-hw * 0.4, 0],
          [-hw, ns.len * 0.45],
          [-hw * 0.78, ns.len * 1.05],
          [0, ns.len * 1.15],
          [hw * 0.78, ns.len * 1.05],
          [hw, ns.len * 0.45],
          [hw * 0.4, 0],
        ],
        0.032 * sc,
        [PI / 2, 0, 0],
      );
      plate(
        seg,
        s.belly,
        [0, -0.015 * sc, 0.02 * sc],
        [
          [-hw * 0.68, ns.len * 0.45],
          [-hw * 0.52, ns.len * 0.92],
          [0, ns.len * 0.98],
          [hw * 0.52, ns.len * 0.92],
          [hw * 0.68, ns.len * 0.45],
        ],
        0.02 * sc,
        [PI / 2, 0, 0],
      );
    }

    neckSegments.push(seg);
    nParent = seg;
  }

  // Sharp triangular viper / muscular constrictor Head + Curved Fangs + Forked Tongue!
  const lastLen = neckSpecs[neckSpecs.length - 1]!.len;
  const head = joint(nParent, "Head", [0, 0, lastLen * 0.94]);
  const hw = g * (id === "constrictor-snake" ? 1.15 : 1.42);
  rock(head, s.scaleCol, [0, 0.02 * sc, 0.06 * sc], [hw, g * 0.78, hw * 1.1], [0, 0, 0], true);
  rod(head, s.scaleCol, [0, 0.02 * sc, 0.06 * sc], [0, -0.01 * sc, 0.28 * sc], hw * 0.78, g * 0.45, 7);
  rock(head, s.patternCol, [0, g * 0.62, 0.08 * sc], [hw * 0.65, g * 0.25, hw * 0.8], [0, 0, 0], true);

  for (const side of SIDES) {
    rock(head, eyeCol, [side * hw * 0.65, g * 0.35, 0.14 * sc], [0.024 * sc, 0.024 * sc, 0.024 * sc], [0, 0, 0], true);
    // Curved ivory fangs!
    rod(
      head,
      0xf8f2e0,
      [side * g * 0.42, -0.025 * sc, 0.21 * sc],
      [side * g * 0.4, -0.025 * sc - s.fangLen * sc, 0.19 * sc],
      0.014 * sc,
      0.002,
      4,
    );
  }

  // Articulated lower jaw + crimson forked tongue!
  const jaw = joint(head, "Jaw", [0, -0.03 * sc, 0.05 * sc]);
  rod(jaw, s.belly, [0, -0.01 * sc, 0], [0, -0.02 * sc, 0.22 * sc], hw * 0.56, g * 0.34, 6);
  // Forked tongue flicking out front
  rod(jaw, 0xd63344, [0, 0.004 * sc, 0.16 * sc], [0, 0.004 * sc, 0.31 * sc], 0.009 * sc, 0.006 * sc, 4);
  for (const side of SIDES) {
    rod(jaw, 0xd63344, [0, 0.004 * sc, 0.3 * sc], [side * 0.028 * sc, 0.004 * sc, 0.37 * sc], 0.006 * sc, 0.002, 4);
  }
  joint(head, "Contact", [0, -0.01 * sc, 0.31 * sc]);

  // Tail tip extending from coil
  const tail0 = joint(body, "Tail0", [coilPts[0]![0], coilPts[0]![1], coilPts[0]![2]]);
  rod(tail0, s.patternCol, [0, 0, 0], [-0.14 * sc, 0, -0.18 * sc], g * 0.44, g * 0.08, 6);

  finish();
  optimizeGeometry(root);

  return {
    id,
    family: "snake",
    root,
    body,
    neckSegments,
    head,
    jaw,
    tail: [tail0],
    legs: [],
    bodyY,
    collapseY: g * 0.55,
    collapseRoll: 0.15,
  };
}

export function buildLote03Creature(id: string): Lote03Rig {
  if (id === "tyrannosaurus") return buildTRex();
  if (id === "triceratops") return buildTriceratops();
  if (id in SHARK_SPECS) return buildShark(id);
  if (id in SNAKE_SPECS) return buildSnake(id);
  throw new Error(`Unknown Lote 03 creature id: ${id}`);
}

async function main() {
  const manifest = [];
  for (const token of BESTIARIO_LOTE03_TOKENS) {
    const rig = buildLote03Creature(token.id);
    const clips = animateLote03(rig, token.impactCueMs!);
    const outPath = "public" + token.url;
    mkdirSync(dirname(outPath), { recursive: true });
    const bytes = await exportGlb(rig.root, clips, outPath);
    const sha256 = createHash("sha256")
      .update(readFileSync(outPath))
      .digest("hex");
    manifest.push({
      ...token,
      bytes,
      sha256,
      seconds: Object.fromEntries(clips.map((c) => [c.name, c.duration])),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes / 1024).toFixed(1)} KB [${clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }
  writeFileSync(
    "assets/monsters/lote03/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
