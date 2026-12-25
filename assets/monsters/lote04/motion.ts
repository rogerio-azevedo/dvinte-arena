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

export interface BatUnit {
  pivot: T.Group;
  wingL: T.Group;
  wingR: T.Group;
  basePos: T.Vector3;
  phase: number;
  orbitR: number;
}

export interface Lote04Rig {
  id: string;
  family: "snake" | "ape" | "whale" | "bats" | "ungulate" | "croc";
  root: T.Group;
  body: T.Group;
  neckSegments: T.Group[];
  head: T.Group;
  jaw: T.Group;
  tail: T.Group[];
  legs: LegRig[];
  fins?: { side: -1 | 1; node: T.Group }[];
  bats?: BatUnit[];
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

export function animateLote04(rig: Lote04Rig, impactCueMs: number): T.AnimationClip[] {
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

    if (rig.family === "snake") {
      if (idle) ry += sin(a) * 0.06;
      else if (walk) {
        ry += sin(a) * 0.16;
        bz += sin(a * 2) * 0.04;
      } else if (attack) bz += -windup * 0.08 + strike * 0.24;
      else if (hit) bz -= hitPulse * 0.06;
      else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rig.body.scale.set(1 + fall * 0.12, 1 - fall * 0.35, 1 + fall * 0.08);
      }
    } else if (rig.family === "ape") {
      if (idle) {
        by += sin(a) * 0.015;
        rx += sin(a) * 0.02;
      } else if (walk) {
        by += Math.abs(sin(a)) * 0.04 - 0.012;
        rx += sin(a * 2) * 0.04;
        rz += sin(a) * 0.06;
      } else if (attack) {
        // Great ape rears tall & slams right arm/claw forward!
        by += rear * 0.24 - windup * 0.04;
        bz += -windup * 0.08 + strike * 0.16;
        rx += -rear * 0.45 + strike * 0.2;
        ry += -windup * 0.26 + strike * 0.34;
      } else if (hit) {
        by -= hitPulse * 0.05;
        bz -= hitPulse * 0.08;
        rx += hitPulse * 0.16;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rx += fall * 0.18;
        rz += fall * rig.collapseRoll;
        rig.body.scale.set(1 + fall * 0.08, 1 - fall * 0.22, 1);
      }
    } else if (rig.family === "whale") {
      if (idle) {
        rx += sin(a) * 0.03;
        rz += cos(a) * 0.025;
      } else if (walk) {
        rx += sin(a) * 0.07;
        by += cos(a) * 0.03;
      } else if (attack) {
        bz += -windup * 0.16 + strike * 0.44;
        rx += -windup * 0.12 + strike * 0.12;
      } else if (hit) {
        bz -= hitPulse * 0.1;
        rz += hitPulse * 0.14;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz += fall * PI;
        rig.body.scale.set(1 + fall * 0.08, 1 - fall * 0.52, 1);
      }
    } else if (rig.family === "bats") {
      if (idle) {
        by += sin(a) * 0.02;
      } else if (walk) {
        by += sin(a * 2) * 0.04;
        rx += 0.12;
      } else if (attack) {
        bz += -windup * 0.14 + strike * 0.48;
        by += windup * 0.08 - strike * 0.06;
      } else if (hit) {
        bz -= hitPulse * 0.12;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, 0.08, fall);
        rig.body.scale.set(1 + fall * 0.24, 1 - fall * 0.62, 1 + fall * 0.2);
      }
    } else if (rig.family === "ungulate") {
      if (idle) {
        by += sin(a) * 0.012;
      } else if (walk) {
        by += Math.abs(sin(a)) * 0.034 - 0.012;
        rx += sin(a * 2) * 0.032;
        rz += sin(a) * 0.036;
      } else if (attack) {
        bz += -windup * 0.15 + strike * 0.42;
        rx += -windup * 0.08 + strike * 0.06;
      } else if (hit) {
        bz -= hitPulse * 0.08;
        rx -= hitPulse * 0.14;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz += fall * rig.collapseRoll;
        rig.body.scale.set(1 + fall * 0.06, 1 - fall * 0.24, 1);
      }
    } else {
      // Crocodile
      if (idle) ry += sin(a) * 0.03;
      else if (walk) {
        ry += sin(a) * 0.12;
        rz += cos(a) * 0.04;
      } else if (attack) {
        bz += -windup * 0.14 + strike * 0.44;
        ry += -windup * 0.08 + strike * 0.04;
      } else if (hit) {
        bz -= hitPulse * 0.08;
      } else if (death) {
        // Crocodile slumps flat onto belly/mud with splayed sprawling legs
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz += fall * 0.05;
        rig.body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);
      }
    }

    rig.body.position.set(bx, by, bz);
    rig.body.rotation.set(rx, ry, rz);

    // Animate bat swarm individual fluttering bats!
    if (rig.bats) {
      for (const b of rig.bats) {
        const bp = a * 2 + b.phase;
        const flap = death ? -0.15 : sin(bp * (walk || attack ? 2 : 1)) * 0.78;
        const ox = death ? b.basePos.x * (1 + fall * 0.35) : b.basePos.x + cos(a + b.phase) * b.orbitR;
        const oy = death ? 0.02 : b.basePos.y + sin(a * 2 + b.phase) * 0.06;
        const oz = death
          ? b.basePos.z * (1 + fall * 0.3)
          : b.basePos.z + sin(a + b.phase) * b.orbitR + (attack ? strike * 0.18 : 0);
        b.pivot.position.set(ox, oy, oz);
        b.pivot.rotation.set(
          death ? fall * 0.3 : attack ? 0.26 * strike : 0.08,
          death ? b.phase : sin(a + b.phase) * 0.3,
          death ? fall * 1.4 : 0,
        );
        b.wingL.rotation.set(0, 0, flap);
        b.wingR.rotation.set(0, 0, -flap);
      }
    }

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
          drx =
            windup * (idx === 0 ? -0.34 : 0.26) +
            strike * (idx === 0 ? 0.5 : idx === 1 ? 0.3 : -0.16);
          dry = -windup * 0.1;
        } else if (hit) {
          drx = -hitPulse * 0.22;
        } else if (death) {
          drx = fall * (idx === 0 ? 0.72 : idx === 1 ? 0.34 : 0.14);
          dry = fall * (idx % 2 === 0 ? 0.24 : -0.18);
        }
        seg.rotation.set(base.rot.x + drx, base.rot.y + dry, base.rot.z);
      } else {
        let drx = 0;
        let dry = 0;
        if (idle) {
          drx = sin(a) * 0.04;
          dry = sin(a * 0.5) * 0.05;
        } else if (walk) {
          drx = sin(a * 2) * 0.06;
        } else if (attack) {
          drx = -windup * 0.18 + strike * 0.2;
        } else if (hit) {
          drx = -hitPulse * 0.22;
        } else if (death) {
          drx = fall * (rig.family === "croc" ? 0.06 : 0.36);
        }
        seg.rotation.set(base.rot.x + drx, base.rot.y + dry, base.rot.z);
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
      hry = sin(a * 0.5) * 0.04;
      jrx = (0.5 + 0.5 * sin(a)) * 0.06;
    } else if (walk) {
      hrx = -sin(a * 2) * 0.04;
      jrx = 0.06;
    } else if (attack) {
      hrx = -windup * 0.12 + strike * 0.1;
      jrx = windup * 0.26 + strike * 0.58;
    } else if (hit) {
      hrx = -hitPulse * 0.18;
      jrx = hitPulse * 0.36;
    } else if (death) {
      hrx = fall * 0.2;
      jrx = fall * 0.28;
    }
    rig.head.rotation.set(headBase.rot.x + hrx, headBase.rot.y + hry, headBase.rot.z);
    rig.jaw.rotation.set(jawBase.rot.x + jrx, jawBase.rot.y, jawBase.rot.z);

    // Tail segments
    rig.tail.forEach((seg, idx) => {
      const base = tailBases[idx]!;
      seg.position.copy(base.pos);
      const phase = a - idx * 0.7;
      if (rig.family === "whale") {
        // Whales undulate vertically (dorso-ventral fluke strokes!)
        const drx = idle
          ? sin(phase) * (0.08 + idx * 0.04)
          : walk
            ? sin(phase) * (0.18 + idx * 0.07)
            : attack
              ? -windup * 0.2 + strike * 0.24
              : 0;
        seg.rotation.set(base.rot.x + drx, base.rot.y, base.rot.z);
      } else {
        const sway = idle
          ? sin(phase) * (0.08 + idx * 0.04)
          : walk
            ? sin(phase) * (0.2 + idx * 0.06)
            : attack
              ? strike * 0.14
              : 0;
        seg.rotation.set(base.rot.x, base.rot.y + sway, base.rot.z);
      }
    });

    // Whale pectoral flippers
    (rig.fins ?? []).forEach((f, idx) => {
      const base = finBases[idx]!;
      const wave = idle ? sin(a) * 0.06 : walk ? sin(a) * 0.14 : 0;
      f.node.rotation.set(base.x + wave * 0.4, base.y, base.z + f.side * wave);
    });

    rig.root.updateMatrixWorld(true);

    // Legs IK (Ape, Ungulate, Crocodile)
    for (const leg of rig.legs) {
      const hipWorld = new T.Vector3(...leg.hip).applyMatrix4(rig.body.matrix);
      const footTarget = new T.Vector3(...leg.footRest);

      if (walk) {
        const phase = a + (leg.rear ? PI : 0) + (leg.side > 0 ? 0 : PI);
        const stride = rig.family === "croc" ? 0.16 : 0.22;
        const lift = rig.family === "croc" ? 0.06 : 0.12;
        footTarget.z += -cos(phase) * stride;
        footTarget.y += Math.max(0, sin(phase)) * lift;
      } else if (attack) {
        if (rig.family === "ape") {
          if (!leg.rear) {
            const isStrike = leg.side < 0;
            if (isStrike) {
              footTarget.y += rear * 0.48 + windup * 0.2 - strike * 0.08;
              footTarget.z += -windup * 0.16 + strike * 0.64;
              footTarget.x += -windup * 0.2 + strike * 0.24;
            } else {
              footTarget.y += rear * 0.36;
              footTarget.z += rear * 0.14;
            }
          }
        } else if (rig.family === "ungulate" || rig.family === "croc") {
          if (!leg.rear) footTarget.z += strike * 0.22;
          else footTarget.z -= windup * 0.06;
        }
      } else if (death) {
        footTarget.x += leg.side * fall * (rig.family === "croc" ? 0.24 : 0.34);
        footTarget.z += fall * (leg.rear ? -0.16 : 0.18);
      }

      const mid = hipWorld.clone().lerp(footTarget, 0.5);
      const dist = hipWorld.distanceTo(footTarget);
      const restDist = new T.Vector3(...leg.hip)
        .add(new T.Vector3(0, rig.bodyY, 0))
        .distanceTo(new T.Vector3(...leg.footRest));
      const maxSpan = restDist * 1.08;
      const flex = Math.max(0.015, Math.sqrt(Math.max(0, maxSpan * maxSpan - dist * dist)) * 0.34);

      if (rig.family === "croc") {
        // Sprawling reptilian outward elbows/knees!
        mid.x += leg.side * (0.14 + flex * 0.35);
        mid.z += leg.rear ? -0.04 : 0.04;
        mid.y += 0.02;
      } else if (rig.family === "ape") {
        mid.z += leg.rear ? 0.06 + flex * 0.3 : -(0.06 + flex * 0.28);
        mid.x += leg.side * 0.08;
        mid.y += 0.02;
      } else {
        // Ungulate (bison, boar, camel)
        mid.z += leg.rear ? -(0.06 + flex * 0.38) : 0.015 + flex * 0.14;
        mid.x += leg.side * 0.025;
        mid.y += 0.01;
      }

      orientLink(leg.upper, hipWorld, mid);
      orientLink(leg.lower, mid, footTarget);
      leg.foot.position.copy(footTarget);
      if (death) {
        leg.foot.rotation.set(fall * 0.3, 0, fall * rig.collapseRoll * 0.45);
      } else if (attack && rig.family === "ape" && !leg.rear) {
        leg.foot.rotation.set(-rear * 0.65 - strike * 0.4, 0, 0);
      } else {
        leg.foot.rotation.set(0, 0, 0);
      }
    }

    // Clamp flush to y = 0 (skip for airborne bat-swarm during flight; clamp on Death so fallen bats hit floor!)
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
    Walk: rig.family === "bats" ? 0.84 : rig.family === "whale" ? 1.56 : 1.08,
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
    const fps = rig.family === "snake" || rig.family === "whale" || rig.family === "bats" ? 20 : 15;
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
