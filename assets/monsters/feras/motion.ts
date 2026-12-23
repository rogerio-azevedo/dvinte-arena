import * as T from "three";
import type { Rig } from "./build";
import { vec as V } from "../forja/sculpt";
const { sin, cos, PI } = Math;
const up = new T.Vector3(0, 1, 0),
  forward = new T.Vector3(0, 0, 1);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
function link(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.y = v.length();
  n.quaternion.setFromUnitVectors(up, v.normalize());
}
function spine(chain: T.Group[], points: T.Vector3[]) {
  const curve = new T.CatmullRomCurve3(points);
  let prev = points[0];
  for (const [i, n] of chain.entries()) {
    const next = curve.getPoint((i + 1) / chain.length);
    link(n, prev, next);
    prev = next;
  }
}
export function animate(rig: Rig, ms: number) {
  const { root, id, y, body, legs, heads, tail, tip, wings } = rig;
  const hydra = id === "five-headed-hydra",
    bulette = id === "bulette",
    wyvern = id === "wyvern",
    flies = wings.length > 0;
  function pose(name: string, t: number) {
    const idle = name === "Idle",
      walk = name === "Walk",
      attack = name.startsWith("Attack");
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) =>
      smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const strike = attack ? bell(0.262, 0.5, 0.814) : 0,
      load = attack ? bell(0, 0.239, 0.465) : 0;
    const snap = attack ? bell(0.096, 0.374, 0.501) : 0;
    const flinch = name === "Hit" ? bell(0, 0.286, 1) : 0,
      fall = name === "Death" ? smooth((t - 0.145) / 0.73) : 0;
    const flight = flies && walk ? smooth(t * 5) * smooth((1 - t) * 5) : 0,
      flap = flight * cos(u * 3);
    const bob = idle ? 0.021 * sin(u) : walk ? 0.043 * sin(2 * u) : 0;
    body.position.set(
      walk ? 0.054 * sin(u) : 0,
      y +
        bob +
        flight * 0.54 -
        flap * 0.074 -
        load * 0.087 -
        strike * (hydra ? 0.033 : 0.051) -
        flinch * 0.043 -
        fall * (y - (bulette ? 0.415 : 0.301)),
      (hydra ? 0.15 : wyvern ? 0.221 : bulette ? 0.625 : 0.394) * strike -
        0.113 * load -
        0.141 * flinch,
    );
    body.rotation.set(
      0.126 * load - 0.123 * flinch + fall * (bulette ? -0.04 : 0.063),
      wyvern ? strike * 0.148 : 0,
      (walk ? 0.044 * sin(u) : 0) +
        fall * (bulette ? 0.846 : 0.156) +
        0.123 * flinch,
    );
    for (const [i, { index, n, jaw, neck }] of heads.entries()) {
      const attacking = hydra
        ? (name === "Attack" ? 2 : Number(name.slice(-1)) - 1) === i
        : index === 0 && !wyvern;
      const wave = sin(u + 0.91 * index),
        breathe = idle || walk ? wave : 0;
      const bite = attacking ? strike : 0,
        prep = attacking ? load : 0;
      let start = V([0, 0.12, 0.296]);
      if (hydra) {
        start = V([index * 0.155, 0.056, 0.425 - 0.071 * Math.abs(index)]);
        const height = 1.481 - 0.314 * Math.abs(index);
        n.position.set(
          index * 0.535 + breathe * 0.038,
          0.073 +
            breathe * 0.05 +
            height * (1 - fall) +
            prep * 0.148 -
            bite * (height - 0.391) -
            flinch * 0.13,
          0.661 -
            0.058 * Math.abs(index) +
            0.046 * cos(u + index) +
            0.396 * fall +
            0.594 * fall * (1 - Math.abs(index) * 0.31) +
            1.346 * bite -
            0.267 * prep -
            0.162 * flinch,
        );
        n.position.x *= 1 - 0.73 * bite;
        n.rotation.set(
          0.084 +
            wave * 0.034 -
            0.37 * prep +
            0.119 * bite -
            0.242 * flinch +
            0.143 * fall,
          index * 0.128 * (1 - bite) - index * 0.188 * bite + 0.082 * breathe,
          fall * 0.19 * index + 0.065 * breathe,
        );
        const bend = start.clone().lerp(n.position, 0.44);
        bend.x += 0.176 * index * (1 - fall) + 0.094 * index * bite;
        bend.z -= 0.196 * (1 - fall) + 0.287 * prep;
        bend.y += 0.171 * bite + 0.087 * fall;
        const crest = bend.clone().lerp(n.position, 0.563);
        crest.z -= 0.096 * (1 - fall);
        crest.y += 0.12 * (1 - fall);
        spine(neck, [start, bend, crest, n.position]);
      } else {
        const z = bulette
          ? 0.687
          : wyvern
            ? 0.817
            : index === 0
              ? 0.786
              : 0.561;
        const h = bulette
          ? 0.06
          : wyvern
            ? 0.499
            : index === 0
              ? 0.323
              : index === 1
                ? 0.617
                : 0.555;
        n.position.set(
          index * 0.475 + breathe * 0.024 - (wyvern ? 0.249 * strike : 0),
          h * (1 - fall) +
            (bulette ? 0.096 * fall : 0) +
            0.039 * breathe +
            prep * 0.148 -
            bite * 0.034 -
            0.057 * flinch,
          z + 0.243 * bite - 0.091 * prep + 0.144 * fall,
        );
        n.rotation.set(
          0.031 +
            0.046 * breathe -
            0.281 * prep +
            0.099 * bite -
            0.296 * flinch +
            (bulette ? -0.036 : 0.177) * fall,
          index * 0.335 + 0.113 * breathe - (wyvern ? 0.515 * strike : 0),
          fall * (bulette ? -0.18 : 0.33),
        );
        start.x = index * 0.156;
        if (wyvern)
          spine(neck, [
            start,
            V([-0.12 * strike, 0.341 * (1 - fall), 0.459]),
            n.position,
          ]);
        else spine(neck, [start, n.position]);
      }
      jaw.rotation.x =
        (index === 1 && flies ? 0.03 : 0.133) +
        0.049 * wave +
        (attacking ? snap * (bulette ? 0.923 : 0.779) - 0.103 * bite : 0) +
        flinch * 0.253 +
        fall * (bulette ? -0.049 : 0.142);
    }
    for (const { arm, fan, s } of wings) {
      arm.rotation.set(
        0.071 + 0.279 * flight,
        s * (0.59 - 0.51 * flight + 0.19 * fall),
        s *
          (0.077 + 0.043 * sin(u) + 0.646 * flap + 0.148 * load - 0.367 * fall),
      );
      fan.rotation.set(
        0,
        s * (0.21 - 0.19 * flight),
        s *
          (-0.048 +
            0.397 * flight * cos(u * 3 - 0.913) +
            0.112 * strike -
            0.16 * fall),
      );
    }
    const wave = sin(u - 0.52);
    if (wyvern) {
      const end = V([
        0.737 + 0.091 * wave - 0.49 * strike,
        0.957 + 0.064 * sin(u) + 0.291 * load - 0.98 * strike,
        0.012 + 0.119 * wave + 1.805 * strike - 0.204 * load,
      ]);
      const rest = [
        V([0, 0.03, -0.39]),
        V([0.201, 0.072, -0.841]),
        V([0.719, 0.425, -0.944]),
        V([0.935, 0.837, -0.598]),
        end,
      ];
      const thrust = [
        V([0, 0.03, -0.39]),
        V([0.544, -0.142, -0.222]),
        V([0.836, -0.198, 0.456]),
        V([0.583, -0.106, 1.193]),
        end,
      ];
      const down = [
        V([0, 0.03, -0.39]),
        V([0.27, 0.03, -0.983]),
        V([0.735, -0.091, -0.838]),
        V([0.879, -0.111, -0.411]),
        V([0.879, -0.137, 0.118]),
      ];
      const path = rest.map((v, i) =>
        v.lerp(thrust[i], strike).lerp(down[i], fall),
      );
      spine(tail, path);
      tip.position.copy(path[4]);
      tip.quaternion.setFromUnitVectors(
        forward,
        V([
          -0.434 + 0.248 * strike + 0.434 * fall,
          -0.224 + 0.14 * strike + 0.224 * fall,
          1,
        ]).normalize(),
      );
    } else {
      const z = bulette ? -1.58 : hydra ? -1.749 : -1.118;
      const end = V([
        0.46 + 0.159 * wave,
        (bulette ? -0.229 : hydra ? -0.288 : 0.388 + 0.085 * wave) * (1 - fall),
        z,
      ]);
      spine(tail, [
        V([0, 0, -0.453]),
        V([0.08, (hydra ? -0.123 : 0.068) * (1 - fall), -0.815]),
        V([0.326, 0.161 * wave * (1 - fall), z * 0.84]),
        end,
      ]);
      tip.position.copy(end);
    }
    // Clamp against the surface using the posed vertices before solving feet.
    const floor = new T.Box3().setFromObject(body, true).min.y;
    body.position.y += Math.max(0, 0.019 - floor);
    body.updateMatrix();
    for (const { s, rear, hip, paw, upper, lower, foot } of legs) {
      const a = V(hip).applyMatrix4(body.matrix),
        b = V(paw);
      if (bulette && s < 0) a.y += 0.086 * fall;
      const phase = u + (s > 0 ? PI : 0) + (rear ? PI : 0);
      if (walk) {
        b.y +=
          Math.max(0, sin(phase)) * (bulette ? 0.119 : 0.151) * (1 - flight) +
          0.689 * flight;
        b.z -=
          0.22 * cos(phase) * (1 - flight) + flight * (rear ? 0.261 : -0.137);
      }
      b.x += s * fall * 0.207 + (bulette ? 0.345 * fall : 0);
      b.z += fall * (rear ? -0.129 : 0.264) + (!rear ? 0.28 * strike : 0);
      if (!rear) b.y += 0.096 * strike;
      const m = a.clone().lerp(b, 0.51);
      m.x += s * (bulette ? 0.235 : hydra ? 0.131 : 0.055);
      m.y += bulette ? 0.111 : 0.036;
      m.z += (rear ? 1 : -1) * (0.173 + fall * 0.068);
      link(upper, a, m);
      link(lower, m, b);
      foot.position.copy(b);
      foot.rotation.set(0.792 * flight, s * 0.127, 0);
    }
  }
  pose("Idle", 0);
  const clips: T.AnimationClip[] = [];
  const lengths: Record<string, number> = {
    Idle: 2.66,
    Walk: flies ? 1.73 : bulette ? 1.456 : 1.145,
    Attack: ms * 0.002,
    Hit: 0.525,
    Death: 1.495,
  };
  if (hydra)
    for (const head of [1, 5, 2, 4]) lengths["Attack_Head" + head] = ms * 0.002;
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [],
      tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = Math.ceil(duration * 15) * 2;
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
