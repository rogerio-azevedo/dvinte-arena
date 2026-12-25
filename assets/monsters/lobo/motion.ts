import * as T from "three";
import type { WolfRig } from "./rig";
const { sin, cos, PI } = Math;
const up = new T.Vector3(0, 1, 0);
const smooth = (x: number) => T.MathUtils.smoothstep(x, 0, 1);
function link(n: T.Group, a: T.Vector3, b: T.Vector3) {
  const d = b.clone().sub(a);
  n.position.copy(a);
  n.scale.y = d.length();
  n.quaternion.setFromUnitVectors(up, d.normalize());
}
export function animate({
  form,
  root,
  body,
  head,
  neck,
  jaw,
  ears,
  tail,
  legs,
}: WolfRig) {
  const carriage = {
    alpha: [0.72, 0.82, 0.89, 0.81],
    skeleton: [-0.87, -0.51, 0.08, 0.63],
    lycan: [-0.54, -0.26, 0.14, 0.45],
    lord: [0.21, 0.23, 0.21, -0.05],
    frost: [-0.26, -0.25, -0.17, 0.04],
    dire: [-0.54, -0.26, 0.12, 0.17],
    gray: [-0.397, -0.184, 0.079, 0.079],
  }[form];
  function pose(name: string, t: number, duration: number) {
    const loop = (t / duration) * 2 * PI,
      walk = name === "Walk",
      idle = name === "Idle";
    const phase = walk || idle ? loop : 0;
    const pulse = (a: number, b: number, c: number) =>
      smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const attack = name === "Attack",
      load = attack ? pulse(0, 0.16, 0.32) : 0,
      bite = attack ? pulse(0.165, 0.38, 0.81) : 0;
    const open = attack ? pulse(0.08, 0.296, 0.38) : 0;
    const hit = name === "Hit" ? pulse(0, 0.11, 0.45) : 0;
    const fall = name === "Death" ? smooth((t - 0.08) / 0.74) : 0;
    const breath = idle ? sin(phase) : 0;
    const bob = walk ? 0.019 * sin(2 * loop) : 0;
    body.position.set(
      (walk ? 0.021 * sin(loop) : 0) + fall * 0.077,
      0.473 +
        0.009 * breath +
        bob -
        0.109 * load +
        0.046 * bite -
        0.061 * hit -
        0.254 * fall,
      0.344 * bite - 0.129 * load - 0.122 * hit,
    );
    body.rotation.set(
      0.038 * breath +
        0.025 * sin(phase * 2) +
        0.097 * load -
        0.13 * hit +
        0.083 * bite +
        0.04 * fall,
      walk ? 0.045 * sin(loop) : 0,
      -0.14 * hit + 1.38 * fall,
    );
    neck.rotation.set(
      0.034 * breath + 0.17 * load + 0.255 * bite - 0.18 * hit + 0.215 * fall,
      0.093 * sin(phase) - 0.37 * fall,
      0,
    );
    const alert =
      (form === "alpha" ? 0.26 : form === "skeleton" ? 0.12 : 0) *
      (1 - bite) *
      (1 - fall);
    neck.rotation.x -= alert;
    head.rotation.set(
      0.016 +
        alert -
        0.037 * breath -
        0.135 * open -
        0.16 * bite -
        0.17 * hit -
        0.144 * fall,
      0.059 * sin(phase) + 0.27 * hit,
      0.056 * sin(phase * 2) - 0.165 * fall,
    );
    jaw.rotation.x =
      0.053 + 0.039 * breath + 0.667 * open + 0.22 * hit + 0.07 * fall;
    ears.forEach((ear, i) => {
      ear.rotation.x =
        -0.75 * bite -
        0.82 * hit -
        0.74 * fall -
        (idle
          ? 0.39 * pulse(0.49 + i * 0.21, 0.56 + i * 0.21, 0.716 + i * 0.21)
          : 0);
      ear.rotation.z = (i === 0 ? 1 : -1) * (0.1 + 0.21 * load + 0.27 * fall);
    });
    tail.forEach((n, i) => {
      n.rotation.set(
        carriage[i] +
          0.075 * sin(phase - i * 0.55) +
          0.138 * bite +
          0.112 * fall,
        0.131 * sin(phase - i * 0.53) +
          0.11 * hit -
          0.093 * fall +
          (form === "skeleton" ? 0.32 : 0),
        0,
      );
    });
    body.updateMatrixWorld(true);
    for (const { s, rear, hip, knee, ankle, paw } of legs) {
      const a = new T.Vector3(
        s * 0.132,
        0.008,
        rear ? -0.301 : 0.256,
      ).applyMatrix4(body.matrix);
      const stride = loop + (s === 1 ? PI : 0) + (rear ? PI + 0.28 : 0);
      const lift = walk ? Math.max(0, sin(stride)) : 0;
      const swing = attack ? pulse(0.189, 0.339, 0.538) : 0;
      const step = attack ? pulse(0.193, 0.414, 0.83) : 0;
      const foot = new T.Vector3(
        s * 0.151 + 0.315 * fall,
        0.001 + 0.118 * lift + (rear ? 0 : 0.161 * swing),
        (rear ? -0.321 : 0.298) -
          (walk ? 0.184 * cos(stride) : 0) +
          (rear ? 0.099 * step : 0.415 * step) +
          fall * (rear ? -0.139 : 0.105),
      );
      foot.y += fall * (s === 1 ? 0.096 : 0.018);
      const wrist = foot
        .clone()
        .add(
          new T.Vector3(
            -0.006 * s,
            rear ? 0.178 : 0.119,
            rear ? -0.056 : -0.013,
          ),
        );
      const elbow = a.clone().lerp(wrist, rear ? 0.527 : 0.51);
      elbow.z += (rear ? 1 : -1) * (0.073 + 0.065 * load + 0.062 * lift);
      elbow.x += s * 0.018;
      link(hip, a, elbow);
      link(knee, elbow, wrist);
      link(ankle, wrist, foot.clone().add(new T.Vector3(0, 0.058, 0.004)));
      paw.position.copy(foot);
      paw.rotation.set(-0.38 * lift - (rear ? 0 : 0.31 * swing), 0, 0);
    }
    // Preserve the floor contact of the feet and the fallen shoulder.
    root.updateMatrixWorld(true);
    const floor = new T.Box3().setFromObject(root, true).min.y;
    for (const n of root.children) n.position.y -= floor;
  }
  const clips = [];
  for (const [name, duration] of Object.entries({
    Idle: 2,
    Walk: 0.94,
    Attack: 0.93,
    Hit: 0.45,
    Death: 1.18,
  })) {
    const frames = Math.ceil(duration * 32);
    const times = Array.from(
      { length: frames + 1 },
      (_, i) => (duration * i) / frames,
    );
    if (name === "Attack") times.push(0.296, 0.38);
    times.sort((a, b) => a - b);
    const values = new Map<string, number[]>();
    for (const t of times) {
      pose(name, t, duration);
      root.traverse((n) => {
        if (!(n instanceof T.Group) || n === root) return;
        for (const k of ["position", "quaternion", "scale"] as const) {
          const key = n.name + "." + k;
          if (!values.has(key)) values.set(key, []);
          values.get(key)!.push(...n[k].toArray());
        }
      });
    }
    pose("Idle", 0, 2);
    const tracks: T.KeyframeTrack[] = [];
    for (const [key, data] of values) {
      const [node, field] = key.split(".");
      const base = root
        .getObjectByName(node)!
        [field as "position" | "scale" | "quaternion"].toArray();
      if (data.every((v, i) => Math.abs(v - base[i % base.length]) < 1e-6))
        continue;
      const Track =
        field === "quaternion"
          ? T.QuaternionKeyframeTrack
          : T.VectorKeyframeTrack;
      tracks.push(new Track(key, times, data));
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}
