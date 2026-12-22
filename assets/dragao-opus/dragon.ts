import * as T from "three";
import { blob, loft, membrane, Part, spike, type Influence, type Section, type Vec3 } from "./mesh";
import { SWATCH, type Swatch } from "./palette";

export const OPUS_MESH_NAME = "DragaoVermelhoOpus";

/** Ossos em ordem de hierarquia. `at` é a posição no espaço de ligação. */
const BONES: { name: string; parent?: string; at: Vec3 }[] = [
  { name: "root", at: [0, 0, 0] },
  { name: "hips", parent: "root", at: [0, 0.38, -0.1] },
  { name: "spine", parent: "hips", at: [0, 0.42, 0.06] },
  { name: "chest", parent: "spine", at: [0, 0.46, 0.2] },
  { name: "neck", parent: "chest", at: [0, 0.54, 0.3] },
  { name: "head", parent: "neck", at: [0, 0.62, 0.4] },
  { name: "jaw", parent: "head", at: [0, 0.55, 0.43] },
  { name: "Spell_Origin", parent: "head", at: [0, 0.57, 0.56] },
  { name: "wingL", parent: "chest", at: [0.12, 0.52, 0.1] },
  { name: "wingTipL", parent: "wingL", at: [0.18, 0.78, -0.04] },
  { name: "wingR", parent: "chest", at: [-0.12, 0.52, 0.1] },
  { name: "wingTipR", parent: "wingR", at: [-0.18, 0.78, -0.04] },
  { name: "foreUpperL", parent: "chest", at: [0.15, 0.4, 0.18] },
  { name: "foreLowerL", parent: "foreUpperL", at: [0.17, 0.22, 0.16] },
  { name: "forePawL", parent: "foreLowerL", at: [0.16, 0.05, 0.2] },
  { name: "foreUpperR", parent: "chest", at: [-0.15, 0.4, 0.18] },
  { name: "foreLowerR", parent: "foreUpperR", at: [-0.17, 0.22, 0.16] },
  { name: "forePawR", parent: "foreLowerR", at: [-0.16, 0.05, 0.2] },
  { name: "hindUpperL", parent: "hips", at: [0.15, 0.34, -0.12] },
  { name: "hindLowerL", parent: "hindUpperL", at: [0.18, 0.18, -0.08] },
  { name: "hindPawL", parent: "hindLowerL", at: [0.16, 0.05, -0.12] },
  { name: "hindUpperR", parent: "hips", at: [-0.15, 0.34, -0.12] },
  { name: "hindLowerR", parent: "hindUpperR", at: [-0.18, 0.18, -0.08] },
  { name: "hindPawR", parent: "hindLowerR", at: [-0.16, 0.05, -0.12] },
  { name: "tail1", parent: "hips", at: [0, 0.32, -0.24] },
  { name: "tail2", parent: "tail1", at: [0.1, 0.24, -0.36] },
  { name: "tail3", parent: "tail2", at: [0.22, 0.18, -0.34] },
  { name: "tail4", parent: "tail3", at: [0.26, 0.15, -0.22] },
  { name: "tail5", parent: "tail4", at: [0.2, 0.13, -0.12] },
];

export interface OpusDragon {
  root: T.Group;
  bones: T.Bone[];
  boneIndex: Map<string, number>;
  triangles: number;
}

function boneMap() {
  const bones: T.Bone[] = [];
  const byName = new Map<string, T.Bone>();
  const index = new Map<string, number>();
  for (const def of BONES) {
    const bone = new T.Bone();
    bone.name = def.name;
    const parent = def.parent ? byName.get(def.parent)! : null;
    const origin = parent ? BONES.find((b) => b.name === def.parent)!.at : ([0, 0, 0] as Vec3);
    bone.position.set(def.at[0] - origin[0], def.at[1] - origin[1], def.at[2] - origin[2]);
    parent?.add(bone);
    bones.push(bone);
    byName.set(def.name, bone);
    index.set(def.name, bones.length - 1);
  }
  return { bones, byName, index };
}

function inf(index: Map<string, number>, ...pairs: [string, number][]): Influence {
  return pairs.map(([name, w]) => [index.get(name)!, w]);
}

function section(
  c: Vec3,
  rx: number,
  ry: number,
  bones: Influence,
  top: Swatch = SWATCH.scale,
  bottom: Swatch = SWATCH.belly,
  flat = 0.78,
): Section {
  return { c, rx, ry, inf: bones, top, side: top, bottom, flat };
}

function body(part: Part, index: Map<string, number>) {
  const hips = inf(index, ["hips", 1]);
  const mid = inf(index, ["hips", 0.45], ["spine", 0.55]);
  const spine = inf(index, ["spine", 1]);
  const chest = inf(index, ["spine", 0.3], ["chest", 0.7]);
  const neck = inf(index, ["chest", 0.35], ["neck", 0.65]);
  loft(
    part,
    [
      section([0, 0.33, -0.24], 0.12, 0.11, hips),
      section([0, 0.36, -0.14], 0.22, 0.18, hips),
      section([0, 0.38, -0.02], 0.23, 0.185, mid),
      section([0, 0.42, 0.1], 0.22, 0.18, spine),
      section([0, 0.47, 0.2], 0.2, 0.175, chest),
      section([0, 0.52, 0.28], 0.145, 0.13, neck),
      section([0, 0.57, 0.35], 0.12, 0.11, inf(index, ["neck", 1])),
    ],
    16,
  );
  for (let i = 0; i < 4; i++) {
    blob(
      part,
      [0, 0.24, 0.16 - i * 0.1],
      [0.12, 0.035, 0.055],
      i % 2 ? SWATCH.belly : SWATCH.bellyLight,
      i < 2 ? chest : spine,
      10,
    );
  }
  for (let i = 0; i < 6; i++) {
    const z = 0.24 - i * 0.08;
    const y = 0.6 - i * 0.018;
    const bone = i < 2 ? "chest" : i < 4 ? "spine" : "hips";
    spike(
      part,
      [
        [0, y, z],
        [0, y + 0.08, z - 0.025],
        [0, y + 0.14, z - 0.055],
      ],
      [0.034, 0.02, 0.004],
      i % 2 ? SWATCH.spine : SWATCH.scaleDark,
      inf(index, [bone, 1]),
      6,
    );
  }
}

function head(part: Part, jaw: Part, index: Map<string, number>) {
  const h = inf(index, ["head", 1]);
  const neck = inf(index, ["neck", 0.35], ["head", 0.65]);
  loft(
    part,
    [
      section([0, 0.6, 0.34], 0.12, 0.11, neck),
      section([0, 0.65, 0.42], 0.19, 0.16, h, SWATCH.scale, SWATCH.belly, 0.88),
      section([0, 0.64, 0.5], 0.16, 0.125, h, SWATCH.scale, SWATCH.bellyLight, 0.82),
      section([0, 0.615, 0.56], 0.11, 0.085, h, SWATCH.highlight, SWATCH.bellyLight, 0.78),
      section([0, 0.6, 0.59], 0.07, 0.055, h, SWATCH.highlight, SWATCH.bellyLight, 0.75),
    ],
    16,
  );
  for (const s of [-1, 1]) {
    blob(part, [s * 0.145, 0.69, 0.5], [0.062, 0.052, 0.04], SWATCH.scaleDark, h, 10);
    blob(part, [s * 0.158, 0.688, 0.518], [0.046, 0.04, 0.026], SWATCH.eye, h, 10);
    blob(part, [s * 0.172, 0.688, 0.532], [0.014, 0.03, 0.012], SWATCH.pupil, h, 8);
    blob(part, [s * 0.045, 0.612, 0.575], [0.016, 0.012, 0.012], SWATCH.nostril, h, 8);
    spike(
      part,
      [
        [s * 0.09, 0.76, 0.4],
        [s * 0.13, 0.86, 0.26],
        [s * 0.12, 0.94, 0.12],
        [s * 0.08, 0.99, 0.0],
      ],
      [0.042, 0.03, 0.016, 0.004],
      SWATCH.horn,
      h,
      8,
    );
    for (let i = 0; i < 3; i++) {
      const y = 0.64 - i * 0.045;
      spike(
        part,
        [
          [s * 0.16, y, 0.42],
          [s * 0.24, y - 0.01, 0.34 - i * 0.02],
          [s * 0.3, y - 0.035, 0.26 - i * 0.02],
        ],
        [0.026, 0.016, 0.003],
        i === 1 ? SWATCH.horn : SWATCH.hornDark,
        h,
        6,
      );
    }
    spike(
      part,
      [
        [s * 0.07, 0.74, 0.52],
        [s * 0.14, 0.76, 0.45],
        [s * 0.18, 0.74, 0.38],
      ],
      [0.02, 0.014, 0.003],
      SWATCH.scaleDark,
      h,
      6,
    );
    for (const z of [0.5, 0.545, 0.575]) {
      spike(
        part,
        [
          [s * 0.055, 0.575, z],
          [s * 0.055, 0.545, z + 0.004],
        ],
        [0.011, 0.002],
        SWATCH.tooth,
        h,
        5,
      );
    }
  }
  spike(
    part,
    [
      [0, 0.76, 0.48],
      [0, 0.84, 0.4],
      [0, 0.89, 0.32],
    ],
    [0.024, 0.014, 0.003],
    SWATCH.horn,
    h,
    6,
  );

  const j = inf(index, ["jaw", 1]);
  loft(
    jaw,
    [
      section([0, 0.545, 0.4], 0.13, 0.055, j, SWATCH.scaleDark, SWATCH.belly, 0.62),
      section([0, 0.525, 0.5], 0.12, 0.048, j, SWATCH.scaleDark, SWATCH.bellyLight, 0.62),
      section([0, 0.515, 0.57], 0.075, 0.032, j, SWATCH.scaleDark, SWATCH.bellyLight, 0.62),
    ],
    12,
  );
  blob(jaw, [0, 0.548, 0.52], [0.08, 0.014, 0.07], SWATCH.mouth, j, 8);
  for (const s of [-1, 1]) {
    for (const z of [0.5, 0.545, 0.575]) {
      spike(
        jaw,
        [
          [s * 0.05, 0.545, z],
          [s * 0.05, 0.575, z],
        ],
        [0.01, 0.002],
        SWATCH.tooth,
        j,
        5,
      );
    }
  }
}

function wing(part: Part, index: Map<string, number>, side: 1 | -1) {
  const tag = side > 0 ? "L" : "R";
  const shoulder = inf(index, [`wing${tag}`, 1]);
  const tip = inf(index, [`wing${tag}`, 0.3], [`wingTip${tag}`, 0.7]);
  const s = side;
  spike(
    part,
    [
      [s * 0.12, 0.52, 0.12],
      [s * 0.2, 0.64, 0.02],
      [s * 0.16, 0.78, -0.08],
    ],
    [0.05, 0.036, 0.026],
    SWATCH.scaleDark,
    shoulder,
    8,
  );
  const fingers: Vec3[][] = [
    [
      [s * 0.16, 0.78, -0.08],
      [s * 0.18, 0.9, -0.12],
      [s * 0.14, 0.98, -0.16],
    ],
    [
      [s * 0.16, 0.78, -0.08],
      [s * 0.12, 0.86, -0.18],
      [s * 0.08, 0.9, -0.24],
    ],
    [
      [s * 0.16, 0.78, -0.08],
      [s * 0.1, 0.74, -0.2],
      [s * 0.06, 0.68, -0.26],
    ],
  ];
  for (const finger of fingers) {
    spike(part, finger, [0.02, 0.012, 0.003], SWATCH.hornDark, tip, 6);
  }
  const panels: [Vec3[], Vec3[]][] = [
    [
      [
        [s * 0.12, 0.52, 0.1],
        [s * 0.2, 0.64, 0.02],
        [s * 0.16, 0.78, -0.08],
        [s * 0.14, 0.98, -0.16],
      ],
      [
        [s * 0.1, 0.48, -0.02],
        [s * 0.14, 0.58, -0.1],
        [s * 0.12, 0.72, -0.16],
        [s * 0.08, 0.9, -0.24],
      ],
    ],
    [
      fingers[0],
      [
        [s * 0.16, 0.78, -0.08],
        [s * 0.1, 0.8, -0.2],
        [s * 0.08, 0.9, -0.24],
      ],
    ],
    [
      fingers[1],
      [
        [s * 0.16, 0.78, -0.08],
        [s * 0.08, 0.7, -0.22],
        [s * 0.06, 0.68, -0.26],
      ],
    ],
  ];
  for (const [lead, trail] of panels) {
    membrane(part, lead, trail, (u) => (u < 0.35 ? shoulder : tip), SWATCH.membrane, 7);
  }
}

function leg(part: Part, index: Map<string, number>, side: 1 | -1, front: boolean) {
  const names = front
    ? { u: `foreUpper${side > 0 ? "L" : "R"}`, l: `foreLower${side > 0 ? "L" : "R"}`, p: `forePaw${side > 0 ? "L" : "R"}` }
    : { u: `hindUpper${side > 0 ? "L" : "R"}`, l: `hindLower${side > 0 ? "L" : "R"}`, p: `hindPaw${side > 0 ? "L" : "R"}` };
  const x = side * 0.17;
  const zHip = front ? 0.18 : -0.12;
  const zKnee = front ? 0.16 : -0.08;
  const zPaw = front ? 0.2 : -0.12;
  const hipY = front ? 0.4 : 0.34;
  loft(
    part,
    [
      section([x * 0.85, hipY, zHip], front ? 0.11 : 0.12, front ? 0.11 : 0.125, inf(index, [names.u, 1]), SWATCH.scale, SWATCH.scaleDark),
      section([x, (hipY + 0.22) / 2 + 0.03, (zHip + zKnee) / 2], 0.092, 0.096, inf(index, [names.u, 0.55], [names.l, 0.45]), SWATCH.scale, SWATCH.scaleDark),
      section([x, 0.22, zKnee], 0.078, 0.082, inf(index, [names.l, 1]), SWATCH.scale, SWATCH.scaleDark),
      section([x, 0.1, (zKnee + zPaw) / 2], 0.062, 0.062, inf(index, [names.l, 0.5], [names.p, 0.5]), SWATCH.scale, SWATCH.scaleDark),
      section([x, 0.038, zPaw], 0.082, 0.042, inf(index, [names.p, 1]), SWATCH.scaleDark, SWATCH.scaleDark, 0.4),
    ],
    10,
  );
  for (let i = -1; i <= 1; i++) {
    const tx = x + i * 0.032;
    spike(
      part,
      [
        [tx, 0.028, zPaw + 0.035],
        [tx + i * 0.008, 0.016, zPaw + 0.075],
        [tx + i * 0.012, 0.006, zPaw + 0.11],
      ],
      [0.016, 0.011, 0.002],
      SWATCH.claw,
      inf(index, [names.p, 1]),
      5,
    );
  }
}

function tail(part: Part, index: Map<string, number>) {
  const pts: { c: Vec3; r: number; bone: string }[] = [
    { c: [0, 0.32, -0.22], r: 0.125, bone: "hips" },
    { c: [0.02, 0.28, -0.3], r: 0.105, bone: "tail1" },
    { c: [0.1, 0.22, -0.36], r: 0.084, bone: "tail2" },
    { c: [0.2, 0.18, -0.34], r: 0.064, bone: "tail3" },
    { c: [0.26, 0.155, -0.24], r: 0.048, bone: "tail4" },
    { c: [0.22, 0.14, -0.14], r: 0.032, bone: "tail5" },
    { c: [0.14, 0.135, -0.1], r: 0.016, bone: "tail5" },
  ];
  loft(
    part,
    pts.map((p, i) => {
      const next = pts[Math.min(pts.length - 1, i + 1)].bone;
      return section(p.c, p.r, p.r * 0.88, inf(index, [p.bone, 0.7], [next, 0.3]), SWATCH.scale, SWATCH.belly, 0.88);
    }),
    12,
  );
  for (let i = 1; i < 5; i++) {
    const p = pts[i];
    spike(
      part,
      [
        [p.c[0], p.c[1] + p.r * 0.7, p.c[2]],
        [p.c[0], p.c[1] + p.r * 0.7 + 0.05, p.c[2] - 0.02],
        [p.c[0], p.c[1] + p.r * 0.7 + 0.08, p.c[2] - 0.04],
      ],
      [0.018, 0.01, 0.003],
      SWATCH.spine,
      inf(index, [p.bone, 1]),
      5,
    );
  }
  spike(
    part,
    [
      [0.14, 0.135, -0.1],
      [0.11, 0.155, -0.04],
      [0.09, 0.19, 0.0],
    ],
    [0.024, 0.014, 0.003],
    SWATCH.spine,
    inf(index, ["tail5", 1]),
    6,
  );
}

function skinned(part: Part, name: string, skeleton: T.Skeleton, material: T.Material) {
  const mesh = new T.SkinnedMesh(part.geometry(), material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.bind(skeleton);
  return mesh;
}

export function createOpusDragon(material: T.Material): OpusDragon {
  const { bones, byName, index } = boneMap();
  const root = new T.Group();
  root.name = "dragao-opus";
  root.add(bones[0]);
  root.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);

  const parts: [string, Part][] = [];
  const add = (name: string, fill: (part: Part) => void) => {
    const part = new Part();
    fill(part);
    parts.push([name, part]);
  };
  add("Corpo", (p) => body(p, index));
  const headPart = new Part();
  const jawPart = new Part();
  head(headPart, jawPart, index);
  parts.push(["Cabeca", headPart], ["Mandibula", jawPart]);
  add("AsaL", (p) => wing(p, index, 1));
  add("AsaR", (p) => wing(p, index, -1));
  add("PataFL", (p) => leg(p, index, 1, true));
  add("PataFR", (p) => leg(p, index, -1, true));
  add("PataHL", (p) => leg(p, index, 1, false));
  add("PataHR", (p) => leg(p, index, -1, false));
  add("Cauda", (p) => tail(p, index));

  let triangles = 0;
  for (const [name, part] of parts) {
    triangles += part.triangles;
    root.add(skinned(part, name, skeleton, material));
  }
  void byName;
  return { root, bones, boneIndex: index, triangles };
}
