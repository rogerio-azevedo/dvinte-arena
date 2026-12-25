import { anatomy } from "../wildshape/anatomy";
import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BESTIARIO_LOTE05_TOKENS } from "../../../lib/minis/bestiario-lote05";
import { exportGlb } from "../../../scripts/tokens/export";
import { joint, type Point } from "../forja/sculpt";
import { animateLote05, type LegRig, type Lote05Rig } from "./motion";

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

function buildDireApe(): Lote05Rig {
  const brush = anatomy("dire-ape");
  const { rock, rod, lit, finish } = brush;

  const fur = 0x262124;
  const rust = 0x57332a;
  const face = 0x3b2c2a;
  const bone = 0xd6c6a3;
  const eyeCol = lit(0xff8c1f);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.78;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, fur, [0, 0.16, 0.16], [0.48, 0.42, 0.42], [-0.42, 0, 0], true);
  rock(body, rust, [0, 0.26, -0.06], [0.42, 0.28, 0.44], [-0.36, 0, 0], true);
  rock(body, fur, [0, -0.06, -0.26], [0.36, 0.32, 0.34], [0, 0, 0], true);
  // Prehistoric dire bone ridges along spine & shoulders!
  for (let i = 0; i < 4; i++) {
    rod(body, bone, [0, 0.44 - i * 0.08, 0.18 - i * 0.18], [0, 0.6 - i * 0.09, 0.02 - i * 0.18], 0.052, 0.008, 5);
  }
  for (const side of SIDES) {
    rod(body, bone, [side * 0.42, 0.34, 0.14], [side * 0.58, 0.48, 0.0], 0.048, 0.008, 5);
  }

  const neck = joint(body, "Neck0", [0, 0.38, 0.3]);
  rod(neck, fur, [0, -0.04, -0.06], [0, 0.14, 0.12], 0.26, 0.22, 8);

  const head = joint(neck, "Head", [0, 0.16, 0.14]);
  rock(head, fur, [0, 0.06, 0.02], [0.21, 0.22, 0.21], [0, 0, 0], true);
  rock(head, rust, [0, 0.24, -0.01], [0.13, 0.12, 0.16], [0, 0, 0], true);
  rock(head, face, [0, 0.09, 0.18], [0.19, 0.065, 0.11], [0, 0, 0], true);
  rock(head, face, [0, -0.03, 0.2], [0.16, 0.11, 0.14], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(head, eyeCol, [side * 0.085, 0.045, 0.22], [0.022, 0.022, 0.022], [0, 0, 0], true);
    rod(head, bone, [side * 0.12, 0.14, 0.14], [side * 0.24, 0.22, 0.02], 0.03, 0.005, 5);
    rod(head, 0xf7eed6, [side * 0.068, -0.075, 0.27], [side * 0.07, -0.17, 0.28], 0.02, 0.003, 5);
  }
  const jaw = joint(head, "Jaw", [0, -0.09, 0.09]);
  rock(jaw, face, [0, -0.03, 0.12], [0.14, 0.075, 0.13], [0, 0, 0], true);
  rock(jaw, 0xb8484c, [0, 0.005, 0.11], [0.06, 0.018, 0.08], [0, 0, 0], true);

  const legs: LegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-0.45, 0.18, 0.24] as Point, foot: [-0.48, 0, 0.36] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [0.45, 0.18, 0.24] as Point, foot: [0.48, 0, 0.36] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-0.3, -0.14, -0.3] as Point, foot: [-0.34, 0, -0.36] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [0.3, -0.14, -0.3] as Point, foot: [0.34, 0, -0.36] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);
    const r = def.rear ? 0.12 : 0.16;
    rod(upper, fur, [0, 0, 0], [0, 1, 0], r * 1.15, r * 0.96, 7);
    rod(lower, rust, [0, 0, 0], [0, 1, 0], r * 0.98, r * 0.88, 7);
    rock(foot, face, [0, 0.08, 0.03], [0.135, 0.08, 0.155], [0, 0, 0], true);
    for (let c = 0; c < 4; c++) {
      const cx = (c - 1.5) * 0.056;
      rod(foot, bone, [cx, 0.055, 0.13], [cx, 0.02, 0.26], 0.022, 0.003, 5);
    }
    if (def.name === "FR") joint(foot, "Contact", [0, 0.04, 0.27]);
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return { id: "dire-ape", family: "ape", root, body, neckSegments: [neck], head, jaw, tail: [], legs, bodyY, collapseY: 0.28, collapseRoll: 0.5 };
}

function buildMustelid(id: "dire-badger" | "dire-weasel" | "dire-wolverine"): Lote05Rig {
  const brush = anatomy(id);
  const { rock, rod, lit, finish } = brush;
  const badger = id === "dire-badger";
  const weasel = id === "dire-weasel";
  const wolv = id === "dire-wolverine";

  const fur = badger ? 0x6b6c73 : weasel ? 0x8f4c24 : 0x38251a;
  const dark = badger ? 0x1e1d24 : weasel ? 0x5c2c12 : 0x1e140e;
  const stripe = badger ? 0xedf0f5 : weasel ? 0xf2e4c9 : 0xcfa465;
  const bone = 0xd9c8a3;
  const eyeCol = lit(0xff9424);

  const sc = wolv ? 1.24 : badger ? 0.92 : 0.84;
  const bodyY = (weasel ? 0.34 : 0.38) * sc;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, bodyY, 0]);

  const bw = (weasel ? 0.14 : 0.26) * sc;
  const bh = (weasel ? 0.15 : 0.22) * sc;
  const bl = (weasel ? 0.48 : 0.44) * sc;

  rock(body, fur, [0, 0.02 * sc, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, weasel ? stripe : dark, [0, -bh * 0.42, 0.02], [bw * 0.86, bh * 0.58, bl * 0.86], [0, 0, 0], true);
  // Wolverine iconic golden lateral saddle band hugging the ellipsoid flank
  if (wolv) {
    for (const side of SIDES) {
      rod(body, stripe, [side * bw * 0.68, 0.05 * sc, bl * 0.50], [side * bw * 0.84, 0.04 * sc, 0.0], 0.042 * sc, 0.046 * sc, 6);
      rod(body, stripe, [side * bw * 0.84, 0.04 * sc, 0.0], [side * bw * 0.58, 0.03 * sc, -bl * 0.68], 0.046 * sc, 0.03 * sc, 6);
    }
  }
  for (let i = 0; i < 4; i++) {
    const z = bl * (0.45 - i * 0.28);
    rod(body, bone, [0, bh * 0.85, z], [0, bh * 0.85 + 0.11 * sc, z - 0.09 * sc], 0.036 * sc, 0.005, 5);
  }

  const neck = joint(body, "Neck0", [0, 0.04 * sc, bl * 0.78]);
  const nLen = (weasel ? 0.22 : 0.14) * sc;
  rod(neck, fur, [0, 0, -0.04], [0, 0.05 * sc, nLen], bw * 0.72, bw * 0.58, 7);

  const head = joint(neck, "Head", [0, 0.06 * sc, nLen + 0.02 * sc]);
  const hw = (weasel ? 0.11 : 0.15) * sc;
  rock(head, badger ? stripe : fur, [0, 0.02 * sc, 0.04 * sc], [hw, hw * 0.85, hw * 1.05], [0, 0, 0], true);
  rod(head, badger ? stripe : fur, [0, 0.01 * sc, 0.06 * sc], [0, -0.02 * sc, 0.24 * sc], hw * 0.68, hw * 0.36, 7);
  rock(head, 0x161212, [0, -0.015 * sc, 0.25 * sc], [hw * 0.26, hw * 0.22, 0.03 * sc], [0, 0, 0], true);

  // Iconic black eye-mask stripes on Dire Badger!
  if (badger) {
    for (const side of SIDES) {
      rod(head, dark, [side * hw * 0.45, 0.05 * sc, 0.0], [side * hw * 0.32, 0.0, 0.22 * sc], 0.045 * sc, 0.028 * sc, 6);
    }
  }

  for (const side of SIDES) {
    rock(head, eyeCol, [side * hw * 0.62, 0.04 * sc, 0.11 * sc], [0.02 * sc, 0.02 * sc, 0.02 * sc], [0, 0, 0], true);
    rock(head, dark, [side * hw * 0.72, hw * 0.76, -0.01 * sc], [0.035 * sc, 0.042 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(head, 0xf7efd8, [side * hw * 0.26, -0.03 * sc, 0.19 * sc], [side * hw * 0.26, -0.08 * sc, 0.19 * sc], 0.012 * sc, 0.002, 4);
  }
  const jaw = joint(head, "Jaw", [0, -0.04 * sc, 0.06 * sc]);
  rod(jaw, dark, [0, -0.01 * sc, 0], [0, -0.02 * sc, 0.16 * sc], hw * 0.48, hw * 0.28, 6);

  if (weasel) {
    joint(head, "Contact", [0, -0.01 * sc, 0.27 * sc]);
  }

  // Tail (long sleek black-tipped tail on weasel, bushy tail on wolverine, short stub on badger)
  const tail: T.Group[] = [];
  const tCount = weasel ? 3 : 2;
  const tSegLen = (weasel ? 0.22 : wolv ? 0.18 : 0.1) * sc;
  let tParent: T.Group = body;
  for (let i = 0; i < tCount; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.02 * sc, -bl * 0.92] : [0, -0.015 * sc, -tSegLen * 0.88]);
    const tCol = i === tCount - 1 ? dark : wolv ? stripe : fur;
    rod(seg, tCol, [0, 0, 0], [0, -0.02 * sc, -tSegLen], (0.06 - i * 0.01) * sc, (0.048 - i * 0.012) * sc, 6);
    tail.push(seg);
    tParent = seg;
  }

  const legR = (weasel ? 0.045 : 0.072) * sc;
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
    rod(upper, fur, [0, 0, 0], [0, 1, 0], legR * 1.25, legR * 0.96, 6);
    rod(lower, dark, [0, 0, 0], [0, 1, 0], legR * 0.94, legR * 0.82, 6);
    const pw = (weasel ? 0.055 : 0.095) * sc;
    rock(foot, dark, [0, 0.036 * sc, 0.02 * sc], [pw, 0.036 * sc, pw * 1.2], [0, 0, 0], true);
    const clawLen = (weasel ? 0.035 : 0.11) * sc;
    for (let c = 0; c < 4; c++) {
      const cx = (c - 1.5) * pw * 0.44;
      rod(foot, bone, [cx, 0.028 * sc, pw * 0.9], [cx, 0.01 * sc, pw * 0.9 + clawLen], 0.014 * sc, 0.002, 4);
    }
    if (!weasel && def.name === "FR") {
      joint(foot, "Contact", [0, 0.02 * sc, pw * 0.9 + clawLen]);
    }
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return { id, family: "mustelid", root, body, neckSegments: [neck], head, jaw, tail, legs, bodyY, collapseY: 0.16 * sc, collapseRoll: 0.42 };
}

function buildDireBoar(): Lote05Rig {
  const brush = anatomy("dire-boar");
  const { rock, rod, lit, finish } = brush;

  const coat = 0x3b2c25;
  const bristle = 0x1c1514;
  const bone = 0xd6c6a3;
  const tusk = 0xf7eed4;
  const eyeCol = lit(0xff7b1f);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.62;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, coat, [0, 0.04, 0.02], [0.38, 0.36, 0.58], [0, 0, 0], true);
  rock(body, coat, [0, 0.1, 0.3], [0.42, 0.4, 0.34], [0, 0, 0], true);
  // Towering spiky razorback crest + shoulder bone spurs!
  for (let i = 0; i < 7; i++) {
    rod(body, i % 2 === 0 ? bristle : bone, [0, 0.38, 0.42 - i * 0.14], [0, 0.58 - i * 0.02, 0.34 - i * 0.14], 0.054, 0.008, 5);
  }
  for (const side of SIDES) {
    rod(body, bone, [side * 0.36, 0.24, 0.28], [side * 0.52, 0.38, 0.16], 0.046, 0.008, 5);
  }

  const neck = joint(body, "Neck0", [0, 0.08, 0.48]);
  const head = joint(neck, "Head", [0, 0.04, 0.08]);
  rock(head, coat, [0, 0.06, 0.08], [0.24, 0.24, 0.24], [0, 0, 0], true);
  rod(head, 0x5c3e32, [0, 0.02, 0.16], [0, -0.06, 0.48], 0.17, 0.11, 7);
  rock(head, 0x7a5444, [0, -0.065, 0.5], [0.1, 0.08, 0.04], [0, 0, 0], true);
  // ENORMOUS double-curved razor tusks!
  for (const side of SIDES) {
    rod(head, tusk, [side * 0.11, -0.08, 0.34], [side * 0.24, 0.06, 0.48], 0.042, 0.022, 6);
    rod(head, tusk, [side * 0.24, 0.06, 0.48], [side * 0.2, 0.26, 0.54], 0.022, 0.004, 6);
    rod(head, tusk, [side * 0.1, -0.04, 0.26], [side * 0.18, 0.1, 0.32], 0.028, 0.004, 5);
    rock(head, eyeCol, [side * 0.175, 0.1, 0.2], [0.028, 0.028, 0.028], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.1, 0.12]);
  rock(jaw, bristle, [0, -0.03, 0.14], [0.1, 0.05, 0.16], [0, 0, 0], true);
  joint(head, "Contact", [0, 0.14, 0.55]);

  const tail0 = joint(body, "Tail0", [0, 0.08, -0.52]);
  rod(tail0, bristle, [0, 0, 0], [0, -0.16, -0.14], 0.032, 0.012, 5);

  const legs: LegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-0.28, -0.16, 0.34] as Point, foot: [-0.29, 0, 0.36] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [0.28, -0.16, 0.34] as Point, foot: [0.29, 0, 0.36] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-0.26, -0.14, -0.36] as Point, foot: [-0.28, 0, -0.38] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [0.26, -0.14, -0.36] as Point, foot: [0.28, 0, -0.38] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Hoof${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], 0.11, 0.075, 7);
    rod(lower, bristle, [0, 0, 0], [0, 1, 0], 0.072, 0.06, 7);
    rod(foot, 0x1a1514, [0, 0, 0], [0, 0.08, -0.01], 0.078, 0.062, 7);
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return { id: "dire-boar", family: "boar", root, body, neckSegments: [neck], head, jaw, tail: [tail0], legs, bodyY, collapseY: 0.28, collapseRoll: 0.45 };
}

function buildCanid(id: "dog-riding" | "hyena"): Lote05Rig {
  const hyena = id === "hyena";
  const brush = anatomy(id);
  const { rock, box, rod, finish } = brush;

  const coat = hyena ? 0xc29e67 : 0x996b42;
  const dark = hyena ? 0x2b221c : 0x3b281c;
  const belly = hyena ? 0xdcc495 : 0xc2986d;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.48;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Hyena has distinctive sloping spine (tall shoulders, lower hindquarters!); Riding Dog has level athletic back + mini saddle!
  rock(body, coat, [0, hyena ? 0.02 : 0.01, 0], [0.18, 0.19, 0.38], [hyena ? -0.18 : 0, 0, 0], true);
  rock(body, belly, [0, -0.06, 0.02], [0.15, 0.13, 0.32], [0, 0, 0], true);
  rock(body, coat, [0, hyena ? 0.09 : 0.03, 0.22], [0.2, 0.21, 0.2], [0, 0, 0], true);

  if (hyena) {
    // Shaggy dark hyena neck/shoulder mane + flush dark flank spots!
    for (let i = 0; i < 6; i++) {
      rod(body, dark, [0, 0.2 - i * 0.02, 0.28 - i * 0.09], [0, 0.29 - i * 0.02, 0.22 - i * 0.09], 0.032, 0.008, 5);
    }
    for (let i = 0; i < 4; i++) {
      for (const side of SIDES) {
        rock(body, dark, [side * 0.175, 0.02 - i * 0.015, 0.06 - i * 0.11], [0.012, 0.028, 0.032], [0, 0, 0], true);
      }
    }
  } else {
    // Riding Dog: sturdy leather collar & small halfling/gnome riding saddle + brass buckle!
    box(body, 0x5c321c, [0, 0.18, 0.0], [0.38, 0.08, 0.24], [0, 0, 0], 0.025);
    box(body, 0x2c4e6b, [0, 0.12, 0.0], [0.4, 0.08, 0.28], [0, 0, 0], 0.02);
    box(body, 0x3b2115, [0, -0.01, 0.02], [0.39, 0.38, 0.05], [0, 0, 0], 0.012);
    rod(body, 0x7c2222, [0, 0.04, 0.29], [0, 0.14, 0.32], 0.17, 0.15, 7); // red war-collar
  }

  const neck = joint(body, "Neck0", [0, hyena ? 0.14 : 0.1, 0.3]);
  rod(neck, coat, [0, -0.02, -0.04], [0, 0.18, 0.14], 0.13, 0.1, 7);

  const head = joint(neck, "Head", [0, 0.19, 0.15]);
  rock(head, coat, [0, 0.02, 0.04], [0.12, 0.115, 0.13], [0, 0, 0], true);
  rod(head, dark, [0, 0.01, 0.08], [0, -0.03, 0.26], 0.09, 0.058, 7);
  rock(head, 0x161212, [0, -0.02, 0.27], [0.04, 0.032, 0.03], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(head, 0x1a120e, [side * 0.085, 0.045, 0.11], [0.022, 0.022, 0.022], [0, 0, 0], true);
    rock(head, 0xffffff, [side * 0.094, 0.052, 0.122], [0.006, 0.006, 0.006], [0, 0, 0], true);
    if (hyena) {
      // Hyena large rounded upright ears
      rock(head, dark, [side * 0.085, 0.125, -0.01], [0.042, 0.058, 0.024], [0, 0, -side * 0.2], true);
    } else {
      // Mastiff folded/alert ears
      rod(head, dark, [side * 0.09, 0.11, 0.0], [side * 0.13, 0.01, 0.04], 0.04, 0.028, 5);
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.05, 0.08]);
  rod(jaw, dark, [0, -0.015, 0], [0, -0.03, 0.17], 0.062, 0.042, 6);
  rock(jaw, 0xc2555a, [0, 0.004, 0.09], [0.032, 0.012, 0.06], [0, 0, 0], true);
  joint(head, "Contact", [0, -0.02, 0.29]);

  const tail0 = joint(body, "Tail0", [0, hyena ? 0.02 : 0.08, -0.35]);
  rod(tail0, dark, [0, 0, 0], [0, hyena ? -0.14 : 0.1, -0.22], 0.042, 0.022, 6);

  const legs: LegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-0.14, -0.06, 0.24] as Point, foot: [-0.14, 0, 0.26] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [0.14, -0.06, 0.24] as Point, foot: [0.14, 0, 0.26] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-0.13, hyena ? -0.1 : -0.06, -0.26] as Point, foot: [-0.14, 0, -0.28] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [0.13, hyena ? -0.1 : -0.06, -0.26] as Point, foot: [0.14, 0, -0.28] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], 0.068, 0.048, 7);
    rod(lower, dark, [0, 0, 0], [0, 1, 0], 0.046, 0.038, 7);
    rock(foot, dark, [0, 0.032, 0.02], [0.056, 0.032, 0.072], [0, 0, 0], true);
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return { id, family: "canid", root, body, neckSegments: [neck], head, jaw, tail: [tail0], legs, bodyY, collapseY: 0.18, collapseRoll: 0.46 };
}

function buildElephant(): Lote05Rig {
  const brush = anatomy("elephant");
  const { rock, rod, plate, finish } = brush;

  const skin = 0x71757c;
  const dark = 0x52565e;
  const earInner = 0x8a7d7b;
  const tusk = 0xf5ecd2;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 1.04;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Huge domed pachyderm barrel torso
  rock(body, skin, [0, 0.08, 0], [0.56, 0.54, 0.78], [0, 0, 0], true);
  rock(body, skin, [0, 0.24, 0.34], [0.52, 0.46, 0.44], [0, 0, 0], true);
  rock(body, dark, [0, -0.16, 0], [0.48, 0.34, 0.66], [0, 0, 0], true);

  const neck = joint(body, "Neck0", [0, 0.2, 0.6]);
  const head = joint(neck, "Head", [0, 0.08, 0.16]);
  // High domed elephant cranium
  rock(head, skin, [0, 0.16, 0.08], [0.36, 0.4, 0.34], [0, 0, 0], true);
  rock(head, skin, [0, 0.4, 0.04], [0.28, 0.22, 0.24], [0, 0, 0], true);

  // HUGE FANNING ELEPHANT EARS!
  const ears: T.Group[] = [];
  for (const side of SIDES) {
    const ear = joint(head, side < 0 ? "EarR" : "EarL", [side * 0.32, 0.18, -0.02]);
    ear.rotation.set(0, -side * 0.36, 0);
    plate(
      ear,
      skin,
      [0, 0, 0],
      [
        [0, 0.24],
        [side * 0.38, 0.3],
        [side * 0.52, 0.04],
        [side * 0.38, -0.34],
        [side * 0.12, -0.44],
        [0, -0.22],
      ],
      0.04,
    );
    plate(
      ear,
      earInner,
      [side * 0.06, -0.02, 0.024],
      [
        [0, 0.16],
        [side * 0.28, 0.18],
        [side * 0.36, -0.04],
        [side * 0.24, -0.26],
        [0, -0.14],
      ],
      0.02,
    );
    ears.push(ear);
  }

  // Eyes & HUGE SWEEPING IVORY TUSKS!
  for (const side of SIDES) {
    rock(head, 0x1a1614, [side * 0.28, 0.12, 0.28], [0.038, 0.038, 0.038], [0, 0, 0], true);
    rock(head, 0xffffff, [side * 0.305, 0.135, 0.295], [0.012, 0.012, 0.012], [0, 0, 0], true);
    rod(head, tusk, [side * 0.18, -0.08, 0.22], [side * 0.26, -0.14, 0.62], 0.072, 0.046, 7);
    rod(head, tusk, [side * 0.26, -0.14, 0.62], [side * 0.24, 0.06, 0.96], 0.046, 0.008, 7);
  }
  const jaw = joint(head, "Jaw", [0, -0.16, 0.12]);
  rock(jaw, dark, [0, -0.04, 0.08], [0.16, 0.08, 0.16], [0, 0, 0], true);
  joint(head, "Contact", [0, -0.02, 0.98]);

  // 3-Segment Articulated Elephant Trunk!
  const trunk: T.Group[] = [];
  let trParent: T.Group = head;
  for (let i = 0; i < 3; i++) {
    const seg = joint(trParent, `Trunk${i}`, i === 0 ? [0, -0.04, 0.34] : [0, -0.34, 0.06]);
    seg.rotation.set(i === 0 ? 0.18 : i === 2 ? -0.36 : 0.06, 0, 0);
    rod(seg, skin, [0, 0, 0], [0, -0.36, 0.06], 0.135 - i * 0.03, 0.105 - i * 0.028, 7);
    trunk.push(seg);
    trParent = seg;
  }

  // Slender tufted elephant tail
  const tail0 = joint(body, "Tail0", [0, 0.04, -0.72]);
  rod(tail0, dark, [0, 0, 0], [0, -0.48, -0.08], 0.044, 0.024, 5);
  rock(tail0, 0x2b282b, [0, -0.52, -0.09], [0.056, 0.09, 0.056], [0, 0, 0], true);

  // 4 Thick Columnar Elephant Pillar Legs!
  const legs: LegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-0.42, -0.18, 0.44] as Point, foot: [-0.42, 0, 0.46] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [0.42, -0.18, 0.44] as Point, foot: [0.42, 0, 0.46] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-0.42, -0.18, -0.46] as Point, foot: [-0.42, 0, -0.48] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [0.42, -0.18, -0.46] as Point, foot: [0.42, 0, -0.48] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, skin, [0, 0, 0], [0, 1, 0], 0.21, 0.18, 8);
    rod(lower, dark, [0, 0, 0], [0, 1, 0], 0.18, 0.175, 8);
    rod(foot, dark, [0, 0, 0], [0, 0.11, 0], 0.195, 0.18, 8);
    for (const nx of [-0.09, 0, 0.09]) {
      rock(foot, tusk, [nx, 0.04, 0.18], [0.04, 0.04, 0.036], [0, 0, 0], true);
    }
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return { id: "elephant", family: "elephant", root, body, neckSegments: [neck], head, jaw, trunk, ears, tail: [tail0], legs, bodyY, collapseY: 0.42, collapseRoll: 0.48 };
}

function buildMonitorLizard(): Lote05Rig {
  const brush = anatomy("monitor-lizard");
  const { rock, rod, finish } = brush;

  const skin = 0x525d49;
  const dark = 0x333b2e;
  const belly = 0xa3a37e;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.26;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, skin, [0, 0.02, 0], [0.22, 0.15, 0.44], [0, 0, 0], true);
  rock(body, belly, [0, -0.05, 0], [0.18, 0.09, 0.38], [0, 0, 0], true);
  for (let i = 0; i < 4; i++) {
    rock(body, dark, [0, 0.13, 0.24 - i * 0.16], [0.18, 0.045, 0.06], [0, 0, 0], true);
  }

  const neck = joint(body, "Neck0", [0, 0.05, 0.36]);
  rod(neck, skin, [0, -0.01, -0.04], [0, 0.06, 0.22], 0.125, 0.095, 7);

  const head = joint(neck, "Head", [0, 0.07, 0.22]);
  rock(head, skin, [0, 0.02, 0.06], [0.11, 0.08, 0.14], [0, 0, 0], true);
  rod(head, skin, [0, 0.01, 0.1], [0, -0.015, 0.3], 0.088, 0.048, 7);
  for (const side of SIDES) {
    rock(head, 0x181410, [side * 0.082, 0.04, 0.12], [0.02, 0.02, 0.02], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.03, 0.06]);
  rod(jaw, belly, [0, -0.01, 0], [0, -0.02, 0.22], 0.07, 0.036, 6);
  // Forked pink Komodo tongue!
  rod(jaw, 0xd44656, [0, 0.005, 0.18], [0, 0.005, 0.34], 0.01, 0.006, 4);
  for (const side of SIDES) {
    rod(jaw, 0xd44656, [0, 0.005, 0.33], [side * 0.028, 0.005, 0.4], 0.006, 0.002, 4);
  }
  joint(head, "Contact", [0, -0.01, 0.34]);

  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.01, -0.4] : [0, 0, -0.24]);
    rod(seg, i % 2 === 0 ? skin : dark, [0, 0, 0], [0, 0, -0.26], 0.13 - i * 0.028, 0.1 - i * 0.025, 6);
    tail.push(seg);
    tParent = seg;
  }

  const legs: LegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-0.19, -0.04, 0.26] as Point, foot: [-0.28, 0, 0.3] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [0.19, -0.04, 0.26] as Point, foot: [0.28, 0, 0.3] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-0.19, -0.04, -0.26] as Point, foot: [-0.28, 0, -0.3] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [0.19, -0.04, -0.26] as Point, foot: [0.28, 0, -0.3] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);
    rod(upper, skin, [0, 0, 0], [0, 1, 0], 0.062, 0.048, 6);
    rod(lower, dark, [0, 0, 0], [0, 1, 0], 0.045, 0.038, 6);
    rock(foot, dark, [0, 0.028, 0.02], [0.062, 0.028, 0.075], [0, 0, 0], true);
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return { id: "lizard-monitor", family: "lizard", root, body, neckSegments: [neck], head, jaw, tail, legs, bodyY, collapseY: 0.14, collapseRoll: 0.06 };
}

function buildMantaRay(): Lote05Rig {
  const brush = anatomy("manta-ray");
  const { rock, rod, plate, finish } = brush;

  const back = 0x1e2c42;
  const shoulderMark = 0x5c728a;
  const belly = 0xe8eff5;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.28;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Flat central diamond disc
  rock(body, back, [0, 0.04, 0], [0.36, 0.13, 0.56], [0, 0, 0], true);
  rock(body, belly, [0, -0.03, 0], [0.34, 0.09, 0.52], [0, 0, 0], true);
  for (const side of SIDES) {
    rock(body, shoulderMark, [side * 0.22, 0.11, 0.12], [0.14, 0.03, 0.18], [0, 0, 0], true);
  }

  // 2 Sweeping Articulated Diamond Manta Wings (inner + outer flexing tips!)
  const wings: { side: -1 | 1; inner: T.Group; outer: T.Group }[] = [];
  for (const side of SIDES) {
    const inner = joint(body, side < 0 ? "WingInnerR" : "WingInnerL", [side * 0.28, 0.01, 0.04]);
    plate(
      inner,
      back,
      [0, 0.02, 0],
      [
        [0, 0.42],
        [side * 0.58, 0.14],
        [side * 0.54, -0.26],
        [0, -0.44],
      ],
      0.045,
      [PI / 2, 0, 0],
    );
    plate(
      inner,
      belly,
      [0, -0.015, 0],
      [
        [0, 0.38],
        [side * 0.54, 0.12],
        [side * 0.5, -0.22],
        [0, -0.4],
      ],
      0.028,
      [PI / 2, 0, 0],
    );

    const outer = joint(inner, side < 0 ? "WingOuterR" : "WingOuterL", [side * 0.54, 0, -0.04]);
    plate(
      outer,
      back,
      [0, 0.015, 0],
      [
        [0, 0.18],
        [side * 0.56, -0.06],
        [side * 0.46, -0.22],
        [0, -0.22],
      ],
      0.032,
      [PI / 2, 0, 0],
    );
    wings.push({ side, inner, outer });
  }

  // Forward Cephalic Horn-Lobes framing wide filter mouth!
  const neck = joint(body, "Neck0", [0, 0.01, 0.44]);
  const head = joint(neck, "Head", [0, 0, 0]);
  const jaw = joint(head, "Jaw", [0, -0.04, 0.04]);
  rock(jaw, belly, [0, -0.01, 0.06], [0.22, 0.03, 0.08], [0, 0, 0], true);
  for (const side of SIDES) {
    rod(head, back, [side * 0.22, 0.0, 0.02], [side * 0.19, -0.02, 0.34], 0.062, 0.024, 6);
    rock(head, 0x0e131a, [side * 0.28, 0.03, 0.06], [0.026, 0.026, 0.026], [0, 0, 0], true);
  }
  joint(head, "Contact", [0, 0, 0.36]);

  // Long slender whip tail (3 segments)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.01, -0.5] : [0, 0, -0.32]);
    rod(seg, back, [0, 0, 0], [0, 0, -0.34], 0.042 - i * 0.012, 0.028 - i * 0.008, 5);
    tail.push(seg);
    tParent = seg;
  }

  finish();
  optimizeGeometry(root);
  return { id: "manta-ray", family: "manta", root, body, neckSegments: [neck], head, jaw, tail, legs: [], wings, bodyY, collapseY: 0.08, collapseRoll: PI };
}

export function buildLote05Creature(id: string): Lote05Rig {
  switch (id) {
    case "dire-ape":
      return buildDireApe();
    case "dire-badger":
    case "dire-weasel":
    case "dire-wolverine":
      return buildMustelid(id);
    case "dire-boar":
      return buildDireBoar();
    case "dog-riding":
    case "hyena":
      return buildCanid(id);
    case "elephant":
      return buildElephant();
    case "lizard-monitor":
      return buildMonitorLizard();
    case "manta-ray":
      return buildMantaRay();
    default:
      throw new Error(`Unknown Lote 05 creature id: ${id}`);
  }
}

async function main() {
  const manifest = [];
  for (const token of BESTIARIO_LOTE05_TOKENS) {
    const rig = buildLote05Creature(token.id);
    const clips = animateLote05(rig, token.impactCueMs!);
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
    "assets/monsters/lote05/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
