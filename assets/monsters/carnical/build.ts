import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { exportGlb } from "../../../scripts/tokens/export";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { CARNICAL_TOKEN as token } from "../../../lib/minis/monster-tokens";

function build() {
  const { rod, rock, plate, loop, lit, finish } = sculpt();
  const skin = 0x88ae9b,
    pale = 0xb6c6a1,
    shade = 0x497978,
    deep = 0x274854;
  const dark = 0x151125,
    hair = 0x2a1d40,
    lock = 0x4b3057,
    lip = 0x512543;
  const cloth = 0x762740,
    hem = 0xb34743,
    leather = 0x502c2b,
    iron = 0x394155,
    rim = 0x808393,
    bronze = 0xc58345;
  const bone = 0xffe6ad,
    claw = 0xffedc5;
  const sides = [-1, 1] as const;
  const ball = (n: T.Group, c: number, p: Point, r: Point, rot: Point = [0, 0, 0]) => rock(n, c, p, r, rot, true);
  const root = new T.Group();
  root.name = "Root";
  const hips = joint(root, "Pelvis", [0, 0.504, 0]),
    body = joint(hips, "Spine", [0, 0.08, -0.027]);
  const neck = joint(body, "Hunch", [0, 0.344, 0.035]),
    head = joint(neck, "Head", [0, 0.111, 0.249]);
  const jaw = joint(head, "Jaw", [0, -0.072, 0.075]);
  // Tapered abdomen, flared upper ribs and a hunched ridge visible from overhead.
  ball(hips, deep, [0, 0.012, 0], [0.186, 0.121, 0.132]);
  rod(body, shade, [0, -0.062, 0], [0, 0.241, -0.035], 0.124, 0.174);
  ball(body, skin, [0, 0.257, -0.012], [0.255, 0.213, 0.149], [0.2, 0, 0]);
  ball(body, shade, [0, 0.302, -0.057], [0.231, 0.173, 0.167]);
  for (let j = 0; j < 5; j++) {
    const y = 0.089 + j * 0.075;
    rock(body, deep, [0, y, -0.137 - 0.063 * Math.sin(j * 0.72)], [0.068, 0.072, 0.061]);
    rod(body, shade, [0, y, -0.13], [0, y + 0.072, -0.215 - 0.085 * Math.sin(j * 0.72)], 0.047, 0.002, 5);
  }
  for (const s of sides) {
    ball(body, pale, [s * 0.104, 0.301, 0.106], [0.128, 0.079, 0.058], [0.2, s * 0.18, s * 0.284]);
    for (let j = 0; j < 3; j++) {
      const y = 0.136 + 0.043 * j;
      rod(body, skin, [s * 0.03, y - 0.045, 0.117], [s * (0.155 + j * 0.022), y, 0.043], 0.027, 0.038, 7);
      rod(body, shade, [s * 0.039, y - 0.073, 0.112], [s * (0.144 + j * 0.021), y - 0.03, 0.045], 0.012, 0.021, 6);
    }
  }
  ball(neck, shade, [0, 0.046, 0.107], [0.168, 0.155, 0.201]);
  // A wide face, swept ears, split brow and long interlocking fangs.
  ball(head, skin, [0, 0.029, 0], [0.261, 0.264, 0.239]);
  ball(head, shade, [0, -0.053, 0.03], [0.236, 0.159, 0.206]);
  ball(head, pale, [0, -0.063, 0.126], [0.187, 0.09, 0.148]);
  ball(head, dark, [0, -0.122, 0.123], [0.192, 0.094, 0.132]);
  ball(jaw, lip, [0, -0.077, 0.078], [0.173, 0.088, 0.105]);
  ball(jaw, skin, [0, -0.105, 0.073], [0.178, 0.081, 0.124]);
  rock(jaw, pale, [0, -0.144, 0.12], [0.112, 0.079, 0.081]);
  for (const s of sides) {
    const ear = joint(head, "Ear" + (s < 0 ? "R" : "L"), [s * 0.191, 0, -0.012]);
    ear.rotation.y = s * 0.63;
    plate(
      ear,
      shade,
      [0, 0, -0.025],
      [
        [0, -0.1],
        [s * 0.086, -0.058],
        [s * 0.195, 0.123],
        [s * 0.073, 0.089],
        [0, 0.083],
      ],
      0.044,
    );
    plate(
      ear,
      lip,
      [0, 0, 0.025],
      [
        [s * 0.035, -0.059],
        [s * 0.089, -0.021],
        [s * 0.148, 0.085],
        [s * 0.052, 0.046],
      ],
      0.007,
    );
    if (s === 1) loop(ear, bronze, [s * 0.083, -0.058, 0.028], 0.038, 0.01);
    const eye = joint(head, "Socket" + s, [s * 0.121, 0.026, 0.194]);
    eye.rotation.set(0, s * 0.487, s * 0.328);
    ball(eye, deep, [0, -0.008, 0], [0.113, 0.097, 0.049]);
    ball(eye, dark, [0, 0.003, 0.022], [0.106, 0.068, 0.042]);
    const ember = joint(eye, s === 1 ? "EmberL" : "EmberR", [-s * 0.018, 0.003, 0.061]);
    ball(ember, lit(0xff8c0d), [0, 0, 0], [0.058, 0.039, 0.015]);
    ball(ember, lit(0xffee67), [-s * 0.007, 0.002, 0.012], [0.029, 0.03, 0.011]);
    rod(eye, skin, [-s * 0.094, 0.039, 0.056], [s * 0.103, 0.069, 0.021], 0.036, 0.049, 6);
    rock(head, skin, [s * 0.179, -0.051, 0.16], [0.083, 0.053, 0.066], [0, 0, s * 0.48]);
    rod(jaw, shade, [s * 0.174, 0.039, 0.002], [s * 0.135, -0.119, 0.067], 0.037, 0.042);
    for (let i = 0; i < 4; i++) {
      const x = s * (0.018 + i * 0.039),
        z = 0.26 - 0.006 * i * i;
      rod(
        head,
        bone,
        [x, -0.085, z],
        [x, -(i === 2 ? 0.175 : 0.126), z + 0.006],
        i === 2 ? 0.024 : 0.018,
        0.003,
        5,
      );
      if (i !== 2)
        rod(jaw, bone, [x, -0.086, z - 0.079], [x, -(i === 3 ? 0.008 : 0.045), z - 0.069], 0.021, 0.002, 5);
    }
  }
  rock(head, shade, [0, -0.027, 0.248], [0.049, 0.061, 0.049]);
  for (const s of sides) rock(head, deep, [s * 0.024, -0.055, 0.277], [0.014, 0.022, 0.009]);
  joint(head, "BiteTip", [0, -0.125, 0.267]);
  // Widow's peak and swept, uneven locks.
  ball(head, hair, [0, 0.153, -0.047], [0.278, 0.182, 0.277]);
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.058,
      h = 0.38 - Math.abs(i) * 0.033;
    rod(head, i % 2 ? lock : hair, [x, 0.186, 0.063], [x * 1.16, h, -0.218], 0.083, 0.006, 5);
    rod(head, hair, [x, 0.144, -0.167], [x * 1.31, 0.066 - Math.abs(i) * 0.043, -0.334], 0.093, 0.005, 5);
  }
  plate(
    head,
    hair,
    [0, 0.175, 0.191],
    [
      [-0.126, 0.059],
      [0, -0.087],
      [0.154, 0.05],
    ],
    0.032,
    [-0.36, 0, 0],
  );
  // Remains of a torn burial wrap. One broken manacle trails from the right arm.
  const rag = joint(hips, "Shroud", [0, 0.013, 0.142]);
  rod(hips, leather, [0, -0.034, 0], [0, 0.062, 0], 0.195, 0.183, 10);
  rod(hips, cloth, [0, -0.027, 0], [0, 0.022, 0], 0.202, 0.202, 10);
  plate(
    rag,
    cloth,
    [0, 0, 0.05],
    [
      [-0.153, 0.012],
      [0.134, 0.017],
      [0.171, -0.109],
      [0.067, -0.075],
      [0.026, -0.244],
      [-0.05, -0.15],
      [-0.102, -0.201],
    ],
    0.012,
  );
  plate(
    rag,
    hem,
    [0, 0, 0.079],
    [
      [-0.138, 0.007],
      [-0.11, 0.007],
      [-0.091, -0.137],
    ],
    0.008,
  );
  loop(hips, bronze, [-0.076, 0.011, 0.188], 0.042, 0.012);
  const sash = joint(hips, "Sash", [-0.142, 0.026, -0.09]);
  plate(
    sash,
    cloth,
    [0, 0, 0],
    [
      [0, 0.022],
      [-0.081, -0.035],
      [-0.171, -0.253],
      [-0.087, -0.18],
      [-0.049, -0.312],
      [0.028, -0.061],
    ],
    0.012,
  );
  const limbs = sides.map((s) => {
    const k = s < 0 ? "R" : "L";
    const leg = joint(hips, "Thigh" + k, [s * 0.103, -0.015, 0]),
      knee = joint(leg, "Knee" + k, [s * 0.072, -0.197, 0.096]),
      foot = joint(knee, "Foot" + k, [s * 0.021, -0.212, -0.14]);
    ball(leg, deep, [s * 0.038, -0.099, 0.053], [0.103, 0.163, 0.102], [-0.452, 0, s * 0.3]);
    rod(leg, cloth, [s * 0.044, -0.123, 0.055], [s * 0.059, -0.153, 0.071], 0.101, 0.096);
    ball(knee, skin, [0, 0, 0.019], [0.077, 0.086, 0.079]);
    rod(knee, shade, [0, 0, 0.006], [s * 0.021, -0.211, -0.136], 0.067, 0.048);
    for (const d of [0.37, 0.56])
      rod(
        knee,
        leather,
        [s * 0.016, -0.21 * d, -0.14 * d],
        [s * 0.018, -0.21 * d - 0.028, -0.14 * d - 0.018],
        0.069,
        0.067,
      );
    ball(foot, skin, [0, -0.012, 0.08], [0.109, 0.068, 0.152]);
    for (let j = -1; j <= 1; j++)
      rod(foot, bone, [j * 0.059, -0.027, 0.17], [j * 0.071, -0.06, 0.274 - 0.043 * Math.abs(j)], 0.034, 0.002, 6);
    const arm = joint(body, "Arm" + k, [s * 0.237, 0.326, 0.004]);
    const fore = joint(arm, "Forearm" + k, [s * 0.101, -0.277, -0.064]);
    const hand = joint(fore, "Claw" + k, [s * 0.021, -0.154, 0.309]);
    ball(arm, skin, [s * 0.039, -0.041, 0], [0.123, 0.133, 0.122]);
    rod(arm, skin, [s * 0.046, -0.067, 0], [s * 0.101, -0.277, -0.064], 0.089, 0.059);
    for (let i = 0; i < 3; i++)
      rod(
        arm,
        shade,
        [s * (0.011 + i * 0.039), 0.041, 0],
        [s * (0.057 + i * 0.056), 0.124 - i * 0.028, -0.102],
        0.047,
        0.003,
        5,
      );
    ball(fore, deep, [0, 0, 0], [0.079, 0.077, 0.071]);
    rod(fore, shade, [0, 0, 0], [s * 0.029, -0.156, 0.308], 0.097, 0.066);
    rod(fore, skin, [s * 0.044, 0.006, 0.023], [s * 0.071, -0.129, 0.276], 0.052, 0.031);
    for (const d of [0.27, 0.44, 0.67])
      rod(
        fore,
        s < 0 && d > 0.5 ? iron : leather,
        [0.016 * s, -0.154 * d, 0.309 * d],
        [0.017 * s, -0.154 * d - 0.021, 0.309 * d + 0.042],
        0.102,
        0.098,
      );
    if (s < 0) {
      rod(fore, rim, [-0.017, -0.119, 0.239], [-0.019, -0.126, 0.253], 0.102, 0.102);
      loop(fore, iron, [-0.112, -0.131, 0.224], 0.043, 0.012);
    }
    ball(hand, shade, [0, -0.011, 0.023], [0.116, 0.089, 0.114]);
    for (let j = -1; j <= 1; j++) {
      const x = j * 0.076,
        z = 0.204 - 0.035 * Math.abs(j);
      rod(hand, skin, [x * 0.65, 0.018, 0.048], [x, 0.008, z], 0.044, 0.036, 7);
      rod(hand, deep, [x, 0.008, z], [x * 1.18, -0.063, z + 0.076], 0.036, 0.028, 6);
      rod(hand, claw, [x * 1.18, -0.063, z + 0.076], [x * 1.23, -0.185, z + 0.099], 0.029, 0.002, 5);
    }
    rod(hand, skin, [-s * 0.054, -0.012, 0.006], [-s * 0.143, -0.044, 0.115], 0.046, 0.033);
    rod(hand, claw, [-s * 0.143, -0.044, 0.115], [-s * 0.143, -0.151, 0.143], 0.033, 0.002, 6);
    joint(hand, "Tip" + k, [0, -0.185, 0.303]);
    return { leg, knee, foot, arm, fore, hand };
  });
  const chain = joint(limbs[0].fore, "Chain", [-0.126, -0.153, 0.23]);
  loop(chain, rim, [0, -0.051, 0], 0.039, 0.011, [0, 1.57, 0], 9);
  loop(chain, iron, [0, -0.106, 0], 0.037, 0.012, [0, 0, 0], 9);
  finish();
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const geometry = mergeVertices(obj.geometry, 1e-5);
    const colors = geometry.getAttribute("color");
    geometry.setAttribute(
      "color",
      new T.Uint8BufferAttribute(
        Uint8Array.from(colors.array, (v: number) => Math.round(v * 255)),
        3,
        true,
      ),
    );
    obj.geometry = geometry;
  });
  const eyes = ["EmberL", "EmberR"].map((name) => head.getObjectByName(name)!);
  const nodes = [
    hips,
    body,
    neck,
    head,
    jaw,
    rag,
    sash,
    chain,
    ...limbs.flatMap((l) => [l.leg, l.knee, l.foot, l.arm, l.fore, l.hand]),
  ];
  const { sin, cos, PI } = Math;
  function pose(name: string, t: number) {
    const a = 2 * PI * t,
      walk = name === "Walking_A",
      idle = name === "Idle_A",
      bite = name === "Ghoul_Bite";
    const swipe = name === "Claw_Swipe" || name === "Ghoul_Left";
    const direction = name === "Ghoul_Left" ? -1 : 1;
    const bell = (x: number, w: number) => (Math.abs(t - x) >= w ? 0 : (1 + cos(((t - x) * PI) / w)) / 2);
    const rear = swipe || bite ? bell(0.267, 0.229) : 0;
    const strike = swipe || bite ? bell(0.5, 0.209) : 0;
    const hit = name === "Hit_A" ? bell(0.294, 0.294) : 0;
    const fall = name === "Death_A" ? T.MathUtils.smoothstep(t, 0.1, 0.81) : 0;
    const beat = idle ? sin(a) : walk ? sin(2 * a) : 0;
    hips.position.set(
      walk ? 0.053 * sin(a) : 0,
      0.504,
      (bite ? 0.31 : 0.214) * strike - 0.093 * rear - 0.086 * hit,
    );
    hips.rotation.set(fall * 1.38, 0.074 * beat, fall * 0.09);
    body.rotation.set(
      0.141 + 0.046 * beat - 0.237 * rear + (bite ? 0.47 : 0.138) * strike - 0.45 * hit - 0.123 * fall,
      swipe ? direction * (0.371 * strike - 0.78 * rear) : 0.089 * beat,
      -0.254 * hit + 0.137 * beat,
    );
    neck.position.z = 0.035 - 0.146 * fall + (bite ? 0.164 * strike - 0.065 * rear : 0);
    neck.rotation.x = 0.042 * beat - 0.143 * rear;
    head.rotation.set(
      -0.127 - 0.059 * beat - 0.211 * hit - (bite ? 0.317 : 0.145) * strike,
      -0.128 * beat + (swipe ? direction * (0.482 * rear - 0.32 * strike) : 0),
      0.078 * beat + 0.314 * fall,
    );
    head.rotation.y += 1.19 * fall;
    jaw.rotation.x =
      0.071 +
      0.066 * beat +
      0.34 * hit +
      (bite ? 0.853 * bell(0.364, 0.136) : 0.619 * rear + 0.338 * strike) +
      0.184 * fall;
    rag.rotation.x = -0.23 + 0.127 * beat - 0.389 * strike;
    sash.rotation.x = 0.413 + 0.183 * beat + 0.29 * strike;
    chain.rotation.set(0.23 * beat + 0.52 * hit - 0.68 * strike, 0, -0.26 - 0.34 * beat + 0.71 * rear);
    eyes.forEach((e) => e.scale.setScalar(1 - 0.999 * fall));
    for (const [i, s] of sides.entries()) {
      const { leg, knee, foot, arm, fore, hand } = limbs[i],
        active = swipe && s === -direction;
      const swing = walk ? s * sin(a) : 0,
        lift = walk ? Math.max(0, s * cos(a)) : 0;
      leg.rotation.x = -0.52 * swing - 0.21 * lift + 0.14 * s * direction * strike - 0.08 * fall;
      leg.position.y = walk ? 0.082 * lift : 0;
      knee.rotation.x = 0.41 * lift + 0.32 * fall;
      foot.rotation.x = -leg.rotation.x - knee.rotation.x + 0.18 * lift;
      arm.rotation.set(
        -0.128 + 0.32 * swing - 0.284 * hit + (active ? 0.47 * rear - 1.065 * strike : 0.21 * strike),
        s * (0.142 - 0.76 * fall + 0.09 * beat + (active ? 0.636 * rear - 0.57 * strike : 0)),
        s * (0.13 + 0.191 * hit + (active ? 1.33 * rear : 0)) + s * 0.74 * fall,
      );
      fore.rotation.x =
        -0.372 -
        0.111 * beat -
        0.21 * swing +
        (active ? -0.643 * rear + 0.628 * strike : 0) -
        0.29 * hit -
        0.53 * fall;
      hand.rotation.x = -0.228 - 0.028 * beat + (active ? -0.46 * rear - 0.105 * strike : 0) - 0.14 * fall;
      hand.rotation.z = s * (0.123 * beat + (active ? 0.563 * rear - 0.437 * strike : 0));
    }
    root.updateMatrixWorld(true);
    hips.position.y -= new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = [];
  for (const [name, duration] of Object.entries({
    Idle_A: 2.24,
    Walking_A: 0.94,
    Claw_Swipe: 1.2,
    Ghoul_Left: 1.2,
    Ghoul_Bite: 1.2,
    Hit_A: 0.51,
    Death_A: 1.32,
  })) {
    const frames = name === "Idle_A" ? 24 : name === "Hit_A" ? 20 : name === "Walking_A" ? 32 : 50;
    const times = Array.from({ length: frames + 1 }, (_, i) => (duration * i) / frames);
    const tracks: T.KeyframeTrack[] = [];
    const keys = nodes.map(() => ({ r: [] as number[], p: [] as number[] }));
    const brightness: number[] = [];
    times.forEach((_, i) => {
      pose(name, i / frames);
      brightness.push(...eyes[0].scale.toArray());
      nodes.forEach((node, j) => {
        keys[j].r.push(...node.quaternion.toArray());
        keys[j].p.push(...node.position.toArray());
      });
    });
    nodes.forEach((node, i) => {
      const { p, r } = keys[i];
      if (r.some((v, j) => Math.abs(v - r[j % 4]) > 1e-6))
        tracks.push(new T.QuaternionKeyframeTrack(node.name + ".quaternion", times, r));
      if (p.some((v, j) => Math.abs(v - p[j % 3]) > 1e-6))
        tracks.push(new T.VectorKeyframeTrack(node.name + ".position", times, p));
    });
    for (const eye of eyes) tracks.push(new T.VectorKeyframeTrack(eye.name + ".scale", times, brightness));
    clips.push(new T.AnimationClip(name, duration, tracks));
  }
  pose("Idle_A", 0);
  return { root, clips };
}
async function main() {
  const { root, clips } = build();
  const path = "public" + token.url;
  const bytes = await exportGlb(root, clips, path);
  console.log(path, bytes);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
