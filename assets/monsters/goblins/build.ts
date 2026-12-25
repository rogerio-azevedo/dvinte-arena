import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { exportGlb } from "../../../scripts/tokens/export";
import { joint, sculpt, type Point } from "../forja/sculpt";
import {
  GOBLIN_SUCATEIRO_TOKEN,
  GOBLIN_GUARDA_TOKEN,
  HOBGOBLIN_CAPATAZ_TOKEN,
} from "../../../lib/minis/monster-tokens";

type Role = "scout" | "guard" | "boss";
function build(role: Role) {
  const boss = role === "boss",
    scout = role === "scout";
  const { rod, plate, rock, loop, box, lit, finish } = sculpt();
  const skin = boss ? 0xc05132 : scout ? 0x80af41 : 0x63934a,
    shade = boss ? 0x862c20 : scout ? 0x467039 : 0x355f38;
  const inner = boss ? 0x632437 : 0xad6f43,
    lip = boss ? 0xe8884b : 0xacc965;
  const brass = boss ? 0xffbe50 : 0xd79543,
    metal = boss ? 0x344058 : 0x53687b,
    edge = 0xadc4c6,
    dark = 0x202133,
    ink = 0x180f1c;
  const leather = 0x583022,
    hide = 0x894929,
    bone = 0xffe4ac;
  const cloth = scout ? 0x107679 : boss ? 0x8d1428 : 0xb92e24,
    fold = scout ? 0x103a46 : 0x5d1326;
  const sides = [-1, 1] as const;
  const root = new T.Group();
  root.name = "Root";
  const hips = joint(root, "Hips", [0, boss ? 0.55 : 0.39, 0]),
    body = joint(hips, "Chest", [0, 0.04, 0]);
  const shoulder = boss ? 0.46 : 0.32,
    w = boss ? 0.315 : 0.237;
  const head = joint(body, "Head", [0, shoulder + 0.285, boss ? 0.032 : 0.085]);
  const ball = (n: T.Group, c: number, p: Point, r: Point, rot: Point = [0, 0, 0]) => rock(n, c, p, r, rot, true);
  // Large cheek planes, lifted muzzle and independently posed ears.
  ball(head, skin, [0, 0, 0], [0.319, 0.281, 0.259]);
  ball(head, shade, [0, -0.108, 0.061], [0.279, 0.166, 0.214]);
  ball(head, lip, [0, -0.146, 0.134], [0.224, 0.123, 0.159]);
  const jaw = joint(head, "Jaw", [0, -0.153, 0.122]);
  ball(jaw, lip, [0, -0.041, 0.042], [0.192, 0.085, 0.139]);
  for (const s of sides) {
    const ear = joint(head, s < 0 ? "EarR" : "EarL", [s * 0.235, 0.015, -0.012]);
    const tip = boss ? 0.218 : 0.328;
    plate(
      ear,
      skin,
      [0, 0, -0.045],
      [
        [0, -0.105],
        [s * 0.108, -0.075],
        [s * tip, 0.172],
        [s * 0.12, 0.115],
        [0, 0.092],
      ],
      0.061,
    );
    plate(
      ear,
      inner,
      [0, 0, 0.024],
      [
        [s * 0.047, -0.063],
        [s * 0.098, -0.036],
        [s * (tip - 0.067), 0.121],
        [s * 0.061, 0.06],
      ],
      0.008,
    );
    if (s === 1 || boss) loop(ear, brass, [s * 0.107, -0.072, 0.03], 0.042, 0.012);
    ball(head, skin, [s * 0.174, -0.077, 0.139], [0.117, 0.075, 0.095], [0, 0, s * 0.39]);
    const eye = joint(head, "Eye" + (s < 0 ? "R" : "L"), [s * 0.134, 0.012, 0.217]);
    eye.rotation.set(0, s * 0.4, s * 0.31);
    ball(eye, ink, [0, 0, 0], [0.104, 0.077, 0.035]);
    ball(eye, lit(boss ? 0xff941e : 0xffc737), [0, 0.002, 0.013], [0.085, 0.056, 0.031]);
    ball(eye, ink, [-s * 0.017, 0, 0.043], [0.022, 0.045, 0.009]);
    rock(eye, lit(0xfff7d2), [-s * 0.028, 0.018, 0.051], [0.009, 0.011, 0.006]);
    plate(
      eye,
      boss ? ink : shade,
      [0, 0, 0.041],
      [
        [-s * 0.104, 0.012],
        [s * 0.019, 0.034],
        [s * 0.121, 0.063],
        [s * 0.043, 0.102],
        [-s * 0.084, 0.079],
      ],
      0.014,
    );
    rod(head, ink, [0, -0.176, 0.295], [s * 0.18, -0.132 + (s === 1 && scout ? 0.029 : 0), 0.241], 0.013, 0.009);
    rod(
      jaw,
      bone,
      [s * 0.134, -0.037, 0.15],
      [s * 0.148, boss ? 0.092 : 0.042, 0.169],
      boss ? 0.04 : 0.027,
      0.002,
      6,
    );
  }
  rock(head, skin, [0, -0.046, 0.278], [0.086, 0.089, 0.104], [-0.21, 0, 0]);
  for (const s of sides) rock(head, shade, [s * 0.041, -0.08, 0.335], [0.019, 0.012, 0.022]);
  if (boss) loop(head, brass, [0, -0.102, 0.346], 0.033, 0.008);
  if (scout) {
    ball(head, fold, [0, 0.09, -0.085], [0.355, 0.284, 0.286]);
    ball(head, cloth, [0, 0.158, -0.066], [0.344, 0.226, 0.283]);
    rod(head, fold, [0, 0.183, -0.15], [0, 0.07, -0.427], 0.174, 0.028);
    rod(head, leather, [0, 0.123, 0], [0, 0.216, 0], 0.33, 0.322, 14);
    for (const s of sides) {
      const lens = joint(head, s === 1 ? "LensL" : "LensR", [s * 0.119, 0.225, 0.252]);
      lens.rotation.y = s * 0.34;
      rod(lens, leather, [0, 0, -0.084], [0, 0, 0.022], 0.123, 0.104, 10);
      loop(lens, brass, [0, 0, 0.026], 0.086, 0.016, [0, 0, 0], 10);
      ball(lens, 0x173542, [0, 0, 0.022], [0.08, 0.08, 0.029]);
      rock(lens, 0x65e6d2, [-0.024, 0.025, 0.047], [0.033, 0.015, 0.006], [0, 0, 0.61]);
    }
  } else {
    ball(head, metal, [0, 0.128, -0.044], [0.336, 0.235, 0.298]);
    rod(head, dark, [0, 0.097, -0.017], [0, 0.177, -0.017], 0.355, 0.337, 14);
    rod(head, brass, [0, 0.128, -0.017], [0, 0.152, -0.017], 0.357, 0.355, 14);
    for (const s of sides) {
      plate(
        head,
        metal,
        [s * 0.25, 0, 0.033],
        [
          [0, 0.13],
          [s * 0.062, 0.11],
          [s * 0.056, -0.175],
          [0, -0.212],
          [-s * 0.029, -0.127],
        ],
        0.086,
        [0, s * 0.37, 0],
      );
      rock(head, brass, [s * 0.294, 0.041, 0.131], [0.026, 0.026, 0.022]);
    }
    plate(
      head,
      brass,
      [0, 0.161, 0.311],
      [
        [0, -0.08],
        [-0.056, 0.015],
        [0, 0.129],
        [0.056, 0.015],
      ],
      0.023,
    );
    if (boss) {
      for (const s of sides) {
        rod(head, brass, [s * 0.042, 0.169, 0.302], [s * 0.234, 0.24, 0.225], 0.034, 0.038);
        rod(head, brass, [s * 0.234, 0.24, 0.225], [s * 0.335, 0.427, 0.157], 0.045, 0.002);
      }
      rod(head, brass, [0, 0.313, -0.056], [0, 0.411, -0.056], 0.1, 0.069);
      ball(head, ink, [0, 0.456, -0.096], [0.105, 0.105, 0.139]);
      rod(head, ink, [0, 0.482, -0.141], [0, 0.265, -0.394], 0.095, 0.019);
    } else {
      for (let i = 0; i < 6; i++) {
        const a = i * 0.36;
        rod(
          head,
          cloth,
          [0, 0.122 + 0.207 * Math.cos(a), -0.037 - 0.264 * Math.sin(a)],
          [0, 0.127 + 0.327 * Math.cos(a), -0.039 - 0.38 * Math.sin(a)],
          0.049,
          0.044,
          6,
        );
      }
    }
  }
  // Leather jerkin, crossed strap, sash and belt.
  rod(body, scout ? leather : dark, [0, -0.097, 0], [0, shoulder, 0], w * 0.78, w, 10);
  rod(body, scout ? hide : metal, [0, 0.09, 0], [0, shoulder + 0.013, 0], w * 0.77, w * 1.04, 10);
  for (let i = 0; i < 3; i++) {
    const y = 0.093 + (i * (shoulder - 0.09)) / 3;
    rod(
      body,
      boss ? brass : leather,
      [0, y, 0],
      [0, y + 0.021, 0],
      w * (0.86 + i * 0.08),
      w * (0.86 + i * 0.08),
      10,
    );
  }
  box(body, leather, [0, shoulder * 0.64, w * 0.913], [0.083, shoulder * 1.34, 0.043], [0, 0, -0.855]);
  rod(body, dark, [0, -0.041, 0], [0, 0.039, 0], w * 0.91, w * 0.91, 10);
  box(body, brass, [0, 0.004, w * 0.913], [0.117, 0.085, 0.023]);
  box(body, leather, [0, 0.004, w * 0.96], [0.067, 0.042, 0.022]);
  box(body, hide, [-w * 0.74, 0, w * 0.55], [0.128, 0.127, 0.091], [0, -0.48, 0]);
  rock(body, brass, [-w * 0.82, 0, w * 0.75], [0.019, 0.019, 0.021]);
  rod(body, fold, [0, shoulder - 0.061, 0], [0, shoulder + 0.079, 0], w * 1.11, w * 0.79, 12);
  rod(body, cloth, [0, shoulder - 0.03, 0], [0, shoulder + 0.053, 0], w * 1.12, w * 0.97, 12);
  plate(
    body,
    cloth,
    [0, shoulder - 0.038, w * 1.024],
    [
      [-0.127, 0.026],
      [0.116, 0.029],
      [-0.041, -0.103],
    ],
    0.02,
  );
  const cape = joint(body, "Mantle", [0, shoulder, -w * 0.84]);
  plate(
    cape,
    cloth,
    [0, 0, 0],
    [
      [-w, 0],
      [w, 0],
      [w * 1.14, -shoulder],
      [0.079, -shoulder * 0.92],
      [-w * 0.4, -shoulder * 1.34],
      [-w, -shoulder * 1.07],
    ],
    0.028,
  );
  const limbs = sides.map((s) => {
    const key = s < 0 ? "R" : "L";
    const arm = joint(body, "Arm" + key, [s * w, shoulder - 0.036, 0]);
    const len = boss ? 0.294 : 0.214;
    rod(arm, skin, [0, 0, 0], [s * 0.081, -len, 0.034], 0.105, 0.084);
    ball(arm, scout ? hide : metal, [s * 0.032, 0, 0], [0.148, 0.128, 0.168]);
    rod(arm, scout ? leather : brass, [s * 0.042, -0.063, 0], [s * 0.042, -0.037, 0], 0.153, 0.144);
    if (boss)
      for (const z of [-0.075, 0.075])
        rod(arm, brass, [s * 0.104, 0.051, z], [s * 0.181, 0.168, z], 0.042, 0.001, 5);
    const fore = joint(arm, "Fore" + key, [s * 0.081, -len, 0.034]);
    rod(fore, leather, [0, 0, 0], [0, 0, len], 0.087, 0.069);
    for (const f of [0.17, 0.81])
      rod(fore, scout ? hide : edge, [0, 0, len * f], [0, 0, len * f + 0.024], 0.09, 0.09);
    const hand = joint(fore, "Hand" + key, [0, 0, len]);
    ball(hand, shade, [0, 0, 0], [0.097, 0.099, 0.097]);
    for (let j = 0; j < 3; j++) box(hand, skin, [s * 0.027, j * 0.041 - 0.046, 0.061], [0.104, 0.039, 0.056]);
    const leg = joint(hips, "Leg" + key, [s * w * 0.49, 0, 0]);
    const h = hips.position.y;
    rod(leg, dark, [0, 0, 0], [s * 0.044, -h * 0.74, 0.017], 0.1, 0.092);
    rod(leg, leather, [s * 0.044, -h + 0.06, 0], [s * 0.044, -h * 0.45, 0.017], 0.103, 0.108);
    rod(leg, hide, [s * 0.044, -h * 0.51, 0.017], [s * 0.044, -h * 0.4, 0.017], 0.116, 0.113);
    box(leg, leather, [s * 0.044, -h + 0.078, 0.053], [0.209, 0.137, 0.303], [0, s * 0.15, 0]);
    box(leg, dark, [s * 0.044, -h + 0.028, 0.057], [0.213, 0.056, 0.313], [0, s * 0.15, 0]);
    if (!scout) ball(leg, metal, [s * 0.05, -h * 0.66, 0.104], [0.084, h * 0.219, 0.048]);
    return { leg, arm, fore, hand };
  });
  const weapon = joint(limbs[0].hand, boss ? "Longsword" : "Morningstar");
  rod(weapon, hide, [0, -0.156, 0], [0, 0.41, 0], 0.036, 0.035);
  rock(weapon, brass, [0, -0.153, 0], [0.057, 0.054, 0.057]);
  const reach = boss ? 0.913 : 0.479;
  if (boss) {
    box(weapon, brass, [0, 0.134, 0], [0.314, 0.061, 0.067]);
    rock(weapon, cloth, [0, 0.14, 0.044], [0.046, 0.046, 0.023]);
    plate(
      weapon,
      edge,
      [0, 0, -0.018],
      [
        [-0.059, 0.159],
        [0.059, 0.159],
        [0.052, 0.761],
        [0, 0.912],
        [-0.052, 0.761],
      ],
      0.036,
    );
    plate(
      weapon,
      metal,
      [0, 0, 0.029],
      [
        [-0.013, 0.162],
        [0.013, 0.162],
        [0, 0.762],
      ],
      0.004,
    );
  } else {
    rod(weapon, brass, [0, 0.242, 0], [0, 0.304, 0], 0.048, 0.062);
    rock(weapon, metal, [0, 0.364, 0], [0.131, 0.126, 0.131]);
    for (const [x, y, z] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0.58, 0.58, 0.58],
      [-0.58, 0.58, 0.58],
      [0.58, 0.58, -0.58],
      [-0.58, 0.58, -0.58],
    ]) {
      rod(
        weapon,
        edge,
        [x * 0.087, 0.364 + y * 0.087, z * 0.087],
        [x * 0.188, 0.364 + y * 0.188, z * 0.188],
        0.041,
        0.001,
        5,
      );
    }
  }
  joint(weapon, "Contact", [0, boss ? reach : 0.552, 0]);
  const shield = joint(limbs[1].hand, "Shield", [0, 0, 0.091]);
  const radius = boss ? 0.342 : scout ? 0.206 : 0.258;
  const count = boss ? 6 : scout ? 10 : 8;
  rod(shield, dark, [0, 0, -0.046], [0, 0, 0.02], radius, radius, count);
  rod(shield, boss ? brass : edge, [0, 0, 0.019], [0, 0, 0.051], radius, radius * 0.958, count);
  rod(
    shield,
    scout ? hide : boss ? fold : metal,
    [0, 0, 0.051],
    [0, 0, 0.065],
    radius * 0.825,
    radius * 0.82,
    count,
  );
  for (let j = 0; j < count; j++) {
    const a = (2 * Math.PI * j) / count;
    rock(shield, dark, [Math.sin(a) * radius * 0.895, Math.cos(a) * radius * 0.895, 0.05], [0.016, 0.016, 0.015]);
  }
  if (!scout)
    for (const s of sides)
      plate(
        shield,
        boss ? brass : bone,
        [0, 0, 0.069],
        [
          [s * 0.02, -radius * 0.63],
          [s * radius * 0.61, radius * 0.38],
          [s * radius * 0.31, radius * 0.26],
          [0, -0.045],
        ],
        0.013,
      );
  rock(shield, brass, [0, 0, 0.083], [0.077, 0.077, 0.055]);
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
  const token = boss ? HOBGOBLIN_CAPATAZ_TOKEN : scout ? GOBLIN_SUCATEIRO_TOKEN : GOBLIN_GUARDA_TOKEN;
  const { sin, cos, PI } = Math;
  const nodes = [
    hips,
    body,
    head,
    jaw,
    cape,
    weapon,
    shield,
    ...limbs.flatMap((l) => [l.leg, l.arm, l.fore]),
    ...sides.map((s) => head.getObjectByName(s < 0 ? "EarR" : "EarL")!),
  ];
  function pose(action: string, t: number) {
    const a = t * PI * 2,
      walk = action === "walk",
      idle = action === "idle";
    const pulse = (x: number, span: number) =>
      Math.abs(t - x) >= span ? 0 : (1 + cos((PI * (t - x)) / span)) * 0.5;
    const hit = action === "hit" ? pulse(0.29, 0.29) : 0,
      wind = action === "attack" ? pulse(0.263, 0.22) : 0;
    const cut = action === "attack" ? pulse(0.5, 0.208) : 0;
    const fall = action === "death" ? T.MathUtils.smoothstep(t, 0.1, 0.79) : 0;
    const beat = idle ? sin(a) : walk ? sin(2 * a) : 0;
    hips.position.set(
      walk ? 0.036 * cos(a) : 0,
      boss ? 0.55 : 0.39,
      (boss ? 0.179 : 0.139) * cut - 0.067 * wind - 0.059 * hit,
    );
    hips.rotation.set(-fall * 1.52, 0, fall * 0.26);
    body.rotation.set(
      0.052 + 0.023 * beat - 0.131 * wind + 0.194 * cut - 0.27 * hit + 0.13 * fall,
      0.061 * beat + -0.52 * wind + 0.22 * cut,
      -0.16 * hit + 0.09 * wind,
    );
    head.rotation.set(
      -0.045 - 0.042 * beat - 0.19 * hit - 0.165 * cut + 0.21 * fall,
      0.36 * wind - 0.18 * cut + (idle ? 0.14 * sin(a) : 0),
      -0.097 * hit + 0.38 * fall,
    );
    jaw.rotation.x = 0.043 + 0.021 * beat + 0.42 * wind + 0.21 * cut + 0.46 * hit + 0.1 * fall;
    cape.rotation.x = 0.23 + 0.067 * beat + 0.33 * cut + 0.21 * wind - 0.34 * fall;
    for (const [i, s] of sides.entries()) {
      const { arm, fore, leg } = limbs[i];
      const swing = walk ? s * sin(a) : 0;
      leg.rotation.x = -swing * 0.51 + 0.09 * s * cut - 0.21 * fall;
      leg.position.y = walk ? 0.067 * Math.max(0, s * cos(a)) : 0;
      arm.rotation.set(
        0.042 * beat - 0.38 * swing + (i ? 0.142 * wind - 0.21 * cut : 0.51 * wind - 0.52 * cut) - 0.29 * hit,
        0.017 * beat + (i ? 0.35 * cut : -0.253 * wind),
        s * (0.073 + (i ? 0 : wind * 1.33) + 0.23 * hit + 0.79 * fall),
      );
      fore.rotation.x = -0.087 - 0.033 * beat + (i ? -0.12 * wind : -0.79 * wind + 0.31 * cut) + 0.49 * fall;
      head.getObjectByName(s < 0 ? "EarR" : "EarL")!.rotation.z = s * (0.063 * beat - 0.22 * hit + 0.117 * wind);
    }
    weapon.rotation.set(
      (boss ? 0.58 : 0.32) - 0.36 * wind + (boss ? 0.97 : 1.235) * cut + 0.11 * hit,
      0.12 * cut,
      0.37 - 0.036 * beat - 0.49 * cut + 0.69 * wind - 1.22 * fall,
    );
    shield.rotation.y = 0.41 + 0.24 * cut - 0.32 * wind;
    root.updateMatrixWorld(true);
    hips.position.y -= new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = [];
  for (const [name, duration] of Object.entries({
    idle: 2.4,
    walk: boss ? 0.98 : 0.86,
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
      if (r.some((v, j) => Math.abs(v - r[j % 4]) > 1e-6) || node === shield)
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
  for (const role of ["scout", "guard", "boss"] as const) {
    const { root, clips, token } = build(role);
    console.log(token.id, await exportGlb(root, clips, "public" + token.url));
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
