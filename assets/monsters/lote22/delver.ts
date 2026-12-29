import * as T from "three";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const { sin, cos, PI } = Math;
const tau = 2 * PI;
const sides = [-1, 1];
const skin = 0x49647a,
  fold = 0x253447,
  shell = 0x254956,
  crest = 0x549497;
const bone = 0xffdfa1,
  ochre = 0xb26a32,
  black = 0x110e20;

// Elliptical cross sections along the spine. Offset the keel toward the tail.
type Section = [
  z: number,
  y: number,
  width: number,
  height: number,
  shade: number,
];
function mantle(node: T.Group, rings: Section[], keel = 0) {
  const pos: number[] = [],
    rgb: number[] = [],
    index: number[] = [];
  const n = 24;
  for (const [row, [z, y, w, h, tint]] of rings.entries()) {
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n,
        ridge = Math.pow(Math.max(0, sin(a)), 8);
      pos.push(w * cos(a), y + h * (sin(a) + ridge * keel), z - keel * ridge);
      const shade = new T.Color(tint).multiplyScalar(
        0.76 + 0.24 * sin(a) + 0.18 * ridge,
      );
      rgb.push(...shade.toArray());
      const j = row * n + i,
        k = row * n + ((i + 1) % n);
      if (row) index.push(j - n, k - n, j, j, k - n, k);
    }
  }
  const g = new T.BufferGeometry();
  g.setIndex(index);
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  node.add(
    new T.Mesh(
      g,
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.49,
        metalness: 0.12,
        side: T.DoubleSide,
      }),
    ),
  );
}

export function buildDelver(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const slime = lit(0xb1ed3c),
    iris = lit(0xffac18),
    glint = lit(0xfff2ae);
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");
  const head = joint(body, "Head", [0, 1.13, 0.28]);
  const jaw = joint(head, "Jaw", [0, -0.17, 0.17]);
  const tail = joint(body, "Tail", [0, 0.24, -0.6]);
  const oval = (
    g: T.Group,
    c: number,
    p: Point,
    r: Point,
    rot: Point = [0, 0, 0],
  ) => rock(g, c, p, r, rot, Math.max(...r) > 0.107);
  // Broad creeping foot, raised throat and a tapering, flexible tail.
  mantle(body, [
    [-1, 0.27, 0, 0, fold],
    [-0.85, 0.36, 0.42, 0.35, fold],
    [-0.48, 0.49, 0.66, 0.49, skin],
    [-0.13, 0.65, 0.74, 0.65, skin],
    [0.14, 0.74, 0.71, 0.74, skin],
    [0.43, 0.77, 0.61, 0.74, skin],
    [0.68, 0.84, 0.47, 0.65, fold],
    [0.81, 1.01, 0.29, 0.39, fold],
    [0.83, 1.12, 0, 0, fold],
  ]);
  mantle(tail, [
    [-0.81, -0.15, 0, 0, fold],
    [-0.66, -0.09, 0.22, 0.14, skin],
    [-0.42, 0.02, 0.38, 0.26, skin],
    [-0.15, 0.15, 0.51, 0.38, skin],
    [0.15, 0.17, 0.48, 0.34, fold],
    [0.25, 0.2, 0, 0, fold],
  ]);
  for (let i = 0; i < 6; i++) {
    const z = 0.36 - i * 0.227,
      r = 1 - i * 0.082,
      y = 1.13 - i * 0.115 - i * i * 0.019;
    const g = i >= 4 ? tail : body;
    const d = z + (i >= 4 ? 0.6 : 0),
      h = y - (i >= 4 ? 0.24 : 0);
    mantle(
      g,
      [
        [d - 0.44 * r, h - 0.23 * r, 0, 0, fold],
        [d - 0.37 * r, h - 0.13 * r, 0.77 * r, 0.38 * r, fold],
        [d - 0.335 * r, h - 0.105 * r, 0.8 * r, 0.41 * r, crest],
        [d - 0.28 * r, h - 0.08 * r, 0.79 * r, 0.42 * r, shell],
        [d - 0.08 * r, h, 0.7 * r, 0.42 * r, shell],
        [d + 0.12 * r, h, 0.45 * r, 0.31 * r, fold],
        [d + 0.18 * r, h, 0, 0, fold],
      ],
      0.132 * r,
    );
    for (const s of sides) {
      const x = s * 0.53 * r;
      rod(
        g,
        ochre,
        [x, h + 0.21 * r, d - 0.18 * r],
        [s * 0.62 * r, h + 0.4 * r, d - 0.47 * r],
        0.109 * r,
        0.008,
        6,
      );
      oval(
        g,
        slime,
        [s * 0.736 * r, h - 0.12 * r, d - 0.17 * r],
        [0.056 * r, 0.062 * r, 0.117 * r],
        [0.25, 0, 0],
      );
    }
  }
  for (let i = 0; i < 5; i++) {
    oval(
      body,
      i === 0 ? fold : 0x88736b,
      [0, 0.17 + i * 0.155, 0.43 + i * 0.067],
      [0.48 + i * 0.017, 0.126, 0.226],
      [-0.2, 0, 0],
    );
  }
  // Hood, recessed maw and stone-crushing dentition.
  mantle(
    head,
    [
      [-0.41, 0.12, 0, 0, fold],
      [-0.23, 0.17, 0.54, 0.43, fold],
      [0.07, 0.17, 0.72, 0.55, shell],
      [0.27, 0.16, 0.74, 0.54, crest],
      [0.37, 0.13, 0.68, 0.49, shell],
      [0.53, 0.07, 0.54, 0.35, skin],
      [0.63, 0.04, 0, 0, fold],
    ],
    0.12,
  );
  oval(head, fold, [0, -0.01, 0.49], [0.595, 0.399, 0.334]);
  oval(head, 0x753f46, [0, -0.035, 0.63], [0.52, 0.318, 0.243]);
  oval(head, black, [0, -0.048, 0.677], [0.49, 0.274, 0.23]);
  oval(jaw, skin, [0, -0.131, 0.415], [0.51, 0.156, 0.355]);
  oval(jaw, 0x864647, [0, -0.056, 0.493], [0.457, 0.098, 0.308]);
  for (let i = -5; i <= 5; i++) {
    const t = i / 5,
      x = t * 0.415,
      z = 0.895 - 0.108 * t * t,
      y = 0.157 - 0.135 * t * t;
    rod(
      head,
      bone,
      [x, y, z - 0.03],
      [x * 0.93, y - (i % 2 ? 0.178 : 0.115), z + 0.055],
      0.055,
      0.003,
      6,
    );
    rod(
      jaw,
      0xecc58c,
      [x, -0.056, 0.748 - 0.115 * t * t],
      [x * 0.93, 0.043 + 0.043 * (i % 2 === 0 ? 1 : 0), 0.785 - 0.108 * t * t],
      0.049,
      0.003,
      6,
    );
  }
  // Split crown and rows of acid pores stay visible from the overhead camera.
  for (const s of sides) {
    for (let i = 0; i < 4; i++) {
      const x = s * (0.158 + 0.093 * i);
      const y = 0.672 - 0.043 * i;
      oval(
        head,
        shell,
        [x, y, 0.111],
        [0.085, 0.071, 0.259],
        [0.23, -s * 0.38, 0],
      );
      oval(
        head,
        crest,
        [x, y + 0.028, 0.101],
        [0.052, 0.058, 0.186],
        [0.23, -s * 0.38, 0],
      );
      oval(
        head,
        slime,
        [x + s * 0.036, y + 0.069, -0.006],
        [0.033, 0.027, 0.053],
      );
    }
    for (let i = 0; i < 4; i++) {
      const r = 1 - i * 0.082,
        z = 0.36 - i * 0.227,
        y = 1.13 - i * 0.115 - i * i * 0.019;
      const x = s * 0.306 * r;
      oval(
        body,
        fold,
        [x, y + 0.278 * r, z - 0.311 * r],
        [0.09 * r, 0.061 * r, 0.105 * r],
        [-0.49, 0, -s * 0.32],
      );
      oval(
        body,
        slime,
        [x, y + 0.316 * r, z - 0.319 * r],
        [0.055 * r, 0.041 * r, 0.06 * r],
      );
    }
  }
  const arms: { arm: T.Group; paddle: T.Group; s: number }[] = [];
  for (const s of sides) {
    const label = s > 0 ? "L" : "R";
    oval(
      head,
      fold,
      [s * 0.339, 0.265, 0.51],
      [0.259, 0.177, 0.146],
      [0, 0.35 * s, 0.28 * s],
    );
    oval(
      head,
      iris,
      [s * 0.351, 0.261, 0.58],
      [0.155, 0.095, 0.105],
      [0, 0.37 * s, 0.3 * s],
    );
    oval(
      head,
      black,
      [s * 0.373, 0.26, 0.674],
      [0.027, 0.078, 0.019],
      [0, 0.32 * s, 0.13 * s],
    );
    oval(head, glint, [s * 0.326, 0.3, 0.679], [0.021, 0.021, 0.015]);
    oval(
      head,
      shell,
      [s * 0.326, 0.411, 0.475],
      [0.374, 0.117, 0.185],
      [0, 0.33 * s, 0.39 * s],
    );
    rod(
      head,
      crest,
      [s * 0.057, 0.318, 0.652],
      [s * 0.607, 0.548, 0.386],
      0.041,
      0.073,
      7,
    );
    // Swept temple horns and mineral ridges.
    rod(
      head,
      ochre,
      [s * 0.494, 0.379, 0.25],
      [s * 0.71, 0.599, 0.045],
      0.16,
      0.098,
      7,
    );
    rod(
      head,
      bone,
      [s * 0.71, 0.599, 0.045],
      [s * 0.788, 0.737, -0.213],
      0.101,
      0.003,
      7,
    );
    for (let i = 0; i < 3; i++) {
      oval(
        head,
        i === 0 ? crest : shell,
        [s * (0.547 + 0.032 * i), 0.093 - i * 0.116, 0.315 - i * 0.079],
        [0.115, 0.121, 0.257],
        [0.42, s * 0.24, 0],
      );
      oval(
        head,
        slime,
        [s * (0.642 + 0.032 * i), 0.087 - i * 0.116, 0.347 - i * 0.079],
        [0.028, 0.034, 0.095],
        [0.42, s * 0.24, 0],
      );
    }
    rod(
      head,
      ochre,
      [s * 0.459, 0.085, 0.676],
      [s * 0.502, -0.14, 0.87],
      0.11,
      0.071,
      8,
    );
    rod(
      head,
      bone,
      [s * 0.502, -0.14, 0.87],
      [s * 0.407, -0.332, 0.981],
      0.072,
      0.001,
      8,
    );
    for (let i = 0; i < 3; i++) {
      const x = s * (0.18 + 0.118 * i);
      oval(jaw, slime, [x, -0.123, 0.736 - 0.039 * i], [0.066, 0.052, 0.054]);
      const len = i === 1 ? 0.196 : 0.089;
      rod(
        jaw,
        slime,
        [x, -0.12, 0.74 - 0.039 * i],
        [x, -0.12 - len, 0.74 - 0.039 * i],
        0.04,
        0.011,
      );
      oval(
        jaw,
        slime,
        [x, -0.12 - len, 0.74 - 0.039 * i],
        [0.024, 0.037, 0.024],
      );
    }
    // Muscular shoulder with an independently folding shovel.
    const arm = joint(body, "Flipper" + label, [s * 0.568, 0.798, 0.067]);
    const paddle = joint(arm, "Scoop" + label, [s * 0.443, -0.276, 0.282]);
    oval(
      arm,
      skin,
      [s * 0.207, -0.107, 0.117],
      [0.302, 0.344, 0.421],
      [0.32, s * 0.72, 0],
    );
    oval(arm, shell, [s * 0.228, 0.078, 0.059], [0.344, 0.303, 0.375]);
    oval(arm, crest, [s * 0.273, 0.105, 0.052], [0.328, 0.279, 0.3]);
    rod(
      arm,
      ochre,
      [s * 0.29, 0.22, 0.01],
      [s * 0.523, 0.449, -0.14],
      0.128,
      0.005,
      7,
    );
    oval(paddle, fold, [0, -0.081, 0.182], [0.332, 0.249, 0.46], [0.37, 0, 0]);
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.195,
        z = i === 0 ? 0.69 : 0.578;
      oval(
        paddle,
        shell,
        [x, 0.002, 0.29],
        [0.139, 0.167, 0.35],
        [0.36, i * 0.14, 0],
      );
      rod(
        paddle,
        crest,
        [x, 0.148, 0.101],
        [x * 1.18, -0.047, z - 0.12],
        0.043,
        0.02,
        6,
      );
      rod(
        paddle,
        ochre,
        [x, -0.14, z - 0.22],
        [x * 1.21, -0.179, z],
        0.132,
        0.083,
        7,
      );
      rod(
        paddle,
        bone,
        [x * 1.21, -0.179, z],
        [x * 1.18, -0.371, z + 0.139],
        0.084,
        0.003,
        7,
      );
      oval(paddle, slime, [x, -0.035, z - 0.184], [0.046, 0.036, 0.067]);
    }
    arms.push({ arm, paddle, s });
  }
  finish();
  optimizeBipedGeometry(root);
  function pose(name: string, t: number) {
    const walk = name === "Walk",
      cycle = walk || name === "Idle" ? tau * t : 0;
    const ease = (a: number, b: number) => T.MathUtils.smoothstep(t, a, b);
    const pulse = (a: number, b: number, c: number) =>
      ease(a, b) * (1 - ease(b, c));
    const load = name === "Attack" ? pulse(0, 0.28, 0.5) : 0;
    const slam = name === "Attack" ? pulse(0.29, 0.5, 0.89) : 0;
    const hit = name === "Hit" ? pulse(0, 0.24, 1) : 0;
    const fall = name === "Death" ? ease(0.14, 0.83) : 0;
    body.position.set(0, 0, 0.235 * slam - 0.103 * load - 0.097 * hit);
    body.scale.set(1 + 0.06 * fall, 1 - 0.46 * fall + 0.013 * sin(cycle), 1);
    head.rotation.set(
      -0.045 -
        0.12 * load +
        0.245 * slam -
        0.19 * hit +
        0.48 * fall +
        0.036 * sin(cycle),
      0.057 * sin(cycle) + 0.2 * hit,
      0.16 * fall,
    );
    head.position.set(
      0,
      1.13 + 0.069 * load - 0.14 * slam - 0.128 * fall,
      0.28 + 0.113 * slam - 0.09 * hit,
    );
    jaw.rotation.x =
      0.087 + 0.056 * sin(cycle) + 0.326 * load + 0.175 * hit + 0.123 * fall;
    tail.rotation.y =
      (walk ? 0.3 : 0.09) * sin(cycle) - 0.28 * hit + 0.31 * fall;
    for (const { arm, paddle, s } of arms) {
      const step = walk ? s * sin(cycle) : 0;
      arm.position.set(
        s * 0.568,
        0.562 + 0.245 * load + 0.115 * Math.max(0, step) - 0.105 * slam,
        0.067 + 0.35 * slam + 0.128 * step,
      );
      arm.rotation.set(
        -0.98 * load -
          0.155 * slam -
          0.32 * hit -
          0.31 * Math.max(0, step) -
          0.041 * sin(cycle),
        s * (0.29 * load - 0.42 * slam + 0.18 * step + 0.17 * fall),
        s * (0.32 * load - 0.15 * fall),
      );
      paddle.rotation.x =
        -0.36 * load + 0.194 * slam - 0.19 * step + 0.13 * hit;
    }
    root.updateMatrixWorld(true);
    body.position.y -= new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = bakeUndeadClips(
    root,
    pose,
    {
      Idle: 2.6,
      Walk: 1.24,
      Attack: impactCueMs * 0.002,
      Hit: 0.52,
      Death: 1.4,
    },
    true,
  );
  return { root, clips };
}
