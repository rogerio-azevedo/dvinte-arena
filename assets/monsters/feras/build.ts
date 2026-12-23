import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { LEGENDARY_BEASTS } from "../../../lib/minis/feras";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animate } from "./motion";
import { sculptHead } from "./heads";
const sides = [-1, 1];
const { PI } = Math;
const ivory = 0xffe4ae;
export function beast(id: string) {
  const hydra = id === "five-headed-hydra",
    wyvern = id === "wyvern",
    chimera = id === "chimera",
    bulette = id === "bulette";
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");
  const y = hydra ? 0.61 : wyvern ? 0.9 : chimera ? 0.83 : 0.69;
  const brush = sculpt(),
    { rock, rod, plate, finish } = brush;
  const skin = hydra
    ? 0x148577
    : wyvern
      ? 0x55358b
      : chimera
        ? 0xc77826
        : 0x453445;
  const shadow = hydra
    ? 0x114d53
    : wyvern
      ? 0x2d204d
      : chimera
        ? 0x783322
        : 0x292439;
  const belly = hydra
    ? 0xd8c970
    : wyvern
      ? 0xe88967
      : chimera
        ? 0xf3b958
        : 0xb96342;
  const accent = hydra
    ? 0xf27d35
    : wyvern
      ? 0xf34775
      : chimera
        ? 0xfb9f32
        : 0x7495b0;
  const width = hydra ? 0.55 : wyvern ? 0.325 : chimera ? 0.397 : 0.665;
  const length = hydra ? 0.89 : wyvern ? 0.66 : chimera ? 0.74 : 0.91;
  const tall = bulette ? 0.46 : hydra ? 0.36 : 0.37;
  rock(body, skin, [0, 0, 0], [width, tall, length], [0, 0, 0], true);
  rock(
    body,
    belly,
    [0, -tall * 0.36, 0.04],
    [width * 0.91, tall * 0.73, length * 0.84],
    [0, 0, 0],
    true,
  );
  rock(
    body,
    skin,
    [0, 0.055, 0.285],
    [width * 1.03, tall * 1.04, length * 0.66],
    [0, 0, 0],
    true,
  );
  if (bulette) {
    // Overlapping slate shields and a swept dorsal fin.
    for (let j = 0; j < 4; j++) {
      const z = 0.445 - j * 0.34,
        f = 1 - j * 0.065;
      rock(
        body,
        0x27384f,
        [0, 0.232, z],
        [0.805 * f, 0.379 * f, 0.421],
        [0.16, 0, 0],
        true,
      );
      rock(
        body,
        j % 2 ? 0x48617e : 0x5b7692,
        [0, 0.292, z],
        [0.8 * f, 0.383 * f, 0.436],
        [0.15, 0, 0],
        true,
      );
      for (const s of sides) {
        rock(
          body,
          accent,
          [s * 0.527 * f, 0.484 * f, z + 0.066],
          [0.149, 0.086, 0.38],
          [0.13, 0, -s * 0.57],
        );
        rod(
          body,
          0x35435c,
          [s * 0.644 * f, 0.27, z],
          [s * 0.81 * f, 0.126, z - 0.309],
          0.164,
          0.008,
          5,
        );
      }
    }
    plate(
      body,
      0x304661,
      [-0.066, 0.47, 0.34],
      [
        [0, 0],
        [0.78, 0],
        [0.96, 0.678],
        [0.48, 0.522],
      ],
      0.132,
      [0, PI / 2, 0],
    );
    rod(body, accent, [0, 0.633, 0.178], [0, 1.155, -0.619], 0.093, 0.018, 5);
  } else {
    for (let i = 0; i < 5; i++) {
      const z = 0.14 - i * 0.21;
      if (!chimera)
        rod(
          body,
          accent,
          [0, tall * 0.83, z],
          [0, tall + 0.181 - i * 0.021, z - 0.162],
          0.105,
          0.006,
          5,
        );
      for (const s of sides)
        rock(
          body,
          i % 2 ? shadow : skin,
          [s * width * 0.79, 0.04, z],
          [width * 0.258, 0.226, 0.237],
          [0.36, 0, 0],
        );
    }
  }
  if (hydra || wyvern) {
    // Overlapping ventral scutes keep the chest legible from above.
    for (let j = 0; j < 4; j++) {
      const radius = width * (0.51 - j * 0.066);
      rock(
        body,
        j % 2 ? belly : hydra ? 0xefd887 : 0xfeb377,
        [0, -0.236 + j * 0.079, length * (0.676 + 0.067 * j)],
        [radius, 0.112, 0.151],
      );
      for (const s of sides)
        rock(
          body,
          shadow,
          [s * width * 0.71, 0.034 - j * 0.064, length * 0.609 - j * 0.034],
          [width * 0.214, 0.162, 0.159],
          [0.448, 0, s * 0.416],
        );
    }
  }
  const legs = [];
  for (const s of sides)
    for (const rear of wyvern ? [true] : [false, true]) {
      const tag = (rear ? "Back" : "Front") + (s === 1 ? "L" : "R");
      const upper = joint(root, "Thigh" + tag),
        lower = joint(root, "Shin" + tag),
        foot = joint(root, "Paw" + tag);
      const r = bulette ? 0.208 : hydra ? 0.144 : wyvern ? 0.122 : 0.14;
      const z = wyvern ? -0.145 : rear ? -length * 0.535 : length * 0.496;
      const hip: Point = [s * width * 0.674, 0, z],
        paw: Point = [
          s *
            (width +
              (bulette ? 0.114 : hydra ? 0.114 : wyvern ? 0.006 : 0.039)),
          r * 0.61,
          wyvern ? 0.054 : z + (rear ? -0.066 : 0.113),
        ];
      rod(upper, skin, [0, 0, 0], [0, 1, 0], r * 1.25, r * 0.97);
      rock(
        upper,
        skin,
        [0, 0.25, 0],
        [r * 1.46, 0.6, r * 1.46],
        [0, 0, 0],
        true,
      );
      rod(lower, shadow, [0, 0, 0], [0, 0.958, 0], r * 0.94, r * 0.58);
      rod(lower, skin, [0, 0.09, 0], [0, 0.7, 0], r, r * 0.77);
      if (wyvern) {
        rock(upper, skin, [s * 0.02, 0.48, 0.023], [0.191, 0.61, 0.198]);
        rod(lower, belly, [0, 0.625, 0], [0, 0.822, 0], 0.103, 0.082);
        rod(lower, shadow, [0, 0.094, 0], [0, 0.042, -0.265], 0.076, 0, 5);
      }
      if (bulette || hydra) {
        rock(
          lower,
          bulette ? 0x5b7692 : 0x126860,
          [s * r * 0.45, 0.235, 0.01],
          [r * 1.07, 0.61, r * 1.156],
        );
        rod(
          lower,
          bulette ? accent : belly,
          [s * r * 0.69, 0.23, 0],
          [s * r * 1.72, 0.06, -0.158],
          r * 0.56,
          0.002,
          5,
        );
      }
      rock(
        foot,
        skin,
        [0, 0.04, 0.046],
        [r * 1.23, r * 0.84, r * 1.43],
        [0, 0, 0],
        true,
      );
      for (let j = -1; j <= 1; j++) {
        const x = j * r * 0.747,
          front = r * (j === 0 ? 1.32 : 1.1);
        rock(
          foot,
          chimera ? belly : shadow,
          [x, 0, front],
          [r * 0.55, r * 0.635, r * 0.762],
        );
        rod(
          foot,
          ivory,
          [x, 0.016, front],
          [x * 1.23, -r * 0.47, front + r * (chimera ? 0.87 : 1.42)],
          r * 0.398,
          0.002,
          5,
        );
      }
      legs.push({ upper, lower, foot, hip, paw, s, rear });
    }
  const heads = (hydra ? [-2, -1, 0, 1, 2] : chimera ? [-1, 0, 1] : [0]).map(
    (index, i) => {
      const kind = chimera
        ? index === 0
          ? "lion"
          : index === 1
            ? "goat"
            : "dragon"
        : id;
      const n = joint(body, "Head" + (i + 1)),
        jaw = joint(n, "Jaw" + (i + 1));
      sculptHead(brush, n, jaw, kind);
      const radius = hydra ? 0.108 : wyvern ? 0.154 : chimera ? 0.129 : 0.32;
      const neck = Array.from(
        { length: hydra ? 5 : wyvern ? 3 : chimera ? 2 : 1 },
        (_, k) => {
          const link = joint(body, "Neck" + (i + 1) + "_" + k);
          const c =
            kind === "dragon" ? 0xb22e25 : kind === "goat" ? 0xddd4bd : skin;
          const taper = radius * (hydra ? 1.38 - 0.095 * k : 1.12 - k * 0.08);
          rod(link, c, [0, -0.08, 0], [0, 1.11, 0], taper, taper * 0.943);
          if (hydra || wyvern) {
            rod(
              link,
              belly,
              [0, -0.05, taper * 0.69],
              [0, 1.05, taper * 0.67],
              taper * 0.449,
              taper * 0.4,
            );
            rod(
              link,
              shadow,
              [0, 0.15, 0],
              [0, 0.254, 0],
              taper * 1.035,
              taper * 1.035,
            );
            rod(
              link,
              accent,
              [0, 0.524, -taper * 0.59],
              [0, 0.9, -taper * 1.74],
              taper * 0.489,
              0.001,
              5,
            );
          }
          return link;
        },
      );
      return { index, n, jaw, neck };
    },
  );
  const wings = [];
  if (wyvern || chimera)
    for (const s of sides) {
      const arm = joint(body, s > 0 ? "WingL" : "WingR", [
        s * width * 0.73,
        0.231,
        wyvern ? 0.165 : -0.046,
      ]);
      const fan = joint(arm, arm.name + "Fan", [s * 0.452, 0.42, -0.119]);
      const bone = wyvern ? 0x462b70 : 0x632337;
      const membrane = wyvern ? 0xc33272 : 0xa23432;
      rod(arm, bone, [0, 0, 0], [s * 0.452, 0.42, -0.119], 0.133, 0.071);
      rod(
        arm,
        ivory,
        [s * 0.442, 0.39, -0.119],
        [s * 0.496, 0.607, -0.031],
        0.063,
        0.001,
        6,
      );
      rock(arm, bone, [s * 0.45, 0.414, -0.119], [0.108, 0.102, 0.12]);
      // Ribbed, scalloped membranes, extruded only a few millimeters.
      plate(
        arm,
        membrane,
        [0, 0, -0.096],
        [
          [0, 0],
          [0.451 * s, 0.416],
          [0.431 * s, -0.362],
          [0.128 * s, -0.175],
        ],
        0.02,
      );
      const ends = [
        [1.03, 0.246],
        [0.894, -0.326],
        [0.68, -0.643],
        [0.311, -0.831],
        [-0.073, -0.756],
      ];
      const points = [
        [0, 0],
        [0.473, 0.217],
      ];
      for (let i = 0; i < ends.length; i++) {
        const [x, y] = ends[i],
          [a, b] = ends[i + 1] ?? [0, 0];
        points.push([x, y], [(x + a) * 0.4, (y + b) * 0.4]);
        rod(
          fan,
          bone,
          [0, 0, 0],
          [s * x, y, 0],
          i === 0 ? 0.069 : 0.037,
          0.009,
          6,
        );
        rod(
          fan,
          wyvern ? 0xfb8292 : 0xf2854c,
          [0, 0, 0.027],
          [s * x * 0.926, y * 0.926, 0.027],
          0.017,
          0.003,
          5,
        );
      }
      plate(
        fan,
        membrane,
        [0, 0, -0.011],
        points.map(([x, y]) => [x * s, y]),
        0.02,
      );
      rod(fan, bone, [0, 0, 0], [s * 0.473, 0.217, 0], 0.068, 0.057);
      rod(fan, bone, [s * 0.473, 0.217, 0], [s * 1.03, 0.246, 0], 0.057, 0.004);
      wings.push({ arm, fan, s });
    }
  const tail = Array.from({ length: wyvern ? 11 : bulette ? 4 : 7 }, (_, i) => {
    const n = joint(body, "Tail" + i),
      r = wyvern
        ? 0.139 - i * 0.008
        : chimera
          ? 0.062 - i * 0.004
          : bulette
            ? 0.274 - i * 0.061
            : 0.233 - i * 0.029;
    rod(n, skin, [0, -0.061, 0], [0, 1.075, 0], r, r * 0.824);
    if (!chimera)
      rod(
        n,
        bulette ? accent : shadow,
        [0, 0.03, 0],
        [0, 0.297, 0],
        r * 1.094,
        r * 1.017,
      );
    return n;
  });
  const tip = joint(body, wyvern ? "Stinger" : "TailTip");
  if (wyvern) {
    rock(tip, 0x291b42, [0, 0, 0.024], [0.139, 0.13, 0.26]);
    rock(tip, brush.lit(0xcfff41), [0, 0.067, 0.068], [0.1, 0.096, 0.161]);
    rod(tip, ivory, [0, 0, 0.083], [0, 0, 0.486], 0.101, 0, 6);
    for (const s of sides)
      rod(tip, 0xa5cc37, [0, 0, 0.249], [s * 0.15, 0, -0.052], 0.054, 0.001, 5);
    joint(tip, "Contact", [0, 0, 0.486]);
  } else if (chimera) rock(tip, shadow, [0, 0, 0], [0.113, 0.161, 0.1]);
  else
    rod(tip, bulette ? accent : belly, [0, 0, 0], [0, 0, -0.216], 0.065, 0.001);
  finish();
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    // Use normalized RGB8 attributes and index coplanar vertices, preserving hard edges.
    const geometry = mergeVertices(obj.geometry, 1e-5);
    const rgb = geometry.getAttribute("color");
    const bytes = Uint8Array.from(rgb.array, (c: number) =>
      Math.round(c * 255),
    );
    geometry.setAttribute("color", new T.Uint8BufferAttribute(bytes, 3, true));
    obj.geometry = geometry;
  });
  return { id, root, body, y, legs, heads, tail, tip, wings };
}
export type Rig = ReturnType<typeof beast>;
async function build() {
  const manifest = [];
  for (const token of LEGENDARY_BEASTS) {
    const rig = beast(token.id);
    const clips = animate(rig, token.impactCueMs!);
    const path = "public" + token.url;
    const bytes = await exportGlb(rig.root, clips, path);
    const sha256 = createHash("sha256")
      .update(readFileSync(path))
      .digest("hex");
    manifest.push({
      ...token,
      bytes,
      sha256,
      seconds: Object.fromEntries(clips.map((c) => [c.name, c.duration])),
    });
  }
  writeFileSync(
    "assets/monsters/feras/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}
void build();
