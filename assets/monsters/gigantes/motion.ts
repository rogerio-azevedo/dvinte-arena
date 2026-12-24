import * as T from "three";
import type { MonsterToken } from "../../../lib/minis/monster-tokens";
import type { Rig } from "./build";
import { vec as v, type Point } from "../forja/sculpt";
const { sin, cos, PI } = Math;
const down = v([0, -1, 0]);
const ease = (x: number) => T.MathUtils.smoothstep(x, 0, 1);

function bone(n: T.Group, a: T.Vector3, b: T.Vector3) {
  const axis = b.clone().sub(a);
  n.position.copy(a);
  n.scale.y = axis.length();
  n.quaternion.setFromUnitVectors(down, axis.normalize());
}
// Bend in the pole plane, keeping the wrist locked on the moving grip.
function bend(a: T.Vector3, b: T.Vector3, length: number, pole: Point) {
  const axis = b.clone().sub(a);
  const offset = Math.sqrt(
    Math.max(0.001, length * length - axis.lengthSq() / 4),
  );
  return a
    .clone()
    .lerp(b, 0.5)
    .addScaledVector(
      v(pole).projectOnPlane(axis.normalize()).normalize(),
      offset,
    );
}
export function animate(rig: Rig, token: MonsterToken) {
  const {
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
  } = rig;
  const rest: Point = [-0.075, hip + 0.31, hill ? 0.567 : 0.467];
  // Local grip position, heading, elevation and blade roll in radians.
  type Key = [Point, number, number, number];
  const guard: Key = [
    rest,
    -1.55,
    hill ? 0.96 : stone ? 0.595 : frost ? 0.897 : 0.808,
    fire ? -1.02 : frost ? -0.29 : 0,
  ];
  const wind: Key = hill
    ? [[-0.404, hip + 0.782, 0.344], -1.87, 1.23, 0]
    : stone
      ? [[-0.532, hip + 0.422, 0.218], -1.87, 0.092, 0]
      : frost
        ? [[-0.492, hip + 0.766, 0.355], -1.703, 0.823, -0.32]
        : [[-0.521, hip + 0.135, 0.321], -1.93, -0.315, -0.52];
  const strike: Key = [
    [
      0,
      hip + (hill ? 0.243 : stone ? 0.381 : frost ? 0.278 : 0.413),
      hill ? 0.92 : stone ? 0.963 : 0.959,
    ],
    0,
    hill ? -0.224 : stone ? -0.08 : frost ? 0.226 : 0.081,
    fire ? 0.1 : 0,
  ];
  const follow: Key = hill
    ? [[0.095, hip + 0.061, 0.687], 0.258, -0.482, 0]
    : stone
      ? [[0.286, hip + 0.302, 0.523], 1.246, 0.167, 0.18]
      : frost
        ? [[0.247, hip + 0.129, 0.567], 0.74, -0.354, 0.268]
        : [[0.258, hip + 0.583, 0.341], 1.337, 0.43, 0.39];
  function pose(clip: string, t: number) {
    const walk = clip === "Walk",
      attack = clip === "Attack";
    const u = walk || clip === "Idle" ? t * PI * 2 : 0;
    const pulse = (a: number, b: number, c: number) =>
      ease((t - a) / (b - a)) * ease((c - t) / (c - b));
    const draw = attack ? pulse(0, 0.29, 0.5) : 0,
      blow = attack ? pulse(0.29, 0.5, 0.68) : 0,
      finish = attack ? pulse(0.5, 0.68, 1) : 0;
    const hit = clip === "Hit" ? pulse(0, 0.285, 1) : 0;
    const fall = clip === "Death" ? ease((t - 0.065) / 0.75) : 0;
    const sway = walk ? sin(u) : 0,
      breath = walk ? -0.045 * sway * sway : 0.014 * sin(u);
    body.position.set(
      0.042 * sway,
      hip + breath + 0.046 * draw - 0.083 * blow - 0.086 * finish - 0.037 * hit,
      0.134 * blow - 0.09 * hit,
    );
    body.rotation.set(
      0.035 -
        0.132 * draw +
        0.35 * blow +
        0.225 * finish -
        0.323 * hit -
        0.072 * fall,
      0.089 * sway - 0.439 * draw + 0.421 * finish,
      -0.061 * sway - 0.084 * draw + 0.09 * finish + 0.085 * hit,
    );
    head.rotation.set(
      -0.084 * sin(u) + 0.03 * draw - 0.141 * blow - 0.135 * hit + 0.152 * fall,
      -0.06 * sway + 0.26 * draw - 0.318 * finish,
      0.047 * sin(u),
    );
    const pos = v(rest).multiplyScalar(1 - draw - blow - finish);
    let yaw = guard[1],
      elevation = guard[2],
      roll = guard[3];
    for (const [key, weight] of [
      [wind, draw],
      [strike, blow],
      [follow, finish],
    ] as const) {
      pos.addScaledVector(v(key[0]), weight);
      yaw += (key[1] - guard[1]) * weight;
      elevation += (key[2] - guard[2]) * weight;
      roll += (key[3] - guard[3]) * weight;
    }
    pos.y += breath - 0.042 * hit;
    pos.z -= 0.145 * hit;
    pos.x += 0.05 * sway - 0.078 * hit;
    pos.lerp(v([-0.08, hip + 0.241, 0.479]), fall);
    grip.position.copy(pos);
    grip.rotation.set(
      PI / 2 - elevation - 0.021 * sin(u) + 0.184 * hit + guard[2] * fall,
      yaw + 0.065 * sway + (-PI / 2 - guard[1]) * fall,
      0,
      "YXZ",
    );
    grip.rotateY(roll + 0.068 * hit);
    for (const { s, thigh, shin, foot, upper, lower, elbow } of limbs) {
      const lift = walk ? 0.136 * Math.max(0, s * sin(u)) ** 2 : 0;
      foot.position.set(
        s * width * 0.664,
        lift,
        -0.054 * s - (walk ? s * 0.211 * cos(u) : 0) + 0.06 * s * fall,
      );
      foot.rotation.set(0, 0.18 * s, 0);
      const start = v([s * width * 0.48, 0, 0])
        .applyQuaternion(body.quaternion)
        .add(body.position);
      const ankle = foot.position.clone().add(v([0, 0.125, 0]));
      const knee = bend(start, ankle, (hip - 0.086) * 0.5, [s * 0.39, 0, 1]);
      bone(thigh, start, knee);
      bone(shin, knee, ankle);
      const shoulderPos = v([s * width, shoulder, 0])
        .applyQuaternion(body.quaternion)
        .add(body.position);
      const hand = v([0, -s * 0.17, 0])
        .applyQuaternion(grip.quaternion)
        .add(grip.position);
      elbow.position.copy(
        bend(shoulderPos, hand, stone ? 0.426 : hill ? 0.455 : 0.47, [
          s * 0.74,
          -1,
          -0.25,
        ]),
      );
      bone(upper, shoulderPos, elbow.position);
      bone(lower, elbow.position, hand);
    }
    frame.rotation.x = -PI * 0.5 * fall;
    frame.position.set(0, 0, hip * fall);
    if (fall > 0) {
      const floor = new T.Box3().setFromObject(root, true).min.y;
      frame.position.y = 0.01 * ease(fall * 8) - floor;
    }
  }
  const clips: T.AnimationClip[] = [];
  const lengths = {
    Idle: hill ? 3.05 : 2.72,
    Walk: hill ? 1.51 : stone ? 1.328 : fire ? 1.47 : 1.34,
    Attack: token.impactCueMs! * 0.002,
    Hit: 0.528,
    Death: 1.48,
  };
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [],
      tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = name === "Death" ? 64 : Math.ceil(duration * 12) * 2;
    const data = new Map<string, number[]>();
    for (let i = 0; i <= frames; i++) {
      times.push((duration * i) / frames);
      pose(name, i / frames);
      for (const n of nodes)
        for (const k of ["position", "quaternion", "scale"] as const) {
          const key = n.name + "." + k;
          if (!data.has(key)) data.set(key, []);
          data.get(key)!.push(...n[k].toArray());
        }
    }
    pose("Idle", 0);
    for (const [key, values] of data) {
      const q = key.endsWith(".quaternion"),
        width = q ? 4 : 3;
      if (values.every((x, i) => Math.abs(x - values[i % width]) < 1e-6)) {
        // Omit constants identical to the bind pose.
        const [node, prop] = key.split(".");
        const base = root
          .getObjectByName(node)!
          [prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-6)) continue;
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4))
            : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)),
        );
      } else
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, times, values)
            : new T.VectorKeyframeTrack(key, times, values),
        );
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}
