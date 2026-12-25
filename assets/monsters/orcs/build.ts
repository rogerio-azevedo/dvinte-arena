import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { exportGlb } from "../../../scripts/tokens/export";
import { joint, sculpt, type Point } from "../forja/sculpt";
import {
  ORC_BATEDOR_TOKEN,
  ORC_GUERREIRO_TOKEN,
  ORC_GUARDA_TOKEN,
  CAPITAO_ORC_TOKEN,
  type MonsterToken,
} from "../../../lib/minis/monster-tokens";

function build(token: MonsterToken) {
  const scout = token === ORC_BATEDOR_TOKEN,
    guard = token === ORC_GUARDA_TOKEN,
    chief = token === CAPITAO_ORC_TOKEN;
  const { rod, plate, rock, box, loop, lit, finish } = sculpt();
  const sides = [-1, 1] as const;
  const skin = chief ? 0x60833b : guard ? 0x558467 : scout ? 0x91ae48 : 0x719939;
  const chin = chief ? 0x819952 : guard ? 0x80a475 : scout ? 0xacbf69 : 0x9fb554;
  const shade = chief ? 0x304f29 : guard ? 0x305547 : 0x445f29;
  const cloth = chief ? 0xb01d2d : guard ? 0x2c6399 : scout ? 0xe48323 : 0x952e23;
  const fold = chief ? 0x5e1025 : guard ? 0x183457 : scout ? 0x963415 : 0x59222a;
  const black = 0x17131d,
    hair = 0x30202a,
    leather = 0x593324,
    hide = 0x91502a,
    iron = 0x323141,
    steel = 0x596278;
  const bone = 0xffe6b3,
    edge = 0xb3c7c6,
    gold = chief ? 0xffc14f : 0xcf8841,
    trim = guard ? edge : gold;
  const ball = (g: T.Group, c: number, p: Point, r: Point, rot: Point = [0, 0, 0]) => rock(g, c, p, r, rot, true);
  const root = new T.Group();
  root.name = "Root";
  const hips = joint(root, "hips", [0, 0.498, 0]),
    body = joint(hips, "chest", [0, 0.036, 0]);
  const head = joint(body, "head", [0, 0.685, 0.071]),
    jaw = joint(head, "Jaw", [0, -0.15, 0.1]);
  const width = scout ? 0.267 : chief ? 0.342 : 0.303;
  // Broad cheekbones, heavy jaw and a pair of upward tusks.
  ball(head, skin, [0, 0.018, 0], [0.331, 0.322, 0.277]);
  ball(head, shade, [0, -0.106, 0.063], [0.298, 0.193, 0.234]);
  ball(head, skin, [0, -0.111, 0.151], [0.254, 0.123, 0.166]);
  ball(head, black, [0, -0.164, 0.176], [0.232, 0.068, 0.153]);
  ball(jaw, chin, [0, -0.074, 0.065], [0.271, 0.131, 0.191]);
  ball(jaw, skin, [0, -0.122, 0.072], [0.223, 0.086, 0.157]);
  for (const s of sides) {
    const ear = joint(head, "Ear" + s, [0.267 * s, -0.011, -0.005]);
    ear.rotation.y = s * 0.46;
    plate(
      ear,
      skin,
      [0, 0, -0.04],
      [
        [0, -0.102],
        [s * 0.092, -0.081],
        [s * 0.234, 0.13],
        [s * 0.086, 0.08],
        [0, 0.072],
      ],
      0.064,
    );
    plate(
      ear,
      shade,
      [0, 0, 0.032],
      [
        [s * 0.043, -0.069],
        [s * 0.162, 0.083],
        [s * 0.053, 0.044],
      ],
      0.009,
    );
    if (s === 1 || chief) loop(ear, gold, [s * 0.091, -0.078, 0.029], 0.04, 0.011);
    const eye = joint(head, "Eye" + s, [s * 0.146, 0.012, 0.239]);
    eye.rotation.set(0, s * 0.413, s * 0.345);
    ball(eye, shade, [0, -0.006, 0], [0.129, 0.104, 0.049]);
    ball(eye, black, [0, 0.001, 0.019], [0.106, 0.073, 0.041]);
    ball(eye, lit(chief ? 0xff740b : 0xffc342), [-s * 0.004, 0.002, 0.033], [0.083, 0.055, 0.039]);
    ball(eye, black, [-s * 0.022, 0, 0.067], [0.022, 0.043, 0.014]);
    rock(eye, lit(0xfff4bf), [-s * 0.032, 0.014, 0.081], [0.009, 0.011, 0.005]);
    plate(
      eye,
      hair,
      [0, 0, 0.057],
      [
        [-s * 0.103, 0.012],
        [s * 0.063, 0.037],
        [s * 0.128, 0.085],
        [s * 0.046, 0.102],
        [-s * 0.096, 0.082],
      ],
      0.018,
    );
    rock(head, skin, [s * 0.215, -0.073, 0.169], [0.096, 0.072, 0.083], [0, 0, s * 0.411]);
    rod(head, black, [0, -0.174, 0.323], [s * 0.185, -0.135, 0.27], 0.013, 0.01, 6);
    rod(jaw, bone, [s * 0.16, -0.101, 0.183], [s * 0.193, -0.006, 0.226], 0.054, 0.033);
    rod(jaw, bone, [s * 0.193, -0.006, 0.226], [s * 0.19, chief ? 0.119 : 0.088, 0.216], 0.033, 0.002);
    if (chief) rod(jaw, gold, [s * 0.178, -0.058, 0.203], [s * 0.186, -0.03, 0.217], 0.049, 0.046);
    if (!guard) rod(jaw, bone, [s * 0.092, -0.053, 0.226], [s * 0.1, -0.004, 0.24], 0.021, 0.002, 5);
    if (!guard && !chief)
      for (let j = 0; j < 2; j++)
        rod(
          head,
          scout ? fold : bone,
          [s * (0.2 + j * 0.042), -0.047, 0.247 - j * 0.031],
          [s * (0.177 + j * 0.041), -0.096, 0.259 - j * 0.039],
          0.011,
          0.005,
          5,
        );
  }
  rock(head, skin, [0, -0.064, 0.292], [0.114, 0.087, 0.086]);
  for (const s of sides) rock(head, shade, [s * 0.055, -0.091, 0.347], [0.026, 0.015, 0.023]);
  if (!scout) loop(head, gold, [0, -0.119, 0.358], 0.042, 0.01);
  if (guard || chief) {
    ball(head, iron, [0, 0.142, -0.032], [0.354, 0.257, 0.33]);
    rod(head, steel, [0, 0.122, -0.016], [0, 0.201, -0.016], 0.365, 0.338, 12);
    rod(head, trim, [0, 0.121, -0.016], [0, 0.148, -0.016], 0.37, 0.362, 12);
    for (const s of sides) {
      plate(
        head,
        steel,
        [s * 0.272, 0.091, 0.042],
        [
          [0, 0.068],
          [s * 0.065, 0.044],
          [s * 0.042, -0.227],
          [0, -0.266],
          [-s * 0.034, -0.129],
        ],
        0.089,
        [0, s * 0.46, 0],
      );
      rock(head, trim, [s * 0.337, 0.048, 0.143], [0.024, 0.024, 0.016]);
      if (chief) {
        rod(head, gold, [s * 0.221, 0.195, 0.058], [s * 0.38, 0.271, 0.039], 0.105, 0.079);
        rod(head, bone, [s * 0.361, 0.267, 0.04], [s * 0.464, 0.359, 0.006], 0.078, 0.046);
        rod(head, bone, [s * 0.464, 0.359, 0.006], [s * 0.483, 0.511, -0.026], 0.047, 0.003);
      }
    }
    plate(
      head,
      trim,
      [0, 0.146, 0.321],
      [
        [0, guard ? -0.176 : -0.096],
        [-0.058, 0.024],
        [0, 0.175],
        [0.058, 0.024],
      ],
      0.025,
    );
    if (chief) {
      rock(head, cloth, [0, 0.16, 0.359], [0.035, 0.064, 0.021]);
      for (let i = 0; i <= 7; i++) {
        const a = i * 0.263 - 0.346;
        rod(
          head,
          i % 2 ? cloth : fold,
          [0, 0.12 + 0.233 * Math.cos(a), -0.263 * Math.sin(a)],
          [0, 0.117 + 0.446 * Math.cos(a), -0.513 * Math.sin(a)],
          0.074,
          0.051,
          6,
        );
      }
    } else {
      for (const s of sides) rod(head, edge, [0, 0.376, -0.021], [s * 0.071, 0.21, 0.254], 0.039, 0.036, 6);
      rod(head, steel, [0, 0.344, -0.021], [0, 0.42, -0.021], 0.076, 0.05);
    }
  } else if (scout) {
    ball(head, hair, [0, 0.142, -0.051], [0.332, 0.216, 0.302]);
    rod(head, cloth, [0, 0.098, -0.012], [0, 0.203, -0.012], 0.341, 0.327, 14);
    rod(head, fold, [0, 0.109, -0.012], [0, 0.128, -0.012], 0.35, 0.35, 14);
    rod(head, hair, [0, 0.273, -0.121], [0, 0.403, -0.168], 0.117, 0.067);
    rod(head, gold, [0, 0.356, -0.154], [0, 0.411, -0.173], 0.079, 0.078);
    for (const s of sides) rod(head, hair, [0, 0.438, -0.197], [s * 0.056, 0.214, -0.439], 0.085, 0.012);
    for (const s of sides)
      rod(head, cloth, [0.201, 0.146, -0.201], [0.388, 0.084 + s * 0.071, -0.391], 0.047, 0.008);
  } else {
    for (let i = 0; i < 7; i++) {
      const a = i * 0.32 - 0.38;
      rod(
        head,
        i % 2 ? 0xaa391b : 0x742422,
        [0, 0.041 + 0.232 * Math.cos(a), -0.219 * Math.sin(a)],
        [0, 0.061 + 0.397 * Math.cos(a), -0.422 * Math.sin(a) - 0.057],
        0.098,
        0.021,
        5,
      );
    }
  }
  // Cuirass, belt and pennant. The captain's mantle frames his outline.
  rod(body, leather, [0, -0.107, 0], [0, 0.401, 0], width * 0.698, width, 10);
  ball(body, scout ? hide : iron, [0, 0.276, 0], [width * 1.127, 0.212, width * 0.89]);
  for (let j = 0; j < 3; j++) {
    const y = 0.05 + 0.092 * j,
      r = width * (0.761 + 0.082 * j);
    rod(body, scout ? hide : guard ? steel : iron, [0, y, 0], [0, y + 0.1, 0], r, r + 0.027, 10);
    rod(body, scout ? leather : chief ? gold : steel, [0, y, 0], [0, y + 0.021, 0], r + 0.012, r + 0.019, 10);
  }
  rod(body, fold, [0, 0.328, 0], [0, 0.466, 0], width * 1.02, width * 0.85, 12);
  rod(body, cloth, [0, 0.374, 0], [0, 0.438, 0], width * 1.045, width * 0.98, 12);
  if (!chief) box(body, leather, [0, 0.226, width * 0.931], [0.094, 0.56, 0.048], [0, 0, -0.968]);
  if (scout)
    for (let j = 0; j < 3; j++)
      rod(
        body,
        bone,
        [0.019 + 0.052 * j, 0.204 + j * 0.037, 0.282],
        [0.026 + 0.064 * j, 0.121 + j * 0.04, 0.29],
        0.024,
        0.002,
        6,
      );
  if (chief)
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7;
      const x = 0.353 * Math.sin(a),
        z = 0.322 * Math.cos(a);
      rod(
        body,
        i % 2 ? 0xb69469 : bone,
        [x * 0.849, 0.438, z * 0.893],
        [x * 1.176, 0.275 - 0.051 * Math.cos(i * 2), z * 1.139],
        0.109,
        0.006,
        5,
      );
    }
  rod(hips, leather, [0, -0.042, 0], [0, 0.058, 0], width * 0.857, width * 0.844, 10);
  box(hips, trim, [0, 0.013, width * 0.86], [0.161, 0.096, 0.041]);
  box(hips, iron, [0, 0.013, width * 0.93], [0.089, 0.052, 0.027]);
  const clothFront = joint(hips, "Tabard", [0, -0.03, width * 0.776]);
  plate(
    clothFront,
    cloth,
    [0, 0, 0],
    [
      [-0.123, 0],
      [0.128, 0],
      [0.096, -0.17],
      [0, -0.239],
      [-0.1, -0.172],
    ],
    0.021,
  );
  if (!scout)
    for (const s of sides)
      rod(clothFront, chief ? gold : bone, [s * 0.069, -0.049, 0.035], [0, -0.159, 0.036], 0.019, 0.008, 5);
  const cape = joint(body, "Cape", [0, 0.365, -width * 0.738]);
  if (!scout)
    plate(
      cape,
      cloth,
      [0, 0, 0],
      [
        [-width, 0],
        [width, 0],
        [width * 1.13, chief ? -0.749 : -0.442],
        [0.12, -0.404],
        [0, chief ? -0.772 : -0.528],
        [-0.192, -0.414],
        [-width * 1.21, chief ? -0.65 : -0.38],
      ],
      0.029,
    );
  else for (const s of sides) rod(cape, fold, [0, 0.037, 0], [s * 0.179, -0.281, -0.087], 0.079, 0.008, 5);
  const limbs = sides.map((s) => {
    const key = s < 0 ? "R" : "L";
    const leg = joint(hips, "Thigh" + key, [s * 0.13, 0, 0]);
    const knee = joint(leg, "Knee" + key, [s * 0.046, -0.219, 0.038]);
    const foot = joint(knee, "Boot" + key, [s * 0.017, -0.201, -0.042]);
    rod(leg, black, [0, 0, 0], [s * 0.046, -0.229, 0.04], 0.125, 0.102);
    rod(knee, leather, [0, 0.029, 0], [s * 0.017, -0.213, -0.042], 0.113, 0.107);
    rod(knee, scout ? hide : steel, [0, 0.03, 0], [s * 0.017, -0.129, -0.026], 0.124, 0.108);
    rod(knee, scout ? leather : trim, [0, 0.024, 0], [0, 0.049, 0], 0.126, 0.129);
    box(foot, leather, [0, 0.017, 0.049], [0.245, 0.165, 0.347], [0, s * 0.126, 0]);
    box(foot, iron, [0, -0.053, 0.053], [0.249, 0.049, 0.364], [0, s * 0.126, 0]);
    if (!scout) box(foot, steel, [s * 0.009, 0.017, 0.158], [0.244, 0.123, 0.15], [0, s * 0.126, 0]);
    const arm = joint(body, "Shoulder" + key, [s * width, 0.347, 0]);
    const fore = joint(arm, "Elbow" + key, [s * 0.098, -0.267, 0]);
    const hand = joint(fore, "handslot" + key.toLowerCase(), [0, -0.09, 0.267]);
    const armored = chief || guard || (!scout && s === 1);
    rod(arm, skin, [s * 0.019, 0, 0], [s * 0.098, -0.267, 0], 0.122, 0.107);
    ball(arm, skin, [s * 0.076, -0.16, 0], [0.128, 0.157, 0.137]);
    ball(arm, armored ? steel : skin, [s * 0.057, 0.004, 0], [0.181, 0.153, 0.203]);
    if (armored) {
      rod(arm, iron, [s * 0.066, -0.099, 0], [s * 0.066, -0.015, 0], 0.206, 0.197, 10);
      rod(arm, trim, [s * 0.066, -0.074, 0], [s * 0.066, -0.044, 0], 0.213, 0.21, 10);
      for (const z of [-0.103, 0.025, 0.126]) {
        if (!guard)
          rod(arm, chief ? gold : bone, [s * 0.122, 0.068, z], [s * 0.231, 0.217, z * 1.37], 0.051, 0.002, 6);
        else rock(arm, edge, [s * 0.228, -0.004, z], [0.024, 0.024, 0.024]);
      }
    } else rod(arm, leather, [s * 0.068, -0.116, 0], [s * 0.077, -0.156, 0], 0.136, 0.137);
    rod(fore, skin, [0, 0, 0], [0, -0.09, 0.267], 0.114, 0.096);
    rod(fore, scout ? leather : iron, [0, -0.025, 0.077], [0, -0.079, 0.232], 0.131, 0.113);
    for (const d of [0.32, 0.72])
      rod(
        fore,
        scout ? hide : trim,
        [0, -d * 0.09, d * 0.267],
        [0, -d * 0.09 - 0.01, d * 0.267 + 0.03],
        0.135 - d * 0.017,
        0.131 - d * 0.017,
      );
    ball(hand, shade, [0, 0, 0.031], [0.119, 0.121, 0.102]);
    for (let j = -1; j <= 1; j++) box(hand, skin, [s * 0.014, 0.054 * j, 0.092], [0.142, 0.055, 0.089]);
    ball(hand, chin, [-s * 0.066, 0.042, 0.044], [0.047, 0.066, 0.074]);
    return { leg, knee, foot, arm, fore, hand };
  });
  const weapon = joint(limbs[0].hand, "Axe");
  const h = scout ? 0.476 : chief ? 0.651 : 0.56;
  rod(weapon, leather, [0, -0.192, 0], [0, h + 0.097, 0], 0.041, 0.036);
  for (const y of [-0.192, 0.127, h - 0.16, h + 0.061])
    rod(weapon, trim, [0, y, 0], [0, y + 0.04, 0], 0.049, 0.048);
  rock(weapon, iron, [0, -0.19, 0], [0.059, 0.066, 0.059]);
  const blade = joint(weapon, "Blade", [0, h, 0]);
  const reach = chief ? 0.324 : guard ? 0.27 : scout ? 0.22 : 0.294;
  for (const s of chief ? sides : [-1]) {
    const x = s * reach;
    const lower = guard ? -0.173 : scout ? -0.224 : -0.276;
    plate(
      blade,
      steel,
      [0, 0, -0.044],
      [
        [0, 0.073],
        [x * 0.55, 0.118],
        [x * 0.84, 0.207],
        [x, 0.045],
        [x * 0.947, -0.104],
        [x * 0.722, lower],
        [x * 0.56, -0.113],
        [0, -0.059],
      ],
      0.087,
    );
    plate(
      blade,
      edge,
      [0, 0, -0.049],
      [
        [x * 0.84, 0.207],
        [x, 0.045],
        [x * 0.947, -0.104],
        [x * 0.722, lower],
        [x * 0.731, -0.084],
        [x * 0.786, 0.026],
      ],
      0.098,
    );
    for (const z of [-0.055, 0.055])
      rod(blade, chief ? gold : iron, [x * 0.134, -0.009, z], [x * 0.666, 0.04, z], 0.026, 0.009, 5);
  }
  if (!chief) rod(blade, steel, [0.03, 0, 0], [0.178, 0.024, 0], 0.077, guard ? 0.053 : 0.005, 6);
  box(blade, iron, [0, 0, 0], [0.127, 0.159, 0.143]);
  for (const z of [-0.077, 0.077]) rock(blade, gold, [0, 0, z], [0.043, 0.052, 0.019]);
  joint(blade, "Contact", [-reach, 0.045, 0]);
  finish();
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const g = mergeVertices(obj.geometry, 1e-5);
    g.setAttribute(
      "color",
      new T.Uint8BufferAttribute(
        Uint8Array.from(g.attributes.color.array, (v: number) => Math.round(v * 255)),
        3,
        true,
      ),
    );
    obj.geometry = g;
  });
  const { PI, sin, cos } = Math;
  const nodes = [
    hips,
    body,
    head,
    jaw,
    clothFront,
    cape,
    weapon,
    ...limbs.flatMap((l) => [l.leg, l.knee, l.foot, l.arm, l.fore, l.hand]),
  ];
  function pose(action: string, t: number) {
    const a = t * PI * 2,
      walk = action === "walk",
      idle = action === "idle";
    const pulse = (x: number, w: number) => (Math.abs(t - x) >= w ? 0 : (1 + cos((PI * (t - x)) / w)) * 0.5);
    const hit = action === "hit" ? pulse(0.31, 0.31) : 0;
    const ready = action === "attack" ? pulse(0.241, 0.24) : 0,
      slam = action === "attack" ? pulse(0.5, scout ? 0.179 : 0.224) : 0;
    const fall = action === "death" ? T.MathUtils.smoothstep(t, 0.112, 0.79) : 0;
    const beat = idle ? sin(a) : walk ? sin(2 * a) : 0;
    hips.position.set(
      walk ? 0.045 * cos(a) : 0,
      0.498,
      (scout ? 0.247 : 0.202) * slam - 0.086 * ready - 0.071 * hit,
    );
    hips.rotation.set(-fall * 1.545, 0, -0.137 * fall);
    body.rotation.set(
      0.056 + (scout ? 0.105 : 0) + 0.03 * beat - 0.203 * ready + 0.215 * slam - 0.317 * hit + 0.012 * fall,
      0.087 * beat - 0.57 * ready + 0.325 * slam,
      0.154 * hit - 0.062 * ready,
    );
    head.rotation.set(
      -0.064 - (scout ? 0.093 : 0) - 0.047 * beat - 0.257 * hit - 0.165 * slam + 0.227 * fall,
      0.328 * ready - 0.21 * slam + (idle ? 0.154 * sin(a) : 0),
      -0.152 * hit + 0.36 * fall,
    );
    jaw.rotation.x = 0.022 + 0.021 * beat + 0.496 * ready + 0.21 * slam + 0.39 * hit + 0.22 * fall;
    clothFront.rotation.x = -0.262 + 0.09 * beat - 0.207 * slam;
    cape.rotation.x = 0.272 + 0.081 * beat + 0.41 * slam + 0.17 * ready - 0.321 * fall;
    for (const [i, s] of sides.entries()) {
      const { arm, fore, leg, knee, foot, hand } = limbs[i];
      const swing = walk ? s * sin(a) : 0,
        lift = walk ? Math.max(0, s * cos(a)) : 0;
      leg.rotation.x =
        -swing * 0.537 -
        0.214 * lift +
        0.112 * s * slam +
        (chief ? 0.291 : scout ? 0.103 : guard ? 0.152 : 0.227) * fall;
      leg.position.y = 0.075 * lift;
      knee.rotation.x = 0.405 * lift + 0.266 * fall;
      foot.rotation.x = -leg.rotation.x - knee.rotation.x + 0.23 * lift;
      arm.rotation.set(
        0.046 * beat -
          0.453 * swing +
          (i ? -0.347 * ready + 0.347 * slam : 0.32 * ready - 0.952 * slam) -
          0.31 * hit +
          0.58 * fall,
        s * (chief ? 0.36 : 0.277) * fall + 0.017 * beat + (i ? 0.24 * slam : -0.196 * ready),
        s * (0.144 + (i ? 0.206 : 1.326) * ready + 0.189 * hit + 0.818 * fall),
      );
      fore.rotation.x =
        -0.063 - 0.045 * beat + (i ? -0.318 * ready : -1.074 * ready + 0.247 * slam) + 1.245 * fall;
      hand.rotation.y = s * 0.132 * hit;
    }
    // Rotate the edge forward through a descending cut. The hand remains on the haft.
    root.updateMatrixWorld(true);
    weapon.quaternion
      .copy(limbs[0].hand.getWorldQuaternion(new T.Quaternion()).invert())
      .multiply(
        new T.Quaternion().setFromEuler(
          new T.Euler(
            0.307 + 0.049 * beat - 0.96 * ready + 0.842 * slam + 1.264 * fall,
            0.19 + 0.297 * ready + 1.18 * slam - 0.19 * fall,
            0.21 + 0.86 * ready - 0.153 * slam + 1.194 * fall,
            "XYZ",
          ),
        ),
      );
    root.updateMatrixWorld(true);
    hips.position.y -= new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = [];
  for (const [name, duration] of Object.entries({
    idle: 2.4,
    walk: scout ? 0.91 : 1.05,
    attack: (token.impactCueMs! * 2) / 1000,
    hit: 0.52,
    death: 1.34,
  })) {
    const frames = name === "idle" ? 24 : 48,
      times = Array.from({ length: frames + 1 }, (_, i) => (duration * i) / frames);
    const tracks: T.KeyframeTrack[] = [];
    const keys = nodes.map(() => ({ r: [] as number[], p: [] as number[] }));
    times.forEach((_, i) => {
      pose(name, i / frames);
      nodes.forEach((node, j) => {
        keys[j].r.push(...node.quaternion.toArray());
        keys[j].p.push(...node.position.toArray());
      });
    });
    nodes.forEach((node, i) => {
      const { p, r } = keys[i];
      if (r.some((v, j) => Math.abs(v - r[j % 4]) > 1e-6) || node === weapon)
        tracks.push(new T.QuaternionKeyframeTrack(node.name + ".quaternion", times, r));
      if (
        p.some((v, j) => Math.abs(v - p[j % 3]) > 1e-6) ||
        node === hips ||
        node === limbs[0].leg ||
        node === limbs[1].leg
      )
        tracks.push(new T.VectorKeyframeTrack(node.name + ".position", times, p));
    });
    const clip =
      name === "attack" ? token.attackClips.melee! : token.clips[name as "idle" | "walk" | "hit" | "death"]!;
    clips.push(new T.AnimationClip(clip, duration, tracks));
  }
  pose("idle", 0);
  return { root, clips, token };
}
async function main() {
  for (const token of [ORC_BATEDOR_TOKEN, ORC_GUERREIRO_TOKEN, ORC_GUARDA_TOKEN, CAPITAO_ORC_TOKEN]) {
    const { root, clips } = build(token);
    const path = "public" + token.url;
    const bytes = await exportGlb(root, clips, path);
    console.log(path, bytes);
    const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
    if (token !== CAPITAO_ORC_TOKEN) continue;
    const base = "assets/monsters/batch3/",
      file = "glbs/capitao-orc.glb";
    copyFileSync(path, base + file);
    const sums = base + "SHA256SUMS",
      manifest = base + "batch3-manifest.json";
    writeFileSync(
      sums,
      readFileSync(sums, "utf8").replace(/^[a-f0-9]+  glbs\/capitao-orc.glb$/m, hash + "  " + file),
    );
    const data = JSON.parse(readFileSync(manifest, "utf8"));
    Object.assign(
      data.models.find((m: { id: string }) => m.id === token.id),
      {
        original: "assets/monsters/orcs/build.ts",
        bytes,
        bounds: new T.Box3()
          .setFromObject(root, true)
          .getSize(new T.Vector3())
          .toArray()
          .map((x) => +x.toFixed(3)),
        clips: Object.fromEntries(
          clips.map((c) => [c.name, { durationMs: Math.round(c.duration * 1000), tracks: c.tracks.length }]),
        ),
      },
    );
    writeFileSync(manifest, JSON.stringify(data, null, 2) + "\n");
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
