import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sculpt, joint, type Point } from "../forja/sculpt";
import type { Lote02Rig, QuadLegRig } from "./motion";
const SIDES = [-1, 1] as const;
interface FelineSpec {
  coat: number;
  shade: number;
  belly: number;
  muzzle: number;
  nose: number;
  marking?: number;
  pattern:
    | "spots"
    | "rosettes"
    | "mane"
    | "stripes"
    | "dire-mane"
    | "saber-stripes"
    | "royal-stripes";
  maneColor?: number;
  maneAccent?: number;
  eye: number;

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

export const FELINE_SPECS: Record<string, FelineSpec> = {
  cheetah: {
    coat: 0xdca74c,
    shade: 0xb07c2e,
    belly: 0xf2e4c2,
    muzzle: 0xebd7b0,
    nose: 0x1d1715,
    marking: 0x261d17,
    pattern: "spots",
    eye: 0xffb51c,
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
    eye: 0x99ed63,
    bodyY: 0.52,
    chestW: 0.195,
    barrelH: 0.2,
    barrelL: 0.45,
    legR: 0.054,
    pawScale: 0.88,
    fangLen: 0.046,
  },
  lion: {
    coat: 0xeaa13b,
    shade: 0xa17230,
    belly: 0xe8d09e,
    muzzle: 0xe5cca0,
    nose: 0x2e1c1a,
    pattern: "mane",
    maneColor: 0xa13c18,
    maneAccent: 0x592127,
    eye: 0xffbf29,
    bodyY: 0.66,
    chestW: 0.26,
    barrelH: 0.265,
    barrelL: 0.56,
    legR: 0.072,
    pawScale: 1.05,
    fangLen: 0.062,
    tailTuft: 0x592127,
  },
  tiger: {
    coat: 0xf67722,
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
  "weretiger-tiger-form": {
    coat: 0xda8224,
    shade: 0x953d1f,
    belly: 0xffdeb1,
    muzzle: 0xffe1b5,
    nose: 0x5b2932,
    marking: 0x2f162c,
    pattern: "stripes",
    eye: 0x95ff68,
    bodyY: 0.68,
    chestW: 0.295,
    barrelH: 0.274,
    barrelL: 0.55,
    legR: 0.082,
    pawScale: 1.17,
    fangLen: 0.081,
  },
  "dire-lion": {
    coat: 0xb88644,
    shade: 0x825926,
    belly: 0xd9be8c,
    muzzle: 0xd4b685,
    nose: 0x241715,
    pattern: "dire-mane",
    maneColor: 0x442235,
    maneAccent: 0x7b3020,
    eye: 0xff9d29,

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
    coat: 0xb94019,
    shade: 0x8a320f,
    belly: 0xe8ddd0,
    muzzle: 0xe6d9c8,
    nose: 0x873e3e,
    marking: 0x191518,
    pattern: "saber-stripes",
    eye: 0xff8c1f,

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
    eye: 0x54ffff,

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

// A faceted sleeve from haunches to shoulders. Stripes are part of the
// surface, so the tapered ends cannot float above the coat in profile.
function coatMesh(body: T.Group, s: FelineSpec) {
  const xyz: number[] = [],
    rgb: number[] = [];
  const tri = (a: Point, b: Point, c: Point, color: number) => {
    xyz.push(...a, ...b, ...c);
    const tint = new T.Color(color);
    for (let i = 0; i < 3; i++) rgb.push(tint.r, tint.g, tint.b);
  };
  const lean = s.pattern === "spots";
  const point = (u: number, v: number, h = 0): Point => {
    const hip = Math.exp(-((u + 0.62) ** 2) / 0.065);
    const chest = Math.exp(-((u - 0.51) ** 2) / 0.24);
    const cap = Math.sqrt(Math.max(0, 1 - u ** 6));
    const w = s.chestW * (0.74 + 0.22 * hip + 0.32 * chest);
    const depth = s.barrelH * (0.68 + 0.23 * hip + 0.39 * chest);
    const tuck = (lean ? 0.09 : 0.055) * (1 - chest);
    return [
      (w * cap + h) * Math.sin(v),
      tuck + 0.018 + (depth * cap + h) * Math.cos(v),
      s.barrelL * u,
    ];
  };
  const stripes = s.pattern.includes("stripes");
  const steps = 18;
  for (let i = 0; i < steps; i++) {
    const v = (i * 2 * Math.PI) / steps,
      next = ((i + 1) * 2 * Math.PI) / steps;
    const shade = Math.cos((v + next) / 2) < -0.68 ? s.belly : s.coat;
    for (let j = 0; j < 9; j++) {
      const u = (j * 2) / 9 - 1;
      function row(a: number) {
        const f = Math.abs(Math.sin(a * 0.5));
        const end = j % 2 ? 0.92 : 0.72;
        const mid =
          u +
          0.118 +
          0.029 * Math.sin(a * 2 + j) +
          0.046 * Math.sin(a + j * 0.55);
        const span = Math.max(0, 1 - (f / end) ** 3) * (j % 2 ? 0.047 : 0.032);
        return [
          point(u, a),
          point(mid - span, a),
          point(mid + span, a),
          point(u + 2 / 9, a),
        ];
      }
      const p = row(v),
        q = row(next);
      for (let k = 0; k < 3; k++) {
        const color = stripes && k === 1 ? s.marking! : shade;
        tri(p[k], q[k], q[k + 1], color);
        tri(p[k], q[k + 1], p[k + 1], color);
      }
    }
  }
  // Broken dark rings for leopards, smaller solid dots for cheetahs.
  if (lean || s.pattern === "rosettes") {
    for (const side of SIDES)
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 8; j++) {
          const u =
            -0.784 + j * 0.209 + 0.095 * (i % 2) + 0.023 * Math.cos(j * 7 + i);
          const v = side * (0.15 + 0.436 * i + 0.064 * Math.sin(j * 4 + i));
          const r = (lean ? 0.046 : 0.076) * (1 + 0.13 * Math.sin(j * 2 + i));
          const spot = (a: number, f: number) =>
            point(
              u + r * f * Math.cos(a),
              v + 2.17 * r * f * Math.sin(a),
              0.009,
            );
          for (let n = 0; n < 7; n++) {
            const a = (n * 2 * Math.PI) / 7,
              b = ((n + 1) * 2 * Math.PI) / 7;
            if (lean) tri(spot(a, 1), spot(b, 1), spot(a, 0), s.marking!);
            else if (n !== (i + j) % 7) {
              tri(spot(a, 1), spot(b, 1), spot(a, 0.51), s.marking!);
              tri(spot(a, 0.51), spot(b, 1), spot(b, 0.51), s.marking!);
            }
          }
        }
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geom.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  body.add(
    new T.Mesh(
      geom,
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        flatShading: true,
        roughness: 0.95,
      }),
    ),
  );
}

export function buildFeline(id: string): Lote02Rig {
  const s = FELINE_SPECS[id];
  if (!s) throw Error("Unknown feline " + id);
  const { rod, rock, lit, finish } = sculpt();
  const oval = (
    n: T.Group,
    c: number,
    p: Point,
    r: Point,
    rot: Point = [0, 0, 0],
  ) => rock(n, c, p, r, rot, true);
  const {
    coat,
    shade,
    belly,
    muzzle,
    bodyY,
    chestW: w,
    barrelL: l,
    barrelH: h,
  } = s;
  const ink = 0x201622,
    bone = 0xfff1cf,
    cream = 0xffe9c2;
  const lion = !!s.tailTuft,
    royal = id === "legendary-tiger",
    were = id === "weretiger-tiger-form";
  const fast = id === "cheetah",
    spotted = fast || id === "leopard",
    dire = !!s.direRidges;
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, bodyY, 0]);
  const neck = joint(body, "Neck", [0, h * 0.44, l * 0.636]);
  const head = joint(neck, "Head", [
    0,
    fast ? 0.135 : lion ? 0.212 : 0.158,
    spotted ? 0.175 : 0.216,
  ]);
  head.scale.setScalar(fast ? 0.72 : spotted ? 0.846 : dire ? 1.16 : 1.035);
  const jaw = joint(head, "Jaw", [0, -0.064, 0.084]);
  const legs: QuadLegRig[] = [],
    tail: T.Group[] = [];
  coatMesh(body, s);
  oval(
    neck,
    coat,
    [0, 0.034, 0.022],
    [w * 0.96, h * 0.98, w * 1.05],
    [0.58, 0, 0],
  );
  oval(
    neck,
    belly,
    [0, -0.032, 0.104],
    [w * 0.72, h * 0.91, w * 0.69],
    [0.47, 0, 0],
  );
  if (lion || royal) {
    const mane = joint(neck, "Mane");
    const base = s.maneColor!,
      low = s.maneAccent!;
    const radius = royal ? 0.3 : dire ? 0.438 : 0.386;
    oval(mane, low, [0, 0.077, 0.05], [radius, radius * 1.12, radius * 0.81]);
    // Two overlapping rows of swept locks frame the face and throat.
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        x = Math.sin(a),
        y = Math.cos(a);
      const d = radius * (i % 2 ? 1.18 : 1.32);
      const col = i % 3 === 0 ? low : base;
      rod(
        mane,
        col,
        [x * radius * 0.68, 0.09 + y * radius * 0.64, 0.113],
        [x * d, 0.05 + y * d, -0.053],
        radius * 0.385,
        0.008,
        5,
      );
      rod(
        mane,
        i % 2 ? base : royal ? 0xffdb76 : dire ? 0x68282a : 0xc75721,
        [x * 0.198, 0.139 + y * 0.216, 0.197],
        [x * radius * 0.94, 0.08 + y * radius - 0.044, 0.121],
        0.101,
        0.004,
        5,
      );
    }
    for (const x of [-1, 0, 1])
      rod(
        mane,
        x ? base : low,
        [x * 0.101, -0.04, 0.199],
        [x * 0.161, -radius * (x ? 0.76 : 1.03), 0.141],
        0.118,
        0.002,
        5,
      );
  }
  if (dire) {
    for (let i = 0; i < 6; i++) {
      const z = 0.212 - i * 0.123,
        y = h + 0.027 - i * 0.012;
      const color = royal ? 0xf2b535 : lion ? 0xe7bd8a : 0xffe0b1;
      rod(
        body,
        s.marking ?? s.maneColor!,
        [0, y - 0.102, z],
        [0, y + 0.08, z - 0.127],
        0.102,
        0.048,
        5,
      );
      rod(
        body,
        color,
        [0, y + 0.018, z - 0.088],
        [0, y + 0.201 - i * 0.021, z - 0.205],
        0.064,
        0.002,
        5,
      );
    }
  }
  if (were) {
    for (let i = -1; i <= 1; i++)
      rod(
        neck,
        ink,
        [i * 0.078, 0.153, -0.04],
        [i * 0.128, 0.332, -0.252],
        0.084,
        0.002,
        5,
      );
  }
  // Broad bridge, split whisker pads and articulated chin.
  oval(head, coat, [0, 0.022, 0], [0.224, 0.207, 0.194]);
  oval(head, coat, [0, 0.042, 0.091], [0.203, 0.147, 0.126]);
  oval(head, ink, [0, -0.079, 0.166], [0.132, 0.044, 0.115]);
  oval(jaw, muzzle, [0, -0.052, 0.082], [0.122, 0.061, 0.117]);
  oval(jaw, ink, [0, -0.023, 0.084], [0.116, 0.032, 0.116]);
  oval(jaw, 0xc45e65, [0, -0.005, 0.105], [0.076, 0.016, 0.078]);
  oval(head, coat, [0, 0.012, 0.183], [0.069, 0.091, 0.089], [0.27, 0, 0]);
  rock(head, ink, [0, -0.018, 0.284], [0.072, 0.047, 0.04]);
  rock(head, s.nose, [0, -0.007, 0.293], [0.057, 0.027, 0.036]);
  rod(head, ink, [0, -0.024, 0.291], [0, -0.081, 0.278], 0.008, 0.006, 5);
  if (spotted) joint(head, "Contact", [0, -0.071, 0.307]);
  for (const side of SIDES) {
    const x = side;
    oval(head, muzzle, [x * 0.07, -0.047, 0.209], [0.082, 0.066, 0.083]);
    for (let i = 0; i < 3; i++)
      rock(
        head,
        shade,
        [x * (0.062 + 0.027 * i), -0.041 - 0.019 * (i % 2), 0.291 - i * 0.008],
        [0.006, 0.006, 0.006],
      );
    oval(head, belly, [x * 0.146, -0.029, 0.097], [0.085, 0.095, 0.088]);
    if (!lion && !fast)
      for (let i = 0; i < 3; i++) {
        rod(
          head,
          i === 0 ? coat : belly,
          [x * 0.148, 0.032 - i * 0.051, 0.073],
          [
            x * (were ? 0.302 : 0.273) - x * i * 0.006,
            0.021 - i * 0.086,
            -0.028,
          ],
          0.079,
          0.002,
          5,
        );
      }
    const ear = joint(head, side === 1 ? "EarL" : "EarR", [
      x * 0.161,
      0.158,
      -0.035,
    ]);
    oval(
      ear,
      ink,
      [0, 0.013, 0],
      [0.079, 0.093, 0.046],
      [0, x * 0.39, -x * 0.61],
    );
    oval(
      ear,
      coat,
      [0, 0.014, 0.014],
      [0.069, 0.081, 0.045],
      [0, x * 0.39, -x * 0.61],
    );
    oval(
      ear,
      0x623339,
      [0, 0.011, 0.039],
      [0.048, 0.059, 0.029],
      [0, x * 0.39, -x * 0.61],
    );
    rock(ear, cream, [0, 0.023, -0.042], [0.035, 0.037, 0.014]);
    oval(
      head,
      ink,
      [x * 0.106, 0.047, 0.178],
      [0.077, 0.044, 0.028],
      [0.05, x * 0.51, x * 0.29],
    );
    oval(
      head,
      lit(s.eye),
      [x * 0.104, 0.047, 0.198],
      [0.043, 0.027, 0.017],
      [0, x * 0.52, x * 0.29],
    );
    oval(
      head,
      ink,
      [x * 0.1, 0.047, 0.214],
      [0.012, 0.023, 0.007],
      [0, x * 0.52, 0],
    );
    rock(head, lit(0xffffeb), [x * 0.108, 0.061, 0.213], [0.007, 0.006, 0.006]);
    rod(
      head,
      spotted ? cream : belly,
      [x * 0.043, 0.083, 0.201],
      [x * 0.166, 0.119, 0.123],
      0.022,
      0.019,
      6,
    );
    rod(
      head,
      lion ? shade : ink,
      [x * 0.034, 0.075, 0.215],
      [x * 0.176, 0.109, 0.134],
      0.016,
      0.025,
      5,
    );
    if (fast) {
      rod(
        head,
        ink,
        [x * 0.071, 0.035, 0.2],
        [x * 0.114, -0.091, 0.219],
        0.016,
        0.01,
        5,
      );
    } else if (!lion) {
      for (let i = 0; i < 3; i++) {
        rod(
          head,
          ink,
          [x * 0.17, 0.148 - i * 0.052, 0.098],
          [x * 0.064, 0.135 - i * 0.006, 0.183],
          0.021,
          0.002,
          5,
        );
        rod(
          head,
          ink,
          [x * 0.207, 0.064 - i * 0.048, 0.057],
          [x * 0.127, 0.009 - i * 0.039, 0.163],
          0.023,
          0.003,
          5,
        );
      }
    }
    const fang = s.fangLen * 1.39;
    rod(
      head,
      bone,
      [x * 0.096, -0.074, 0.248],
      [x * 0.098, -0.074 - fang * 0.63, 0.246],
      0.024,
      0.016,
      6,
    );
    rod(
      head,
      bone,
      [x * 0.098, -0.074 - fang * 0.63, 0.246],
      [x * 0.092, -0.074 - fang, 0.246 - fang * 0.21],
      0.016,
      0.002,
      6,
    );
    rod(
      jaw,
      bone,
      [x * 0.076, -0.028, 0.159],
      [x * 0.068, 0.026, 0.172],
      0.014,
      0.001,
      5,
    );
    if (were)
      for (let j = 0; j < 2; j++)
        rod(
          head,
          0xcc4238,
          [x * (0.064 + j * 0.034), 0.177, 0.136],
          [x * (0.108 + j * 0.039), 0.101, 0.179],
          0.01,
          0.002,
          5,
        );
  }
  if (!spotted && !lion)
    for (let i = 0; i < 3; i++)
      rod(
        head,
        royal ? 0xe99c29 : ink,
        [(i - 1) * 0.052, 0.201, 0.081],
        [(i - 1) * 0.024, 0.098 + Math.abs(i - 1) * 0.044, 0.207],
        0.02,
        0.001,
        5,
      );
  if (royal) rock(head, lit(0x5de9ff), [0, 0.148, 0.18], [0.028, 0.046, 0.021]);
  // Supple ringed tail with a curled tip.
  let parent = body;
  const length = l * 0.25,
    radius = fast ? 0.031 : spotted ? 0.042 : lion ? 0.036 : 0.052;
  for (let i = 0; i < 6; i++) {
    const n = joint(
      parent,
      "Tail" + i,
      i ? [0, 0, -length] : [0, h * 0.41, -l * 0.825],
    );
    const curve = fast
      ? [-0.28, -0.27, 0.085, 0.3, 0.46, 0.395]
      : lion
        ? [-0.7, -0.38, 0.19, 0.568, 0.7, 0.56]
        : [-0.55, -0.41, 0.054, 0.66, 0.82, 0.65];
    n.rotation.set(curve[i], spotted ? -0.24 : -0.12, 0);
    const r = radius * (1 - 0.046 * i);
    rod(n, coat, [0, 0, 0.007], [0, 0, -length], r, r * 0.95, 8);
    oval(n, coat, [0, 0, 0], [r, r, r]);
    if (!lion)
      rod(
        n,
        ink,
        [0, 0, -0.39 * length],
        [0, 0, -0.78 * length],
        r * 1.06,
        r * 1.04,
        8,
      );
    if (i === 5) {
      oval(
        n,
        lion ? s.tailTuft! : ink,
        [0, 0, -length],
        [r * (lion ? 2.4 : 1), r * (lion ? 2.4 : 1), r * (lion ? 3 : 1.5)],
      );
      if (lion)
        rod(
          n,
          s.tailTuft!,
          [0, 0, -length],
          [0, 0.048, -length - 0.147],
          0.068,
          0.002,
          5,
        );
    }
    tail.push(n);
    parent = n;
  }
  for (const side of SIDES)
    for (const rear of [false, true]) {
      const key = (rear ? "B" : "F") + (side === 1 ? "L" : "R");
      const upper = joint(root, "Upper" + key),
        lower = joint(root, "Lower" + key),
        ankle = joint(root, "Ankle" + key),
        foot = joint(root, "Paw" + key);
      const r = s.legR * 1.25,
        k = s.pawScale;
      oval(
        upper,
        coat,
        [0, 0.21, 0],
        [r * 1.56, 0.756, r * (rear ? 1.95 : 1.57)],
      );
      rod(upper, coat, [0, 0.258, 0], [0, 1, 0], r * 1.31, r * 0.84, 7);
      oval(lower, coat, [0, 0.047, 0], [r * 0.9, 0.31, r * 0.91]);
      rod(lower, coat, [0, 0, 0], [0, 1, 0], r * 0.91, r * 0.72, 7);
      rod(ankle, belly, [0, -0.1, 0], [0, 1, 0], r * 0.81, r * 0.69, 7);
      oval(ankle, belly, [0, 0, 0], [r * 0.82, 0.18, r * 0.82]);
      if (!lion) {
        for (let i = 0; i < 3; i++) {
          const f = i * 0.212 - 0.016;
          if (spotted) {
            for (let j = -1; j <= 1; j++)
              rock(
                upper,
                ink,
                [
                  side * r * 1.529 * Math.sqrt(1 - (j * 0.43) ** 2),
                  f,
                  j * 0.61 * r,
                ],
                [0.013, 0.074, 0.017],
              );
          } else
            rod(
              upper,
              ink,
              [side * r * 1.54, f, -0.29 * r],
              [side * r * 0.073, f + 0.07, 1.51 * r],
              0.031,
              0.008,
              5,
            );
        }
      }
      oval(
        foot,
        coat,
        [0, 0.071 * k, 0.029 * k],
        [0.114 * k, 0.073 * k, 0.125 * k],
      );
      for (let j = -1; j <= 1; j++) {
        const z = 0.103 - Math.abs(j) * 0.022;
        oval(
          foot,
          belly,
          [j * 0.062 * k, 0.047 * k, z * k],
          [0.048 * k, 0.047 * k, 0.071 * k],
        );
        rod(
          foot,
          bone,
          [j * 0.062 * k, 0.055 * k, (z + 0.039) * k],
          [j * 0.069 * k, 0.012 * k, (z + 0.116) * k],
          0.017 * k,
          0.001,
          5,
        );
      }
      if (!rear && side === 1 && !spotted)
        joint(foot, "Contact", [0, 0.012 * k, 0.219 * k]);
      legs.push({
        side,
        rear,
        upper,
        lower,
        ankle,
        foot,
        hip: [side * w * 0.63, 0, (rear ? -0.594 : 0.535) * l],
        footRest: [side * w * 0.748, 0, (rear ? -0.62 : 0.61) * l],
      });
    }
  finish();
  root.traverse((n) => {
    if (!(n instanceof T.Mesh)) return;
    n.geometry.deleteAttribute("normal");
    const geo = mergeVertices(n.geometry, 1e-5);
    const rgb = geo.getAttribute("color");
    geo.setAttribute(
      "color",
      new T.Uint8BufferAttribute(
        Uint8Array.from(rgb.array, (v: number) => Math.round(v * 255)),
        3,
        true,
      ),
    );
    n.geometry = geo;
  });
  return {
    id,
    family: "feline",
    root,
    body,
    neckSegments: [neck],
    head,
    jaw,
    legs,
    tail,
    bodyY,
    collapseY: h,
    collapseRoll: 1.45,
  };
}
