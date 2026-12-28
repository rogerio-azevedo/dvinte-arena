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
// Solve the intermediate joint using the preferred bend direction.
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
  const { root, frame, hips, chest, neck, head, jaw, tail, limbs, hip, troll } =
    rig;
  function pose(name: string, t: number) {
    const loop = ["Idle", "Walk", "Running"].includes(name);
    const run = name === "Running",
      step = name === "Walk" || run;
    const u = loop ? t * 2 * PI : 0;
    const pulse = (a: number, b: number, c: number) =>
      ease((t - a) / (b - a)) * ease((c - t) / (c - b));
    const claw = name === "Attack" ? -1 : name === "Claw_Left" ? 1 : 0;
    const attacking = !!claw || ["Rend", "Bite", "Tail", "Rake"].includes(name);
    const wind = attacking ? pulse(0, 0.244, 0.465) : 0;
    const drive = attacking ? pulse(0.246, 0.5, 0.857) : 0;
    const bite = name === "Bite" ? drive : 0;
    const rend = name === "Rend" ? drive : 0;
    const slash = claw ? drive : 0;
    const rake = name === "Rake" ? drive : 0;
    const open = name === "Bite" ? pulse(0.031, 0.319, 0.5) : 0;
    const tear = name === "Rend" ? pulse(0.5, 0.685, 0.958) : 0;
    const spin = name === "Tail" ? ease((t - 0.22) / 0.56) : 0;
    const sweep = name === "Tail" ? drive : 0;
    const hit = name === "Hit" ? pulse(0, 0.285, 0.997) : 0;
    const fall = name === "Death" ? ease((t - 0.165) / 0.716) : 0;
    const collapse = name === "Death" ? pulse(0, 0.272, 0.867) : 0;
    const lift = name === "Rake" ? pulse(0.224, 0.477, 0.802) : 0;
    const turn = 2 * PI * spin;
    const sway = step ? sin(u) : 0,
      breath = step ? -0.043 * sway * sway : 0.016 * sin(u);
    const stride = run ? 0.269 : 0.161;
    frame.position.set(0, 0, 0);
    frame.rotation.set(0, turn, 0);
    hips.position.set(
      0.031 * sway,
      hip +
        breath -
        0.101 * wind -
        0.082 * drive -
        0.159 * collapse +
        0.329 * lift,
      (troll ? 0.265 : 0.183) * drive -
        0.137 * hit -
        0.072 * wind -
        0.036 * sweep,
    );
    const lean =
      (troll ? 0.425 : 0.319) * bite +
      0.211 * slash +
      0.246 * rend -
      0.46 * rake -
      0.221 * hit +
      0.171 * collapse;
    hips.rotation.set(
      0.104 * lean,
      0.095 * sway + (name === "Tail" ? -0.39 * wind : 0),
      0.04 * sway,
    );
    chest.rotation.set(
      lean + (run ? 0.13 : 0),
      0.092 * sway + claw * (0.39 * wind - 0.45 * drive),
      -0.063 * sway + 0.163 * hit,
    );
    neck.rotation.x =
      -0.263 * open +
      0.118 * hit -
      0.221 * rake -
      0.311 * fall -
      0.046 * sin(u);
    neck.position.z =
      (troll ? 0.122 : 0.315) +
      (troll ? 0.192 : 0.183) * bite -
      0.128 * wind +
      0.046 * slash -
      (troll ? 0.134 : 0) * fall;
    head.rotation.set(
      0.064 * sin(u) - 0.44 * lean + 0.134 * hit + 0.202 * collapse,
      claw * 0.298 * drive - 0.091 * sin(u),
      -0.19 * hit + 0.052 * sway,
    );
    jaw.rotation.x =
      0.087 +
      0.042 * sin(u) +
      0.858 * open +
      0.253 * wind +
      0.157 * slash +
      0.307 * hit +
      0.224 * tear +
      0.139 * fall;
    tail.forEach((n, i) => {
      const curve = [-0.12, -0.14, -0.15, -0.094, 0.088, 0.202, 0.253, 0.217][
        i
      ];
      n.rotation.y =
        (curve +
          0.048 * sin(u - i * 0.38) -
          0.053 * sway +
          0.062 * hit +
          0.048 * fall) *
        (1 - sweep);
      n.rotation.x =
        ((i === 0 ? 0.075 : i === 1 ? 0.093 : i < 5 ? -0.098 : 0.054) +
          0.034 * sin(u - i * 0.42) +
          0.04 * lift) *
          (1 - sweep) +
        0.022 * sweep;
    });
    hips.updateMatrix();
    chest.updateMatrix();
    const spine = new T.Matrix4().multiplyMatrices(hips.matrix, chest.matrix);
    for (const [
      i,
      { s, thigh, shin, boot, upper, lower, hand },
    ] of limbs.entries()) {
      const high = step ? Math.max(0, s * sin(u)) ** 2 : 0;
      const footLift = (run ? 0.226 : 0.127) * high;
      boot.position.set(
        s * (troll ? 0.323 : 0.168) + s * 0.033 * rake,
        footLift + (i ? 0.34 : 0.48) * rake + (i ? 0.11 : 0) * sweep,
        -(troll ? 0.04 : 0.068) +
          s * 0.037 -
          (step ? s * stride * cos(u) : 0) +
          (i ? 0.612 : 0.814) * rake -
          0.137 * collapse -
          (troll ? 0.231 : 0) * fall,
      );
      boot.rotation.set(
        -0.804 * rake + 0.154 * high,
        s * 0.134,
        -s * 0.079 * rake,
      );
      const start = v([s * (troll ? 0.221 : 0.134), 0.012, 0]).applyMatrix4(
        hips.matrix,
      );
      const ankle = v(troll ? [0, 0.126, 0.01] : [0, 0.164, -0.069])
        .applyQuaternion(boot.quaternion)
        .add(boot.position);
      const knee = bend(start, ankle, troll ? 0.368 : 0.336, [
        s * 0.32,
        0.212,
        1,
      ]);
      bone(thigh, start, knee);
      bone(shin, knee, ankle);
      const shoulder = v(
        troll ? [s * 0.543, 0.618, 0.061] : [s * 0.151, 0.107, 0.278],
      ).applyMatrix4(spine);
      const strike = claw === s ? drive : 0;
      const draw = claw === s || name === "Rend" ? wind : 0;
      const armSwing = s * sway * (run ? 0.137 : 0.083);
      const out =
        (troll ? 0.691 : 0.224) +
        (troll ? 0.26 : 0.115) * draw -
        (troll ? 0.508 : 0.163) * strike -
        (troll ? 0.51 : 0) * rend +
        0.324 * tear +
        0.07 * hit;
      const up = troll ? 0.584 : 0.565;
      const reach = troll ? 0.464 : 0.549;
      hand.position.set(
        s * out,
        up +
          breath +
          (troll ? 0.45 : 0.266) * draw +
          (troll ? 0.258 : 0.067) * strike +
          0.23 * rend +
          0.273 * rake -
          0.094 * bite +
          0.183 * hit -
          0.12 * collapse,
        reach +
          armSwing +
          (troll ? 0.901 : 0.511) * strike +
          0.816 * rend +
          0.142 * tear -
          0.209 * draw +
          (troll ? 0.045 : 0.153) * bite -
          0.194 * hit -
          0.062 * collapse -
          (troll ? 0.465 : 0) * fall,
      );
      hand.rotation.set(
        0.14 - 0.39 * strike - 0.255 * rend + 0.206 * hit - 0.51 * draw,
        -s * (0.21 - 0.14 * strike + 0.341 * rend),
        s * (0.26 + 0.68 * draw - 0.469 * strike),
      );
      const length = troll ? 0.512 : 0.237;
      // Keep forearms and upper arms rigid when winding up a strike.
      hand.position
        .sub(shoulder)
        .clampLength(0, 2 * length - 0.006)
        .add(shoulder);
      const elbow = bend(shoulder, hand.position, length, [
        s * 0.586,
        -0.53,
        -1,
      ]);
      bone(upper, shoulder, elbow);
      bone(lower, elbow, hand.position);
    }
    if (fall > 0) {
      if (troll) {
        frame.rotation.x = -fall * PI * 0.5;
        frame.position.z = fall * hip;
      } else {
        frame.rotation.z = fall * PI * 0.51;
        frame.position.x = fall * hip;
      }
      frame.position.y =
        0.01 * ease(fall * 7) - new T.Box3().setFromObject(root, true).min.y;
    }
  }
  const clips: T.AnimationClip[] = [];
  const timing = token.impactCueMs! * 0.002;
  const lengths = {
    Idle: troll ? 3.16 : 2.23,
    Walk: troll ? 1.434 : 1.019,
    Running: troll ? 0.92 : 0.63,
    Attack: timing,
    Claw_Left: timing,
    Bite: timing,
    ...(troll ? (token.id === "war-troll" ? {} : { Rend: timing }) : { Tail: timing, Rake: timing }),
    Hit: troll ? 0.597 : 0.42,
    Death: troll ? 1.53 : 1.27,
  };
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [],
      tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames =
      name === "Death" ? 64 : Math.max(32, Math.ceil(duration * 14) * 2);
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
