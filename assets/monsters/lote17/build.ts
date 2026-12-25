import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE17_TOKENS } from "../../../lib/minis/bestiario-lote17";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips, buildBipedUndead, buildSpectralUndead } from "./undead";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function linkLimb(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.set(1, Math.max(0.001, v.length()), 1);
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

function buildSpiderSwarm(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0, 0]);
  const units: { grp: T.Group; bx: number; bz: number; ph: number }[] = [];
  const eyeCol = lit(0xff2c22);

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * 2 * PI + (i % 2) * 0.22;
    const rad = i === 0 ? 0.04 : 0.24 + (i % 2) * 0.1;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const grp = joint(body, `Spider${i}`, [bx, 0.09, bz]);
    rock(grp, 0x1c1a22, [0, 0.02, -0.04], [0.055, 0.045, 0.065], [0, 0, 0], false);
    rock(grp, 0x26242c, [0, 0.01, 0.04], [0.036, 0.03, 0.04], [0, 0, 0], false);
    rock(grp, 0xb82220, [0, 0.055, -0.04], [0.026, 0.014, 0.034], [0, 0, 0], false);
    rock(grp, eyeCol, [0, 0.02, 0.075], [0.024, 0.014, 0.014], [0, 0, 0], false);
    for (const s of SIDES) {
      for (const lz of [0.03, -0.02, -0.06]) {
        rod(grp, 0x18161e, [s * 0.03, 0.01, lz], [s * 0.11, -0.06, lz], 0.008, 0.004, 3);
      }
    }
    units.push({ grp, bx, bz, ph: i * 0.9 });
  }
  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, 0, 0.34 * strike - 0.1 * load - 0.08 * flinch);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.62, 1 + fall * 0.1);
    for (const un of units) {
      const orb = (walk ? 0.08 : 0.04) * (1 - fall);
      un.grp.position.set(un.bx + cos(u + un.ph) * orb, 0.09 * (1 - fall * 0.72) + Math.abs(sin(u * 2 + un.ph)) * 0.03 * (1 - fall), un.bz + sin(u + un.ph) * orb + strike * 0.1);
      un.grp.rotation.set(0.14 * strike, sin(u + un.ph) * 0.4 * (1 - fall), flinch * 0.2 + 0.3 * fall);
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.04, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildMegaraptorSkeleton(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.44;
  const bone = 0xe6dec8;
  const dark = 0xb4aa92;
  const eyeMat = lit(0x52ff72);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.72 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Spine + skeletal ribcage
  rod(body, bone, [0, 0.04 * sc, -0.42 * sc], [0, 0.18 * sc, 0.42 * sc], 0.072 * sc, 0.062 * sc, 6);
  for (let r = 0; r < 5; r++) {
    const rz = (0.3 - r * 0.14) * sc;
    for (const s of SIDES) {
      rod(body, bone, [0, 0.12 * sc, rz], [s * 0.18 * sc, -0.02 * sc, rz + 0.02 * sc], 0.024 * sc, 0.016 * sc, 4);
      rod(body, bone, [s * 0.18 * sc, -0.02 * sc, rz + 0.02 * sc], [s * 0.05 * sc, -0.14 * sc, rz + 0.04 * sc], 0.016 * sc, 0.01 * sc, 4);
    }
  }

  // S-curved skeletal neck + vicious dinosaur skull
  const neck = joint(body, "Neck", [0, 0.16 * sc, 0.4 * sc]);
  rod(neck, bone, [0, 0, 0], [0, 0.38 * sc, 0.28 * sc], 0.064 * sc, 0.052 * sc, 6);
  const head = joint(neck, "Head", [0, 0.38 * sc, 0.28 * sc]);
  rock(head, bone, [0, 0.06 * sc, 0.12 * sc], [0.11 * sc, 0.11 * sc, 0.2 * sc], [0, 0, 0], true);
  rod(head, bone, [0, 0.06 * sc, 0.22 * sc], [0, 0.02 * sc, 0.44 * sc], 0.08 * sc, 0.042 * sc, 6);
  for (const s of SIDES) {
    rock(head, eyeMat, [s * 0.075 * sc, 0.1 * sc, 0.18 * sc], [0.028 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
  }
  const jaw = joint(head, "Jaw", [0, -0.02 * sc, 0.1 * sc]);
  rod(jaw, dark, [0, -0.02 * sc, 0], [0, -0.03 * sc, 0.32 * sc], 0.058 * sc, 0.028 * sc, 5);

  // Clawed skeletal forelimbs
  const arms: T.Group[] = [];
  for (const s of SIDES) {
    const a = joint(body, `Arm${s > 0 ? "L" : "R"}`, [s * 0.16 * sc, 0.02 * sc, 0.34 * sc]);
    rod(a, bone, [0, 0, 0], [s * 0.06 * sc, -0.22 * sc, 0.16 * sc], 0.032 * sc, 0.022 * sc, 5);
    rod(a, dark, [s * 0.06 * sc, -0.22 * sc, 0.16 * sc], [s * 0.06 * sc, -0.32 * sc, 0.3 * sc], 0.018 * sc, 0.005 * sc, 4);
    arms.push(a);
  }

  // Long counterbalancing bony tail
  const tail: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.04 * sc, -0.4 * sc] : [0, 0.02 * sc, -0.36 * sc]);
    rod(seg, bone, [0, 0, 0], [0, 0.02 * sc, -0.38 * sc], (0.062 - i * 0.016) * sc, (0.046 - i * 0.014) * sc, 5);
    tail.push(seg);
    tp = seg;
  }

  // Muscular skeletal hind legs with iconic sickle raptor talons!
  const legs = [
    { name: "R", side: -1 as const, hip: [-0.18 * sc, -0.06 * sc, -0.04 * sc] as Point, foot: [-0.22 * sc, 0, 0.02 * sc] as Point },
    { name: "L", side: 1 as const, hip: [0.18 * sc, -0.06 * sc, -0.04 * sc] as Point, foot: [0.22 * sc, 0, 0.02 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, bone, [0, 0, 0], [0, 1, 0], 0.068 * sc, 0.05 * sc, 6);
    rod(lower, bone, [0, 0, 0], [0, 1, 0], 0.048 * sc, 0.036 * sc, 6);
    rock(foot, dark, [0, 0.03 * sc, 0.08 * sc], [0.075 * sc, 0.032 * sc, 0.14 * sc], [0, 0, 0], true);
    rod(foot, bone, [0, 0.04 * sc, 0.14 * sc], [0, 0.14 * sc, 0.28 * sc], 0.024 * sc, 0.005 * sc, 4);
    return { ...d, footRest: d.foot, upper, lower, foot };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const snap = attack ? bell(0.14, 0.38, 0.54) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.025 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.06 * sc : 0) - 0.06 * flinch * sc - fall * (bodyY - 0.2 * sc), (0.48 * strike - 0.16 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.22 * load + 0.3 * strike - 0.16 * flinch + 0.16 * fall, 0, flinch * 0.14 + 1.42 * fall);
    body.scale.set(1, 1 - fall * 0.35, 1);
    neck.rotation.set(-0.2 * load + 0.34 * strike + 0.08 * sin(u) * (1 - fall) + 0.4 * fall, 0.1 * sin(u) * (1 - fall), 0);
    jaw.rotation.x = 0.08 + snap * 0.65 + flinch * 0.2 + 0.2 * fall;
    for (let i = 0; i < tail.length; i++) tail[i].rotation.set(-0.08 * fall, (walk ? 0.26 : 0.12) * sin(u - i * 0.8) * (1 - fall), 0);
    for (const a of arms) a.rotation.set(-0.6 * load - 0.5 * strike, 0, 0);

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.18 * sc;
        b.z -= cos(ph) * 0.26 * sc;
      }
      if (attack && l.side === -1) {
        b.y += 0.36 * sc * strike;
        b.z += 0.46 * sc * strike;
      }
      b.x += l.side * fall * 0.35 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.z -= 0.18 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, fall * 1.1);
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildChimeraSkeleton(impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 1.08;
  const bone = 0xe4dcc6;
  const dark = 0xb4aa94;
  const mem = 0x56525c;
  const eyeMat = lit(0x52ff72);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.24 * sc;
  const bh = 0.22 * sc;
  const bl = 0.56 * sc;

  // Spine + skeletal ribcage
  rod(body, bone, [0, 0.06 * sc, -bl * 0.8], [0, 0.1 * sc, bl * 0.72], 0.064 * sc, 0.064 * sc, 6);
  for (let r = 0; r < 5; r++) {
    const rz = (0.34 - r * 0.16) * sc;
    for (const s of SIDES) {
      rod(body, bone, [0, 0.08 * sc, rz], [s * bw, -0.02 * sc, rz], 0.022 * sc, 0.015 * sc, 4);
      rod(body, bone, [s * bw, -0.02 * sc, rz], [s * 0.05 * sc, -0.14 * sc, rz], 0.015 * sc, 0.01 * sc, 4);
    }
  }

  // THREE ICONIC SKELETAL HEADS: Left=Goat skull+horns, Center=Lion skull, Right=Dragon skull!
  const necks: T.Group[] = [];
  for (const hDef of [
    { name: "Goat", x: 0.18 * sc, len: 0.34 * sc, style: "goat" as const },
    { name: "Lion", x: 0, len: 0.3 * sc, style: "lion" as const },
    { name: "Dragon", x: -0.18 * sc, len: 0.42 * sc, style: "dragon" as const },
  ]) {
    const nk = joint(body, `Neck${hDef.name}`, [hDef.x, 0.12 * sc, bl * 0.66]);
    rod(nk, bone, [0, 0, 0], [hDef.x * 0.5, hDef.len * 0.75, hDef.len * 0.65], 0.052 * sc, 0.042 * sc, 5);
    const hx = hDef.x * 0.5;
    const hy = hDef.len * 0.75;
    const hz = hDef.len * 0.65;
    rock(nk, bone, [hx, hy + 0.02 * sc, hz + 0.06 * sc], [0.095 * sc, 0.088 * sc, 0.13 * sc], [0, 0, 0], true);
    rod(nk, dark, [hx, hy, hz + 0.14 * sc], [hx, hy - 0.02 * sc, hz + (hDef.style === "dragon" ? 0.32 : 0.24) * sc], 0.058 * sc, 0.032 * sc, 5);
    if (hDef.style === "goat" || hDef.style === "dragon") {
      for (const s of SIDES) {
        rod(nk, dark, [hx + s * 0.06 * sc, hy + 0.08 * sc, hz + 0.04 * sc], [hx + s * 0.16 * sc, hy + 0.24 * sc, hz - 0.08 * sc], 0.024 * sc, 0.006 * sc, 4);
      }
    }
    for (const s of SIDES) {
      rock(nk, eyeMat, [hx + s * 0.052 * sc, hy + 0.05 * sc, hz + 0.14 * sc], [0.018 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
    }
    necks.push(nk);
  }

  // Skeletal bat-dragon wings (swept backward via positive side * yaw)
  const wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[] = [];
  for (const side of SIDES) {
    const arm = joint(body, `WingArm${side > 0 ? "L" : "R"}`, [side * bw * 0.75, 0.14 * sc, 0.14 * sc]);
    rod(arm, bone, [0, 0, 0], [side * 0.56 * sc, 0.24 * sc, -0.06 * sc], 0.044 * sc, 0.028 * sc, 5);
    plate(arm, mem, [0, 0, -0.02 * sc], [[0, 0], [side * 0.56 * sc, 0.24 * sc], [side * 0.46 * sc, -0.22 * sc], [0, -0.18 * sc]], 0.016 * sc, [0.1, 0, 0]);
    const fan = joint(arm, `WingFan${side > 0 ? "L" : "R"}`, [side * 0.56 * sc, 0.24 * sc, -0.06 * sc]);
    rod(fan, bone, [0, 0, 0], [side * 0.68 * sc, 0.14 * sc, -0.04 * sc], 0.028 * sc, 0.01 * sc, 5);
    plate(fan, mem, [0, 0, -0.02 * sc], [[0, 0], [side * 0.68 * sc, 0.14 * sc], [side * 0.44 * sc, -0.34 * sc], [0, -0.34 * sc]], 0.014 * sc, [0.06, 0, 0]);
    wings.push({ side, arm, fan });
  }

  const tail = joint(body, "Tail0", [0, 0.04 * sc, -bl * 0.8]);
  rod(tail, bone, [0, 0, 0], [0, -0.06 * sc, -0.44 * sc], 0.042 * sc, 0.016 * sc, 5);

  const quadLegs = [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.7, -bh * 0.2, bl * 0.54] as Point, foot: [-bw * 0.74, 0, bl * 0.58] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.7, -bh * 0.2, bl * 0.54] as Point, foot: [bw * 0.74, 0, bl * 0.58] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.7, -bh * 0.18, -bl * 0.54] as Point, foot: [-bw * 0.74, 0, -bl * 0.58] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.7, -bh * 0.18, -bl * 0.54] as Point, foot: [bw * 0.74, 0, -bl * 0.58] as Point },
  ].map((def) => {
    const upper = joint(root, `LegUp${def.name}`);
    const lower = joint(root, `LegLow${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, bone, [0, 0, 0], [0, 1, 0], 0.048 * sc, 0.036 * sc, 5);
    rod(lower, bone, [0, 0, 0], [0, 1, 0], 0.036 * sc, 0.028 * sc, 5);
    rock(foot, dark, [0, 0.03 * sc, 0.02 * sc], [0.055 * sc, 0.032 * sc, 0.075 * sc], [0, 0, 0], true);
    return { ...def, footRest: def.foot, upper, lower, foot };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;
    const flight = walk ? smooth(t * 5) * smooth((1 - t) * 5) : 0;
    const flap = flight * cos(u * 2);

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : 0) + flight * 0.5 * sc - flap * 0.07 * sc - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.38 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(0.08 * flight - 0.14 * load + 0.14 * strike - 0.14 * flinch + 0.1 * fall, 0, flinch * 0.14 + 0.1 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);

    for (let i = 0; i < necks.length; i++) {
      necks[i].rotation.set(-0.18 * load + 0.32 * strike + 0.06 * sin(u + i) * (1 - fall) + 0.85 * fall, 0.12 * sin(u + i * 1.4) * (1 - fall), 0);
    }
    tail.rotation.set(-0.1 * flight + 0.1 * sin(u) * (1 - fall) + 0.16 * fall, 0.16 * sin(u) * (1 - fall), 0);
    for (const w of wings) {
      w.arm.rotation.set(-0.08 * (1 - flight) * (1 - fall) + 0.08 * flight - 0.16 * fall, w.side * (0.48 * (1 - flight) + 0.12 * flight - 0.12 * fall), w.side * ((0.26 * (1 - flight) + 0.05 * sin(u)) * (1 - fall) + (0.2 + 0.48 * flap) + 0.24 * load - 0.42 * fall));
      w.fan.rotation.set(0, w.side * (0.22 * (1 - flight) + 0.04 * flight), w.side * (-0.18 * (1 - flight) * (1 - fall) + 0.34 * flight * cos(u * 2 - 0.8) - 0.14 * fall));
    }
    body.updateMatrixWorld(true);
    for (const leg of quadLegs) {
      const a = V(leg.hip).applyMatrix4(body.matrix);
      const b = V(leg.footRest);
      const ph = u + (leg.side > 0 ? PI : 0) + (leg.rear ? PI : 0);
      if (walk) {
        b.y += flight * 0.4 * sc + Math.max(0, sin(ph)) * 0.08 * (1 - flight);
        b.z -= flight * (leg.rear ? 0.24 : -0.1) + cos(ph) * 0.14 * (1 - flight);
      }
      b.x += leg.side * fall * 0.28;
      const m = a.clone().lerp(b, 0.5);
      m.z += (leg.rear ? -1 : 1) * 0.08;
      linkLimb(leg.upper, a, m);
      linkLimb(leg.lower, m, b);
      leg.foot.position.copy(b);
      leg.foot.rotation.set(0.45 * flight, 0, fall * leg.side * 0.35);
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.66, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

async function main() {
  const outDir = resolve(process.cwd(), "public/minis/tokens/monsters");
  const manifest: {
    id: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }[] = [];

  for (const token of BESTIARIO_LOTE17_TOKENS) {
    const cue = token.impactCueMs ?? 500;
    const built =
      token.id === "spider-swarm"
        ? buildSpiderSwarm(cue)
        : token.id === "advanced-megaraptor-skeleton"
          ? buildMegaraptorSkeleton(cue)
          : token.id === "chimera-skeleton"
            ? buildChimeraSkeleton(cue)
            : token.id === "allip"
              ? buildSpectralUndead({ id: token.id, scale: 0.96, cloakCol: 0x5c547c, wispCol: 0xa2a0cc, eyeCol: 0x62f4ff }, cue)
              : token.id === "caller-in-darkness"
                ? buildSpectralUndead({ id: token.id, scale: 1.5, cloakCol: 0x161424, wispCol: 0xb6c4dc, eyeCol: 0x86e8ff, faces: true }, cue)
                : token.id === "dread-wraith"
                  ? buildSpectralUndead({ id: token.id, scale: 1.56, cloakCol: 0x14121a, wispCol: 0x362438, eyeCol: 0xff2c24, hooded: true }, cue)
                  : token.id === "bugbear-zombie"
                    ? buildBipedUndead({ id: token.id, scale: 1.02, kind: "zombie", skullStyle: "goblin", weaponRight: "morningstar", offhandLeft: "claw", bodyCol: 0x68765c, ragCol: 0x48382c, trimCol: 0x6a543c, eyeCol: 0xc8ff44 }, cue)
                    : token.id === "cloud-giant-skeleton"
                      ? buildBipedUndead({ id: token.id, scale: 2.1, kind: "skeleton", skullStyle: "human", weaponRight: "morningstar", offhandLeft: "none", bodyCol: 0xe4dcc6, ragCol: 0x6c829e, trimCol: 0xd0be68, eyeCol: 0x52ff72 }, cue)
                      : token.id === "devourer"
                        ? buildBipedUndead({ id: token.id, scale: 1.54, kind: "devourer", skullStyle: "human", weaponRight: "claw", offhandLeft: "claw", bodyCol: 0x3c4448, ragCol: 0x242a2e, trimCol: 0x525c62, eyeCol: 0x52ff88, soulCol: 0x4cff7c }, cue)
                        : buildBipedUndead({ id: token.id, scale: 1.58, kind: "skeleton", skullStyle: "ettin", weaponRight: "morningstar", offhandLeft: "dagger", bodyCol: 0xe4dcc6, ragCol: 0x4c3a2c, trimCol: 0x765e46, eyeCol: 0x52ff72 }, cue);

    const outPath = resolve(outDir, `${token.id}.glb`);
    await exportGlb(built.root, built.clips, outPath);

    const bytes = readFileSync(outPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: bytes.length,
      sha256,
      clips: built.clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes.length / 1024).toFixed(1)} KB [${built.clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote17/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
