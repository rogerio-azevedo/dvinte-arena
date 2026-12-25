import * as T from "three";
import type { Lote11BeastRig } from "./build";
import { vec as V } from "../forja/sculpt";

const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function linkLimb(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.set(1, Math.max(0.001, v.length()), 1);
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

export function animateLote11Beast(rig: Lote11BeastRig, impactCueMs: number): T.AnimationClip[] {
  const {
    id,
    family,
    root,
    body,
    neck,
    head,
    jaw,
    tail,
    quadLegs,
    spiderLegs,
    wings,
    bodyY,
    collapseY,
    collapseRoll,
  } = rig;

  const hasFlight = wings.length > 0;

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";

    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) =>
      smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

    const load = attack ? bell(0.0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.82) : 0;
    const snap = attack ? bell(0.14, 0.38, 0.54) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    const flight = hasFlight && walk ? smooth(t * 5) * smooth((1 - t) * 5) : 0;
    const flap = flight * cos(u * 2);

    if (family === "spider-eater") {
      const bob = idle ? 0.03 * sin(u) : 0;
      body.position.set(0, bodyY + bob + flight * 0.48 - flap * 0.07 - 0.06 * load + 0.06 * strike - 0.05 * flinch - fall * (bodyY - collapseY), 0.36 * strike - 0.12 * load - 0.1 * flinch);
      body.rotation.set(0.16 * flight - 0.18 * load + 0.24 * strike - 0.16 * flinch + 0.12 * fall, 0, flinch * 0.14 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.54, 1);
      if (head) head.rotation.set(-0.14 * load + 0.18 * strike, 0.08 * sin(u) * (1 - fall), 0);
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(-0.22 * load + 0.42 * strike + 0.08 * sin(u - i * 0.6) * (1 - fall) + 0.24 * fall, 0, 0);
      }
      for (const leg of spiderLegs) {
        const ph = u * 2 + leg.index * 1.4 + (leg.side > 0 ? PI : 0);
        leg.hip.rotation.set(0, leg.baseYaw + 0.18 * cos(ph) * (1 - fall), leg.side * ((0.18 * sin(ph) * (1 - flight) + 0.32 * flight) * (1 - fall) - 0.36 * fall));
        leg.knee.rotation.set(0, 0, leg.side * (0.3 * flight + 0.52 * fall));
      }
      for (const w of wings) {
        w.arm.rotation.set(0.06 * flight - 0.12 * fall, w.side * (0.42 * (1 - flight) + 0.1 * flight - 0.12 * fall), w.side * ((0.22 + 0.12 * sin(u * 2)) * (1 - fall) + 0.52 * flap + 0.22 * load - 0.38 * fall));
        w.fan.rotation.set(0, w.side * 0.12, w.side * (0.36 * flight * cos(u * 2 - 0.7) - 0.16 * fall));
      }
    } else if (family === "yrthak") {
      const bob = idle ? 0.025 * sin(u) : 0;
      body.position.set(0, bodyY + bob + flight * 0.65 - flap * 0.09 - 0.08 * load + 0.08 * strike - 0.06 * flinch - fall * (bodyY - collapseY), 0.42 * strike - 0.14 * load - 0.12 * flinch);
      body.rotation.set(0.14 * flight - 0.18 * load + 0.22 * strike - 0.16 * flinch + 0.34 * fall, 0, flinch * 0.14 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.58, 1);
      if (neck) neck.rotation.set(0.2 * flight - 0.22 * load + 0.34 * strike + 0.65 * fall, 0.08 * sin(u) * (1 - fall), 0);
      if (head) head.rotation.set(-0.14 * flight + 0.18 * strike + 0.25 * fall, 0, 0);
      if (jaw) jaw.rotation.x = 0.08 + snap * 0.68 + flinch * 0.22 + fall * 0.2;
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(-0.12 * flight + 0.12 * sin(u - i * 0.6) * (1 - fall) + 0.22 * fall, 0.18 * sin(u - i * 0.8) * (1 - fall), 0);
      }
      for (const w of wings) {
        w.arm.rotation.set(-0.08 * (1 - flight) * (1 - fall) + 0.1 * flight - 0.16 * fall, w.side * (0.48 * (1 - flight) + 0.12 * flight - 0.14 * load + 0.14 * strike - 0.12 * fall), w.side * ((0.26 * (1 - flight) + 0.06 * sin(u) * (1 - flight)) * (1 - fall) + (0.22 + 0.5 * flap) + 0.3 * load + 0.16 * strike - 0.42 * fall));
        w.fan.rotation.set(0, w.side * (0.22 * (1 - flight) + 0.05 * flight), w.side * (-0.18 * (1 - flight) * (1 - fall) + 0.34 * flight * cos(u * 2 - 0.85) + 0.12 * strike - 0.12 * fall));
      }
      body.updateMatrixWorld(true);
      for (const leg of quadLegs) {
        const a = V(leg.hip).applyMatrix4(body.matrix);
        const b = V(leg.footRest);
        const phase = u + (leg.side > 0 ? PI : 0);
        if (walk) {
          b.y += flight * 0.48 + Math.max(0, sin(phase)) * 0.1 * (1 - flight);
          b.z -= flight * 0.28 + cos(phase) * 0.16 * (1 - flight);
        }
        b.x += leg.side * fall * 0.3;
        b.z += fall * 0.16;
        const m = a.clone().lerp(b, 0.5);
        m.z -= 0.12;
        m.x += leg.side * 0.06;
        linkLimb(leg.upper, a, m);
        linkLimb(leg.lower, m, b);
        leg.foot.position.copy(b);
        leg.foot.rotation.set(0.45 * flight, 0, fall * leg.side * 0.32);
      }
    } else {
      // quad (shocker-lizard, unicorn, winter-wolf, wererat-dire-rat-form)
      const isUnicorn = id === "unicorn";
      const isLow = id === "shocker-lizard" || id === "wererat-dire-rat-form";
      const bob = idle ? 0.02 * sin(u) : walk ? 0.036 * sin(2 * u) : 0;
      body.position.set(0, bodyY + bob - 0.05 * load + 0.04 * strike - 0.04 * flinch - fall * (bodyY - collapseY), (isLow ? 0.26 : 0.38) * strike - 0.12 * load - 0.1 * flinch);
      body.rotation.set((isUnicorn ? -0.18 * load + 0.16 * strike : -0.12 * load + 0.12 * strike) - 0.14 * flinch + fall * 0.08, walk && isLow ? 0.12 * sin(u) : 0, (walk ? 0.03 * sin(u) : 0) + flinch * 0.14 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);

      if (neck) neck.rotation.set((isUnicorn ? -0.22 * load + 0.42 * strike : -0.16 * load + 0.26 * strike) + 0.05 * sin(u) * (1 - fall) + 0.72 * fall, 0.08 * sin(u) * (1 - fall), 0);
      if (head) head.rotation.set((isUnicorn ? -0.14 * load + 0.34 * strike : -0.1 * load + 0.16 * strike) - 0.12 * flinch + 0.2 * fall, 0, 0);
      if (jaw) jaw.rotation.x = 0.06 + snap * 0.65 + flinch * 0.2 + fall * 0.18;
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(0.08 * sin(u - i * 0.6) * (1 - fall) + 0.14 * fall, (walk ? 0.28 : 0.14) * sin(u - i * 0.8) * (1 - fall), 0);
      }

      body.updateMatrixWorld(true);
      for (const leg of quadLegs) {
        const a = V(leg.hip).applyMatrix4(body.matrix);
        const b = V(leg.footRest);
        const phase = u + (leg.side > 0 ? PI : 0) + (leg.rear ? PI : 0);
        if (walk) {
          b.y += Math.max(0, sin(phase)) * (isLow ? 0.05 : 0.1);
          b.z -= cos(phase) * (isLow ? 0.1 : 0.18);
        }
        if (!leg.rear && isUnicorn && attack) {
          b.y += 0.26 * load + 0.12 * strike;
          b.z += 0.28 * strike;
        }
        b.x += leg.side * fall * (isLow ? 0.14 : 0.26);
        b.z += fall * (leg.rear ? -0.1 : 0.14);
        const m = a.clone().lerp(b, 0.5);
        m.z += (leg.rear ? -1 : 1) * (isLow ? 0.04 : 0.08);
        m.x += leg.side * (isLow ? 0.07 : 0.04);
        linkLimb(leg.upper, a, m);
        linkLimb(leg.lower, m, b);
        leg.foot.position.copy(b);
        leg.foot.rotation.set(0, 0, fall * leg.side * 0.35);
      }
    }

    root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const shiftY = -frameBox.min.y;
      for (const child of root.children) child.position.y += shiftY;
    }
  }

  pose("Idle", 0);
  const lengths: Record<string, number> = {
    Idle: 2.6,
    Walk: hasFlight ? 1.66 : 1.06,
    Attack: impactCueMs * 0.002,
    Hit: 0.52,
    Death: 1.4,
  };

  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [];
    const tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = Math.max(16, Math.ceil(duration * 16));
    const data = new Map<string, number[]>();
    for (let i = 0; i <= frames; i++) {
      times.push((duration * i) / frames);
      pose(name, i / frames);
      for (const n of nodes) {
        for (const k of ["position", "quaternion", "scale"] as const) {
          const key = `${n.name}.${k}`;
          if (!data.has(key)) data.set(key, []);
          data.get(key)!.push(...n[k].toArray());
        }
      }
    }
    pose("Idle", 0);
    for (const [key, values] of data) {
      const q = key.endsWith(".quaternion");
      const width = q ? 4 : 3;
      if (values.every((x, i) => Math.abs(x - values[i % width]) < 1e-5)) {
        const [node, prop] = key.split(".");
        const base = root
          .getObjectByName(node)!
          [prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-5)) continue;
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4))
            : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)),
        );
      } else {
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, times, values)
            : new T.VectorKeyframeTrack(key, times, values),
        );
      }
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}
