import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BESTIARIO_LOTE01_TOKENS } from "../../../lib/minis/bestiario-lote01";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animateLote01, type LegRig, type Lote01Rig } from "./motion";

const SIDES: readonly (-1 | 1)[] = [-1, 1];
const { PI } = Math;

interface EquidSpec {
  coat: number;
  shade: number;
  belly: number;
  mane: number;
  muzzle: number;
  hoof: number;
  eye: number;
  bodyY: number;
  chestW: number;
  barrelH: number;
  barrelL: number;
  legR: number;
  neckLen: number;
  earLen: number;
  roachedMane?: boolean;
  tuftedTail?: boolean;
  dorsalStripe?: number;
  whiteBlaze?: boolean;
  featheredFetlocks?: number;
  gear: "riding" | "draft" | "pack" | "light-barding" | "heavy-barding";
}

const EQUID_SPECS: Record<string, EquidSpec> = {
  "horse-light": {
    coat: 0x9c4e24,
    shade: 0x6b2f15,
    belly: 0xb86d3c,
    mane: 0x261611,
    muzzle: 0x522a1b,
    hoof: 0x221b18,
    eye: 0x1a120e,
    bodyY: 0.88,
    chestW: 0.24,
    barrelH: 0.25,
    barrelL: 0.56,
    legR: 0.056,
    neckLen: 0.44,
    earLen: 0.125,
    whiteBlaze: true,
    gear: "riding",
  },
  "horse-heavy": {
    coat: 0x736960,
    shade: 0x4c453f,
    belly: 0x988e83,
    mane: 0x272321,
    muzzle: 0x47403b,
    hoof: 0x26211e,
    eye: 0x1a1410,
    bodyY: 0.9,
    chestW: 0.3,
    barrelH: 0.3,
    barrelL: 0.61,
    legR: 0.072,
    neckLen: 0.44,
    earLen: 0.125,
    featheredFetlocks: 0xd9d0c5,
    gear: "draft",
  },
  mule: {
    coat: 0x7d6954,
    shade: 0x554434,
    belly: 0xa49078,
    mane: 0x2d241c,
    muzzle: 0xd8c6aa,
    hoof: 0x26201c,
    eye: 0x1b140f,
    bodyY: 0.8,
    chestW: 0.23,
    barrelH: 0.24,
    barrelL: 0.52,
    legR: 0.055,
    neckLen: 0.36,
    earLen: 0.23,
    roachedMane: true,
    tuftedTail: true,
    dorsalStripe: 0x3b2e23,
    gear: "pack",
  },
  "warhorse-light": {
    coat: 0x302930,
    shade: 0x1c171e,
    belly: 0x463d45,
    mane: 0x151117,
    muzzle: 0x221d24,
    hoof: 0x1c181a,
    eye: 0x21140d,
    bodyY: 0.9,
    chestW: 0.27,
    barrelH: 0.275,
    barrelL: 0.58,
    legR: 0.062,
    neckLen: 0.46,
    earLen: 0.13,
    gear: "light-barding",
  },
  "warhorse-heavy": {
    coat: 0xc2c6cf,
    shade: 0x8d93a1,
    belly: 0xd9dde6,
    mane: 0x464b57,
    muzzle: 0x747a87,
    hoof: 0x2c2f36,
    eye: 0x1b1510,
    bodyY: 0.94,
    chestW: 0.32,
    barrelH: 0.31,
    barrelL: 0.62,
    legR: 0.074,
    neckLen: 0.48,
    earLen: 0.13,
    featheredFetlocks: 0xe4e8f0,
    gear: "heavy-barding",
  },
};

interface BearSpec {
  fur: number;
  shade: number;
  belly: number;
  muzzle: number;
  nose: number;
  claw: number;
  eye: number;
  litEye?: boolean;
  bodyY: number;
  chestW: number;
  barrelH: number;
  barrelL: number;
  shoulderHump: number;
  neckLen: number;
  snoutLen: number;
  earScale: number;
  pawScale: number;
  clawLen: number;
  legR: number;
  direRidges?: boolean;
  silverMane?: boolean;
  fangLen: number;
}

const BEAR_SPECS: Record<string, BearSpec> = {
  "bear-black": {
    fur: 0x25242b,
    shade: 0x16151c,
    belly: 0x383640,
    muzzle: 0x9b7552,
    nose: 0x121015,
    claw: 0x3b3532,
    eye: 0x1c130d,
    bodyY: 0.48,
    chestW: 0.25,
    barrelH: 0.24,
    barrelL: 0.4,
    shoulderHump: 0.05,
    neckLen: 0.16,
    snoutLen: 0.19,
    earScale: 1.08,
    pawScale: 0.88,
    clawLen: 0.065,
    legR: 0.088,
    fangLen: 0.042,
  },
  "bear-brown": {
    fur: 0x724628,
    shade: 0x4a2a16,
    belly: 0x966642,
    muzzle: 0x8f6240,
    nose: 0x1b1411,
    claw: 0xc2ab88,
    eye: 0x21140c,
    bodyY: 0.56,
    chestW: 0.34,
    barrelH: 0.32,
    barrelL: 0.54,
    shoulderHump: 0.16,
    neckLen: 0.19,
    snoutLen: 0.22,
    earScale: 0.96,
    pawScale: 1.05,
    clawLen: 0.095,
    legR: 0.118,
    fangLen: 0.058,
  },
  "bear-polar": {
    fur: 0xe6edf2,
    shade: 0xb3c6d6,
    belly: 0xf4f8fb,
    muzzle: 0xdde6ee,
    nose: 0x14171c,
    claw: 0x2e343d,
    eye: 0x14181f,
    bodyY: 0.58,
    chestW: 0.31,
    barrelH: 0.3,
    barrelL: 0.57,
    shoulderHump: 0.08,
    neckLen: 0.28,
    snoutLen: 0.28,
    earScale: 0.78,
    pawScale: 1.18,
    clawLen: 0.092,
    legR: 0.114,
    fangLen: 0.056,
  },
  "dire-bear": {
    fur: 0x43352e,
    shade: 0x261e1c,
    belly: 0x5c4a40,
    muzzle: 0x624d3f,
    nose: 0x171211,
    claw: 0xd9c7a0,
    eye: 0xff8c2b,
    litEye: true,
    bodyY: 0.62,
    chestW: 0.4,
    barrelH: 0.37,
    barrelL: 0.6,
    shoulderHump: 0.23,
    neckLen: 0.2,
    snoutLen: 0.24,
    earScale: 0.9,
    pawScale: 1.24,
    clawLen: 0.145,
    legR: 0.138,
    direRidges: true,
    fangLen: 0.095,
  },
  "legendary-bear": {
    fur: 0x36343e,
    shade: 0x201e28,
    belly: 0x555161,
    muzzle: 0x6f6873,
    nose: 0x151319,
    claw: 0xe8e0cf,
    eye: 0xffc83b,
    litEye: true,
    bodyY: 0.66,
    chestW: 0.43,
    barrelH: 0.39,
    barrelL: 0.62,
    shoulderHump: 0.26,
    neckLen: 0.22,
    snoutLen: 0.25,
    earScale: 0.94,
    pawScale: 1.3,
    clawLen: 0.155,
    legR: 0.146,
    direRidges: true,
    silverMane: true,
    fangLen: 0.105,
  },
};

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

function buildEquid(id: string): Lote01Rig {
  const s = EQUID_SPECS[id]!;
  const brush = sculpt();
  const { rock, box, rod, plate, curl, finish } = brush;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, s.bodyY, 0]);

  // Torso: ribcage, chest, croup, withers
  rock(body, s.coat, [0, 0.01, 0], [s.chestW * 0.96, s.barrelH, s.barrelL], [0, 0, 0], true);
  rock(
    body,
    s.belly,
    [0, -s.barrelH * 0.36, 0.02],
    [s.chestW * 0.84, s.barrelH * 0.66, s.barrelL * 0.82],
    [0, 0, 0],
    true,
  );
  // Deep muscular chest
  rock(
    body,
    s.coat,
    [0, 0.04, s.barrelL * 0.56],
    [s.chestW * 1.04, s.barrelH * 0.94, s.barrelL * 0.46],
    [-0.14, 0, 0],
    true,
  );
  // Muscular hindquarters / croup
  rock(
    body,
    s.coat,
    [0, 0.05, -s.barrelL * 0.58],
    [s.chestW * 1.02, s.barrelH * 0.94, s.barrelL * 0.48],
    [0.12, 0, 0],
    true,
  );
  // Withers ridge
  rock(
    body,
    s.shade,
    [0, s.barrelH * 0.86, s.barrelL * 0.32],
    [s.chestW * 0.55, s.barrelH * 0.34, s.barrelL * 0.34],
    [-0.18, 0, 0],
    true,
  );

  // Subtle flank dapples on heavy draft horse (flush contour plates, not lumps)
  if (id === "horse-heavy") {
    rock(
      body,
      0x8b8279,
      [0, 0.08, -s.barrelL * 0.56],
      [s.chestW * 1.03, s.barrelH * 0.88, s.barrelL * 0.44],
      [0.1, 0, 0],
      true,
    );
  }

  // Dorsal stripe on mule
  if (s.dorsalStripe) {
    rod(
      body,
      s.dorsalStripe,
      [0, s.barrelH * 0.95, -s.barrelL * 0.65],
      [0, s.barrelH * 0.96, s.barrelL * 0.4],
      0.036,
      0.032,
      6,
    );
  }

  // Gear / Tack / Barding by variant
  if (s.gear === "riding") {
    const leather = 0x5c341d;
    const cloth = 0x35543e;
    const brass = 0xd6a645;
    // Saddle blanket
    box(body, cloth, [0, s.barrelH * 0.72, 0.02], [s.chestW * 1.98, 0.14, 0.42], [0, 0, 0], 0.03);
    // Slim riding saddle
    box(body, leather, [0, s.barrelH * 0.94, 0.02], [s.chestW * 1.24, 0.12, 0.34], [0, 0, 0], 0.04);
    rock(body, leather, [0, s.barrelH * 1.12, -0.13], [0.13, 0.075, 0.06], [0.2, 0, 0], true);
    rock(body, leather, [0, s.barrelH * 1.1, 0.15], [0.11, 0.07, 0.05], [-0.2, 0, 0], true);
    // Girth strap & stirrups
    box(body, 0x382012, [0, -0.02, 0.05], [s.chestW * 2.02, s.barrelH * 1.92, 0.06], [0, 0, 0], 0.015);
    for (const side of SIDES) {
      rod(body, leather, [side * s.chestW * 0.98, 0.08, 0.03], [side * s.chestW * 1.05, -0.22, 0.03], 0.016, 0.014, 5);
      box(body, brass, [side * s.chestW * 1.05, -0.25, 0.03], [0.045, 0.065, 0.07], [0, 0, 0], 0.01);
    }
  } else if (s.gear === "draft") {
    const collar = 0x4b2e1b;
    const pad = 0x855838;
    const brass = 0xd6a23e;
    // Heavy padded draft horse collar around shoulders
    for (const side of SIDES) {
      curl(
        body,
        collar,
        [
          [0, s.barrelH * 1.08, s.barrelL * 0.48],
          [side * (s.chestW * 0.95), 0.14, s.barrelL * 0.64],
          [side * (s.chestW * 0.72), -0.14, s.barrelL * 0.74],
          [0, -0.22, s.barrelL * 0.78],
        ],
        [0.062, 0.072, 0.068, 0.055],
      );
      // Brass hames horns sticking up
      rod(
        body,
        brass,
        [side * 0.12, s.barrelH * 0.9, s.barrelL * 0.56],
        [side * 0.18, s.barrelH * 1.38, s.barrelL * 0.48],
        0.022,
        0.014,
        6,
      );
      // Trace straps back along ribs & breeching
      rod(body, pad, [side * s.chestW * 1.02, 0.05, s.barrelL * 0.6], [side * s.chestW * 1.02, 0.02, -s.barrelL * 0.55], 0.026, 0.022, 5);
    }
    // Back pad & girth
    box(body, pad, [0, s.barrelH * 0.92, 0.0], [s.chestW * 1.82, 0.14, 0.24], [0, 0, 0], 0.03);
    box(body, collar, [0, -0.02, 0.0], [s.chestW * 2.08, s.barrelH * 1.96, 0.075], [0, 0, 0], 0.015);
  } else if (s.gear === "pack") {
    const wood = 0x614228;
    const canvas = 0x998462;
    const leather = 0x4d311d;
    const bedroll = 0x5d6e4c;
    // Pack saddle blanket & wooden crossbuck frame
    box(body, canvas, [0, s.barrelH * 0.74, 0.0], [s.chestW * 2.04, 0.14, 0.46], [0, 0, 0], 0.03);
    box(body, wood, [0, s.barrelH * 1.02, 0.0], [s.chestW * 1.35, 0.1, 0.36], [0, 0, 0], 0.025);
    // Rolled bedroll atop
    rod(body, bedroll, [-0.18, s.barrelH * 1.18, -0.02], [0.18, s.barrelH * 1.18, -0.02], 0.088, 0.088, 8);
    // Twin strapped saddlebags on left & right flanks!
    for (const side of SIDES) {
      box(body, leather, [side * (s.chestW * 1.14), 0.05, -0.02], [0.14, 0.24, 0.34], [0, 0, side * 0.08], 0.035);
      box(body, 0xc99c46, [side * (s.chestW * 1.42), 0.09, -0.02], [0.025, 0.045, 0.05], [0, 0, 0], 0.006);
      rod(body, 0x3b2517, [side * 0.12, s.barrelH * 1.16, 0.08], [side * (s.chestW * 1.15), 0.18, 0.08], 0.018, 0.018, 5);
      rod(body, 0x3b2517, [side * 0.12, s.barrelH * 1.16, -0.12], [side * (s.chestW * 1.15), 0.18, -0.12], 0.018, 0.018, 5);
    }
    box(body, leather, [0, -0.02, 0.04], [s.chestW * 2.02, s.barrelH * 1.9, 0.06], [0, 0, 0], 0.012);
  } else if (s.gear === "light-barding") {
    const leather = 0x5c3621;
    const crimson = 0x8f2228;
    const brass = 0xd9a844;
    // Contoured crimson caparison hugging the torso (thin side drapes, not a brick)
    rock(body, crimson, [0, 0.06, 0.0], [s.chestW * 1.04, s.barrelH * 0.98, s.barrelL * 0.72], [0, 0, 0], true);
    for (const side of SIDES) {
      plate(
        body,
        crimson,
        [side * (s.chestW * 0.94), 0.08, 0.36],
        [
          [0, 0.14],
          [0.74, 0.14],
          [0.78, -0.22],
          [0.37, -0.28],
          [-0.04, -0.22],
        ],
        0.024,
        [0, PI / 2, 0],
      );
      plate(
        body,
        brass,
        [side * (s.chestW * 0.96), -0.14, 0.38],
        [
          [0, 0.03],
          [0.78, 0.03],
          [0.78, -0.02],
          [0.39, -0.07],
          [0, -0.02],
        ],
        0.024,
        [0, PI / 2, 0],
      );
    }
    // Hardened leather peytral (chest armor) & crupper
    rock(body, leather, [0, 0.05, s.barrelL * 0.62], [s.chestW * 1.09, s.barrelH * 0.86, 0.24], [-0.14, 0, 0], true);
    rock(body, leather, [0, 0.07, -s.barrelL * 0.6], [s.chestW * 1.07, s.barrelH * 0.84, 0.26], [0.14, 0, 0], true);
    for (const x of [-0.16, 0, 0.16]) {
      rock(body, brass, [x, 0.06, s.barrelL * 0.82], [0.024, 0.024, 0.024], [0, 0, 0], true);
    }
    // High-cantle war saddle
    box(body, 0x3b2115, [0, s.barrelH * 0.96, 0.0], [s.chestW * 1.24, 0.12, 0.34], [0, 0, 0], 0.04);
    box(body, brass, [0, s.barrelH * 1.15, -0.15], [0.22, 0.12, 0.05], [0.18, 0, 0], 0.02);
    box(body, brass, [0, s.barrelH * 1.12, 0.15], [0.2, 0.11, 0.05], [-0.18, 0, 0], 0.02);
  } else if (s.gear === "heavy-barding") {
    const steel = 0x7c8a9c;
    const steelDark = 0x4e5866;
    const royalBlue = 0x22467a;
    const gold = 0xdfb045;
    // Contoured royal-blue caparison skirt hugging the body smoothly
    rock(body, royalBlue, [0, 0.02, -0.02], [s.chestW * 1.06, s.barrelH * 1.02, s.barrelL * 0.84], [0, 0, 0], true);
    for (const side of SIDES) {
      plate(
        body,
        royalBlue,
        [side * (s.chestW * 0.98), 0.12, 0.46],
        [
          [0, 0.16],
          [0.94, 0.16],
          [0.98, -0.34],
          [0.47, -0.4],
          [-0.04, -0.34],
        ],
        0.026,
        [0, PI / 2, 0],
      );
      plate(
        body,
        gold,
        [side * (s.chestW * 1.0), -0.22, 0.48],
        [
          [0, 0.035],
          [0.98, 0.035],
          [0.98, -0.02],
          [0.49, -0.075],
          [0, -0.02],
        ],
        0.026,
        [0, PI / 2, 0],
      );
    }
    // Full plate steel peytral (chest) & crupper (rump) + sculpted flank plates
    rock(body, steel, [0, 0.07, s.barrelL * 0.62], [s.chestW * 1.14, s.barrelH * 0.94, 0.28], [-0.16, 0, 0], true);
    rock(body, steel, [0, 0.09, -s.barrelL * 0.6], [s.chestW * 1.12, s.barrelH * 0.9, 0.3], [0.14, 0, 0], true);
    for (const side of SIDES) {
      rock(body, steelDark, [side * (s.chestW * 0.98), 0.12, 0.0], [0.06, 0.18, 0.3], [0, 0, side * 0.12], true);
      rod(body, gold, [side * (s.chestW * 1.03), 0.12, -0.22], [side * (s.chestW * 1.03), 0.12, 0.22], 0.016, 0.016, 5);
    }
    plate(
      body,
      gold,
      [-0.08, -0.02, s.barrelL * 0.87],
      [
        [0, 0.14],
        [0.08, 0.22],
        [0.16, 0.14],
        [0.12, -0.04],
        [0.08, -0.1],
        [0.04, -0.04],
      ],
      0.03,
    );
    // Armored war saddle
    box(body, steelDark, [0, s.barrelH * 0.98, 0.0], [s.chestW * 1.28, 0.14, 0.36], [0, 0, 0], 0.04);
    box(body, steel, [0, s.barrelH * 1.2, -0.16], [0.24, 0.16, 0.055], [0.2, 0, 0], 0.02);
    box(body, gold, [0, s.barrelH * 1.16, 0.16], [0.22, 0.13, 0.055], [-0.2, 0, 0], 0.02);
  }

  // Neck
  const neck = joint(body, "Neck", [0, s.barrelH * 0.56, s.barrelL * 0.68]);
  const neckEnd: Point = [0, s.neckLen, s.neckLen * 0.56];
  rod(neck, s.coat, [0, -0.04, -0.04], neckEnd, s.chestW * 0.62, s.chestW * 0.38, 8);
  rock(
    neck,
    s.coat,
    [0, s.neckLen * 0.52, s.neckLen * 0.2],
    [s.chestW * 0.46, s.neckLen * 0.52, s.chestW * 0.54],
    [0.52, 0, 0],
    true,
  );

  // Mane / Crinet along top of neck
  if (s.gear === "heavy-barding") {
    // Articulated steel crinet armor plates + crest plume
    for (let i = 0; i < 4; i++) {
      const f = (i + 0.4) / 4.2;
      box(
        neck,
        i % 2 === 0 ? 0x7c8a9c : 0x5c6878,
        [0, s.neckLen * f + 0.05, s.neckLen * 0.56 * f - 0.05],
        [s.chestW * (1.02 - f * 0.25), 0.11, 0.12],
        [-0.55, 0, 0],
        0.025,
      );
      box(
        neck,
        0xdfb045,
        [0, s.neckLen * f + 0.09, s.neckLen * 0.56 * f - 0.09],
        [0.045, 0.08, 0.04],
        [-0.55, 0, 0],
        0.01,
      );
    }
  } else if (s.roachedMane) {
    // Mule upright spiky roached mane
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      rod(
        neck,
        s.mane,
        [0, s.neckLen * f + 0.04, s.neckLen * 0.56 * f - 0.05],
        [0, s.neckLen * f + 0.12, s.neckLen * 0.56 * f - 0.12],
        0.032,
        0.012,
        5,
      );
    }
  } else {
    // Flowing equine mane
    const maneWidth = id === "horse-heavy" ? 0.072 : 0.052;
    curl(
      neck,
      s.mane,
      [
        [0.02, 0.02, -0.08],
        [0.04, s.neckLen * 0.35, s.neckLen * 0.12 - 0.09],
        [0.04, s.neckLen * 0.72, s.neckLen * 0.35 - 0.08],
        [0.01, s.neckLen + 0.04, s.neckLen * 0.56 - 0.04],
      ],
      [maneWidth * 1.15, maneWidth * 1.35, maneWidth * 1.2, maneWidth * 0.75],
    );
    // Forelock tuft
    rod(neck, s.mane, [0, s.neckLen + 0.04, s.neckLen * 0.56 - 0.01], [0, s.neckLen + 0.01, s.neckLen * 0.56 + 0.12], 0.032, 0.01, 5);
  }

  // Head & Jaw
  const head = joint(neck, "Head", [0, s.neckLen + 0.02, s.neckLen * 0.56 + 0.02]);
  // Cranium & cheeks
  rock(head, s.coat, [0, 0.02, 0.04], [0.118, 0.115, 0.145], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(head, s.shade, [side * 0.068, -0.025, 0.02], [0.058, 0.082, 0.095], [0, 0, 0], true);
  }
  // Tapered equine snout / nasal bridge
  rod(head, s.coat, [0, 0.02, 0.08], [0, -0.1, 0.34], 0.098, 0.064, 8);
  rock(head, s.muzzle, [0, -0.11, 0.36], [0.068, 0.058, 0.072], [0.25, 0, 0], true);
  // White forehead blaze for horse-light
  if (s.whiteBlaze) {
    rod(head, 0xf2ede6, [0, 0.08, 0.12], [0, -0.04, 0.33], 0.026, 0.018, 5);
  }
  // Nostrils & Eyes
  for (const side of SIDES) {
    rock(head, 0x1a1312, [side * 0.042, -0.088, 0.388], [0.016, 0.02, 0.018], [0, 0, 0], true);
    rock(head, s.eye, [side * 0.095, 0.048, 0.11], [0.022, 0.026, 0.026], [0, 0, 0], true);
    rock(head, 0xffffff, [side * 0.106, 0.058, 0.124], [0.008, 0.008, 0.008], [0, 0, 0], true);
  }

  // Articulated Jaw
  const jaw = joint(head, "Jaw", [0, -0.05, 0.1]);
  rod(jaw, s.shade, [0, -0.02, 0.01], [0, -0.085, 0.22], 0.06, 0.044, 6);
  rock(jaw, s.muzzle, [0, -0.09, 0.23], [0.05, 0.032, 0.05], [0.2, 0, 0], true);

  // Bridle / Chamfron on Head
  if (s.gear === "heavy-barding") {
    const steel = 0x8493a6;
    const gold = 0xdfb045;
    // Full steel chamfron with brow spike & cheek plates
    rod(head, steel, [0, 0.075, 0.09], [0, -0.045, 0.35], 0.088, 0.056, 6);
    rod(head, gold, [0, 0.1, 0.16], [0, 0.18, 0.26], 0.026, 0.004, 5); // brow spike!
    for (const side of SIDES) {
      box(head, steel, [side * 0.098, 0.01, 0.11], [0.03, 0.095, 0.15], [0.28, 0, 0], 0.008);
      rock(head, gold, [side * 0.085, -0.09, 0.29], [0.022, 0.022, 0.022], [0, 0, 0], true);
    }
  } else if (s.gear === "light-barding") {
    const leather = 0x5c3621;
    const brass = 0xd9a844;
    rod(head, leather, [0, 0.07, 0.09], [0, -0.04, 0.34], 0.078, 0.05, 6);
    rock(head, brass, [0, 0.082, 0.18], [0.03, 0.02, 0.03], [0, 0, 0], true);
    for (const side of SIDES) {
      rock(head, brass, [side * 0.075, -0.09, 0.29], [0.02, 0.02, 0.02], [0, 0, 0], true);
    }
  } else {
    // Clean leather bridle + brass bit rings
    const bridle = 0x452817;
    const brass = 0xcfa042;
    box(head, bridle, [0, -0.07, 0.29], [0.145, 0.032, 0.032], [0.25, 0, 0], 0.006);
    for (const side of SIDES) {
      rod(head, bridle, [side * 0.078, 0.06, 0.06], [side * 0.07, -0.075, 0.29], 0.012, 0.01, 5);
      rock(head, brass, [side * 0.078, -0.09, 0.29], [0.018, 0.018, 0.018], [0, 0, 0], true);
    }
  }

  // Ears (distinctive long mule ears vs alert equine ears!)
  const ears: T.Group[] = [];
  for (const side of SIDES) {
    const ear = joint(head, side < 0 ? "EarR" : "EarL", [
      side * 0.068,
      0.11,
      0.01,
    ]);
    ear.rotation.set(0.18, 0, -side * (s.earLen > 0.18 ? 0.36 : 0.18));
    rod(ear, s.coat, [0, 0, 0], [0, s.earLen, 0.02], 0.034, 0.008, 6);
    rod(
      ear,
      s.earLen > 0.18 ? 0xd9c2a5 : s.shade,
      [0, 0.015, 0.014],
      [0, s.earLen * 0.85, 0.028],
      0.02,
      0.005,
      5,
    );
    ears.push(ear);
  }

  // Tail (3 articulated segments)
  const tail: T.Group[] = [];
  let tailParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(
      tailParent,
      `Tail${i}`,
      i === 0 ? [0, s.barrelH * 0.5, -s.barrelL * 0.94] : [0, -0.22, -0.06],
    );
    seg.rotation.set(i === 0 ? 0.38 : 0.12, 0, 0);
    if (s.tuftedTail) {
      // Mule tail: slender stalk + fuller dark brush at tip
      if (i < 2) {
        rod(seg, s.coat, [0, 0, 0], [0, -0.22, -0.05], 0.028 - i * 0.004, 0.022 - i * 0.004, 6);
      } else {
        rock(seg, s.mane, [0, -0.1, -0.03], [0.055, 0.125, 0.055], [0, 0, 0], true);
      }
    } else {
      // Flowing horsetail
      const r0 = id === "horse-heavy" ? 0.068 : 0.054;
      const r1 = i === 2 ? 0.012 : r0 * (1.15 - i * 0.15);
      rod(seg, s.mane, [0, 0, 0], [0, -0.24, -0.06], r0 * (1 - i * 0.12), r1, 7);
    }
    tail.push(seg);
    tailParent = seg;
  }

  // 4 Articulated Legs (Root-space IK driven)
  const legDefs: Array<{ name: string; side: -1 | 1; rear: boolean; hip: Point; foot: Point }> = [
    {
      name: "FR",
      side: -1,
      rear: false,
      hip: [-s.chestW * 0.72, -s.barrelH * 0.32, s.barrelL * 0.6],
      foot: [-s.chestW * 0.68, 0.0, s.barrelL * 0.62],
    },
    {
      name: "FL",
      side: 1,
      rear: false,
      hip: [s.chestW * 0.72, -s.barrelH * 0.32, s.barrelL * 0.6],
      foot: [s.chestW * 0.68, 0.0, s.barrelL * 0.62],
    },
    {
      name: "BR",
      side: -1,
      rear: true,
      hip: [-s.chestW * 0.74, -s.barrelH * 0.24, -s.barrelL * 0.62],
      foot: [-s.chestW * 0.7, 0.0, -s.barrelL * 0.64],
    },
    {
      name: "BL",
      side: 1,
      rear: true,
      hip: [s.chestW * 0.74, -s.barrelH * 0.24, -s.barrelL * 0.62],
      foot: [s.chestW * 0.7, 0.0, -s.barrelL * 0.64],
    },
  ];

  const legs: LegRig[] = [];
  for (const def of legDefs) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Hoof${def.name}`);

    // Unit-length (0 -> 1 along +Y) upper & lower limbs scaled dynamically by IK
    rod(
      upper,
      s.coat,
      [0, 0, 0],
      [0, 1, 0],
      def.rear ? s.legR * 1.65 : s.legR * 1.45,
      s.legR * 0.96,
      7,
    );
    rod(
      lower,
      s.shade,
      [0, 0, 0],
      [0, 1, 0],
      s.legR * 0.9,
      s.legR * 0.72,
      7,
    );
    if (s.gear === "heavy-barding" && !def.rear) {
      // Steel knee cops on heavy warhorse
      rock(lower, 0x7c8a9c, [0, 0.05, 0.02], [s.legR * 1.15, 0.14, s.legR * 1.15], [0, 0, 0], true);
    }
    // Hoof resting cleanly with bottom at y = 0!
    const hoofH = 0.085;
    rod(foot, s.hoof, [0, 0, 0], [0, hoofH, -0.015], s.legR * 1.12, s.legR * 0.88, 7);
    if (s.featheredFetlocks) {
      rod(foot, s.featheredFetlocks, [0, hoofH * 0.55, -0.015], [0, hoofH * 1.85, -0.01], s.legR * 1.32, s.legR * 0.88, 7);
    }

    // Contact marker on right forehoof for hoof strike verification!
    if (def.name === "FR") {
      joint(foot, "Contact", [0, hoofH * 0.5, s.legR * 1.15]);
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
    id,
    family: "equid",
    warhorse: id.startsWith("warhorse"),
    root,
    body,
    neck,
    head,
    jaw,
    ears,
    tail,
    legs,
    bodyY: s.bodyY,
    kneeBend: 0.025,
    collapseY: 0.28,
    collapseRoll: 1.38,
  };
}

function buildBear(id: string): Lote01Rig {
  const s = BEAR_SPECS[id]!;
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;
  const eyeColor = s.litEye ? lit(s.eye) : s.eye;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, s.bodyY, 0]);

  // Heavy ursine torso: barrel, deep chest, muscular rump, shoulder hump
  rock(body, s.fur, [0, 0.02, 0], [s.chestW * 0.96, s.barrelH, s.barrelL], [0, 0, 0], true);
  rock(
    body,
    s.belly,
    [0, -s.barrelH * 0.34, 0.02],
    [s.chestW * 0.88, s.barrelH * 0.7, s.barrelL * 0.84],
    [0, 0, 0],
    true,
  );
  // Massive shoulders & organically blended grizzly hump
  rock(
    body,
    s.fur,
    [0, 0.06, s.barrelL * 0.44],
    [s.chestW * 1.06, s.barrelH * 1.02, s.barrelL * 0.56],
    [0, 0, 0],
    true,
  );
  rock(
    body,
    s.fur,
    [0, s.barrelH * 0.42 + s.shoulderHump * 0.32, s.barrelL * 0.34],
    [s.chestW * 0.94, s.barrelH * 0.56 + s.shoulderHump * 0.38, s.barrelL * 0.62],
    [-0.14, 0, 0],
    true,
  );
  // Heavy hindquarters
  rock(
    body,
    s.fur,
    [0, 0.02, -s.barrelL * 0.56],
    [s.chestW * 0.98, s.barrelH * 0.96, s.barrelL * 0.52],
    [0, 0, 0],
    true,
  );

  // Silver mane ruff for legendary bear (swept back cleanly into shoulders)
  if (s.silverMane) {
    const silver = 0xc2ceda;
    const frost = 0x8e9cab;
    rock(body, silver, [0, s.barrelH * 0.42, s.barrelL * 0.42], [s.chestW * 1.1, s.barrelH * 0.72, s.barrelL * 0.58], [-0.14, 0, 0], true);
    for (let i = 0; i < 6; i++) {
      const ang = ((i - 2.5) / 2.5) * 1.1;
      rod(
        body,
        i % 2 === 0 ? silver : frost,
        [Math.sin(ang) * s.chestW * 0.82, s.barrelH * 0.45 + Math.cos(ang) * 0.22, s.barrelL * 0.55],
        [Math.sin(ang) * s.chestW * 1.08, s.barrelH * 0.28 + Math.cos(ang) * 0.28, s.barrelL * 0.08],
        0.072,
        0.016,
        6,
      );
    }
  }

  // Prehistoric dire bone/keratin ridges & shoulder spurs (flush, no floating scar rod)
  if (s.direRidges) {
    const ridgeCol = s.silverMane ? 0xd9ceb8 : 0xc6b392;
    for (let i = 0; i < 5; i++) {
      const z = s.barrelL * (0.48 - i * 0.24);
      const h = (0.16 - i * 0.02) * (s.silverMane ? 1.12 : 1.0);
      rod(
        body,
        ridgeCol,
        [0, s.barrelH * 0.78 + (i < 2 ? s.shoulderHump * 0.4 : 0), z],
        [0, s.barrelH * 0.78 + (i < 2 ? s.shoulderHump * 0.4 : 0) + h, z - 0.14],
        0.058,
        0.008,
        5,
      );
    }
    for (const side of SIDES) {
      rod(
        body,
        ridgeCol,
        [side * s.chestW * 0.88, s.barrelH * 0.46, s.barrelL * 0.4],
        [side * (s.chestW * 1.18), s.barrelH * 0.68, s.barrelL * 0.2],
        0.052,
        0.01,
        5,
      );
    }
  }

  // Neck
  const neck = joint(body, "Neck", [0, s.barrelH * 0.24, s.barrelL * 0.68]);
  const neckEnd: Point = [0, 0.08, s.neckLen];
  rod(neck, s.fur, [0, -0.02, -0.06], neckEnd, s.chestW * 0.72, s.chestW * 0.54, 8);
  if (s.silverMane) {
    rock(neck, 0xc2ceda, [0, 0.08, s.neckLen * 0.1], [s.chestW * 0.66, 0.22, 0.24], [0, 0, 0], true);
  }

  // Head & Articulated Jaw
  const head = joint(neck, "Head", [0, 0.09, s.neckLen + 0.04]);
  const headW = s.chestW * (id === "bear-polar" ? 0.5 : 0.6);
  const headH = s.chestW * (id === "bear-polar" ? 0.46 : 0.54);
  // Broad cranium + heavy brow
  rock(head, s.fur, [0, 0.02, 0.04], [headW, headH, headW * 1.05], [0, 0, 0], true);
  rock(head, s.shade, [0, headH * 0.55, 0.08], [headW * 0.88, headH * 0.38, headW * 0.72], [0, 0, 0], true);
  // Snout / Muzzle
  rod(head, s.muzzle, [0, -0.01, 0.08], [0, -0.04, 0.08 + s.snoutLen], headW * 0.62, headW * 0.42, 8);
  // Glossy black bear nose
  rock(head, s.nose, [0, -0.02, 0.08 + s.snoutLen + 0.025], [headW * 0.34, headW * 0.26, 0.042], [0, 0, 0], true);
  // Upper fangs
  for (const side of SIDES) {
    rod(
      head,
      0xf5ecd5,
      [side * headW * 0.28, -0.055, 0.08 + s.snoutLen * 0.74],
      [side * headW * 0.3, -0.055 - s.fangLen, 0.08 + s.snoutLen * 0.82],
      0.018,
      0.003,
      5,
    );
  }
  // Eyes & Dire brow horns
  for (const side of SIDES) {
    rock(head, 0x181312, [side * headW * 0.62, 0.055, 0.14], [0.028, 0.028, 0.028], [0, 0, 0], true);
    rock(head, eyeColor, [side * headW * 0.67, 0.056, 0.155], [0.02, 0.02, 0.02], [0, 0, 0], true);
    if (!s.litEye) {
      rock(head, 0xffffff, [side * headW * 0.71, 0.064, 0.165], [0.007, 0.007, 0.007], [0, 0, 0], true);
    }
    if (s.direRidges) {
      rod(
        head,
        s.silverMane ? 0xd9ceb8 : 0xc6b392,
        [side * headW * 0.62, headH * 0.56, 0.12],
        [side * headW * 1.05, headH * 0.92, -0.02],
        0.036,
        0.006,
        5,
      );
    }
  }

  // Articulated Jaw with tongue & lower canines
  const jaw = joint(head, "Jaw", [0, -0.06, 0.06]);
  rod(jaw, s.shade, [0, -0.015, 0.02], [0, -0.04, 0.02 + s.snoutLen * 0.88], headW * 0.5, headW * 0.34, 7);
  rock(jaw, 0xb84c50, [0, 0.002, 0.09], [headW * 0.24, 0.018, s.snoutLen * 0.42], [0, 0, 0], true);
  for (const side of SIDES) {
    rod(
      jaw,
      0xf5ecd5,
      [side * headW * 0.22, -0.01, s.snoutLen * 0.72],
      [side * headW * 0.24, -0.01 + s.fangLen * 0.85, s.snoutLen * 0.82],
      0.016,
      0.003,
      5,
    );
  }

  // Rounded Bear Ears
  const ears: T.Group[] = [];
  for (const side of SIDES) {
    const ear = joint(head, side < 0 ? "EarR" : "EarL", [
      side * headW * 0.68,
      headH * 0.78,
      -0.01,
    ]);
    const r = 0.048 * s.earScale;
    rock(ear, s.fur, [0, 0.02, 0], [r, r * 1.05, r * 0.55], [0, 0, -side * 0.22], true);
    rock(ear, s.shade, [0, 0.02, 0.015], [r * 0.6, r * 0.65, r * 0.3], [0, 0, -side * 0.22], true);
    ears.push(ear);
  }

  // Short fluffy ursine tail
  const tail0 = joint(body, "Tail0", [0, 0.04, -s.barrelL * 0.94]);
  rock(tail0, s.shade, [0, -0.02, -0.05], [0.072, 0.072, 0.082], [0, 0, 0], true);

  // 4 Heavy Ursine Legs + Clawed Paws (wider Z stance so limbs stand like stout pillars)
  const legDefs: Array<{ name: string; side: -1 | 1; rear: boolean; hip: Point; foot: Point }> = [
    {
      name: "FR",
      side: -1,
      rear: false,
      hip: [-s.chestW * 0.74, -s.barrelH * 0.22, s.barrelL * 0.6],
      foot: [-s.chestW * 0.76, 0.0, s.barrelL * 0.66],
    },
    {
      name: "FL",
      side: 1,
      rear: false,
      hip: [s.chestW * 0.74, -s.barrelH * 0.22, s.barrelL * 0.6],
      foot: [s.chestW * 0.76, 0.0, s.barrelL * 0.66],
    },
    {
      name: "BR",
      side: -1,
      rear: true,
      hip: [-s.chestW * 0.76, -s.barrelH * 0.2, -s.barrelL * 0.6],
      foot: [-s.chestW * 0.78, 0.0, -s.barrelL * 0.64],
    },
    {
      name: "BL",
      side: 1,
      rear: true,
      hip: [s.chestW * 0.76, -s.barrelH * 0.2, -s.barrelL * 0.6],
      foot: [s.chestW * 0.78, 0.0, -s.barrelL * 0.64],
    },
  ];

  const legs: LegRig[] = [];
  for (const def of legDefs) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);

    rod(upper, s.fur, [0, 0, 0], [0, 1, 0], s.legR * 1.28, s.legR * 0.98, 7);
    rod(lower, s.silverMane ? 0x6f7482 : s.shade, [0, 0, 0], [0, 1, 0], s.legR * 0.96, s.legR * 0.84, 7);
    if (s.direRidges && !def.rear) {
      rod(lower, 0xc6b392, [def.side * s.legR * 0.7, 0.28, -0.02], [def.side * s.legR * 1.25, 0.14, -0.1], 0.032, 0.006, 5);
    }

    // Broad plantigrade bear paw grounded at y = 0!
    const pawH = 0.072 * s.pawScale;
    const pawW = 0.115 * s.pawScale;
    const pawL = 0.145 * s.pawScale;
    rock(foot, s.shade, [0, pawH * 0.58, 0.035], [pawW, pawH * 0.62, pawL], [0, 0, 0], true);
    // 4 sculpted curved claws protruding forward
    for (let c = 0; c < 4; c++) {
      const cx = (c - 1.5) * (pawW * 0.46);
      rod(
        foot,
        s.claw,
        [cx, pawH * 0.45, pawL * 0.8],
        [cx * 1.08, pawH * 0.18, pawL * 0.8 + s.clawLen],
        0.018 * s.pawScale,
        0.003,
        5,
      );
    }

    // Contact node on right forepaw claw tips!
    if (def.name === "FR") {
      joint(foot, "Contact", [0, pawH * 0.3, pawL * 0.8 + s.clawLen]);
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
    id,
    family: "bear",
    root,
    body,
    neck,
    head,
    jaw,
    ears,
    tail: [tail0],
    legs,
    bodyY: s.bodyY,
    kneeBend: 0.03,
    collapseY: 0.22,
    collapseRoll: 0.32,
  };
}

export function buildCreature(id: string): Lote01Rig {
  if (id in EQUID_SPECS) return buildEquid(id);
  if (id in BEAR_SPECS) return buildBear(id);
  throw new Error(`Unknown Lote 01 creature id: ${id}`);
}

async function main() {
  const manifest = [];
  for (const token of BESTIARIO_LOTE01_TOKENS) {
    const rig = buildCreature(token.id);
    const clips = animateLote01(rig, token.impactCueMs!);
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
    "assets/monsters/lote01/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
