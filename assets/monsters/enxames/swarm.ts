import * as T from "three";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const { sin, cos, PI } = Math;
const tau = 2 * PI;
const species = {
  "bat-swarm": [7, 2.8, 0.84],
  "hellwasp-swarm": [11, 2.7, 1.06],
  "rat-swarm": [9, 2.7, 1.06],
  "spider-swarm": [8, 2.6, 1.04],
  "locust-swarm": [8, 2.6, 1.48],
  "ruin-swarm": [28, 1.9, 0.9],
} as const;
type Species = keyof typeof species;

// One mesh per moving part, shared by all individuals in the GLB.
function individual(id: Species) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const g = new T.Group();
  g.name = "Unit";
  const bat = id === "bat-swarm",
    rat = id === "rat-swarm",
    spider = id === "spider-swarm",
    locust = id === "locust-swarm",
    ruin = id === "ruin-swarm";
  const dark = bat ? 0x251931 : rat ? 0x462c28 : locust ? 0x384226 : 0x201828;
  const mid = bat
    ? 0x634264
    : rat
      ? 0x926551
      : locust
        ? 0x94a72e
        : spider
          ? 0x503855
          : ruin
            ? 0x423450
            : 0x532433;
  const accent = bat
    ? 0xe58a93
    : rat
      ? 0xf09c91
      : locust
        ? 0xffc74c
        : spider
          ? 0xf43126
          : ruin
            ? 0xffb33b
            : 0xff7208;
  const eye = lit(locust ? 0xffdf67 : bat ? 0xffc629 : 0xff3911);
  const bone = 0xffe7bf;
  function line(parent: T.Group, color: number, path: Point[], r: number[]) {
    for (let i = 1; i < path.length; i++) rod(parent, color, path[i - 1], path[i], r[i - 1], r[i], 6);
  }
  const limbs = [joint(g, "Left"), joint(g, "Right")];
  if (rat) {
    rock(g, mid, [0, 0.05, -0.13], [0.36, 0.4, 0.58], [0.25, 0, 0], true);
    rock(g, 0xbe8a6a, [0, 0, 0.31], [0.28, 0.28, 0.34]);
    rod(g, mid, [0, 0.1, 0.35], [0, -0.03, 0.81], 0.27, 0.08);
    rock(g, accent, [0, -0.02, 0.81], [0.085, 0.063, 0.06]);
    const tail = joint(g, "Tail", [0, -0.1, -0.56]);
    line(
      tail,
      0xce7e72,
      [
        [0, 0, 0],
        [0.13, -0.16, -0.28],
        [0.32, -0.21, -0.48],
        [0.38, -0.19, -0.74],
        [0.29, -0.11, -0.94],
      ],
      [0.08, 0.06, 0.045, 0.028, 0.01],
    );
  } else if (spider) {
    rock(g, dark, [0, 0.14, -0.31], [0.4, 0.38, 0.51], [0, 0, 0], true);
    rock(g, mid, [0, 0.02, 0.28], [0.34, 0.26, 0.36]);
    for (const z of [-0.5, -0.2]) rock(g, accent, [0, 0.49, z], [0.14, 0.048, 0.18], [0, 0, 0.1]);
  } else if (bat) {
    rock(g, dark, [0, 0, -0.14], [0.24, 0.28, 0.52]);
    rock(g, mid, [0, 0.04, 0.31], [0.32, 0.3, 0.3]);
    rock(g, 0xbf797c, [0, -0.04, 0.55], [0.155, 0.09, 0.085]);
    rod(g, dark, [0, 0, -0.4], [0, 0, -0.9], 0.16, 0);
  } else {
    rock(g, dark, [0, 0, 0], [0.25, 0.24, 0.34]);
    rock(g, mid, [0, 0.03, 0.33], [0.26, 0.24, 0.25]);
    if (!ruin && !locust) {
      for (let j = 0; j < 5; j++) {
        const r = [0.18, 0.26, 0.28, 0.22, 0.14][j];
        rock(g, j % 2 ? accent : dark, [0, -0.06 - j * 0.054, -0.29 - j * 0.135], [r, r, 0.18]);
      }
      rod(g, bone, [0, -0.27, -0.81], [0, -0.56, -1.1], 0.085, 0);
    } else {
      rock(g, dark, [0, 0, -0.41], [0.3, 0.27, 0.52]);
      rod(g, accent, [0, 0.06, -0.24], [0, 0, -0.93], 0.075, 0.02);
      if (ruin)
        line(
          g,
          accent,
          [
            [0, 0.02, 0.5],
            [0, 0.18, 0.69],
            [0, 0.38, 0.7],
          ],
          [0.09, 0.065, 0],
        );
    }
  }
  for (const [k, s] of [-1, 1].entries()) {
    const w = limbs[k];
    if (rat) {
      rock(g, dark, [s * 0.215, 0.3, 0.34], [0.165, 0.2, 0.09], [0, s * 0.4, -s * 0.4]);
      rock(g, accent, [s * 0.23, 0.31, 0.39], [0.106, 0.14, 0.07]);
      rock(g, dark, [s * 0.178, 0.116, 0.555], [0.078, 0.082, 0.068]);
      rock(g, eye, [s * 0.19, 0.132, 0.585], [0.05, 0.05, 0.05]);
      rod(g, bone, [s * 0.04, -0.06, 0.74], [s * 0.04, -0.16, 0.75], 0.034, 0.021);
      for (const d of [-1, 1]) {
        rock(g, mid, [s * 0.25, -0.117, d * 0.35], [0.15, 0.2, d < 0 ? 0.22 : 0.12]);
        rock(limbs[d < 0 ? k : 1 - k], accent, [s * 0.23, -0.31, d * 0.35 + 0.08], [0.095, 0.065, 0.17]);
        rod(g, 0xeec49a, [s * 0.085, -0.04, 0.69], [s * 0.41, 0, 0.69 + d * 0.125], 0.014, 0.004, 4);
      }
    } else if (spider) {
      for (let j = 0; j < 4; j++) {
        const z = 0.35 - j * 0.21,
          x = 0.65 - 0.1 * Math.abs(j - 1.5);
        const l = limbs[(k + j) % 2];
        const knee: Point = [s * x, 0.29 + 0.08 * (j % 2), z * 1.63];
        line(
          l,
          dark,
          [[s * 0.16, 0.03, z], knee, [s * x * 1.52, -0.02, z * 2.13], [s * x * 1.6, -0.3, z * 2.3]],
          [0.073, 0.064, 0.046, 0.009],
        );
        rock(l, 0xc85c39, knee, [0.09, 0.09, 0.09]);
      }
      for (let j = 0; j < 3; j++)
        rock(
          g,
          eye,
          [s * (0.084 + 0.086 * j), 0.14, 0.575 - j * 0.048],
          [0.076 - j * 0.014, 0.075 - j * 0.014, 0.063],
        );
      line(
        g,
        bone,
        [
          [s * 0.145, 0, 0.5],
          [s * 0.18, -0.07, 0.68],
          [s * 0.085, -0.19, 0.74],
        ],
        [0.079, 0.055, 0],
      );
    } else if (bat) {
      rod(g, mid, [s * 0.18, 0.15, 0.3], [s * 0.36, 0.63, 0.19], 0.16, 0);
      rod(g, accent, [s * 0.187, 0.202, 0.398], [s * 0.33, 0.52, 0.255], 0.088, 0);
      rock(g, eye, [s * 0.135, 0.087, 0.541], [0.07, 0.042, 0.051], [0, 0, s * 0.32]);
      rod(g, bone, [s * 0.095, -0.1, 0.514], [s * 0.1, -0.24, 0.52], 0.042, 0);
      const wrist: Point = [s * 0.72, 0.17, 0.43];
      const fingers: Point[] = [
        [s * 1.57, 0, 0.13],
        [s * 1.2, 0, -0.48],
        [s * 0.67, 0, -0.69],
        [s * 0.14, 0, -0.52],
      ];
      line(w, mid, [[s * 0.13, 0, 0], wrist, [s * 0.81, 0.25, 0.55]], [0.105, 0.061, 0]);
      const vertices: number[] = [];
      for (const [j, p] of fingers.entries()) {
        const q = fingers[j + 1] ?? [s * 0.13, 0, 0];
        const m: Point = [(p[0] + q[0]) * 0.46, 0, (p[2] + q[2]) * 0.5 + 0.136];
        vertices.push(...[wrist, p, m, wrist, m, q].flat());
        line(w, mid, [wrist, p], [0.046, 0.012]);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
      geo.computeVertexNormals();
      w.add(new T.Mesh(geo, new T.MeshStandardMaterial({ color: 0x913d65, side: T.DoubleSide })));
    } else {
      rock(g, eye, [s * 0.17, 0.093, 0.46], [0.105, 0.136, 0.101], [0.24, 0, -s * 0.32]);
      line(
        g,
        dark,
        [
          [s * 0.1, 0.15, 0.43],
          [s * 0.23, 0.39, 0.55],
          [s * 0.36, 0.44, 0.76],
        ],
        [0.03, 0.023, 0.009],
      );
      rock(g, accent, [s * 0.36, 0.44, 0.76], [0.038, 0.038, 0.04]);
      rod(g, bone, [s * 0.14, -0.064, 0.45], [s * 0.066, -0.18, 0.64], 0.066, 0);
      for (let j = 0; j < 3; j++) {
        const z = 0.21 - j * 0.2;
        const leap = locust && j === 2;
        const knee: Point = [s * (leap ? 0.48 : 0.35), leap ? 0.33 : -0.16, leap ? -0.71 : z * 1.9];
        line(
          g,
          leap ? mid : dark,
          [[s * 0.14, 0, z], knee, [s * 0.47, -0.45, z * 1.6 + 0.08], [s * 0.51, -0.47, z * 1.6 - 0.08]],
          [leap ? 0.116 : 0.041, 0.039, 0.023, 0.006],
        );
        rock(g, accent, knee, [0.05, 0.05, 0.05]);
      }
      if (locust || ruin) rock(g, mid, [s * 0.135, 0.15, -0.44], [0.159, 0.15, 0.465], [0, -s * 0.17, 0]);
      const wing = ruin ? 0xd72a36 : locust ? 0xecce68 : 0xe7b2a8;
      plate(
        w,
        wing,
        [0, 0.12, 0],
        [
          [0.1, 0.12],
          [0.91, 0.22],
          [1.044, 0.12],
          [0.95, -0.095],
          [0.43, -0.24],
          [0.15, -0.11],
        ].map(([x, z]) => [x * s, z]),
        0.018,
        [PI / 2, 0, 0],
      );
      for (const [x, z] of [
        [0.91, 0.22],
        [0.95, -0.095],
        [0.43, -0.24],
      ])
        rod(w, ruin ? accent : mid, [s * 0.1, 0.134, 0.1], [x * s, 0.134, z], 0.024, 0.008, 5);
    }
  }
  finish();
  optimizeBipedGeometry(g);
  return g;
}

export function buildColony(id: Species, cue: number) {
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");
  joint(body, "Contact", [0, 0.18, 0.42]);
  const proto = individual(id);
  const [count, Idle, Walk] = species[id];
  const ruin = id === "ruin-swarm",
    bat = id === "bat-swarm",
    rat = id === "rat-swarm",
    ground = rat || id === "spider-swarm";
  const lengths = { Idle, Walk, Attack: cue * 0.002, Hit: ruin ? 0.55 : 0.52, Death: ruin ? 1.1 : 1.4 };
  const units = Array.from({ length: count }, (_, i) => {
    const unit = proto.clone();
    const left = unit.getObjectByName("Left")!,
      right = unit.getObjectByName("Right")!,
      tail = unit.getObjectByName("Tail");
    unit.traverse((n) => {
      if (n.name) n.name += "_" + i;
    });
    body.add(unit);
    const ring = ruin ? Math.floor(i / 10) : 0;
    const phase = ruin
      ? ((i % 10) * tau) / (ring === 2 ? 8 : 10) + ring
      : ground
        ? (tau * i) / (count - 1)
        : i * 2.4;
    const size =
      (ground ? (i === 0 ? (rat ? 0.235 : 0.21) : 0.119) : bat ? 0.114 : ruin ? 0.073 : 0.125) *
      (1 + 0.09 * cos(i * 4));
    unit.scale.setScalar(size);
    return { unit, left, right, tail, phase, ring, size };
  });
  function pose(name: string, t: number) {
    const walk = name === "Walk",
      death = name === "Death";
    const sweep = tau * t;
    const hit = name === "Hit" ? sin(PI * t) : 0;
    const attack = name === "Attack" ? sin(PI * t) ** 8 : 0;
    const recoil = name === "Attack" ? Math.max(0, sin(sweep)) ** 3 : 0;
    const fall = death ? T.MathUtils.smoothstep(t, 0.06, 0.91) : 0;
    body.position.set(0, 0, 0.51 * attack - 0.105 * recoil - 0.14 * hit);
    body.updateMatrixWorld(true);
    for (const [i, { unit, left, right, tail, phase, ring, size }] of units.entries()) {
      const beat = sweep * Math.round(lengths[name as keyof typeof lengths] * (bat ? 3 : 5)) + i * 1.7;
      const angle = phase + (ruin ? sweep * (ring === 1 ? -1 : 1) : 0.2 * sin(sweep + i));
      const radius =
        (ground ? (i === 0 ? 0 : 0.283) : ruin ? [0.29, 0.338, 0.237][ring] : 0.27 + 0.055 * cos(i * 2)) *
          (1 + 0.13 * hit - 0.23 * attack) +
        0.024 * sin(sweep * 2 + i);
      const level = ruin
        ? 0.2 * ring
        : ground
          ? 0
          : i * (bat ? 0.101 : id === "locust-swarm" ? 0.059 : 0.037);
      const stride = sin(beat) * (1 - fall);
      unit.position.set(
        sin(angle) * radius,
        ground
          ? size * (rat ? 0.37 : 0.3) + 0.009 * Math.abs(stride)
          : level * (1 - fall) + 0.033 * sin(sweep * 2 + i) * (1 - fall),
        cos(angle) * radius,
      );
      unit.rotation.order = "YXZ";
      unit.rotation.set(
        (ground ? -0.08 : 0.09) * stride - 0.32 * hit - 0.16 * attack,
        ruin
          ? angle + (PI / 2) * (ring === 1 ? -1 : 1)
          : ground && i
            ? angle * 0.82
            : sin(phase + sweep) * 0.6,
        fall * (i % 2 ? 1 : -1) * 0.21 + 0.14 * hit,
      );
      unit.scale.y = size * (ground ? (rat ? 1.15 : 1.39) : 1) * (1 - 0.84 * fall);
      if (ground) {
        // A raised sentinel in the centre, surrounded by smaller runners.
        if (i === 0) {
          const pitch = (rat ? -0.79 : 0.33) * (1 - fall) * (1 - attack * 0.78);
          unit.rotation.x += pitch;
          if (tail) tail.rotation.x = -pitch * 1.24;
        }
        unit.position.y = 0;
        unit.position.y = -new T.Box3().setFromObject(unit, true).min.y + 0.005 * Math.abs(stride);
      }
      if (ground) {
        left.position.z = stride * (walk ? 0.13 : 0.043);
        right.position.z = -left.position.z;
        if (tail) tail.rotation.y = sin(sweep * 2 + i) * 0.43;
      } else {
        left.rotation.z = -0.25 - stride * 0.72 - 0.89 * fall;
        right.rotation.z = -left.rotation.z;
      }
    }
    body.position.y = 0.004 - new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = bakeUndeadClips(root, pose, lengths, true);
  return { root, clips };
}
