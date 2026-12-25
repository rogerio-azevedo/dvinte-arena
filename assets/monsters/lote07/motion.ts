import * as T from "three";
import type { SphinxRig } from "./build";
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

export function animateSphinx(rig: SphinxRig, impactCueMs: number): T.AnimationClip[] {
  const { id, root, body, neck, head, jaw, tail, wings, legs, bodyY, collapseY, collapseRoll } = rig;
  const royal = id === "androsphinx";
  const isGore = id === "criosphinx";
  const isBite = id === "hieracosphinx";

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

    // Embedded soaring wingbeat flight during Walk!
    const flight = walk ? smooth(t * 5) * smooth((1 - t) * 5) : 0;
    const flap = flight * cos(u * 2);
    const bob = idle ? 0.022 * sin(u) : 0;
    const bx = 0;

    body.position.set(
      bx,
      bodyY +
        bob +
        flight * 0.52 -
        flap * 0.075 -
        load * 0.08 +
        strike * 0.04 -
        flinch * 0.05 -
        fall * (bodyY - collapseY),
      0.38 * strike - 0.14 * load - 0.12 * flinch,
    );
    body.rotation.set(
      0.1 * flight + (isGore ? 0.2 * load - 0.12 * strike : -0.16 * load + 0.08 * strike) - 0.14 * flinch + fall * 0.1,
      0,
      flinch * 0.14 + fall * collapseRoll,
    );
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.58, 1);

    neck.rotation.set(
      0.22 * flight +
        (isGore ? 0.46 * load - 0.36 * strike : isBite ? -0.22 * load + 0.44 * strike : -0.14 * load + 0.16 * strike) +
        0.04 * sin(u) * (1 - fall) +
        fall * 0.92,
      0.06 * sin(u) * (1 - fall),
      0,
    );
    head.rotation.set(
      -0.16 * flight +
        (isGore ? 0.34 * load - 0.32 * strike : isBite ? -0.16 * load + 0.28 * strike : -0.1 * load + 0.1 * strike) -
        0.16 * flinch +
        fall * 0.35,
      0,
      0,
    );
    if (royal) {
      // Fold the neck to one side on landing, keeping the crown and face solid.
      body.scale.setScalar(1);
      body.rotation.z += 0.24 * fall;
      neck.rotation.set(neck.rotation.x - 0.17 * fall, neck.rotation.y + 0.59 * fall, 0.52 * fall);
      head.rotation.x -= 0.96 * fall;
      head.rotation.z = 0.69 * fall;
    }
    jaw.rotation.x = 0.05 + (isBite ? snap * 0.52 : snap * 0.26) + flinch * 0.18 + fall * 0.12;

    for (let i = 0; i < tail.length; i++) {
      tail[i].rotation.set(
        -0.14 * flight + 0.08 * sin(u - i * 0.6) * (1 - fall) + fall * 0.14,
        0.18 * sin(u - i * 0.7) * (1 - fall),
        0,
      );
    }

    // Majestic arched eagle wings swept gracefully BACKWARD (+Y for +X wing, -Y for -X wing)!
    for (const w of wings) {
      w.arm.rotation.set(
        -0.1 * (1 - flight) * (1 - fall) + 0.08 * flight - 0.18 * fall,
        w.side * (0.48 * (1 - flight) + 0.14 * flight - 0.18 * load + 0.14 * strike - 0.12 * fall),
        w.side * ((0.28 * (1 - flight) + 0.05 * sin(u) * (1 - flight)) * (1 - fall) + (0.2 + 0.48 * flap) + 0.28 * load + 0.16 * strike - 0.38 * fall),
      );
      if (royal) {
        w.arm.rotation.y += w.side * 0.65 * fall;
        w.arm.rotation.z += w.side * 0.19 * fall;
      }
      w.fan.rotation.set(
        0,
        w.side * (0.24 * (1 - flight) + 0.05 * flight),
        w.side * (-0.22 * (1 - flight) * (1 - fall) + 0.36 * flight * cos(u * 2 - 0.85) + 0.12 * strike - 0.12 * fall),
      );
    }

    body.updateMatrixWorld(true);
    for (const leg of legs) {
      const a = V(leg.hip).applyMatrix4(body.matrix);
      const b = V(leg.footRest);
      const phase = u + (leg.side > 0 ? PI : 0) + (leg.rear ? PI : 0);
      if (walk) {
        // Tuck leonine paws gracefully during flight
        b.y += flight * 0.44 + Math.max(0, sin(phase)) * 0.08 * (1 - flight);
        b.z -= flight * (leg.rear ? 0.28 : -0.12) + cos(phase) * 0.14 * (1 - flight);
      }
      if (!isGore && !isBite && !leg.rear && leg.side === -1 && attack) {
        // Gyno & Androsphinx dramatic front lion paw claw swipe!
        b.y += 0.26 * load + 0.28 * strike;
        b.z += -0.06 * load + 0.54 * strike;
        b.x += 0.14 * strike;
        if (royal) {
          // Sweep outside the pectoral before crossing the target.
          b.x -= 0.23 * load + 0.22 * strike;
          b.z += 0.39 * strike;
          b.y += 0.07 * load;
        }
      } else if (!leg.rear && attack) {
        b.z += 0.22 * strike - 0.06 * load;
      }
      b.x += leg.side * fall * 0.28;
      b.z += fall * (leg.rear ? -0.14 : 0.18);
      const m = a.clone().lerp(b, 0.5);
      m.z += (leg.rear ? -1 : 1) * 0.1;
      m.x += leg.side * 0.06;
      linkLimb(leg.upper, a, m);
      linkLimb(leg.lower, m, b);
      leg.foot.position.copy(b);
      leg.foot.rotation.set(
        0.55 * flight + (!isGore && !isBite && !leg.rear && leg.side === -1 ? -0.52 * strike : 0),
        0,
        fall * leg.side * 0.35,
      );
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
    Walk: 1.66,
    Attack: impactCueMs * 0.002,
    Hit: 0.52,
    Death: 1.42,
  };

  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [];
    const tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = royal && name === "Attack" ? 32 : Math.max(16, Math.ceil(duration * 16));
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
