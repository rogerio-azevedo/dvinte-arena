import * as T from "three";
import type { Lote06Rig } from "./build";
import { vec as V } from "../forja/sculpt";

const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function linkLimb(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  const len = Math.max(0.001, v.length());
  n.scale.set(1, len, 1);
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

export function animateLote06(rig: Lote06Rig, impactCueMs: number): T.AnimationClip[] {
  const {
    family,
    root,
    body,
    mantle,
    neckSegments,
    head,
    jaw,
    tail,
    legs,
    tentacles,
    fins,
    wings,
    raptorLegs,
    rats,
    bodyY,
    collapseY,
    collapseRoll,
  } = rig;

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
    const biteSnap = attack ? bell(0.14, 0.38, 0.54) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    if (family === "octopus") {
      const bob = idle ? 0.03 * sin(u) : walk ? 0.055 * sin(u) : 0;
      body.position.set(
        walk ? 0.03 * sin(u) : 0,
        bodyY + bob + 0.06 * load + 0.05 * strike - 0.04 * flinch - fall * (bodyY - collapseY),
        0.18 * strike - 0.08 * load - 0.08 * flinch,
      );
      body.rotation.set(
        0.12 * strike - 0.16 * load - 0.15 * flinch + fall * 0.16,
        idle ? 0.05 * sin(u) : 0,
        flinch * 0.14 + fall * collapseRoll,
      );
      body.scale.set(1 + fall * 0.22, 1 - fall * 0.62, 1 + fall * 0.22);
      if (mantle) {
        mantle.rotation.set(-0.08 + 0.08 * sin(u) * (1 - fall) - 0.2 * load + 0.14 * strike - 0.12 * fall, 0, 0);
        mantle.scale.set(1 + 0.05 * sin(u) * (1 - fall) + 0.15 * fall, 1 - 0.05 * sin(u) * (1 - fall) - 0.35 * fall, 1 + 0.04 * sin(u) * (1 - fall) + 0.1 * fall);
      }
      for (let i = 0; i < tentacles.length; i++) {
        const tent = tentacles[i];
        const ph = u + i * 0.85;
        const atk = tent.isAttackArm ? strike : 0;
        const prep = tent.isAttackArm ? load : 0;
        for (let s = 0; s < tent.segs.length; s++) {
          const seg = tent.segs[s];
          if (s === 0) {
            const yaw = tent.baseAngle * (1 - atk * 0.78) + 0.14 * sin(ph) * (1 - fall);
            const pitch =
              (0.28 - 0.14 * sin(ph)) * (1 - fall) -
              0.52 * prep -
              0.28 * atk +
              0.12 * fall;
            seg.rotation.set(pitch, yaw, 0);
          } else {
            const pitch =
              (s === 1 ? -0.34 : -0.22) * (1 - fall) * (1 - atk * 0.88) +
              0.22 * sin(ph - s * 0.8) * (1 - fall) +
              0.42 * prep;
            const yaw = 0.2 * cos(ph - s * 0.7) * (1 - fall) * (1 - atk * 0.75);
            seg.rotation.set(pitch, yaw, 0);
          }
        }
      }
    } else if (family === "squid") {
      const bob = idle ? 0.025 * sin(u) : walk ? 0.05 * sin(u) : 0;
      body.position.set(
        walk ? 0.04 * sin(u) : 0,
        bodyY + bob - 0.03 * flinch - fall * (bodyY - collapseY),
        0.26 * strike - 0.12 * load - 0.1 * flinch + (walk ? 0.06 * cos(u) : 0),
      );
      body.rotation.set(
        0.04 * sin(u) - 0.1 * load + 0.08 * strike - 0.16 * flinch,
        walk ? 0.06 * sin(u) : 0,
        flinch * 0.16 + fall * collapseRoll,
      );
      body.scale.set(1 + fall * 0.14, 1 - fall * 0.56, 1);
      if (mantle) {
        mantle.scale.set(1 + 0.04 * sin(u), 1 + 0.04 * sin(u), 1 - 0.03 * sin(u));
      }
      for (const f of fins) {
        f.group.rotation.set(0, 0, f.side * (0.28 * sin(u * 2) * (1 - fall) - 0.15 * fall));
      }
      for (let i = 0; i < tentacles.length; i++) {
        const tent = tentacles[i];
        const ph = u + i * 0.75;
        const atk = tent.isAttackArm ? strike : 0;
        const prep = tent.isAttackArm ? load : 0;
        for (let s = 0; s < tent.segs.length; s++) {
          const seg = tent.segs[s];
          if (s === 0) {
            const yaw = tent.baseAngle * (1 - atk * 0.82) + 0.1 * sin(ph) * (1 - fall);
            const pitch = (0.06 + 0.08 * cos(ph)) * (1 - fall) - 0.25 * prep - 0.06 * atk;
            seg.rotation.set(pitch, yaw, 0);
          } else {
            const curl = (tent.isLongClub ? 0.26 : 0.18) * (1 - atk * 0.92) * (1 - fall);
            seg.rotation.set(
              curl * sin(ph - s * 0.9) + 0.35 * prep,
              0.18 * cos(ph - s * 0.8) * (1 - atk * 0.85) * (1 - fall),
              0,
            );
          }
        }
      }
    } else if (family === "orca") {
      const swim = idle ? 0.03 * sin(u) : walk ? 0.07 * sin(u) : 0;
      body.position.set(
        walk ? 0.05 * sin(u) : 0,
        bodyY + swim + 0.06 * strike - 0.04 * flinch - fall * (bodyY - collapseY),
        0.34 * strike - 0.14 * load - 0.12 * flinch,
      );
      body.rotation.set(
        (walk ? 0.06 * cos(u) : 0.02 * sin(u)) - 0.14 * load + 0.12 * strike - 0.16 * flinch,
        walk ? 0.06 * sin(u) : 0,
        flinch * 0.18 + fall * collapseRoll,
      );
      body.scale.set(1 + fall * 0.1, 1 - fall * 0.52, 1);
      if (head) {
        head.rotation.set(-0.08 * load + 0.06 * strike - 0.12 * flinch, 0, 0);
      }
      if (jaw) {
        jaw.rotation.x = 0.08 + 0.04 * sin(u) + biteSnap * 0.68 - strike * 0.12 + flinch * 0.22 + fall * 0.25;
      }
      for (const f of fins) {
        f.group.rotation.set(
          0.08 * sin(u),
          f.side * (-0.12 + 0.14 * load),
          f.side * (-0.15 + 0.16 * cos(u) * (1 - fall) + fall * 0.4),
        );
      }
      for (let i = 0; i < tail.length; i++) {
        // Cetaceans swim with vertical fluke undulation!
        const amp = (walk ? 0.22 : 0.1) * (1 + i * 0.22) * (1 - fall);
        tail[i].rotation.set(amp * sin(u - i * 0.85) + 0.18 * load - 0.16 * strike, 0, 0);
      }
    } else if (family === "rats") {
      body.position.set(0, 0, 0.22 * strike - 0.06 * load - 0.05 * flinch);
      body.rotation.set(0, 0, 0);
      for (const r of rats) {
        const ph = u * (walk ? 2 : 1) + r.phase;
        const hop = (walk ? Math.abs(sin(ph)) * 0.045 : Math.max(0, sin(ph)) * 0.014) * (1 - fall);
        const atkJump = r.isFront ? strike * 0.16 : strike * 0.08;
        const atkHop = r.isFront ? strike * 0.065 : strike * 0.03;
        r.group.position.set(
          r.baseX * (1 + fall * 0.28) + (walk ? 0.015 * sin(ph) : 0),
          0.052 * (1 - fall * 0.45) + hop + atkHop,
          r.baseZ * (1 + fall * 0.2) + atkJump - load * 0.04,
        );
        r.group.rotation.set(
          -0.2 * load + (r.isFront ? 0.18 * strike : 0.08 * strike) - 0.18 * flinch,
          r.baseYaw + 0.18 * sin(ph) * (1 - fall),
          fall * (r.baseX >= 0 ? 0.52 : -0.52),
        );
        r.group.scale.set(1 + fall * 0.1, 1 - fall * 0.58, 1);
        r.tail.rotation.set(0, 0.35 * sin(ph * 1.3) * (1 - fall), 0);
      }
    } else if (family === "roc") {
      // Embedded soaring flight during Walk (like Wyvern/Chimera in feras.ts)!
      const flight = walk ? smooth(t * 5) * smooth((1 - t) * 5) : 0;
      const flap = flight * cos(u * 2);
      const bob = idle ? 0.03 * sin(u) : 0;

      body.position.set(
        0,
        bodyY +
          bob +
          flight * 0.72 -
          flap * 0.1 -
          load * 0.12 +
          strike * 0.16 -
          flinch * 0.06 -
          fall * (bodyY - collapseY),
        0.48 * strike - 0.18 * load - 0.16 * flinch,
      );
      body.rotation.set(
        0.22 * flight - 0.22 * load + 0.26 * strike - 0.18 * flinch + fall * 0.38,
        0,
        flinch * 0.16 + fall * collapseRoll,
      );
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.46, 1);

      if (neckSegments[0]) {
        neckSegments[0].rotation.set(
          0.18 * flight - 0.22 * load + 0.24 * strike - 0.18 * flinch + 0.32 * fall,
          0.06 * sin(u) * (1 - fall),
          0,
        );
      }
      if (head) {
        head.rotation.set(-0.14 * flight - 0.16 * load + 0.18 * strike - 0.18 * flinch + 0.25 * fall, 0, 0);
      }
      if (jaw) {
        jaw.rotation.x = 0.08 + biteSnap * 0.46 + flinch * 0.2 + fall * 0.15;
      }
      if (tail[0]) {
        tail[0].rotation.set(-0.18 * flight + 0.12 * sin(u) * (1 - fall) - 0.2 * load + 0.22 * fall, 0, 0);
      }
      for (const w of wings) {
        // Majestic lifted eagle wing silhouette in Idle, wide soaring flap in Walk, high dramatic flare in Attack!
        w.arm.rotation.set(
          0.16 * (1 - flight) + 0.12 * flight,
          w.side * (-0.28 * (1 - flight) - 0.1 * flight + 0.22 * load - 0.18 * strike + 0.24 * fall),
          w.side * (0.28 * (1 - flight) + 0.06 * sin(u) * (1 - flight) + (0.22 + 0.46 * flap) + 0.34 * load + 0.22 * strike - 0.38 * fall),
        );
        w.fan.rotation.set(
          0,
          w.side * (-0.18 * (1 - flight) - 0.04 * flight),
          w.side * (-0.16 * (1 - flight) + 0.34 * flight * cos(u * 2 - 0.85) + 0.12 * strike + 0.18 * fall),
        );
      }
      if (raptorLegs) {
        for (const l of raptorLegs) {
          // Tuck talons back during soaring flight; rake talons far forward at Attack peak!
          l.thigh.rotation.set(
            0.65 * flight - 0.22 * load - 1.05 * strike + 0.3 * fall,
            0,
            l.side * 0.12 * fall,
          );
          l.shin.rotation.set(0.32 * flight + 0.18 * load + 0.35 * strike, 0, 0);
          l.talon.rotation.set(0.28 * flight + 0.38 * strike, 0, 0);
        }
      }
    } else {
      // Quadrupeds: rhinoceros & wolverine
      const isRhino = family === "rhino";
      const bob = idle ? 0.018 * sin(u) : walk ? 0.035 * sin(2 * u) : 0;
      const bx = 0;

      body.position.set(
        bx,
        bodyY + bob - load * 0.07 - strike * 0.02 - flinch * 0.04 - fall * (bodyY - collapseY),
        (isRhino ? 0.42 : 0.26) * strike - 0.14 * load - 0.1 * flinch,
      );
      body.rotation.set(
        (isRhino ? 0.24 * load - 0.14 * strike : -0.14 * load + 0.08 * strike) - 0.12 * flinch + fall * 0.08,
        0,
        (walk ? 0.03 * sin(u) : 0) + flinch * 0.12 + fall * collapseRoll,
      );
      body.scale.set(1 + fall * 0.12, 1 - fall * 0.48, 1);

      if (neckSegments[0]) {
        neckSegments[0].rotation.set(
          (isRhino ? 0.36 * load - 0.34 * strike : -0.1 * load + 0.14 * strike) + 0.05 * sin(u) * (1 - fall) + fall * 0.18,
          0,
          0,
        );
      }
      if (head) {
        head.rotation.set(
          (isRhino ? 0.28 * load - 0.38 * strike : -0.14 * load + 0.12 * strike) - 0.14 * flinch + fall * 0.12,
          0,
          0,
        );
      }
      if (jaw) {
        jaw.rotation.x = 0.06 + biteSnap * (isRhino ? 0.26 : 0.54) + flinch * 0.18 + fall * 0.14;
      }
      for (let i = 0; i < tail.length; i++) {
        tail[i].rotation.set(
          -0.08 * sin(u) * (1 - fall) + fall * 0.18,
          0.14 * sin(u - i * 0.6) * (1 - fall),
          0,
        );
      }

      body.updateMatrixWorld(true);
      for (const leg of legs) {
        const a = V(leg.hip).applyMatrix4(body.matrix);
        const b = V(leg.footRest);
        const phase = u + (leg.side > 0 ? PI : 0) + (leg.rear ? PI : 0);
        if (walk) {
          b.y += Math.max(0, sin(phase)) * (isRhino ? 0.1 : 0.075);
          b.z -= cos(phase) * (isRhino ? 0.18 : 0.14);
        }
        // Wolverine slashes front-right paw forward; Rhino lunges forward solidly!
        if (!isRhino && !leg.rear && leg.side === -1 && attack) {
          b.y += 0.22 * load + 0.18 * strike;
          b.z += -0.08 * load + 0.38 * strike;
          b.x += 0.12 * strike;
        } else if (isRhino && !leg.rear && attack) {
          b.z += 0.22 * strike - 0.08 * load;
        }
        b.x += leg.side * fall * (isRhino ? 0.32 : 0.22);
        b.z += fall * (leg.rear ? -0.12 : 0.14);
        const m = a.clone().lerp(b, 0.5);
        m.z += (leg.rear ? -1 : 1) * (isRhino ? 0.06 : 0.08);
        m.x += leg.side * (isRhino ? 0.04 : 0.06);
        linkLimb(leg.upper, a, m);
        linkLimb(leg.lower, m, b);
        leg.foot.position.copy(b);
        leg.foot.rotation.set(!isRhino && !leg.rear && leg.side === -1 ? -0.45 * strike : 0, 0, fall * leg.side * 0.35);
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
    Walk: family === "roc" ? 1.68 : family === "orca" || family === "squid" || family === "octopus" ? 1.44 : 1.06,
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
    const frames = Math.max(16, Math.ceil(duration * 18));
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
