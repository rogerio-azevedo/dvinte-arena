import { buildColony } from "../enxames/swarm";
import { coil } from "../wildshape/coil";
import { anatomy } from "../wildshape/anatomy";
import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BESTIARIO_LOTE04_TOKENS } from "../../../lib/minis/bestiario-lote04";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animateLote04, type BatUnit, type LegRig, type Lote04Rig } from "./motion";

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

function buildGiantConstrictor(): Lote04Rig {
  const brush = anatomy("giant-constrictor");
  const { rock, rod, finish } = brush;

  const scaleCol = 0x5c6936;
  const patternCol = 0x2a2417;
  const belly = 0xc9bc89;
  const sc = 1.48;
  const g = 0.145 * sc;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = g * 0.96;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const coilPts: Point[] = [];
  const coilRadii: number[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const ang = f * PI * 2.8 - 0.5;
    const rad = (0.42 - f * 0.18) * sc;
    const y = f * g * 1.1;
    coilPts.push([Math.cos(ang) * rad, y, Math.sin(ang) * rad - 0.06 * sc]);
    coilRadii.push(g * (0.48 + Math.sin(f * PI) * 0.65));
  }
  coil(body, coilPts, coilRadii, scaleCol, patternCol, belly);

  const startPt = coilPts[coilPts.length - 1]!;
  const neckSpecs = [
    { len: 0.25 * sc, r0: g * 0.98, r1: g * 0.86, pitch: -1.14 },
    { len: 0.23 * sc, r0: g * 0.86, r1: g * 0.76, pitch: 0.36 },
    { len: 0.19 * sc, r0: g * 0.76, r1: g * 0.66, pitch: 0.74 },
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
    rod(seg, scaleCol, [0, 0, -0.02], [0, 0, ns.len], ns.r0, ns.r1, 8);
    rod(seg, belly, [0, -ns.r0 * 0.4, 0], [0, -ns.r1 * 0.4, ns.len * 0.95], ns.r0 * 0.72, ns.r1 * 0.7, 6);
    rock(seg, patternCol, [0, ns.r0 * 0.66, ns.len * 0.5], [ns.r0 * 0.7, ns.r0 * 0.36, ns.len * 0.38], [0, 0, 0], true);
    neckSegments.push(seg);
    nParent = seg;
  }

  const lastLen = neckSpecs[neckSpecs.length - 1]!.len;
  const head = joint(nParent, "Head", [0, 0, lastLen * 0.94]);
  const hw = g * 1.18;
  rock(head, scaleCol, [0, 0.02 * sc, 0.06 * sc], [hw, g * 0.8, hw * 1.12], [0, 0, 0], true);
  rod(head, scaleCol, [0, 0.02 * sc, 0.06 * sc], [0, -0.01 * sc, 0.3 * sc], hw * 0.82, g * 0.52, 7);
  rock(head, patternCol, [0, g * 0.62, 0.08 * sc], [hw * 0.68, g * 0.25, hw * 0.82], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(head, 0xd48e24, [side * hw * 0.68, g * 0.34, 0.14 * sc], [0.026 * sc, 0.026 * sc, 0.026 * sc], [0, 0, 0], true);
    rod(head, 0xf7f0dc, [side * g * 0.42, -0.025 * sc, 0.22 * sc], [side * g * 0.4, -0.065 * sc, 0.2 * sc], 0.014 * sc, 0.002, 4);
  }
  const jaw = joint(head, "Jaw", [0, -0.03 * sc, 0.05 * sc]);
  rod(jaw, belly, [0, -0.01 * sc, 0], [0, -0.02 * sc, 0.24 * sc], hw * 0.6, g * 0.4, 6);
  rod(jaw, 0xd63344, [0, 0.004 * sc, 0.18 * sc], [0, 0.004 * sc, 0.33 * sc], 0.009 * sc, 0.006 * sc, 4);
  for (const side of SIDES) {
    rod(jaw, 0xd63344, [0, 0.004 * sc, 0.32 * sc], [side * 0.03 * sc, 0.004 * sc, 0.39 * sc], 0.006 * sc, 0.002, 4);
  }
  joint(head, "Contact", [0, -0.01 * sc, 0.33 * sc]);

  const tail0 = joint(body, "Tail0", [coilPts[0]![0], coilPts[0]![1], coilPts[0]![2]]);
  rod(tail0, patternCol, [0, 0, 0], [-0.16 * sc, 0, -0.2 * sc], g * 0.46, g * 0.08, 6);

  finish();
  optimizeGeometry(root);

  return {
    id: "constrictor-snake-giant",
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

function buildApe(): Lote04Rig {
  const brush = anatomy("ape");
  const { rock, rod, finish } = brush;

  const fur = 0x2f2d33;
  const silver = 0x7c808a;
  const face = 0x453e3b;
  const nail = 0x1a1717;
  const tooth = 0xf5ebd2;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.72;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Iconic massive sloping gorilla torso (huge high shoulders, silverback saddle, compact hips!)
  rock(body, fur, [0, 0.14, 0.16], [0.42, 0.38, 0.38], [-0.42, 0, 0], true);
  rock(body, silver, [0, 0.24, -0.08], [0.38, 0.26, 0.4], [-0.36, 0, 0], true);
  rock(body, fur, [0, -0.06, -0.24], [0.34, 0.3, 0.32], [0, 0, 0], true);
  rock(body, face, [0, 0.08, 0.38], [0.3, 0.26, 0.18], [-0.2, 0, 0], true);

  // Short thick bull-neck + crested gorilla skull
  const neck = joint(body, "Neck0", [0, 0.34, 0.28]);
  rod(neck, fur, [0, -0.04, -0.06], [0, 0.14, 0.12], 0.24, 0.2, 8);

  const head = joint(neck, "Head", [0, 0.16, 0.14]);
  rock(head, fur, [0, 0.06, 0.02], [0.19, 0.2, 0.19], [0, 0, 0], true);
  // Sagittal crest on top of gorilla cranium!
  rock(head, fur, [0, 0.22, -0.01], [0.11, 0.1, 0.14], [0, 0, 0], true);
  // Heavy dark brow ridge & expressive face/snout
  rock(head, face, [0, 0.08, 0.16], [0.17, 0.06, 0.1], [0, 0, 0], true);
  rock(head, face, [0, -0.03, 0.18], [0.14, 0.1, 0.13], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(head, 0x161210, [side * 0.075, 0.04, 0.195], [0.024, 0.022, 0.022], [0, 0, 0], true);
    rock(head, 0xc77e32, [side * 0.078, 0.04, 0.205], [0.014, 0.014, 0.014], [0, 0, 0], true);
    // Small rounded ape ears
    rock(head, face, [side * 0.185, 0.04, 0.01], [0.032, 0.048, 0.024], [0, 0, 0], true);
    // Upper canines
    rod(head, tooth, [side * 0.055, -0.07, 0.25], [side * 0.055, -0.12, 0.255], 0.014, 0.003, 5);
  }
  const jaw = joint(head, "Jaw", [0, -0.08, 0.08]);
  rock(jaw, face, [0, -0.03, 0.11], [0.125, 0.068, 0.12], [0, 0, 0], true);
  rock(jaw, 0xb8484c, [0, 0.005, 0.1], [0.055, 0.016, 0.07], [0, 0, 0], true);

  // 4 Limbs: VERY LONG heavy muscular gorilla arms in front + shorter stout hind legs!
  const legDefs: Array<{ name: string; side: -1 | 1; rear: boolean; hip: Point; foot: Point }> = [
    { name: "FR", side: -1, rear: false, hip: [-0.4, 0.16, 0.22], foot: [-0.44, 0, 0.34] },
    { name: "FL", side: 1, rear: false, hip: [0.4, 0.16, 0.22], foot: [0.44, 0, 0.34] },
    { name: "BR", side: -1, rear: true, hip: [-0.28, -0.14, -0.28], foot: [-0.32, 0, -0.34] },
    { name: "BL", side: 1, rear: true, hip: [0.28, -0.14, -0.28], foot: [0.32, 0, -0.34] },
  ];
  const legs: LegRig[] = [];
  for (const def of legDefs) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);

    const r = def.rear ? 0.11 : 0.145;
    rod(upper, fur, [0, 0, 0], [0, 1, 0], r * 1.15, r * 0.96, 7);
    rod(lower, fur, [0, 0, 0], [0, 1, 0], r * 0.96, r * 0.85, 7);

    // Knuckle-fists in front, grasping feet in rear
    rock(foot, face, [0, 0.075, 0.03], [0.12, 0.075, 0.14], [0, 0, 0], true);
    for (let c = 0; c < 4; c++) {
      const cx = (c - 1.5) * 0.048;
      rod(foot, nail, [cx, 0.05, 0.12], [cx, 0.02, 0.18], 0.016, 0.005, 4);
    }
    if (def.name === "FR") {
      joint(foot, "Contact", [0, 0.05, 0.19]);
    }
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);

  return {
    id: "ape",
    family: "ape",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail: [],
    legs,
    bodyY,
    collapseY: 0.26,
    collapseRoll: 0.52,
  };
}

function buildWhale(id: "baleen-whale" | "cachalot-whale"): Lote04Rig {
  const cachalot = id === "cachalot-whale";
  const brush = sculpt();
  const { rock, box, rod, plate, finish } = brush;

  const back = cachalot ? 0x3b414c : 0x2d4e6b;
  const flank = cachalot ? 0x4f5663 : 0x426a8a;
  const belly = cachalot ? 0x878d99 : 0xcbd9e0;
  const tooth = 0xf4ecd6;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Huge streamlined whale trunk
  rock(body, back, [0, 0.06, -0.05], [0.54, 0.46, 1.15], [0, 0, 0], true);
  rock(body, belly, [0, -0.14, 0.05], [0.46, 0.28, 1.02], [0, 0, 0], true);

  // Small whale dorsal fin / hump
  plate(
    body,
    back,
    [-0.03, 0.42, -0.26],
    [[0, 0], [0.24, 0], [0.3, cachalot ? 0.14 : 0.24], [0.1, 0.14]],
    0.06,
    [0, PI / 2, 0],
  );

  // Sweeping Pectoral Flippers (extra-long humpback style on baleen whale!)
  const fins: { side: -1 | 1; node: T.Group }[] = [];
  const finLen = cachalot ? 0.62 : 0.98;
  for (const side of SIDES) {
    const fin = joint(body, side < 0 ? "FinR" : "FinL", [side * 0.44, -0.12, 0.34]);
    fin.rotation.set(0.06, side * 0.18, -side * 0.18);
    plate(
      fin,
      flank,
      [0, 0, 0],
      [
        [0, 0.16],
        [side * finLen * 0.55, 0.06],
        [side * finLen, -0.16],
        [side * finLen * 0.6, -0.24],
        [0, -0.14],
      ],
      0.048,
      [PI / 2, 0, 0],
    );
    fins.push({ side, node: fin });
  }

  // Head & Jaw: squared blocky sperm-whale brow vs streamlined baleen rostrum!
  const neck = joint(body, "Neck0", [0, 0.04, 0.78]);
  const head = joint(neck, "Head", [0, 0, 0]);
  if (cachalot) {
    // Iconic massive squared Cachalot (Sperm Whale) brow with battle scars!
    box(head, back, [0, 0.14, 0.48], [0.68, 0.66, 1.05], [0, 0, 0], 0.16);
    for (const side of SIDES) {
      rock(head, 0x16191f, [side * 0.34, -0.02, 0.28], [0.036, 0.036, 0.036], [0, 0, 0], true);
      // Squid-battle pale scars along brow
      rod(head, 0x9aa2b0, [side * 0.34, 0.22, 0.66], [side * 0.34, 0.06, 0.48], 0.016, 0.012, 4);
    }
    // Narrow toothed lower jaw hinged beneath massive brow!
    const jaw = joint(head, "Jaw", [0, -0.18, 0.12]);
    rod(jaw, belly, [0, -0.03, 0], [0, -0.04, 0.78], 0.14, 0.075, 7);
    for (const side of SIDES) {
      for (let t = 0; t < 6; t++) {
        rod(jaw, tooth, [side * 0.06, 0.01, 0.2 + t * 0.095], [side * 0.06, 0.085, 0.2 + t * 0.095], 0.016, 0.003, 4);
      }
    }
    joint(head, "Contact", [0, -0.05, 1.02]);

    // Tail + Broad Horizontal Whale Flukes!
    const tail = buildWhaleTail(body, back, flank, brush);
    finish();
    optimizeGeometry(root);
    return {
      id,
      family: "whale",
      root,
      body,
      neckSegments: [neck],
      head,
      jaw,
      tail,
      legs: [],
      fins,
      bodyY,
      collapseY: 0.28,
      collapseRoll: PI,
    };
  } else {
    // Streamlined Baleen Whale head with pleated ventral throat grooves & baleen plates!
    rod(head, back, [0, 0.08, -0.06], [0, 0.05, 0.92], 0.44, 0.18, 8);
    rock(head, belly, [0, -0.08, 0.36], [0.38, 0.22, 0.56], [0, 0, 0], true);
    for (const side of SIDES) {
      rock(head, 0x101820, [side * 0.34, 0.02, 0.22], [0.034, 0.034, 0.034], [0, 0, 0], true);
      // Baleen filter plates along upper jaw rim
      for (let b = 0; b < 5; b++) {
        rod(head, 0x2a2f36, [side * (0.28 - b * 0.03), -0.04, 0.34 + b * 0.11], [side * (0.26 - b * 0.03), -0.14, 0.34 + b * 0.11], 0.014, 0.008, 4);
      }
    }
    const jaw = joint(head, "Jaw", [0, -0.12, 0.08]);
    rod(jaw, belly, [0, -0.04, 0], [0, -0.02, 0.78], 0.34, 0.14, 8);
    joint(head, "Contact", [0, 0.02, 0.96]);

    const tail = buildWhaleTail(body, back, flank, brush);
    finish();
    optimizeGeometry(root);
    return {
      id,
      family: "whale",
      root,
      body,
      neckSegments: [neck],
      head,
      jaw,
      tail,
      legs: [],
      fins,
      bodyY,
      collapseY: 0.28,
      collapseRoll: PI,
    };
  }
}

function buildWhaleTail(body: T.Group, back: number, flank: number, brush: ReturnType<typeof sculpt>) {
  const { rod, plate } = brush;
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.02, -0.96] : [0, 0, -0.44]);
    rod(seg, back, [0, 0, 0], [0, 0, -0.46], 0.32 - i * 0.085, 0.24 - i * 0.075, 8);
    if (i === 2) {
      // Broad horizontal whale flukes!
      plate(
        seg,
        flank,
        [0, 0.02, -0.36],
        [
          [0, 0.08],
          [0.78, -0.3],
          [0.44, -0.38],
          [0, -0.16],
          [-0.44, -0.38],
          [-0.78, -0.3],
        ],
        0.045,
        [PI / 2, 0, 0],
      );
    }
    tail.push(seg);
    tParent = seg;
  }
  return tail;
}

function buildBatSwarm(): Lote04Rig {
  const brush = sculpt();
  const { rock, rod, plate, lit, finish } = brush;

  const fur = 0x2a2433;
  const wingCol = 0x45354f;
  const eyeCol = lit(0xff5242);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.24;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const neck = joint(body, "Neck0", [0, 0, 0]);
  const head = joint(neck, "Head", [0, 0, 0]);
  const jaw = joint(head, "Jaw", [0, 0, 0]);

  // 7 Articulated Winged Bats flying in a tight swirling swarm!
  const batLayouts: Array<{ pos: Point; sc: number; phase: number; orbit: number }> = [
    { pos: [0, 0.14, 0.16], sc: 1.05, phase: 0, orbit: 0.05 }, // Lead bat (carries Contact!)
    { pos: [-0.22, 0.26, 0.02], sc: 0.92, phase: 1.1, orbit: 0.07 },
    { pos: [0.22, 0.24, 0.04], sc: 0.94, phase: 2.3, orbit: 0.07 },
    { pos: [-0.15, 0.02, -0.14], sc: 0.88, phase: 3.4, orbit: 0.06 },
    { pos: [0.18, 0.04, -0.12], sc: 0.9, phase: 4.5, orbit: 0.06 },
    { pos: [0, 0.34, -0.1], sc: 0.86, phase: 5.4, orbit: 0.08 },
    { pos: [0.02, -0.06, 0.05], sc: 0.85, phase: 2.0, orbit: 0.05 },
  ];

  const bats: BatUnit[] = [];
  batLayouts.forEach((bl, idx) => {
    const sc = bl.sc;
    const pivot = joint(body, `Bat${idx}`, bl.pos);
    // Fuzzy bat body + pointed ears + glowing red eyes
    rock(pivot, fur, [0, 0, 0], [0.046 * sc, 0.042 * sc, 0.078 * sc], [0, 0, 0], true);
    rock(pivot, fur, [0, 0.015 * sc, 0.075 * sc], [0.034 * sc, 0.032 * sc, 0.038 * sc], [0, 0, 0], true);
    for (const side of SIDES) {
      rod(pivot, fur, [side * 0.02 * sc, 0.036 * sc, 0.065 * sc], [side * 0.036 * sc, 0.082 * sc, 0.07 * sc], 0.012 * sc, 0.002, 4);
      rock(pivot, eyeCol, [side * 0.022 * sc, 0.02 * sc, 0.1 * sc], [0.009 * sc, 0.009 * sc, 0.009 * sc], [0, 0, 0], true);
    }

    const wingL = joint(pivot, `Bat${idx}WingL`, [0.03 * sc, 0.01 * sc, 0.01 * sc]);
    const wingR = joint(pivot, `Bat${idx}WingR`, [-0.03 * sc, 0.01 * sc, 0.01 * sc]);
    for (const [w, side] of [[wingL, 1], [wingR, -1]] as const) {
      plate(
        w,
        wingCol,
        [0, 0, 0],
        [
          [0, 0.04 * sc],
          [side * 0.18 * sc, 0.07 * sc],
          [side * 0.24 * sc, -0.04 * sc],
          [side * 0.13 * sc, -0.08 * sc],
          [side * 0.07 * sc, -0.03 * sc],
          [0, -0.06 * sc],
        ],
        0.01 * sc,
        [PI / 2, 0, 0],
      );
      rod(w, fur, [0, 0.01 * sc, 0.03 * sc], [side * 0.19 * sc, 0.01 * sc, 0.05 * sc], 0.01 * sc, 0.004, 4);
    }

    if (idx === 0) {
      joint(pivot, "Contact", [0, 0, 0.12 * sc]);
    }
    bats.push({
      pivot,
      wingL,
      wingR,
      basePos: new T.Vector3(...bl.pos),
      phase: bl.phase,
      orbitR: bl.orbit,
    });
  });

  finish();
  optimizeGeometry(root);

  return {
    id: "bat-swarm",
    family: "bats",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail: [],
    legs: [],
    bats,
    bodyY,
    collapseY: 0.06,
    collapseRoll: 0.2,
  };
}

function buildUngulate(id: "bison" | "boar" | "camel"): Lote04Rig {
  const brush = anatomy(id);
  const { rock, box, rod, finish } = brush;

  const root = new T.Group();
  root.name = "Root";

  if (id === "bison") {
    const coat = 0x5c3c24;
    const wool = 0x332116;
    const rearCol = 0x734d30;
    const horn = 0x26211e;
    const bodyY = 0.72;
    const body = joint(root, "Body", [0, bodyY, 0]);

    // Iconic massive woolly bison hump & front shoulders + lighter sleek hindquarters!
    rock(body, wool, [0, 0.14, 0.24], [0.4, 0.42, 0.44], [0, 0, 0], true);
    rock(body, wool, [0, 0.42, 0.22], [0.28, 0.26, 0.34], [-0.14, 0, 0], true);
    rock(body, rearCol, [0, 0.04, -0.32], [0.3, 0.3, 0.42], [0, 0, 0], true);
    rock(body, coat, [0, -0.1, 0.0], [0.34, 0.24, 0.54], [0, 0, 0], true);

    const neck = joint(body, "Neck0", [0, 0.08, 0.5]);
    rod(neck, wool, [0, 0, -0.04], [0, -0.04, 0.2], 0.28, 0.24, 8);

    const head = joint(neck, "Head", [0, -0.04, 0.22]);
    rock(head, wool, [0, 0.06, 0.06], [0.22, 0.24, 0.2], [0, 0, 0], true);
    rod(head, 0x241913, [0, 0.0, 0.1], [0, -0.12, 0.26], 0.14, 0.095, 7);
    // Shaggy bison chin beard!
    rod(head, wool, [0, -0.12, 0.14], [0, -0.34, 0.18], 0.085, 0.025, 6);
    // Curved upward black bison horns
    for (const side of SIDES) {
      rod(head, horn, [side * 0.16, 0.16, 0.08], [side * 0.34, 0.2, 0.16], 0.048, 0.032, 6);
      rod(head, horn, [side * 0.34, 0.2, 0.16], [side * 0.28, 0.38, 0.24], 0.032, 0.006, 6);
      rock(head, 0x18120e, [side * 0.16, 0.06, 0.16], [0.026, 0.026, 0.026], [0, 0, 0], true);
    }
    const jaw = joint(head, "Jaw", [0, -0.12, 0.12]);
    rock(jaw, 0x261b15, [0, -0.03, 0.08], [0.085, 0.04, 0.09], [0, 0, 0], true);
    joint(head, "Contact", [0, 0.24, 0.34]);

    const tail0 = joint(body, "Tail0", [0, 0.12, -0.66]);
    rod(tail0, rearCol, [0, 0, 0], [0, -0.28, -0.08], 0.034, 0.022, 5);
    rock(tail0, wool, [0, -0.32, -0.09], [0.048, 0.075, 0.048], [0, 0, 0], true);

    const legs = buildQuadHoofLegs(root, brush, wool, rearCol, 0x221b17, 0.078, [
      { name: "FR", side: -1, rear: false, hip: [-0.28, -0.16, 0.38], foot: [-0.28, 0, 0.4] },
      { name: "FL", side: 1, rear: false, hip: [0.28, -0.16, 0.38], foot: [0.28, 0, 0.4] },
      { name: "BR", side: -1, rear: true, hip: [-0.24, -0.12, -0.44], foot: [-0.25, 0, -0.46] },
      { name: "BL", side: 1, rear: true, hip: [0.24, -0.12, -0.44], foot: [0.25, 0, -0.46] },
    ]);

    finish();
    optimizeGeometry(root);
    return { id, family: "ungulate", root, body, neckSegments: [neck], head, jaw, tail: [tail0], legs, bodyY, collapseY: 0.3, collapseRoll: 0.44 };
  }

  if (id === "boar") {
    const coat = 0x543c2c;
    const bristle = 0x291c15;
    const snoutCol = 0x7d5846;
    const tusk = 0xf5ecd2;
    const bodyY = 0.42;
    const body = joint(root, "Body", [0, bodyY, 0]);

    // Stocky barrel boar torso + bristled dark spine mane!
    rock(body, coat, [0, 0.02, 0.02], [0.25, 0.25, 0.42], [0, 0, 0], true);
    rock(body, coat, [0, 0.05, 0.22], [0.26, 0.26, 0.24], [0, 0, 0], true);
    for (let i = 0; i < 6; i++) {
      rod(body, bristle, [0, 0.24, 0.3 - i * 0.11], [0, 0.34 - i * 0.01, 0.26 - i * 0.11], 0.036, 0.008, 5);
    }

    const neck = joint(body, "Neck0", [0, 0.04, 0.34]);
    const head = joint(neck, "Head", [0, 0.02, 0.06]);
    rock(head, coat, [0, 0.04, 0.06], [0.16, 0.16, 0.16], [0, 0, 0], true);
    // Tapered rooting pig snout + flat nasal disc!
    rod(head, snoutCol, [0, 0.01, 0.12], [0, -0.04, 0.32], 0.11, 0.072, 7);
    rock(head, 0x996d5a, [0, -0.045, 0.34], [0.068, 0.056, 0.028], [0, 0, 0], true);
    // Prominent upward-curving ivory boar tusks!
    for (const side of SIDES) {
      rod(head, tusk, [side * 0.072, -0.05, 0.24], [side * 0.145, 0.065, 0.31], 0.024, 0.004, 5);
      rod(head, bristle, [side * 0.11, 0.14, 0.02], [side * 0.15, 0.22, 0.04], 0.032, 0.01, 5); // pointed ears
      rock(head, 0x1a120e, [side * 0.115, 0.065, 0.14], [0.02, 0.02, 0.02], [0, 0, 0], true);
    }
    const jaw = joint(head, "Jaw", [0, -0.07, 0.08]);
    rock(jaw, bristle, [0, -0.02, 0.1], [0.07, 0.035, 0.11], [0, 0, 0], true);
    joint(head, "Contact", [0, 0.02, 0.35]);

    const tail0 = joint(body, "Tail0", [0, 0.06, -0.38]);
    rod(tail0, bristle, [0, 0, 0], [0, -0.1, -0.1], 0.022, 0.01, 5);

    const legs = buildQuadHoofLegs(root, brush, coat, bristle, 0x221915, 0.052, [
      { name: "FR", side: -1, rear: false, hip: [-0.18, -0.12, 0.24], foot: [-0.19, 0, 0.26] },
      { name: "FL", side: 1, rear: false, hip: [0.18, -0.12, 0.24], foot: [0.19, 0, 0.26] },
      { name: "BR", side: -1, rear: true, hip: [-0.18, -0.1, -0.26], foot: [-0.19, 0, -0.28] },
      { name: "BL", side: 1, rear: true, hip: [0.18, -0.1, -0.26], foot: [0.19, 0, -0.28] },
    ]);

    finish();
    optimizeGeometry(root);
    return { id, family: "ungulate", root, body, neckSegments: [neck], head, jaw, tail: [tail0], legs, bodyY, collapseY: 0.2, collapseRoll: 0.5 };
  }

  // Camel (Dromedary!)
  const sand = 0xc9a063;
  const shade = 0x9c7640;
  const cloth = 0x9c2c2c;
  const gold = 0xdfb245;
  const bodyY = 0.94;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, sand, [0, 0.02, 0], [0.28, 0.27, 0.58], [0, 0, 0], true);
  // Iconic tall single rounded camel hump!
  rock(body, shade, [0, 0.32, -0.02], [0.22, 0.28, 0.3], [0, 0, 0], true);
  // Desert woven saddle blanket & pack straps
  box(body, cloth, [0, 0.16, -0.02], [0.58, 0.14, 0.4], [0, 0, 0], 0.03);
  box(body, gold, [0, 0.09, -0.02], [0.59, 0.032, 0.42], [0, 0, 0], 0.008);

  // Iconic low-dipping S-curved camel neck!
  const neck0 = joint(body, "Neck0", [0, -0.02, 0.48]);
  rod(neck0, sand, [0, 0, -0.04], [0, -0.06, 0.3], 0.14, 0.11, 7);
  const neck1 = joint(neck0, "Neck1", [0, -0.05, 0.28]);
  rod(neck1, sand, [0, -0.02, -0.02], [0, 0.46, 0.16], 0.115, 0.088, 7);
  rod(neck1, shade, [0, 0.04, 0.06], [0, 0.32, 0.18], 0.07, 0.04, 5); // throat wool

  const head = joint(neck1, "Head", [0, 0.48, 0.18]);
  rock(head, sand, [0, 0.02, 0.04], [0.11, 0.105, 0.14], [0, 0, 0], true);
  rod(head, sand, [0, 0.01, 0.08], [0, -0.04, 0.34], 0.09, 0.065, 7);
  rock(head, shade, [0, -0.045, 0.35], [0.068, 0.058, 0.072], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(head, 0x1a130e, [side * 0.092, 0.045, 0.1], [0.022, 0.022, 0.022], [0, 0, 0], true);
    rock(head, shade, [side * 0.08, 0.1, -0.01], [0.032, 0.038, 0.024], [0, 0, -side * 0.3], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.05, 0.1]);
  rod(jaw, shade, [0, -0.015, 0.02], [0, -0.04, 0.22], 0.056, 0.042, 6);
  joint(head, "Contact", [0, -0.03, 0.38]);

  const tail0 = joint(body, "Tail0", [0, 0.08, -0.54]);
  rod(tail0, shade, [0, 0, 0], [0, -0.34, -0.08], 0.032, 0.018, 5);

  const legs = buildQuadHoofLegs(root, brush, sand, shade, 0x5c4730, 0.056, [
    { name: "FR", side: -1, rear: false, hip: [-0.2, -0.12, 0.36], foot: [-0.21, 0, 0.38] },
    { name: "FL", side: 1, rear: false, hip: [0.2, -0.12, 0.36], foot: [0.21, 0, 0.38] },
    { name: "BR", side: -1, rear: true, hip: [-0.2, -0.1, -0.38], foot: [-0.21, 0, -0.4] },
    { name: "BL", side: 1, rear: true, hip: [0.2, -0.1, -0.38], foot: [0.21, 0, -0.4] },
  ]);

  finish();
  optimizeGeometry(root);
  return { id, family: "ungulate", root, body, neckSegments: [neck0, neck1], head, jaw, tail: [tail0], legs, bodyY, collapseY: 0.32, collapseRoll: 1.36 };
}

function buildQuadHoofLegs(
  root: T.Group,
  brush: ReturnType<typeof sculpt>,
  upperCol: number,
  lowerCol: number,
  hoofCol: number,
  legR: number,
  defs: Array<{ name: string; side: -1 | 1; rear: boolean; hip: Point; foot: Point }>,
): LegRig[] {
  const { rod } = brush;
  const legs: LegRig[] = [];
  for (const def of defs) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Hoof${def.name}`);

    rod(upper, upperCol, [0, 0, 0], [0, 1, 0], legR * 1.5, legR * 0.96, 7);
    rod(lower, lowerCol, [0, 0, 0], [0, 1, 0], legR * 0.9, legR * 0.74, 7);
    rod(foot, hoofCol, [0, 0, 0], [0, 0.075, -0.01], legR * 1.15, legR * 0.9, 7);

    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }
  return legs;
}

function buildCrocodile(giant: boolean): Lote04Rig {
  const brush = anatomy(giant ? "crocodile-giant" : "crocodile");
  const { rock, box, rod, lit, finish } = brush;

  const sc = giant ? 1.45 : 0.92;
  const skin = giant ? 0x3b4a2b : 0x4b6336;
  const scute = giant ? 0x222918 : 0x2d3d1f;
  const belly = giant ? 0x9c9268 : 0xbfb682;
  const tooth = 0xf5eed8;
  const eyeCol = giant ? lit(0xffb429) : 0xe3b832;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.24 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Low broad armored crocodilian body + double dorsal scute rows!
  rock(body, skin, [0, 0.02 * sc, 0], [0.28 * sc, 0.16 * sc, 0.56 * sc], [0, 0, 0], true);
  rock(body, belly, [0, -0.06 * sc, 0], [0.24 * sc, 0.1 * sc, 0.5 * sc], [0, 0, 0], true);
  for (let i = 0; i < 6; i++) {
    const z = (0.38 - i * 0.15) * sc;
    for (const side of SIDES) {
      rock(body, scute, [side * 0.08 * sc, 0.16 * sc, z], [0.055 * sc, 0.045 * sc, 0.065 * sc], [0, 0, 0], true);
    }
  }

  // Broad Armored Crocodile Skull & Long Interlocking-Teeth Jaws!
  const neck = joint(body, "Neck0", [0, 0.03 * sc, 0.44 * sc]);
  const head = joint(neck, "Head", [0, 0, 0.04 * sc]);
  box(head, skin, [0, 0.04 * sc, 0.1 * sc], [0.26 * sc, 0.13 * sc, 0.22 * sc], [0, 0, 0], 0.03);
  box(head, skin, [0, 0.02 * sc, 0.38 * sc], [0.18 * sc, 0.095 * sc, 0.44 * sc], [0, 0, 0], 0.025);
  // Raised reptilian eye turrets & jagged interlocking fangs!
  for (const side of SIDES) {
    rock(head, scute, [side * 0.1 * sc, 0.115 * sc, 0.12 * sc], [0.042 * sc, 0.042 * sc, 0.048 * sc], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.118 * sc, 0.118 * sc, 0.135 * sc], [0.022 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
    for (let t = 0; t < 6; t++) {
      rod(
        head,
        tooth,
        [side * (0.08 - t * 0.004) * sc, -0.02 * sc, (0.2 + t * 0.068) * sc],
        [side * (0.082 - t * 0.004) * sc, -0.072 * sc, (0.2 + t * 0.068) * sc],
        0.013 * sc,
        0.002,
        4,
      );
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.035 * sc, 0.06 * sc]);
  box(jaw, belly, [0, -0.02 * sc, 0.28 * sc], [0.16 * sc, 0.06 * sc, 0.48 * sc], [0, 0, 0], 0.02);
  rock(jaw, 0xc26568, [0, 0.012 * sc, 0.24 * sc], [0.06 * sc, 0.018 * sc, 0.18 * sc], [0, 0, 0], true);
  joint(head, "Contact", [0, -0.01 * sc, 0.62 * sc]);

  // Heavy Keeled Crocodile Tail (4 segments with dorsal fin-scutes)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.01 * sc, -0.48 * sc] : [0, 0, -0.28 * sc]);
    rod(seg, skin, [0, 0, 0], [0, 0, -0.3 * sc], (0.17 - i * 0.036) * sc, (0.13 - i * 0.032) * sc, 7);
    rock(seg, scute, [0, (0.14 - i * 0.025) * sc, -0.14 * sc], [0.032 * sc, 0.055 * sc, 0.11 * sc], [0, 0, 0], true);
    tail.push(seg);
    tParent = seg;
  }

  // 4 Sprawling Short Clawed Reptile Legs
  const legDefs: Array<{ name: string; side: -1 | 1; rear: boolean; hip: Point; foot: Point }> = [
    { name: "FR", side: -1, rear: false, hip: [-0.24 * sc, -0.04 * sc, 0.32 * sc], foot: [-0.34 * sc, 0, 0.36 * sc] },
    { name: "FL", side: 1, rear: false, hip: [0.24 * sc, -0.04 * sc, 0.32 * sc], foot: [0.34 * sc, 0, 0.36 * sc] },
    { name: "BR", side: -1, rear: true, hip: [-0.24 * sc, -0.04 * sc, -0.34 * sc], foot: [-0.34 * sc, 0, -0.36 * sc] },
    { name: "BL", side: 1, rear: true, hip: [0.24 * sc, -0.04 * sc, -0.34 * sc], foot: [0.34 * sc, 0, -0.36 * sc] },
  ];
  const legs: LegRig[] = [];
  for (const def of legDefs) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);

    rod(upper, skin, [0, 0, 0], [0, 1, 0], 0.07 * sc, 0.055 * sc, 6);
    rod(lower, scute, [0, 0, 0], [0, 1, 0], 0.052 * sc, 0.044 * sc, 6);
    rock(foot, scute, [0, 0.03 * sc, 0.02 * sc], [0.072 * sc, 0.03 * sc, 0.088 * sc], [0, 0, 0], true);
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id: giant ? "crocodile-giant" : "crocodile",
    family: "croc",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail,
    legs,
    bodyY,
    collapseY: 0.14 * sc,
    collapseRoll: PI,
  };
}

export function buildLote04Creature(id: string): Lote04Rig {
  switch (id) {
    case "constrictor-snake-giant":
      return buildGiantConstrictor();
    case "ape":
      return buildApe();
    case "baleen-whale":
    case "cachalot-whale":
      return buildWhale(id);
    case "bat-swarm":
      return buildBatSwarm();
    case "bison":
    case "boar":
    case "camel":
      return buildUngulate(id);
    case "crocodile":
      return buildCrocodile(false);
    case "crocodile-giant":
      return buildCrocodile(true);
    default:
      throw new Error(`Unknown Lote 04 creature id: ${id}`);
  }
}

function buildModel(id: string, cue: number) {
  const rig = buildLote04Creature(id);
  return { root: rig.root, clips: animateLote04(rig, cue) };
}

async function main() {
  const manifest = [];
  for (const token of BESTIARIO_LOTE04_TOKENS) {
    const { root, clips } = token.id === "bat-swarm"
      ? buildColony(token.id, token.impactCueMs!)
      : buildModel(token.id, token.impactCueMs!);
    const outPath = "public" + token.url;
    mkdirSync(dirname(outPath), { recursive: true });
    const bytes = await exportGlb(root, clips, outPath);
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
    "assets/monsters/lote04/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
