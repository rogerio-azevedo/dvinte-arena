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

export interface Lote01Rig {
  id: string;
  family: "equid" | "bear";
  warhorse?: boolean;
  root: T.Group;
  body: T.Group;
  neck: T.Group;
  head: T.Group;
  jaw: T.Group;
  ears: T.Group[];
  tail: T.Group[];
  legs: LegRig[];
  bodyY: number;
  kneeBend: number;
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

export function animateLote01(rig: Lote01Rig, impactCueMs: number): T.AnimationClip[] {
  const isEquid = rig.family === "equid";
  const isBear = rig.family === "bear";

  const neckBase = rig.neck.position.clone();
  const headBase = rig.head.position.clone();
  const jawBase = rig.jaw.position.clone();
  const earBases = rig.ears.map((e) => e.rotation.clone());
  const tailBases = rig.tail.map((t) => ({
    pos: t.position.clone(),
    rot: t.rotation.clone(),
  }));

  function pose(clip: string, t: number) {
    const a = t * PI * 2;
    const idle = clip === "Idle";
    const walk = clip === "Walk";
    const attack = clip === "Attack";
    const hit = clip === "Hit";
    const death = clip === "Death";

    // Normalized envelopes: all cyclic clips start/end at 0.
    const attackWindup = attack ? bell(t, 0.24, 0.24) : 0;
    const attackStrike = attack ? bell(t, 0.5, 0.22) : 0;
    const attackRear = attack ? bell(t, 0.44, 0.42) : 0;
    const hitPulse = hit ? bell(t, 0.36, 0.36) : 0;
    const fall = death ? easeSmooth(Math.min(1, t * 1.18)) : 0;
    const deathSettle = death ? bell(t, 0.86, 0.14) * 0.04 : 0;

    // Reset body baseline
    const bx = 0;
    let by = rig.bodyY;
    let bz = 0;
    let rx = 0;
    let ry = 0;
    let rz = 0;

    if (isEquid) {
      if (idle) {
        by += sin(a) * 0.012;
        rx += sin(a) * 0.014;
        rz += sin(a * 0.5) * 0.01;
      } else if (walk) {
        by += Math.abs(sin(a)) * 0.038 - 0.012;
        rx += sin(a * 2) * 0.036;
        rz += sin(a) * 0.035;
        bz += sin(a * 2) * 0.015;
      } else if (attack) {
        // Rearing hoof strike: hindquarters anchor low while chest lifts & thrusts forward
        by += attackRear * 0.16 - attackWindup * 0.04 + attackStrike * 0.06;
        bz += -attackWindup * 0.08 + attackStrike * 0.16;
        rx += -attackRear * 0.42 + attackStrike * 0.12;
        ry += attackWindup * 0.06 - attackStrike * 0.05;
      } else if (hit) {
        by -= hitPulse * 0.05;
        bz -= hitPulse * 0.08;
        rx += hitPulse * 0.16;
        rz += hitPulse * 0.08;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall) + deathSettle;
        bz -= fall * 0.06;
        rx += fall * 0.14;
        rz += fall * rig.collapseRoll;
      }
    } else {
      // Bear motion
      if (idle) {
        by += sin(a) * 0.014;
        rx += sin(a) * 0.018;
        rz += cos(a) * 0.015;
      } else if (walk) {
        // Heavy rolling ursine gait
        by += Math.abs(sin(a)) * 0.03 - 0.01;
        rx += sin(a * 2) * 0.035;
        rz += sin(a) * 0.065;
        ry += cos(a) * 0.045;
      } else if (attack) {
        // Iconic rearing bear claw swipe + roaring bite
        by += attackRear * 0.24 - attackWindup * 0.05;
        bz += -attackWindup * 0.07 + attackStrike * 0.15;
        rx += -attackRear * 0.52 + attackStrike * 0.18;
        ry += -attackWindup * 0.24 + attackStrike * 0.34;
        rz += attackWindup * 0.08 - attackStrike * 0.1;
      } else if (hit) {
        by -= hitPulse * 0.045;
        bz -= hitPulse * 0.075;
        rx += hitPulse * 0.18;
        ry -= hitPulse * 0.1;
      } else if (death) {
        by = T.MathUtils.lerp(rig.bodyY, rig.collapseY, fall) + deathSettle;
        bz += fall * 0.06;
        rx += fall * 0.14;
        rz += fall * rig.collapseRoll;
        // Squash chest slightly as heavy bear slumps flat onto ground
        rig.body.scale.set(1 + fall * 0.12, 1 - fall * 0.26, 1 + fall * 0.06);
      }
    }

    if (!death || isEquid) {
      rig.body.scale.set(1, 1, 1);
    }

    rig.body.position.set(bx, by, bz);
    rig.body.rotation.set(rx, ry, rz);

    // Neck & Head
    rig.neck.position.copy(neckBase);
    rig.head.position.copy(headBase);
    rig.jaw.position.copy(jawBase);

    if (isEquid) {
      let nrx = 0;
      let nry = 0;
      let hrx = 0;
      let hry = 0;
      let jrx = 0;
      if (idle) {
        nrx = sin(a + 0.4) * 0.045;
        nry = sin(a * 0.5) * 0.05;
        hrx = -sin(a + 0.4) * 0.035;
        hry = sin(a) * 0.04;
        jrx = (0.5 + 0.5 * sin(a * 2)) * 0.03;
      } else if (walk) {
        nrx = sin(a * 2 - 0.5) * 0.085;
        nry = sin(a) * 0.045;
        hrx = -sin(a * 2 - 0.5) * 0.055;
      } else if (attack) {
        nrx = -attackWindup * 0.22 + attackStrike * 0.34;
        hrx = -attackWindup * 0.12 + attackStrike * (rig.warhorse ? 0.28 : 0.16);
        jrx = attackStrike * (rig.warhorse ? 0.42 : 0.22);
      } else if (hit) {
        nrx = -hitPulse * 0.34;
        nry = hitPulse * 0.18;
        hrx = -hitPulse * 0.2;
        jrx = hitPulse * 0.24;
      } else if (death) {
        nrx = fall * 0.48;
        nry = -fall * 0.18;
        hrx = fall * 0.22;
        jrx = fall * 0.18;
      }
      rig.neck.rotation.set(nrx, nry, 0);
      rig.head.rotation.set(hrx, hry, 0);
      rig.jaw.rotation.set(jrx, 0, 0);
    } else {
      let nrx = 0;
      let nry = 0;
      let hrx = 0;
      let hry = 0;
      let jrx = 0;
      if (idle) {
        nrx = sin(a) * 0.04;
        nry = sin(a * 0.5) * 0.06;
        hrx = sin(a - 0.4) * 0.035;
        hry = sin(a) * 0.05;
        jrx = (0.5 + 0.5 * sin(a)) * 0.06;
      } else if (walk) {
        nrx = sin(a * 2) * 0.06;
        nry = -sin(a) * 0.08;
        hrx = cos(a * 2) * 0.04;
        jrx = 0.05 + 0.04 * Math.abs(sin(a));
      } else if (attack) {
        nrx = attackRear * 0.22 + attackStrike * 0.18;
        nry = attackStrike * 0.16;
        hrx = attackRear * 0.14 + attackStrike * 0.12;
        jrx = attackRear * 0.38 + attackStrike * 0.32;
      } else if (hit) {
        nrx = -hitPulse * 0.26;
        nry = hitPulse * 0.2;
        jrx = hitPulse * 0.36;
      } else if (death) {
        nrx = fall * 0.36;
        nry = fall * 0.16;
        hrx = fall * 0.18;
        jrx = fall * 0.24;
      }
      rig.neck.rotation.set(nrx, nry, 0);
      rig.head.rotation.set(hrx, hry, 0);
      rig.jaw.rotation.set(jrx, 0, 0);
    }

    // Ears subtle animation
    rig.ears.forEach((ear, idx) => {
      const base = earBases[idx];
      const twitch = idle ? bell(t, idx === 0 ? 0.35 : 0.72, 0.09) * 0.18 : 0;
      const pinBack = attack ? attackStrike * 0.35 : hit ? hitPulse * 0.4 : 0;
      ear.rotation.set(
        base.x - pinBack - twitch * 0.5,
        base.y,
        base.z + (idx === 0 ? -1 : 1) * twitch * 0.4,
      );
    });

    // Tail segments
    rig.tail.forEach((seg, idx) => {
      const base = tailBases[idx];
      seg.position.copy(base.pos);
      const wave = isEquid
        ? idle
          ? sin(a - idx * 0.7) * (0.08 + idx * 0.05)
          : walk
            ? sin(a * 2 - idx * 0.7) * (0.12 + idx * 0.06)
            : attack
              ? attackRear * 0.22
              : 0
        : idle
          ? sin(a) * 0.05
          : walk
            ? sin(a * 2) * 0.08
            : 0;
      const lift = isEquid
        ? (walk ? 0.14 : attack ? attackRear * 0.28 : 0) - fall * 0.2
        : 0;
      seg.rotation.set(base.rot.x + lift, base.rot.y + wave, base.rot.z + wave * 0.4);
    });

    // Ensure body world matrix is updated before computing leg IK in root space
    rig.root.updateMatrixWorld(true);

    // 4-leg 2-bone IK solver so feet stay grounded during Idle/Walk/Hind-rearing
    for (const leg of rig.legs) {
      const hipLocal = new T.Vector3(...leg.hip);
      const hipWorld = hipLocal.applyMatrix4(rig.body.matrix);

      const footTarget = new T.Vector3(...leg.footRest);

      if (walk) {
        // Diagonal quadruped gait (FL+BR paired, FR+BL paired)
        const phaseOffset =
          (leg.rear ? PI : 0) + (leg.side > 0 ? 0 : PI);
        const phase = a + phaseOffset;
        const strideZ = isEquid ? 0.26 : 0.2;
        const liftH = isEquid ? 0.17 : 0.11;
        footTarget.z += -cos(phase) * strideZ;
        footTarget.y += Math.max(0, sin(phase)) * liftH;
      } else if (attack) {
        if (isEquid) {
          if (!leg.rear) {
            // Forelegs rear high and lash forward! Right foreleg strikes farthest (Contact)
            const lead = leg.side < 0 ? 1.0 : 0.72; // side < 0 is Right (-X in +Z forward? Wait: in +Z forward, +X is Left, -X is Right!)
            footTarget.y += attackRear * 0.44 * lead + attackStrike * 0.18 * lead;
            footTarget.z += -attackWindup * 0.12 + attackStrike * 0.56 * lead;
            footTarget.x += leg.side * attackStrike * 0.04;
          } else {
            // Hind legs brace firmly on ground
            footTarget.z -= attackRear * 0.06;
          }
        } else {
          // Bear: hind paws stay firmly planted on ground; forepaws rear up & right paw swipes far forward!
          if (!leg.rear) {
            const isStrikePaw = leg.side < 0; // Right forepaw carries Contact
            if (isStrikePaw) {
              footTarget.y += attackRear * 0.42 + attackWindup * 0.22 - attackStrike * 0.06;
              footTarget.z += -attackWindup * 0.16 + attackStrike * 0.62;
              footTarget.x += -attackWindup * 0.22 + attackStrike * 0.26;
            } else {
              footTarget.y += attackRear * 0.36;
              footTarget.z += attackRear * 0.12 - attackStrike * 0.08;
              footTarget.x += leg.side * attackRear * 0.1;
            }
          } else {
            // Hind paws brace slightly wider & firmly grounded
            footTarget.x += leg.side * attackRear * 0.04;
            footTarget.z -= attackRear * 0.04;
          }
        }
      } else if (hit) {
        if (!leg.rear) {
          footTarget.z -= hitPulse * 0.05;
        }
      } else if (death) {
        if (isEquid) {
          // Collapse legs out to the fallen side while keeping them near ground
          const dir = Math.sign(rig.collapseRoll) || 1;
          footTarget.x += dir * fall * 0.42 + leg.side * fall * 0.12;
          footTarget.y += fall * (leg.side * dir < 0 ? 0.16 : 0.03);
          footTarget.z += fall * (leg.rear ? -0.14 : 0.18);
        } else {
          // Bear collapses flat onto belly/chest with legs splayed outward on floor
          footTarget.x += leg.side * fall * 0.34;
          footTarget.y += 0;
          footTarget.z += fall * (leg.rear ? -0.22 : 0.24);
        }
      }

      // 2-bone analytical bend for knee/hock joint (anatomical, upright stance without scissoring)
      const mid = hipWorld.clone().lerp(footTarget, 0.5);
      const dist = hipWorld.distanceTo(footTarget);
      const restDist = new T.Vector3(...leg.hip)
        .add(new T.Vector3(0, rig.bodyY, 0))
        .distanceTo(new T.Vector3(...leg.footRest));
      const maxSpan = restDist * 1.06;
      const flex = Math.max(0.015, Math.sqrt(Math.max(0, maxSpan * maxSpan - dist * dist)) * 0.34);
      const liftFlex = !leg.rear && (walk || attack) ? Math.max(0, footTarget.y) * 0.28 : 0;

      if (isEquid) {
        // Equine front legs stay straight upright when planted, flexing forward only when lifted; hind hock angles gently back
        const bendZ = leg.rear
          ? -(rig.kneeBend * 2.4 + flex * 0.45)
          : rig.kneeBend * 0.4 + liftFlex + flex * 0.16;
        mid.z += bendZ;
        mid.x += leg.side * 0.018 + (death ? fall * 0.08 * Math.sign(rig.collapseRoll) : 0);
        mid.y += 0.01;
      } else {
        // Ursine stout vertical pillar limbs (gentle anatomical elbow/stifle angle, never crossing)
        const bendZ = leg.rear
          ? rig.kneeBend * 1.1 + flex * 0.22
          : -(rig.kneeBend * 1.1 + flex * 0.22) + liftFlex * 0.6;
        mid.z += bendZ;
        mid.x += leg.side * 0.055;
        mid.y += 0.015;
      }

      orientLink(leg.upper, hipWorld, mid);
      orientLink(leg.lower, mid, footTarget);

      leg.foot.position.copy(footTarget);
      if (death) {
        leg.foot.rotation.set(fall * 0.45, 0, fall * rig.collapseRoll * 0.7);
      } else if (attack && !leg.rear) {
        const isLead = leg.side < 0;
        leg.foot.rotation.set(
          isEquid
            ? -attackRear * 0.55 - attackStrike * 0.35 * (isLead ? 1 : 0.6)
            : -attackRear * 0.7 - attackStrike * 0.55 * (isLead ? 1 : 0.5),
          0,
          isBear && isLead ? attackStrike * 0.3 : 0,
        );
      } else if (walk) {
        const phaseOffset = (leg.rear ? PI : 0) + (leg.side > 0 ? 0 : PI);
        const lift = Math.max(0, sin(a + phaseOffset));
        leg.foot.rotation.set(-lift * 0.35, 0, 0);
      } else {
        leg.foot.rotation.set(0, 0, 0);
      }
    }

    // Clamp entire pose flush to y = 0 using exact vertex bounds
    rig.root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(rig.root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const liftY = -frameBox.min.y;
      for (const child of rig.root.children) {
        child.position.y += liftY;
      }
    }
  }

  // Set bind pose to Idle t=0
  pose("Idle", 0);

  const lengths: Record<string, number> = {
    Idle: isEquid ? 2.6 : 2.8,
    Walk: isEquid ? 0.96 : 1.18,
    Attack: impactCueMs * 0.002, // Exact peak at t=0.5 === impactCueMs!
    Hit: 0.52,
    Death: 1.38,
  };

  const nodes: T.Group[] = [];
  rig.root.traverse((n) => {
    if (n instanceof T.Group && n !== rig.root) nodes.push(n);
  });

  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const frames = Math.ceil(duration * 15) * 2;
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
