import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { GIANTS } from "../../../lib/minis/gigantes";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animate } from "./motion";

const sides = [-1, 1];
const ink = 0x251b27,
  hide = 0x693b2c,
  leather = 0x9b5731,
  brass = 0xf0ad47,
  steel = 0x465367,
  edge = 0x9cbbcc,
  ivory = 0xffe6af;
function creature(id: string) {
  const hill = id === "hill-giant",
    stone = id === "stone-giant",
    frost = id === "frost-giant",
    fire = id === "fire-giant";
  const { rock, box, rod, plate, curl, lit, finish } = sculpt();
  const skin = hill ? 0xc3824a : stone ? 0x9195a3 : frost ? 0x58a6cc : 0x593c43;
  const shadow = hill
    ? 0x995032
    : stone
      ? 0x5d647c
      : frost
        ? 0x306292
        : 0x382633;
  const hair = hill ? 0x5d301f : stone ? 0x474453 : frost ? 0xf7fcff : 0xf3471b;
  const accent = hill
    ? 0x9a3921
    : stone
      ? 0x148884
      : frost
        ? 0x204485
        : 0xa21c19;
  const trim = stone ? 0x6cddbd : frost ? 0x9bebff : brass;
  const eye = lit(
    frost ? 0xcaffff : fire ? 0xffb321 : stone ? 0x7effd5 : 0xffce5c,
  );
  const root = new T.Group();
  root.name = "Root";
  const frame = joint(root, "Pose"),
    body = joint(frame, "Torso"),
    head = joint(body, "Head");
  const hip = stone ? 0.805 : hill ? 0.615 : 0.712,
    width = hill ? 0.46 : stone ? 0.31 : fire ? 0.43 : 0.39;
  const shoulder = stone ? 0.665 : hill ? 0.54 : 0.615;
  const depth = hill ? 0.367 : stone ? 0.213 : 0.28;
  const cloth = fire ? 0x323244 : hill ? 0x60351f : frost ? 0x523e42 : 0x483649;
  const oval = (
    n: T.Group,
    c: number,
    p: Point,
    s: Point,
    rot: Point = [0, 0, 0],
  ) => rock(n, c, p, s, rot, true);
  const band = (
    n: T.Group,
    c: number,
    y: number,
    r: number,
    h: number,
    z = 0,
  ) => rod(n, c, [0, y - h / 2, z], [0, y + h / 2, z], r, r, 10);
  // A broad waist or a long rib cage gives each lineage its own profile.
  oval(body, cloth, [0, 0.02, 0], [width * 0.96, 0.22, depth * 0.94]);
  oval(
    body,
    fire ? steel : skin,
    [0, 0.35, 0],
    [width * 1.08, shoulder * 0.73, depth * 1.04],
  );
  oval(
    body,
    fire ? steel : skin,
    [0, shoulder - 0.083, 0],
    [width * 1.23, 0.245, depth],
  );
  if (hill) oval(body, skin, [0, 0.205, 0.067], [0.483, 0.342, 0.39]);
  if (fire) {
    for (let i = 0; i < 3; i++)
      box(
        body,
        i === 2 ? 0x515266 : cloth,
        [0, 0.23 + i * 0.145, 0],
        [0.75 + i * 0.082, 0.233, 0.54 + i * 0.034],
        [0, 0, 0],
        0.08,
      );
    for (const s of sides) {
      rod(body, brass, [0, 0.32, 0.32], [s * 0.365, 0.546, 0.277], 0.023);
      rod(body, ink, [0, 0.295, 0.318], [s * 0.36, 0.52, 0.284], 0.011);
    }
    box(body, brass, [0, 0.457, 0.331], [0.15, 0.15, 0.05], [0, 0, 0.785]);
    box(body, accent, [0, 0.457, 0.36], [0.097, 0.097, 0.04], [0, 0, 0.785]);
  } else {
    const strap = hill ? hide : stone ? accent : cloth;
    for (const s of frost ? sides : [1]) {
      const a: Point = [s * width * 0.83, shoulder + 0.025, 0.12],
        b: Point = [s * 0.04, 0.39, depth + (hill ? 0.055 : 0.011)],
        c: Point = [-s * width * 0.66, 0.107, depth * 0.8 + (hill ? 0.085 : 0)];
      rod(body, strap, a, b, 0.088);
      rod(body, strap, b, c, 0.088);
      if (!frost)
        for (let j = 1; j <= 3; j++)
          oval(
            body,
            trim,
            [
              a[0] + ((b[0] - a[0]) * j) / 4,
              a[1] + ((b[1] - a[1]) * j) / 4,
              a[2] + ((b[2] - a[2]) * j) / 4 + 0.081,
            ],
            [0.019, 0.019, 0.013],
          );
    }
  }
  // Skirt panels, belt and buckle.
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.56;
    box(
      body,
      i === 0 ? accent : cloth,
      [Math.sin(a) * width * 0.8, -0.071, Math.cos(a) * depth * 0.94],
      [width * 0.54, 0.32 - Math.abs(i) * 0.045, 0.075],
      [-0.18, a, 0],
    );
  }
  oval(body, ink, [0, 0.053, 0], [width * 1.04, 0.125, depth * 1.12]);
  box(body, hide, [0, 0.06, depth * 0.95], [width * 1.42, 0.127, 0.105]);
  box(body, trim, [0, 0.067, depth + 0.057], [0.191, 0.127, 0.06]);
  box(body, cloth, [0, 0.067, depth + 0.093], [0.113, 0.063, 0.025]);
  band(body, shadow, shoulder + 0.074, 0.184, 0.24);
  if (stone) {
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.39;
      oval(
        body,
        i % 2 ? 0x026966 : trim,
        [
          0.31 * Math.sin(a),
          shoulder + 0.005 - 0.065 * Math.cos(a),
          0.238 * Math.cos(a),
        ],
        [0.058, 0.068, 0.044],
      );
    }
    box(body, brass, [0, 0.508, 0.279], [0.105, 0.105, 0.043], [0, 0, 0.785]);
  }
  // Blocky face, sculpted brows and readable eyes, even at board scale.
  head.position.set(0, shoulder + (stone ? 0.35 : 0.313), hill ? 0.117 : 0.06);
  head.scale.set(stone ? 0.86 : hill ? 1.06 : 1, stone ? 1.09 : 1, 1);
  box(head, skin, [0, 0.012, 0], [0.558, 0.505, 0.486], [0, 0, 0], 0.144);
  oval(head, skin, [0, 0.15, -0.02], [0.297, 0.199, 0.266]);
  box(
    head,
    shadow,
    [0, -0.141, 0.095],
    [0.445, 0.225, 0.354],
    [0, 0, 0],
    0.081,
  );
  box(head, skin, [0, -0.194, 0.155], [0.41, 0.144, 0.276], [0, 0, 0], 0.062);
  box(
    head,
    ink,
    [0, -0.126, 0.286],
    [0.29, 0.047, 0.032],
    [0, 0, hill ? -0.12 : 0],
  );
  for (const s of sides) {
    oval(
      head,
      skin,
      [s * 0.278, -0.021, 0],
      [0.076, 0.103, 0.068],
      [0, 0, -s * 0.33],
    );
    box(
      head,
      shadow,
      [s * 0.125, 0.032, 0.235],
      [0.168, 0.115, 0.056],
      [0, 0, s * 0.25],
    );
    oval(head, ink, [s * 0.111, 0.016, 0.264], [0.062, 0.07, 0.033]);
    oval(head, eye, [s * 0.102, 0.016, 0.295], [0.028, 0.038, 0.015]);
    box(
      head,
      stone ? 0x515367 : hair,
      [s * 0.122, 0.087, 0.265],
      [0.228, 0.066, 0.085],
      [0, s * 0.195, s * (fire ? 0.37 : 0.295)],
    );
    if (hill || stone) {
      rod(
        head,
        ivory,
        [s * 0.112, -0.157, 0.303],
        [s * 0.133, -0.094, 0.313],
        0.026,
        0.008,
        5,
      );
    }
    if (!fire)
      oval(head, trim, [s * 0.308, -0.103, 0.046], [0.032, 0.052, 0.032]);
  }
  rock(
    head,
    skin,
    [0, -0.04, 0.293],
    [hill ? 0.106 : 0.075, stone ? 0.123 : 0.082, 0.085],
  );
  if (hill) {
    for (let i = -2; i <= 2; i++)
      rock(
        head,
        hair,
        [0.082 * i, 0.295 - 0.015 * Math.abs(i), -0.036],
        [0.089, 0.14 - 0.022 * Math.abs(i), 0.154],
        [0.48, 0, -i * 0.34],
      );
    for (const s of sides)
      rock(head, hair, [s * 0.25, 0.118, -0.086], [0.065, 0.149, 0.175]);
    for (let i = -2; i <= 2; i++)
      rock(head, hair, [i * 0.064, -0.252, 0.218], [0.054, 0.061, 0.049]);
  }
  if (stone) {
    rod(head, trim, [-0.169, 0.192, 0.231], [0.169, 0.192, 0.231], 0.013);
    box(head, accent, [0, 0.189, 0.246], [0.08, 0.08, 0.029], [0, 0, 0.785]);
    for (const s of sides)
      rod(
        head,
        accent,
        [s * 0.214, -0.036, 0.214],
        [s * 0.178, -0.139, 0.256],
        0.017,
        0.006,
      );
  }
  if (fire || frost) {
    const dark = frost ? 0x82b6df : 0x8a201b;
    // Layered beard, moustache and two bound side braids.
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.064,
        l = (frost ? 0.412 : 0.285) - 0.047 * Math.abs(i);
      rod(
        head,
        i % 2 ? dark : hair,
        [x, -0.148, 0.208],
        [x * 0.86, -0.115 - l, 0.295],
        0.105,
        0.023,
        6,
      );
    }
    for (const s of sides) {
      rod(
        head,
        hair,
        [0, -0.092, 0.312],
        [s * 0.208, -0.168, 0.288],
        0.054,
        0.034,
        7,
      );
      rod(
        head,
        hair,
        [s * 0.226, -0.042, 0.166],
        [s * 0.247, -0.286, 0.24],
        0.061,
        0.055,
      );
      rod(
        head,
        brass,
        [s * 0.247, -0.253, 0.23],
        [s * 0.247, -0.309, 0.243],
        0.063,
      );
      rock(head, hair, [s * 0.247, -0.343, 0.244], [0.071, 0.087, 0.067]);
    }
    if (frost) {
      oval(head, steel, [0, 0.185, -0.008], [0.347, 0.231, 0.307]);
      band(head, ink, 0.166, 0.339, 0.084);
      band(head, edge, 0.157, 0.347, 0.038);
      box(head, brass, [0, 0.235, 0.291], [0.102, 0.157, 0.055], [0, 0, 0.785]);
      for (const s of sides) {
        curl(
          head,
          ivory,
          [
            [s * 0.25, 0.229, 0],
            [s * 0.412, 0.256, 0],
            [s * 0.51, 0.352, -0.025],
            [s * 0.531, 0.477, -0.082],
          ],
          [0.105, 0.084, 0.048, 0.003],
        );
        rod(
          head,
          brass,
          [s * 0.278, 0.232, 0],
          [s * 0.347, 0.242, 0],
          0.108,
          0.103,
        );
      }
    } else {
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.077;
        curl(
          head,
          i % 2 ? hair : 0xff8122,
          [
            [x, 0.159, 0.097],
            [x, 0.329 - 0.014 * Math.abs(i), 0.004],
            [x * 1.2, 0.531 - 0.053 * Math.abs(i), -0.231],
          ],
          [0.115, 0.091, 0.003],
        );
      }
      band(head, ink, 0.156, 0.312, 0.102);
      band(head, brass, 0.151, 0.322, 0.044);
      box(head, brass, [0, 0.15, 0.319], [0.105, 0.105, 0.034], [0, 0, 0.785]);
    }
  }
  const limbs = sides.map((s, i) => {
    const thigh = joint(frame, "Thigh" + i),
      shin = joint(frame, "Shin" + i),
      foot = joint(frame, "Boot" + i);
    const boot = fire ? steel : hide;
    const r = stone ? 0.098 : hill ? 0.152 : 0.134;
    rod(thigh, cloth, [0, 0, 0], [0, -1, 0], r * 1.18, r);
    rod(shin, stone ? skin : boot, [0, 0, 0], [0, -1, 0], r, r * 0.94);
    for (const a of [0.17, 0.64])
      band(shin, fire ? brass : stone ? accent : leather, -a, r * 1.09, 0.12);
    if (fire || frost)
      rock(
        shin,
        fire ? brass : edge,
        [0, -0.12, r * 0.88],
        [r, 0.28, r * 0.34],
      );
    const w = r * 2.32;
    box(foot, boot, [0, 0.113, 0.034], [w, 0.197, 0.378], [0, 0, 0], 0.065);
    box(foot, ink, [0, 0.033, 0.038], [w * 1.07, 0.066, 0.398]);
    box(
      foot,
      fire ? edge : leather,
      [0, 0.102, 0.192],
      [w * 0.96, 0.097, 0.098],
    );
    const pauldron = joint(body, "Shoulder" + i, [s * width, shoulder, 0]);
    oval(pauldron, skin, [0, -0.028, 0], [r * 1.4, r * 1.39, r * 1.42]);
    if (fire) {
      for (let j = 0; j < 3; j++) {
        box(
          pauldron,
          j === 1 ? brass : cloth,
          [s * 0.056, 0.132 - j * 0.088, 0],
          [0.407 + j * 0.023, 0.113, 0.494],
          [0, 0, -s * 0.254],
          0.049,
        );
      }
      for (const x of [-0.01, 0.114])
        rod(
          pauldron,
          brass,
          [s * x, 0.139, 0],
          [s * (x + 0.084), 0.308 - x * 0.33, 0],
          0.078,
          0.003,
          5,
        );
    } else if (frost) {
      oval(pauldron, cloth, [0, 0.077, 0], [0.26, 0.172, 0.275]);
      for (let j = 0; j < 10; j++) {
        const a = j * 0.6283;
        rock(
          pauldron,
          j % 2 ? 0xc3b8ad : 0xffedcd,
          [0.203 * Math.cos(a), 0.029, 0.211 * Math.sin(a)],
          [0.084, 0.139, 0.074],
          [0.25, 0, -Math.cos(a) * 0.52],
        );
      }
    } else if (hill && s === 1) {
      oval(pauldron, hide, [0.042, 0.08, 0], [0.248, 0.162, 0.243]);
      for (let j = -1; j <= 1; j++)
        rod(
          pauldron,
          ivory,
          [0.119, 0.143, j * 0.115],
          [0.206, 0.282, j * 0.15],
          0.055,
          0.002,
          5,
        );
    }
    const upper = joint(frame, "UpperArm" + i),
      lower = joint(frame, "Forearm" + i),
      elbow = joint(frame, "Elbow" + i);
    rod(upper, skin, [0, 0, 0], [0, -1, 0], r * 1.19, r * 0.9);
    oval(elbow, skin, [0, 0, 0], [r, r, r]);
    rod(lower, skin, [0, 0, 0], [0, -1, 0], r * 0.98, r * 0.82);
    rod(
      lower,
      fire ? steel : hide,
      [0, -0.24, 0],
      [0, -0.84, 0],
      r * 1.156,
      r * 1.05,
    );
    for (const y of [0.305, 0.78]) band(lower, trim, -y, r * 1.18, 0.095);
    return { s, thigh, shin, foot, upper, lower, elbow };
  });
  const grip = joint(frame, "Grip");
  for (const s of sides) {
    const fist = joint(grip, s === -1 ? "Hand_R" : "Hand_L", [0, -s * 0.17, 0]);
    const glove = fire ? steel : skin;
    box(fist, glove, [0, 0, 0], [0.219, 0.22, 0.224], [0, 0, 0], 0.065);
    for (let j = -1; j <= 1; j++)
      box(fist, glove, [0, j * 0.058, 0.082], [0.178, 0.053, 0.094]);
    oval(fist, glove, [s * 0.085, 0.039, 0.069], [0.066, 0.081, 0.072]);
  }
  const weapon = joint(
    grip,
    fire ? "Greatsword" : frost ? "Greataxe" : stone ? "StoneClub" : "OakClub",
  );
  rod(weapon, hide, [0, -0.406, 0], [0, fire ? 0.41 : 0.84, 0], 0.05, 0.058);
  band(weapon, trim, -0.377, 0.086, 0.084);
  band(weapon, trim, 0.323, 0.083, 0.052);
  if (hill) {
    rod(weapon, leather, [0, 0.326, 0], [0, 1.061, 0], 0.086, 0.182, 8);
    band(weapon, hide, 0.54, 0.136, 0.097);
    band(weapon, steel, 0.953, 0.184, 0.082);
    band(weapon, 0xe2aa68, 1.064, 0.156, 0.012);
    for (let j = 0; j < 6; j++) {
      const a = j * 1.047;
      rod(
        weapon,
        ivory,
        [0.12 * Math.cos(a), 0.746, 0.12 * Math.sin(a)],
        [0.239 * Math.cos(a), 0.823, 0.239 * Math.sin(a)],
        0.053,
        0.004,
        5,
      );
    }
  } else if (stone) {
    rod(weapon, 0x515266, [0, 0.372, 0], [0, 0.933, 0], 0.105, 0.193, 6);
    rod(weapon, 0x7f8295, [0, 0.674, 0], [0, 0.979, 0], 0.192, 0.212, 6);
    rod(weapon, 0x999cb0, [0, 0.979, 0], [0, 1.092, 0], 0.212, 0.146, 6);
    for (const y of [0.598, 0.918])
      band(weapon, accent, y, y > 0.7 ? 0.211 : 0.185, 0.051);
    for (const s of sides)
      box(
        weapon,
        trim,
        [0, 0.806, s * 0.185],
        [0.1, 0.1, 0.026],
        [0, 0, 0.785],
      );
  } else if (frost) {
    // A bearded double bit in the plane of the stroke.
    for (const s of sides) {
      const blade = (c: number, outline: number[][], thickness: number) =>
        plate(
          weapon,
          c,
          [-thickness / 2, 0, 0],
          outline.map(([a, b]) => [s * a, b]),
          thickness,
          [0, -Math.PI / 2, 0],
        );
      blade(
        edge,
        [
          [0.025, 0.748],
          [0.169, 0.726],
          [0.307, 0.547],
          [0.396, 0.774],
          [0.4, 1.027],
          [0.329, 1.169],
          [0.173, 1.034],
          [0.025, 1.018],
        ],
        0.065,
      );
      blade(
        steel,
        [
          [0.025, 0.767],
          [0.167, 0.754],
          [0.285, 0.649],
          [0.329, 0.796],
          [0.331, 1.008],
          [0.302, 1.095],
          [0.173, 1.014],
          [0.025, 1.014],
        ],
        0.083,
      );
      blade(
        trim,
        [
          [0.099, 0.877],
          [0.253, 0.827],
          [0.202, 0.887],
          [0.253, 0.948],
        ],
        0.087,
      );
    }
    band(weapon, brass, 0.889, 0.102, 0.311);
    rod(weapon, edge, [0, 1.04, 0], [0, 1.196, 0], 0.095, 0.003, 6);
  } else {
    plate(
      weapon,
      edge,
      [0, 0, -0.038],
      [
        [-0.126, 0.376],
        [-0.153, 1.065],
        [0, 1.303],
        [0.153, 1.065],
        [0.126, 0.376],
      ],
      0.076,
    );
    plate(
      weapon,
      steel,
      [0, 0, -0.046],
      [
        [-0.066, 0.398],
        [-0.086, 1.052],
        [0, 1.218],
        [0.086, 1.052],
        [0.066, 0.398],
      ],
      0.092,
    );
    for (const s of sides) {
      rod(weapon, brass, [0, 0.38, 0], [s * 0.26, 0.428, 0], 0.064, 0.04, 6);
      rod(
        weapon,
        brass,
        [s * 0.26, 0.428, 0],
        [s * 0.29, 0.537, 0],
        0.04,
        0.003,
        6,
      );
      box(
        weapon,
        accent,
        [0, 0.449, s * 0.075],
        [0.102, 0.102, 0.053],
        [0, 0, 0.785],
      );
      box(weapon, brass, [0, 0.742, s * 0.055], [0.019, 0.412, 0.01]);
    }
  }
  joint(weapon, "Contact", [
    0,
    fire ? 1.303 : stone ? 1.092 : frost ? 1.027 : 1.07,
    frost ? 0.4 : 0,
  ]);
  finish();
  root.traverse((n) => {
    if (!(n instanceof T.Mesh)) return;
    const geometry = mergeVertices(n.geometry, 1e-5);
    const colors = geometry.getAttribute("color");
    geometry.setAttribute(
      "color",
      new T.Uint8BufferAttribute(
        Uint8Array.from(colors.array, (x: number) => Math.round(x * 255)),
        3,
        true,
      ),
    );
    n.geometry = geometry;
  });
  return {
    root,
    frame,
    body,
    head,
    limbs,
    grip,
    hill,
    stone,
    frost,
    fire,
    hip,
    width,
    shoulder,
  };
}
export type Rig = ReturnType<typeof creature>;
async function build() {
  const manifest = [];
  for (const token of GIANTS) {
    const rig = creature(token.id);
    const clips = animate(rig, token);
    const file = "public" + token.url;
    const bytes = await exportGlb(rig.root, clips, file);
    const sha256 = createHash("sha256")
      .update(readFileSync(file))
      .digest("hex");
    manifest.push({
      ...token,
      bytes,
      sha256,
      seconds: Object.fromEntries(clips.map((c) => [c.name, c.duration])),
    });
  }
  writeFileSync(
    "assets/monsters/gigantes/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}
void build();
