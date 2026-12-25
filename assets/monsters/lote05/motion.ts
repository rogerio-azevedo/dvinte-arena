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

export interface Lote05Rig {
  id: string;
  family: "ape" | "mustelid" | "boar" | "canid" | "elephant" | "lizard" | "manta";
  root: T.Group;
  body: T.Group;
  neckSegments: T.Group[];
  head: T.Group;
  jaw: T.Group;
  trunk?: T.Group[];
  ears?: T.Group[];
  tail: T.Group[];
  legs: LegRig[];
  wings?: { side: -1 | 1; inner: T.Group; outer: T.Group }[];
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

export function animateLote05(rig: Lote05Rig, impactCueMs: number): T.AnimationClip[] {
  const neckBases = rig.neckSegments.map((n) => ({ pos: n.position.clone(), rot: n.rotation.clone() }));
  const headBase = { pos: rig.head.position.clone(), rot: rig.head.rotation.clone() };
  const jawBase = { pos: rig.jaw.position.clone(), rot: rig.jaw.rotation.clone() };
  const trunkBases = (rig.trunk ?? []).map((n) => ({ pos: n.position.clone(), rot: n.rotation.clone() }));
  const earBases = (rig.ears ?? []).map((e) => e.rotation.clone());
  const tailBases = rig.tail.map((t) => ({ pos: t.position.clone(), rot: t.rotation.clone() }));
  const wingBases = (rig.wings ?? []).map((w) => ({
    inner: w.inner.rotation.clone(),
    outer: w.outer.rotation.clone(),
  }));

  function pose(clip: string, t: number) {
    const a = t * PI * 2;
    const idle = clip === "Idle";
    const walk = clip === "Walk";
    const attack = clip === "Attack";
    const hit = clip === "Hit";
    const death = clip === "Death";

    const windup = attack ? bell(t, 0.24, 0.24) : 0;
    const strike = attack ? bell(t, 0.5, 0.22) : 0;
    const rear = attack ? bell(t, 0.45, 0.42) : 0;
    const hitPulse = hit ? bell(t, 0.36, 0.36) : 0;
    const fall = death ? easeSmooth(Math.min(1, t * 1.18)) : 0;

    const bx = 0;
    let by = rig.bodyY;
    let bz = 0;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    rig.body.scale.set(1, 1, 1);

    if (rig.family === "ape") {
      if (idle) {
        by += sin(a) * 0.016;
        rx += sin(a) * 0.02;
      } else if (walk) {
        by += Math.abs(sin(a)) * 0.04 - 0.012;
        rx += sin(a * 2) * 0.04;
        rz += sin(a) * 0.06;
      } else if (attack) {
        by += rear * 0.26 - windup * 0.04;
        bz += -windup * 0.08 + strike * 0.18;
        rx += -rear * 0.46 + strike * 0.2;
        ry += -windup * 0.24 + strike * 0.34;
      } else if (hit) {
        by -= hitPulse * 0.05;
        bz -= hitPulse * 0.08;
        rx += hitPulse * 0.16;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rx += fall * 0.18;
        rz += fall * rig.collapseRoll;
        rig.body.scale.set(1 + fall * 0.08, 1 - fall * 0.24, 1);
      }
    } else if (rig.family === "manta") {
      if (idle) {
        by += sin(a) * 0.02;
        rx += cos(a) * 0.03;
      } else if (walk) {
        by += sin(a) * 0.035;
        rx += cos(a) * 0.06;
      } else if (attack) {
        bz += -windup * 0.18 + strike * 0.48;
        rx += -windup * 0.1 + strike * 0.08;
      } else if (hit) {
        bz -= hitPulse * 0.1;
        rx -= hitPulse * 0.14;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, 0.08, fall);
        rz += fall * PI;
        rig.body.scale.set(1 + fall * 0.06, 1 - fall * 0.45, 1);
      }
    } else if (rig.family === "lizard") {
      if (idle) ry += sin(a) * 0.04;
      else if (walk) {
        ry += sin(a) * 0.16;
        rz += cos(a) * 0.05;
      } else if (attack) {
        bz += -windup * 0.14 + strike * 0.42;
      } else if (hit) bz -= hitPulse * 0.08;
      else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz += fall * 0.06;
        rig.body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);
      }
    } else {
      // Quadruped mammals (mustelid, boar, canid, elephant)
      if (idle) {
        by += sin(a) * 0.012;
      } else if (walk) {
        by += Math.abs(sin(a)) * 0.034 - 0.012;
        rx += sin(a * 2) * 0.032;
        rz += sin(a) * 0.042;
      } else if (attack) {
        if (rig.family === "mustelid" && rig.id !== "dire-weasel") {
          // Clawing badger / wolverine rears & slashes forward!
          by += rear * 0.16 - windup * 0.04;
          bz += -windup * 0.1 + strike * 0.24;
          rx += -rear * 0.3 + strike * 0.14;
          ry += -windup * 0.18 + strike * 0.26;
        } else {
          // Bite/Gore forward charge lunge!
          bz += -windup * 0.16 + strike * 0.42;
          rx += -windup * 0.08 + strike * 0.08;
        }
      } else if (hit) {
        bz -= hitPulse * 0.08;
        rx -= hitPulse * 0.14;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz += fall * rig.collapseRoll;
        rig.body.scale.set(1 + fall * 0.08, 1 - fall * 0.34, 1);
      }
    }

    rig.body.position.set(bx, by, bz);
    rig.body.rotation.set(rx, ry, rz);

    // Manta Ray graceful undulating pectoral wings!
    (rig.wings ?? []).forEach((w, idx) => {
      const base = wingBases[idx]!;
      const amp = idle ? 0.12 : walk ? 0.24 : attack ? 0.18 : 0.05;
      const inWave = death ? -w.side * fall * 0.06 : w.side * sin(a) * amp;
      const outWave = death ? 0 : w.side * sin(a - 0.85) * amp * 1.25;
      w.inner.rotation.set(base.inner.x, base.inner.y, base.inner.z + inWave);
      w.outer.rotation.set(base.outer.x, base.outer.y, base.outer.z + outWave);
    });

    // Neck segments
    rig.neckSegments.forEach((seg, idx) => {
      const base = neckBases[idx]!;
      seg.position.copy(base.pos);
      let drx = 0;
      let dry = 0;
      if (idle) {
        drx = sin(a) * 0.04;
        dry = sin(a * 0.5) * 0.06;
      } else if (walk) {
        drx = sin(a * 2) * 0.06;
        dry = sin(a) * 0.06;
      } else if (attack) {
        drx = -windup * 0.18 + strike * 0.18;
      } else if (hit) {
        drx = -hitPulse * 0.22;
      } else if (death) {
        drx = fall * (rig.family === "lizard" ? 0.06 : 0.3);
      }
      seg.rotation.set(base.rot.x + drx, base.rot.y + dry, base.rot.z);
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
      jrx = (0.5 + 0.5 * sin(a)) * 0.06;
    } else if (walk) {
      hrx = -sin(a * 2) * 0.04;
      jrx = 0.06;
    } else if (attack) {
      hrx = -windup * 0.12 + strike * 0.08;
      jrx = windup * 0.24 + strike * 0.56;
    } else if (hit) {
      hrx = -hitPulse * 0.16;
      jrx = hitPulse * 0.36;
    } else if (death) {
      hrx = fall * 0.16;
      jrx = fall * 0.24;
    }
    rig.head.rotation.set(headBase.rot.x + hrx, headBase.rot.y + hry, headBase.rot.z);
    rig.jaw.rotation.set(jawBase.rot.x + jrx, jawBase.rot.y, jawBase.rot.z);

    // Elephant articulated trunk (sways smoothly, curls up trumpeting on windup & lashes forward!)
    (rig.trunk ?? []).forEach((seg, idx) => {
      const base = trunkBases[idx]!;
      seg.position.copy(base.pos);
      const phase = a - idx * 0.65;
      let drx = 0;
      let dry = 0;
      if (idle) {
        drx = sin(phase) * 0.08;
        dry = cos(phase) * 0.1;
      } else if (walk) {
        drx = sin(phase * 2) * 0.12;
        dry = sin(phase) * 0.12;
      } else if (attack) {
        // Trumpeting lift on windup, whipping out on gore strike!
        drx = -windup * (0.45 + idx * 0.12) + strike * (0.28 - idx * 0.08);
      } else if (hit) {
        drx = -hitPulse * 0.35;
      } else if (death) {
        drx = fall * (0.28 - idx * 0.08);
        dry = fall * 0.18;
      }
      seg.rotation.set(base.rot.x + drx, base.rot.y + dry, base.rot.z);
    });

    // Elephant fanning ears!
    (rig.ears ?? []).forEach((ear, idx) => {
      const base = earBases[idx]!;
      const side = idx === 0 ? -1 : 1;
      const fan = idle ? sin(a) * 0.1 : attack ? (windup + strike) * 0.42 : hit ? hitPulse * 0.35 : 0;
      ear.rotation.set(base.x, base.y + side * fan, base.z);
    });

    // Tail segments
    rig.tail.forEach((seg, idx) => {
      const base = tailBases[idx]!;
      seg.position.copy(base.pos);
      const phase = a - idx * 0.68;
      const sway = idle
        ? sin(phase) * (0.09 + idx * 0.04)
        : walk
          ? sin(phase) * (0.18 + idx * 0.06)
          : attack
            ? strike * 0.14
            : 0;
      seg.rotation.set(base.rot.x, base.rot.y + sway, base.rot.z);
    });

    rig.root.updateMatrixWorld(true);

    // Legs IK
    for (const leg of rig.legs) {
      const hipWorld = new T.Vector3(...leg.hip).applyMatrix4(rig.body.matrix);
      const footTarget = new T.Vector3(...leg.footRest);

      if (walk) {
        const phase = a + (leg.rear ? PI : 0) + (leg.side > 0 ? 0 : PI);
        const stride = rig.family === "lizard" ? 0.18 : 0.22;
        const lift = rig.family === "lizard" ? 0.07 : 0.12;
        footTarget.z += -cos(phase) * stride;
        footTarget.y += Math.max(0, sin(phase)) * lift;
      } else if (attack) {
        if (rig.family === "ape" || (rig.family === "mustelid" && rig.id !== "dire-weasel")) {
          if (!leg.rear) {
            const isStrike = leg.side < 0;
            if (isStrike) {
              const reachScale = rig.family === "ape" ? 1.0 : 0.72;
              footTarget.y += (rear * 0.44 + windup * 0.18 - strike * 0.06) * reachScale;
              footTarget.z += (-windup * 0.14 + strike * 0.62) * reachScale;
              footTarget.x += (-windup * 0.18 + strike * 0.22) * reachScale;
            } else {
              footTarget.y += rear * 0.24;
              footTarget.z += rear * 0.12;
            }
          }
        } else {
          if (!leg.rear) footTarget.z += strike * 0.2;
          else footTarget.z -= windup * 0.06;
        }
      } else if (death) {
        footTarget.x += leg.side * fall * (rig.family === "lizard" ? 0.24 : 0.34);
        footTarget.z += fall * (leg.rear ? -0.16 : 0.18);
      }

      const mid = hipWorld.clone().lerp(footTarget, 0.5);
      const dist = hipWorld.distanceTo(footTarget);
      const restDist = new T.Vector3(...leg.hip)
        .add(new T.Vector3(0, rig.bodyY, 0))
        .distanceTo(new T.Vector3(...leg.footRest));
      const maxSpan = restDist * 1.08;
      const flex = Math.max(0.015, Math.sqrt(Math.max(0, maxSpan * maxSpan - dist * dist)) * 0.34);

      if (rig.family === "lizard") {
        mid.x += leg.side * (0.14 + flex * 0.35);
        mid.z += leg.rear ? -0.04 : 0.04;
        mid.y += 0.02;
      } else if (rig.family === "ape") {
        mid.z += leg.rear ? 0.06 + flex * 0.3 : -(0.06 + flex * 0.28);
        mid.x += leg.side * 0.08;
        mid.y += 0.02;
      } else if (rig.family === "elephant") {
        mid.z += leg.rear ? 0.02 + flex * 0.14 : -(0.02 + flex * 0.14);
        mid.x += leg.side * 0.04;
      } else {
        mid.z += leg.rear ? -(0.05 + flex * 0.36) : -(0.02 + flex * 0.18);
        mid.x += leg.side * 0.03;
        mid.y += 0.01;
      }

      orientLink(leg.upper, hipWorld, mid);
      orientLink(leg.lower, mid, footTarget);
      leg.foot.position.copy(footTarget);
      if (death) {
        leg.foot.rotation.set(fall * 0.3, 0, fall * rig.collapseRoll * 0.45);
      } else if (attack && !leg.rear && (rig.family === "ape" || (rig.family === "mustelid" && rig.id !== "dire-weasel"))) {
        leg.foot.rotation.set(-rear * 0.6 - strike * 0.4, 0, 0);
      } else {
        leg.foot.rotation.set(0, 0, 0);
      }
    }

    // Clamp flush to y = 0 using exact vertex bounds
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
    Idle: 2.7,
    Walk: rig.family === "manta" ? 1.44 : 1.06,
    Attack: impactCueMs * 0.002,
    Hit: 0.52,
    Death: 1.4,
  };

  const nodes: T.Group[] = [];
  rig.root.traverse((n) => {
    if (n instanceof T.Group && n !== rig.root) nodes.push(n);
  });

  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const fps = rig.family === "manta" || rig.family === "elephant" ? 20 : 15;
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
