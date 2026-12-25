import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { TRANSFORMATION_TOKENS } from "../../../lib/minis/transformacoes";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animate } from "./motion";

const ink = 0x211b2e,
  bone = 0xffefc3,
  nail = 0x302137,
  mouth = 0x501e30;
const sides = [-1, 1];
function creature(id: string) {
  const troll = id === "cave-troll",
    dino = id === "fleshraker-dino";
  const { rock, box, rod, curl, lit, finish } = sculpt();
  const skin = troll ? 0x83789c : dino ? 0xda652b : 0x27977b;
  const shade = troll ? 0x534b70 : dino ? 0x803123 : 0x15465a;
  const back = troll ? 0x383550 : dino ? 0x572331 : 0x11354d;
  const belly = troll ? 0xb9a3a7 : dino ? 0xffd995 : 0xc3dc99;
  const crest = troll ? 0x968cad : dino ? 0xffe7b2 : 0xff8835;
  const gem = lit(dino ? 0x81f3ff : 0xffb837);
  const oval = (
    g: T.Group,
    c: number,
    p: Point,
    r: Point,
    rot: Point = [0, 0, 0],
  ) => rock(g, c, p, r, rot, true);
  const root = new T.Group();
  root.name = "Root";
  const frame = joint(root, "Pose"),
    hips = joint(frame, "Hips"),
    chest = joint(hips, "Spine"),
    neck = joint(chest, "Neck"),
    head = joint(neck, "Skull"),
    jaw = joint(head, "Jaw");
  const hip = troll ? 0.719 : 0.6;
  const crestSpike = (g: T.Group, a: Point, h: number, r: number) => {
    const [x, y, z] = a;
    rod(g, back, a, [x * 1.16, y + h * 0.43, z - h * 0.29], r, r * 0.72, 6);
    rod(
      g,
      crest,
      [x * 1.16, y + h * 0.43, z - h * 0.29],
      [x * 1.48, y + h, z - h * 0.96],
      r * 0.73,
      0.002,
      6,
    );
  };
  if (!troll) {
    oval(hips, skin, [0, 0.016, -0.028], [0.196, 0.206, 0.329]);
    oval(chest, skin, [0, 0.071, 0.172], [0.198, 0.202, 0.327], [-0.21, 0, 0]);
    oval(chest, belly, [0, 0.011, 0.235], [0.157, 0.155, 0.251], [-0.16, 0, 0]);
    oval(
      chest,
      shade,
      [0, 0.186, 0.092],
      [0.167, 0.117, 0.344],
      [-0.184, 0, 0],
    );
    neck.position.set(0, 0.117, 0.315);
    rod(neck, skin, [0, 0, 0], [0, 0.249, 0.19], 0.16, 0.129);
    rod(neck, belly, [0, -0.018, 0.056], [0, 0.184, 0.23], 0.127, 0.111);
    head.position.set(0, 0.255, 0.201);
    oval(head, skin, [0, 0.01, 0.067], [0.213, 0.194, 0.229]);
    oval(head, shade, [0, 0.082, 0.04], [0.202, 0.14, 0.215]);
    box(
      head,
      skin,
      [0, 0.009, 0.248],
      [0.281, 0.159, 0.339],
      [0.086, 0, 0],
      0.062,
    );
    oval(head, skin, [0, 0.034, 0.171], [0.162, 0.112, 0.185]);
    box(
      head,
      shade,
      [0, 0.02, 0.386],
      [0.241, 0.103, 0.085],
      [0.08, 0, 0],
      0.038,
    );
    box(head, mouth, [0, -0.072, 0.267], [0.227, 0.026, 0.27]);
    jaw.position.set(0, -0.074, 0.11);
    box(
      jaw,
      belly,
      [0, -0.048, 0.143],
      [0.217, 0.067, 0.295],
      [0, 0, 0],
      0.042,
    );
    box(jaw, mouth, [0, -0.012, 0.151], [0.188, 0.027, 0.254]);
    oval(jaw, 0xdb6455, [0, 0.001, 0.097], [0.063, 0.015, 0.118]);
    for (let i = 0; i < 6; i++)
      crestSpike(
        chest,
        [0, 0.243 + 0.025 * i, -0.21 + 0.112 * i],
        0.185 + 0.066 * Math.sin(i * 0.71),
        0.059,
      );
    crestSpike(neck, [0, 0.221, 0.066], 0.173, 0.057);
    crestSpike(head, [0, 0.186, 0.023], 0.138, 0.057);
    for (const s of sides) {
      oval(
        head,
        back,
        [s * 0.152, 0.045, 0.144],
        [0.065, 0.08, 0.093],
        [0, s * 0.3, 0],
      );
      oval(
        head,
        gem,
        [s * 0.175, 0.044, 0.163],
        [0.047, 0.058, 0.063],
        [0, s * 0.35, 0],
      );
      oval(
        head,
        ink,
        [s * 0.203, 0.047, 0.185],
        [0.021, 0.052, 0.013],
        [0, s * 0.35, 0],
      );
      oval(head, 0xffffff, [s * 0.21, 0.069, 0.173], [0.009, 0.011, 0.011]);
      rod(
        head,
        skin,
        [s * 0.13, 0.091, 0.237],
        [s * 0.187, 0.148, 0.026],
        0.036,
        0.051,
      );
      rock(head, ink, [s * 0.08, 0.049, 0.414], [0.022, 0.017, 0.022]);
      rod(
        head,
        belly,
        [s * 0.125, -0.042, 0.249],
        [s * 0.185, -0.018, 0.002],
        0.014,
        0.029,
      );
      for (let j = 0; j < 5; j++) {
        const z = 0.167 + j * 0.047;
        rod(
          head,
          bone,
          [s * 0.116, -0.057, z],
          [s * 0.109, -(j === 3 ? 0.143 : 0.105), z - 0.011],
          0.018,
          0.001,
          5,
        );
        if (j % 2 === 0)
          rod(
            jaw,
            bone,
            [s * 0.087, -0.021, z - 0.095],
            [s * 0.084, 0.015, z - 0.1],
            0.014,
            0.001,
            5,
          );
      }
      for (let j = 0; j < 3; j++) {
        const z = 0.015 + j * 0.096;
        crestSpike(
          chest,
          [s * 0.109, 0.229 + j * 0.02, z],
          0.092 + 0.011 * j,
          0.037,
        );
        rod(
          chest,
          dino ? belly : back,
          [s * 0.093, 0.262 + j * 0.013, z - 0.036],
          [s * 0.19, 0.084, z + 0.054],
          0.033,
          0.014,
          5,
        );
      }
      rod(
        head,
        dino ? bone : crest,
        [s * 0.111, 0.179, 0.109],
        [s * 0.188, 0.131, -0.084],
        0.022,
        0.043,
      );
    }
    if (dino) {
      // A blue kerchief and gold tag remain visible against terrain and in silhouette.
      rod(
        neck,
        0x1153a4,
        [0, 0.039, 0.039],
        [0, 0.123, 0.103],
        0.191,
        0.175,
        10,
      );
      rod(
        neck,
        0x21cbde,
        [0, 0.094, 0.081],
        [0, 0.117, 0.099],
        0.184,
        0.181,
        10,
      );
      rock(neck, 0x1268bc, [0.047, 0.009, 0.227], [0.098, 0.111, 0.034]);
      oval(neck, 0xffb330, [0.05, 0.027, 0.257], [0.049, 0.05, 0.018]);
      rock(neck, 0x138cd5, [0.17, 0.094, 0], [0.083, 0.074, 0.077]);
      rod(
        neck,
        0x198bd4,
        [0.18, 0.091, 0],
        [0.299, 0.041, -0.199],
        0.059,
        0.015,
        5,
      );
    }
  } else {
    caveBody();
  }
  joint(jaw, "Bite_Contact", troll ? [0, 0.008, 0.355] : [0, -0.02, 0.29]);
  const tail: T.Group[] = [];
  if (!troll) {
    let parent = hips;
    for (let i = 0; i < 8; i++) {
      const link = joint(parent, "Tail" + i, [
        0,
        i === 0 ? 0.026 : 0,
        i === 0 ? -0.205 : -0.136,
      ]);
      const r = 0.141 - 0.0158 * i;
      rod(link, skin, [0, 0, 0.023], [0, 0, -0.147], r, r - 0.015, 9);
      rod(
        link,
        dino ? bone : shade,
        [0, 0, -0.051],
        [0, 0, -0.091],
        r - 0.003,
        r - 0.006,
      );
      crestSpike(
        link,
        [0, r * 0.74, -0.023],
        0.039 + r * 0.97,
        0.016 + r * 0.235,
      );
      if (i >= 5)
        for (const s of sides)
          rod(
            link,
            crest,
            [s * r * 0.6, 0, -0.053],
            [s * (r + 0.054), 0.011, -0.153],
            0.022,
            0.003,
            5,
          );
      parent = link;
      tail.push(link);
    }
    joint(parent, "Tail_Contact", [0, 0, -0.147]);
  }
  const limbs = sides.map((s, i) => {
    const thigh = joint(frame, "Thigh" + i),
      shin = joint(frame, "Shin" + i),
      boot = joint(frame, "Foot" + i);
    const r = troll ? 0.208 : 0.107;
    rod(thigh, skin, [0, 0.01, 0], [0, -1.04, 0], r * 1.13, r * 0.714);
    oval(thigh, skin, [0, -0.32, 0.003], [r * 1.24, 0.68, r * 1.11]);
    oval(shin, skin, [0, 0, 0], [r * 0.77, 0.206, r * 0.78]);
    rod(shin, shade, [0, 0, 0], [0, -1, 0], r * 0.785, r * 0.625);
    if (!troll) {
      for (let j = 0; j < 3; j++) {
        const y = -0.06 - j * 0.17;
        rod(
          thigh,
          dino ? belly : shade,
          [s * 0.098, y, -0.063],
          [s * 0.133, y - 0.09, 0.042],
          0.031,
          0.009,
          5,
        );
      }
      rod(boot, shade, [0, 0.171, -0.079], [0, 0.054, 0.064], 0.058, 0.068);
      rod(boot, ink, [0, 0.147, -0.049], [0, 0.146, -0.135], 0.031, 0.001, 6);
      curl(
        boot,
        nail,
        [
          [-s * 0.062, 0.051, 0.101],
          [-s * 0.079, 0.121, 0.14],
          [-s * 0.081, 0.148, 0.202],
          [-s * 0.081, 0.119, 0.223],
        ],
        [0.033, 0.032, 0.02, 0.001],
      );
      joint(boot, "Rake_Contact" + i, [-s * 0.081, 0.119, 0.223]);
    }
    const sole = troll ? 0.105 : 0.053;
    oval(
      boot,
      skin,
      [0, sole, troll ? 0.04 : 0.065],
      [r, sole, troll ? 0.247 : 0.117],
    );
    for (let j = -1; j <= 1; j++) {
      const x = j * r * 0.63,
        z = troll ? 0.224 : 0.14;
      oval(
        boot,
        skin,
        [x, sole * 0.82, z],
        [r * 0.38, sole * 0.811, sole * 0.88],
      );
      rod(
        boot,
        troll ? bone : nail,
        [x, sole * 0.77, z],
        [x * 1.185, 0.009, z + sole * (j === 0 ? 1.76 : 1.39)],
        sole * 0.52,
        0.003,
        6,
      );
    }
    const upper = joint(frame, "UpperArm" + i),
      lower = joint(frame, "Forearm" + i),
      hand = joint(frame, "Hand" + i);
    const arm = troll ? 0.201 : 0.063;
    rod(upper, skin, [0, 0, 0], [0, -1, 0], arm * 1.18, arm * 0.89);
    oval(upper, skin, [0, -0.39, 0], [arm * 1.14, 0.627, arm * 1.15]);
    oval(lower, shade, [0, -0.058, 0], [arm, 0.27, arm]);
    rod(lower, shade, [0, -0.02, 0], [0, -1, 0], arm * 1.04, arm * 0.76);
    if (troll) {
      oval(lower, skin, [0, -0.481, 0], [0.251, 0.493, 0.24]);
      for (let j = 0; j < 3; j++)
        rock(
          lower,
          back,
          [s * 0.189, -0.25 - 0.18 * j, 0],
          [0.12, 0.15, 0.127],
        );
    } else {
      rod(
        lower,
        crest,
        [0, -0.14, -0.027],
        [s * 0.04, -0.026, -0.139],
        0.042,
        0.002,
      );
    }
    const k = troll ? 2.12 : 1;
    hand.scale.setScalar(k);
    oval(hand, skin, [0, -0.022, 0.029], [0.09, 0.072, 0.092]);
    for (let j = -1; j <= 1; j++) {
      const x = 0.053 * j,
        z = j ? 0.103 : 0.132;
      rod(hand, shade, [x, -0.032, 0.043], [x * 1.28, -0.036, z], 0.036, 0.027);
      curl(
        hand,
        troll ? bone : nail,
        [
          [x * 1.24, -0.032, z],
          [x * 1.46, -0.055, z + 0.053],
          [x * 1.63, -0.129, z + 0.088],
        ],
        [0.029, 0.021, 0.001],
      );
    }
    rod(
      hand,
      shade,
      [-s * 0.063, -0.028, 0.014],
      [-s * 0.117, -0.038, 0.087],
      0.037,
      0.014,
    );
    joint(hand, "Claw_Contact" + i, [0, -0.129, 0.22]);
    return { s, thigh, shin, boot, upper, lower, hand };
  });
  function caveBody() {
    // A low, wide wedge with a projecting lower jaw, pale hide and dark horn plates.
    oval(hips, shade, [0, 0, 0], [0.39, 0.262, 0.315]);
    oval(chest, skin, [0, 0.36, -0.071], [0.502, 0.553, 0.362]);
    oval(chest, shade, [0, 0.679, -0.15], [0.603, 0.408, 0.381]);
    oval(chest, belly, [0, 0.307, 0.112], [0.351, 0.394, 0.24]);
    neck.position.set(0, 0.67, 0.122);
    head.position.set(0, 0.048, 0.231);
    box(
      head,
      skin,
      [0, 0.075, 0.029],
      [0.573, 0.502, 0.502],
      [0.06, 0, 0],
      0.133,
    );
    oval(head, skin, [0, 0.19, -0.033], [0.307, 0.237, 0.281]);
    box(
      head,
      shade,
      [0, -0.031, 0.226],
      [0.471, 0.207, 0.244],
      [0, 0, 0],
      0.061,
    );
    box(head, ink, [0, -0.116, 0.231], [0.433, 0.055, 0.211]);
    jaw.position.set(0, -0.123, 0.036);
    box(jaw, skin, [0, -0.082, 0.184], [0.496, 0.172, 0.395], [0, 0, 0], 0.075);
    oval(jaw, belly, [0, -0.108, 0.264], [0.211, 0.121, 0.155]);
    box(jaw, mouth, [0, -0.002, 0.207], [0.416, 0.044, 0.288]);
    oval(jaw, 0xd96162, [0, 0.012, 0.198], [0.124, 0.033, 0.107]);
    rock(head, shade, [0, 0.066, 0.342], [0.136, 0.112, 0.1]);
    for (let i = -2; i <= 2; i++)
      rock(
        head,
        back,
        [i * 0.083, 0.348 - 0.018 * Math.abs(i), -0.053],
        [0.089, 0.117, 0.138],
        [0.49, 0, -i * 0.32],
      );
    for (const s of sides) {
      oval(chest, skin, [s * 0.255, 0.565, 0.127], [0.334, 0.24, 0.245]);
      oval(chest, skin, [s * 0.539, 0.624, 0], [0.315, 0.313, 0.332]);
      for (let j = 0; j < 4; j++) {
        const z = -0.253 + j * 0.142;
        rock(
          chest,
          back,
          [s * (0.525 + 0.045 * j), 0.845 - j * 0.042, z],
          [0.212, 0.179, 0.169],
        );
        rock(
          chest,
          shade,
          [s * (0.544 + 0.047 * j), 0.898 - j * 0.043, z],
          [0.148, 0.15, 0.133],
        );
      }
      rock(chest, back, [s * 0.306, 0.946, -0.202], [0.209, 0.203, 0.26]);
      for (let j = 0; j < 3; j++)
        oval(
          chest,
          0x595275,
          [s * (0.665 + j * 0.033), 0.683 - j * 0.011, 0.286 - j * 0.035],
          [0.045, 0.031, 0.05],
        );
      // Torn ear, hooded eye, broad nose and a curved boar-like tusk.
      rod(
        head,
        shade,
        [s * 0.232, 0.062, 0.012],
        [s * 0.449, 0.167, -0.068],
        0.109,
        0.001,
        6,
      );
      oval(
        head,
        ink,
        [s * 0.151, 0.115, 0.253],
        [0.114, 0.08, 0.048],
        [0, s * 0.248, s * 0.31],
      );
      oval(
        head,
        gem,
        [s * 0.15, 0.115, 0.283],
        [0.062, 0.04, 0.025],
        [0, s * 0.236, s * 0.32],
      );
      box(
        head,
        back,
        [s * 0.161, 0.177, 0.263],
        [0.298, 0.099, 0.118],
        [0, s * 0.26, s * 0.32],
      );
      rock(head, ink, [s * 0.053, 0.044, 0.413], [0.031, 0.024, 0.019]);
      curl(
        jaw,
        bone,
        [
          [s * 0.18, -0.074, 0.327],
          [s * 0.224, 0.019, 0.381],
          [s * 0.242, 0.168, 0.343],
        ],
        [0.062, 0.049, 0.002],
      );
      rod(
        head,
        bone,
        [s * 0.123, -0.097, 0.313],
        [s * 0.112, -0.192, 0.333],
        0.039,
        0.002,
        6,
      );
      rod(
        jaw,
        bone,
        [s * 0.074, -0.026, 0.347],
        [s * 0.065, 0.052, 0.371],
        0.029,
        0.002,
        5,
      );
      for (let j = 0; j < 3; j++)
        rock(
          jaw,
          back,
          [s * (0.045 + j * 0.066), -0.181, 0.264 - j * 0.031],
          [0.058, 0.112 - j * 0.015, 0.077],
        );
    }
    const leather = 0x613832;
    oval(hips, leather, [0, 0.017, 0], [0.431, 0.153, 0.393]);
    for (let i = -2; i <= 2; i++) {
      const a = 0.51 * i;
      box(
        hips,
        i % 2 ? 0x8d5141 : 0x582e34,
        [0.338 * Math.sin(a), -0.099, 0.338 * Math.cos(a)],
        [0.199, 0.399 - Math.abs(i) * 0.078, 0.075],
        [-0.16, a, 0],
      );
      rod(
        hips,
        bone,
        [0.367 * Math.sin(a), 0.066, 0.403 * Math.cos(a)],
        [0.39 * Math.sin(a), -0.063, 0.426 * Math.cos(a)],
        0.034,
        0.004,
        5,
      );
    }
    box(
      hips,
      0xbe854c,
      [0, 0.008, 0.416],
      [0.153, 0.153, 0.061],
      [0, 0, 0.785],
    );
    box(
      hips,
      0x336e65,
      [0, 0.008, 0.449],
      [0.095, 0.095, 0.042],
      [0, 0, 0.785],
    );
  }
  finish();
  root.traverse((n) => {
    if (!(n instanceof T.Mesh)) return;
    const geo = mergeVertices(n.geometry, 1e-5);
    geo.setAttribute(
      "color",
      new T.Uint8BufferAttribute(
        Uint8Array.from(geo.getAttribute("color").array, (c: number) =>
          Math.round(c * 255),
        ),
        3,
        true,
      ),
    );
    n.geometry = geo;
  });
  return { root, frame, hips, chest, neck, head, jaw, tail, limbs, hip, troll };
}
export type Rig = ReturnType<typeof creature>;
async function build() {
  const manifest = [];
  for (const token of TRANSFORMATION_TOKENS) {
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
    "assets/monsters/transformacoes/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}
void build();
