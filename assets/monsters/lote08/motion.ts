import * as T from "three";
import type { Lote08Rig } from "./build";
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

export function animateLote08(rig: Lote08Rig, impactCueMs: number): T.AnimationClip[] {
  const {
    id,
    family,
    root,
    body,
    neck,
    head,
    jaw,
    extraJaws,
    tail,
    quadLegs,
    spiderLegs,
    bipedLegs,
    wings,
    tentacles,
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
    const bx = 0;

    if (family === "aranea") {
      const bob = idle ? 0.018 * sin(u) : walk ? 0.025 * sin(2 * u) : 0;
      body.position.set(bx, bodyY + bob + 0.05 * load - 0.03 * flinch - fall * (bodyY - collapseY), 0.24 * strike - 0.08 * load - 0.08 * flinch);
      body.rotation.set(-0.22 * load + 0.14 * strike - 0.16 * flinch + fall * 0.08, 0, flinch * 0.12 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);
      for (const leg of spiderLegs) {
        const ph = u * (walk ? 2 : 1) + leg.index * 1.4 + (leg.side > 0 ? PI : 0);
        const frontLift = leg.index === 0 ? 0.45 * load + 0.32 * strike : 0;
        leg.hip.rotation.set(
          0,
          leg.baseYaw + (walk ? 0.24 * cos(ph) : 0.04 * sin(ph)) * (1 - fall),
          leg.side * ((walk ? Math.max(0, sin(ph)) * 0.26 : 0.04 * sin(ph)) * (1 - fall) + frontLift - 0.36 * fall),
        );
        leg.knee.rotation.set(0, 0, leg.side * (-0.18 * frontLift + 0.55 * fall));
      }
    } else if (family === "behir") {
      const slither = walk ? 0.12 * sin(u) : idle ? 0.03 * sin(u) : 0;
      body.position.set(slither, bodyY - 0.04 * flinch - fall * (bodyY - collapseY), 0.44 * strike - 0.16 * load - 0.14 * flinch);
      body.rotation.set(-0.14 * load + 0.08 * strike - 0.12 * flinch, walk ? 0.18 * cos(u) : 0, flinch * 0.14 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.14, 1 - fall * 0.56, 1);
      if (neck) neck.rotation.set(-0.26 * load + 0.2 * strike + 0.05 * sin(u) * (1 - fall) + 0.24 * fall, 0.12 * sin(u) * (1 - fall), 0);
      if (head) head.rotation.set(-0.16 * load + 0.14 * strike - 0.14 * flinch + 0.16 * fall, 0, 0);
      if (jaw) jaw.rotation.x = 0.08 + snap * 0.68 - 0.12 * strike + flinch * 0.22 + fall * 0.2;
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(0, (walk ? 0.28 : 0.1) * sin(u - i * 0.9) * (1 - fall) + fall * 0.18 * (i % 2 ? 1 : -1), 0);
      }
      for (const leg of spiderLegs) {
        const ph = u * 2 + leg.index * 1.1 + (leg.side > 0 ? PI : 0);
        leg.hip.rotation.set(0, walk ? 0.32 * cos(ph) : 0, leg.side * (walk ? Math.max(0, sin(ph)) * 0.22 : 0) - leg.side * 0.45 * fall);
        leg.knee.rotation.set(0, 0, leg.side * 0.4 * fall);
      }
    } else if (family === "darkmantle") {
      const bob = idle ? 0.04 * sin(u) : walk ? 0.08 * sin(u) : 0;
      body.position.set(bx, bodyY + bob - 0.05 * flinch - fall * (bodyY - collapseY), 0.28 * strike - 0.1 * load - 0.1 * flinch);
      body.rotation.set(-0.18 * load + 0.32 * strike - 0.2 * flinch + fall * 0.15, idle ? 0.08 * sin(u) : 0, flinch * 0.16 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.25, 1 - fall * 0.6, 1 + fall * 0.25);
      for (let i = 0; i < tentacles.length; i++) {
        const tent = tentacles[i];
        const ph = u + i * 1.05;
        const flare = (0.14 * sin(ph) + 0.55 * load + 0.35 * strike) * (1 - fall) + 0.78 * fall;
        tent.seg0.rotation.set(Math.cos(tent.angle) * flare, 0, -Math.sin(tent.angle) * flare);
        tent.seg1.rotation.set(Math.cos(tent.angle) * (0.2 * cos(ph) * (1 - fall) + 0.35 * fall), 0, -Math.sin(tent.angle) * 0.2 * (1 - fall));
      }
    } else if (family === "bird") {
      const bob = idle ? 0.025 * sin(u) : 0;
      body.position.set(
        bx,
        bodyY + bob + flight * 0.48 - flap * 0.07 - 0.08 * load + 0.08 * strike - 0.05 * flinch - fall * (bodyY - collapseY),
        0.34 * strike - 0.12 * load - 0.12 * flinch,
      );
      body.rotation.set(0.2 * flight - 0.2 * load + 0.28 * strike - 0.18 * flinch + 0.42 * fall, 0, flinch * 0.16 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.54, 1);
      if (neck) neck.rotation.set(0.18 * flight - 0.24 * load + 0.32 * strike + 0.35 * fall, 0.06 * sin(u) * (1 - fall), 0);
      if (head) head.rotation.set(-0.14 * flight - 0.14 * load + 0.22 * strike - 0.16 * flinch + 0.2 * fall, 0, 0);
      if (jaw) jaw.rotation.x = 0.06 + snap * 0.5 + flinch * 0.18;
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(-0.16 * flight + 0.1 * sin(u - i * 0.7) * (1 - fall) + 0.2 * fall, 0.14 * sin(u - i * 0.7) * (1 - fall), 0);
      }
      for (const w of wings) {
        w.arm.rotation.set(
          -0.08 * (1 - flight) * (1 - fall) + 0.1 * flight - 0.16 * fall,
          w.side * (0.42 * (1 - flight) + 0.12 * flight - 0.16 * load + 0.14 * strike - 0.12 * fall),
          w.side * ((0.26 * (1 - flight) + 0.06 * sin(u) * (1 - flight)) * (1 - fall) + (0.2 + 0.48 * flap) + 0.3 * load + 0.16 * strike - 0.42 * fall),
        );
        w.fan.rotation.set(
          0,
          w.side * (0.2 * (1 - flight) + 0.04 * flight),
          w.side * (-0.18 * (1 - flight) * (1 - fall) + 0.34 * flight * cos(u * 2 - 0.85) + 0.12 * strike - 0.12 * fall),
        );
      }
      for (const l of bipedLegs) {
        l.thigh.rotation.set(0.62 * flight - 0.2 * load - 0.88 * strike + 0.35 * fall, 0, l.side * 0.16 * fall);
        l.shin.rotation.set(0.28 * flight + 0.16 * load + 0.32 * strike, 0, 0);
      }
    } else if (family === "biped") {
      const bob = idle ? 0.022 * sin(u) : walk ? 0.045 * Math.abs(sin(u)) : 0;
      body.position.set(bx, bodyY + bob - 0.08 * load + 0.04 * strike - 0.05 * flinch - fall * (bodyY - collapseY), 0.34 * strike - 0.12 * load - 0.12 * flinch);
      body.rotation.set(-0.22 * load + 0.26 * strike - 0.18 * flinch + 0.06 * fall, 0, flinch * 0.14 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.14, 1 - fall * 0.62, 1);
      if (head) head.rotation.set(-0.18 * load + 0.16 * strike - 0.14 * flinch + 0.1 * fall, 0.06 * sin(u) * (1 - fall), 0);
      if (extraJaws) {
        for (const mj of extraJaws) {
          // 3-jawed triangular maw opens wide during windup & snaps shut at impact!
          mj.rotation.x = -(0.12 + 0.06 * sin(u) * (1 - fall) + 0.62 * snap - 0.18 * strike + 0.2 * fall);
        }
      }
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(0.06 * sin(u - i * 0.6) * (1 - fall) - 0.04 * fall, 0.18 * sin(u - i * 0.8) * (1 - fall), 0);
      }
      for (const l of bipedLegs) {
        const ph = u + (l.side > 0 ? PI : 0);
        const step = walk ? sin(ph) * 0.55 : 0;
        const atkKick = l.side === -1 ? -0.78 * strike : 0.18 * strike;
        l.thigh.rotation.set(step + atkKick - 0.18 * load + 1.15 * fall, 0, l.side * 0.55 * fall);
        l.shin.rotation.set(walk ? Math.max(0, -cos(ph)) * 0.48 : 0.2 * load + 0.24 * strike - 0.5 * fall, 0, 0);
      }
    } else {
      // Quadrupeds: blink-dog, celestial-charger, dragonne
      const isUnicorn = id === "celestial-charger-7th-level-cleric";
      const bob = idle ? 0.02 * sin(u) : walk ? 0.036 * sin(2 * u) * (1 - flight) : 0;
      body.position.set(
        bx,
        bodyY + bob + flight * 0.48 - flap * 0.07 - 0.08 * load + (isUnicorn ? 0.06 * strike : 0.02 * strike) - 0.05 * flinch - fall * (bodyY - collapseY),
        0.38 * strike - 0.14 * load - 0.12 * flinch,
      );
      body.rotation.set(
        0.08 * flight + (isUnicorn ? -0.22 * load + 0.16 * strike : -0.16 * load + 0.12 * strike) - 0.14 * flinch + fall * 0.1,
        0,
        (walk && !flight ? 0.03 * sin(u) : 0) + flinch * 0.14 + fall * collapseRoll,
      );
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);

      if (neck) {
        neck.rotation.set(
          0.18 * flight + (isUnicorn ? -0.22 * load + 0.48 * strike : -0.18 * load + 0.24 * strike) + 0.05 * sin(u) * (1 - fall) + 0.78 * fall,
          0.06 * sin(u) * (1 - fall),
          0,
        );
      }
      if (head) head.rotation.set(-0.14 * flight + (isUnicorn ? 0.18 * strike : 0.12 * strike) - 0.14 * flinch + 0.28 * fall, 0, 0);
      if (jaw) jaw.rotation.x = 0.06 + snap * (isUnicorn ? 0.2 : 0.62) + flinch * 0.18;
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(-0.12 * flight + 0.08 * sin(u - i * 0.6) * (1 - fall) + 0.16 * fall, 0.16 * sin(u - i * 0.7) * (1 - fall), 0);
      }
      for (const w of wings) {
        w.arm.rotation.set(
          -0.08 * (1 - flight) * (1 - fall) + 0.08 * flight - 0.16 * fall,
          w.side * (0.46 * (1 - flight) + 0.14 * flight - 0.16 * load + 0.14 * strike - 0.12 * fall),
          w.side * ((0.26 * (1 - flight) + 0.05 * sin(u) * (1 - flight)) * (1 - fall) + (0.2 + 0.46 * flap) + 0.28 * load + 0.16 * strike - 0.4 * fall),
        );
        w.fan.rotation.set(
          0,
          w.side * (0.22 * (1 - flight) + 0.05 * flight),
          w.side * (-0.2 * (1 - flight) * (1 - fall) + 0.34 * flight * cos(u * 2 - 0.85) + 0.12 * strike - 0.12 * fall),
        );
      }

      body.updateMatrixWorld(true);
      for (const leg of quadLegs) {
        const a = V(leg.hip).applyMatrix4(body.matrix);
        const b = V(leg.footRest);
        const phase = u + (leg.side > 0 ? PI : 0) + (leg.rear ? PI : 0);
        if (walk) {
          b.y += flight * 0.42 + Math.max(0, sin(phase)) * 0.09 * (1 - flight);
          b.z -= flight * (leg.rear ? 0.26 : -0.12) + cos(phase) * 0.16 * (1 - flight);
        }
        if (!leg.rear && attack) {
          b.y += (isUnicorn ? 0.22 * load : 0.1 * load) + 0.12 * strike;
          b.z += 0.26 * strike - 0.08 * load;
        }
        b.x += leg.side * fall * 0.3;
        b.z += fall * (leg.rear ? -0.14 : 0.18);
        const m = a.clone().lerp(b, 0.5);
        m.z += (leg.rear ? -1 : 1) * (isUnicorn ? 0.07 : 0.09);
        m.x += leg.side * 0.05;
        linkLimb(leg.upper, a, m);
        linkLimb(leg.lower, m, b);
        leg.foot.position.copy(b);
        leg.foot.rotation.set(0.5 * flight, 0, fall * leg.side * 0.35);
      }
    }

    // Exact vertex-level ground contact clamp (keeps min.y flush at 0)
    root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const shiftY = -frameBox.min.y;
      for (const child of root.children) child.position.y += shiftY;
    }
  }

  pose("Idle", 0);
  const lengths: Record<string, number> = {
    Idle: 2.7,
    Walk: hasFlight ? 1.66 : family === "behir" || family === "darkmantle" ? 1.38 : 1.06,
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
