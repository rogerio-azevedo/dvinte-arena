import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { exportGlb } from "../../../scripts/tokens/export";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { OGRO_RACHA_PEDRA_TOKEN as token } from "../../../lib/minis/monster-tokens";

async function build() {
  const { rock, rod, box, loop, plate, lit, finish } = sculpt();
  const ball = (g: T.Group, c: number, p: Point, r: Point, q: Point = [0, 0, 0]) => rock(g, c, p, r, q, true);
  const hide = 0xba6841,
    light = 0xd88a55,
    shade = 0x7c3929,
    brow = 0x512826,
    hair = 0x291e26,
    black = 0x190f1b,
    leather = 0x502d27,
    strap = 0x81452f,
    gold = 0xe9a546,
    bone = 0xffe5b2,
    steel = 0x536277,
    edge = 0x94a1aa,
    iron = 0x303342,
    red = 0x922436;
  const sides = [-1, 1] as const;
  const root = new T.Group();
  root.name = "Ogro_Racha_Pedra";
  const hips = joint(root, "hips", [0, 0.51, 0]),
    body = joint(hips, "chest", [0, 0.075, 0]);
  const head = joint(body, "head", [0, 0.636, 0.161]),
    jaw = joint(head, "Jaw", [0, -0.142, 0.095]);
  ball(hips, leather, [0, 0.03, 0], [0.392, 0.164, 0.274]);
  ball(body, hide, [0, 0.21, 0], [0.472, 0.41, 0.344]);
  ball(body, light, [0, 0.14, 0.051], [0.421, 0.335, 0.349]);
  ball(body, hide, [0, 0.421, -0.057], [0.533, 0.289, 0.37]);
  ball(head, hide, [0, 0.016, -0.015], [0.326, 0.316, 0.314]);
  ball(head, shade, [0, -0.079, 0.073], [0.332, 0.192, 0.246]);
  ball(head, black, [0, -0.133, 0.186], [0.264, 0.097, 0.164]);
  ball(jaw, light, [0, -0.077, 0.127], [0.291, 0.15, 0.182]);
  ball(jaw, hide, [0, -0.16, 0.173], [0.19, 0.092, 0.107]);
  ball(jaw, shade, [0, -0.02, 0.229], [0.19, 0.033, 0.081]);
  ball(head, light, [0, -0.043, 0.288], [0.144, 0.097, 0.109]);
  ball(head, hide, [0, 0.022, 0.26], [0.082, 0.146, 0.075]);
  for (let i = -1; i <= 1; i++)
    rod(jaw, bone, [i * 0.057, -0.019, 0.264], [i * 0.055, 0.031, 0.264], 0.027, 0.019, 5);
  for (const s of sides) {
    ball(head, shade, [s * 0.065, -0.069, 0.372], [0.035, 0.022, 0.021]);
    ball(head, hide, [s * 0.21, -0.048, 0.18], [0.124, 0.081, 0.088]);
    ball(head, brow, [s * 0.146, 0.046, 0.232], [0.122, 0.078, 0.054], [0, s * 0.42, s * 0.34]);
    ball(head, lit(0xffbd38), [s * 0.146, 0.046, 0.272], [0.068, 0.042, 0.023], [0, s * 0.43, s * 0.32]);
    ball(head, black, [s * 0.134, 0.047, 0.293], [0.012, 0.036, 0.008]);
    rod(head, hide, [s * 0.037, 0.089, 0.304], [s * 0.256, 0.163, 0.15], 0.056, 0.084, 6);
    rod(head, brow, [s * 0.048, 0.069, 0.311], [s * 0.24, 0.139, 0.196], 0.021, 0.034, 6);
    rod(head, hide, [s * 0.251, 0.03, 0.01], [s * 0.423, 0.134, -0.06], 0.113, 0.016, 7);
    rod(head, shade, [s * 0.29, 0.034, 0.077], [s * 0.394, 0.111, -0.022], 0.051, 0.004, 6);
    if (s === 1) loop(head, gold, [0.354, -0.02, 0.024], 0.056, 0.014);
    rod(jaw, bone, [s * 0.194, -0.085, 0.211], [s * 0.221, 0.028, 0.258], 0.061, 0.041);
    rod(jaw, bone, [s * 0.221, 0.028, 0.258], [s * 0.21, 0.104, 0.259], 0.041, 0.002);
    ball(body, hide, [s * 0.203, 0.363, 0.184], [0.264, 0.188, 0.171]);
    for (let j = 0; j < 4; j++) {
      const x = s * (0.055 + j * 0.081),
        y = 0.28 + j * 0.036,
        z = 0.371 - j * 0.028;
      rod(body, leather, [x, y, z], [x + s * 0.085, y + 0.034, z - 0.028], 0.026);
      rod(body, bone, [x, y, z + 0.01], [x + s * 0.038, y - 0.112 + j * 0.012, z + 0.037], 0.033, 0.004);
    }
  }
  for (let i = 0; i < 2; i++)
    rod(
      head,
      0xf1b284,
      [-0.231 + i * 0.049, 0.214, 0.151 + i * 0.021],
      [-0.141 + i * 0.046, 0.128, 0.252],
      0.012,
      0.007,
      5,
    );
  // A short bound crest and a single broken shoulder plate.
  ball(head, hair, [0, 0.274, -0.089], [0.19, 0.084, 0.19]);
  rod(head, gold, [0, 0.312, -0.12], [0, 0.392, -0.156], 0.099, 0.072);
  for (let j = -2; j <= 2; j++)
    rod(head, hair, [j * 0.023, 0.392, -0.148], [j * 0.067, 0.442 - 0.017 * j * j, -0.35], 0.055, 0.018);
  rod(hips, leather, [0, 0.042, 0], [0, 0.169, 0], 0.416, 0.427, 14);
  for (const y of [0.056, 0.159]) rod(hips, strap, [0, y, 0], [0, y + 0.023, 0], 0.429, 0.429, 14);
  box(hips, gold, [0, 0.115, 0.422], [0.212, 0.146, 0.054]);
  box(hips, iron, [0, 0.115, 0.449], [0.139, 0.084, 0.043]);
  const cloth = joint(hips, "Tabard", [0, 0.06, 0.381]);
  plate(
    cloth,
    red,
    [0, 0, 0],
    [
      [-0.203, 0],
      [0.203, 0],
      [0.142, -0.231],
      [0.021, -0.315],
      [-0.122, -0.274],
    ],
    0.022,
  );
  for (const s of sides) rod(cloth, gold, [s * 0.128, -0.11, 0.03], [0, -0.227, 0.03], 0.014, 0.014, 5);
  const limbs = sides.map((s) => {
    const tag = s < 0 ? "R" : "L",
      leg = joint(hips, "Thigh" + tag, [s * 0.202, 0, 0]),
      knee = joint(leg, "Knee" + tag, [s * 0.031, -0.218, 0.04]),
      foot = joint(knee, "Foot" + tag, [s * 0.014, -0.2, -0.037]);
    ball(leg, hide, [0, -0.117, 0], [0.182, 0.224, 0.18]);
    rod(knee, shade, [0, 0.02, 0], [0, -0.212, 0], 0.149, 0.124);
    for (let i = 0; i < 3; i++)
      rod(
        knee,
        i === 1 ? leather : strap,
        [0, -0.043 - i * 0.051, 0],
        [0, -0.094 - i * 0.051, 0],
        0.147 - i * 0.005,
        0.147 - i * 0.005,
      );
    ball(foot, hide, [0, -0.004, 0.05], [0.17, 0.104, 0.202]);
    for (let i = -1; i <= 1; i++) {
      ball(foot, light, [0.095 * i, -0.037, 0.162], [0.062, 0.063, 0.092]);
      rock(foot, bone, [0.095 * i, -0.038, 0.231], [0.043, 0.035, 0.04]);
    }
    const arm = joint(body, "Shoulder" + tag, [s * 0.455, 0.405, 0]),
      fore = joint(arm, "Elbow" + tag, [s * 0.128, -0.318, 0]),
      hand = joint(fore, "handslot" + tag.toLowerCase(), [0, -0.152, 0.272]);
    ball(arm, hide, [0, -0.028, 0], [0.231, 0.232, 0.224]);
    ball(arm, hide, [s * 0.074, -0.209, 0], [0.17, 0.22, 0.167]);
    ball(fore, hide, [0, -0.049, 0.067], [0.159, 0.182, 0.203]);
    for (let j = 0; j < 3; j++)
      rod(
        fore,
        j === 1 ? iron : strap,
        [0, -0.043 - j * 0.024, 0.08 + j * 0.045],
        [0, -0.066 - j * 0.024, 0.125 + j * 0.045],
        0.173 - j * 0.006,
        0.164 - j * 0.006,
      );
    ball(hand, hide, [0, 0, 0], [0.151, 0.14, 0.148]);
    for (let i = -1; i <= 1; i++) ball(hand, light, [s * 0.015, i * 0.067, 0.104], [0.111, 0.046, 0.063]);
    ball(hand, hide, [-s * 0.104, 0.043, 0.057], [0.078, 0.088, 0.083]);
    if (s === 1) {
      ball(arm, iron, [0.036, 0.066, 0], [0.279, 0.178, 0.253]);
      rock(arm, steel, [0.043, 0.139, 0], [0.298, 0.178, 0.262]);
      for (let j = -1; j <= 1; j++) {
        rod(arm, edge, [0.12, 0.219, j * 0.114], [0.2, 0.381 - 0.035 * Math.abs(j), j * 0.186], 0.058, 0.003, 5);
        rock(arm, gold, [0.117 + j * 0.114, 0.104, -0.213 + 0.04 * j], [0.034, 0.035, 0.035]);
      }
    } else {
      for (let i = -2; i <= 2; i++)
        rod(
          arm,
          i % 2 ? leather : strap,
          [-0.041, 0.145, i * 0.081],
          [-0.235, -0.086, i * 0.105],
          0.103,
          0.015,
          6,
        );
    }
    return { s, leg, knee, foot, arm, fore, hand };
  });
  const club = joint(limbs[0].hand, "Greatclub");
  rod(club, strap, [0, -0.224, 0], [0, 0.876, 0], 0.055, 0.104);
  for (let j = 0; j < 8; j++)
    rod(club, j % 2 ? leather : strap, [0, -0.202 + j * 0.049, 0], [0, -0.153 + j * 0.049, 0], 0.069, 0.071);
  rod(club, iron, [0, -0.23, 0], [0, -0.172, 0], 0.084, 0.092);
  rod(club, steel, [0, 0.424, 0], [0, 0.981, 0], 0.149, 0.221, 8);
  rod(club, edge, [0, 0.981, 0], [0, 1.054, 0], 0.221, 0.171, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      x = Math.sin(a),
      z = Math.cos(a);
    rod(
      club,
      i % 2 ? iron : leather,
      [x * 0.139, 0.54, z * 0.139],
      [x * 0.189, 0.874, z * 0.189],
      0.046,
      0.042,
      5,
    );
    rock(club, gold, [x * 0.216, 0.895, z * 0.216], [0.032, 0.032, 0.032]);
  }
  for (const [y, r] of [
    [0.396, 0.155],
    [0.505, 0.187],
    [0.851, 0.223],
  ])
    rod(club, iron, [0, y, 0], [0, y + 0.079, 0], r, r + 0.012, 8);
  joint(club, "Contact", [0, 1.054, 0]);
  finish();
  root.traverse((n) => {
    if (n instanceof T.Mesh) n.geometry = mergeVertices(n.geometry);
  });
  const nodes = [
    hips,
    body,
    head,
    jaw,
    cloth,
    club,
    ...limbs.flatMap((l) => [l.leg, l.knee, l.foot, l.arm, l.fore]),
  ];
  function pose(mode: string, u: number) {
    const a = Math.PI * 2 * u,
      walk = mode === "Walking_A",
      pulse = (x: number, w: number) => 1 - T.MathUtils.smoothstep(Math.abs(u - x), 0, w);
    const beat = mode === "Idle_A" ? Math.sin(a) : walk ? Math.sin(2 * a) : 0;
    const ready = mode === "Club_Heavy_Smash" ? pulse(0.252, 0.248) : 0,
      slam = mode === "Club_Heavy_Smash" ? pulse(0.5, 0.198) : 0;
    const fall = mode === "Death_A" ? T.MathUtils.smoothstep(u, 0.075, 0.81) : 0,
      hit = mode === "Hit_A" ? pulse(0.33, 0.32) : 0;
    hips.position.set(walk ? 0.054 * Math.cos(a) : 0, 0.51, 0.255 * slam - 0.084 * ready - 0.088 * hit);
    hips.rotation.set(-1.52 * fall, 0, 0.063 * fall);
    body.rotation.set(
      0.07 + 0.036 * beat - 0.239 * ready + 0.305 * slam - 0.24 * hit,
      -0.53 * ready + 0.425 * slam + 0.055 * beat,
      0.14 * hit,
    );
    head.rotation.set(
      -0.08 - 0.055 * beat + 0.189 * ready - 0.182 * slam + 0.33 * fall,
      0.362 * ready - 0.29 * slam,
      0.127 * hit,
    );
    jaw.rotation.x = 0.06 + 0.038 * beat + 0.58 * ready + 0.35 * hit + 0.18 * fall;
    cloth.rotation.x = -0.18 - 0.09 * beat - 0.301 * slam;
    for (const { arm, fore, knee, foot, leg, s } of limbs) {
      const lift = walk ? Math.max(0, s * Math.cos(a)) : 0,
        swing = walk ? s * Math.sin(a) : 0;
      leg.position.y = 0.083 * lift;
      leg.rotation.x = -0.49 * swing - 0.184 * lift + 0.091 * s * slam + 0.51 * fall;
      knee.rotation.x = 0.43 * lift + 0.25 * fall;
      foot.rotation.x = -leg.rotation.x - knee.rotation.x + 0.195 * lift;
      arm.rotation.set(
        0.05 * beat -
          0.395 * swing +
          (s > 0 ? -0.427 * ready + 0.455 * slam : -0.25 * ready - 1.19 * slam) -
          0.21 * hit +
          0.48 * fall,
        s * 0.24 * fall,
        s * (0.145 + (s < 0 ? 1.45 : 0.22) * ready + 0.7 * fall),
      );
      fore.rotation.x = -0.118 - 0.042 * beat - (s < 0 ? 0.95 : 0.31) * ready + 0.26 * slam + 1.02 * fall;
    }
    root.updateMatrixWorld(true);
    club.quaternion
      .copy(limbs[0].hand.getWorldQuaternion(new T.Quaternion()).invert())
      .multiply(
        new T.Quaternion().setFromEuler(
          new T.Euler(
            0.236 + 0.06 * beat - 1.16 * ready + 1.45 * slam + 1.329 * fall,
            0,
            0.205 - 0.17 * slam - 0.205 * fall,
          ),
        ),
      );
    root.updateMatrixWorld(true);
    hips.position.y -= new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = Object.entries({
    Idle_A: 2.45,
    Walking_A: 1.17,
    Club_Heavy_Smash: (token.impactCueMs! * 2) / 1000,
    Hit_A: 0.67,
    Death_A: 1.45,
  }).map(([mode, duration]) => {
    const keys = nodes.map(() => ({ p: [] as number[], r: [] as number[] })),
      times: number[] = [];
    for (let i = 0; i <= 60; i++) {
      pose(mode, i / 60);
      times.push((duration * i) / 60);
      nodes.forEach((n, j) => {
        keys[j].p.push(...n.position.toArray());
        keys[j].r.push(...n.quaternion.toArray());
      });
    }
    return new T.AnimationClip(
      mode,
      duration,
      nodes.flatMap((n, i) => [
        new T.QuaternionKeyframeTrack(n.name + ".quaternion", times, keys[i].r),
        ...(n === hips || limbs.some((l) => l.leg === n)
          ? [new T.VectorKeyframeTrack(n.name + ".position", times, keys[i].p)]
          : []),
      ]),
    );
  });
  pose("Idle_A", 0);
  const file = "public" + token.url,
    bytes = await exportGlb(root, clips, file);
  copyFileSync(file, "assets/monsters/ogro-racha-pedra.glb");
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  writeFileSync(
    "assets/monsters/torre/manifest.json",
    JSON.stringify(
      [
        {
          id: token.id,
          monsterIds: token.monsterIds,
          height: token.targetHeight,
          url: token.url,
          size: token.size,
          impact: token.impactCueMs,
          clips: clips.map((c) => c.name),
          sha256,
          bytes,
        },
      ],
      null,
      2,
    ) + "\n",
  );
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
