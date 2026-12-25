import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BESTIARIO_LOTE02_TOKENS } from "../../../lib/minis/bestiario-lote02";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import {
  animateLote02,
  type FlipperRig,
  type Lote02Rig,
  type QuadLegRig,
  type RaptorArmRig,
} from "./motion";

const SIDES: readonly (-1 | 1)[] = [-1, 1];
const { PI } = Math;

interface FelineSpec {
  coat: number;
  shade: number;
  belly: number;
  muzzle: number;
  nose: number;
  marking?: number;
  pattern: "spots" | "rosettes" | "mane" | "stripes" | "dire-mane" | "saber-stripes" | "royal-stripes";
  maneColor?: number;
  maneAccent?: number;
  eye: number;
  litEye?: boolean;
  bodyY: number;
  chestW: number;
  barrelH: number;
  barrelL: number;
  legR: number;
  pawScale: number;
  fangLen: number;
  direRidges?: boolean;
  tailTuft?: number;
}

const FELINE_SPECS: Record<string, FelineSpec> = {
  cheetah: {
    coat: 0xdca74c,
    shade: 0xb07c2e,
    belly: 0xf2e4c2,
    muzzle: 0xebd7b0,
    nose: 0x1d1715,
    marking: 0x261d17,
    pattern: "spots",
    eye: 0xc27b1b,
    bodyY: 0.56,
    chestW: 0.165,
    barrelH: 0.185,
    barrelL: 0.44,
    legR: 0.044,
    pawScale: 0.78,
    fangLen: 0.036,
  },
  leopard: {
    coat: 0xcf8c32,
    shade: 0x995e1d,
    belly: 0xeddcb8,
    muzzle: 0xe6d0a8,
    nose: 0x2a1b19,
    marking: 0x2d1f16,
    pattern: "rosettes",
    eye: 0x6ba644,
    bodyY: 0.52,
    chestW: 0.195,
    barrelH: 0.2,
    barrelL: 0.45,
    legR: 0.054,
    pawScale: 0.88,
    fangLen: 0.046,
  },
  lion: {
    coat: 0xcf9b4c,
    shade: 0xa17230,
    belly: 0xe8d09e,
    muzzle: 0xe5cca0,
    nose: 0x2e1c1a,
    pattern: "mane",
    maneColor: 0x5c3219,
    maneAccent: 0x3b1d0e,
    eye: 0xd98f26,
    bodyY: 0.66,
    chestW: 0.26,
    barrelH: 0.265,
    barrelL: 0.56,
    legR: 0.072,
    pawScale: 1.05,
    fangLen: 0.062,
    tailTuft: 0x3b1d0e,
  },
  tiger: {
    coat: 0xd96b21,
    shade: 0xa64714,
    belly: 0xf2eae0,
    muzzle: 0xf2eae0,
    nose: 0xb55757,
    marking: 0x1c181a,
    pattern: "stripes",
    eye: 0xe6a629,
    bodyY: 0.66,
    chestW: 0.275,
    barrelH: 0.275,
    barrelL: 0.59,
    legR: 0.076,
    pawScale: 1.1,
    fangLen: 0.068,
  },
  "dire-lion": {
    coat: 0xb88644,
    shade: 0x825926,
    belly: 0xd9be8c,
    muzzle: 0xd4b685,
    nose: 0x241715,
    pattern: "dire-mane",
    maneColor: 0x3b2217,
    maneAccent: 0x6b3a1e,
    eye: 0xff9d29,
    litEye: true,
    bodyY: 0.72,
    chestW: 0.31,
    barrelH: 0.31,
    barrelL: 0.62,
    legR: 0.088,
    pawScale: 1.22,
    fangLen: 0.095,
    direRidges: true,
    tailTuft: 0x2b170f,
  },
  "dire-tiger": {
    coat: 0xc4531b,
    shade: 0x8a320f,
    belly: 0xe8ddd0,
    muzzle: 0xe6d9c8,
    nose: 0x873e3e,
    marking: 0x191518,
    pattern: "saber-stripes",
    eye: 0xff8c1f,
    litEye: true,
    bodyY: 0.73,
    chestW: 0.325,
    barrelH: 0.32,
    barrelL: 0.63,
    legR: 0.092,
    pawScale: 1.26,
    fangLen: 0.145, // Iconic Smilodon saber-fangs!
    direRidges: true,
  },
  "legendary-tiger": {
    coat: 0xe5e0d5,
    shade: 0xbcb6aa,
    belly: 0xf7f5f0,
    muzzle: 0xf5f1e9,
    nose: 0x5c363e,
    marking: 0x1e2436,
    pattern: "royal-stripes",
    maneColor: 0xd9a844,
    maneAccent: 0xf2d280,
    eye: 0xffcf3d,
    litEye: true,
    bodyY: 0.76,
    chestW: 0.34,
    barrelH: 0.33,
    barrelL: 0.65,
    legR: 0.096,
    pawScale: 1.32,
    fangLen: 0.135,
    direRidges: true,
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

function buildFeline(id: string): Lote02Rig {
  const s = FELINE_SPECS[id]!;
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;
  const eyeCol = s.litEye ? lit(s.eye) : s.eye;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, s.bodyY, 0]);

  // Supple feline torso: deep chest, tapered waist, muscular haunches
  rock(body, s.coat, [0, 0.01, 0], [s.chestW * 0.88, s.barrelH * 0.9, s.barrelL], [0, 0, 0], true);
  rock(body, s.belly, [0, -s.barrelH * 0.34, 0.02], [s.chestW * 0.76, s.barrelH * 0.62, s.barrelL * 0.82], [0, 0, 0], true);
  // Broad feline shoulders & muscular hindquarters
  rock(body, s.coat, [0, 0.04, s.barrelL * 0.5], [s.chestW * 1.06, s.barrelH * 0.98, s.barrelL * 0.46], [0, 0, 0], true);
  rock(body, s.coat, [0, 0.03, -s.barrelL * 0.56], [s.chestW * 0.94, s.barrelH * 0.9, s.barrelL * 0.44], [0, 0, 0], true);

  // Flush coat markings (stripes for tigers, flush dorsal/flank spots for cheetah/leopard)
  if (s.marking && (s.pattern === "stripes" || s.pattern === "saber-stripes" || s.pattern === "royal-stripes")) {
    for (let i = 0; i < 6; i++) {
      const z = s.barrelL * (0.58 - i * 0.24);
      const rScale = i === 0 || i === 5 ? 0.96 : 1.02;
      rock(
        body,
        s.marking,
        [0, 0.03, z],
        [s.chestW * rScale * (i < 2 ? 1.05 : 0.92), s.barrelH * 0.92, 0.042],
        [0, 0, 0],
        true,
      );
    }
  } else if (s.marking && (s.pattern === "spots" || s.pattern === "rosettes")) {
    const spotR = s.pattern === "rosettes" ? 0.042 : 0.028;
    for (let i = 0; i < 6; i++) {
      const z = s.barrelL * (0.48 - i * 0.2);
      // Thin flush patches hugging spine & flanks (no protruding bumps)
      rock(body, s.marking, [0, s.barrelH * 0.86, z], [spotR * 1.1, 0.012, spotR * 1.1], [0, 0, 0], true);
      for (const side of SIDES) {
        const yOff = 0.04 + ((i % 2) * 2 - 1) * 0.045;
        rock(
          body,
          s.marking,
          [side * (s.chestW * 0.84), yOff, z - 0.03],
          [0.012, spotR * 0.85, spotR * 0.95],
          [0, 0, 0],
          true,
        );
      }
    }
  }

  // Lion / Dire Lion / Legendary Tiger mane framing chest & behind head cleanly
  if (s.maneColor) {
    const isRoyal = s.pattern === "royal-stripes";
    const isDire = s.pattern === "dire-mane";
    // Swept shoulder-collar mane behind the face
    rock(
      body,
      s.maneColor,
      [0, 0.08, s.barrelL * 0.56],
      [s.chestW * (isRoyal ? 1.12 : 1.24), s.barrelH * (isRoyal ? 0.88 : 1.08), s.barrelL * 0.36],
      [-0.18, 0, 0],
      true,
    );
    const tuftCount = isDire ? 10 : 8;
    for (let i = 0; i < tuftCount; i++) {
      const ang = (i / tuftCount) * PI * 2;
      const rx = Math.sin(ang) * s.chestW * (isRoyal ? 0.95 : 1.1);
      const ry = 0.08 + Math.cos(ang) * s.barrelH * (isRoyal ? 0.72 : 0.96);
      rod(
        body,
        i % 2 === 0 ? s.maneColor : (s.maneAccent ?? s.maneColor),
        [rx * 0.82, ry * 0.82 + 0.04, s.barrelL * 0.68],
        [rx * 1.02, ry * 0.98 + 0.02, s.barrelL * 0.24],
        0.068,
        0.014,
        6,
      );
    }
  }

  // Dire bone crests along spine & brow
  if (s.direRidges) {
    const bone = s.pattern === "royal-stripes" ? 0xf2d99b : 0xd1bfa0;
    for (let i = 0; i < 5; i++) {
      const z = s.barrelL * (0.42 - i * 0.23);
      rod(
        body,
        bone,
        [0, s.barrelH * 0.86, z],
        [0, s.barrelH * 0.86 + (0.14 - i * 0.018), z - 0.12],
        0.048,
        0.007,
        5,
      );
    }
  }

  // Neck (head projects cleanly forward in front of the mane!)
  const neck = joint(body, "Neck", [0, s.barrelH * 0.36, s.barrelL * 0.72]);
  const neckLen = id === "cheetah" ? 0.26 : s.maneColor ? 0.27 : 0.23;
  rod(neck, s.maneColor ?? s.coat, [0, -0.02, -0.05], [0, 0.1, neckLen], s.chestW * 0.62, s.chestW * 0.46, 8);
  if (s.maneColor && s.pattern !== "royal-stripes") {
    // Sculpted mane ruff framing the back of the head without obscuring the face
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * PI * 2;
      rod(
        neck,
        i % 2 === 0 ? s.maneColor : (s.maneAccent ?? s.maneColor),
        [Math.sin(ang) * s.chestW * 0.56, 0.08 + Math.cos(ang) * s.chestW * 0.56, neckLen * 0.68],
        [Math.sin(ang) * s.chestW * 0.84, 0.06 + Math.cos(ang) * s.chestW * 0.84, neckLen * 0.1],
        0.058,
        0.016,
        6,
      );
    }
  }

  // Head & Articulated Jaw
  const head = joint(neck, "Head", [0, 0.12, neckLen + 0.03]);
  const hw = s.chestW * (id === "cheetah" ? 0.56 : 0.64);
  const hh = hw * 0.88;
  rock(head, s.coat, [0, 0.02, 0.03], [hw, hh, hw * 1.04], [0, 0, 0], true);
  // Cheek ruffs (white cheeks on tigers, mane ruff on lions)
  for (const side of SIDES) {
    rock(
      head,
      s.pattern.includes("stripes") ? s.muzzle : (s.maneColor ?? s.shade),
      [side * hw * 0.78, -0.02, 0.03],
      [hw * 0.42, hh * 0.55, hw * 0.5],
      [0, 0, 0],
      true,
    );
  }
  // Feline muzzle & nose
  rock(head, s.muzzle, [0, -0.02, hw * 0.96], [hw * 0.56, hh * 0.46, hw * 0.65], [0, 0, 0], true);
  rock(head, s.nose, [0, -0.005, hw * 1.56], [hw * 0.24, hh * 0.18, 0.03], [0, 0, 0], true);

  // Cheetah black tear marks OR Tiger forehead stripes
  if (id === "cheetah" && s.marking) {
    for (const side of SIDES) {
      rod(head, s.marking, [side * hw * 0.52, 0.03, hw * 0.82], [side * hw * 0.36, -0.055, hw * 1.38], 0.011, 0.009, 5);
    }
  } else if (s.marking && s.pattern.includes("stripes")) {
    for (let i = -1; i <= 1; i++) {
      rod(head, s.marking, [i * hw * 0.32, hh * 0.86, 0.02], [i * hw * 0.22, hh * 0.66, hw * 0.92], 0.015, 0.01, 5);
    }
  }

  // Eyes, ears, brow spikes, and upper fangs (long curved saber-fangs on dire/legendary tiger!)
  for (const side of SIDES) {
    rock(head, 0x1a1414, [side * hw * 0.58, 0.04, hw * 0.76], [0.026, 0.024, 0.024], [0, 0, 0], true);
    rock(head, eyeCol, [side * hw * 0.62, 0.04, hw * 0.84], [0.02, 0.018, 0.018], [0, 0, 0], true);
    if (!s.litEye) {
      rock(head, 0xffffff, [side * hw * 0.66, 0.048, hw * 0.9], [0.006, 0.006, 0.006], [0, 0, 0], true);
    }
    // Rounded feline ears
    rock(head, s.coat, [side * hw * 0.66, hh * 0.86, -0.02], [0.04, 0.048, 0.026], [0, 0, -side * 0.26], true);
    rock(head, s.shade, [side * hw * 0.66, hh * 0.86, -0.004], [0.022, 0.03, 0.014], [0, 0, -side * 0.26], true);
    // Upper fangs
    rod(
      head,
      0xf6eed8,
      [side * hw * 0.32, -0.048, hw * 1.25],
      [side * hw * 0.3, -0.048 - s.fangLen, hw * 1.18],
      s.fangLen > 0.11 ? 0.022 : 0.014,
      0.003,
      5,
    );
    if (s.direRidges) {
      rod(
        head,
        s.pattern === "royal-stripes" ? 0xf2d99b : 0xd1bfa0,
        [side * hw * 0.58, hh * 0.62, hw * 0.5],
        [side * hw * 1.02, hh * 0.96, -0.04],
        0.028,
        0.005,
        5,
      );
    }
  }

  // Articulated Jaw
  const jaw = joint(head, "Jaw", [0, -0.055, 0.05]);
  rock(jaw, s.muzzle, [0, -0.02, hw * 0.68], [hw * 0.44, hh * 0.26, hw * 0.68], [0, 0, 0], true);
  rock(jaw, 0xc25558, [0, 0.002, hw * 0.6], [hw * 0.22, 0.014, hw * 0.38], [0, 0, 0], true);

  // Flowing 4-segment feline tail
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(
      tParent,
      `Tail${i}`,
      i === 0 ? [0, s.barrelH * 0.32, -s.barrelL * 0.94] : [0, -0.02, -0.19],
    );
    seg.rotation.set(i === 0 ? -0.32 : i === 3 ? 0.34 : 0.14, 0, 0);
    const col = s.marking && s.pattern.includes("stripes") && i % 2 === 1 ? s.marking : s.coat;
    rod(seg, col, [0, 0, 0], [0, -0.02, -0.2], 0.036 - i * 0.004, 0.03 - i * 0.004, 6);
    if (i === 3 && s.tailTuft) {
      rock(seg, s.tailTuft, [0, -0.02, -0.22], [0.058, 0.058, 0.095], [0, 0, 0], true);
    }
    tail.push(seg);
    tParent = seg;
  }

  // 4 Muscular Feline Legs + Retracted/Raking Claws
  const legDefs: Array<{ name: string; side: -1 | 1; rear: boolean; hip: Point; foot: Point }> = [
    {
      name: "FR",
      side: -1,
      rear: false,
      hip: [-s.chestW * 0.72, -s.barrelH * 0.22, s.barrelL * 0.56],
      foot: [-s.chestW * 0.7, 0.0, s.barrelL * 0.6],
    },
    {
      name: "FL",
      side: 1,
      rear: false,
      hip: [s.chestW * 0.72, -s.barrelH * 0.22, s.barrelL * 0.56],
      foot: [s.chestW * 0.7, 0.0, s.barrelL * 0.6],
    },
    {
      name: "BR",
      side: -1,
      rear: true,
      hip: [-s.chestW * 0.7, -s.barrelH * 0.18, -s.barrelL * 0.58],
      foot: [-s.chestW * 0.68, 0.0, -s.barrelL * 0.6],
    },
    {
      name: "BL",
      side: 1,
      rear: true,
      hip: [s.chestW * 0.7, -s.barrelH * 0.18, -s.barrelL * 0.58],
      foot: [s.chestW * 0.68, 0.0, -s.barrelL * 0.6],
    },
  ];

  const legs: QuadLegRig[] = [];
  for (const def of legDefs) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);

    rod(upper, s.coat, [0, 0, 0], [0, 1, 0], s.legR * 1.45, s.legR * 1.0, 7);
    rod(lower, s.shade, [0, 0, 0], [0, 1, 0], s.legR * 0.96, s.legR * 0.8, 7);

    const pw = 0.088 * s.pawScale;
    const ph = 0.056 * s.pawScale;
    const pl = 0.115 * s.pawScale;
    rock(foot, s.pattern.includes("stripes") ? s.belly : s.shade, [0, ph * 0.62, 0.03], [pw, ph * 0.6, pl], [0, 0, 0], true);
    const clawCol = id === "cheetah" ? 0x26211e : 0xf2ead6;
    for (let c = 0; c < 4; c++) {
      const cx = (c - 1.5) * pw * 0.44;
      rod(foot, clawCol, [cx, ph * 0.45, pl * 0.75], [cx, ph * 0.18, pl * 0.75 + 0.055 * s.pawScale], 0.013 * s.pawScale, 0.002, 5);
    }

    if (def.name === "FR") {
      joint(foot, "Contact", [0, ph * 0.35, pl * 0.75 + 0.06 * s.pawScale]);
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
    family: "feline",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    tail,
    legs,
    bodyY: s.bodyY,
    collapseY: 0.22,
    collapseRoll: 0.42,
  };
}

function buildRaptor(id: string): Lote02Rig {
  const mega = id === "megaraptor";
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;

  const skin = mega ? 0x3b3545 : 0x3e6e44;
  const shade = mega ? 0x221d2b : 0x23422b;
  const accent = mega ? 0x992e28 : 0xc44c2b;
  const belly = mega ? 0xb5aba0 : 0xcfb674;
  const crest = mega ? 0xe08e3a : 0xe38c34;
  const talon = 0xf4ebd2;
  const eyeCol = mega ? lit(0xff9c24) : 0xf0ad24;

  const sc = mega ? 1.24 : 1.0;
  const bodyY = 0.78 * sc;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Sleek forward-leaning theropod pelvis + chest
  rock(body, skin, [0, 0.04 * sc, 0], [0.22 * sc, 0.23 * sc, 0.44 * sc], [-0.18, 0, 0], true);
  rock(body, belly, [0, -0.05 * sc, 0.06 * sc], [0.17 * sc, 0.16 * sc, 0.36 * sc], [-0.14, 0, 0], true);
  rock(body, shade, [0, 0.15 * sc, 0.02 * sc], [0.18 * sc, 0.12 * sc, 0.38 * sc], [-0.18, 0, 0], true);
  // Dorsal crimson/bronze stripes + crest spines
  for (let i = 0; i < 6; i++) {
    const z = (0.34 - i * 0.14) * sc;
    rod(
      body,
      i % 2 === 0 ? accent : crest,
      [0, 0.2 * sc, z],
      [0, (0.31 + (mega ? 0.05 : 0)) * sc, z - 0.12 * sc],
      0.036 * sc,
      0.005,
      5,
    );
  }

  // S-curved raptor neck (2 segments)
  const neck0 = joint(body, "Neck0", [0, 0.11 * sc, 0.34 * sc]);
  rod(neck0, skin, [0, -0.02, -0.02], [0, 0.22 * sc, 0.16 * sc], 0.13 * sc, 0.1 * sc, 7);
  rod(neck0, accent, [0, 0.1 * sc, 0.02], [0, 0.26 * sc, -0.05 * sc], 0.04 * sc, 0.008, 5);

  const neck1 = joint(neck0, "Neck1", [0, 0.21 * sc, 0.15 * sc]);
  rod(neck1, skin, [0, -0.02, -0.02], [0, 0.14 * sc, 0.14 * sc], 0.1 * sc, 0.088 * sc, 7);

  // Predatory Raptor Skull + Feathered Crest + Toothed Jaw
  const head = joint(neck1, "Head", [0, 0.14 * sc, 0.14 * sc]);
  rock(head, skin, [0, 0.02 * sc, 0.04 * sc], [0.125 * sc, 0.115 * sc, 0.14 * sc], [0, 0, 0], true);
  // Narrow elongated raptor snout
  rod(head, skin, [0, 0.01 * sc, 0.06 * sc], [0, -0.02 * sc, 0.36 * sc], 0.1 * sc, 0.056 * sc, 7);
  rod(head, shade, [0, 0.065 * sc, 0.06 * sc], [0, 0.03 * sc, 0.34 * sc], 0.068 * sc, 0.038 * sc, 6);
  // Swept-back feathered/bone head crest plumes hugging back of skull!
  for (let i = 0; i < 4; i++) {
    rod(
      head,
      i % 2 === 0 ? accent : crest,
      [0, (0.085 - i * 0.006) * sc, (0.04 - i * 0.032) * sc],
      [0, (0.115 - i * 0.008) * sc, (-0.18 - i * 0.042) * sc],
      0.028 * sc,
      0.004,
      5,
    );
  }
  // Eyes & Upper teeth
  for (const side of SIDES) {
    rock(head, 0x151218, [side * 0.096 * sc, 0.045 * sc, 0.1 * sc], [0.026 * sc, 0.03 * sc, 0.03 * sc], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.106 * sc, 0.045 * sc, 0.112 * sc], [0.02 * sc, 0.024 * sc, 0.02 * sc], [0, 0, 0], true);
    for (let t = 0; t < 4; t++) {
      rod(
        head,
        talon,
        [side * (0.052 - t * 0.005) * sc, -0.045 * sc, (0.15 + t * 0.048) * sc],
        [side * (0.05 - t * 0.005) * sc, -0.088 * sc, (0.15 + t * 0.048) * sc],
        0.011 * sc,
        0.002,
        4,
      );
    }
  }

  // Articulated Jaw
  const jaw = joint(head, "Jaw", [0, -0.055 * sc, 0.06 * sc]);
  rod(jaw, belly, [0, -0.015 * sc, 0.02 * sc], [0, -0.03 * sc, 0.28 * sc], 0.072 * sc, 0.042 * sc, 6);
  rock(jaw, 0xb8464c, [0, 0.005 * sc, 0.12 * sc], [0.04 * sc, 0.014 * sc, 0.1 * sc], [0, 0, 0], true);

  // Slashing clawed forelimbs (2 arms with feather plumes on deinonychus & huge claws on megaraptor)
  const arms: RaptorArmRig[] = [];
  for (const side of SIDES) {
    const arm = joint(body, side < 0 ? "ArmR" : "ArmL", [side * 0.19 * sc, -0.02 * sc, 0.28 * sc]);
    arm.rotation.set(0.35, 0, side * 0.14);
    rod(arm, skin, [0, 0, 0], [side * 0.04 * sc, -0.22 * sc, 0.06 * sc], 0.058 * sc, 0.042 * sc, 6);
    const forearm = joint(arm, side < 0 ? "ForearmR" : "ForearmL", [side * 0.04 * sc, -0.22 * sc, 0.06 * sc]);
    rod(forearm, shade, [0, 0, 0], [0, -0.14 * sc, 0.22 * sc], 0.042 * sc, 0.032 * sc, 6);
    // Feather arm fans
    rod(forearm, accent, [0, -0.04 * sc, 0.04 * sc], [side * 0.05 * sc, -0.18 * sc, -0.02 * sc], 0.034 * sc, 0.006, 5);
    // 3 long curved foreclaws
    for (let c = -1; c <= 1; c++) {
      rod(
        forearm,
        talon,
        [c * 0.026 * sc, -0.14 * sc, 0.22 * sc],
        [c * 0.03 * sc, -0.22 * sc, (0.34 + (mega ? 0.06 : 0)) * sc],
        0.016 * sc,
        0.002,
        5,
      );
    }
    arms.push({ side, arm, forearm });
  }

  // Long stiffened counterweight raptor tail (4 segments + feathered tail fan)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(
      tParent,
      `Tail${i}`,
      i === 0 ? [0, 0.07 * sc, -0.36 * sc] : [0, 0.01 * sc, -0.28 * sc],
    );
    seg.rotation.set(i === 0 ? 0.1 : 0.03, 0, 0);
    rod(seg, skin, [0, 0, 0], [0, 0.01 * sc, -0.3 * sc], (0.12 - i * 0.024) * sc, (0.095 - i * 0.022) * sc, 7);
    if (i >= 2) {
      for (const side of SIDES) {
        rod(
          seg,
          i === 3 ? crest : accent,
          [0, 0.01 * sc, -0.08 * sc],
          [side * 0.1 * sc, 0.01 * sc, -0.28 * sc],
          0.034 * sc,
          0.008,
          5,
        );
      }
    }
    tail.push(seg);
    tParent = seg;
  }

  // 2 Powerful Bipedal Raptor Legs + Iconic Oversized Sickle-Claw!
  const legs: QuadLegRig[] = [];
  for (const side of SIDES) {
    const suffix = side < 0 ? "R" : "L";
    const upper = joint(root, `LegUpper${suffix}`);
    const lower = joint(root, `LegLower${suffix}`);
    const foot = joint(root, `Talon${suffix}`);

    rod(upper, skin, [0, 0, 0], [0, 1, 0], 0.115 * sc, 0.068 * sc, 7);
    rod(lower, shade, [0, 0, 0], [0, 1, 0], 0.064 * sc, 0.048 * sc, 7);

    // 3-toed dinosaur foot grounded at y=0 + raised inner curved SICKLE-CLAW!
    const fh = 0.045 * sc;
    rock(foot, shade, [0, fh, 0.05 * sc], [0.08 * sc, fh, 0.12 * sc], [0, 0, 0], true);
    // Outer & middle toes
    rod(foot, shade, [side * 0.05 * sc, fh * 0.8, 0.12 * sc], [side * 0.065 * sc, fh * 0.4, 0.24 * sc], 0.026 * sc, 0.016 * sc, 5);
    rod(foot, talon, [side * 0.065 * sc, fh * 0.4, 0.24 * sc], [side * 0.07 * sc, fh * 0.15, 0.3 * sc], 0.016 * sc, 0.002, 5);
    rod(foot, shade, [0, fh * 0.8, 0.14 * sc], [0, fh * 0.4, 0.27 * sc], 0.028 * sc, 0.018 * sc, 5);
    rod(foot, talon, [0, fh * 0.4, 0.27 * sc], [0, fh * 0.15, 0.34 * sc], 0.018 * sc, 0.002, 5);
    // ICONIC RAISED CURVED SICKLE-CLAW on inner toe!
    const innerX = -side * 0.052 * sc;
    rod(foot, talon, [innerX, fh * 1.1, 0.11 * sc], [innerX, fh * 3.1, 0.22 * sc], 0.028 * sc, 0.018 * sc, 6);
    rod(foot, talon, [innerX, fh * 3.1, 0.22 * sc], [innerX, fh * 1.3, 0.36 * sc], 0.018 * sc, 0.002, 6);

    if (side < 0) {
      joint(foot, "Contact", [innerX, fh * 1.5, 0.37 * sc]);
    }

    legs.push({
      side,
      rear: true,
      hip: [side * 0.18 * sc, -0.05 * sc, -0.06 * sc],
      footRest: [side * 0.2 * sc, 0.0, 0.02 * sc],
      upper,
      lower,
      foot,
    });
  }

  finish();
  optimizeGeometry(root);

  return {
    id,
    family: "raptor",
    root,
    body,
    neckSegments: [neck0, neck1],
    head,
    jaw,
    tail,
    legs,
    arms,
    bodyY,
    collapseY: 0.24 * sc,
    collapseRoll: 1.36,
  };
}

function buildElasmosaurus(): Lote02Rig {
  const brush = sculpt();
  const { rock, rod, plate, finish } = brush;

  const skin = 0x265f75;
  const dark = 0x15394d;
  const belly = 0xbdd5d9;
  const spot = 0x458ba0;
  const eyeCol = 0xf2c94c;
  const tooth = 0xf6f0dc;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.42;
  const body = joint(root, "Body", [0, bodyY, -0.12]);

  // Broad teardrop aquatic plesiosaur torso
  rock(body, skin, [0, 0.04, 0], [0.46, 0.3, 0.68], [0, 0, 0], true);
  rock(body, belly, [0, -0.1, 0.02], [0.41, 0.2, 0.58], [0, 0, 0], true);
  rock(body, dark, [0, 0.22, -0.02], [0.32, 0.16, 0.56], [0, 0, 0], true);
  // Subtle pelagic dappled ridges along dorsal carapace
  for (let i = 0; i < 4; i++) {
    const z = 0.34 - i * 0.24;
    rock(body, spot, [0, 0.31, z], [0.16 - i * 0.02, 0.05, 0.11], [0, 0, 0], true);
  }

  // 4 Broad Hydrofoil Flippers (angled gracefully outward & grounded cleanly)
  const flippers: FlipperRig[] = [];
  const flDefs: Array<{ name: string; side: -1 | 1; rear: boolean; pos: Point; len: number; w: number }> = [
    { name: "FlipperFR", side: -1, rear: false, pos: [-0.38, -0.1, 0.34], len: 0.72, w: 0.22 },
    { name: "FlipperFL", side: 1, rear: false, pos: [0.38, -0.1, 0.34], len: 0.72, w: 0.22 },
    { name: "FlipperBR", side: -1, rear: true, pos: [-0.36, -0.1, -0.32], len: 0.64, w: 0.2 },
    { name: "FlipperBL", side: 1, rear: true, pos: [0.36, -0.1, -0.32], len: 0.64, w: 0.2 },
  ];
  for (const f of flDefs) {
    const node = joint(body, f.name, f.pos);
    node.rotation.set(0.08, f.side * (f.rear ? 0.25 : 0.12), -f.side * 0.18);
    // Hydrofoil paddle blade
    plate(
      node,
      skin,
      [0, 0, 0],
      [
        [0, 0.08],
        [f.side * f.len * 0.45, f.w * 0.52],
        [f.side * f.len, -0.04],
        [f.side * f.len * 0.65, -f.w * 0.62],
        [0, -0.09],
      ],
      0.045,
      [PI / 2, 0, 0],
    );
    rod(node, dark, [0, 0, 0.02], [f.side * f.len * 0.85, 0, 0.02], 0.055, 0.018, 6);
    flippers.push({ side: f.side, rear: f.rear, node });
  }

  // Iconic Sinuous 5-Segment Long Plesiosaur Neck rising high in graceful S-curve!
  const neckSegments: T.Group[] = [];
  const neckSpecs: Array<{ len: number; r0: number; r1: number; pitch: number }> = [
    { len: 0.36, r0: 0.165, r1: 0.135, pitch: -0.78 }, // slopes forward & up
    { len: 0.36, r0: 0.135, r1: 0.112, pitch: -0.26 }, // rises tall
    { len: 0.34, r0: 0.112, r1: 0.094, pitch: 0.18 },  // arches forward
    { len: 0.32, r0: 0.094, r1: 0.08, pitch: 0.42 },   // extends toward prey
    { len: 0.28, r0: 0.08, r1: 0.072, pitch: 0.35 },   // neck crown to skull
  ];

  let nParent: T.Group = body;
  for (let i = 0; i < neckSpecs.length; i++) {
    const ns = neckSpecs[i]!;
    const seg = joint(
      nParent,
      `Neck${i}`,
      i === 0 ? [0, 0.06, 0.58] : [0, 0, neckSpecs[i - 1]!.len * 0.94],
    );
    seg.rotation.set(ns.pitch, 0, 0);
    rod(seg, skin, [0, 0, -0.02], [0, 0, ns.len], ns.r0, ns.r1, 8);
    rod(seg, belly, [0, -ns.r0 * 0.45, 0], [0, -ns.r1 * 0.45, ns.len * 0.96], ns.r0 * 0.72, ns.r1 * 0.7, 6);
    rod(seg, dark, [0, ns.r0 * 0.55, 0], [0, ns.r1 * 0.55, ns.len * 0.96], ns.r0 * 0.52, ns.r1 * 0.48, 6);
    neckSegments.push(seg);
    nParent = seg;
  }

  // Sleek Needle-Toothed Plesiosaur Head & Jaw
  const lastLen = neckSpecs[neckSpecs.length - 1]!.len;
  const head = joint(nParent, "Head", [0, 0, lastLen * 0.96]);
  head.rotation.set(0.14, 0, 0);
  rock(head, skin, [0, 0.02, 0.05], [0.095, 0.082, 0.12], [0, 0, 0], true);
  rod(head, skin, [0, 0.015, 0.08], [0, -0.01, 0.34], 0.075, 0.042, 7);
  for (const side of SIDES) {
    rock(head, 0x101c26, [side * 0.075, 0.04, 0.1], [0.022, 0.024, 0.024], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.084, 0.042, 0.11], [0.016, 0.018, 0.016], [0, 0, 0], true);
    // Interlocking needle-like marine fangs!
    for (let t = 0; t < 5; t++) {
      rod(
        head,
        tooth,
        [side * (0.044 - t * 0.004), -0.025, 0.14 + t * 0.042],
        [side * (0.048 - t * 0.004), -0.072, 0.148 + t * 0.042],
        0.008,
        0.002,
        4,
      );
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.04, 0.06]);
  rod(jaw, belly, [0, -0.01, 0.02], [0, -0.018, 0.27], 0.06, 0.032, 6);
  // Contact node at snapping jaws tip!
  joint(head, "Contact", [0, -0.02, 0.36]);

  // Tapered aquatic tail (3 segments)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(
      tParent,
      `Tail${i}`,
      i === 0 ? [0, 0.02, -0.58] : [0, 0, -0.28],
    );
    rod(seg, skin, [0, 0, 0], [0, 0, -0.3], 0.16 - i * 0.045, 0.115 - i * 0.045, 7);
    tail.push(seg);
    tParent = seg;
  }

  finish();
  optimizeGeometry(root);

  return {
    id: "elasmosaurus",
    family: "plesiosaur",
    root,
    body,
    neckSegments,
    head,
    jaw,
    tail,
    legs: [],
    flippers,
    bodyY,
    collapseY: 0.24,
    collapseRoll: 0.28,
  };
}

export function buildLote02Creature(id: string): Lote02Rig {
  if (id in FELINE_SPECS) return buildFeline(id);
  if (id === "deinonychus" || id === "megaraptor") return buildRaptor(id);
  if (id === "elasmosaurus") return buildElasmosaurus();
  throw new Error(`Unknown Lote 02 creature id: ${id}`);
}

async function main() {
  const manifest = [];
  for (const token of BESTIARIO_LOTE02_TOKENS) {
    const rig = buildLote02Creature(token.id);
    const clips = animateLote02(rig, token.impactCueMs!);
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
    "assets/monsters/lote02/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
