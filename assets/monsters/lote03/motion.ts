import * as T from "three";

export interface LegRig {
  side: -1 | 1;
  rear: boolean;
  hip: [number, number, number];
  footRest: [number, number, number];
  upper: T.Group;
  lower: T.Group;
  foot: T.Group;
}

export interface Lote03Rig {
  id: string;
  family: "trex" | "triceratops" | "shark" | "snake";
  root: T.Group;
  body: T.Group;
  neckSegments: T.Group[];
  head: T.Group;
  jaw: T.Group;
  tail: T.Group[];
  legs: LegRig[];
  fins?: { side: -1 | 1; node: T.Group }[];
  bodyY: number;
  collapseY: number;
  collapseRoll: number;
}

const { sin, cos, PI } = Math;
const Y_AXIS = new T.Vector3(0, 1, 0);

function orientLink(group: T.Group, a: T.Vector3, b: T.Vector3) {
  const dir = b.clone().sub(a);
  const len = Math.max(dir.length(), 1e-4);
  group.position.copy(a);
  group.scale.set(1, len, 1);
  group.quaternion.setFromUnitVectors(Y_AXIS, dir.divideScalar(len));
}

function easeSmooth(x: number) {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function bell(t: number, center: number, width: number) {
  const u = (t - center) / width;
  if (Math.abs(u) >= 1) return 0;
  return 0.5 * (1 + cos(PI * u));
}

export function animateLote03(rig: Lote03Rig, impactCueMs: number): T.AnimationClip[] {
  const neckBases = rig.neckSegments.map((n) => ({
    pos: n.position.clone(),
    rot: n.rotation.clone(),
  }));
  const headBase = { pos: rig.head.position.clone(), rot: rig.head.rotation.clone() };
  const jawBase = { pos: rig.jaw.position.clone(), rot: rig.jaw.rotation.clone() };
  const tailBases = rig.tail.map((t) => ({
    pos: t.position.clone(),
    rot: t.rotation.clone(),
  }));
  const finBases = (rig.fins ?? []).map((f) => f.node.rotation.clone());

  function pose(clip: string, t: number) {
    const a = t * PI * 2;
    const idle = clip === "Idle";
    const walk = clip === "Walk";
    const attack = clip === "Attack";
    const hit = clip === "Hit";
    const death = clip === "Death";

    const windup = attack ? bell(t, 0.24, 0.24) : 0;
    const strike = attack ? bell(t, 0.5, 0.22) : 0;
    const hitPulse = hit ? bell(t, 0.36, 0.36) : 0;
    const fall = death ? easeSmooth(Math.min(1, t * 1.18)) : 0;

    const bx = 0;
    let by = rig.bodyY;
    let bz = 0;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    rig.body.scale.set(1, 1, 1);

    if (rig.family === "trex") {
      if (idle) {
        by += sin(a) * 0.02;
        rx += sin(a) * 0.022;
      } else if (walk) {
        by += Math.abs(sin(a)) * 0.06 - 0.025;
        rx += 0.06 + sin(a * 2) * 0.05;
        rz += sin(a) * 0.055;
      } else if (attack) {
        // Massive predator lunges head-first & snaps jaws wide at t = 0.5!
        by += windup * 0.08 - strike * 0.06;
        bz += -windup * 0.14 + strike * 0.34;
        rx += -windup * 0.22 + strike * 0.34;
      } else if (hit) {
        bz -= hitPulse * 0.1;
        rx -= hitPulse * 0.18;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rx += fall * 0.22;
        rz += fall * rig.collapseRoll;
      }
    } else if (rig.family === "triceratops") {
      if (idle) {
        by += sin(a) * 0.014;
        rx += sin(a) * 0.015;
      } else if (walk) {
        by += Math.abs(sin(a)) * 0.032 - 0.012;
        rx += sin(a * 2) * 0.03;
        rz += sin(a) * 0.04;
      } else if (attack) {
        // Brace back on windup then explosive level horn-gore charge peaking at t = 0.5!
        bz += -windup * 0.16 + strike * 0.42;
        rx += -windup * 0.08 + strike * 0.06;
      } else if (hit) {
        bz -= hitPulse * 0.08;
        rx -= hitPulse * 0.12;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz += fall * rig.collapseRoll;
        rig.body.scale.set(1 + fall * 0.08, 1 - fall * 0.22, 1);
      }
    } else if (rig.family === "shark") {
      if (idle) {
        ry += sin(a) * 0.08;
        rz += cos(a) * 0.04;
      } else if (walk) {
        // Classic S-wave lateral shark swimming!
        ry += sin(a) * 0.16;
        rz += cos(a) * 0.07;
      } else if (attack) {
        bz += -windup * 0.14 + strike * 0.42;
        ry += -windup * 0.12 + strike * 0.04;
        rx += -windup * 0.08 + strike * 0.1;
      } else if (hit) {
        bz -= hitPulse * 0.1;
        rz += hitPulse * 0.22;
      } else if (death) {
        // Shark rolls belly-up and settles flat onto seabed/arena floor
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz += fall * PI;
        rig.body.scale.set(1 + fall * 0.08, 1 - fall * 0.5, 1);
      }
    } else {
      // Snake (coiled base rests on floor while upper body rises & strikes!)
      if (idle) {
        ry += sin(a) * 0.06;
      } else if (walk) {
        ry += sin(a) * 0.18;
        bz += sin(a * 2) * 0.04;
      } else if (attack) {
        bz += -windup * 0.08 + strike * 0.22;
      } else if (hit) {
        bz -= hitPulse * 0.06;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rig.body.scale.set(1 + fall * 0.14, 1 - fall * 0.35, 1 + fall * 0.1);
      }
    }

    rig.body.position.set(bx, by, bz);
    rig.body.rotation.set(rx, ry, rz);

    // Neck segments
    rig.neckSegments.forEach((seg, idx) => {
      const base = neckBases[idx]!;
      seg.position.copy(base.pos);
      if (rig.family === "snake") {
        const phase = a - idx * 0.6;
        let drx = 0;
        let dry = 0;
        if (idle) {
          drx = sin(phase) * 0.045;
          dry = cos(phase) * 0.09;
        } else if (walk) {
          drx = sin(phase * 2) * 0.06;
          dry = sin(phase) * 0.22;
        } else if (attack) {
          // Draw back into tight S-coil on windup, then launch straight forward at t = 0.5!
          drx =
            windup * (idx === 0 ? -0.36 : 0.28) +
            strike * (idx === 0 ? 0.52 : idx === 1 ? 0.32 : -0.18);
          dry = -windup * 0.1;
        } else if (hit) {
          drx = -hitPulse * 0.24;
          dry = hitPulse * 0.22;
        } else if (death) {
          // Uncoil & collapse flat onto the ground!
          drx = fall * (idx === 0 ? 0.72 : idx === 1 ? 0.36 : 0.14);
          dry = fall * (idx % 2 === 0 ? 0.25 : -0.2);
        }
        seg.rotation.set(base.rot.x + drx, base.rot.y + dry, base.rot.z);
      } else if (rig.family === "trex") {
        let drx = 0;
        let dry = 0;
        if (idle) {
          drx = sin(a) * 0.04;
          dry = sin(a * 0.5) * 0.06;
        } else if (walk) {
          drx = sin(a * 2) * 0.06;
          dry = sin(a) * 0.05;
        } else if (attack) {
          drx = -windup * 0.24 + strike * 0.32;
        } else if (hit) {
          drx = -hitPulse * 0.28;
          dry = hitPulse * 0.16;
        } else if (death) {
          drx = fall * 0.42;
        }
        seg.rotation.set(base.rot.x + drx, base.rot.y + dry, base.rot.z);
      } else if (rig.family === "triceratops") {
        let drx = 0;
        let dry = 0;
        if (idle) {
          drx = sin(a) * 0.03;
          dry = sin(a * 0.5) * 0.06;
        } else if (walk) {
          drx = sin(a * 2) * 0.05;
        } else if (attack) {
          // Pull head back/up on windup, then thrust horns level straight forward at t = 0.5!
          drx = -windup * 0.18 + strike * 0.12;
        } else if (hit) {
          drx = -hitPulse * 0.16;
          dry = hitPulse * 0.14;
        } else if (death) {
          drx = fall * 0.34;
        }
        seg.rotation.set(base.rot.x + drx, base.rot.y + dry, base.rot.z);
      } else {
        // Shark head/nose sway
        const dry = idle ? sin(a) * 0.05 : walk ? sin(a) * 0.1 : 0;
        seg.rotation.set(base.rot.x, base.rot.y + dry, base.rot.z);
      }
    });

    // Head & Jaw
    rig.head.position.copy(headBase.pos);
    rig.jaw.position.copy(jawBase.pos);
    let hrx = 0;
    let hry = 0;
    let jrx = 0;
    if (idle) {
      hrx = -sin(a) * 0.03;
      hry = sin(a * 0.5) * 0.05;
      jrx = (0.5 + 0.5 * sin(a)) * 0.08;
    } else if (walk) {
      hrx = -sin(a * 2) * 0.04;
      jrx = 0.08 + Math.abs(sin(a)) * 0.06;
    } else if (attack) {
      hrx = rig.family === "triceratops" ? -windup * 0.14 + strike * 0.08 : -windup * 0.12 + strike * 0.14;
      jrx = rig.family === "triceratops" ? strike * 0.2 : windup * 0.28 + strike * 0.68;
    } else if (hit) {
      hrx = -hitPulse * 0.18;
      jrx = hitPulse * 0.42;
    } else if (death) {
      hrx = fall * 0.2;
      jrx = fall * 0.32;
    }
    rig.head.rotation.set(headBase.rot.x + hrx, headBase.rot.y + hry, headBase.rot.z);
    rig.jaw.rotation.set(jawBase.rot.x + jrx, jawBase.rot.y, jawBase.rot.z);

    // Tail segments
    rig.tail.forEach((seg, idx) => {
      const base = tailBases[idx]!;
      seg.position.copy(base.pos);
      const isShark = rig.family === "shark";
      const phase = a - idx * 0.72;
      const sway = idle
        ? sin(phase) * (isShark ? 0.16 + idx * 0.06 : 0.07 + idx * 0.04)
        : walk
          ? sin(phase) * (isShark ? 0.32 + idx * 0.09 : 0.14 + idx * 0.05)
          : attack
            ? strike * (isShark ? 0.26 : 0.12)
            : 0;
      seg.rotation.set(base.rot.x - (death ? fall * 0.14 : 0), base.rot.y + sway, base.rot.z);
    });

    // Shark pectoral fins (splay flat when belly-up on Death)
    (rig.fins ?? []).forEach((f, idx) => {
      const base = finBases[idx]!;
      const wave = idle ? sin(a) * 0.06 : walk ? sin(a) * 0.14 : 0;
      const relaxZ = death ? f.side * fall * 0.22 : 0;
      f.node.rotation.set(base.x + wave * 0.5, base.y, base.z + f.side * wave + relaxZ);
    });

    rig.root.updateMatrixWorld(true);

    // Legs IK (T-Rex bipedal; Triceratops quadrupedal)
    for (const leg of rig.legs) {
      const hipWorld = new T.Vector3(...leg.hip).applyMatrix4(rig.body.matrix);
      const footTarget = new T.Vector3(...leg.footRest);

      if (rig.family === "trex") {
        if (walk) {
          const phase = a + (leg.side > 0 ? 0 : PI);
          footTarget.z += -cos(phase) * 0.34;
          footTarget.y += Math.max(0, sin(phase)) * 0.18;
        } else if (attack) {
          // Step right foot forward as massive jaws lunge!
          if (leg.side < 0) {
            footTarget.z += strike * 0.24;
            footTarget.y += bell(t, 0.36, 0.18) * 0.12;
          }
        } else if (death) {
          const dir = Math.sign(rig.collapseRoll) || 1;
          footTarget.x += dir * fall * 0.46 + leg.side * fall * 0.16;
          footTarget.y += fall * (leg.side * dir < 0 ? 0.18 : 0.02);
          footTarget.z += fall * 0.18;
        }

        const mid = hipWorld.clone().lerp(footTarget, 0.52);
        const dist = hipWorld.distanceTo(footTarget);
        const restDist = new T.Vector3(...leg.hip)
          .add(new T.Vector3(0, rig.bodyY, 0))
          .distanceTo(new T.Vector3(...leg.footRest));
        const maxSpan = restDist * 1.08;
        const flex = Math.max(0.02, Math.sqrt(Math.max(0, maxSpan * maxSpan - dist * dist)) * 0.36);

        mid.z -= 0.12 + flex * 0.45;
        mid.x += leg.side * 0.05;
        mid.y += 0.02;

        orientLink(leg.upper, hipWorld, mid);
        orientLink(leg.lower, mid, footTarget);
        leg.foot.position.copy(footTarget);
        leg.foot.rotation.set(death ? fall * 0.4 : 0, 0, death ? fall * rig.collapseRoll * 0.6 : 0);
      } else if (rig.family === "triceratops") {
        if (walk) {
          const phase = a + (leg.rear ? PI : 0) + (leg.side > 0 ? 0 : PI);
          footTarget.z += -cos(phase) * 0.22;
          footTarget.y += Math.max(0, sin(phase)) * 0.1;
        } else if (attack) {
          if (!leg.rear) {
            footTarget.z += strike * 0.18;
          } else {
            footTarget.z -= windup * 0.08;
          }
        } else if (death) {
          footTarget.x += leg.side * fall * 0.36;
          footTarget.z += fall * (leg.rear ? -0.18 : 0.18);
        }

        const mid = hipWorld.clone().lerp(footTarget, 0.5);
        const dist = hipWorld.distanceTo(footTarget);
        const restDist = new T.Vector3(...leg.hip)
          .add(new T.Vector3(0, rig.bodyY, 0))
          .distanceTo(new T.Vector3(...leg.footRest));
        const maxSpan = restDist * 1.06;
        const flex = Math.max(0.015, Math.sqrt(Math.max(0, maxSpan * maxSpan - dist * dist)) * 0.32);

        mid.z += leg.rear ? 0.04 + flex * 0.25 : -(0.04 + flex * 0.25);
        mid.x += leg.side * 0.08;
        mid.y += 0.015;

        orientLink(leg.upper, hipWorld, mid);
        orientLink(leg.lower, mid, footTarget);
        leg.foot.position.copy(footTarget);
        leg.foot.rotation.set(death ? fall * 0.35 : 0, 0, death ? fall * rig.collapseRoll * 0.5 : 0);
      }
    }

    // Flush exact grounding at y = 0 across every clip
    rig.root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(rig.root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const liftY = -frameBox.min.y;
      for (const child of rig.root.children) {
        child.position.y += liftY;
      }
    }
  }

  pose("Idle", 0);

  const lengths: Record<string, number> = {
    Idle: 2.8,
    Walk: rig.family === "shark" ? 1.12 : rig.family === "snake" ? 1.18 : 1.08,
    Attack: impactCueMs * 0.002,
    Hit: 0.52,
    Death: 1.42,
  };

  const nodes: T.Group[] = [];
  rig.root.traverse((n) => {
    if (n instanceof T.Group && n !== rig.root) nodes.push(n);
  });

  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const fps = rig.family === "snake" || rig.family === "shark" ? 20 : 15;
    const frames = Math.ceil(duration * fps) * 2;
    const times: number[] = [];
    const data = new Map<string, number[]>();

    for (let i = 0; i <= frames; i++) {
      times.push((duration * i) / frames);
      pose(name, i / frames);
      for (const n of nodes) {
        for (const prop of ["position", "quaternion", "scale"] as const) {
          const key = `${n.name}.${prop}`;
          let arr = data.get(key);
          if (!arr) {
            arr = [];
            data.set(key, arr);
          }
          arr.push(...n[prop].toArray());
        }
      }
    }

    pose("Idle", 0);

    const tracks: T.KeyframeTrack[] = [];
    for (const [key, values] of data) {
      const isQuat = key.endsWith(".quaternion");
      const width = isQuat ? 4 : 3;
      const constant = values.every(
        (v, idx) => Math.abs(v - values[idx % width]) < 1e-6,
      );
      if (constant) {
        const [nodeName, prop] = key.split(".");
        const base = rig.root
          .getObjectByName(nodeName)!
          [prop as "position" | "quaternion" | "scale"].toArray();
        if (base.every((v, idx) => Math.abs(v - values[idx]) < 1e-6)) continue;
        tracks.push(
          isQuat
            ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4))
            : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)),
        );
      } else {
        tracks.push(
          isQuat
            ? new T.QuaternionKeyframeTrack(key, times, values)
            : new T.VectorKeyframeTrack(key, times, values),
        );
      }
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }

  return clips;
}
