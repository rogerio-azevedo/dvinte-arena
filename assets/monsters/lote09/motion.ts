import * as T from "three";
import type { Lote09Rig } from "./build";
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

export function animateLote09(rig: Lote09Rig, impactCueMs: number): T.AnimationClip[] {
  const {
    id,
    family,
    root,
    body,
    neck,
    head,
    jaw,
    mantle,
    tail,
    wormSegs,
    quadLegs,
    arms,
    bipedLegs,
    wings,
    tentacles,
    wasps,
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

    if (family === "worm") {
      body.position.set(walk ? 0.1 * sin(u) : 0, bodyY - fall * (bodyY - collapseY), 0.32 * strike - 0.12 * load - 0.12 * flinch);
      body.rotation.set(0, walk ? 0.18 * cos(u) : 0, flinch * 0.14 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.42, 1);
      for (let i = 0; i < wormSegs.length; i++) {
        const s = wormSegs[i];
        // Rearing S-curve in Idle/Walk, dramatic coil-back -> forward strike lunge in Attack, flat sprawl in Death!
        const pitchBase = i === 0 ? 0.14 : i === 1 ? -0.06 : i === 2 ? 0.12 : 0.24;
        const pitch =
          pitchBase * (1 - fall) +
          (i < 2 ? -0.22 * load + 0.32 * strike : -0.14 * load + 0.18 * strike) +
          (i === 0 ? 1.25 * fall : 0.08 * fall) -
          0.1 * flinch;
        const yaw = (walk ? 0.16 : 0.08) * sin(u - i * 0.8) * (1 - fall);
        s.rotation.set(pitch, yaw, 0);
      }
      if (head) head.rotation.set(0.18 * (1 - fall) - 0.18 * load + 0.22 * strike - 0.16 * flinch, 0.1 * sin(u) * (1 - fall), 0);
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(0, (walk ? 0.28 : 0.1) * sin(u - i * 0.9) * (1 - fall), 0);
      }
    } else if (family === "brute") {
      const bob = idle ? 0.025 * sin(u) : walk ? 0.05 * Math.abs(sin(u)) : 0;
      body.position.set(bx, bodyY + bob - 0.08 * load + 0.04 * strike - 0.05 * flinch - fall * (bodyY - collapseY), 0.36 * strike - 0.12 * load - 0.12 * flinch);
      body.rotation.set(-0.18 * load + 0.28 * strike - 0.18 * flinch + 1.46 * fall, 0, flinch * 0.14 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.1, 1 - fall * 0.44, 1 - fall * 0.36);
      if (head) head.rotation.set(-0.15 * load + 0.14 * strike - 0.14 * flinch - 0.35 * fall, 0.08 * sin(u) * (1 - fall), 0);
      if (jaw) jaw.rotation.x = 0.08 + snap * 0.56 + flinch * 0.18;
      for (const a of arms) {
        const ph = u + (a.side > 0 ? PI : 0) + a.tier * 0.9;
        const swing = walk ? 0.42 * sin(ph) : 0.06 * sin(ph);
        // Dramatic multi-arm claw slash forward at Attack peak!
        const atkPitch = -0.95 * load - 1.35 * strike * (a.tier === 0 ? 1 : 0.82);
        a.upper.rotation.set(swing + atkPitch - 0.35 * fall, 0, a.side * (0.14 + 0.25 * load - 0.22 * strike + 0.48 * fall));
        a.lower.rotation.set(-0.32 - 0.45 * load + 0.18 * strike + 0.25 * fall, 0, 0);
      }
      for (const l of bipedLegs) {
        const ph = u + (l.side > 0 ? PI : 0);
        l.thigh.rotation.set((walk ? 0.48 * sin(ph) : 0) - 0.15 * strike - 0.85 * fall, 0, l.side * 0.22 * fall);
        l.shin.rotation.set((walk ? Math.max(0, -cos(ph)) * 0.45 : 0) + 0.2 * load + 0.3 * fall, 0, 0);
      }
    } else if (family === "wasps") {
      body.position.set(0, 0, 0.26 * strike - 0.08 * load - 0.06 * flinch);
      for (const w of wasps) {
        const ph = u * 2 + w.phase;
        const dive = w.isFront ? strike * 0.18 : strike * 0.09;
        w.group.position.set(
          w.baseX * (1 + fall * 0.32) + 0.025 * sin(ph) * (1 - fall),
          w.baseY * (1 - fall) + 0.03 * fall + 0.028 * cos(ph) * (1 - fall),
          w.baseZ * (1 + fall * 0.24) + dive - 0.05 * load,
        );
        w.group.rotation.set(0.28 * strike - 0.18 * load, 0.16 * sin(ph) * (1 - fall), fall * (w.baseX >= 0 ? 0.85 : -0.85));
        const buzz = 0.72 * sin(ph * 4) * (1 - fall);
        w.wingL.rotation.set(0, 0, buzz);
        w.wingR.rotation.set(0, 0, -buzz);
      }
    } else if (family === "kraken") {
      const bob = idle ? 0.03 * sin(u) : walk ? 0.06 * sin(u) : 0;
      body.position.set(walk ? 0.04 * sin(u) : 0, bodyY + bob + 0.06 * load + 0.06 * strike - 0.05 * flinch - fall * (bodyY - collapseY), 0.28 * strike - 0.12 * load - 0.1 * flinch);
      body.rotation.set(0.1 * strike - 0.14 * load - 0.15 * flinch, idle ? 0.05 * sin(u) : 0, flinch * 0.12 + fall * collapseRoll);
      body.scale.set(1 + fall * 0.22, 1 - fall * 0.62, 1 + fall * 0.22);
      if (mantle) {
        mantle.rotation.set(-0.08 + 0.08 * sin(u) * (1 - fall) - 0.18 * load + 0.14 * strike - 0.18 * fall, 0, 0);
        mantle.scale.set(1 + 0.14 * fall, 1 - 0.36 * fall, 1 + 0.1 * fall);
      }
      for (let i = 0; i < tentacles.length; i++) {
        const tent = tentacles[i];
        const ph = u + i * 0.75;
        const atk = tent.isHunter ? strike : 0;
        const prep = tent.isHunter ? load : 0;
        for (let s = 0; s < tent.segs.length; s++) {
          const seg = tent.segs[s];
          if (s === 0) {
            seg.rotation.set((0.28 - 0.14 * sin(ph)) * (1 - fall) - 0.5 * prep - 0.28 * atk + 0.12 * fall, tent.angle * (1 - atk * 0.82) + 0.12 * sin(ph) * (1 - fall), 0);
          } else {
            seg.rotation.set((s === 1 ? -0.34 : -0.22) * (1 - fall) * (1 - atk * 0.9) + 0.2 * sin(ph - s * 0.8) * (1 - fall) + 0.4 * prep, 0.18 * cos(ph - s * 0.7) * (1 - fall) * (1 - atk * 0.78), 0);
          }
        }
      }
    } else {
      // Quadrupeds: gorgon, gray-glutton, hippogriff, hoary-steed, krenshar
      const isGore = id === "gorgon";
      const isHoary = id === "hoary-steed";
      const bob = idle ? 0.02 * sin(u) : walk ? 0.036 * sin(2 * u) * (1 - flight) : 0;
      body.position.set(
        bx,
        bodyY + bob + flight * 0.5 - flap * 0.075 - 0.08 * load + 0.04 * strike - 0.05 * flinch - fall * (bodyY - collapseY),
        0.4 * strike - 0.14 * load - 0.12 * flinch,
      );
      body.rotation.set(
        0.08 * flight + (isGore ? 0.22 * load - 0.14 * strike : isHoary ? -0.24 * load + 0.1 * strike : -0.14 * load + 0.1 * strike) - 0.14 * flinch + fall * 0.1,
        0,
        (walk && !flight ? 0.03 * sin(u) : 0) + flinch * 0.14 + fall * collapseRoll,
      );
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.58, 1);

      if (neck) {
        neck.rotation.set(
          0.18 * flight + (isGore ? 0.42 * load - 0.36 * strike : -0.18 * load + 0.24 * strike) + 0.04 * sin(u) * (1 - fall) + 0.76 * fall,
          0.06 * sin(u) * (1 - fall),
          0,
        );
      }
      if (head) head.rotation.set(-0.14 * flight + (isGore ? 0.3 * load - 0.32 * strike : 0.14 * strike) - 0.14 * flinch + 0.26 * fall, 0, 0);
      if (jaw) jaw.rotation.x = 0.06 + snap * (isGore || isHoary ? 0.22 : 0.62) + flinch * 0.18;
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
          b.y += (isHoary ? 0.32 * load + 0.26 * strike : 0.14 * load + 0.16 * strike);
          b.z += (isHoary ? 0.42 * strike : 0.28 * strike) - 0.08 * load;
        }
        b.x += leg.side * fall * 0.3;
        b.z += fall * (leg.rear ? -0.14 : 0.18);
        const m = a.clone().lerp(b, 0.5);
        m.z += (leg.rear ? -1 : 1) * 0.08;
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
    Walk: hasFlight ? 1.66 : family === "kraken" || family === "worm" ? 1.44 : 1.06,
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
