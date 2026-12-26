import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE16_TOKENS } from "../../../lib/minis/bestiario-lote16";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, lengths: Record<string, number>) {
  pose("Idle", 0);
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
        const base = root.getObjectByName(node)![prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-5)) continue;
        tracks.push(q ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4)) : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)));
      } else {
        tracks.push(q ? new T.QuaternionKeyframeTrack(key, times, values) : new T.VectorKeyframeTrack(key, times, values));
      }
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}

function buildAnt(variant: "worker" | "queen" | "soldier", impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = variant === "queen" ? 1.18 : variant === "soldier" ? 0.96 : 0.86;
  const chitin = variant === "queen" ? 0x6c1e1a : variant === "soldier" ? 0x26181c : 0x4a241a;
  const accent = variant === "queen" ? 0xd8a234 : variant === "soldier" ? 0x8c2820 : 0x723824;
  const eyeCol = lit(variant === "queen" ? 0xffd633 : 0xff5222);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.34 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  // Thorax
  rock(body, chitin, [0, 0.04 * sc, 0.04 * sc], [0.16 * sc, 0.14 * sc, 0.24 * sc], [0, 0, 0], true);
  // Head + Mandibles + Antennae
  const head = joint(body, "Head", [0, 0.08 * sc, 0.28 * sc]);
  const hMul = variant === "soldier" ? 1.38 : 1.0;
  rock(head, accent, [0, 0.04 * sc, 0.08 * sc], [0.14 * sc * hMul, 0.12 * sc * hMul, 0.15 * sc * hMul], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeCol, [s * 0.1 * sc * hMul, 0.07 * sc, 0.14 * sc * hMul], [0.026 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
    const mLen = variant === "soldier" ? 0.42 : 0.26;
    rod(head, chitin, [s * 0.06 * sc * hMul, 0, 0.16 * sc * hMul], [s * 0.02 * sc, -0.02 * sc, mLen * sc], 0.032 * sc * hMul, 0.008 * sc, 5);
    rod(head, accent, [s * 0.05 * sc, 0.1 * sc, 0.14 * sc], [s * 0.2 * sc, 0.26 * sc, 0.32 * sc], 0.014 * sc, 0.005 * sc, 4);
  }
  // Abdomen (gaster)
  const abd = joint(body, "Abdomen", [0, 0.04 * sc, -0.18 * sc]);
  const aMul = variant === "queen" ? 1.55 : 1.0;
  rock(abd, chitin, [0, 0.06 * sc * aMul, -0.26 * sc * aMul], [0.22 * sc * aMul, 0.18 * sc * aMul, 0.3 * sc * aMul], [0.12, 0, 0], true);
  rock(abd, accent, [0, 0.1 * sc * aMul, -0.22 * sc * aMul], [0.23 * sc * aMul, 0.07 * sc * aMul, 0.1 * sc * aMul], [0.12, 0, 0], true);
  if (variant === "queen") {
    rock(abd, accent, [0, 0.08 * sc * aMul, -0.4 * sc * aMul], [0.2 * sc * aMul, 0.06 * sc * aMul, 0.09 * sc * aMul], [0.12, 0, 0], true);
  }

  // 6 insect legs
  const legs: { idx: number; side: -1 | 1; baseYaw: number; hip: T.Group; knee: T.Group }[] = [];
  const yaws = [0.55, 0, -0.55];
  for (const side of SIDES) {
    for (let idx = 0; idx < 3; idx++) {
      const zOff = (0.16 - idx * 0.16) * sc;
      const baseYaw = side * yaws[idx];
      const hip = joint(body, `LegHip${side > 0 ? "L" : "R"}${idx}`, [side * 0.14 * sc, -0.02 * sc, zOff]);
      hip.rotation.y = baseYaw;
      rod(hip, chitin, [0, 0, 0], [side * 0.24 * sc, 0.12 * sc, 0], 0.028 * sc, 0.02 * sc, 5);
      const knee = joint(hip, `LegKnee${side > 0 ? "L" : "R"}${idx}`, [side * 0.24 * sc, 0.12 * sc, 0]);
      rod(knee, accent, [0, 0, 0], [side * 0.22 * sc, -0.44 * sc, 0], 0.02 * sc, 0.009 * sc, 5);
      legs.push({ idx, side, baseYaw, hip, knee });
    }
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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : 0) - 0.04 * flinch * sc - fall * 0.18 * sc, (0.34 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.22 * load + 0.18 * strike - 0.14 * flinch + 0.08 * fall, 0, flinch * 0.14 + 0.16 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);
    head.rotation.set(-0.18 * load + 0.26 * strike + 0.18 * fall, 0.1 * sin(u) * (1 - fall), 0);
    abd.rotation.set(0.1 * sin(u) * (1 - fall) - 0.18 * fall, 0, 0);
    for (const l of legs) {
      const ph = u * (walk ? 2 : 1) + l.idx * 1.8 + (l.side > 0 ? PI : 0);
      l.hip.rotation.set(0, l.baseYaw + (walk ? 0.26 : 0.04) * cos(ph) * (1 - fall), l.side * ((walk ? Math.max(0, sin(ph)) * 0.26 : 0.04 * sin(ph)) * (1 - fall) - 0.36 * fall));
      l.knee.rotation.set(0, 0, l.side * (0.58 * fall));
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeClips(root, pose, { Idle: 2.6, Walk: 1.04, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildFlyingStinger(kind: "bee" | "wasp", impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const isWasp = kind === "wasp";
  const sc = isWasp ? 1.12 : 0.84;
  const dark = 0x1a181c;
  const gold = isWasp ? 0xf2c824 : 0xd89624;
  const wingCol = 0xc8e4f4;
  const eyeCol = lit(isWasp ? 0xff4222 : 0x52341c);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.48 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  rock(body, dark, [0, 0.04 * sc, 0.08 * sc], [0.2 * sc, 0.18 * sc, 0.24 * sc], [0, 0, 0], true);
  rock(body, gold, [0, 0.12 * sc, 0.1 * sc], [0.16 * sc, 0.09 * sc, 0.16 * sc], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.05 * sc, 0.32 * sc]);
  rock(head, dark, [0, 0, 0.05 * sc], [0.15 * sc, 0.14 * sc, 0.14 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeCol, [s * 0.095 * sc, 0.03 * sc, 0.12 * sc], [0.042 * sc, 0.056 * sc, 0.038 * sc], [0, 0, 0], true);
    rod(head, dark, [s * 0.04 * sc, 0.09 * sc, 0.12 * sc], [s * 0.12 * sc, 0.22 * sc, 0.26 * sc], 0.014 * sc, 0.005 * sc, 4);
  }

  const abd = joint(body, "Abdomen", [0, 0.02 * sc, -0.14 * sc]);
  const aLen = isWasp ? 0.42 : 0.34;
  rock(abd, dark, [0, -0.02 * sc, -aLen * 0.72 * sc], [0.22 * sc, 0.2 * sc, aLen * sc], [-0.22, 0, 0], true);
  for (let i = 0; i < 3; i++) {
    rock(abd, gold, [0, (-0.01 - i * 0.03) * sc, (-0.16 - i * 0.15) * sc], [(0.23 - i * 0.03) * sc, (0.16 - i * 0.02) * sc, 0.065 * sc], [-0.22, 0, 0], true);
  }
  rod(abd, 0xe8e2d0, [0, -0.1 * sc, -(aLen * 1.48) * sc], [0, -0.18 * sc, -(aLen * 2.05) * sc], 0.034 * sc, 0.007 * sc, 5);

  const wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[] = [];
  for (const side of SIDES) {
    const arm = joint(body, `WingArm${side > 0 ? "L" : "R"}`, [side * 0.14 * sc, 0.18 * sc, 0.08 * sc]);
    plate(arm, wingCol, [0, 0, -0.02 * sc], [[0, 0], [side * 0.56 * sc, 0.22 * sc], [side * 0.46 * sc, -0.22 * sc], [0, -0.16 * sc]], 0.016 * sc, [0.08, 0, 0]);
    const fan = joint(arm, `WingFan${side > 0 ? "L" : "R"}`, [side * 0.56 * sc, 0.22 * sc, -0.02 * sc]);
    plate(fan, wingCol, [0, 0, -0.02 * sc], [[0, 0], [side * 0.52 * sc, 0.12 * sc], [side * 0.36 * sc, -0.26 * sc], [0, -0.26 * sc]], 0.014 * sc, [0.06, 0, 0]);
    wings.push({ side, arm, fan });
  }

  for (const side of SIDES) {
    for (let idx = 0; idx < 3; idx++) {
      const zOff = (0.14 - idx * 0.14) * sc;
      rod(body, dark, [side * 0.14 * sc, -0.08 * sc, zOff], [side * 0.26 * sc, -0.44 * sc, zOff - 0.04 * sc], 0.022 * sc, 0.009 * sc, 4);
    }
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
    const flight = walk ? smooth(t * 5) * smooth((1 - t) * 5) : 0;
    const flap = cos(u * 3);

    body.position.set(0, bodyY + (idle ? 0.03 * sin(u) * sc : 0) + flight * 0.44 * sc - 0.05 * flinch * sc - fall * 0.28 * sc, (0.38 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(0.14 * flight - 0.16 * load + 0.24 * strike - 0.16 * flinch + 0.12 * fall, 0, flinch * 0.16 + 0.16 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);
    abd.rotation.set(-0.22 * load + 0.48 * strike + 0.08 * sin(u) * (1 - fall) + 0.24 * fall, 0, 0);
    for (const w of wings) {
      w.arm.rotation.set(0.06 * flight - 0.14 * fall, w.side * (0.42 * (1 - flight) + 0.1 * flight - 0.12 * fall), w.side * ((0.2 + 0.16 * flap) * (1 - fall) + 0.42 * flight * flap - 0.36 * fall));
      w.fan.rotation.set(0, w.side * 0.12, w.side * (0.32 * flight * sin(u * 3) - 0.16 * fall));
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeClips(root, pose, { Idle: 2.6, Walk: 1.56, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildBeetle(kind: "bombardier" | "stag", impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const isStag = kind === "stag";
  const sc = isStag ? 1.18 : 0.88;
  const shell = isStag ? 0x5c2418 : 0x203452;
  const trim = isStag ? 0x2a1410 : 0xdc7422;
  const eyeCol = lit(isStag ? 0xffb822 : 0xffe044);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.32 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  // Domed elytra carapace
  rock(body, shell, [0, 0.12 * sc, -0.06 * sc], [0.34 * sc, 0.24 * sc, 0.48 * sc], [0, 0, 0], true);
  rock(body, trim, [0, 0.16 * sc, 0.28 * sc], [0.28 * sc, 0.16 * sc, 0.18 * sc], [0, 0, 0], true);
  if (!isStag) {
    // Glowing orange bombardier abdominal acid nozzle!
    rock(body, lit(0xff7622), [0, 0.08 * sc, -0.52 * sc], [0.16 * sc, 0.12 * sc, 0.12 * sc], [0, 0, 0], true);
  }

  const head = joint(body, "Head", [0, 0.08 * sc, 0.42 * sc]);
  rock(head, trim, [0, 0, 0.06 * sc], [0.2 * sc, 0.14 * sc, 0.16 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeCol, [s * 0.13 * sc, 0.05 * sc, 0.14 * sc], [0.028 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
    if (isStag) {
      // Iconic colossal branching stag-beetle antler mandibles!
      rod(head, 0x261614, [s * 0.09 * sc, 0.02 * sc, 0.16 * sc], [s * 0.2 * sc, 0.1 * sc, 0.56 * sc], 0.044 * sc, 0.024 * sc, 6);
      rod(head, 0x261614, [s * 0.2 * sc, 0.1 * sc, 0.56 * sc], [s * 0.08 * sc, 0.14 * sc, 0.78 * sc], 0.024 * sc, 0.008 * sc, 5);
      rod(head, 0x261614, [s * 0.16 * sc, 0.08 * sc, 0.44 * sc], [s * 0.05 * sc, 0.08 * sc, 0.54 * sc], 0.02 * sc, 0.007 * sc, 4);
    } else {
      rod(head, trim, [s * 0.07 * sc, -0.02 * sc, 0.16 * sc], [s * 0.03 * sc, -0.04 * sc, 0.32 * sc], 0.028 * sc, 0.008 * sc, 4);
    }
  }

  const legs: { idx: number; side: -1 | 1; baseYaw: number; hip: T.Group }[] = [];
  const yaws = [0.5, 0, -0.5];
  for (const side of SIDES) {
    for (let idx = 0; idx < 3; idx++) {
      const zOff = (0.22 - idx * 0.22) * sc;
      const baseYaw = side * yaws[idx];
      const hip = joint(body, `Leg${side > 0 ? "L" : "R"}${idx}`, [side * 0.28 * sc, -0.02 * sc, zOff]);
      hip.rotation.y = baseYaw;
      rod(hip, trim, [0, 0, 0], [side * 0.22 * sc, 0.08 * sc, 0], 0.036 * sc, 0.024 * sc, 5);
      rod(hip, shell, [side * 0.22 * sc, 0.08 * sc, 0], [side * 0.3 * sc, -0.32 * sc, 0], 0.024 * sc, 0.011 * sc, 5);
      legs.push({ idx, side, baseYaw, hip });
    }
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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : 0) - 0.04 * flinch * sc - fall * 0.16 * sc, (0.36 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.18 * load + 0.18 * strike - 0.14 * flinch + 0.08 * fall, 0, flinch * 0.14 + 0.18 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);
    head.rotation.set(-0.22 * load + 0.3 * strike + 0.15 * fall, 0.08 * sin(u) * (1 - fall), 0);
    for (const l of legs) {
      const ph = u * (walk ? 2 : 1) + l.idx * 1.8 + (l.side > 0 ? PI : 0);
      l.hip.rotation.set(0, l.baseYaw + (walk ? 0.24 : 0.04) * cos(ph) * (1 - fall), l.side * ((walk ? Math.max(0, sin(ph)) * 0.24 : 0.04 * sin(ph)) * (1 - fall) - 0.34 * fall));
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildMantis(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.2;
  const leaf = 0x4ca43e;
  const dark = 0x2c6c28;
  const lime = 0x86cc48;
  const eyeCol = lit(0xffe444);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  // Rear leaf-like abdomen + folded wings
  rock(body, leaf, [0, 0.06 * sc, -0.22 * sc], [0.22 * sc, 0.18 * sc, 0.42 * sc], [0.2, 0, 0], true);
  rock(body, lime, [0, 0.16 * sc, -0.24 * sc], [0.24 * sc, 0.08 * sc, 0.44 * sc], [0.2, 0, 0], true);

  // Towering upright prothorax + triangular head + twin raptorial scythe forelegs!
  const torso = joint(body, "Torso", [0, 0.12 * sc, 0.14 * sc]);
  rod(torso, leaf, [0, 0, 0], [0, 0.62 * sc, 0.22 * sc], 0.095 * sc, 0.072 * sc, 6);
  const head = joint(torso, "Head", [0, 0.64 * sc, 0.24 * sc]);
  rock(head, lime, [0, 0.04 * sc, 0.02 * sc], [0.16 * sc, 0.095 * sc, 0.1 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeCol, [s * 0.14 * sc, 0.08 * sc, 0.06 * sc], [0.048 * sc, 0.048 * sc, 0.042 * sc], [0, 0, 0], true);
    rod(head, dark, [s * 0.05 * sc, 0.1 * sc, 0.06 * sc], [s * 0.18 * sc, 0.28 * sc, 0.22 * sc], 0.012 * sc, 0.004 * sc, 4);
  }

  const scythes: { side: -1 | 1; upper: T.Group; blade: T.Group }[] = [];
  for (const s of SIDES) {
    const upper = joint(torso, `ScytheUp${s > 0 ? "L" : "R"}`, [s * 0.12 * sc, 0.5 * sc, 0.22 * sc]);
    rod(upper, leaf, [0, 0, 0], [s * 0.08 * sc, -0.24 * sc, 0.24 * sc], 0.044 * sc, 0.038 * sc, 5);
    const blade = joint(upper, `ScytheBlade${s > 0 ? "L" : "R"}`, [s * 0.08 * sc, -0.24 * sc, 0.24 * sc]);
    rod(blade, dark, [0, 0, 0], [-s * 0.02 * sc, -0.24 * sc, 0.34 * sc], 0.042 * sc, 0.012 * sc, 5);
    scythes.push({ side: s, upper, blade });
  }

  // 4 slender walking legs
  const legs: { idx: number; side: -1 | 1; baseYaw: number; hip: T.Group }[] = [];
  for (const side of SIDES) {
    for (let idx = 0; idx < 2; idx++) {
      const zOff = (0.04 - idx * 0.26) * sc;
      const baseYaw = side * (idx === 0 ? 0.3 : -0.4);
      const hip = joint(body, `Leg${side > 0 ? "L" : "R"}${idx}`, [side * 0.16 * sc, -0.02 * sc, zOff]);
      hip.rotation.y = baseYaw;
      rod(hip, dark, [0, 0, 0], [side * 0.32 * sc, 0.14 * sc, 0], 0.03 * sc, 0.022 * sc, 5);
      rod(hip, leaf, [side * 0.32 * sc, 0.14 * sc, 0], [side * 0.42 * sc, -0.44 * sc, 0], 0.022 * sc, 0.01 * sc, 5);
      legs.push({ idx, side, baseYaw, hip });
    }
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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : 0) - 0.04 * flinch * sc - fall * 0.26 * sc, (0.38 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.16 * load + 0.22 * strike - 0.14 * flinch + 0.14 * fall, 0, flinch * 0.14 + 0.14 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.54, 1);
    torso.rotation.set(-0.22 * load + 0.36 * strike + 0.05 * sin(u) * (1 - fall) + 1.15 * fall, 0.1 * sin(u) * (1 - fall), 0);
    head.rotation.set(0.1 * sin(u) * (1 - fall), 0.22 * sin(u) * (1 - fall), 0);
    for (const scy of scythes) {
      scy.upper.rotation.set(-0.85 * load - 0.55 * strike - 0.2 * fall, 0, scy.side * (0.18 * load + 0.32 * fall));
      scy.blade.rotation.set(-0.4 * load + 0.72 * strike, 0, 0);
    }
    for (const l of legs) {
      const ph = u * (walk ? 2 : 1) + l.idx * 1.6 + (l.side > 0 ? PI : 0);
      l.hip.rotation.set(0, l.baseYaw + (walk ? 0.26 : 0.04) * cos(ph) * (1 - fall), l.side * ((walk ? Math.max(0, sin(ph)) * 0.22 : 0.04 * sin(ph)) * (1 - fall) - 0.4 * fall));
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildSwarm(kind: "centipede" | "locust", impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const isLocust = kind === "locust";
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0, 0]);
  const units: { grp: T.Group; bx: number; by: number; bz: number; ph: number; face?: T.Group; wings?: T.Group[] }[] = [];

  const count = isLocust ? 8 : 7;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * 2 * PI + (i % 2) * 0.25;
    const rad = i === 0 ? 0.04 : 0.24 + (i % 2) * 0.1;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = isLocust ? 0.22 + (i % 3) * 0.14 : 0.08 + (i % 2) * 0.04;
    const grp = joint(body, `SwarmUnit${i}`, [bx, by, bz]);
    if (isLocust) {
      rock(grp, 0x6c8832, [0, 0, 0], [0.055, 0.048, 0.13], [0, 0, 0], false);
      rock(grp, 0xc8a436, [0, 0.02, 0.09], [0.045, 0.042, 0.05], [0, 0, 0], false);
      rock(grp, lit(0xffe044), [0, 0.03, 0.13], [0.03, 0.02, 0.016], [0, 0, 0], false);
      const wList: T.Group[] = [];
      for (const s of SIDES) {
        const w = joint(grp, `W${i}${s > 0 ? "L" : "R"}`, [s * 0.04, 0.04, 0.02]);
        plate(w, 0xd8dca6, [0, 0, 0], [[0, 0], [s * 0.14, 0.04], [s * 0.1, -0.05], [0, -0.04]], 0.008, [0.1, 0, 0]);
        wList.push(w);
      }
      units.push({ grp, bx, by, bz, ph: i * 0.9, wings: wList });
    } else {
      // A raised lookout and six smaller bodies sharing the ground plane.
      const carapace = i%2 ? 0xd64621 : 0xe48223;
      const high = i===0 ? .295 : .069 + .025*(i%3);
      const face = joint(grp, "Scout"+i, [0,high,.113]);
      rock(face,0x611827,[0,.021,.024],[.07,.064,.074],[0,0,0],true);
      for(const d of SIDES){
        rock(face,lit(0xffcb30),[d*.031,.036,.083],[.016,.013,.012]);
        rod(face,carapace,[d*.035,.043,.054],[d*.08,.126,.115],.011,.002,4);
        rod(face,0xffb641,[d*.045,.004,.069],[d*.023,-.031,.124],.018,.002,4);
      }
      for(let k=0;k<7;k++){
        const f=1-k/6, y=.027+(high-.027)*f*f, z=.089-k*.043;
        rock(grp,k%2?carapace:0x762133,[0,y,z],[.064,i===0?.077:.049,.059],[0,0,0],true);
        for(const d of SIDES){
          rod(grp,0x632130,[d*.037,y,z],[d*.099,y-.042,z-.029],.015,.005,4);
        }
      }
      units.push({ grp, bx, by, bz, ph: i * 1.1, face });
    }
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
    const flight = isLocust && walk ? smooth(t * 5) * smooth((1 - t) * 5) : 0;

    body.position.set(0, flight * 0.32, 0.34 * strike - 0.1 * load - 0.08 * flinch);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.62, 1 + fall * 0.1);
    for (const un of units) {
      const orb = (walk ? 0.1 : 0.05) * (1 - fall);
      un.grp.position.set(
        un.bx + cos(u + un.ph) * orb,
        un.by * (1 - fall * 0.78) + sin(u * 2 + un.ph) * (isLocust ? 0.05 : 0.02) * (1 - fall),
        un.bz + sin(u + un.ph) * orb + strike * 0.12,
      );
      un.grp.rotation.set(0.14 * strike + 0.15 * fall, sin(u + un.ph) * 0.35 * (1 - fall), flinch * 0.2 + 0.3 * fall);
      if (un.face) {
        const pace=walk?.042:.012;
        un.grp.position.set(.78*un.bx+pace*cos(u+un.ph),.015, .81*un.bz+pace*sin(u+un.ph)+strike*.119);
        un.grp.rotation.y=.35*sin(u+un.ph)+.28*sin(un.ph);
        un.face.rotation.x=.22*sin(u+un.ph)+.32*strike;
      }
      if (un.wings) {
        for (let wi = 0; wi < un.wings.length; wi++) {
          const s = wi === 0 ? -1 : 1;
          un.wings[wi].rotation.set(0, s * 0.2, s * (0.3 * sin(u * 4 + un.ph) * (1 - fall) - 0.3 * fall));
        }
      }
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeClips(root, pose, { Idle: 2.6, Walk: isLocust ? 1.48 : 1.08, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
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

  for (const token of BESTIARIO_LOTE16_TOKENS) {
    const cue = token.impactCueMs ?? 460;
    const built =
      token.id === "giant-ant-worker"
        ? buildAnt("worker", cue)
        : token.id === "giant-ant-queen"
          ? buildAnt("queen", cue)
          : token.id === "giant-ant-soldier"
            ? buildAnt("soldier", cue)
            : token.id === "centipede-swarm"
              ? buildSwarm("centipede", cue)
              : token.id === "giant-bee"
                ? buildFlyingStinger("bee", cue)
                : token.id === "giant-wasp"
                  ? buildFlyingStinger("wasp", cue)
                  : token.id === "giant-bombardier-beetle"
                    ? buildBeetle("bombardier", cue)
                    : token.id === "giant-stag-beetle"
                      ? buildBeetle("stag", cue)
                      : token.id === "giant-praying-mantis"
                        ? buildMantis(cue)
                        : buildSwarm("locust", cue);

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

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote16/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
