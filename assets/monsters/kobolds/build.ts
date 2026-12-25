import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { exportGlb } from "../../../scripts/tokens/export";
import { joint, sculpt, type Point } from "../forja/sculpt";
import {
  KOBOLD_TOKEN,
  KOBOLD_ELITE_TOKEN,
  GUARDIAO_KOBOLD_TOKEN,
  CONTRAMESTRE_KOBOLD_TOKEN,
  type MonsterToken,
} from "../../../lib/minis/monster-tokens";

function build(token: MonsterToken) {
  const elite = token === KOBOLD_ELITE_TOKEN,
    guard = token === GUARDIAO_KOBOLD_TOKEN,
    chief = token === CONTRAMESTRE_KOBOLD_TOKEN;
  const { rod, plate, rock, box, lit, finish } = sculpt();
  const skin = elite ? 0x464259 : guard ? 0x286887 : chief ? 0xb3472d : 0xd16a2b;
  const deep = elite ? 0x211d30 : guard ? 0x133449 : chief ? 0x70201d : 0x88361d;
  const jawColor = elite ? 0x9c7660 : guard ? 0x82bfd2 : 0xffbd68;
  const gold = elite ? 0xffb532 : guard ? 0xffce68 : 0xd18a45;
  const sash = elite ? 0x973475 : guard ? 0x1754ac : chief ? 0xc71928 : 0x228682;
  const armor = guard ? 0x30406a : elite ? 0x542c22 : 0x643022,
    bronze = 0xb5632b,
    leather = 0x48261e,
    black = 0x180f20,
    bone = 0xffe8b6;
  const sides = [-1, 1] as const;
  const root = new T.Group();
  root.name = "Root";
  const hips = joint(root, "hips", [0, 0.388, 0]),
    body = joint(hips, "Breast");
  const head = joint(body, "Head", [0, 0.603, 0.084]);
  const ball = (n: T.Group, c: number, p: Point, r: Point, rot: Point = [0, 0, 0]) => rock(n, c, p, r, rot, true);
  // Tapered dragon skull, articulated muzzle and hooked horns.
  ball(head, skin, [0, 0, 0], [0.292, 0.283, 0.263]);
  ball(head, skin, [0, -0.052, 0.195], [0.187, 0.138, 0.246]);
  ball(head, skin, [0, -0.069, 0.322], [0.163, 0.094, 0.132]);
  const jaw = joint(head, "Jaw", [0, -0.13, 0.111]);
  ball(jaw, jawColor, [0, -0.04, 0.142], [0.166, 0.079, 0.19]);
  ball(head, black, [0, -0.133, 0.292], [0.151, 0.025, 0.143]);
  for (const s of sides) {
    ball(head, deep, [s * 0.076, -0.038, 0.424], [0.027, 0.021, 0.016], [0, s * 0.5, 0]);
    ball(head, skin, [s * 0.165, -0.063, 0.127], [0.115, 0.109, 0.116]);
    for (let j = 0; j < 2; j++)
      rod(
        head,
        bone,
        [s * (0.122 + j * 0.02), -0.115, 0.365 - j * 0.084],
        [s * (0.117 + j * 0.024), -0.187, 0.37 - j * 0.084],
        0.022,
        0.001,
        5,
      );
    const eye = joint(head, "Eye" + (s < 0 ? "R" : "L"), [s * 0.161, 0.044, 0.198]);
    eye.rotation.set(0, s * 0.64, s * 0.34);
    ball(eye, black, [0, 0, 0], [0.113, 0.08, 0.047]);
    ball(eye, lit(guard ? 0x81faff : elite ? 0xff6b18 : 0xffca32), [0, -0.002, 0.017], [0.094, 0.063, 0.04]);
    ball(eye, black, [-s * 0.017, 0, 0.053], [0.015, 0.052, 0.009]);
    rock(eye, lit(0xfff7ca), [-s * 0.041, 0.022, 0.058], [0.011, 0.012, 0.004]);
    rod(eye, deep, [-s * 0.096, 0.039, 0.046], [s * 0.101, 0.075, 0.019], 0.038, 0.055);
    for (let j = 0; j < 3; j++) {
      const y = 0.094 - j * 0.073;
      rod(
        head,
        j === 1 ? skin : deep,
        [s * 0.218, y, -0.03],
        [s * (0.417 - 0.021 * j), y + 0.083 - 0.064 * j, -0.158],
        0.084,
        0.002,
        5,
      );
    }
    const horn = guard ? gold : elite ? bronze : bone;
    rod(head, deep, [s * 0.171, 0.137, -0.061], [s * 0.233, 0.235, -0.134], 0.091, 0.072);
    rod(head, horn, [s * 0.218, 0.204, -0.107], [s * 0.285, 0.302, -0.208], 0.071, 0.045);
    rod(
      head,
      guard || elite ? gold : bone,
      [s * 0.285, 0.302, -0.208],
      [s * (elite ? 0.383 : 0.316), guard ? 0.456 : 0.392, -0.293],
      0.046,
      0.002,
    );
    if (elite || guard) rod(head, gold, [s * 0.202, 0.18, -0.089], [s * 0.235, 0.228, -0.137], 0.081, 0.081);
  }
  for (let j = 0; j < 5; j++) {
    const a = j * 0.467;
    rod(
      head,
      elite ? gold : deep,
      [0, 0.227 * Math.cos(a), -0.227 * Math.sin(a)],
      [0, (elite ? 0.444 : 0.337) * Math.cos(a), -(elite ? 0.45 : 0.364) * Math.sin(a) - 0.061],
      0.074,
      0.003,
      5,
    );
  }
  if (guard || chief) {
    rod(head, chief ? sash : armor, [0, 0.113, 0], [0, 0.191, 0], 0.296, 0.261, 14);
    if (guard) {
      ball(head, armor, [0, 0.183, -0.033], [0.286, 0.187, 0.272]);
      rod(head, gold, [0, 0.118, 0], [0, 0.145, 0], 0.304, 0.299, 14);
      for (let j = 0; j < 6; j++)
        rod(head, sash, [0, 0.314, -0.04 * j], [0, 0.517 - 0.011 * j * j, -0.071 * j], 0.079, 0.047);
      plate(
        head,
        gold,
        [0, 0.151, 0.28],
        [
          [0, -0.106],
          [-0.056, 0.05],
          [0, 0.173],
          [0.056, 0.05],
        ],
        0.024,
      );
    } else {
      rod(head, bronze, [0, 0.162, 0.194], [0, 0.162, 0.307], 0.09, 0.078);
      rod(head, lit(0xffcf56), [0, 0.162, 0.305], [0, 0.162, 0.321], 0.06, 0.056);
      for (const s of sides)
        rod(head, sash, [0.14, 0.166, -0.148], [0.414, 0.015 + s * 0.07, -0.336], 0.054, 0.012);
    }
  }
  // A layered leather or bronze breastplate and a cloth badge for the copper mines.
  rod(body, skin, [0, -0.069, 0], [0, 0.375, 0.022], 0.161, 0.218);
  rod(body, armor, [0, 0.014, 0], [0, 0.348, 0.019], 0.174, 0.238, 10);
  for (let i = 0; i < 3; i++) {
    const y = i * 0.086 + 0.062;
    rod(
      body,
      elite ? bronze : guard ? gold : leather,
      [0, y, 0.016],
      [0, y + 0.033, 0.016],
      0.195 + i * 0.019,
      0.203 + i * 0.019,
      10,
    );
  }
  rod(body, sash, [0, 0.306, 0.03], [0, 0.402, 0.052], 0.257, 0.212, 11);
  plate(
    body,
    sash,
    [0, 0.329, 0.27],
    [
      [-0.133, 0.006],
      [0.124, 0.006],
      [0.054, -0.109],
      [0, -0.17],
    ],
    0.018,
  );
  rod(body, leather, [0, -0.037, 0], [0, 0.051, 0], 0.2, 0.201);
  box(body, gold, [0, 0, 0.202], [0.107, 0.077, 0.024]);
  box(body, armor, [0.144, 0, 0.143], [0.113, 0.105, 0.067], [0, 0.47, 0]);
  const tail: T.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const seg = joint(tail[i - 1] ?? hips, "Tail" + i, i ? [0, 0, -0.137] : [0, 0.027, -0.11]);
    tail.push(seg);
    rod(seg, skin, [0, 0, 0.012], [0, 0, -0.148], 0.108 - i * 0.016, 0.094 - i * 0.016);
    rod(
      seg,
      elite ? gold : deep,
      [0, 0.063 - i * 0.01, -0.053],
      [0, 0.18 - i * 0.024, -0.12],
      0.043 - i * 0.005,
      0.002,
      5,
    );
  }
  const limbs = sides.map((s) => {
    const key = s < 0 ? "R" : "L";
    const leg = joint(hips, "Leg" + key, [s * 0.101, 0, 0]);
    rod(leg, armor, [0, 0, 0], [s * 0.065, -0.177, 0.09], 0.122, 0.091);
    rod(leg, skin, [s * 0.065, -0.17, 0.089], [s * 0.065, -0.269, -0.059], 0.094, 0.054);
    rod(leg, leather, [s * 0.065, -0.27, -0.059], [s * 0.065, -0.32, 0.05], 0.066, 0.086);
    ball(leg, skin, [s * 0.065, -0.307, 0.069], [0.103, 0.081, 0.144]);
    for (const k of [-1, 0, 1])
      rod(
        leg,
        bone,
        [s * 0.065 + k * 0.055, -0.332, 0.138],
        [s * 0.065 + k * 0.068, -0.365, 0.247 - Math.abs(k) * 0.035],
        0.033,
        0.002,
        5,
      );
    const arm = joint(body, "Arm" + key, [s * 0.222, 0.282, 0.021]);
    rod(arm, skin, [0, 0, 0], [s * 0.076, -0.223, 0], 0.093, 0.074);
    ball(arm, elite ? bronze : armor, [s * 0.032, 0.007, 0], [0.132, 0.122, 0.163]);
    rod(arm, elite || guard ? gold : leather, [s * 0.032, -0.055, 0], [s * 0.032, -0.019, 0], 0.154, 0.149);
    if (elite || guard)
      for (const z of [-0.076, 0.064])
        rod(arm, gold, [s * 0.08, 0.062, z], [s * 0.155, 0.174, z - 0.03], 0.046, 0.002, 6);
    const fore = joint(arm, "Fore" + key, [s * 0.076, -0.223, 0]);
    rod(fore, armor, [0, 0, 0], [0, 0, 0.227], 0.082, 0.068);
    for (const z of [0.022, 0.168]) rod(fore, gold, [0, 0, z], [0, 0, z + 0.021], 0.085, 0.081);
    const hand = joint(fore, "handslot" + key.toLowerCase(), [0, 0, 0.234]);
    ball(hand, skin, [0, 0, 0], [0.091, 0.094, 0.098]);
    for (let k = -1; k <= 1; k++)
      rod(hand, bone, [-s * 0.043, 0.051, k * 0.047], [-s * 0.091, -0.013, k * 0.049], 0.024, 0.002, 5);
    return { leg, arm, fore, hand };
  });
  const spear = joint(limbs[0].hand, "Spear");
  rod(spear, leather, [0, 0, -0.31], [0, 0, 0.746], 0.031, 0.028);
  for (const z of [-0.31, -0.14, 0.13, 0.585, 0.674]) rod(spear, gold, [0, 0, z], [0, 0, z + 0.041], 0.039, 0.039);
  const blade = elite || chief ? 0xc8d3dc : 0x7e96a3;
  rod(spear, blade, [0, 0, 0.703], [0, 0, 0.816], 0.03, 0.104, 4);
  rod(spear, blade, [0, 0, 0.816], [0, 0, 1.08], 0.104, 0.001, 4);
  rod(spear, bronze, [0, 0, -0.31], [0, 0, -0.395], 0.047, 0.004, 6);
  if (elite || guard)
    plate(
      joint(spear, "Pennant"),
      sash,
      [0, -0.032, 0.603],
      [
        [0, 0],
        [-0.128, -0.034],
        [-0.197, -0.249],
        [-0.067, -0.206],
      ],
      0.016,
    );
  joint(spear, "Contact", [0, 0, 1.08]);
  const lamp = joint(limbs[1].hand, "Grip");
  if (chief) {
    rod(lamp, black, [0, 0, 0], [0, -0.132, 0], 0.015);
    rod(lamp, lit(0xffb62e), [0, -0.298, 0], [0, -0.13, 0], 0.083, 0.083, 6);
    for (const y of [-0.314, -0.14]) rod(lamp, bronze, [0, y, 0], [0, y + 0.04, 0], 0.113, 0.099, 6);
    for (const s of sides) rod(lamp, black, [s * 0.076, -0.301, 0.035], [s * 0.076, -0.109, 0.035], 0.012);
  }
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
    spear,
    ...tail,
    ...limbs.flatMap((l) => [l.leg, l.arm, l.fore]),
    ...(chief ? [lamp] : []),
  ];
  function pose(action: string, t: number) {
    const a = t * PI * 2,
      walk = action === "walk",
      idle = action === "idle";
    const pulse = (x: number, span: number) =>
      Math.abs(t - x) >= span ? 0 : (1 + cos((PI * (t - x)) / span)) * 0.5;
    const hit = action === "hit" ? pulse(0.32, 0.32) : 0,
      wind = action === "attack" ? pulse(0.265, 0.219) : 0;
    const stab = action === "attack" ? pulse(0.5, 0.206) : 0;
    const fall = action === "death" ? T.MathUtils.smoothstep(t, 0.12, 0.81) : 0;
    const beat = idle ? sin(a) : walk ? sin(2 * a) : 0;
    hips.position.set(walk ? 0.036 * cos(a) : 0, 0.388, 0.191 * stab - 0.114 * wind - 0.059 * hit);
    hips.rotation.z = -1.53 * fall;
    body.rotation.set(
      0.065 + 0.028 * beat - 0.14 * wind + 0.132 * stab - 0.3 * hit,
      0.06 * beat - 0.37 * wind + 0.245 * stab,
      -0.16 * hit + 0.09 * wind,
    );
    head.rotation.set(
      -0.056 - 0.051 * beat - 0.177 * hit - 0.101 * stab + 0.139 * fall,
      0.21 * wind - 0.185 * stab + (idle ? 0.138 * sin(a) : 0),
      0.262 * fall,
    );
    jaw.rotation.x = 0.024 + 0.022 * beat + 0.53 * wind + 0.21 * stab + 0.39 * hit + 0.14 * fall;
    tail.forEach((seg, i) =>
      seg.rotation.set(
        [-0.485, -0.142, 0.284, 0.524, 0.413, 0.086][i] + 0.036 * beat,
        -0.22 * (1 - fall) + (idle || walk ? 0.099 * sin(a - i * 0.67) : 0),
        0,
      ),
    );
    for (const [i, s] of sides.entries()) {
      const { arm, fore, leg } = limbs[i],
        swing = walk ? s * sin(a) : 0;
      leg.rotation.x = -swing * 0.45 + 0.16 * s * stab - 0.22 * fall;
      leg.position.y = walk ? 0.064 * Math.max(0, s * cos(a)) : 0;
      arm.rotation.set(
        0.057 * beat -
          (i ? 0.36 : 0.15) * swing +
          (i ? 0.136 * wind + 0.42 * stab : 0.94 * wind - 1.315 * stab) -
          0.29 * hit +
          0.32 * fall,
        0,
        s * (0.094 + 0.17 * hit + 0.18 * fall),
      );
      fore.rotation.x = -0.12 - 0.039 * beat + (i ? -0.28 * wind : -0.46 * wind + 1.224 * stab) - 0.38 * fall;
    }
    lamp.rotation.x = -(body.rotation.x + limbs[1].arm.rotation.x + limbs[1].fore.rotation.x) + 0.17 * beat;
    // Orient the weapon independently of elbow flexion, keeping its grip at the palm.
    root.updateMatrixWorld(true);
    const inverse = limbs[0].hand.getWorldQuaternion(new T.Quaternion()).invert();
    spear.quaternion
      .copy(inverse)
      .multiply(
        new T.Quaternion().setFromEuler(
          new T.Euler(
            -0.863 + 0.863 * stab + 0.53 * wind + 0.051 * beat + 0.763 * fall,
            -0.275 + 0.413 * stab - 0.18 * wind + 0.367 * fall,
            0,
            "YXZ",
          ),
        ),
      );
    root.updateMatrixWorld(true);
    hips.position.y -= new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = [];
  for (const [name, duration] of Object.entries({
    idle: 2.4,
    walk: guard ? 0.98 : 0.86,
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
      if (r.some((v, j) => Math.abs(v - r[j % 4]) > 1e-6) || node === spear)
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
  for (const token of [KOBOLD_TOKEN, KOBOLD_ELITE_TOKEN, CONTRAMESTRE_KOBOLD_TOKEN, GUARDIAO_KOBOLD_TOKEN]) {
    const { root, clips } = build(token);
    const path = "public" + token.url;
    const bytes = await exportGlb(root, clips, path);
    console.log(path, bytes);
    const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
    if (token === CONTRAMESTRE_KOBOLD_TOKEN)
      writeFileSync("assets/monsters/contramestre-kobold/SHA256SUMS", hash + "  " + path + "\n");
    if (token !== GUARDIAO_KOBOLD_TOKEN) continue;
    const base = "assets/monsters/batch3/",
      file = "glbs/guardiao-kobold.glb";
    copyFileSync(path, base + file);
    const sums = base + "SHA256SUMS",
      manifest = base + "batch3-manifest.json";
    writeFileSync(
      sums,
      readFileSync(sums, "utf8").replace(/^[a-f0-9]+  glbs\/guardiao-kobold.glb$/m, hash + "  " + file),
    );
    const data = JSON.parse(readFileSync(manifest, "utf8"));
    Object.assign(
      data.models.find((m: { id: string }) => m.id === token.id),
      {
        original: "assets/monsters/kobolds/build.ts",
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
