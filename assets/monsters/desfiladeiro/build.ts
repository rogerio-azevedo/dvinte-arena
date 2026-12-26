import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { exportGlb } from "../../../scripts/tokens/export";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { MORCEGO_ATROZ_TOKEN as bat, GARGULA_TOKEN as garg } from "../../../lib/minis/monster-tokens";

function makeBat() {
  const { rock, rod, plate, curl, lit, finish } = sculpt();
  const root = new T.Group();
  root.name = "Bat";
  const body = joint(root, "Bat_Core"),
    head = joint(body, "Bat_Head", [0, 0.035, 0.225]),
    jaw = joint(head, "Bat_Jaw", [0, -0.082, 0.092]);
  const soot = 0x211925,
    fur = 0x453047,
    tip = 0x734051,
    ruff = 0xa45a46,
    cream = 0xffdfa4,
    black = 0x110e1a;
  const ball = (g: T.Group, c: number, p: Point, r: Point, q: Point = [0, 0, 0]) => rock(g, c, p, r, q, true);
  ball(body, fur, [0, 0, -0.066], [0.186, 0.175, 0.354]);
  ball(body, tip, [0, -0.066, 0.051], [0.157, 0.142, 0.208]);
  ball(body, ruff, [0, 0.02, 0.11], [0.229, 0.195, 0.155]);
  ball(head, fur, [0, 0.014, 0.01], [0.187, 0.163, 0.157]);
  ball(head, soot, [0, -0.049, 0.092], [0.154, 0.11, 0.103]);
  ball(head, black, [0, -0.081, 0.145], [0.121, 0.042, 0.08]);
  ball(jaw, tip, [0, -0.02, 0.069], [0.112, 0.052, 0.089]);
  ball(jaw, 0xb33148, [0, 0.006, 0.083], [0.09, 0.027, 0.06]);
  ball(head, 0xbd6a60, [0, 0.004, 0.192], [0.076, 0.046, 0.043]);
  rod(head, tip, [0, 0.002, 0.19], [0, 0.102, 0.157], 0.042, 0.004);
  joint(head, "Bite", [0, -0.065, 0.23]);
  body.scale.x = 0.93;
  const wings: { s: number; ear: T.Group; arm: T.Group; hand: T.Group }[] = [];
  for (const s of [-1, 1]) {
    const tag = s < 0 ? "L" : "R";
    for (let j = 0; j < 4; j++) {
      rod(
        body,
        j % 2 ? tip : ruff,
        [s * (0.065 + j * 0.036), 0.15 - j * 0.028, 0.14],
        [s * (0.115 + j * 0.046), 0.213 - j * 0.056, -0.12 + j * 0.032],
        0.074,
        0.001,
        6,
      );
    }
    rod(body, soot, [s * 0.065, -0.035, -0.24], [s * 0.125, -0.132, -0.408], 0.057, 0.033);
    for (let j = -1; j <= 1; j++)
      rod(
        body,
        cream,
        [s * 0.125 + j * 0.018, -0.13, -0.4],
        [s * 0.135 + j * 0.025, -0.185, -0.448],
        0.014,
        0.001,
        5,
      );
    const ear = joint(head, "Ear" + tag, [s * 0.09, 0.089, -0.015]);
    plate(
      ear,
      soot,
      [0, 0, -0.025],
      [
        [0, 0],
        [s * 0.012, 0.132],
        [s * 0.123, 0.266],
        [s * 0.136, 0.136],
        [s * 0.091, 0.018],
      ],
      0.055,
    );
    plate(
      ear,
      0xce5a5a,
      [0, 0, 0.033],
      [
        [s * 0.029, 0.028],
        [s * 0.046, 0.13],
        [s * 0.109, 0.218],
        [s * 0.098, 0.095],
        [s * 0.073, 0.041],
      ],
      0.007,
    );
    ball(head, black, [s * 0.087, 0.041, 0.128], [0.068, 0.053, 0.039], [0, s * 0.34, s * 0.31]);
    ball(head, lit(0xff7b16), [s * 0.09, 0.04, 0.157], [0.043, 0.031, 0.023], [0, s * 0.34, s * 0.36]);
    ball(head, lit(0xffed84), [s * 0.082, 0.043, 0.177], [0.013, 0.021, 0.008]);
    rod(head, fur, [s * 0.027, 0.062, 0.167], [s * 0.167, 0.13, 0.085], 0.026, 0.043, 6);
    rod(head, soot, [s * 0.136, 0.01, 0.067], [s * 0.229, 0.025, -0.027], 0.067, 0.003, 6);
    ball(head, tip, [s * 0.061, -0.026, 0.164], [0.073, 0.054, 0.057]);
    ball(head, black, [s * 0.031, 0.011, 0.229], [0.015, 0.016, 0.009]);
    curl(
      head,
      cream,
      [
        [s * 0.082, -0.042, 0.186],
        [s * 0.086, -0.096, 0.224],
        [s * 0.062, -0.155, 0.214],
      ],
      [0.029, 0.021, 0.001],
    );
    rod(jaw, cream, [s * 0.042, -0.02, 0.133], [s * 0.039, 0.027, 0.144], 0.014, 0.001, 6);
    const arm = joint(body, "Bat_Wing_" + tag, [s * 0.141, 0.032, 0.069]),
      hand = joint(arm, "Bat_OuterWing_" + tag, [s * 0.457, 0.204, -0.018]);
    const panel = (g: T.Group, points: Point[], faces: number[][]) => {
      const geo = new T.BufferGeometry();
      geo.setAttribute(
        "position",
        new T.Float32BufferAttribute(
          faces.flatMap((f) => f.flatMap((i) => points[i])),
          3,
        ),
      );
      geo.setAttribute(
        "color",
        new T.Float32BufferAttribute(
          faces.flatMap((_, i) =>
            Array(3)
              .fill(new T.Color([0x952e4a, 0x772441, 0xb13c50][i % 3]).toArray())
              .flat(),
          ),
          3,
        ),
      );
      geo.computeVertexNormals();
      g.add(
        new T.Mesh(geo, new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.9, vertexColors: true })),
      );
    };
    // The two surfaces meet along the wrist axis, including during the upstroke.
    const w: Point[] = [
      [0, 0, 0],
      [s * 0.242, 0.074, 0.041],
      [s * 0.457, 0.204, -0.018],
      [s * 0.457, -0.061, -0.267],
      [s * 0.329, 0.028, -0.164],
      [s * 0.241, -0.148, -0.391],
      [s * 0.113, -0.073, -0.282],
      [0, -0.12, -0.362],
    ];
    panel(arm, w, [
      [0, 1, 4],
      [1, 2, 4],
      [2, 3, 4],
      [0, 4, 5],
      [5, 4, 3],
      [0, 5, 6],
      [0, 6, 7],
    ]);
    const v: Point[] = [
      [0, 0, 0],
      [s * 0.231, -0.035, -0.045],
      [s * 0.527, -0.21, -0.321],
      [s * 0.288, -0.181, -0.192],
      [s * 0.218, -0.331, -0.406],
      [s * 0.114, -0.216, -0.231],
      [0, -0.265, -0.249],
    ];
    panel(hand, v, [
      [0, 1, 3],
      [1, 2, 3],
      [0, 3, 4],
      [0, 4, 5],
      [0, 5, 6],
    ]);
    for (const [a, b, r] of [
      [0, 1, 0.065],
      [1, 2, 0.048],
      [1, 5, 0.024],
      [0, 7, 0.032],
      [2, 3, 0.023],
    ])
      rod(arm, fur, w[a], w[b], r, r * 0.45, 7);
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [0, 4],
    ])
      rod(hand, fur, v[a], v[b], a ? 0.027 : 0.034, 0.006, 7);
    ball(hand, tip, [0, 0, 0], [0.048, 0.048, 0.049]);
    curl(
      hand,
      cream,
      [
        [0, 0, 0.014],
        [s * 0.02, 0.057, 0.036],
        [s * 0.062, 0.082, 0.055],
      ],
      [0.027, 0.016, 0.001],
    );
    wings.push({ s, ear, arm, hand });
  }
  finish();
  root.traverse((o) => {
    if (o instanceof T.Mesh) o.geometry = mergeVertices(o.geometry);
  });
  const joints = [body, head, jaw, ...wings.flatMap((w) => [w.arm, w.hand, w.ear])];
  function pose(mode: string, u: number) {
    const phase = u * Math.PI * 4,
      flight = mode === "Walk",
      attack = mode === "Attack",
      fall = mode === "Death" ? T.MathUtils.smoothstep(u, 0.08, 0.84) : 0;
    const pulse = (center: number, width: number) =>
      attack ? 1 - T.MathUtils.smoothstep(Math.abs(u - center), 0, width) : 0;
    const dive = pulse(0.5, 0.245),
      wind = pulse(0.24, 0.23),
      hurt = mode === "Hit" ? Math.sin(Math.PI * u) ** 2 : 0;
    const wave = Math.sin(phase) * (mode === "Idle" || flight ? 1 : 0);
    body.position.set(
      0,
      -0.041 * wave + 0.156 * wind - 0.155 * dive + 0.054 * hurt,
      0.4 * dive - 0.104 * wind - 0.126 * hurt,
    );
    body.rotation.set(0.32 * dive - 0.21 * wind - 0.34 * hurt + 0.03 * fall, 0, 0.23 * hurt + 0.025 * fall);
    head.rotation.set(-0.25 * dive + 0.16 * wind + 0.048 * wave + 0.22 * fall, 0, 0.055 * wave);
    jaw.rotation.x = 0.095 + 0.59 * pulse(0.357, 0.141) + 0.17 * hurt + 0.03 * wave;
    for (const { s, ear, arm, hand } of wings) {
      ear.rotation.z = s * (0.053 * wave + 0.21 * wind - 0.33 * dive - 0.49 * fall);
      arm.rotation.set(
        -0.14 + 0.09 * wave + 0.19 * fall,
        s * (0.12 * dive + 0.89 * fall),
        s * ((flight ? 0.86 : 0.54) * wave + 0.58 * wind - 0.34 * dive - 0.2 * hurt - 0.135 * fall),
      );
      const hinge = new T.Vector3(0, -0.265, -0.249).normalize();
      hand.quaternion.setFromAxisAngle(hinge, s * (0.16 + 0.41 * wave + 0.26 * wind - 0.46 * fall));
    }
  }
  pose("Idle", 0);
  const rest = new T.Box3().setFromObject(root),
    scale = bat.targetHeight / rest.getSize(new T.Vector3()).y;
  const clips = Object.entries({ Idle: 1.23, Walk: 1.04, Attack: 1.23, Hit: 0.48, Death: 1.33 }).map(
    ([name, duration]) => {
      const contact = bat.impactCueMs! / 1000;
      const times: number[] = [],
        keys = joints.map(() => ({ p: [] as number[], r: [] as number[] }));
      for (let i = 0; i <= 60; i++) {
        const u = i / 60,
          t =
            name === "Attack"
              ? u <= 0.5
                ? 2 * contact * u
                : contact + (u - 0.5) * 2 * (duration - contact)
              : u * duration;
        times.push(t);
        pose(name, u);
        if (name === "Death") {
          const ground = rest.min.y - bat.elevation! / scale;
          body.position.y =
            (ground - new T.Box3().setFromObject(root, true).min.y) * T.MathUtils.smoothstep(u, 0.08, 0.84);
        }
        joints.forEach((j, k) => {
          keys[k].p.push(...j.position.toArray());
          keys[k].r.push(...j.quaternion.toArray());
        });
      }
      return new T.AnimationClip(
        name,
        duration,
        joints.flatMap((j, i) => [
          new T.QuaternionKeyframeTrack(j.name + ".quaternion", times, keys[i].r),
          ...(i === 0 ? [new T.VectorKeyframeTrack(j.name + ".position", times, keys[i].p)] : []),
        ]),
      );
    },
  );
  pose("Idle", 0);
  return { root, clips };
}
async function build() {
  const { root, clips } = makeBat();
  await exportGlb(root, clips, "public" + bat.url);
  copyFileSync("public" + bat.url, "assets/monsters/morcego-atroz.glb");
  const batch = "assets/monsters/batch2/";
  copyFileSync(batch + "glbs/gargula.glb", "public" + garg.url);
  const models = [bat, garg].map((t) => {
    const data = readFileSync("public" + t.url);
    const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
    return {
      id: t.id,
      clips: json.animations.map((a: { name: string }) => a.name),
      monsterIds: t.monsterIds,
      url: t.url,
      size: t.size,
      height: t.targetHeight,
      elevation: t.elevation ?? 0,
      impact: t.impactCueMs,
      bytes: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
    };
  });
  writeFileSync("assets/monsters/desfiladeiro/manifest.json", JSON.stringify(models, null, 2) + "\n");
  writeFileSync(
    batch + "SHA256SUMS",
    readFileSync(batch + "SHA256SUMS", "utf8").replace(/^\w+(?=  gargula.glb)/m, models[1].sha256),
  );
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
