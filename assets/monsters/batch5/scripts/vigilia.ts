import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { exportGlb } from "../../../../scripts/tokens/export";
import { joint, sculpt, type Point } from "../../forja/sculpt";
import { ESQUELETO_DA_VIGILIA_TOKEN as token } from "../../../../lib/minis/monster-tokens";

function build() {
  const { rod: shaft, rock, plate, loop, box, lit, finish } = sculpt();
  const rod = (node: T.Group, color: number, a: Point, b: Point, r: number, end = r, count = 6) =>
    shaft(node, color, a, b, r, end, count);
  const bone = 0xead5a0,
    ivory = 0xffefcb,
    shade = 0xad865d,
    black = 0x100d22,
    bronze = 0x99512a,
    gold = 0xe4a146;
  const dark = 0x30202a,
    iron = 0x495468,
    edge = 0xd2e3dc,
    patina = 0x27736b,
    verdigris = 0x46a18d,
    linen = 0x512744,
    violet = 0x873550;
  const glow = lit(0x49ffe3);
  const sides = [-1, 1] as const;
  const root = new T.Group();
  root.name = "Root";
  const hips = joint(root, "Rig_Core", [0, 0.569, 0]),
    body = joint(hips, "Rig_Chest", [0, 0.072, 0]);
  const head = joint(body, "Rig_Head", [0, 0.598, 0.032]),
    jaw = joint(head, "Rig_Jaw", [0, -0.098, 0.094]);
  const ball = (n: T.Group, c: number, p: Point, r: Point, rot: Point = [0, 0, 0]) => rock(n, c, p, r, rot, true);
  // Carved orbital arches and deep dark sockets, with a movable lower jaw.
  ball(head, bone, [0, 0.042, 0], [0.305, 0.289, 0.262]);
  ball(head, shade, [0, -0.066, 0.058], [0.251, 0.154, 0.186]);
  ball(head, ivory, [0, -0.078, 0.13], [0.209, 0.099, 0.153]);
  ball(head, black, [0, -0.176, 0.154], [0.144, 0.061, 0.104]);
  ball(jaw, bone, [0, -0.118, 0.069], [0.159, 0.056, 0.113]);
  for (const s of sides) {
    ball(head, bone, [s * 0.191, -0.083, 0.144], [0.073, 0.059, 0.089], [0, 0, 0.24 * s]);
    const socket = joint(head, s < 0 ? "OrbitR" : "OrbitL", [s * 0.131, 0.002, 0.213]);
    socket.rotation.set(0, s * 0.455, s * 0.24);
    ball(socket, shade, [0, 0, 0], [0.127, 0.109, 0.047]);
    ball(socket, black, [0, 0, 0.013], [0.116, 0.093, 0.048]);
    rod(socket, ivory, [-s * 0.103, 0.047, 0.045], [s * 0.097, 0.078, 0.017], 0.032, 0.046, 7);
    const eye = joint(socket, s < 0 ? "SoulR" : "SoulL", [-s * 0.019, -0.003, 0.063]);
    rock(eye, glow, [0, 0, 0], [0.039, 0.046, 0.014]);
    rock(eye, lit(0xe5fffb), [0, 0.001, 0.012], [0.014, 0.029, 0.006]);
    rod(jaw, bone, [s * 0.168, 0.007, 0.014], [s * 0.124, -0.122, 0.068], 0.038, 0.034);
    for (let i = 0; i < 3; i++) {
      const x = s * (0.022 + i * 0.044),
        z = 0.26 - i * i * 0.006;
      rod(head, ivory, [x, -0.185, z], [x, -0.136, z], 0.021, 0.025, 6);
      if (i !== 2 || s > 0) rod(jaw, bone, [x, -0.118, z - 0.094], [x, -0.072, z - 0.094], 0.024, 0.021, 6);
    }
  }
  plate(
    head,
    black,
    [0, -0.086, 0.274],
    [
      [-0.036, -0.027],
      [0, 0.041],
      [0.036, -0.027],
      [0, -0.012],
    ],
    0.005,
  );
  // Riveted morion, swept brass comb and torn plum horsehair crest.
  ball(head, patina, [0, 0.128, -0.041], [0.346, 0.237, 0.303]);
  rod(head, dark, [0, 0.097, -0.014], [0, 0.143, -0.014], 0.353, 0.339, 16);
  rod(head, bronze, [0, 0.111, -0.014], [0, 0.144, -0.014], 0.375, 0.344, 16);
  rod(head, gold, [0, 0.109, -0.014], [0, 0.125, -0.014], 0.38, 0.375, 16);
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.355;
    rock(head, gold, [0.322 * Math.sin(a), 0.174, 0.293 * Math.cos(a) - 0.018], [0.019, 0.019, 0.018]);
  }
  for (const s of sides) {
    plate(
      head,
      bronze,
      [s * 0.27, 0.086, 0],
      [
        [0, 0.047],
        [s * 0.061, 0],
        [s * 0.05, -0.197],
        [0, -0.264],
        [-s * 0.029, -0.132],
      ],
      0.102,
      [0, s * 0.39, 0],
    );
    rock(head, gold, [s * 0.313, 0.011, 0.092], [0.026, 0.024, 0.014]);
    rod(head, verdigris, [s * 0.21, 0.165, 0.2], [s * 0.134, 0.322, -0.06], 0.023, 0.014);
  }
  plate(
    head,
    gold,
    [0, 0.142, 0.333],
    [
      [0, -0.073],
      [-0.065, 0.018],
      [0, 0.172],
      [0.065, 0.018],
    ],
    0.016,
  );
  rock(head, patina, [0, 0.172, 0.362], [0.034, 0.057, 0.016]);
  const crest = joint(head, "Comb", [0, 0.254, 0]);
  for (let j = 0; j < 9; j++) {
    const a = j * 0.263 - 0.53;
    rod(
      crest,
      bronze,
      [0, -0.131 + 0.198 * Math.cos(a), -0.21 * Math.sin(a)],
      [0, -0.13 + 0.258 * Math.cos(a), -0.279 * Math.sin(a)],
      0.049,
      0.046,
    );
    rod(
      crest,
      j % 3 ? linen : violet,
      [0, -0.13 + 0.254 * Math.cos(a), -0.266 * Math.sin(a)],
      [0, -0.158 + 0.414 * Math.cos(a), -0.438 * Math.sin(a) - 0.057],
      0.06,
      0.042,
      6,
    );
  }
  // Keep open spaces between ribs so the silhouette is readable on dark maps.
  for (let i = 0; i < 9; i++)
    rod(body, i % 2 ? bone : shade, [0, -0.068 + i * 0.057, -0.053], [0, -0.02 + i * 0.057, -0.051], 0.051, 0.043);
  rod(body, bone, [0, 0.033, 0.121], [0, 0.313, 0.129], 0.033, 0.037);
  for (const s of sides) {
    ball(hips, bone, [s * 0.092, 0.012, 0], [0.111, 0.084, 0.104], [0, 0, s * 0.26]);
    rod(body, bone, [0, 0.317, 0.081], [s * 0.227, 0.316, 0], 0.033, 0.044);
    for (let i = 0; i < 4; i++) {
      const w = 0.157 + i * 0.017,
        y = 0.104 + i * 0.063;
      const pts: Point[] = [
        [0, y, -0.062],
        [s * w * 0.69, y + 0.01, -0.113],
        [s * w, y, -0.038],
        [s * w * 0.88, y - 0.028, 0.074],
        [s * 0.032, y - 0.057, 0.127],
      ];
      for (let j = 1; j < pts.length; j++) rod(body, bone, pts[j - 1], pts[j], 0.024, 0.022, 5);
    }
  }
  rod(hips, dark, [0, -0.019, 0], [0, 0.047, 0], 0.202, 0.192, 10);
  box(hips, bronze, [0, 0.017, 0.192], [0.135, 0.085, 0.041]);
  box(hips, gold, [0, 0.017, 0.218], [0.054, 0.054, 0.012], [0, 0, 0.785]);
  const tabard = joint(hips, "Rig_Shard_Tabard", [0, -0.013, 0.15]);
  plate(
    tabard,
    linen,
    [0, 0, 0],
    [
      [-0.111, 0],
      [0.106, 0],
      [0.094, -0.185],
      [0.027, -0.143],
      [-0.032, -0.231],
      [-0.093, -0.168],
    ],
    0.015,
  );
  rod(tabard, bronze, [-0.083, -0.014, 0.024], [-0.076, -0.158, 0.027], 0.011);
  rod(body, linen, [0, 0.311, 0], [0, 0.409, 0.016], 0.212, 0.146, 12);
  rod(body, violet, [0, 0.352, 0], [0, 0.383, 0.013], 0.206, 0.189, 12);
  const cape = joint(body, "Shroud", [0, 0.324, -0.139]);
  plate(
    cape,
    linen,
    [0, 0, 0],
    [
      [-0.217, 0],
      [0.188, 0],
      [0.24, -0.49],
      [0.153, -0.41],
      [0.111, -0.536],
      [-0.025, -0.382],
      [-0.119, -0.445],
      [-0.159, -0.309],
      [-0.262, -0.413],
    ],
    0.014,
  );
  const limbs = sides.map((s) => {
    const key = s < 0 ? "R" : "L";
    const leg = joint(hips, "Rig_Hip_" + key, [s * 0.108, 0, 0]);
    const knee = joint(leg, "Rig_Knee_" + key, [s * 0.041, -0.237, 0.024]);
    const foot = joint(knee, "Rig_Foot_" + key, [0, -0.257, -0.026]);
    rod(leg, bone, [0, -0.016, 0], [s * 0.041, -0.237, 0.024], 0.046, 0.037);
    ball(knee, bone, [0, 0, 0.014], [0.062, 0.063, 0.064]);
    for (const k of sides) rod(knee, bone, [k * 0.034, 0, 0], [k * 0.026, -0.249, -0.023], 0.023, 0.019);
    rod(knee, patina, [0, -0.25, -0.021], [0, -0.106, -0.014], 0.071, 0.086);
    rod(knee, bronze, [0, -0.122, -0.014], [0, -0.085, -0.014], 0.089, 0.092);
    box(foot, dark, [0, -0.029, 0.042], [0.162, 0.092, 0.226]);
    box(foot, bronze, [0, -0.014, 0.114], [0.171, 0.079, 0.12]);
    const arm = joint(body, "Rig_Shoulder_" + key, [s * 0.224, 0.29, 0]);
    const fore = joint(arm, "Rig_Elbow_" + key, [s * 0.064, -0.243, 0]);
    const hand = joint(fore, "Rig_Hand_" + key, [0, 0, 0.232]);
    rod(arm, bone, [0, 0, 0], [s * 0.064, -0.243, 0], 0.044, 0.033);
    ball(arm, s < 0 ? patina : bronze, [s * 0.026, 0.014, 0], [0.146, 0.122, 0.157]);
    rod(arm, bronze, [s * 0.032, -0.047, 0], [s * 0.032, -0.018, 0], 0.149, 0.144, 10);
    rod(arm, gold, [s * 0.032, -0.043, 0], [s * 0.032, -0.035, 0], 0.152, 0.151, 10);
    ball(fore, bone, [0, 0, 0], [0.056, 0.053, 0.059]);
    for (const k of sides) rod(fore, bone, [k * 0.028, 0, 0], [k * 0.021, 0, 0.217], 0.019, 0.016);
    rod(fore, patina, [0, 0, 0.119], [0, 0, 0.206], 0.073, 0.064);
    rod(fore, bronze, [0, 0, 0.179], [0, 0, 0.207], 0.071, 0.07);
    ball(hand, shade, [0, 0, 0.004], [0.062, 0.079, 0.049]);
    for (let j = -1; j <= 1; j++) {
      const y = j * 0.041;
      rod(hand, ivory, [s * 0.037, y, 0], [s * 0.055, y, 0.063], 0.019, 0.018);
      rod(hand, bone, [s * 0.055, y, 0.063], [-s * 0.012, y, s < 0 ? 0.068 : 0.146], 0.018, 0.009);
    }
    return { leg, knee, foot, arm, fore, hand };
  });
  const weapon = joint(limbs[0].hand, "Scimitar");
  rod(weapon, dark, [0, -0.138, 0], [0, 0.151, 0], 0.033);
  rock(weapon, gold, [0, -0.136, 0], [0.054, 0.056, 0.055]);
  rod(weapon, bronze, [-0.134, 0.102, 0], [0.145, 0.127, 0], 0.026, 0.029);
  for (const s of sides) rock(weapon, gold, [s * 0.129, 0.112 + s * 0.013, 0], [0.038, 0.04, 0.04]);
  plate(
    weapon,
    iron,
    [0, 0, -0.018],
    [
      [-0.044, 0.117],
      [0.051, 0.117],
      [0.068, 0.352],
      [0.131, 0.556],
      [0.263, 0.802],
      [0.072, 0.69],
      [-0.042, 0.525],
      [-0.064, 0.32],
    ],
    0.035,
  );
  plate(
    weapon,
    edge,
    [0, 0, 0.027],
    [
      [-0.045, 0.139],
      [-0.019, 0.369],
      [0.042, 0.542],
      [0.248, 0.782],
      [0.076, 0.687],
      [-0.037, 0.52],
      [-0.059, 0.314],
    ],
    0.006,
  );
  plate(
    weapon,
    gold,
    [0, 0.181, 0.028],
    [
      [0, -0.042],
      [0.026, 0.016],
      [0, 0.107],
      [-0.026, 0.016],
    ],
    0.009,
  );
  joint(weapon, "Contact", [0.263, 0.802, 0]);
  joint(limbs[1].hand, "ClawTip", [-0.012, 0, 0.146]);
  const shield = joint(limbs[1].fore, "Shield", [0.079, 0, 0.142]);
  rod(shield, dark, [0, -0.112, -0.235], [0, 0.112, -0.235], 0.023);
  for (const y of [-0.11, 0.11]) rod(shield, bronze, [0, y, -0.235], [0, y, -0.036], 0.019);
  const outline = [
    [-0.292, 0.203],
    [-0.104, 0.279],
    [0, 0.32],
    [0.104, 0.279],
    [0.292, 0.203],
    [0.25, -0.119],
    [0, -0.395],
    [-0.25, -0.119],
  ];
  for (const [c, z, r] of [
    [dark, -0.057, 1],
    [bronze, 0.007, 0.974],
    [gold, 0.037, 0.89],
    [patina, 0.053, 0.814],
  ]) {
    plate(
      shield,
      c,
      [0, 0, z],
      outline.map(([x, y]) => [x * r, y * r]),
      z < 0 ? 0.061 : 0.018,
    );
  }
  for (const s of sides) {
    for (const k of [-1, 1])
      rock(shield, gold, [s * (k < 0 ? 0.216 : 0.241), k < 0 ? -0.093 : 0.175, 0.076], [0.021, 0.021, 0.016]);
    plate(
      shield,
      bronze,
      [0, 0.02, 0.084],
      [
        [0, 0.066],
        [s * 0.176, 0.121],
        [s * 0.121, 0.015],
        [s * 0.048, -0.037],
        [0, -0.209],
      ],
      0.023,
    );
  }
  loop(shield, gold, [0, 0.024, 0.126], 0.079, 0.014);
  rock(shield, dark, [0, 0.024, 0.124], [0.077, 0.077, 0.033]);
  rock(shield, glow, [0, 0.024, 0.155], [0.023, 0.053, 0.013]);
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
  const eyes = ["SoulR", "SoulL"].map((name) => head.getObjectByName(name)!);
  const nodes = [
    hips,
    body,
    head,
    jaw,
    tabard,
    cape,
    weapon,
    shield,
    ...limbs.flatMap((l) => [l.leg, l.knee, l.foot, l.arm, l.fore, l.hand]),
  ];
  const { PI, sin, cos } = Math;
  function pose(name: string, t: number) {
    const a = 2 * PI * t,
      walk = name === "Walk",
      idle = name === "Idle",
      sword = name === "Attack",
      claw = name === "Claw";
    const pulse = (x: number, w: number) => (Math.abs(t - x) >= w ? 0 : (1 + cos(((t - x) * PI) / w)) / 2);
    const beat = idle ? sin(a) : walk ? sin(2 * a) : 0;
    const fall = name === "Death" ? T.MathUtils.smoothstep(t, 0.14, 0.805) : 0;
    const hit = name === "Hit" ? pulse(0.34, 0.34) : 0;
    const ready = sword || claw ? pulse(0.205, 0.182) : 0;
    const strike = sword || claw ? pulse(0.42, 0.197) : 0;
    const side = claw ? -1 : 1;
    hips.position.set(walk ? 0.027 * sin(a) : 0, 0.569, 0.232 * strike - 0.094 * ready - 0.061 * hit);
    hips.rotation.set(-1.535 * fall, 0, -0.29 * fall);
    body.rotation.set(
      0.057 + 0.028 * beat - 0.18 * ready + 0.137 * strike - 0.36 * hit + 0.07 * fall,
      side * (0.268 * strike - 0.64 * ready) + 0.059 * beat,
      0.178 * hit - 0.104 * ready,
    );
    head.rotation.set(
      -0.063 - 0.035 * beat - 0.28 * hit - 0.148 * strike + 0.365 * fall,
      side * (0.39 * ready - 0.179 * strike) + (idle ? 0.181 * sin(a) : 0),
      -0.17 * hit + 0.24 * fall,
    );
    jaw.rotation.x = 0.062 + 0.046 * beat + 0.5 * ready + 0.23 * strike + 0.32 * hit + 0.38 * fall;
    eyes.forEach((eye) => eye.scale.setScalar((1 - 0.999 * fall) * (1 + 0.145 * beat)));
    cape.rotation.x = 0.198 + 0.069 * beat + 0.29 * strike - 0.195 * fall;
    tabard.rotation.x = -0.195 + 0.073 * beat - 0.217 * strike;
    for (const [i, s] of sides.entries()) {
      const { leg, knee, foot, arm, fore, hand } = limbs[i];
      const swing = walk ? s * sin(a) : 0,
        bend = walk ? Math.max(0, s * cos(a)) : 0;
      const active = i ? claw : sword;
      leg.rotation.x = -0.464 * swing - 0.24 * bend + 0.135 * side * s * strike - 0.23 * fall;
      leg.position.y = walk ? 0.057 * bend : 0;
      knee.rotation.x = 0.078 + 0.46 * bend + 0.37 * fall;
      foot.rotation.x = -leg.rotation.x - knee.rotation.x + 0.22 * bend;
      arm.rotation.set(
        0.053 * beat -
          0.46 * swing -
          0.26 * hit +
          (active ? 0.49 * ready - (claw ? 1.52 : 0.72) * strike : 0.17 * strike),
        0.02 * beat,
        s * (0.124 + 0.32 * hit + 0.91 * fall + (active ? 1.34 * ready : 0)),
      );
      fore.rotation.x =
        -0.138 - 0.039 * beat + (active ? -0.857 * ready + (claw ? 1.444 : 0.509) * strike : 0) + 0.56 * fall;
      hand.rotation.x = claw && i ? -0.177 * strike : 0;
    }
    shield.rotation.y = 0.436 + (claw ? 1.18 * strike : 0.346 * strike) + 0.83 * fall;
    // Swing the shield around the grip, clearing the fingertips during Claw.
    shield.position.set(0.235 * sin(shield.rotation.y), 0, 0.232 + 0.235 * cos(shield.rotation.y));
    weapon.rotation.set(
      0.284 - 0.052 * beat + (sword ? 1.394 * strike - 0.26 * ready : 0) + 0.285 * hit,
      0.09 * beat,
      0.638 + (sword ? -0.684 * strike + 0.54 * ready : 0) - 1.54 * fall,
    );
    root.updateMatrixWorld(true);
    hips.position.y -= new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = [];
  for (const [name, duration] of Object.entries({
    Idle: 2,
    Walk: 1,
    Attack: 1,
    Claw: 1,
    Hit: 0.48,
    Death: 1.22,
  })) {
    const frames = name === "Idle" ? 24 : name === "Hit" ? 20 : name === "Walk" ? 32 : 50;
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
  pose("Idle", 0);
  return { root, clips };
}
async function main() {
  const { root, clips } = build();
  const path = "public" + token.url;
  const bytes = await exportGlb(root, clips, path);
  const manifest = "assets/monsters/batch5/SHA256SUMS";
  const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
  writeFileSync(
    manifest,
    readFileSync(manifest, "utf8")
      .split("\n")
      .map((line) => (line.endsWith("  " + path) ? digest + "  " + path : line))
      .join("\n"),
  );
  console.log(path, bytes, digest);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
