import * as T from "three";
import type { Rig } from "./model";
import type { Point } from "../../../scripts/solar/shapes";
const v = (p: Point) => new T.Vector3(...p);
const down = v([0, -1, 0]);
const ease = (x: number) => T.MathUtils.smoothstep(x, 0, 1);
// Solve the two sections against a fixed wrist or ankle. Only the long axis stretches.
function chain(a: T.Vector3, b: T.Vector3, pole: Point, length: number, first: T.Group, second: T.Group) {
  const dir = b.clone().sub(a);
  const middle = a
    .clone()
    .lerp(b, 0.5)
    .addScaledVector(
      v(pole).projectOnPlane(dir.clone().normalize()).normalize(),
      Math.sqrt(Math.max(0.002, length ** 2 - dir.lengthSq() / 4)),
    );
  function link(node: T.Group, start: T.Vector3, end: T.Vector3) {
    const delta = end.clone().sub(start);
    node.position.copy(start);
    node.scale.y = delta.length();
    node.quaternion.setFromUnitVectors(down, delta.normalize());
  }
  link(first, a, middle);
  link(second, middle, b);
}
export function animate(r: Rig) {
  const { root, frame, grip, left, body, head, elf, dwarf, red, paladin, hero, hip, width, shoulder } = r;
  const rest: Point = elf ? [-0.534, 0.778, 0.196] : dwarf ? [-0.021, 0.689, 0.483] : [-0.507, 0.722, 0.211];
  const yaw0 = elf ? -0.98 : dwarf ? -1.257 : -0.624;
  const pitch0 = elf ? 0.106 : dwarf ? 1.284 : 0.816;
  function pose(clip: string, t: number) {
    const pulse = (a: number, b: number, c: number) => ease((t - a) / (b - a)) * ease((c - t) / (c - b));
    const u = 2 * Math.PI * t;
    const breath = clip === "Idle_A" ? Math.sin(u) : 0;
    const walk = clip === "Walking_A",
      step = walk ? Math.sin(u) : 0;
    const hit = clip === "Hit_A" ? pulse(0, 0.25, 1) : 0;
    const fall = clip === "Death_A" ? ease((t - 0.07) / 0.802) : 0;
    const attack = clip === "Attack",
      cast = clip === "Ranged_Magic_Shoot";
    const wind = attack ? pulse(0, 0.291, 0.5) : 0,
      blow = attack ? pulse(0.291, 0.5, 0.702) : 0,
      follow = attack ? pulse(0.5, 0.702, 1) : 0;
    const gather = cast ? pulse(0, 0.288, 0.5) : 0,
      release = cast ? pulse(0.288, 0.5, 1) : 0;
    const protect = clip === "Guard" ? pulse(0, 0.379, 1) : 0;
    const rise = 0.017 * breath - 0.025 * step ** 2;
    body.position.set(
      0.039 * step,
      hip + rise + 0.038 * wind - 0.042 * blow - 0.042 * hit,
      0.129 * blow - 0.105 * hit,
    );
    body.rotation.set(
      0.018 * breath +
        0.231 * blow -
        0.16 * wind -
        0.239 * hit +
        (red ? 0.19 : 0.048) * release -
        0.099 * gather,
      0.087 * step - 0.359 * wind + 0.355 * follow - 0.234 * protect + 0.193 * release,
      -0.047 * step + 0.093 * hit,
    );
    head.rotation.set(
      -0.029 * breath - 0.088 * blow - 0.112 * hit + 0.081 * gather,
      -0.069 * step + 0.263 * wind - 0.255 * follow - 0.124 * release,
      0.061 * hit,
    );
    const hand = v(rest);
    const start: Point = dwarf ? [-0.359, 1.284, 0.556] : [-0.575, 1.139, 0.307];
    const end: Point = [0, dwarf ? 0.963 : 1.091, dwarf ? 0.773 : 0.863];
    const finish: Point = [0.237, 0.743, 0.572];
    for (const [point, weight] of [
      [start, wind],
      [end, blow],
      [finish, follow],
    ] as const)
      hand.addScaledVector(v(point).sub(v(rest)), weight);
    if (dwarf) hand.lerp(v([-0.066, 1.004, 0.591]), protect);
    hand.y += rise + 0.077 * step - 0.028 * hit + (red ? 0.313 : 0.136) * gather + 0.093 * release;
    hand.z += 0.139 * step - 0.122 * hit + (elf ? 0.161 : 0.026) * release;
    hand.x -= 0.098 * gather;
    if (paladin) hand.lerp(v([-0.148, 1.131, 0.677]), release);
    hand.lerp(v([dwarf ? 0 : -0.491, 0.742, 0.351]), fall);
    grip.position.copy(hand);
    const yaw =
      yaw0 +
      (paladin ? 0.486 * release : 0) +
      (-1.09 - yaw0) * wind -
      yaw0 * blow +
      (1.074 - yaw0) * follow +
      0.055 * step;
    const pitch =
      pitch0 +
      (paladin ? 0.607 * release : 0) +
      (dwarf ? 0.284 * protect : 0) +
      (0.387 - pitch0) * wind +
      (1.562 - pitch0) * blow +
      (1.961 - pitch0) * follow +
      (0.613 * release - 0.198 * gather) * (elf ? 1 : 0) +
      0.04 * breath;
    grip.rotation.set(pitch, yaw, 0, "YXZ");
    grip.rotateY(-yaw * 0.82);
    if (!dwarf) {
      left.position.set(elf ? 0.486 : 0.545, elf ? 1.005 : 0.847, 0.276);
      left.position.add(
        v([
          -0.102 * gather + 0.075 * hit,
          0.184 * gather + rise - 0.063 * step,
          -0.112 * step + 0.094 * gather,
        ]),
      );
      left.position.lerp(v([0.095, red ? 1.109 : 1.233, red ? 0.826 : 0.734]), release);
      left.position.lerp(v([0.134, 1.077, 0.649]), protect);
      left.position.x += 0.099 * blow;
      left.rotation.set(-0.23 * release, 0.349 - 0.347 * protect, -0.073 * step);
    }
    for (const { s, w, fan } of r.wings) {
      w.rotation.y = s * (0.505 + 0.036 * breath - 0.292 * release - 0.192 * protect - 0.451 * fall);
      fan.rotation.y = s * (0.198 + 0.049 * step - 0.142 * release - 0.195 * fall);
      fan.rotation.z = -s * (0.138 - 0.31 * release);
      fan.scale.x = 0.625 + 0.252 * release + 0.092 * protect;
    }
    for (const { s, thigh, shin, boot, upper, lower, hand } of r.limbs) {
      const local = (p: Point) => v(p).applyQuaternion(body.quaternion).add(body.position);
      boot.position.set(
        s * width * 0.657,
        walk ? 0.139 * Math.max(0, s * step) ** 2 : 0,
        -0.041 * s - (walk ? s * 0.221 * Math.cos(u) : 0),
      );
      boot.rotation.y = s * 0.173;
      chain(
        local([s * width * 0.542, 0, 0]),
        boot.position.clone().add(v([0, 0.13, 0])),
        [s * 0.374, 0, 1],
        (hip - 0.091) / 2,
        thigh,
        shin,
      );
      const wrist = frame.worldToLocal(hand.getWorldPosition(new T.Vector3()));
      chain(
        local([s * width, shoulder, 0]),
        wrist,
        [s * 0.78, -1, -0.319],
        dwarf ? 0.344 : 0.316,
        upper,
        lower,
      );
    }
    frame.rotation.x = -Math.PI * 0.5 * fall;
    frame.position.set(0, 0, hip * fall);
    if (fall) frame.position.y = -new T.Box3().setFromObject(root, true).min.y;
  }
  const clips: T.AnimationClip[] = [];
  const lengths = {
    Idle_A: 2.8,
    Walking_A: 1,
    Hit_A: 0.6,
    Death_A: 1.55,
    Attack: hero.impactCueMs / 500,
    Ranged_Magic_Shoot: hero.spellReleaseMs / 500,
    ...(paladin || dwarf ? { Guard: 1.25 } : {}),
  };
  const nodes = [
    frame,
    body,
    head,
    grip,
    left,
    ...r.limbs.flatMap((l) => [l.boot, l.upper, l.lower, l.thigh, l.shin]),
    ...r.wings.flatMap((w) => [w.w, w.fan]),
  ];
  for (const [clip, duration] of Object.entries(lengths)) {
    const times: number[] = [],
      data = new Map<string, number[]>();
    const count = 2 * Math.ceil(duration * 15);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      pose(clip, t);
      times.push(t * duration);
      for (const n of nodes)
        for (const prop of ["position", "quaternion", "scale"] as const) {
          const name = n.name + "." + prop;
          if (!data.has(name)) data.set(name, []);
          data.get(name)!.push(...n[prop].toArray());
        }
    }
    const tracks: T.KeyframeTrack[] = [];
    for (const [name, values] of data) {
      const q = name.endsWith("quaternion");
      if (values.every((x, i) => Math.abs(x - values[i % (q ? 4 : 3)]) < 1e-6)) continue;
      tracks.push(
        q ? new T.QuaternionKeyframeTrack(name, times, values) : new T.VectorKeyframeTrack(name, times, values),
      );
    }
    clips.push(new T.AnimationClip(clip, duration, tracks).optimize());
  }
  pose("Idle_A", 0);
  return clips;
}
