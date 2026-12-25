import * as T from "three";

export interface QuadLegRig {
  side: -1 | 1;
  rear: boolean;
  hip: [number, number, number];
  footRest: [number, number, number];
  upper: T.Group;
  lower: T.Group;
  ankle?: T.Group;
  foot: T.Group;
}

export interface RaptorArmRig {
  side: -1 | 1;
  arm: T.Group;
  forearm: T.Group;
}

export interface FlipperRig {
  side: -1 | 1;
  rear: boolean;
  node: T.Group;
}

export interface Lote02Rig {
  id: string;
  family: "feline" | "raptor" | "plesiosaur";
  root: T.Group;
  body: T.Group;
  neckSegments: T.Group[];
  head: T.Group;
  jaw: T.Group;
  tail: T.Group[];
  legs: QuadLegRig[];
  arms?: RaptorArmRig[];
  flippers?: FlipperRig[];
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

export function animateLote02(rig: Lote02Rig, impactCueMs: number): T.AnimationClip[] {
  const feline = rig.family === "feline";
  const bites = rig.id === "cheetah" || rig.id === "leopard";
  const mane = feline ? rig.neckSegments[0]?.getObjectByName("Mane") : undefined;
  const ears = feline ? ["EarL", "EarR"].map((name) => rig.head.getObjectByName(name)!) : [];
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
  const armBases = (rig.arms ?? []).map((a) => ({
    armRot: a.arm.rotation.clone(),
    foreRot: a.forearm.rotation.clone(),
  }));
  const flipperBases = (rig.flippers ?? []).map((f) => f.node.rotation.clone());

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

    if (rig.family === "feline") {
      if (idle) {
        by += sin(a) * 0.013;
        rx += sin(a) * 0.018;
      } else if (walk) {
        by += sin(a * 2) * 0.018;
        rx += sin(a * 2) * 0.024;
        ry += sin(a) * 0.049;
        rz += sin(a) * 0.042;
      } else if (attack) {
        by += -windup * 0.119 + rear * (bites ? 0.036 : 0.097);
        bz += -windup * 0.107 + strike * (bites ? 0.397 : 0.306);
        rx += windup * 0.128 + (bites ? strike * 0.069 : -rear * 0.136);
        ry += bites ? 0 : windup * 0.23 - strike * 0.23;
      } else if (hit) {
        by -= hitPulse * 0.073;
        bz -= hitPulse * 0.13;
        rx -= hitPulse * 0.153;
        rz += hitPulse * 0.157;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz = fall * rig.collapseRoll;
      }
      if (mane) mane.scale.x = 1 - 0.32 * fall;
      ears.forEach((ear, i) => {
        ear.rotation.x =
          -0.58 * strike -
          0.45 * hitPulse -
          0.68 * fall -
          (idle ? 0.38 * bell(t, 0.34 + i * 0.085, 0.06) : 0);
      });
    } else if (rig.family === "raptor") {
      if (idle) {
        by += sin(a) * 0.018;
        rx += sin(a) * 0.028;
      } else if (walk) {
        by += Math.abs(sin(a)) * 0.055 - 0.02;
        rx += 0.08 + sin(a * 2) * 0.05;
        rz += sin(a) * 0.05;
      } else if (attack) {
        // Coiled spring -> ferocious sickle-talon slash & snap lunge!
        by += -windup * 0.08 + rear * 0.12;
        bz += -windup * 0.1 + strike * 0.18;
        rx += -windup * 0.15 - rear * 0.22 + strike * 0.18;
        ry += -windup * 0.14 + strike * 0.18;
      } else if (hit) {
        by -= hitPulse * 0.05;
        bz -= hitPulse * 0.09;
        rx -= hitPulse * 0.22;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rx += fall * 0.24;
        rz += fall * rig.collapseRoll;
      }
    } else {
      // Elasmosaurus (aquatic gliding / amphibious swim posture)
      if (idle) {
        by += sin(a) * 0.02;
        rx += sin(a) * 0.02;
        rz += cos(a) * 0.025;
      } else if (walk) {
        by += sin(a * 2) * 0.035;
        rx += sin(a * 2) * 0.04;
        rz += sin(a) * 0.055;
      } else if (attack) {
        by += -windup * 0.03 + strike * 0.05;
        bz += -windup * 0.08 + strike * 0.16;
        rx += -windup * 0.08 + strike * 0.1;
      } else if (hit) {
        bz -= hitPulse * 0.09;
        rx -= hitPulse * 0.14;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall);
        rz += fall * rig.collapseRoll;
        rig.body.scale.set(1 + fall * 0.08, 1 - fall * 0.25, 1);
      }
    }

    rig.body.position.set(bx, by, bz);
    rig.body.rotation.set(rx, ry, rz);

    // Neck segments
    rig.neckSegments.forEach((seg, idx) => {
      const base = neckBases[idx]!;
      seg.position.copy(base.pos);
      if (rig.family === "plesiosaur") {
        const phase = a - idx * 0.65;
        let drx = 0;
        let dry = 0;
        let drz = 0;
        if (idle) {
          drx = sin(phase) * 0.045;
          dry = cos(phase) * 0.07;
        } else if (walk) {
          drx = sin(phase * 2) * 0.055;
          dry = sin(phase) * 0.11;
        } else if (attack) {
          // Coil neck back on windup, then extend cleanly forward with exact peak at t = 0.5!
          drx = windup * (idx < 2 ? -0.32 : 0.22) + strike * (idx === 0 ? 0.26 : idx === 1 ? 0.14 : -0.14);
          dry = -windup * 0.08;
        } else if (hit) {
          drx = -hitPulse * 0.18;
          dry = hitPulse * 0.16;
        } else if (death) {
          // Collapse long neck flat down onto the arena floor!
          drx = fall * (idx === 0 ? 0.56 : idx === 1 ? 0.42 : 0.14);
          dry = fall * (idx % 2 === 0 ? 0.26 : -0.18);
          drz = fall * 0.12;
        }
        seg.rotation.set(base.rot.x + drx, base.rot.y + dry, base.rot.z + drz);
      } else {
        // Single or 2-segment neck for feline & raptor
        let drx = 0;
        let dry = 0;
        if (idle) {
          drx = sin(a - idx * 0.5) * 0.04;
          dry = sin(a * 0.5) * 0.055;
        } else if (walk) {
          drx = sin(a * 2 - idx * 0.5) * 0.075;
          dry = sin(a) * 0.06;
        } else if (attack) {
          drx = feline ? -windup * 0.097 + strike * (bites ? 0.34 : 0.143) : -windup * 0.22 + strike * 0.32;
          dry = feline ? (bites ? 0 : 0.216) * strike : strike * 0.08;
        } else if (hit) {
          drx = -hitPulse * 0.26;
          dry = hitPulse * 0.18;
        } else if (death) {
          drx = fall * (rig.family === "raptor" ? 0.44 : 0.32);
          dry = fall * 0.14;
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
      hry = sin(a * 0.5) * 0.05;
      jrx = (0.5 + 0.5 * sin(a)) * 0.05;
    } else if (walk) {
      hrx = -sin(a * 2) * 0.05;
      jrx = 0.06;
    } else if (attack) {
      hrx = -windup * 0.14 + strike * 0.16;
      jrx = windup * 0.22 + strike * 0.56;
    } else if (hit) {
      hrx = -hitPulse * 0.2;
      jrx = hitPulse * 0.38;
    } else if (death) {
      hrx = fall * 0.22;
      jrx = fall * 0.26;
    }
    if (feline && attack) {
      hrx = bites ? -0.205 * strike : -0.11 * rear;
      jrx = bites ? 0.72 * bell(t, 0.378, 0.122) : 0.58 * rear;
    }
    rig.head.rotation.set(headBase.rot.x + hrx, headBase.rot.y + hry, headBase.rot.z);
    rig.jaw.rotation.set(jawBase.rot.x + jrx, jawBase.rot.y, jawBase.rot.z);

    // Tail segments
    rig.tail.forEach((seg, idx) => {
      const base = tailBases[idx]!;
      seg.position.copy(base.pos);
      const sway = idle
        ? sin(a - idx * 0.7) * (0.09 + idx * 0.05)
        : walk
          ? sin(a * 2 - idx * 0.7) * (0.14 + idx * 0.05)
          : attack
            ? strike * 0.15
            : 0;
      const droop = death ? -fall * 0.22 : 0;
      if (feline) {
        const wave = idle || walk ? sin(a - idx * 0.61) * (0.059 + idx * 0.017) : 0;
        seg.rotation.set(base.rot.x + 0.068 * strike, (base.rot.y + wave) * (1 - fall) - 0.012 * fall, 0);
        return;
      }
      seg.rotation.set(base.rot.x + droop, base.rot.y + sway, base.rot.z + sway * 0.3);
    });

    // Raptor slashing arms
    (rig.arms ?? []).forEach((armRig, idx) => {
      const base = armBases[idx]!;
      let arx = 0;
      let frx = 0;
      if (idle) {
        arx = sin(a + idx) * 0.06;
      } else if (walk) {
        arx = sin(a + idx * PI) * 0.14;
      } else if (attack) {
        arx = -windup * 0.55 + strike * 0.75;
        frx = -windup * 0.35 + strike * 0.45;
      } else if (hit) {
        arx = -hitPulse * 0.4;
      } else if (death) {
        arx = fall * 0.6;
      }
      armRig.arm.rotation.set(base.armRot.x + arx, base.armRot.y, base.armRot.z);
      armRig.forearm.rotation.set(base.foreRot.x + frx, base.foreRot.y, base.foreRot.z);
    });

    // Plesiosaur 4 flippers (rhythmic underwater figure-8 wing-strokes!)
    (rig.flippers ?? []).forEach((fl, idx) => {
      const base = flipperBases[idx]!;
      const phase = a + (fl.rear ? PI * 0.75 : 0);
      let drx = 0;
      let dry = 0;
      let drz = 0;
      if (idle) {
        drz = fl.side * sin(phase) * 0.06;
        dry = fl.side * cos(phase) * 0.06;
      } else if (walk) {
        // Powerful aquatic swim stroke
        drz = fl.side * sin(phase) * 0.13;
        dry = fl.side * cos(phase) * 0.24;
        drx = sin(phase) * 0.12;
      } else if (attack) {
        // Back-paddle to launch neck forward
        dry = fl.side * (windup * 0.24 - strike * 0.3);
        drz = fl.side * strike * 0.12;
      } else if (hit) {
        drz = fl.side * hitPulse * 0.16;
      } else if (death) {
        drz = -fl.side * fall * 0.1;
        dry = -fl.side * fall * 0.22;
      }
      fl.node.rotation.set(base.x + drx, base.y + dry, base.z + drz);
    });

    rig.root.updateMatrixWorld(true);

    // 2-bone IK legs (Felines: 4 legs; Raptors: 2 powerful hind legs!)
    for (const leg of rig.legs) {
      const hipWorld = new T.Vector3(...leg.hip).applyMatrix4(rig.body.matrix);
      const footTarget = new T.Vector3(...leg.footRest);

      if (rig.family === "feline") {
        // A rolling diagonal stride with independent wrists and hocks.
        const phase = a + (leg.rear ? PI + 0.35 : 0) + (leg.side > 0 ? 0 : PI);
        const lift = walk ? Math.max(0, sin(phase)) : 0;
        const swipe = !leg.rear && leg.side === 1 && !bites;
        if (walk) {
          footTarget.z -= cos(phase) * rig.bodyY * 0.36;
          footTarget.y += lift * 0.144;
        } else if (attack) {
          if (swipe) {
            footTarget.y += 0.31 * rear + 0.174 * windup + 0.21 * strike;
            footTarget.x += 0.283 * windup - 0.142 * strike;
            footTarget.z += 0.795 * strike - 0.093 * windup;
          } else if (!leg.rear) {
            footTarget.z += 0.291 * strike;
            footTarget.y += 0.146 * rear;
          } else footTarget.z += 0.084 * strike;
        } else if (death) {
          footTarget.x += fall * (rig.bodyY * 0.69);
          footTarget.y += fall * (leg.side === 1 ? 0.208 : 0.017);
          footTarget.z += fall * (leg.rear ? -0.178 : 0.157);
        }
        const joint = footTarget
          .clone()
          .add(new T.Vector3(0, leg.rear ? 0.206 : 0.145, leg.rear ? -0.084 : -0.017));
        const mid = hipWorld.clone().lerp(joint, 0.505);
        mid.z += (leg.rear ? 1 : -1) * (0.092 + 0.057 * lift + 0.067 * windup);
        mid.x += leg.side * 0.033;
        orientLink(leg.upper, hipWorld, mid);
        orientLink(leg.lower, mid, joint);
        const heel = footTarget.clone().add(new T.Vector3(0, 0.063, 0));
        orientLink(leg.ankle!, joint, heel);
        leg.foot.position.copy(footTarget);
        leg.foot.rotation.set(-0.33 * lift - (swipe ? 0.415 * strike : 0), 0, swipe ? -0.47 * strike : 0);
      } else if (rig.family === "raptor") {
        // Bipedal theropod legs: left anchors while right lashes forward with deadly sickle-talon during Attack!
        const isStrikeLeg = leg.side < 0; // Right talon carries Contact
        if (walk) {
          const phase = a + (leg.side > 0 ? 0 : PI);
          footTarget.z += -cos(phase) * 0.32;
          footTarget.y += Math.max(0, sin(phase)) * 0.18;
        } else if (attack) {
          if (isStrikeLeg) {
            footTarget.y += windup * 0.22 + strike * 0.38;
            footTarget.z += -windup * 0.22 + strike * 0.68;
          } else {
            // Stance leg firmly planted
            footTarget.z -= rear * 0.05;
          }
        } else if (hit) {
          footTarget.z -= hitPulse * 0.04;
        } else if (death) {
          const dir = Math.sign(rig.collapseRoll) || 1;
          footTarget.x += dir * fall * 0.36 + leg.side * fall * 0.14;
          footTarget.y += fall * (leg.side * dir < 0 ? 0.16 : 0.02);
          footTarget.z += fall * 0.16;
        }

        // Theropod digitigrade reverse-ankle bend (mid joint angles backward -Z like real raptor!)
        const mid = hipWorld.clone().lerp(footTarget, 0.52);
        const dist = hipWorld.distanceTo(footTarget);
        const restDist = new T.Vector3(...leg.hip)
          .add(new T.Vector3(0, rig.bodyY, 0))
          .distanceTo(new T.Vector3(...leg.footRest));
        const maxSpan = restDist * 1.08;
        const flex = Math.max(0.02, Math.sqrt(Math.max(0, maxSpan * maxSpan - dist * dist)) * 0.38);

        mid.z -= 0.12 + flex * 0.48 - (attack && isStrikeLeg ? strike * 0.22 : 0);
        mid.x += leg.side * 0.04;
        mid.y += 0.02;

        orientLink(leg.upper, hipWorld, mid);
        orientLink(leg.lower, mid, footTarget);

        leg.foot.position.copy(footTarget);
        if (death) {
          leg.foot.rotation.set(fall * 0.4, 0, fall * rig.collapseRoll * 0.6);
        } else if (attack && isStrikeLeg) {
          // Extend sickle-claw forward for lethal raking slash!
          leg.foot.rotation.set(-windup * 0.35 + strike * 0.48, 0, 0);
        } else if (walk) {
          const phase = a + (leg.side > 0 ? 0 : PI);
          leg.foot.rotation.set(-Math.max(0, sin(phase)) * 0.35, 0, 0);
        } else {
          leg.foot.rotation.set(0, 0, 0);
        }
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
    Idle: rig.family === "plesiosaur" ? 3.0 : 2.6,
    Walk: rig.family === "raptor" ? 0.88 : rig.family === "plesiosaur" ? 1.56 : 1.0,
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
    const fps = rig.family === "plesiosaur" ? 24 : 15;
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
      const constant = values.every((v, idx) => Math.abs(v - values[idx % width]) < 1e-6);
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
