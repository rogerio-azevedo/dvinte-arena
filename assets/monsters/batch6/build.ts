// Right-handed, +Y up and +Z forward. Every animated pivot is local to a fixed root.
import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { exportGlb } from "../../../scripts/tokens/export";
import { BATCH6_TOKENS } from "../../../lib/minis/monster-tokens";

type P = [number, number, number];
const V = (p: P) => new T.Vector3(...p);
const { sin, cos, PI } = Math,
  tau = 2 * PI;
const bone = 0xffedbd,
  gold = 0xf5ac31,
  dark = 0x211428,
  black = 0x120f1e,
  gum = 0x8a2440;
const sides = [-1, 1];
const up = new T.Vector3(0, 1, 0);
function joint(parent: T.Group, name: string, p: P = [0, 0, 0]) {
  const n = new T.Group();
  n.name = name;
  n.position.set(...p);
  parent.add(n);
  return n;
}
// Batch faceted surfaces per rigid joint rather than drawing every tooth separately.
function sculpt() {
  const parts = new Map<T.Group, { xyz: number[]; rgb: number[] }>();
  function face(n: T.Group, c: number, a: P, b: P, d: P) {
    if (!parts.has(n)) parts.set(n, { xyz: [], rgb: [] });
    const part = parts.get(n)!,
      color = new T.Color(c).toArray();
    part.xyz.push(...a, ...b, ...d);
    part.rgb.push(...color, ...color, ...color);
  }
  function geo(
    n: T.Group,
    c: number,
    g: T.BufferGeometry,
    p: P,
    r: P,
    rot = new T.Quaternion(),
  ) {
    const v = g.getAttribute("position"),
      ind = g.index;
    const point = (i: number) =>
      new T.Vector3()
        .fromBufferAttribute(v, ind ? ind.getX(i) : i)
        .multiply(V(r))
        .applyQuaternion(rot)
        .add(V(p))
        .toArray() as P;
    for (let i = 0; i < (ind?.count ?? v.count); i += 3)
      face(n, c, point(i), point(i + 1), point(i + 2));
  }
  const sphere = new T.IcosahedronGeometry(1, 1),
    gem = new T.IcosahedronGeometry(1, 0);
  function oval(n: T.Group, c: number, p: P, r: P, tilt = 0, rough = false) {
    geo(
      n,
      c,
      rough ? gem : sphere,
      p,
      r,
      new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), tilt),
    );
  }
  function rod(
    n: T.Group,
    c: number,
    a: P,
    b: P,
    r: number,
    t = r * 0.05,
    flat = 1,
  ) {
    const delta = V(b).sub(V(a));
    geo(
      n,
      c,
      new T.CylinderGeometry(t, r, 1, 7),
      V(a).lerp(V(b), 0.5).toArray(),
      [flat, delta.length(), 1],
      new T.Quaternion().setFromUnitVectors(up, delta.normalize()),
    );
  }
  function finish() {
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.83,
      side: T.DoubleSide,
    });
    for (const [n, { xyz, rgb }] of parts) {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
      g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
      g.computeVertexNormals();
      n.add(new T.Mesh(g, mat));
    }
  }
  return { face, oval, rod, finish };
}
function model(id: string, ms: number) {
  const w = id === "worg",
    a = id === "ankheg",
    g = id === "griffon",
    b = id === "basilisk",
    m = id === "manticore",
    flies = g || m;
  const { face, oval, rod, finish } = sculpt();
  const root = new T.Group();
  root.name = "Root";
  const y = b ? 0.39 : a ? 0.67 : w ? 0.76 : 0.73;
  const body = joint(root, "Barrel", [0, y, 0]);
  const hide = w
    ? 0x42587d
    : a
      ? 0x853620
      : g
        ? 0xc88035
        : b
          ? 0x168476
          : 0xa43833;
  const shadow = w
    ? 0x202540
    : a
      ? 0x402033
      : g
        ? 0x703c28
        : b
          ? 0x103e48
          : 0x491c3a;
  const light = w
    ? 0x8096ad
    : a
      ? 0xf78529
      : g
        ? 0xffcc73
        : b
          ? 0x8bd048
          : 0xf66532;
  const accent = w
    ? 0xff6931
    : a
      ? 0xc9ff44
      : g
        ? 0x14c5dd
        : b
          ? 0xffbd2e
          : 0x5ffadb;
  const tip = a ? 0xffb84f : b ? 0xa9fff1 : bone;
  const torsoZ = a ? 0.32 : b ? 0.42 : 0.4;
  oval(body, hide, [0, 0, -0.06], [0.34, b ? 0.27 : 0.36, 0.71]);
  oval(body, shadow, [0, -0.09, -0.28], [0.3, b ? 0.19 : 0.26, 0.43]);
  oval(
    body,
    hide,
    [0, 0.065, torsoZ],
    [w ? 0.435 : 0.385, b ? 0.29 : 0.425, 0.414],
  );
  if (a) {
    for (let i = 0; i < 5; i++) {
      const r = 0.44 - i * 0.035;
      oval(
        body,
        i % 2 ? 0xb94a1a : hide,
        [0, 0.12 - i * 0.023, -0.06 - i * 0.19],
        [r, r, 0.27],
      );
      rod(
        body,
        light,
        [0, r + 0.035 - i * 0.023, -0.08 - i * 0.19],
        [0, r + 0.16 - i * 0.03, -0.22 - i * 0.19],
        0.086,
      );
      for (const s of sides)
        oval(
          body,
          accent,
          [s * r * 0.897, 0.16 - i * 0.02, -0.113 - i * 0.19],
          [0.04, 0.044, 0.08],
        );
    }
    oval(body, shadow, [0, 0.32, 0.45], [0.23, 0.47, 0.25], 0.28);
    for (let i = 0; i < 3; i++)
      oval(
        body,
        light,
        [0, 0.22 + i * 0.16, 0.48 + i * 0.047],
        [0.28, 0.108, 0.24],
      );
  } else if (b) {
    for (let j = 0; j < 6; j++) {
      const z = 0.48 - j * 0.21;
      for (const s of [-1, 0, 1]) {
        const h = 0.41 - 0.048 * j - 0.13 * Math.abs(s);
        const x = s * 0.188;
        rod(
          body,
          shadow,
          [x, 0.155, z],
          [x + s * 0.112, 0.23 + h, z - 0.15],
          0.152,
        );
        rod(
          body,
          s ? 0x31b399 : tip,
          [x + s * 0.04, 0.21 + h * 0.3, z - 0.062],
          [x + s * 0.117, 0.27 + h, z - 0.18],
          0.115,
        );
      }
    }
  } else {
    oval(body, light, [0, 0.03, 0.57], [0.32, 0.34, 0.26]);
    oval(body, hide, [0, 0.02, -0.475], [0.349, 0.342, 0.35]);
    if (w)
      for (let j = 0; j < 6; j++)
        rod(
          body,
          shadow,
          [0, 0.27, 0.52 - 0.18 * j],
          [0, 0.74 - 0.072 * j, 0.12 - 0.18 * j],
          0.18,
        );
  }
  const hp: P = a
    ? [0, 0.66, 0.65]
    : b
      ? [0, 0.105, 0.736]
      : g
        ? [0, 0.535, 0.665]
        : w
          ? [0, 0.259, 0.726]
          : [0, 0.355, 0.717];
  const head = joint(body, "Skull", hp);
  const jaw = joint(head, "Jaw", [0, -0.106, 0.085]);
  const fur = g ? 0xfff5d5 : w ? 0x36416a : a ? 0xb84016 : b ? hide : 0xe48559;
  const mane = g ? 0xcac7af : w ? 0x243354 : 0x682143;
  oval(head, fur, [0, 0.015, 0.035], [0.365, b ? 0.262 : 0.359, 0.364]);
  if (!a && !b) {
    oval(head, mane, [0, -0.083, -0.164], [0.428, 0.451, 0.363]);
    for (const s of sides)
      for (let j = 0; j < 5; j++) {
        const v = j * 0.61;
        const x = 0.28 * sin(v);
        rod(
          head,
          j % 2 ? mane : g ? bone : w ? hide : 0x97253a,
          [s * x, 0.24 * cos(v), -0.055],
          [s * (x * 1.6 + 0.092), 0.526 * cos(v) - 0.152, -0.29 - j * 0.022],
          0.176,
        );
      }
    for (let j = -1; j <= 1; j++)
      rod(
        head,
        g ? bone : shadow,
        [j * 0.132, 0.254, -0.066],
        [j * 0.213, 0.51 - 0.045 * Math.abs(j), -0.413],
        0.117,
      );
  }
  if (a) {
    oval(head, shadow, [0, -0.099, 0.258], [0.254, 0.16, 0.144]);
    rod(head, light, [0, 0.236, 0.08], [0, 0.535, 0.313], 0.145);
    for (const s of sides) {
      const pin = joint(head, s < 0 ? "PincerL" : "PincerR", [
        s * 0.188,
        -0.093,
        0.21,
      ]);
      rod(pin, dark, [0, 0, 0], [s * 0.159, -0.026, 0.25], 0.115, 0.079);
      rod(
        pin,
        tip,
        [s * 0.159, -0.026, 0.25],
        [-s * 0.107, 0.021, 0.459],
        0.08,
      );
      rod(pin, bone, [s * 0.114, -0.018, 0.188], [-s * 0.052, 0, 0.27], 0.046);
      rod(
        head,
        shadow,
        [s * 0.215, 0.205, 0.004],
        [s * 0.42, 0.456, 0.17],
        0.04,
        0.026,
      );
      rod(
        head,
        shadow,
        [s * 0.42, 0.456, 0.17],
        [s * 0.52, 0.415, 0.465],
        0.026,
      );
      oval(head, accent, [s * 0.52, 0.415, 0.465], [0.046, 0.046, 0.046]);
      for (let j = 0; j < 2; j++)
        oval(
          head,
          accent,
          [s * 0.319, 0.12 - j * 0.071, 0.105 + j * 0.05],
          [0.039, 0.041, 0.046],
        );
    }
  } else if (g) {
    oval(head, gold, [0, -0.037, 0.345], [0.218, 0.126, 0.236]);
    rod(head, 0xe97712, [0, -0.056, 0.505], [0, -0.238, 0.54], 0.094, 0.012);
    oval(jaw, 0xdc6c17, [0, -0.048, 0.251], [0.162, 0.057, 0.183]);
    for (const s of sides)
      oval(head, shadow, [s * 0.102, 0.042, 0.458], [0.023, 0.017, 0.038]);
  } else {
    const snout = w ? 0.388 : b ? 0.36 : 0.32;
    oval(
      head,
      w ? light : b ? 0x37a481 : 0xf6ac79,
      [0, -0.049, snout - 0.08],
      [b ? 0.31 : 0.227, 0.132, 0.22],
    );
    oval(
      head,
      dark,
      [0, -0.134, snout - 0.057],
      [b ? 0.29 : 0.224, 0.064, 0.196],
    );
    if (!b)
      oval(
        head,
        black,
        [0, -0.005, snout + 0.09],
        [0.119, 0.073, 0.088],
        0,
        true,
      );
    oval(
      jaw,
      b ? 0xc5cc65 : w ? light : 0xd77856,
      [0, -0.111, 0.203],
      [b ? 0.275 : 0.205, 0.09, 0.211],
    );
    oval(jaw, gum, [0, -0.054, 0.202], [0.177, 0.039, 0.185]);
    for (const s of sides) {
      for (let j = 0; j < 3; j++)
        rod(
          head,
          bone,
          [s * (b ? 0.23 : 0.174), -0.111, 0.352 - j * 0.087],
          [
            s * (b ? 0.23 : 0.177),
            j === 0 ? -0.324 : -0.223,
            0.387 - j * 0.087,
          ],
          j ? 0.031 : 0.055,
        );
      rod(
        jaw,
        bone,
        [s * 0.134, -0.112, 0.328],
        [s * 0.122, 0.031, 0.386],
        0.041,
      );
      if (w) {
        rod(
          head,
          shadow,
          [s * 0.221, 0.215, -0.03],
          [s * 0.365, 0.565, -0.153],
          0.145,
        );
        face(
          head,
          0xc16d67,
          [s * 0.134, 0.296, 0.054],
          [s * 0.325, 0.292, 0.038],
          [s * 0.347, 0.499, -0.069],
        );
        rod(
          head,
          light,
          [s * 0.254, 0, 0.136],
          [s * 0.443, -0.295, 0.018],
          0.113,
        );
      }
      if (m) {
        rod(
          head,
          shadow,
          [s * 0.241, 0.205, -0.026],
          [s * 0.479, 0.411, 0.018],
          0.159,
          0.096,
        );
        rod(
          head,
          bone,
          [s * 0.479, 0.411, 0.018],
          [s * 0.353, 0.667, 0.176],
          0.096,
        );
        rod(
          head,
          0x732343,
          [s * 0.23, -0.09, 0.13],
          [s * 0.363, -0.449, 0.08],
          0.145,
        );
      }
      if (b) {
        rod(
          head,
          tip,
          [s * 0.267, 0.139, -0.035],
          [s * 0.465, 0.374, -0.222],
          0.113,
        );
        oval(head, shadow, [s * 0.168, 0.04, 0.438], [0.037, 0.029, 0.041]);
      }
    }
  }
  for (const s of sides) {
    const x = s * 0.216;
    oval(head, dark, [x, 0.097, 0.291], [0.131, 0.111, 0.081]);
    oval(head, accent, [x, 0.093, 0.32], [0.096, 0.083, 0.074]);
    oval(head, black, [x, 0.088, 0.384], [0.021, 0.052, 0.018]);
    oval(head, bone, [x + 0.017, 0.12, 0.389], [0.018, 0.016, 0.014]);
    rod(
      head,
      g ? bone : shadow,
      [s * 0.098, 0.151, 0.349],
      [s * 0.384, 0.271, 0.144],
      0.062,
      0.092,
    );
  }
  if (w) {
    rod(
      head,
      0xff9652,
      [-0.305, 0.264, 0.214],
      [-0.26, 0.168, 0.354],
      0.018,
      0.01,
    );
    rod(
      head,
      0xff9652,
      [-0.228, 0.042, 0.346],
      [-0.186, -0.04, 0.341],
      0.016,
      0.007,
    );
  }
  if (m || b)
    oval(head, accent, [0, 0.225, 0.295], [0.064, 0.095, 0.048], 0, true);
  const wings: { s: number; arm: T.Group; fan: T.Group }[] = [];
  if (flies)
    for (const s of sides) {
      const arm = joint(body, "Wing" + (s + 1), [s * 0.195, 0.267, 0.105]);
      const fan = joint(arm, "Fan" + (s + 1), [s * 0.504, 0.257, -0.14]);
      wings.push({ s, arm, fan });
      rod(
        arm,
        g ? 0x8a5333 : hide,
        [0, 0, 0],
        [s * 0.515, 0.259, -0.14],
        0.131,
        0.073,
      );
      if (g) {
        for (let j = 0; j < 5; j++) {
          const x = s * j * 0.106;
          oval(
            arm,
            j % 2 ? 0xb07237 : 0xd79a4c,
            [x, 0.024 + j * 0.051, -0.27 - j * 0.054],
            [0.135, 0.083, 0.41],
            0.18,
          );
        }
        for (let j = 0; j < 9; j++) {
          const u = j / 8;
          const start: P = [s * 0.596 * u, 0.102 * u, -u * 0.091];
          const end: P = [
            s * (0.064 + 1.18 * u),
            0.214 * u,
            -1.038 + 0.58 * u * u,
          ];
          const mid = V(start).lerp(V(end), 0.58).toArray() as P;
          rod(fan, j % 2 ? 0x4b3b50 : 0x302c43, start, mid, 0.134, 0.099, 0.95);
          rod(fan, j % 2 ? bone : 0xd5c2a0, mid, end, 0.104, 0.008);
          rod(
            fan,
            j % 2 ? 0xf6e1b6 : 0xd8ac79,
            [s * 0.555 * u, 0.083 + 0.11 * u, -u * 0.091],
            [s * (0.09 + 0.807 * u), 0.12 * u, -0.508 + 0.156 * u],
            0.102,
          );
        }
        rod(fan, gold, [0, 0.067, 0], [s * 0.74, 0.197, -0.142], 0.089, 0.036);
      } else {
        const wrist: P = [s * 0.536, 0.205, -0.103];
        rod(fan, shadow, [0, 0, 0], wrist, 0.078, 0.059);
        rod(fan, bone, wrist, [s * 0.598, 0.356, 0.009], 0.054);
        const edges: P[] = [
          [s * -0.4, -0.23, -0.466],
          [s * 0.028, -0.193, -1.025],
          [s * 0.617, -0.152, -1.039],
          [s * 1.141, -0.038, -0.704],
          [s * 1.347, 0.151, -0.286],
        ];
        face(
          arm,
          0x88223f,
          [0, 0, 0],
          [s * 0.504, 0.257, -0.14],
          [s * 0.082, -0.06, -0.595],
        );
        face(fan, 0xab2443, [0, 0, 0], wrist, edges[0]);
        edges.forEach((p, i) => {
          rod(fan, shadow, wrist, p, 0.043, 0.012);
          if (!i) return;
          const last = edges[i - 1],
            center = V(last)
              .lerp(V(p), 0.5)
              .lerp(V(wrist), 0.234)
              .toArray() as P;
          face(fan, 0xd34548, wrist, last, center);
          face(fan, 0xa52e52, wrist, p, center);
        });
      }
    }
  const tail: T.Group[] = [];
  let link = body;
  const count = a ? 0 : m ? 7 : w ? 4 : 6;
  const segment: P = m
    ? [0, 0.164, -0.12]
    : [0, 0, w ? -0.194 : b ? -0.108 : -0.143];
  for (let j = 0; j < count; j++) {
    const start: P = j === 0 ? [0, 0.096, -0.571] : segment;
    link = joint(link, "Tail" + j, start);
    tail.push(link);
    const r = w
      ? 0.123 + 0.053 * sin((PI * j) / 4)
      : b
        ? 0.269 - 0.038 * j
        : m
          ? 0.084
          : 0.048;
    rod(
      link,
      j === count - 1 && w ? light : hide,
      [0, 0, 0],
      segment,
      r,
      j === count - 1 ? 0.012 : r * 0.88,
    );
    if (b) rod(link, light, [0, r * 0.72, 0], [0, r * 1.55, -0.147], r * 0.4);
    if (m && j === 6) {
      oval(link, shadow, [0, 0.113, -0.076], [0.196, 0.209, 0.173]);
      for (let k = 0; k < 9; k++)
        rod(
          link,
          k % 2 ? gold : tip,
          [0, 0.118, -0.077],
          [
            0.303 * cos((k * tau) / 9),
            0.126 + 0.307 * sin((k * tau) / 9),
            -0.278,
          ],
          0.07,
        );
      rod(link, gold, [0, 0.14, 0], [0, 0.35, 0.173], 0.105);
    }
    if (g && j === 5)
      oval(link, shadow, [0, 0, -0.082], [0.107, 0.099, 0.188], 0, true);
  }
  const legs: {
    s: number;
    j: number;
    hip: P;
    paw: P;
    upper: T.Group;
    lower: T.Group;
    foot: T.Group;
  }[] = [];
  const pairs = b ? 4 : a ? 3 : 2;
  for (const s of sides)
    for (let j = 0; j < pairs; j++) {
      const hip: P = [
        s * (a ? 0.249 : b ? 0.227 : 0.226),
        -0.018,
        (0.5 - j / (pairs - 1)) * (b ? 0.96 : a ? 0.93 : 0.892),
      ];
      const paw: P = [
        s * (a ? 0.655 : b ? 0.39 : 0.25),
        a ? 0.018 : b ? 0.068 : 0.094,
        hip[2] * (a ? 1.447 : 1.086),
      ];
      const name = (s === 1 ? "L" : "R") + j;
      const upper = joint(root, "Thigh" + name),
        lower = joint(root, "Shin" + name),
        foot = joint(root, "Paw" + name);
      legs.push({ s, j, hip, paw, upper, lower, foot });
      const radius = a ? 0.094 : b ? 0.096 : j ? 0.174 : 0.158;
      const top = g && !j ? bone : hide;
      rod(upper, top, [0, 0, 0], [0, 1, 0], radius, radius * 0.664);
      oval(upper, top, [0, 0.119, 0], [radius * 1.19, 0.635, radius * 1.24]);
      oval(lower, shadow, [0, 0, 0], [radius * 0.839, 0.211, radius * 0.839]);
      rod(
        lower,
        a ? shadow : g && !j ? gold : hide,
        [0, 0.037, 0],
        [0, 1, 0],
        radius * 0.717,
        a ? 0.011 : radius * 0.477,
      );
      if (a) {
        rod(lower, light, [0, 0.077, 0], [0, 0.266, 0], 0.073, 0.068);
        rod(upper, light, [0, 0.459, 0], [0, 0.84, 0], 0.11, 0.094);
      } else {
        const fc = g && !j ? gold : w ? shadow : hide;
        oval(
          foot,
          fc,
          [0, 0, 0.04],
          [b ? 0.099 : 0.139, paw[1], b ? 0.131 : 0.178],
        );
        for (const k of [-1, 0, 1]) {
          const x = k * (b ? 0.047 : 0.076);
          oval(
            foot,
            fc,
            [x, -0.013, 0.116],
            [b ? 0.038 : 0.053, b ? 0.05 : 0.073, b ? 0.069 : 0.097],
          );
          rod(
            foot,
            g && !j ? black : bone,
            [x, 0, 0.158],
            [x * 1.14, b ? -0.05 : -0.071, m || g ? 0.298 : 0.251],
            b ? 0.023 : 0.035,
          );
        }
      }
    }
  finish();
  function stretch(n: T.Group, from: T.Vector3, to: T.Vector3) {
    n.position.copy(from);
    const dir = to.clone().sub(from);
    n.scale.y = dir.length();
    n.quaternion.setFromUnitVectors(up, dir.normalize());
  }
  function pose(name: string, t: number) {
    const walk = name === "Walk",
      idle = name === "Idle";
    const cycle = t * tau;
    const smooth = (x: number) => T.MathUtils.smoothstep(x, 0, 1);
    const bell = (x: number, l: number, p: number, r: number) =>
      smooth((x - l) / (p - l)) * (1 - smooth((x - p) / (r - p)));
    const strike = name === "Attack" ? bell(t, 0.29, 0.5, 0.81) : 0;
    const prep = name === "Attack" ? bell(t, 0.01, 0.26, 0.45) : 0;
    const recoil = name === "Hit" ? bell(t, 0, 0.29, 1) : 0;
    const dead = name === "Death" ? smooth((t - 0.12) / 0.62) : 0;
    const falling = name === "Death" ? bell(t, 0, 0.23, 0.69) : 0;
    const lift = walk && flies ? smooth(t * 6) * smooth((1 - t) * 6) : 0;
    const flap = cos(cycle * 3) * lift;
    const bob = idle ? 0.022 * sin(cycle) : walk ? 0.039 * sin(2 * cycle) : 0;
    body.position.set(
      -dead * 0.116,
      y +
        bob +
        lift * 0.48 -
        flap * 0.085 -
        prep * 0.116 +
        strike * (w ? 0.096 : 0.026) +
        falling * 0.094 -
        recoil * 0.062 -
        dead * (y - (b ? 0.228 : a ? 0.395 : flies ? 0.34 : 0.325)),
      strike * (b ? 0.33 : 0.411) - prep * 0.138 - recoil * 0.178,
    );
    body.rotation.set(
      prep * 0.095 -
        strike * (w ? 0.145 : 0.058) -
        recoil * 0.121 +
        dead * 0.064,
      m ? strike * 0.365 - prep * 0.24 : 0,
      dead * (a ? 0.82 : flies ? 0.364 : 0.724) +
        recoil * 0.143 +
        (walk ? 0.051 * sin(cycle) : 0),
    );
    head.position.copy(V(hp));
    head.position.z += strike * 0.113;
    head.rotation.set(
      -0.061 +
        (idle ? 0.048 * sin(cycle) : 0) -
        prep * 0.32 +
        strike * (a ? 0.445 : g ? 0.49 : 0.173) -
        recoil * 0.355 +
        dead * (b ? 0.135 : 0.229),
      idle ? 0.094 * sin(cycle) : recoil * 0.248,
      dead * 0.231,
    );
    const open = name === "Attack" ? bell(t, 0.049, 0.371, 0.5) : 0;
    jaw.rotation.x =
      0.056 +
      open * (b ? 0.564 : 0.88) +
      dead * 0.351 +
      recoil * 0.258 +
      (idle ? 0.036 * sin(cycle) : 0);
    if (a)
      for (const s of sides)
        head.getObjectByName(s < 0 ? "PincerL" : "PincerR")!.rotation.y =
          s * (open * 0.75 - strike * 0.17 + (idle ? 0.116 * sin(cycle) : 0));
    wings.forEach(({ arm, fan, s }) => {
      arm.rotation.set(
        -0.17 + lift * 0.2,
        s * (0.445 - 0.43 * lift + 0.201 * dead),
        s * (0.346 + flap * 0.713 + 0.186 * prep - 0.191 * dead + bob * 2),
      );
      fan.rotation.set(
        0.01,
        s * (0.151 - 0.12 * lift),
        s *
          (-0.094 +
            lift * 0.449 * cos(3 * cycle - 0.92) +
            0.28 * strike -
            0.068 * dead),
      );
    });
    tail.forEach((n, j) => {
      const wave = sin((idle || walk ? cycle : 0) - j * 0.55);
      n.rotation.y = (w ? 0.157 : 0.106) * wave + dead * 0.116;
      n.rotation.x = m
        ? (j === 0 ? 0.61 : -0.257) + 0.041 * wave - 0.053 * strike
        : w
          ? -0.214 + 0.074 * j
          : g
            ? 0.145 - 0.025 * j
            : b
              ? -0.101 + 0.015 * j
              : 0;
      n.rotation.z = m ? 0.081 + 0.025 * wave : 0;
    });
    // The chest, chin, and folded wings can all be the first point of contact.
    if (dead || open || strike) {
      const floor = new T.Box3().setFromObject(body, true).min.y;
      body.position.y += Math.max(0, 0.008 - floor);
    }
    body.updateMatrix();
    for (const { s, j, hip, paw, upper, lower, foot } of legs) {
      const base = V(hip).applyMatrix4(body.matrix),
        end = V(paw);
      const phase = cycle + (s === 1 ? PI : 0) + j * (b ? PI * 0.72 : PI);
      if (walk) {
        end.z -= (b ? 0.114 : a ? 0.162 : 0.212) * cos(phase) * (1 - lift);
        end.y +=
          Math.max(0, sin(phase)) * (b ? 0.092 : 0.15) * (1 - lift) +
          lift * (j ? 0.758 : 0.671);
        end.z += lift * (j ? -0.28 : 0.102);
      }
      if (!j) {
        end.z += strike * (m && s === -1 ? 1.016 : 0.372);
        end.y +=
          strike * (m && s === -1 ? 0.602 : 0.109) +
          prep * (m && s === -1 ? 0.505 : 0);
        end.x += m && s === -1 ? -0.322 * prep + 0.371 * strike : 0;
      }
      end.x += s * dead * 0.225;
      end.z += dead * (j ? -0.174 : 0.275);
      const mid = base.clone().lerp(end, 0.46);
      if (a || b) {
        mid.x += s * (a ? 0.232 : 0.148);
        mid.y += a ? 0.353 : 0.112;
        mid.z += j ? -0.084 : 0.093;
      } else {
        const bend = Math.sqrt(
          Math.max(0.013, 0.435 ** 2 - base.distanceToSquared(end) / 4),
        );
        mid.z += (j ? 1 : -1) * bend;
        mid.x += s * 0.051;
      }
      stretch(upper, base, mid);
      stretch(lower, mid, end);
      foot.position.copy(end);
      foot.rotation.set(
        lift * 0.649 + (m && !j && s === -1 ? 0.538 * prep : 0),
        s * 0.101,
        dead * s * 0.381,
      );
    }
  }
  pose("Idle", 0);
  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries({
    Idle: 2.6,
    Walk: flies ? 1.68 : a ? 0.877 : 0.821,
    Attack: ms * 0.002,
    Hit: 0.51,
    Death: 1.36,
  })) {
    const times: number[] = [],
      tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = Math.ceil(duration * 15) * 2;
    const data = new Map<string, number[]>();
    for (let i = 0; i <= frames; i++) {
      times.push((duration * i) / frames);
      pose(name, i / frames);
      for (const n of nodes)
        for (const k of ["position", "quaternion", "scale"] as const) {
          const key = n.name + "." + k;
          if (!data.has(key)) data.set(key, []);
          data.get(key)!.push(...n[k].toArray());
        }
    }
    pose("Idle", 0);
    for (const [key, values] of data) {
      const q = key.endsWith(".quaternion"),
        width = q ? 4 : 3;
      if (values.every((x, i) => Math.abs(x - values[i % width]) < 1e-6)) {
        // Omit constants identical to the bind pose.
        const [node, prop] = key.split(".");
        const base = root
          .getObjectByName(node)!
          [prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-6)) continue;
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4))
            : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)),
        );
      } else
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, times, values)
            : new T.VectorKeyframeTrack(key, times, values),
        );
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  pose("Idle", 0);
  return { root, clips };
}
async function build() {
  const manifest = [];
  for (const token of BATCH6_TOKENS) {
    const { root, clips } = model(token.id, token.impactCueMs!);
    const path = "public" + token.url;
    const bytes = await exportGlb(root, clips, path);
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
    "assets/monsters/batch6/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}
void build();
